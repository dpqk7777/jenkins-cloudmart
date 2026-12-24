"""CloudMart two-service release coordinator. Run from repository root."""
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

REGION = 'ap-northeast-2'
CLUSTER = 'cloudmart-cluster'
SERVICES = {
    'ai': ('cloudmart-ai-service', 'cloudmart-ai', '/api/ai/health'),
    'web': ('cloudmart-service', 'cloudmart-node', '/health'),
}
PLAN = Path('release-plan.json')
RESULT = Path('release-result.json')


def now():
    return datetime.now(timezone.utc).isoformat()


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def save(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temp.replace(path)


def aws(*args):
    return json.loads(subprocess.check_output(
        ['aws', *args, '--region', REGION, '--output', 'json', '--no-cli-pager'],
        text=True))


def account():
    return aws('sts', 'get-caller-identity')['Account']


def service(key):
    name = SERVICES[key][0]
    response = aws('ecs', 'describe-services', '--cluster', CLUSTER, '--services', name)
    require(not response['failures'] and len(response['services']) == 1, f'Missing service: {name}')
    return response['services'][0]


def image_for(key, arn, owner):
    name = SERVICES[key][1]
    require(re.fullmatch(rf'arn:aws:ecs:{REGION}:{owner}:task-definition/{name}:\d+', arn), f'Unexpected ARN: {arn}')
    td = aws('ecs', 'describe-task-definition', '--task-definition', arn)['taskDefinition']
    require(td['status'] == 'ACTIVE', f'Inactive revision: {arn}')
    image = next(c['image'] for c in td['containerDefinitions'] if c['name'] == name)
    pattern = rf'{owner}\.dkr\.ecr\.{REGION}\.amazonaws\.com/{name}@sha256:[a-f0-9]{{64}}'
    require(re.fullmatch(pattern, image), f'Expected digest reference: {image}')
    return image


def check_image(key, image, owner):
    name = SERVICES[key][1]
    require(re.fullmatch(rf'{owner}\.dkr\.ecr\.{REGION}\.amazonaws\.com/{name}@sha256:[a-f0-9]{{64}}', image), 'Unexpected image reference')
    digest = image.split('@', 1)[1]
    found = aws('ecr', 'describe-images', '--repository-name', name, '--image-ids', f'imageDigest={digest}')
    require(any(i['imageDigest'] == digest for i in found['imageDetails']), f'Missing image: {image}')


def api(path, body=None):
    base = os.environ['CLOUDMART_BASE_URL'].rstrip('/')
    req = Request(base + path, data=None if body is None else json.dumps(body).encode(),
                  headers={'Content-Type': 'application/json'} if body is not None else {})
    with urlopen(req, timeout=8) as response:
        return json.load(response)


def health(key):
    _, name, path = SERVICES[key]
    h = api(path)
    require(h['status'] == 'ok' and h['service'] == name and h['storage'] == 'dynamodb', f'Invalid health: {key}')
    require(re.fullmatch(r'[0-9a-f]{40}', h['commit']), f'Missing commit: {key}')
    return {k: h[k] for k in ('version', 'commit')}


def stable(s, arn):
    return (s['status'] == 'ACTIVE' and s['desiredCount'] == s['runningCount'] == 1
            and s['pendingCount'] == 0 and s['taskDefinition'] == arn
            and len(s['deployments']) == 1
            and s['deployments'][0].get('rolloutState') == 'COMPLETED')


def capture(key, owner):
    s = service(key)
    arn = s['taskDefinition']
    require(stable(s, arn), f'Service not stable: {key}')
    image = image_for(key, arn, owner)
    check_image(key, image, owner)
    return {'arn': arn, 'image': image, **health(key)}


def verify(key, target, owner):
    for attempt in range(10):
        try:
            actual = capture(key, owner)
            require(actual == target, f'Release mismatch: {key}')
            return actual
        except Exception:
            if attempt == 9:
                raise
            time.sleep(3)


def contract():
    require(isinstance(api('/api/products'), list), 'Invalid product list')
    require(isinstance(api('/api/stats')['netSales'], int), 'Invalid order stats')
    r = api('/api/ai/recommend', {'question': 'Docker Jenkins'})
    require(isinstance(r['products'], list), 'Invalid AI recommendation')
    r = api('/api/ai/agent', {'question': '현재 주문 통계'})
    require(r['tools'] == ['get_order_stats'] and isinstance(r['result']['netSales'], int), 'Invalid AI tool result')
    print('Integrated API contract PASS', flush=True)


def snapshot():
    require(not PLAN.exists(), 'Release plan already exists')
    owner = account()
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    metadata = json.loads(Path('dist/build-info.json').read_text())
    require(metadata['commit'] == commit, 'Build metadata does not match source')
    require(os.environ.get('RELEASE_APPROVER'), 'Missing approval')
    require(not os.environ.get('BEDROCK_MODEL_ID'), 'Day 10 requires rule-based AI')
    previous = {key: capture(key, owner) for key in SERVICES}
    contract()
    candidate = {}
    for key, file, version in [('ai', 'ai-ecr-digest-ref.txt', '1.0.0'),
                               ('web', 'ecr-digest-ref.txt', json.loads(Path('package.json').read_text())['version'])]:
        image = Path(file).read_text().strip()
        check_image(key, image, owner)
        candidate[key] = {'image': image, 'version': version, 'commit': commit}
    plan = {'account': owner, 'region': REGION, 'cluster': CLUSTER,
            'build': os.environ['BUILD_NUMBER'], 'buildUrl': os.environ.get('BUILD_URL', ''),
            'approvedBy': os.environ['RELEASE_APPROVER'], 'preparedAt': now(),
            'previous': previous, 'candidate': candidate}
    save(PLAN, plan)
    print('Previous healthy release recorded', flush=True)


def load_plan(path):
    plan = json.loads(Path(path).read_text(encoding='utf-8'))
    require((plan['account'], plan['region'], plan['cluster']) == (account(), REGION, CLUSTER), 'Wrong AWS environment')
    for key in SERVICES:
        old = plan['previous'][key]
        require(image_for(key, old['arn'], plan['account']) == old['image'], 'Rollback target mismatch')
        check_image(key, old['image'], plan['account'])
    return plan


def run(*args):
    subprocess.run(args, check=True)


def restore_pair(plan):
    errors = {}
    for key, (name, _, _) in SERVICES.items():
        old = plan['previous'][key]
        try:
            if not stable(service(key), old['arn']):
                aws('ecs', 'update-service', '--cluster', CLUSTER, '--service', name,
                    '--task-definition', old['arn'], '--desired-count', '1')
                run('aws', 'ecs', 'wait', 'services-stable', '--cluster', CLUSTER,
                    '--services', name, '--region', REGION, '--no-cli-pager')
            verify(key, old, plan['account'])
        except Exception as exc:
            errors[key] = str(exc)
    if not errors:
        try:
            contract()
        except Exception as exc:
            errors['contract'] = str(exc)
    return errors


def deploy():
    plan = load_plan(PLAN)
    require(plan['build'] == os.environ['BUILD_NUMBER'] and plan['approvedBy'] == os.environ['RELEASE_APPROVER'], 'Approval/build mismatch')
    require(not os.environ.get('BEDROCK_MODEL_ID'), 'Day 10 requires rule-based AI')
    for key in SERVICES:
        require(capture(key, plan['account']) == plan['previous'][key], f'Baseline changed: {key}')
        candidate = plan['candidate'][key]
        check_image(key, candidate['image'], plan['account'])
        file = 'ai-ecr-digest-ref.txt' if key == 'ai' else 'ecr-digest-ref.txt'
        require(Path(file).read_text().strip() == candidate['image'], 'Candidate image changed')
    result = {'build': plan['build'], 'startedAt': now(), 'status': 'DEPLOYING', 'deployed': {}}
    save(RESULT, result)
    try:
        for key, script, arn_file in [('ai', 'scripts/ai-deploy.sh', 'ai-ecs-taskdef-arn.txt'),
                                       ('web', 'scripts/ecs-deploy.sh', 'ecs-taskdef-arn.txt')]:
            run('bash', script)
            target = {'arn': Path(arn_file).read_text().strip(), **plan['candidate'][key]}
            result['deployed'][key] = verify(key, target, plan['account'])
            save(RESULT, result)
        for key in SERVICES:
            verify(key, result['deployed'][key], plan['account'])
        contract()
        result['status'] = 'SUCCESS'
    except Exception as exc:
        result['error'] = str(exc)
        result['rollbackErrors'] = restore_pair(plan)
        result['status'] = 'ROLLED_BACK' if not result['rollbackErrors'] else 'ROLLBACK_FAILED'
        raise
    finally:
        result['finishedAt'] = now()
        save(RESULT, result)


def manual_restore(path, result_path):
    plan = load_plan(path)
    release = json.loads(Path(result_path).read_text(encoding='utf-8'))
    require(release['status'] == 'SUCCESS' and release['build'] == plan['build'], 'Expected matching successful release result')
    for key in SERVICES:
        target = release['deployed'][key]
        require({k: target[k] for k in ('image', 'commit', 'version')} == plan['candidate'][key], 'Plan/result mismatch')
        require(capture(key, plan['account']) == target, 'Current release differs; do not overwrite it')
    errors = restore_pair(plan)
    save(Path('manual-rollback.json'), {'finishedAt': now(), 'status': 'ROLLBACK_FAILED' if errors else 'RESTORED', 'errors': errors, 'restored': plan['previous']})
    require(not errors, f'Rollback incomplete: {errors}')


if __name__ == '__main__':
    if sys.argv[1:] == ['snapshot']:
        snapshot()
    elif sys.argv[1:] == ['deploy']:
        deploy()
    elif len(sys.argv) == 4 and sys.argv[1] == 'restore':
        manual_restore(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit('Usage: release.py snapshot|deploy|restore PLAN RESULT')

#!/bin/bash
set -euo pipefail
CID="$(docker run -d -e AI_STORE=fixture "${1:?Missing image}")"
trap 'docker rm -f "$CID" >/dev/null' EXIT
for i in $(seq 1 30); do
  STATUS="$(docker inspect --format '{{.State.Health.Status}}' "$CID")"
  [[ "$STATUS" == healthy ]] && break
  sleep 2
done
[[ "$STATUS" == healthy ]] || { docker logs "$CID"; exit 1; }
docker exec -i -e EXPECTED_COMMIT="$(git rev-parse HEAD)" "$CID" python - <<'PY'
import json, os, urllib.request
base='http://127.0.0.1:8000/api/ai'
with urllib.request.urlopen(base+'/health', timeout=5) as r:
    h=json.load(r)
assert h['version']=='1.0.0' and h['commit']==os.environ['EXPECTED_COMMIT']
req=urllib.request.Request(base+'/recommend',data=json.dumps({'question':'Docker Jenkins'}).encode(),headers={'Content-Type':'application/json'})
with urllib.request.urlopen(req,timeout=5) as r:
    assert json.load(r)['products'][0]['id']=='container'
print('AI Container smoke test PASSED')
PY

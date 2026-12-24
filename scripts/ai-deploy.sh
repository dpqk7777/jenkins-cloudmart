#!/bin/bash
set -Eeuo pipefail
export AWS_PAGER=""

REGION=ap-northeast-2
CLUSTER=cloudmart-cluster
SERVICE=cloudmart-ai-service
REPOSITORY=cloudmart-ai
MODE="${1:-deploy}"

log() { printf '%s\n' "$*" >&2; }
fail() { log "[ERROR] $*"; exit 1; }
trap 'rc=$?; log "[ERROR] ai-deploy.sh line ${LINENO} (exit ${rc})"' ERR

show_events() {
    aws ecs describe-services \
        --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" \
        --query 'services[0].events[0:10].[createdAt,message]' \
        --output table >&2 || true
}

log "[1] Validate deployment mode: $MODE"
[[ "$MODE" == register || "$MODE" == deploy ]] \
    || fail "Invalid deployment mode: $MODE"

log "[2] Read AI ECR image reference"
[[ -s ai-ecr-digest-ref.txt ]] || fail "Missing ai-ecr-digest-ref.txt"
IMAGE="$(cat ai-ecr-digest-ref.txt)"
log "IMAGE=$IMAGE"

log "[3] Check AWS account"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text --region "$REGION")"
[[ "$ACCOUNT" =~ ^[0-9]{12}$ ]] || fail "Invalid AWS account: $ACCOUNT"

log "[4] Validate AI ECR image"
EXPECTED_PREFIX="${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/${REPOSITORY}@sha256:"
[[ "$IMAGE" == "$EXPECTED_PREFIX"* ]] \
    || fail "Invalid ECR image: $IMAGE (expected prefix: $EXPECTED_PREFIX)"
DIGEST="${IMAGE#"$EXPECTED_PREFIX"}"
[[ "$DIGEST" =~ ^[a-f0-9]{64}$ ]] || fail "Invalid SHA256 digest: $DIGEST"
log "AI ECR image validation PASSED"

log "[5] Generate AI Task Definition JSON"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
python3 - "$IMAGE" "$ACCOUNT" "$TMP" <<'PY'
import json
import os
import sys

image, account, out = sys.argv[1:]
with open('infra/ecs/ai-taskdef-template.json', encoding='utf-8') as f:
    d = json.load(f)
d['executionRoleArn'] = d['executionRoleArn'].replace('__ACCOUNT_ID__', account)
d['taskRoleArn'] = d['taskRoleArn'].replace('__ACCOUNT_ID__', account)
c = d['containerDefinitions'][0]
c['image'] = image
if os.getenv('BEDROCK_MODEL_ID'):
    c['environment'].append({'name': 'BEDROCK_MODEL_ID', 'value': os.environ['BEDROCK_MODEL_ID']})
with open(out, 'w', encoding='utf-8') as f:
    json.dump(d, f)
PY

log "[6] Register AI Task Definition"
ARN="$(aws ecs register-task-definition --cli-input-json "file://$TMP" --region "$REGION" --query taskDefinition.taskDefinitionArn --output text)"
[[ "$ARN" == "arn:aws:ecs:${REGION}:${ACCOUNT}:task-definition/cloudmart-ai:"* ]] \
    || fail "Unexpected Task Definition ARN: $ARN"
REVISION="${ARN##*:}"
[[ "$REVISION" =~ ^[0-9]+$ ]] || fail "Invalid Task Definition revision: $REVISION"
log "TASK_DEFINITION_ARN=$ARN"

if [[ "$MODE" == register ]]; then
    printf '%s\n' "$ARN" > ai-ecs-taskdef-arn.txt
    printf '%s\n' "$IMAGE" > ai-ecs-image.txt
    # Keep stdout limited to ARN for command substitution in Day 09.
    printf '%s\n' "$ARN"
    exit 0
fi

log "[7] Update AI ECS Service"
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" \
    --task-definition "$ARN" --desired-count 1 --region "$REGION" > /dev/null

log "[8] Wait for ECS Service stabilization"
if ! aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION"; then
    show_events
    fail "AI ECS Service did not become stable"
fi
log "ECS Service stable waiter PASSED"

log "[9] Verify Task Definition and deployment state"
COMPLETED=false
for ((i=1; i<=24; i++)); do
    # One response per attempt: avoid comparing values from different snapshots.
    RESULT="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" --output json)"
    FIELDS="$(python3 -c '
import json, sys
response = json.load(sys.stdin)
services = response.get("services", [])
if len(services) != 1 or response.get("failures"):
    sys.exit("Expected exactly one ECS service and no failures")
s = services[0]
deployments = s.get("deployments", [])
p = next((d for d in deployments if d.get("status") == "PRIMARY"), {})
values = (s.get("taskDefinition"), p.get("taskDefinition"), p.get("rolloutState"), s.get("runningCount"), s.get("desiredCount"), s.get("pendingCount"), len(deployments))
print("\t".join(str(v) if v is not None else "None" for v in values))
' <<< "$RESULT")"
    IFS=$'\t' read -r ACTIVE PRIMARY STATE RUNNING DESIRED PENDING DEPLOYMENTS <<< "$FIELDS"
    log "Attempt $i/24: ACTIVE=$ACTIVE PRIMARY=$PRIMARY STATE=$STATE RUNNING=$RUNNING DESIRED=$DESIRED PENDING=$PENDING DEPLOYMENTS=$DEPLOYMENTS"
    if [[ "$PRIMARY" == "$ARN" && "$STATE" == FAILED ]]; then
        show_events
        fail "AI ECS rollout FAILED: $ARN"
    fi
    if [[ "$ACTIVE" == "$ARN" && "$PRIMARY" == "$ARN" && "$STATE" == COMPLETED \
        && "$RUNNING" == 1 && "$DESIRED" == 1 && "$PENDING" == 0 && "$DEPLOYMENTS" == 1 ]]; then
        COMPLETED=true
        break
    fi
    if (( i < 24 )); then sleep 5; fi
done

if [[ "$COMPLETED" != true ]]; then
    show_events
    fail "AI ECS deployment verification failed (expected $ARN, active $ACTIVE, state $STATE)"
fi

log "[10] Save deployment artifacts"
printf '%s\n' "$ARN" > ai-ecs-taskdef-arn.txt
printf '%s\n' "$IMAGE" > ai-ecs-image.txt
log "AI ECS Deployment SUCCESS: $ARN"
log "IMAGE=$IMAGE"
log "STATE=$STATE"

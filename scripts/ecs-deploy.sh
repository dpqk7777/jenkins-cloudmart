#!/bin/bash
set -euo pipefail
export AWS_PAGER=""
REGION=ap-northeast-2
CLUSTER=cloudmart-cluster
SERVICE=cloudmart-service
IMAGE="$(cat ecr-digest-ref.txt)"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text --region "$REGION")"
[[ "$ACCOUNT" =~ ^[0-9]{12}$ ]]
[[ "$IMAGE" =~ ^${ACCOUNT}\.dkr\.ecr\.ap-northeast-2\.amazonaws\.com/cloudmart-node@sha256:[a-f0-9]{64}$ ]]
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
sed -e "s|__IMAGE__|$IMAGE|g" -e "s|__ACCOUNT_ID__|$ACCOUNT|g" infra/ecs/taskdef-template.json > "$TMP"
ARN="$(aws ecs register-task-definition --cli-input-json "file://$TMP" --region "$REGION" --query taskDefinition.taskDefinitionArn --output text)"
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --task-definition "$ARN" --desired-count 1 --region "$REGION" --output json >/dev/null
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION"
ACTIVE="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" --query 'services[0].taskDefinition' --output text)"
[[ "$ACTIVE" == "$ARN" ]]
STATE="$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --region "$REGION" --query 'services[0].deployments[?status==`PRIMARY`].rolloutState | [0]' --output text)"
[[ "$STATE" == COMPLETED ]]
printf '%s\n' "$ARN" > ecs-taskdef-arn.txt
printf '%s\n' "$IMAGE" > ecs-image.txt

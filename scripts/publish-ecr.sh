#!/bin/bash
set -euo pipefail
export AWS_PAGER=""
REGION=ap-northeast-2
REPO="${1:-cloudmart-node}"
PREFIX="${2:-}"
[[ "$REPO" == cloudmart-node || "$REPO" == cloudmart-ai ]]
[[ "$PREFIX" == "" || "$PREFIX" == ai- ]]
ACCOUNT="$(aws sts get-caller-identity --query Account --output text --region "$REGION")"
[[ "$ACCOUNT" =~ ^[0-9]{12}$ ]]
REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
LOCAL="$(cat "${PREFIX}image-ref.txt")"
TAG="${LOCAL#*:}"
REMOTE="$REGISTRY/$REPO:$TAG"
[[ "$(docker image inspect --format '{{.Id}}' "$LOCAL")" == "$(cat "${PREFIX}image-id.txt")" ]]
export DOCKER_CONFIG="$(mktemp -d)"
trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
docker tag "$LOCAL" "$REMOTE"
docker push "$REMOTE"
DIGEST="$(aws ecr describe-images --region "$REGION" --repository-name "$REPO" --image-ids imageTag="$TAG" --query 'imageDetails[0].imageDigest' --output text)"
[[ "$DIGEST" =~ ^sha256:[a-f0-9]{64}$ ]]
printf '%s\n' "$REMOTE" > "${PREFIX}ecr-tag.txt"
printf '%s\n' "$REGISTRY/$REPO@$DIGEST" > "${PREFIX}ecr-digest-ref.txt"
printf 'Published %s\n' "$REGISTRY/$REPO@$DIGEST"

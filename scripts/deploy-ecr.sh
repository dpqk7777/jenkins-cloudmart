#!/bin/bash
set -euo pipefail
IMAGE="${1:?Missing digest reference}"
EXPECTED_ID="${2:?Missing image ID}"
[[ "$IMAGE" =~ ^[0-9]{12}\.dkr\.ecr\.ap-northeast-2\.amazonaws\.com/cloudmart-node@sha256:[a-f0-9]{64}$ ]]
[[ "$EXPECTED_ID" =~ ^sha256:[a-f0-9]{64}$ ]]
REGISTRY="${IMAGE%%/*}"
REGION=ap-northeast-2
if systemctl is-active --quiet cloudmart-node.service || systemctl is-enabled --quiet cloudmart-node.service; then
    echo 'Disable the Day 05 systemd service first.' >&2
    exit 1
fi
DATA_DIR=/opt/cloudmart-node/shared
test -w "$DATA_DIR"
if [[ -e "$DATA_DIR/store.json" ]]; then test -w "$DATA_DIR/store.json"; fi
export DOCKER_CONFIG="$(mktemp -d)"
trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"
docker pull "$IMAGE"
[[ "$(docker image inspect --format '{{.Id}}' "$IMAGE")" == "$EXPECTED_ID" ]]
if docker container inspect cloudmart-node >/dev/null 2>&1; then
    if [[ "$(docker inspect --format '{{.State.Running}}' cloudmart-node)" == true ]]; then docker stop -t 15 cloudmart-node; fi
    docker rm cloudmart-node
fi
docker run -d --pull never \
  --name cloudmart-node --restart unless-stopped \
  --user "$(id -u):$(id -g)" --publish 3000:3000 \
  --mount "type=bind,src=$DATA_DIR,dst=/data" \
  --log-opt max-size=10m --log-opt max-file=3 "$IMAGE"

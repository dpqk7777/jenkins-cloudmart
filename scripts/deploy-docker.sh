#!/bin/bash
set -euo pipefail
UPLOAD="${1:?Missing upload directory}"
[[ "$UPLOAD" =~ ^/home/deploy/jenkins-deploy/cloudmart-docker\.[a-zA-Z0-9]+$ ]]
cd "$UPLOAD"
sha256sum -c cloudmart-image.tar.gz.sha256
IMAGE="$(cat image-ref.txt)"
EXPECTED_ID="$(cat image-id.txt)"
[[ "$IMAGE" =~ ^cloudmart-node:[a-zA-Z0-9._-]+$ ]]
[[ "$EXPECTED_ID" =~ ^sha256:[a-f0-9]{64}$ ]]
if systemctl is-active --quiet cloudmart-node.service || systemctl is-enabled --quiet cloudmart-node.service; then
  echo 'Complete the one-time systemd cutover first.' >&2
  exit 1
fi
DATA_DIR=/opt/cloudmart-node/shared
test -w "$DATA_DIR"
if [[ -e "$DATA_DIR/store.json" ]]; then test -w "$DATA_DIR/store.json"; fi
docker load -i cloudmart-image.tar.gz
[[ "$(docker image inspect --format '{{.Id}}' "$IMAGE")" == "$EXPECTED_ID" ]]
if docker container inspect cloudmart-node >/dev/null 2>&1; then
  if [[ "$(docker inspect --format '{{.State.Running}}' cloudmart-node)" == true ]]; then
    docker stop -t 15 cloudmart-node
  fi
  docker rm cloudmart-node
fi
docker run -d --name cloudmart-node --restart unless-stopped \
  --user "$(id -u):$(id -g)" \
  --publish 3000:3000 \
  --mount "type=bind,src=$DATA_DIR,dst=/data" \
  --log-opt max-size=10m --log-opt max-file=3 \
  "$IMAGE"
rm -f cloudmart-image.tar.gz cloudmart-image.tar.gz.sha256 image-ref.txt image-id.txt
cd /home/deploy/jenkins-deploy
rmdir "$UPLOAD"

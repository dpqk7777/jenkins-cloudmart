#!/bin/bash
set -euo pipefail
: "${FASTAPI_DEPLOY_HOST:?Missing host}"
TARGET="deploy@${FASTAPI_DEPLOY_HOST}"
OPTS=(-o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/var/lib/jenkins/.ssh/day05_known_hosts -o HostKeyAlgorithms=ssh-ed25519)
REMOTE="$(ssh "${OPTS[@]}" "$TARGET" 'mktemp -d /home/deploy/jenkins-deploy/cloudmart-docker.XXXXXXXX')"
[[ "$REMOTE" =~ ^/home/deploy/jenkins-deploy/cloudmart-docker\.[a-zA-Z0-9]+$ ]]
scp "${OPTS[@]}" cloudmart-image.tar.gz cloudmart-image.tar.gz.sha256 image-ref.txt image-id.txt "$TARGET:$REMOTE/"
ssh "${OPTS[@]}" "$TARGET" "bash -s -- '$REMOTE'" < scripts/deploy-docker.sh

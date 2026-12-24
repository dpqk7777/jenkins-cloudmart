#!/bin/bash
set -euo pipefail
: "${FASTAPI_DEPLOY_HOST:?Missing host}"
IMAGE="$(cat ecr-digest-ref.txt)"
EXPECTED_ID="$(cat image-id.txt)"
[[ "$IMAGE" =~ ^[0-9]{12}\.dkr\.ecr\.ap-northeast-2\.amazonaws\.com/cloudmart-node@sha256:[a-f0-9]{64}$ ]]
[[ "$EXPECTED_ID" =~ ^sha256:[a-f0-9]{64}$ ]]
ssh -o BatchMode=yes -o ConnectTimeout=10 \
  -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile=/var/lib/jenkins/.ssh/day05_known_hosts \
  -o HostKeyAlgorithms=ssh-ed25519 \
  "deploy@${FASTAPI_DEPLOY_HOST}" \
  "bash -s -- '$IMAGE' '$EXPECTED_ID'" < scripts/deploy-ecr.sh

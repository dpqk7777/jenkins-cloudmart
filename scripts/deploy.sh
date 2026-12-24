#!/bin/bash
set -euo pipefail
UPLOAD="${1:?Missing upload directory}"
[[ "$UPLOAD" =~ ^/home/deploy/jenkins-deploy/cloudmart\.[a-zA-Z0-9]+$ ]]
cd "$UPLOAD"
sha256sum -c cloudmart.tar.gz.sha256
RELEASE="$(mktemp -d /opt/cloudmart-node/releases/release.XXXXXXXX)"
tar -xzf cloudmart.tar.gz -C "$RELEASE"
cd "$RELEASE"
node --check src/server.js
node --check src/store.js
node --check public/app.js
test -s build-info.json
LINK="/opt/cloudmart-node/.current-$(basename "$RELEASE")"
ln -s "$RELEASE" "$LINK"
mv -Tf "$LINK" /opt/cloudmart-node/current
sudo -n /usr/bin/systemctl restart cloudmart-node.service
systemctl is-active --quiet cloudmart-node.service
rm -f "$UPLOAD/cloudmart.tar.gz" "$UPLOAD/cloudmart.tar.gz.sha256"
rmdir "$UPLOAD"

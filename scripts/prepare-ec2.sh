#!/bin/bash
# Run as ubuntu on the application EC2 AFTER Node.js is installed system-wide.
set -euo pipefail
id deploy >/dev/null
NODE_BIN="$(command -v node)"
[[ "$NODE_BIN" == /usr/bin/node || "$NODE_BIN" == /usr/local/bin/node ]]
node -e 'if(+process.versions.node.split(".")[0]<22)process.exit(1)'
sudo install -d -m 0755 -o deploy -g deploy /opt/cloudmart-node /opt/cloudmart-node/releases
sudo install -d -m 0700 -o deploy -g deploy /opt/cloudmart-node/shared /home/deploy/jenkins-deploy
sudo tee /etc/systemd/system/cloudmart-node.service >/dev/null <<UNIT
[Unit]
Description=CloudMart Node.js education service
After=network.target
[Service]
Type=simple
User=deploy
Group=deploy
WorkingDirectory=/opt/cloudmart-node/current
Environment=PORT=3000
Environment=DATA_FILE=/opt/cloudmart-node/shared/store.json
ExecStart=$NODE_BIN /opt/cloudmart-node/current/src/server.js
Restart=on-failure
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
TEMP="$(mktemp)";trap 'rm -f "$TEMP"' EXIT
printf '%s\n' 'deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart cloudmart-node.service' > "$TEMP"
sudo visudo -cf "$TEMP"
sudo install -m 0440 -o root -g root "$TEMP" /etc/sudoers.d/cloudmart-node
sudo systemctl daemon-reload
sudo systemctl enable cloudmart-node.service
# First Jenkins deployment starts the service.

#!/usr/bin/env bash
# Install k3s: the server first, then every worker, over WireGuard (run wireguard.sh first).
# Writes /etc/rancher/k3s/config.yaml (mode 600) from nodes.txt; the join token is read from the server
# and passed over ssh stdin, never printed or saved locally. Safe to run again.
# Usage: infra/nodes/k3s.sh            (server + all workers)
#        infra/nodes/k3s.sh lab-node-1 (server must already be up; only this worker)
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

# Write config (+ optional token line from stdin) and install or restart k3s on one node.
apply() { # name ip user service install_env
  local name=$1 ip=$2 user=$3 svc=$4 env=$5 conf
  conf=$(render_k3s_config "$name")
  printf '%-12s ' "$name"
  config_with_token "$conf" |
    ssh_node "$user" "$ip" "set -e
      new=\$(cat); f=/etc/rancher/k3s/config.yaml
      sudo install -d -m 755 /etc/rancher/k3s
      changed=yes; sudo test -f \$f && [ \"\$(sudo cat \$f)\" = \"\$new\" ] && changed=no
      [ \$changed = yes ] && { printf '%s\n' \"\$new\" | sudo tee \$f > /dev/null; sudo chmod 600 \$f; }
      if ! command -v k3s > /dev/null; then
        curl -sfL https://get.k3s.io | sudo env $env sh - > /tmp/k3s-install.log 2>&1 || { tail -20 /tmp/k3s-install.log; exit 1; }
        echo \"installed \$(k3s --version | head -1 | cut -d' ' -f3)\"
      elif [ \$changed = yes ]; then
        sudo systemctl restart $svc; echo 'config changed, restarted'
      else
        echo \"unchanged (\$(k3s --version | head -1 | cut -d' ' -f3))\"
      fi
      for i in \$(seq 60); do systemctl is-active -q $svc && break; sleep 2; done
      systemctl is-active -q $svc || { echo '$svc not active'; sudo journalctl -u $svc -n 20 --no-pager; exit 1; }"
}

read -r S_NAME S_IP _ _ S_USER < <(nodes server)
if (( $# == 0 )); then
  TOKEN= apply "$S_NAME" "$S_IP" "$S_USER" k3s "INSTALL_K3S_CHANNEL=stable INSTALL_K3S_EXEC=server"
fi

VERSION=$(ssh_node "$S_USER" "$S_IP" "k3s --version | head -1 | cut -d' ' -f3")
TOKEN=$(ssh_node "$S_USER" "$S_IP" 'sudo cat /var/lib/rancher/k3s/server/node-token')
[[ -n "$TOKEN" && -n "$VERSION" ]] || { echo "server not ready (no token/version)"; exit 1; }

while read -r name ip role wg user; do
  (( $# == 0 )) || [[ " $* " == *" $name "* ]] || continue
  apply "$name" "$ip" "$user" k3s-agent "INSTALL_K3S_VERSION=$VERSION INSTALL_K3S_EXEC=agent"
done < <(nodes worker)
unset TOKEN

echo "--- nodes"
ssh_node "$S_USER" "$S_IP" 'sudo k3s kubectl get nodes -o wide'

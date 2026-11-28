#!/usr/bin/env bash
# Push wg0.conf (rendered from nodes.txt + wg-pubkeys.txt) to every server/worker node, bring wg0 up,
# then ping every peer from every node. Safe to run again: unchanged configs are left alone.
# Needs: checks/prepare.sh already run on each node (wireguard-tools + /etc/wireguard/wg0.key).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"

while read -r name ip role wg user; do
  conf=$(render_wg_conf "$name")
  printf '%-12s ' "$name"
  printf '%s\n' "$conf" | ssh_node "$user" "$ip" 'set -e
    new=$(cat); f=/etc/wireguard/wg0.conf
    if sudo test -f $f && [ "$(sudo cat $f)" = "$new" ] && systemctl is-active -q wg-quick@wg0; then
      echo "wg0 unchanged"
    else
      printf "%s\n" "$new" | sudo tee $f > /dev/null
      sudo chmod 600 $f
      sudo systemctl enable -q wg-quick@wg0
      # stop, then remove any wg0 left behind (a failed stop leaves it up and blocks the start)
      sudo systemctl stop wg-quick@wg0 || true
      sudo ip link del wg0 2> /dev/null || true
      sudo systemctl start wg-quick@wg0
      # flannel binds its VXLAN device to wg0; a recreated wg0 leaves it attached to the old one and silently breaks
      # pod traffic between nodes. Rebuild it by restarting k3s on this node.
      for svc in k3s k3s-agent; do
        if systemctl is-active -q $svc; then
          sudo ip link del flannel.1 2> /dev/null || true
          sudo systemctl restart $svc
          for i in $(seq 30); do ip link show flannel.1 > /dev/null 2>&1 && break; sleep 2; done
          echo -n "($svc restarted to rebuild flannel.1) "
        fi
      done
      echo "wg0 applied"
    fi'
done < <(nodes server worker)

echo "--- ping matrix (from row to column)"
ROWS=(); while read -r r; do ROWS+=("$r"); done < <(nodes server worker)
fail=0
for row in "${ROWS[@]}"; do
  read -r name ip role wg user <<< "$row"
  targets=$(for r in "${ROWS[@]}"; do read -r n _ _ w _ <<< "$r"; [[ $n == "$name" ]] || echo "$n:$w"; done)
  printf '%-12s ' "$name"
  out=$(ssh_node "$user" "$ip" "for t in $(echo $targets); do ping -c 1 -W 2 \${t#*:} > /dev/null && echo -n \"\${t%%:*}=ok \" || echo -n \"\${t%%:*}=FAIL \"; done")
  echo "$out"
  [[ "$out" == *FAIL* ]] && fail=1
done
echo "--- pod network (from the server to a pod on each node)"
read -r S_NAME S_IP _ _ S_USER < <(nodes server)
if ssh_node "$S_USER" "$S_IP" 'command -v k3s > /dev/null'; then
  out=$(ssh_node "$S_USER" "$S_IP" 'sleep 5; sudo k3s kubectl get pods -A -o jsonpath="{range .items[?(@.status.podIP)]}{.spec.nodeName} {.status.podIP} {.spec.hostNetwork}{\"\\n\"}{end}" |
    awk "\$3 != \"true\" && !seen[\$1]++ {print \$1, \$2}" | while read n ip; do
      ping -c 1 -W 2 $ip > /dev/null && echo -n "$n=ok " || echo -n "$n=FAIL "; done')
  echo "$S_NAME   $out"
  [[ "$out" == *FAIL* ]] && fail=1
fi
exit $fail

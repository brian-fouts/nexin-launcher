#!/usr/bin/env bash
# Tests for infra/nodes/lib.sh (node table parsing, wg0.conf and k3s config rendering).
# Run: infra/nodes/tests/test_lib.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cat > "$TMP/nodes.txt" <<'N'
# name ip role wg user
srv   10.0.0.1  server   10.100.0.1   admin
w1    10.0.0.11 worker   10.100.0.11  pi

w2    10.0.0.12 standby  10.100.0.12  pi
w3    10.0.0.13 worker   10.100.0.13
N
cat > "$TMP/keys.txt" <<'K'
# name key
srv  SRVKEY=
w1   W1KEY=
w3   W3KEY=
K
export NODES_FILE="$TMP/nodes.txt" PUBKEYS_FILE="$TMP/keys.txt"; . "$DIR/lib.sh"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has()   { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] not in output"; fails=$((fails+1)); fi; }
lacks() { if [[ "$3" != *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] should not be in output"; fails=$((fails+1)); fi; }

check "nodes: all rows, comments/blank skipped" 4 "$(nodes | wc -l | tr -d ' ')"
check "nodes: default ssh user is pi" "w3 10.0.0.13 worker 10.100.0.13 pi" "$(nodes | tail -1)"
check "nodes: role filter" "srv w1 w3" "$(nodes server worker | cut -d' ' -f1 | xargs)"
check "nodes: standby only" "w2" "$(nodes standby | cut -d' ' -f1)"
check "pubkey lookup" "W1KEY=" "$(pubkey w1)"
check "pubkey unknown is empty" "" "$(pubkey nope)"

c=$(render_wg_conf srv)
has   "wg srv: address" "Address = 10.100.0.1/24" "$c"
has   "wg srv: private key loaded on node" "PostUp = wg set %i private-key /etc/wireguard/wg0.key" "$c"
lacks "wg srv: no PrivateKey in file" "PrivateKey" "$c"
check "wg srv: one peer per other active node" 2 "$(grep -c '^\[Peer\]' <<< "$c")"
has   "wg srv: peer w1 over LAN" "PublicKey = W1KEY=
AllowedIPs = 10.100.0.11/32
Endpoint = 10.0.0.11:51820" "$c"
lacks "wg srv: no self peer" "SRVKEY=" "$c"
lacks "wg srv: standby excluded" "10.100.0.12" "$c"
c=$(render_wg_conf w1)
has   "wg w1: peers with server" "AllowedIPs = 10.100.0.1/32" "$c"
has   "wg w1: peers with w3" "AllowedIPs = 10.100.0.13/32" "$c"
render_wg_conf w2 > /dev/null 2>&1; check "wg: standby node refused" 1 $?
cp "$TMP/keys.txt" "$TMP/keys.bak"; grep -v W3KEY "$TMP/keys.bak" > "$TMP/keys.txt"
render_wg_conf srv > /dev/null 2>&1; check "wg: missing peer key is an error" 1 $?
cp "$TMP/keys.bak" "$TMP/keys.txt"

c=$(render_k3s_config srv)
has   "k3s srv: node-ip on wg" "node-ip: 10.100.0.1" "$c"
has   "k3s srv: advertise wg" "advertise-address: 10.100.0.1" "$c"
has   "k3s srv: flannel over wg0" "flannel-iface: wg0" "$c"
has   "k3s srv: tainted" "node-role.kubernetes.io/control-plane:NoSchedule" "$c"
has   "k3s srv: bundled traefik off" 'disable: ["traefik"]' "$c"
lacks "k3s srv: no server line" "server:" "$c"
lacks "k3s srv: no external ip" "node-external-ip" "$c"
c=$(render_k3s_config w3)
has   "k3s w3: joins server over wg" "server: https://10.100.0.1:6443" "$c"
has   "k3s w3: node-ip" "node-ip: 10.100.0.13" "$c"
has   "k3s w3: pi label" "workload-type=pi" "$c"
lacks "k3s w3: no taint" "node-taint" "$c"
lacks "k3s w3: no token in rendered config" "token" "$c"
render_k3s_config w2 > /dev/null 2>&1; check "k3s: standby node refused" 1 $?
TOKEN= config_with_token "a: b" > /dev/null; check "config_with_token: exit 0 without token" 0 $?
check "config_with_token: no token line without token" "a: b" "$(TOKEN= config_with_token "a: b")"
check "config_with_token: adds token" 'a: b
token: "T0K"' "$(TOKEN=T0K config_with_token "a: b")"
(set -o pipefail; TOKEN= config_with_token "a: b" | cat > /dev/null); check "config_with_token: pipefail-safe" 0 $?

# --- proxy peer, firewall and proxy-side configs
check "no proxy row: worker has no proxy peer" 0 "$(render_wg_conf w1 | grep -c NEXIN-PROXY)"
cp "$TMP/nodes.txt" "$TMP/nodes.noproxy"
echo "px    203.0.113.5 proxy    10.100.0.2   ec2-user" >> "$TMP/nodes.txt"
echo "px    PXKEY=" >> "$TMP/keys.txt"
c=$(render_wg_conf w1)
has   "proxy: worker peers with proxy endpoint" "PublicKey = PXKEY=
AllowedIPs = 10.100.0.2/32
Endpoint = 203.0.113.5:51820
PersistentKeepalive = 25" "$c"
has   "proxy: firewall chain hooked before DNAT" "iptables -t mangle -I PREROUTING -i %i -s 10.100.0.2 -j NEXIN-PROXY" "$c"
has   "proxy: only Traefik NodePort allowed" "-A NEXIN-PROXY -p tcp --dport 30080 -j ACCEPT" "$c"
has   "proxy: replies allowed" "-A NEXIN-PROXY -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT" "$c"
has   "proxy: everything else dropped" "-A NEXIN-PROXY -j DROP" "$c"
has   "proxy: rules removed on down" "PreDown = iptables -t mangle -D PREROUTING -i %i -s 10.100.0.2 -j NEXIN-PROXY" "$c"
check "proxy: every PreDown tolerates missing rules (a failing PreDown leaves wg0 up)" "" "$(grep '^PreDown' <<< "$c" | grep -v '|| true$')"
check "proxy: firewall lines precede first peer" "" "$(awk '/^\[Peer\]/{p=1} p && /^Post(Up|Down)|^PreDown/' <<< "$c")"
c=$(render_wg_conf srv)
lacks "proxy: server never peers with proxy" "PXKEY=" "$c"
lacks "proxy: server has no proxy firewall" "NEXIN-PROXY" "$c"
check "proxy: worker peers = other nodes + proxy" 3 "$(render_wg_conf w1 | grep -c '^\[Peer\]')"
c=$(render_proxy_wg_conf)
has   "proxy wg: address" "Address = 10.100.0.2/24" "$c"
has   "proxy wg: MTU fits the internet path (not AWS jumbo frames)" "MTU = 1420" "$c"
has   "proxy wg: worker w1 peer" "PublicKey = W1KEY=
AllowedIPs = 10.100.0.11/32" "$c"
has   "proxy wg: worker w3 peer" "AllowedIPs = 10.100.0.13/32" "$c"
lacks "proxy wg: no server peer" "SRVKEY=" "$c"
lacks "proxy wg: no standby peer" "10.100.0.12" "$c"
lacks "proxy wg: stores no endpoint" "Endpoint" "$c"
lacks "proxy wg: no private key in file" "PrivateKey" "$c"
c=$(render_haproxy_cfg 8008 abcdefghij0123456789XYZ)
has   "haproxy: listens on given port" "bind :8008" "$c"
has   "haproxy: requires origin secret" 'unless { req.hdr(x-origin-verify) -m str abcdefghij0123456789XYZ }' "$c"
has   "haproxy: strips secret before backend" "http-request del-header x-origin-verify" "$c"
has   "haproxy: strips Server header" "http-response del-header Server" "$c"
has   "haproxy: websocket tunnel timeout" "timeout tunnel 1h" "$c"
check "haproxy: backends = active workers" "  server w1 10.100.0.11:30080
  server w3 10.100.0.13:30080" "$(grep '^  server ' <<< "$c")"
render_haproxy_cfg 8008 'short' > /dev/null 2>&1; check "haproxy: weak secret refused" 1 $?
render_haproxy_cfg 8008 'abc def ghi jkl mno pqr' > /dev/null 2>&1; check "haproxy: secret with spaces refused" 1 $?
cp "$TMP/nodes.noproxy" "$TMP/nodes.txt"

for s in "$DIR"/*.sh "$DIR"/checks/*.sh; do bash -n "$s"; check "syntax $(basename "$s")" 0 $?; done

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

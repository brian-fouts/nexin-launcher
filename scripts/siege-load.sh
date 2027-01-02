#!/usr/bin/env bash
# Nexin Siege's load test on the Pis (docs/tech/nexin-siege.md, gate G1). Real WebSocket clients on one worker play against the real engine
# on another, inside the cluster only: an own namespace without Ingress, without secrets and without a way out, CPU and memory limited.
#
#   scripts/siege-load.sh check                       is now a good time? (no match, no CI job, both workers quiet)
#   scripts/siege-load.sh up <server node> <clients node>
#   scripts/siege-load.sh run <people> <bots> <base|hall|spread|walkers> [server options]      checks first, 60 s, prints RESULT and CLIENTS
#   scripts/siege-load.sh down                        deletes the namespace and shows that it is gone
#
# The pods use the arcade image that is already on the workers; the code under test is copied in from this checkout.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS=siege-loadtest
BUSY=${SIEGE_BUSY:-15}  # % CPU of a worker above which it isn't quiet
k() { kubectl "$@"; }

check() { # the workers to look at; fails with the reason
  local bad=0 n cpu live jobs
  jobs=$(k get pods -n circleci --no-headers --field-selector=status.phase=Running 2> /dev/null | grep -c '^ccita-' || true)
  (( jobs == 0 )) || { echo "busy: $jobs CI job(s) running"; bad=1; }
  for ns in arcade checkers holdem towerdefense; do
    while read -r pod; do
      [[ -n "$pod" ]] || continue
      # sessions with somebody connected, from the status file the SDK writes for deploys; without one, open connections
      live=$({ k exec -n "$ns" "$pod" -- sh -c 'cat /tmp/nexin-status.json 2> /dev/null || { cat /proc/net/tcp; sleep 2; echo again; cat /proc/net/tcp; }' 2> /dev/null || true; } |
        python3 -c 'import json,sys
t = sys.stdin.read()
try: print(sum(1 for s in json.loads(t)["sessions"] if s.get("connected", 1)))
except ValueError:  # open both times: not a health check
  a, b = ({" ".join(l.split()[1:3]) for l in x.splitlines() if l.split()[3:4] == ["01"]} for x in (t.split("again") + [""])[:2])
  print(len(a & b))')
      [[ "${live:-0}" == 0 ]] || { echo "busy: $live session(s) or connection(s) in $ns/$pod"; bad=1; }
    done < <(k get pods -n "$ns" --no-headers --field-selector=status.phase=Running 2> /dev/null | awk '$1 ~ /backend/ { print $1 }')
  done
  for n in "$@"; do
    cpu=$(k top node "$n" --no-headers | awk '{ sub("%", "", $3); print $3 }')
    (( cpu <= BUSY )) || { echo "busy: $n at $cpu% CPU"; bad=1; }
  done
  (( bad )) && return 1
  echo "quiet"
}

pod() { # name, node, cpu, memory
  cat << YAML
---
apiVersion: v1
kind: Pod
metadata: { name: $1, namespace: $NS, labels: { app: $1 } }
spec:
  nodeName: $2
  restartPolicy: Never
  automountServiceAccountToken: false
  enableServiceLinks: false
  terminationGracePeriodSeconds: 2
  activeDeadlineSeconds: 14400
  securityContext: { runAsNonRoot: true, runAsUser: 10001 }
  containers:
    - name: main
      image: $IMAGE
      imagePullPolicy: Never
      command: ["sleep", "14400"]
      resources: { requests: { cpu: 100m, memory: 128Mi }, limits: { cpu: "$3", memory: $4 } }
      securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }
YAML
}

case "${1:-}" in
  check) shift; check "$@" ;;
  up)
    server=${2:?server node}; clients=${3:?clients node}
    IMAGE=${SIEGE_IMAGE:-$(k get deploy -n arcade -o json | python3 -c 'import json,sys
print(max((d["metadata"]["creationTimestamp"], d["spec"]["template"]["spec"]["containers"][0]["image"]) for d in json.load(sys.stdin)["items"] if d["metadata"]["name"].startswith("arcade-backend"))[1])')}
    k create namespace $NS
    # nothing from outside the namespace gets in, nothing in it gets out
    k apply -f - << YAML
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: only-each-other, namespace: $NS }
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
  ingress: [{ from: [{ podSelector: {} }] }]
  egress: [{ to: [{ podSelector: {} }] }]
$(pod server "$server" 2 512Mi)
$(pod clients "$clients" 2 768Mi)
YAML
    k wait -n $NS --for=condition=Ready pod/server pod/clients --timeout=90s
    "$0" copy ;;
  copy)
    for p in server clients; do
      COPYFILE_DISABLE=1 tar -C "$ROOT" --exclude __pycache__ --exclude tests -cf - arcade-backend sdk/python/nexin_game |
        k exec -i -n $NS $p -- sh -c 'rm -rf /tmp/src && mkdir -p /tmp/src && tar -xf - -C /tmp/src'
    done ;;
  run)
    people=${2:?people}; bots=${3:?bots}; scene=${4:?scene}; shift 4
    check $(k get pods -n $NS -o jsonpath='{.items[*].spec.nodeName}') || exit 3
    ip=$(k get pod -n $NS server -o jsonpath='{.status.podIP}')
    py='cd /tmp/src/arcade-backend && PYTHONPATH=/tmp/src/sdk/python:. exec python -m'
    out=$(mktemp); trap 'rm -f "$out"' EXIT
    k exec -n $NS server -- sh -c "$py loadtest.siege_server --host 0.0.0.0 --people $people --bots $bots --scene $scene $*" > "$out" 2>&1 &
    job=$!
    for _ in $(seq 60); do grep -q '^Listening' "$out" && break; kill -0 $job 2> /dev/null || break; sleep 1; done
    grep -q '^Listening' "$out" || { cat "$out" >&2; exit 1; }
    k exec -n $NS clients -- sh -c "$py loadtest.siege_clients --host $ip --people $people --scene $scene" | grep '^CLIENTS' || true
    wait $job || true
    grep '^RESULT' "$out" || { tail -30 "$out" >&2; exit 1; } ;;
  down)
    k delete namespace $NS --ignore-not-found --timeout=120s
    k get namespace $NS 2>&1 || true ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac

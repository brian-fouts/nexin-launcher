#!/usr/bin/env bash
# Nexin Siege's load test on the Pis (docs/tech/nexin-siege.md, gate G1). Real WebSocket clients on one worker play against the real engine
# on another, inside the cluster only: an own namespace without Ingress, without secrets and without a way out, CPU and memory limited.
#
#   scripts/siege-load.sh check <nodes>               is now a good time? (no match, no CI job on these nodes, these quiet)
#   scripts/siege-load.sh up <server node> <clients node>...    a run takes the first of the clients' nodes that is quiet
#   scripts/siege-load.sh run <people> <bots> <base|hall|spread|walkers> [server options]      checks first, 60 s, prints RESULT and CLIENTS
#   scripts/siege-load.sh down                        deletes the namespace and shows that it is gone
#
# A run is VOID when a CI job comes to one of its nodes meanwhile. SIEGE_MAP: another map than Cinder Basin. SIEGE_MATCHES: the namespaces that must have no match (default: all).
# The clients have the smallest CPU share, so everything else on their node goes first. A run ends at once when a live match starts or a node passes 75%.
#
# The pods run the public Python image the arcade image is built on, so they need no registry key. The packages come from the arcade's
# test image on this machine (scripts/test-backend.sh builds it), the code under test from this checkout.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS=siege-loadtest
BASE=$(awk '$1 == "FROM" { print $2; exit }' "$ROOT/arcade-backend/Dockerfile")
BUSY=${SIEGE_BUSY:-15}  # % CPU of a worker above which it isn't quiet
k() { kubectl "$@"; }

ci_on() { # which of these nodes run a CI job now
  k get pods -n circleci --no-headers -o wide 2> /dev/null | awk -v want=" $* " '$1 ~ /^ccita-/ && $3 != "Succeeded" && $3 != "Completed" && index(want, " " $7 " ") { print $7 }' | sort -u | xargs
}

watch() { # file, server node, clients node, clients pod: writes down what spoils a run; ends the run when somebody starts to play or a node gets too busy
  local jobs cpu why
  while sleep 5; do
    jobs=$(ci_on "$2" "$3")
    [[ -z "$jobs" ]] || echo "a CI job came to $jobs" >> "$1"
    why=$(matches)
    cpu=$(k top node "$2" --no-headers 2> /dev/null | awk '{ sub("%", "", $3); print $3 }')
    (( ${cpu:-0} <= 75 )) || why="the server's node is at $cpu%"
    cpu=$(k top node "$3" --no-headers 2> /dev/null | awk '{ sub("%", "", $3); print $3 }')
    (( ${cpu:-0} <= 75 )) || why="the clients' node is at $cpu%"
    if [[ -n "$why" ]]; then
      echo "stopped: $why" >> "$1"
      k exec -n $NS server -- sh -c 'kill $(grep -l siege_server /proc/[0-9]*/cmdline | cut -d/ -f3) 2> /dev/null' || true
      k exec -n $NS "$4" -- sh -c 'kill $(grep -l siege_clients /proc/[0-9]*/cmdline | cut -d/ -f3) 2> /dev/null' || true
    fi
  done
}

matches() { # says which live matches have somebody in them; nothing: none
  local ns pod live
  for ns in ${SIEGE_MATCHES:-arcade checkers holdem towerdefense}; do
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
      [[ "${live:-0}" == 0 ]] || { echo "busy: $live session(s) or connection(s) in $ns/$pod"; }
    done < <(k get pods -n "$ns" --no-headers --field-selector=status.phase=Running 2> /dev/null | awk '$1 ~ /backend/ { print $1 }')
  done
}

check() { # the workers to look at; fails with the reason
  local bad=0 n cpu live jobs
  jobs=$(ci_on "$@")
  [[ -z "$jobs" ]] || { echo "busy: CI job(s) on $jobs"; bad=1; }
  live=$(matches)
  [[ -z "$live" ]] || { echo "$live"; bad=1; }
  for n in "$@"; do
    cpu=$(k top node "$n" --no-headers | awk '{ sub("%", "", $3); print $3 }')
    (( cpu <= BUSY )) || { echo "busy: $n at $cpu% CPU"; bad=1; }
  done
  (( bad )) && return 1
  echo "quiet"
}

pod() { # name, node, cpu, memory, cpu share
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
      image: $BASE
      imagePullPolicy: IfNotPresent
      command: ["sleep", "14400"]
      resources: { requests: { cpu: $5, memory: 128Mi }, limits: { cpu: "$3", memory: $4 } }
      securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }
YAML
}

case "${1:-}" in
  check) shift; check "$@" ;;
  up)
    server=${2:?server node}; : "${3:?clients node}"; shift 2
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
$(pod server "$server" 2 512Mi 1000m)
$(for n in "$@"; do pod "clients-$n" "$n" 2 768Mi 1m; done)
YAML
    k wait -n $NS --for=condition=Ready pod --all --timeout=300s
    "$0" copy ;;
  copy)
    packs=$(mktemp); trap 'rm -f "$packs"' EXIT
    for p in $(k get pods -n $NS -o name); do
      COPYFILE_DISABLE=1 tar --no-xattrs -C "$ROOT" --exclude __pycache__ --exclude tests -cf - arcade-backend sdk/python/nexin_game |
        k exec -i -n $NS $p -- sh -c 'rm -rf /tmp/src && mkdir -p /tmp/src && tar -xf - -C /tmp/src'
      k exec -n $NS $p -- test -e /tmp/packs/done && continue
      if [[ ! -s "$packs" ]]; then
        test=$(docker images --format '{{.Repository}}:{{.Tag}}' nexin-test/arcade-backend | head -1)
        "$ROOT/scripts/queue.sh" run --name "siege-load: packages" -- docker run --rm --network none --entrypoint sh "$test" -c \
          'python --version >&2; tar -cf - -C /usr/local/lib/python3.*/site-packages .' > "$packs"
      fi
      k exec -i -n $NS $p -- sh -c 'python --version; mkdir -p /tmp/packs && tar -xf - -C /tmp/packs && touch /tmp/packs/done' < "$packs"
    done ;;
  run)
    people=${2:?people}; bots=${3:?bots}; scene=${4:?scene}; shift 4
    first=$(k get pod -n $NS server -o jsonpath='{.spec.nodeName}') clients=""
    for pod in $(k get pods -n $NS --no-headers -o custom-columns=N:.metadata.name | grep '^clients-'); do
      nodes=("$first" "${pod#clients-}")
      check "${nodes[@]}" >&2 && { clients=$pod; break; }
    done
    [[ -n "$clients" ]] || exit 3
    ip=$(k get pod -n $NS server -o jsonpath='{.status.podIP}')
    py='cd /tmp/src/arcade-backend && PYTHONPATH=/tmp/src/sdk/python:/tmp/packs:. exec python -m'
    out=$(mktemp); spoilt=$(mktemp); two=""
    [[ ! "$*" =~ --matches\ [0-9]+ ]] || two=${BASH_REMATCH[0]}
    k exec -n $NS server -- sh -c "$py loadtest.siege_server --host 0.0.0.0 --people $people --bots $bots --scene $scene ${SIEGE_MAP:+--map $SIEGE_MAP} $*" > "$out" 2>&1 &
    job=$!
    for _ in $(seq 60); do grep -q '^Listening' "$out" && break; kill -0 $job 2> /dev/null || break; sleep 1; done
    grep -q '^Listening' "$out" || { cat "$out" >&2; exit 1; }
    watch "$spoilt" "${nodes[@]}" "$clients" & eye=$!
    trap 'kill $eye 2> /dev/null; rm -f "$out" "$spoilt"' EXIT
    k exec -n $NS "$clients" -- sh -c "$py loadtest.siege_clients --host $ip --people $people --scene $scene $two ${SIEGE_MAP:+--map $SIEGE_MAP}" | grep '^CLIENTS' || true
    wait $job || true
    [[ -z "$(ci_on "${nodes[@]}")" ]] || echo "a CI job came at the end" >> "$spoilt"
    if [[ -s "$spoilt" ]]; then echo "VOID $(sort -u "$spoilt" | xargs)"; fi
    grep '^RESULT' "$out" || { tail -30 "$out" >&2; exit 1; }
    [[ ! -s "$spoilt" ]] || exit 4 ;;
  down)
    k delete namespace $NS --ignore-not-found --timeout=120s
    k get namespace $NS 2>&1 || true ;;
  *) sed -n '2,13p' "$0"; exit 2 ;;
esac

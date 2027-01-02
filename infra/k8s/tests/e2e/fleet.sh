#!/usr/bin/env bash
# The game servers' fleet for real (docs/game-servers.md): the manifests of matchmaker, the fleet and its games, with their
# network rules, in a throwaway Kubernetes (k3s, the live version) in Docker. Games are played while the servers are
# updated, the router is updated and a server is evicted. Run it before changing the fleet, the drain or Kubernetes.
# Usage: infra/k8s/tests/e2e/fleet.sh      (queued like all Docker work; ~5 min; touches nothing live)
set -euo pipefail
E="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$E/../../../.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "fleet e2e" -- "$0" "$@"
K3S="${K3S_IMAGE:-rancher/k3s:v1.37.4-k3s1}"  # what the cluster runs
C=nexin-fleet-e2e-$$ T=$(mktemp -d) fails=0
dump() { # why it failed, before the cluster is thrown away
  k get pods -A -o wide; k get events -A --sort-by=.lastTimestamp | grep -v Normal | tail -15
  for d in matchmaker/db matchmaker/matchmaker-backend checkers/game-router checkers/game-backend holdem/holdem-backend towerdefense/tower-defense-backend fleet/fleet-scaler; do
    echo "-- $d"; k -n "${d%/*}" logs "deploy/${d#*/}" --all-containers --tail=15; done
  for p in ann bob cy hal tess; do echo "-- $p"; k -n e2e exec player -- sh -c "cat /tmp/$p.json /tmp/$p.log"; done
}
cleanup() { local rc=$?; if (( rc )) && docker inspect "$C" > /dev/null 2>&1; then dump 2>&1 || true; fi; docker rm -f -v "$C" > /dev/null 2>&1 || true; rm -rf "$T"; exit "$rc"; }
trap cleanup EXIT
k() { docker exec -i "$C" kubectl "$@"; }
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }
until_is() { # what seconds expected command...: waits until the command prints it
  local what=$1 left=$2 want=$3 got=; shift 3
  while :; do got=$("$@" 2> /dev/null || true); [[ "$got" == "$want" ]] && break; (( left-- > 0 )) || break; sleep 1; done
  check "$what" "$want" "$got"
}
see() { k -n e2e exec player -- cat "/tmp/$1.json" 2> /dev/null < /dev/null | jq -r "$2"; }  # player, jq filter
play() { k -n e2e exec player -- sh -c "python /e2e/play.py $1 ${2:-checkers} > /tmp/$1.log 2>&1 &"; }
flag() { k -n e2e exec player -- touch "/tmp/$1"; }
servers() { k -n "${1:-checkers}" get pods -l "app=${2:-game-backend}" -o json; }  # namespace, app
fresh() { servers "$@" | jq '[.items[] | select(.metadata.deletionTimestamp | not) | select(any(.status.conditions[]?; .type == "Ready" and .status == "True"))] | length'; }
pod_of() { # player, namespace, app -> the server they play on
  local ip; ip=$(see "$1" .server | tr - .)  # first, on its own: `k` reads stdin, in the pipe below it would eat the list
  servers "${@:2}" | jq -r --arg ip "$ip" '.items[] | select(.status.podIP == $ip) | .metadata.name'
}
alive() { # player: still connected, answers still coming
  local a b; a=$(see "$1" .pongs); sleep 4; b=$(see "$1" .pongs)
  [[ "$(see "$1" .error)" == null && "$b" -gt "$a" ]] && echo playing || echo "gone: $(see "$1" .error)"
}

echo "== images"
TAGS_FILE="$T/tags" NEXIN_QUEUE_HELD=${NEXIN_QUEUE_HELD:-e2e} "$ROOT/scripts/build-push.sh" --no-push matchmaker-backend game-backend holdem-backend tower-defense-backend > "$T/build.log" 2>&1 || { tail -20 "$T/build.log"; exit 1; }
tag() { awk -v s="$1" '$1 == s { print $2 }' "$T/tags"; }
MM=$(tag matchmaker-backend) GB=$(tag game-backend) HE=$(tag holdem-backend) TD=$(tag tower-defense-backend)
docker pull -q postgres:19-alpine > /dev/null; docker pull -q nginx:1.31.11-alpine > /dev/null; docker pull -q python:3.15-slim > /dev/null
echo "== cluster"
docker run -d --name "$C" --privileged --tmpfs /run --tmpfs /var/run "$K3S" server --disable=traefik,metrics-server --node-label=workload-type=pi \
  --kubelet-arg=eviction-hard=nodefs.available\<500Mi,imagefs.available\<500Mi --kubelet-arg=image-gc-high-threshold=100 > /dev/null
free=$(docker exec "$C" df -m /var/lib/rancher | awk 'END { print $4 }')  # Kubernetes starts nothing on a full disk
(( free > 3000 )) || { echo "only $free MB left on Docker's disk, this needs 3000: remove unused images first" >&2; exit 1; }
for _ in $(seq 60); do k get nodes 2> /dev/null | grep -q ' Ready' && break; sleep 1; done
docker save "$MM" "$GB" "$HE" "$TD" postgres:19-alpine nginx:1.31.11-alpine python:3.15-slim | docker exec -i "$C" ctr -n k8s.io images import - > /dev/null
node_ip=$(k get nodes -o json | jq -r '.items[0].status.addresses[] | select(.type == "InternalIP") | .address')

kubectl kustomize "$ROOT/infra/k8s" | MM="$MM" GB="$GB" HE="$HE" TD="$TD" NODE="$node_ip" ruby -ryaml -e '
  docs = YAML.load_stream(STDIN.read).compact.select { |d|
    ns = d["kind"] == "Namespace" ? d["metadata"]["name"] : d["metadata"]["namespace"]
    %w[matchmaker checkers holdem towerdefense fleet].include?(ns) && !%w[Ingress CronJob PersistentVolumeClaim].include?(d["kind"]) &&
      !(d["kind"] == "Deployment" && d["metadata"]["name"] =~ /^db$|frontend/) && !(d["kind"] == "RoleBinding" && d["metadata"]["name"] == "traefik") }
  docs.sort_by { |d| d["kind"] == "Namespace" ? 0 : 1 }.each { |d|
    puts d.to_yaml.gsub(%r{\S+/matchmaker-backend:\w+}, ENV["MM"]).gsub(%r{\S+/checkers-backend:\w+}, ENV["GB"]).gsub(%r{\S+/holdem-backend:\w+}, ENV["HE"]).gsub(%r{\S+/tower-defense-backend:\w+}, ENV["TD"]).gsub("10.100.0.1/32", ENV["NODE"] + "/32") }' > "$T/all.yaml"
cat > "$T/extra.yaml" <<Y
---
apiVersion: v1
kind: Pod
metadata: { name: player, namespace: e2e }
spec:
  terminationGracePeriodSeconds: 1
  containers:
    - { name: player, image: "python:3.15-slim", command: [sleep, "3600"], volumeMounts: [{ name: e2e, mountPath: /e2e }] }
  volumes: [{ name: e2e, configMap: { name: e2e } }]
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: db, namespace: matchmaker }
spec:
  selector: { matchLabels: { app: db } }
  template:
    metadata: { labels: { app: db } }
    spec:
      containers:
        - name: db
          image: postgres:19-alpine
          ports: [{ containerPort: 5432, name: postgres }]
          envFrom: [{ secretRef: { name: db-secret } }]
Y
k apply -f - < <(ruby -ryaml -e 'YAML.load_stream(File.read(ARGV[0])).each { |d| puts d.to_yaml if d["kind"] == "Namespace" }' "$T/all.yaml") > /dev/null
k -n matchmaker create secret generic db-secret --from-literal=POSTGRES_DB=nexin --from-literal=POSTGRES_USER=nexin --from-literal=POSTGRES_PASSWORD=e2e > /dev/null
k -n matchmaker create secret generic matchmaker-backend-secret --from-literal=DJANGO_SECRET_KEY=e2e-only-0123456789012345678901234567890123456789 > /dev/null
secret=e2e-only-0123456789012345678901234567890123456789
GAMES="checkers/game-backend/1/Checkers holdem/holdem-backend/2/Texas_Hold'em towerdefense/tower-defense-backend/3/Tower_Defense"
each() { local g ns be n title; for g in $GAMES; do IFS=/ read -r ns be n title <<< "$g"; "$1" "$ns" "$be" "1111111$n-1111-4111-8111-111111111111" "${title//_/ }"; done; }
secrets() { k -n "$1" create secret generic "$2-secret" --from-literal=DJANGO_SECRET_KEY="$secret" --from-literal=POSTGRES_PASSWORD=e2e \
  --from-literal=MATCHMAKING_APP_ID="$3" --from-literal=MATCHMAKING_SECRET="$secret" < /dev/null > /dev/null; }
database() { k -n matchmaker exec deploy/db -- psql -U nexin -c "create role $1 login password 'e2e'" -c "create database $1 owner $1" < /dev/null > /dev/null; }
app() { echo "{\"app_id\":\"$3\",\"secret\":\"$secret\",\"name\":\"$4\"}" | k -n matchmaker exec -i deploy/matchmaker-backend -c matchmaker-backend -- python manage.py ensure_game_app > /dev/null; }
each secrets
k create namespace e2e > /dev/null
k -n e2e create configmap e2e --from-file=play.py=/dev/stdin < "$E/play.py" > /dev/null
k apply -f - < "$T/extra.yaml" > /dev/null  # the database first: a backend that finds none backs off for a while
k -n matchmaker rollout status deploy/db --timeout=60s > /dev/null
for _ in $(seq 30); do k -n matchmaker exec deploy/db -- psql -h 127.0.0.1 -U nexin -c "select 1" > /dev/null 2>&1 && break; sleep 1; done
each database
k apply -f - < "$T/all.yaml" > /dev/null 2> "$T/apply.log" || { cat "$T/apply.log"; exit 1; }
k -n matchmaker rollout status deploy/matchmaker-backend --timeout=60s > /dev/null
each app
k -n checkers rollout status deploy/game-router --timeout=60s > /dev/null

echo "== scaling"
until_is "two servers with room are kept ready" 90 2 fresh
sleep 6  # registered with the launcher
play ann; until_is "Ann plays" 30 1 see ann 'if .pongs > 0 then 1 else .error end'
until_is "a third server starts beside hers" 40 3 fresh
play bob; until_is "Bob plays" 30 1 see bob 'if .pongs > 0 then 1 else .error end'
check "Bob is on another server" different "$([[ "$(see ann .server)" != "$(see bob .server)" ]] && echo different)"
until_is "and a fourth starts" 40 4 fresh
ann_pod=$(pod_of ann) bob_pod=$(pod_of bob)
[[ -n "$ann_pod" && -n "$bob_pod" ]] || { echo "can't tell which servers Ann [$ann_pod] and Bob [$bob_pod] are on" >&2; exit 1; }

echo "== an update while both play"
k -n checkers set env deploy/game-backend -c game-backend E2E_UPDATE=1 > /dev/null
t0=$(date +%s); k -n checkers rollout status deploy/game-backend --timeout=200s > /dev/null && rc=0 || rc=$?
check "the update finishes without waiting for the games ($(( $(date +%s) - t0 )) s)" 0 "$rc"
until_is "only the two servers with games are left of the old ones" 60 "$(printf '%s\n' "$ann_pod" "$bob_pod" | sort | xargs)" \
  bash -c "docker exec $C kubectl -n checkers get pods -l app=game-backend -o json | jq -r '.items[] | select(.metadata.deletionTimestamp) | .metadata.name' | sort | xargs"
k -n checkers rollout restart deploy/game-router > /dev/null; k -n checkers rollout status deploy/game-router --timeout=60s > /dev/null
sleep 20  # longer than the launcher keeps a server it doesn't hear from
check "Ann's game goes on" playing "$(alive ann)"
check "Bob's game goes on" playing "$(alive bob)"
play cy; until_is "Cy plays" 30 1 see cy 'if .pongs > 0 then 1 else .error end'
cy_pod=$(pod_of cy)
check "a new game goes to the new version" 1 "$(k -n checkers get pod "$cy_pod" -o json | jq -r '.spec.containers[0].env[] | select(.name == "E2E_UPDATE") | .value')"

echo "== the end of a game"
flag ann.play; until_is "moves still count on the old server: Ann's game ends" 240 true see ann '.over != null'
flag ann.leave
gone() { k -n checkers get pod "$1" > /dev/null 2>&1 && echo there || echo gone; }
until_is "her server goes away" 40 gone gone "$ann_pod"
check "Bob's game still goes on" playing "$(alive bob)"

echo "== a node drain (eviction) of Cy's server"
echo "{\"apiVersion\":\"policy/v1\",\"kind\":\"Eviction\",\"metadata\":{\"name\":\"$cy_pod\",\"namespace\":\"checkers\"}}" |
  k create --raw "/api/v1/namespaces/checkers/pods/$cy_pod/eviction" -f - > /dev/null
sleep 10; check "Cy's game goes on" playing "$(alive cy)"
flag bob.leave
until_is "two servers with room again" 40 2 fresh
echo "== Hold'em and Tower Defense: an update during a game, then its end"
until_is "Hold'em: two servers with room" 60 2 fresh holdem holdem-backend
until_is "Tower Defense: two servers with room" 60 2 fresh towerdefense tower-defense-backend
play hal holdem; play tess tower-defense
until_is "Hal plays Hold'em" 30 1 see hal 'if .pongs > 0 then 1 else .error end'
until_is "Tess plays Tower Defense" 30 1 see tess 'if .pongs > 0 then 1 else .error end'
hal_pod=$(pod_of hal holdem holdem-backend) tess_pod=$(pod_of tess towerdefense tower-defense-backend)
k -n holdem set env deploy/holdem-backend -c holdem-backend E2E_UPDATE=1 > /dev/null
k -n towerdefense set env deploy/tower-defense-backend -c tower-defense-backend E2E_UPDATE=1 > /dev/null
for d in holdem/holdem-backend towerdefense/tower-defense-backend; do
  k -n "${d%/*}" rollout status "deploy/${d#*/}" --timeout=120s > /dev/null && rc=0 || rc=$?; check "${d%/*}: the update doesn't wait for the game" 0 "$rc"
done
until_is "Hal's server is an old one, stopping" 20 yes bash -c "docker exec $C kubectl -n holdem get pod $hal_pod -o json | jq -r 'if .metadata.deletionTimestamp then \"yes\" else \"no\" end'"
until_is "Tess's too" 20 yes bash -c "docker exec $C kubectl -n towerdefense get pod $tess_pod -o json | jq -r 'if .metadata.deletionTimestamp then \"yes\" else \"no\" end'"
sleep 16
check "Hal's game goes on" playing "$(alive hal)"
check "Tess's game goes on" playing "$(alive tess)"
flag hal.play; flag tess.play
until_is "Tess's game ends" 30 over see tess .over
until_is "Hal's game ends" 150 true see hal '.over != null'
flag hal.leave; flag tess.leave
gone_in() { k -n "$1" get pod "$2" > /dev/null 2>&1 && echo there || echo gone; }
until_is "Hal's server goes away" 40 gone gone_in holdem "$hal_pod"
until_is "Tess's server goes away" 40 gone gone_in towerdefense "$tess_pod"
sql() { k -n matchmaker exec deploy/db -- psql -U nexin -d "$1" -Atc "$2" < /dev/null; }
hands="select (select count(*) from holdem_gamerecord where ended_at is not null), count(*) > 0 and count(*) = max(hand_no) from holdem_handrecord"
check "Hal's result and every hand were saved" "1|t" "$(sql holdem "$hands")"
check "Tess's game was saved as given up" conceded "$(sql towerdefense 'select outcome from tower_play')"
echo "== autoscaler log"; k -n fleet logs deploy/fleet-scaler | tail -12
if (( fails )); then
  echo "$fails failed"; exit 1
fi
echo "all passed"

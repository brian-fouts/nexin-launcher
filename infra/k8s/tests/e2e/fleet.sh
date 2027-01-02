#!/usr/bin/env bash
# The game servers for real (docs/game-servers.md): the manifests of matchmaker, the fleet and its games, with their
# network rules, in a throwaway Kubernetes (k3s, the live version) in Docker. Every match gets a server of its
# own. Games are played while servers and router are updated, a server is evicted and the launcher restarts. Run it before changing the fleet, the drain or Kubernetes.
# Usage: infra/k8s/tests/e2e/fleet.sh      (queued like all Docker work; ~5 min; touches nothing live)
set -euo pipefail
E="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$E/../../../.." && pwd)"
[[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "fleet e2e" -- "$0" "$@"
K3S="${K3S_IMAGE:-rancher/k3s:v1.37.4-k3s1}"  # what the cluster runs
C=nexin-fleet-e2e-$$ T=$(mktemp -d) fails=0
dump() { # why it failed, before the cluster is thrown away
  k get pods -A -o wide; k get events -A --sort-by=.lastTimestamp | grep -v Normal | tail -15
  for d in matchmaker/db matchmaker/matchmaker-backend matchmaker/game-router matchmaker/games-web fleet/starter; do
    echo "-- $d"; k -n "${d%/*}" logs "deploy/${d#*/}" --all-containers --tail=15; done
  k -n checkers get jobs; k -n checkers logs -l app=game-backend --tail=15 --prefix
  k -n arcade get jobs; k -n arcade logs -l app=arcade-backend --tail=15 --prefix
  for p in ann bob cy dan eve fay hal tess tim eli; do echo "-- $p"; k -n e2e exec player -- sh -c "cat /tmp/$p.json /tmp/$p.log"; done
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
pod_of() { # player, namespace, app -> the server they play on
  local ip; ip=$(see "$1" .server | tr - .)  # first, on its own: `k` reads stdin, in the pipe below it would eat the list
  servers "${@:2}" | jq -r --arg ip "$ip" '.items[] | select(.status.podIP == $ip) | .metadata.name'
}
alive() { # player: still connected, answers still coming
  local a b; a=$(see "$1" .pongs); sleep 4; b=$(see "$1" .pongs)
  [[ "$(see "$1" .error)" == null && "$b" -gt "$a" ]] && echo playing || echo "gone: $(see "$1" .error)"
}

echo "== images"
TAGS_FILE="$T/tags" NEXIN_QUEUE_HELD=${NEXIN_QUEUE_HELD:-e2e} "$ROOT/scripts/build-push.sh" --no-push matchmaker-backend game-backend holdem-backend tower-defense-backend arcade-backend > "$T/build.log" 2>&1 || { tail -20 "$T/build.log"; exit 1; }
tag() { awk -v s="$1" '$1 == s { print $2 }' "$T/tags"; }
MM=$(tag matchmaker-backend) GB=$(tag game-backend) HE=$(tag holdem-backend) TD=$(tag tower-defense-backend) AR=$(tag arcade-backend)
PAGES=""
for p in checkers/game holdem/holdem tower-defense/tower-defense arcade/arcade; do  # stand-ins: the game's own nginx.conf, where its image has it, and a page that says whose it is
  img=e2e.local/${p%/*}-frontend:1; d="$T/page-${p%/*}"; mkdir -p "$d/assets"; echo "page of ${p%/*}" > "$d/index.html"; echo "asset" > "$d/assets/a-12345678.js"
  cp "$ROOT/${p#*/}-frontend/nginx.conf" "$d/default.conf"
  printf 'FROM scratch\nCOPY index.html /usr/share/nginx/html/index.html\nCOPY assets /usr/share/nginx/html/assets\nCOPY default.conf /etc/nginx/conf.d/default.conf\n' > "$d/Dockerfile"
  docker build -q -t "$img" "$d" > /dev/null; PAGES="$PAGES $img"
done
docker pull -q postgres:19-alpine > /dev/null; docker pull -q nginx:1.31.11-alpine > /dev/null; docker pull -q python:3.15-slim > /dev/null
echo "== cluster"
docker run -d --name "$C" --privileged --tmpfs /run --tmpfs /var/run "$K3S" server --disable=traefik,metrics-server --node-label=workload-type=pi \
  --kubelet-arg=eviction-hard=nodefs.available\<500Mi,imagefs.available\<500Mi --kubelet-arg=image-gc-high-threshold=100 > /dev/null
free=$(docker exec "$C" df -m /var/lib/rancher | awk 'END { print $4 }')  # Kubernetes starts nothing on a full disk
(( free > 3000 )) || { echo "only $free MB left on Docker's disk, this needs 3000: remove unused images first" >&2; exit 1; }
for _ in $(seq 60); do k get nodes 2> /dev/null | grep -q ' Ready' && break; sleep 1; done
docker save "$MM" "$GB" "$HE" "$TD" "$AR" $PAGES postgres:19-alpine nginx:1.31.11-alpine python:3.15-slim | docker exec -i "$C" ctr -n k8s.io images import - > /dev/null
node_ip=$(k get nodes -o json | jq -r '.items[0].status.addresses[] | select(.type == "InternalIP") | .address')

kubectl kustomize "$ROOT/infra/k8s" | MM="$MM" GB="$GB" HE="$HE" TD="$TD" AR="$AR" NODE="$node_ip" ruby -ryaml -e '
  docs = YAML.load_stream(STDIN.read).compact.select { |d|
    ns = d["kind"] == "Namespace" ? d["metadata"]["name"] : d["metadata"]["namespace"]
    (%w[matchmaker checkers holdem towerdefense arcade fleet].include?(ns) || d["metadata"]["name"] == "starter-nodes") && !%w[Ingress PersistentVolumeClaim].include?(d["kind"]) && (d["kind"] != "CronJob" || d.dig("metadata", "labels", "nexin.io/title")) &&
      !(d["kind"] == "Deployment" && d["metadata"]["name"] =~ /^db$|frontend/) && !(d["kind"] == "RoleBinding" && d["metadata"]["name"] == "traefik") }
  docs.sort_by { |d| d["kind"] == "Namespace" ? 0 : 1 }.each { |d|
    puts d.to_yaml.gsub(%r{\S+/matchmaker-backend:\w+}, ENV["MM"]).gsub(%r{\S+/checkers-backend:\w+}, ENV["GB"]).gsub(%r{\S+/holdem-backend:\w+}, ENV["HE"]).gsub(%r{\S+/tower-defense-backend:\w+}, ENV["TD"]).gsub(%r{\S+/arcade-backend:\w+}, ENV["AR"]).gsub(%r{\S+/(checkers|holdem|tower-defense|arcade)-frontend:\w+}, "e2e.local/\\1-frontend:1").gsub("10.100.0.1/32", ENV["NODE"] + "/32") }' > "$T/all.yaml"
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
# two of the arcade's games: one that needs more than the others, one that needs less
k -n arcade create secret generic arcade-backend-secret --from-literal=DJANGO_SECRET_KEY="$secret" --from-literal=NEXIN_TANKS_APP_ID=11111114-1111-4111-8111-111111111111 \
  --from-literal=NEXIN_TANKS_SECRET="$secret" --from-literal=EEN_APP_ID=11111115-1111-4111-8111-111111111111 --from-literal=EEN_SECRET="$secret" > /dev/null
k create namespace e2e > /dev/null
k -n e2e create configmap e2e --from-file=play.py=/dev/stdin < "$E/play.py" > /dev/null
k apply -f - < "$T/extra.yaml" > /dev/null  # the database first: a backend that finds none backs off for a while
k -n matchmaker rollout status deploy/db --timeout=60s > /dev/null
for _ in $(seq 30); do k -n matchmaker exec deploy/db -- psql -h 127.0.0.1 -U nexin -c "select 1" > /dev/null 2>&1 && break; sleep 1; done
each database
k apply -f - < "$T/all.yaml" > /dev/null 2> "$T/apply.log" || { cat "$T/apply.log"; exit 1; }
k -n matchmaker rollout status deploy/matchmaker-backend --timeout=60s > /dev/null
each app; app - - 11111114-1111-4111-8111-111111111111 "Nexin Tanks"; app - - 11111115-1111-4111-8111-111111111111 Een
k -n matchmaker rollout status deploy/game-router --timeout=60s > /dev/null

echo "== the pages of all games, from one server"
k -n matchmaker rollout status deploy/games-web --timeout=60s > /dev/null || fails=$((fails+1))
page() { k -n e2e exec player -- python -c 'import sys, urllib.request as u, urllib.error
try: r = u.urlopen(u.Request("http://games-web.matchmaker" + sys.argv[2], headers={"Host": sys.argv[1]}), timeout=5); print(r.status, r.read().decode().strip())
except urllib.error.HTTPError as e: print(e.code)' "$1" "$2" < /dev/null; }
for h in "checkers checkers" "game checkers" "holdem holdem" "towerdefense tower-defense" "arcade arcade"; do
  check "${h% *}.loki-console.com: its own page" "200 page of ${h#* }" "$(page "${h% *}.loki-console.com" /)"
done
check "a game's files" "200 asset" "$(page arcade.loki-console.com /assets/a-12345678.js)"
check "another host gets nothing" 404 "$(page other.example.com /)"

echo "== Checkers on demand"
notes() { k -n checkers get cronjob game-backend -o json | jq -r ".metadata.annotations[\"nexin.io/$1\"] // \"-\""; }
matches() { servers | jq '[.items[] | select(.metadata.labels["nexin.io/match"] == "true" and (.status.phase | IN("Pending", "Running")))] | length'; }
published() { # the settings new matches get, E2E_UPDATE's value or "first"
  notes ready | jq -r '.template.spec.containers[0].env | map(select(.name == "E2E_UPDATE") | .value) | first // "first"'; }
env_of() { k -n checkers get pod "$1" -o json | jq -r '.spec.containers[0].env[] | select(.name == "E2E_UPDATE") | .value'; }
change() { # E2E_UPDATE's new value: a deploy
  k -n checkers patch cronjob game-backend --type=json -p "[{\"op\":\"add\",\"path\":\"/spec/jobTemplate/spec/template/spec/containers/0/env/0\",\"value\":{\"name\":\"E2E_UPDATE\",\"value\":\"$1\"}}]" < /dev/null > /dev/null; }
plays() { until_is "$2" "${3:-30}" 1 see "$1" 'if .pongs > 0 then 1 else .error end'; echo "     $1's game started in $(see "$1" .start_seconds) s"; }
until_is "the first version is published" 90 first published
check "and nothing runs for it" 0 "$(matches)"
play ann; plays ann "Ann plays"
play bob; plays bob "Bob plays"
check "Bob is on another server" different "$([[ "$(see ann .server)" != "$(see bob .server)" ]] && echo different)"
check "one server per match, none spare" 2 "$(matches)"
ann_pod=$(pod_of ann) bob_pod=$(pod_of bob)
[[ -n "$ann_pod" && -n "$bob_pod" ]] || { echo "can't tell which servers Ann [$ann_pod] and Bob [$bob_pod] are on" >&2; exit 1; }

echo "== an update while both play"
t0=$(date +%s); change 1
until_is "the update is published without waiting for the games" 90 1 published
echo "     after $(( $(date +%s) - t0 )) s"
k -n matchmaker rollout restart deploy/game-router > /dev/null; k -n matchmaker rollout status deploy/game-router --timeout=60s > /dev/null
k -n fleet rollout restart deploy/starter > /dev/null; k -n fleet rollout status deploy/starter --timeout=60s > /dev/null
play cy; plays cy "Cy plays"
cy_pod=$(pod_of cy)
check "a new game gets the new version" 1 "$(env_of "$cy_pod")"
check "Ann's server was not touched" "" "$(env_of "$ann_pod")"
check "Ann's game goes on" playing "$(alive ann)"
check "Bob's game goes on" playing "$(alive bob)"

echo "== a broken update"
k -n checkers annotate --overwrite cronjob game-backend 'nexin.io/publish=["false"]' > /dev/null; change 2
failed() { [[ "$(notes failed-image)" == "$GB" ]] && echo failed; }
until_is "it is noticed" 120 failed failed
play dan; plays dan "a game still starts"
check "on the version before" 1 "$(env_of "$(pod_of dan)")"

echo "== the launcher restarts"
k -n matchmaker rollout restart deploy/matchmaker-backend > /dev/null; k -n matchmaker rollout status deploy/matchmaker-backend --timeout=60s > /dev/null
play eve; plays eve "Checkers is still offered, and starts"
check "Ann's game still goes on" playing "$(alive ann)"

echo "== the end of a game"
flag ann.play; until_is "moves still count on the old server: Ann's game ends" 240 true see ann '.over != null'
flag ann.leave
stopped() { # namespace, pod: nothing of it runs any more (a finished Job's pod stays listed a while)
  k -n "$1" get pod "$2" -o json 2> /dev/null | jq -r 'if (.status.phase | IN("Succeeded", "Failed")) then "stopped" else "runs" end' | grep . || echo stopped; }
until_is "her server stops by itself" 40 stopped stopped checkers "$ann_pod"
check "Bob's game still goes on" playing "$(alive bob)"

echo "== a node drain (eviction) of Cy's server"
echo "{\"apiVersion\":\"policy/v1\",\"kind\":\"Eviction\",\"metadata\":{\"name\":\"$cy_pod\",\"namespace\":\"checkers\"}}" |
  k create --raw "/api/v1/namespaces/checkers/pods/$cy_pod/eviction" -f - > /dev/null
sleep 10; check "Cy's game goes on" playing "$(alive cy)"
flag cy.leave

echo "== no room, and a server nobody uses"
before=$(matches)
ask() { k -n matchmaker exec deploy/matchmaker-backend -c matchmaker-backend -- python -c 'import sys, urllib.request as u
try: print(u.urlopen(u.Request("http://starter.fleet:8080/start", b"{\"title\": \"%s\"}" % sys.argv[1].encode()), timeout=10).status)
except u.HTTPError as e: print(e.code)' "$1" < /dev/null; }
check "only titles start" 404 "$(ask checkers/game-frontend)"
check "a start nobody uses" 200 "$(ask checkers/game-backend)"
until_is "stops after a minute" 110 "$before" matches
k -n fleet set env deploy/starter CPU_BUDGET=100 > /dev/null; k -n fleet rollout status deploy/starter --timeout=60s > /dev/null
play fay; until_is "Start says that all servers are busy" 30 true see fay '.error // "" | contains("All game servers are busy")'
for p in bob cy dan eve; do flag $p.leave; done

echo "== Hold'em and Tower Defense: an update during a match, then its end"
k -n fleet set env deploy/starter CPU_BUDGET=8000 > /dev/null; k -n fleet rollout status deploy/starter --timeout=60s > /dev/null
ready() { k -n "$1" get cronjob "$2" -o json | jq -r '.metadata.annotations["nexin.io/ready"] // "{}" | fromjson | [.template.spec.containers[0].env[]? | select(.name == "E2E_UPDATE")] | length'; }
play hal holdem; play tess tower-defense; plays hal "Hal plays Hold'em"; plays tess "Tess plays Tower Defense"
hal_pod=$(pod_of hal holdem holdem-backend) tess_pod=$(pod_of tess towerdefense tower-defense-backend)
for d in holdem/holdem-backend towerdefense/tower-defense-backend; do
  k -n "${d%/*}" patch cronjob "${d#*/}" --type=json -p '[{"op":"add","path":"/spec/jobTemplate/spec/template/spec/containers/0/env/-","value":{"name":"E2E_UPDATE","value":"1"}}]' < /dev/null > /dev/null
done
until_is "holdem: the update doesn't wait for the match" 90 1 ready holdem holdem-backend
until_is "towerdefense: neither" 90 1 ready towerdefense tower-defense-backend
check "Hal's match goes on" playing "$(alive hal)"
check "Tess's match goes on" playing "$(alive tess)"
flag hal.play; flag tess.play
until_is "Tess's game ends" 30 over see tess .over
until_is "Hal's game ends" 150 true see hal '.over != null'
flag hal.leave; flag tess.leave
until_is "Hal's server stops" 40 stopped stopped holdem "$hal_pod"
until_is "Tess's server stops" 40 stopped stopped towerdefense "$tess_pod"
sql() { k -n matchmaker exec deploy/db -- psql -U nexin -d "$1" -Atc "$2" < /dev/null; }
hands="select (select count(*) from holdem_gamerecord where ended_at is not null), count(*) > 0 and count(*) = max(hand_no) from holdem_handrecord"
check "Hal's result and every hand were saved" "1|t" "$(sql holdem "$hands")"
check "Tess's game was saved as given up" conceded "$(sql towerdefense 'select outcome from tower_play')"
echo "== the arcade: one image, a server per match that knows only its game"
until_is "both games are announced" 60 2 sql nexin "select count(*) from api_title where name like 'arcade/arcade-backend/%'"
play tim nexin-tanks; play eli een; plays tim "Tim plays Nexin Tanks"; plays eli "Eli plays Een"
tim_pod=$(pod_of tim arcade arcade-backend) eli_pod=$(pod_of eli arcade arcade-backend)
what() { k -n arcade get pod "$1" -o json | jq -r '.spec.containers[0] | (.env[] | select(.name == "NEXIN_GAME") | .value) + " " + .resources.requests.cpu'; }
check "each with its own game and CPU" "nexin-tanks 200m|een 50m" "$(what "$tim_pod")|$(what "$eli_pod")"
check "Tim's match goes on" playing "$(alive tim)"
flag tim.leave; flag eli.leave
until_is "a match everybody left ends, and its server stops" 170 stopped stopped arcade "$tim_pod"
until_is "the other one too" 30 stopped stopped arcade "$eli_pod"
echo "== starter log"; k -n fleet logs deploy/starter | tail -12
if (( fails )); then
  echo "$fails failed"; exit 1
fi
echo "all passed"

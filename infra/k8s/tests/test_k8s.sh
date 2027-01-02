#!/usr/bin/env bash
# Tests for infra/k8s: rendered manifests, the ECR refresh script and apply.sh's secret handling.
# Run: infra/k8s/tests/test_k8s.sh   (offline: needs kubectl and ruby, no cluster)
set -u
K="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
PFX=; check() { if [[ "$2" == "$3" ]]; then echo "ok   $PFX$1"; else echo "FAIL $PFX$1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT

kubectl kustomize "$K" > "$T/all.yaml" 2> "$T/err" || { echo "FAIL kustomize: $(cat "$T/err")"; exit 1; }
ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/all.yaml" > "$T/all.json"
J="$T/all.json"; q() { jq -r "$@" "$J"; }
PODS='.[] | select(.kind == "Deployment" or .kind == "CronJob") | {kind, name: .metadata.name, ns: .metadata.namespace, spec: (.spec.template.spec // .spec.jobTemplate.spec.template.spec)}'

FLEETS=$(jq -r '[.[].deployment | tojson] | join(",")' "$K/fleet/fleets.json")  # the autoscaled game servers (docs/game-servers.md)
manifest_checks() { # the rendered tree in $J; run on the tree as committed and on a tree after a release switch-over
check "no Secrets in git-rendered manifests" 0 "$(q '[.[] | select(.kind == "Secret")] | length')"
check "every image pinned (no :latest, no bare names)" "" \
  "$(q "$PODS | .spec | (.containers + (.initContainers // []))[] | .image | select(test(\":latest$\") or (test(\":\") | not))")"
check "ECR images come from loadstone-gaming" "" \
  "$(q "$PODS | .spec.containers[].image | select(test(\"dkr.ecr\")) | select(test(\"/loadstone-gaming/\") | not)")"
check "only Postgres and its backup may run on the control plane" "db db-backup" \
  "$(q "$PODS | select(.spec.tolerations // [] | map(.key) | index(\"node-role.kubernetes.io/control-plane\")) | .name" | xargs)"
check "Postgres pinned to orangepi5b" "orangepi5b" "$(q "$PODS | select(.name == \"db\") | .spec.nodeSelector[\"kubernetes.io/hostname\"]")"
# Nightly matchmaker DB backup (docs/tech/player-feedback.md F12)
BK='.[] | select(.kind == "CronJob" and .metadata.name == "db-backup")'
BKP="$BK | .spec.jobTemplate.spec.template.spec"
check "db-backup: matchmaker namespace, nightly, never overlapping" "matchmaker 30 3 * * * Forbid" \
  "$(q "$BK | \"\\(.metadata.namespace) \\(.spec.schedule) \\(.spec.concurrencyPolicy)\"")"
check "db-backup: backoffLimit 2, retries are new pods" "2 Never" \
  "$(q "$BK | \"\\(.spec.jobTemplate.spec.backoffLimit) \\(.spec.jobTemplate.spec.template.spec.restartPolicy)\"")"
check "db-backup: on the master next to Postgres" "orangepi5b" "$(q "$BKP | .nodeSelector[\"kubernetes.io/hostname\"]")"
check "db-backup: requests 50m/64Mi, limit 256Mi" "50m 64Mi 256Mi" \
  "$(q "$BKP | .containers[0].resources | \"\\(.requests.cpu) \\(.requests.memory) \\(.limits.memory)\"")"
check "matchmaker-backend: requests.cpu = measured p95 51m x 1.2 (rejoin.md P6), limit 512Mi" "62m 192Mi 512Mi" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "matchmaker-backend") | .spec.template.spec.containers[] | select(.name == "matchmaker-backend") | .resources | "\(.requests.cpu) \(.requests.memory) \(.limits.memory)"')"
check "db-backup: keeps 7" "7" "$(q "$BKP | .containers[0].env[] | select(.name == \"KEEP\") | .value")"
check "db-backup: password from db-secret, never inline" "db-secret POSTGRES_PASSWORD" \
  "$(q "$BKP | .containers[0].env[] | select(.name == \"PGPASSWORD\") | \"\\(.valueFrom.secretKeyRef.name) \\(.valueFrom.secretKeyRef.key)\"")"
check "db-backup: no inline credential values" "" \
  "$(q "$BKP | .containers[0].env[] | select(.name | test(\"PASS|USER|DATABASE\")) | select(.value != null) | .name")"
check "db-backup: dumps to the master's eMMC (hostPath, not a Pi SD card)" "/var/backups/nexin-db DirectoryOrCreate" \
  "$(q "$BKP | .volumes[] | select(.name == \"backups\") | \"\\(.hostPath.path) \\(.hostPath.type)\"")"
check "db-backup: same Postgres image as the server" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "db") | .spec.template.spec.containers[0].image')" \
  "$(q "$BKP | .containers[0].image")"
check "db-backup: checks the dump before pruning, prunes past KEEP" "1" \
  "$(q "$BKP | .containers[0].args[0]" | awk '/pg_restore --list/{l=NR} /tail -n/{t=NR} END{print (l && t && l < t) ? 1 : 0}')"
# The real script with fake Postgres tools: a dump per database, 7 kept of each (2026-12-26: only nexin was backed up)
BK_DIR=$(mktemp -d "$T/backups.XXXXXX"); mkdir -p "$T/bkbin"
printf '#!/bin/sh\nprintf "holdem\\nnexin\\n"\n' > "$T/bkbin/psql"
printf '#!/bin/sh\necho "$4" > "$3"\n' > "$T/bkbin/pg_dump"
printf '#!/bin/sh\nexit 0\n' > "$T/bkbin/pg_restore"
printf '#!/bin/sh\n[ -e "$TRIED" ] || { : > "$TRIED"; exit 2; }\n' > "$T/bkbin/pg_isready"  # refused once, then up
printf '#!/bin/sh\nexit 0\n' > "$T/bkbin/sleep"
chmod +x "$T/bkbin/"*
for i in 1 2 3 4 5 6 7 8; do touch -t "20260101010$i" "$BK_DIR/nexin-2026010$i-000000.dump"; done
TRIED="$BK_DIR/tried" PATH="$T/bkbin:$PATH" KEEP=7 sh -c "$(q "$BKP | .containers[0].args[0]" | sed "s#/backups#$BK_DIR#g")" > "$T/bk.out" 2>&1
check "db-backup: dumps every database, keeps 7 of each" "1 7" \
  "$(ls "$BK_DIR"/holdem-*.dump | wc -l | tr -d ' ') $(ls "$BK_DIR"/nexin-*.dump | wc -l | tr -d ' ')"
check "db-backup: a database that refuses at first is waited for" "yes" "$([[ -e "$BK_DIR/tried" ]] && ls "$BK_DIR"/holdem-*.dump > /dev/null && echo yes)"
for claim in postgres-data postgres-19; do  # the old one is the way back from the Postgres 19 move
check "Postgres volume $claim keeps data when the claim goes" "Retain" \
  "$(q '(.[] | select(.kind == "PersistentVolumeClaim" and .metadata.name == "'"$claim"'") | .spec.storageClassName) as $c | .[] | select(.kind == "StorageClass" and .metadata.name == $c) | .reclaimPolicy')"
done
check "Postgres runs on its own version's volume, at the image's own path" "postgres-19 /var/lib/postgresql /var/lib/postgresql/19/docker 19" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "db") | .spec.template.spec | "\(.volumes[] | select(.name == "data") | .persistentVolumeClaim.claimName) \(.containers[0].volumeMounts[] | select(.name == "data") | .mountPath) \(.containers[0].env[] | select(.name == "PGDATA") | .value) \(.containers[0].image | capture("postgres:(?<v>[0-9]+)") | .v)"')"
check "all other workloads on the Pis" "" \
  "$(q "$PODS | select(.name != \"db\" and .name != \"db-backup\") | select(.spec.nodeSelector[\"workload-type\"] != \"pi\") | .name")"
check "app pods pull with ecr-registry" "" \
  "$(q "$PODS | select(.spec.containers[0].image | test(\"dkr.ecr\")) | select((.spec.imagePullSecrets // []) | map(.name) | index(\"ecr-registry\") | not) | .name")"
# A backend is <name>-backend, or one release of it: <name>-backend-<tag> (release-based deploys, docs/deploys.md)
BACKEND='test("backend(-[0-9a-f]{7,40})?$")'
check "backends that always run: launcher, tower defense, holdem, arcade" "4" \
  "$(q "[.[] | select(.kind == \"Deployment\" and (.metadata.name | $BACKEND)) | .metadata.labels.app // .metadata.name] | unique | length")"
check "backends that aren't a fleet: single replica, replaced not rolled" "2 1 Recreate" \
  "$(q "[.[] | select(.kind == \"Deployment\" and (.metadata.name | $BACKEND) and (.metadata.name | IN($FLEETS) | not))] | \"\([map(.metadata.labels.app // .metadata.name) | unique[]] | length) \(map(\"\(.spec.replicas) \(.spec.strategy.type)\") | unique | join(\"|\"))\"")"
check "backend probes send Host: localhost (ALLOWED_HOSTS)" "" \
  "$(q "$PODS | select(.name | $BACKEND) | .spec.containers[0] | (.readinessProbe, .livenessProbe) | select(.) | select(.httpGet.httpHeaders[0].value != \"localhost\") | .httpGet.path")"
check "game-backend: CPU limit 1000m (bot search), requests 100m/128Mi (one match: 73Mi measured), memory limit 512Mi (checkers-lobby R1)" \
  "1000m 512Mi 100m 128Mi" \
  "$(q "$PODS | select(.name == \"game-backend\") | .spec.containers[0].resources | \"\\(.limits.cpu) \\(.limits.memory) \\(.requests.cpu) \\(.requests.memory)\"")"
FLEET_POD='.[] | select(.kind == "Deployment" and (.metadata.name | IN('$FLEETS'))) | .spec.template.spec as $s | $s.containers[0] as $c | ($c.env | map({(.name): .value}) | add) as $e'
fq() { q "$FLEET_POD | $1" | sort -u; }  # $s: the pod, $c: its server, $e: its settings
check "fleets: new games are started on the pod's own address, in-cluster" "$(jq -r '.[] | "http://$(POD_IP):\(.port)/internal/ $(POD_IP) yes"' "$K/fleet/fleets.json" | sort)" \
  "$(fq '[$e.CONTROL_URL, $e.NEXIN_POD_IP, (if ($e.ALLOWED_HOSTS | endswith(",$(POD_IP)")) then "yes" else "no" end)] | join(" ")')"
# Games that start on demand (docs/game-servers.md): a suspended CronJob is the template of their servers
TITLES=$(jq -c '[.[] | select(.kind == "CronJob" and .metadata.labels["nexin.io/title"]) | {namespace: .metadata.namespace, deployment: .metadata.name, port: .spec.jobTemplate.spec.template.spec.containers[0].ports[0].containerPort}]' "$J")
SERVED=$(jq -c --argjson t "$TITLES" '. + $t' "$K/fleet/fleets.json")  # every game with a router
TITLE_POD='.[] | select(.kind == "CronJob" and .metadata.labels["nexin.io/title"]) | .metadata as $m | .spec as $cj | $cj.jobTemplate.spec as $j | $j.template.spec as $s | $s.containers[0] as $c | ($c.env | map({(.name): .value}) | add) as $e'
tq() { q "$TITLE_POD | $1" | sort -u; }
check "titles: checkers" "checkers/game-backend" "$(jq -r '.[] | "\(.namespace)/\(.deployment)"' <<< "$TITLES")"
check "titles: never run by themselves" "true" "$(tq '$cj.suspend')"
check "titles: a crashed match is not started again, a finished one is cleaned up" "0 Never Failed 120" "$(tq '"\($j.backoffLimit) \($s.restartPolicy) \($j.podReplacementPolicy) \($j.ttlSecondsAfterFinished)"')"
check "titles: no time limit on a match (they may last for days)" "null null" "$(tq '"\($j.activeDeadlineSeconds) \($s.activeDeadlineSeconds)"')"
check "titles: nothing runs before the server at each start (migrate is in the publish command)" "null yes" \
  "$(tq '"\($s.initContainers) \(if ($m.annotations["nexin.io/publish"] | fromjson | join(" ") | contains("migrate --noinput && python manage.py announce " + $m.namespace + "/" + $m.name)) then "yes" else "no" end)"')"
check "titles: one match on the pod's own address, and a stopping server waits for it" "1 \$(POD_IP) http://\$(POD_IP)/internal/ python -m nexin_game.drain 604800 30" \
  "$(tq '[$e.NEXIN_CAPACITY, $e.NEXIN_POD_IP, ($e.CONTROL_URL | sub(":[0-9]+/"; "/")), $c.lifecycle.preStop.exec.command[], $s.terminationGracePeriodSeconds, $c.livenessProbe.terminationGracePeriodSeconds] | map(tostring) | join(" ")')"
check "titles: players reach a server only through its own address" "" \
  "$(q --argjson t "$TITLES" '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.backend.service.name | IN($t[].deployment)) | .path')"
for host in game.loki-console.com checkers.loki-console.com; do
  check "ingress $host: /p/ -> the match's server, / -> game-frontend" "/p/=game-router /=game-frontend" \
    "$(q ".[] | select(.kind == \"Ingress\") | .spec.rules[] | select(.host == \"$host\") | [.http.paths[] | \"\(.path)=\(.backend.service.name)\"] | join(\" \")")"
done
START_NS=$(q '.[] | select(.kind == "Deployment" and .metadata.name == "starter") | .spec.template.spec.containers[0].env[] | select(.name == "NAMESPACES") | .value')
check "starter: knows every title's namespace" "$(jq -r '[.[].namespace] | unique | join(",")' <<< "$TITLES")" "$START_NS"
check "starter: two of them" 2 "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "starter") | .spec.replicas')"
check "starter: may only start and remove servers, in those namespaces" "$(tr , '\n' <<< "$START_NS" | sed 's/$/ batch:cronjobs:get,list,patch batch:jobs:list,create,delete :pods:list/')" \
  "$(q '.[] | select(.kind == "Role" and .metadata.name == "starter") | .metadata.namespace + " " + ([.rules[] | "\(.apiGroups[0]):\(.resources | join("+")):\(.verbs | join(","))"] | join(" "))')"
check "starter: cluster-wide it may only list nodes" '[{"apiGroups":[""],"resources":["nodes"],"verbs":["list"]}]' "$(q -c '.[] | select(.kind == "ClusterRole" and .metadata.name == "starter-nodes") | .rules')"
check "starter: only the launcher reaches it" '["matchmaker","matchmaker-backend",8080]' \
  "$(q -c '.[] | select(.kind == "NetworkPolicy" and .metadata.name == "starter") | .spec.ingress[] | [.from[0].namespaceSelector.matchLabels["kubernetes.io/metadata.name"], .from[0].podSelector.matchLabels.app, .ports[0].port]')"
check "starter: the launcher may reach it" 1 "$(q '[.[] | select(.kind == "NetworkPolicy" and .metadata.name == "matchmaker-backend-outgoing") | .spec.egress[] | select(.to[0].podSelector.matchLabels.app == "starter")] | length')"
check "fleets: one game per server" "1" "$(fq '$e.NEXIN_CAPACITY')"
check "fleets: a stopping server waits for its game, up to a week" "python -m nexin_game.drain 604800 /tmp/nexin-drain /tmp/nexin-status.json" \
  "$(fq '[$c.lifecycle.preStop.exec.command[], $s.terminationGracePeriodSeconds, $e.NEXIN_DRAIN_FILE, $e.NEXIN_STATUS_FILE] | join(" ")')"
check "fleets: ... but a hung one is restarted in 30 s" "30" "$(fq '$c.livenessProbe.terminationGracePeriodSeconds')"
check "fleets: a deploy never sets how many there are, and starts new ones before old ones stop" "null RollingUpdate 0" \
  "$(q '.[] | select(.kind == "Deployment" and (.metadata.name | IN('"$FLEETS"'))) | "\(.spec.replicas) \(.spec.strategy.type) \(.spec.strategy.rollingUpdate.maxUnavailable)"' | sort -u)"
check "fleets: the autoscaler may scale each one and remove its pods, nothing else" "" \
  "$(q --slurpfile f "$K/fleet/fleets.json" '($f[0][] | {ns: .namespace, d: .deployment}) as $x | [.[] | select(.kind == "Role" and .metadata.name == "fleet-scaler" and .metadata.namespace == $x.ns) | .rules] | select(. != [[{apiGroups: ["apps"], resources: ["deployments/scale"], resourceNames: [$x.d], verbs: ["get", "patch"]}, {apiGroups: [""], resources: ["pods"], verbs: ["list", "delete"]}]]) | $x.ns')"
check "fleets: each has its router, two of them, that keeps open games when it is stopped" "$(jq -r '.[].namespace + " 604800 2"' <<< "$SERVED" | sort)" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "game-router") | "\(.metadata.namespace) \(.spec.template.spec.terminationGracePeriodSeconds) \(.spec.replicas)"' | sort)"
check "fleets: a router reaches its own game's servers only" \
  "$(jq -c '.[] | [.namespace, [{ports: [{port, protocol: "TCP"}], to: [{podSelector: {matchLabels: {app: .deployment}}}]}]]' <<< "$SERVED" | sort)" \
  "$(q -c '.[] | select(.kind == "NetworkPolicy" and .metadata.name == "game-router-outgoing") | [.metadata.namespace, .spec.egress]' | sort)"
check "fleets: the router knows every game's port" "$(jq -r '.[].port' <<< "$SERVED" | sort)" \
  "$(sed -n 's#^ *~/ws/.* \([0-9]*\);$#\1#p' "$K/game-router/router.conf" | sort)"
check "fleets: the autoscaler reaches every game's servers" "$(jq -c '.[] | [.namespace, .deployment, .port]' "$K/fleet/fleets.json" | sort)" \
  "$(q -c '.[] | select(.kind == "NetworkPolicy" and .metadata.name == "fleet-scaler-outgoing") | .spec.egress[] | select(.to[0].namespaceSelector.matchLabels["kubernetes.io/metadata.name"] // "kube-system" | . != "kube-system") | [.to[0].namespaceSelector.matchLabels["kubernetes.io/metadata.name"], .to[0].podSelector.matchLabels.app, .ports[0].port]' | sort)"
check "checkers players are sent to checkers.loki-console.com" "https://checkers.loki-console.com" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("game-backend-config"))) | .data.GAME_FRONTEND_URL')"
check "no Ingress routes /internal (control API stays in-cluster)" "" \
  "$(q '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.path | startswith("/internal")) | .path')"
for h in "matchmaker.loki-console.com matchmaker-backend matchmaker-frontend" "towerdefense.loki-console.com tower-defense-backend tower-defense-frontend" "holdem.loki-console.com holdem-backend holdem-frontend" "arcade.loki-console.com arcade-backend arcade-frontend"; do
  read -r host be fe <<< "$h"
  p=; [[ ",$FLEETS," != *",\"$be\","* ]] || p="/p/=game-router "
  check "ingress $host: /api /ws -> $be, / -> $fe${p:+, /p/ -> its own server}" "/api=$be $p/ws=$be /=$fe" \
    "$(q ".[] | select(.kind == \"Ingress\" and (.metadata.name | endswith(\"-releases\") | not)) | .spec.rules[] | select(.host == \"$host\") | [.http.paths[] | \"\(.path)=\(.backend.service.name)\"] | join(\" \")")"
done
check "Traefik keeps X-Forwarded-For only from the AWS proxy and the pod network (matchmaker NUM_PROXIES=2)" \
  '["10.100.0.2/32","10.42.0.0/16"]' \
  "$(q '.[] | select(.kind == "HelmChart" and .metadata.name == "traefik") | .spec.valuesContent' | ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load(STDIN.read)["ports"]["web"]["forwardedHeaders"]["trustedIPs"])')"
check "ingresses use Traefik" "traefik" "$(q '[.[] | select(.kind == "Ingress") | .spec.ingressClassName] | unique | join(" ")')"
# --arg: bash 3.2 brace-expands {7,40} in a $(...) inside a function body
check "per-release routes are only /r/<tag>/ws, each to its own release" "" \
  "$(q --arg re '^/r/[0-9a-f]{7,40}/ws$' '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.path | startswith("/r/")) | .path as $p | select(($p | test($re) | not) or (.backend.service.name | endswith("-" + ($p | split("/")[2])) | not)) | $p')"
check "game-backend talks to matchmaker in-cluster" "http://matchmaker-backend.matchmaker:8000" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("game-backend-config"))) | .data.BACKEND_URL')"
# DEBUG of each backend Deployment: its own env, else its generated config (release-based ones have no config)
check "debug off in all backends" "4 false" \
  "$(q "(INDEX(.[] | select(.kind == \"ConfigMap\"); .metadata.name)) as \$cm | [.[] | select(.kind == \"Deployment\" and (.metadata.name | $BACKEND)) | .spec.template.spec.containers[0] | ((.env // []) | map(select(.name == \"DEBUG\") | .value) | first) // ([.envFrom[]? | .configMapRef.name // empty | \$cm[.].data.DEBUG] | first) // \"unset\"] as \$v | \"\([.[] | select(.kind == \"Deployment\" and (.metadata.name | $BACKEND)) | .metadata.labels.app // .metadata.name] | unique | length) \(\$v | unique | join(\",\"))\"")"
check "ALLOWED_HOSTS has the in-cluster name game-backend uses" "yes" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("matchmaker-backend-config"))) | .data.ALLOWED_HOSTS | split(",") | if index("matchmaker-backend.matchmaker") then "yes" else "no" end')"
check "ecr-refresh may only touch ecr-registry (besides create)" "ecr-registry|ecr-registry|ecr-registry|ecr-registry|ecr-registry|ecr-registry" \
  "$(q '[.[] | select(.kind == "Role" and .metadata.name == "ecr-refresh") | .rules[] | select(.verbs | index("update")) | .resourceNames | join(",")] | join("|")')"
}
manifest_checks

# --- monitoring (docs/monitoring.md)
check "monitoring: Grafana only at grafana.loki-console.com, whole host to grafana" "/=grafana" \
  "$(q '.[] | select(.kind == "Ingress") | .spec.rules[] | select(.host == "grafana.loki-console.com") | [.http.paths[] | "\(.path)=\(.backend.service.name)"] | join(" ")')"
check "monitoring: Grafana needs a login (no anonymous, no sign-up), password from a Secret" "false false grafana-admin" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "grafana") | .spec.template.spec.containers[0].env | (map(select(.name == "GF_AUTH_ANONYMOUS_ENABLED"))[0].value) + " " + (map(select(.name == "GF_USERS_ALLOW_SIGN_UP"))[0].value) + " " + (map(select(.name == "GF_SECURITY_ADMIN_PASSWORD"))[0].valueFrom.secretKeyRef.name)')"
check "monitoring: Prometheus and kube-state-metrics may not read Secrets" "" \
  "$(q '.[] | select(.kind == "ClusterRole" and (.metadata.name | startswith("monitoring-"))) | .rules[] | select(.resources // [] | index("secrets")) | .resources | join(",")')"
check "monitoring: node-exporter listens on the node IP (WireGuard), not on every interface" '--web.listen-address=$(HOST_IP):9100 status.hostIP' \
  "$(q '.[] | select(.kind == "DaemonSet" and .metadata.name == "node-exporter") | .spec.template.spec.containers[0] | (.args[] | select(startswith("--web.listen"))) + " " + (.env[] | select(.name == "HOST_IP") | .valueFrom.fieldRef.fieldPath)')"
check "monitoring: Prometheus scrapes cadvisor, node, kube-state-metrics, traefik, opted-in pods" "prometheus cadvisor node kube-state-metrics traefik pods" \
  "$(ruby -ryaml -e 'puts YAML.load_file(ARGV[0])["scrape_configs"].map { |c| c["job_name"] }.join(" ")' "$K/monitoring/prometheus.yml")"
check "monitoring: Prometheus keeps CFS throttling metrics" "yes" \
  "$(ruby -ryaml -e 'r = YAML.load_file(ARGV[0])["scrape_configs"].find { |c| c["job_name"] == "cadvisor" }["metric_relabel_configs"][0]["regex"]; puts(Regexp.new("^(?:#{r})$").match?("container_cpu_cfs_throttled_periods_total") ? "yes" : "no")' "$K/monitoring/prometheus.yml")"
python3 "$K/monitoring/grafana/make_dashboard.py" --check > "$T/dash" 2>&1
check "monitoring: dashboard JSON matches make_dashboard.py" "" "$(cat "$T/dash")"
check "monitoring: every dashboard query uses the provisioned datasource" "prometheus" \
  "$(jq -r '[.panels[] | select(.type != "row") | .datasource.uid] | unique | join(" ")' "$K/monitoring/grafana/nexin-load.json")"

# "Nexin stats": the one dashboard anyone may open (owner 2026-12-26), kept shared by the share-stats container
python3 "$K/monitoring/grafana/make_stats.py" --check > "$T/dash" 2>&1
check "stats: dashboard JSON matches make_stats.py" "" "$(cat "$T/dash")"
check "stats: time charts only, over the past week (owner)" "timeseries now-7d" \
  "$(jq -r '([.panels[].type] | unique | join(",")) + " " + .time.from' "$K/monitoring/grafana/nexin-stats.json")"
check "stats: sessions, minutes, feedback per game, DAU and MAU, each one served by matchmaker-backend" \
  "nexin_daily_feedback nexin_daily_minutes nexin_daily_players nexin_daily_sessions nexin_monthly_players" \
  "$(for m in $(jq -r '.panels[].targets[].expr' "$K/monitoring/grafana/nexin-stats.json" | grep -o 'nexin_[a-z_]*' | sort -u); do grep -q "\"$m\"" "$K/../../matchmaker-backend/api/metrics.py" && printf '%s ' "$m"; done | sed 's/ $//')"
check "stats: fits one iPad screen without scrolling, at most 8 lines per chart" "15 8" \
  "$(jq '[.panels[].gridPos | .y + .h] | max' "$K/monitoring/grafana/nexin-stats.json") $(sed -n 's/^MAX_ROWS = \([0-9]*\).*/\1/p' "$K/../../matchmaker-backend/api/metrics.py")"
check "monitoring: Grafana's pod may only reach DNS and Prometheus, and holds no Kubernetes token" "Egress 53,53|9090 kube-dns prometheus false" \
  "$(q '(.[] | select(.kind == "NetworkPolicy" and .metadata.name == "grafana-egress") | .spec | "\(.policyTypes | join(",")) \([.egress[] | [.ports[].port] | join(",")] | join("|")) \(.egress[0].to[0].podSelector.matchLabels["k8s-app"]) \(.egress[1].to[0].podSelector.matchLabels.app)") + " " + (.[] | select(.kind == "Deployment" and .metadata.name == "grafana") | .spec.template.spec.automountServiceAccountToken | tostring)')"
# Network limits (owner 2026-12-26): a break-in through a public app must not reach the home network
check "network: every namespace with a public address refuses outgoing traffic unless listed" "" \
  "$(q '([.[] | select(.kind == "NetworkPolicy" and .metadata.name == "deny-outgoing" and .spec == {podSelector: {}, policyTypes: ["Egress"]}) | .metadata.namespace] + ["monitoring"]) as $limited | [.[] | select(.kind == "Ingress") | .metadata.namespace] | unique | . - $limited | join(" ")')"
check "network: of what the internet reaches, only Traefik has a rule by address, and only for the Kubernetes API" "traefik/traefik-outgoing 10.100.0.1/32 6443" \
  "$(q '.[] | select(.kind == "NetworkPolicy" and (.metadata.namespace | IN("circleci", "ecr-refresh", "monitoring", "fleet") | not)) | . as $p | .spec.egress[]? | select(any(.to[]?; .ipBlock)) | "\($p.metadata.namespace)/\($p.metadata.name) \(.to[0].ipBlock.cidr) \([.ports[].port] | join(","))"')"
check "network: no rule anywhere allows the home network" "" \
  "$(q '.[] | select(.kind == "NetworkPolicy") | . as $p | .spec.egress[]?.to[]?.ipBlock | select(. != null) | select(((.cidr == "0.0.0.0/0" and ((.except // []) | index("192.168.0.0/16"))) or (.cidr | startswith("10."))) | not) | $p.metadata.name')"
check "network: builds, the ECR job and monitoring are limited too (owner 2026-12-28)" "circleci-outgoing ecr-refresh-outgoing fleet-scaler-outgoing kube-state-metrics-outgoing prometheus-outgoing starter" \
  "$(q '[.[] | select(.kind == "NetworkPolicy" and (.metadata.namespace | IN("circleci", "ecr-refresh", "monitoring", "fleet"))) | .metadata.name | select(. != "grafana-egress")] | sort | join(" ")')"
check "network: Traefik reaches of Venue only its page and API" "frontend:80 backend:8000" \
  "$(q '[.[] | select(.kind == "NetworkPolicy" and .metadata.name == "traefik-to-venue") | .spec.egress[] | "\(.to[0].podSelector.matchLabels.app):\(.ports | map(.port) | join(","))"] | join(" ")')"
# Traefik reads Secrets only where it has an Ingress. It hangs at start on a namespace it may not read: all three lists agree.
TV=$(q '.[] | select(.kind == "HelmChart" and .metadata.name == "traefik") | .spec.valuesContent' | ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load(STDIN.read))')
WATCHED=$(jq -r '.providers.kubernetesIngress.namespaces | sort | join(" ")' <<< "$TV")
check "Traefik: the chart's cluster-wide role is off, no custom resources watched" "false false" "$(jq -r '"\(.rbac.enabled) \(.providers.kubernetesCRD.enabled)"' <<< "$TV")"
check "Traefik: may read every namespace it watches, and no other" "$WATCHED" \
  "$(q '[.[] | select(.kind == "RoleBinding" and .roleRef.name == "traefik-namespace") | .metadata.namespace] | sort | join(" ")')"
check "Traefik: watches every namespace with an Ingress, plus itself and Venue" "$WATCHED" \
  "$(q '[.[] | select(.kind == "Ingress") | .metadata.namespace] + ["traefik", "venue"] | unique | join(" ")')"
check "Traefik: no Secrets cluster-wide" "" "$(q '. as $all | .[] | select(.kind == "ClusterRoleBinding" and any(.subjects[]?; .namespace == "traefik")) | .roleRef.name as $r | $all[] | select(.kind == "ClusterRole" and .metadata.name == $r) | .rules[].resources[] | select(. == "secrets")')"
check "websites: nginx keeps only what port 80 and its own user need" "5 CHOWN,NET_BIND_SERVICE,SETGID,SETUID" \
  "$(q '[.[] | select(.kind == "Deployment" and (.metadata.name | endswith("frontend"))) | .spec.template.spec.containers[].securityContext.capabilities | select(.drop == ["ALL"]) | .add | sort | join(",")] | "\(length) \(unique | join(" "))"')"
check "apps: no Kubernetes token in their pods" "arcade checkers holdem matchmaker towerdefense" \
  "$(q '[.[] | select(.kind == "ServiceAccount" and .metadata.name == "default" and .automountServiceAccountToken == false) | .metadata.namespace] | sort | join(" ")')"
check "network: no rule without a destination (that would allow everything)" "" \
  "$(q '.[] | select(.kind == "NetworkPolicy") | . as $p | .spec.egress[]? | select((.to // []) == [] or (.ports // []) == []) | $p.metadata.name')"
check "network: only the launcher, checkers, tower defense, holdem and the backup reach the database" \
  "checkers/game-backend holdem/holdem-backend matchmaker/db-backup matchmaker/matchmaker-backend towerdefense/tower-defense-backend" \
  "$(q '[.[] | select(.kind == "NetworkPolicy" and .metadata.name == "db-incoming") | .spec.ingress[].from[] | "\(.namespaceSelector.matchLabels["kubernetes.io/metadata.name"])/\(.podSelector.matchLabels.app)"] | sort | join(" ")')"
check "stats: no template variables (shared dashboards don't support them)" "0" "$(jq '.templating.list | length' "$K/monitoring/grafana/nexin-stats.json")"
check "stats: matchmaker-backend serves the totals on 9102 for Prometheus" "true 9102 9102 9102" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "matchmaker-backend") | .spec.template | "\(.metadata.annotations["prometheus.io/scrape"]) \(.metadata.annotations["prometheus.io/port"]) \(.spec.containers[0].ports[] | select(.name == "metrics") | .containerPort) \(.spec.containers[0].env[] | select(.name == "METRICS_PORT") | .value)"')"
check "stats: the share has a fixed 32-hex token and the admin password from the Secret" "yes grafana-admin" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "grafana") | .spec.template.spec.containers[] | select(.name == "share-stats") | .env | (map(select(.name == "STATS_SHARE_TOKEN"))[0].value | if test("^[0-9a-f]{32}$") then "yes" else "no" end) + " " + (map(select(.name == "GF_SECURITY_ADMIN_PASSWORD"))[0].valueFrom.secretKeyRef.name)')"
# share-stats.sh against a fake curl: shares when missing, does nothing when shared, never puts the password in argv
mkdir -p "$T/share"
cat > "$T/share/curl" <<'C'
#!/bin/sh
echo "$*" >> "$SHARE_LOG"; cat > /dev/null
case "$*" in *POST*|*" -d "*) : > "$SHARE_LOG.shared" ;; *) [ -e "$SHARE_LOG.shared" ] && echo '{"accessToken":"abc"}' || exit 22 ;; esac
C
chmod +x "$T/share/curl"
share() { PATH="$T/share:$PATH" SHARE_LOG="$T/share/log" SHARE_ONCE=1 STATS_SHARE_TOKEN=abc GF_SECURITY_ADMIN_PASSWORD=hunter2 sh "$K/monitoring/grafana/share-stats.sh"; }
check "stats: shares the dashboard once, then leaves it" "shared nexin-stats||3" "$(share)|$(share)|$(grep -c . "$T/share/log")"
check "stats: shares only nexin-stats, without the password on the command line" "1 0" \
  "$(grep -o 'uid/[a-z-]*/public' "$T/share/log" | sort -u | grep -c .) $(grep -c hunter2 "$T/share/log")"

check "monitoring: arcade-backend releases serve game-loop metrics on 9102 for Prometheus (not routed)" "true 9102 9102 9102" \
  "$(ruby -ryaml -rjson -e 'd = YAML.load_stream(File.read(ARGV[0])).find { |x| x && x["kind"] == "Deployment" }["spec"]["template"]; c = d["spec"]["containers"][0]; puts [d["metadata"]["annotations"]["prometheus.io/scrape"], d["metadata"]["annotations"]["prometheus.io/port"], c["ports"].find { |p| p["name"] == "metrics" }["containerPort"], c["env"].find { |e| e["name"] == "METRICS_PORT" }["value"]].join(" ")' "$K/arcade/arcade-backend.release.yaml")"
check "monitoring: no Ingress routes a metrics port" "" "$(q '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.backend.service.port.number == 9102 or .backend.service.port.name == "metrics") | .path')"

# --- refresh.sh with fake aws/curl: creates the Secret when missing, updates it otherwise
mkdir -p "$T/bin" "$T/sa"; echo tok > "$T/sa/token"; : > "$T/sa/ca.crt"
printf '#!/bin/sh\necho PW123\n' > "$T/bin/aws"
cat > "$T/bin/curl" <<'C'
#!/bin/sh
method=; url=; for a; do case "$prev" in -X) method=$a ;; esac; prev=$a; url=$a; done
cat > "$CALLS.body.$method"; echo "$method $url" >> "$CALLS"
case "$method" in PUT) printf "$PUT_CODE" ;; POST) printf 201 ;; esac
C
chmod +x "$T/bin/aws" "$T/bin/curl"
run_refresh() { PATH="$T/bin:$PATH" CALLS="$T/calls" PUT_CODE=$1 SA_DIR="$T/sa" TMPDIR="$T" API=https://api AWS_REGION=us-east-1 \
  REGISTRY=reg.example NAMESPACES="ns1 ns2" sh "$K/ecr-refresh/refresh.sh"; }
: > "$T/calls"; run_refresh 200 > "$T/out" 2>&1
check "refresh: updates the Secret in each namespace" "PUT https://api/api/v1/namespaces/ns1/secrets/ecr-registry|PUT https://api/api/v1/namespaces/ns2/secrets/ecr-registry" "$(paste -sd'|' "$T/calls")"
cfg=$(jq -r '.data[".dockerconfigjson"]' "$T/calls.body.PUT" | base64 -d)
check "refresh: docker config auth = AWS:<token>" "AWS:PW123" "$(jq -r '.auths["reg.example"].auth' <<< "$cfg" | base64 -d)"
check "refresh: Secret type" "kubernetes.io/dockerconfigjson" "$(jq -r .type "$T/calls.body.PUT")"
: > "$T/calls"; run_refresh 404 > "$T/out" 2>&1
check "refresh: creates the Secret when missing" "PUT POST PUT POST" "$(awk '{printf "%s ", $1}' "$T/calls" | sed 's/ $//')"
: > "$T/calls"; run_refresh 403 > "$T/out" 2>&1; rc=$?
check "refresh: fails on API errors" "1" "$rc"
if grep -q PW123 "$T/out"; then check "refresh: never prints the token" no yes; else check "refresh: never prints the token" no no; fi

# --- apply.sh secret helpers
SECRETS_DIR="$T/secrets"; mkdir -p "$SECRETS_DIR"; APPLY_LIB_ONLY=1 . "$K/apply.sh"; set +e +o pipefail
f="$T/s.env"; ensure_env "$f" A B; first=$(env_get "$f" A)
check "ensure_env: generates 40-char values" 40 "${#first}"
ensure_env "$f" A B C
check "ensure_env: keeps existing values" "$first" "$(env_get "$f" A)"
check "ensure_env: file is private" 600 "$(stat -f %Lp "$f")"
MM_ENV="$T/mm.env"; CK_ENV="$T/ck.env"; printf 'DJANGO_SECRET_KEY=d1\nPOSTGRES_PASSWORD=p1\nCHECKERS_DB_PASSWORD=c1\nTOWERDEFENSE_DB_PASSWORD=t1\n' > "$MM_ENV"
printf 'DJANGO_SECRET_KEY=d2\nMATCHMAKING_APP_ID=app\nMATCHMAKING_SECRET=s=x\n' > "$CK_ENV"; ECR_ID=AKIA; ECR_KEY=k
TD_ENV="$T/td.env"; printf 'DJANGO_SECRET_KEY=d3\nMATCHMAKING_APP_ID=td-app\nMATCHMAKING_SECRET=td-secret\n' > "$TD_ENV"
HE_ENV="$T/he.env"; printf 'DJANGO_SECRET_KEY=d4\nMATCHMAKING_APP_ID=he-app\nMATCHMAKING_SECRET=he-secret\n' > "$HE_ENV"
printf 'HOLDEM_DB_PASSWORD=h1\n' >> "$MM_ENV"
ARC_ENV="$T/arc.env"; ensure_arcade_env "$ARC_ENV"
MON_ENV="$T/mon.env"; printf 'GRAFANA_ADMIN_PASSWORD=g1\n' > "$MON_ENV"
render_secrets > "$T/sec.yaml"
ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/sec.yaml" > "$T/sec.json"
dec() { jq -r ".[] | select(.metadata.name == \"$1\") | .data.$2" "$T/sec.json" | base64 -d; }
check "secrets: checkers DB password shared with game-backend" "c1 c1" "$(dec db-secret CHECKERS_DB_PASSWORD) $(dec game-backend-secret POSTGRES_PASSWORD)"
check "secrets: Grafana admin password from monitoring.env" "g1" "$(dec grafana-admin GF_SECURITY_ADMIN_PASSWORD)"
check "secrets: values with '=' survive" "s=x" "$(dec game-backend-secret MATCHMAKING_SECRET)"
check "secrets: tower defense credentials" "td-app td-secret" "$(dec tower-defense-backend-secret MATCHMAKING_APP_ID) $(dec tower-defense-backend-secret MATCHMAKING_SECRET)"
check "game_app_json: id, secret, name for ensure_game_app" '{"app_id":"td-app","secret":"td-secret","name":"Tower Defense"}' "$(game_app_json "$TD_ENV" "Tower Defense" | jq -c .)"
check "secrets: names and namespaces" "matchmaker/db-secret matchmaker/matchmaker-backend-secret checkers/game-backend-secret towerdefense/tower-defense-backend-secret holdem/holdem-backend-secret arcade/arcade-backend-secret ecr-refresh/aws-ecr-credentials monitoring/grafana-admin" \
  "$(jq -r '[.[] | "\(.metadata.namespace)/\(.metadata.name)"] | join(" ")' "$T/sec.json")"
check "tower defense: analytics DB password shared with Postgres' towerdefense user" "t1 t1" \
  "$(env_get "$MM_ENV" TOWERDEFENSE_DB_PASSWORD) $(dec tower-defense-backend-secret POSTGRES_PASSWORD)"
check "tower defense: migrate runs before the server" "migrate" \
  "$(q "$PODS | select(.name == \"tower-defense-backend\") | [.spec.initContainers[].name] | join(\" \")")"
check "tower defense: talks to the cluster Postgres as its own user" "db.matchmaker.svc.cluster.local towerdefense towerdefense" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("tower-defense-backend-config"))) | .data | "\(.POSTGRES_HOST) \(.POSTGRES_DB) \(.POSTGRES_USER)"')"
sql=$(td_db_sql pw1)
has() { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] not in output"; fails=$((fails+1)); fi; }
has "analytics DB: user created only if missing" "IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'towerdefense')" "$sql"
has "analytics DB: database created only if missing" "WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'towerdefense')" "$sql"
has "analytics DB: password set from the secrets file" "PASSWORD 'pw1'" "$sql"
check "hold'em: credentials and its own DB password" "he-app he-secret h1" \
  "$(dec holdem-backend-secret MATCHMAKING_APP_ID) $(dec holdem-backend-secret MATCHMAKING_SECRET) $(dec holdem-backend-secret POSTGRES_PASSWORD)"
has "hold'em DB: its own user + database" "CREATE DATABASE holdem OWNER holdem" "$(app_db_sql holdem pw2)"
grep -q '"$HE_ENV:Texas Hold'"'"'em"' "$K/apply.sh"
check "hold'em: the matchmaker learns its app credentials (ensure_game_app)" 0 $?
grep -q "td_db_sql \"\$(env_get" "$K/apply.sh" && ! grep -q "psql.*TOWERDEFENSE_DB_PASSWORD" "$K/apply.sh"
check "analytics DB: password goes over stdin, never in a command line" 0 $?
! grep -A2 "^ensure_td_db" "$K/apply.sh" | grep -q "sh -c"
check "analytics DB: no 'sh -c' through ssh (ssh drops the quotes)" 0 $?
check "arcade: every game gets an app id + secret" "14 14" \
  "$(grep -c '_APP_ID=' "$ARC_ENV") $(grep -c '_SECRET=' "$ARC_ENV")"
check "arcade: secret carries the chonk credentials" "$(env_get "$ARC_ENV" CHONK_STICKS_APP_ID)" "$(dec arcade-backend-secret CHONK_STICKS_APP_ID)"
check "arcade: secret carries the flintlock credentials" "$(env_get "$ARC_ENV" FLINTLOCK_FLAGS_APP_ID)" "$(dec arcade-backend-secret FLINTLOCK_FLAGS_APP_ID)"
check "arcade: secret carries the skimmer skirmish credentials" \
  "$(env_get "$ARC_ENV" SKIMMER_SKIRMISH_APP_ID) $(env_get "$ARC_ENV" SKIMMER_SKIRMISH_SECRET)" \
  "$(dec arcade-backend-secret SKIMMER_SKIRMISH_APP_ID) $(dec arcade-backend-secret SKIMMER_SKIRMISH_SECRET)"
grep -q '"SKIMMER_SKIRMISH:Skimmer Skirmish"' "$K/apply.sh"
check "arcade: skimmer skirmish is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
check "arcade: secret carries the of fire and fang credentials" \
  "$(env_get "$ARC_ENV" OF_FIRE_AND_FANG_APP_ID) $(env_get "$ARC_ENV" OF_FIRE_AND_FANG_SECRET)" \
  "$(dec arcade-backend-secret OF_FIRE_AND_FANG_APP_ID) $(dec arcade-backend-secret OF_FIRE_AND_FANG_SECRET)"
grep -q '"OF_FIRE_AND_FANG:Of Fire and Fang"' "$K/apply.sh"
check "arcade: of fire and fang is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
# --- CI (docs/deploys.md): the in-cluster deploy job applies with a copy of the cluster's secrets; it never makes new ones
f="$T/fixed.env"; printf 'A=1\n' > "$f"
NEXIN_SECRETS_FIXED=1 ensure_env "$f" A 2> /dev/null; check "CI: ensure_env passes when the value exists" 0 $?
NEXIN_SECRETS_FIXED=1 ensure_env "$f" A B 2> /dev/null; check "CI: ensure_env refuses a missing value" 1 $?
check "CI: ... and writes nothing" "A=1" "$(cat "$f")"
NEXIN_SECRETS_FIXED=1 ensure_id "$f" APP_ID 2> /dev/null; check "CI: ensure_id refuses a missing id" 1 $?
ensure_id "$f" APP_ID; check "Mac: ensure_id makes a uuid" 36 "$(env_get "$f" APP_ID | tr -d '\n' | wc -c | tr -d ' ')"
id1=$(env_get "$f" APP_ID); ensure_id "$f" APP_ID; check "Mac: ensure_id keeps an existing id" "$id1" "$(env_get "$f" APP_ID)"
check "no circleci.env: no CI secrets rendered" 0 "$(jq '[.[] | select(.metadata.namespace == "circleci")] | length' "$T/sec.json")"
printf 'RUNNER_TOKEN=rt\nCI_AWS_ACCESS_KEY_ID=AKCI\nCI_AWS_SECRET_ACCESS_KEY=sk\n' > "$SECRETS_DIR/circleci.env"
printf 'KEY\n' > "$SECRETS_DIR/github-deploy-key"; cp "$MM_ENV" "$SECRETS_DIR/matchmaker.env"; cp "$MON_ENV" "$SECRETS_DIR/monitoring.env"
render_secrets > "$T/sec2.yaml"
ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/sec2.yaml" > "$T/sec2.json"
dec2() { jq -r ".[] | select(.metadata.name == \"$1\") | .data[\"$2\"]" "$T/sec2.json" | base64 -d; }
check "CI: the circleci namespace comes before its Secrets (first apply)" "Namespace/circleci" "$(jq -r '[.[] | select(.metadata.name == "circleci" or .metadata.namespace == "circleci")][0] | "\(.kind)/\(.metadata.name)"' "$T/sec2.json")"
check "CI: runner token keyed by resource class ('/' -> '.')" rt "$(dec2 circleci-runner-token brian-fouts.nexin-deploy)"
check "CI: deploy secret carries the env files, key and ECR pull key" \
  "circleci.env ecr-pull.env github-deploy-key matchmaker.env monitoring.env" "$(jq -r '.[] | select(.metadata.name == "nexin-deploy") | .data | keys | join(" ")' "$T/sec2.json")"
check "CI: ECR pull key as an env file apply.sh reads back" "ECR_PULL_ACCESS_KEY_ID=AKIA ECR_PULL_SECRET_ACCESS_KEY=k" "$(dec2 nexin-deploy ecr-pull.env | xargs)"
check "CI: files copied byte for byte" "$(cat "$MM_ENV")" "$(dec2 nexin-deploy matchmaker.env)"

check "arcade: secret carries the een credentials" \
  "$(env_get "$ARC_ENV" EEN_APP_ID) $(env_get "$ARC_ENV" EEN_SECRET)" \
  "$(dec arcade-backend-secret EEN_APP_ID) $(dec arcade-backend-secret EEN_SECRET)"
grep -q '"EEN:Een"' "$K/apply.sh"
check "arcade: een is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
check "arcade: secret carries the nexin nebula credentials" \
  "$(env_get "$ARC_ENV" NEXIN_NEBULA_APP_ID) $(env_get "$ARC_ENV" NEXIN_NEBULA_SECRET)" \
  "$(dec arcade-backend-secret NEXIN_NEBULA_APP_ID) $(dec arcade-backend-secret NEXIN_NEBULA_SECRET)"
grep -q '"NEXIN_NEBULA:Nexin Nebula"' "$K/apply.sh"
check "arcade: nexin nebula is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
check "arcade: secret carries the nexin tanks credentials" \
  "$(env_get "$ARC_ENV" NEXIN_TANKS_APP_ID) $(env_get "$ARC_ENV" NEXIN_TANKS_SECRET)" \
  "$(dec arcade-backend-secret NEXIN_TANKS_APP_ID) $(dec arcade-backend-secret NEXIN_TANKS_SECRET)"
grep -q '"NEXIN_TANKS:Nexin Tanks"' "$K/apply.sh"
check "arcade: nexin tanks is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
check "arcade: secret carries the nexin siege credentials" \
  "$(env_get "$ARC_ENV" NEXIN_SIEGE_APP_ID) $(env_get "$ARC_ENV" NEXIN_SIEGE_SECRET)" \
  "$(dec arcade-backend-secret NEXIN_SIEGE_APP_ID) $(dec arcade-backend-secret NEXIN_SIEGE_SECRET)"
grep -q '"NEXIN_SIEGE:Nexin Siege"' "$K/apply.sh"
check "arcade: nexin siege is in ARCADE_GAMES (ensure_game_app names it in the launcher)" 0 $?
before=$(cat "$ARC_ENV"); ensure_arcade_env "$ARC_ENV"
check "arcade: credentials are kept on re-run" "$before" "$(cat "$ARC_ENV")"
check "arcade: one replica, replaced not rolled" "1 Recreate" \
  "$(q '[.[] | select(.kind == "Deployment" and .metadata.labels.app == "arcade-backend") | "\(.spec.replicas) \(.spec.strategy.type)"] | unique | join("|")')"
# Feedback 19a26eda (tech feedback-2026-12-19-b D3/D5): arcade-backend asks >= 500m and never has a CPU limit; a CI
# build is capped at 2 cores. Releases deployed before D3 keep their frozen 250m block until they drain, so the
# request is checked on the template, on the legacy file and on every release rendered from it (below).
cpu_m() { local v=$1; [[ $v == *m ]] && echo "${v%m}" || awk -v c="$v" 'BEGIN { print c * 1000 }'; }
check "arcade: no arcade-backend container has a CPU limit (a GIL thread must never be throttled)" "" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.labels.app == "arcade-backend") | .spec.template.spec.containers[] | .resources.limits.cpu // empty')"
for f in arcade-backend.release.yaml backend.yaml; do
  v=$(ruby -ryaml -e 'd = YAML.load_stream(File.read(ARGV[0])).compact.find { |x| x["kind"] == "Deployment" }; r = d["spec"]["template"]["spec"]["containers"][0]["resources"]; puts [r["requests"]["cpu"], (r["limits"] || {})["cpu"].to_s].join(" ")' "$K/arcade/$f")
  check "arcade: $f asks >= 500m CPU with no CPU limit (D3)" "yes " "$([[ $(cpu_m "${v%% *}") -ge 500 ]] && echo yes) ${v#* }"
done
bd=$(q '.[] | select(.kind == "DaemonSet" and .metadata.name == "build-docker") | .spec.template.spec.containers[0].resources.limits.cpu')
check "CI: build-docker CPU limit <= 2 (leaves the game loop 2 cores, D3b)" yes "$([[ -n $bd && $(cpu_m "$bd") -le 2000 ]] && echo yes)"
check "arcade: the ECR refresher reaches its namespace" 1 "$(grep -c 'holdem arcade venue" }' "$K/ecr-refresh/refresher.yaml")"
bash -n "$K/apply.sh"; check "apply.sh syntax" 0 $?

# --- release-based services (feedback 2026-12-08 step 16): render 4 deploys into a copy of the tree, as deploy.sh does
R="$T/rel"; mkdir -p "$R/infra"; cp -R "$K" "$R/infra/k8s"; rm -f "$R/infra/k8s/"*/*-releases.yaml
for t in $(cd "$K" && ls */*.release.yaml 2> /dev/null); do
  ns=${t%%/*}; svc=$(basename "$t" .release.yaml)
  git -C "$R" init -q 2> /dev/null
  rq=$(cd "$R" && bash -c 'DEPLOY_LIB_ONLY=1 . "$0"; set +e
    release_status() { echo "{\"sessions\": [{\"game\": \"g\", \"session_id\": \"s\", \"state\": \"in_progress\", \"players\": []}]}"; }
    for tag in 1111111aaaaa 2222222bbbbb 3333333ccccc 4444444ddddd; do
      update_releases "$1" $tag > /dev/null 2>&1; echo "$tag:$(serving_release "$(release_file "$1")")" >&2
      switch_render "$1" > /dev/null  # what switch_releases does once the rollout passed
    done
    live_releases "$(release_file "$1")" | tr "\n" " "' "$K/../../scripts/deploy.sh" "$svc" 2> "$T/serving")
  check "$svc: a 4th deploy keeps 3 live releases, the oldest stopped" "4444444ddddd 3333333ccccc 2222222bbbbb " "$rq"
  check "$svc: until its rollout passes, a new release doesn't serve /api (A1)" "1111111aaaaa:1111111aaaaa 2222222bbbbb:1111111aaaaa 3333333ccccc:2222222bbbbb 4444444ddddd:3333333ccccc" \
    "$(paste -sd' ' "$T/serving")"
  check "$svc: the old Deployment's config generator is gone (A4)" 0 "$(grep -c "name: $(awk '$1 == "#@legacy-config" { print $2 }' "$K/$t")\$" "$R/infra/k8s/$ns/kustomization.yaml")"
  kubectl kustomize "$R/infra/k8s" > "$T/rel.yaml" 2> "$T/err" || { check "$svc: releases render" ok "$(cat "$T/err")"; continue; }
  ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/rel.yaml" > "$T/rel.json"
  r() { jq -r "$@" "$T/rel.json"; }
  J="$T/rel.json"; PFX="$svc after 4 releases: "; manifest_checks; J="$T/all.json"; PFX=
  check "$svc: one Deployment + Service per release, image tag = release id" \
    "$svc-2222222bbbbb=2222222bbbbb $svc-3333333ccccc=3333333ccccc $svc-4444444ddddd=4444444ddddd" \
    "$(r "[.[] | select(.kind == \"Deployment\" and .metadata.labels.app == \"$svc\") | \"\(.metadata.name)=\(.spec.template.spec.containers[0].image | split(\":\")[-1])\"] | sort | join(\" \")")"
  check "$svc: the old single Deployment is gone from the tree" "" "$(r ".[] | select(.kind == \"Deployment\" and .metadata.name == \"$svc\") | .metadata.name")"
  check "$svc: each release has its own Service" "3" "$(r "[.[] | select(.kind == \"Service\" and (.metadata.name | startswith(\"$svc-\")))] | length")"
  check "$svc: release routes are /r/<tag>/ws only" "/r/4444444ddddd/ws=$svc-4444444ddddd /r/3333333ccccc/ws=$svc-3333333ccccc /r/2222222bbbbb/ws=$svc-2222222bbbbb" \
    "$(r '[.[] | select(.kind == "Ingress" and (.metadata.name | endswith("-releases"))) | .spec.rules[].http.paths[] | "\(.path)=\(.backend.service.name)"] | join(" ")')"  # newest first
  check "$svc: no Ingress routes /internal" "" "$(r '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.path | test("internal")) | .path')"
  check "$svc: the shared Service and the drain ConfigMap name the newest" "4444444ddddd 4444444ddddd" \
    "$(r "[(.[] | select(.kind == \"Service\" and .metadata.name == \"$svc\") | .spec.selector.release), (.[] | select(.kind == \"ConfigMap\" and .metadata.name == \"$svc-release\") | .data.current)] | join(\" \")")"
  check "$svc: each release's control URL is its own Service" "3" \
    "$(r "[.[] | select(.kind == \"Deployment\" and .metadata.labels.app == \"$svc\") | .metadata.labels.release as \$t | select(.spec.template.spec.containers[0].env[] | select(.name == \"CONTROL_URL\") | .value == \"http://$svc-\(\$t).$ns:8030/internal\")] | length" 2> /dev/null || echo err)"
  check "$svc: release pods use no generated (hash-named) ConfigMap: a config change must not restart draining releases" "" \
    "$(r ".[] | select(.kind == \"Deployment\" and .metadata.labels.app == \"$svc\") | .spec.template.spec.containers[0].envFrom[]? | select(.configMapRef) | .configMapRef.name")"
  # Tech R2: everything requested on the workers, with 3 releases live, fits 2 workers (one of the 3 down).
  # Worker allocatable read 2026-12-11 (kubectl get nodes): 4 CPU, 8255824Ki each.
  # A fleet counts at its maximum (fleet/fleets.json).
  fit=$(r --slurpfile f "$K/fleet/fleets.json" '($f[0] | map({(.deployment): .max}) | add) as $max | [.[] | select(.kind == "Deployment" and .spec.template.spec.nodeSelector["workload-type"] == "pi") | . as $d | .spec.template.spec.containers[].resources.requests as $q
    | {cpu: ((($q.cpu // "0") | if endswith("m") then (rtrimstr("m") | tonumber) else (tonumber * 1000) end) * ($max[$d.metadata.name] // $d.spec.replicas)),
       mem: ((($q.memory // "0") | if endswith("Mi") then (rtrimstr("Mi") | tonumber * 1024) elif endswith("Gi") then (rtrimstr("Gi") | tonumber * 1048576) else (rtrimstr("Ki") | tonumber) end) * ($max[$d.metadata.name] // $d.spec.replicas))}]
    | {cpu: (map(.cpu) | add), mem: (map(.mem) | add)} | if (.cpu | type) == "number" and .cpu > 0 and .cpu < 2 * 4000 and .mem > 0 and .mem < 2 * 8255824 then "fits" else "too much or unreadable: \(.)" end')
  check "$svc: requests of all releases + everything else fit the workers with one down (R2)" fits "$fit"
  if [[ $svc == arcade-backend ]]; then
    check "$svc: every release asks >= 500m CPU, none has a CPU limit (D3)" "500m:" \
      "$(r '[.[] | select(.kind == "Deployment" and .metadata.labels.app == "arcade-backend") | .spec.template.spec.containers[0].resources | "\(.requests.cpu):\(.limits.cpu // "")"] | unique | join("|")')"
  fi
done

python3 "$K/tests/test_starter.py" > "$T/starter" 2>&1; check "starter: its own tests (test_starter.py)" "0" "$?"
grep -E '^(FAIL|ERROR|Assert)' "$T/starter"
python3 "$K/tests/test_scaler.py" > "$T/scaler" 2>&1; check "autoscaler: its own tests (test_scaler.py)" "0" "$?"
grep -E '^(FAIL|ERROR|Assert)' "$T/scaler"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

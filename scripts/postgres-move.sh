#!/usr/bin/env bash
# Moves every database to the Postgres version in infra/k8s/matchmaker/db.yaml (docs/tech/postgres-upgrade.md).
# Every game stops for about two minutes: ask the owner first. Usage: scripts/postgres-move.sh   (SERVER=ssh target)
# Until the switch nothing changes for the old version: any failure or difference starts it again as it was.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="${SERVER:-orangepi@192.168.2.40}"
rendered=$(kubectl kustomize "$ROOT/infra/k8s")
pick() { ruby -ryaml -e 'YAML.load_stream(STDIN.read).each { |d| puts d.to_yaml if d && ARGV.include?("#{d["kind"]}/#{d["metadata"]["name"]}") }' "$@" <<< "$rendered"; }
db=$(pick Deployment/db)
image=$(sed -n 's/^ *image: \(postgres:.*\)$/\1/p' <<< "$db"); claim=$(sed -n 's/^ *claimName: //p' <<< "$db")
pgdata=$(ruby -ryaml -e 'puts YAML.load(STDIN.read)["spec"]["template"]["spec"]["containers"][0]["env"].find { |e| e["name"] == "PGDATA" }["value"]' <<< "$db")
[[ -n "$image" && -n "$claim" && -n "$pgdata" ]] || { echo "no image, claim or PGDATA in db.yaml" >&2; exit 1; }

loader() { cat <<Y
apiVersion: v1
kind: Pod
metadata: { name: db-load, namespace: matchmaker, labels: { app: db-load } }
spec:
  automountServiceAccountToken: false
  restartPolicy: Never
  nodeSelector: { kubernetes.io/hostname: orangepi5b }
  tolerations: [{ key: node-role.kubernetes.io/control-plane, operator: Exists, effect: NoSchedule }]
  containers:
    - name: pg
      image: "$image"
      env: [{ name: PGDATA, value: "$pgdata" }, { name: POSTGRES_DB, value: postgres },
        { name: POSTGRES_USER, valueFrom: { secretKeyRef: { name: db-secret, key: POSTGRES_USER } } },
        { name: POSTGRES_PASSWORD, valueFrom: { secretKeyRef: { name: db-secret, key: POSTGRES_PASSWORD } } }]
      volumeMounts: [{ name: data, mountPath: /var/lib/postgresql }, { name: dump, mountPath: /dump, readOnly: true }]
  volumes: [{ name: data, persistentVolumeClaim: { claimName: $claim } }, { name: dump, hostPath: { path: /var/backups/k3s } }]
Y
}

remote() { cat <<'R'
set -euo pipefail
K="sudo k3s kubectl"; M="$K -n matchmaker"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
BACKENDS="fleet/fleet-scaler matchmaker/matchmaker-backend checkers/game-backend holdem/holdem-backend towerdefense/tower-defense-backend"
say() { echo "$(date +%T) $*"; }
scale() { local b; for b in $BACKENDS; do $K -n "${b%/*}" scale deploy "${b#*/}" --replicas="$1" > /dev/null; done; }
up() { local b; for b in $BACKENDS; do $K -n "${b%/*}" rollout status deploy "${b#*/}" --timeout=180s | tail -1; done; }
# every table's row count and checksum, every sequence and login role
state() { $M exec -i "$1" -- sh <<'C'
set -e; q() { psql -U "$POSTGRES_USER" -At "$@"; }
for d in $(q -d postgres -c "select datname from pg_database where not datistemplate and datname<>'postgres' order by 1"); do
  q -d "$d" -c "select format('select %L||count(*)||'' ''||coalesce(md5(string_agg(t::text,''|'' order by t::text)),''-'') from %I.%I t;', '$d.'||tablename||' ', schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog','information_schema') order by 1" > /tmp/q
  q -d "$d" -f /tmp/q; q -d "$d" -c "select '$d seq '||sequencename||' '||coalesce(last_value::text,'-') from pg_sequences order by 1"
done
q -d postgres -c "select 'role '||rolname||' '||md5(coalesce(rolpassword,'')) from pg_authid where rolcanlogin order by 1"
C
}
pgdata=$($M exec deploy/db -- printenv PGDATA)
[[ "$pgdata" != "$NEWDATA" ]] || { say "already on $NEWDATA"; exit 0; }
busy=$($K -n circleci get pods --no-headers | grep -c ccita || true); [[ "$busy" == 0 ]] || { say "STOP a build or deploy is running"; exit 1; }
playing=$($M exec -i deploy/db -- sh -c 'psql -U $POSTGRES_USER -d $POSTGRES_DB -At' <<< "select count(*) from api_active_player where last_played > now() - interval '3 min'")
[[ "$playing" == 0 ]] || { say "STOP $playing playing"; exit 1; }

say "new version gets its volume (games still up)"
echo "$PVC" | $K -n matchmaker apply -f -
echo "$LOADER" | $K apply -f -
$M wait --for=condition=Ready pod/db-load --timeout=150s
for i in $(seq 40); do $M exec db-load -- sh -c 'pg_isready -q -h 127.0.0.1' && break; sleep 2; done
[[ "$($M exec db-load -- sh -c 'psql -U $POSTGRES_USER -d postgres -Atc "select count(*) from pg_database where not datistemplate"')" == 1 ]] || { say "STOP the new volume is not empty"; exit 1; }

back() { say "STOP: back to the old version, nothing changed"; scale 1; $M delete pod db-load --wait=false; rm -rf "$T"; }
trap back EXIT
say "games stop"; scale 0
for b in $BACKENDS; do $K -n "${b%/*}" wait --for=delete pod -l "app=${b#*/}" --timeout=90s > /dev/null; done
dump=/var/backups/k3s/postgres-move-$(date +%Y%m%d-%H%M%S).sql
$M exec deploy/db -- sh -c 'pg_dumpall -U $POSTGRES_USER' > "$T/d.sql"
tail -5 "$T/d.sql" | grep -q 'database cluster dump complete' || { say "dump incomplete"; exit 1; }
sudo install -m 600 "$T/d.sql" "$dump"; say "dump $(wc -c < "$T/d.sql") bytes: $dump"
state deploy/db > "$T/old"
$M exec db-load -- sh -c "psql -U \$POSTGRES_USER -d postgres -q -f /dump/$(basename "$dump")" > /dev/null 2> "$T/err" || true
if grep -E 'ERROR|FATAL' "$T/err" | grep -vE 'role "[a-z]+" already exists$'; then exit 1; fi
$M exec db-load -- sh -c 'vacuumdb -U $POSTGRES_USER --all --analyze-only -q'
state db-load > "$T/new"
[[ $(wc -l < "$T/old") -gt 10 ]] && diff "$T/old" "$T/new" || { say "the copy differs"; exit 1; }
say "identical: $(wc -l < "$T/new") tables, sequences and roles"
$M delete pod db-load --timeout=60s

trap 'say "STOPPED after the switch began: look at the db pod; way back in docs/tech/postgres-upgrade.md"; rm -rf "$T"' EXIT
say "switching"; echo "$SWITCH" | $K -n matchmaker apply -f -
$M rollout status deploy/db --timeout=150s | tail -1
state deploy/db > "$T/live"; diff "$T/old" "$T/live"
scale 1; up
trap 'rm -rf "$T"' EXIT
say "done: $($M exec deploy/db -- sh -c 'psql -U $POSTGRES_USER -d postgres -Atc "show server_version"')"
R
}
[[ "${1:-}" != --print ]] || { loader; remote; exit 0; }
{ printf 'NEWDATA=%q\nPVC=%q\nLOADER=%q\nSWITCH=%q\n' "$pgdata" "$(pick "PersistentVolumeClaim/$claim")" "$(loader)" "$(pick Deployment/db CronJob/db-backup)"; remote; } | ssh "$SERVER" 'cat > /tmp/postgres-move.sh; bash /tmp/postgres-move.sh; rc=$?; rm -f /tmp/postgres-move.sh; exit $rc'

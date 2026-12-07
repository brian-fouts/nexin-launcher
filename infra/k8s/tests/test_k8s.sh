#!/usr/bin/env bash
# Tests for infra/k8s: rendered manifests, the ECR refresh script and apply.sh's secret handling.
# Run: infra/k8s/tests/test_k8s.sh   (offline: needs kubectl and ruby, no cluster)
set -u
K="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
. "$K/../../scripts/games.sh"
NB=$((4 + ${#GAMEKIT_GAMES[@]}))  # backends: matchmaker, checkers, tower defense, hold'em + one per gamekit game
rep() { local i out=""; for ((i = 0; i < NB; i++)); do out+="${out:+$2}$1"; done; echo "$out"; }  # word separator

kubectl kustomize "$K" > "$T/all.yaml" 2> "$T/err" || { echo "FAIL kustomize: $(cat "$T/err")"; exit 1; }
ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/all.yaml" > "$T/all.json"
q() { jq -r "$@" "$T/all.json"; }
PODS='.[] | select(.kind == "Deployment" or .kind == "CronJob") | {kind, name: .metadata.name, ns: .metadata.namespace, spec: (.spec.template.spec // .spec.jobTemplate.spec.template.spec)}'

check "no Secrets in git-rendered manifests" 0 "$(q '[.[] | select(.kind == "Secret")] | length')"
check "every image pinned (no :latest, no bare names)" "" \
  "$(q "$PODS | .spec | (.containers + (.initContainers // []))[] | .image | select(test(\":latest$\") or (test(\":\") | not))")"
check "ECR images come from loadstone-gaming" "" \
  "$(q "$PODS | .spec.containers[].image | select(test(\"dkr.ecr\")) | select(test(\"/loadstone-gaming/\") | not)")"
check "only Postgres may run on the control plane" "db" \
  "$(q "$PODS | select(.spec.tolerations // [] | map(.key) | index(\"node-role.kubernetes.io/control-plane\")) | .name")"
check "Postgres pinned to orangepi5b" "orangepi5b" "$(q "$PODS | select(.name == \"db\") | .spec.nodeSelector[\"kubernetes.io/hostname\"]")"
check "Postgres volume keeps data when the claim goes" "Retain" \
  "$(q '(.[] | select(.kind == "PersistentVolumeClaim" and .metadata.name == "postgres-data") | .spec.storageClassName) as $c | .[] | select(.kind == "StorageClass" and .metadata.name == $c) | .reclaimPolicy')"
check "all other workloads on the Pis" "" \
  "$(q "$PODS | select(.name != \"db\") | select(.spec.nodeSelector[\"workload-type\"] != \"pi\") | .name")"
check "app pods pull with ecr-registry" "" \
  "$(q "$PODS | select(.spec.containers[0].image | test(\"dkr.ecr\")) | select((.spec.imagePullSecrets // []) | map(.name) | index(\"ecr-registry\") | not) | .name")"
check "backends single replica, replaced not rolled" "$(rep "1 Recreate" "|")" \
  "$(q '[.[] | select(.kind == "Deployment" and (.metadata.name | test("backend$"))) | "\(.spec.replicas) \(.spec.strategy.type)"] | join("|")')"
check "backend probes send Host: localhost (ALLOWED_HOSTS)" "" \
  "$(q "$PODS | select(.name | test(\"backend$\")) | .spec.containers[0] | (.readinessProbe, .livenessProbe) | select(.httpGet.httpHeaders[0].value != \"localhost\") | .httpGet.path")"
check "game-backend: only migrate runs before it starts (it registers itself)" "migrate" \
  "$(q "$PODS | select(.name == \"game-backend\") | [.spec.initContainers[].name] | join(\" \")")"
check "game-backend CONTROL_URL is in-cluster" "http://game-backend.checkers:8001/internal/" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("game-backend-config"))) | .data.CONTROL_URL')"
check "checkers players are sent to checkers.loki-console.com" "https://checkers.loki-console.com" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("game-backend-config"))) | .data.GAME_FRONTEND_URL')"
check "no Ingress routes /internal (control API stays in-cluster)" "" \
  "$(q '.[] | select(.kind == "Ingress") | .spec.rules[].http.paths[] | select(.path | startswith("/internal")) | .path')"
for h in "matchmaker.loki-console.com matchmaker-backend matchmaker-frontend" "game.loki-console.com game-backend game-frontend" "checkers.loki-console.com game-backend game-frontend" "towerdefense.loki-console.com tower-defense-backend tower-defense-frontend" "holdem.loki-console.com holdem-backend holdem-frontend" \
  $(for g in $(gamekit_slugs); do echo "$g.loki-console.com $g-backend $g-frontend"; done | tr " " "|"); do
  h=${h//|/ }
  read -r host be fe <<< "$h"
  check "ingress $host: /api /ws -> $be, / -> $fe" "/api=$be /ws=$be /=$fe" \
    "$(q ".[] | select(.kind == \"Ingress\") | .spec.rules[] | select(.host == \"$host\") | [.http.paths[] | \"\(.path)=\(.backend.service.name)\"] | join(\" \")")"
done
check "ingresses use Traefik" "$(rep traefik " ")" "$(q '[.[] | select(.kind == "Ingress") | .spec.ingressClassName] | join(" ")')"
check "game-backend talks to matchmaker in-cluster" "http://matchmaker-backend.matchmaker:8000" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("game-backend-config"))) | .data.BACKEND_URL')"
check "debug off in all backends" "$(rep false " ")" \
  "$(q '[.[] | select(.kind == "ConfigMap" and (.metadata.name | test("backend-config"))) | .data.DEBUG] | join(" ")')"
check "ALLOWED_HOSTS has the in-cluster name game-backend uses" "yes" \
  "$(q '.[] | select(.kind == "ConfigMap" and (.metadata.name | startswith("matchmaker-backend-config"))) | .data.ALLOWED_HOSTS | split(",") | if index("matchmaker-backend.matchmaker") then "yes" else "no" end')"
check "ecr-refresh may only touch ecr-registry (besides create)" "$(rep ecr-registry "|")" \
  "$(q '[.[] | select(.kind == "Role" and .metadata.name == "ecr-refresh") | .rules[] | select(.verbs | index("update")) | .resourceNames | join(",")] | join("|")')"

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
APPLY_LIB_ONLY=1 . "$K/apply.sh"; set +e +o pipefail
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
SECRETS_DIR="$T/secrets"; mkdir -p "$SECRETS_DIR"
# the retired arcade.env had every game's credentials under a prefix; a game's own file takes them over
printf 'DJANGO_SECRET_KEY=arc\nCHONK_STICKS_APP_ID=chonk-app\nCHONK_STICKS_SECRET=chonk-secret\n' > "$SECRETS_DIR/arcade.env"
for g in $(gamekit_slugs); do ensure_game_env "$SECRETS_DIR/$g.env" "$g" "$SECRETS_DIR/arcade.env"; done
render_secrets > "$T/sec.yaml"
ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(File.read(ARGV[0])).compact)' "$T/sec.yaml" > "$T/sec.json"
dec() { jq -r ".[] | select(.metadata.name == \"$1\") | .data.$2" "$T/sec.json" | base64 -d; }
check "secrets: checkers DB password shared with game-backend" "c1 c1" "$(dec db-secret CHECKERS_DB_PASSWORD) $(dec game-backend-secret POSTGRES_PASSWORD)"
check "secrets: values with '=' survive" "s=x" "$(dec game-backend-secret MATCHMAKING_SECRET)"
check "secrets: tower defense credentials" "td-app td-secret" "$(dec tower-defense-backend-secret MATCHMAKING_APP_ID) $(dec tower-defense-backend-secret MATCHMAKING_SECRET)"
check "game_app_json: id, secret, name for ensure_game_app" '{"app_id":"td-app","secret":"td-secret","name":"Tower Defense"}' "$(game_app_json "$TD_ENV" "Tower Defense" | jq -c .)"
check "secrets: names and namespaces" "matchmaker/db-secret matchmaker/matchmaker-backend-secret checkers/game-backend-secret towerdefense/tower-defense-backend-secret holdem/holdem-backend-secret $(for g in $(gamekit_slugs); do printf "%s/%s-backend-secret " "$g" "$g"; done)ecr-refresh/aws-ecr-credentials" \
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
check "hold'em: one replica, replaced not rolled (games live in memory)" "1 Recreate" \
  "$(q '.[] | select(.kind == "Deployment" and .metadata.name == "holdem-backend") | "\(.spec.replicas) \(.spec.strategy.type)"')"
grep -q '"$HE_ENV:Texas Hold'"'"'em"' "$K/apply.sh"
check "hold'em: the matchmaker learns its app credentials (ensure_game_app)" 0 $?
grep -q "td_db_sql \"\$(env_get" "$K/apply.sh" && ! grep -q "psql.*TOWERDEFENSE_DB_PASSWORD" "$K/apply.sh"
check "analytics DB: password goes over stdin, never in a command line" 0 $?
! grep -A2 "^ensure_td_db" "$K/apply.sh" | grep -q "sh -c"
check "analytics DB: no 'sh -c' through ssh (ssh drops the quotes)" 0 $?
check "games: seven, each with its own folder" 7 "$(gamekit_slugs | wc -l | tr -d ' ')"
check "games: chonk keeps its matchmaker App from arcade.env" "chonk-app chonk-secret" \
  "$(dec chonk-sticks-backend-secret MATCHMAKING_APP_ID) $(dec chonk-sticks-backend-secret MATCHMAKING_SECRET)"
check "games: a game missing from arcade.env gets new credentials" "36 40" \
  "$(env_get "$SECRETS_DIR/bounty-hunters.env" MATCHMAKING_APP_ID | tr -d '\n' | wc -c | tr -d ' ') $(env_get "$SECRETS_DIR/bounty-hunters.env" MATCHMAKING_SECRET | tr -d '\n' | wc -c | tr -d ' ')"
check "games: an id and secret per game, own Django key" "1 1 1" \
  "$(grep -c '^MATCHMAKING_APP_ID=' "$SECRETS_DIR/sugar-rush.env") $(grep -c '^MATCHMAKING_SECRET=' "$SECRETS_DIR/sugar-rush.env") $(grep -c '^DJANGO_SECRET_KEY=' "$SECRETS_DIR/sugar-rush.env")"
before=$(cat "$SECRETS_DIR/chonk-sticks.env"); ensure_game_env "$SECRETS_DIR/chonk-sticks.env" chonk-sticks "$SECRETS_DIR/arcade.env"
check "games: credentials are kept on re-run" "$before" "$(cat "$SECRETS_DIR/chonk-sticks.env")"
for g in $(gamekit_slugs); do
  check "$g: one replica, replaced not rolled" "1 Recreate" \
    "$(q ".[] | select(.kind == \"Deployment\" and .metadata.name == \"$g-backend\") | \"\\(.spec.replicas) \\(.spec.strategy.type)\"")"
  check "$g: its own namespace and host" "$g https://$g.loki-console.com http://$g-backend.$g:8030/internal" \
    "$(q ".[] | select(.kind == \"ConfigMap\" and (.metadata.name | startswith(\"$g-backend-config\"))) | \"\\(.metadata.namespace) \\(.data.FRONTEND_URL) \\(.data.CONTROL_URL)\"")"
  check "$g: the ECR refresher reaches its namespace" "1 $g" \
    "$(grep -c "NAMESPACES.* $g[ \"]" "$K/ecr-refresh/refresher.yaml") $(q ".[] | select(.kind == \"Role\" and .metadata.name == \"ecr-refresh\" and .metadata.namespace == \"$g\") | .metadata.namespace")"
done
check "no arcade left in the cluster config" 0 "$(kubectl kustomize "$K" | grep -c arcade)"
bash -n "$K/apply.sh"; check "apply.sh syntax" 0 $?

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

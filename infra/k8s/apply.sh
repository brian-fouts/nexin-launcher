#!/usr/bin/env bash
# Apply everything in infra/k8s to the cluster, plus the Secrets (never in git):
#   infra/secrets/matchmaker.env  DJANGO_SECRET_KEY, POSTGRES_PASSWORD, CHECKERS_DB_PASSWORD, TOWERDEFENSE_DB_PASSWORD,
#                                 HOLDEM_DB_PASSWORD (generated if missing)
#   infra/secrets/checkers.env    DJANGO_SECRET_KEY (generated if missing), MATCHMAKING_APP_ID, MATCHMAKING_SECRET
#   infra/secrets/towerdefense.env MATCHMAKING_APP_ID + MATCHMAKING_SECRET (generated if missing; the matching App is
#                                 created in the matchmaker by `manage.py ensure_game_app`, spec D7)
#   infra/secrets/holdem.env     DJANGO_SECRET_KEY, MATCHMAKING_APP_ID + MATCHMAKING_SECRET (generated if missing)
#   infra/secrets/arcade.env     DJANGO_SECRET_KEY + <GAME>_APP_ID/<GAME>_SECRET for each arcade game (generated if missing)
#   infra/secrets/monitoring.env GRAFANA_ADMIN_PASSWORD (generated if missing; Grafana user admin, docs/monitoring.md)
#   ECR pull key                  terraform output of infra/terraform/proxy (IAM user nexin-ecr-pull)
# Manifests are rendered here (kubectl kustomize) and applied on the server over ssh. Prints no secret values.
#
# Usage: infra/k8s/apply.sh          # apply, then refresh the ECR pull secret
#        DRY_RUN=1 infra/k8s/apply.sh   # server-side dry run only
set -euo pipefail
K8S_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SECRETS_DIR="${SECRETS_DIR:-$K8S_DIR/../secrets}"
TF_DIR="${TF_DIR:-$K8S_DIR/../terraform/proxy}"
. "$K8S_DIR/../nodes/lib.sh"

rand() { LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "${1:-40}"; }

# Create an env file with generated values for any of the given keys it lacks. Existing values are kept.
ensure_env() { # file key...
  local f=$1 k; shift
  if [[ "${NEXIN_SECRETS_FIXED:-0}" == 1 ]]; then  # CI: a copy of the cluster's Secret; a value made here would be lost
    for k in "$@"; do grep -q "^$k=" "$f" 2> /dev/null || { echo "$f has no $k: run infra/k8s/apply.sh from the Mac once" >&2; return 1; }; done
    return 0
  fi
  [[ -e "$f" ]] || { (umask 077; : > "$f"); }
  for k in "$@"; do grep -q "^$k=" "$f" || echo "$k=$(rand 40)" >> "$f"; done
  chmod 600 "$f"
}
ensure_id() { # file key: a generated app id (uuid) if the file lacks one; in CI a missing one is an error
  grep -q "^$2=" "$1" 2> /dev/null && return 0
  [[ "${NEXIN_SECRETS_FIXED:-0}" != 1 ]] || { echo "$1 has no $2: run infra/k8s/apply.sh from the Mac once" >&2; return 1; }
  echo "$2=$(uuidgen | tr 'A-Z' 'a-z')" >> "$1"
}
env_get() { # file key  (empty if unset)
  awk -F= -v k="$2" '$1 == k { sub(/^[^=]*=/, ""); print; exit }' "$1" 2>/dev/null || true
}
secret_yaml() { # namespace name KEY=VALUE...  -> Secret manifest on stdout
  local ns=$1 name=$2; shift 2
  kubectl create secret generic "$name" -n "$ns" --dry-run=client -o yaml --from-env-file=<(printf '%s\n' "$@")
  echo ---
}
# The arcade (docs/arcade/README.md): one backend, one matchmaker App per game. prefix:launcher name
ARCADE_GAMES=("BOUNTY_HUNTERS:Bounty Hunters" "CHONK_STICKS:Chonk Sticks" "CASTLE_SQUABBLE:Castle Squabble"
  "BLING_MY_GRUNT:Bling My Grunt" "ICE_SHENANIGANS:Ice Shenanigans" "POLAR_PICKUP:Polar Pickup"
  "SUGAR_RUSH:Sugar Rush Funhouse" "FLINTLOCK_FLAGS:Capture the Flag"  # renamed 2026-12-11: same App, new name
  "SKIMMER_SKIRMISH:Skimmer Skirmish" "OF_FIRE_AND_FANG:Of Fire and Fang" "EEN:Een"
  "NEXIN_NEBULA:Nexin Nebula" "NEXIN_TANKS:Nexin Tanks" "NEXIN_SIEGE:Nexin Siege")

ensure_arcade_env() { # file: DJANGO_SECRET_KEY + an app id and secret per game
  local f=$1 g p
  ensure_env "$f" DJANGO_SECRET_KEY
  for g in "${ARCADE_GAMES[@]}"; do
    p=${g%%:*}
    ensure_env "$f" "${p}_SECRET"
    ensure_id "$f" "${p}_APP_ID"
  done
}

arcade_secret_args() { # KEY=VALUE lines for the arcade-backend Secret
  local g p
  echo "DJANGO_SECRET_KEY=$(env_get "$ARC_ENV" DJANGO_SECRET_KEY)"
  for g in "${ARCADE_GAMES[@]}"; do
    p=${g%%:*}
    echo "${p}_APP_ID=$(env_get "$ARC_ENV" "${p}_APP_ID")"
    echo "${p}_SECRET=$(env_get "$ARC_ENV" "${p}_SECRET")"
  done
}

render_secrets() { # needs MM_ENV CK_ENV TD_ENV HE_ENV ARC_ENV MON_ENV ECR_ID ECR_KEY
  local pg ck
  pg=$(env_get "$MM_ENV" POSTGRES_PASSWORD); ck=$(env_get "$MM_ENV" CHECKERS_DB_PASSWORD)
  secret_yaml matchmaker db-secret POSTGRES_DB=nexin POSTGRES_USER=nexin "POSTGRES_PASSWORD=$pg" "CHECKERS_DB_PASSWORD=$ck"
  secret_yaml matchmaker matchmaker-backend-secret "DJANGO_SECRET_KEY=$(env_get "$MM_ENV" DJANGO_SECRET_KEY)"
  secret_yaml checkers game-backend-secret "DJANGO_SECRET_KEY=$(env_get "$CK_ENV" DJANGO_SECRET_KEY)" "POSTGRES_PASSWORD=$ck" \
    "MATCHMAKING_APP_ID=$(env_get "$CK_ENV" MATCHMAKING_APP_ID)" "MATCHMAKING_SECRET=$(env_get "$CK_ENV" MATCHMAKING_SECRET)"
  secret_yaml towerdefense tower-defense-backend-secret "DJANGO_SECRET_KEY=$(env_get "$TD_ENV" DJANGO_SECRET_KEY)" \
    "POSTGRES_PASSWORD=$(env_get "$MM_ENV" TOWERDEFENSE_DB_PASSWORD)" \
    "MATCHMAKING_APP_ID=$(env_get "$TD_ENV" MATCHMAKING_APP_ID)" "MATCHMAKING_SECRET=$(env_get "$TD_ENV" MATCHMAKING_SECRET)"
  secret_yaml holdem holdem-backend-secret "DJANGO_SECRET_KEY=$(env_get "$HE_ENV" DJANGO_SECRET_KEY)" \
    "POSTGRES_PASSWORD=$(env_get "$MM_ENV" HOLDEM_DB_PASSWORD)" \
    "MATCHMAKING_APP_ID=$(env_get "$HE_ENV" MATCHMAKING_APP_ID)" "MATCHMAKING_SECRET=$(env_get "$HE_ENV" MATCHMAKING_SECRET)"
  local arc=()
  while IFS= read -r line; do arc+=("$line"); done < <(arcade_secret_args)
  secret_yaml arcade arcade-backend-secret "${arc[@]}"
  secret_yaml ecr-refresh aws-ecr-credentials "AWS_ACCESS_KEY_ID=$ECR_ID" "AWS_SECRET_ACCESS_KEY=$ECR_KEY"
  secret_yaml monitoring grafana-admin "GF_SECURITY_ADMIN_PASSWORD=$(env_get "$MON_ENV" GRAFANA_ADMIN_PASSWORD)"
  [[ -f "$SECRETS_DIR/$CI_ENV" ]] && ci_secrets
  return 0
}

# The CircleCI deploy job runs in the cluster (infra/k8s/circleci, docs/deploys.md). infra/secrets/circleci.env holds
# RUNNER_TOKEN (the resource class token), CI_AWS_ACCESS_KEY_ID + CI_AWS_SECRET_ACCESS_KEY (IAM user nexin-ecr-ci:
# move the ECR `stable` tag) and infra/secrets/github-deploy-key (write deploy key: the job pushes the Deploy commit).
# The job copies Secret nexin-deploy back into a SECRETS_DIR of its own, so it re-renders all of this unchanged.
CI_ENV=circleci.env CI_RESOURCE_CLASS=brian-fouts/nexin-deploy
ci_secrets() {
  local f args=()
  # the namespace first: these Secrets are applied before the kustomization that also defines it
  printf 'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: circleci\n---\n'
  secret_yaml circleci circleci-runner-token "${CI_RESOURCE_CLASS//\//.}=$(env_get "$SECRETS_DIR/$CI_ENV" RUNNER_TOKEN)"
  for f in matchmaker.env checkers.env towerdefense.env holdem.env arcade.env monitoring.env "$CI_ENV" github-deploy-key; do
    [[ -f "$SECRETS_DIR/$f" ]] && args+=("--from-file=$f=$SECRETS_DIR/$f")
  done
  kubectl create secret generic nexin-deploy -n circleci --dry-run=client -o yaml "${args[@]}" \
    --from-literal=ecr-pull.env="$(printf 'ECR_PULL_ACCESS_KEY_ID=%s\nECR_PULL_SECRET_ACCESS_KEY=%s\n' "$ECR_ID" "$ECR_KEY")"
  echo ---
}

# Tower Defense play analytics (tower-defense-backend/tower/models.py): its own user + database on the cluster's
# Postgres. Idempotent, runs on every apply (a db-init script would only run on an empty data directory, and
# changing it restarts Postgres). The password goes over stdin, never argv.
app_db_sql() { # name password: a game's own Postgres user + database
  cat <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$1') THEN
    CREATE ROLE $1 LOGIN PASSWORD '$2';
  ELSE
    ALTER ROLE $1 PASSWORD '$2';
  END IF;
END \$\$;
SELECT 'CREATE DATABASE $1 OWNER $1'
  WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$1')\\gexec
REVOKE ALL ON DATABASE $1 FROM PUBLIC;
SQL
}
td_db_sql() { app_db_sql towerdefense "$1"; }
ensure_td_db() { # user ip  (Tower Defense analytics + Hold'em hand history)
  td_db_sql "$(env_get "$MM_ENV" TOWERDEFENSE_DB_PASSWORD)" |
    ssh_node "$1" "$2" sudo k3s kubectl -n matchmaker exec -i deploy/db -- \
      psql -v ON_ERROR_STOP=1 -q -U nexin -d nexin > /dev/null  # no sh -c: ssh joins argv, losing its quotes
  app_db_sql holdem "$(env_get "$MM_ENV" HOLDEM_DB_PASSWORD)" |
    ssh_node "$1" "$2" sudo k3s kubectl -n matchmaker exec -i deploy/db -- \
      psql -v ON_ERROR_STOP=1 -q -U nexin -d nexin > /dev/null
}

game_app_json() { # env-file name -> {"app_id", "secret", "name"} on stdout
  jq -n --arg id "$(env_get "$1" MATCHMAKING_APP_ID)" --arg s "$(env_get "$1" MATCHMAKING_SECRET)" --arg n "$2" \
    '{app_id: $id, secret: $s, name: $n}'
}

main() {
  MM_ENV="$SECRETS_DIR/matchmaker.env"; CK_ENV="$SECRETS_DIR/checkers.env"
  ensure_env "$MM_ENV" DJANGO_SECRET_KEY POSTGRES_PASSWORD CHECKERS_DB_PASSWORD TOWERDEFENSE_DB_PASSWORD HOLDEM_DB_PASSWORD
  ensure_env "$CK_ENV" DJANGO_SECRET_KEY
  TD_ENV="$SECRETS_DIR/towerdefense.env"
  ensure_env "$TD_ENV" DJANGO_SECRET_KEY MATCHMAKING_SECRET
  ensure_id "$TD_ENV" MATCHMAKING_APP_ID
  HE_ENV="$SECRETS_DIR/holdem.env"
  ensure_env "$HE_ENV" DJANGO_SECRET_KEY MATCHMAKING_SECRET
  ensure_id "$HE_ENV" MATCHMAKING_APP_ID
  ARC_ENV="$SECRETS_DIR/arcade.env"
  ensure_arcade_env "$ARC_ENV"
  MON_ENV="$SECRETS_DIR/monitoring.env"
  ensure_env "$MON_ENV" GRAFANA_ADMIN_PASSWORD
  if [[ -f "$SECRETS_DIR/ecr-pull.env" ]]; then  # CI: no terraform state there (scripts/ci/deploy.sh writes this file)
    ECR_ID=$(env_get "$SECRETS_DIR/ecr-pull.env" ECR_PULL_ACCESS_KEY_ID); ECR_KEY=$(env_get "$SECRETS_DIR/ecr-pull.env" ECR_PULL_SECRET_ACCESS_KEY)
  else
    ECR_ID=$(terraform -chdir="$TF_DIR" output -raw ecr_pull_access_key_id)
    ECR_KEY=$(terraform -chdir="$TF_DIR" output -raw ecr_pull_secret_access_key)
  fi
  [[ -n "$(env_get "$CK_ENV" MATCHMAKING_APP_ID)" ]] || echo "note: no MATCHMAKING_APP_ID in $CK_ENV yet; game-backend waits in its register step"

  read -r _ ip _ _ user < <(nodes server)
  local dry=""; [[ "${DRY_RUN:-0}" == 1 ]] && dry="--dry-run=server"
  # Namespaces first so the Secrets have somewhere to go, then everything.
  { kubectl kustomize "$K8S_DIR" | ruby -ryaml -e 'YAML.load_stream(STDIN.read).each { |d| puts d.to_yaml if d["kind"] == "Namespace" }'; } |
    ssh_node "$user" "$ip" sudo k3s kubectl apply $dry -f - > /dev/null
  # The analytics database must exist before tower-defense-backend's migrate step (an existing cluster has Postgres).
  if [[ -z "$dry" ]] && ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker get deploy/db > /dev/null 2>&1; then
    ensure_td_db "$user" "$ip"
  fi
  { render_secrets; kubectl kustomize "$K8S_DIR"; } | ssh_node "$user" "$ip" sudo k3s kubectl apply $dry -f -
  [[ -n "$dry" ]] && return 0
  ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker rollout status deploy/db --timeout=180s > /dev/null
  ensure_td_db "$user" "$ip"  # a new cluster: Postgres only exists now (the migrate step retries until then)
  # Game credentials (D7): make sure the matchmaker knows each provisioned game. Secret goes over stdin, not argv.
  ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker rollout status deploy/matchmaker-backend --timeout=180s > /dev/null
  local env name
  for env in "$CK_ENV:Checkers" "$TD_ENV:Tower Defense" "$HE_ENV:Texas Hold'em"; do
    name=${env#*:}; env=${env%%:*}
    [[ -n "$(env_get "$env" MATCHMAKING_APP_ID)" && -n "$(env_get "$env" MATCHMAKING_SECRET)" ]] || continue
    game_app_json "$env" "$name" |
      ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker exec -i deploy/matchmaker-backend -c matchmaker-backend -- python manage.py ensure_game_app
  done
  local g p
  for g in "${ARCADE_GAMES[@]}"; do
    p=${g%%:*}
    jq -n --arg id "$(env_get "$ARC_ENV" "${p}_APP_ID")" --arg s "$(env_get "$ARC_ENV" "${p}_SECRET")" --arg n "${g#*:}" \
      '{app_id: $id, secret: $s, name: $n}' |
      ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker exec -i deploy/matchmaker-backend -c matchmaker-backend -- python manage.py ensure_game_app
  done
  ssh_node "$user" "$ip" sudo k3s kubectl -n ecr-refresh create job "ecr-refresh-manual-$(date +%s)" --from=cronjob/ecr-refresh
}

[[ "${APPLY_LIB_ONLY:-0}" == 1 ]] || main "$@"

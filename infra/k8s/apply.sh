#!/usr/bin/env bash
# Apply everything in infra/k8s to the cluster, plus the Secrets (never in git):
#   infra/secrets/matchmaker.env  DJANGO_SECRET_KEY, POSTGRES_PASSWORD, CHECKERS_DB_PASSWORD   (generated if missing)
#   infra/secrets/checkers.env    DJANGO_SECRET_KEY (generated if missing), MATCHMAKING_APP_ID, MATCHMAKING_SECRET
#   infra/secrets/towerdefense.env MATCHMAKING_APP_ID + MATCHMAKING_SECRET (generated if missing; the matching App is
#                                 created in the matchmaker by `manage.py ensure_game_app`, spec D7)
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
  [[ -e "$f" ]] || { (umask 077; : > "$f"); }
  for k in "$@"; do grep -q "^$k=" "$f" || echo "$k=$(rand 40)" >> "$f"; done
  chmod 600 "$f"
}
env_get() { # file key  (empty if unset)
  awk -F= -v k="$2" '$1 == k { sub(/^[^=]*=/, ""); print; exit }' "$1" 2>/dev/null || true
}
secret_yaml() { # namespace name KEY=VALUE...  -> Secret manifest on stdout
  local ns=$1 name=$2; shift 2
  kubectl create secret generic "$name" -n "$ns" --dry-run=client -o yaml --from-env-file=<(printf '%s\n' "$@")
  echo ---
}
render_secrets() { # needs MM_ENV CK_ENV TD_ENV ECR_ID ECR_KEY
  local pg ck
  pg=$(env_get "$MM_ENV" POSTGRES_PASSWORD); ck=$(env_get "$MM_ENV" CHECKERS_DB_PASSWORD)
  secret_yaml matchmaker db-secret POSTGRES_DB=nexin POSTGRES_USER=nexin "POSTGRES_PASSWORD=$pg" "CHECKERS_DB_PASSWORD=$ck"
  secret_yaml matchmaker matchmaker-backend-secret "DJANGO_SECRET_KEY=$(env_get "$MM_ENV" DJANGO_SECRET_KEY)"
  secret_yaml checkers game-backend-secret "DJANGO_SECRET_KEY=$(env_get "$CK_ENV" DJANGO_SECRET_KEY)" "POSTGRES_PASSWORD=$ck" \
    "MATCHMAKING_APP_ID=$(env_get "$CK_ENV" MATCHMAKING_APP_ID)" "MATCHMAKING_SECRET=$(env_get "$CK_ENV" MATCHMAKING_SECRET)"
  secret_yaml towerdefense tower-defense-backend-secret "DJANGO_SECRET_KEY=$(env_get "$TD_ENV" DJANGO_SECRET_KEY)" \
    "MATCHMAKING_APP_ID=$(env_get "$TD_ENV" MATCHMAKING_APP_ID)" "MATCHMAKING_SECRET=$(env_get "$TD_ENV" MATCHMAKING_SECRET)"
  secret_yaml ecr-refresh aws-ecr-credentials "AWS_ACCESS_KEY_ID=$ECR_ID" "AWS_SECRET_ACCESS_KEY=$ECR_KEY"
}

game_app_json() { # env-file name -> {"app_id", "secret", "name"} on stdout
  jq -n --arg id "$(env_get "$1" MATCHMAKING_APP_ID)" --arg s "$(env_get "$1" MATCHMAKING_SECRET)" --arg n "$2" \
    '{app_id: $id, secret: $s, name: $n}'
}

main() {
  MM_ENV="$SECRETS_DIR/matchmaker.env"; CK_ENV="$SECRETS_DIR/checkers.env"
  ensure_env "$MM_ENV" DJANGO_SECRET_KEY POSTGRES_PASSWORD CHECKERS_DB_PASSWORD
  ensure_env "$CK_ENV" DJANGO_SECRET_KEY
  TD_ENV="$SECRETS_DIR/towerdefense.env"
  ensure_env "$TD_ENV" DJANGO_SECRET_KEY MATCHMAKING_SECRET
  grep -q '^MATCHMAKING_APP_ID=' "$TD_ENV" || echo "MATCHMAKING_APP_ID=$(uuidgen | tr 'A-Z' 'a-z')" >> "$TD_ENV"
  ECR_ID=$(terraform -chdir="$TF_DIR" output -raw ecr_pull_access_key_id)
  ECR_KEY=$(terraform -chdir="$TF_DIR" output -raw ecr_pull_secret_access_key)
  [[ -n "$(env_get "$CK_ENV" MATCHMAKING_APP_ID)" ]] || echo "note: no MATCHMAKING_APP_ID in $CK_ENV yet; game-backend waits in its register step"

  read -r _ ip _ _ user < <(nodes server)
  local dry=""; [[ "${DRY_RUN:-0}" == 1 ]] && dry="--dry-run=server"
  # Namespaces first so the Secrets have somewhere to go, then everything.
  { kubectl kustomize "$K8S_DIR" | ruby -ryaml -e 'YAML.load_stream(STDIN.read).each { |d| puts d.to_yaml if d["kind"] == "Namespace" }'; } |
    ssh_node "$user" "$ip" sudo k3s kubectl apply $dry -f - > /dev/null
  { render_secrets; kubectl kustomize "$K8S_DIR"; } | ssh_node "$user" "$ip" sudo k3s kubectl apply $dry -f -
  [[ -n "$dry" ]] && return 0
  # Game credentials (D7): make sure the matchmaker knows each provisioned game. Secret goes over stdin, not argv.
  ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker rollout status deploy/matchmaker-backend --timeout=180s > /dev/null
  local env name
  for env in "$CK_ENV:Checkers" "$TD_ENV:Tower Defense"; do
    name=${env#*:}; env=${env%%:*}
    [[ -n "$(env_get "$env" MATCHMAKING_APP_ID)" && -n "$(env_get "$env" MATCHMAKING_SECRET)" ]] || continue
    game_app_json "$env" "$name" |
      ssh_node "$user" "$ip" sudo k3s kubectl -n matchmaker exec -i deploy/matchmaker-backend -c matchmaker-backend -- python manage.py ensure_game_app
  done
  ssh_node "$user" "$ip" sudo k3s kubectl -n ecr-refresh create job "ecr-refresh-manual-$(date +%s)" --from=cronjob/ecr-refresh
}

[[ "${APPLY_LIB_ONLY:-0}" == 1 ]] || main "$@"

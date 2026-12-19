#!/usr/bin/env bash
# The CircleCI deploy job (docs/deploys.md). Runs as a pod inside the k3s cluster (container runner, resource class
# brian-fouts/nexin-deploy, infra/k8s/circleci), after the pipeline's build jobs tested and pushed the images.
#   1. copies Secret circleci/nexin-deploy into a private SECRETS_DIR (env files, CI AWS key, GitHub deploy key)
#   2. runs `DEPLOY_CI=1 scripts/deploy.sh <service>...` with scripts/ci/bin first on PATH, so its
#      `ssh <server> sudo k3s kubectl ...` calls run as plain kubectl with this pod's ServiceAccount
# Usage: scripts/ci/deploy.sh [service...]   (no services: apply origin/main as it is)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
NS="${CI_NAMESPACE:-circleci}"

env_get() { awk -F= -v k="$2" '$1 == k { sub(/^[^=]*=/, ""); print; exit }' "$1"; }

SECRETS_DIR=$(mktemp -d); chmod 700 "$SECRETS_DIR"
trap 'rm -rf "$SECRETS_DIR"' EXIT
kubectl -n "$NS" get secret nexin-deploy -o json |
  jq -r '.data | to_entries[] | "\(.key) \(.value)"' |
  while read -r k v; do
    [[ "$k" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "odd key in nexin-deploy: $k" >&2; exit 1; }
    (umask 077; printf %s "$v" | base64 -d > "$SECRETS_DIR/$k")
  done
for f in circleci.env github-deploy-key ecr-pull.env; do
  [[ -s "$SECRETS_DIR/$f" ]] || { echo "Secret $NS/nexin-deploy has no $f: run infra/k8s/apply.sh from the Mac once" >&2; exit 1; }
done
export SECRETS_DIR NEXIN_SECRETS_FIXED=1 TF_DIR=/nonexistent NEXIN_QUEUE=off NEXIN_PRIVATE_SFX=/nonexistent
AWS_ACCESS_KEY_ID=$(env_get "$SECRETS_DIR/circleci.env" CI_AWS_ACCESS_KEY_ID)
AWS_SECRET_ACCESS_KEY=$(env_get "$SECRETS_DIR/circleci.env" CI_AWS_SECRET_ACCESS_KEY)
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION=us-east-1 AWS_REGION=us-east-1

# git over the real ssh with the write deploy key (the checkout's key is read-only); the shim below is kubectl-only
real_ssh=$(command -v ssh)
export GIT_SSH_COMMAND="$real_ssh -i $SECRETS_DIR/github-deploy-key -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
git config user.name "Nexin deploy (CircleCI)"
git config user.email "deploy@nexin.invalid"

export PATH="$ROOT/scripts/ci/bin:$PATH" DEPLOY_CI=1
scripts/deploy.sh "$@"

#!/usr/bin/env bash
# Log Docker in to ECR without the Docker Desktop credential helper. Sourced by build-push.sh and art-image.sh.
#
# Why: `docker login` hands the token to `docker-credential-desktop store`, which hung forever on the owner's Mac
# (2026-12-19), stalling every deploy at the push step. ecr_login instead points DOCKER_CONFIG at a private temp
# dir (mode 700) whose config.json is the user's own minus credsStore/credHelpers/auths, with links to the user's
# cli-plugins, contexts and buildx dirs (so buildx, the Desktop context and builders keep working). The 12-hour
# ECR token lives only in that dir, which is removed when the calling script exits.
# NEXIN_DOCKER_CREDS=desktop keeps the old behaviour (log in through the user's own Docker config).

ecr_docker_config() { # prints the private config dir; $1 = source config dir
  local src=$1 dir d
  dir=$(mktemp -d "${TMPDIR:-/tmp}/nexin-docker.XXXXXX") || return 1
  chmod 700 "$dir"
  for d in cli-plugins contexts buildx; do [[ -e "$src/$d" ]] && ln -s "$src/$d" "$dir/$d"; done
  if [[ -f "$src/config.json" ]]; then
    python3 - "$src/config.json" "$dir/config.json" <<'PY' || { rm -rf "$dir"; return 1; }
import json, sys
c = json.load(open(sys.argv[1]))
for k in ("credsStore", "credHelpers", "auths"):
    c.pop(k, None)
json.dump(c, open(sys.argv[2], "w"))
PY
  else
    echo '{}' > "$dir/config.json"
  fi
  echo "$dir"
}

ecr_login() { # $1 registry, $2 region, $3 aws profile (unused when AWS_ACCESS_KEY_ID is set)
  if [[ "${NEXIN_DOCKER_CREDS:-private}" != desktop ]]; then
    NEXIN_ECR_DOCKER_CONFIG=$(ecr_docker_config "${DOCKER_CONFIG:-$HOME/.docker}") || return 1
    export DOCKER_CONFIG=$NEXIN_ECR_DOCKER_CONFIG
    trap 'rm -rf "$NEXIN_ECR_DOCKER_CONFIG"' EXIT
  fi
  local prof=(--profile "$3")
  [[ -z "${AWS_ACCESS_KEY_ID:-}" ]] || prof=()  # CI: the key in the environment (scripts/ci/build.sh)
  aws ecr get-login-password --region "$2" ${prof[@]+"${prof[@]}"} |
    docker login --username AWS --password-stdin "$1" > /dev/null
}

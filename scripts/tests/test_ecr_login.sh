#!/usr/bin/env bash
# Tests for scripts/ecr-login.sh (ECR login without the Docker Desktop credential helper). Run: scripts/tests/test_ecr_login.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }

T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
SRC=$T/home-docker; mkdir -p "$SRC/cli-plugins" "$SRC/contexts" "$SRC/buildx" "$T/bin"
cat > "$SRC/config.json" <<'J'
{"credsStore": "desktop", "credHelpers": {"x": "y"}, "auths": {"r": {}}, "currentContext": "desktop-linux", "cliPluginsExtraDirs": ["/p"]}
J
# fake aws and docker: docker records which config dir it was given and what it read on stdin
printf '#!/bin/sh\necho "$@" > "%s/aws-args"; echo TOKEN\n' "$T" > "$T/bin/aws"
printf '#!/bin/sh\necho "$DOCKER_CONFIG" > "%s/docker-config"; cat > "%s/docker-stdin"; echo "$@" > "%s/docker-args"\n' "$T" "$T" "$T" > "$T/bin/docker"
chmod +x "$T/bin/aws" "$T/bin/docker"

out=$(PATH="$T/bin:$PATH" DOCKER_CONFIG=$SRC bash -c '. "$1"; ecr_login reg.example us-east-1 prof; echo "dir=$DOCKER_CONFIG"' _ "$DIR/ecr-login.sh")
dir=${out#dir=}
check "login used a private config dir, not the user's" 1 "$([[ "$(cat "$T/docker-config")" == "$dir" && "$dir" != "$SRC" ]] && echo 1)"
check "token piped to docker login" TOKEN "$(cat "$T/docker-stdin")"
check "docker login args" "login --username AWS --password-stdin reg.example" "$(cat "$T/docker-args")"
check "private dir removed when the script exits" 1 "$([[ ! -e "$dir" ]] && echo 1)"

# the config the helper builds: credential helpers and old auths dropped, everything else kept, plugin dirs linked
D=$(DOCKER_CONFIG=$SRC bash -c '. "$1"; ecr_docker_config "$DOCKER_CONFIG"' _ "$DIR/ecr-login.sh")
check "config keeps context and plugin dirs, drops creds" '{"currentContext": "desktop-linux", "cliPluginsExtraDirs": ["/p"]}' "$(cat "$D/config.json")"
check "cli-plugins, contexts, buildx linked" "$SRC/buildx $SRC/cli-plugins $SRC/contexts" "$(readlink "$D/buildx") $(readlink "$D/cli-plugins") $(readlink "$D/contexts")"
check "private dir is mode 700" 700 "$(stat -f %Lp "$D" 2>/dev/null || stat -c %a "$D")"
rm -rf "$D"
check "removing the private dir leaves the user's dirs" 1 "$([[ -d "$SRC/cli-plugins" && -d "$SRC/buildx" ]] && echo 1)"
E=$(bash -c '. "$1"; ecr_docker_config "$2"' _ "$DIR/ecr-login.sh" "$T/none")
check "no user config: empty config" '{}' "$(cat "$E/config.json")"; rm -rf "$E"

check "on the Mac: the named profile" "ecr get-login-password --region us-east-1 --profile prof" "$(cat "$T/aws-args")"
PATH="$T/bin:$PATH" DOCKER_CONFIG=$SRC AWS_ACCESS_KEY_ID=AKIA bash -c '. "$1"; ecr_login reg us-east-1 prof' _ "$DIR/ecr-login.sh"
check "in CI (key in the environment): no profile" "ecr get-login-password --region us-east-1" "$(cat "$T/aws-args")"

# opt-out keeps the user's own config
PATH="$T/bin:$PATH" DOCKER_CONFIG=$SRC NEXIN_DOCKER_CREDS=desktop bash -c '. "$1"; ecr_login reg us-east-1 p' _ "$DIR/ecr-login.sh"
check "NEXIN_DOCKER_CREDS=desktop uses the user's config" "$SRC" "$(cat "$T/docker-config")"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

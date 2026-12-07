#!/usr/bin/env bash
# Tests for scripts/build-push.sh. Run: scripts/tests/test_build_push.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has()   { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] not in output"; fails=$((fails+1)); fi; }

BUILD_PUSH_LIB_ONLY=1 . "$DIR/build-push.sh"
set +e +o pipefail  # the sourced script turns these on
check "repo: game-backend is the checkers repo"  loadstone-gaming/checkers-backend  "$(repo_for game-backend)"
check "repo: game-frontend is the checkers repo" loadstone-gaming/checkers-frontend "$(repo_for game-frontend)"
check "repo: matchmaker keeps its name"          loadstone-gaming/matchmaker-backend "$(repo_for matchmaker-backend)"
check "repo: hold'em backend"                 loadstone-gaming/holdem-backend "$(repo_for holdem-backend)"
check "repo: a gamekit game's backend"        loadstone-gaming/bounty-hunters-backend "$(repo_for bounty-hunters-backend)"
check "repo: a gamekit game's frontend"       loadstone-gaming/sugar-rush-frontend "$(repo_for sugar-rush-frontend)"
repo_for arcade-backend > /dev/null 2>&1; check "repo: the retired arcade is gone" 1 $?
uses_sdk chonk-sticks-backend; check "sdk: gamekit backends use it" 0 $?
uses_sdk chonk-sticks-frontend; check "sdk: gamekit frontends don't" 1 $?
uses_shared chonk-sticks-frontend && uses_shared chonk-sticks-backend; check "shared: both halves of a game use it" 0 $?
uses_shared holdem-backend; check "shared: other services don't" 1 $?
repo_for nope > /dev/null 2>&1; check "repo: unknown service refused" 1 $?

# Tags in a throwaway git repo
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git -C "$T" init -q && git -C "$T" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
mkdir -p "$T/svc" && echo a > "$T/svc/file" && git -C "$T" add svc && git -C "$T" -c user.email=t@t -c user.name=t commit -q -m svc
ROOT=$T
sha=$(git -C "$T" rev-parse --short=12 HEAD)
check "tag: clean folder = sha" "$sha" "$(image_tag svc)"
echo b > "$T/svc/file"; t1=$(image_tag svc)
[[ "$t1" =~ ^$sha-dirty-[0-9a-f]{8}$ ]]; check "tag: modified folder = sha-dirty-hash" 0 $?
check "tag: same changes, same tag" "$t1" "$(image_tag svc)"
echo c > "$T/svc/file"; t2=$(image_tag svc)
[[ "$t2" != "$t1" ]]; check "tag: different changes, different tag" 0 $?
echo b > "$T/svc/file"; echo new > "$T/svc/untracked"; t3=$(image_tag svc)
[[ "$t3" != "$t1" ]]; check "tag: untracked files count" 0 $?
rm "$T/svc/untracked"; git -C "$T" checkout -q -- svc
mkdir -p "$T/other" && echo x > "$T/other/f"
check "tag: changes elsewhere don't dirty this service" "$sha" "$(image_tag svc)"

# Dry run of the real script: arm64 only, pushes the tag it builds, never :latest
out=$(DRY_RUN=1 "$DIR/build-push.sh" ice-shenanigans-backend ice-shenanigans-frontend 2>&1)
has "dry run: a game backend gets the SDK and shared build contexts" "--build-context sdk=$(cd "$DIR/.." && pwd)/sdk/python --build-context shared=" "$out"
has "dry run: a game frontend gets shared + its private art" "--build-context shared=$(cd "$DIR/.." && pwd)/shared --build-context art=docker-image://" "$out"
has "dry run: pushes the game's own repo" "docker push 698077201572.dkr.ecr.us-east-1.amazonaws.com/loadstone-gaming/ice-shenanigans-frontend:" "$out"
out=$(DRY_RUN=1 "$DIR/build-push.sh" game-backend 2>&1)
has "dry run: builds linux/arm64" "build --load --platform linux/arm64" "$out"
has "dry run: game-backend gets the SDK build context" "--build-context sdk=" "$out"
mkdir -p "$T/sdk/python" && echo s > "$T/sdk/python/x" && git -C "$T" add sdk && git -C "$T" -c user.email=t@t -c user.name=t commit -q -m sdk
sha=$(git -C "$T" rev-parse --short=12 HEAD)
echo changed > "$T/sdk/python/x"
[[ "$(image_tag svc sdk/python)" == "$sha-dirty-"* && "$(image_tag svc)" == "$sha" ]]; check "tag: SDK changes dirty SDK users only" 0 $?
git -C "$T" checkout -q -- sdk
has "dry run: pushes to the checkers repo" "docker push 698077201572.dkr.ecr.us-east-1.amazonaws.com/loadstone-gaming/checkers-backend:" "$out"
[[ "$out" != *":latest"* ]]; check "dry run: never tags latest" 0 $?
out=$(DRY_RUN=1 "$DIR/build-push.sh" --no-push matchmaker-frontend 2>&1)
[[ "$out" != *"docker push"* ]]; check "--no-push skips the push" 0 $?
out=$(DRY_RUN=1 "$DIR/build-push.sh" 2>&1)
check "default: the four acceptance-test services" 4 "$(grep -c '^+ docker build' <<< "$out")"
out=$(DRY_RUN=1 "$DIR/build-push.sh" --no-push matchmaker-backend 2>&1)
[[ "$out" != *"build-context"* ]]; check "matchmaker-backend builds without the SDK" 0 $?

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

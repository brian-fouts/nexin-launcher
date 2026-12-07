#!/usr/bin/env bash
# Tests for scripts/deploy.sh. Run: scripts/tests/test_deploy.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }

DEPLOY_LIB_ONLY=1 . "$DIR/deploy.sh"
set +e +o pipefail
check "namespace: tower defense" towerdefense "$(namespace_for tower-defense-frontend)"
check "namespace: hold'em" holdem "$(namespace_for holdem-backend)"
check "namespace: a game's backend"  bounty-hunters "$(namespace_for bounty-hunters-backend)"
check "namespace: a game's frontend" ice-shenanigans "$(namespace_for ice-shenanigans-frontend)"
namespace_for arcade-backend > /dev/null 2>&1; check "namespace: the retired arcade is gone" 1 $?
check "--game: both services of a game" "chonk-sticks-backend chonk-sticks-frontend holdem-backend" \
  "$(expand_games --game chonk-sticks | tr '\n' ' ')$(expand_games holdem-backend)"
check "--game all: 14 services" 14 "$(expand_games --game all | wc -l | tr -d ' ')"
check "tests: a game backend" "scripts/test-backend.sh polar-pickup-backend -q" "$(tests_for polar-pickup-backend)"
check "namespace: checkers"      checkers     "$(namespace_for game-backend)"
check "namespace: matchmaker"    matchmaker   "$(namespace_for matchmaker-backend)"
namespace_for discord-bot > /dev/null 2>&1; check "namespace: undeployed service refused" 1 $?
check "tests: frontend" "scripts/test-frontend.sh game-frontend" "$(tests_for game-frontend)"
check "tests: backend"  "scripts/test-backend.sh tower-defense-backend -q" "$(tests_for tower-defense-backend)"

T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/k.yaml" <<'Y'
images:
  - name: tower-defense-backend
    newName: x/loadstone-gaming/tower-defense-backend
    newTag: aaaaaaaaaaaa
  - name: tower-defense-frontend
    newName: x/loadstone-gaming/tower-defense-frontend
    newTag: bbbbbbbbbbbb
Y
pin_tag "$T/k.yaml" tower-defense-frontend 123456789abc
check "pin: the named image gets the tag, quoted" "    newTag: \"123456789abc\"" "$(sed -n 7p "$T/k.yaml")"
check "pin: other images untouched" "    newTag: aaaaaaaaaaaa" "$(sed -n 4p "$T/k.yaml")"
pin_tag "$T/k.yaml" tower-defense-backend 982499186987
check "pin: an all-digit tag stays a string (YAML would read a number)" "    newTag: \"982499186987\"" "$(sed -n 4p "$T/k.yaml")"
pin_tag "$T/k.yaml" nope 1 2> /dev/null; check "pin: unknown image refused" 1 $?

# Tree checks in a throwaway repo with its own origin
g() { git -C "$T/w" -c user.email=t@t -c user.name=t "$@"; }
git init -q --bare "$T/origin.git"
git init -q -b main "$T/w" && g commit -q --allow-empty -m init && g remote add origin "$T/origin.git" && g push -q origin main
ROOT="$T/w"
check_tree 2> /dev/null; check "tree: clean main passes" 0 $?
echo x > "$T/w/f" && g add f && g commit -q -m f && echo y > "$T/w/f"
check_tree 2> /dev/null; check "tree: uncommitted changes refused" 1 $?
g checkout -q -- f && g checkout -q -b feature
check_tree 2> /dev/null; check "tree: other branch refused" 1 $?
g checkout -q main && g push -q origin main && g reset -q --hard HEAD~1
check_tree 2> /dev/null; check "tree: behind origin refused" 1 $?

out=$("$DIR/deploy.sh" 2>&1); check "usage without services" 2 $?
"$DIR/deploy.sh" discord-bot > /dev/null 2>&1; check "unknown service refused before anything runs" 1 $?

# The EXIT trap runs after main returns: it must not depend on main's local variables (set -u)
out=$(bash -c 'set -u; f() { local t; t=$(mktemp); '"$(grep -o "trap \".*\" EXIT" "$DIR/deploy.sh" | sed 's/tags_file/t/g')"'; }; f; echo done' 2>&1)
check "cleanup trap survives set -u" "done" "$out"

# The pipeline pushes as nexin-terraform (managed policy nexin-pipeline), never as the old loadstone user.
grep -q 'export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/deploy.sh" && grep -q -- '--profile "${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/build-push.sh"
check "pipeline AWS identity is nexin-terraform" 0 $?

(( fails == 0 )) && echo "all ok" || { echo "$fails failed"; exit 1; }

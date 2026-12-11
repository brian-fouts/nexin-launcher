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
check "namespace: arcade" arcade "$(namespace_for arcade-frontend)"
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

# Source checks in a throwaway repo with its own origin
g() { git -C "$T/w" -c user.email=t@t -c user.name=t "$@"; }
git init -q --bare "$T/origin.git"
git init -q -b main "$T/w" && g commit -q --allow-empty -m init && g remote add origin "$T/origin.git" && g push -q origin main
ROOT="$T/w"
check_source 2> /dev/null; check "source: clean main passes" 0 $?
echo x > "$T/w/f" && g add f && g commit -q -m f && g push -q origin main && echo y > "$T/w/f"
err=$(check_source 2>&1); check "source: other sessions' uncommitted edits don't block" 0 $?
check "source: says uncommitted edits aren't deployed" 1 "$(grep -c 'not deployed' <<< "$err")"
g commit -q -am local
check_source 2> /dev/null; check "source: unpushed commit refused (it would silently not ship)" 1 $?
# pushed from another worktree as a cherry-pick (same patch, other SHA) while this checkout was behind: not "unpushed"
git clone -q "$T/origin.git" "$T/cp" && git -C "$T/cp" fetch -q "$T/w" main && git -C "$T/cp" -c user.email=t@t -c user.name=t commit -q --allow-empty -m other \
  && git -C "$T/cp" -c user.email=t@t -c user.name=t cherry-pick "$(g rev-parse HEAD)" > /dev/null && git -C "$T/cp" push -q origin HEAD:main
check_source 2> /dev/null; check "source: commit already on origin/main as a cherry-pick passes" 0 $?
git -C "$T/cp" reset -q --hard HEAD~2 && git -C "$T/cp" push -q -f origin HEAD:main && rm -rf "$T/cp"

# Worktree: exactly origin/main, without the source checkout's local commits or edits; the lock dir is shared
echo z > "$T/w/f"
wt=$(make_worktree "$T/w")
check "worktree: at origin/main" "$(git -C "$T/origin.git" rev-parse main)" "$(git -C "$wt" rev-parse HEAD)"
check "worktree: source edits not in it" "x" "$(cat "$wt/f")"
check "worktree: shares the lock location" "$(git_common_dir "$T/w")" "$(git_common_dir "$wt")"
check "main checkout found from a worktree" "$(cd "$T/w" && pwd -P)" "$(main_checkout "$wt")"

# Push: another session pushed meanwhile -> rebase and push, both commits on main
git clone -q "$T/origin.git" "$T/other" && echo o > "$T/other/o" && git -C "$T/other" add o \
  && git -C "$T/other" -c user.email=t@t -c user.name=t commit -q -m other && git -C "$T/other" push -q origin HEAD:main
echo d > "$wt/k" && git -C "$wt" add k && git -C "$wt" -c user.email=t@t -c user.name=t commit -q -m "Deploy x"
(cd "$wt" && GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t push_main); check "push: rebases over a concurrent push" 0 $?
check "push: both commits on main" "Deploy x other" "$(git -C "$T/origin.git" log --format=%s -2 main | tr '\n' ' ' | sed 's/ $//')"
git -C "$T/w" worktree remove --force "$wt"

# Lock: one deploy at a time, waits, times out, takes over stale locks, releases only its own
LOCK_DIR="$T/lock"; LOCK_POLL=1
LOCK_WAIT=0 acquire_lock "deploy a" 2> /dev/null; check "lock: free lock taken" "0 1" "$? $LOCK_HELD"
check "lock: records our pid" "$$" "$(cat "$LOCK_DIR/pid")"
grep -q "^deploy a (pid $$" "$LOCK_DIR/info"; check "lock: records who holds it" 0 $?
release_lock; [[ -e "$LOCK_DIR" ]]; check "lock: released" 1 $?
sleep 30 & holder=$!
mkdir "$LOCK_DIR" && echo $holder > "$LOCK_DIR/pid" && date +%s > "$LOCK_DIR/started" && echo "deploy b" > "$LOCK_DIR/info"
err=$(LOCK_WAIT=0 acquire_lock "deploy c" 2>&1); check "lock: held by a live deploy -> gives up after the wait" 1 $?
check "lock: says who holds it" 1 "$(grep -c 'deploy b' <<< "$err")"
check "lock: live holder's lock untouched" "$holder" "$(cat "$LOCK_DIR/pid")"
(command sleep 2; rm -rf "$LOCK_DIR") &
LOCK_WAIT=10 acquire_lock "deploy d" 2> /dev/null; check "lock: waits, then takes it when released" "0 $$" "$? $(cat "$LOCK_DIR/pid")"
release_lock
mkdir "$LOCK_DIR" && echo $holder > "$LOCK_DIR/pid" && echo 1 > "$LOCK_DIR/started"
LOCK_WAIT=0 LOCK_TTL=3600 acquire_lock "deploy e" 2> /dev/null; check "lock: older than the TTL -> taken over" "0 $$" "$? $(cat "$LOCK_DIR/pid")"
release_lock
kill $holder 2> /dev/null; wait $holder 2> /dev/null
mkdir "$LOCK_DIR" && echo $holder > "$LOCK_DIR/pid" && date +%s > "$LOCK_DIR/started"
LOCK_WAIT=0 acquire_lock "deploy f" 2> /dev/null; check "lock: holder process gone -> taken over" "0 $$" "$? $(cat "$LOCK_DIR/pid")"
release_lock
mkdir "$LOCK_DIR"
LOCK_WAIT=0 acquire_lock "deploy g" 2> /dev/null; check "lock: half-written fresh lock is not stolen" 1 $?
rmdir "$LOCK_DIR"
LOCK_WAIT=0 acquire_lock "deploy h" 2> /dev/null && echo 99999 > "$LOCK_DIR/pid"
release_lock; [[ -e "$LOCK_DIR" ]]; check "lock: never releases a lock another deploy took over" 0 $?
rm -rf "$LOCK_DIR"; LOCK_HELD=0

out=$("$DIR/deploy.sh" 2>&1); check "usage without services" 2 $?
"$DIR/deploy.sh" discord-bot > /dev/null 2>&1; check "unknown service refused before anything runs" 1 $?

# The EXIT trap runs after main returns: it must work with only globals set (set -u), and release the lock
out=$(LOCK_DIR="$T/lock2" bash -c 'set -u; DEPLOY_LIB_ONLY=1; . "$0"; LOCK_DIR="'"$T"'/lock2"; LOCK_WAIT=0 acquire_lock x; trap cleanup EXIT; echo done' "$DIR/deploy.sh" 2>&1)
check "cleanup trap survives set -u" "done" "$out"
[[ -e "$T/lock2" ]]; check "cleanup trap releases the lock" 1 $?

# The pipeline pushes as nexin-terraform (managed policy nexin-pipeline), never as the old loadstone user.
grep -q 'export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/deploy.sh" && grep -q -- '--profile "${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/build-push.sh"
check "pipeline AWS identity is nexin-terraform" 0 $?

(( fails == 0 )) && echo "all ok" || { echo "$fails failed"; exit 1; }

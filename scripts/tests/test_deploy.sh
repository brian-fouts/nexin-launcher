#!/usr/bin/env bash
# Tests for scripts/deploy.sh. Run: scripts/tests/test_deploy.sh
set -u
export NEXIN_QUEUE=off  # unit tests with fake tools never wait behind real Docker jobs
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
LOCK_WAIT=0 acquire_lock "deploy h" 2> /dev/null && echo other-token > "$LOCK_DIR/token"
release_lock 2> /dev/null; [[ -e "$LOCK_DIR" ]]; check "lock: never releases a lock another deploy took over" 0 $?
rm -rf "$LOCK_DIR"; LOCK_HELD=0
# Heartbeat: a live holder that keeps making progress is not stale, however long ago it started; one that stopped is
LOCK_WAIT=0 acquire_lock "deploy i" 2> /dev/null
echo 1 > "$LOCK_DIR/started"; lock_check "step one"
lock_stale; check "lock: live holder with a fresh heartbeat is not stale" 1 $?
check "lock: records the holder's current step" "step one" "$(cat "$LOCK_DIR/step")"
grep -q "now: step one" <<< "$(lock_info)"; check "lock: waiters see who holds it and the step" 0 $?
touch -t 202001010000 "$LOCK_DIR/heartbeat"
LOCK_TTL=900 lock_stale; check "lock: no heartbeat for DEPLOY_LOCK_TTL -> stale" 0 $?
release_lock 2> /dev/null
# An older deploy.sh's lock (no token/heartbeat; its tests ran inside it) gets the old 1 h TTL, not 15 min
mkdir "$LOCK_DIR" && echo $$ > "$LOCK_DIR/pid" && echo $(( $(date +%s) - 1200 )) > "$LOCK_DIR/started"
lock_stale; check "lock: an old-format lock held 20 min is not stale yet" 1 $?
echo $(( $(date +%s) - 4000 )) > "$LOCK_DIR/started"; lock_stale; check "lock: an old-format lock past 1 h is stale" 0 $?
rm -rf "$LOCK_DIR"
# Lost lock: a later deploy took ours over -> the next protected step stops, exit 3, and says who has it
out=$(set +e; LOCK_WAIT=0 acquire_lock "deploy j" 2> /dev/null; echo "x" > "$LOCK_DIR/token"; echo "deploy k (pid 1)" > "$LOCK_DIR/info"
  lock_check "apply" 2>&1; echo "applied anyway") 2>&1; rc=$?
check "lock: lost lock stops before the step" "3" "$rc"
grep -q "lost the deploy lock to deploy k (pid 1).*; stopped before: apply; nothing further applied" <<< "$out"; check "lock: says it lost the lock, to whom" 0 $?
grep -q "applied anyway" <<< "$out"; check "lock: nothing runs after losing it" 1 $?
check "lock: the new holder's lock is left alone" "x" "$(cat "$LOCK_DIR/token")"
rm -rf "$LOCK_DIR"; LOCK_HELD=0
# Defaults: held ~5 min, stale after 15 without a heartbeat, waiters wait up to 30 min
check "lock: defaults" "900 1800" "$(grep -o 'DEPLOY_LOCK_TTL:-[0-9]*' "$DIR/deploy.sh" | cut -d- -f2) $(grep -o 'DEPLOY_LOCK_WAIT:-[0-9]*' "$DIR/deploy.sh" | cut -d- -f2)"

# --- release-based services (feedback 2026-12-08 step 16)
R="$T/rel"; mkdir -p "$R/infra/k8s/arcade"; cd "$R"
cat > infra/k8s/arcade/kustomization.yaml <<'Y'
namespace: arcade
resources:
  - namespace.yaml
  - backend.yaml
configMapGenerator:
  - name: arcade-backend-config
    literals:
      - DEBUG=false
  - name: other-config
    literals:
      - A=1
images:
  - name: arcade-backend
    newName: reg/arcade-backend
    newTag: "000000000000"
Y
cat > infra/k8s/arcade/arcade-backend.release.yaml <<'Y'
#@legacy backend.yaml
#@legacy-config arcade-backend-config
#@release
---
kind: Deployment
metadata: { name: arcade-backend-__TAG__ }
image: __IMAGE__:__TAG__
#@shared
---
kind: Service
newest: __NEWEST__
paths:
#@path
  - /r/__TAG__/ws
#@end
Y
releases_enabled arcade-backend; check "releases: opt-in by template" 0 $?
releases_enabled arcade-frontend; check "releases: other services stay single-Deployment" 1 $?
check "releases: deploy_name before the first release" arcade-backend "$(deploy_name arcade-backend)"
check "releases: deploy_name of a plain service" arcade-frontend "$(deploy_name arcade-frontend)"
# 2026-12-11: release_status ran ssh inside main's `while read ... < $DEPLOY_TAGS` loop and ssh read the rest of the
# list, so only the first service was pinned. release_status must leave stdin alone; main reads the list up front.
ssh() { local a; for a; do [[ "$a" == -n ]] && return 0; done; cat > /dev/null; }  # a real ssh without -n eats stdin
check "release_status leaves stdin for the caller" "a b" "$(printf 'a\nb\n' | { release_status arcade arcade-backend x; tr '\n' ' ' | sed 's/ $//'; })"
unset -f ssh
check "main reads the whole tag list before its loops run anything" "2 0" "$(grep -c 'entries+=("$entry"); done < "$DEPLOY_TAGS"' "$DIR/deploy.sh") $(grep -c 'read -r -u 3' "$DIR/deploy.sh")"
STATUS="$T/status"; mkdir -p "$STATUS"
release_status() { cat "$STATUS/$3.json" 2> /dev/null; }  # fake cluster: one status file per release
busy() { echo '{"release":"'"$1"'","sessions":[{"game":"Castle Squabble","session_id":"abcdef1234567890","state":"in_progress","players":["Ann","Bo"]}]}' > "$STATUS/$1.json"; }
idle() { echo '{"release":"'"$1"'","sessions":[]}' > "$STATUS/$1.json"; }
check "status: live session count" 1 "$(busy x1; release_status arcade arcade-backend x1 | session_count)"
check "status: unreadable -> ?" "?" "$(echo nope | session_count)"
check "status: describes each session" "  Castle Squabble abcdef12 in_progress: Ann, Bo" "$(release_status arcade arcade-backend x1 | describe_sessions)"
# CTO A5: player names are user input; control characters (terminal escapes, newlines) never reach the deploy log
check "status: control characters in names are stripped" "  Castle Squabble abcdef12 in_progress: [31mEve, Bo" \
  "$(echo '{"sessions":[{"game":"Castle Squabble","session_id":"abcdef1234567890","state":"in_progress","players":["\u001b[31mEve\n\r","B\u0007o\u009b"]}]}' | describe_sessions)"
release_ready() { cat "$STATUS/$3.ready" 2> /dev/null || echo 1; }  # fake cluster: ready pods per release (default 1)
rel() { update_releases arcade-backend "$1" 2> "$T/rel.err" > /dev/null; live_releases infra/k8s/arcade/arcade-backend-releases.yaml | tr '\n' ' ' | sed 's/ $//'; }
check "releases: first deploy" "aaaaaaaaaaa1" "$(rel aaaaaaaaaaa1)"
check "releases: first deploy replaces the old Deployment in the kustomization" "  - arcade-backend-releases.yaml" "$(sed -n 4p infra/k8s/arcade/kustomization.yaml)"
check "releases: the old Deployment's config generator is removed, others stay (A4)" "configMapGenerator:|  - name: other-config|images:" \
  "$(grep -E '^[a-zA-Z]|name: .*-config' infra/k8s/arcade/kustomization.yaml | grep -A2 configMapGenerator | paste -sd'|' -)"
grep -qx "  - backend.yaml" infra/k8s/arcade/kustomization.yaml; check "releases: old Deployment file no longer applied" 1 $?
check "releases: deploy_name is the newest release" arcade-backend-aaaaaaaaaaa1 "$(deploy_name arcade-backend)"
# CI (busybox awk) once lost the race with `| head -1`: SIGPIPE under pipefail gave the bare name, rollout of a missing Deployment
check "releases: deploy_name with many live lines under pipefail" arcade-backend-aaaaaaaaaaa1 \
  "$(set -o pipefail; live_releases() { echo aaaaaaaaaaa1; seq 1 200000; }; deploy_name arcade-backend)"
check "releases: rendered from the template" "image: reg/arcade-backend:aaaaaaaaaaa1" "$(grep image: infra/k8s/arcade/arcade-backend-releases.yaml)"
check "releases: redeploying the newest changes nothing" "aaaaaaaaaaa1" "$(rel aaaaaaaaaaa1)"
check "releases: kustomization edited once" 1 "$(grep -c 'arcade-backend-releases.yaml' infra/k8s/arcade/kustomization.yaml)"
idle aaaaaaaaaaa1
check "releases: the previous newest drains even when empty" "bbbbbbbbbbb2 aaaaaaaaaaa1" "$(rel bbbbbbbbbbb2)"
busy bbbbbbbbbbb2
check "releases: an empty draining release is removed" "ccccccccccc3 bbbbbbbbbbb2" "$(rel ccccccccccc3)"
grep -q "aaaaaaaaaaa1 drained (removed)" "$T/rel.err"; check "releases: says which drained" 0 $?
busy ccccccccccc3
check "releases: newest + 2 draining" "ddddddddddd4 ccccccccccc3 bbbbbbbbbbb2" "$(rel ddddddddddd4)"
busy ddddddddddd4
check "releases: a 4th live release stops the oldest" "eeeeeeeeeee5 ddddddddddd4 ccccccccccc3" "$(rel eeeeeeeeeee5)"
grep -q "stopping bbbbbbbbbbb2, over the cap of 3 live releases (1 sessions" "$T/rel.err"; check "releases: logs the release the cap stops" 0 $?
idle ddddddddddd4; busy eeeeeeeeeee5; busy ccccccccccc3
check "releases: over the cap, an empty release goes before a busy one" "fffffffffff6 eeeeeeeeeee5 ccccccccccc3" "$(rel fffffffffff6)"
rm -f "$STATUS/eeeeeeeeeee5.json" "$STATUS/ccccccccccc3.json"; busy fffffffffff6
check "releases: unreadable status counts as busy (oldest stopped by the cap only)" "ggggggggggg7 fffffffffff6 eeeeeeeeeee5" "$(rel ggggggggggg7)"
blk() { awk -v t="$1" '$0 == "#@begin " t { on = 1; next } $0 == "#@end " t { on = 0 } on' infra/k8s/arcade/arcade-backend-releases.yaml; }
before=$(blk fffffffffff6); sed -i.bak 's/image: __IMAGE__/image: changed\/__IMAGE__/' infra/k8s/arcade/arcade-backend.release.yaml
busy ggggggggggg7; busy eeeeeeeeeee5; rel hhhhhhhhhhh8 > /dev/null
check "releases: a kept release's block is frozen (a template change never restarts a draining pod)" "$before" "$(blk fffffffffff6)"
check "releases: a new release uses the current template" "image: changed/reg/arcade-backend:hhhhhhhhhhh8" "$(blk hhhhhhhhhhh8 | grep image:)"
check "releases: shared part keeps the previous newest until the rollout passes (A1), routes every live release" "newest: ggggggggggg7 /r/hhhhhhhhhhh8/ws /r/ggggggggggg7/ws /r/fffffffffff6/ws" \
  "$(sed -n '/^#@shared/,$p' infra/k8s/arcade/arcade-backend-releases.yaml | grep -E 'newest|/r/' | tr -s ' ' | sed 's/^ //; s/^- //' | tr '\n' ' ' | sed 's/ $//')"
check "releases: kustomization still valid after edits" "namespace: arcade" "$(head -1 infra/k8s/arcade/kustomization.yaml)"
# CTO A2: a release whose status can't be read and has no ready pod (crash-looping) is dropped, not kept as busy
rm -f "$STATUS/fffffffffff6.json"; echo 0 > "$STATUS/fffffffffff6.ready"
cp infra/k8s/arcade/arcade-backend-releases.yaml "$T/rel.saved"
check "releases: a crash-looping release (no status, 0 ready) is dropped first" "iiiiiiiiiii9 hhhhhhhhhhh8 ggggggggggg7" "$(rel iiiiiiiiiii9)"
grep -q "fffffffffff6 not-ready (no ready pod: removed)" "$T/rel.err"; check "releases: says which had no ready pod" 0 $?
check "releases: serving stays on a still-live release" "#@shared ggggggggggg7" "$(grep '^#@shared' infra/k8s/arcade/arcade-backend-releases.yaml)"
cp "$T/rel.saved" infra/k8s/arcade/arcade-backend-releases.yaml; busy fffffffffff6; rm -f "$STATUS/fffffffffff6.ready"
# gc: deletes every Deployment of the service that isn't listed, logs its sessions, keeps the shared Service name
SSH_LOG="$T/ssh.log"; : > "$SSH_LOG"
ssh() { [[ "$1" == -n ]] && shift; shift; echo "$*" >> "$SSH_LOG"; case "$*" in
  *"get deploy -l app=arcade-backend"*) printf 'deployment.apps/%s\n' arcade-backend arcade-backend-hhhhhhhhhhh8 arcade-backend-ggggggggggg7 arcade-backend-fffffffffff6 arcade-backend-eeeeeeeeeee5 ;;
  *"get deploy/arcade-backend -o name"*) return 1 ;;  # the old Deployment is gone
  *"get cm -o name"*) printf 'configmap/%s\n' arcade-backend-config-5h2k8t9mbf arcade-backend-release other-config-abcdefghij ;; esac; }
release_status() { [[ "$3" == "" ]] && return 1; cat "$STATUS/$3.json" 2> /dev/null; }
out=$(gc_releases arcade-backend)
check "gc: deletes only unlisted releases (and the old Deployment, not its Service name)" \
  "sudo k3s kubectl -n arcade delete deploy/arcade-backend --ignore-not-found|sudo k3s kubectl -n arcade delete deploy/arcade-backend-eeeeeeeeeee5 svc/arcade-backend-eeeeeeeeeee5 --ignore-not-found|sudo k3s kubectl -n arcade delete cm/arcade-backend-config-5h2k8t9mbf --ignore-not-found" \
  "$(grep delete "$SSH_LOG" | paste -sd'|' -)"
check "gc: logs the sessions a stop ends" "stopping arcade-backend: its sessions are unknown (no status file: a pre-release build or not running)|stopping arcade-backend-eeeeeeeeeee5: ends 1 session(s)|  Castle Squabble abcdef12 in_progress: Ann, Bo|removing unused ConfigMap arcade-backend-config-5h2k8t9mbf" \
  "$(paste -sd'|' - <<< "$out")"
unset -f ssh
cd "$DIR/.."

# Games that start on demand (docs/game-servers.md): no rollout; wait until new matches use the version
on_demand game-backend; check "on demand: checkers" 0 $?
on_demand arcade-backend; check "on demand: not the arcade" 1 $?
SSH_LOG="$T/ssh-od.log"; N="$T/od"; export PUBLISH_POLL=0 PUBLISH_TRIES=4
ssh() { echo "$*" >> "$SSH_LOG"; [[ "$*" != *"get cronjob"* ]] || { echo x >> "$N"; eval "$ANSWER"; }; }
: > "$SSH_LOG"; : > "$N"; ANSWER='(( $(wc -l < "$N") < 3 )) && echo "i:2,i:1," || echo "i:2,i:2,"'
out=$(wait_published game-backend 2>&1); check "on demand: waits until the new version is published" "0 3" "$? $(wc -l < "$N" | tr -d ' ')"
check "on demand: then the always-running servers go, without waiting for their games" 1 \
  "$(grep -c -- '-n checkers delete deploy/game-backend svc/game-backend --ignore-not-found --wait=false' "$SSH_LOG")"
: > "$SSH_LOG"; : > "$N"; ANSWER='echo "i:2,i:1,i:2"'
out=$(wait_published game-backend 2>&1); check "on demand: a version that can't be published fails the deploy at once" "1 1" "$? $(wc -l < "$N" | tr -d ' ')"
: > "$N"; ANSWER='echo "i:2,,"'
wait_published game-backend > /dev/null 2>&1; check "on demand: gives up when it takes too long" "1 4" "$? $(wc -l < "$N" | tr -d ' ')"
: > "$N"; ANSWER='return 1'
wait_published game-backend > /dev/null 2>&1; check "on demand: a cluster that doesn't answer is no success" 1 $?
check "on demand: ... and nothing was removed" 0 "$(grep -c delete "$SSH_LOG")"
cmd=$(grep -m1 'get cronjob' "$SSH_LOG"); mkdir -p "$T/kb"; printf '#!/bin/sh\nexit 0\n' > "$T/kb/kubectl"; chmod +x "$T/kb/kubectl"
PATH="$T/kb:$PATH" "$DIR/ci/bin/ssh" -n x "${cmd#*orangepi@* }" > /dev/null 2>&1; check "on demand: the CI job's ssh takes the question" 0 $?
unset -f ssh; unset PUBLISH_POLL PUBLISH_TRIES

out=$("$DIR/deploy.sh" matchmaker-frontend 2>&1); check "from the Mac: refused, deploys run in CircleCI" 2 $?
check "... and says how to deploy" 1 "$(grep -c 'deploys run in CircleCI' <<< "$out")"
out=$(DEPLOY_LOCAL=1 "$DIR/deploy.sh" 2>&1); check "usage without services" 2 $?
DEPLOY_LOCAL=1 "$DIR/deploy.sh" discord-bot > /dev/null 2>&1; check "unknown service refused before anything runs" 1 $?
DEPLOY_CI=1 "$DIR/deploy.sh" discord-bot > /dev/null 2>&1; check "CI: unknown service refused before anything runs" 1 $?

# The EXIT trap runs after main returns: it must work with only globals set (set -u), and release the lock
out=$(LOCK_DIR="$T/lock2" bash -c 'set -u; DEPLOY_LIB_ONLY=1; . "$0"; LOCK_DIR="'"$T"'/lock2"; LOCK_WAIT=0 acquire_lock x; trap cleanup EXIT; echo done' "$DIR/deploy.sh" 2> /dev/null)
check "cleanup trap survives set -u" "done" "$out"
[[ -e "$T/lock2" ]]; check "cleanup trap releases the lock" 1 $?

# The pipeline pushes as nexin-terraform (managed policy nexin-pipeline), never as the old loadstone user.
grep -q 'export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/deploy.sh" && grep -q -- 'ecr_login "$REGISTRY" "$REGION" "${NEXIN_AWS_PROFILE:-nexin-terraform}"' "$DIR/build-push.sh"
check "pipeline AWS identity is nexin-terraform" 0 $?

# Step 7 (2026-12-17): a failing art check rolls that service back, exactly once, and fails the deploy before stable
V="$T/verify"; mkdir -p "$V/matchmaker-frontend" "$V/arcade-frontend" && touch "$V/matchmaker-frontend/art.lock" "$V/arcade-frontend/art.lock"
ART_PREV="$T/art_prev"; echo "matchmaker-frontend 111111111111" > "$ART_PREV"; SSH_LOG="$T/ssh7.log"; : > "$SSH_LOG"
ssh() { echo "$*" >> "$SSH_LOG"; }
verify_art() { echo "$*" >> "$T/verify.log"; [[ "$*" != *matchmaker-frontend* ]]; }  # matchmaker's art is served wrong
: > "$T/verify.log"
out=$(cd "$V" && verify_art_step "matchmaker-frontend x/r:a" "arcade-frontend x/r:b" "game-backend x/r:c" 2>&1); rc=$?
check "verify-art fail: step fails" 1 "$rc"
check "verify-art fail: exactly one rollout undo, for that service" "1 1" \
  "$(grep -c 'rollout undo' "$SSH_LOG") $(grep -c 'kubectl -n matchmaker rollout undo deploy/matchmaker-frontend && .*rollout status deploy/matchmaker-frontend' "$SSH_LOG")"
check "verify-art fail: says it rolled back" 1 "$(grep -c 'ROLLED BACK matchmaker-frontend' <<< "$out")"
check "verify-art: passes --since the replaced tag and --at the image's own; services without art.lock skipped" "--at a --since 111111111111 matchmaker-frontend|--at b --since  arcade-frontend" "$(paste -sd'|' - < "$T/verify.log")"
: > "$SSH_LOG"; (cd "$V" && verify_art_step "arcade-frontend x/r:b" > /dev/null 2>&1); check "verify-art pass: step passes" 0 $?
check "verify-art pass: nothing rolled back" 0 "$(grep -c 'rollout undo' "$SSH_LOG")"
ssh() { return 1; }
out=$(cd "$V" && verify_art_step "matchmaker-frontend x/r:a" 2>&1); check "verify-art fail + failed undo: step still fails" 1 $?
check "verify-art fail + failed undo: says to undo by hand" 1 "$(grep -c 'ROLLBACK OF matchmaker-frontend FAILED' <<< "$out")"
unset -f ssh verify_art
check "ship: a failed art step exits before stable moves" 1 "$(sed -n '/^ship()/,/^}/p' "$DIR/deploy.sh" | awk '/verify_art_step/ { v = NR } /move_stable/ { m = NR } END { print (v && m && v < m) }')"
grep -q 'verify_art_step .* || exit 1' "$DIR/deploy.sh"; check "main: a failed art step exits non-zero" 0 $?

# cto AG5: the shared-copy check gates a frontend deploy that holds shared copies, before the lock
printf '#!/usr/bin/env bash\necho "FAIL arcade-frontend/src/art/animGraph.ts is the shared copy"; exit 1\n' > "$T/sa-fail.sh"
printf '#!/usr/bin/env bash\necho ok; echo ran >> "%s"\n' "$T/sa.ran" > "$T/sa-ok.sh"; chmod +x "$T/sa-fail.sh" "$T/sa-ok.sh"
out=$(SHARED_ART_TEST="$T/sa-fail.sh" shared_art_gate game-backend arcade-frontend 2>&1); check "shared copies: a FAIL stops an arcade-frontend deploy" 1 $?
check "shared copies: the failing copy is named" 1 "$(grep -c 'animGraph.ts is the shared copy' <<< "$out")"
SHARED_ART_TEST="$T/sa-fail.sh" shared_art_gate matchmaker-frontend > /dev/null 2>&1; check "shared copies: a FAIL stops a matchmaker-frontend deploy" 1 $?
SHARED_ART_TEST="$T/sa-fail.sh" shared_art_gate arcade-backend > /dev/null 2>&1; check "shared copies: a FAIL stops an arcade-backend deploy (Fang's light fixture)" 1 $?
SHARED_ART_TEST="$T/sa-fail.sh" shared_art_gate game-backend game-frontend > /dev/null 2>&1; check "shared copies: not run for other services" 0 $?
rm -f "$T/sa.ran"; SHARED_ART_TEST="$T/sa-ok.sh" shared_art_gate matchmaker-frontend arcade-frontend > /dev/null 2>&1; check "shared copies: a pass goes on" 0 $?
check "shared copies: run once per deploy" 1 "$(wc -l < "$T/sa.ran" | tr -d ' ')"
check "main: the shared-copy gate runs before the tests and the lock, and exits" 1 "$(sed -n '/^main()/,/^}/p' "$DIR/deploy.sh" | awk '/shared_art_gate "\$@" \|\| exit 1/ { g = NR } /phase tests/ { t = NR } /acquire_lock/ && !l { l = NR } END { print (g && t && l && g < t && g < l) }')"

# Sounds page C3: the sound catalogue check gates the four frontends' deploys, before the lock
printf '#!/usr/bin/env bash\necho "FAIL holdem-frontend/public/sfx/e9.mp3 is not in sounds.json"; exit 1\n' > "$T/sc-fail.sh"
printf '#!/usr/bin/env bash\necho ok; echo ran >> "%s"\n' "$T/sc.ran" > "$T/sc-ok.sh"; chmod +x "$T/sc-fail.sh" "$T/sc-ok.sh"
for svc in matchmaker-frontend arcade-frontend tower-defense-frontend holdem-frontend; do
  SOUNDS_CATALOG_TEST="$T/sc-fail.sh" sounds_catalog_gate arcade-backend "$svc" > /dev/null 2>&1; check "sound catalogue: a FAIL stops a $svc deploy" 1 $?
done
out=$(SOUNDS_CATALOG_TEST="$T/sc-fail.sh" sounds_catalog_gate holdem-frontend 2>&1); check "sound catalogue: the mismatch is named" 1 "$(grep -c 'e9.mp3 is not in sounds.json' <<< "$out")"
SOUNDS_CATALOG_TEST="$T/sc-fail.sh" sounds_catalog_gate arcade-backend game-frontend matchmaker-backend > /dev/null 2>&1; check "sound catalogue: not run for other services" 0 $?
rm -f "$T/sc.ran"; SOUNDS_CATALOG_TEST="$T/sc-ok.sh" sounds_catalog_gate matchmaker-frontend arcade-frontend holdem-frontend > /dev/null 2>&1; check "sound catalogue: a pass goes on" 0 $?
check "sound catalogue: run once per deploy" 1 "$(wc -l < "$T/sc.ran" | tr -d ' ')"
check "main: the sound catalogue gate runs before the tests and the lock, and exits" 1 "$(sed -n '/^main()/,/^}/p' "$DIR/deploy.sh" | awk '/sounds_catalog_gate "\$@" \|\| exit 1/ { g = NR } /phase tests/ { t = NR } /acquire_lock/ && !l { l = NR } END { print (g && t && l && g < t && g < l) }')"
(cd "$DIR/.." && node scripts/tests/test_sounds_catalog.mjs --root . > /dev/null 2>&1); check "sound catalogue: the real check passes on this tree" 0 $?

# Epidemic files (docs/art/README.md "Epidemic files: private-sfx"): never in git; the deploy copies them from the main
# checkout's private-sfx/<host>/ into the deploy tree before the catalogue gate, hidden from git status (clean tag)
P="$T/psfx"; git init -q "$P/tree" && for d in arcade-frontend tower-defense-frontend holdem-frontend; do
  mkdir -p "$P/tree/$d/public/sfx"; echo cc0 > "$P/tree/$d/public/sfx/c.mp3"; done
git -C "$P/tree" add . && git -C "$P/tree" -c user.email=t@t -c user.name=t commit -q -m init
mkdir -p "$P/src/arcade" "$P/src/holdem" "$P/src/_staging/arcade" && echo A > "$P/src/arcade/laser.mp3" && echo H > "$P/src/holdem/boom.mp3"
echo W > "$P/src/_staging/arcade/wip.mp3" && echo W > "$P/src/_staging/wip.mp3"
pcopy() { (cd "$P/tree" && unset GIT_CONFIG_COUNT; private_sfx_copy "$@" > /dev/null && echo "${GIT_CONFIG_COUNT:-none} $(git status --porcelain --untracked-files=all | wc -l | tr -d ' ')"); }
check "private sfx: a backend-only deploy copies nothing and sets no git config" "none 0" "$(pcopy "$P/src" arcade-backend game-frontend)"
check "private sfx: nothing copied for a backend deploy" "" "$(ls "$P/tree/arcade-frontend/public/sfx" | grep -v c.mp3)"
check "private sfx: no private folder -> nothing changes" "none 0" "$(pcopy "$P/nope" arcade-frontend)"
check "private sfx: copied, and git status stays clean (the tag stays the plain SHA)" "1 0" "$(pcopy "$P/src" holdem-frontend)"
check "private sfx: every host's files land in its frontend's public/sfx" "A H" "$(cat "$P/tree/arcade-frontend/public/sfx/laser.mp3" "$P/tree/holdem-frontend/public/sfx/boom.mp3" | tr '\n' ' ' | sed 's/ $//')"
check "private sfx: work in progress in _staging is never copied" "" "$(cd "$P/tree" && ls */public/sfx | grep wip)"
check "private sfx: CC0 files untouched" "cc0" "$(cat "$P/tree/tower-defense-frontend/public/sfx/c.mp3")"
check "private sfx: the copies are never staged by git add -A" "" "$(cd "$P/tree" && x="$(git rev-parse --absolute-git-dir)/private-sfx.exclude" && GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.excludesFile GIT_CONFIG_VALUE_0="$x" git add -A && git diff --cached --name-only)"
check "private sfx: without the exclude they would show (the check is real)" 2 "$(git -C "$P/tree" status --porcelain --untracked-files=all | wc -l | tr -d ' ')"
check "main: private sfx come from the main checkout, are copied before the catalogue gate, and a copy failure exits" 1 "$(sed -n '/^main()/,/^}/p' "$DIR/deploy.sh" | awk '/NEXIN_PRIVATE_SFX:-\$main_co\/private-sfx/ { e = NR } /private_sfx_copy "\$NEXIN_PRIVATE_SFX" "\$@" \|\| \{/ { c = NR } /sounds_catalog_gate "\$@" \|\| exit 1/ { g = NR } END { print (e && c && g && e < c && c < g) }')"

(( fails == 0 )) && echo "all ok" || { echo "$fails failed"; exit 1; }

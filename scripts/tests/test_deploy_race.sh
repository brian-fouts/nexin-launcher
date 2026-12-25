#!/usr/bin/env bash
# Concurrent deploys must not roll each other back (feedback 2026-12-08 step 11: a matchmaker-frontend deploy
# re-applied arcade-frontend's old tag from a tree snapshot made before the arcade deploy pushed).
# Runs the real scripts/deploy.sh main() against a throwaway origin with fake build-push, apply, ssh and aws.
# Run: scripts/tests/test_deploy_race.sh
set -u
export NEXIN_QUEUE=off  # unit tests with fake tools never wait behind real Docker jobs
export DEPLOY_LOCAL=1  # the Mac flow (break-glass since deploys moved to CircleCI)
export SHARED_ART_TEST=true SOUNDS_CATALOG_TEST=true  # content gates have their own tests (test_deploy.sh)
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }

T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
export LOG="$T/apply.log" SKIP_TESTS=1 DEPLOY_LOCK_POLL=1 SECRETS_DIR="$T/none" TF_DIR="$T/none"
mkdir -p "$T/bin"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/ssh"
printf '#!/bin/sh\necho m\n' > "$T/bin/aws"
chmod +x "$T/bin/"*; export PATH="$T/bin:$PATH"

setup() { # fresh origin with arcade + matchmaker kustomizations, fake build-push/apply, and a source clone
  rm -rf "$T/origin.git" "$T/src" "$T/seed" "$LOG"; : > "$LOG"
  git init -q --bare -b main "$T/origin.git"
  git init -q -b main "$T/seed"
  mkdir -p "$T/seed/infra/k8s/arcade" "$T/seed/infra/k8s/matchmaker" "$T/seed/scripts"
  for ns in arcade matchmaker; do
    printf 'images:\n  - name: %s-backend\n    newTag: "000000000000"\n  - name: %s-frontend\n    newTag: "000000000000"\n' \
      "$ns" "$ns" > "$T/seed/infra/k8s/$ns/kustomization.yaml"
  done
  cat > "$T/seed/scripts/build-push.sh" <<'B'
#!/usr/bin/env bash
# fake: "build" each service at HEAD, optionally run a hook (another deploy pushing meanwhile). Queues like the real one.
if [[ -z "${NEXIN_QUEUE_HELD:-}" && "${NEXIN_QUEUE:-on}" != off ]]; then
  [[ -z "${FAKE_PRE_QUEUE_SLEEP:-}" ]] || sleep "$FAKE_PRE_QUEUE_SLEEP"
  exec "$(dirname "$0")/queue.sh" run --name "build-push $*" -- "$0" "$@"
fi
tag=${FAKE_TAG:-$(git rev-parse --short=12 HEAD)}
[[ -z "${FAKE_DURING_BUILD:-}" ]] || bash -c "$FAKE_DURING_BUILD"
[[ -z "${FAKE_ORDER_LOG:-}" ]] || { [[ -d "$(git rev-parse --git-common-dir)/deploy.lock" ]] && echo "build $* locked" || echo "build $* unlocked"
  echo "build lane ${NEXIN_QUEUE_PRIORITY:-normal}"; } >> "$FAKE_ORDER_LOG"
[[ -z "${FAKE_BUILD_SLEEP:-}" ]] || sleep "$FAKE_BUILD_SLEEP"
[[ -z "${FAKE_QUEUE_SNAPSHOT:-}" ]] || cat "$NEXIN_QUEUE_DIR"/*.ticket 2> /dev/null | sed -n 's/^name=//p' >> "$FAKE_QUEUE_SNAPSHOT"
for s in "$@"; do
  [[ " ${FAKE_OMIT:-} " != *" $s "* ]] || continue  # simulate a service that never reaches the tag list
  echo "$s x/loadstone-gaming/$s:$tag" >> "$TAGS_FILE"
done
B
  cat > "$T/seed/scripts/test-frontend.sh" <<'F'
#!/usr/bin/env bash
# fake: record that the tests ran and whether the deploy lock was held meanwhile; optionally a hook (another push)
[[ -d "$(git rev-parse --git-common-dir)/deploy.lock" ]] && l=locked || l=unlocked
echo "test $* $l $(git rev-parse --short=12 HEAD)" >> "${FAKE_ORDER_LOG:-/dev/null}"
[[ -z "${FAKE_DURING_TEST:-}" ]] || bash -c "$FAKE_DURING_TEST"
F
  cat > "$T/seed/infra/k8s/apply.sh" <<'A'
#!/usr/bin/env bash
# fake: record every tag the cluster would get (and whether the deploy lock was held while applying)
cd "$(dirname "$0")"
[[ -z "${FAKE_APPLY_SLEEP:-}" ]] || sleep "$FAKE_APPLY_SLEEP"
[[ -z "${FAKE_ORDER_LOG:-}" ]] || { [[ -d "$(git rev-parse --git-common-dir)/deploy.lock" ]] && echo "apply locked" || echo "apply unlocked"; } >> "$FAKE_ORDER_LOG"
echo "apply arcade-frontend=$(awk '/name: arcade-frontend/{h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}' arcade/kustomization.yaml) matchmaker-frontend=$(awk '/name: matchmaker-frontend/{h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}' matchmaker/kustomization.yaml)" >> "$LOG"
A
  cp "$DIR/deploy.sh" "$T/seed/scripts/deploy.sh"; cp "$DIR/queue.sh" "$T/seed/scripts/queue.sh"
  chmod +x "$T/seed/scripts/"*.sh "$T/seed/infra/k8s/apply.sh"
  git -C "$T/seed" add -A && git -C "$T/seed" commit -q -m init
  git -C "$T/seed" remote add origin "$T/origin.git" && git -C "$T/seed" push -q origin main
  git clone -q "$T/origin.git" "$T/src"
}
origin_tag() { git -C "$T/origin.git" show "main:infra/k8s/$1/kustomization.yaml" | awk -v s="$2" '$0 == "  - name: " s {h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}'; }
deploy() { (cd "$T/src" && scripts/deploy.sh "$@"); }
# another session: commit something, then "deploy" arcade-frontend at that commit (push a pin)
OTHER_DEPLOY='set -e; d=$(mktemp -d); git clone -q "'"$T"'/origin.git" "$d/o"; cd "$d/o"
  git commit -q --allow-empty -m "arcade fix"; t=$(git rev-parse --short=12 HEAD)
  sed -i.bak "/name: arcade-frontend/{n;s/newTag: .*/newTag: \"$t\"/;}" infra/k8s/arcade/kustomization.yaml; rm -f infra/k8s/arcade/*.bak
  git commit -q -am "Deploy arcade-frontend $t"; git push -q origin HEAD:main; echo "$t" > "'"$T"'/other.tag"'

# 1. The reported race: the arcade deploy pushes while matchmaker-frontend is building from an older snapshot.
setup
FAKE_DURING_BUILD="$OTHER_DEPLOY" deploy matchmaker-frontend > "$T/out" 2>&1; check "race: deploy succeeds" 0 $?
arc=$(cat "$T/other.tag"); mm=$(git -C "$T/origin.git" rev-list --max-parents=0 main | cut -c1-12)  # we built the initial commit
check "race: applied tree keeps the other deploy's arcade tag" "apply arcade-frontend=$arc matchmaker-frontend=$mm" "$(tail -1 "$LOG")"
check "race: origin/main keeps the other deploy's arcade tag" "$arc" "$(origin_tag arcade arcade-frontend)"
check "race: origin/main has our matchmaker tag" "$mm" "$(origin_tag matchmaker matchmaker-frontend)"
check "race: our deploy commit is on top" "Deploy matchmaker-frontend $mm [skip ci]" "$(git -C "$T/origin.git" log -1 --format=%s main)"

# 2. Never downgrade: origin/main already pins a newer arcade-frontend build than ours.
setup
FAKE_DURING_BUILD="$OTHER_DEPLOY" deploy arcade-frontend > "$T/out" 2>&1; check "older: deploy succeeds" 0 $?
arc=$(cat "$T/other.tag")
check "older: newer tag on origin/main kept" "$arc" "$(origin_tag arcade arcade-frontend)"
check "older: applied tree has the newer tag" "apply arcade-frontend=$arc matchmaker-frontend=000000000000" "$(tail -1 "$LOG")"
check "older: says it skipped" 1 "$(grep -c 'skip arcade-frontend: origin/main already pins a newer build' "$T/out")"
check "older: no stale Deploy commit pushed" "Deploy arcade-frontend $arc" "$(git -C "$T/origin.git" log -1 --format=%s main)"
grep -q 'stable' "$T/out"; check "older: stable not moved to the older image" 1 $?

# 3. Two real deploys at once (lock + queue): the later one applies both tags, origin/main has both.
setup
git -C "$T/src" commit -q --allow-empty -m "work" && git -C "$T/src" push -q origin HEAD:main
FAKE_APPLY_SLEEP=2 deploy arcade-frontend > "$T/out1" 2>&1 & p1=$!
sleep 0.5
FAKE_APPLY_SLEEP=1 deploy matchmaker-frontend > "$T/out2" 2>&1 & p2=$!
wait $p1; r1=$?; wait $p2; r2=$?
check "concurrent: both deploys succeed" "0 0" "$r1 $r2"
a=$(origin_tag arcade arcade-frontend); m=$(origin_tag matchmaker matchmaker-frontend)
check "concurrent: both tags pinned on origin/main" "yes yes" "$([[ $a != 000000000000 ]] && echo yes) $([[ $m != 000000000000 ]] && echo yes)"
check "concurrent: last apply has both tags" "apply arcade-frontend=$a matchmaker-frontend=$m" "$(tail -1 "$LOG")"
check "concurrent: one deploy waited for the lock, saying who holds it and their step" 1 \
  "$(cat "$T/out1" "$T/out2" | grep -m1 -c 'waiting for the deploy lock (waited .*): deploy .*(pid .*, held .*, now: ')"

# 3b. With the Docker queue on (2026-12-12 deadlock: a deploy held the queue slot while waiting for the deploy lock,
#     and the lock holder's own queued test-backend waited behind it for 45 min). A deploy never holds a slot while
#     it waits for the lock: only its Docker steps queue.
setup
export NEXIN_QUEUE_DIR="$T/q"; rm -rf "$NEXIN_QUEUE_DIR"
git -C "$T/src" commit -q --allow-empty -m "work" && git -C "$T/src" push -q origin HEAD:main
NEXIN_QUEUE=on NEXIN_QUEUE_POLL=0.2 FAKE_BUILD_SLEEP=1 FAKE_APPLY_SLEEP=3 FAKE_QUEUE_SNAPSHOT="$T/snap" deploy arcade-frontend > "$T/out1" 2>&1 & p1=$!
sleep 0.5
NEXIN_QUEUE=on NEXIN_QUEUE_POLL=0.2 FAKE_BUILD_SLEEP=1 FAKE_APPLY_SLEEP=3 FAKE_QUEUE_SNAPSHOT="$T/snap" deploy matchmaker-frontend > "$T/out2" 2>&1 & p2=$!
wait $p1; r1=$?; wait $p2; r2=$?
check "queued: both deploys succeed" "0 0" "$r1 $r2"
check "queued: one waited for the lock" 1 "$(cat "$T/out1" "$T/out2" | grep -m1 -c 'waiting for the deploy lock')"
check "queued: the queue only ever held build jobs (no deploy waiting in a slot)" "build-push arcade-frontend|build-push matchmaker-frontend" \
  "$(sort -u "$T/snap" | paste -sd'|' -)"
check "queued: both tags pinned" "yes yes" "$([[ $(origin_tag arcade arcade-frontend) != 000000000000 ]] && echo yes) $([[ $(origin_tag matchmaker matchmaker-frontend) != 000000000000 ]] && echo yes)"
# A deploy started inside a queue slot (queue.sh run -- deploy.sh, or an older copy that queued itself) while another
# deploy holds the lock stops at once instead of blocking the holder's Docker steps until LOCK_WAIT runs out.
git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work 2" && git -C "$T/src" push -q origin HEAD:main
NEXIN_QUEUE=on FAKE_APPLY_SLEEP=4 deploy arcade-frontend > "$T/out1" 2>&1 & p1=$!
sleep 1.5; s0=$(date +%s)
(cd "$T/src" && NEXIN_QUEUE=on DEPLOY_LOCK_WAIT=30 scripts/queue.sh run --name "deploy mm" -- scripts/deploy.sh matchmaker-frontend) > "$T/out2" 2>&1; r2=$?
s1=$(date +%s); wait $p1; r1=$?
check "slot: the lock holder finishes" 0 "$r1"
check "slot: the deploy inside a queue slot stops at once, saying why" "1 yes 1" \
  "$r2 $( (( s1 - s0 < 10 )) && echo yes) $(grep -c 'runs inside a scripts/queue.sh slot: not waiting' "$T/out2")"
unset NEXIN_QUEUE_DIR

# 3c. Lock ordering (owner 2026-12-12: "locks shouldn't last forever. they should take like 5 minutes"): tests and
#     build/push run before the lock (build/push in the queue's priority lane), apply inside it. origin/main moving
#     during the tests deploys the tested build, without re-testing.
setup
O="$T/order"; : > "$O"
tested=$(git -C "$T/origin.git" rev-parse --short=12 main)
SKIP_TESTS=0 FAKE_ORDER_LOG="$O" FAKE_DURING_TEST="$OTHER_DEPLOY" deploy matchmaker-frontend > "$T/out" 2>&1
check "order: deploy succeeds" 0 $?
check "order: tests, then build (priority lane), both outside the lock, then apply inside it" \
  "test matchmaker-frontend unlocked $tested|build matchmaker-frontend unlocked|build lane 1|apply locked" "$(paste -sd'|' "$O")"
check "order: origin/main moved during the tests -> the tested build is deployed" "$tested" "$(origin_tag matchmaker matchmaker-frontend)"
check "order: ... and the other deploy's pin is kept" "$(cat "$T/other.tag")" "$(origin_tag arcade arcade-frontend)"
check "order: says it deploys the tested build" 1 "$(grep -c "origin/main moved since the tested commit $tested: deploying the tested build" "$T/out")"
check "order: tests ran once (no re-test inside the lock)" 1 "$(grep -c '^test ' "$O")"
# timing: one line per deploy, printed and appended to <git common dir>/deploy-times.log
tl=$(tail -1 "$T/src/.git/deploy-times.log")
re=" ok $tested [[]matchmaker-frontend[]] setup=[0-9]+s tests=[0-9]+s build_push=[0-9]+s lock_wait=[0-9]+s pin_push=[0-9]+s apply=[0-9]+s rollout=[0-9]+s finish=[0-9]+s queue_wait=[0-9]+s lock_held=[0-9]+s total=[0-9]+s$"
[[ "$tl" =~ $re ]]
check "timing: a line per deploy with each phase" 0 $?
grep -q "^== timing: " "$T/out"; check "timing: printed at the end" 0 $?
grep -q "^== released the deploy lock after [0-9]*s" "$T/out"; check "timing: says how long it held the lock" 0 $?

# 3d. Lost lock (owner: "the lock holder will need to know they no longer have it"): A's apply hangs past the TTL
#     (no heartbeat), B takes the lock over and deploys; A's next protected step stops and applies nothing more.
setup
cat > "$T/bin/ssh" <<'S'
#!/bin/sh
echo "$*" >> "$SSH_LOG"
S
chmod +x "$T/bin/ssh"; export SSH_LOG="$T/ssh.log"; : > "$SSH_LOG"
git -C "$T/src" commit -q --allow-empty -m "work" && git -C "$T/src" push -q origin HEAD:main
DEPLOY_LOCK_TTL=1 FAKE_APPLY_SLEEP=4 deploy arcade-frontend > "$T/out1" 2>&1 & p1=$!
for i in $(seq 1 40); do [[ -s "$LOG" ]] || [[ -n "$(cat "$T/src/.git/deploy.lock/step" 2> /dev/null | grep apply)" ]] && break; sleep 0.1; done
sleep 1.5
DEPLOY_LOCK_TTL=1 deploy matchmaker-frontend > "$T/out2" 2>&1; r2=$?
wait $p1; r1=$?
check "lost: the deploy that took the stale lock over succeeds" 0 "$r2"
grep -q "deploy lock is stale (deploy arcade-frontend .*now: apply): taking it over" "$T/out2"; check "lost: B says whose stale lock it took" 0 $?
check "lost: A stops with exit 3" 3 "$r1"
grep -q "lost the deploy lock to deploy matchmaker-frontend .*; stopped before: rollout arcade-frontend; nothing further applied" "$T/out1"
check "lost: A says it lost the lock, to whom, and where it stopped" 0 $?
check "lost: A ran no rollout and moved no stable tag" "0 0" "$(grep -c 'rollout status deploy/arcade-frontend' "$SSH_LOG") $(grep -c 'stable -> ' "$T/out1")"
[[ -e "$T/src/.git/deploy.lock" ]]; check "lost: B released its lock; A didn't touch it" 1 $?
grep -q " lost-lock .*\[arcade-frontend\]" "$T/src/.git/deploy-times.log"; check "lost: timing log records it" 0 $?
printf '#!/bin/sh\nexit 0\n' > "$T/bin/ssh"; chmod +x "$T/bin/ssh"

# 4. Release-based arcade-backend (feedback 2026-12-08 step 16): deploys never wait, 3 live releases at most, the
#    oldest stopped and its sessions logged, drained ones removed, the old single Deployment removed after the first.
setup
C="$T/cluster"; mkdir -p "$C/status" "$C/ready"; echo arcade-backend > "$C/deploys"  # the old single Deployment is running
printf '%s\n' arcade-backend-config-5h2k8t9mbf arcade-backend-release > "$C/cms"  # its generated config + the drain ConfigMap
cat > "$T/bin/ssh" <<'S'
#!/usr/bin/env bash
# fake k3s server: deployments in $C/deploys, each release's status file in $C/status/<deployment>.json
[[ "$1" == -n ]] && shift
shift; cmd="$*"; echo "$cmd" >> "$C/ssh.log"
case "$cmd" in
  *"apply -f -"*) cat > "$C/applied.yaml" ;;  # a real ssh reads stdin to the end
  *"get deploy -l app=arcade-backend"*) sed 's|^|deployment.apps/|' "$C/deploys" ;;
  *" get deploy/"*"-o jsonpath"*) d=${cmd#* get deploy/}; d=${d%% *}; grep -qx "$d" "$C/deploys" || exit 1; cat "$C/ready/$d" 2> /dev/null || echo 1 ;;
  *" get deploy/"*"-o name"*) d=${cmd#* get deploy/}; d=${d%% *}; grep -qx "$d" "$C/deploys" && echo "deployment.apps/$d" || exit 1 ;;
  *" get cm -o name"*) sed 's|^|configmap/|' "$C/cms" ;;
  *" delete cm/"*) d=${cmd#* delete cm/}; d=${d%% *}; grep -vx "$d" "$C/cms" > "$C/c.tmp"; mv "$C/c.tmp" "$C/cms" ;;
  *" exec deploy/"*) d=${cmd#* exec deploy/}; d=${d%% *}; cat "$C/status/$d.json" 2> /dev/null || exit 1 ;;
  *" delete deploy/"*) d=${cmd#* delete deploy/}; d=${d%% *}; grep -vx "$d" "$C/deploys" > "$C/d.tmp"; mv "$C/d.tmp" "$C/deploys" ;;
esac
exit 0
S
chmod +x "$T/bin/ssh"; export C
d="$T/seed2"; git clone -q "$T/origin.git" "$d"
sed -i.bak 's|  - name: arcade-backend|  - name: arcade-backend\n    newName: reg/arcade-backend|' "$d/infra/k8s/arcade/kustomization.yaml"
printf 'resources:\n  - backend.yaml\nconfigMapGenerator:\n  - name: arcade-backend-config\n    literals:\n      - DEBUG=false\n' >> "$d/infra/k8s/arcade/kustomization.yaml"; rm -f "$d"/infra/k8s/arcade/*.bak
printf '#@legacy backend.yaml\n#@legacy-config arcade-backend-config\n#@release\n---\nimage: __IMAGE__:__TAG__\n#@shared\n---\ncurrent: __NEWEST__\n#@path\n- /r/__TAG__/ws\n#@end\n' \
  > "$d/infra/k8s/arcade/arcade-backend.release.yaml"
cat >> "$d/infra/k8s/apply.sh" <<'A'
# fake: the cluster runs every release in the applied tree
[[ -f arcade/arcade-backend-releases.yaml ]] && awk '$1 == "#@begin" { print "arcade-backend-" $2 }' arcade/arcade-backend-releases.yaml >> "$C/deploys" \
  && sort -u "$C/deploys" -o "$C/deploys"
A
git -C "$d" add -A && git -C "$d" commit -q -m "enable releases for arcade-backend" && git -C "$d" push -q origin HEAD:main
git -C "$T/src" pull -q
busy() { echo '{"sessions":[{"game":"Castle Squabble","session_id":"'"$2"'0000000000","state":"in_progress","players":["Ann"]}]}' > "$C/status/arcade-backend-$1.json"; }
rdeploy() { git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work $1" && git -C "$T/src" push -q origin HEAD:main
  t=$(git -C "$T/src" rev-parse --short=12 HEAD); deploy arcade-backend > "$T/rout" 2>&1; echo "$? $t"; }
live() { git -C "$T/origin.git" show main:infra/k8s/arcade/arcade-backend-releases.yaml | awk '$1 == "#@begin" { print $2 }' | tr '\n' ' ' | sed 's/ $//'; }
read -r rc t1 <<< "$(rdeploy 1)"; check "releases: first deploy succeeds" 0 "$rc"
check "releases: first release live" "$t1" "$(live)"
check "releases: rollout waits for the new release" 1 "$(grep -c "rollout status deploy/arcade-backend-$t1 " "$C/ssh.log")"
check "releases: the old single Deployment is removed after the rollout" "arcade-backend-$t1" "$(paste -sd' ' "$C/deploys")"
grep -q "stopping arcade-backend: its sessions are unknown" "$T/rout"; check "releases: says the old Deployment's sessions are unknown" 0 $?
kz() { git -C "$T/origin.git" show main:infra/k8s/arcade/kustomization.yaml; }
check "releases: the old Deployment's config generator leaves the kustomization (A4)" 0 "$(kz | grep -c 'arcade-backend-config')"
check "releases: ... and its ConfigMap leaves the cluster (A4)" "arcade-backend-release" "$(paste -sd' ' "$C/cms")"
busy "$t1" aaaaaaaa
: > "$C/ssh.log"; read -r rc t2 <<< "$(rdeploy 2)"; busy "$t2" bbbbbbbb
# CTO A1: /api and plain /ws (the shared Service) move to the new release only after its rollout passed
shared() { git -C "$T/origin.git" show "$1:infra/k8s/arcade/arcade-backend-releases.yaml" | sed -n '/^#@shared/,$p' | grep current: | tr -d ' '; }
check "releases: the deploy commit keeps the shared Service on the previous release" "current:$t1" "$(shared main~1)"
check "releases: a Switch commit follows once the rollout passed" "Switch arcade-backend to $t2 (rollout passed) [skip ci]|current:$t2" \
  "$(git -C "$T/origin.git" log -1 --format=%s main)|$(shared main)"
check "releases: the switch is applied after the rollout" "rollout apply" \
  "$(grep -oE "rollout status deploy/arcade-backend-$t2|apply -f -" "$C/ssh.log" | sed 's/ .*//' | paste -sd' ' -)"
check "releases: only the shared part is applied" "#@shared $t2" "$(head -1 "$C/applied.yaml")"
read -r rc t3 <<< "$(rdeploy 3)"; busy "$t3" cccccccc
check "releases: busy releases keep draining, no deploy waits" "$t3 $t2 $t1" "$(live)"
check "releases: the cluster runs all three" "3" "$(wc -l < "$C/deploys" | tr -d ' ')"
read -r rc t4 <<< "$(rdeploy 4)"; check "releases: 4th deploy succeeds" 0 "$rc"
check "releases: a 4th deploy stops the oldest" "$t4 $t3 $t2" "$(live)"
check "releases: the oldest is deleted from the cluster" "" "$(grep -x "arcade-backend-$t1" "$C/deploys")"
grep -q "stopping arcade-backend-$t1: ends 1 session(s)" "$T/rout" && grep -q "Castle Squabble aaaaaaaa in_progress: Ann" "$T/rout"
check "releases: logs which sessions the stop ends" 0 $?
echo '{"sessions":[]}' > "$C/status/arcade-backend-$t3.json"; echo '{"sessions":[]}' > "$C/status/arcade-backend-$t4.json"
rm -f "$C/status/arcade-backend-$t2.json"; echo 0 > "$C/ready/arcade-backend-$t2"  # t2 crash-loops (CTO A2)
read -r rc t5 <<< "$(rdeploy 5)"
check "releases: a drained release and a crash-looping one are removed (the previous newest still drains)" "$t5 $t4" "$(live)"
grep -q "$t2 not-ready (no ready pod: removed)" "$T/rout"; check "releases: says the crash-looping release had no ready pod" 0 $?
check "releases: its Deployment and Service are deleted" 1 "$(grep -c "delete deploy/arcade-backend-$t3 svc/arcade-backend-$t3" "$C/ssh.log")"
before=$(git -C "$T/origin.git" rev-parse main); n=$(wc -l < "$C/ssh.log"); FAKE_TAG=$t5 deploy arcade-backend > "$T/rout" 2>&1
check "releases: redeploying the newest build is a no-op (idempotent)" "0 $before $t5 $t4" "$? $(git -C "$T/origin.git" rev-parse main) $(live)"
check "releases: ... and deletes nothing" 0 "$(tail -n +$((n + 1)) "$C/ssh.log" | grep -c delete)"
# never downgrade still holds: another session deploys a newer arcade-backend while ours builds
git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work 6" && git -C "$T/src" push -q origin HEAD:main
OTHER_BE='set -e; d=$(mktemp -d); git clone -q "'"$T"'/origin.git" "$d/o"; cd "$d/o"; git commit -q --allow-empty -m newer
  t=$(git rev-parse --short=12 HEAD); sed -i.bak "/name: arcade-backend$/,/newTag/s/newTag: .*/newTag: \"$t\"/" infra/k8s/arcade/kustomization.yaml; rm -f infra/k8s/arcade/*.bak
  git commit -q -am "Deploy arcade-backend $t"; git push -q origin HEAD:main'
FAKE_DURING_BUILD="$OTHER_BE" deploy arcade-backend > "$T/rout" 2>&1
check "releases: an older build is skipped, the release list untouched" "0 $t5 $t4" "$? $(live)"

# 5. Regression 2026-12-12: `deploy.sh arcade-backend arcade-frontend matchmaker-frontend` built all three but pinned
#    only the release-based arcade-backend. Every service must be pinned, whatever the loop's commands read: this ssh
#    reads every inherited fd (stdin, 3-9) to the end before acting.
mv "$T/bin/ssh" "$T/bin/ssh.cluster"
cat > "$T/bin/ssh" <<'S'
#!/usr/bin/env bash
for fd in 3 4 5 6 7 8 9; do { cat <&$fd > /dev/null; } 2> /dev/null; done
exec "$(dirname "$0")/ssh.cluster" "$@"
S
chmod +x "$T/bin/ssh"
pins() { for k in "arcade arcade-backend" "arcade arcade-frontend" "matchmaker matchmaker-frontend"; do origin_tag $k; done | paste -sd' ' -; }
git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work 7" && git -C "$T/src" push -q origin HEAD:main
t7=$(git -C "$T/src" rev-parse --short=12 HEAD)
deploy arcade-backend arcade-frontend matchmaker-frontend > "$T/rout" 2>&1
check "mixed: a release-based service plus two plain ones all get pinned" "0 $t7 $t7 $t7" "$? $(pins)"
check "mixed: one deploy commit pins all three" "Deploy arcade-backend arcade-frontend matchmaker-frontend $t7 [skip ci]" \
  "$(git -C "$T/origin.git" log --format=%s main | grep -m1 '^Deploy')"
check "mixed: stable moved for all three" 3 "$(grep -c '^stable -> ' "$T/rout")"
# A service that is neither pinned nor skipped stops the deploy loudly, before anything is pushed or applied
git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work 8" && git -C "$T/src" push -q origin HEAD:main
before=$(git -C "$T/origin.git" rev-parse main); n=$(wc -l < "$LOG")
FAKE_OMIT=matchmaker-frontend deploy arcade-backend arcade-frontend matchmaker-frontend > "$T/rout" 2>&1
check "guard: a service neither pinned nor skipped fails the deploy" 1 $?
check "guard: says which" 1 "$(grep -c 'neither pinned nor skipped: matchmaker-frontend' "$T/rout")"
check "guard: nothing pushed or applied" "$before $n" "$(git -C "$T/origin.git" rev-parse main) $(wc -l < "$LOG")"
# The copy of deploy.sh you run may be stale (2026-12-12: the shared checkout held an old uncommitted copy without
# the fix): it runs origin/main's copy instead.
git -C "$T/src" pull -q --rebase
sed -i.bak 's/^  echo "== pinning on/  echo STALE-COPY-RAN; &/' "$T/src/scripts/deploy.sh"; rm -f "$T/src/scripts/deploy.sh.bak"
git -C "$T/src" commit -q --allow-empty -m "work 9" && git -C "$T/src" push -q origin HEAD:main
t9=$(git -C "$T/src" rev-parse --short=12 HEAD); mkdir -p "$T/tmp"
TMPDIR="$T/tmp" deploy arcade-frontend matchmaker-frontend > "$T/rout" 2>&1
check "self: a stale local deploy.sh runs origin/main's copy" "0 0 1" \
  "$? $(grep -c STALE-COPY-RAN "$T/rout") $(grep -c "differs from origin/main's: running origin/main's copy" "$T/rout")"
check "self: ... which deploys" "$t9 $t9" "$(origin_tag arcade arcade-frontend) $(origin_tag matchmaker matchmaker-frontend)"
check "self: the temporary copy is removed" "" "$(ls "$T/tmp" | grep nexin-deploy-sh)"
git -C "$T/src" checkout -q -- scripts/deploy.sh
printf '#!/bin/sh\nexit 0\n' > "$T/bin/ssh"; chmod +x "$T/bin/ssh"

# 6. Art (live check 90d32450: art.lock pinned a new model, the public URL served the old one, the deploy passed):
#    after the rollout, a service with an art.lock runs scripts/verify-art.sh --since <the tag it replaces>; stale
#    art fails the deploy before `stable` moves. A service without an art.lock is not checked.
git -C "$T/src" pull -q --rebase
mkdir -p "$T/src/arcade-frontend"
cat > "$T/src/scripts/verify-art.sh" <<'V'
#!/usr/bin/env bash
# fake: log the call; FAKE_ART_STALE fails it like a stale file
echo "verify-art $*" >> "$FAKE_VERIFY_LOG"
[[ -z "${FAKE_ART_STALE:-}" ]] || { echo "STALE arcade-frontend /art/x.glb: served aaa, art.lock bbb" >&2; exit 1; }
V
chmod +x "$T/src/scripts/verify-art.sh"
printf '#   %064d  characters/x.glb\nx/art-private@sha256:0\n' 1 > "$T/src/arcade-frontend/art.lock"
git -C "$T/src" add -A && git -C "$T/src" commit -q -m "art" && git -C "$T/src" push -q origin HEAD:main
prev=$(origin_tag arcade arcade-frontend); export FAKE_VERIFY_LOG="$T/verify.log"; : > "$FAKE_VERIFY_LOG"
deploy arcade-frontend matchmaker-frontend > "$T/rout" 2>&1
check "art: deploy passes when the art is served" 0 $?
check "art: verify-art runs for the service with an art.lock only, since the tag it replaced, at the image's own commit" "verify-art --at $(origin_tag arcade arcade-frontend) --since $prev arcade-frontend" "$(cat "$FAKE_VERIFY_LOG")"
check "art: stable moved for both" 2 "$(grep -c '^stable -> ' "$T/rout")"
git -C "$T/src" pull -q --rebase && git -C "$T/src" commit -q --allow-empty -m "work 10" && git -C "$T/src" push -q origin HEAD:main
FAKE_ART_STALE=1 deploy arcade-frontend > "$T/rout" 2>&1
check "art: stale art fails the deploy" 1 $?
check "art: ... names the file" 1 "$(grep -c 'STALE arcade-frontend /art/x.glb' "$T/rout")"
check "art: ... and stable does not move" 0 "$(grep -c '^stable -> ' "$T/rout")"
unset FAKE_VERIFY_LOG

# Lock: a live holder whose pid can't be signalled (sandbox EPERM) is still alive, not stale
DEPLOY_LIB_ONLY=1 . "$DIR/deploy.sh"; set +e +o pipefail
kill() { return 1; }  # simulate EPERM
sleep 5 & holder=$!
pid_alive "$holder"; check "lock: live pid seen via ps when kill -0 is denied" 0 $?
unset -f kill; command kill "$holder" 2> /dev/null; wait "$holder" 2> /dev/null
pid_alive "$holder"; check "lock: dead pid not alive" 1 $?

# current_tag / tag_is_older
printf 'images:\n  - name: a\n    newTag: "111"\n  - name: b\n    newTag: 222\n' > "$T/k.yaml"
check "current_tag: quoted" 111 "$(current_tag "$T/k.yaml" a)"
check "current_tag: unquoted" 222 "$(current_tag "$T/k.yaml" b)"
cd "$T/src"
old=$(git rev-parse --short=12 main~1); new=$(git rev-parse --short=12 main)
tag_is_older "$old" "$new"; check "older: ancestor is older" 0 $?
tag_is_older "$new" "$old"; check "older: descendant is not older" 1 $?
tag_is_older "$new" "$new"; check "older: same tag is not older" 1 $?
tag_is_older "$new" "pin-zzz"; check "older: unknown tag is not newer" 1 $?
tag_is_older "$new" ""; check "older: missing tag is not newer" 1 $?

(( fails == 0 )) && echo "all ok" || { echo "$fails failed"; exit 1; }

#!/usr/bin/env bash
# Tests for the CircleCI deploy pipeline (docs/deploys.md): scripts/ci/plan.sh, scripts/ci/bin/ssh,
# scripts/private-sfx.sh hashing, .circleci/config.yml and infra/k8s/circleci. Run: scripts/tests/test_ci.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"; TOP="$(cd "$DIR/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
yaml2json() { ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load(STDIN.read))'; }

# --- plan.sh: which services a push changed
W="$T/w"; mkdir -p "$W/scripts/ci"; cp "$DIR/ci/plan.sh" "$W/scripts/ci/"
g() { git -C "$W" -c user.email=t@t -c user.name=t "$@"; }
g init -q -b main; g commit -q --allow-empty -m init
commit() { local f; for f; do mkdir -p "$W/$(dirname "$f")"; echo "$RANDOM" >> "$W/$f"; done; g add -A; g commit -q -m c; g rev-parse HEAD; }
plan_of() { (cd "$W" && PLAN_LIB_ONLY=1 . scripts/ci/plan.sh && plan "$1" "$2") | xargs; }
b=$(g rev-parse HEAD); h=$(commit docs/x.md README.md)
check "plan: docs only deploys nothing" "" "$(plan_of "$b" "$h")"
b=$h; h=$(commit matchmaker-frontend/src/a.ts arcade-backend/arcade/x.py)
check "plan: changed service folders, in a fixed order" "matchmaker-frontend arcade-backend" "$(plan_of "$b" "$h")"
b=$h; h=$(commit sdk/python/nexin_game/x.py)
check "plan: the SDK rebuilds every backend that copies it" "game-backend tower-defense-backend holdem-backend arcade-backend" "$(plan_of "$b" "$h")"
b=$h; h=$(commit private-sfx.ref)
check "plan: a new sfx image rebuilds the frontends that ship it" "tower-defense-frontend holdem-frontend arcade-frontend" "$(plan_of "$b" "$h")"
b=$h; h=$(commit infra/k8s/matchmaker/kustomization.yaml)
check "plan: infra/k8s alone is an apply" "apply" "$(plan_of "$b" "$h")"
b=$h; h=$(commit discord-bot/x.py scripts/deploy.sh matchmaker-backend)
check "plan: undeployed folders, scripts and a file named like a service deploy nothing" "" "$(plan_of "$b" "$h")"
h1=$(commit game-frontend/a); h2=$(commit holdem-backend/b)
check "plan: a push of several commits takes them all" "game-frontend holdem-backend" "$(plan_of "$b" "$h2")"
check "plan: no base (first push): the parent commit" "holdem-backend" "$(plan_of "" "$h2")"
check "plan: an all-zero or unknown base: the parent commit" "holdem-backend holdem-backend" \
  "$(plan_of 0000000000000000000000000000000000000000 "$h2") $(plan_of deadbeefdeadbeef "$h2")"

b=$(g rev-parse HEAD); h=$(commit sdk/python/tests/test_x.py arcade-frontend/src/a.test.ts holdem-backend/README.md game-backend/x/tests/t.py)
check "plan: tests and docs alone rebuild nothing" "" "$(plan_of "$b" "$h")"

# Each service diffs from the commit its running image was built from (its pinned newTag), not from the push base
pin() { # ns service tag
  mkdir -p "$W/infra/k8s/$1"; printf 'images:\n  - name: %s\n    newName: x/%s\n    newTag: "%s"\n' "$2" "$2" "$3" >> "$W/infra/k8s/$1/kustomization.yaml"
}
p0=$(commit holdem-frontend/old); p1=$(commit holdem-backend/old)   # holdem-backend's image is built from p1
rm -rf "$W/infra/k8s/pins"; pin pins holdem-backend "${p1:0:12}"; pin pins holdem-frontend "${p0:0:12}"; pin pins game-frontend nosuchtag
p2=$(commit game-frontend/n)
check "plan: unchanged since its pinned image's commit: not rebuilt, though the push base is older" "game-frontend apply" \
  "$(plan_of "$(g rev-parse "$p0^")" "$p2")"
p3=$(commit holdem-frontend/new)
check "plan: changed since its pin: rebuilt" "holdem-frontend" "$(plan_of "$p2" "$p3")"
check "plan: a pin unknown to git falls back to the push base" "game-frontend holdem-frontend apply" "$(plan_of "$p1" "$p3")"
rm -rf "$W/infra/k8s/pins"; g add -A; g commit -q -m unpin

cfg() { (cd "$W" && PLAN_NO_FETCH=1 scripts/ci/plan.sh "$1" "$2"); }
svcs_of() { cfg "$1" "$2" | sed -n 's/^# Generated .*: services \(.*\), apply .*/\1/p'; }
# ci-deployed: a failed pipeline's services go out with the next push
d0=$(g rev-parse HEAD); g tag -f ci-deployed "$d0" > /dev/null
f1=$(commit holdem-frontend/x); f2=$(commit game-backend/y)
check "plan: from ci-deployed, the failed push's service comes along" "game-backend holdem-frontend" "$(svcs_of "$f1" "$f2")"
f3=$(commit game-frontend/z); f4=$(commit holdem-backend/w); g tag -f ci-deployed "$f4" > /dev/null
check "plan: ci-deployed ahead of head (an older pipeline): the pipeline's own base" "game-frontend" "$(svcs_of "$f2" "$f3")"
check "plan: head already deployed (a re-run): nothing" "none" "$(svcs_of "$f3" "$f4")"
g tag -d ci-deployed > /dev/null
cfg "$h1" "$h2" > "$T/c.yaml"; yaml2json < "$T/c.yaml" > "$T/c.json" 2> "$T/err"; check "config: valid YAML" "" "$(cat "$T/err")"
q() { jq -c "$@" "$T/c.json"; }
check "config: one pipeline builds at a time, its services side by side; the deploy in its own group, after the builds" \
  '[{"builds":{"serial-group":"<< pipeline.project.slug >>/build"}},{"deploy":{"serial-group":"<< pipeline.project.slug >>/deploy","services":"holdem-backend","requires":["builds"]}}]' \
  "$(q .workflows.deploy.jobs)"
check "config: the build group: one job per service, then builds-done after each passed or failed" \
  '["build-holdem-backend",{"builds-done":{"requires":[{"build-holdem-backend":["success","failed"]}]}}]' "$(q '."job-groups".builds.jobs')"
check "config: builds run on the Pis (the cluster's runner), no cloud machines" '"brian-fouts/nexin-deploy" null' \
  "$(q '.jobs."build-holdem-backend".resource_class') $(q '[.jobs[] | select(.machine)] | first')"
check "config: every job but the plan runs on the runner (free CircleCI tier)" '["brian-fouts/nexin-deploy"]' "$(q '[.jobs[].resource_class] | unique')"
check "config: deploy runs on the cluster's runner" '"brian-fouts/nexin-deploy"' "$(q .jobs.deploy.resource_class)"
check "config: the checkout is under the build engine's shared host path, one folder per pipeline and service" \
  '"/var/lib/nexin-build/work/<< pipeline.number >>-holdem-backend"' "$(q '.jobs."build-holdem-backend".working_directory')"
check "config: each build asks superseded.sh about its own service; the deploy never skips" "1 0" \
  "$(q -r '.jobs."build-holdem-backend".steps[2].run.command' | grep -c 'if why=$(scripts/ci/superseded.sh holdem-backend); then') $(q -r '.jobs.deploy.steps[3].run.command' | grep -c superseded.sh)"
check "config: the checkout is removed and the result saved even when the build fails" '"always" "always"' \
  "$(q '.jobs."build-holdem-backend".steps[3].run.when') $(q '.jobs."build-holdem-backend".steps[4].persist_to_workspace.when')"
# run the generated build and deploy commands with stand-ins: one failing service doesn't hold back the others
R="$T/run"; mkdir -p "$R/scripts/ci"; WS="$T/ws"
printf '#!/bin/sh\n[ "$1" != holdem-backend ]\n' > "$R/scripts/ci/build.sh"; printf '#!/bin/sh\nexit 1\n' > "$R/scripts/ci/superseded.sh"
printf '#!/bin/sh\necho "deploy:$*"\n' > "$R/scripts/ci/deploy.sh"; chmod +x "$R"/scripts/ci/*.sh
b3=$(g rev-parse HEAD); cfg "$b3" "$(commit game-backend/q holdem-backend/q arcade-frontend/q)" | yaml2json > "$T/c3.json"
gen() { jq -r ".jobs.\"$1\".steps[$2].run.command" "$T/c3.json" | sed -e "s|/tmp/ws|$WS|g"; }
for s in game-backend holdem-backend arcade-frontend; do (cd "$R" && bash -eo pipefail -c "$(gen "build-$s" 2)" > /dev/null 2>&1); echo $?; done > "$T/rc"
check "build: each service builds in its own job; a failing one fails only its job" "0 1 0" "$(xargs < "$T/rc")"
check "build: records the services that built" "arcade-frontend game-backend" "$(cat "$WS"/built-* | xargs)"
check "build: node_modules kept per frontend on the Pi" 1 "$(gen build-arcade-frontend 2 | grep -c 'NEXIN_NM_DIR=/var/lib/nexin-build/nm/arcade-frontend scripts/ci/build.sh arcade-frontend')"
out=$(cd "$R" && bash -c "$(gen deploy 3)")
check "deploy: ships what built" "deploy:arcade-frontend game-backend" "$(tail -1 <<< "$out")"
check "deploy: its log lists every build's outcome" "built arcade-frontend|built game-backend|FAILED holdem-backend: see its build job" \
  "$(grep -E '^(built|FAILED|SKIPPED) ' <<< "$out" | paste -sd'|' -)"
printf '#!/bin/sh\necho "SKIPPED $1: why"\n' > "$R/scripts/ci/superseded.sh"
(cd "$R" && bash -eo pipefail -c "$(gen build-game-backend 2)" > /dev/null 2>&1); rc1=$?
check "build: a skipped build passes, is not deployed and is recorded as skipped" "0 [] SKIPPED game-backend: why" \
  "$rc1 [$(cat "$WS/built-game-backend")] $(cat "$WS/outcome-game-backend")"
check "config: the outcome is saved for the deploy job" '["built-holdem-backend","outcome-holdem-backend"]' \
  "$(q '.jobs."build-holdem-backend".steps[4].persist_to_workspace.paths')"
rm -f "${WS:?}"/built-*
check "deploy: nothing built (failed or superseded): deploys nothing, passes" "0 nothing" \
  "$(cd "$R" && out=$(bash -c "$(gen deploy 3)"); echo "$? $(echo "$out" | tail -1 | cut -d' ' -f1)")"
check "config: plan.sh runs under set -u with no s in the environment" 0 "$(cd "$W" && env -u s PLAN_NO_FETCH=1 bash scripts/ci/plan.sh "$h1" "$h2" > /dev/null 2>&1; echo $?)"
check "config: the deploy job attaches the build's workspace" '"/tmp/ws"' "$(q '.jobs.deploy.steps[2].attach_workspace.at')"
b=$(g rev-parse HEAD); cfg "$b" "$(commit infra/k8s/a.yaml)" | yaml2json > "$T/c.json"
check "config: apply only: a deploy with no services and no builds" '[{"deploy":{"serial-group":"<< pipeline.project.slug >>/deploy","services":""}}]' "$(q .workflows.deploy.jobs)"
check "config: apply only: runs deploy.sh with no services, no workspace" '"scripts/ci/deploy.sh" 0' \
  "$(q '.jobs.deploy.steps[-1].run.command') $(q '[.jobs.deploy.steps[] | objects | select(.attach_workspace)] | length')"
cfg "$(g rev-parse HEAD)" "$(commit docs/y.md)" | yaml2json > "$T/c.json"
check "config: nothing to deploy: a no-op workflow (a continuation needs one job)" '["noop"]' "$(q .workflows.deploy.jobs)"

# --- deploy.sh mark_deployed: moves the ci-deployed tag on origin, forward only
O="$T/origin.git"; git init -q --bare "$O"; g remote add origin "$O" 2> /dev/null; g push -q origin HEAD:refs/heads/main
md() { (cd "$W" && DEPLOY_LIB_ONLY=1 . "$DIR/deploy.sh" > /dev/null 2>&1; set +e; mark_deployed "$1") > /dev/null 2>&1; git -C "$O" rev-parse -q --verify refs/tags/ci-deployed; }
check "mark_deployed: first deploy sets the tag" "$f3" "$(md "$f3")"
check "mark_deployed: a newer deploy moves it" "$f4" "$(md "$f4")"
check "mark_deployed: an older deploy finishing late leaves it" "$f4" "$(md "$f2")"

# --- superseded.sh <service>: a build skips only when the service is live already or a newer push replaces its build
L="$T/land"; git init -q -b main "$L"; mkdir -p "$L/scripts/ci"; cp "$DIR/ci/plan.sh" "$DIR/ci/superseded.sh" "$DIR/ci/live.sh" "$L/scripts/ci/"
git init -q --bare "$T/land.git"; git -C "$L" remote add origin "$T/land.git"
T0=1700000000; at=$T0  # a fixed clock: `now` minutes after T0
lg() { GIT_AUTHOR_DATE="$at +0000" GIT_COMMITTER_DATE="$at +0000" git -C "$L" -c user.email=t@t -c user.name=t "$@"; }
now() { at=$(( T0 + $1 * 60 )); }
edit() { local f; for f; do mkdir -p "$L/$(dirname "$f")"; echo "$RANDOM$RANDOM" >> "$L/$f"; done; lg add -A; }
land() { # message file...: commit at `at` and push to main; prints the sha
  local m=$1; shift; edit "$@"; lg commit -q --allow-empty -m "$m"; lg push -q -f origin HEAD:refs/heads/main; lg rev-parse HEAD; }
pinl() { # service sha: what the deploy job pushes
  mkdir -p "$L/infra/k8s/$1"; printf 'images:\n  - name: %s\n    newName: reg/%s\n    newTag: "%s"\n' "$1" "$1" "${2:0:12}" > "$L/infra/k8s/$1/kustomization.yaml"
  land "Deploy $1 ${2:0:12} [skip ci]" > /dev/null; }
sup() { (cd "$L" && git fetch -q origin && SUPERSEDED_NO_FETCH=1 SUPERSEDE_NOW=$at scripts/ci/superseded.sh "$@" 2>&1); echo "rc=$?"; }
rc() { sup "$@" | sed -n 's/^rc=//p'; }
now 0; l0=$(land init arcade-frontend/a matchmaker-frontend/a arcade-backend/a)
for s in arcade-frontend matchmaker-frontend arcade-backend; do pinl "$s" "$l0"; done
now 1; l1=$(land axe arcade-frontend/art.lock matchmaker-frontend/art.lock)
check "superseded: the newest commit on main builds" "1 1" "$(rc arcade-frontend "$l1") $(rc matchmaker-frontend "$l1")"
now 2; land "docs" docs/d.md > /dev/null; now 3; land "docs and What's next" docs/d.md matchmaker-frontend/src/u.ts > /dev/null
check "superseded: newer pushes that don't touch the service never cancel its build (2026-12-25)" 1 "$(rc arcade-frontend "$l1")"
check "superseded: a newer push to the same service does" "SKIPPED matchmaker-frontend: a newer push to main 0" \
  "$(sup matchmaker-frontend "$l1" | sed -n '1s/ (.*//p') $(rc matchmaker-frontend "$l1")"
now 4; land tests arcade-frontend/src/a.test.ts arcade-frontend/README.md > /dev/null
check "superseded: a newer push of the service's tests and docs doesn't" 1 "$(rc arcade-frontend "$l1")"
now 10; check "superseded: replaced, waiting 9 min: still skips" 0 "$(rc matchmaker-frontend "$l1")"
now 11; check "superseded: replaced again and again for 10 min: builds (no starvation)" 1 "$(rc matchmaker-frontend "$l1")"
# a service pushed twice a minute, each build taking 5 min and always already replaced when it starts: it still ships
now 20; pinl matchmaker-frontend "$(lg rev-parse HEAD)"; built=0; free=21
for m in $(seq 21 45); do
  now "$m"; c=$(land "push $m" matchmaker-frontend/src/u.ts); land "and one more" matchmaker-frontend/src/u.ts > /dev/null
  if (( m >= free )) && [[ "$(rc matchmaker-frontend "$c")" == 1 ]]; then built=$((built + 1)); free=$((m + 5)); pinl matchmaker-frontend "$c"; fi
done
check "superseded: a service pushed all the time is built every 10 min or so (2 times in 25 min)" 2 "$built"
now 50; pinl arcade-frontend "$l1"
check "superseded: an earlier pipeline shipped the change meanwhile: skips as live" "SKIPPED arcade-frontend: already live, ${l1:0:12} 0" \
  "$(sup arcade-frontend HEAD | sed -n '1s/ has every.*//p') $(rc arcade-frontend HEAD)"
check "superseded: main pins a newer build than this commit: skips" 0 "$(rc arcade-frontend "$l0")"
now 51; l2=$(land base arcade-backend/b); pinl arcade-backend "$l2"
now 1; lg checkout -q -b side; edit arcade-backend/z; lg commit -q -m "written long ago"; lg checkout -q main
now 52; lg merge -q --no-ff -m merge side; lg push -q origin HEAD:refs/heads/main; mg=$(lg rev-parse HEAD)
now 53; land more arcade-backend/c > /dev/null
check "superseded: the wait counts from landing on main, not from the branch commit's date" 0 "$(rc arcade-backend "$mg")"
check "superseded: unknown commit, or a service with no pin and no newer push: builds" "1 1" "$(rc arcade-frontend deadbeef) $(rc holdem-frontend HEAD)"

# --- live.sh: is a commit live? (a skipped build shows green in CircleCI)
KB="$T/kbin"; mkdir -p "$KB"; printf '#!/bin/sh\n[ "$2" != cronjob ] || { cat "%s/titles" 2> /dev/null; exit 0; }\ncat "%s/pods"\n' "$T" "$T" > "$KB/kubectl"; chmod +x "$KB/kubectl"
ALL=$(PLAN_LIB_ONLY=1 . "$L/scripts/ci/plan.sh"; echo "$SERVICES")
now 60; la=$(land base arcade-frontend/b); for s in $ALL; do pinl "$s" "$la"; done
pods() { local s; for s in $ALL; do echo "reg/$s:${la:0:12} 5 5 1 1 1"; done > "$T/pods"; }
live() { (cd "$L" && git fetch -q origin && PATH="$KB:$PATH" LIVE_NO_FETCH=1 LIVE_POLL=1 scripts/ci/live.sh "$@" 2>&1); echo "rc=$?"; }
row() { sed -i.bak "s|^reg/arcade-frontend:.*|reg/arcade-frontend:$1|" "$T/pods"; }
pods; check "live: pinned and running: live" "live: every service has the changes of ${la:0:12} rc=0" "$(live "$la" | xargs)"
lb=$(land next arcade-frontend/c docs/z.md)
check "live: a pushed change that isn't deployed is named, however green its pipeline" \
  "arcade-frontend: NOT live (main pins ${la:0:12}, without this commit's changes)|rc=1" "$(live "$lb" | paste -sd'|' -)"
check "live: the commit before it still is" "rc=0" "$(live "$la" | tail -1)"
row "${la:0:12} 6 6 1 1 0"; check "live: a rollout that isn't done is not live" 1 "$(live "$la" | grep -c 'arcade-frontend: NOT live yet .* is rolling out')"
row "${la:0:12} 7 6 1 1 1"; check "live: a rollout the cluster hasn't started is not live" "rc=1" "$(live "$la" | tail -1)"
row "000000000000 7 7 1 1 1"; check "live: a rolled-back service is not live, though main pins its tag" 1 "$(live "$la" | grep -c "arcade-frontend: NOT live .*cluster doesn't run it")"
sed -i.bak '/^reg.arcade-frontend:/d' "$T/pods"; web="nginx:1 5 5 1 1 1|reg/game-frontend:1 reg/arcade-frontend:${la:0:12}"
echo "$web" >> "$T/pods"; check "live: a game's page, mounted in the one web server, is live" "rc=0" "$(live "$la" | tail -1)"
sed -i.bak 's/^nginx:1 5 5 1 1 1/nginx:1 6 5 1 1 1/' "$T/pods"; check "live: ... not before that web server's rollout is done" 1 "$(live "$la" | grep -c 'arcade-frontend: NOT live yet')"
pods; sed -i.bak '/^reg.game-backend:/d' "$T/pods"; i="reg/game-backend:${la:0:12}"
echo "$i $i" > "$T/titles"; check "live: a game that starts on demand is live once it is published" "rc=0" "$(live "$la" | tail -1)"
echo "$i reg/game-backend:000000000000" > "$T/titles"; check "live: ... not while new matches use the version before" 1 "$(live "$la" | grep -c 'game-backend: NOT live yet')"
echo "$i " > "$T/titles"; check "live: ... nor before its first publishing" 1 "$(live "$la" | grep -c 'game-backend: NOT live yet')"; rm "$T/titles"
(sleep 2; pods) & check "live: --wait returns as soon as it is live" "rc=0" "$(live --wait 1 "$la" | tail -1)"; wait
: > "$T/pods"; check "live: no cluster access: goes by the pins and says so" 1 "$(live "$la" | grep -c 'the cluster was not checked')"
check "live: unknown commit or option: usage error" "rc=2 rc=2" "$(live nosuch | tail -1) $(live --bogus | tail -1)"

check "build: CI runs backend tests without the simulations (scripts/test-sims.sh runs them before merge)" 1 \
  "$(grep -c 'test-backend.sh "\$svc" -q -m "not slow and not sim"' "$DIR/ci/build.sh")"
check "arcade-backend's tests run on 3 cores, and its image has xdist for it" "1 1" \
  "$(grep -c 'arcade-backend || par=(-n 3' <(sed 's/ \]\]//' "$DIR/ci/build.sh")) $(grep -c '^pytest-xdist' "$DIR/../arcade-backend/requirements.txt")"
check "test-sims.sh runs the sim set and the slow tests, which run nowhere else" 1 "$(grep -c -- '-q -m "sim or slow" "$@"' "$DIR/test-sims.sh")"

check "build: frame budgets scaled for the Pis" 1 "$(grep -c '^export NEXIN_PERF_SCALE=4' "$DIR/ci/build.sh")"
check "test-frontend passes NEXIN_PERF_SCALE into the test container" 1 "$(grep -c -- '-e NEXIN_PERF_SCALE=' "$DIR/test-frontend.sh")"
check "test-frontend: test and hook time limits stretch with it" 1 "$(grep -c -- 'vitest run --testTimeout=$limit --hookTimeout=$limit' "$DIR/test-frontend.sh")"
check "test-frontend: the limit is 15 s times the factor" 60000 "$(NEXIN_PERF_SCALE=4; eval "$(grep '^limit=' "$DIR/test-frontend.sh")"; echo "$limit")"
check "test-backend: two jobs with the same process id get different networks" 2 "$(for i in 1 2; do eval "$(grep -E '^(id|net)=' "$DIR/test-backend.sh")"; echo "$net"; done | sort -u | wc -l | tr -d ' ')"
check "deploy job: every tool the deploy uses is installed" "aws-cli bash coreutils curl git jq kubectl openssh-client perl ruby" "$(sed -n 's/^DEPLOY_TOOLS="\(.*\)"$/\1/p' "$DIR/ci/plan.sh" | tr " " "\n" | sort | tr "\n" " " | sed "s/ $//")"
for fe in arcade-frontend matchmaker-frontend; do
  check "$fe: vitest loads src/perfScale.ts" 1 "$(grep -c 'setupFiles: .*src/perfScale.ts' "$DIR/../$fe/vite.config.ts")"
done

check "arcade-frontend image: no second typecheck (the tests ran tsc -b)" 0 "$(grep '^RUN' "$DIR/../arcade-frontend/Dockerfile" | grep -c 'npm run build\|tsc')"
check "test-frontend typechecks before vitest" 1 "$(grep -c 'npx tsc -b && npx vitest run' "$DIR/test-frontend.sh")"

check "build: CI skips the heavy frontend tests (NEXIN_TESTS=fast)" 1 "$(grep -c '^export NEXIN_TESTS=fast' "$DIR/ci/build.sh")"
check "test-frontend passes NEXIN_TESTS into the test container" 1 "$(grep -c -- '-e NEXIN_TESTS=' "$DIR/test-frontend.sh")"
check "test-sims.sh runs a frontend's heavy tests only" 1 "$(grep -c 'NEXIN_TESTS=sims NEXIN_TEST_NO_BUILD=1 exec' "$DIR/test-sims.sh")"
for fe in arcade-frontend matchmaker-frontend; do
  check "$fe: vitest loads src/simTests.ts" 1 "$(grep -c 'src/simTests.ts' "$DIR/../$fe/vite.config.ts")"
done

# --- the setup config
yaml2json < "$TOP/.circleci/config.yml" > "$T/setup.json" 2> "$T/err"; check "setup config: valid YAML" "" "$(cat "$T/err")"
check "setup config: a setup pipeline" true "$(jq .setup "$T/setup.json")"
check "setup config: runs on main only" '"main"' "$(jq -c .workflows.plan.jobs[0].plan.filters.branches.only "$T/setup.json")"
check "setup config: plans from the pushed range" 1 "$(grep -c 'scripts/ci/plan.sh "<< pipeline.git.base_revision >>" HEAD' "$TOP/.circleci/config.yml")"
check "no old continue_config (amd64 builds, :latest)" 1 "$([[ ! -e "$TOP/.circleci/continue_config.yml" ]] && echo 1)"

# --- scripts/ci/bin/ssh: the in-cluster stand-in for `ssh <server> sudo k3s kubectl ...`
mkdir -p "$T/bin"; printf '#!/bin/sh\necho "kubectl $*" >> "%s/k.log"; cat > "%s/k.stdin"\n' "$T" "$T" > "$T/bin/kubectl"; chmod +x "$T/bin/kubectl"
S="$DIR/ci/bin/ssh"; : > "$T/k.log"
echo hi | PATH="$T/bin:$PATH" "$S" orangepi@192.168.2.40 "sudo k3s kubectl -n arcade apply -f -"
check "ssh: sudo k3s kubectl becomes kubectl, stdin passed" "kubectl -n arcade apply -f - hi" "$(cat "$T/k.log") $(cat "$T/k.stdin")"
: > "$T/k.log"; echo hi | PATH="$T/bin:$PATH" "$S" -n -o BatchMode=yes -o ConnectTimeout=5 pi@x "sudo k3s kubectl -n a get deploy -o jsonpath={.status.readyReplicas}"
check "ssh: options skipped, -n gives no stdin" "kubectl -n a get deploy -o jsonpath={.status.readyReplicas} " "$(cat "$T/k.log") $(cat "$T/k.stdin")"
: > "$T/k.log"; PATH="$T/bin:$PATH" "$S" -o LogLevel=ERROR u@x sudo k3s kubectl -n m exec -i deploy/db -- psql -q < /dev/null
check "ssh: argv form (apply.sh's ssh_node)" "kubectl -n m exec -i deploy/db -- psql -q" "$(cat "$T/k.log")"
: > "$T/k.log"; PATH="$T/bin:$PATH" "$S" -n s "sudo k3s kubectl -n a rollout undo deploy/x && sudo k3s kubectl -n a rollout status deploy/x"
check "ssh: kubectl && kubectl (rollback_service)" "kubectl -n a rollout undo deploy/x|kubectl -n a rollout status deploy/x" "$(paste -sd'|' "$T/k.log")"
M="$T/marker"
for bad in "touch $M" "sudo k3s kubectl get pods; touch $M" "sudo k3s kubectl get pods | touch $M" "sudo k3s kubectl get \$(touch $M)" \
    "sudo k3s kubectl get pods && touch $M" "sudo touch $M" "sudo k3s kubectl get pods & touch $M"; do
  : > "$T/k.log"; PATH="$T/bin:$PATH" "$S" -n s "$bad" 2> /dev/null; r=$?
  check "ssh: refused: ${bad//$T/T}" "255 0 no" "$r $(wc -l < "$T/k.log" | tr -d ' ') $([[ -e "$M" ]] && echo yes || echo no)"
done

# --- private sfx image: content hash
PRIVATE_SFX_LIB_ONLY=1 . "$DIR/private-sfx.sh"; set +e +o pipefail
mkdir -p "$T/sfx/arcade" "$T/sfx/_staging"; echo a > "$T/sfx/arcade/x.mp3"; h1=$(sfx_hash "$T/sfx")
echo b > "$T/sfx/_staging/y.mp3"; check "sfx hash: _staging is not packed" "$h1" "$(sfx_hash "$T/sfx")"
echo c > "$T/sfx/arcade/x.mp3"; h2=$(sfx_hash "$T/sfx"); check "sfx hash: a changed file changes it" 1 "$([[ "$h1" != "$h2" && ${#h2} == 16 ]] && echo 1)"
mv "$T/sfx/arcade/x.mp3" "$T/sfx/arcade/z.mp3"; check "sfx hash: a renamed file changes it" 1 "$([[ "$(sfx_hash "$T/sfx")" != "$h2" ]] && echo 1)"

# --- private sfx push (fake docker): the build context survives sfx_hash, the lock names the pushed image
F="$T/fake"; mkdir -p "$F/root/scripts" "$F/bin" "$F/src/arcade"; cp "$DIR/private-sfx.sh" "$F/root/scripts/"; echo z > "$F/src/arcade/a.mp3"
printf '#!/bin/sh\necho "$*" >> "%s/docker.log"; if [ "$1" = build ]; then for a; do d=$a; done; [ -f "$d/Dockerfile" ] && [ -f "$d/arcade/a.mp3" ] || exit 1; fi\n' "$F" > "$F/bin/docker"; chmod +x "$F/bin/docker"
PATH="$F/bin:$PATH" NEXIN_QUEUE=off SFX_NO_LOGIN=1 PRIVATE_SFX_SRC="$F/src" "$F/root/scripts/private-sfx.sh" push > /dev/null 2>&1
check "sfx push: builds from a full context and pushes" "0 1" "$? $(grep -c '^push' "$F/docker.log")"
check "sfx push: the lock names the content-hash tag" "1" "$(grep -c "nexin/private-sfx:$(sfx_hash "$F/src")\$" "$F/root/private-sfx.ref")"
git init -q "$F/root"; mkdir -p "$F/root/arcade-frontend/public/sfx"; echo cc0 > "$F/root/arcade-frontend/public/sfx/b.mp3"; git -C "$F/root" add arcade-frontend
echo old > "$F/src/arcade/b.mp3"
PATH="$F/bin:$PATH" NEXIN_QUEUE=off SFX_NO_LOGIN=1 PRIVATE_SFX_SRC="$F/src" "$F/root/scripts/private-sfx.sh" push > "$F/out" 2>&1
check "sfx push: a private file never ships over a committed one of the same name, and stays on disk" "0 1 1 old" \
  "$? $(grep -c '^skipped arcade/b.mp3' "$F/out") $(sed -n 's/.*files: //p' "$F/root/private-sfx.ref") $(cat "$F/src/arcade/b.mp3")"

# --- infra/k8s/circleci: the runner
kubectl kustomize "$TOP/infra/k8s/circleci" | ruby -ryaml -rjson -e 'puts JSON.generate(YAML.load_stream(STDIN.read).compact)' > "$T/k.json"
vals=$(jq -r '.[] | select(.kind == "HelmChart") | .spec.valuesContent' "$T/k.json" | yaml2json)
check "runner: room for a pipeline's builds and its deploy (one deploy at a time comes from the serial group); the rest is for games" 6 "$(jq .agent.maxConcurrentTasks <<< "$vals")"
check "runner: job pods ask for little CPU, so the deploy never waits behind build pods" '"250m"' "$(jq '.agent.resourceClasses[].spec.containers[0].resources.requests.cpu' <<< "$vals")"
check "runner: job pods reach their Pi's build engine" '"unix:///var/lib/nexin-build/run/docker.sock" "/var/lib/nexin-build"' \
  "$(jq '.agent.resourceClasses[].spec.containers[0].env[] | select(.name == "DOCKER_HOST") | .value' <<< "$vals") $(jq '.agent.resourceClasses[].spec.volumes[0].hostPath.path' <<< "$vals")"
BD=$(jq -c '.[] | select(.kind == "DaemonSet" and .metadata.name == "build-docker")' "$T/k.json")
check "build engine: one per Pi, capped so live games keep a core and their memory" '{"workload-type":"pi"} {"cpu":"2","memory":"5Gi"}' \
  "$(jq -c .spec.template.spec.nodeSelector <<< "$BD") $(jq -c .spec.template.spec.containers[0].resources.limits <<< "$BD")"
check "build engine: socket and data on the shared host path" 1 \
  "$(jq -r '.spec.template.spec.containers[0].args[0]' <<< "$BD" | tr '\n' ' ' | grep -c 'host=unix:///var/lib/nexin-build/run/docker.sock --data-root=/var/lib/nexin-build/docker')"
check "build engine: in the circleci kustomization" 1 "$(grep -c '^  - build-docker.yaml$' "$TOP/infra/k8s/circleci/kustomization.yaml")"
check "runner: token from the Secret apply.sh renders" '"circleci-runner-token"' "$(jq .agent.customSecret <<< "$vals")"
check "runner: the resource class the deploy job asks for" '["brian-fouts/nexin-deploy"]' "$(jq -c '.agent.resourceClasses | keys' <<< "$vals")"
check "runner: on the Pis, not the control plane" '{"workload-type":"pi"}' "$(jq -c .agent.nodeSelector <<< "$vals")"
check "runner: admin only for the circleci namespace's default account" '[{"kind":"ServiceAccount","name":"default","namespace":"circleci"}]' \
  "$(jq -c '.[] | select(.kind == "ClusterRoleBinding") | .subjects' "$T/k.json")"
check "runner: in the cluster's kustomization" 1 "$(grep -cx '  - circleci' "$TOP/infra/k8s/kustomization.yaml")"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

#!/usr/bin/env bash
# Deploy services to the home cluster, the same way every time (owner: production never runs code that isn't on
# GitHub, and deploys are a script, not hand-run steps).
# Since 2026-12-19 deploys run in CircleCI on every push to main (docs/deploys.md): the build jobs test and push the
# images, then the in-cluster deploy job runs `DEPLOY_CI=1 scripts/deploy.sh <service>...` (ci_main: steps 4-8 below,
# via ship). Run from the Mac it refuses, unless DEPLOY_LOCAL=1 (break-glass: the whole flow below). For each run:
#   0. refuse if the checkout you run it from has commits that aren't on origin/main (push them first)
#   Outside the deploy lock (owner 2026-12-12: "locks shouldn't last forever. they should take like 5 minutes"):
#   1. check out origin/main in a fresh temporary worktree: deploys ship exactly what is on GitHub, and other sessions'
#      uncommitted edits in the shared checkout never block a deploy (and are never touched)
#   2. run the service's tests (scripts/test-backend.sh / scripts/test-frontend.sh; ordinary queue lane)
#   3. build + push the arm64 images (scripts/build-push.sh, one priority-lane queue job per service; tag = the
#      tested commit's 12-char SHA, so building before the lock is safe)
#   Inside the deploy lock (git + kubectl only, no Docker queue: target ~5 min):
#   4. move the worktree to the newest origin/main and pin the tested tags there in infra/k8s/<namespace>/
#      kustomization.yaml. If origin/main moved since the tests, the tested build is deployed (never re-tested or
#      rebuilt); a service whose tag on origin/main is already newer (our commit is its ancestor) is skipped, never
#      downgraded
#   5. commit "Deploy <services> <tag>" and push it to main on GitHub (rebasing over commits pushed meanwhile)
#   6. apply exactly what was pushed (infra/k8s/apply.sh, fast-forwarded to origin/main again) and wait for each rollout
#   7. check the private art players get (scripts/verify-art.sh): every art file whose hash changed in <service>/art.lock
#      since the tag it replaced must be served, through CloudFront, byte for byte (live check 90d32450: the public URL
#      kept the old model after a lock bump and nothing noticed); a stale file fails the deploy before `stable` moves,
#      and that service is rolled back (kubectl rollout undo + wait; 2026-12-17: a 403-for-all-art image stayed live)
#   8. move the ECR tag `stable` to the deployed images (the lifecycle policy never expires `stable`)
# Why 4-6 in this order: apply.sh applies every namespace, so the tree it applies must carry every other deploy's
# tags. A tree snapshot from before the build rolled back a concurrent deploy (feedback 2026-12-08 step 11).
# Timing: a line per deploy (result, sha, services, seconds per phase, total queue wait, lock held, total) is printed
# at the end and appended to <git common dir>/deploy-times.log (DEPLOY_TIMES_LOG overrides).
#
# Release-based services (docs/deploys.md; opt-in: infra/k8s/<ns>/<service>.release.yaml exists): a deploy never
# waits for players and never ends a match it doesn't have to. Step 4 adds the new release beside the old ones in
# infra/k8s/<ns>/<service>-releases.yaml (one Deployment + Service + /r/<tag>/ws route each; the older ones drain),
# drops releases that drained (no live sessions), and keeps at most RELEASE_CAP (3) live: a 4th stops the oldest
# draining release (an empty one first; one with no ready pod before that) and logs the sessions it ends. The shared
# Service/ConfigMap (/api, plain /ws, "which release is newest") keep naming the previous release until step 6's
# rollout passes; then a "Switch" commit moves them to the new one (applied at once), and every Deployment/Service of
# the service that is no longer listed is deleted (logging their sessions). No wall-clock limit.
#
# The script itself also comes from origin/main: if the copy you run differs (a stale or locally edited checkout), it
# re-runs origin/main's copy. 2026-12-12: the shared checkout held an old uncommitted deploy.sh without the fd-3 fix,
# so a 3-service deploy pinned only the first service although the fix was on origin/main.
#
# Usage: scripts/deploy.sh <service>...     e.g. scripts/deploy.sh tower-defense-backend tower-defense-frontend
#        DRY_RUN=1 scripts/deploy.sh ...     print the steps, change nothing
#        SKIP_TESTS=1 ...                    only when the tests were just run on this exact commit
#
# Queue: deploy.sh itself never takes a scripts/queue.sh slot; only its Docker steps (test-*.sh, build-push.sh) queue,
# each on its own, all before the lock. A deploy that held the slot while waiting for the deploy lock blocked the lock
# holder's queued test-backend for 45 minutes (2026-12-12). Started inside a slot anyway (`queue.sh run -- deploy.sh`,
# an old copy), it doesn't wait for a busy lock: it stops at once.
#
# Lock: <main checkout>/.git/deploy.lock (a directory: pid, started, info, token, heartbeat, step). A second deploy waits
# for it, printing who holds it, for how long and their current step, up to DEPLOY_LOCK_WAIT seconds (default 1800),
# then gives up. The holder refreshes the heartbeat before every protected step; a lock whose process is gone, or with
# no heartbeat for DEPLOY_LOCK_TTL seconds (default 900: hung), is stale and taken over. Before every protected step
# (pin, push, apply, each rollout/switch/gc, stable) the holder checks the token is still its own: if another deploy
# took it over, it stops with "lost the deploy lock to <holder> ...; nothing further applied" (exit 3).
# Secrets and terraform state are gitignored, so they are read from the main checkout (SECRETS_DIR, TF_DIR).
# Epidemic Sound files are never in git (public repo): they live in the main checkout's gitignored private-sfx/<host>/
# (NEXIN_PRIVATE_SFX overrides) and are copied into the deploy tree's <frontend>/public/sfx (private_sfx_copy).
# Env: NEXIN_AWS_PROFILE (default `nexin-terraform`, managed policy nexin-pipeline: ECR repos, push + stable tag), SERVER (k3s server ssh).
set -euo pipefail
SELF="${BASH_SOURCE[0]}"
ROOT="${DEPLOY_SRC_ROOT:-$(cd "$(dirname "$SELF")/.." && pwd)}"  # DEPLOY_SRC_ROOT: set by run_origin_copy
SERVER="${SERVER:-orangepi@192.168.2.40}"
REGION="${REGION:-us-east-1}"
# A profile on the Mac (ignores your shell's AWS_PROFILE on purpose); key env vars in CI (scripts/ci/deploy.sh)
if [[ -z "${AWS_ACCESS_KEY_ID:-}" ]]; then export AWS_PROFILE="${NEXIN_AWS_PROFILE:-nexin-terraform}"; fi
LOCK_TTL="${DEPLOY_LOCK_TTL:-900}"    # no heartbeat for 15 min: the holder hung (it targets ~5 min, steps < 5 min)
OLD_LOCK_TTL=3600                       # a lock from an older deploy.sh (no token/heartbeat; tests ran inside it)
LOCK_WAIT="${DEPLOY_LOCK_WAIT:-1800}"   # a few deploys ahead of us, ~5 min each
LOCK_POLL="${DEPLOY_LOCK_POLL:-15}"
RELEASE_CAP="${RELEASE_CAP:-3}"  # live releases per release-based service: the newest + 2 draining (tech R2)
STATUS_FILE=/tmp/nexin-status.json  # written by each release (nexin_game.write_status)
ART_PREV="" LOCK_DIR="" LOCK_HELD=0 LOCK_TOKEN="" LOCK_T0="" LOCK_HELD_S=0 SRC_ROOT="" DEPLOY_WT="" DEPLOY_TAGS=""
PHASE="" PHASE_T0=0 PHASES=() DEPLOY_T0=$(date +%s) DEPLOY_RESULT=failed DEPLOY_SERVICES="" TESTED_SHA="" QUEUE_WAIT_LOG="" TIMES_LOG=""

namespace_for() {
  case "$1" in
    matchmaker-backend | matchmaker-frontend) echo matchmaker ;;
    game-backend | game-frontend) echo checkers ;;
    tower-defense-backend | tower-defense-frontend) echo towerdefense ;;
    holdem-backend | holdem-frontend) echo holdem ;;
    arcade-backend | arcade-frontend) echo arcade ;;
    *) echo "unknown service: $1" >&2; return 1 ;;
  esac
}

tests_for() { # the command that tests a service
  case "$1" in
    *-frontend) echo "scripts/test-frontend.sh $1" ;;
    *) echo "scripts/test-backend.sh $1 -q" ;;
  esac
}

pin_tag() { # kustomization service tag: set newTag of the image named <service>
  local file=$1 svc=$2 tag=$3 tmp
  grep -q "^  - name: $svc$" "$file" || { echo "$file has no image $svc" >&2; return 1; }
  tmp=$(mktemp)
  awk -v svc="$svc" -v tag="$tag" '
    $0 == "  - name: " svc { hit = 1 }
    hit && $1 == "newTag:" { sub(/newTag: .*/, "newTag: \"" tag "\""); hit = 0 }
    { print }' "$file" > "$tmp" && mv "$tmp" "$file"
}

run() { if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ $*"; else "$@"; fi; }

# cto AG5: the shared copies (animGraph.ts, the Fang art, ...) must be byte-identical before a frontend that holds one
# ships: test_shared_art.sh (no Docker, < 2 s) runs before the lock for matchmaker-frontend / arcade-frontend / arcade-backend; a FAIL
# stops the deploy (a drifted copy never ships).
shared_art_gate() {
  local s log
  for s in "$@"; do
    case "$s" in
      matchmaker-frontend|arcade-frontend|arcade-backend)  # the backend: Fang's map, samples and light fixture are made from it
        echo "== shared copies (scripts/tests/test_shared_art.sh)"
        log=$(mktemp)
        "${SHARED_ART_TEST:-scripts/tests/test_shared_art.sh}" > "$log" 2>&1 && { rm -f "$log"; return 0; }
        grep '^FAIL' "$log" >&2; rm -f "$log"
        echo "shared copies differ: deploy stopped (edit the original, copy it, re-run scripts/tests/test_shared_art.sh)" >&2
        return 1 ;;
    esac
  done
}

# Sounds page (docs/tech/sounds-page.md C1-C3): the launcher's sound catalogue (sounds.json) must match every game's
# sfx files, hashes and per-file credits before a frontend that ships sounds deploys: test_sounds_catalog.mjs (node, no
# Docker, < 2 s) runs before the lock for the four frontends; a FAIL stops the deploy and lists every mismatch.
sounds_catalog_gate() {
  local s log
  for s in "$@"; do
    case "$s" in
      matchmaker-frontend|arcade-frontend|tower-defense-frontend|holdem-frontend)
        echo "== sound catalogue (scripts/tests/test_sounds_catalog.mjs)"
        log=$(mktemp)
        ${SOUNDS_CATALOG_TEST:-node scripts/tests/test_sounds_catalog.mjs} > "$log" 2>&1 && { rm -f "$log"; return 0; }
        grep '^FAIL' "$log" >&2; rm -f "$log"
        echo "sound catalogue out of date: deploy stopped (fix matchmaker-frontend/src/pages/sounds.json or CREDITS.txt, put missing Epidemic files in private-sfx/<host>/, re-run node scripts/tests/test_sounds_catalog.mjs)" >&2
        return 1 ;;
    esac
  done
}

# Epidemic Sound files (docs/art/README.md "Epidemic files: private-sfx"): never in git, so a deploy of a frontend
# that ships sounds copies <src>/<host>/*.mp3 into this tree's <host frontend>/public/sfx before the catalogue gate
# (which then checks them: a catalogued Epidemic sound that is missing stops the deploy). The copies are hidden from
# git status (an exclude file for this process's git) so the image tag stays the plain SHA, not "-dirty".
# No private files (or another service): nothing changes. Only the host folders are copied: private-sfx/_staging/
# (work in progress, not registered on origin/main) never is.
private_sfx_dir() { case "$1" in arcade) echo arcade-frontend ;; towerdefense) echo tower-defense-frontend ;; holdem) echo holdem-frontend ;; *) return 1 ;; esac; }
private_sfx_copy() { # src service...: run in the deploy tree
  local src=$1 s want=0 host dir f n=0 excl; shift
  for s in "$@"; do case "$s" in matchmaker-frontend|arcade-frontend|tower-defense-frontend|holdem-frontend) want=1 ;; esac; done
  (( want )) && [[ -d "$src" ]] || return 0
  excl="$(git rev-parse --absolute-git-dir)/private-sfx.exclude"
  for host in arcade towerdefense holdem; do
    dir=$(private_sfx_dir "$host")
    for f in "$src/$host"/*.mp3; do
      [[ -f "$f" ]] || continue
      cp "$f" "$dir/public/sfx/" || return 1
      echo "/$dir/public/sfx/${f##*/}" >> "$excl"; n=$((n + 1))
    done
  done
  (( n )) || return 0
  local i=${GIT_CONFIG_COUNT:-0}
  export "GIT_CONFIG_KEY_$i=core.excludesFile" "GIT_CONFIG_VALUE_$i=$excl" GIT_CONFIG_COUNT=$((i + 1))
  echo "== private sfx: copied $n Epidemic file(s) from $src (never committed)"
}

# ------------------------------------------------------------------------------------- release-based services
release_template() { echo "infra/k8s/$(namespace_for "$1")/$1.release.yaml"; }  # relative to the deploy tree
release_file() { echo "infra/k8s/$(namespace_for "$1")/$1-releases.yaml"; }
releases_enabled() { [[ -f "$(release_template "$1")" ]]; }

on_demand() { [[ -f "infra/k8s/$(namespace_for "$1")/$1.title.yaml" ]]; }  # no Deployment: a server per match (docs/game-servers.md)

wait_published() { # service: until new matches use the version just applied (infra/k8s/fleet/starter.py publishes it)
  local ns want got i
  ns=$(namespace_for "$1")
  for (( i = 0; i < ${PUBLISH_TRIES:-100}; i++ )); do
    # image,the image new matches use,the image whose publishing failed (the CI job's ssh takes no |)
    got=$(ssh -n "$SERVER" "sudo k3s kubectl -n $ns get cronjob/$1 -o 'jsonpath={.spec.jobTemplate.spec.template.spec.containers[0].image},{.metadata.annotations.nexin\\.io/ready-image},{.metadata.annotations.nexin\\.io/failed-image}'") || got=
    want=${got%%,*}; got=${got#*,}
    if [[ -n "$want" && "${got%%,*}" == "$want" ]]; then
      echo "$1: new matches use $want; running ones finish on the version they started with"
      # the always-running servers this game had before it started on demand: they stop after their games
      ssh -n "$SERVER" "sudo k3s kubectl -n $ns delete deploy/$1 svc/$1 --ignore-not-found --wait=false"
      return
    fi
    if [[ -n "$want" && "${got#*,}" == "$want" ]]; then break; fi
    sleep "${PUBLISH_POLL:-3}"
  done
  echo "$1: its new version was not published; new matches stay on the version before (kubectl -n $ns get jobs; kubectl -n fleet logs deploy/starter)" >&2
  return 1
}

live_releases() { # rendered-file -> its release tags, newest first
  [[ -f "$1" ]] || return 0
  awk '$1 == "#@begin" { print $2 }' "$1"
}

current_name() { # kustomization service -> its newName (the image without tag)
  awk -v svc="$2" '$0 == "  - name: " svc { hit = 1 }
    hit && $1 == "newName:" { print $2; exit }' "$1"
}

template_section() { # template section [tag]: the lines of `#@<section>` up to the next `#@` marker
  awk -v sec="#@$2" -v tag="${3:-}" '
    /^#@/ { on = ($1 == sec); next }
    on { gsub(/__TAG__/, tag); print }' "$1"
}

serving_release() { # rendered-file -> the release the shared Service/ConfigMap name (empty if none)
  [[ -f "$1" ]] || return 0
  awk '$1 == "#@shared" { print $2; exit }' "$1"
}

render_releases() { # template image old-rendered-file serving tag... -> the rendered file on stdout (tags newest first)
  # serving: the release the shared Service and drain ConfigMap name. It becomes the newest only after the new
  # release is Ready (switch_releases), so /api and plain /ws never point at a pod that isn't up yet (CTO A1).
  local tmpl=$1 image=$2 old=$3 serving=$4 t; shift 4
  echo "# Generated by scripts/deploy.sh from $(basename "$tmpl"): the live releases, newest first. Don't edit."
  echo "# A release's block is frozen when it is deployed: re-rendering would restart a draining release's pod."
  for t in "$@"; do
    echo "#@begin $t"
    if [[ -f "$old" ]] && grep -qx "#@begin $t" "$old"; then
      awk -v t="$t" '$0 == "#@begin " t { on = 1; next } $0 == "#@end " t { on = 0 } on' "$old"
    else
      template_section "$tmpl" release "$t" | sed "s|__IMAGE__|$image|g"
    fi
    echo "#@end $t"
  done
  echo "#@shared $serving"
  awk -v newest="$serving" '
    /^#@/ { on = ($1 == "#@shared") } on && !/^#@/ { gsub(/__NEWEST__/, newest); print }' "$tmpl"
  for t in "$@"; do template_section "$tmpl" path "$t"; done
}

release_status() { # namespace service tag -> the release's status JSON (nexin_game.write_status); fails if unknown
  [[ "${DRY_RUN:-0}" != 1 ]] || return 1
  # -n: never read stdin. Called inside main's `while read ... < $DEPLOY_TAGS` loop, ssh ate the remaining services
  # (2026-12-11: arcade-frontend and matchmaker-frontend were built and pushed but never pinned or rolled out).
  ssh -n "$SERVER" "sudo k3s kubectl -n $1 exec deploy/$2-$3 -- cat $STATUS_FILE" 2> /dev/null
}

session_count() { # status JSON on stdin -> number of live sessions, or "?" if it can't be read
  local n; n=$(jq -r '.sessions | length' 2> /dev/null) && [[ "$n" =~ ^[0-9]+$ ]] && echo "$n" || echo "?"
}

describe_sessions() { # status JSON on stdin -> one line per live session (control characters in names stripped: A5)
  jq -r 'def c: tostring | gsub("[\u0000-\u001f\u007f-\u009f]"; "") | .[0:60];
    .sessions[] | "  \(.game | c) \(.session_id | c | .[0:8]) \(.state | c): \([.players[]? | c] | join(", "))"' 2> /dev/null
}

release_ready() { # namespace service tag -> ready pods of that release; fails if unknown (ssh failed, no such release)
  [[ "${DRY_RUN:-0}" != 1 ]] || return 1
  local out
  out=$(ssh -n "$SERVER" "sudo k3s kubectl -n $1 get deploy/$2-$3 -o jsonpath={.status.readyReplicas}" 2> /dev/null) || return 1
  [[ -z "$out" ]] && out=0
  [[ "$out" =~ ^[0-9]+$ ]] && echo "$out"
}

plan_releases() { # namespace service new previous...: prints "keep <tag>" (newest first) and "drop <tag> <why>"
  # Drained (no live sessions) releases are dropped, except the one that was newest until now: matchmaker and
  # players learn about the new release within a minute, so it drains for at least one deploy. Then the cap: stop an
  # empty release first, else the oldest. A release whose status can't be read is dropped if it has no ready pod
  # (crash-looping: its matches are already gone; CTO A2), else it counts as busy (stopped only by the cap).
  local ns=$1 svc=$2 new=$3 prev=${4:-} t i n victim keep=() counts=(); shift 3
  keep=("$new"); counts=(0)
  for t in "$@"; do
    [[ "$t" == "$new" ]] && continue
    n=$(release_status "$ns" "$svc" "$t" | session_count)
    if [[ "$n" == 0 && "$t" != "$prev" ]]; then echo "drop $t drained"; continue; fi
    if [[ "$n" == "?" && "$(release_ready "$ns" "$svc" "$t")" == 0 ]]; then echo "drop $t not-ready"; continue; fi
    keep+=("$t"); counts+=("$n")
  done
  while (( ${#keep[@]} > RELEASE_CAP )); do
    victim=$(( ${#keep[@]} - 1 ))
    for (( i = ${#keep[@]} - 1; i >= 1; i-- )); do [[ "${counts[$i]}" == 0 ]] && { victim=$i; break; }; done
    echo "drop ${keep[$victim]} cap:${counts[$victim]}"
    keep=("${keep[@]:0:$victim}" "${keep[@]:$((victim + 1))}"); counts=("${counts[@]:0:$victim}" "${counts[@]:$((victim + 1))}")
  done
  for t in "${keep[@]}"; do echo "keep $t"; done
}

update_releases() { # service tag: add the release, plan which stay, render; prints the files it changed
  local svc=$1 tag=$2 ns tmpl out kust image legacy cfg line serving tags=() prev=()
  ns=$(namespace_for "$svc"); tmpl=$(release_template "$svc"); out=$(release_file "$svc")
  kust="infra/k8s/$ns/kustomization.yaml"
  image=$(current_name "$kust" "$svc"); [[ -n "$image" ]] || { echo "$kust has no newName for $svc" >&2; return 1; }
  while read -r line; do [[ -n "$line" ]] && prev+=("$line"); done < <(live_releases "$out")
  if (( ${#prev[@]} )) && [[ "${prev[0]}" == "$tag" ]]; then  # redeploy of the newest release: nothing changes
    echo "releases $svc: $tag is already the newest" >&2
  else
    while read -r line; do
      case "$line" in
        keep\ *) tags+=("${line#keep }") ;;
        drop\ *\ drained) echo "releases $svc: ${line#drop } (removed)" >&2 ;;
        drop\ *\ not-ready) echo "releases $svc: ${line#drop } (no ready pod: removed)" >&2 ;;
        drop\ *) set -- $line
          echo "releases $svc: stopping $2, over the cap of $RELEASE_CAP live releases (${3#cap:} sessions; listed when it stops)" >&2 ;;
      esac
    done < <(plan_releases "$ns" "$svc" "$tag" ${prev[@]+"${prev[@]}"})
    serving=$(serving_release "$out")  # keeps serving until the new release is Ready (switch_releases)
    [[ " ${tags[*]} " == *" $serving "* ]] || serving=${tags[0]}
    render_releases "$tmpl" "$image" "$out" "$serving" "${tags[@]}" > "$out.new" && mv "$out.new" "$out" || return 1
    echo "releases $svc: live ${tags[*]} (newest first)" >&2
  fi
  # First release-based deploy: the rendered file replaces the old single Deployment in the kustomization.
  if ! grep -qx "  - $(basename "$out")" "$kust"; then
    legacy=$(awk '$1 == "#@legacy" { print $2; exit }' "$tmpl")
    if [[ -n "$legacy" ]] && grep -qx "  - $legacy" "$kust"; then
      sed -i.bak "s|^  - $legacy\$|  - $(basename "$out")|" "$kust" && rm -f "$kust.bak" || return 1
    else
      awk -v f="$(basename "$out")" '{ print } $0 == "resources:" { print "  - " f }' "$kust" > "$kust.new" && mv "$kust.new" "$kust" || return 1
    fi
  fi
  # The old Deployment's generated config is unused once the releases replace it (CTO A4; idempotent).
  cfg=$(legacy_config "$svc")
  if [[ -n "$cfg" ]] && grep -qx "  - name: $cfg" "$kust"; then remove_generator "$kust" "$cfg" || return 1; fi
  echo "$out"
}

legacy_config() { awk '$1 == "#@legacy-config" { print $2; exit }' "$(release_template "$1")"; }  # service -> name

remove_generator() { # kustomization name: drop that configMapGenerator entry (and the key if it was the last)
  awk -v name="$2" '
    /^[^ ]/ { held = ""; skip = 0; gen = ($0 == "configMapGenerator:"); if (gen) { held = $0; next } }
    gen && /^  - / { skip = ($0 == "  - name: " name); if (!skip && held != "") { print held; held = "" } }
    !skip { print }' "$1" > "$1.new" && mv "$1.new" "$1"
}

switch_render() { # service: re-render so the newest release serves; prints it, or nothing if it already does
  local svc=$1 out tags=() line
  out=$(release_file "$svc")
  while read -r line; do [[ -n "$line" ]] && tags+=("$line"); done < <(live_releases "$out")
  (( ${#tags[@]} )) && [[ "$(serving_release "$out")" != "${tags[0]}" ]] || return 0
  render_releases "$(release_template "$svc")" "" "$out" "${tags[0]}" "${tags[@]}" > "$out.new" && mv "$out.new" "$out" \
    && echo "${tags[0]}"
}

switch_releases() { # service: point the shared Service + drain ConfigMap at the newest release (after its rollout)
  local svc=$1 ns out newest
  ns=$(namespace_for "$svc"); out=$(release_file "$svc")
  newest=$(switch_render "$svc") || return 1
  [[ -n "$newest" ]] || return 0
  git add -- "$out" && git commit -q -m "Switch $svc to $newest (rollout passed) [skip ci]" -- "$out" || return 1
  push_main || return 1
  git fetch -q origin main && git merge -q --ff-only origin/main || return 1
  # Apply just the shared objects now (the next apply.sh applies the same from git).
  if sed -n '/^#@shared/,$p' "$out" | ssh "$SERVER" "sudo k3s kubectl -n $ns apply -f -"; then
    echo "switched $svc to $newest"
  else  # the previous release keeps serving (it is still live); the next deploy or apply.sh applies the switch
    echo "switch of $svc to $newest committed but not applied: run infra/k8s/apply.sh $ns" >&2
  fi
}

deploy_name() { # service -> the Deployment a rollout waits for (the newest release of a release-based service)
  local t
  # no `| head -1`: under pipefail, awk killed by SIGPIPE fails the pipe (busybox awk in CI), giving the bare name
  if releases_enabled "$1" && t=$(live_releases "$(release_file "$1")") && t=${t%%$'\n'*} && [[ -n "$t" ]]; then
    echo "$1-$t"
  else
    echo "$1"
  fi
}

gc_releases() { # service: delete the service's Deployments/Services that are no longer listed, logging their sessions
  local svc=$1 ns name tag keep st n cfg c
  ns=$(namespace_for "$svc")
  keep=" $(live_releases "$(release_file "$svc")" | sed "s|^|$svc-|" | tr '\n' ' ') "
  for name in $(ssh -n "$SERVER" "sudo k3s kubectl -n $ns get deploy -l app=$svc -o name" | sed 's|^.*/||'); do
    [[ "$keep" == *" $name "* ]] && continue
    tag=${name#"$svc"}; tag=${tag#-}
    if st=$(release_status "$ns" "$svc" "$tag") && n=$(session_count <<< "$st") && [[ "$n" != "?" ]]; then
      echo "stopping $name: ends $n session(s)"; describe_sessions <<< "$st"
    else
      echo "stopping $name: its sessions are unknown (no status file: a pre-release build or not running)"
    fi
    if [[ "$name" == "$svc" ]]; then  # the old single Deployment; its Service name now points at the newest release
      ssh -n "$SERVER" "sudo k3s kubectl -n $ns delete deploy/$name --ignore-not-found"
    else
      ssh -n "$SERVER" "sudo k3s kubectl -n $ns delete deploy/$name svc/$name --ignore-not-found"
    fi
  done
  # The old Deployment's generated ConfigMaps (name-hash suffix), once neither the tree nor a pod uses them (A4).
  cfg=$(legacy_config "$svc")
  if [[ -n "$cfg" ]] && ! grep -qx "  - name: $cfg" "infra/k8s/$ns/kustomization.yaml" \
      && ! ssh -n "$SERVER" "sudo k3s kubectl -n $ns get deploy/$svc -o name" > /dev/null 2>&1; then
    for c in $(ssh -n "$SERVER" "sudo k3s kubectl -n $ns get cm -o name" | sed 's|^.*/||' | grep -E "^$cfg-[a-z0-9]{10}\$"); do
      echo "removing unused ConfigMap $c"
      ssh -n "$SERVER" "sudo k3s kubectl -n $ns delete cm/$c --ignore-not-found"
    done
  fi
}

git_common_dir() { (cd "$1" && cd "$(git rev-parse --git-common-dir)" && pwd -P); }  # shared by all worktrees
main_checkout() { dirname "$(git_common_dir "$1")"; }

check_source() { # refuse if this checkout has commits that aren't on origin/main: they would silently not ship
  local ahead
  git -C "$ROOT" fetch -q origin main
  # --cherry-pick: a commit already pushed as a cherry-pick (same patch, other SHA) is on origin/main
  ahead=$(git -C "$ROOT" rev-list --count --cherry-pick --right-only origin/main...HEAD)
  (( ahead == 0 )) || { echo "$ahead commit(s) here are not on origin/main: push them first (deploys ship origin/main)" >&2; return 1; }
  git -C "$ROOT" diff --quiet HEAD -- || echo "note: uncommitted changes here are not deployed (deploys ship origin/main)" >&2
}

path_age() { perl -e 'my $m = (stat $ARGV[0])[9]; print defined $m ? time - $m : 1e9' "$1"; }

pid_alive() { # kill -0 fails with EPERM in some sandboxes even for a live process; ps needs no signal permission
  kill -0 "$1" 2> /dev/null || ps -p "$1" > /dev/null 2>&1
}

lock_stale() { # 0 if the lock's process is gone, or its holder stopped making progress (no heartbeat for LOCK_TTL)
  local pid started beat ttl=$LOCK_TTL
  pid=$(cat "$LOCK_DIR/pid" 2> /dev/null || true); started=$(cat "$LOCK_DIR/started" 2> /dev/null || true)
  if [[ -z "$pid" || -z "$started" ]]; then (( $(path_age "$LOCK_DIR") >= 60 )); return; fi  # half-written: being taken now
  pid_alive "$pid" || return 0
  if [[ -f "$LOCK_DIR/heartbeat" ]]; then beat=$(path_age "$LOCK_DIR/heartbeat")
  else beat=$(( $(date +%s) - started )); [[ -f "$LOCK_DIR/token" ]] || ttl=$OLD_LOCK_TTL; fi  # an older deploy.sh: no heartbeat
  (( beat >= ttl ))
}

lock_info() { # who holds the lock, for messages: "deploy x (pid, user@host, since ...), held 3m05s, now: <step>"
  local info started step held
  info=$(cat "$LOCK_DIR/info" 2> /dev/null || echo "?"); started=$(cat "$LOCK_DIR/started" 2> /dev/null || true)
  step=$(cat "$LOCK_DIR/step" 2> /dev/null || true)
  if [[ "$started" =~ ^[0-9]+$ ]]; then held=$(( $(date +%s) - started )); info="$info, held $((held / 60))m$(printf %02d $((held % 60)))s"; fi
  echo "$info${step:+, now: $step}"
}

acquire_lock() { # description...
  local waited=0 info took_from=""
  until mkdir "$LOCK_DIR" 2> /dev/null; do
    info=$(lock_info)
    if lock_stale; then
      echo "deploy lock is stale ($info): taking it over" >&2
      took_from=$(cat "$LOCK_DIR/token" 2> /dev/null || true)
      mv "$LOCK_DIR" "$LOCK_DIR.stale.$$" 2> /dev/null && rm -rf "$LOCK_DIR.stale.$$"  # mv: only one waiter wins
      continue
    fi
    (( waited < LOCK_WAIT )) || { echo "another deploy holds the lock ($info); gave up after ${LOCK_WAIT}s" >&2; return 1; }
    if (( waited % 60 < LOCK_POLL )); then echo "waiting for the deploy lock (waited ${waited}s of ${LOCK_WAIT}s): $info" >&2; fi
    sleep "$LOCK_POLL"; waited=$((waited + LOCK_POLL))
  done
  LOCK_TOKEN="$$.$(date +%s).$RANDOM$RANDOM"
  echo "$LOCK_TOKEN" > "$LOCK_DIR/token"; : > "$LOCK_DIR/heartbeat"
  echo "$$" > "$LOCK_DIR/pid"; date +%s > "$LOCK_DIR/started"
  echo "$* (pid $$, $(whoami)@$(hostname -s), since $(date '+%F %T'))" > "$LOCK_DIR/info"
  # so the holder we took it from can say who has it, even after we released it
  [[ -z "$took_from" ]] || echo "$took_from $(cat "$LOCK_DIR/info")" >> "$LOCK_DIR.takeovers"
  LOCK_HELD=1; LOCK_T0=$(date +%s)
}

lock_check() { # step: before every lock-protected step. Still ours? Refresh the heartbeat, else stop: a later deploy
  # took the lock over (ours went stale), so anything we did now could undo its work (owner: "the lock holder will
  # need to know they no longer have it").
  [[ "$LOCK_HELD" == 1 ]] || return 0  # DEPLOY_LIB_ONLY unit tests
  if [[ "$(cat "$LOCK_DIR/token" 2> /dev/null)" != "$LOCK_TOKEN" ]]; then
    local by; by=$(sed -n "s/^$LOCK_TOKEN //p" "$LOCK_DIR.takeovers" 2> /dev/null | tail -1)
    [[ -n "$by" ]] || by=$( [[ -d "$LOCK_DIR" ]] && lock_info || echo "another deploy (lock since released)")
    echo "lost the deploy lock to $by; stopped before: $1; nothing further applied" >&2
    LOCK_HELD=0; DEPLOY_RESULT=lost-lock; exit 3
  fi
  touch "$LOCK_DIR/heartbeat"; echo "$1" > "$LOCK_DIR/step"
}

release_lock() { # only our own lock, never one a later deploy took over
  if [[ "$LOCK_HELD" == 1 && "$(cat "$LOCK_DIR/token" 2> /dev/null)" == "$LOCK_TOKEN" ]]; then
    rm -rf "$LOCK_DIR"; echo "== released the deploy lock after $(( $(date +%s) - LOCK_T0 ))s" >&2
  fi
  LOCK_HELD=0
}

# ----------------------------------------------------------------------------------------------------- timing
phase() { # name: start timing a phase (ends the previous one)
  local now; now=$(date +%s)
  [[ -z "$PHASE" ]] || PHASES+=("$PHASE=$((now - PHASE_T0))s")
  PHASE=$1; PHASE_T0=$now
}

timing_line() { # one line: when, result, sha, services, each phase, queue wait, lock held, total
  local now qwait=0 w; now=$(date +%s)
  [[ -z "$PHASE" ]] || PHASES+=("$PHASE=$((now - PHASE_T0))s"); PHASE=""
  if [[ -n "$QUEUE_WAIT_LOG" && -f "$QUEUE_WAIT_LOG" ]]; then while read -r w; do qwait=$((qwait + ${w:-0})); done < "$QUEUE_WAIT_LOG"; fi
  echo "$(date '+%F %T') $DEPLOY_RESULT ${TESTED_SHA:-?} [$DEPLOY_SERVICES] ${PHASES[*]-} queue_wait=${qwait}s" \
    "lock_held=$( [[ -n "$LOCK_T0" ]] && echo "$((LOCK_HELD_S > 0 ? LOCK_HELD_S : now - LOCK_T0))s" || echo -) total=$((now - DEPLOY_T0))s"
}

make_worktree() { # source checkout -> path of a new detached worktree at origin/main
  local wt
  git -C "$1" fetch -q origin main
  wt=$(mktemp -d "${TMPDIR:-/tmp}/nexin-deploy.XXXXXX")
  git -C "$1" worktree add -q --detach "$wt" origin/main
  echo "$wt"
}

sync_to_origin() { # move this worktree to the newest origin/main (images are built; only manifests matter now)
  git fetch -q origin main
  git checkout -q --force --detach origin/main
}

current_tag() { # kustomization service -> its newTag, unquoted
  awk -v svc="$2" '$0 == "  - name: " svc { hit = 1 }
    hit && $1 == "newTag:" { gsub(/"/, "", $2); print $2; exit }' "$1"
}

tag_is_older() { # ours theirs: 0 if theirs is a strictly newer commit (ours is its ancestor): never downgrade to ours
  [[ -n "$2" && "$1" != "$2" ]] && git merge-base --is-ancestor "$1" "$2" 2> /dev/null || return 1
}

push_main() { # push HEAD to main, rebasing over commits other sessions pushed meanwhile
  local i
  for i in 1 2 3 4 5; do
    git push -q origin HEAD:main 2> /dev/null && return 0
    git fetch -q origin main
    git rebase -q origin/main || { git rebase --abort 2> /dev/null; echo "rebase onto origin/main failed" >&2; return 1; }
  done
  echo "push to main failed 5 times" >&2; return 1
}

cleanup() { # EXIT trap: runs after main returns, so only globals (set -u)
  if [[ -n "${DEPLOY_SELF_COPY:-}" ]]; then rm -f "$DEPLOY_SELF_COPY"; fi
  if [[ -n "$DEPLOY_TAGS" ]]; then rm -f "$DEPLOY_TAGS"; fi
  if [[ -n "$ART_PREV" ]]; then rm -f "$ART_PREV"; fi
  if [[ -n "$DEPLOY_WT" ]]; then git -C "$SRC_ROOT" worktree remove --force "$DEPLOY_WT" 2> /dev/null || true; fi
  release_lock
  if [[ -n "$TIMES_LOG" ]]; then
    local line; line=$(timing_line); echo "== timing: $line" >&2; echo "$line" >> "$TIMES_LOG" 2> /dev/null || true
  fi
  if [[ -n "$QUEUE_WAIT_LOG" ]]; then rm -f "$QUEUE_WAIT_LOG"; fi
}

run_origin_copy() { # args...: if this copy of deploy.sh isn't origin/main's, exec origin/main's (once) instead
  [[ -z "${DEPLOY_SELF_COPY:-}" ]] || return 0  # already the origin/main copy
  local want
  want=$(mktemp "${TMPDIR:-/tmp}/nexin-deploy-sh.XXXXXX")
  git -C "$ROOT" show origin/main:scripts/deploy.sh > "$want" || { rm -f "$want"; echo "can't read origin/main:scripts/deploy.sh" >&2; return 1; }
  if cmp -s "$want" "$SELF"; then rm -f "$want"; return 0; fi
  echo "note: $SELF differs from origin/main's: running origin/main's copy (deploys ship origin/main)" >&2
  DEPLOY_SELF_COPY="$want" DEPLOY_SRC_ROOT="$ROOT" exec bash "$want" "$@"
}

verify_art() { scripts/verify-art.sh "$@"; }  # seam for tests

rollback_service() { # service: undo its last rollout and wait for it (a verify-art failure must not stay live)
  local ns name; ns=$(namespace_for "$1"); name=$(deploy_name "$1")
  echo "rolling back $1: kubectl -n $ns rollout undo deploy/$name" >&2
  if run ssh -n "$SERVER" "sudo k3s kubectl -n $ns rollout undo deploy/$name && sudo k3s kubectl -n $ns rollout status deploy/$name --timeout=300s"; then
    echo "ROLLED BACK $1 to its previous rollout (main still names the new tag: fix the art, then deploy again)" >&2
  else
    echo "ROLLBACK OF $1 FAILED: undo it by hand (kubectl -n $ns rollout undo deploy/$name)" >&2
  fi
}

# Step 7: the art players get is the art the image pins. entries: "service x/repo:tag" lines. Every service whose art
# check fails is rolled back (2026-12-17: a 403-for-all-art image stayed live after verify-art failed); returns 1 if
# any failed, so `stable` never moves to it.
verify_art_step() { # entry...
  local entry s failed=()
  for entry in "$@"; do
    s=${entry%% *}
    [[ -f "$s/art.lock" ]] || continue
    lock_check "verify art $s"
    # --at: the art.lock the image was built with. This tree is at the newest main, whose art.lock may already list art
    # that only the next build has (2026-12-25: an art push during a deploy rolled back two good frontends).
    if ! run verify_art --at "${entry##*:}" --since "$(awk -v s="$s" '$1 == s { print $2; exit }' "$ART_PREV")" "$s"; then failed+=("$s"); fi
  done
  (( ${#failed[@]} )) || return 0
  echo "art check failed for: ${failed[*]}" >&2
  for s in "${failed[@]}"; do lock_check "roll back $s"; rollback_service "$s"; done
  return 1
}

move_stable() { # repo tag
  local manifest media
  manifest=$(aws ecr batch-get-image --region "$REGION" --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'images[0].imageManifest' --output text)
  media=$(aws ecr batch-get-image --region "$REGION" --repository-name "$1" --image-ids "imageTag=$2" \
    --query 'images[0].imageManifestMediaType' --output text)
  [[ -n "$manifest" && "$manifest" != None ]] || { echo "no image $1:$2" >&2; return 1; }
  if ! out=$(aws ecr put-image --region "$REGION" --repository-name "$1" --image-tag stable \
      --image-manifest "$manifest" --image-manifest-media-type "$media" 2>&1); then
    [[ "$out" == *ImageAlreadyExistsException* ]] || { echo "$out" >&2; return 1; }  # already stable
  fi
  echo "stable -> $1:$2"
}

# Steps 4-8, shared by main (on the Mac, inside the deploy lock) and ci_main (the in-cluster CircleCI job). Needs
# ROOT = the deploy tree (cwd), built = the tested SHA, DEPLOY_TAGS = "service registry/repo:tag" lines.
ship() { # service...
  local s ns line repo tag cur files=() rel entry entries=() skipped=() missing=()
  phase pin_push
  lock_check "pin $*"
  # The build took minutes: other deploys may have pushed tags meanwhile. Pin on top of the newest origin/main.
  sync_to_origin
  if [[ "$(git rev-parse --short=12 HEAD)" != "$built" ]]; then
    echo "== origin/main moved since the tested commit $built: deploying the tested build $built (not re-testing)"
  fi
  echo "== pinning on origin/main $(git rev-parse --short=12 HEAD)"
  local pinned; pinned=$(mktemp); ART_PREV=$(mktemp)  # service -> the tag it replaces (verify-art --since)
  # Read the whole list before the loop: nothing run inside it (ssh, update_releases) can eat the remaining services.
  while IFS= read -r entry; do [[ -n "$entry" ]] && entries+=("$entry"); done < "$DEPLOY_TAGS"
  for entry in ${entries[@]+"${entries[@]}"}; do
    s=${entry%% *}; line=${entry#* }
    tag=${line##*:}
    [[ "$tag" != *dirty* ]] || { echo "$s built from a dirty tree ($tag): refusing" >&2; rm -f "$pinned"; exit 1; }
    ns=$(namespace_for "$s")
    cur=$(current_tag "infra/k8s/$ns/kustomization.yaml" "$s")
    if tag_is_older "$tag" "$cur"; then
      echo "skip $s: origin/main already pins a newer build ($cur, ours $tag)" >&2; skipped+=("$s"); continue
    fi
    run pin_tag "infra/k8s/$ns/kustomization.yaml" "$s" "$tag"
    echo "$s $cur" >> "$ART_PREV"
    files+=("infra/k8s/$ns/kustomization.yaml"); echo "$s $line" >> "$pinned"
    if releases_enabled "$s"; then
      if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ update_releases $s $tag"
      else rel=$(update_releases "$s" "$tag") || { echo "release update for $s failed" >&2; exit 1; }; files+=("$rel"); fi
    fi
  done
  # Every service asked for is pinned or was skipped on purpose; anything else is a bug here: stop before pushing.
  for s in "$@"; do
    grep -q "^$s " "$pinned" || [[ " ${skipped[*]-} " == *" $s "* ]] || missing+=("$s")
  done
  if (( ${#missing[@]} )); then
    echo "neither pinned nor skipped: ${missing[*]} (deploy.sh bug): stopping, nothing pushed or applied" >&2
    rm -f "$pinned"; exit 1
  fi
  mv "$pinned" "$DEPLOY_TAGS"
  if (( ${#files[@]} )) && ! git diff --quiet -- "${files[@]}"; then
    run git add -- "${files[@]}"
    run git commit -q -m "Deploy $* $built [skip ci]"
  fi
  lock_check "push the Deploy commit"
  run push_main
  # Apply the tree that is on GitHub (fast-forward if a commit landed since the push), never an older snapshot.
  if [[ "${DRY_RUN:-0}" != 1 ]]; then git fetch -q origin main && git merge -q --ff-only origin/main; fi
  phase apply
  lock_check "apply"
  run infra/k8s/apply.sh
  phase rollout
  for s in "$@"; do
    lock_check "rollout $s"
    if on_demand "$s"; then run wait_published "$s"; continue; fi
    run ssh "$SERVER" "sudo k3s kubectl -n $(namespace_for "$s") rollout status deploy/$(deploy_name "$s") --timeout=300s"
  done
  phase finish
  for s in "$@"; do  # only after the new release is up: switch /api + plain /ws to it, then remove what's unlisted
    if releases_enabled "$s"; then
      lock_check "switch $s"; run switch_releases "$s"; lock_check "gc $s"; run gc_releases "$s"
    fi
  done
  entries=()
  while IFS= read -r entry; do [[ -n "$entry" ]] && entries+=("$entry"); done < "$DEPLOY_TAGS"
  verify_art_step ${entries[@]+"${entries[@]}"} || exit 1  # step 7; a failure rolled its service back
  for entry in ${entries[@]+"${entries[@]}"}; do
    line=${entry#* }; repo=${line#*/}; repo=${repo%:*}; tag=${line##*:}
    lock_check "stable $repo"; run move_stable "$repo" "$tag"
  done
}

main() {
  (( $# )) || { echo "usage: $0 <service>..." >&2; exit 2; }
  local s ns line repo tag cur built files=() main_co rel entry entries=() skipped=() missing=()
  for s in "$@"; do namespace_for "$s" > /dev/null; done
  SRC_ROOT=$ROOT
  check_source
  run_origin_copy "$@"
  main_co=$(main_checkout "$SRC_ROOT")
  LOCK_DIR="$(git_common_dir "$SRC_ROOT")/deploy.lock"
  TIMES_LOG="${DEPLOY_TIMES_LOG:-$(git_common_dir "$SRC_ROOT")/deploy-times.log}"; DEPLOY_SERVICES="$*"
  QUEUE_WAIT_LOG=$(mktemp); export NEXIN_QUEUE_WAIT_LOG="$QUEUE_WAIT_LOG"
  trap cleanup EXIT
  # 1. Outside the lock: worktree at origin/main, tests, build + push (all Docker work; it may wait in the queue).
  phase setup
  DEPLOY_WT=$(make_worktree "$SRC_ROOT"); ROOT=$DEPLOY_WT
  export SECRETS_DIR="${SECRETS_DIR:-$main_co/infra/secrets}" TF_DIR="${TF_DIR:-$main_co/infra/terraform/proxy}"
  cd "$ROOT"
  TESTED_SHA=$(git rev-parse --short=12 HEAD)
  echo "== deploying origin/main $TESTED_SHA from a clean worktree ($ROOT)"
  shared_art_gate "$@" || exit 1
  export NEXIN_PRIVATE_SFX="${NEXIN_PRIVATE_SFX:-$main_co/private-sfx}"  # the main checkout's (like SECRETS_DIR)
  private_sfx_copy "$NEXIN_PRIVATE_SFX" "$@" || { echo "copying the private sfx failed: deploy stopped" >&2; exit 1; }
  sounds_catalog_gate "$@" || exit 1
  if [[ "${SKIP_TESTS:-0}" != 1 ]]; then
    phase tests
    for s in "$@"; do echo "== test $s"; run $(tests_for "$s"); done
  fi
  built=$TESTED_SHA
  DEPLOY_TAGS=$(mktemp)
  phase build_push
  # One short priority-lane queue job per service: it goes ahead of waiting tests (never preempts the running job).
  for s in "$@"; do NEXIN_QUEUE_PRIORITY=1 TAGS_FILE="$DEPLOY_TAGS" run scripts/build-push.sh "$s"; done
  [[ "${DRY_RUN:-0}" == 1 ]] && for s in "$@"; do
    echo "$s x/$(BUILD_PUSH_LIB_ONLY=1 . scripts/build-push.sh; repo_for "$s"):$built" >> "$DEPLOY_TAGS"
  done
  # 2. The lock: only git + kubectl from here (target ~5 min). Nothing here waits in the Docker queue.
  phase lock_wait
  if [[ -n "${NEXIN_QUEUE_HELD:-}" ]]; then  # inside a queue slot: waiting here would block the lock holder's Docker steps
    LOCK_WAIT=0 acquire_lock "deploy $*" 2> /dev/null || {
      echo "another deploy holds the deploy lock and this deploy runs inside a scripts/queue.sh slot: not waiting (the" \
        "lock holder's Docker steps would queue behind this slot: deadlock). Run scripts/deploy.sh directly." >&2; exit 1; }
  else
    acquire_lock "deploy $*"
  fi
  echo "== took the deploy lock after $(( $(date +%s) - PHASE_T0 ))s"
  ship "$@"
  LOCK_HELD_S=$(( $(date +%s) - LOCK_T0 )); release_lock  # the lock is done; the EXIT trap only logs the timing
  DEPLOY_RESULT=ok
  echo "deployed: $* ($built), pushed to GitHub"
  mark_deployed "$(git rev-parse "$built")"
}

# The CircleCI deploy job (scripts/ci/deploy.sh, a pod in the cluster): the images were built and tested by the build
# jobs of the same pipeline, tagged with this commit's SHA. Steps 4-8 only; no lock (the runner takes one deploy at a
# time). No services: apply origin/main as it is (an infra/k8s-only change).
# The last commit CircleCI deployed in full: scripts/ci/plan.sh diffs from it, so services a failed pipeline didn't
# ship go out with the next push. Only moves forward (an older pipeline's deploy finishing late leaves it alone).
DEPLOYED_TAG=ci-deployed
mark_deployed() { # full sha
  local cur
  git fetch -q origin "+refs/tags/$DEPLOYED_TAG:refs/tags/$DEPLOYED_TAG" 2> /dev/null || true
  cur=$(git rev-parse -q --verify "refs/tags/$DEPLOYED_TAG^{commit}" || true)
  if [[ -n "$cur" ]] && ! git merge-base --is-ancestor "$cur" "$1"; then echo "$DEPLOYED_TAG stays at ${cur:0:12} (newer)"; return 0; fi
  git push -q -f origin "$1:refs/tags/$DEPLOYED_TAG" && echo "$DEPLOYED_TAG -> ${1:0:12}"
}

ci_main() { # service...
  local s built reg full
  for s in "$@"; do namespace_for "$s" > /dev/null; done
  cd "$ROOT"; DEPLOY_SERVICES="$*"; TIMES_LOG=/dev/null; trap cleanup EXIT
  TESTED_SHA=$(git rev-parse --short=12 HEAD); built=$TESTED_SHA; full=$(git rev-parse HEAD)
  if (( $# == 0 )); then
    sync_to_origin; phase apply; run infra/k8s/apply.sh; DEPLOY_RESULT=ok
    echo "applied origin/main $(git rev-parse --short=12 HEAD)"; mark_deployed "$full"; return 0
  fi
  echo "== deploying $* built from $built"
  DEPLOY_TAGS=$(mktemp)
  for s in "$@"; do
    reg=$(BUILD_PUSH_LIB_ONLY=1 . scripts/build-push.sh && echo "$REGISTRY/$(repo_for "$s")") || exit 1
    echo "$s $reg:$built" >> "$DEPLOY_TAGS"
  done
  phase pin_push
  ship "$@"
  DEPLOY_RESULT=ok
  echo "deployed: $* ($built), pushed to GitHub"
  mark_deployed "$full"
}

# Deploys run in CircleCI on every push to main (docs/deploys.md, owner 2026-12-19). From the Mac only as break-glass.
if [[ "${DEPLOY_LIB_ONLY:-0}" != 1 ]]; then
  if [[ "${DEPLOY_CI:-0}" == 1 ]]; then ci_main "$@"
  elif [[ "${DEPLOY_LOCAL:-0}" == 1 ]]; then main "$@"  # break-glass: CircleCI or the runner is down
  else
    echo "deploys run in CircleCI: merge finished work to main and push; the pipeline builds, tests and deploys the" \
      "services that changed (docs/deploys.md). Break-glass only: DEPLOY_LOCAL=1 $0 <service>..." >&2
    exit 2
  fi
fi

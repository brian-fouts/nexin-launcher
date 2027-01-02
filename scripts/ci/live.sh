#!/usr/bin/env bash
# Is a commit live? A green pipeline doesn't say so: CircleCI has no "skipped" result for a job that skips itself, so a
# build that a newer push replaced shows as success. This reads what is deployed instead: the image tags main pins and,
# where kubectl works, whether the cluster runs them. It uses git only, so waiting costs no GitHub or CircleCI API calls.
# Usage: scripts/ci/live.sh [--wait <minutes>] [commit]    (default: the newest origin/main)
# Prints one line per service that isn't live yet, or that all are. Exit 0: every service has the commit's changes;
# 1: not yet; 2: usage or unknown commit. LIVE_POLL: seconds between looks (default 20). LIVE_NO_FETCH=1: tests.
set -uo pipefail
wait_min=0
while [[ "${1:-}" == --* ]]; do
  case "$1" in
    --wait) [[ "${2:-}" =~ ^[0-9]+$ ]] || { echo "--wait needs minutes" >&2; exit 2; }; wait_min=$2; shift 2 ;;
    *) echo "usage: $0 [--wait <minutes>] [commit]" >&2; exit 2 ;;
  esac
done
want=${1:-origin/main}
PLAN_LIB_ONLY=1 . "$(dirname "${BASH_SOURCE[0]}")/plan.sh" || exit 2
set +e
fetch() { [[ -n "${LIVE_NO_FETCH:-}" ]] || git fetch -q origin main 2> /dev/null; }
fetch
commit=$(git rev-parse -q --verify "$want^{commit}") || { echo "unknown commit: $want" >&2; exit 2; }

running() { # "<image> <1 if its rollout is done>" for every Deployment; fails when the cluster can't be read
  command -v kubectl > /dev/null || return 1
  kubectl get deploy -A --request-timeout=10s -o jsonpath='{range .items[*]}{.spec.template.spec.containers[0].image}{" "}{.metadata.generation}{" "}{.status.observedGeneration}{" "}{.spec.replicas}{" "}{.status.updatedReplicas}{" "}{.status.availableReplicas}{"|"}{.spec.template.spec.volumes[*].image.reference}{"\n"}{end}' 2> /dev/null |
    awk -F'|' 'NF { n = split($1, a, " "); ok = (n == 6 && a[2] == a[3] && a[5] >= a[4] && a[6] >= a[4]) ? 1 : 0; print a[1], ok
      m = split($2, v, " "); for (i = 1; i <= m; i++) print v[i], ok }'  # after |: the games' pages, mounted in one web server
  # games that start on demand (docs/game-servers.md) have no Deployment: the version new matches use
  kubectl get cronjob -A -l nexin.io/title --request-timeout=10s -o jsonpath='{range .items[*]}{.spec.jobTemplate.spec.template.spec.containers[0].image}{" "}{.metadata.annotations.nexin\.io/ready-image}{"\n"}{end}' 2> /dev/null |
    awk 'NF { print $1, ($1 == $2) ? 1 : 0 }'
}

look() { # prints what isn't live; 0 when everything is
  local s pin tag image pods cluster=1 bad=0
  pods=$(running) && [[ -n "$pods" ]] || cluster=0
  for s in $SERVICES; do
    pin=$(pin_commit "$s" origin/main); tag=$(pinned_tag "$s" origin/main)
    if [[ -z "$pin" ]]; then echo "$s: unknown (main pins \"$tag\", not a commit on main)"; bad=1; continue; fi
    if ! has_changes_of "$s" "$pin" "$commit"; then echo "$s: NOT live (main pins $tag, without this commit's changes)"; bad=1; continue; fi
    (( cluster )) || continue
    image=$(pinned_image "$s" origin/main)
    case "$(awk -v i="$image" '$1 == i { print $2; exit }' <<< "$pods")" in
      1) ;;
      0) echo "$s: NOT live yet ($tag is rolling out)"; bad=1 ;;
      *) echo "$s: NOT live (main pins $tag, but the cluster doesn't run it: rolling out, or rolled back)"; bad=1 ;;
    esac
  done
  (( bad )) && return 1
  echo "live: every service has the changes of ${commit:0:12}$( (( cluster )) || echo ' (by the tags main pins; the cluster was not checked)')"
}

end=$(( $(date +%s) + wait_min * 60 ))
while :; do
  out=$(look); rc=$?
  (( rc == 0 || $(date +%s) >= end )) && break
  sleep "${LIVE_POLL:-20}"; fetch
done
echo "$out"
exit $rc

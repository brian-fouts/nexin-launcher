#!/usr/bin/env bash
# Can this pipeline skip building <service>? Asked when a build job starts. Exit 0 and say why when it can, 1 to build.
#   - live already: main pins an image that has every change to the service's inputs in this commit (an earlier pipeline
#     shipped them while this one waited), or a newer one.
#   - replaced: a newer push to main changes the same service's inputs; that push's pipeline builds both changes.
# Pushes that don't touch the service never cancel its build: on 2026-12-25 one docs push a minute kept arcade-frontend
# from being built at all. Nor can a service that is itself pushed all the time be starved: once its oldest change has
# waited on main for SUPERSEDE_MAX_MIN minutes (default 10) it is built, replaced or not.
# Anything unclear (no fetch, unknown commit or pin) builds. Inputs and pins: scripts/ci/plan.sh.
# Usage: scripts/ci/superseded.sh <service> [head]
set -uo pipefail
svc=${1:?service}; head=${2:-HEAD}
PLAN_LIB_ONLY=1 . "$(dirname "${BASH_SOURCE[0]}")/plan.sh" || exit 1
set +e
head=$(git rev-parse -q --verify "$head^{commit}") || exit 1
[[ -n "${SUPERSEDED_NO_FETCH:-}" ]] || git fetch -q origin main 2> /dev/null || exit 1
git merge-base --is-ancestor "$head" origin/main 2> /dev/null || exit 1

pin=$(pin_commit "$svc" origin/main)
if [[ -n "$pin" ]] && has_changes_of "$svc" "$pin" "$head"; then
  echo "SKIPPED $svc: already live, ${pin:0:12} has every change to it in ${head:0:12}"; exit 0
fi
changes "$svc" "$head" origin/main || exit 1  # no newer push touches this service: build it

now=${SUPERSEDE_NOW:-$(date +%s)} max=${SUPERSEDE_MAX_MIN:-10} oldest=""
# first-parent: when each change landed on main, not when it was written on a branch (a fast-forwarded branch still
# counts from its commits' dates: at worst one build that could have been skipped)
if [[ -n "$pin" ]] && git merge-base --is-ancestor "$pin" "$head" 2> /dev/null; then
  while read -r c t; do
    if changes "$svc" "$c^" "$c"; then oldest=$t; break; fi
  done < <(git log --first-parent --reverse --format='%H %ct' "$pin..$head")
fi
if [[ -n "$oldest" ]] && (( now - oldest >= max * 60 )); then
  echo "$svc: a newer push replaces this build, but its changes have waited $(( (now - oldest) / 60 )) min: building" >&2
  exit 1
fi
echo "SKIPPED $svc: a newer push to main ($(git rev-parse --short=12 origin/main)) changes it too; that pipeline builds both"

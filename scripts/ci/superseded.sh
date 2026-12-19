#!/usr/bin/env bash
# Is this pipeline's commit already replaced by a newer push to main? Pipelines run one at a time (serial-group), and
# each one plans from the last full deploy (tag ci-deployed), so a newer pipeline ships everything this one would.
# Exit 0 (and say why) when superseded: the job then skips. Exit 1 when this commit is the newest work on main.
# The deploy job's own "Deploy ... [skip ci]" commits don't count.
# Usage: scripts/ci/superseded.sh [head]
set -uo pipefail
head=${1:-HEAD}
[[ -n "${SUPERSEDED_NO_FETCH:-}" ]] || git fetch -q origin main 2> /dev/null || exit 1
git merge-base --is-ancestor "$head" origin/main 2> /dev/null || exit 1
newer=$(git log --format='%h %s' "$head..origin/main" | grep -v '\[skip ci\]$' | head -n 1 || true)
[[ -n "$newer" ]] || exit 1
echo "superseded by a newer push to main ($newer): its pipeline ships these changes; skipping"

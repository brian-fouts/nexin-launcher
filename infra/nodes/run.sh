#!/usr/bin/env bash
# Run a check on every node in nodes.txt and save the output to infra/nodes/.out/<check>/<name>.log
# so Claude can read the results.
# Usage: infra/nodes/run.sh <script-in-checks/> [role...]
#   e.g. infra/nodes/run.sh power worker standby     (no roles = every home node: server worker standby)
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/lib.sh"
CHECK="$DIR/checks/${1:?usage: run.sh <check> [role...]}.sh"
[[ -f "$CHECK" ]] || { echo "No such check: $CHECK"; exit 1; }
OUT="$DIR/.out/$1"; mkdir -p "$OUT"
shift
# Node list is read on fd 3 so ssh can use stdin for the check script.
while read -r name ip role wg user <&3; do
  echo "== $name ($ip, $role)"
  {
    echo "# $name $ip $(date -u +%FT%TZ)"
    ssh_node "$user" "$ip" 'bash -s' < "$CHECK" 2>&1
    echo "# exit=$?"
  } > "$OUT/$name.log"
  tail -n +2 "$OUT/$name.log" | head -20
done 3< <(if (( $# )); then nodes "$@"; else nodes server worker standby; fi)
echo "Saved to $OUT"

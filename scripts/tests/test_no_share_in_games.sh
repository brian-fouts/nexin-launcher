#!/usr/bin/env bash
# Owner rule (docs/matchmaker-spec.md §13, tech/launcher-lobby.md G1): no game has a share or invite button. Ever.
# Sharing lives in the launcher lobby only. Fails (exit 1) on any of these in a game frontend's src/ (tests excluded):
#   navigator.share, clipboard writes, "Share"/"Invite" as text or in aria-label/title, imports of a share module,
#   /join/ URLs (launcher lobby links).
# Usage: scripts/tests/test_no_share_in_games.sh [--self-test] [frontend-dir...]
#   no dirs = arcade-, game-, holdem- and tower-defense-frontend. Runs from scripts/test-frontend.sh for those.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

PATTERNS=(
  'navigator\.share'
  'clipboard\.write'
  "[\"'\`>]\s*(Share|Invite)\b"
  "(aria-label|title)[\"']?\s*[=:,]\s*\{?\s*[\"'\`][^\"'\`]*\b([Ss]hare|[Ii]nvite)"
  "(from\s+|import\s*\(\s*|import\s+)[\"'][^\"']*/share(\.[jt]sx?)?[\"']"
  '/join/'
)

scan() {  # scan <dir>...: prints offending lines, returns 1 if any
  local bad=0 d hits p
  for d in "$@"; do
    [[ -d "$d" ]] || { echo "no such dir: $d" >&2; return 2; }
    for p in "${PATTERNS[@]}"; do
      hits=$(grep -rnE --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include='*.html' \
             --exclude='*.test.ts' --exclude='*.test.tsx' -- "$p" "$d" || true)
      if [[ -n "$hits" ]]; then echo "$hits"; bad=1; fi
    done
  done
  return $bad
}

self_test() {
  local tmp fails=0 body
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' RETURN
  mkdir -p "$tmp/src"
  local -a bad=(
    'navigator.share({ url: location.href });'
    'navigator.clipboard.writeText(location.href);'
    'btn.textContent = "Share";'
    'return <button>Invite friends</button>;'
    'el.setAttribute("aria-label", "Share this game");'
    '<button title="Invite a friend" />'
    'import { shareLink } from "./share";'
    'const u = `${origin}/join/${id}`;'
  )
  for body in "${bad[@]}"; do
    printf '%s\n' "$body" > "$tmp/src/fixture.ts"
    if scan "$tmp/src" > /dev/null; then echo "self-test: not caught: $body" >&2; fails=1; fi
  done
  # Words in comments and maths stay allowed ("Share of a toast's life", "no Invite").
  printf '%s\n' '/** Share of the gallop cycle. Starting: no buttons, no Invite. */' 'const share = 0.5;' \
    'out.push(["Shatter", `explode for ${share}%`]);' > "$tmp/src/fixture.ts"
  echo 'navigator.share()' > "$tmp/src/fixture.test.ts"  # tests may mention it
  if ! scan "$tmp/src" > /dev/null; then echo "self-test: false positive on clean fixture" >&2; fails=1; fi
  return $fails
}

if [[ "${1:-}" == --self-test ]]; then
  shift
  self_test || exit 1
  echo "no-share guard self-test OK"
fi
dirs=()
if [[ $# -eq 0 ]]; then set -- arcade-frontend game-frontend holdem-frontend tower-defense-frontend; fi
for f in "$@"; do [[ "$f" = /* ]] && dirs+=("$f/src") || dirs+=("$ROOT/$f/src"); done
if ! scan "${dirs[@]}"; then
  echo "FAIL: share/invite in a game (owner rule: sharing only in the launcher lobby, spec §13)" >&2
  exit 1
fi
echo "no share/invite in games OK"

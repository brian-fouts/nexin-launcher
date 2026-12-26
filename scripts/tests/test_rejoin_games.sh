#!/usr/bin/env bash
# The arcade games a reload goes back into (arcade-frontend/src/rejoin.ts ROSTER_LOCKED) are the roster-locked games of
# arcade-backend/arcade/catalog.py: Een was missing and a reload lost your seat (2026-12-26). Runs from scripts/test-frontend.sh and
# scripts/test-backend.sh for the arcade, since each container sees only its own side. The mark of a click on "Go back to your
# game" must also be the same in the arcade's rejoin.ts and the launcher's (also run for matchmaker-frontend).
# Usage: scripts/tests/test_rejoin_games.sh [--self-test]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

compare() {  # compare <catalog.py> <rejoin.ts>
  python3 - "$1" "$2" <<'PY'
import ast, re, sys
tree, page = ast.parse(open(sys.argv[1]).read()), open(sys.argv[2]).read()
spec = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "GameSpec")
default = next(n.value.value for n in spec.body if isinstance(n, ast.AnnAssign) and n.target.id == "roster_locked")
games = {}
for n in ast.walk(tree):
    if isinstance(n, ast.Call) and getattr(n.func, "id", "") == "GameSpec":
        kw = {k.arg: k.value for k in n.keywords}
        games[ast.literal_eval(n.args[0] if n.args else kw["slug"])] = ast.literal_eval(kw["roster_locked"]) if "roster_locked" in kw else default
locked = {g for g, on in games.items() if on}
back = set(re.findall(r'"([^"]+)"', re.search(r"ROSTER_LOCKED = new Set\(\[(.*?)\]\)", page, re.S).group(1)))
if not locked or locked != back:
    sys.exit(f"rejoin.ts ROSTER_LOCKED and catalog.py differ: missing {sorted(locked - back)}, not roster-locked {sorted(back - locked)}")
print(f"PASS: a reload goes back into all {len(locked)} roster-locked games")
PY
}

mark() {  # mark <arcade rejoin.ts> <launcher rejoin.ts>
  local a b
  a=$(sed -nE "s/.*const CLICK_HASH = [\"'](#[a-z]+)[\"'].*/\1/p" "$1"); b=$(sed -nE "s/.*const CLICK_HASH = [\"'](#[a-z]+)[\"'].*/\1/p" "$2")
  [[ -n "$a" && "$a" == "$b" ]] || { echo "CLICK_HASH differs: arcade '$a', launcher '$b'" >&2; return 1; }
  echo "PASS: both sites use $a for a click"
}

launcher="$ROOT/matchmaker-frontend/src/v2/rejoin.ts"
cat="$ROOT/arcade-backend/arcade/catalog.py"; page="$ROOT/arcade-frontend/src/rejoin.ts"
if [[ "${1:-}" == --self-test ]]; then
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  sed 's/^GAMES = .*/&\n    GameSpec("brand-new", "Brand New", "new", (1, 4), [], lobby=_list(4)),/' "$cat" > "$tmp/new.py"
  sed 's/, "een"\]/]/' "$page" > "$tmp/less.ts"; sed 's/"een"\]/"een", "bounty-hunters"]/' "$page" > "$tmp/more.ts"
  for pair in "$tmp/new.py $page brand-new" "$cat $tmp/less.ts een" "$cat $tmp/more.ts bounty-hunters"; do
    read -r c p word <<< "$pair"
    if msg=$(compare "$c" "$p" 2>&1) || [[ "$msg" != *"'$word'"* ]]; then echo "FAIL self-test: $word not noticed: $msg" >&2; exit 1; fi
  done
  sed "s/'#click'/'#other'/" "$launcher" > "$tmp/hash.ts"
  if mark "$page" "$tmp/hash.ts" >/dev/null 2>&1; then echo "FAIL self-test: another click mark not noticed" >&2; exit 1; fi
fi
compare "$cat" "$page"
mark "$page" "$launcher"

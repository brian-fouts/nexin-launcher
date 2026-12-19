#!/usr/bin/env bash
# Tests for scripts/feedback.sh: arguments reach kubectl exec unchanged, nothing is shell-evaluated.
# Run: scripts/tests/test_feedback_sh.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# Fake kubectl: one argument per line, NUL-separated copy for exact comparison.
cat > "$T/kubectl" <<'SH'
#!/usr/bin/env bash
printf '%s\0' "$@" > "$FAKE_ARGS"
SH
chmod +x "$T/kubectl"
args() { (cd "$T" && FAKE_ARGS="$T/args" PATH="$T:$PATH" "$DIR/feedback.sh" "$@") && tr '\0' '|' < "$T/args"; }

check "list" "exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|list|" "$(args list)"
check "headline with spaces and shell syntax passed as one argument" \
  'exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|accept|ab12|--headline|"; rm -rf / #|' \
  "$(args accept ab12 --headline '"; rm -rf / #')"
check "substitutions, globs and variables stay literal" \
  'exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|decline|ab12|--note|$(touch pwned) `touch pwned2` * $HOME|' \
  "$(args decline ab12 --note '$(touch pwned) `touch pwned2` * $HOME')"
check "art filters passed through" "exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|list|--kind|art|--page|menagerie|" \
  "$(args list --kind art --page menagerie)"
check "accept --target with a space stays one argument" \
  'exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|accept|ab12|--headline|Pike reads better|--target|Of Fire and Fang|' \
  "$(args accept ab12 --headline 'Pike reads better' --target 'Of Fire and Fang')"
check "nothing ran" "" "$(ls "$T" | grep pwned)"
check "empty argument kept" 'exec|-n|matchmaker|deploy/matchmaker-backend|--|python|manage.py|feedback|show||' "$(args show '')"
grep -v '^#' "$DIR/feedback.sh" | grep -qE 'sh -c|\beval\b'; check "no shell wrapper in the script" 1 $?
grep -q '"\$@"' "$DIR/feedback.sh"; check "forwards \"\$@\"" 0 $?
[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

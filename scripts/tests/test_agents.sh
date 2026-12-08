#!/usr/bin/env bash
# Checks the Claude Code subagents and the /pipeline skill agree on names and final blocks.
set -u
cd "$(dirname "$0")/../.."
A=.claude/agents; SKILL=.claude/skills/pipeline/SKILL.md
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has() { grep -qF -- "$2" "$1" && echo yes || echo no; }

for f in "$A"/*.md; do
  n=$(basename "$f" .md)
  check "$n: frontmatter name" "$n" "$(sed -n 's/^name: //p' "$f" | head -1)"
  check "$n: description" yes "$(grep -q '^description: .\+' "$f" && echo yes || echo no)"
done
for n in planner game-dev artist game-builder verifier deployer art-director game-designer level-designer cto; do
  check "$n exists" yes "$([[ -f $A/$n.md ]] && echo yes || echo no)"
  check "pipeline names $n" yes "$(has "$SKILL" "$n")"
done
for n in game-dev artist game-builder level-designer; do
  check "$n: HANDOFF" yes "$(has $A/$n.md 'HANDOFF: next=')"
  check "$n: BLOCKED" yes "$(has $A/$n.md 'BLOCKED:')"
done
check "level-designer: next=game-dev" yes "$(has $A/level-designer.md 'HANDOFF: next=game-dev')"
check "verifier: RESULT" yes "$(has $A/verifier.md 'RESULT:')"
check "deployer: DEPLOYED" yes "$(has $A/deployer.md 'DEPLOYED:')"
check "planner: QUESTION" yes "$(has $A/planner.md 'QUESTION:')"
check "planner: PLAN" yes "$(has $A/planner.md 'PLAN:')"
check "planner: no AskUserQuestion" no "$(has $A/planner.md 'AskUserQuestion')"
for n in art-director game-designer; do
  for b in 'PLAN-REVIEW:' 'HANDOFF: next=' 'RESULT:'; do check "$n: $b" yes "$(has $A/$n.md "$b")"; done
done
check "art-director hands to artist" yes "$(has $A/art-director.md 'next=artist')"
check "game-designer hands to level-designer" yes "$(has $A/game-designer.md 'next=level-designer')"
check "cto: PLAN-REVIEW" yes "$(has $A/cto.md 'PLAN-REVIEW:')"
check "cto: requirements doc" yes "$(has $A/cto.md 'requirements=')"
check "cto: RESULT" yes "$(has $A/cto.md 'RESULT: FAIL fix=')"
check "skill: cto review" yes "$(has "$SKILL" 'cto` mode=review')"
check "skill name" yes "$(has "$SKILL" 'name: pipeline')"
check "skill: PLAN-REVIEW loop" yes "$(has "$SKILL" 'PLAN-REVIEW: CHANGES')"

[[ $fails -eq 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

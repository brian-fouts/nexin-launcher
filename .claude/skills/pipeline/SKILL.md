---
name: pipeline
description: Runs the owner's spec or feedback through the whole agent chain automatically (planner, reviewed by cto/art-director/game-designer -> game-dev/artist/level-designer/game-builder with art-director and game-designer briefs and reviews -> verifier -> deployer -> verifier live). Use when the owner types /pipeline <spec>, or gives a feature, feedback, art request or new-game idea and wants it built and shipped.
---

# /pipeline: spec -> plan -> build -> verify -> deploy -> verify live

You (the main session) are the orchestrator. Subagents cannot start other subagents, so every handoff goes
through you. Each agent ends its report with a machine-readable last block (see "Handoff lines"); read it and
start the next agent yourself. Don't stop between stages to ask "should I continue?": the owner wants the chain
to run on its own (memory: owner-not-in-pipeline, keep-working-the-queue).

Keep the task list (update_plan) current: one item per stage and per plan step.

## Stages

0. **What's next, first (owner 2026-12-13, hard rule).** Before starting the planner or any other agent, add the
   ask as a <=7-word bullet to that game's `next` (`Nexin` for the launcher) in
   `matchmaker-frontend/src/updates/updatesData.ts`, run `cd matchmaker-frontend && npx vitest run src/updates`,
   commit and push. Skip only changes no player would notice. This is how the owner tracks what is still coming.
   **A new game counts the moment the owner pitches it**, before any design questions or drafts: add
   `New game: <working name>` to `Nexin` `next` and push, then rename the bullet when the game gets its name
   (missed for Of Fire and Fang: 14 hours of design Q&A before it was announced; owner 2026-12-17).
1. **Plan.** Start `planner` with the owner's words verbatim (`$ARGUMENTS`) plus any earlier answers.
   - Last block `QUESTION: <one question>` -> ask the owner that one question (AskUserQuestion, or plain text),
     then continue the same planner with SendMessage, passing the answer. Repeat until it returns a plan.
   - Last block `PLAN: <doc path>#<section>` + `STEPS:` -> go on. No approval pause: the plan doc is the record,
     the owner can interrupt any time.
1b. **Plan review.** Always start `cto` (mode=plan; it writes technical requirements in docs/tech/ and
   reviews the plan). Then, if the plan has visual work, start `art-director` (mode=plan); if it has gameplay, level,
   pacing or balance work (any game but checkers/hold'em), start `game-designer` (mode=plan). One at a time.
   - `PLAN-REVIEW: CHANGES` -> send the numbered list to the planner (SendMessage), take its new `PLAN:` block,
     and review again. **At most 2 rounds**, then go on with the latest plan and note open points in the report.
   - `PLAN-REVIEW: OK` -> stage 2.
2. **Build, one step at a time, in plan order.** For each step start the agent the step names
   (`game-dev`, `artist` or `game-builder`) with: the plan doc path + section, the step number and its text.
   Never run two builders at once in this checkout (they share the git tree).
   - **Art step:** `art-director` mode=brief (-> `HANDOFF: next=artist brief=...`), then `artist` with the brief,
     then `art-director` mode=review with the artist's image paths. `RESULT: FAIL fix=artist` -> send the list to
     the artist, review again (max 2 rounds). PASS -> take the artist's HANDOFF.
   - **Level/pacing/balance step:** `game-designer` mode=brief (-> `HANDOFF: next=level-designer brief=...`), then
     `level-designer`, then `game-designer` mode=review. `FAIL fix=level-designer|game-dev` -> send the list to
     that agent, review again (max 2 rounds). level-designer's `HANDOFF: next=game-dev` -> run game-dev with its
     note, then the review. PASS -> take the builder's HANDOFF.
   - `HANDOFF: next=deployer services=<list>` -> stage 3 for that step.
   - `HANDOFF: next=none` (docs/tuning-only step, nothing to deploy) -> next step.
   - `BLOCKED: <reason or question>` -> a question for the owner: ask, then resume that agent with SendMessage.
     A technical block (deploy lock timeout, missing permission): see "Stops".
3. **Verify locally.** Start `verifier` with the plan section, the step, the services and `mode=local`.
   - `RESULT: PASS` -> start `cto` mode=review on the build candidate (the step's commits + requirements doc).
     Its `RESULT: FAIL fix=<agent>` goes to that agent like a verifier FAIL (same 2-round limit); PASS -> stage 4.
   - `RESULT: FAIL fix=<agent>` -> send the verifier's report to that builder (SendMessage to the same agent if
     it is still addressable, else a new one with the report). Then verify again. **At most 2 fix rounds per
     step**, then stop (see "Stops").
4. **Deploy.** Start `deployer` with the services from the handoff, plus the `next` bullets this deploy completes
   (the deployer moves them to `new` and adds `matchmaker-frontend` to the deploy). Art steps deploy after every step
   (owner wants art progress live asap); other steps may be batched when the plan says so.
   - `DEPLOYED: services=<...> tag=<sha>` -> stage 5.
   - `BLOCKED: ...` -> "Stops".
5. **Verify live.** `verifier` with `mode=live` and the plan's "Done means" for this step. For art steps also
   start `art-director` mode=review with the verifier's live screenshot paths; its FAIL counts as a live FAIL.
   - PASS -> next plan step (back to 2). FAIL -> fix loop as in 3 (fix, verify local, deploy, verify live),
     same 2-round limit.

After the last step, report to the owner in under 20 lines: plan doc, per step what shipped (tag) and the live
check result, anything skipped or still open. Before that report, check `updatesData.ts`: everything shipped is in
`new`, everything still open is in `next`.

## Stops (end the chain, report, ask one question)
- 2 fix rounds failed on one step: report the failing check + reproduction, ask how to proceed.
- Anything irreversible or outside the hard limits (deleting/replacing AWS resources, brian-fouts.com, cost
  above budget, wiping data): the agent reports `BLOCKED: needs owner OK: ...`; ask the owner that exact thing.
- A CircleCI job fails (build, tests or the in-cluster deploy): report the job, step and output; fix with a new
  commit. Work in progress lives on `work/<topic>` branches; only the deployer merges finished work to main.
- Permission gap: propose one durable fix (e.g. an allow rule), don't ask the owner to run steps by hand.

## Handoff lines (each agent's report ends with exactly one of these blocks)
| Agent | Last block |
|---|---|
| planner | `QUESTION: <text>` or `PLAN: <path>#<section>` then `STEPS: <n>. <agent> <services or -> ...` |
| game-dev / artist / game-builder | `HANDOFF: next=deployer services=<a,b>` or `HANDOFF: next=none` or `BLOCKED: <reason>` |
| level-designer | as above, plus `HANDOFF: next=game-dev` |
| art-director | plan: `PLAN-REVIEW: OK\|CHANGES`; brief: `HANDOFF: next=artist brief=<path>` or `BLOCKED:`; review: `RESULT: PASS` or `RESULT: FAIL fix=artist` |
| game-designer | plan: `PLAN-REVIEW: OK\|CHANGES`; brief: `HANDOFF: next=level-designer brief=<path>` or `BLOCKED:`; review: `RESULT: PASS` or `RESULT: FAIL fix=level-designer\|game-dev` |
| cto | plan: `PLAN-REVIEW: OK\|CHANGES requirements=<path>`; review: `RESULT: PASS` or `RESULT: FAIL fix=<agent>` or `BLOCKED:` |
| verifier | `RESULT: PASS` or `RESULT: FAIL fix=<agent>` |
| deployer | `DEPLOYED: services=<a,b> tag=<sha>` or `BLOCKED: <reason>` |

If an agent's report lacks its block, ask it (SendMessage) for just the block; don't guess.

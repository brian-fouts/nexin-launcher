# Fang soldier axe swing (finished 2026-12-25)

**Done.** Art-director round 2: PASS on 2026-12-25 (feedback 13bef1b6). Nothing below the line is open any more.
Minor leftovers for a later soldier pass (none blocked):
- Heading 045: his body hides the axe head from 1.33 to 1.53 s, just after the hit.
- The low hold at 1.33-1.53 s could bounce a little more.
- In direct sun the blade faces go almost white (headings 180, 225, 270).
- Before the next portrait bake, pick a new time for the soldier-axe portrait (`arcade-frontend/tools/fang-portrait-bake/bake.ts`
  uses `attack_axe` at 0.47 s, and that pose changed).

---

Paused note from 2026-12-20, kept for history:

Paused by the owner (out of tokens). Everything else from "do all the feedback" (2026-12-19) is shipped:
12 of 13 items live and marked with `scripts/feedback.sh ship`.

## Open

- **13bef1b6 "Fang soldier gets a real battle axe"** (feedback.sh, not yet shipped).
  Shape, size and grip are live and good. Still failing: the axe head reads near-black from the side in shade.
- **Owner chat note (no feedback.sh id):** "the grasp looks good. the axe looks good. the swing is awful".
  When it's live, tell the "Feedback integration" session (local_5224f9cb-0bcd-4ed8-a677-9afde4bb46d5),
  which passes it to the owner.

## Where the work is

- Branch `work/fb-axe-swing` @ `e379d515`, pushed and **not merged**. Main's soldier is the old swing (3e48a97f).
  - 141dd894: a new whole-body attack_axe (step in, hips lead, pelvis drop, follow-through, recover;
    contact still 1.233 s), axe-head steel (metalness 0.05, roughness 0.5, lighter albedo).
    Both art.lock files are repinned; menagerieDragFit.json is re-baked.
  - e379d515: script-only fixes. art-check and art-budget soldier cap 932,112 B; test_art_image.sh and
    test_art_budget.mjs know the girl's 680,000 B cap. These also fix tests that fail on main today.
- Brief: `docs/art/of-fire-and-fang.md` §12.8 (done-means items 1–14; the Built note has 2 accepted deviations).
- CTO review of 141dd894: PASS (budget 3,999 tris / 909,500 B, contact untouched, gates only tightened).

## Art-director FAIL on 141dd894: the fix list (round 1 of 2)

1. **Wind-up statue.** The axe is straight up by 0.2 s and frozen until 1.07 s. Spread the load from 0.30 to 0.78
   with the head going back over the right shoulder (haft slanted back), hang from 0.78 to 0.95,
   then drive from 0.95 to 1.23 with at least 4 visible frames of acceleration.
2. **Restart flash.** On a back-to-back second chop, one frame at 0.07 s shows the axe level and low.
   Fix the clip's first key or the re-press restart.
3. **Heading 000 (camera behind him).** The head hides under his body from 1.20 to 1.53.
   Take the cut further left and out.
4. **Steel still near-black.** The head samples ~38/255 in side shade.
   - The artist found the normals are fine (outward, matching the winding).
   - Next: check the material factors, vertex colours and the texels that actually ship in the built GLB.
5. Add a gate: no ≥0.3 s stretch before contact where the axe tip barely moves.
   Film two back-to-back chops before handing off.

Review strips: the scratchpad (`adr/sx-*.png`, `axe/rec5/`) may be gone after a reboot. Re-film if needed.

## How to resume

1. Pull `work/fb-axe-swing` (fast-forward only). If main has moved, merge origin/main into it, then rebuild
   both art images on main's pins plus the soldier, repin both art.lock files in one commit,
   re-bake `menagerieDragFit.json` (`scripts/drag-fit.sh`) and restore any pin tags `art-image.sh` removes.
2. Artist fixes 1–5. Art-director re-review (motion, side + game 0/90/180/270). CTO quick delta check.
3. Merge to main (`--no-ff` in a scratch worktree, run `scripts/tests/test_shared_art.sh`, push). CircleCI deploys
   arcade-frontend + matchmaker-frontend.
4. Live check on `/menagerie?pick=fang-soldier-axe`. On PASS run `scripts/feedback.sh ship 13bef1b6`, then tell the
   Feedback integration session.

## Coordination

- The "Recover lost session conversations" session had agreed to wait for this swing before its soldier step C
  (helmet, tabard, shoulders), with the axe-head steel moved into this branch. Its socket was gone when paused.
  Before pinning fang-soldier, check main for a newer soldier pin.
  If step C landed first, build on it. Don't redo its steel fix if it already did it.
- Hero cloak (that session's) builds on the vampire bite on main (25e7d34b).

# Menagerie: boar lying head, Lie vs Sleep, archer's arrows (cto, 2026-12-19)

Plan: `docs/art/menagerie.md` "Boar lying head, Lie vs Sleep, archer's arrows visible (owner 2026-12-19)".
Round 1 (A, B): client only. Round 2 (owner items folded in, plan 00ef7e10): soldier pike thrust + new pike swing
(art, game server, AI), axe soldier shoulder, villager Chop wood off hand: items C (server), D (art), S2. No pod,
API or DB change; Of Fire and Fang budgets in `docs/tech/of-fire-and-fang.md` (T, N1, WT1-WT3, CA1-CA6) still apply. Each build-candidate review marks every item PASS/FAIL.

## Code read (origin/main 66ac7db7)
- `menagerieProps.ts` `updateArrow` calls `makeArrow()` once per shot; `makeArrow` (`arrowProp.ts`) builds new
  CylinderGeometry, ConeGeometry, vane geometry and 3 materials every call. Flying arrows are dropped after 6 s with
  `removeFromParent()` only: geometry and materials are never disposed (GPU leak grows with every shot while the
  Menagerie page is open).
- The per-frame loop rebuilds `this.fx` and `this.flying` with `.filter()` (two array allocations a frame per rig)
  and the pistol kick allocates a Quaternion + Vector3 per frame.
- `lieOnSide` runs per creature per frame in both the Menagerie and Of Fire and Fang (budget in
  `docs/tech/of-fire-and-fang.md` F: animation + skinning ≤ 4 ms for all visible actors).

## Requirements

A1 Arrow resources are shared, not per shot: one module-level geometry set and material set for the arrow
   (shaft, head, vane, fletch); `makeArrow()` reuses them. Per-arrow cost = 1 Group + 5 Meshes, no new
   BufferGeometry/Material. Test: two `makeArrow()` calls share `geometry` and `material` objects.
   `arrowProp.ts` is still byte-identical in both frontends (test_shared_art.sh); if the plan's "arrowProp.ts
   unchanged" blocks A1, A1 wins and both copies change together.
A2 Stuck arrows are capped: at most 4 live arrows per archer rig (Volley's four, or Shoot's one plus none left
   over). The next Shoot/Volley removes the previous ones. No time-based removal needed, but if kept it must not
   remove an arrow before the next shot (plan step 1). Test: after 3 Shoot + 2 Volley cycles, arrows in the scene
   ≤ 4 and `renderer.info.memory.geometries` does not grow between cycle 2 and cycle 5 (or a counted fake proves
   no new geometry is created).
A3 No per-frame allocations in the prop update for the archer path: replace the `.filter()` rebuilds with in-place
   compaction (swap-remove or index loop) and reuse scratch Quaternion/Vector3 for the kick. Target: 0 objects
   allocated per frame in `PropRig.update` at steady state (test with a spy on `THREE.Vector3`/`Quaternion`
   constructors, or code review evidence).
A4 Visibility numbers the review checks (plan step 1): full-draw hold ≥ 0.8 s real time; arrow lands 6-10 m ahead
   and inside the Menagerie camera frustum (assert in test with the Menagerie camera params); flight speed and
   gravity unchanged unless needed to land in view (if changed, write the new value in the plan's notes).
A5 Warp retune stays inside the clip: the Shoot and Volley cycle total real-time length changes by ≤ +1 s vs today,
   and the warp curve stays monotonic (no backwards time). Test in menagerieProps.test.ts.
B1 Lie/Sleep split costs nothing extra per frame: `lieOnSide` and the species hooks keep their current work per
   creature (no new bone traversals, no per-frame allocations, constant tables like `LIE_HEAD` read, not cloned).
   Evidence: a timing test or `performance.now()` print of 30 beasts x 300 frames of the clip update on the Mac
   before vs after; after ≤ 1.1x before, and ≤ 0.1 ms per beast per frame.
B2 Of Fire and Fang still meets its F row "Animation mixers + skinning ≤ 4 ms" (no new numbers needed if B1 holds;
   cite B1).
B3 The shared copies stay identical (`fangBeastClips.ts` in matchmaker-frontend and arcade-frontend;
   test_shared_art.sh passes). Tests named in plan step 3 exist and pass in both frontends' suites.
T1 Harness runs are muted (`--mute-audio`), run through `scripts/harness.sh`, ≤ 1 minute each, local only (no
   live-site traffic beyond the one verifier pass).
S1 No new dependencies; `npm audit --omit=dev` result unchanged for matchmaker-frontend and arcade-frontend.

C1 (server, step 9) Swing hit cost: the swing's targets come from the strike's existing near query (radius =
   `WEAPONS.pike.reach` 3.0 m, inside LEASH_R; no new radius, no new grid pass, no loop over all units). The arc test
   is a dot product against the facing vector with a precomputed `cos(arc/2)` (no atan2/acos per candidate).
   `reach_blocked` runs only for in-arc candidates on the blow tick (WT1 rule), and at most `SWING_MAX` = 6 targets
   are hit per swing (nearest first). pytest timing: one swing blow with 10 foes in reach at 200 buildings ≤ 40 µs Mac
   (assert 80, print 40).
C2 (server) AI choice is made only when a blow is due (`t >= next_strike`), from the same candidate list: count foes
   in the arc there, swing if ≥ 2. No per-tick arc counting for soldiers between blows. Counting monkeypatch: 12
   pikemen in melee for 20 ticks at 1 s blows make ≤ 12 x 2 choice evaluations, not 12 x 20.
C3 (server) Swing timing lives in `WEAPONS.pike` (e.g. `swing_blow`, `swing_every`, `swing_first`, `arc`); one
   `next_strike` and `strike_end` per unit as WT2; no new per-unit timer object or list.
C4 (server) WT3 holds: `test_fang_tick_at_max_load` with 12 pikemen swinging into 2+ foes each: Mac median within
   +0.3 ms of the pre-step run; Pi day median recorded in the step's Built note.
C5 (snapshot, N1/K1) The swing is told to clients inside the existing 7-int row (an action/weapon-state code), no new
   key, no per-target list in rows; hits use the existing per-hit fx at most once per target. Max-load steady view
   size ± 2% of before (pytest). Vampires see the swing only for units they see this send (K1 masking unchanged).
C6 (client) The vitest timing table matches the server's swing timing (one table, imported, not copied numbers);
   picking `attack_pike_swing` vs `attack_pike` reads the row code; no per-frame allocation in the choice.
D1 (art, steps 7-8) CA1-CA5 hold for the changed GLBs: soldier and villagers ≤ 4k tris at game LOD, one primitive/
   material, ≤ 70 bones, ≤ 4 influences. `attack_pike_swing` (~1.2 s) resampled ≤ 30 keys/s + dedup, root motion
   stripped; each changed GLB grows ≤ 5% (one short clip) and stays ≤ 1.5x its pre-F size; the art test asserts it.
D2 Shoulder and off-hand fixes are baked (clip keys, skin weights, ≤ 2 helper bones within the 70 cap), never
   runtime IK, corrective code or per-frame vertex work (CA4). Gates (shoulder cross-section, hand-in-torso) run in
   the art pipeline/test_art_image.sh only, not in the browser.
D3 New clip name `attack_pike_swing` is added to `menagerieModelClips.json` and the game's clip map with its test in
   the same commit (CA5); loaded through the shared GLB cache (A3), no second load of the soldier body.
D4 CA6: if `attack_pike` or the chop contact frame moves, the client timing constants are re-measured from the clip
   and their vitest updated; server timings stay its own (C3).
S2 No new client act: the swing is chosen by the server AI only. If the plan adds a player swing order later, it goes
   on the act allowlist with exact-type validation and the shared rate limit (WS1 rules) before it ships.

## Changes for the planner
1. Step 1: add A1 (shared arrow geometry/materials) and A2 (cap + remove previous arrows, with dispose-free reuse)
   to the game-dev's work and tests; the plan's "arrowProp.ts unchanged" must allow A1's change to both copies.
2. Step 1: add A3 (in-place compaction, scratch quaternion) as part of the same edit.
3. Step 1 tests: add the frustum check of A4 and the warp length/monotonic check of A5.
4. Step 3: add the B1 timing test (before/after, 30 beasts) to the artist's tests.

Round 2 (plan 00ef7e10): A1-A5 and B1 are folded in. New:
5. Step 9: add C1 (near-query reuse, dot-product arc, SWING_MAX 6, ≤ 40 µs pytest) and C2 (choice only on the blow
   tick, counting monkeypatch) to the work and tests; add C4 (WT3 max-load run with 12 swinging pikemen) and C5
   (row code, view size ± 2%, K1 masking test for the swing).
6. Step 9: name C3's timing fields in `WEAPONS.pike`; step 6's numbers go there, not in new constants.
7. Steps 7-8: add D1's size/tris assertions (GLB ≤ +5%, `attack_pike_swing` ≤ 30 keys/s) and D2's rule (baked fixes,
   no runtime IK) to the artist's tests; D3 clip-map + menagerieModelClips.json in the same commit.
8. Step 11: deploy now includes arcade-backend; the Built note records C1/C4 numbers.

# Menagerie: boar lying head, Lie vs Sleep, archer's arrows (cto, 2026-12-19)

Plan: `docs/art/menagerie.md` "Boar lying head, Lie vs Sleep, archer's arrows visible (owner 2026-12-19)".
Client-only change (matchmaker-frontend Menagerie, arcade-frontend shared `fangBeastClips.ts`). No backend, pod,
API or DB change, so no resource or security items beyond S1. Each build-candidate review marks every item PASS/FAIL.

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

## Changes for the planner
1. Step 1: add A1 (shared arrow geometry/materials) and A2 (cap + remove previous arrows, with dispose-free reuse)
   to the game-dev's work and tests; the plan's "arrowProp.ts unchanged" must allow A1's change to both copies.
2. Step 1: add A3 (in-place compaction, scratch quaternion) as part of the same edit.
3. Step 1 tests: add the frustum check of A4 and the warp length/monotonic check of A5.
4. Step 3: add the B1 timing test (before/after, 30 beasts) to the artist's tests.

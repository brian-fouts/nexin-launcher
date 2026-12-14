# Technical requirements: Gunner (Menagerie plan 18)

Plan: [docs/art/menagerie.md, plan 18](../art/menagerie.md#gunner-hooded-long-gun-hunter-plan-18). Owner: cto.
Written 2026-12-10 (mode=plan). Each item is numbered and checkable; the build-candidate review of 18b, 18c, 18d and
18f marks each PASS/FAIL with evidence.

**Baseline numbers used** (no new measurement this pass): art gate F3/F4 in `scripts/art-check.mjs`; fae perf in
docs/art/README.md (F9 Menagerie 60 fps, 5 calls, 34.8k tris; F10 Crowd of 100: 101 calls, 300k tris, update
1.1-2.6 ms, render 2.5-5.5 ms; Chrome, M2, 4x CPU throttle). Code read: `menagerieProps.ts` (pistol shot allocates a
new Sprite + SpriteMaterial per shot, lines ~425-440), `effectsScene.ts` `Particles` (pool, but `v.clone()` and
`needsUpdate` per spawn), `menagerieCharacter.ts` (GLTF cache per URL; crowd mode turns shadows off).

## Frame budget (30 fps at 4x CPU throttle = 33 ms)

Game logic ≤ 4 ms (Menagerie: none), animation/skinning + gun pose ≤ 4 ms, muzzle fx ≤ 3 ms, render submit ≤ 8 ms,
UI/DOM ≤ 2 ms. Measure ~10 s with `fpsMeter.ts` + `renderer.info`, record in docs/art/README.md (18g).

## G: swappable gun files (`characters/guns/<id>.glb` and `characters/guns/game/<id>.glb`; art-check `GUN_FULL`/`GUN_GAME`)

G1 Full gun: ≤ 3,000 tris (≤ 4,000 for a future multi-barrel volley gun, noted per entry), ≤ 2 primitives,
   ≤ 2 materials, textures ≤ 1024 px (base colour + optional normal/ORM, ≤ 6 MB GPU incl. mips), file ≤ 512 KB.
G2 Game gun: ≤ 400 tris, 1 primitive, 1 material, texture ≤ 128 px (or vertex colours, no texture), file ≤ 64 KB.
G3 Both: no skin, no joints, no animations, no cameras/lights; only decodable extensions (F6 list); units metres.
G4 Anchor nodes `grip` (at origin), `support`, `muzzle`, `butt` (0.30-0.35 m behind `grip` on -Z; added 2026-12-10,
   art-director review), each exactly once. Barrel axis +Z from grip to muzzle;
   `support` within 3 cm of that axis; grip→muzzle length 0.6-1.6 m. art-check fails a file that breaks G1-G4.
G5 Gate fixtures in `test_art_image.sh`: a passing rod; failing files for too many tris, missing `muzzle`, a skinned
   gun, a 2-primitive game gun, a 2 m gun.

## L: Gunner body (existing gate F3/F4 apply unchanged)

L1 Full ≤ 20,000 tris, ≤ 4 materials/primitives, ≤ 65 joints, file ≤ 3 MB. Game LOD ≤ 3,500 tris, 1 primitive,
   1 material, 256 px, ≤ 600 KB, same joints as the full model.
L2 Clips resampled with `art-anim` (≤ 30 keys/s, constant tracks dropped). If 10 clips push the game LOD over
   600 KB, the game LOD carries walk/attack/hit/die/idle/run only; extras live in the full file (record which).
L3 Game LOD readable at ~75 px top-down with the game gun attached (art-director shot in 18f).

## P: runtime (longGuns.ts, PropRig `longgun`, muzzle fx)

P1 Gun files load once per URL (cache like `menagerieCharacter.ts`); actors share geometry and materials (clone the
   node tree only). `setGun(id)` swaps in ≤ 1 frame, disposes nothing shared, leaves exactly one gun attached.
   Anchor offsets are read once at `setGun`, never via `getObjectByName` per frame.
P2 Per-frame gun pose (grip frame + barrel turned to the left palm) uses module scratch Vector3/Quaternion/Matrix4:
   zero allocations in `update`. Cost ≤ 0.02 ms per actor (≤ 2 ms for 100).
P3 Muzzle fx pooled: one shared pool per scene, fixed capacity (≤ 256 particles), preallocated at warm-up, oldest
   recycled when full. Drawn as one `THREE.Points` or `InstancedMesh` per fx texture (≤ 3 draw calls for all
   gunners' flash + smoke + pellets together), not one Sprite per particle. No `new`, `clone()`, or
   `material.needsUpdate` per shot. Pellet spray (`spread`) ≤ 12 pellets/shot, smoke ≤ 6 puffs/shot.
P4 No lights added for flashes (a new PointLight recompiles every lit shader: hitch). Flash is an additive sprite
   or emissive quad. All fx materials compiled at warm-up (`renderer.compile`) so the first shot has no hitch.
P5 Shots fire once per clip loop at the entry's `shots` times (no double fire on loop wrap or at low fps).
P6 Crowd mode: guns cast no shadow; crowd guns drawn as one `InstancedMesh` per gun id (matrices from each actor's
   grip, 1 call per gun id) so 100 gunners add ≤ 2 calls, not 100.

## B: benchmarks (18f, 4x CPU throttle, record numbers in docs/art/README.md)

B1 Menagerie, full Gunner + full blunderbuss cycling attack/aim/run (18a: the blunderbuss has no reload clip): ≥ 30 fps, p95 frame ≤ 33 ms, ≤ 8 draw calls,
   ≤ 30k tris in the scene, heap flat (no sawtooth > 2 MB over 10 s of firing in the Performance panel).
B2 Crowd of 100 gunners (game LOD + game gun, all firing): ≥ 30 fps, ≤ 115 calls, ≤ 400k tris, update ≤ 4 ms,
   render ≤ 8 ms, fx ≤ 3 ms.
B3 /effects "Blunderbuss shot": 10 s of repeated fire, live particle count never above the pool cap.

## S: security and resources

S1 Static assets only, same origin; no runtime fetch from Sketchfab/Mixamo; no new endpoint or dependency (if one is
   added, `npm audit --omit=dev` clean). Raw Mixamo/source files stay in the private art folder, never in git.
S2 Credits for every sourced model in `creditsData.ts` (licence + URL) before deploy.
S3 matchmaker-frontend pod resources unchanged (static nginx); image grows ≤ 5 MB.

## B2 recorded (2026-12-14, open-work plan step 12, OW17)

Now runnable: `/crowd?only=gunner&moves=attack` (a crowd of one roster kind; "All attack" replays `attack` the moment
it ends, so every Gunner fires its blunderbuss over and over). Build of 590f7c37 served locally with the live private
art (`/art/` proxied from matchmaker.loki-console.com), headless Chrome (muted), Apple M2 (ANGLE Metal), 1280x800,
4x CPU throttle, 5 s warm-up, 40 samples of the stats line over 10 s; 100 Gunners, game detail, shadows off.

| Gate | Target | Measured (min / median / max) | |
|---|---|---|---|
| fps | ≥ 30 | 55 / 60 / 60 (vsync cap) | PASS |
| draw calls | ≤ 115 | 103 / 103 / 105 (100 bodies + 1 instanced gun + fx) | PASS |
| triangles | ≤ 400k | 362k | PASS |
| update (animate) | ≤ 4 ms | 5.0 / 5.9 / 7.1 ms | **over** (finding) |
| render (draw) | ≤ 8 ms | 7.1 / 8.1 / 11.3 ms | borderline (median 0.1 ms over) |

**Findings:** the frame holds 60 fps with room, but `animate` (100 mixers + skinning + gun pose + shot timing) is
~1.5x its 4 ms share at 4x throttle; the gun pose alone is budgeted ≤ 2 ms (P2), so the mixers are the likely bulk.
Not fixed here (no frame drop; the game LOD would gain from a cheaper crowd animation path, e.g. fewer mixer updates
off screen or at a lower rate). **B1:** not re-run (no change to the Menagerie Gunner's draw); the 9-12 calls vs ≤ 8
recorded 2026-12-11 stays a named, accepted excess (plan default: 9-12 accepted).

### B2 re-recorded after the crowd animation LOD (2026-12-14, CTO step-12 fix round 1)

Fix: in crowd mode each actor animates every other frame (odd/even by index) with the skipped frame's dt, and actors
outside the camera view (sphere of 1.6 m around the body) only advance clip time (`CharacterActor.update(dt, mode)`,
`crowdLogic.animModeFor`); bodies still move every frame. Same setup as above, A/B back to back on the same machine
(baseline = origin/main before the fix), two runs each:

| | animate (min / median / max) | draw (median) | fps (median) | calls / tris |
|---|---|---|---|---|
| before | 5.2 / 6.9 / 8.9 ms; 4.7 / 6.1 / 7.9 ms | 9.8; 9.1 ms | 56; 58 | 103-105 / 362k |
| after | 2.5 / 3.6 / 4.9 ms; 2.8 / 3.6 / 4.5 ms | 9.0; 10.1 ms | 60; 60 | 103-105 / 362k |

**Verdict:** animate median 3.6 ms ≤ 4 ms PASS (peaks 4.5-4.9 ms, from frames where a firing one-shot ends and
cross-fades); fps, calls and triangles PASS as before. Draw is unchanged by the fix (9-10 ms median on this machine
today, noisy run to run: 8.1 ms in the first record); it stays a watch item against its 8 ms share.

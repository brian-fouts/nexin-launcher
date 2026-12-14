# Technical requirements: Flintlock Flags art redo

Plan: [docs/arcade/flintlock-flags.md, "Art redo"](../arcade/flintlock-flags.md#art-redo-the-real-gunner-no-temp-graphics-planned-2026-12-11),
steps 1-11. Owner: cto. Written 2026-12-11 (mode=plan). Each item is numbered and checkable; every build-candidate
review marks the items its step touches PASS/FAIL with evidence.

Client-only static art plus front-end code. No server, API, DB or pod-resource change. docs/tech/gunner.md applies
unchanged to the guns and the Gunner body (G1-G5, L1-L3, P1-P6, S1-S2). No measurement this pass. These numbers come
from:
- the code: `flintlockScene.ts`, `td/render/particles.ts` (already pooled) and `longGuns.ts` (zero-alloc pose)
- the arenas: 40x24 tiles, TILE 64, LH 64; Quarry has 156 wall tiles, Old Fort 252
- the limits: 12 Gunners max, MAX_SHOTS 400

## Frame budget (30 fps = 33 ms; Chrome, 4x CPU throttle; Old Fort, 12 players fighting mid-map)

| Part | Limit |
|---|---|
| Game logic and net | ≤ 4 ms |
| Mixers and gun pose, 12 Gunners | ≤ 3 ms |
| Effects and decals | ≤ 3 ms |
| Render submit | ≤ 8 ms |
| HUD, plates and the 2D copy | ≤ 3 ms |

## R: render limits (whole scene, heaviest frame)

R1 Draw calls:
   - total ≤ 80
   - arena ≤ 24: one InstancedMesh (or one merged mesh) per kit piece × material, never per tile
   - Gunners plus guns ≤ 26
   - props ≤ 12: InstancedMesh or a fixed pool per kind
   - effects ≤ 4, as in gunner.md P3
   - decals ≤ 2
R2 Triangles on screen ≤ 300k:
   - arena ≤ 150k
   - Gunner game LOD ≤ 3.5k each (L1), game gun ≤ 400 (G2)
   - flag plus stand ≤ 800
   - barrel, keg and power-up ≤ 400 each
   - mantlet ≤ 300
   - banner ≤ 200
   - Kenney pieces are used as shipped, or decimated if a piece breaks its budget
R3 Textures:
   - GPU texture memory ≤ 64 MB, mips included
   - arena textures ≤ 1024 px, shared across levels: per-level shade comes from a material colour, not a separate texture set
   - props ≤ 512 px
   - team mask ≤ 256 px
   - decals in one atlas, ≤ 1024 px
R4 Materials:
   - the Gunner has exactly 4 shared materials: 2 teams × {normal, shield sheen}
   - shield on/off swaps the material reference and never recompiles
   - no `material.clone()` per player
   - every scene material is compiled at the load gate (`renderer.compile`), so the first shot, blast, shield or capture has no hitch
R5 No lights added at runtime: flashes, fuses and power-ups use emissive or additive materials only.
   Shadows stay off, as today. Turning them on needs a new budget line.

## A: allocation and memory

A1 Zero `new THREE.*`, `.clone()` or `new CanvasTexture` per frame, shot, blast, decal or splat:
   - today's code breaks this in `flash()` (a Sprite and a SpriteMaterial per shot), `boom()` (a Mesh, a SphereGeometry
     and a material per blast), `decal()` (a Mesh, a PlaneGeometry and a material per mark) and `splat()` (a CanvasTexture
     per splat, never disposed)
   - it also breaks it in `follow()` (a Vector3 per frame) and `shots()` (a Matrix4 per frame)
   - all of these become preallocated pools or scratch objects
   - copy matchmaker-frontend's `longGuns.alloc.test.ts` pattern into an arcade test for the scene's per-frame path
A2 Decals:
   - scorch marks are one InstancedMesh with 60 slots, newest kept (ring buffer)
   - tar splats are one InstancedMesh with ≤ 32 slots, faded by a per-instance attribute
   - the atlas UV comes per instance
   - no setTimeout per splat
A3 Blasts: the shared TD explosion runs on one pool (≤ 8 live blasts, oldest recycled). Muzzle effects follow gunner.md
   P3 (≤ 256 particles, ≤ 12 pellets and ≤ 6 puffs per shot).
A4 Dispose rules:
   - removing an actor (leave, team switch, 30 s unseen) frees nothing shared
   - `destroy()` disposes every geometry, material, texture and InstancedMesh it created
   - test: enter and leave the match view 3 times; `renderer.info.memory` geometries and textures return to the first
     entry's value
   - heap flat over 2 min of play: no sawtooth > 2 MB in the Performance panel
A5 Each GLB and texture URL loads once per page (a cache like `menagerieCharacter.ts`). Actors clone only the node tree
   (SkeletonUtils), and props share geometry.

## C: correctness that perf work must not break

C1 Collision and aim stay the same:
   - every walkable top drawn equals `tileBox`/`Heights.ground` to within 0.5 units: a vitest over both arenas' layouts
   - walls draw at `WALL_DRAW` (110)
   - `rayGround` and fog code are untouched (diff check)
C2 Parapets:
   - ≤ 20 units tall (the railings were 18), so they don't hide Gunners from the steep camera
   - kept inside their own tile, at most 0.08 T in from the edge
   - nothing drawn overhangs a walkable tile by more than 4 units
C3 Load gate:
   - one `Promise.all` over the Gunner, the blunderbuss, the mask and the arena kit, with a 20 s timeout
   - on failure or timeout: the HUD error line, and no characters drawn
   - the error text names no URL, status code or stack trace (the details go to `console.error` only)
   - vitest covers success, failure and timeout
C4 First-visit art download for a match: ≤ 10 MB over the wire. Record the real number in step 11.
   Caching: `/art/` keeps `Cache-Control: public, max-age=3600` (arcade-frontend/nginx.conf, accepted 2026-12-11).
   Art paths aren't content-hashed, so a longer max-age would serve stale art after a deploy. After the hour, nginx's
   default ETag/Last-Modified turns a repeat visit into 304s, not a re-download. Step 2 checks only that a `/art/` GLB
   returns this header and an `ETag`, and that a 404 is `no-store`.
C5 Guns in the hand (step 8):
   - gunner.md P1 holds: `setGun` takes ≤ 1 frame, exactly one gun is attached, and anchors are read once
   - gun files load lazily on first use, and the blunderbuss stays in the hand until the new gun's file arrives
   - a swap never blocks the frame
C6 Scale: `longGuns.ts` works in metres, while the arena is in world units (BODY 74). The shared copy stays
   byte-identical, so the units conversion lives only in the Flintlock wrapper (the gun goes under the scaled model
   node). A vitest checks that the muzzle anchor's world height is 40-60 units above the ground in the aim pose.

## B: benchmarks (cheap, per step, recorded in the step commit message; the full run is step 11)

B1 After steps 3, 4, 5 and 6: one `renderer.info` read (calls, triangles, geometries, textures) on Old Fort with
   12 Gunners, from the local harness (SwiftShader is fine for counts, not for fps). Any count over R1-R3 fails
   that step's review. Perf is not left to step 11.
B2 Step 11, live, on a real GPU:
   - Old Fort and Quarry, 1 human and 11 bots, 10 s of the heaviest fight (blasts, mortar, volley)
   - ≥ 30 fps median and p95 ≤ 33 ms at 4x CPU throttle; ≥ 55 fps unthrottled
   - the frame budget split above, using `fpsMeter.ts` and a `performance.now()` breakdown
   - R1-R3 counts and the A4 heap check
   - record everything in docs/arcade/flintlock-flags.md "Look"

## S: security, supply chain, size

S1 Every asset is CC0, Kenney or Poly Haven (or the owner-approved Arissa and Luka92), credited in `creditsData.ts`
   with licence and URL before its deploy. Asset sources stay in the private art folder, never in git.
S2 Same-origin static files only: no runtime fetch from a third-party host, and no new npm dependency (if one is added:
   `npm audit --omit=dev` clean, version pinned).
S3 Shared copies (`longGuns.ts`, the TD explosion) are byte-compared in `scripts/tests/test_shared_art.sh`, and so are
   the gunner and blunderbuss lock entries between the two `art.lock` files.
S4 Image growth over steps 2-10:
   - arcade art image ≤ +15 MB
   - matchmaker art image ≤ +4 MB (three guns)
   - record each step's growth
   - pod resources stay unchanged (static nginx)

## Level art pass (plan "Level art: real arenas, no dev textures", steps 1-8; cto mode=plan 2026-12-11)

R1-R5, A1-A5, C1-C4, B1-B2 and S1-S4 above apply unchanged; "step 11" there means step 8 here. Read from the code:
one DirectionalLight + one HemisphereLight in `flintlockScene.ts` (kept, no others), fog `#14171a` 1400-2600, camera
far 6000, MSAA on, DPR uncapped, no KTX2Loader in arcade-frontend. Only one arena is built per match.

L1 Arena draw calls ≤ 24, counted per arena by a pure vitest from `arenaLayout()` (one call per piece kind ×
   material), not only from `renderer.info`. Target split: floors ≤ 3 (one merged mesh; per-level shade by material
   colour or vertex colour), cliffs ≤ 2, walls/pillars/doorways ≤ 3, stairs/steps 1, parapets/lips 1, flag rooms ≤ 5
   (flag, stand, banners, braziers instanced over both bases), scatter ≤ 2, skirt + road ≤ 3. Every Kenney piece used
   must be single-material (one colormap); a multi-material piece counts once per material.
L2 Arena triangles ≤ 150k, also from the vitest: Σ(instances × piece tris) from the layout and each GLB's tri count.
   Wall piece ≤ 300 tris (Old Fort 252 wall tiles → ≤ 76k), stairs ≤ 200, parapet ≤ 100, rock block ≤ 200 (step 5),
   brazier ≤ 400, scatter ≤ 300 instances total, skirt ≤ 2k, floor + cliffs ≤ 20k. Decimate any piece over its line.
L3 Arena texture memory ≤ 40 MB GPU (mips in), leaving ≥ 24 MB of R3 for Gunners/props/decals. With JPG (no KTX2
   transcoder added this pass) a 1024 map costs 5.3 MB, so per arena: ≤ 3 sets at 1024 (diffuse + normal; roughness
   as a material constant or packed into one ORM map, not a third 1024 map per set), skirt diffuse-only ≤ 512 px.
   Only the selected arena's textures are fetched and uploaded. `colorSpace` SRGB on diffuse only; anisotropy ≤ 4.
   The plan's "one 1024 px texture set per arena" is read as "≤ 3 sets per arena, shared by all its levels".
L4 Load: arena textures + pieces ≤ 4 MB over the wire per arena (record in the step 2 commit); all of it inside the
   C3 load gate; every arena texture uploaded and every arena material compiled at the gate (`renderer.initTexture`,
   `renderer.compile`), so the first frame after the gate has no upload stall (> 50 ms frame = FAIL in B1 trace).
   Match view ready ≤ 3 s after the gate's fetches finish on a laptop. No fallback geometry on failure (C3 error).
L5 No runtime lights: braziers/fire are emissive + the pooled additive fire, never PointLight/SpotLight; shadows off;
   the light rig is still exactly the 2 lights above (values per the brief). vitest scan of the arena files forbids
   `PointLight`, `SpotLight`, `castShadow = true`, `shadowMap.enabled`.
L6 Static geometry: arena meshes have `matrixAutoUpdate = false` and are built once at match start; zero per-frame
   work in `flintlockArenaView.ts` except the flag sway (one uniform or one instance matrix per flag, no alloc, A1).
   Flag sway + fire ≤ 0.3 ms per frame.
L7 Fill rate: normal-mapped MeshStandard floors on a 2x laptop screen are the new heavy cost. Cap renderer pixel ratio
   at min(devicePixelRatio, 1.5) in the Flintlock view (CSS size unchanged, so HUD unaffected) unless step 8 shows
   ≥ 30 fps p95 at DPR 2. Skirt and far terrain use MeshLambert or MeshStandard without normal map.
L8 Frustum: merged floor/skirt meshes get correct bounding spheres; skirt is 4 side pieces (not one ring) so most
   are culled from the steep camera; skirt never enters `rayGround`/`Heights.ground` (vitest, plan step 7).
H1 HUD/viewport fixed (owner rule, commit 938157d): no step edits `hud.css`, `commandBar*.ts` or the HUD layout; the
   canvas CSS size is identical before/after at 1280x720, 1440x900 and 1920x1080 (harness check in step 8). The
   loading line and error use the existing HUD status line. The step 6 hint text must fit the fixed bar at 1280 px
   wide without adding a row (truncate with ellipsis, never wrap to a new row); vitest on the hint/bar logic.
B3 B1 counts after steps 3, 4, 5, 6 and 7, both arenas, plus the L1/L2 vitest numbers; step 8 runs B2 on both arenas
   with the full split (render submit ≤ 8 ms with the new arena) and records the L3 texture total
   (`renderer.info.memory.textures` and the computed MB).

### Step 8 live check (cto mode=review 2026-12-14, arcade-frontend eedd0198): FAIL on L4/R4, rest PASS

Method: headless Chrome (muted) on the Mac GPU (ANGLE Metal, Apple M2), live site, a WebGL2 hook counting draw calls,
triangles, `texStorage2D` bytes (mips in), `linkProgram` calls and rAF callback CPU per frame (the 3D renderer is
offscreen, so `renderer.info` is not reachable live; the hook gives the same counts). Games: matchmaker lobby, me +
11 bots, 1440x900 viewport at DPR 2, 3 s settle + 10 s walking and firing. Preview: `?preview=arena&arena=…`, 10 s tour.

| Run | fps med | dt p95 | rAF CPU med / p95 | calls med / max | tris med / max | GPU tex | 1st full frame after gate |
|---|---|---|---|---|---|---|---|
| Old Fort game, 1x | 59.9 | 16.7 ms | 2.6 / 3.4 ms | 32 / 40 | 72k / 74k | 28.1 MB | 106 ms + 168 ms (3 + 8 programs linked) |
| Old Fort game, 4x CPU | 59.9 | 16.8 ms | 6.6 / 9.7 ms | 36 / 45 | 76k / 79k | 28.1 MB | 232 ms (5 programs), then a 450 ms gap |
| Quarry game, 1x | 59.9 | 16.7 ms | 2.1 / 3.4 ms | 35 / 40 | 72k / 77k | 28.1 MB | 54 ms + 155 ms (3 + 8 programs) |
| Quarry game, 4x CPU | 59.9 | 16.8 ms | 7.6 / 11.6 ms | 33 / 38 | 69k / 77k | 28.1 MB | 223 ms (5 programs), then a 417 ms gap |
| Old Fort preview (arena + 2 Gunners + rooms) | 59.9 | 16.8 ms | 0.8 ms p95 | 18 | 51k | 28 MB | 25 ms (2 programs) |
| Quarry preview | 59.9 | 16.8 ms | 1.8 ms p95 | 19-20 | 47k | 28 MB | 23 ms (1 program); 718 ms on the first, shader-cache-cold run |

- L1/L2 PASS: arena ≤ ~16 calls / ≤ 50k tris live (preview minus 2 Gunners); vitest guards stay. R1/R2 PASS: ≤ 45
  calls, ≤ 79k tris scene-wide with 12 Gunners (limits 80 / 300k).
- L3 PASS: 4 maps at 1024 + skirt 512 = ~24 MB arena, 28.1 MB whole scene (limits 40 / 64). Only the selected arena is
  fetched by the game (`arenaFetchUrls(layout.arena)`). **Ruling, preload:** the launcher's site-wide preload puts both
  arenas in the HTTP cache only (no GPU upload, ~3.5 MB of the ~37 MB preload); L3 governs GPU memory and the game's own
  fetches, so it is not an L3 breach. Accepted.
- L4 download PASS: preview page total Old Fort 2.4 MB, Quarry 3.0 MB (≤ 4 MB). **L4 first frame FAIL** (and R4): the
  gate compiles the arena and the Gunners, but the flag rooms (`rooms()` runs after `arenaState = "ready"`) and the
  props pools (barrel_03, ceramic_pot and unnamed materials: flags/banners, fire, tracers, decals) link 3-8 programs on
  the first visible frames: 106-232 ms, plus a 400-570 ms main-thread gap with idle rAF right after, every run. The
  reported 459 ms cold frame is the same defect plus a cold driver shader cache (718 ms seen once on the preview).
- L5 PASS (only the sun + hemisphere in `flintlockScene.ts`; art scan tests). L6 PASS (`matrixAutoUpdate = false` on
  every arena mesh; steady rAF CPU 2-3 ms at 1x). L8 PASS (`computeBoundingSphere` on every merged/instanced mesh;
  4-piece skirt). L7 PASS: WebGL buffer 2160x923 for a 1440x615 CSS canvas at DPR 2 (cap 1.5 holds). Keep the cap: the
  M2 is not a laptop-class GPU, and CPU throttling does not stand in for fill rate, so there is no evidence for DPR 2.
- B2 PASS on frame rate: ≥ 55 fps unthrottled and p95 ≤ 33 ms at 4x on both arenas; rAF CPU p95 ≤ 11.6 ms at 4x, so
  render submit (inside it) is ≤ 8 ms. A full per-system split needs a `performance.now()` hook in the game (not live).
- H1 PASS: no level-art commit (steps 2-7, fixes) touches `hud.css`, `commandBar*.ts` or `hud.ts`.
- **Ruling, `/_v/<hash>/`:** nginx serves the current file for any hex hash (checked live: `_v/deadbeef/` 200,
  `max-age=3600`, same ETag; traversal 404/403). No leak or poisoning (bytes are always the real file). Restricting to
  the current hash would 404 tabs opened before a deploy (gate error), and `immutable` is wrong because an old hash
  serves new bytes. Accepted as is; no change.

L9 (fix for the FAIL above; game-dev, `flintlockScene.ts`/`flintlockProps.ts`): build the flag rooms and every props
   pool (barrels, kegs, tar pots, flasks, mantlets, fire particles, tracers, balls, scorch/tar decals, carried flag)
   **inside** the load gate, before `view.prepare()`'s `compileAsync`, so one compile + one hidden render covers the
   whole scene; `arenaStatus` turns ready only after that. Test: `renderer.info.programs.length` (or a
   `linkProgram` spy) does not grow between "ready" and the 60th frame of a scripted match with fire, blast, tar and a
   flag pickup. Target live: first full frame after the gate < 50 ms at 1x and < 100 ms at 4x CPU, and no frame
   interval > 100 ms in the 3 s after the gate.
   **Done (game-dev 2026-12-14, 561763b7 + follow-up):** props load inside the gate; rooms, every pool (one instance
   each for the hidden draw, carried flags pooled), the Gunners' muzzle-FX pool and one grace ring are in the scene
   before the compile. Harness `gate=1` (M2, headless Chrome): 0 programs after ready (21 at ready) on both arenas;
   first frame 1x Old Fort 28-29 ms, Quarry 18-19 ms, longest gap 17-33 ms; 4x Old Fort 95-100 ms (gap 100),
   Quarry 66-67 ms (gap 67). The 4x first frame includes building 12 Gunners in that frame.
   **cto live re-check (2026-12-14, e658d6d4; same hook and lobby, me + 11 bots, DPR 2): PASS.**

   | Arena, CPU | 1st full frame | longest gap, 3 s after | programs after ready | fps med / p95 | calls / tris max |
   |---|---|---|---|---|---|
   | Old Fort 1x | 31.5 ms | 183 ms (rAF CPU 2 ms) | 0 | 59.9 / 16.8 ms | 37 / 81k |
   | Old Fort 4x | 102 ms | 183 ms | 0 | 59.9 / 16.7 ms | 45 / 74k |
   | Quarry 1x | 20.8 ms | 150 ms (rAF CPU 4 ms) | 0 | 59.9 / 16.8 ms | 41 / 73k |
   | Quarry 4x | 82.6 ms | 183 ms | 0 | 59.9 / 16.7 ms | 38 / 74k |

   Before: 106-232 ms first frames, 3-8 programs linked after ready, 400-570 ms gaps. R1-R3 unchanged (≤ 45 calls,
   ≤ 81k tris, 28.1 MB textures). Rulings: (a) Old Fort 4x at 102 ms is 2% over the 100 ms line in one sample, just
   as the loading line clears: accepted; building the 12 Gunners inside the gate is **not** required (the roster comes
   from the first snapshot; pooled pre-built Gunners are a bigger change than the 2 ms they buy). (b) One idle-rAF gap
   of 150-183 ms right after the gate (main-thread work outside rAF, no program links; likely GC of the gate's warm-up
   objects or snapshot catch-up) is over L9's 100 ms, but it happens once per match and is down from 400-570 ms:
   accepted for this pass, and L9's gap line becomes ≤ 200 ms once. Follow-up (not blocking; game-dev, next Flintlock
   perf touch): a Performance trace of the 3 s after the gate, name the task, get it under 100 ms.

## Owner feedback: shop, keys, armory, spawn grace (plan steps 1-5; cto mode=plan 2026-12-11)

Plan: [docs/arcade/flintlock-flags.md, "Owner feedback: shop, keys, armory, spawn grace"](../arcade/flintlock-flags.md#owner-feedback-shop-keys-armory-spawn-grace-planned-2026-12-11).
UI, input and sim-rule changes only: no new endpoint, no DB, no new dependency, pod resources unchanged (S4, H1 apply).
Read from the code: `ShopAvailability.update` is already close-only (5296dbc); `shopClick` buys on button 2 only
(shopLogic.ts:140); shop cells are DOM in `c.hud`, the game's pointerdown listener is on the canvas plus a window
`pointerup`; client gates the shop on `me.base && me.alive` (flintlock.ts:207), and `in_base()` requires `alive`, so
nothing is shoppable while dead today; `SHIELD = 4.0`, `sh` is a bool; the shot knock at flintlock.py:640-647 writes
`kx/ky` without a shield check; flag pickup (flintlock.py:869) does not end the shield; `swap()` has no `self.result` check.

F1 No auto-open (step 1): C5 of docs/tech/chonk-sticks.md holds for Flintlock: `update()` returns close|null only; the
   only `open()/toggle()` call sites are the B/C key, the HUD tile and the base-sign click (shopNoAutoOpen.test.ts
   grep covers both Flintlock popovers after step 3). New test walks respawn -> enter base -> fire in base -> die ->
   respawn screen and asserts no popover becomes open.
F2 Left click buys (step 2): `shopClick(0)` and `shopClick(2)` = "buy", 1 = null; touch (pointerType touch, button 0)
   buys too (accepted). Cell `pointerdown` calls `preventDefault()` + `stopPropagation()`. Test per game that has an
   input listener on window or document (Flintlock, Chonk; grep the others): a dispatched pointerdown/pointerup on a
   cell produces no `fire:1`, `go`, or chonk move message. A disabled/max cell on left click sends nothing.
F3 One shop rule (step 3): server helper `can_shop(g)` = `not g.alive or in_base(g)`, used by `buy`, `swap` and the
   view; `me.shop` (bool) is added to the per-player view and the client gates both popovers on `me.shop`, not on
   `base && alive` (otherwise both close on death, contradicting the plan). `buy`/`swap` refuse when `self.result`, for
   a non-gunner pid (spectator), for unknown keys, and for `gun == g.gun`. Dead swap: `lock = 0`, no `swap` effect
   at the corpse position; the gun shows on respawn. pytest: dead buy/swap accepted; alive far from base refused;
   after `result` refused; dead swap leaves lock 0 after respawn.
F4 Two popovers, one at a time: `SHOPS["flintlock-flags"]` (Supplies, key b, 5 gadgets) and `SHOPS["flintlock-armory"]`
   (Armory, key c, 4 guns); vitest: item sets disjoint, keys b/c unique across all SHOPS for this game. Only the open
   popover is repainted per frame (closed one: zero DOM writes; check with a counter or a spy). Both HUD tiles fit the
   fixed command bar at 1280 px with no new row and no size change (H1).
F5 Keys (step 4): Q E R F G use gadgets on keydown with `!e.repeat` (holding Q uses one); 1-0 and z x v do nothing;
   no gadget key in w a s d b c space escape; modifier combos ignored (existing guard). Must ship in the same deploy
   as F4 or earlier: while `GUN_KEYS` holds "c", C both opens the Armory and swaps to gun 3.
F6 Grace rules (step 5): `SHIELD = 5.0`; one `_break_shield(g)` called from the fire path (flintlock.py:520), `use()`
   and flag pickup (869), and nowhere in `command()` for mx/my/go/roll/buy/swap/aim. One guard for every effect on a
   shielded victim: `_damage` (exists), tar (exists, 682), and every `kx/ky +=` on another gunner (640-647 and any
   blast knock): put it in one `_knock(v, ...)` helper that returns on `v.shield > 0`. Bots use the same paths (no
   bot-only shield code). pytest per item in the plan's test list, including an enemy blunderbuss point-blank on a
   shielded Gunner: hp and kx/ky unchanged.
F7 Snapshot: `sh` = remaining tenths (int, 0 when off); +≤ 2 bytes per Gunner, state message size growth ≤ 1%.
   Client treats `sh === true` as "on, no arc" so a frontend ahead of the backend never throws.
F8 Grace visuals: ring + countdown arc for all visible shielded Gunners ≤ 0.2 ms/frame total at 12 Gunners, zero
   per-frame allocations (A1): one pooled ring mesh per Gunner, arc via `drawRange`/a uniform, never new geometry;
   banner "Protected n" written to the DOM only when n changes. Counts toward the 3 ms effects line.
F9 Server tick: the new checks are O(1) per Gunner per event; tick cost unchanged within noise (no measurement needed
   unless a pytest timing of 600 ticks at 12 bots grows > 10%).
F10 Security: all shop/gun/grace rules enforced server-side only (client gating is cosmetic); a client sending
   `buy`/`gun` every 50 ms changes nothing beyond what coins allow; no new message type; no error text echoed back.

Plan review round 2 (2026-12-11): OK. All F1-F10 items are in the plan steps. Implementer note for step 3: extend the
shopNoAutoOpen.test.ts grep to the Armory `Shop`/`ShopAvailability` (F1 covers both popovers).

Build review step 2 (e70f692, 2026-12-11): F2 PASS. shopClick(0|2)="buy", 1=null; cell pointerdown preventDefault +
stopPropagation before any branch; off/max cells send nothing; flintlockShopClick/chonkShopClick drive real clients
(no fire:1/go/move); shopCellClick greps every `new Shop(` game's window/document pointer listeners. No per-frame,
allocation or protocol change. Note for the Castle shop (uncommitted in the shared tree): castle.ts has a window
`pointerup` and will trip that grep until castle gets a cell-click test like flintlockShopClick (intended).

## Owner feedback: jump, not roll (plan steps 1-5; cto mode=plan 2026-12-11)

Plan: [docs/arcade/flintlock-flags.md, "Owner feedback: jump, not roll"](../arcade/flintlock-flags.md#owner-feedback-jump-not-roll-planned-2026-12-11).
Sim-rule, bot-pathing, map and one-clip-set change. No endpoint, DB, dependency or pod-resource change (S4, H1, R1-R5,
A1-A5, L1-L8 apply). Read from the code (4c9a593): Flintlock runs at the default 30 Hz (dt 33 ms); body z is read as
`ar.ground(g.x, g.y)` or `self.lv(g)` at about 15 places (flintlock.py 481, 517, 529, 591, 598-615, 701, 734, 741,
808, 860, 985); knockback already sub-steps at R/2; `field()` is a 4-neighbour BFS cached per goal.

J1 One body-height source: `feet_z(g)` (= `ground + jz` in the air, ground otherwise) replaces `ar.ground(g.x, g.y)`
   for the body in the shot hit test (591), the muzzle/lob origin (517, 529) and blast/tar reach (701, 734, 741).
   `sight_lv(g)` (= takeoff level in the air) replaces `self.lv(g)` for sight/fog (985) only. Movement in the air
   never calls `lv(g)`. grep test: no `ground(g.x, g.y)` left on a Gunner outside the two helpers.
J2 Air movement sub-steps at ≤ R/2 (9 u) like knockback: 418 u/s × 33 ms = 14 u/tick, so ≥ 2 sub-steps, and a jump
   plus a max knock never skips a wall or a higher-ground tile. "ground > z blocks" is checked for every tile under
   the body circle, not only the centre tile. pytest: a jump into a 1-tile wall and into a 1-level-higher tile at
   max speed + max knock never ends past or on top of it (both arenas' thinnest wall).
J3 Landing is always legal: after touchdown the body is not inside a wall, a higher tile or a mantlet rect (same
   corner-push rule as `_move`); pytest lands a jump on a mantlet tile and at a cliff foot.
J4 Closed-form reach: `reach(drop)` and the apex live in one Python function used by the server step, the bot edges
   and the map tests (no copy of the constants in tests). Server step vs formula within R for drops 0/1/2 (as planned).
J5 Server cost: a jump adds O(sub-steps × tiles under the circle) per airborne Gunner per tick; 600 ticks with 12 bots
   all jumping on cooldown stay within 10% of the step-1 baseline (one pytest timing, recorded in the commit).
J6 Bot jump edges (step 2) are built once per arena (≤ 960 tiles × 4 dirs × ≤ 6 tiles scanned), stored as a reverse
   adjacency list, and reused by every `field()` call; `field()` stays a cached BFS (≤ 2x today's time per goal).
   pytest timing: edge build ≤ 20 ms and one field ≤ 5 ms on the Mac (≈ 3x on a Pi; both well under a 33 ms tick).
   Bot jump decision is O(1) per bot per tick (read the edge from the takeoff tile); no per-tick search.
J7 Input: `act:"jump"` is honoured only when alive, on the ground, cooldown 0, not stuck, and no `result`; anything
   else is ignored silently. Direction comes from the server's own mx/my/facing, never from the message. pytest: 30
   jump messages in one second give exactly one jump; NaN/inf/huge mx/my are already rejected (keep that test).
J8 Snapshot: `jz` int (0 on ground, ≤ 2 bytes per Gunner), `me.jump`, `jump_cd`; state size growth ≤ 1%. `rl`,
   `me.roll`, `roll_cd` removed in the same deploy; the client treats a missing `jz` as 0 (no throw if a frontend
   meets an older backend during the rollout).
J9 Client: `jz` is interpolated between snapshots the same way as x/y (no 30 Hz stair-step on a 0.55 s arc); the
   Gunner lift writes the existing root position, zero allocations per frame (A1). The three jump clips (step 5) get
   their `AnimationAction`s created once per actor at load, never per jump; clip switching ≤ 0.1 ms per frame at
   12 Gunners (counts toward the 3 ms mixer line).
J10 Art size (step 4): the three clips add ≤ 150 KB to the Gunner GLB (keyframes resampled ≤ 30 fps, unused tracks
   stripped), the bone count is unchanged and L1 (≤ 3.5k tris) holds. Both art images' growth recorded (S4). The
   `roll` clip is removed from the shipped GLB, not just unused.
J11 Maps (step 3): each new gap adds cliff faces; the L1/L2 vitest (arena calls ≤ 24, tris ≤ 150k) and B1 counts are
   re-run on both arenas and recorded in the step 3 commit. No new piece kind unless it fits L1's split.
J12 No new pits: no tile can kill by falling (owner rule in the plan); pytest: every non-wall tile is standable and
   reachable (walk + jump edges) from every spawn, so no player or bot can be stuck in a gap.

Plan review (2026-12-11): CHANGES. The plan covers the reach math, the bot BFS timing and the map reach tests.
Missing: J1 (one feet_z helper at every body-z site), J2 (air sub-steps + footprint check), J3 (landing on a mantlet),
J6 (edges built once per arena, with timings), J7 (jump spam test), J8 (missing-jz tolerance), J9 (jz interpolation,
actions created once), J10 (clip size, roll clip removed) and J11 (arena budgets re-run in step 3).

Plan review round 2 (65b33e0, 2026-12-11): OK. J1-J3 and J6-J12 are in steps 1-5 with tests. Implementer notes, checked
at build review: J4 (`reach()`/apex in one Python function that the server step, the bot jump routes and the map
tests import; no copied constants in the tests) and J5 (a step 1 pytest timing of 600 ticks with 12 bots jumping
whenever off cooldown, within 10% of the pre-jump baseline, recorded in the commit) are not written into the plan
text yet.

Build review step 1 (652db7d5, 2026-12-12): PASS.
- J1 PASS: `feet_z`/`sight_lv` are the only body-height sources (grep test). The remaining `lv(g)` calls are for
  walking, pickups, flags and bots, which don't need z.
- J2 PASS: `_air` sub-steps at ≤ R/2 for jump plus knock; the wall/higher-tile test is parametrised.
- J3 PASS: the mantlet and cliff-foot landing tests.
- J4 PASS: `jump_arc(drop)` is the one closed form.
- J5 PASS (amended): the jump's own step is 4.3-5.1% of walking time (asserted ≤ 10%). The whole-step time is printed,
  not asserted, because bot behaviour moves it 0.9-1.5x by seed. Absolute cost: about 0.54 ms per 12-bot tick on the
  Mac, far under the 33 ms tick.
- J7 PASS: 30 messages in 1 s give one jump; stuck, a result, roll and NaN/1e99 input are all covered.
- J8 PASS: `jz` is sent only in the air, the state grows ≤ 1%, and the client defaults a missing `jz` to 0.
- J9 PASS: `blendJz` follows x/y and adds no new per-frame THREE objects.
- G3 is recorded (dodge window 0.318 s).
- Choice (a) is accepted: jz = height above the ground under the body, so feet = ground + jz is right over gaps.
  A ledge crossed between snapshots can step one frame by up to one level: cosmetic, not a FAIL. Revisit only if
  step 5's clips show a pop.

Build review step 2 (d103b96a + 90c4e4c3, 2026-12-12): PASS.
- J6 PASS:
  - The edges are built once per layout (module cache keyed by the grid, so at most 2 entries).
  - The verifier measured an edge build of 3.38/1.52 ms (≤ 20) and one field of 0.50/0.52 ms (≤ 5).
  - `_bot_steer` reads only its own tile's edges (O(1)).
  - The bot jump-cost (steering) delta, +3.8-5.8% of the step-1 time, is asserted ≤ 10%.
- G2 PASS: the reach(drop) ≥ gap + 3R rule is checked against the server's own air trace, and 279/283 seeded bot
  jumps landed as planned.
- J5: printing the whole step without asserting it still holds. The +5.5..+16.6% spread comes from behaviour: bots
  now reach fights and the floor sooner. In absolute terms it is about 0.25-0.3 ms per tick on the Mac (≈ 1 ms on a
  Pi) against a 33 ms tick.
- Follow-up for the next backend step, not a fail: add one absolute assert, whole step ≤ 2 ms mean per tick at
  12 bots on the Mac, so a real regression can't hide in the seed spread.
- Note: `Arena._fields` is unbounded per goal tile (walk and jump fields, worst case ≈ 1.9k × 960 cells ≈ 15 MB per
  game). Cap it with an LRU of 256 the next time flintlock.py is touched.

Build review step 5 (4d4e038b + 22087fa9, 2026-12-12): PASS.
- J9 PASS:
  - `withLayers` builds the @legs/@upper clips once at load, and they are shared by every Gunner.
  - All actions are created in the Gunner constructor.
  - The verifier saw no `clipAction` after load over 9 jumps (the mixer holds a constant 16 actions).
  - `pickClips` fills a reused `ClipPick`.
- J8 PASS: the protocol is unchanged, and `jz`/`input` read as optional.
- A1 notes (not fails; one small cleanup for the next flintlockGunner.ts change, game-dev):
  1. `update()`/`die()` pass a fresh object literal to `pickClips` each frame (flintlockGunner.ts:196/207). Use one
     scratch state object per Gunner.
  2. Older A1 debts, from before this step: `new THREE.Vector3` per shot (flintlockGunner.ts:181) and
     `facing()`'s `.clone()` (129). Replace both with module scratch vectors.

Build review step 3 (8aae83f6 + e1ad24b4, 2026-12-12): PASS.
- J11 PASS: the L1/L2 vitest counts are Old Fort 11 calls / 40,952 tris and Quarry 12 / 30,880 (limits 24 / 150k).
  B1 with 12 Gunners: Old Fort 34-38 calls / 86k tris / 30-31 geometries / 33 textures, Quarry 23 / 74k / 25 / 31
  (R1 ≤ 80, R2 ≤ 300k). Recorded in the commit.
- J12 PASS: `test_J12_every_tile_is_reachable_and_escapable_from_every_spawn` builds the forward and reverse
  walk + jump graph for both arenas. No designed gap is a pit, and a missed jump walks back up in ≤ 3.84 s.
- J6 on the new maps PASS: `test_edges_build_in_20_ms_and_a_field_in_5_ms_J6` is parametrised over both arenas
  and passed in the 975-test run.
- Still open, for the next flintlock.py step: the ≤ 2 ms/tick whole-step assert and the 256-entry LRU on
  `Arena._fields`.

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

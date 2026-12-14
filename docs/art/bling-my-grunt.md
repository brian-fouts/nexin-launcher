# Bling My Grunt: ground dressing for the bigger yards (art brief)

> Art-director brief, 2026-12-11, for plan step 6 of
> [docs/arcade/bling-my-grunt.md](../arcade/bling-my-grunt.md#owner-feedback-2026-12-11-space-one-garage-per-screen-scoreboard-leader-no-bouncer-planned-2026-12-11)
> (tech B11, B13 in [docs/tech/bling-my-grunt.md](../tech/bling-my-grunt.md)). Code: `paintGround` / `packedDirt` /
> `rimImage` / the pillarbox bands and minimap in `arcade-frontend/src/games/bling.ts`, tile maths in `blingMap.ts`,
> grass/dirt tiles in `chonkArt.ts` (shared with Chonk Sticks: change Bling's ground through Bling-only functions, so
> Chonk Sticks does not move under this step). Deploy `arcade-frontend`.

## What it should look like

The step 5 maps are big (SIZE 3750-7950) and today are one grass pattern and one dirt pattern repeated every 256
units: fully zoomed out the grass shows a 5 x 5 wallpaper of the same tufts and flowers, and the yards' pale stones
read as snow. Goal: a **worn, lived-in meadow between walled orc yards, late morning, dry weather**. Open ground is
uneven grass with drier and lusher patches, the odd bare earth scar, stone clusters and weeds; yards are trampled
earth with boot scuffs, cart ruts, straw and a little debris; paths are packed earth. Realistic rendering of a fantasy
world (docs/art/README.md): photo-scanned CC0 detail, no cartoon outlines, no candy greens.

## Palette and materials

- **Grass:** keep Grass004 (ambientCG) as the base but pull the overlay green down toward a muted olive-sage
  (no neon). Macro variation at 800-3000 units: drier yellow-ochre patches, darker lush hollows, value range of the
  variation about ±0.06 grey-level. Matte (roughness ~0.9, no sheen). Flowers stay rare and small; never a regular
  pattern of yellow dots.
- **Yard earth:** the dirtTile brown ramp stays; its small pale stones go (they are the "snow"). Stones come back as
  dressing: **clustered** (3-12 stones per cluster, sizes mixed, one or two bigger ones with smaller around them),
  stone value no lighter than the dry-dust end of the ramp (#9e805a-ish) plus a 1-2 unit contact shadow, never
  isolated bright single specks spread evenly.
- **Paths:** keep step 5's packed dirt and centre rut; may gain faint wheel ruts and boot scuffs **inside** the path
  only if they stay subtle (≤ 0.08 alpha over the path); no stones, tufts or debris on a path.
- **Dry weather:** nothing wet or glossy; no puddles this step.
- **Pillarbox / letterbox bands** (superseded 2026-12-14, fix round 1: no bands; the map fills the view at every zoom
  and aspect, min zoom follows the view's long side, owner rule "no unused screen space"): dark weathered stone (Rock035 under a dark grade, #26 25 23 → #1a1918, as
  docs/art/arcade-hud.md) with a **forged iron edge** on the side facing the play view: 3-4 px bevel, gunmetal
  #3d3f42, top/inner highlight #6b6e72, outer shadow #0c0c0c, small rivets every ~120 px. Today's 2 px #4a4238 line
  is too weak to read as a frame. Baked once per band size, drawn as ≤ 4 drawImage a frame.
- **Minimap view rectangle:** bone #e4dac4 (1.5 px) or aged brass #b8913f, not pure white; it must stay readable
  over grass, dirt and the fog.

## Light

Same sun as the building sprites (castleKitGeometry.ts bake rig: `DirectionalLight` at (-4, 8, 5), warm #fff7ee,
hemisphere sky #dfeaf7 / ground #5d6b3c). Every dressing stamp is rendered with this rig, so its lit side and its
contact shadow point the same way as a Garage's baked shadow. Check against a Garage sprite in the same screenshot;
if `drawRock`'s wall shadow (+7, +9) disagrees with the sprites, bring it in line too. Soft shadows, no hard black.

## Scale (grunt = 80 units tall, about 2 m, so 40 units/m)

| Thing | World size (units) | Notes |
|---|---|---|
| pebble | 2-6 | only inside clusters |
| stone in a cluster | 6-18 | the biggest of a cluster ≤ a grunt's boot-to-knee (~20) |
| grass tuft / weed clump | 12-30 across | flat top-down render, soft edge, not a bush |
| bare-earth scar, scuff, straw litter | 40-160 | low contrast decal |
| cart/wheel ruts in yards | 6-10 wide, 80-300 long | paired, faint |
| debris (broken stave, splintered plank, bone, old cartwheel half sunk) | 15-40 | yards only, rare |

Nothing taller-looking than a grunt's knee: no boulders, logs, bushes, trees or anything that reads as blocking
(the nav does not know about dressing). Textures at true world scale (README "Ground textures at true world
scale"): a stamp's source keeps its real size in units at every LOD.

## Placement (deterministic, world-anchored, seam-free)

- Placement comes from a world-space hash on a coarse grid (e.g. 128-unit cells; Poisson-ish jitter, cluster
  seeds), never per tile, so every LOD and every tile agrees and the overview matches.
- A stamp that overlaps a tile edge is drawn in every tile it overlaps (query by stamp bounding box + margin), so
  tiles meet with no cut stamps (step 5 already bakes a 2 px overlap).
- **Exclusions:** road polygons + 24 units; each gate's apron (gate width 170 + 40 each side, 220 units out and 120
  in); walls + 20; Garage footprint (450 x 500); the map edge rim. Dressing inside a yard is sparser than outside and
  keeps the area round the Garage and between the gates mostly clear (that's where grunts crowd).
- **Density by LOD:** stamps under ~3 screen px at the tile's LOD are skipped (clusters drawn as one stamp
  survive); the overview (< 0.5 px/unit) and the minimap get no dressing.
- **Grass-wedge notch:** where routes leave the same gate and split (seen on the east gates in the step 5 review),
  a thin grass wedge pokes into the fork and reads as a glitch. Fill the fork: where two road polygons diverge within
  ~250 units of a gate, the gap between them closes as packed dirt (a worn apron), so the split starts as one wide
  trodden area and the grass returns only where the gap is ≥ ~60 units wide.

## Sources (allowed only)

- **Poly Haven CC0 models, rendered top-down** with the bake rig above to transparent sprites: rock and moss-rock
  sets, grass/weed clumps, dandelion-type weeds, small stumps or roots for flat debris (browse
  https://polyhaven.com/models/nature and https://polyhaven.com/models?c=rocks; credit each by model page URL).
- **ambientCG CC0** photo textures cut with soft alpha masks as decals: Gravel*, Ground*, Grass* (a second grass
  for the macro patches), straw/leaf litter (https://ambientcg.com/list?category=Gravel etc.).
- Wood debris may reuse the arcade's existing CC0 wood (Poly Haven) if graded to weathered grey-brown.
- **Not allowed:** Kenney (cartoony), hand-painted or AI-generated sprites, code-drawn coloured dots standing in for
  stones or flowers.
- **One atlas** `arcade-frontend/public/art-textures/bling/ground-dressing.webp` (or .png) ≤ 1024 x 1024, ≤ 1 MB,
  plus a frame JSON; a macro-variation image (≤ 256 px) and a second grass (≤ 512 px) count in the same 1 MB total.
  `CREDITS.txt` beside it and a line per source in `matchmaker-frontend/src/pages/creditsData.ts`.

## Performance (CTO, B11/B13; the verifier measures)

Dressing is stamped into the ground tiles at bake time: zero extra draw calls a frame. Each tile bake (grass +
macro + roads + yards + dressing + walls) ≤ 8 ms at 4x CPU throttle, ≤ 1 bake a frame. Stamps are plain `drawImage`
from the one atlas (a `setTransform` for rotation is fine): no per-stamp paths, gradients, shadowBlur or filters.
Cap ~250 stamps a tile at any LOD. Step 6 perf record re-runs the 8-base throttled pan (ring8, 1280x720 and
2560x1080, min zoom, 4x throttle): ≥ 30 FPS and **no frame > 50 ms**.

## Stays temporary

Grunt, Garage and building sprites; fog; the HUD outside the pillarbox bands and the minimap rectangle. Seasonal
or weather variants are not this step.

## Review images (artist sends, art-director judges; nothing animates, stills are enough)

Live arcade (or local build), 8-base ring8 match with bots, headless Chrome muted:
1. 1280x720, min zoom, over your own base. 2. 1280x720, min zoom, over open ground between two bases.
3. 2560x1080 min zoom over open ground. 4. Max zoom at a gate with a grunt standing on the path and a cluster near
it (scale + sun). 5. Max zoom crop across a tile boundary (outlined in the report) inside a yard and on grass.
6. The east-gate fork from step 5 at max zoom. 7. A wider-than-21:9 window (e.g. 2880x1080) showing both pillarbox
bands. 8. Minimap crop with the view rectangle. 9. A greyscale measurement: mean grey of each of the 10 team
colours as rendered on a grunt/roof vs the grass, yard earth and path (table). Plus the perf numbers.

## Done means

1. **(a) Flat detail, not obstacles:** dressing reads as ground texture (no stone, tuft or debris looks like a unit,
   a pickup, a building or a blocker); nothing on any path, gate apron or wall; Garage area clear.
2. **(b) Scale and sun:** at max zoom next to a grunt, stones and tufts match the scale table; every stamp's light
   and shadow point the same way as the Garage sprite's baked shadow.
3. **(c) No repeat:** at min zoom, 1280x720, over open ground, no tile-sized repeat, grid or wallpaper of identical
   tufts/flowers is visible; drier and lusher patches vary across the view.
4. **(d) Team colours:** each of the 10 team colours is ≥ 0.10 grey-level from grass, yard earth and path on the
   rendered frame (table); if one fails, the ground value moves, never the team colour.
5. **(e) No seams:** no cut stamps, step or line at tile boundaries at any LOD; overview fill-in while tiles bake
   does not pop to a different colour.
6. **(f) Assets:** one atlas ≤ 1024², all new ground art ≤ 1 MB, every source CC0 from Poly Haven or ambientCG,
   `CREDITS.txt` + creditsData.ts lines committed; no Kenney.
7. **Pebbles clustered:** no evenly spread pale specks anywhere ("snow" gone); stones sit in mixed-size clusters
   with contact shadows.
8. **Grass reads as grass:** muted olive-sage, not neon; flowers rare and irregular.
9. **Pillarbox:** the bands read as dark stone in a forged iron frame (bevel + rivets) at 2880x1080, not a thin line.
10. **Minimap rectangle:** bone or brass, readable over grass, dirt and fog.
11. **Fork:** no grass wedge pokes into a path split near a gate; the split starts as one worn apron.
12. **Perf:** tile bakes ≤ 8 ms at 4x throttle, ≤ 1 a frame; 8-base throttled pan with no frame > 50 ms, ≥ 30 FPS.

## Art-director review, live 2026-12-14 (plan open-work-2026-12-14 step 4): FAIL

Live arcade-frontend 195fcf25faf2, 8-player ring8 (1 alias + 7 bots), headless Chrome --mute-audio, 1280x720 and
2880x1080, start zoom (= min zoom), max zoom, panned over own yard, gate and open ground.

- (a) Flat detail: PASS. Nothing reads as a unit, pickup or blocker; paths, gate aprons, walls and Garage area clear.
- (b) Scale/sun: PASS on scale (gate stone cluster and weeds well under knee height next to grunts); stamp light
  direction not readable at the stamps' size in the recordings.
- (c) No repeat: PASS (no tile wallpaper of tufts or flowers). But the **yard earth at game zoom is a soft brown
  cloud noise** with no visible scuffs, ruts, straw or debris: the "trampled, lived-in yard" of this brief does not
  read. Outside your own sight the fog darkens the grass so far that the dry/lush patches are invisible.
- (d) Team colours: not measured (no greyscale table on the live frame); red and blue read clearly against all grounds.
- (e) Seams: PASS, none seen at either zoom.
- (f) Assets: PASS. One 114 KB atlas, CREDITS.txt, creditsData lines, CC0 Poly Haven/ambientCG only.
- 7 Pebbles clustered: PASS where visible (stone clusters near the east gate); no even pale specks.
- 8 Grass: PASS, muted olive; weeds/flowers sparse and irregular.
- 9/owner rule: **FAIL**. Dark stone side bands still frame the map at the start zoom: ~122 px each side at 1280x720,
  ~495 px each side at 2880x1080. Owner rule "no unused screen space" overrides this brief's pillarbox section: the
  map must fill the canvas at every zoom and aspect (min zoom follows the view's long side, no bands).
- 10 Minimap rectangle: FAIL, still reads pure white, not bone/brass.

Fixes: (1) game-dev: remove the pillarbox bands, map fills the view at every zoom/aspect; (2) game-dev: minimap
view rectangle bone #e4dac4 or brass #b8913f; (3) artist: yard dressing visible at game zoom (scuffs, paired cart
ruts, straw, a little debris at the brief's sizes, ≤ 250 stamps/tile) so the yard reads as trampled earth, not cloud
noise; (4) artist/verifier: the check (d) greyscale table on a live frame.

## Artist, fix round 1 (fixes 3 and 4), 2026-12-14

**Fix 3, yard dressing.** The old yard decals were faint soft blobs (scuffs alpha ≤ 0.42, straw in the earth's own
colour) and could only land in the four small yard corners. New atlas frames (atlas 1024 x 640, 171 KB): boot scuffs
`sf2-4` (10-14 drag marks 16-28 units long and boot prints in a walking direction, with kicked-up dust lips; Ground048),
paired cart ruts `ru1-2` (gauge 44, each groove 6.6-10 units wide with light berms, 180-300 long; Ground048), straw
`st2-3` (ThatchedRoof001A fibres cut by luminance, tossed in turned forkfuls, pale dry straw), planks `pl0-3`
(weathered_planks, one board, 22-38 units, lit by the bake sun with a contact shadow up-right, baked in 4 orientations,
never turned). Placement: scuffs, straw and ruts may also lie on the trodden CLEAR ground in the lanes and round the
Garage (`YARD_FLAT`), never under the Garage (now BLOCK), on an apron or a wall; ruts run on the middle line of the
band between wall and Garage so tracks join up instead of cross-hatching; stones and debris stay in the corners.
Tests: every yard of every layout gets ≥ 6 scuff patches, ≥ 1 straw, ≥ 1 rut pair, ≤ 8 debris; a rut's whole body
stays off walls, the Garage and gates; ≤ 250 stamps a tile still holds.

**Fix 4, check (d) table.** Local frame of the real client replaying a real ring8 server game
(arcade-frontend/tools/bling-ground-review, 1280x720, game zoom 0.49 px/unit, max zoom 0.72 px/unit). Grey =
0.299 R + 0.587 G + 0.114 B. Team colour = mean of the team-hued pixels of the Garage sprite (roofs, flags, trim) as
rendered at max zoom, each colour put on the reviewer's Garage in turn. Grounds = mean over the game-zoom frame,
"lit" within 700 units of your Garage (no fog), "fog" the whole frame.

| Team | Roof grey | Δ yard earth .228 | Δ grass lit .143 | Δ path lit .178 | Δ grass fog .110 | Δ path fog .125 |
|---|---|---|---|---|---|---|
| 0 red #d62828 | .243 | **.015** | .100 | **.065** | .133 | .118 |
| 1 blue #2f6fdf | .277 | **.049** | .134 | **.099** | .167 | .152 |
| 2 green #1f8a3c | .275 | **.047** | .132 | **.097** | .165 | .150 |
| 3 yellow #f2c230 | .582 | .354 | .439 | .404 | .472 | .457 |
| 4 orange #f07a1a | .432 | .204 | .289 | .254 | .322 | .307 |
| 5 purple #7b3fc4 | .253 | **.025** | .110 | **.075** | .143 | .128 |
| 6 cyan #22b8cf | .420 | .192 | .277 | .242 | .310 | .295 |
| 7 pink #e0469b | .354 | .126 | .211 | .176 | .244 | .229 |
| 8 bone #efe9da | .802 | .574 | .659 | .624 | .692 | .677 |
| 9 lime #a4d11f | .537 | .309 | .394 | .359 | .427 | .412 |

Result: **(d) FAIL** for red, blue, green and purple on yard earth (and lit path; red's grass margin is exactly .100).
As rendered, the shaded roofs sit .10-.15 below the colours' flat greys, so the earlier "≥ .10" estimate does not hold.
No single earth value clears all ten (teams span .24-.80): the earth would need ≤ .14 (as dark as the grass) to clear
the four dark teams. Art-director decision needed (darker earth and paths, or measure on the grunts' team cloth
instead of the roofs); nothing changed for (d) in this round.

## Art-director review, fix round 1, 2026-12-14: FAIL

Live arcade (r=cf098e6795f5, 1280x720, canvas 1280x435) for the game-dev fixes; artist's local frames
(/tmp/bling-art-review, 9eba8b58, not deployed) for the yard dressing.

- Side bands: **PASS** live. The map fills the canvas at every zoom; no stone bands.
- Minimap view rectangle: **PASS** live, pale bone, readable over grass, earth and fog.
- Yard dressing: much better. Boot-print scuffs, straw forkfuls and planks now read at game zoom as a trampled,
  used yard, and the planks' light matches the Garage. **FAIL on the cart ruts:** the pairs meet at hard right
  angles in the yard corners (after-game-zoom NW, after-max-zoom-nw), so they read as a drawn rectangle frame or
  fence footing, not as wheel tracks, and they are the darkest marks in the yard. Carts turn on curves.
- Check (d): decision. Roofs are framed by the Garage's own grey stone, so they are no longer measured against the
  floor; (d) is measured on the grunts' team cloth (what stands on the earth), and docs/art/README.md now says so.
  The earth stays as it is (darkening it to ≤ .14 would make the yard the same value as the grass). Where a grunt
  cloth colour is < 0.10 from earth, path or grass, its dye shifts lighter or darker within its hue (dye-pair rule);
  no rings or outlines.
- Min zoom at wide canvases: **FAIL**. At 1280x720 (canvas 2.94:1) the start zoom shows the yard's east and west
  gates but cuts off the north and south walls and gates, so a player can't see two of their four gates without
  panning, and the wheel won't zoom out further. Removing the bands must not cost the yard view.

Fixes: (1) game-dev: min zoom fits the yard height (PLOT + 100 = 1050 units) into the canvas height at any aspect
up to the 3.0 clamp; the extra width just shows more meadow (no bands); keep the tile bake/perf budget and give bots
the same box (bots perceive fairly). (2) artist: ruts curve (turn radius ≥ ~150 units, no right-angle joins), break
up along their length, alpha ≤ ~0.5 of today so they stay "faint"; one or two curving pairs per yard, not a frame.
(3) artist: the (d) table on the grunts' team cloth (10 teams vs earth, path and grass, lit and fog); any team
< 0.10 gets its dye lightness shifted (same hue), not the ground.

## Game-dev, fix round 2 (min zoom), 2026-12-14

Min zoom (blingMap.ts `fillZoom` / `viewLong`) now shows the whole yard height (1050 units) at every aspect up to 3.0:1:
the widest view is max(2.37 x view_short, 3.0 x 1050) units, the extra width is meadow, no bands. At 1280x720 (canvas
2.94:1) a zoom 1.0 map now shows ~3150 x 1071 units (was ~2607 x 887). Trade, per the yard-height rule: past 2.37:1 on
the zoom 0.9 / 1.0 maps a neighbour's Garage can show at the side edge (tech B8 "one Garage per screen" holds up to
2.37:1, and on the zoom 0.8 maps at any aspect). Tile bakes: pickLod still caps at MAX_TILES (tested). Bling bots use
no screen box (they act on fog sight and Garage HP), so nothing server-side changes.

## Artist, fix round 2 (ruts, check d on the grunts), 2026-12-14

**Ruts.** The straight `ru1-2` are gone. New `ra0-1` (Ground048, CC0): a pair of grooves (gauge 44, 6.6-10 wide)
turning a quarter circle of radius 155-165 with short faded lead-ins, broken up along their length by gaps, alpha
0.38 groove / 0.16 berm (half of round 1). `yardRuts`: one or two per yard (hash of the plot), each on the middle
line of the bands round one Garage corner; two always take opposite corners, so they never close into a frame.
Tests: 1-2 per yard, radius ≥ 150, the whole body (both grooves, berms, lead-ins) off walls, Garage and gates.

**Check (d) on the grunts.** The grunts carry no team cloth: their team mark is the foot ellipse drawn in the team
colour under each model (bling.ts), so that is what was measured. Local frames of the real client after the game-dev's
min-zoom change (714c8f5b), max zoom, the reviewer's 6 grunts stood on each ground in turn, each team colour in turn.
The team-hued pixels of the marks were averaged, with grey = 0.299 R + 0.587 G + 0.114 B. Ground greys at game zoom:
yard earth .229, path .191, grass .146 in your sight; fog: earth .104 (a neighbour's yard), path .112, grass .103.

| Team | Mark on earth | Δ earth | Mark on path | Δ path | Mark on grass | Δ grass | Δ fog (min) |
|---|---|---|---|---|---|---|---|
| 0 red (dye #e23c3c) | .387 | .158 | .386 | .195 | .378 | .232 | .275 |
| 1 blue | .397 | .168 | .395 | .204 | .394 | .248 | .285 |
| 2 green | .379 | .150 | .380 | .189 | .368 | .222 | .265 |
| 3 yellow | .630 | .401 | .605 | .414 | .597 | .451 | .485 |
| 4 orange | .476 | .247 | .467 | .276 | .462 | .316 | .350 |
| 5 purple | .376 | .147 | .376 | .185 | .376 | .230 | .264 |
| 6 cyan | .525 | .296 | .527 | .336 | .524 | .378 | .412 |
| 7 pink | .492 | .263 | .492 | .301 | .492 | .346 | .380 |
| 8 bone | .905 | .676 | .912 | .721 | .908 | .762 | .796 |
| 9 lime | .598 | .369 | .593 | .402 | .543 | .397 | .431 |

Before the dye shift, red #d62828 measured .315 on earth (Δ .086, FAIL; anti-aliasing of the 2.5 px stroke ate .046
of its flat .361). Fix per README: the red mark is now #e23c3c, the same hue, lighter (`MARK_DYES` in
blingGround.ts). No ground value changed, and no ring or outline was added. **(d) PASS**: the smallest margin is .147
(purple on earth).

## Art-director review, fix round 2 (final), 2026-12-14: PASS

Artist's local frames (/tmp/bling-art-review/round2; 714c8f5b + 4169d3bd, not yet deployed).
- Min zoom: PASS. At 1280x720 the whole yard (all four walls and gates) fits with meadow either side; no bands.
- Ruts: PASS. One or two soft curving pairs per yard read as cart tracks, fainter than the boot scuffs, no frame.
- Yard: PASS. Scuffs, straw, planks and curved ruts make a trampled, lived-in yard at game and max zoom; nothing
  reads as a blocker; walls, aprons and paths clear.
- (d): PASS on the grunts' existing foot ring (grunts have no cloth); smallest margin .147; red's ring lightened
  within its hue (#e23c3c), ground unchanged, no new indicator.
- Neighbour Garage at the view edge on > 2.37:1 for zoom 0.9/1.0 maps: accepted (more map, no bands).
Verifier checks the same views live after the deploy.

# Art brief: Castle Squabble + Bling buildings and paving

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#steps), step 6 (paving only), step 8 (quick fix),
> step 9 (castle style). Written 2026-12-09 (art-director, mode=brief). Tech limits:
> [docs/tech/feedback-2026-12-08.md](../tech/feedback-2026-12-08.md) D2 (paving), D3 (buildings).
> Code read: castle.ts (frame), castleBuildings.ts (bake), castleBuildingsLogic.ts (RECIPES/MODELS/TINTS),
> castleSprite.ts (main castle), castleGround.ts (`cobbleTile`), stoneShader.ts, bling.ts (bases/builds).
> No live screenshot this pass (browser extension did not answer; the realistic .glb models come from the private
> art image, so a local run bakes only the kit fallback). Causes below are from the code.

## Owner's words (every point is a Done-means item below)

1. "the new towers have transparency issues"
2. "the middles of these outlines [are] a different color from the grass ... it just makes them look like stickers"
3. "the intentional stencil is also bad"
4. "there is like a filling in some of these that doesn't look good"
5. "there is also a colored dot on buildings. never asked for that. take it off"
6. "you shouldn't be modifying the buildings to make it obvious who owns it unless you are using a shader to change
   the pigment slightly"
7. "the main castle is still better than the fortress. id rather you make stuff in the castle style than the
   fortress style"
8. "The bricks are far too large compared to the buildings. 4 bricks is like as big as a tower. scale these way
   down, and make them grey instead of brown. all of the buildings are brown"

## Causes found (code) and the fix for each

| # | Complaint | Cause | Fix (step) |
|---|---|---|---|
| A | Sticker: middle differs from grass | castleBuildings.ts ~89-97: every Castle Squabble building is baked standing on a **grey stone slab** (`BoxGeometry(side,0.1,side)`, `#9a948a`, side ≥ 1.25 kit tiles ≈ 65 game units, i.e. wider than the 60-unit cell) | Delete the slab. Buildings stand directly on the map ground (8) |
| B | "Intentional stencil" | Same place: a **team-coloured trim box** 0.08 wider under the slab = a red/blue outline round a grey square | Delete the trim mesh (8) |
| C | Halo / sticker edge | castle.ts ~237 and bling.ts ~333: a **2D black ellipse** (`rgba(0,0,0,.25/.3)`) drawn under every building, offset (+4,+6) / (+6,+12), bigger than the footprint, not shaped like the building | Delete the 2D ellipses. Bake the shadow into the sprite: a `ShadowMaterial` ground plane (opacity 0.35) catching the bake sun's shadow, so the shadow has the building's shape and fades to alpha 0 (8) |
| D | Area tint under buildings | castle.ts build zones: own area filled `rgba(255,255,255,.10)`, enemy `rgba(0,0,0,.12)`: grass under every building is lighter/darker than the grass round it | No fill. Own area keeps only its thin edge line (`rgba(255,255,255,.25)`, 2 px) (8) |
| E | Transparency issues on the new towers | The realistic models (MODELS: fortress, kit-house, kit-spire, wall-tower, gatehouse, battlement, log-house) bake with `DoubleSide` and their source materials' `transparent`/alpha maps intact, from the Sketchfab kits with their ground cut away: see-through faces and holes where the cut ground was; inner walls of open tops show through | (8) In the bake every material is forced opaque: `transparent=false`, `depthWrite=true`, `alphaTest=0.5` only where the map has a real cutout, `opacity=1`. (9) the models go entirely |
| F | "Filling" in some | Same models: open courtyards/walkways show their **inside floors and inner walls** (DoubleSide) lit by `MODEL_LIFT` emissive 0.15-0.55 (flat glow) and recoloured `#5d6470` slate where black, a flat light/grey fill inside the outline | (8) drop `MODEL_LIFT`/`DEFAULT_LIFT` emissive and the `#5d6470` recolour; (9) kit pieces only, courtyards show the real map ground (nothing baked inside an open pen/yard) |
| G | Coloured dot | castle.ts ~239 `// owner`: `arc(..., 5)` in `color(col)` at the bottom-left of each sprite; the emoji `ICON[kind]` beside it | Delete the dot (8). Delete the map emoji too (9, when each spawner has its own silhouette; the HUD panel names the building) |
| H | Team colour on the buildings | RECIPES `"team"` tints on roofs, `flag`, `flag-banner-long` (castleBuildingsLogic.ts); `TINTS.team`; one baked image per team with cloned tinted materials; bank `"gold"` roof | Remove cloned tinted materials and the gold tint (8). 2026-12-09: roofs/flags/doors/trim take the player colour again, through one shared material (section below) |
| I | Bricks too big + brown | castleGround.ts `cobbleTile(128)`: 3 blocks per 128-unit row = **~43 game units a block = one tower width**, hue 32-40 (brown), joints `#2f2a22` | Photo paving, grey, ~8 units a stone (step 6, below) |
| J | "All of the buildings are brown" | stoneShader.ts: `toned = mix(gray, diffuse, 0.72) * 0.8` keeps 72% of the Kenney palette's warm tan; the Fortress Kit/Sketchfab models are brown timber + brown stone | `mix(gray, diffuse, 0.25)` (stone keeps a quarter of the kit hue) so stone reads grey; applies to the main castle too (same shader), so castle, buildings and paving share one grey (8) |

## Ownership: player colour on roofs and trim (owner 2026-12-09, supersedes the step 8 pigment shift)

Owner: "the buildings should be about 25% larger. also, all of the buildings are entirely grey. id like them to be
shaded to indicate the color of the player. every player should be assigned a unique color (green, blue, red,
yellow, orange, etc) and features of the buildings should contain that color. mostly rooftops and trim - NOT stone".
Still banned (earlier complaints 2-5): a coloured stencil/outline/trim box *around* a building, plinths, dots,
sticker fills, area tints. The colour lives *on* the building's own roof/trim parts only.

**Palette** (sRGB; one per seat, in seat order; Castle Squabble seats up to 10, Bling up to 8 = the first 8).
Mid values (none near black or near the stone grey) so each reads on a lit roof and in roof shadow, and hues
are ≥ 30° apart or differ strongly in value (green vs lime, red vs magenta) at game zoom:

| # | Name | Hex | # | Name | Hex |
|---|---|---|---|---|---|
| 1 | Red | `#d62828` | 6 | Purple | `#7b3fc4` |
| 2 | Blue | `#2f6fdf` | 7 | Cyan | `#22b8cf` |
| 3 | Green | `#1f8a3c` | 8 | Magenta | `#e0469b` |
| 4 | Yellow | `#f2c230` | 9 | Ivory | `#efe9da` |
| 5 | Orange | `#f07a1a` | 10 | Lime | `#a4d11f` |

These replace `COLORS` in util.ts for both games (the old list had teal/mint too close and a grey that vanished on
stone). The player's HUD name, units' team marks and minimap dot use the same colour so a roof matches its owner.

**What takes the colour** (albedo = palette colour, lit by the bake sun, roughness 0.75, matte painted tile/cloth;
the stoneShader grain at half strength on roofs so tiles don't look like plastic):
- every roof piece (`*-roof*`, hexagon/square tower roofs, `tower-square-top-roof-high-windows`): full roof;
- flags and banners come **back**: one `flag` (or `flag-banner-long` on the tallest piece) per building, cloth in
  the colour; Garage/main castle: banners on the keep;
- door leaves and gates' wooden planks (`gate`, `wall-doorway`, `wall-narrow-gate`, `metal-gate` planks; iron bands
  stay dark iron);
- wooden trim: hoardings/awnings and the ballista's frame trim. Battlement caps are stone, not trim.

**What stays stone grey, no pigment** (K = 0, the uPigment shift is removed): walls, towers, battlements, pillars,
stairs, rocks, the paving; iron stays dark iron. Buildings with no roof (Goblin Den, Troll Quarry, Minotaur Pen,
Healing Shrine, barricade, open-topped Dragon Roost) carry the colour on a flag/banner and their door/gate.

**How (tech D3):** one shared material per bake. At merge time each piece's kit material slot is mapped to a vertex
attribute `aPaint` (1 = roof/flag/door/trim, 0 = stone/iron); the shader mixes in the shared uniform `uPlayer`
where `aPaint` = 1. No material per building, player or team. **Per-player baked sprite sets, lazy:** bake a
(kind, player) sprite the first time that player owns that kind, cache it for the match. ≤ 512² each and at most
64 baked building sprites live (~64 MB); past that, Castle Squabble spawners bake at 384².

**Main castles:** yes, coloured. Each side's castle takes its **team colour = the colour of the first seated player
on that side** (seat order, bots included) on the keep and corner-tower roofs and its banners; stone stays grey.
Bling Garages take their owner's colour (each Garage is one player's).

## Size: 25% larger (owner 2026-12-09)

- Every building is drawn **1.25x** its current size (Castle Squabble spawners, tower, bank, shrine; Bling Garage,
  fort, barricade). The main castles stay as they are (they already dwarf the buildings).
- **Castle Squabble footprint grows too: `CELL` 60 → 75** (castle.py; the client reads `cell` from the snapshot, so
  castlePlace.ts follows). Otherwise 1.25x buildings overlap their neighbours. Build area: **`COLS` 5 → 4,
  `ROWS` 12 → 12**: width stays 300 (x 30-330, same as now next to the castle), height 720 → 900
  (y 350-1250 on a 1600 map, fits the screen at the default camera). Area +25%; max buildings per team 60 → 48
  slots (5 players: ~9-10 each, was 12). Building contact/hit radius CELL/2 grows 30 → 37.5 and spawn offsets move
  with CELL. Game-dev: update the castle tests that assume 60/5/12; game-designer: check the 48-slot cap is fine.
- **Bling:** collision sizes grow with the drawing: tower `r` 22 → 28, barricade `w` 90 → 112, `h` 22 → 28,
  Garage footprint x1.25 if the plot still fits it (game-designer checks paths through barricade gaps).

## Paving (step 6 art part)

- **Source:** Poly Haven **`cobblestone_floor_08`** "Cobblestone Floor 08" by Rob Tuytel, CC0
  (https://polyhaven.com/a/cobblestone_floor_08). Rectangular grey setts in a rough running bond (owner wanted
  rectangles, not "circle bricks"). Diffuse only, 1k JPG; no normal map (the ground is a 2D canvas pattern).
- **File:** `arcade-frontend/public/art-textures/paving/cobblestone_floor_08_diff_1k.jpg`, 1024², ≤ 350 KB, CC0 so it
  may live in git. Credits: docs/art/README.md + creditsData.ts (Poly Haven, Rob Tuytel, CC0, "Castle Squabble paving").
- **Grade (baked into the jpg once, offline):** desaturate so the mean HSV saturation ≤ 0.10 (the moss and beige
  dirt go grey-olive at most), mean sRGB value 0.42-0.50; joints stay darker than stones (≥ 20% value contrast).
  Not darker than the castle's stone; not brown.
- **Scale:** one texture repeat = **56 game units** (the 2 m scan): ~7 setts across → a sett ≈ 8 game units, about
  1/5 of a 42-unit tower (rule: a brick ≤ 1/4 tower width). Vitest asserts the repeat size.
- **Mipmaps in a 2D canvas (D2):** canvas patterns don't mipmap, so build levels once at load (1024, 512, 256, 128,
  64 by halving with `imageSmoothingQuality="high"`), pick the smallest level ≥ the on-screen tile size in device
  pixels (56 x f.s x dpr), `pattern.setTransform(new DOMMatrix().scale(56 / levelPx))`. No moiré or shimmer while the
  camera pans. One pattern fill for the paving: ground stays ≤ 4 draw ops.
- Paving shape: keep the current battlefield strip between the castles (rounded rect, soft shadow edge). Grass
  (`grassTile`) is unchanged in this step.

## Step 9: everything in the castle style

**Castle style** = Kenney Castle Kit (CC0) shapes + stoneShader (matte grey stone with real rock grain), exactly as
the main castle (td/render/castle.ts via castleSprite.ts). No Sketchfab/Fortress Kit models for buildings: `MODELS`
removed, no `/art/buildings/*.glb` load. Pieces in the repo: arcade-frontend/public/models/castle (14). More pieces
come from the full Kenney Castle Kit (kenney.nl/assets/castle-kit, CC0) into the same folder: names below are the
kit's; if a name differs in the download, use the nearest piece and say so in the report.

Common rules: footprint ≤ 1.1 kit tiles (one 60-unit cell, kit tile = 52 units); roofs keep the kit roof but through
the shader read as dark slate (value 30-45% of the walls); timber (gates, ballista) may stay brown as small accents;
roofs/flags/doors/trim in the player colour (2026-12-09 section above); each piece list merged into one geometry per building type (D3); bake sun and camera as now.
Each **spawner has its own silhouette** (readable as a 40-60 px shape at the full-map camera):

| Kind | Building | Recipe (kit pieces) | Silhouette |
|---|---|---|---|
| barracks | Orc War Camp | squat square keep: `tower-square-base` + `tower-square-mid-door` + `tower-square-top` (battlements); two `wall-half` arms making an L-shaped yard; `rocks-small` | low L with a squat block |
| range | Centaur Grove | three slim hexagon turrets (`tower-hexagon-base` + `tower-hexagon-roof`, s≈0.48) in a triangle, joined by `wall-narrow` | three cones in a triangle |
| kennel | Goblin Den | `wall-doorway` at 0.8 height half buried in a heap of `rocks-large` + `rocks-small` | a low rock mound with a dark door |
| stable | Minotaur Pen | hollow square: `wall-narrow` x3 + `metal-gate` (or `gate`), `wall-pillar` corners; the yard inside is open (map ground shows) | empty square ring |
| mage | Shaman Hut | needle spire: `tower-hexagon-base` + `tower-hexagon-mid` x3 + `tower-hexagon-roof`, width 0.5 | tallest thin needle |
| quarry (was workshop) | Troll Quarry | `wall-narrow-gate` front, a big heap of `rocks-large` behind, `stairs-stone` up the heap | broad lumpy heap + gate |
| roost | Dragon Roost | very tall open hexagon: base + mid x3 + `tower-hexagon-top` (battlements, no roof), `rocks-large` at its foot | tall open-topped column |
| aerie | Frost Aerie | twin hexagon towers (base + mid x2 + top) joined by a `wall` | two towers + bridge wall |
| tower | Arrow Tower | `tower-square-base` + `tower-square-mid-windows` + `tower-square-top` with `siege-ballista` on top (matches Stronghold's arrow tower) | square tower with a ballista |
| shrine | Healing Shrine | ring of 6 `wall-pillar` standing stones round a low `tower-hexagon-base` dais | low circle of stones |
| bank | Bank | `tower-square-base` + `tower-square-mid-windows` + `tower-square-top-roof-high-windows`, a `wall-half` strongroom beside it; no gold tint on the building. 2026-12-11 (owner: "should look like a bank"): a code-built gold coin with a dark "$" on the front, gold-coin heaps by a painted door | tall square with steep roof and a gold $ coin |
| fortress | Bling Garage | the main castle itself: `buildCastle` (td/render/castle.ts) at the garage footprint, stage 0, same stone material, owner colour on roofs/banners | the main castle, smaller |
| fort | Bling Tower | hexagon keep (base + mid x2 + top) with four `tower-hexagon-base`+`top` turrets on a `wall-narrow` ring | keep in a turret ring |
| barricade | Bling barricade | `wall-fortified` (or `wall`) 2 tiles long, `wall-pillar` at each end | straight battlement wall |

Also: review the wall tower and mage tower on the Stronghold page against this style (report only; changes go to a
later step). Credits: Castle Squabble/Bling building lines updated (Kenney Castle Kit), Sketchfab building entries
marked "no longer used in Castle Squabble / Bling" if nothing else uses them.

## Done means (checked on the review images)

Step 6 (paving):
1. Paving is the Poly Haven `cobblestone_floor_08` scan, credited (README + Credits page), file ≤ 1024².
2. A sett is ≤ 1/4 of a tower's width next to it (target ~1/5); no "4 bricks = a tower".
3. Paving reads **grey**, not brown or beige; mossy joints at most grey-olive.
4. No moiré/shimmer at full-map zoom and at 2x zoom (mip level picked by scale).

Step 8 (quick fix, both games):
5. No grey slab, no team-colour trim, no 2D ellipse under any building; the ground right next to a building's walls
   is the same grass/paving as a cell away (zoom 3x: no rim, no halo, no square).
6. No owner dot anywhere; no coloured outline, trim box, plinth or fill *around* a building (colour only on its own
   roofs/flags/doors/trim, see 17-20).
7. No see-through holes or semi-transparent walls; open tops/yards show map ground, not a flat fill.
8. Clean alpha: partial alpha only within 2 px of the silhouette or inside the baked shadow (which is near-black
   and shaped like the building); no dark or light fringe on grass or on paving.
9. (Superseded 2026-12-09 by 17-20.) Stone is the same neutral grey for every player and team: no pigment shift.
10. Stone is grey, matching the main castle and the paving; nothing reads as brown stone.

Step 9 (castle style):
11. Every building is Kenney Castle Kit pieces + stoneShader; none of the Fortress Kit/Sketchfab look left.
12. Each spawner has a silhouette distinct from every other at the full-map camera (squint test on a contact sheet).
13. Scale: no building wider than its cell; the Arrow Tower about the height of the castle's corner towers, never
    taller than the castle keep; a grunt reaches about the eaves of a 1-cell building, never taller than the keep.
14. One image of the main castle with every building around it: same stone tone, same light, same grain size.
15. Bling: Garage = the main castle, smaller; fort and barricade in the same stone; no dot, trim or sticker edge.
16. Map emoji (`ICON`) gone from the buildings; tech D3 numbers from the verifier run (≤ 150 draw calls, ≤ 300k
    triangles, sprites ≤ 512²).

Player colour + size (owner 2026-12-09):
17. All 10 palette colours on one contact sheet (same building, 10 players, full-map camera): every pair tells
    apart at a glance; ivory reads as painted roof, not as grey stone; no colour reads as brown.
18. Colour sits on roofs, flags/banners, doors and wooden trim only; walls, towers, battlements, rocks and paving
    are the same grey for every player (zoom 3x: no tinted stone).
19. Roofless buildings (Den, Quarry, Pen, Shrine, barricade, Roost) still show the owner's colour (flag + door)
    readable at the full-map camera.
20. Main castles carry their team colour (first seated player's) on keep/tower roofs and banners; Bling Garages
    their owner's.
21. Buildings are 1.25x the 2026-12-09 size; Castle Squabble cell 75, area 4x12 cells; no two buildings overlap;
    an Orc Grunt beside a 1-cell building reaches about its eaves.
22. Tech: one shared building material; ≤ 64 baked building sprites live, ≤ 512² each; D3 draw-call/triangle caps hold.

## Review images the artist must send (my checklist)

- Contact sheet per game: every building kind x each team (Bling: 3 players), on **grass** and on **paving**, at the
  game camera scale (1x) and a 3x zoom crop of one corner per building (sticker/halo check).
- Castle Squabble in-game shot, full map and one castle zoomed, with paving and ≥ 6 buildings per side.
- Bling in-game shot: two Garages of different players, a fort and a barricade, zoomed 3x.
- The same building in all 10 palette colours side by side, same light (colour check), plus 3x crops of a roof,
  a flag and a door.
- Paving at full-map zoom and 2x zoom next to a tower (scale and shimmer).
- Step 9: the main castle with every building around it in one image.

## Archery Range and Siege Workshop (2026-12-10)

> Written 2026-12-10 (art-director, mode=brief). Game doc: [castle-squabble.md](../arcade/castle-squabble.md) "Built
> (game-dev, 2026-12-10)" and "The Troll returns". Today `archery` is a placeholder (two roofed square towers + half
> wall: War Camp pieces) and `workshop` borrows the Troll Quarry rock heap, which goes back to `quarry`.
> Code: castleBuildingsLogic.ts `RECIPES` (arcade-frontend; the matchmaker-frontend/src/castle copy must match).

Same castle style as step 9: Kenney Castle Kit pieces (CC0) + stoneShader, grey stone (a quarter of the kit hue at
most), wood grey-brown as on the Catapult Wagon (README "Vehicles": the buildings' material, `WOOD_TONE` look; no
orange-brown timber), player colour only on roofs, flags, doors, target faces and wooden trim (never stone, never
the siege engines' frames). Bake sun, camera, 1.25x size and footprint (≤ one 75-unit cell) as the others.
Neighbours to stay distinct from: War Camp (squat square keep, high roof, L yard), Bank (tall square, steep roof),
Arrow Tower (square tower + ballista), Centaur Grove (three cones), Troll Quarry (rock heap + gate).

### Archery Range (`archery`): "a low roofed shooting shed and a row of targets"

- **Back half:** an open shooting shed along the back edge of the cell: `wall-half` back wall (full cell width,
  height ~0.35) under one long low roof (`tower-slant-roof` if the kit download has it, else `tower-square-top-roof-high`
  scaled wide and flat, pitch ≤ 30°) in the owner's colour; two `wall-pillar` posts hold its front edge, so the
  shed reads open (dark shade under the roof, no front wall).
- **Front half:** an open lane of map ground (nothing baked on it) ending in **three target butts** on short posts
  near the front edge, facing the shed. Targets are not in the kit: a disc (12-sided, ≤ 40 tris each) plus a
  `wall-pillar` sliver as the post, built in code into the same merged geometry; the disc's UVs sit in the kit
  colormap so it uses the shared material: outer ring = paint (owner colour), centre = the kit's cream/white trim.
  Optional: a `flag` on the shed's end post.
- **Silhouette at game zoom:** a low coloured bar across the back + three small coloured dots in front. The lowest
  spawner after the Goblin Den; roof eaves about a grunt's shoulder.

### Siege Workshop (`workshop`): "a stone workshop with a trebuchet in its yard"

- **Back corner:** a small stone workshop: two `wall` pieces in an L (or `tower-square-base` scaled 0.6 wide, 0.5 high)
  under a roof in the owner's colour, a large timber `gate`/`wall-doorway` (painted door) facing the camera.
- **Yard (the rest of the cell):** the kit's **`siege-trebuchet`** (Kenney Castle Kit, CC0; if absent from the
  download, the kit `siege-catapult` the wagon uses, scaled 1.3x with the arm raised, and say so) as the landmark:
  tall A-frame and long diagonal arm, frame grey wood + iron like the wagon, **never painted**. Beside it a pile of
  2-3 `rocks-small` boulders and a spare wheel or beam if the kit has one (`siege-catapult-demolished` parts are fine).
- **Silhouette at game zoom:** a tall A-frame with a long diagonal arm next to a low roofed block; the only building
  with a diagonal timber line. Trebuchet top between the War Camp roof and the Arrow Tower top; never above the keep.

### Limits (tech D3, unchanged)

Kit pieces merged into one geometry per building type with the one shared material (`aPaint` for the colour);
≤ 20 parts and ≤ 15k triangles per recipe (bake only; the map draws baked sprites); sprites ≤ 512², lazy per
(kind, player), the 64-sprite cap and 384² fallback hold (13 spawner kinds now); full map ≤ 150 draw calls, ≤ 300k
triangles. New kit .glb files (CC0, small) go into `public/models/castle/` in both frontends and `KIT_PIECES`/`PIECE_BOX`;
credits: Kenney Castle Kit line names the new pieces.

### Where the owner reviews it

**Moved 2026-12-11 (owner: "buildings are in the beastiary managerie for some reason. those are meant to be in
stronghold"):** the buildings now live on the Stronghold page (`/stronghold`, group "Castle Squabble", deep link
`/stronghold?pick=building-<kind>`) with the same swatches and game-camera view. Original brief text:

The Menagerie (`/menagerie`) gets a **Buildings** group, like the Vehicles group: one entry per Castle Squabble
building (all 13 spawners + Arrow Tower, Shrine, Bank), built live from `RECIPES` with the stoneShader, orbitable,
with the player-colour swatches (`colors: true`). Archery Range and Siege Workshop carry `review: 'New: ...'`; the
Troll Quarry carries "Back: the Troll's building". A "game camera" toggle shows the baked sprite at 1x on grass.
Deploy after the art lands (owner wants progress asap).

### Done means (checked on the review images)

23. Archery Range reads as a shooting range: low open shed with a coloured roof at the back, three targets in
    front, open ground between; not two towers, not War Camp pieces.
24. Siege Workshop reads as a siege yard: trebuchet (or the scaled catapult) with its arm clearly visible beside a
    small roofed workshop; no rock heap that could be mistaken for the Troll Quarry.
25. Squint test, contact sheet of all 13 spawners + Arrow Tower, Shrine, Bank at the full-map camera, one player
    colour: both new buildings are distinct from every other (Range vs Centaur Grove/Bank, Workshop vs Quarry/
    Arrow Tower/War Camp).
26. Stone grey, wood grey-brown like the Catapult Wagon (one image with the wagon parked by the Workshop: same
    wood tone); colour only on roofs/doors/flags/target rings; trebuchet/catapult frame unpainted.
27. Scale: both fit their cell; a grunt beside the Range reaches above its eaves; trebuchet top below the Arrow
    Tower top and the keep; the parked wagon is clearly smaller than the trebuchet.
28. No slab, outline, halo, dot or fill; clean alpha (items 5-8 hold).
29. All 10 colours on one sheet for each new building: the targets and roof show every colour, ivory reads as paint.
30. Menagerie Buildings group live with both buildings flagged Review; credits list any new kit pieces.

Review images: the contact sheet (25), each new building at 1x and a 3x crop, the 10-colour sheets (29), the
wagon-beside-workshop shot (26/27), an in-game Castle Squabble shot with both on the map, and a Menagerie screenshot.

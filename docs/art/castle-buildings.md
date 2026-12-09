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
| H | Team colour on the buildings | RECIPES `"team"` tints on roofs, `flag`, `flag-banner-long` (castleBuildingsLogic.ts); `TINTS.team`; one baked image per team with cloned tinted materials; bank `"gold"` roof | Remove every `Tint` (team and gold), all flags and banners from every recipe. Ownership = the pigment shift below only (8) |
| I | Bricks too big + brown | castleGround.ts `cobbleTile(128)`: 3 blocks per 128-unit row = **~43 game units a block = one tower width**, hue 32-40 (brown), joints `#2f2a22` | Photo paving, grey, ~8 units a stone (step 6, below) |
| J | "All of the buildings are brown" | stoneShader.ts: `toned = mix(gray, diffuse, 0.72) * 0.8` keeps 72% of the Kenney palette's warm tan; the Fortress Kit/Sketchfab models are brown timber + brown stone | `mix(gray, diffuse, 0.25)` (stone keeps a quarter of the kit hue) so stone reads grey; applies to the main castle too (same shader), so castle, buildings and paving share one grey (8) |

## Ownership: the pigment shift (step 8)

- **One** stone material for all buildings of a bake, from stoneShader.ts, with a module-level shared uniform
  `uPigment` (`{ value: THREE.Color }`) that every stone program references (or a per-instance `aPigment` attribute
  if the building is drawn instanced). Never a material per team/player/building; never cloned tinted materials.
- In the fragment, after the grain: `diffuseColor.rgb *= mix(vec3(1.0), c / dot(c, vec3(0.299,0.587,0.114)), K);`
  with `c` = team/player colour in linear space and **K = 0.08** (max 0.10). Luminance stays within ±3%.
  Worked example, West `#e05252`: multiplier ≈ (1.13, 0.94, 0.94): warm-tinged stone, still grey.
  East `#4f8ff0`: cool slate-tinged stone. Bling: each player's colour from COLORS, same K.
- Bake: set `uPigment`, render, next team. The main castle sprites (castleSprite.ts) get their team's shift the same
  way so a side's castle and buildings match.
- No other team signal on a building: no roof colour, flag, banner, trim, dot, ring or outline. (Health bars and
  the sell-mode red outline are UI and stay.)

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
no flags/banners; each piece list merged into one geometry per building type (D3); bake sun and camera as now.
Each **spawner has its own silhouette** (readable as a 40-60 px shape at the full-map camera):

| Kind | Building | Recipe (kit pieces) | Silhouette |
|---|---|---|---|
| barracks | Orc War Camp | squat square keep: `tower-square-base` + `tower-square-mid-door` + `tower-square-top` (battlements); two `wall-half` arms making an L-shaped yard; `rocks-small` | low L with a squat block |
| range | Centaur Grove | three slim hexagon turrets (`tower-hexagon-base` + `tower-hexagon-roof`, s≈0.48) in a triangle, joined by `wall-narrow` | three cones in a triangle |
| kennel | Goblin Den | `wall-doorway` at 0.8 height half buried in a heap of `rocks-large` + `rocks-small` | a low rock mound with a dark door |
| stable | Minotaur Pen | hollow square: `wall-narrow` x3 + `metal-gate` (or `gate`), `wall-pillar` corners; the yard inside is open (map ground shows) | empty square ring |
| mage | Shaman Hut | needle spire: `tower-hexagon-base` + `tower-hexagon-mid` x3 + `tower-hexagon-roof`, width 0.5 | tallest thin needle |
| workshop | Troll Quarry | `wall-narrow-gate` front, a big heap of `rocks-large` behind, `stairs-stone` up the heap | broad lumpy heap + gate |
| roost | Dragon Roost | very tall open hexagon: base + mid x3 + `tower-hexagon-top` (battlements, no roof), `rocks-large` at its foot | tall open-topped column |
| aerie | Frost Aerie | twin hexagon towers (base + mid x2 + top) joined by a `wall` | two towers + bridge wall |
| tower | Arrow Tower | `tower-square-base` + `tower-square-mid-windows` + `tower-square-top` with `siege-ballista` on top (matches Stronghold's arrow tower) | square tower with a ballista |
| shrine | Healing Shrine | ring of 6 `wall-pillar` standing stones round a low `tower-hexagon-base` dais | low circle of stones |
| bank | Bank | `tower-square-base` + `tower-square-mid-windows` + `tower-square-top-roof-high-windows`, a `wall-half` strongroom beside it; no gold tint | tall square with steep roof |
| fortress | Bling Garage | the main castle itself: `buildCastle` (td/render/castle.ts) at the garage footprint, stage 0, through the same stone material and pigment | the main castle, smaller |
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
6. No owner dot anywhere. No team-coloured roof, flag or banner.
7. No see-through holes or semi-transparent walls; open tops/yards show map ground, not a flat fill.
8. Clean alpha: partial alpha only within 2 px of the silhouette or inside the baked shadow (which is near-black
   and shaped like the building); no dark or light fringe on grass or on paving.
9. Teams differ **only** by the slight pigment shift: side by side, West reads faintly warm, East faintly cool,
   both obviously the same grey stone (K = 0.08). Bling: 8 players' Garages differ only that slightly.
10. Stone is grey, matching the main castle and the paving; nothing reads as brown stone.

Step 9 (castle style):
11. Every building is Kenney Castle Kit pieces + stoneShader; none of the Fortress Kit/Sketchfab look left.
12. Each spawner has a silhouette distinct from every other at the full-map camera (squint test on a contact sheet).
13. Scale: no building wider than its cell; the Arrow Tower about the height of the castle's corner towers, never
    taller than the castle keep; an Orc Grunt standing at a building is about door height, never roof height.
14. One image of the main castle with every building around it: same stone tone, same light, same grain size.
15. Bling: Garage = the main castle, smaller; fort and barricade in the same stone; no dot, trim or sticker edge.
16. Map emoji (`ICON`) gone from the buildings; tech D3 numbers from the verifier run (≤ 150 draw calls, ≤ 300k
    triangles, sprites ≤ 512²).

## Review images the artist must send (my checklist)

- Contact sheet per game: every building kind x each team (Bling: 3 players), on **grass** and on **paving**, at the
  game camera scale (1x) and a 3x zoom crop of one corner per building (sticker/halo check).
- Castle Squabble in-game shot, full map and one castle zoomed, with paving and ≥ 6 buildings per side.
- Bling in-game shot: two Garages of different players, a fort and a barricade, zoomed 3x.
- West vs East (and two Bling players) of the same building side by side, same light (pigment check).
- Paving at full-map zoom and 2x zoom next to a tower (scale and shimmer).
- Step 9: the main castle with every building around it in one image.

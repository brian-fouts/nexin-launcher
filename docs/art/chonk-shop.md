# Art brief: Chonk Sticks shop stall + shop sprites (and Bling atlas polish)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#steps), step 5 (art part). Written 2026-12-09
> (art-director, mode=brief). Code is in place (ff30351, 29d8cc3; docs/arcade/chonk-sticks.md "Shop + hook walls"):
> stall rects `SHOPS` in chonk.py (36 x 60 world px, at the middle of each bank's outer edge, solid, hooks fly over),
> placeholder `drawStall()` in chonk.ts, shop items `SHOPS["chonk-sticks"]` in shopLogic.ts. Builds on
> [arcade-hud.md](arcade-hud.md) and [arcade-shop.md](arcade-shop.md) (the icon rule and bake rig).
> Tech: docs/tech/feedback-2026-12-08.md D1 (atlas ≤ 1024², baked once), D3 (baked building sprites ≤ 512², no runtime
> per-building renderer), 1.1 (UI ≤ 2 ms).

## Part A: the stall (one per bank)

> **Superseded 2026-12-10** by [shop-stall.md](shop-stall.md): the owner asked for a nomadic trader / renaissance
> bazaar look for every game's shop building. Footprint, camera, no-team-colour and lantern tell carry over.

**What it is:** an orc war-camp trader's stall: a squat base of the **main castle's stone** (Kenney Castle Kit wall
pieces + stoneShader, same matte stone tone as Stronghold's castle and Castle Squabble; owner: "make stuff in the
castle style") carrying a heavy timber counter under a hide awning on two rough posts. Dressed with Chonk's own
props: two or three spare meat hooks on chains hanging from the awning beam, a rack with a haunch of meat, a
lantern. Realistic fantasy, matte, worn; no cartoon shop sign, no "SHOP" text, no coins pile emoji look.

- **Scale (game camera):** the solid footprint is 36 x 60, a chonk is 44-80 px across (radius 22 + 3/level). The
  stall's counter top sits about at an orc's waist and the awning about at its head: an orc standing next to it
  is visibly bigger than the counter, never smaller than the stall. The drawn ground footprint matches the solid
  rect within ±6 px (players must see what they bump into); the awning and posts may rise up in the tilted view,
  and may overhang the outer map edge, not the playing field.
- **Camera + light:** rendered in 3D from the **same forward-tilted camera as the orcs** (`tiltCamera`,
  chonkOrcs.ts), lit like the rest of the map: sun from the top left (rocks are "lit from the top left" with cast
  shadows to the bottom right), so the stall's cast shadow matches the rocks'.
- **Team:** no team stripes, no team-coloured awning, no dots (owner, plan item 1: ownership only "using a shader
  to change the pigment slightly"). Left and right stalls are the same model mirrored; if any team hint is wanted
  it is a slight pigment shift of the hide awning, nothing else. The bank it stands on already says whose it is.
- **In-reach tell (replaces the yellow pulsing glow):** in-world, not a UI glow: the lantern on the counter is lit
  (warm light pool on the counter and the ground in front) while you are within `SHOP_REACH`, unlit otherwise.
  Two baked frames (lantern off / on) are enough; no animated glow, no circle on the ground.
- **Delivery:** baked sprites (≤ 512² each, transparent, D3), left-bank and right-bank orientation, lantern off/on:
  4 frames, one small atlas or individual PNGs, ≤ 250 KB total. Bake script committed (like tools/shop-bake), the
  raw Mixamo/Kenney sources follow the usual rules (Mixamo never in git; Kenney CC0 already in the repo).
  `drawStall()` draws the sprite at the rect; the "SHOP" label goes.

## Part B: six shop sprites (`public/sprites/chonk-sticks/shop.json`, same contract as Bling's)

Same rule and **same bake rig** as Bling (arcade-shop.md: three-quarter camera 20-30° above, warm key from upper
left, cool fill, rim light, transparent, no text, subject ~70% of the frame clear of the hotkey/cost/level corners,
160 x 160 per frame). Chonk upgrades don't change the orc's look in play, so each icon shows **the game's own props**
(the iron meat hook and chain, Warrok) doing what the upgrade means. The hook matches the in-game hook's shape:
a heavy dark-iron meat hook with a barb on a chain, worn, not shiny.

| Key | Subject | Reads as |
|---|---|---|
| `hook_speed` | the meat hook in flight, chain stretched diagonally behind it, realistic motion blur on the chain only | a thrown hook |
| `hitbox` | an oversized, wide-billed meat hook with a smaller one behind it for scale | a bigger hook |
| `run_speed` | Warrok's bare clawed foot and shin mid-stride, a puff of dust off the heel (no boot: chonks are barefoot) | running orc foot |
| `health` | Warrok head-and-shoulders, **upright**, front three-quarter, bright key + strong rim | a big, healthy orc |
| `damage` | the meat hook through a raw haunch, a few dark blood drips (the game has blood; no gore beyond that) | the hook bites |
| `armor` | a rough iron pauldron strapped on with leather, studded, scratched, roughness ~0.5 (no chrome) | orc armour |

Atlas: 3 x 2 = 480 x 320, PNG/WebP with alpha, ≤ 200 KB; frames for all six keys (the vitest atlas check covers it).
Credits row on /credits (renders of Warrok, Mixamo; hook/props made in code or kit; flame/dust effects).

## Part C: Bling atlas polish (review 2 follow-ups, same artist pass)

- `health`: Warrok bust upright and brighter: render it with Part B's `health` setup (Bling's and Chonk's health
  icons may be the same image: same meaning across games is good).
- `armor`: roughness toward 0.5, wear and scratches: same pauldron material as Part B's `armor` (Bling's keeps its
  helmet).
- `move_speed`: remove the speck right of the boot toe (clean alpha).

## Review images

1. Chonk at 1280x720, game camera, your orc standing next to your stall (lantern on), rocks with shadows in frame.
2. The same spot with the orc away (lantern off), and the far bank's stall in one shot (mirrored, no team stripe).
3. A 2x crop of each stall frame on grass.
4. Chonk shop popover open at the stall, one item hovered; the six cells at 2x; the six at 52 px greyscale.
5. Bling: `health`, `armor`, `move_speed` cells at 2x before/after, and the Bling atlas on black.

## Done means

1. The stall reads as an orc war-camp trader's stall from the game camera: castle stone base, timber counter, hide
   awning, hanging meat hooks; not a market booth, not a flat rectangle, no "SHOP" text.
2. Scale: an orc next to it is bigger than the counter; the footprint matches the solid 36 x 60 rect (±6 px).
3. Light and shadow match the map (top-left sun, shadow toward bottom right like the rocks); stone tone matches the
   main castle.
4. No team stripes, team colours or dots; both stalls the same model mirrored.
5. In reach = lantern lit with a warm light pool; out of reach = unlit; no pulsing glow or ground circle.
6. Six Chonk sprites per the table, one set with Bling's (same rig); each identifiable at 52 px greyscale; hook in
   dark worn iron matching the in-game hook; `health` upright and bright; `armor` not chrome.
7. Atlas and stall sprites within limits (≤ 1024² atlas ≤ 200 KB; stall frames ≤ 512² each, ≤ 250 KB total);
   vitest atlas check passes; bake scripts committed; no Mixamo raw files in git; credits row present.
8. Bling: health upright and bright, armor rough and worn, no speck by the boot.

## Follow-ups from review 2 (2026-12-09; passed, polish later)

- Awning reads as wooden boards rather than hide; a hide/canvas skin with sag would fit the brief better.
- `damage`: the haunch is a bright cartoon drumstick (saturated red, cream bone); a darker, matte raw haunch.
- `run_speed`: reads as a leg, but a clearer clawed orc foot would help at 52 px.
- **For step 9 (castle style):** the CC0 rock texture behind the shared stoneShader averages ~25/255, so stone shows
  almost no grain; the stall bake brightened it locally. Step 9's brief should fix this in stoneShader.ts itself
  (same tone as the main castle, visible grain) rather than per bake.

# Art brief: Chonk Sticks map rescale (wider map, wider river)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), owner feedback round 2 (2026-12-12), step 5.
> Written 2026-12-12 (art-director, mode=brief). The game-designer's brief sets the gameplay numbers (W, H, RIVER_W,
> bank depth, rocks, unit scale); this one sets how the map must look at any of those numbers. Related briefs:
> [shop-stall.md](shop-stall.md) (the stall), [chonk-shop.md](chonk-shop.md) (shop icons),
> [arcade-hud.md](arcade-hud.md) (HUD and letterbox), [README.md](README.md) (ground rules).

## What changes

Today the map is a 480 x 900 portrait strip (two 180-unit banks, a 120-unit river), drawn small in the middle of
the screen. Owner: "we need to use the whole screen, not just a sliver ... the river should be wider". The new
map fills the play area between the fixed HUD bars (letterbox at most 5% at 1280x720 and 1920x1080, no camera,
HUD unchanged). The river stays vertical in the middle, the banks spread left and right. Map units may be
rescaled (bigger chonks and speeds, or a smaller unit map drawn larger): **whatever the designer picks, nothing
may look stretched, upscaled or tiled.**

## Look (unchanged direction)

Realistic fantasy, matte, a little wet: textured green grass banks (ambientCG Grass004, slightly greened, tufts
and small yellow flowers), wet brown mud edges (packed grain), a deep violet-blue river flowing down the screen,
grey-brown rock outcrops with moss on the top edge. Sun from the top left; cast shadows to the bottom right, the
same direction for rocks, stalls and orcs. Late-afternoon daylight, not dusk. Fog of war stays "a very slight fuzzy
shadow" over the enemy bank only.

## Scale

- **One metre constant.** Define world units per metre (`M`) once, from the orc: Warrok's standing height
  (~2.2 m) = `orcHeight(r)` at chonk 0. Every size below comes from `M` or from W, H, RIVER_W, never a literal px.
- **Textures at true world scale** (README rule): the grass, mud and rock patterns repeat at their photo sample's
  real size (from the ambientCG page) x `M`, in world space, so a bigger map shows more grass, not bigger grass.
  No visible repeat grid at either resolution. The tufts and flowers baked into the grass tile scale with it (a
  flower stays a few cm, a tuft smaller than an orc's foot).
- **Orc to stall:** the stall (shop-stall.md) keeps its size relative to the orc: an orc standing at the counter
  is about as tall as the counter-top-to-roof-peak distance, never smaller than the stall, never twice its size.
  The drawn ground footprint still matches the solid rect within ±6 units.
- **Orcs vs rocks vs river:** a chonk-6 orc fits through every gap it is allowed through (the designer's >= 88 px
  rule) and *looks* like it fits: no orc sprite overlapping a rock it isn't touching. The river at its new width
  reads as a real obstacle: wider than three chonk-0 orcs side by side.

## Sharpness: re-render, never upscale

- **Orcs** (chonkOrcs.ts) are rendered live at the arena's on-screen size: keep the render target at the drawn
  size x devicePixelRatio (cap 2) at both resolutions. Never render small and `drawImage` up.
- **Stall sprites** (stall-*.png, 290 x 460 today): re-bake with tools/stall-bake so sprite px per drawn px >= 1 at
  1920x1080 (<= 512 px on the long side, D3). If 512 isn't enough at 1920x1080, say so in the report and draw it
  at 512; don't upscale past 1.25x.
- **Hook and chain** are vector (drawMeatHook, drawChain): link size, line widths and the hook outline scale with
  `M`, so the hook stays about an orc's hand in size.
- Line widths, the rock corner radius, moss dot size, foam stroke and glint length scale with the map, so the
  new map looks like the old one seen closer, not like thin hairlines on a big map.

## River (>= 1.5x today's width)

- Reads as **deep water**, not a flat band: darkest down the middle (deep channel), lighter and slightly greener
  toward the mud, with a soft gradient, no hard stripes.
- Ragged mud edges scale with the width (today capped at 34 units: lift the cap, e.g. ~0.2 x RIVER_W), wet and
  dark where the water meets them, a broken foam line that moves a little.
- Flow and glints across the **whole width**, drifting downstream at speeds that vary by lane (faster mid-channel);
  more glints for a wider river (the count scales with the area). Nothing loops visibly in under ~5 s.
- The river is drawn from a cached layer plus a light animated overlay (glints, foam), per the CTO budget.

## Rocks

- At most 4 per bank, spaced out (designer's layout), mirrored on the far bank.
- Same Rock035 texture (true world scale), same top-left light, moss on the top edge.
- Cast shadow offset scales with the rock's size and the map (today a fixed [7, 9] units): the same sun angle as
  the stall's baked shadow and the orcs'. Soft shadow edge, no hard outline beyond today's thin dark rim.
- No rock is so small it reads as a pebble or so flat it reads as a ground stain: it must read as a wall the
  hook can't pass.

## Fog

- Drawn from a cached layer (no full-map rebuild per frame) but keeps today's look: a soft blur edge that scales
  with the map (no hard edge where the cache meets the light, no blocky cells), the same dark tint, the enemy bank
  only. Dead: the enemy bank fully dimmed, as today.

## Letterbox

- Any band left by the fit (<= 5%) is HUD: dark weathered stone with a forged-iron edge (bevel, rivets), per
  arcade-hud.md. Never plain black, never a thin line, never the page background.

## Temporary

The rocks stay canvas-drawn (no models). The grass tile's drawn tufts and flowers stay. A future ground-dressing
pass (README "Ground dressing") may replace them; not this step.

## Review images (artist / level-designer report, from `scripts/art-image.sh` or the game page)

1. Full screen at 1280x720, mid-match 5v5, both stalls, all rocks, the fog on.
2. The same at 1920x1080.
3. 2x crops at 1920x1080 of: an orc at its stall (lantern on); a chonk-6 orc next to a rock; a stretch of river
   with both mud edges; the fog edge.
4. A 3-second GIF or frame strip of the river (motion, glints across the whole width).
5. Before/after of the same view at 1280x720 (today's live build vs the new one).

## Done means

1. The map fills the play area at 1280x720 and 1920x1080; any letterbox is <= 5% and is dark stone with an iron
   edge, not black or a line.
2. No texture repeat grid on grass, mud or rock at either resolution; grass detail is the same real size as today
   relative to the orcs.
3. Orcs, stalls, hooks and chains are sharp at 1920x1080 (no blur from upscaling); line widths look like today's
   relative to the orcs.
4. Orc-to-stall scale holds (orc about counter-to-roof height, footprint within ±6 units); a chonk-6 orc visibly
   fits every gap it is allowed through.
5. The wider river reads as deep water: darker channel, wet ragged mud edges scaled to the width, glints and flow
   across the whole width, no visible loop.
6. <= 4 rocks per bank, mirrored, same texture and top-left light; shadows scale with the rock, same sun angle as
   stalls and orcs.
7. Fog: soft edge, no hard cache seam or blocks, enemy bank only.
8. Same palette and light as today (before/after image): not brighter, not more saturated, nothing cartoony added.

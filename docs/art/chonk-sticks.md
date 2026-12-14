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

## River: a wadeable ford (rewritten 2026-12-12, inventory plan step 3c)

> Owner Q3: chonks may walk in the river. The old "deep water" look (darkest down the middle, an obstacle only a hook
> crosses) applies only with `BANK_SWITCH` off; everything below is built behind the same switch as steps 3 and 3b
> and goes live with step 4. It must match the fountain (step 3b below): same flow direction, foam and glint style.

### A. The water

- **Reads as a fast, shallow ford**: knee-to-thigh deep on an orc (0.5-0.6 m) mid-channel, ankle-deep at the edges,
  still clearly flowing down the screen. Same violet-blue family as today, but **lighter and more translucent**: the
  old inky middle band goes.
- **Depth gradient**: `waterDepth(x)` (one pure function, metres) = 0 at the mud edge, rising smoothly to the max
  over the first ~1.5 m (68 units) from each edge, flat-ish across the middle. The colour follows it: wet gravel
  showing through near the edges, a deeper but still see-through blue mid-channel with faint bed shapes under it.
- **Riverbed**: gravel and flat stones (ambientCG CC0 gravel/riverbed textures at true world scale, or Poly Haven CC0
  scans) visible through the water, most clearly near the edges. They are **under** the surface: blue-tinted,
  softened, no shadow above the water, flat; nothing on the bed reads as an obstacle or cover.
- **Edges**: the ragged wet mud edges stay (~0.2 x RIVER_W cap as before), ending in a narrow wet-gravel shelf where
  the water starts: no cliff or step that implies a drop.
- **Flow**: glints and flow lines drift downstream across the whole width, faster mid-channel; the broken foam line
  at the edges moves a little; nothing loops visibly in under ~5 s. Cached base layer + light animated overlay.

### B. A chonk in the water

- **Water line**: the live 3D orc is clipped at the water surface (`waterLine(depth, r)` from `waterDepth` at the
  chonk's position and its size: a chonk-6 orc wades lower on its body proportionally less); everything below is
  hidden; a soft dark shadow on the bed under it. A thin bright foam ring sits where the body meets the surface and
  wobbles a little. Entering and leaving, the line rises and falls smoothly with the depth: no pop at the edge.
- **Team ring** (the orange/blue circle under a chonk) and the spawn ward are drawn on the surface, never under it.
- **Ripples**: a ring from each footfall (timed to the walk clip's foot contacts), plus slow small rings every
  ~1.5 s while idle. Rings are spawned at world positions and **stay in the world**, drifting downstream with the
  flow; they expand to ~1.5 m over 0.8-1.2 s and fade. They never follow the body (that would read as sliding).
- **Wake**: while moving, a V of foam behind the chonk and a small bow wave in front, both longer with speed and
  pushed downstream by the current; on a turn the wake bends along the path it actually took (a trail of world
  points), never a rigid shape swinging with the body.
- **Splash on arrival** in the water from a drag, a throw (Giant's Arm) or a grapple pull: a crown of droplets, a
  white foam burst and a ring, scaled to the chonk's size, 0.4-0.6 s. **Being dragged through the water**: a spray
  at the front and a foam trail along the path.
- **Death in the water**: the body lies half under the surface (the same clip, clipped), never on top of the water.

> Owner 2026-12-13 / verifier 2026-12-14: no circles at the feet, no exceptions. No ripples or rings from feet and no
> splash on landing (rings, crown ring, centred foam burst all removed). What stays: the wake, the bow wave crescent
> and a dragged chonk's foam at its leading edge. Read "splash"/"ripple" below as removed.

### C. Budget, tests, Menagerie

- Ripples and splashes from one pooled list (cap ~64), no per-frame allocations; river overlay + wading effects for
  10 wading chonks within the CTO's frame budget (target <= 0.5 ms/frame at 4x throttle; the CTO judges).
- Pure-function vitest: `waterDepth` (0 at the edge, max mid, monotonic over the ramp), `waterLine` (by depth and
  chonk size, continuous across the edge), ripple radius/alpha over its life and its downstream drift, footfall
  spawn times against the gait's contact times, splash size by chonk size.
- **Menagerie** (Terrain): "Chonk wading": a chonk-0 and a chonk-6 orc walking in from the bank, across the river,
  turning, idling mid-river and walking out; a drag through the water and a throw landing in it; game camera plus a
  low side view. Flagged `review:`; this moves, so the review is in motion (GIFs for the owner).

### D. Review images (artist report)

1. 1280x720 and 1920x1080, switch on: the whole river with the fountain, two chonks wading.
2. 2x crops: the edge shelf with the bed showing through; a chonk-0 and a chonk-6 at mid depth (water line).
3. GIFs or 1/15 s strips (>= 4 s): a chonk entering, crossing, turning and leaving; idle ripples; a drag and a
   throw landing (splash); before/after of the river (switch off vs on).

### E. Done means (step 3c)

1. The river reads as a shallow, fast ford: lighter, translucent violet-blue, bed visible near the edges, still
   flowing (no visible loop under 5 s); nothing on the bed reads as cover.
2. Mud edges end in a wet-gravel shelf, no drop; flow, foam and glints match the fountain's wake and bow wave.
3. Wading chonks are cut at the water line (lower legs hidden), with a foam ring; the line moves smoothly in and
   out with depth, never pops; team ring and ward on the surface.
4. Ripples stay where they were made and drift downstream; footfall rings match the steps; no ring follows the body.
5. The wake trails the real path on a turn and leans downstream; bow wave in front while moving.
6. Splash on a drag, throw or grapple arrival, scaled to the chonk; spray and foam trail while dragged.
7. Within the CTO's frame budget; the vitest set above passes.
8. Menagerie entry live and flagged; GIFs listed for the owner's motion check; credits rows for any new texture.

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
5. (switch off only; switch on: see "River: a wadeable ford") The wider river reads as deep water: darker channel, wet ragged mud edges scaled to the width, glints and flow
   across the whole width, no visible loop.
6. <= 4 rocks per bank, mirrored, same texture and top-left light; shadows scale with the rock, same sun angle as
   stalls and orcs.
7. Fog: soft edge, no hard cache seam or blocks, enemy bank only.
8. Same palette and light as today (before/after image): not brighter, not more saturated, nothing cartoony added.

## Step 8: spawn-shield ward, iron hook, grass specks (2026-12-12)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), round 2 step 8 (soft shield look), with two cheap
> follow-ups from the step 5-7 reviews folded in (the in-game hook, the grass specks). Art-director, mode=brief.
> Code: `chonkShieldLogic.ts` (`drawShield`, called twice in chonk.ts: over the 3D orc and in the 2D fallback),
> `drawMeatHook` / `drawChain` (chonkArt.ts), the grass tile (`grassTile`, chonkArt.ts). All canvas-drawn: game-dev.

### A. The ward (replaces the cyan countdown ring)

**What it is:** a thin magical ward wrapped round the orc for the 5 s spawn shield (owner 2026-12-11: invincible
until a non-shop action). Not a UI ring, not a ground circle, not a hard stroke: a pale, slightly see-through
bubble of cold light around the whole body, like frost-glass, with a faint shimmer moving over it.

- **Shape:** an upright soft ellipse around the orc's body (feet to just over the head; width about 1.3x the orc's
  radius each side), centred on the body, not on the ground. Its edge is the brightest part (a fresnel-like rim,
  1-2 px of near-white fading inward over ~0.25 of the radius); the inside is almost clear (alpha <= 0.12) so the
  orc stays fully readable through it. No outline stroke, no dashes.
- **Colour:** pale silver-blue `#d6ecff`-ish, rim near white. It must not read as a team colour: the right bank's
  rings are cyan/blue, so the ward is told apart by **shape and place** (a bubble around the body, not a ring on
  the ground) and by being nearly white, not saturated. Never cyan `#8fd3f4` again.
- **Shimmer:** one or two faint brighter bands (or a few soft rune flecks) sliding slowly round the bubble, one
  turn every ~1.5 s, so it reads as magic, not a sticker. Gentle: no strobe.
- **Countdown = fade:** no arc, no number, no text, no emoji. Alpha follows the time left (`shieldLeft(sh)`): full
  for the first 3 s, easing down to ~40% at 1 s left; in the last second it flickers (2-3 soft blinks, like a
  failing ward) and is gone the snapshot `sh` reaches 0. When the shield breaks early (move, hook), it pops: one
  short outward fade (150-200 ms, the bubble growing ~15% as it vanishes), no text. "BLOCKED" on a blocked hook
  stays as built.
- **Cost (C2/C4):** bake the bubble once (and per radius bucket at most) into an offscreen canvas at the drawn
  size x devicePixelRatio; per shielded orc per frame: **one `drawImage`** with `globalAlpha` (the shimmer = a
  rotation or a second pre-baked frame chosen by time, not a new path). No gradients or paths created per frame,
  no allocations, no `filter`. 10 orcs, >= 30 fps at 4x CPU throttle, <= 0.2 ms/frame for all shields.
- Both `drawShield` calls (3D-orc path and 2D fallback) use the same ward.

### B. The in-game hook: dark worn iron, sized to its hitbox

The hook drawn in flight (`drawMeatHook`) is glossy white-to-red with black outlines and far bigger than what it
hits (the verifier's step 7 1080 frame: a "big snack" hook longer than two orcs). It should match the shop icons
(chonk-shop.md Part B/D): **dark worn iron, matte.**

- **Material:** iron greys `#3d3a36` to `#6a645c`, a soft lighter edge on the outside of the curve (top-left
  light), a few scratch highlights at most; no white "polished" band, no red gradient over the blade. Blood: a
  few dark drips/smear near the point only (`#5a0e0e`), not half the hook. No black outline stroke: separate it from
  water and grass with a soft dark drop shadow (offset down-right, like the rocks) instead.
- **Eye and chain:** the eye is a dark iron ring (not a black ball with a white highlight); `drawChain` links in the
  same dark iron, slightly lighter than the hook so the chain reads over the river.
- **Size = hitbox (agree with the game-designer before merging):** the hook's bite (outer diameter of the curve)
  equals the hitbox diameter `2r`; whole hook from eye to curve about `3r`. Base r 13 gives a ~40-unit hook (about
  0.9 m at M = 45: a big meat hook, about an orc's forearm); the cap r 38 (hitbox 20 or big snack) gives ~115
  units: huge on purpose, but its bite still equals what it can hit. Drop the `max(22, r*2.4)` sizing.
- Same cost as today (vector paths, no new per-frame allocations beyond today's).

### C. Grass specks

Drop the white specks from the grass tile (they are evenly spread and read as snow, README ground-dressing rule);
keep the yellow flowers, in small loose clusters rather than evenly spread. Baked into the cached terrain: no
runtime cost.

### Temporary / later

- The 2D fallback orc (coloured disc with eyes, used before the 3D orcs load) stays as is.
- Label stacking at the stall (name, "U: shop", gold popups) is a HUD item for a later step.

### Review images (game-dev report; GIFs or 1/15 s frame strips, this is motion)

1. 1280x720 game camera, a fresh spawn on each bank (shield full): strip of the 5 s (one frame per 0.5 s) plus
   frames 1/15 s apart over the last second (the flicker) and over an early break (the pop).
2. The same at 1920x1080, and a 2x crop of a shielded orc next to an unshielded one on the right (blue) bank.
3. A hook in flight over the river and over grass at base size and at the cap (hitbox 20 or big snack), next to an
   orc, at 1080; the chain over the river.
4. A 2x crop of grass at 1080 (no white specks).
5. Perf: fps at 4x throttle with 10 shielded orcs (`scripts` perf record row), shield ms/frame.

### Done means (step 8)

1. The shield reads as a pale ward round the body (bubble with a soft bright rim and a slow shimmer), not a ring,
   not a ground circle, no hard stroke; the orc is fully readable inside it.
2. It never reads as a team colour: a shielded right-bank orc is clearly "blue team + ward", a shielded left-bank
   orc clearly "red team + ward", at 1280x720.
3. It fades with the time left, flickers in the last second, pops on an early break; no arc, number, text or emoji.
4. One drawImage per shielded orc, pre-baked; 10 shielded orcs >= 30 fps at 4x throttle; <= 0.2 ms/frame.
5. The hook is dark worn iron, matte, blood only near the point, no black outline, a soft drop shadow; the chain
   matches; the bite equals the hitbox at base and at the cap.
6. No white specks in the grass; yellow flowers in loose clusters.

> **2026-12-13:** the Flare's warm tint below is withdrawn (owner: no unrequested effects); see step 5.

## Inventory plan step 3: rockless bank dressing + whole-bank fog (2026-12-12)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), "Inventory: 6 slots", step 3 (art-director
> rounds 1-2: A1-A9, R1-R7). Written 2026-12-12 (art-director, mode=brief). Replaces this file's "Rocks" and "Fog"
> sections once step 4 ships. The fountain is step 3b (own brief). The Flare's flame, the Walls and the hook tells
> are steps 5-7: not here.

**Scope and switch.** Build it behind one switch (a module constant or URL flag, the game-dev's choice): off = the
live map as today (rocks and rock-shadow fog), on = the rockless bank + the new fog. Live play stays on "off" until
step 4 flips it in the same deploy that sets `ROCKS = []`. Never ship a frontend that draws rocks the server no
longer has, or the reverse.

### A. Rockless banks: flat dressing, nothing that reads as cover

After step 4 the only cover is placed Walls. Anything on the bank that looks raised will be read as cover the
hook can't pass, so the bare bank gets **flat** dressing only (README "Ground dressing"), baked into the cached
terrain (no runtime cost), from a world-space hash, on the existing grass/mud look (same palette, same top-left
sun, late afternoon).

| Dressing | Size (from `M`, the one metre constant) | Look |
|---|---|---|
| Scuffed dirt patches | 1-3 m, irregular | bare packed earth showing through the grass, soft ragged edge; more of them near the stall, the spawn ring and the bank's river edge (where orcs stand and land) |
| Trampled grass | streaks 2-4 m | grass flattened and a shade yellower, in loose bands; no hard outline |
| Hook drag marks | 1.5-3 m long, 10-15 cm wide | two or three parallel gouges in grass/mud, darker wet earth in the grooves, all running roughly toward the river (the story: orcs dragged across) |
| Bones | 20-40 cm (a rib, a jaw, a long bone; at most one skull per bank quarter, ~20 cm) | old, pale-ochre, half sunk into the grass, a tiny contact shadow; never bright white |
| Pebbles | clusters of 3-7 stones, each <= a fist (10 cm) | mixed sizes, contact shadows; never evenly spread specks |

- **Nothing raised:** no stone bigger than a fist, no logs, stumps, crates, bushes, posts or tall tufts; no cast
  shadow longer than a few cm. At the game camera nothing on the bank may be mistaken for a blocker, a unit, a
  pickup or a Wall.
- **Quiet contrast:** dressing differs from the surrounding grass by <= 0.08 in mean greyscale (bones the only
  brighter spots, and small). The team-colour vs ground rule (>= 0.10) still holds on every dressed patch.
- **Coverage:** about 10-20% of each bank's area, with macro variation (a few larger worn and lusher zones) so the
  bank never reads as a flat green field or a repeat pattern. The yellow flower clusters stay.
- **Fair:** both banks get the same density and the same kinds (not a mirror copy; a different hash seed per bank).
- **Never** on the stall footprint, the spawn slots (the ward must read cleanly there), or in the river; the mud
  edge keeps today's look.
- **Sources:** ambientCG CC0 decals (ground/dirt/mud, scuffs) and Poly Haven CC0 scans for bones and pebbles, baked
  top-down with the bank's sun; or drawn in code. Every asset with its link in CREDITS + /credits.

### B. Fog: the whole enemy bank, revealed in feathered circles

Model (plan Q2): the enemy bank is fogged by default; own bank and river always clear; revealed around each ally
standing on the enemy bank (`FOG_ALLY_R` 160), around each friendly hook tip in flight (`FOG_TIP_R` 140), and
inside active Flares. Watchers see no fog. Dead: the same as alive (your allies still reveal).

- **Opacity re-judged.** Today's `FOG` (.36) was tuned for thin rock wedges. Over a whole bank it must say
  "you can't see here" at a glance, yet stay the owner's "slight fuzzy shadow", never night: fogged ground ends up
  **25-35% darker** than the same ground lit (mean greyscale on the rendered frame) with a **slight cool
  desaturation** (about -30% saturation, a hint of blue-grey). Grass, dirt and drag marks stay recognisable through
  it. No black, no hard pattern, no animated mist this step.
- **The fog's edge at the river:** follows the bank's mud line with the same feather (below); it may spill <= 10
  units onto the mud, never over the water. The river reads fully clear.
- **Reveal circles:** feathered, the feather band 24-32 units wide (scaled with `M`), **centred on the gameplay
  radius** (half fog exactly at R), so what looks revealed matches what `sees()` reveals. A smooth falloff
  (smoothstep-like), no visible ring, no dark rim, no bright halo.
- **Overlaps:** two or more circles merge into one clear area (a union): no seams, no extra-clear spot where they
  overlap, no darker band between them.
- **Moving hook tip:** the circle rides the tip smoothly at 60 fps, no stepping; the fog closes right behind it (no
  trail of clear ground: that would show "nobody there" where the server sends nothing).
- **Neutral vs warm:** ally and hook-tip reveals are neutral (just clear). Only a Flare's circle carries a faint warm
  tint (amber, ~6-10% soft-light/overlay, fading with the Flare's life), so both teams can tell a temporary Flare
  reveal from a permanent one. This step builds the tint on a placeholder Flare circle; the flame itself is step 5.
- **Cost:** must be drawable as a cached base fog layer plus destination-out radial-gradient cutouts (C41,
  <= 0.5 ms/frame at 4x throttle); no full-map rebuild per frame.

### C. Menagerie entry (Terrain showcase): "Chonk bank: rockless + fog"

Both banks and the river at the game camera, 1280x720, the switch on, viewed as team 0, with toggles: fog on/off;
an ally standing on the enemy bank (and one walking a slow loop across it); a hook flying across the river and back
in a loop; a placeholder Flare circle (warm tint, fading over 10 s); rocks/old fog on (the "off" look) for
before/after. Marked `review:` for the owner until OK'd.

### Temporary

Placeholder Flare circle (no flame) until step 5. Wall shadows in the fog (if step 1 makes Walls block sight) come
with the Wall art in step 6. The fountain (3b) is not drawn here.

### Review images (artist report; GIF or 1/15 s strips for anything moving)

1. Full screen 1280x720 and 1920x1080, switch on, fog off: both banks dressed, stalls, river.
2. The same with fog on (team 0 view), no reveal sources: the whole enemy bank fogged.
3. Fog on with an ally on the enemy bank, a hook tip mid-flight and a placeholder Flare, two of them overlapping.
4. 2x crops at 1920x1080: a reveal edge; an overlap of two circles; the fog edge at the mud line; a drag mark + bone
   cluster; a chonk-0 and a chonk-6 orc standing on dressing.
5. GIF (>= 3 s): a hook flying across and back with its reveal circle; the ally walking with its circle.
6. Before/after at 1280x720: today's live map vs switch on (same view).
7. Greyscale measurements: fogged vs lit ground (the 25-35% band), dressing vs grass (<= 0.08), team colours vs
   dressed ground (>= 0.10).

### Done means (step 3)

1. No rocks with the switch on; live (switch off) unchanged.
2. The bank reads lived-in, not empty: dirt, trampled grass, drag marks toward the river, bones, pebble clusters,
   10-20% coverage, same palette and light as today, nothing cartoony.
3. Nothing on the bank reads as cover, a unit or a pickup at the game camera: no raised object, no long shadow, no
   stone bigger than a fist, nothing on spawn slots or the stall.
4. Dressing within 0.08 greyscale of the grass; team colours >= 0.10 from every dressed patch; both banks equally
   dressed, not a mirror copy; no repeat grid.
5. The fogged enemy bank is 25-35% darker and slightly cool/desaturated: clearly "unseen", never night; ground
   detail visible through it; the river and own bank fully clear.
6. Every reveal circle is feathered with its half-fog point at the gameplay radius (160 ally, 140 hook tip); no
   rings, rims or halos; overlaps merge without seams.
7. The hook-tip circle moves smoothly with the tip and leaves no clear trail (GIF).
8. Only the Flare circle is warm-tinted; ally and hook-tip reveals are neutral.
9. Menagerie entry live with all toggles, before/after available; credits rows for every dressing source.

## Inventory plan step 3b: the river fountain (2026-12-12)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), "Inventory: 6 slots", step 3b. Written 2026-12-12
> (art-director, mode=brief). Owner: "there will be a fountain in the middle of the water". Data:
> `FOUNTAIN = (MID, H/2, 45)` in chonk.py: a solid circle r 45 in the middle of the 548-wide river. Outgoing hooks
> reflect off it (circle normal, counts as a bounce), chonks walk in the water around it but not into it, grapples
> attach to it, it is never fogged. Built behind the step 3 `BANK_SWITCH`, live in step 4.

**Scale.** `M` = orcHeight(22) / 2.2 = 45 units per metre, so the fountain is **2 m across** (r 1 m); a chonk-0 orc
is ~1 m wide and 2.2 m tall, a chonk-6 orc almost as wide as the fountain. The river is ~12 m wide. So this is a
squat, heavy well-head in the current, not a civic monument: **at most ~1.6 m tall** (an orc's chest), so in the
tilted camera it never hides an orc standing behind it for more than its legs.

### A. What it is (orc war-camp style)

- A **round basin of rough, dark, wet stone blocks**, crudely fitted and bound with a **rusted iron band** (the
  hook's iron, same worn dark-iron look), standing in the river. Stone: the banks' grey-brown Rock035 look (true
  world scale), darker and glossier up to the waterline, green-black slime and moss on the lower course, dry and
  matte on the rim.
- On the upstream side of the rim a **carved stone boar or orc-skull head** (crude, chipped, no cartoon
  expression) spits a thin arc of water back into the basin; the basin brims over its lip on the downstream side.
- Optional dressing on the rim: one old meat hook or a short length of chain hanging over the edge, a few bones
  wedged in the stones (realistic shapes, not clip-art: see the step 3 review). Nothing else, no banners, no text.
- **Not:** a marble/civic fountain, a gold or clean-cut stone, a glowing magic font, a cartoon water spray.

### B. Footprint, light and camera

- Rendered for the **same tilted camera and sun as the orcs and the stall** (sun top left, cast shadow to the
  bottom right, on the water as a soft darker patch).
- The **drawn waterline circle = the collision circle r 45 within ±6 units** (players must see what hooks bounce
  off and what blocks them); the basin's walls and the spout head may rise up the screen in the tilted view, as the
  stall does. A darker wet contact ring at the waterline makes the edge crisp from the game camera.
- Reads as a solid obstacle at a glance at 1280x720: clearly darker and more textured than the water, a distinct
  rim highlight from the top-left sun. Never confused with fog (the river is never fogged) or with a Wall.

### C. Water around it (animated)

- Thin spout arc into the basin (a few frames or a scrolling strip), a little glinting overflow on the downstream lip.
- In the river: a **bow wave** on the upstream side and a **V wake of foam** downstream (the river flows down the
  screen), with slow ripple rings at the waterline; same foam and glint style as the river's mud edges.
- Nothing loops visibly in under ~3 s. Drawn as a cached sprite + a light overlay (CTO budget: <= 0.2 ms/frame).

### D. Hook bounce and grapple feedback

- **Bounce spark** at the contact point when a hook reflects: a short burst (0.2-0.3 s) of 6-12 orange-white
  sparks flying out along the reflection side, plus 2-3 tiny grey stone chips, and a small splash if it hit near
  the waterline. Played with the existing anvil/clang sound. No text, no ring, no flat UI flash.
- **Grapple bite**: when a grapple attaches, a puff of stone dust and 2-3 chips at the point; the hook stays
  visibly lodged on the rim until the pull ends.
- If the server sends no event for a fountain bounce or grapple attach yet, the game-dev adds one (e.g. `k:"spark"`
  with x, y and the reflected direction); the artist's work is the effect itself.

### E. Delivery and sources

- Baked sprite(s) like the stall (tools/stall-bake pattern): <= 512 px on the long side, transparent, sprite px per
  drawn px >= 1 at 1920x1080, <= 250 KB total; the spout/foam/ripples as a code overlay or a small strip.
- Sources: Poly Haven CC0 (rock/stone scans, textures) and ambientCG CC0 (Rock035, moss, wet stone), or a Sketchfab
  CC0/CC-BY original fountain or well model if one fits the look (credits row, AI-sign check). Every source on
  /credits. Bake script committed.
- **Menagerie** (Terrain): "Chonk fountain" entry, the fountain in a stretch of river at the game camera, with a
  looping hook throw that bounces off it (spark), a grapple biting it, and a chonk-0 and a chonk-6 orc wading past.
  Flagged `review:` for the owner.

### Not this step

Orcs wading in the river (legs in the water, ripples round them) and whether the river still reads as deep water
now that chonks may walk in it: raise with the planner; the river look in this file's "River" section says deep
water, which no longer matches a walkable river.

### Review images (artist report; GIF or 1/15 s strips for anything moving)

1. 1280x720 and 1920x1080, switch on: the whole river with the fountain, both banks visible.
2. 2x crop at 1920x1080: the fountain with a chonk-0 and a chonk-6 orc beside it; the collision circle drawn as a
   1 px debug outline in one extra image to check the ±6 fit.
3. GIF/strip >= 3 s: spout, overflow, bow wave, wake, ripples.
4. Strip of a hook bouncing off it (the spark, frame by frame around the hit) and of a grapple biting it.

### Done means (step 3b)

1. Reads as a crude, heavy, wet stone basin with a rusted iron band and a carved spout head: orc war-camp, not
   civic, not magic, nothing cartoony.
2. 2 m across, <= ~1.6 m tall; the waterline matches the r 45 collision circle within ±6 units (debug image);
   it never hides an orc behind it beyond the legs.
3. Same sun and shadow direction as the stall and the orcs; readable as a solid obstacle at 1280x720.
4. Water in motion: spout, overflow, upstream bow wave, downstream foam wake, ripples; no loop seen under ~3 s.
5. A hook bounce shows orange-white sparks and chips at the contact point for 0.2-0.3 s with the clang; a grapple
   shows dust and chips and stays lodged; no text or UI ring.
6. Never fogged; fits the cached-sprite + overlay budget; sprite sharp at 1920x1080.
7. Menagerie entry live and flagged; credits rows for every source.

## Inventory plan step 5: the Flare (2026-12-14)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), "Inventory", step 5. Written 2026-12-14
> (art-director, mode=brief). Replaces the Flare parts of plan item A1/A2 and of the step 3 brief (light pool,
> warm tint, flicker): withdrawn under the owner's 2026-12-13 rule (no unrequested indicators, README).
> Owner's definition, all this brief serves: **"removes the fog of war from a radius for 10 seconds"**.
> Numbers (chonk.py / plan item table): thrown at the cursor, 0.4 s flight, lands on the river or the enemy bank,
> radius 200, burns 10 s, both teams see it, at most 2 per team.

Only two things are drawn: **the flare itself** (so players see where the clearing comes from) and **the cleared fog**
(already built in step 3: the feathered cutout at radius 200). Nothing else.

### A. The flare object

- A **clay fire-pot**: a fist-sized (~25 cm, about 11 units) rough brown-red clay pot with a pitch-soaked rag stuffed in
  its mouth, burning. Matte, chipped, sooty near the mouth. Orc war-camp, not a modern road flare, not magic.
- **Flame:** a small real-looking orange-yellow flame (~40 cm tall, so it shows in the tilted camera), licking and
  wavering (not a looping 2-frame flip), plus a thin dark smoke wisp drifting downstream/away. That is the whole effect.
- **In flight (0.4 s):** the pot visibly arcs from the thrower's hand to the landing point, tumbling, the flame
  trailing a little. It must not pop into existence at the landing point.
- **Landing:** it settles where it lands. On grass it sits tilted on its side; on the river it bobs gently in place
  (burning pitch floats). No impact burst, no splash ring, no flash.
- **End:** in the last ~1 s the flame gutters down and goes out; a last smoke wisp; the pot stays a moment as a
  dark ember-less shard, then is gone. The fog closes over the same last ~1 s (step 3's cutout, alpha 1 -> 0).
- **Start:** the cutout opens over ~0.3 s as the pot lands (no instant pop).
- Same for both teams: the enemy sees the same pot and flame and the same clearing.

### B. Not allowed (owner rule)

No light pool, warm tint or glow on the ground; no ring, circle, disc or outline at the flare or at the radius; no
countdown arc or number; no sparks, embers shower or particles beyond the single smoke wisp; no UI marker. Step 3's
Flare tint is removed from the fog code (ally, hook-tip and Flare cutouts all look the same).

### C. Delivery

- Pot: a tiny baked sprite (a few angles for the tumble) or code-drawn; flame and smoke code-drawn or from a CC0
  fire/smoke flipbook (Poly Haven / ambientCG / CC0 source) with a /credits row. Small atlas (<= 128 KB).
- Pure-function vitest: flight position over 0.4 s, flame size and cutout alpha over the 10 s life (open ~0.3 s,
  close over the last ~1 s), bob on water only.
- Frame cost negligible next to the river overlay (CTO judges); 4 Flares lit at once.
- **Owner review on the live site only:** a Menagerie Effects entry **"Chonk flare"** (thrown onto grass and onto
  the river, full 10 s life, flagged `review:`) and the preview URL for the game view. Local frames/GIFs are for the
  art-director only; never hand them to the owner.
- **Also in this pass:** remove the `review:` flag from the Menagerie "Chonk wading" entry (owner OK'd it).

### D. Review material (art-director)

1. 1280x720 game view, fog on, one Flare burning on the enemy bank and one on the river.
2. 2x crops of the pot burning on grass and on water.
3. 1/15 s strips: the throw (flight + landing, 0-0.8 s) and the end (last 1.5 s).

### Done means (step 5)

1. The pot reads as a burning clay fire-pot at 1280x720 and sits at the centre of the cleared area.
2. The flame moves like fire (no visible 2-frame loop); one thin smoke wisp; nothing else drawn.
3. The throw is visible as an arc from the thrower; no pop-in at the landing point; no burst, ring or flash.
4. The cleared area opens in ~0.3 s and closes over the last ~1 s as the flame gutters out.
5. No light pool, tint, glow, ring, disc, countdown or particles; the Flare's cutout looks like the ally/hook-tip ones.
6. On the river it bobs in place; on grass it lies still.
7. The enemy view shows the same pot, flame and clearing.
8. Menagerie "Chonk flare" live and flagged; "Chonk wading" unflagged; credits row for any new source.

## Inventory plan step 6: the Wall (2026-12-14)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), "Inventory", step 6. Written 2026-12-14
> (art-director, mode=brief). Owner's words, all this brief serves: **"wall (consumable) - survives 10 hits from enemy
> hooks, or 1 minute. whichever is less"**; Walls replace the old map rocks and are what grapples attach to.
> Data (plan item table): a **24 x 120** vertical rect (world units; `M` = 45 units/m, so ~0.5 m thick, ~2.7 m long),
> placed on your own bank or in the river; blocks walking and every hook (hooks bounce); only enemy hook hits count;
> gone at the 10th enemy hit or after 60 s. Binding rules (README): the owner's noun, realistic not cartoony, nothing
> unrequested, owner reviews live only. Supersedes the plan's step 6 extras (team pigment shift, dust) and README
> mentions of a team tint for Walls.

### A. What it is

- **A wall**, orc war-camp style: a short run of rough split logs and sharpened stakes driven upright into the ground,
  side by side, lashed with rope and a couple of rusted iron bands, braced by one slanted prop on the back. Bark on,
  split faces pale and weathered, ends hacked to points, dirt and moss at the foot. Matte, worn.
- **Height ~1.4 m** (chest-high on a 2.2 m orc): clearly a wall, never taller than an orc, so in the tilted camera it
  hides at most the lower half of an orc standing behind it.
- **Footprint = the 24 x 120 rect within ±6 units** (what players see is what blocks hooks and feet); the stakes rise
  up the screen in the tilted view, like the stall and the fountain. Same sun (top left) and soft cast shadow down
  right as the stall and fountain. It reads as solid and unpassable at 1280x720 and never as a rock or a chonk.
- **In the river:** the same wall standing in the water, cut cleanly at the waterline, wood darker and wet below
  ~0.3 m. No foam, ripples, rings or splash around it.
- Same for both teams: no team colour, tint, flag or marker.

### B. Hits and time as physical damage only (no UI)

- **Hits (10 -> 0):** each enemy hook hit leaves visible damage: 3-4 damage stages are enough (fresh / chipped and
  cracked / stakes split and a band hanging loose / leaning, gaps, one stake broken off). A player can tell "nearly
  broken" at a glance from the wood itself.
- **On each hit** (and when any hook bounces off it): a short burst of 3-6 wood splinters from the contact point and
  a small shudder of the wall (~0.15 s). No sparks (it's wood), no flash, no number.
- **Time (60 s):** nothing shows until the last ~3 s, then the wall creaks visibly: a slow lean and a slight sway, so
  its fall is not a surprise. No countdown, bar or fade.
- **End (10th hit or 60 s):** it collapses: stakes topple and fall flat over ~0.4 s, lie a moment, then fade
  (~0.5 s). In the river the fallen logs sink/fade at the waterline.
- **Placing:** no pop-in: the stakes drive down into the ground from above over ~0.25 s with a little shudder on
  impact. No dust cloud, no ring, no preview outline on the ground beyond what the game-dev already needs for aiming
  (if a placement preview is needed, it is a ghosted version of the wall itself, never a rectangle or circle).
- **Grapple:** the grapple's hook bites into the wood and stays lodged until the pull ends, with the same 3-6
  splinters; consistent with the fountain bite.

### C. Not allowed

No HP bar, pips, numbers, countdown, outline, glow, rings, discs, team tint, flag or dust; nothing at any chonk's feet.

### D. Delivery

- Baked sprites from a 3D build (like the stall/fountain bake: one orientation, the rect is always vertical), one per
  damage stage plus the fallen pose; sharp at 1920x1080, <= 512 px long side, all stages <= 256 KB. Splinters, shudder,
  planting, lean and collapse in code.
- Sources: Poly Haven / ambientCG CC0 wood, bark, rope and rusted metal textures or log/plank models, or a Sketchfab
  CC0/CC-BY original if one fits; /credits rows; bake script committed.
- Pure-function vitest: damage stage from hits (10 -> 0), planting/lean/collapse timing, footprint matches the rect.
- **Owner review live only:** a Menagerie Effects entry **"Chonk wall"** (placed on grass and in the river; hit one
  by one to destruction; one left to time out; a grapple biting it), flagged `review:`, plus the preview URL
  `/chonk-sticks?preview=wall`. Local frames are for the art-director only.

### E. Review material (art-director)

1. 1280x720 game view: a wall on a bank and one in the river, chonk-0 and chonk-6 beside them.
2. 2x crops of each damage stage and of the waterline; a debug image with the 24 x 120 rect outlined (review only).
3. 1/15 s strips: planting; a hit with splinters; the last 3 s of a timeout; the collapse; a grapple bite.

### Done means (step 6)

1. Reads as a realistic orc-camp wall of lashed stakes and logs, chest-high, not a rock, fence prop or cartoon.
2. Footprint matches the 24 x 120 rect within ±6 (debug image); same sun and shadow as stall and fountain.
3. Damage visibly grows over the hits in 3-4 stages; "nearly broken" readable at 1280x720 without any UI.
4. Each hit or bounce: 3-6 splinters and a short shudder; no sparks, flash or numbers.
5. Timeout: a creak/lean in the last ~3 s; collapse in ~0.4 s, then gone; no countdown or fade-out bar.
6. Planting drives in over ~0.25 s, no pop-in, no dust, no ring or rectangle on the ground.
7. In the river: clean waterline, wet dark wood, no foam/ripples/rings.
8. No team tint, outline, glow, HP display or marker anywhere; nothing at any chonk's feet.
9. Menagerie "Chonk wall" live and flagged, preview URL works; credits rows for every source.

## Inventory plan step 7: item objects + item icons (2026-12-14)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), "Inventory", step 7 ("Hook tells + item icons").
> Written 2026-12-14 (art-director, mode=brief). **Supersedes the plan's step 7 extras**, which predate the owner's
> rules: no totem ground ring or heal-radius ring, no glow, no heal motes, no burn-down tell, no armed tell, no flash
> on a Backhook catch, no bounce spark or chain brighten/lengthen for Bouncy, no landing puff for Giant's Arm, no
> lingering scorch. Every item is a **physical object or motion** that makes the owner's words read, nothing more
> (README: no unrequested indicators; owner reviews live only). Numbers from `ITEMS` in arcade-backend chonk.py;
> `M` = 45 units/m. Same sun (top left), cast shadow down right, matte worn orc war-camp materials as the stall,
> fountain and Wall. Same look for both teams: no team colour, tint or marker on any item.

### A. Healing totem (`totem`: body r 14, heals within 110 for 20 s, one enemy hook kills it)

- **Object:** an orc-camp totem: a carved, weathered post about **1.5 m** tall (shorter than a 2.2 m orc), base
  ~0.6 m (footprint = the r 14 circle within ±4), crude face carved in it, a bound bundle of herbs and a bone or two
  lashed near the top, rope and leather wraps, a few dried-blood or ochre smears. Wood, bone, hide: matte, no glow.
- **Placing:** driven into the ground from above over ~0.25 s with a small shudder, like the Wall; no pop-in, no dust,
  no ring. In the river: same post standing in the water, clean waterline, wet dark wood below it, no foam or rings.
- **Its 20 s:** nothing shows the timer or the heal radius (owner: "show by the object only"). At expiry it leans
  and topples over ~0.4 s, lies a moment, fades (~0.5 s).
- **Killed by a hook (or mine / Arm landing):** the hook strikes it, it snaps at the base and falls the way it was
  hit (~0.3 s), then fades. No splinter burst, flash or number.

### B. Land mines (`mines`: body r 14, up to 3, arm 1.5 s, trigger 40, blast 70; hooked = disarmed, own hook replants)

- **Object:** a squat clay or tarred-wood powder pot sunk in the earth to its shoulder, top ~0.5 m across (r 14
  footprint ±4), studded with a few rusty iron spikes, a short tarred fuse or a striker plate on top, dirt pressed
  round it. In the river: the same pot set on the bed, its spiked top just breaking the surface, wet, no ripples.
- **Placing:** dropped into place and settles into the ground over ~0.3 s. **No armed tell** (no light, colour
  change or ring when it arms). Enemies see it only when the game shows it (fog / `seen_within`): same object, no
  outline when revealed.
- **Exploding:** minimal and realistic, enough to read "a mine went off": one fireball-and-dirt burst ~0.4 s (on
  water: a white water column instead of fire), a short puff of dark smoke gone by ~1.2 s, the pot gone. No
  shockwave ring, no lingering scorch decal, no screen flash, no numbers. Effect sprites from CC0 sources or code.
- **On a hook (motion review):** the pot hangs from the meat hook's point by its rim or a spike, swinging with the
  drag (pendulum lag behind the hook, no rigid attach), dirt crumbs fall away once; a disarmed pot dragged to the
  thrower drops at its feet (or is replanted by its owner, same settle motion). Never a pot floating beside the hook.

### C. Giant's Arm (`arm`: grab 100, throw 650, flight 0.6 s, lobbed over Walls and fountain)

- **Thrower (live 3D orc, motion review):** reaches toward the target, the clawed hand closes on it (on the scruff,
  arm or leg: the hand visibly holds it, no gap), heaves it up and over the shoulder and releases at the top of the
  swing, facing the landing spot. The thrower's feet stay planted (no sliding), body weight shifts into the throw.
  A Mixamo lift/throw clip on Warrok (humanoid on humanoid, allowed); the held chonk follows the hand bone.
- **Thrown chonk:** a high lob (visible arc in the tilted camera: the orc rises up the screen and comes down, its
  shadow stays on the ground and moves along the straight line, smaller at the top of the arc), tumbling/flailing
  (a falling clip plus a slow roll), lands hard: a short knock-down or stagger clip, then up. No dust puff, no ring
  at the landing spot. In the river it lands in the water with the existing wading water line (no new splash art).
- Landed-on enemy: a flinch / knock-back clip only (it takes damage; the game's normal hit reaction is enough).

### D. Grappling hook (`grapple`: range 600, flight 1600 u/s, pull 600 u/s; attaches to Walls and the fountain only)

- **Object:** a small iron grapnel, 3-4 curved prongs, ~0.35 m across (clearly smaller and lighter than the meat
  hook), on a **hemp rope**, pale brown, slightly twisted, not a chain. Nobody can mistake it for the meat hook at
  1280x720: different silhouette (star of prongs vs one big barbed hook) and rope vs chain.
- **Throw:** the caster swings and throws it (its own short throw clip or the hook throw clip with the grapnel in the
  hand); the grapnel spins in flight, the rope pays out behind it with a slight sag, never a dead-straight line.
- **Bite:** the prongs lodge in the Wall's wood (the Wall's existing bite) or hook over the fountain's stone rim;
  the rope snaps taut. A miss flies to max range, falls, and is reeled back with a slack, dragging rope.
- **Pull:** the caster is yanked along the rope: leaning toward the anchor, both hands on the rope, legs trailing,
  feet off the ground or skimming (never a walk cycle sliding along); the rope shortens, taut. On arrival the
  caster lands on its feet and the grapnel is pulled free and reeled in.

### E. Backhook (`backhook`, permanent)

- While owned, the thrower's meat hook (drawMeatHook) has a **second barb pointing back** toward the eye, the same
  dark worn iron as the hook, clearly visible at 1280x720 on the hook in flight and at rest in the hand. Nothing
  else: no flash, glow or sound-only cue on a return catch; the catch reads by the chonk being dragged.

### F. Bouncy (`bouncy`, permanent)

- No extra look: the hook bouncing further is the tell (owner rule). The hook head stays the normal meat hook.

### G. Item icons (`public/sprites/chonk-sticks/items.json`)

- Same rig and contract as [chonk-shop.md](chonk-shop.md) Part B: three-quarter camera 20-30° above, warm key upper
  left, cool fill, rim light, transparent, no text, subject ~70% of the frame clear of the hotkey/charges corners,
  160 x 160 frames, 3 x 3 atlas (480 x 480, the ninth frame left empty), <= 512 x 512 and <= 256 KB. Each icon is a
  render of the **game's own prop** (the same model as in play), judged at the 84 px bar tile: one silhouette, no
  small detail that turns to mush, readable apart from the six shop-stat icons.

| Key | Subject | Reads as |
|---|---|---|
| `flare` | the step 5 flare stick, burning tip, a curl of smoke | a flare |
| `wall` | a short run of the Wall's palisade, three-quarter view | a wall |
| `totem` | the totem post, face and herb bundle toward camera | a healing totem |
| `backhook` | the meat hook with its reverse barb, chain trailing | a double-barbed hook |
| `bouncy` | the meat hook glancing off a palisade log, chain kinked back at the contact | a ricochet |
| `grapple` | the grapnel with a coil of hemp rope | a grappling hook |
| `arm` | Warrok's huge clawed arm hoisting a smaller orc by the ankle, upside down | throw a chonk |
| `mines` | the spiked powder pot half sunk in dirt, fuse on top | a mine |

### H. Delivery

- Totem, mine and grapnel: 3D builds baked to sprites like the Wall (or live 3D where the game already renders
  props live); Backhook barb in drawMeatHook (vector); motions in code + Mixamo clips on Warrok (Mixamo never in git,
  private S3). Sources: Poly Haven / ambientCG CC0 wood, bark, rope, clay, rusty iron, fire/smoke; Sketchfab CC0/CC-BY
  originals if one fits. /credits rows for every source. Pure-function vitest: placement/topple/explosion timing,
  footprints vs body r, atlasProblems covers all 8 item keys.
- **Owner review live only:** preview URL `/chonk-sticks?preview=items` (each item placed/used in a loop: totem
  planted, timed out, hooked; 3 mines planted, one hooked and dragged, one set off on land and one in the river;
  Giant's Arm throwing an ally and an enemy; a grapple to a Wall, to the fountain and a miss; a Backhook hook thrown)
  and flagged Menagerie entries **"Chonk totem"**, **"Chonk mines"**, **"Chonk giant's arm"**, **"Chonk grapple"**,
  **"Chonk backhook"** and **"Chonk item icons"** (the atlas at 84 px and 160 px).

### I. Review material (art-director)

1. 1280x720 game view: totem, a mine (owner's view), a Backhook hook in flight, a grapnel on its rope, chonks beside.
2. 2x crops: totem and mine on grass and in the river; Backhook head beside a normal hook; grapnel beside meat hook.
3. 1/15 s strips: totem plant / timeout / hook-kill; mine plant / explode (land, water) / hooked drag; Giant's Arm
   from side and game camera (grab to landing); grapple throw / bite / pull / miss. Motion via `scripts/art-motion.py`
   where the Menagerie entry supports it.
4. The icon atlas at 84 px next to the six shop icons; /credits rows.

### Done means (step 7)

1. Totem reads as a carved orc-camp healing post, ~1.5 m, footprint = r 14 ±4; no glow, ring, motes or timer.
2. Totem plants without pop-in, topples at 20 s and snaps/falls when hooked; no splinter burst, flash or number.
3. Mine reads as a spiked powder pot sunk in the ground (and in the water); no armed light, colour change or outline.
4. Mine blast reads as an explosion in <= 0.4 s (fire+dirt on land, water column in the river), smoke gone by ~1.2 s;
   no shockwave ring, lingering scorch or screen flash.
5. A hooked mine hangs from the hook point and swings with the drag (lag, no rigid or floating attach).
6. Giant's Arm: the hand visibly holds the grabbed chonk (no gap), thrower's feet planted, release at the top of the
   swing; the thrown chonk arcs up and down with its shadow on the ground, tumbles, lands and gets up; no puff/ring.
7. Grapnel: 3-4 prongs on a hemp rope, unmistakably not the meat hook at 1280x720; rope sags in flight, snaps taut on
   the bite; the caster is pulled (not walking/sliding) and lands on its feet; a miss falls and reels back slack.
8. Backhook: a reverse barb on the hook head, visible at 1280x720, only while owned; nothing on a catch.
9. Bouncy: no added look.
10. Icons: 8 keys in a 3 x 3 atlas within size limits, each a render of the in-game prop, readable at 84 px and
    distinct from each other and the shop-stat icons; no text.
11. Nothing at any chonk's feet; no team tint, glow, ring or marker on any item; nothing over the HUD.
12. Preview URL and the six Menagerie entries live and flagged; /credits rows for every source.

### Review: `arm` icon round 3 (2026-12-14, abe84741, live 195fcf25faf2): FAIL

Judged on the live atlas (items-cdd7518c.png) at the 84 px shop cell and the 50 px slot icon, colour and greyscale,
next to the other seven items. Better than round 2 (skin lifted off the tile, fist and ankle separate), but:
- The "giant's arm" is a stubby cut-off fist block at the top, smaller than the orc it holds: nothing says *giant*.
- The hanging orc's mottled olive skin, red wraps and dangling arms read as a shaggy goblin/scarecrow raising a
  mallet overhead, the right way up; head-down is not readable (no head shape at the bottom).
- The subject is a thin vertical sliver (~45 % of the frame width): at 50 px it is a speck.

**Round 4 fix list (artist, same rig and atlas cell):**
1. Make the arm the hero: a massive green clawed forearm entering from the top/upper-right frame edge (bicep cut by
   the frame, not a severed stump), at least as wide as the held orc's torso, knuckles and claws clearly wrapped round
   the ankle. Drop the gap trick if the claws read as a grip.
2. The held orc at about half the arm's mass, clearly upside down: head and both arms hanging toward the bottom,
   a readable head silhouette (ears/tusks/jaw) at the bottom, legs up. Tilt the whole hold ~20-30° off vertical so it
   reads as a swing, not a figure standing.
3. Fill the frame: subject ~70 % of the width and height (diagonal composition), corners clear.
4. Simplify value: one flat, lighter skin tone per orc (big arm a shade darker than the small orc, or the reverse),
   no camouflage mottling, red wraps reduced so they don't read as a weapon.
5. Check at 50 px greyscale before handing over: "big hand holding a small upside-down orc" must be the first read.

### Review: `arm` icon round 4 (2026-12-14, 29912893, items-b73bae73.png): FAIL (style only)

Composition fixed: at 84 and 50 px (colour and grey) it reads at once as "a huge fist holding a smaller orc
upside down", fills the frame, and is distinct from the other seven. Keep the pose, framing and arm size. But the
look broke the direction ("realistic rendering, not cartoony"; "sits in the set, not brighter, not glossier"):
- The fist is a smooth, untextured toy mitten (Hulk-hand), no claws visible; the held orc is flat pale lime with no
  skin texture. It is by far the brightest, most saturated tile in the bar: it looks pasted in from another game.
- The held orc's head is not findable (the dark loincloth patch in the middle is the strongest shape on the body).

**Round 5 fix list (artist, same pose and framing):**
1. Use the in-game orc skin (Warrok's textured olive skin and its normals/roughness ~0.7) on both orcs; no flat
   untextured material, no self-lit glow. Lift brightness only as far as the brightest other icon (the grapple rope).
2. The big arm: thick dark claws on the knuckles/fingertips, knuckle and vein shading, the leather wrist band kept.
3. Held orc one value lighter than the arm, not lime; its head at the bottom with a readable tusked jaw/ears
   silhouette; loincloth darker but smaller than the head in the frame.
4. Recheck at 50 px greyscale: the read "big clawed hand holding a small upside-down orc" must survive.

### Review: `arm` icon round 5 (2026-12-14, f022bf55, items-bd2dce37.png): PASS

At the 84 px shop cell it reads as "a big clawed orc fist holding a smaller orc upside down by the ankle": textured
Warrok skin on both, dark claws and knuckle shading, leather wrist band, held orc's open jaw at the bottom. It now
sits in the set (value and saturation like its neighbours, no glow, no toy look) and stays distinct from the other
seven in colour and greyscale. Weaker at the 50 px slot (the slot's "Giant's Arm" label carries it there).
Polish later, not blocking: (a) fist and held orc share one value, so at 50 px they merge into one green knot: the
held orc one value lighter would split them; (b) no tusks or readable ears on the held orc's head.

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
| `hook_length` | (added 2026-12-12, Part D) the meat hook resting at the front, a long chain paying out behind it from a heavy timber-and-iron winch drum with several coils still wound | a longer chain |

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

## Part D: `hook_length` icon (2026-12-12, plan step 6)

> Plan: [docs/arcade/chonk-sticks.md](../arcade/chonk-sticks.md), round 2 step 6 (hook length becomes a 7th shop
> stat, 20 levels). Art-director, mode=brief. Same rules and bake rig as Part B (arcade-shop.md: three-quarter camera
> 20-30° above, warm key upper left, cool fill, rim, transparent, no text, subject ~70% of the frame clear of the
> hotkey/cost/level corners, 160 x 160 per frame). Bake with `arcade-frontend/tools/shop-bake` (same scene, same
> lights, same hook model and material as `hook_speed` / `hitbox` / `damage`).

**Subject:** "your chain is longer". A heavy winch drum (dark weathered timber with two iron hoops, an iron crank) sits
at the back of the frame, lower right, several coils of chain still wound on it; a long run of chain pays out from
it in a loose S-curve across the frame toward the front left, ending in the meat hook lying at rest (point up, barb
visible). The chain's length is the point: at least three times the hook's length is visible, links big enough
to read as links at 52 px (about 8-10 visible links). Hook and chain: dark worn iron, roughness ~0.6, scratches
catching the rim light, no shine, no blood (blood is `damage`).

**Must not read like its neighbours at 52 px greyscale:**
- `hook_speed` = the hook in flight, chain stretched straight on a diagonal, motion blur. Here: no motion blur, the
  hook at rest, the chain slack and curving, the drum a big dark round mass. The silhouette is "round drum + curve",
  not "diagonal line".
- `hitbox` = one oversized hook with a small one behind. Here the hook is small in the frame (about a quarter of
  its width); the drum and chain carry the image.

**Atlas:** widen to 4 x 2 = 640 x 320: the six existing frames keep their pixels and their x/y (copy, don't
re-render), `hook_length` goes at (480, 0), the cell at (480, 160) stays empty and transparent; update `shop.json`
(width 640, the new frame). PNG
with alpha, growth ≤ 8 KB over today's 76.7 KB shop.png (quantise the new cell if needed; no visible banding on the
chain's rim light). The vitest atlas check covers all seven keys.

**Credits:** add or extend the /credits row (creditsData.ts) for the Chonk shop icons: "hook, chain and winch made in
code (three.js), baked with the shop rig". If any CC0 texture is used on the drum (e.g. ambientCG/Poly Haven wood),
name and link it.

### Review images (Part D)

1. The new cell at 2x, and the 4 x 2 atlas on black.
2. All seven icons side by side at 52 px, in colour and in greyscale.
3. The Chonk shop popover at 1280x720 with 7 items, `hook_length` hovered.

### Done means (Part D)

1. `hook_length` reads as "a long chain paying out from a winch drum, hook at the end" at 52 px; a player
   wouldn't mistake it for `hook_speed` or `hitbox` (greyscale strip).
2. Same rig, light and iron material as the other Chonk icons: it sits in the set, not brighter, not glossier.
3. Hook and chain dark worn iron, no chrome, no blood; drum dark timber with iron hoops; no text or emoji.
4. Subject clear of the hotkey/cost/level corners; clean alpha (no halo, no specks).
5. Atlas 640 x 320, six old frames unchanged pixel for pixel, growth ≤ 8 KB, atlas check passes, credits row present.

## Follow-ups for later briefs (art-director, 2026-12-12, from the step 5 map reviews)

- **In-game hook** (`drawMeatHook`, chonkArt.ts): glossy white-to-red gradient with black outlines, about 80% of an
  orc's height on screen. It should match these icons: dark worn iron, matte, no outline, blood only as drips.
  Its drawn size may follow the hook hitbox (HOOK_R + upgrades): agree the size with the game-designer before
  shrinking it.
- **Label stacking at the stall:** "Alice", "U: shop" and gold popups ("+100 team") overlap each other at the
  stall near the screen edge (step 5 review frames: "U: shop" half covered). The labels need one stack order
  with fixed spacing, clamped inside the view.
- **Combat text:** BULLSEYE still carries a 🎯 emoji (plan step 7 removes it with the HEADSHOT text).
- **Grass specks:** the evenly spread white specks in the grass tile may read as snow (README ground-dressing rule);
  keep the yellow flowers, drop or cluster the white.

## Part E: Bloodletter item icon (2026-12-17, tps feedback plan step 11)

> Plan: [docs/feedback-2026-12-17.md](../feedback-2026-12-17.md#steps) steps 11-14, item d3ff0928 ("a Bloodletter
> item that causes the hooked enemy to lose health for the distance that they are dragged"). Rig, frame and atlas
> contract: [chonk-sticks.md](chonk-sticks.md) "G. Item icons". The game-dev wires it into step 14, which waits
> for this icon (no dev graphics).

**The icon.** The 9th cell of the items atlas, `bloodletter`, at (320, 320) (the cell that is empty today). The
atlas stays 480 x 480.

| Key | Subject | Reads as |
|---|---|---|
| `bloodletter` | the meat hook's head alone (no chain) with a row of 5-6 crude saw teeth filed into the inside of its curve; three dark blood drips hang from the teeth and the point, and a short broken line of 4-5 drops trails behind it on the transparent ground, in the direction it was dragged | a hook that bleeds what it drags |

- **Tell it apart from the other hook icons.** Backhook has a reverse barb and its chain. Bouncy has a palisade log
  and a kinked chain. Bloodletter has no chain, saw teeth on the inside curve, and drips plus a trail of drops.
  The saw teeth and the drop trail must still read at 84 px and in greyscale.
- **Materials:**
  - Iron: the same dark worn iron as the other hook icons, roughness ~0.7, no chrome, edge wear where the teeth
    were filed.
  - Blood: dark and slightly brown (#5a1410 .. #7a1c16), wet (roughness ~0.25) but not glossy-bright. Drips only.
    No pool, spray or gore: the game shows blood only as drips.
- **Lighting:** the same rig as the 8 item icons: three-quarter camera 20-30° above, warm key upper left, cool
  fill, rim light, transparent background.
  - The subject fills ~70% of the frame and stays clear of the hotkey and charges corners.
  - No text, emoji or glow.
- **In game:** nothing changes the look of the hook or the dragged chonk (plan AD3). No blood trail, particles or
  numbers: the dragged chonk's health bar dropping is the only cue. The icon is the only new art.
- **Delivery:**
  - The atlas is re-baked with the same rig, and the 8 old frames stay pixel for pixel.
  - The new hashed `items-<hash>.png` and `items.json` frame `bloodletter` are added; growth is at most 20 KB
    and the total stays within 256 KB.
  - `atlasProblems` covers 9 keys.
  - /credits: extend the Chonk item icons row (hook made in code, baked with the shop rig).

### Review images (Part E)

1. The new cell at 2x on black and on the stone HUD colour.
2. The 9 item icons side by side at 84 px, in colour and in greyscale, plus the shop popover at 1280x720 with
   Bloodletter hovered.
3. The `Chonk item icons` Menagerie entry flagged for the owner.

### Done means (Part E)

1. At 84 px a player reads "a jagged hook that makes them bleed". It isn't mistaken for Backhook or Bouncy in
   the greyscale strip: no chain, the teeth are visible, the drop trail is visible.
2. It sits in the set: same rig, light, scale and iron as the other 8 icons, not brighter or glossier.
3. The blood is dark and matte-wet, drips and drops only, with no pool, spray or gore. No text, emoji or glow.
4. Clean alpha (no halo or specks). The 8 old frames are unchanged, the atlas is 480 x 480 at <= 256 KB, the atlas
   check passes for 9 keys, and the credits row is present.
5. In game nothing else changes: no trail, particles or numbers on a bleeding chonk.

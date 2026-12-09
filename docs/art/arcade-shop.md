# Art brief: shop popover + item sprites (Bling My Grunt first)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#steps), step 2 (art part). Written 2026-12-09
> (art-director, mode=brief). Builds on [arcade-hud.md](arcade-hud.md) (stone/iron look). Code is in place: shop.ts,
> shopLogic.ts (`SHOPS`), `.shop-*` in hud.css; atlas contract in docs/art/README.md and docs/arcade/bling-my-grunt.md.
> Tech limits: docs/tech/feedback-2026-12-08.md D1 (one atlas per game ≤ 1024², ≤ 4 MB GPU, baked once, no runtime
> WebGL renderer for icons) and 1.1 (UI/DOM ≤ 2 ms).

## Rule (new, added to docs/art/README.md)

**A shop icon is a render of what the item visibly adds in the game.** Bling's grunt upgrades already change the
grunt (blingLook.ts / blingDress.ts: the axe grows and changes metal, burns with splash, a second axe from attack
speed 10, shoulder plates + helmet, bulk, green life glow, boots + dust). The icon shows that same thing, so the
shop teaches the player what their grunts will look like. No emoji, no clip-art, no painted symbols, no text.

## Bling's eight sprites (keys from `SHOPS["bling-my-grunt"]`)

| Key | Subject (render of the art-package model/prop) | Reads as |
|---|---|---|
| `damage` | the grunt's axe alone (makeAxe), diagonal, head upper-right, larger scale | one big axe |
| `atk_speed` | two of the same axes crossed (the twin-axe look from level 10) | two axes |
| `splash` | the axe head wreathed in fire (the burn look at splash 20, flame from the Effects page "fire") | burning axe |
| `armor` | a shoulder plate with the helmet behind it, both steel | armour pieces |
| `health` | Warrok head-and-shoulders, front three-quarter, at full bulk (health 20) | a big orc |
| `regen` | Warrok's raised fist and forearm inside the green life glow (regen 20) | green-glowing fist |
| `move_speed` | one boot, side view, steel, with the level-5 dust puff behind the heel | boot kicking dust |
| `count` | three whole grunts in a staggered row, seen from slightly above, nearest one largest | a squad |

- Metals: show **steel** (`METALS[2]`, #c9ced6) on axe, plates, helmet and boot: iron is too dark to read on the stone.
  Brass/gold only where the model has it. (Per-tier icons that follow the player's metal: later, if wanted.)
- `health` and `regen` both show Warrok: keep them apart by framing (whole bust vs. close-up fist) and by the
  green glow being the dominant colour of `regen` only.

## Rendering

- **Source:** the real models: Warrok (Mixamo, from the private art; the raw .fbx/.glb never enters git, only the
  rendered PNG/WebP, which is in-game use), the procedural axe and dress pieces from blingDress.ts, flame/glow from the
  existing effects. Commit the **bake script** (a reproducible three.js render, e.g. next to castleSprite.ts or under
  arcade-frontend/tools) so a model change can re-bake; it runs offline, never in the game.
- **Camera:** three-quarter, about 20-30° above; orthographic or a long lens (no wide-angle distortion).
- **Light:** the HUD's light: warm key from upper-left (sun ~5200 K), soft cool fill, a thin rim light so dark metal
  and green orc skin separate from the dark stone cell. Same rig for all eight: they must look like one set.
- **Materials:** as in the game (matte orc skin, worn metal roughness 0.4-0.5, no mirror chrome); realistic, not
  cel-shaded, no outlines.
- **Background:** transparent (alpha), no baked frame, no backdrop disc; the cell's stone is the background.
  A soft contact shadow under a standing subject (`count`) is allowed inside the alpha.
- **Composition:** subject fills ~70% of the frame, centred slightly low; keep clear the top 14% corners (hotkey
  top-left, cost top-right) and the bottom 15% (level text). Same visual weight across all eight.
- **Size:** 160x160 px per frame (cells show at 76 px, 52 px at the smallest, 2x for hi-DPI); one atlas
  `arcade-frontend/public/sprites/bling-my-grunt/shop.json` + image, 4x2 = 640x320, PNG or WebP with alpha,
  ≤ 200 KB. Clean alpha edges (premultiplied correctly: no dark or white fringe on the stone).
- **Credits:** /credits row for the icons (renders of Warrok, Mixamo; axe and dress procedural; flame effect).

## Popover look (already styled by game-dev with the HUD variables)

- Same stone slab + iron frame + rivets as the HUD bar; a popover, not a web modal (no dimmed full-screen backdrop).
- Cells = stone blocks in iron rims like the HUD tiles. States: **poor** (can't afford: icon greyed, cost dull),
  **max** (brass rim, "MAX" in brass), **off** (not usable: darker), hover = brass rim + 1 px lift.
- With real sprites, the placeholder `filter: saturate(.75)` on `.shop-cell .pic` is no longer needed: remove it so
  the renders show their true colours (poor/off greying stays).
- Tooltip strip under the grid: same recess as the HUD status box; title in the serif, cost gold, MAX brass,
  "can't afford" in the danger red.

## Review images

1. Bling at 1280x720 with the shop open over the play area, one item hovered (tooltip filled), one poor, one MAX.
2. The atlas image itself on a mid-grey and on a black background (alpha edges).
3. All eight cells at 2x and the same eight downscaled to 52 px in greyscale (silhouette test).
4. Smallest layout the code allows (cells at 52 px) if a window that small is reachable.

## Done means

1. Eight sprites, each a render of the in-game model/prop from the table; no emoji, painted symbols or text left
   in the shop.
2. All eight share one camera, light rig and material look; they read as one set and match the HUD's top-left light.
3. Each icon is identifiable at 52 px in greyscale (the eight silhouettes differ: axe, crossed axes, burning axe,
   plate+helm, bust, fist, boot, squad); `health` and `regen` are not confused.
4. Realistic fantasy, not cartoony: matte orc skin, worn steel, real flame; no outlines, no gloss, no glow except
   fire and the regen green.
5. Transparent background with clean edges: no halo or fringe on the stone cell; subject clear of the hotkey, cost
   and level corners.
6. Atlas follows the contract (shop.json frames for every key, ≤ 1024², ≤ 200 KB) and the vitest atlas check passes;
   placeholder saturate filter removed; poor/max/off states still read at a glance.
7. Popover is the HUD's stone/iron (frame, rivets, recessed tooltip), no flat web modal.
8. No Mixamo raw file in git; bake script committed; credits row present.

## Follow-ups (still open from arcade-hud.md, not this step)

Bounty Hunters' yellow ability buttons, Bling's navy "grunts selected" picker, the navy arcade page header.
Chonk's shop (step 5) gets its own sprites under this same rule.

## Follow-ups from review 2 (2026-12-09; passed, polish on the next shop touch, e.g. step 5)

- `health`: the Warrok head lies on its side and is the darkest cell at 52 px; render it upright, front three-quarter, brighter.
- `armor`: still a little chrome; push roughness toward 0.5 and add wear/scratches.
- `move_speed`: a tiny speck right of the boot toe in the atlas; clean the alpha.

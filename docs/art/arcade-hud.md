# Art brief: the shared arcade HUD (dark stone and iron)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#steps), step 1 (art part). Written 2026-12-09
> (art-director, mode=brief). Owner's words: one HUD for every arcade game, "in dark stone/iron fantasy panels (not
> flat web UI)". Tech limits: [docs/tech/feedback-2026-12-08.md](../tech/feedback-2026-12-08.md) items 1.1 and 1.5
> (UI/DOM ≤ 2 ms per frame at 4x CPU throttle).

## Scope

- Restyle **only** `arcade-frontend/src/games/hud.css` (variables at the top first; rules may change to add bevels,
  rivets and textures). Structure (`hud.ts`, `hudLogic.ts`, `commandBar.ts`) stays as built. Layout numbers are shared
  with code and **must not change** in CSS alone: top bar 40 px (`TOP_H`), tiles 84x84 px, gap 6, pad 10, left
  panel 260 px (`commandBarLogic.ts`). Draw trim *inside* those boxes (inset shadows, `box-sizing: border-box`).
- Covers: top resource bar + slots, camera toggle, one-time tip, bottom selection panel (status, info, rows, hint),
  command tiles in every state (normal, hover, active `.on`, disabled), hotkey + cost labels.
- Games: Bling My Grunt, Castle Squabble, Chonk Sticks, Bounty Hunters, the escape games (Ice Shenanigans, Polar
  Pickup, Sugar Rush, Shroom World all use escape.ts). One look for all; no per-game palettes in this step.

## Look

The HUD is a **carved slab of dark weathered stone held in a forged iron frame**, the frame of a war table, not a
web toolbar. Realistic materials, fantasy subject (docs/art/README.md): matte, worn, heavy. No glossy gradients,
no neon glow, no glassmorphism, no pill-shaped buttons, no blue-indigo app chrome (today's look is exactly that).

**Palette** (neutral to slightly warm; the current navy/indigo goes entirely):

| Role | Value (guide, ±10%) | Notes |
|---|---|---|
| Stone panel | dark basalt grey, #26 25 23 → #1a1918 | Rock035 texture under a dark multiply/overlay; reads ~10-18% luminance |
| Recess (slots, status box, selection panel) | darker, #141312 with inner shadow | carved into the stone, not a box on top |
| Iron trim | gunmetal #3d3f42, top-edge highlight #6b6e72, bottom shadow #0c0c0c | 2-3 px, bevelled (lit from above) |
| Rivets | iron, 4-5 px, highlight upper-left | at the corners of the bars and slots; CSS radial-gradients, no images |
| Brass accent | aged brass #b8913f (hover lighter #d2ad5a) | active toggle, selected tile, tip edge; never a bright yellow |
| Gold (coins, costs) | #e0b553 | warm metal, distinct from brass by being brighter |
| Text | bone/parchment #e4dac4 | not pure white |
| Dim text | #9c927e | |
| Danger / low | dried-blood red #a8443a | where code already marks warnings |

**Materials**
- Stone: `/art-textures/ice/rock_color.jpg` (ambientCG Rock035, CC0, 512², already in the bundle and credited) as a
  tiled `background-image` with a dark gradient over it. Matte (no specular highlight bands), faint grain visible
  at 100% zoom, invisible noise at a glance. A light grime/wear darkening toward the panel edges.
- Iron: flat dark metal with a 1 px bright top bevel and dark bottom bevel; slight wear (lighter on the outer edge).
  Optional: a thin second inner line so the frame reads as a forged band, not a CSS border.
- Tiles: individual stone blocks set in iron rims, radius ≤ 3 px (chamfered corners via `clip-path` allowed).
  Hover: rim warms to brass, block lifts 1 px (lighter top bevel); no colour flood. Pressed/active `.on`: brass rim +
  inset (pressed into the frame). Disabled: darker, desaturated, rim dull; still readable as "not yet".
- Recesses: inner shadow top-left, faint highlight bottom-right (carved). Resource slots are engraved plaques.
- Coins: the coin slot's icon is a **CSS-drawn gold coin** (radial-gradient disc, darker rim, highlight upper-left)
  instead of the 💰 emoji (`.hud-res-coins .ic`: hide the glyph, draw the disc, ~16 px).

**Lighting:** one light from above, matching the games' scenes: highlights on top edges, shadows below. The HUD has
no light of its own (no glow), except a soft brass edge on the active item.

**Type:** no web-font download (no font source is approved yet; adding one needs the owner and a README entry).
Titles, resource values and the tip in a system serif (`Georgia, "Palatino Linotype", "Book Antiqua", serif`),
numbers `font-variant-numeric: tabular-nums` (values must not jitter as they change). Small labels (tile names,
hints, rows ≤ 12 px) stay in the system sans for legibility. A 1 px dark text-shadow on bone text over stone.

**Tip:** a small stone plaque with a brass edge and rivets; one-shot fade-in allowed (opacity, ≤ 200 ms).

**Camera toggle:** an iron switch plate; "Follow" on = brass rim + pressed in; manual = plain iron.

## Readability and scale (game camera, 1280x720)

- The world stays the star: top bar 40 px, bottom panel only as tall as code makes it; the trim must not eat into
  text space so that labels ellipsize where they did not before.
- Text contrast ≥ 4.5:1 against the stone at its lightest grain (check the brightest spot, not the average).
- Cost (gold) and hotkey labels on tiles stay readable at 11 px over the stone tile.
- The HUD must read as **one object** across games: same frame, same stone, same rivet spacing.

## Performance (tech 1.1, 1.5)

- Static styling only: no continuous CSS animation, no `backdrop-filter`, no `filter` on large panels, no animated
  box-shadows. Transitions only on hover/active (border-color, transform ≤ 1 px, ≤ 150 ms).
- One texture (the 512² rock jpg, cached), referenced by the variable; no new image files unless ≤ 64 KB each and
  CC0 (credited). Rivets, bevels and the coin are gradients.
- Nothing in the CSS may force per-frame layout (no `:has()` chains over the grid, no width-dependent animations).

## What stays temporary

- Emoji icons on tiles and the other resource slots (🏆 🗡 🔥 ★ ❤ ⏱ 🗺 👥 ✋ 🚩 🧱 🗼 ☄, Bling upgrade icons): they
  are cartoony leftovers; step 2 replaces item/tile icons with baked renders of art-package models. Until then
  soften them so they don't shout: e.g. `.ic { filter: saturate(.7) }` on the small glyphs is allowed (tiny elements).
- Per-game HUD variants (icy frame for the ice games, etc.): later, not this step.

## References

- Stronghold (matchmaker.loki-console.com/stronghold): the main castle's matte stone (stoneShader) is the tone to
  match; the HUD stone should look like the same quarry, darker.
- Terrain page rock pieces (Rock035): the texture itself.
- ambientCG Rock035: https://ambientcg.com/view?id=Rock035 (CC0).

## Review images (artist provides; local harness or the live site after deploy)

1. Bling My Grunt at 1280x720 with ~20 grunts selected (full screen).
2. Castle Squabble at 1280x720 with a building tile selected (`.on`) and one disabled tile (not enough gold).
3. An escape game (Ice Shenanigans or Polar Pickup) at 1280x720, camera toggle visible, Follow on.
4. Chonk Sticks or Bounty Hunters at 1280x720 (resource bar with score slots).
5. 2x zoom crops: top bar (coin slot + camera toggle), one tile in normal / hover / active / disabled, the tip shown.
6. The verifier's UI/DOM frame number (Bling, 20 selected, 4x throttle) from the tech plan.

## Done means

1. Top bar and bottom panel read as dark **stone with an iron frame** (texture grain + bevelled trim + rivets visible
   in the 2x crops), not a flat gradient web bar. No navy/indigo left anywhere in the HUD.
2. Tiles look like stone blocks in iron rims; radius ≤ 3 px; no pills, no gloss, no glow.
3. Hover, active (`.on`) and disabled are each distinguishable at a glance in the crops; active = brass, not blue.
4. The coin slot shows a drawn gold coin, not 💰; coin and cost numbers are gold, other text bone, contrast ≥ 4.5:1.
5. Layout unchanged: top bar 40 px, tiles 84x84, no new text truncation, no scrollbar, game view not covered more
   than before (compare with today's shots).
6. Same HUD in all five screenshots; it sits with the castle stone tone of Stronghold, not against it.
7. No web font, no new image > 64 KB, no running animation; UI/DOM ≤ 2 ms per frame (tech 1.1).
8. Temporary emoji are toned down and listed as step 2 work, not removed half-way.

## Follow-ups from review 1 (2026-12-09, next UI step, not this one)

- Game-drawn UI that still looks like flat web UI: Bounty Hunters' yellow Dagger/Dash/Cloak/Decoy buttons, Bling's
  "20 grunts selected" picker (navy box, green rim), the arcade page header (navy "Nexin Arcade" bar, Launcher
  button). They should move onto the same stone/iron variables (step 2 popover is a good moment).

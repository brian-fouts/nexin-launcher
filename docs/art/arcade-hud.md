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

## Camera jump buttons + own-front edge marker (2026-12-13, Castle Squabble step 4: M9, G5, A3)

> Plan: [castle-squabble.md](../arcade/castle-squabble.md) "Feedback 2026-12-12: a map five screens long", step 4.
> Numbers from the step 1 brief (game-designer): pan 1.0 screen/s with 0.15 s ease-in, H/M/E jumps ease <= 0.6 s,
> front = frontmost own ground unit x, tint from its x over the last 3 s (+-150 u), a state holds >= 1.5 s.
> Owner rules that apply: HUD never resizes, no hotkeys on WASD, the view fills the screen (no bars).

### Jump buttons (DOM, in the top bar)

- **Where:** in `.hud-top`, directly right of the camera toggle (`.hud-cam`), gap 4 px, in the order
  **Home - Middle - Enemy**. The four sit on one carved recess plate (`--hud-recess` + `--hud-recess-shadow`, rivet at
  each end, radius 2 px, padding 2 px) so they read as one camera control. Same place at every window size.
- **Size (fixed px, identical at 1512x860 and 1920x1080, never scaled with the window):** each button 32 x 28 px
  including its 2 px iron border (`box-sizing: border-box`), centred vertically in the 34 px above the 6 px iron band.
  Plate = toggle + 3 x 32 + 3 x 4 + 2 x 2 px. No other top-bar item may shrink or ellipsize because of it (the message
  line keeps its 380 px; if the bar is short, the resource slots give way as today, never the buttons).
- **Material:** exactly the `.hud-cam` / `.hud-btn` iron switch plate: same gradient, bevel and brass hover rim. No
  glow, no colour fill, no pill, no text label inside (the tooltip carries words).
- **Icons:** one inline SVG per button, 18 x 18 px, single-colour silhouette in bone `--hud-text` at 90% with the
  1 px dark drop (`--hud-text-shadow` equivalent: `drop-shadow` is not allowed, draw a 1 px darker offset copy or
  skip it). No emoji, no image files. Flat shapes readable at 100%:
  - **Home:** a castle keep, front view: square tower, three merlons, arched gate, a short pennant on top.
  - **Middle:** a banner on a pole planted in the ground (the neutral middle banner of step 6), with a short ground line.
  - **Enemy:** the same keep as Home with **two crossed swords** in front of it (blades through the gate), so Home and
    Enemy differ at a glance by the swords, not by colour.
- **Hotkey label:** H / M / E engraved bottom-right, 9 px system sans, `--hud-dim`, like the tiles' hotkey labels.
  Tooltip (`title`): "Your castle (H)", "Middle of the map (M)", "Enemy castle (E)".
- **States:** normal = iron; hover = brass rim (as `.hud-cam:hover`); **pressed (`.on`)** = brass rim + inset, shown
  on the button whose spot the camera is at: Home while Follow is on, Middle / Enemy while the view centre is within
  0.25 screen of that jump target; none pressed while panning elsewhere. No other states; the state change is a class
  swap (<= 120 ms transition on border-color only), no animation.
- **Camera motion look:** the jump eases (no cut, no motion blur, no vignette, no flash) and ends with the view
  filling the canvas; the HUD does not move or change size during a jump or a pan.

### Own-front edge marker (canvas overlay, drawn like the castle-alert arrow)

- **What:** points to your team's front while it is off screen; hidden while on screen (fades in/out 0.15 s by opacity).
- **Shape:** a forged **iron pennant plaque**, 30 px wide x 36 px tall: a vertical shield-like plate with its outer
  side drawn to a point (the point faces the screen edge = the direction of the front). Iron fill `#3d3f42`, 2 px
  bevel (top/inner edge `#6b6e72`, bottom `#0c0c0c`), 1 px black outline, two 3 px rivets on the flat side. Inside, a
  **state emblem** 14 x 14 px in the state tint (below). No glow, no pulse, no bobbing, no text on the plaque.
- **It must not look like the castle alert:** the alert stays the red filled arrow + banner. The front marker is a
  grey iron plaque with a small tinted emblem; the two never share colour or shape.
- **States (tint + emblem, so it reads without colour too):**

  | State | Tint (fill of the emblem) | Emblem |
  |---|---|---|
  | Advancing | muted moss green `#6f8a4a` | a forward chevron pointing toward the **enemy** castle |
  | Holding | aged brass `#b8913f` (`--hud-brass`) | a short horizontal bar (a held line) |
  | Falling back | dried-blood rust `#a8443a` (`--hud-danger`) | a chevron pointing toward **your** castle |

  Not neon, not a player/team colour (team colours stay on the scoreboard and units). Saturation stays low: the tints
  must sit on the iron like enamel, never brighter than the HUD gold. A state change cross-fades the tint over 0.3 s
  (the emblem shape swaps at the midpoint); the >= 1.5 s state hold comes from the logic, not the art.
- **Where:** on the left or right canvas edge (whichever side the front is), tip 12 px in from the edge; vertically at
  the screen y of the lane's centre line, clamped to stay >= 12 px below the top bar (y >= 52) and >= 12 px above the
  bottom selection panel. Same pixel size at 1512x860 and 1920x1080. If the castle-alert arrow is on the same edge,
  the front marker sits 56 px below it (they never overlap).
- **Perf:** a few canvas path calls per frame, no gradients, no shadowBlur, no per-frame allocation (M9).

### What stays temporary

- A click on the marker to pan to the front is a later wish, not this step (the alert arrow keeps its click).
- The icons are hand-drawn SVG paths; they may be replaced by baked renders with the step 2 icon work.

### Review images (game-dev provides, Castle Squabble, local build then live after deploy)

At **1512x860 and 1920x1080** each:
1. View H (Follow on, Home pressed), full screen.
2. View M with your front off screen: the marker visible; one shot each for advancing, holding and falling back (a
   test hook or forced state is fine for the stills).
3. View E, full screen (Enemy pressed); your front off screen on the far side.
4. Castle alert + front marker on the same edge.
5. 2x crops: the camera plate (toggle + H/M/E) with one button in normal, hover and pressed; the marker in its three
   states.
6. A short capture (GIF/frames) of H -> E jump and E -> H arrow pan.

### Done means (this step)

1. H / M / E buttons sit on one recessed plate right of the camera toggle and match its iron + brass exactly; no
   glow, no colour fill, no pill, no emoji; each icon readable at 100% (keep / banner / keep + crossed swords).
2. The HUD is pixel-identical in size at 1512x860 and 1920x1080 (top bar 40 px, buttons 32 x 28, tiles 84 x 84), and
   nothing in the HUD changes size during jumps or pans; no new ellipsis or wrap anywhere in the top bar.
3. Pressed state follows the camera: Home with Follow, Middle / Enemy when the view is there, none mid-pan.
4. Each of H, M, E fills the canvas with the world (no bars, no blank margin); H shows your whole castle, E the whole
   enemy castle, M no castle.
5. The jump eases without a cut, flash or blur; the arrow pan reads as a steady ~1 screen/s glide.
6. The front marker is an iron pennant plaque with a small tinted emblem, at the correct edge, 30 x 36 px at both
   sizes, never under the top bar or bottom panel, never overlapping the alert arrow.
7. Advancing / holding / falling back are told apart both by tint (moss / brass / rust, muted, not neon, not a team
   colour) and by emblem shape; the marker is clearly not the red castle alert.
8. The marker shows only while the front is off screen and fades, not pops.

## HUD message slots: play area stays clear (2026-12-13)

> Plan: [docs/arcade/README.md](../arcade/README.md) "Play area stays clear: HUD message slots (owner 2026-12-13)".
> Tech: [docs/tech/hud-messages.md](../tech/hud-messages.md) (H1-H3 fixed boxes, D4 fade by one class change).
> Owner: "nothing will obscure the play area unless it can't fit on the hud". Every slot below is carved into the
> existing stone/iron HUD: no new panel, no new colour family, no plaque floating over the world.

### Look per slot (all in `hud.css`, variables only)

- **Message line (top bar centre):** keep the existing `.hud-msg` carved recess (380 x 30 px). One line, vertically
  centred, 13 px system serif (`--hud-serif`), bone `--hud-text` with the dark text-shadow. Kinds by colour from the
  HUD palette only: normal = bone, warning/under attack/lag = `--hud-danger` text plus a 3 px rust left edge inside the
  recess, good news (capture, level up) = `--hud-brass-hi`. The legacy toast colours (`#ff8080`, `#ffd43b`, `#69db7c`)
  map to these three, never pass through. The "x2" count is a small dim (`--hud-dim`) tabular number at the right end.
  Change = 150 ms opacity cross-fade (one class swap); no slide, no glow, no flash, no shake.
- **Goal (top bar, left of the resources):** an engraved plaque like the resource slots: recess, serif 12 px, dim label
  + bone value ("First to 15", "12:30", "Castle 840"). Fixed width (a variable, e.g. `--hud-goal-w: 150px`).
- **Status (bottom-left, existing `.hud-status`):** respawn countdown as a bone serif number with a rust "Respawn"
  label; "Watching <name>" in dim; Flintlock's banner state in brass. No new box, no flashing.
- **Hint row (bottom panel):** one dim sans 12 px line in a thin carved groove; the one-time afford tip shows here with
  a 2 px brass left edge and bone text (the brass edge is what makes it read as "new"), one-shot 180 ms fade-in, click
  still dismisses it. The floating `.hud-tip` plaque over the world goes.
- **Board (free tile cells):** each row sits in the tile grid as a **recessed** slab (`--hud-recess` +
  `--hud-recess-shadow`, iron hairline), never a raised stone block with an iron rim, so it can't be mistaken for a
  clickable command tile. Player colour only as a 6 px swatch; names bone, your own row brass-edged, eliminated rows
  `--hud-danger`; numbers tabular. "+N more" row in dim italic serif.
- **Cooldown tiles (Bounty abilities, Chonk Hook, escape boost):** the existing `.cmdtile.cooling` dark fill from the
  bottom; the remaining seconds may show as the cost label in bone. The fill bar stays as is, but its colour
  `#7fd4ff` (bright cyan, off palette) becomes brass `--hud-brass`.
- **Top-bar width at 1280 px:** if the bar is short, the resource slots give way first (as today), then the goal
  ellipsizes; the message line (380), camera plate, jump buttons, ping and FPS never shrink.
- **FPS counter:** moves from the fixed bottom-right corner (where it sits on the bottom panel's board cells) into the
  top bar right end, same recess look, fixed width. Owner 2026-12-13: the ping sits inside this badge next to the
  framerate ("60 FPS · 42 ms"); no separate ping badge and no lag messages anywhere.

### Done means (step 7 screenshot review, live, 1280x720)

Per game, two views: (a) a normal play moment with a message on the line, (b) the busiest moment listed. Plus "before"
shots of the same moments taken on the live site before the deploy, for the size compare.

| Game | View (b) must show |
|---|---|
| Bounty Hunters | a kill message on the line, 4 ability tiles with one cooling, board in free cells, goal "first to N" |
| Chonk Sticks | dead: respawn countdown in status with the shop open, Hook tile cooling, "U: shop" visible |
| Castle Squabble | late game: "under attack" in rust on the line, goal (castle HP / time), afford tip in the hint row, edge arrow |
| Capture the Flag (Flintlock) | 8 players: kill feed on the line (x2 merge visible), banner state in status, board |
| Bling My Grunt | grunt card + icon grid in the bottom panel, timer in goal, "Garage fell" in title, minimap |
| Ice Shenanigans, Polar Pickup, Shroom World, Sugar Rush | mid race: standings on the board, boost tile cooling, tip in hint row, GO! only as a world label |
| Skimmer Skirmish | watching: the "Watching" text in the HUD, not over the map; minimap |
| Checkers | a move in progress: nothing over the board |
| Tower Defense | wave banner + 3-2-1 countdown + a toast in the bars, help legend in the bar, a wave 40 field |

1. Nothing over the play view except world labels, Castle's edge arrow, the Bling/Skimmer minimap and the modal
   lobby / end / pause / connection-lost screens, the shop popover and Bling's Tab scoreboard (held key, a full stats
   table that can't fit). Any other text over the world = FAIL for that game.
2. HUD bars identical in size to the "before" shots (top 40 px, bottom panel height unchanged), no blank strip left in
   the bottom panel where a message could have gone while something still covers the play view.
3. Every slot reads as part of the stone/iron HUD: carved recesses, bone/brass/rust only, no navy, no cyan, no pill,
   no glow; board rows clearly not command tiles.
4. Long text ellipsizes inside its box (a 200-char message, an 80-char goal), never wraps or pushes a neighbour.
5. 2x crops: message line (normal, rust warning, brass good, x2), goal, hint row with tip, board with "+N more",
   a cooling tile.

### Rulings from the step 9 review (2026-12-14)

- **Hint row width:** the hint row spans the whole free width of the bottom panel (under the tiles and the board),
  not only the status column; a tip must be readable without hovering. Long tutorial text goes in the hint row, not the
  380 px message line.
- **Top-bar slots never clip while the bar has free space:** resource/goal slots size to their text up to the free
  width; ellipsis only when the bar is really full.
- **Tower Defense tower panel** (stats, upgrade, sell) is a shop: a can't-fit case like the build menu and the arcade
  shop popover. It may cover the map only while opened by a click, anchored to a corner like the build menu, closed by
  Esc / click-away, never opening by itself.
- **Hold'em and Tower Defense keep their own palettes** (Hold'em's cabaret pink/cyan/orange, TD's own bars); the
  stone/iron slot look is for the arcade HUD. The rule that applies to them is the layout one: nothing over the table
  or map, messages in their bars.

## Bottom-panel message log + CTF layout (2026-12-17, tps feedback plan step 1)

> Plan: [docs/feedback-2026-12-17.md](../feedback-2026-12-17.md#steps) steps 1, 2, 7 (+ 4, 8 for what goes in the
> log). Tech: [docs/tech/feedback-2026-12-17.md](../tech/feedback-2026-12-17.md) G1-G2, F2-F3; hud-messages.md H1-H3.
> Owner (tps, da285863): "6 inventory slots on the right, and then the player actions on the left ... 3(w) x 2(h)
> grid ... the scoreboard needs to be arranged vertically ... a message log in the bottom of the hud that says who
> got killed by who with what". Rules that hold: the HUD never resizes and the play area stays clear. Only the
> inside of the bottom panel changes.

**Fixed numbers (unchanged, every game):** BAR_H 194, TOP_H 40, PAD 10, content row y 10..156 (ROW_H 146), hint
row y 162..184 (HINT_H 22, full width, unchanged). All y values below are panel coordinates. Widths switch at
1500 px: below it, use the 1280 column; from 1500 up, use the 1920 column. Nothing may overlap down to 1280. Below
1280 is not checked in this step.

### The shared log (`.hud-log`, step 2), the same in every game that uses it

- **Place:** the top of the left column, where the status box is today. The status box shrinks to the strip
  under the log. The left column widens from 260 to **340 px** (1280) / **400 px** (>= 1500) in games that use the
  log (Chonk, CTF, the escape games). Other games keep 260. `LEFT_W` becomes a per-game value that `barLayout`
  and `freeWidth` take as an input, and CSS reads the same value from a variable (`--hud-left-w`).
  - Log box: y 10..102 (92 px). 5 rows of 16 px (font 600 12px/16px system-ui), padding 6px 10px.
  - Status strip: y 108..156 (48 px), the same recess, at most 2 lines (13px/1.4, `-webkit-line-clamp: 2`).
    Respawn countdowns and "(down)" stay the first words, so a cut only removes the end.
  - Hover: a tile's description shows in a box covering the whole left column (y 10..156), only while the
    pointer is over the tile. It is inside the HUD, so the play view stays clear. It disappears on leave.
- **Look:** the carved recess (`--hud-recess`, `--hud-recess-shadow`), like Skimmer's feed. Newest line at the
  **bottom**. The box is always there; empty rows stay blank.
  - Older lines step down in opacity: newest 1.0, then 0.85, 0.7, 0.6, 0.55, set by one class per row node
    (D4, G1 ring of 5).
  - A new line fades in over 150 ms. No slide, glow, flash or shake.
- **Colours** (whole line one colour, HUD palette only):
  - Your kills and good news (BULLSEYE, a flag captured by your team): `--hud-brass-hi`.
  - Your deaths: `--hud-danger-text`.
  - Everything else: bone `--hud-text`.
  - Teach lines (Ice "New:" and first-touch explanations): bone with a 2 px brass left edge, the same "new" mark
    as the afford tip.
  - No team colours, icons or emoji in log lines. Names are text only (S1).
- **Line length:** one line per row, never wrapped; it ellipsizes at the end, and the full text goes in `title`.
  - Writers keep lines within budget: <= 46 characters for the 340 px log, assuming 12-character names. Each name
    is cut to 12 characters with "…" before the line is built, so the weapon or cause at the end survives.
  - A teach explanation longer than the budget is sent as two log lines, never one cut line. Example: "Mirror
    ice: left and right swap" / "until you leave the purple ice".
- **What goes where** (in the games that use the log):
  - Log: things that *happened* (kills, deaths, bullseyes, headshots, revives, pickups, the level name + hint at
    level start, teach lines).
  - Top message line (380 px): things about *now* that answer the player ("walk up to your shop", "all 6 slots
    full"). A kill line never goes on the top line in these games.
- **Kill line text:** "<killer> killed <victim> with <weapon>" (plan D9), with lower-case weapon words:
  - CTF: the gun's name (musket, volley gun, mortar, blunderbuss, ...) or the gadget's name.
  - Chonk: hook, bullseye, headshot, chomp, river, bleeding.

### Capture the Flag bottom panel (step 7), scoped as `ff-bar`

From left to right (owner 3e65ed4f, 2026-12-28: actions and gadgets are both "actions", so they sit together): actions |
inventory | log column | scoreboard. Both tile grids use **70 x 70 tiles** with 6 px
gaps (2 rows = 146 = the content row). This is the only size at which a 3x2 grid fits in an unchanged BAR_H. The
other games keep 84.

| Box (x, panel px) | 1280 x 720 | 1920 x 1080 | Contents |
|---|---|---|---|
| Actions 2x2 | 10..156 (146) | 10..156 (146) | Fire (LMB), Jump (Space) / Supplies (B), Armory (C) |
| Inventory 3x2 | 166..388 (222) | 166..388 (222) | Q E R top row, F G and a blank cell below |
| Log column | 398..870 (472) | 398..1294 (896) | log y 10..102, status strip y 108..156 (banner state, respawn) |
| Scoreboard | 880..1270 (390) | 1304..1910 (606) | 2 team columns, players stacked vertically |

- The log column takes whatever width is left (`flex: 1`, at least 340). The 46-character budget is therefore
  always met, and in CTF a full kill line with 12-character names fits without a cut.
- **Inventory** (2026-12-28, was drag-to-swap slots): every gadget has its own cell and key, always the same: Q bomb,
  E tonic, R tar / F mantlet, G keg. Hotkey letter in the top-left, `x3` count in the top-right.
  - Names are one line (`TILE_NAME`: Bomb, Tonic, Tar, Mantlet, Keg); the full name is in the details and the shop.
  - A gadget you don't own leaves its cell blank, always drawn, so the grid shape never changes.
- **Pictures:** `flintlockIcons.ts`, one atlas for the bar and both popovers; guns 52 x 36, the rest 36 px high.
- **Shops:** 96 px cards (`ShopDef.cards`): key and price, picture, name and one line on what it is for, without a hover.
- **Actions:** Fire shows the gun in hand (relabelled in place, as today); its corner says the range (far, close, mid,
  lob) while ready and counts the reload down otherwise. Supplies and Armory light up as today.
- **Scoreboard:** one column per team, each `(390 - 6) / 2 = 192` px wide (1280) or 300 px (1920).
  - Team head, 16 px: a team-colour 6 px swatch, the team name, and the captures as a tabular number, right
    aligned.
  - Below it, one row per player, 18 px each (font 600 12px/18px, recessed slab, 2 px gap).
  - Row layout: swatch, then the name (`flex: 1; min-width: 0`, ellipsis), then `k/d` (tabular, `flex: none`),
    then a small brass flag mark while the player carries the flag.
  - Your own row gets the brass edge, and dead players are dim. Sorted by kills, then deaths.
  - 6 per team: 16 + 6 x 20 = 136 <= 146, so a full 12-player game shows every row. "+N more" (H3) is only the
    fallback for a later bigger team, and your own row always shows.
- **Stays:** the hint row, the minimap (none in CTF), the top message line for "now" notices.
**Built (step 7, 2026-12-17).** Shared `split` option on the Hud (`SplitBar`, `splitBoxes`; class `split` instead of
`ff-bar`), so any game can reuse it. Boxes measured in Chrome match the table above at 1280 and 1920. The board is
`Hud.teams()`: one column per team (swatch, name, captures), up to 6 rows of 18 px each (name, k/d, brass flag mark
when carrying, dimmed when dead), your row kept, then "+N more". 70 px tiles (class `small-tiles`): hotkey 10 px,
icon pushed 13 px down and 23 px tall, so "Space" never touches it. "Blunderbuss" gets the tile label "Blunder- buss"
(the only name over the 58 px budget). One deviation: the inventory count (x2) stays top right, because bottom right
would collide with two-line names. Blast kills now name the gadget ("with powder keg").


### Chonk Sticks (steps 2, 4): left column + a 5 x 2 tile grid (ruling 2026-12-17, after the step-2 images)

Chonk has 9 tiles (Hook, 6 slots, Shop, Stop). The brief first counted 8. At 84 px in one row the tiles end at
x 1164 at 1280, which leaves no room for the board, so the scoreboard was lost. Ruling: Chonk's tiles become a
**5 x 2 grid of 70 x 70 tiles** at every width. This is the same tile size as CTF, and the slots form the same
3 x 2 inventory block:

```
[Space Hook] [Q] [E] [R] [U Shop]
[X Stop]     [F] [G] [C] [ empty ]
```

The empty cell is drawn as a blank recess, so the grid keeps its shape.

| Box (x) | 1280 x 720 | 1920 x 1080 |
|---|---|---|
| Left column (log + status) | 10..350 (340) | 10..410 (400) |
| Tiles (5 x 2 at 70 px, 6 px gaps = 374 x 146) | 360..734 | 420..794 |
| Board | 744..1260 (3 columns x 5 rows: all 10 players) | 804..1834 (6 columns) |

- At 1280, the board shows all 10 players, more than the "+6 more" it shows today.
- Tile names must pass `nameFits` at 70 px (NAME_W 58). "Bloodletter" doesn't, so its tile label is "Bleed" and
  the full name stays in the shop and in the description.
- Rejected: (a) no board at 1280 (a regression); (b) 74-76 px tiles in one row (the board stays at "+6 more");
  (c) a 260 px left column (kill lines with 12-character names don't fit).

The bullseye, headshot, kill and bleed lines go in the log. The shop and hook "now" answers stay on the top line.
**Hint row:** when the 2-line status strip clips a line, an instruction line ("U: shop while you wait") goes to
the hint row instead, so it is never lost.

### Ice and the escape games (steps 2, 8)

Left column 340 / 400 as above. The tiles (Boost, shroom slots) follow it, and the board takes the free width:
4 columns at 1280 for 8 players. The log takes the level name + hint at level start (today `c.toast`), the
teach lines (once per mechanic, two lines at most), deaths, revives and pickups. Today's top-line death, revive and
pickup messages move to the log, and the top line keeps only "now" notices. The hint row keeps reviveTip and the
afford tip.

### Skimmer Skirmish: keeps its own 6-row kill feed

Its v3 layout (owner-approved, shipped 2026-12-16, [skimmer-skirmish.md](skimmer-skirmish.md#bottom-panel-layout-v3-feedback-batch-1-step-4-art-director-2026-12-16-for-game-dev-step-5))
stays as it is, and Skimmer does not get the shared log. Follow-up, not in this plan: flip its feed to newest at
the bottom, so every log in the arcade reads the same way.

### Review images (game-dev provides, local build; the live pass is plan step 19)

At 1280x720 and 1920x1080, bottom panel crops plus full frames:
- CTF with 12 players (6v6 with bots), 6 gadgets owned, 5+ kill lines in the log, dead with a respawn countdown,
  one tile hovered.
- Chonk 5v5 with 5+ log lines including a BULLSEYE.
- Ice at a level start with a teach line, and a death line.
- Before shots of the same games for the size compare.

### Done means (art-director, on those images; each PASS/FAIL)

1. Panel height, canvas top and canvas height are identical to the before shots at both sizes. No box overlaps
   another or the hint row.
2. CTF: actions are a 2x2 block at the left edge, the inventory is a 3x2 grid at the right edge (Q E R over F G V),
   and every tile is 70 x 70 with every name readable, nothing clipped.
3. CTF: the scoreboard shows 2 team columns with players stacked vertically. All 12 rows are visible at 1280, and
   k/d and the flag mark are never cut; only names ellipsize.
4. The log shows 5 rows, newest at the bottom, older rows dimmer. Your kills are brass, your deaths rust, teach
   lines have the brass edge, and the rest is bone. No team colours or emoji.
5. A kill line with two 12-character names reads to the end (weapon visible) in CTF, and in Chonk at 1280 (340 px).
6. The status strip shows the respawn countdown first, and hovering a tile shows its description inside the left
   column only.
7. No kill, teach or level-hint text anywhere over the play view, and none on the top message line in Chonk, CTF or
   Ice.
8. Everything reads as carved stone/iron (recesses, bone/brass/rust). Nothing new looks like flat web UI.

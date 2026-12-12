# Art brief: Skimmer Skirmish (rune skiffs, arena, effects)

> Plan: [docs/arcade/skimmer-skirmish.md, "Plan: v1 build"](../arcade/skimmer-skirmish.md#plan-v1-build-planned-2026-12-12),
> step 2 (this brief). Used by art steps 4 (look checkpoint of the generated skiff), 5 (skiffs + base tiles), 8 (projectiles
> + effects), 10 (map pieces), 13 (sounds), 14 (Loadout icons + UI frame). Written 2026-12-12 (art-director,
> mode=brief). Numbers and names: the plan's "Rules" (step 1). Tech limits: [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md)
> (A1-A3, C1-C5). The owner may still send style screenshots: they set mood only, and this brief is updated when
> they arrive. The theme (rune skiffs, arcane bolts) is pending the owner's confirmation (first question round).
> **Revised 2026-12-12 (owner):** "I'd be surprised if you could just find a ship that has the symmetry that is
> required. We might just have to make dynamic art." Skiffs are now **generated in code** (see "Skiff generator");
> the sourced-hull pick is gone. No Docker until the final deploy (owner): art steps are reviewed on a local build.

## Style

Realistic rendering of a fantasy world, seen straight down: **small wooden hover-skiffs** skimming over the
flagstone courtyards of a ruined sky citadel. Weathered oak planks, tarred seams, aged bronze fittings, worn canvas
and a glowing keel crystal that holds them up. The look of a real boat that magic carries: not a spaceship and not a toy.

- **Not this:** cartoony outlines, flat-coloured vector ships, gloss, neon sci-fi panels, mechanical or tech parts
  (README theme check), winged or creature-drawn craft (fliers would have to flap all the time: no birds in v1), or
  anything you could trace to ARC (its ship shapes, tile sets, HUD or green/red/blue/yellow palette).
- **Generated, not flat:** the skiff is built by code, but it must still look like a rendered object: wood grain,
  plank seams, bronze rims, soft shading and a contact shadow. A generated skiff that looks like a flat vector icon
  fails the same as a placeholder.
- **Originality:** ARC set the genre only. Our skiffs are boats, our arena is a stone ruin, our weapons are spells.

## Palette and light

- World: cool, overcast late afternoon. Soft, near-overhead sky light with a weak key from the upper left, so every
  cast shadow falls **down-right** (one fixed direction for skiffs, ramparts, props; never rotated).
- Stone: grey-buff limestone flagstones, roughness 0.85, moss in the joints, worn smooth along the main routes.
  Ramparts: the same stone, darker coping, ivy patches. Wood: grey-brown weathered oak, roughness 0.7. Bronze: dull
  green-brown patina, bright only on worn edges. Canvas: off-white, stained.
- Magic is **pale cyan-white** (`#cfefff` core) for neutral arcane things (keel glow, portal runes, wards, currents).
  Spell shots carry the shooter's team dye in their fringe so a player sees whose shot it is (see Effects).
- Fogged ground (C3): the terrain stays visible but at about 45% brightness and 30% saturation, cooled toward blue,
  with a soft edge about one tile wide. No black void, no hard polygon edge, no units or shots inside it.

## Team dyes (4 teams now: plan step 15 uses all four)

Dyed on the **sail, the hull stripe and the stern pennant** through a mask, plus the banner, the obelisk crystal
and the base pennants. Never a ring or disc under the skiff. The four dyes are about 20 points of lightness apart,
so they read in greyscale. Each team also has its own **rune emblem** painted on the sail (for colour-blind
players):

| Team | Dye | Lightness (approx.) | Sail emblem |
|---|---|---|---|
| 1 Ember | `#a83a2a` | 40 | flame rune (upward chevron) |
| 2 Verdigris | `#93c07a` | 72 | leaf rune (vertical stroke with two barbs) |
| 3 Indigo | `#26306a` | 22 | moon rune (crescent) |
| 4 Ochre | `#e6cc78` | 83 | sun rune (ring with a dot) |

Two-team matches use Ember and Verdigris (the same dark-red / light-green pairing Flintlock uses). The dyes are
applied once at load by the generator (C5): it renders the neutral layers once and the dye layers once per team.

## Scale (Rules: 1 tile = 32 px, skiff radius 12 px)

| Thing | Size at zoom 1 | Reads as |
|---|---|---|
| Skiff hull | 30 px long x 16 px beam (inside the 24 px collision circle plus a little bow) | a two-seat boat, about 0.9 tile long |
| Sail / mast | the mast stands up at the hull's midpoint; seen from above the sail shows as a 10 x 14 px dyed rectangle with its emblem | the team read |
| Prow crystal | 6 px, at the bow, with a 5 px aim spur | the aim read |
| Carrier banner | a pole at the stern, cloth 12 x 8 px streaming against the velocity | bigger than the sail: a carrier is seen first |
| Rampart | 1 tile wide; its top face sits about 0.4 tile "up" (shadow offset 6 px down-right) | chest-high wall to a skiff |
| Banner stand | 1 x 1 tile plinth with a 1.5-tile-radius stone ring of different paving (the capture radius) | the tallest thing at a base |
| Obelisk | 1 x 1 tile, shadow 10 px | taller than a rampart |
| Portal stone | 2 x 2 tiles: a ring of 6 standing stones around a rune-cut disc | reads at a glance |

Step 3 records the real on-screen tile px and skiff px at the game zoom in "Built". If a skiff is under 22 px on
screen on a 1920x1080 view, the brief's scale goes back to the planner (zoom, not bigger sprites). The generator renders
at **4x** (hull 120 px long) so DPR 2 and a 2x zoom stay sharp.

## Skiff generator (owner 2026-12-12: dynamic art, no sourced hull)

The skiff is generated in code at load, never shipped as a picture:
- **Module:** `arcade-frontend/src/games/skiffGen.ts` (canvas rendering) + `skiffGenLogic.ts` (DOM-free: hull curve,
  plank lines, part placement, state maths; vitest). The Menagerie uses the same code (shared the way
  `castleKitGeometry.ts` is), so what the owner reviews is what the game draws.
- **Exact symmetry:** the generator builds **one half** of every symmetric layer (hull outline, planks, rims,
  thwarts, mast, sail, emblem, shadow) and mirrors it across the hull axis. Wood grain and wear are sampled on the
  half and mirrored too, so the neutral skiff is pixel-symmetric. Only states break symmetry (bank, aim crystal,
  hit jolt, wreck), and they come from parameters, never from the base image. Each emblem below is drawn so it is
  symmetric about the hull axis (the crescent opens toward the stern).
- **Look parameters, swappable:** one `SKIFF_LOOK` object holds every look choice: hull length/beam ratio, bow and
  stern curves, plank count, material textures (wood, bronze, canvas), rim and fitting colours, crystal colour, glow
  colour, sail shape, emblem set. The fantasy preset is the default. If the owner picks sci-fi, a second preset
  swaps materials and shapes without touching the game code.
- **Materials:** CC0 textures (Poly Haven / ambientCG wood planks, bronze or brass, canvas) are drawn as clipped
  patterns into the half shape, then shaded: soft overhead light only (a darker interior toward the keel, a lit
  gunwale rim all round, ambient occlusion under thwarts and mast foot). Nothing hand-painted that a texture gives.
- **Render once, draw cheaply:** at load the generator renders the neutral layers, one dye layer per team, the
  shadow, 3 sail-flutter frames and the 3 wreck pieces into one atlas canvas ≤ 2048² (A1). Per frame the game only
  sets transforms and calls `drawImage`: no path building, gradients or filters in the frame (C4, C5).
- **States are parameters:** `{heading, aim, bank, bob, thrust, carry, shield, hit, fall, wreck}`. Each maps to
  transforms, layer alpha or a pre-rendered frame, as in the tables below.

Directional depth comes from a **separate shadow layer**, drawn unrotated at a fixed offset of (+5, +7) px at
zoom 1, soft (blur applied once at load), 35% opacity.

| Layer / frame | What it is |
|---|---|
| hull (neutral) + dye layer | planks, bronze rails, two thwarts, mast foot; the dye layer covers sail, hull stripe, pennant |
| shadow | the hull silhouette, blurred once at load; drawn at the hull's heading but offset in screen space, so the light never turns |
| prow crystal + spur | a separate layer that rotates to the **mouse aim**, on its own transform |
| keel glow (parameter `thrust`) | cyan-white glow from under the hull, flickering; brighter and stretched opposite the **thrust** when WASD is held |
| wake | pooled particles (C4): faint cyan motes and dust left along the **velocity**, fading in 0.5 s. This is what shows the drift |
| shield | a thin ward shell (refraction rim + rune glints) around the hull for the 3.0 s shield; flickers in its last 0.5 s and breaks into motes when it ends early |
| carrier banner | the enemy (or neutral) banner on a stern pole, its cloth streaming behind the velocity; the keel glow dims to show the x0.75 thrust |
| hit | a 0.1 s pale flash on the hull + 3-5 wood splinters |
| wreck, 3 pieces | the generator cuts the hull into bow, stern and sail along jagged plank lines; they drift apart, crystal shatters, small fire on the planks for 1.5 s, then a scorch decal on the floor for 10 s |

**Heading:** the hull faces the **thrust direction** (eased over about 0.12 s, keeping its last heading when you
let go); the prow crystal faces the **aim**; the wake shows the **velocity**. Three readings, three cues, so drift is
visible: a skiff skidding round a corner points one way and slides another.

**Secondary motion (required, not polish; README motion rules):**
- Hover bob: hull scale ±2% and shadow offset ±1 px on a 1.4 s cycle, with the phase varied per skiff (never all in sync).
- Bank: on a turn or a sideways drift the hull leans: the beam narrows up to 15% and the shadow shifts toward the
  outer side. A skiff turning hard visibly leans.
- Thrust kick: when thrust starts, the hull pitches (sprite scale 0.97 along its length for 0.1 s) and the keel glow flares.
- Sail and pennant ripple (the 3 flutter frames, cycled faster with speed); the carrier banner streams.
- Hit: the hull jolts 2 px along the hit direction and recovers in 0.15 s.

**Chasm fall (0.6 s, Rules):** the hull tips 30° toward the side it went over, shrinks to 0.4x and darkens to the
chasm colour while its shadow fades out first. A puff of mist rises at the edge. Never a vanish or a cut.
**Respawn:** the skiff rises out of a mist burst on its base paving inside the shield shell.

## Arena (tiles drawn once into offscreen chunks: C1-C2)

- **Floor:** limestone flagstones, irregular courses, moss joints, tiled from one CC0 texture with 2-3 variants and
  wear decals (scuffs along routes, scorch from old fights). No visible repetition over 4 tiles.
- **Base zone (6 tiles from spawn):** a different paving (fan-laid setts in a darker stone), with dye pennants on the
  ramparts and two lit braziers at the banner stand. The base reads from its props and paving, **never a painted circle**.
- **Rampart:** raised stone wall with a lighter top face, a dark side face on the down-right, and a baked contact
  shadow on the floor (same down-right offset). Corners mitre properly; no cube-tile seams.
- **Warded rampart (bounce):** the same wall with a band of cut runes along its top face glowing pale cyan, plus a
  faint shimmer line on the wall face. It must look different from a plain rampart in a still frame at game zoom.
- **Chasm:** the floor breaks off in a crumbling edge (a lip of broken flagstones, a few small rocks), then falls
  into blue-grey depth with drifting mist and a hint of cloud far below. Reads as a drop, not a black tile.
- **Ley current:** a shallow stone channel the width of its tiles, with luminous water flowing in the push direction
  (scrolling foam streaks + motes moving at the push speed), and **carved chevrons in the channel floor** pointing
  the same way so the direction reads in a still.
- **Portal stones:** a ring of standing stones around a rune-cut disc; each pair has its own rune and rim colour
  (pale cyan, amber, violet, never a team dye) so the two ends match. Swirl in the disc; a bright flash on use.
- **Banner stand:** a carved plinth holding the team banner on a pole; empty sockets and a fallen-cloth look when the
  banner is away. The neutral banner is undyed bone-white canvas with a black emblem.
- **Rune obelisk (Switches):** a standing stone with a crystal at its top: neutral pale grey, team-claimed glows in
  the team dye. A claim in progress fills the crystal from the bottom over the 1.0 s claim time.

## Spells and effects (step 8; pooled particles ≤ 300 live, no runtime lights: C4, README)

Every special has its own shape; colour alone never tells them apart. The fringe uses the shooter's team dye, the
core is the arcane white.

| Thing | Look |
|---|---|
| Arcane bolt | a short hot streak (16 px) stretched along its velocity: white core, dye fringe; a small spark puff on a wall, a splinter flash on a hit |
| Bouncing beam | hitscan: a thin crackling line along the whole path, held 0.15 s then fading; a bright rune spark at each bounce point so the bank reads |
| Homing wisp | a small flickering flame-sprite (8 px) with a curling trail of motes; the trail shows its turn radius |
| Fire flask | a spinning glass flask (6 px) with its own ground shadow that separates from it mid-lob (the arc reads); shatters into a 64 px burst of liquid fire that dies down over 0.6 s, leaving a scorch decal for 10 s |
| Rune trap | a carved rune circle (20 px radius) on the floor: dim and unlit while arming (0.5 s), then a faint pulse in the owner's dye. Enemies see it only within 3 tiles in sight (Rules), and it looks the same to them. It bursts upward in a column of shards when triggered |
| Shield, hit, wreck, fall | see the skiff set |

## Menagerie (owner review: new art goes live there with a review flag)

- **Skiff:** a **Vehicles** group entry (id `rune-skiff`) drawn by the **same draw code as the game** (2D, at game
  zoom and at 3x) on a floor swatch, with a dye picker for all 4 teams. Buttons: `move` (thrust loop: heading,
  bob, bank in a figure-eight so drift shows), `attack` (bolt burst + each special in turn), `hit`, `die` (wreck),
  plus `fall`, `shield`, `carry`. It follows the vehicle rule: code-animated rigid parts count as the clips.
- **Arena pieces:** a Buildings-style group "Skimmer arena" with a small sample arena: floor, base paving, rampart,
  warded rampart, chasm edges (straight, inner and outer corners), a current in all 4 directions, a portal pair,
  banner stands in each dye (banner home and banner away), and an obelisk (neutral, claiming, each dye).
- **Motion review:** `scripts/art-motion.py` films the Menagerie buttons (game-camera view; the side and front views
  don't apply to a 2D sprite). A short in-game recording of a 4-bot fight shows drift, carrier, fall and specials
  at real size. The owner watches the look checkpoint (step 4) and the motion before any PASS.

## Sources (all CC0, credited in CREDITS.txt and /credits)

- **Skiff:** generated in code (above). No sourced hull model; the earlier hull candidates (Shetland fourareen,
  Poly Haven `ship_pinnace`, Sketchfab rowboats) are dropped: none has the exact symmetry the game needs.
- **Skiff materials:** Poly Haven / ambientCG wood planks, bronze or brass, canvas (512 px or smaller), used as
  clipped patterns by the generator.
- **Arena textures:** ambientCG / Poly Haven limestone paving, setts, rock wall, moss, water caustics. Rock035 is already used
  by the arcade UI, so keep the arena stone different enough that the HUD frame doesn't blend into the map.
- **Effects:** particle sprites made in code or from a CC0 flame flipbook; keep all of them in one
  FX atlas ≤ 1024² (A1).
- Out: Kenney kits, stylized/low-poly toy art, NC/ND licences, fan rips, anything from ARC.

## Budgets (A1-A3, C5)

One skiff atlas ≤ 2048², generated at load (all layers, frames and 4 dyes; nothing shipped but the material
textures), generation ≤ 150 ms at 4x CPU throttle, one FX atlas ≤ 1024²,
arena textures at 512 px tiles. First visit ≤ 3 MB of art; arcade image growth ≤ +5 MB. Pre-tint at load, no
per-frame filters or composite modes. B2 (4x CPU throttle, 12-skiff fight, ≥ 30 fps median) is rerun after every art step.

## What stays temporary

- Step 3's flat-shape skiffs, until step 5 (which lands before any further feature step).
- Loadout icons until step 14: in between, temporary icons that fit the theme (a single rune glyph per special in
  bone white on stone), never emoji.
- The existing CC0 sound effects, until step 13 (sounds: wood creak/hum for skiffs, glassy zaps for spells, a
  shatter + fire whoosh for the flask, stone grind for portals, a falling wind for the chasm).

## Done means (checked on Menagerie and in-game renders at game zoom; step numbers say when)

1. (4) Look checkpoint: the **generated** skiff is in the Menagerie (local build until the final deploy) in all 4
   dyes, at game zoom and at 3x, with its idle bob and move loop, next to floor, rampart and water swatches; the
   owner OKs the look.
2. (4) The neutral skiff is exactly symmetric about its hull axis: a vitest mirrors the rendered neutral layer and
   finds no pixel differing by more than 1/255. The look lives in one `SKIFF_LOOK` preset.
3. (5) A skiff reads as a **weathered wooden boat with a glowing keel**, not a spaceship, toy or flat shape: no
   outlines, no tech parts.
4. (5) At game zoom, in all 4 dyes, you can tell **which team** (dye + sail emblem, also in a greyscale capture) and
   **which way the nose points** in one glance.
5. (5) Rotate a skiff through 360°: the shadow always falls down-right; the hull's shading doesn't swing with it.
6. (5) Heading, aim and velocity show separately: the prow crystal tracks the mouse while the hull faces the thrust,
   and the wake shows a skid round a corner.
7. (5) Secondary motion visible in the recording: bob (out of phase between skiffs), bank on turns, thrust kick,
   sail flutter. A skiff gliding rigidly is a FAIL.
8. (5) The chasm fall tips, shrinks and darkens over 0.6 s with a mist puff; no vanish. The respawn rises inside the
   ward shell; the shell flickers before it ends.
9. (5) A banner carrier is the first thing you see in a fight (streaming banner, dimmer keel glow).
10. (5) Floor, base paving and ramparts look like real stone with depth (lit top face, side face, contact shadow);
   a base reads from its paving, banner stand and braziers, with no painted circle; no visible tiling over 4 tiles.
11. (5) Fogged terrain is dimmed and cool with a soft edge; nothing living shows in it.
12. (8) Bolt, beam, wisp, flask and trap are told apart **by shape** in a still: the beam shows its bounce sparks,
    the flask's shadow separates from it mid-lob, the trap is dim while arming and pulsing once armed.
13. (8) The fire splash and scorch marks fit the palette (no cartoon flames, no gore); no runtime lights.
14. (10) A chasm reads as a drop; a current's direction reads in a still (chevrons) and in motion (foam moving at
    the push speed); a warded rampart differs from a plain one in a still; portal pairs match by rune and colour.
15. (10) Obelisks show neutral, claiming (filling) and each team's dye; banner stands show banner home vs away.
16. (5, 8, 10) Nothing traceable to ARC (shapes, tiles, palette); credits list every texture; atlas, generation
    time and download budgets met; B2 ≥ 30 fps median after each art step.
17. (13, 14) Sounds fit wood and magic (no sci-fi lasers); Loadout icons are baked renders of what each special looks
    like in game, on the arcade stone/iron popover.

## Step 4: look checkpoint of the generated skiff (artist brief, 2026-12-12)

Plan step 4. Owner rule 2026-12-12: **no Docker and no deploy until the final deploy**. The review runs on a local
build (vite dev servers, no containers): screenshots, `art-motion.py` recordings and one in-game recording.
Reference sizes from "Built" (plan): at a 1920 x 1080 window a tile is 40 px and the 30-unit hull is 37.5 px on
screen; the game draws skiffs from `SkiffDraw` (`x, y, hd, a, hp, sh, fl, fa`) in `skimmer.ts` `drawSkiff`.
Fog is off in the game for now (owner), so the fog rule above waits.

### Build

1. **`arcade-frontend/src/games/skiffGenLogic.ts`** (DOM-free, vitest): the `SKIFF_LOOK` type and its `fantasy`
   preset (the default export). Half-hull outline as a curve (bow, widest beam at about 0.45 of the length, a
   rounded transom), plank lines following it (5-6 strakes a side), the gunwale rim, 2 thwarts, mast foot at the
   middle, the prow crystal seat at the bow, the stern pennant socket, the 3 wreck cut lines, and the state maths:
   `skiffPose(state, t) -> {rot, sx, sy, dx, dy, shadowDx, shadowDy, glow, sailFrame, crystalRot, alpha, dark}` from
   `{heading, aim, vx, vy, thrusting, carry, shield, hitAge, fallT, wreckT, phase}`. Every number in the
   "Skiff generator", sprite table and "Secondary motion" sections above comes from here, not from `skimmer.ts`.
2. **`arcade-frontend/src/games/skiffGen.ts`**: `buildSkiffAtlas(look, dyes, textures) -> {canvas, frames}` renders
   at 4x into one canvas ≤ 2048²: neutral hull, one dye layer (sail with emblem, hull stripe, pennant) per team in
   the README four-team set, shadow (blurred once), crystal + spur, keel glow, 3 sail-flutter frames, shield shell,
   3 wreck pieces, splinter and mote sprites. Each half is drawn, then mirrored across the hull axis (`scale(1,-1)`
   about the axis on a half canvas), wood grain included. `drawSkiffSprite(g, atlas, team, pose)` only sets
   transforms and calls `drawImage` (no paths, gradients, filters, string colours or allocations per frame).
3. **Materials:** CC0 512 px (or smaller) textures: weathered wood planks, aged bronze/brass, canvas (Poly Haven or
   ambientCG), under `arcade-frontend/public/art-textures/skimmer/` with `CREDITS.txt`, and listed on /credits.
   Light: soft overhead only (interior darker toward the keel, lit rim all round, AO under thwarts and mast foot).
4. **In game:** `drawSkiff` in `skimmer.ts` draws the generated skiff instead of the flat shape (heading, aim
   crystal, bob, bank, thrust glow, wake, shield, hit, fall). Carrier banner, wreck and respawn may stay as they are
   until step 5. Team 1/2 = Ember/Verdigris.
5. **Menagerie (matchmaker-frontend):** a Vehicles entry `{ id: 'rune-skiff', name: 'Rune skiff', vehicle: 'skiff',
   review: '...' }` drawn by the same `skiffGen*` code (copied/shared the way `castleKitGeometry.ts` is, with a copy
   check test). It is a 2D canvas inside `.mng-view` on a limestone floor swatch, so `art-motion.py` can film it:
   honour `?review=game` (game zoom, 37.5 px hull) and add `?review=close` (3x); expose `window.menagerie.state.acting`;
   drive time from `requestAnimationFrame`/`performance.now()` (Playwright's fake clock); buttons in `.mng-buttons`.
   A dye picker for all 4 teams. Buttons: `move` (gait: a figure-eight thrust loop so heading, bank, wake and a
   skid show; loops seamlessly), `idle` (gait: hover bob only), `attack` (action: aim crystal sweeps and 3 bolts
   leave the crystal), `hit` (action), `die` (action: wreck), `fall` (action: chasm fall on a chasm-edge swatch),
   `shield` (action: 3.0 s shell with the last-0.5 s flicker), `carry` (gait: banner on the stern, dimmer glow).
   Next to the skiff: floor, rampart and water swatches (the step 5 tiles' textures), and a "4 dyes" row showing all
   four skiffs side by side at game zoom.

### Tests (vitest, no Docker)

- Mirror symmetry: render the neutral hull layer (node canvas or the vitest canvas used by the arcade tests), flip it
  across the hull axis, max per-pixel difference ≤ 1/255 in every channel. Same for each dye layer and the shadow.
- Atlas ≤ 2048 x 2048; every frame key the draw code uses exists; frames don't overlap.
- Build time: `buildSkiffAtlas` ≤ 150 ms at 4x CPU throttle. Measure in headless Chrome (muted) on the local
  Menagerie page with `performance.now()` marks and print it; the vitest asserts a loose bound for CI.
- `skiffPose`: bob phase differs between ids; bank sign follows the turn; the hull follows thrust while the crystal
  follows aim; the fall reaches scale 0.4, tilt 30° and full dark at 0.6 s; the shield flickers only in its last
  0.5 s; the pose at t = loop length equals t = 0 (seamless `move`/`idle` loops).
- `drawSkiffSprite` allocates nothing per call (spy on canvas calls: only `setTransform`/`drawImage`/`globalAlpha`).

### Review package (artist hands these to the art-director)

1. `art-motion.py rune-skiff <out> --base http://localhost:5173 --views game,close` (every button, strips + GIFs).
2. Stills: the "4 dyes" row at game zoom, the same in greyscale, and one skiff rotated through 8 headings in one image.
3. One in-game recording (local arcade-frontend + local arcade-backend run from the venv, no Docker, headless Chrome
   with `--mute-audio`): 4 bots for 10 s on Sunken Courtyard at 1920 x 1080, frames at 15 fps + a GIF.
4. Numbers: atlas size, build ms at 4x throttle, the shipped texture KB, and `__skimPerf.ships` from the in-game run.

### Done means (step 4; the brief's items 1-2 plus)

1. A rendered **weathered wooden boat with a glowing keel crystal**: wood grain, plank seams, bronze rim, shading
   and a soft contact shadow. Not a flat icon, not a spaceship, no outlines (also at 37.5 px).
2. Exactly symmetric when straight (test passes; no visible lopsided grain or emblem in the close view).
3. Team and nose read in one glance at game zoom in all 4 dyes, and the dyes stay apart in the greyscale still.
4. The 8-heading still: the shadow always falls down-right and the hull shading doesn't swing.
5. `move` recording: the hull faces the thrust, the crystal tracks the aim, the wake shows the skid, the hull banks
   into turns, bob is visible, the sail flutters faster with speed; no pops at the loop seam. A rigid glide is a FAIL.
6. `fall`, `shield`, `hit`, `die` play as the sprite table and "Chasm fall" say; nothing vanishes in one frame.
7. In game: the generated skiffs replace the flat shapes for every team, at the measured sizes, with no frame cost
   regression worth noting (`ships` part stays ≤ 4 ms per the CTO frame budget).
8. `SKIFF_LOOK` holds every look number (a grep of `skiffGen.ts` finds no colours or sizes outside it).
9. Atlas ≤ 2048², build ≤ 150 ms at 4x throttle, textures credited in `CREDITS.txt` and /credits. Not deployed
   (owner rule); the owner's look check happens on the recordings and, after the final deploy, live in the Menagerie.

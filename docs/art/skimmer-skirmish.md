# Art brief v2: Skimmer Skirmish (space ships, floating platform, galaxy, shots, HUD)

> Plan: [docs/arcade/skimmer-skirmish.md, "Plan: v2 rework"](../arcade/skimmer-skirmish.md#plan-v2-rework-owner-corrections-2026-12-13),
> **step 9** (art-director brief -> artist -> art-director review; arcade-frontend matchmaker-frontend). Written
> 2026-12-13 (art-director, mode=brief). Authority, in order: the owner's verbatim words ("Owner input so far", rules
> 1-11, and the 2026-12-13 template/quality words below), the owner's reference screenshots, then this brief.
> Rules and numbers: "Rules v2" and "Arena brief v2" in the game doc. Tech limits: [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md)
> A1-A3, C1, C2, C4, C5, V4, V6.
>
> **v1 is superseded in full.** The rune skiff, stone citadel, arcane bolts, fog look, chasm edges and Loadout icons
> are gone (owner 2026-12-13: "this is supposed to be space themed. this looks like a kitchen floor ... the art
> director is asleep at the wheel"). The v1 brief is in git history (d034b098) for the record only; build nothing from it.
>
> Game-dev's steps 5-7 draw placeholder space, platform and ships. Step 9 replaces those placeholders with the
> final art and keeps their hooks (the chunk baker, the parallax layers, the bottom HUD, the V4 muzzle).

## Owner words this brief obeys

- Rule 1: "4 symmetrical quadrants in a circular shape ... there is no extra turret either. it just comes out of the
  space ship in the direction of the mouse."
- Rule 11: "the green ones are an eyeball with a green iris. the red ones are more geometric".
- 2026-12-13: "the blue and yellow ships dont have screenshots. whatever you do for red you can make a template for
  all the other different colors. but it has to be cool looking. it can't look like placeholder graphics. it has to
  look like someone really took a lot of care to put good detail in".
- Rules 2, 3, 5, 8, 9: no momentum (no drift, wakes, banking); no holes, the old holes are low walls you shoot across;
  a platform floating in space with a parallax galaxy behind it; no popups; health (red) and energy (blue) in the
  bottom HUD.
- "we might just have to make dynamic art" (2026-12-12): everything here is **generated in code** at load
  (canvas 2D), apart from an optional CC0 grain texture.

## The quality bar (owner 2026-12-13: the review passes or fails on this first)

Every generated piece must look **hand-crafted with care**: a detailed, rendered object, not a placeholder shape.
Review rule: if a piece could be described as "a circle", "a filled rectangle", "a coloured line" or "a gradient
blob", it FAILs, however clean it is. Each ship, platform piece and effect needs all of these:

1. **Layered shading:** a base form gradient (sphere or bevel), ambient occlusion in seams and under lips, and a
   specular highlight from the fixed key light (upper left). At least 4 value steps on every surface.
2. **Rim light:** a thin cool rim (`#9fd4ff` at 30-50%) on the lower-right edge of hulls and raised rails, so parts
   separate from the deck and from space.
3. **Panel lines and small mechanical detail:** seams, bolts or rivets, vents, small hatches, emitter slots, edge
   wear. On a ship at 4x (96 px across) at least 12 distinct small details; they may merge at game zoom, but the
   surface must never look empty or flat.
4. **Glow done with care:** emissive parts have a hot near-white core, a saturated team-colour body and a soft
   falloff, baked into sprites (no per-frame `shadowBlur`/`filter`: C5, V6). Glow accents parts; it never hides the form.
5. **Animated parts:** every ship has something alive at idle (iris, core, seam lights). Every tile that does
   something moves (conveyor grates, teleporters, bounce-wall edges when hit, flag tokens).
6. **No outlines, no flat fills, no clip-art:** no black cartoon stroke round anything, no single-colour shapes.

## Style

A gritty, believable sci-fi arena seen straight down: **a grey steel platform floating in deep space**, worn by use,
lit by a cold key light, with a purple/blue galaxy far below it. The craft are small round fighting drones. Rendered,
not illustrated. This game is the one space-themed exception to the fantasy direction (README, "Skimmer Skirmish: space").

- **Not this:** the v1 look (wood, stone, runes); a "kitchen floor" (a visible regular tile grid, checkerboard,
  beige or stone colours, the same plate repeated at 32 px); cartoon outlines; flat vector icons; neon synthwave
  grids; "bloom soup" where everything glows; anything that implies momentum (drift wakes, motion trails behind
  ships, banking, tilting); anything drawn over the map that isn't a world object (no bars, labels or cards over ships).
- **Originality:** the owner's ARC screenshots (`artstyle/arc/`, untracked, never committed) set the look and the
  team designs. We do not trace or copy their sprites, tiles, HUD frame, chevron walls or red end-caps. Our ships,
  plates and frames are our own designs that read the same way.

## Palette and light

- Key light: cold white from the **upper left**, fixed. Baked shadows fall **down-right** (ships 4 px, rails 5 px at
  zoom 1), soft, baked into the atlas/chunks (never `shadowBlur` per frame). No shadow falls on space.
- Deck steel: base `#5f6268` to `#74777d` (±4% value per plate), seams `#26282c`, bolt highlights `#b0b4ba`.
  Brushed-steel roughness (~0.6), faint directional grain, grime in seams and corners, light scuffs along the main
  routes and near walls. Dry: no wetness.
- Rails (walls): darker gunmetal `#4a4d53` with a bright bevel top `#9aa0a8`.
- Neutral emissive (bounce edges, unclaimed switches): cyan-white `#bff3ff`. Conveyors: amber `#ffb43a`.
- Teams: **green** `#39e46a`, **red** `#e8343a`; **blue** `#3b8cff` and **yellow** `#ffd23a` from step 13. Each team
  colour has three baked tones (deep, body, hot core). Health red `#d8282a`, energy blue `#2d6cff` (HUD only).
- Galaxy: base `#05040d`; nebula purples `#2a0f4a` / `#43207f`, blue `#1d3c8a`, magenta accent `#7d2a8f`.
  Nebula ≤ 35% luminance anywhere, so ships and shots always read over a window.

## Scale (Rules v2: 1 tile = 32 px, ship radius 12 px; game zoom = canvas height / 768)

| Thing | World size (zoom 1) | On screen | Reads as |
|---|---|---|---|
| Ship | 24 px across (0.75 tile); red tips may reach 26 px | ~30 px at 1920x1080, ~18 px at 1280x720 | a one-pilot drone, the main read |
| Eye lens (green) / core (red) | ≥ 50% of the hull diameter | | the team read by shape at the smallest size |
| Rail wall | rail body 14 px wide, centred; dark footing plates to the tile edge | | a raised fence; a ship touches the footing |
| Low-wall / space window | the whole tile shows space, with a 3 px bevelled lip | | a hole in the deck you can shoot across |
| Conveyor | 1-tile-wide track, an arrow every tile | | a moving grated belt |
| Flag stand | 1-tile pedestal + deck ring at the 1.5-tile capture radius | | the centre of a base |
| Flag token | 14 px | | readable at the stand and on a carrier |
| Laser streak | 20 px long, 1.5 px core, 4 px glow | | a bolt |
| Seeker missile | 9 x 3 px body + trail | | a small missile |
| Grenade | 6 px canister | | a thrown can |
| Mine | 10 px disc | | a flat charge on the deck |

The generator renders at **4x** (ship 96 px) so DPR 2 and large windows stay sharp. If the ship is under 18 px on a
1280x720 window, raise it with the planner (zoom), never by drawing past the collision circle.

## Ships

Both designs: a **circular hull of 4 identical quadrants** (exact 4-fold rotational and mirror symmetry,
so the step-7 pixel test keeps passing), **no turret, no barrel, no nose**. The hull never rotates to
aim. **No aim cue of any kind on any ship** (owner 2026-12-13: "do not give aim queues. especially queues that other
players would see! the queue is the mouse cursor, which should ideally be crosshairs that change color when hovering
over an enemy"). Pupil and core stay centred whatever the aim. The laser leaves the hull rim on the line to the
mouse (V4 muzzle). Own-screen cursor = a crosshair that changes colour when hovering over an enemy.

### Green team: the eyeball

A polished gunmetal sphere with one great eye.
- Hull: sphere shading (radial form, specular upper left, cool rim lower right). Four quadrant plates split by thin
  dark seams on the diagonals, from the lens rim to the hull edge; each plate has a small vent slot, two bolts and a
  thin green emissive seam light near the rim.
- Eye: a recessed lens bezel (dark steel, 8 tiny bolts), then the **green iris**: radial fibres in 3 greens, a darker
  limbal ring, a bright inner collar; a black **pupil** with a soft wet-glass highlight and one sharp glint.
- Idle: the pupil "breathes" (±6% size, 4 s cycle), seam lights pulse slowly; the pupil never tracks the mouse.
- Shape: smooth, round, organic.

### Red team: the geometric template (blue and yellow reuse it, step 13)

A faceted armoured disc, built as **one colour-parameterised template**: everything team-specific comes from the
team's three tones, so blue and yellow are the same design in their colours (owner 2026-12-13). Steel, bolts and
shading stay identical across colours; blue and yellow must look exactly as finished as red.
- Hull: 4 faceted armour wedges, each a low pyramid with a hard ridge along its diagonal, so the 2-3 facets of each
  wedge catch the key light differently. Team-colour enamel on the facets, worn to bare steel on ridges and rim,
  white-steel bevelled edges. At each diagonal a short pointed tip juts ≤ 1 px (world) past the circle: the
  silhouette is a circle with 4 small points.
- Seams: a dark cross between the wedges with a thin team-colour light inside it.
- Core: a diamond (rotated-square) steel housing with 4 corner bolts and a **hot emitter** (near-white centre,
  team-colour body); centred, never shows aim.
- Idle: the seam light chases round the cross (1 rev / 3 s), the core pulses.
- Shape: hard edges, flat facets, crisp points. In greyscale the eyeball and the template are never confused.

### States (all ships)

| State | Look | Motion |
|---|---|---|
| Moving | a short thruster glow (neutral blue-white) at the rim opposite the move direction | on the frame a key goes down, off on the frame it's released (V2): no fade tail, no wake, no tilt, no bob |
| Firing | 2-frame muzzle flash on the hull rim toward the mouse, team colour | the streak starts inside the flash (V4, ≤ 1 px) |
| Spawn shield (3 s) | a thin team-tinted bubble at r 16 px with a moving sheen | flickers in its last 0.5 s, then pops into sparks |
| Hit | hull flashes white for 1 frame, sparks in the shooter's colour on the hit side | no positional jolt (it would move the muzzle) |
| Damaged (< 50 HP) | scorch marks, one dark seam | an intermittent spark about every 1 s |
| Critical (< 25 HP) | more scorch, seam lights flicker | thin smoke wisps from the pool (C4) |
| Carrier | the carried flag token orbits the hull at r 18 px (1 rev / 2 s); the hull rim glows in the flag's colour | the first thing a player spots on screen |
| Death | white flash, a 40 px shockwave ring, the **4 quadrants fly apart** along their diagonals, tumbling, with sparks and smoke | 0.6 s, then gone; the ship shows in its pen |
| In the pen | normal look, seam lights at 50% | idle only |

No health or energy bars over any ship, ever (rule 9). Damage reads from the hull.

## Platform (baked once into the arena chunks: C1, V6)

- **Deck:** large steel plates in mixed sizes (2-4 tiles a side, offset rows), **not aligned to the 32 px grid**: no
  line repeats at tile pitch. Plate edges have a fine bevel and AO; per-plate value variation; world-space grain and
  grime (seeded noise, seam-free across chunks); sparse details: small hatches, vent grilles, bolt rows, faded
  stencil marks (no text). A player must never be able to "count tiles" on open deck.
- **Walls (`#`):** thin raised **rails** joining into continuous runs (neighbour mask: straight, corner, T, cross,
  end). Bright bevel top, dark sides, rivets every ~16 px, a dark footing plate either side out to the tile edge,
  shadow down-right. End caps are hex-bolt housings (our own, not ARC's red dots).
- **Low walls (`o`) and space (`~`):** **windows onto space**: the chunk pixels are transparent so the parallax galaxy
  shows through. A 3 px bevelled steel lip and a dark 2 px under-edge frame the hole, tiny bolts at frame corners. No
  force field, no fill: you look straight down into space. The platform's outer edge is the same lip, a little
  heavier, with a faint dark halo baked 6 px out so the deck separates from bright nebula.
- **Bounce walls (`%`):** the rail shape in polished chrome with a **bright cyan-white edge strip** (2 px emissive) on
  both faces and small emitter studs. When a shot reflects, a flash runs along the strip from the hit point (~150 ms).
  Told apart from a plain rail at a glance.
- **Conveyors:** a recessed channel with a dark **grated track** (cross bars every 4 px), amber chevron arrows every
  tile, hazard-striped edges. Grates and arrows **scroll the carry way at exactly the carry speed (200 px/s world)**,
  so a riding ship sits still against the grate (the 2D form of "no foot sliding").
- **Teleporters:** a round recessed pad of 4 emitter arms (the 4-fold motif) round a swirling vortex; each pair has
  its own hue (pair 1 violet `#b07bff`, pair 2 teal `#4fe0d0`). Jump: implode flash at the source, burst at the
  target, no smoothing between (V2).
- **Holding pens:** a walled deck of dark **team-tinted grating** (fine mesh, team colour ~25% with a soft glow from
  below), enclosed by the same rails with a team-colour stripe on top. Visible to all. Countdown in the HUD only.
- **Flag stands:** a round 4-quadrant pedestal (echoes the ships) with a team-colour light ring, plus a dashed ring
  on the deck at the 1.5-tile capture radius. **Flag token:** a floating faceted crystal in the team colour (neutral
  flag: silver-white) with a soft halo, turning slowly, its glow pulsing. Flag away: the stand's ring dims and its
  empty socket blinks.
- **Switches (Switches mode, step 11):** a floor beacon, cyan-white; takes the claiming team's colour, with a
  claim-progress arc.
  - *Review 2026-12-14 (open-work step 7, local dev shots at 1366x768, game camera): PASS.* Unclaimed: steel hex pad
    with a cyan-white lens. Claiming: a 3 px arc in the claimer's team colour fills clockwise from 12 o'clock round
    the pad, clear past the ship. Claimed (north, south-west): lens turns team red, reads at once against the grey
    deck and is not confused with a red ship (hex pad, no facets). Goal plaque "Hold all 3 switches for 23 s" and the
    countdown "We hold all 3: win in 17 s" sit in the top HUD bar; claim lines ("Red took the north switch") in the
    HUD message slot; nothing over the map; only the final results popover covers it. Not visible in the shots: a
    green claim. Wish for a later step: a faint team-colour rim light on the pad so a claimed switch reads from
    farther than the lens alone.

## Galaxy (V6: ≤ 3 layers, each ≤ 1024², rendered once at load with a fixed seed; ≤ 4 drawImage or one pattern per layer per frame)

1. **Far stars** (parallax 0.10): dense 1 px stars, white and blue-white, varied brightness.
2. **Nebula** (parallax 0.25): soft purple/blue clouds, magenta accents, dark dust lanes; periodic (seamless) fbm,
   ≤ 35% luminance. No single distinctive feature (a tiled layer would repeat it).
3. **Near stars** (parallax 0.45): sparse 2-3 px stars, a few with tiny 4-point flares.

All layers tile seamlessly (no seam or obvious repeat at 1920x1080). No per-star twinkle work.

## Shots and effects (one FX atlas ≤ 1024², pooled particles ≤ 300 live: A1, C4)

- **Laser:** a short glowing streak in the shooter's team colour: near-white core, team body, soft tail fading over
  its 20 px. Wall hit: a small spark burst; ship hit: sparks + hull flash.
- **Ricochet laser** (hitscan): the bounced path drawn as a bright team-colour beam for ~120 ms, then fading, with a
  spark at each bounce. (A beam is right here: it is a laser.)
- **Seeker missile:** a dark steel body with a team-colour nose light and an orange exhaust flicker; a **grey-white
  smoke trail** of puffs growing 2 -> 6 px and fading over 0.6 s. Explodes in a fireball with debris.
- **Grenade:** a small tumbling canister lobbed toward the cursor. The arc reads top-down: the canister grows to 1.5x
  at the apex while its shadow on the deck separates from it, then they meet on landing; a fading **dotted amber
  trail** marks the path. Burst at 0.5 s: flash, a shockwave ring reaching **exactly the 64 px splash radius**, a
  fire puff, a scorch decal fading over 3 s.
- **Mine:** a flat 10 px disc of 4 quadrant plates with a team-colour light: fast blink while arming (0.5 s), slow
  when armed; enemies see it fade in within 3 tiles. Explodes like the missile, larger.
- **Teleport, flag pickup, capture:** short bursts in the matching colour; no text over the map.

## Bottom HUD (shared `hud.ts`, fixed size, no popups: rules 8-9, C7, V7)

- One bar along the bottom: a dark gunmetal panel with bevelled steel trim and a few bolts (matches the platform;
  not the arcade stone frame, not ARC's side panel).
- **Health: red** bar, **energy: blue** bar, each in a dark recessed track with a bright top edge and the number.
- **Special selector:** 4 tiles, each a small rendered icon of the special itself (forked laser for ricochet, the
  missile, the canister, the mine) from the same generator as the in-game objects; the picked one has a lit frame; a
  lock glyph when away from base/pen. No emoji.
- Team score boxes in team colours, the message line (killer/cause, captures), the pen countdown while waiting.
- **Superseded for layout by "Bottom panel layout v3" below (feedback batch 1, 2026-12-16):** kill lines move to
  the kill feed, and the hull/energy bars and special tiles sit centred.

## Animation needs (code-driven, deterministic per time so the Menagerie can film them)

Ship idle (pupil breathing / seam chase and core pulse), thruster on/off, muzzle flash, shield, hit,
damaged sparks and smoke, carrier orbit, death break-up, conveyor scroll, teleporter swirl and jump bursts,
bounce-edge flash, flag token turn, mine blink, every shot and explosion.

## Sources and credits

- Everything generated in code (canvas 2D) at load; nothing traced or derived from `artstyle/arc/`.
- Optional: one ambientCG or Poly Haven CC0 brushed-metal grain (≤ 512 px) as a subtle deck overlay, credited in
  `CREDITS.txt` and `/credits` (`creditsData.ts`). Out: Kenney, NC/ND packs, game rips.

## Budgets

Ship atlas ≤ 2048² (all teams; hull, lens/core, pupil/hot-spot layers, state overlays, death fragments), generated
at load in ≤ 150 ms at 4x CPU throttle; FX atlas ≤ 1024²; all offscreen canvases (chunks + galaxy + atlases) ≤ 64 MB
(V6); pre-tinted per team at load (C5); first visit ≤ 3 MB of art (A2). Rerun B2 (12-ship fight, 4x throttle,
≥ 30 fps median) after each art update; record it in the game doc's "Built".

## Menagerie (owner review, after the final deploy)

Step 7 removes the rune skiff and its Menagerie entry. Step 9 adds, through the same shared-code path the skiff used
(a `matchmaker-frontend/src/skimmer/` copy of the game's draw code, an entry in `scripts/test_shared_art.sh`,
species `vehicle`, the 2D view replacing the 3D one):
- **Ships** (Vehicles group): `skimmer-eye` (green eyeball) and `skimmer-geo` (the template, with a colour picker for
  red, blue and yellow), each at 3x and at game zoom on a deck swatch beside a window onto the galaxy. Buttons:
  `idle`, `move` (8 directions, start/stop), `attack` (laser at a circling cursor), `ricochet`, `seeker`, `grenade`,
  `mine`, `hit`, `shield`, `damaged`, `carry`, `die`.
- **Skimmer platform** (Buildings-style group): a small sample platform over the live parallax galaxy: deck, rail runs
  (every join), a low-wall window, the outer edge, a bounce wall with a shot reflecting, a conveyor in all 4
  directions, a teleporter pair, a pen per team, a flag stand per team (home and away) plus neutral, a switch.
- Each entry carries a `review:` flag naming "Skimmer Skirmish step 9", removed (and deployed) as soon as the owner
  OKs it. The artist builds and films on a local build (`scripts/art-motion.py <id> <out> --base http://localhost:5173`,
  game-camera view; side/front don't apply to 2D), then deploys after each art update (the step-8 deploy is done by then).

## Owner review checklist

Look (Menagerie stills at game zoom and 3x):
1. Green is clearly an eyeball with a green iris; red is clearly geometric; both are 4 symmetric quadrants in a
   circle with no turret.
2. Blue and yellow are the red template in their colours and look just as finished.
3. Nothing looks like placeholder graphics: detail and care everywhere.
4. The platform reads as steel floating in space, not a tiled floor; the windows show the galaxy.

Motion (Menagerie GIFs + a 4-bot in-game fight recording):
5. Ships start and stop instantly with no drift, wake or tilt; the laser leaves the hull toward the mouse.
6. Idle parts alive; the death break-up; the carrier orbit; conveyors and teleporters moving.

## What stays temporary

Sounds (plan step 12). One-way wall art (step 10, from `1-way-wall.jpg`). Blue and yellow in the game until step 13
(the template is shown in the Menagerie from step 9).

## Done means (art-director, on the review images, the motion recordings and live; each PASS/FAIL)

1. **Quality bar:** every ship, platform piece and effect meets all 6 points of "The quality bar"; nothing reads as a
   flat circle, plain rectangle, single-colour line or placeholder (owner 2026-12-13). This item alone FAILs the step.
2. The green ship reads as an **eyeball with a green iris** (fibres, limbal ring, pupil, glint) at 3x and at game zoom.
3. The red ship reads as a **faceted geometric** disc; in a greyscale render green and red differ by shape alone.
4. Both hulls are 4 identical quadrants in a circle (pixel symmetry test passes in every state; nothing shows aim); no turret,
   barrel or nose in any state.
5. Blue and yellow come from the red template (one function, colour parameters only) and match its detail.
6. At 1280x720 and 1920x1080 a ship is ≥ 18 px on screen and its team reads at a glance over deck and over a window.
7. The laser streak and muzzle flash start at the hull rim on the line to the mouse (≤ 1 px, V4), moving and still.
8. Nothing implies momentum: thruster glow on/off on the key frame; no wake, trail behind ships, tilt or bob.
9. Shield, hit, damaged, critical, carrier and death each read at game zoom; death splits into 4 quadrants.
10. The deck shows no line at 32 px pitch and no visibly repeated plate; plates, grain, grime and small details present.
11. Rails join cleanly in every configuration; a ship stopped at a wall visibly touches it (no gap to the footing).
12. Low walls and the platform edge are windows: the galaxy moves behind them at a different rate from the deck.
13. Bounce walls are told apart from rails at game zoom and flash where a shot reflects.
14. Conveyor grates scroll at exactly the carry speed (a riding ship doesn't slide against the grate); arrows point
    the carry way.
15. Teleporter pairs read as pairs; pens read as team areas; flag stands and tokens read per team, home vs away.
16. Galaxy: ≤ 3 layers, purple/blue, seamless, nebula ≤ 35% luminance; nothing in it competes with shots.
17. Laser = team-colour glowing streak; missile leaves grey smoke; grenade shows its arc (scale + shadow + dotted
    trail) and a shockwave matching its 64 px splash; mine blinks arming/armed.
18. Bottom HUD only: red health, blue energy, rendered special icons; nothing over the map; HUD size unchanged.
19. Budgets met: atlas sizes, ≤ 150 ms generation at 4x throttle, ≤ 64 MB offscreen, B2 ≥ 30 fps median recorded.
20. Credits updated for any CC0 texture used; nothing from `artstyle/arc/` in git.
21. Menagerie entries live with review flags; every button filmed and reviewed in motion; the art-director's best
    verdict is `RESULT: PASS (pending owner motion check)` with the GIF paths for the owner.

## Bottom panel layout v3 (feedback batch 1 step 4, art-director 2026-12-16; for game-dev step 5)

Feedback 150adc7b (centre hull and energy) and 76da95a4 (a, kill feed). Owner rules: the HUD never resizes, the play
area stays clear, no unrequested indicators. Only the inside of the bottom panel changes. The panel's height, padding,
stone/iron look, hint row and the top bar stay the same: BAR_H 194, TOP_H 40, ROW_H 146, PAD 10, HINT_H 22.

**Grid.** The content row is y 10..156 (panel coordinates). It holds three columns: `1fr | 264px | 1fr`, with a 10 px gap.
The middle column is the centre by construction: centre box x = W/2 - 132 .. W/2 + 132. Scope it to Skimmer, e.g. an
`sk-bar` class on the panel. Don't change `.cmdbar` rules used by other games.

| Box (x, panel px) | 1280 x 720 | 1920 x 1080 | Contents |
|---|---|---|---|
| Left: kill feed + pen line | 10..498 (488) | 10..530 (520, max width; stone to its right) | 6 feed rows, then the pen line |
| Centre | 508..772 (264), centre 640 | 828..1092 (264), centre 960 | hull bar, energy bar, the 3 special tiles |
| Right: minimap | 782..992 (210) | 1320..1600 (280) | unchanged content |
| Right: scoreboard | 1002..1270 (268) | 1610..1910 (300) | unchanged content, new row format (below) |

From 1500 px wide up, use the 1920 widths, right-aligned. Below 1500, use the 1280 widths. Below 1280 (not checked
in this step) nothing may overlap: the minimap shrinks first, to 120 px at the least.

**Centre box** (264 x 128, vertically centred in the row: y 19..147).
- Hull bar: y 19..35, 264 x 16. Energy bar: y 41..57, 264 x 16. Same red/blue fills, recessed tracks and number
  text as today.
- The 3 special tiles (ricochet, missile, grenade): 84 x 84 with 6 px gaps (= 264), y 63..147. Same tiles, lit
  frame and n/max as today.
- Nothing else goes in this box.

**Left column** (146 high).
- **Kill feed:** a recessed box like `.cmdbar-status` (`--hud-recess` background and shadow). It has 6 fixed rows of
  15 px (font 600 12px/15px system-ui), y 10..100, newest row at the top. Empty rows stay blank, and the box is always
  there.
- Row format: `Killer → Victim (cause)`. The arrow is the text glyph U+2192, no emoji or icon. Each name is its own
  span with `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`, at most 42% of the row. The arrow and
  `(cause)` never shrink and are never cut. The cause words are the same CAUSES names the pen line uses.
- Colours, the whole row in one colour: your kills `--hud-brass-hi` #d2ad5a; your deaths `--hud-danger-text` #ff8f7d
  (the HUD's rust text, AA on the recess); every other row bone `--hud-text` #e4dac4. No team colours, no
  icons, no fading or animation. A new row just appears at the top.
- **Pen line:** y 106..156 (50 px), the same recess, font 500 12px/16px, padding 1px 8px. At most 3 lines
  (`-webkit-line-clamp: 3`, ellipsis at the end). The countdown text ("Released in N") stays the **first** words, as
  `penText` writes it today, so a long counter text is cut at the end and the countdown is never cut. While down
  (step 3) it shows the same countdown. Empty when alive (the box stays, blank).

**Scoreboard rows** (268 px at 1280, 2 columns of 129 px). In 2-team and Deathmatch rows, the stats never get cut:
each row is a flex row, with the name (`flex:1; min-width:0`, ellipsis) then the stats (`flex:none`,
`font-variant-numeric: tabular-nums`). Multi-team rows keep today's stats-first text. Height at 12 players: head
16 + 2 + 6 rows x 14 = 102 ≤ 146, so no row is clipped.

**Stays as is:** the hint row ("F: drop flag" while carrying), the top message line (flags, switches, notices; no
kill lines), the minimap drawing, team colours on the board. Nothing new is drawn on the play view or the deck.

### Done means (step 5; the art-director checks the step 8b local shots and the step 10 live shots, 1280 + 1920)

1. Hull, energy and the 3 tiles form one 264 px box whose centre is within ±8 px of the panel centre at 1280 and 1920.
2. Panel height, canvas top and canvas height are the same as before at both sizes. No bottom-panel box overlaps
   another, and no box overlaps the hint row.
3. The feed shows 6 rows, newest at the top, the arrow as text. Your kills are brass, your deaths rust, the others
   bone. A 12-character name ellipsizes and never wraps, and `(cause)` stays visible.
4. The feed keeps its rows while you are down, in the pen and after you respawn.
5. The pen line's countdown is visible with the longest counter text (cut at the end, at most 3 lines).
6. With 12 players at 1280: the board shows all rows, every row's k/d and captures are readable, and only names
   ellipsize.
7. The minimap is readable at 210 px (stands, flags, your screen box).
8. Nothing new appears over the play view or on the deck. No kill lines appear on the top message line.

## Flag forts (open-work 2026-12-14 step 8; art-director brief 2026-12-14)

> Plan: [docs/arcade/open-work-2026-12-14.md](../arcade/open-work-2026-12-14.md) step 8. Mechanic and layout gates:
> "Step 8 brief: Flag forts" in [the game doc](../arcade/skimmer-skirmish.md) (rule 41, F1-F6). Order: level-designer
> builds the layout -> art-director reviews a game-camera render of both forts. No new art asset is expected; this
> section fixes how the existing pieces must look once slits sit in the fort walls.

**What a player must see.** Round each flag stand, a few wall tiles of the existing grey steel rails turn into
**firing slits**: the same one-way wall the spawn back doors already use (rule 40). A player who met a back door
reads a fort slit at once as "shots go out this way, not in". One look for every one-way wall; no fort-only variant.

- **Same kit, same bake.** Fort walls are the arena's gunmetal rails (`#4a4d53`, bevel `#9aa0a8`, rivets, footing,
  down-right shadow). A slit is the existing gate tile (`railBody(mk, "gate")` + `gateChevrons`), baked into the arena
  chunks with everything else. **Zero new per-frame draws, sprites or textures**: the chunk batch is the only cost.
  No glow animation, no firing-fan cone, no nest marker on the deck, no team banner (owner: no unrequested indicators).
- **Team: neutral.** Slits stay the owner's one-way-wall look (brick-red rail `#7a2620`/`#b23a2c`, hot chevrons
  `#ff5a3c` pointing the way shots cross). Whose fort it is reads from the stand ring and pen next to it, so no tint.
  The gate red is darker and browner than red team `#e8343a`, and the chevrons are the read: a slit on the green
  fort must read as "a slit", not "red team's wall" (Done means F-A4).
- **Placement for clean joins (a constraint on the layout).** The gate sprite is a straight bar (mask `N|S` or `E|W`
  only). Slits therefore go only on **straight runs**: never on a corner, T, cross or end tile, never in a wall two
  tiles thick (the `#` behind it hides the slit and the diagonal fill would show a seam). Neighbouring rails already
  join a gate as a wall (`isRail`), so a run of 2-3 slits reads as one slit band with rails either side.
- **Scale at the game camera.** The half-view is 13.6 x 4.85 tiles (27 x 9.7 tiles on screen): a tile is about 47 px
  wide at 1280x720 and 70 px at 1920x1080. The three chevrons per tile are ~8 px tall at 1280: readable. A slit's
  way must read when the fort sits at the screen edge (a stand up to 13 tiles off-centre).
- **Grenade vs slit (rule 41).** Shrapnel passes slit bars. If the game-dev ever wires `shrapnelReach(...)` into
  `drawExplosion` for grenades, its `solid` test must treat gate tiles as open (as the server `_burst` does), so the
  streaks visibly fly through the slit; lasers keep stopping at a slit's back face as today. Today the grenade draws
  the ring + debris (no reach), which is consistent.
- **Cover in front of slits (F3).** Any `#` or `o` the level-designer adds as attacker cover uses the normal rail or
  window art; nothing new.

**Review render (artist or level-designer provides; art-director judges).** `scripts/art-image.sh` or a game
screenshot at 1280x720 and 1920x1080, game camera centred on each team's stand, on **both** Orbital Yards and Relay
Station (4 shots per size), plus one shot of a grenade bursting behind a slit.

**Done means (flag forts):**
- F-A1. Every slit sits on a straight rail run and joins its neighbours with no gap, seam, stub or overlap.
- F-A2. At 1280x720 each slit's way (out from the stand) reads at a glance from the chevrons; 3-8 per fort visible,
  on >= 2 faces.
- F-A3. Fort walls are the arena's grey steel rails; slits look identical to the back-door one-way walls.
- F-A4. Team-neutral: nothing new is team-tinted, and a slit on the green fort doesn't read as red team's.
- F-A5. Nothing new is drawn on the deck (no cones, rings, markers, labels) and nothing over the play view; HUD unchanged.
- F-A6. No extra draw calls: slits are in the chunk bake (frame profile or code check: no per-frame slit draw).
- F-A7. Both forts are mirrors (E<->W) and look the same on both arenas.

**Review (art-director 2026-12-14, build aaf24cc5): PASS.** Shots: real client replaying server frames, 1280x720 and
1920x1080, both stands on Orbital Yards and Relay Station, plus a grenade behind a slit.
- F-A1 PASS: four slits a fort, all on straight runs (two E, one N, one S of the gate house); red bar meets the grey
  rail with no gap or stub; end caps and corners stay grey rail.
- F-A2 PASS: chevrons point out (E on the east face, up on the north porch, down on the south), ~8 px at 1280, clear at
  a glance; 4 per fort on 3 faces.
- F-A3 PASS: fort walls are the arena gunmetal rails; slits are the map gate tile (no frontend change in aaf24cc5).
- F-A4 PASS: brick-red + hot chevrons on both forts; on the green fort they read as one-way walls, not red team.
- F-A5 PASS: no cones, rings, markers or labels added; HUD unchanged, nothing new over the play view.
- F-A6 PASS: slits are gate tiles in the chunk bake; commit touches backend/maps only, no per-frame draw.
- F-A7 PASS: team1 is the E<->W mirror (chevrons point W); fort area is identical on both arenas.
- Grenade: shrapnel streaks fly out through the slit and stop at the grey rails, matching server `_burst`.

## Power-ups (feedback 140fa5ba, plan step 1; art-director brief 2026-12-29)

> Plan: "Owner feedback 140fa5ba: power-ups mode" in [the game doc](../arcade/skimmer-skirmish.md). Budgets: PW26-PW29 in
> [the tech doc](../tech/skimmer-skirmish.md). Artist: step 3 (art, sounds). Game-dev: step 4 (drawing, HUD). "Style", "Palette and
> light", "Scale" and "The quality bar" above apply unchanged. **Everything here exists only when the option is on.**

**Owner rules that decide it:** same steel space style; no dev graphics; each visual carries a rule the player needs; nothing over the
play area but the world itself; the HUD keeps its size. **Not made, on purpose:** any look for speed or health on a ship, a halo, beam,
pulse or label on a pad, a refill timer in the world, a blast preview, a range ring, a floating number, an arrow to a pad.

**Screen scale.** 1 world px = 1.5 CSS px in a 1280x720 window and 2.45 in 1920x1080. The 1280 view is about 840 x 320 world px, so a well
(320 across) fills its whole height and a cloud (160) half of it. Both must stay see-through: they are ground, not fog.

### Order of drawing, bottom to top
Deck chunks (pads baked in) -> belts, teleporters, stands, switches -> **gas -> wells** -> dropped flags -> **waiting power-ups** -> ships ->
**EMP shots, canisters in flight, bursts** -> names. Never draw a zone over a ship, a flag, a power-up or a shot. With the option off the order stays today's.

### 1. The pad (baked into the chunks; no per-frame draw)
- **30 x 30 world px, one design everywhere**, centred on the spot's px (on the 2-team maps that is a line between two tile columns: place it by
  px, not by tile). Not larger: Relay Station has open space 16 px below and above its spots, and a hull stops 15-16 px from Spoke's post.
- A **square cradle with cut corners**: dark recessed tray `#26282c`, bevelled gunmetal frame `#4a4d53` / `#9aa0a8`, a small clamp in the middle of
  each side, four bolts, wear and grime, shadow down-right. Clamp tips have a 2 px neutral light `#bff3ff`, baked and steady.
- The square is the read: stands and teleporters are round, switches are hexagons. Neutral: never a team colour.
- **Spoke Station, on the hub's post:** the same cradle replaces the lone post's top. Under it the post's gunmetal sides and dark footing out to the
  tile's edge stay visible, with a 5 px shadow (a rail's), so it reads as **a pad on top of a solid block**: you bump into it, not fly over it.
- Empty = the bare tray. No blinking and nothing about the refill: players aren't told.

### 2. The six power-ups (on the pad)
Real little machines from the ships' kit (`capsule`, `shade`, bolts, enamel), 20-22 world px (30 px on screen at 1280, 50 at 1920), rendered at 4x. **Told
apart by outline alone**; the accent colour only helps. No common disc, plate or frame behind them. They hover: up and down 1 px in 2.4 s over a
soft shadow that stays put; no turning, no halo. When taken it is gone in that frame, with the existing `drawBurst` in neutral, 0.25 s.

| Id | Object | Outline | Accent |
|---|---|---|---|
| `speed` | a thruster unit: a swept delta cowl over two engine bells, a short steady flame in each | an arrowhead pointing up, two legs | flame `#bfe4ff` |
| `armor` | a thick bolted hull plate, bent, with a raised rim | a wide shield: flat top, blunt point below | bare white-steel `#c9d0d8` |
| `health` | a repair case with a big raised plus standing proud of it | a plus with notched corners | plus bone `#e4dac4`, case hull red `#8a1a1c` (never a red cross on white) |
| `emp` | a two-pronged fork on a wound coil, one frozen jagged arc between the tips | a tuning fork, open at the top | arc `#eaf4ff`, copper coil `#b8733a` |
| `gas` | a tall bottle with a valve wheel and a bent nozzle | tall and thin, a T on top | ochre band `#c9a24a` |
| `gravity` | a black ball held by three claws that point inward | a ball in a claw | core rim `#d8ccff` |

### 3. Weapons in flight
- **EMP shot:** the missile's size (24 x 8 world px) and flight, another object: a dark steel fork, prongs forward, copper coil at the back, a 2-frame white arc
  between the prongs, a team light on the coil. **No smoke, no exhaust, no trail**: smoke means a missile that hurts, a clean fork means weapons off.
- **Gas canister:** a stubby bottle, 12 x 20 world px, ochre band, 4 tumble frames. **Gravity canister:** a ball, 16 px, claws closed, 4 frames.
  Both use the grenade's lob (1.5x at the top, shadow apart). A thin ring in the thrower's team colour round the body.
- **The amber dotted trail and hazard band stay the explosive grenade's alone**: a direct grenade kills at once, so it must be told from these two in flight.

### 4. EMP burst (0.35 s, once)
- 12 jagged white arcs `#eaf4ff` with a thin team-colour edge race out from the hit point to **exactly 64 world px** in 0.12 s and die there; one white flash at
  the centre, 0.05 s. An arc that meets a wall stops at its face with a spark: the arcs *are* the area. Reach by `shrapnelReach`'s method on every second
  direction, but with the **sight rule**: a one-way wall stops them both ways (grenade shrapnel passes it).
- No fire, smoke, scorch or full circle. Jagged and white against the grenade's round orange blast. At most 14 `drawImage`.

### 5. The gas cloud (radius 80, 5 s)
- **Look:** a low, heavy vapour bank lying on the deck: lumpy, dark in its folds. Body in the thrower's deep team tone, crests in the body tone. The deck
  shows through and any ship on it stays easy to see.
- **True size:** the vapour ends within 3 world px of 80, and at the exact wall cut (PW27). **No stroked circle**: the edge is the gas itself, a 5 px thicker,
  brighter lip that ends on the radius. At a wall there is no lip; the gas just stops at the face. It covers its whole area **from the first frame**, as the damage does
  (only its thickness builds, over 0.15 s). On its last tick the lip goes at once and the rest thins out in 0.15 s.
- **Hurts you or not, without colour:** an enemy's cloud is thick (body alpha 0.5, with the lip). Your own side's is thin (body 0.22, no lip). A watcher sees every cloud
  thick. In Deathmatch yours is thin and every other thick.
- **Motion:** two neutral wisp layers turn slowly in opposite directions (8 and 5 degrees a second) inside the cut shape and never cross a wall.
- **Drawing:** the body and lip are baked once into the pooled 320 x 320 canvas; the wisps are one shared 192 x 192 atlas picture drawn twice inside the cloud's
  stored cut path. 3 `drawImage` a cloud. If the clip costs too much, drop to one wisp layer; never let gas leak past a wall.

### 6. The gravity well (radius 160; 0.27 s warning, then 3 s of pull)
- **Core:** the canister lies open at the centre: a black ball, 16 px, with a thin `#d8ccff` rim, claws spread.
- **Ground:** the deck darkens toward the core (black, alpha 0 at the edge to 0.35 at the middle) and has a soft 4 px team-colour lip **ending at exactly 160**.
  Again no stroked circle. It lies **over the walls, uncut**: the pull ignores walls, gas doesn't, and this is how a player sees it.
- **Warning (8 ticks):** the full-size ground and lip are there in the first frame, claws still closed, **nothing moves**. Then the claws snap open and the streaks start on the first
  pulling tick.
- **Pulling:** short radial streaks (12 to a set, 3 sets, 14 px long, 2 px wide, soft ends, team light tone) are born at the edge and run into the core at **exactly the pull's
  speed, 200 - r px/s**: distance from the centre `r(t) = 200 - 40 e^t`, 1.61 s from edge to core, a new set every 0.54 s. A ship doing nothing lies still against them, as on
  a conveyor. They show the direction and that it is stronger near the middle. Alpha 0.35 at the edge to 0.7 at the core.
- **Your own side's well:** no lip, streaks at half alpha, ground at 0.2. The radius still shows by where the darkening and streaks begin.
- **End:** streaks and lip go on the last pulling tick, core and ground fade in 0.15 s. No blast: it does no damage.
- **Drawing:** ground and lip are one 256 x 256 picture per team in the match; the streaks may be one path per set (made of plain line calls, no allocation) or
  sprites, at most 6 `drawImage` a well.

### 7. On the ships
- **Armor:** four thick curved **steel plates**, r 12.5-15.5 world px, one per quadrant, centred on up, right, down and left, with clear gaps on the diagonals (the red
  hull's points show there). White-steel `#c9d0d8`, bevel, two bolts each, shadow. The same on every team. **Opaque metal in four pieces**; the spawn shield
  is a thin, see-through, shimmering whole bubble. With both, the bubble is drawn on top. Four-fold symmetry stays: no aim cue.
  - It looks the same at 50 and at 1: how much is left is never shown on the ship. When it ends, used up or timed out alike, the plates spring off 8 px and are gone in 0.25 s.
- **Disabled:** every light the ship owns goes out: seams, red core, the iris's glow and the glass glint. The green iris drops to about 25% brightness (its
  green and fibres still just visible) behind a dull lens; the red core is a dead dark-red glass diamond; idle motion stops. The enamel keeps its colour, so the
  team still reads. No crackle, sparks, icon or timer. The thruster glow stays: it can still fly.
  - It must differ from the pen look (lights at half) and from critical damage (flickering, scorch, soot): dark, clean and still. With damage too, scorch and soot show; the lights stay off.
- **Speed, health, a timed weapon in hand:** nothing on the ship.

### 8. HUD (inside the 264 x 84 tile box; game-dev, step 4)
- 3 x 2 tiles of 84 x 39, 6 px gaps, fixed places: Bouncy, Missile, Grenade above; **EMP, Gas, Gravity** below. The same stone tile, iron rim and brass lit frame as today.
- In a tile: icon 26 x 26 at the left (x 6, centred), the key `Q` 10 px in the top left corner as today. To its right a 44 px column: the **name**, 11 px / 600, always
  visible, one line, never cut; under it 11 px tabular: charges `2/2` in brass at the left, seconds left `24s` in bone at the right (timed weapons only). The refill bar: 2 px
  along the bottom edge inside the rim.
- A timed weapon you don't have: an empty recessed slot (`--hud-recess`), no icon, no name, no lock. While you are disabled all tiles that hold a weapon use the existing
  greyed `:disabled` look and the hint row says why.
- Three new icons, 64 x 64 at 2x, from the same objects as the pick-ups (fork, bottle, clawed ball), 26 px readable. Speed, armor and health need none: they are text in
  the hull bar and hint row, as planned.
- **Minimap:** a pad is a hollow neutral **diamond**, 7 px, 1 px line `#bff3ff` (stands are hollow squares in team colours); a waiting power-up fills it with a 3 px dot. Clouds, wells
  and the kind of power-up are not on it.

### 9. Sounds (real recordings, low and full; no loops)
Files start with `sk2_` (an existing test wants it). Cut them with `arcade-frontend/tools/sfx/`, -20 LUFS, mono 96 kbps, soft edges. New ones pass the measured bar in
[sounds-game-start.md](sounds-game-start.md): body, centroid at most 1 kHz, at most 10% above 3 kHz, no tonal peak.

| Event | File | Recording and licence | Vol own / others |
|---|---|---|---|
| Picked up (all six) | `sk2_power` | a byte copy of `neb_buy`: a part drops into its mount and a latch locks it. Epidemic (steel door 759e43d9, metal latch bafe7c08): so `private-sfx`, never git | 0.35 / 0.16 |
| EMP fired | `sk2_emp` | new cut, 0.4-0.5 s: an arc being struck, from craigsmith "G32-12-Arc Welding" (Freesound 438496, CC0) at about 0.6 speed, over BigSoundBank #1340 fire catching (CC0) for weight | 0.25 / 0.13 |
| EMP burst | `sk2_emp_hit` | new cut, 0.8-1.0 s: the same arc welding at about 0.55, sputtering out, over BigSoundBank #1023 blast (CC0) low under it. **Own** = you were hit or you fired it | 0.4 / 0.2 |
| Gas or gravity thrown | `sk2_toss` | as the grenade (in the game) | 0.25 / 0.13 |
| Gas released | `sk2_gas` | new cut, 1.2-1.4 s: BigSoundBank #0930 blowtorch (CC0) at about 0.6, low-passed near 2 kHz, a full rush of air that dies away | 0.32 / 0.25 |
| Gravity well | `sk2_well` | new cut, 3.3 s, one file for warning and pull: #0930 at about 0.45 swells for 0.27 s, then a deep rumble (#1023 slowed to about 0.5) sinks over 3 s | 0.4 / 0.3 |

- The arc is the harsh one: roll it off above 2.5 kHz and listen for a buzz or whine (its mains hum turned down, as for `neb_weld`). If it still sizzles thinly, use more of the
  low layer, not another source.
- The well's sound plays once at the landing and is cut if the match ends. Others' gas and wells are nearly as loud as yours because you must react to them.
- **Silent, on purpose:** a power-up appearing, selecting a timed weapon, anything running out, the armor ending, each gas hit (the existing hull warning still plays below 25%).
- Not to be used: `sk2_taken` / `sk2_return` (they mean flags), `ff_hiss` (a cat), `ice_pickup` / `ice_boost` (tuned notes), any gong, gasp or zap1.

### Budgets
- New FX layers at most 0.45 Mpx (6 power-ups, 4 + 4 canister frames, 2 EMP frames, arc, wisps, well ground x 4 teams, 3 icons, core): today's use is about 0.1 of the atlas's 1.05 Mpx.
  It stays within 1024 x 1024. Armor and the dark looks go in the ship atlas, which stays within 2048 x 2048. Build them only when the option is on, in the worker.
- New offscreen memory at most 8 MB with the 3.3 MB cloud pool, counted in `perf.offscreenMB` (96 MB total, 64 MB under 4 GB).
- All power-up drawing at most 1.5 ms at 4x throttle and 60 `drawImage`. Particles from the existing pool of 300. No per-frame gradient, filter or tint.
- New sound files at most 150 KB (limit 400 KB). No textures or models are downloaded: all art is generated, only sounds need credits.

### Menagerie and review
One new entry **"Skimmer power-ups"** (2D view, at game zoom and 3x, half deck, half window): both pads (deck, post), the six power-ups, both canisters, the EMP shot and burst, a gas cloud
cut by a wall and a one-way wall, a well over a wall, each as an enemy's and as your own side's. Both ship entries get the buttons `armor` and `disabled`. The new entry carries
`review:` with short plain bullets, each new sound its flag on `/sounds`, as is current practice. **The flags never hold up shipping.**

**Images for the art-director** (artist, from the real game camera): 1280x720 and 1920x1080, over deck and over a window: all six power-ups on pads and on Spoke's post; both ships
plain / armor / spawn shield / both / disabled / critical side by side; enemy and own cloud and well with a ship of each team inside. Motion strips: hover, both canisters beside a
grenade, EMP burst, cloud start to end, well warning to end, plates springing off. One greyscale sheet of all of it.

### Done means (each PASS/FAIL)
- PU1. Quality bar met; nothing is a flat circle, a plain line, an emoji or a placeholder.
- PU2. At 1280 in greyscale the six power-ups are told apart by outline, and none looks like a flag, ship, switch or teleporter.
- PU3. The pad is a steel cradle, 30 px, square; it covers no window on Relay Station. On Spoke it clearly sits on a solid post.
- PU4. In flight, EMP shot vs missile and gas vs gravity vs explosive grenade are told apart without colour; only the grenade has the amber trail.
- PU5. The EMP arcs end at 64 px and at walls, both sides of a one-way wall; no fire or smoke.
- PU6. The gas ends within 3 px of 80 and of the wall cut, is full size in its first frame, and nothing leaks past a wall while it moves.
- PU7. The well ends at 160, lies over walls, stands still in its warning, and its streaks run at the pull's speed: an idle ship doesn't slide against them.
- PU8. Hurts you / your own side's is clear for clouds and wells in greyscale. A ship, a flag, a shot and the rails stay readable inside both, on deck and window.
- PU9. Armor and spawn shield are never confused, alone or together. A disabled ship is dark at a glance at 1280 for both designs, its team still reads, and it isn't taken for the pen or critical look.
- PU10. No ring, halo, particle, label or number beyond this section; nothing for speed or health.
- PU11. The tile box is 264 x 84 with the option on and off; all six names, charges and seconds fit uncut at 1280; empty slots are bare; nothing new over the play view.
- PU12. Each sound fits its event, is low and full, passes the measured bar, and has its credit, catalogue entry and review flag.
- PU13. Budgets hold (atlases, 8 MB, 1.5 ms, 60 draws, 150 KB); with the option off nothing here is built, loaded into an atlas or drawn.

**What stays temporary:** nothing.

### Review 1 (art-director 2026-12-29): FAIL, one pass. Where this differs from the sections above, this wins
1. **Enemy's well (6): the lip goes.** At game size it is a drawn coloured circle. The edge is the ground itself plus a torn fringe:
   - Ground: alpha 0.16 at the rim, not 0 (it steps from 0 to 0.16 between r 160 and 156), rising to 0.45 at the core.
   - Fringe, baked in the team's ground picture: about 56 radial scratches, outer ends on exactly 160, each 8 to 26 px long inward, 1.5 to 2.5 px wide,
     unevenly spaced, team body tone, alpha 0.6 at the outer end to 0 inward. No tangential line and no glow band joins them.
   - It is there from the first frame, still, and goes on the last pulling tick, as the lip did.
2. **Your own side's well (6):** same ground shape at two thirds strength (rim 0.11, core 0.3), streaks at 0.7 of the enemy's alpha (not 0.5), still no fringe.
3. **Disabled red, blue, yellow (7):** the enamel drops to 50% brightness with its hue kept, and the hull's bright edge glints and white levers to 40%. Core and seams stay as built. The eye stays as built.
4. **Enemy's gas lip (5):** an even bright rim makes the cloud a glass disc. Vary it along the edge with the vapour's own noise: 2 to 10 px thick, alpha 0.25 to 0.9; the
   outline itself may come in by up to 3 px. The true size stays.
5. **Images:** `strip-throws` shows the EMP shot beside a seeker missile (today it is cut off at the bottom); `zones-grey` shows enemy and own side by side for gas and well; one ship sheet at 1x (42 px hulls), colour and grey.

### Built (plan step 3, artist 2026-12-29): what step 4 calls
Files: `skimmerArt/power.ts` (pixels, maths; pure), `skimmerArt/powerDraw.ts` (canvas), both byte-copied to `matchmaker-frontend/src/skimmer/art/`.
- **Load, only when `static.pw` exists:** `buildPowerArtAsync(teams)` -> `PowerArt {atlas, zones}`; count it with `canvasBytes` (3.8 MB atlas + 3.3 MB cloud pool + 0.4 MB lip canvas);
  `setShipExtras(fx, plat, power.atlas)`; `pads: st.pw.spots` in the `bakeArena` map; `loadClips(SKIMMER_POWER_CLIPS)` (`audio.ts`; add the five to `SFX` / `SFX_VOL`, volumes in 9;
  stop `sk2_well` when the match ends). A new match: `zones.clear()`.
- **Each newest view:** `zones.clouds(g.gz, mine, sight, now)` and `zones.wells(g.gw, mine, now)`: rows as sent, `mine(side)` false for a watcher, `now` in seconds and the same clock as the
  draws, `sight = (a, b, c, d) => (grid.trace(a, b, c, d, hit, false) ? hit.t : 1)`. A cloud is cut and baked once, when its id is new.
- **Each frame,** in the order above: `zones.drawClouds(g, now, cam)`, `zones.drawWells(g, now, cam)`, flags, `drawPowerUp(g, pw, fx, POWER_IDS[id], x, y, t, cam)`, ships, `drawEmpShot(g, pw, fx, side, x, y,
  angle, t, cam)`, `drawCanister(g, pw, fx, kind, side, x0, y0, landX, landY, u, t, cam)`, `drawEmpBurst(g, pw, fx, side, x, y, age, reach, cam)` with `reach = empReach(x, y, sight)` kept from the `emph` event.
- **Ships:** `ShipState.armor` (`ar`), `.disabled` (`ds`), `.armorOff` = s since `ar` went away on a living ship (plates spring off; leave unset on death).
- **HUD icons:** `powerIconCanvas(pw, "emp" | "gas" | "gravity")`, 64 x 64.
- **Different from the brief:** its own third atlas (1016 x 932) instead of room in the FX and ship atlases, so with the option off those stay byte for byte the same; the well's ground is 208 x 208 (not 256) to
  hold 0.45 Mpx; a well is 2 `drawImage` + its streaks as line calls. Measured (Chrome, 4x CPU throttle, worst frame of PW26): 41 `drawImage`, 0.3 ms mean, 1.0 ms p95, cloud bake: see the review 1 pass.
- **Review 1 pass (same calls, nothing changes for step 4):** all five fixes built. The gas outline comes in by 0 to 3 px (`outlineIn`), its lip is a soft gradient torn by the vapour; cuts at
  walls are untouched. Your own well uses a 132 x 132 ground. Measured at 4x throttle: 41 `drawImage`, 0.29 ms mean, 1.1 ms p95; 400 cloud bakes: 0.8 ms p95, 1.0 ms p99, 1.1 ms worst.
- **Sounds:** chosen from measurements, spectrograms and the sources' descriptions; nobody has listened. All flagged for review.
- **Review images:** `node tools/skimmer-power-review/run.mjs` from `arcade-frontend` (into its gitignored `.out/`).

## Built (step 9, artist 2026-12-13): API for the game-dev

All original, generated in code (no downloaded assets, no credits needed). Pure pixel generators in
`arcade-frontend/src/games/skimmerArt/` (`px`, `ships`, `fx`, `platform`, `galaxy`; tested in `skimmerArt.test.ts`),
canvas side in `atlas.ts`. Byte copy in `matchmaker-frontend/src/skimmer/art/` (checked by `test_shared_art.sh`).
- **Ships (live):** `skimmerShipArt.ts` plugs `atlas.drawShip` into the `skimmerShip.ts` seam (`installShipArt()` at game
  start). No aim cue anywhere. The seam has no move direction or hit info yet: add optional `vx, vy` (thruster), `hitAge,
  hitDir, hitTeam` (sparks) and `fire, aim` (muzzle flash on the rim at the shot moment only) to `ShipState` and map
  them in `poseOf()`; `drawShipDeath(g, ships, fx, team, x, y, u, cam)` for the 0.6 s death (4 quadrants fly apart).
- **Load (fix round 1):** use the async builders: `buildShipAtlasAsync(teams)`, `buildFxAtlasAsync(teams)`,
  `buildPlatformArtAsync()`, `buildGalaxyLayersAsync(g)`. They generate in a Web Worker (`worker.ts` runs `jobs.ts`),
  so the main thread only does `putImageData` (`atlas.mainMs`, a few ms). Worker time: ships ~470 ms for 4 teams, fx ~45,
  platform ~290, galaxy ~430. `skimmerShipArt.ts` draws the interim ship until the atlas arrives. Sync versions remain
  (tests, fallback when there is no Worker).
- **Shots (per frame, drawImage only):** `drawLaser(g, fx, team, x, y, ang, flown, cam)` (40 px streak, owner rule 17),
  `drawBounceBolt(g, fx, team, path, n, flown, cam)` (the same bolt folded around the bounce points of the ricochet path:
  `path` = x,y pairs, `n` points), `drawBounceFlash`, `drawMissile` (body 1.3x) + `drawPuff` (one puff every
  `PUFF.every` s, life `PUFF.life`), `drawGrenade` (lob u 0..1), `drawExplosion(g, fx, x, y, radius, u, seed, cam,
  reach?)`: pass `reach = shrapnelReach(x, y, radius, solid)` (24 directions, stops at walls) for grenades so shrapnel
  streaks radiate and stop at walls; without it a ring + debris (missile). `drawBurst` (teleport / pickup / capture).
  No mine art (rule 21).
- **Fix round 2 (for the game-dev):** other ships' hull level 0-4 (4 = full): `pose.hp = hpFromHullLevel(level)`
  (3 scuffed, 2 damaged: bronze scorch, a dark seam, a spark a second, a soot wisp; 1-0 critical: heavy scorch and
  embers, a cracked lens on the eye, flickering lights, thick soot trailing the ship, three sparks a second). Hits:
  `HIT_FLASH` (0.06 s white hull) plus a flare and a big spark spray, from `hitAge/hitDir/hitTeam`. Game particles:
  replace the flat squares with `drawParticle(g, fx, sparkKey(team) | "spark.fire", x, y, vx, vy, age / life, cam)`.
  Missiles fly straight at 800 px/s (rule 15) and end in `drawExplosion(..., 24, ...)` at the wall face. Walls are one
  continuous shape (diagonal bits 16/32/64/128 in the wall mask fill thick walls; no per-tile hubs); window and edge
  shading is owned per tile (no bars or teeth).
- **Platform:** `bakeArena(chunkCtx, worldRect, {grid, tile, stands, neutral, capture_r}, plat)` replaces `drawTiles` in
  `buildChunks` (chunk transform world -> chunk px). Per frame: `drawArenaLive(g, plat, indexArena(map), tile, t, view
  rect, cam)` (belts scroll at exactly `PHYS.carry`, vortices, switch lights), `drawStand`, `drawToken` (carried flag).
  Chunk bake scale: `chunkScaleFor(arenaW, arenaH, otherBytes)` picks 3 / 2.5 / 2 / 1.5 / 1 to fit 64 MB (v2 arena
  1536x960 at 3x = 53 MB, fits if other canvases stay under ~11 MB). Pens are bevelled grates with a team frame and
  under-glow; capture rings bake under walls; window holes have no dark stubs.
- **Cursor:** `crosshairCursors(fx)` gives CSS cursors (`neutral` / `enemy`) if the game wants the art version.
- `Cam = {k, ox, oy}`: screen = k * world + o; every draw leaves the context at that transform, alpha 1.

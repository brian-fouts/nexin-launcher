# Bling My Grunt

Free-for-all base wars with visible upgrades (genre: "Pimp My Peon"). Code:
`arcade-backend/arcade/games/bling.py`, `arcade-frontend/src/games/bling.ts`.

## What makes it fun

- **Your army visibly levels up.** Every upgrade shows on every grunt you own, live: longer and shinier swords,
  helmets (with a plume at level 4), shields, boots, growing wings and a gold chain. Watching your scrappy blob turn
  into a winged, gold-chained horde is the whole point.
- **Kills pay for bling, and bling pays the killer.** A grunt is worth more gold the more blinged its owner is, so
  the rich player is everyone's piñata. That keeps the game from snowballing.
- **Simple orders, big decisions.** You only set a rally point. Who to attack, when to defend, when to go for the
  Bouncer (a big neutral in the middle worth 300 gold) is the game.
- **Free-for-all politics.** Two neighbors fighting each other is your chance to hit the weakened one.

## Rules (v1 defaults)

- 1-8 humans + bots (default 3), bases on a ring around a central arena. Late arrivals watch (bases are placed at
  the start). Eliminated players keep watching.
- The Garage spawns a grunt every 4 s up to 8 grunts. Grunts fight anything hostile within 150 u on the way to
  your rally point. The Garage has 2500 HP and a turret.
- Shop (5 levels each, cost x1.6 per level): Sword +5 dmg, Helmet +20 HP, Shield −8% damage, Boots +10 speed,
  Wings +12% attack speed, Gold Chain +30% bounty and +5% crits, Garage: +3 max grunts, Garage: −0.5 s per grunt.
- Win: last Garage standing; at the time limit (setting, default 20 min) most kills wins.


## Rebuild to the owner's spec (2026-12-07)

Owner: "attached art style for bling my grunt (pimp my peon). you will need to implement fog of war, and the grid
layout"; "grunt upgrades include: attack speed, move speed, armor, health, health regen rate, number of units, attack
damage, splash damage. there are also buildings that can be placed, such as barracades to keep enemies out of your base,
and towers to defend enemies that are attacking your base"; "each grunt upgrade must be visually shown as a modification
to the base character. every upgrade should have, lets say 20 levels. you get gold for upgrades as a distribution over
time (passive) and you get gold from killing other grunts and buildings". References: ~/nexin-art-refs/bling-my-grunt.

- Map 2400 x 2400: a 3 x 3 grid of 600-unit walled plots, 150-unit grass corridors, a 170-unit gate in the middle of
  every plot wall. 8 bases round the edge; the Bouncer (a giant troll) holds the middle plot. Positions are continuous;
  grunts route through the gates over a precomputed waypoint graph (bling.py NODES / NEXT).
- Eight tracks, 20 levels each, cost = base x 1.17^level: damage +3, attack speed +6%, splash (radius 8/level + 16,
  25% + 2%/level of the hit), armour +1 (Warcraft-style reduction), health +25, regen +0.6/s, move speed +4, grunts +1
  (6 to start).
- The look (arcade-frontend blingLook.ts / blingDress.ts): the Menagerie's Warrok; damage grows the axe and changes its
  metal (iron/bronze/steel/gold every 5 levels), splash makes it burn, attack speed swings faster and adds a second axe
  at 10, armour adds shoulder plates and a helmet at 10, health makes him bigger, regen a green glow, move speed boots.
- Gold: 4/s passive while your Garage stands; grunt kill = 10 + the victim owner's total levels; barricade 12, tower 45,
  Garage 300, Bouncer 400.
- Buildings, placed anywhere inside your own plot: Barricade (35 g, 700 hp, blocks grunts, who smash it when stuck),
  Tower (120 g, 650 hp, 24 dmg, range 240).
- Fog of war: you see 380 round your Garage, 230 round each grunt, 300 round towers; watchers see everything.

## Shop popover (plan 2026-12-08 step 2, 2026-12-09)

Owner: "no game menu should require scrolling ... this is not how games work". The eight upgrade tracks left the
bottom panel for a stone/iron **shop popover** (arcade-frontend shop.ts + shopLogic.ts, styles in hud.css):
- Opens with **U**, the **Upgrades** tile, or a **click on your Garage**; Esc / U / the X close it. 4 x 2 grid of item
  sprites, never scrolls (shopLayout shrinks cells before it would). **Right-click buys**; 1-8 still buy directly.
- Hover = tooltip strip under the grid: level n/20, cost (or MAX), and the next level in words
  ("21 damage → 24 damage"). The words come from the server (`static().tracks[slot].levels`, bling.py
  `track_text`), so they can't drift from the real stats.
- Bottom panel is now Upgrades, Tower, Barricade, Rally point, Stop: one row at 1280 px (before: 12 tiles, Stop
  wrapped onto a second row of its own, ~90 px of play area lost).
- Sprites: one atlas per game at `arcade-frontend/public/sprites/<game>/shop.json` (`{image, width, height,
  frames: {slot: {x, y, w, h}}}`, image relative to the json, <= 1024 x 1024, tech D1). Until the artist commits
  it, placeholder icons are drawn once into a 2D-canvas atlas of the same shape; dropping the files in needs no code
  change (vitest checks a committed atlas has every item, fits the cap, and its image exists).
- Server (tech X2): buys check the slot whitelist (exact string in TRACKS), price (`cost()`), gold and the level cap;
  the client only sends the slot. Every arcade WebSocket is capped (tech X1, arcade/ratelimit.py): 30 msg/s,
  burst 60, 4 KB per message; excess is dropped, sustained flooding closes with 4008. Escape games' held-mouse
  steering now streams at most 25/s (it was every frame) to stay under the cap.

## Queued orders + spatial grid (plan 2026-12-08 step 3, 2026-12-09)

Owner: "every game where you control a character, you must be able to queue commands". Selected grunts' orders use
route.py like the escape games, Bounty and Chonk:
- **Right-click** sends the selected grunts there and **replaces** their queue; **shift+right-click** adds a waypoint
  to the end. The last waypoint is where they stay. Each grunt aims at its own spot of a little spiral round every
  waypoint (no clump). S still stops (a one-point queue on its own spot); G still sends them back to the rally point.
- **Aggro** (AGGRO 260) still pulls a queued grunt into a fight; its queue is untouched. It **resumes the queue from
  its current head** when the target dies, or when the target is more than 1.5 x AGGRO away (LEASH; between AGGRO
  and the leash it keeps chasing).
- The queued path is drawn on the ground (dashed line through the waypoints) for the selected grunts. Only the owner
  gets it: `me.paths` = `[[ids], [[x, y], ...]]`, grunts with the same queue share one entry, at most 64 points each
  (route.view) and 640 in all.
- Server cost (tech S1/S2): units and buildings go into a uniform grid (cell = AGGRO) once a tick; `_find`, towers,
  splash and the Bouncer query 3 x 3 cells; the crowd push and wall push use their own small grids; a grunt
  retargets and re-plans its way round walls at most every 0.25 s (5 ticks, staggered by id); seg_clear is an exact
  segment-vs-rect slab test with a bounding-box skip (it sampled every 10 units before). An 8 x 26-grunt brawl went
  from ~260 ms a tick to ~1.2 ms on the Mac (pytest asserts <= 20 ms mean, 2x slack over the 10 ms target).
  Snapshot at 208 visible grunts, uuid player ids and the worst-case paths: ~27 KB (pytest asserts <= 30 KB).
- Follow-ups from the steps 1-2 checks: the Follow camera finds its point in one pass with no arrays
  (blingInput.followPoint); the Garage's click area matches the drawn fortress (blingInput.GARAGE_HIT, a box in units of the sprite size, from the verifier's screen measurements;
  it was a 62-unit circle, so a near miss moved the rally point); the one-time afford tip sits just above the bottom
  panel's measured height (hud.ts sets `--hud-panel-h`, every game; Castle's two-row panel is no longer covered) and
  above the shop when it is open (`--hud-tip-lift`); tile names wrap onto two lines instead of "Orc War Ca…"
  (commandBarLogic.nameLines checks every Castle/Bling label fits at a wide font).

## Performance record (plan 2026-12-08, step 1 verifier, 2026-12-09)

Local harness (arcade-backend + fake matchmaker, vite dev, private art served), Chrome 158 headless on the Mac
(Apple M2, ANGLE Metal), 1280x720, CPU throttled 4x, 3 bots, 20 of my grunts selected (F re-pressed each second),
~10 s per run. FPS from fpsMeter.ts; draw calls/triangles counted per frame by wrapping the WebGL draw calls
(equivalent of renderer.info summed over every renderer on the page).

| Run | FPS (avg / badge) | Draw calls/frame | Triangles/frame | UI/DOM per frame (HUD JS + layout + style) |
|---|---|---|---|---|
| Base + fights in view | 59.2 / 58-60 | 220 | 156k | 0.18 + 0.08 + 0.02 = 0.28 ms |
| 20 selected held, camera on my base | 59.9 / 59-60 | 81 | 70k | 0.07 + 0.03 + 0.01 = 0.11 ms |

UI/DOM budget (tech 1.1): <= 2 ms: met. In a software-GL container (SwiftShader) the same scene ran 5 FPS (GPU-bound
in software), UI/DOM 1.7 ms: not representative of a real browser.

### Step 2 (shop popover open), verifier 2026-12-09

Same setup (Chrome 158 headless, Apple M2 ANGLE Metal, 1280x720, 4x CPU throttle, 3 bots), Upgrades shop open with an
item hovered (tooltip showing), 15-20 grunts selected, 10.3 s: **59.8 FPS** (badge 60 throughout), **129 draw
calls/frame, 98k triangles/frame**, UI/DOM per frame = HUD + shop JS 0.19 ms + layout 0.09 ms + style 0.02 ms =
**0.30 ms** (budget 2 ms). Shop atlas: one 640x320 PNG (tech D1: <= 1024²).

### Step 3 (queued orders), verifier 2026-12-09

Same setup (Chrome 158 headless, Apple M2 ANGLE Metal, 1280x720, 4x CPU throttle). All my grunts (20 at the start)
selected, a plain right-click plus 5 shift+right-click waypoints, queued paths drawn while they walk and fight
(selection falls as grunts die: 18 -> 0 over the window), ~10.5 s:

| Run | FPS (avg / badge) | Draw calls/frame | Triangles/frame | UI/DOM per frame (HUD JS + layout + style) | Largest snapshot |
|---|---|---|---|---|---|
| 3 bots | 59.7 / 59-60 | 190 | 140k | 0.19 + 0.08 + 0.02 = 0.29 ms | 4.1 KB |
| 1 bot | 59.8 / 59-60 | 244 | 172k | 0.23 + 0.10 + 0.03 = 0.36 ms | 3.2 KB |

Server tick at 8 players x 26 grunts: test_tick_is_cheap_at_eight_players_of_26_grunts (<= 10 ms target, asserted
<= 20 ms) passes; worst-case snapshot <= 30 KB per client: test_snapshot_is_small_and_paths_go_only_to_the_owner passes.

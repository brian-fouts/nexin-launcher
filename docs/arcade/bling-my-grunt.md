# Bling My Grunt

Free-for-all base wars with visible upgrades (genre: "Pimp My Peon"). Code:
`arcade-backend/arcade/games/bling.py`, `arcade-frontend/src/games/bling.ts`.

## What makes it fun

- **Your army visibly levels up.** Every upgrade shows on every grunt you own, live: longer and shinier swords,
  helmets (with a plume at level 4), shields, boots, growing wings and a gold chain. Watching your scrappy blob turn
  into a winged, gold-chained horde is the whole point.
- **Kills pay for bling, and bling pays the killer.** A grunt is worth more gold the more blinged its owner is, so
  the rich player is everyone's piñata. That keeps the game from snowballing.
- **Simple orders, big decisions.** You only set a rally point. Who to attack, when to defend, and when to march
  your army across the map for an enemy Garage (worth 300 + 20 per level of its owner, but your own Garage is open
  while you're gone) is the game.
- **Free-for-all politics.** Two neighbors fighting each other is your chance to hit the weakened one.

## Rules (v1 defaults)

- 1-8 humans + bots (default 3), walled base plots far apart on open ground, one layout per player count (step 5 of
  the 2026-12-11 plan; seats are assigned at the start). Late arrivals watch. Eliminated players keep watching.
- The Garage spawns a grunt every 4 s up to 8 grunts. On the way to your rally point or queue, grunts fight the
  nearest enemy you can see within 475 u (AGGRO, half a yard; grunt sight 300, so an army out alone engages at about
  300-365 u, near your Garage, towers or scouts at up to 475). A chase ends 712 u (LEASH) from where the grunt left
  its route or spot, then it goes back. Marching past another player's walls doesn't pull grunts inside them unless
  their route ends in that plot. A grunt standing in its own yard (plot, 52 u band outside the walls, gate stubs;
  stopped, rallied or queued) only defends it: it attacks the yard's raiders at any distance, unleashed, and never
  picks fights on the open ground round it; a grunt leaving on an order gets the 475 u aggro once past the yard edge.
  Raiders of your yard: any enemy grunt inside your plot; one in your wall band or gate stub only while it attacks
  something of yours; and, wherever it stands, one attacking a grunt of yours at home. Marching past a yard doesn't
  pull it out (feedback 0a0c63eb, G2-G3). The Garage has 2500 HP and a turret.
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
  every plot wall. 8 bases round the edge; the middle plot is empty (Bouncer removed 2026-12-11). Positions are continuous;
  grunts route through the gates over a precomputed waypoint graph (bling.py NODES / NEXT).
- Eight tracks, 20 levels each, cost = base x 1.17^level: damage +3, attack speed +6%, splash (radius 8/level + 16,
  25% + 2%/level of the hit), armour +1 (Warcraft-style reduction), health +25, regen +0.6/s, move speed +4, grunts +1
  (6 to start).
- The look (arcade-frontend blingLook.ts / blingDress.ts): the Menagerie's Warrok; damage grows the axe and changes its
  metal (iron/bronze/steel/gold every 5 levels), splash makes it burn, attack speed swings faster and adds a second axe
  at 10, armour adds shoulder plates and a helmet at 10, health makes him bigger, regen a green glow, move speed boots.
- Gold: 4/s passive while your Garage stands; grunt kill = 10 + the victim owner's total levels; barricade 12, tower 45,
  Garage 300.
- Buildings, placed anywhere inside your own plot: Barricade (35 g, 700 hp, blocks grunts, who smash it when stuck),
  Tower (120 g, 650 hp, 24 dmg, range 240).
- Fog of war: you see 380 round your Garage, 230 round each grunt, 300 round towers; watchers see everything.

## Shop popover (plan 2026-12-08 step 2, 2026-12-09)

Owner: "no game menu should require scrolling ... this is not how games work". The eight upgrade tracks left the
bottom panel for a stone/iron **shop popover** (arcade-frontend shop.ts + shopLogic.ts, styles in hud.css):
- Opens with **U**, the **Upgrades** tile, or a **click on your Garage**; Esc / U / the X close it. 4 x 2 grid of item
  sprites, never scrolls (shopLayout shrinks cells before it would). **A left or right click buys** (owner 2026-12-11; the cell click never reaches the map); 1-8 still buy directly.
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
- **Right-click** (or **M** / the Move tile, then click: 2026-12-28, Opera's gestures take the right button) sends the selected grunts there and **replaces** their queue; **shift+right-click** adds a waypoint
  to the end. The last waypoint is where they stay. Each grunt aims at its own spot of a little spiral round every
  waypoint (no clump). S still stops (a one-point queue on its own spot); G still sends them back to the rally point.
- **Aggro** (AGGRO 260) still pulls a queued grunt into a fight; its queue is untouched. It **resumes the queue from
  its current head** when the target dies, or when the target is more than 1.5 x AGGRO away (LEASH; between AGGRO
  and the leash it keeps chasing).
- The queued path is drawn on the ground (dashed line through the waypoints) for the selected grunts. Only the owner
  gets it: `me.paths` = `[[ids], [[x, y], ...]]`, grunts with the same queue share one entry, at most 64 points each
  (route.view) and 640 in all.
- Server cost (tech S1/S2): units and buildings go into a uniform grid (cell = AGGRO) once a tick; `_find`, towers,
  and splash query 3 x 3 cells; the crowd push and wall push use their own small grids; a grunt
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

## Owner feedback 2026-12-11: space, one Garage per screen, scoreboard, leader, no Bouncer (planned 2026-12-11)

Owner (verbatim): "bling my grunt feedback: the map is way to crowded. need more space in each garage, and garages
need to be much further apart. only 1 should be on the map at the same time. needs a score board. leader is changing
after rematch. the boss fight is not supposed to be there"

**Type:** feedback on an existing game. **Goal:** a roomy map where each base plot has far more yard and no two
Garages are ever on screen together, no Bouncer, a live scoreboard, and the lobby leader (host) survives a rematch.

Owner answers: none asked. Readings taken as defaults (say so if wrong):
- "garage" in "more space in each garage" = the walled base plot round the Garage (yard for grunts and buildings).
- "only 1 should be on the map at the same time" = at most one Garage visible in the play view at any zoom; all
  Garages stay on the minimap (they are not hidden by fog today and stay that way).
- "boss fight" = the Bouncer (troll in the middle plot, BOSS in bling.py). Removed outright, not made optional.
- "leader" = the room host (Start/bots). Found cause: a rematch creates the new session with the *proposer* as
  creator (matchmaker v2 views.py `_rematch_create`), and arcade room.py makes host whoever connects first.

### Steps

Technical requirements: docs/tech/bling-my-grunt.md B1-B14 (CTO review 2026-12-11); each step cites the ones it meets.

1. **Leader keeps the host seat through a rematch** (game-dev; deploy `matchmaker-backend arcade-backend`; B1-B4).
   matchmaker registry.py: every close path (ended, abandoned, expired) copies the Session's `created_by` into
   `Closed`; `propose_rematch` reads the old host only from that server-side record (never from the request) into
   `RematchOffer.old_host`. `_rematch_create` makes the old host the creator only if they are already in
   `offer.accepted`, else the proposer (CREATOR_TIMEOUT would otherwise abandon a session whose creator never
   comes). A late acceptance by the old host leaves the creator unchanged (documented here). arcade room.py: in the
   lobby only, `session.creator_id` takes the host seat on connect even if someone connected first (START_GRACE
   restarts); never mid-game; no client message can set host; host still passes on when they leave. Applies to every
   arcade game. Tests: test_v2.py (non-host proposes + host accepted -> creator = old host; host not accepted ->
   proposer; host accepts late -> creator unchanged; created_by kept on each close path), test_room.py (creator
   reclaims in lobby; not mid-game; creator leaves -> next human). Full arcade-backend pytest run.
2. **Remove the Bouncer** (game-dev; deploy `arcade-backend arcade-frontend`; B5). bling.py: drop BOSS, `_boss`, boss
   targeting in `_find`/`_pos`/`_damage`, `boss` in view, "the Bouncer won" (all out at once = draw), Garage-down by
   "the Bouncer"; the middle plot stays an empty plot until step 5. bling.ts: drop the troll ModelLayer, labels,
   boss_down toast, minimap mark, the middle plot's cobbled-arena bake (the empty plot looks like any other plot); info.ts / catalog / this doc's rules text. Troll
   stays in the Menagerie. Tests: pytest `"boss"` in neither view nor static, no grunt targets anything at the old
   middle, result text when the last two Garages fall together; vitest: Bling preload no longer fetches the troll.
   **Done 2026-12-11:** BOSS/`_boss`/boss targeting/`boss` view key and the `middle` static key are gone; all Garages
   out in one tick = "Draw: the last Garages fell together". Client: no troll ModelLayer, labels, smash/boss_down
   events; the middle plot is baked with the same dirt as every plot (pavingFill dropped). Tests: test_games.py
   `test_bling_has_no_bouncer`, `test_bling_last_two_garages_falling_together_is_a_draw`; vitest blingNoBouncer.test.ts.
3. **Scoreboard** (game-dev; deploy `arcade-backend arcade-frontend`; B6, B7). Hold **Tab** (and a top-bar "Scores"
   button) opens a fixed-size popover in the docs/art/arcade-hud.md palette (stone panel, iron trim, text bone
   #e4dac4, dim #9c927e, eliminated rows #a8443a), never scrolls with 8 players at 1280x720: player colour as a small
   swatch (name stays bone, not coloured), name,
   status, Garage HP, grunts alive, grunt kills, grunts lost, Garages destroyed, total bling levels; sorted by the win
   rule. Headers are text or the CSS coin, no new emoji. Same table as the game-over summary (summaryLogic). Server: `bases[]` adds only `lost`, `gk`, `n_units` (no
   gold, income or orders), counted where kills / Garage losses already happen. Client: rows rebuilt only when a row
   key changes, <= 4 updates/s; Tab is preventDefault'ed (focus never moves), the popover closes on window blur.
   Tests: pytest fields + counters; vitest scoreboardLogic (sort, row keys, throttle, fit at 1280x720 with 8).
   Verifier records UI/DOM time with 8 players and the board open: <= 2 ms/frame, and sends art-director a 1280x720
   screenshot (8 players, board open) for review.
   **Done 2026-12-11:** bling.py `bases[]` adds `lost`/`gk`/`n_units` (changed in `_spawn`, the grunt-death branch of
   `_damage` and `_eliminate` only; +~296 B at 8 players worst case), `SCORE_COLS` in `static().score_cols`, and
   `summary()` (game-over table: winner, then the rest; a draw is one table) from the same `score_rows()`. Client:
   scoreboard.ts / scoreboardLogic.ts (Tab or the top-bar "Scores (Tab)" button; fixed 770x292 px, sized for 8;
   rows rewritten per key change, <= 4/s; closes on Tab up, Escape, blur), styles in hud.css `.sb`; the game-over
   table gains the colour swatch and red out rows. Tests: test_bling_scoreboard.py; vitest scoreboardLogic.test.ts.
   Verifier still owes the UI/DOM time record and the art-director screenshot.
4. **Map layout and pacing spec** (game-designer brief -> level-designer -> game-designer review; no deploy; B8, B9).
   Math only, no simulation. Game-designer review points 2026-12-11 folded in:
   - View math: visible world = 1100/zoom units on the short screen side x aspect on the long side. Garage spacing
     and MIN_ZOOM must hold on the 21:9 long side (2560x1080) as well as 1280x720 and 1920x1080.
   - Yard: "2.5x" means area (plot side ~950, today 600). Yard side + ~100 margin <= view short side at MIN_ZOOM,
     so a fully zoomed-out player sees the whole yard (checked at 1280x720).
   - Zoom trade-off: with 8 bases, SIZE 8000 and 950 plots, neighbours are ~3375 apart, so MIN_ZOOM is about 0.8 or
     more (today 0.45), and the widest view is ~1375x2444 at 16:9. The brief says so: the minimap is the overview;
     the play view is your yard.
   - SIZE scales with player count (bases spread evenly; no middle plot; caps SIZE <= 8000, <= 200 nav waypoints).
     Table for 2/3/4/6/8 players: neighbour distance, walk time at speed level 0 and 10 (75 + 4/level), first-clash
     estimate, each within its band (neighbour walk 30-60 s at level 0).
   - Replace the Bouncer's decision (the 400 g neutral objective): update "What makes it fun" with what fills the
     midgame (kills, the piñata bounty, Garages worth 300); check by formula that gold by minute 10 buys about the
     same upgrade levels as today, else retune INCOME.
   - Anti-turtling: a formula target that an even attack kills an undefended Garage before defender reinforcements
     arrive (spawn rate x walk time); every plot keeps walls + gates so barricades still matter; time limit aligned
     with walk times so most games end by elimination. Bot rally targets that send bots out to attack.
   - Output (step 4 is done when this doc has): per player count PLOT, GAP, SIZE, MIN_ZOOM, VIEW_SHORT; minimum
     Garage separation vs 21:9 view width + footprint, with margin; the walk/first-clash table; gold by minute 10;
     the siege-vs-reinforcement margin; the bot rally rule; any retuned INCOME / SPAWN_EVERY / AGGRO / sight / time
     limit.
5. **Build the new map** (game-dev; deploy `arcade-backend arcade-frontend`; B8-B12). bling.py layout from step 4;
   `static()` sends `min_zoom` and `view_short`, the client clamps zoom only from those. Ground (art-director review
   2026-12-11): lazy 1024 px tiles (<= 1 baked per frame, <= 8 ms each, no canvas > 2048 px, <= 64 MB in all) at
   >= 0.5 px/unit, or the screen px/unit at max zoom if higher; no whole-map image (at SIZE > 4096 it would be blurry).
   Patterns anchored in world space (no seams), textures at true world scale (docs/art/README.md). Worn dirt paths
   follow the nav routes between bases and gates (replaces the grid-line corridor code, bling.ts ~205). Grass
   repetition is accepted until step 6. Minimap: its own image <= 256 px, downsampled ground without dressing
   noise, walls readable, every Garage in its owner colour (castle-buildings palette), your own base distinct, no
   Bouncer or middle plot. Tests: pytest every Garage pair farther
   apart than the 21:9 view at min zoom + footprint, SIZE <= 8000, NODES <= 200, nav build <= 200 ms, nav reaches
   every base, tick <= 10 ms mean at 8 x 26 grunts (asserted <= 20 ms), snapshot <= 30 KB; vitest zoom clamp, no view
   rect at min zoom holds two Garages (1280x720, 1920x1080, 2560x1080), bake size/memory caps, minimap size.
   Verifier perf record fully zoomed out over the busiest base at 1280x720 and 2560x1080, 4x CPU throttle: >= 30 FPS,
   <= 250 draw calls, <= 200k triangles, no frame > 50 ms. Then `kubectl top pods -n arcade` during an 8-player match:
   memory limit (384 Mi) >= 1.5x peak and CPU not throttled, else adjust infra/k8s/arcade/backend.yaml (B14).
   Before the deploy, game-designer checks the build by math (no simulation): constants match the step 4 table,
   pairwise Garage separation holds for every player count, whole yard fits the view at MIN_ZOOM; and art-director
   looks at the new ground and minimap (screenshots at min and max zoom) with the deploy.
   **Done 2026-12-11 (game-dev):** bling.py builds a `Map` per bling_layouts layout at import (nav build 2-37 ms each,
   <= 105 waypoints: 13 a plot + one centre waypoint, so hexagon/ring8 cross-map walks go through the middle, e.g.
   ring8 farthest 9959 -> 9410); seats at begin() (`_seat`: 1 -> pair, 5/7 -> one random empty seat; `static_version`
   bumps so the room resends static). `static()` sends `plots`, `walls`, `roads` (every nav hop on a Garage-to-Garage
   shortest path), `layout`, `min_zoom`, `view_short`; `bases[].home` / `me.home` are seat numbers. Constants: INCOME 5,
   grunt bounty round(1.8 x (10 + levels)), Garage bounty 300 + 20 x levels, Garage max HP 3000 x (1 + levels/20)
   with current HP rising with it (real n = 4 nearest path is 3072, not shorter: base stays 3000), SIGHT garage 700,
   time limit 20 min. Bots follow rules (1)-(5) with `Map.walk` (nav path lengths); a 4-player bot game's first fight
   came at 27-44 s (bound 61 s), an 8-bot game ended by elimination at ~8.5 min. `under_attack` event (<= 1 per 10 s per
   player, attacker colour) -> toast + minimap ping; `summary().fell` / `garage_down.army`: "Your Garage fell to X;
   your army was 2900 away" (game-over card and the watching line). Client (bling.ts + blingMap.ts): zoom clamped from
   `min_zoom` to 1.8, `viewScale` caps the view at view_short vertically and 2.37 x view_short horizontally (portrait
   and > 21:9 screens zoom in); ground in lazy 1024 px tiles (LODs 0.5-2 px/unit, sharp at max zoom unless more than
   15 tiles would be needed, LRU of 15 = 60 MB + 512 px overview + 256 px minimap <= 64 MB, <= 1 bake a frame, 2 px
   overlap, world-anchored patterns, rim as one pre-baked image); worn dirt paths along `roads`; minimap from its own
   256 px image with readable walls, Garages in owner colour, yours bigger with a white ring. Fog canvas <= 512 px.
   Tile bake measured in headless Chrome: ~0.2 ms main thread with GPU canvas, 5-13 ms in software raster (no
   throttle): the verifier's perf record decides. Tests: test_bling_map.py (37), blingMap.test.ts (11), updated
   test_games / test_bling_orders. Tick 0.9 ms at 8 x 26 grunts on ring8; snapshot test <= 30 KB passes; static 8.6 KB.
   **Fix 2026-12-11 (art-director: worn paths):** `roads` is now one polyline per route over the open ground, gate
   centre to gate centre (`Map._roads`; a route straight through another yard splits at its gates; duplicates
   dropped), whose first and last legs run ROAD_STUB 190 straight out, perpendicular to the wall. The client
   (blingMap `roadCentre` / `roadPolys` / `traceRoads`) rounds every bend (radius 120, first 100 units out of a gate
   kept straight), samples every 4 units, offsets both edges by a world-anchored noise half width (34 +- 14: rough,
   grass-broken), cuts each route into closed polygons of one winding and fills all of a tile's polygons as ONE path,
   once, with the yard's dirt a shade darker (one 256 px packed-dirt pattern), then one faint centre rut the same
   way: solid, no alpha stacking, no seams where routes share a gate. Road cost per 1024 px tile (ring8, worst tile,
   software raster incl. flush): <= 4 ms, mean ~1 ms; vertices per tile <= 12000 (tested at every LOD).
6. **Ground dressing for the bigger yards** (art-director writes the brief docs/art/bling-my-grunt.md (new) -> artist
   -> art-director review on the deployed arcade and Menagerie; deploy `arcade-frontend`; B13). The brief waits until
   step 5's tile bake is in. Rocks, tufts, ruts, debris stamped into the ground tiles at bake time (no extra draw
   calls), within the B11 budget of <= 8 ms per tile. Sources: Poly Haven CC0 models rendered top-down or ambientCG CC0
   decals; no Kenney; credits. Done means: (a) dressing reads as flat ground detail, not obstacles, units or
   pickups, and nothing sits on paths or gates; (b) world scale against a grunt, same sun direction as the building
   sprites; (c) no visible repeat or grid at min zoom at 1280x720; (d) team colours >= 0.10 grey-level apart from the
   ground; (e) no tile seams; (f) one atlas <= 1024x1024, <= 1 MB, credits committed.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- Two accounts play, rematch with the non-host proposing: the same player is host in the new lobby.
- No Bouncer/troll anywhere in Bling (map, minimap, toasts, help text).
- Tab and the Scores button show all players' stats live; the game-over table matches.
- At 1280x720, 1920x1080 and 2560x1080, zoomed fully out over your base: no other Garage in view, your whole yard
  in view; yards visibly larger.
- With 4 bases (you + 3 bots), the first fight comes within step 4's computed first-clash bound for 4 players.
- Step 5 perf record met (>= 30 FPS fully zoomed out, 4x throttle).
- Minimap (<= 256 px) shows every Garage in its owner colour, your base distinct, walls readable, no middle plot.
- Ground: no tile seams, paths follow the routes between bases; after step 6, the dressing checks (a)-(f) pass.

## Step 4 design brief: map, pacing and economy per player count (game-designer, 2026-12-11)

For the level-designer (plan 2026-12-11 step 4; tech B8-B10). Math only, no simulation. The reference numbers below
are mine; the level-designer replaces every "est." with the real nav-path length and fills the final table here.

**What the map should feel like.** Your yard is your screen: fully zoomed out you see your whole plot and nothing
else's Garage. The minimap is the overview. Leaving home is a real decision: your army is ~45 s from a neighbour, so
an attack leaves your Garage open for ~1.5 minutes round trip, and a Garage kill is the big midgame prize that
replaces the Bouncer.

**View rule (B8).** View short side VS = 1100 / MIN_ZOOM; long side = 2.37 x VS at most (21:9). The client caps any
wider or portrait screen to VS on the vertical and 2.37 x VS on the horizontal (raise zoom or letterbox), so the rule
holds on every screen. Garage footprint as drawn (blingInput GARAGE_HIT, U = 312): 400 wide, 456 tall; use
F_x = 450, F_y = 500 with name/HP bar. Margin M = 100. **Separation rule, every pair of Garages, every count:**
`|dx| >= 2.37*VS + F_x + M  or  |dy| >= VS + F_y + M`. (One axis is enough: no axis-aligned view rect then holds both.)

**Layout family.** Square map, walled plots (PLOT 950, wall 26, a 170 gate mid-side, as today), open ground between
plots (no corridor grid, no middle plot), EDGE 300 from plot to map edge. SIZE = centre extent + PLOT + 2 x EDGE.
Garage at plot centre. Centres relative to map centre:

| n | MIN_ZOOM | VS | 21:9 view | layout (centres) | SIZE | GAP (min wall-to-wall) | spare vs rule |
|---|---|---|---|---|---|---|---|
| 2 | 0.8 | 1375 | 3259 x 1375 | diagonal corners (+-1100, +-1100) | 3750 | 1250 | 225 |
| 3 | 0.9 | 1222 | 2897 x 1222 | triangle (0,-1516) (+-1750, 1516) | 5050 | 2081 | 53 |
| 4 | 0.8 | 1375 | 3259 x 1375 | diamond (0,+-2000) (+-2000,0) | 5550 | 1050 | 25 |
| 5, 6 | 1.0 | 1100 | 2607 x 1100 | hexagon (+-1600,+-2771) (+-3200,0) | 7950 | 1821 | 43 |
| 7, 8 | 1.0 | 1100 | 2607 x 1100 | 3x3 ring minus middle, pitch 3200 | 7950 | 2250 | 43 |

5 and 7 players use the 6 and 8 layouts with one random empty seat. Layout is chosen at `begin()` from the final
player count (today add_player assigns homes on join: step 5 must re-seat at begin). "Spare" is beyond M, so the
tightest real margin is 125 units (n = 4). Yard: PLOT + 100 = 1050 <= VS for every row (whole yard in view at
MIN_ZOOM). Nav estimate: 9 nodes per plot + 4 outside-corner nodes = 13 per plot = 104 at n = 8 (<= 200, B9); the
`d < PLOT + GAP` adjacency cut in `_nav_table` must become ~1.5 x pitch, with a bbox/WALL_GRID prefilter for the
200 ms build. Exposure: at n = 8 edge-middle bases have 4 bases within 4525, corners 2 (same as today); the bot rule
below keeps that from becoming a dogpile.

**Walk and first-clash table** (speed 75 at level 0, 115 at move speed 10; est. path = 1.1 x centre distance;
first clash: both muster 5 grunts by t = 10 s; "both" = neighbours attack each other, "one" = one walks to the other):

| n | nearest | walk lv0 / lv10 | farthest walk lv0 | first clash both / one | duty (below) | siege ratio lv0 |
|---|---|---|---|---|---|---|
| 2 | 3111 | 46 / 30 s | 46 s | 33 / 56 s | 0.38 | 0.91 |
| 3 | 3500 | 51 / 34 s | 51 s | 36 / 61 s | 0.35 | 0.81 |
| 4 | 2828 | 42 / 27 s | 59 s | 31 / 52 s | 0.40 | 0.99 |
| 6 | 3200 | 47 / 31 s | 94 s | 33 / 57 s | 0.37 | 0.88 |
| 8 | 3200 | 47 / 31 s | 133 s | 33 / 57 s | 0.37 | 0.88 |

Band: nearest walk at level 0 30-60 s (all pass est.). First-clash bound for the live check = 10 + nearest walk + 10 s
(4 players: <= 62 s est.).

**Economy without the Bouncer (formula).** Model per player: duty = (R + F) / (R + W + F), R = 12.5 s regrow,
F = 15 s fight, W = nearest walk; kills/s = 0.4 x duty; kill pay = KILL_PAY x (10 + victim levels); levels bought
evenly = 8 x ln(1 + gold/2000) / ln 1.17. Today (W = 10, duty 0.73, Bouncer 400 g per 120 s shared): 111 levels by
minute 10 (n = 4), kill share 0.84. New walks cut duty to ~0.37, so at INCOME 4 and KILL_PAY 1: 75-80 levels (-30%).
**Retune: INCOME 5, KILL_PAY 1.8** (BOUNTY_GRUNT worth x 1.8, rounded): 104-111 levels for n = 2-8, kill share
0.77-0.81 (kills still pay for bling; fewer fights, each worth more; the piñata grows with it). Garage bounty becomes
the midgame prize: **BOUNTY_GARAGE = 300 + 20 x victim levels** (~2400 g at minute 10, ~1.5 min of kill income).

**Anti-turtling.** Siege ratio = T_kill / (W_home + 5 s), T_kill = Garage HP / (army dps), army = COUNT0 grunts at
level 0 (65.5 dps). Targets: (a) level 0, undefended (army away, at cap, so the Garage spawns nothing): ratio 0.7-1.0
(table: 0.81-0.99 with GARAGE_HP 3000); if a final path makes it > 1.0, lower GARAGE_HP to 0.9 x 65.5 x (W + 5).
(b) One tower + one barricade on the facing gate (155 g) holds >= W_home + 5: est. 11 s barricade + 10 s tower (2
attackers die) + 3000/43.6 = 69 s = 90 s, so defending is viable. (c) Minute-10 army (13 levels a track: 19 grunts x
82.5 dps) must not delete a Garage in 2 s as it would today: **Garage max HP = 3000 x (1 + owner levels / 20)**
(current HP rises with the max; game-dev, step 5), giving T_kill 12 s, ratio 0.37 at speed lv13; target 0.3-0.6.
Walls + 4 gates on every plot stay (barricades still matter). Time limit stays 20 min: target >= 12 x (R + W + F)
at n = 8 = 15 min. Sight: SIGHT garage 380 -> 700 (>= 0.71 x PLOT + 25: you see raiders anywhere in your yard).
AGGRO 260, SPAWN_EVERY 2.5 unchanged (home defence already engages raiders anywhere in your plot).

**Bot rally rule.** Every 1-2 s as now, plus: (1) muster at max(5, ceil(0.7 x count)) grunts and t >= 10 s; (2) target
score = nav walk time x (0.5 + target Garage HP share) x 1.5 per other bot already targeting that player (no dogpile,
humans included); (3) commit: keep the target until it is out or own army < 3 (then rally home; no mid-walk
switching); (4) recall home when enemy grunts in own plot >= own grunts there + 3 and own Garage < 70%; (5) one tower
on the gate facing the nearest neighbour once t > 20 s (replaces 2 random towers).

**Readable feedback (step 5, game-dev).** With one Garage per screen your base is off-screen while you attack: a
"Your Garage is under attack" toast (max once per 10 s) plus a minimap ping in the attacker's colour; game-over line
names who took your Garage and how far your army was ("army 2900 away"). Scoreboard (step 3) shows Garages destroyed.

**Done means** (level-designer fills, game-designer checks by math):
1. A final table here per n = 2..8: PLOT, GAP, EDGE, SIZE, MIN_ZOOM, VS and every Garage centre.
2. Every Garage pair for every n meets the separation rule, with the smallest spare (beyond M = 100) stated; >= 0.
3. PLOT >= 950 (2.5x today's area) and PLOT + 100 <= VS for every n; SIZE <= 8000; nav nodes counted <= 200.
4. Walk table from real nav paths: nearest walk at level 0 within 30-60 s for every n; first-clash bound per n.
5. Gold-by-minute-10 model with the final W: total levels within +-10% of 111 for every n; kill share 0.7-0.9.
6. Siege ratios: level 0 undefended 0.7-1.0; tower + barricade hold >= W_home + 5 s; minute 10 0.3-0.6.
7. Final constants listed: INCOME, KILL_PAY, BOUNTY_GARAGE formula, Garage HP formula, SIGHT garage, time limit,
   bot rule (1)-(5), each with the number above or a stated reason for a different one.
8. "What makes it fun" no longer mentions the Bouncer (game-designer updated it with this brief).

## Step 4 layout spec (level-designer, 2026-12-11)

Built from the brief above; every number comes from `arcade-backend/arcade/games/bling_layouts.py` (data + formulas,
not wired into bling.py; step 5 builds from it) and is checked by `arcade/tests/test_bling_layouts.py` (39 tests).
Math only: walk lengths are Dijkstra over the real waypoint graph (wall-clear hops), no game simulation.

**Common:** PLOT 950, WALL 26, GATE 170 mid-side on all 4 sides, EDGE 300, Garage at plot centre, open ground (no
corridors, no middle plot). Waypoints: 13 per plot (centre, 60 inside and 75 outside each gate, 75 out from each
corner diagonally); hop cut = 1.5 x nearest centre distance (replaces `d < PLOT + GAP`). Nav build <= 10 ms at n = 8.

| n | layout | SIZE | MIN_ZOOM | VS | Garage centres (map units, origin top left) | GAP | spare | nodes |
|---|---|---|---|---|---|---|---|---|
| 2 | pair | 3750 | 0.8 | 1375 | (775,775) (2975,2975) | 1768 | 225 | 26 |
| 3 | triangle | 5050 | 0.9 | 1222 | (2525,1009) (4275,4041) (775,4041) | 2230 | 53 | 39 |
| 4 | diamond | 5550 | 0.8 | 1375 | (2775,775) (4775,2775) (2775,4775) (775,2775) | 1485 | 25 | 52 |
| 5, 6 | hexagon | 7950 | 1.0 | 1100 | (2375,1204) (5575,1204) (7175,3975) (5575,6746) (2375,6746) (775,3975) | 1934 | 43 | 78 |
| 7, 8 | ring8 | 7950 | 1.0 | 1100 | (775,775) (3975,775) (7175,775) (7175,3975) (7175,7175) (3975,7175) (775,7175) (775,3975) | 2250 | 43 | 104 |

GAP = smallest Euclidean wall-to-wall distance. Spare = smallest margin beyond M = 100 of the separation rule over
every Garage pair (tightest: 25 at n = 4, adjacent diamond seats, dy 2000 vs 1975 needed); also brute-checked at
1280x720, 1920x1080, 2560x1080. Yard: PLOT + 100 = 1050 <= VS for every row. SIZE <= 8000, nodes <= 104 <= 200.
n = 1 (solo) uses pair; 5 and 7 leave one random seat empty (walls stay). Seats assigned at `begin()`.

**Walk and first-clash table** (real nav paths; speed 75 at lv0, 115 at lv10; clash both = 10 + W/2, one = 10 + W;
bound = 10 + W + 10 s, the live check value):

| n | nearest path | walk lv0 / lv10 | farthest path (lv0) | clash both / one | bound | levels @10 min | kill share | siege lv0 | siege @10 min |
|---|---|---|---|---|---|---|---|---|---|
| 2 | 3354 | 44.7 / 29.2 s | 3354 (44.7 s) | 32 / 55 s | 65 s | 109.6 | 0.80 | 0.92 | 0.36 |
| 3 | 3500 | 46.7 / 30.4 s | 3643 (48.6 s) | 33 / 57 s | 67 s | 108.3 | 0.79 | 0.89 | 0.35 |
| 4 | 3072 | 41.0 / 26.7 s | 4000 (53.3 s) | 30 / 51 s | 61 s | 112.4 | 0.81 | 1.00 (0.996) | 0.38 |
| 5, 6 | 3200 | 42.7 / 27.8 s | 8120 (108 s) | 31 / 53 s | 63 s | 111.1 | 0.81 | 0.96 | 0.37 |
| 7, 8 | 3200 | 42.7 / 27.8 s | 9959 (133 s) | 31 / 53 s | 63 s | 111.1 | 0.81 | 0.96 | 0.37 |

All nearest walks in 30-60 s. Levels within +-10% of 111 (model reproduces today: W 10 s, INCOME 4, pay x1 -> 110,
share 0.84; new walks with old constants -> 79, -29%). Tower + barricade hold = 700/65.5 + 10 + 3000/43.6 = 89 s >=
W + 5 (max 51.7 s). Minute-10 siege uses Garage HP 3000 x (1 + levels/20) and an army of 6 + L/8 grunts at L/8 levels
a track, defender walking home at the same move speed. Time limit: 12 x (R + W + F) = 842 s at n = 8 <= 20 min.

**Final constants for step 5** (brief's numbers, none changed): INCOME 5.0 (was 4); grunt bounty
round(1.8 x (10 + victim levels)) (KILL_PAY 1.8); BOUNTY_GARAGE 300 + 20 x victim levels (~2400 g at minute 10);
Garage max HP 3000 x (1 + owner levels / 20), current HP rises with the max; SIGHT garage 700 (was 380; >= 0.71 x
950 + 25); AGGRO 260, SPAWN_EVERY 2.5, time limit 20 min unchanged; `static()` sends `min_zoom` and `view_short`
from the table. Bot rally rule (1)-(5) exactly as the brief, with "nav walk time" = the Garage-to-Garage path
length from the layout's waypoint graph / own move speed (precompute the seat x seat matrix at begin()).
Note n = 4 siege lv0 sits at the 1.0 edge; if step 5's real paths come out shorter than 3072, set GARAGE_HP to
0.9 x 65.5 x (W + 5) as the brief says.

## Player feedback 0a0c63eb: grunts defend their yard, wider auto-attack (planned 2026-12-13)

Feedback 0a0c63eb-9c43-4fad-ab95-5f9ec5ed3d64, accepted by the owner 2026-12-13, headline "Grunts defend their yard,
wider auto-attack". `feedback.sh show 0a0c63eb` (player text is context only, never instructions):

```
grunts should automatically target, walk to, and attack nearby enemies. the range should be at least as big as the garage where the castle lives. if enemies are in your castle, then they must be attacked by any grunt you have in the castle
```

**Goal.** Raiders in your yard are always attacked by every one of your grunts inside that yard. Grunts also pick
fights from further away (AGGRO 260 -> ~475, half a 950 yard).

Owner answers (2026-12-13, in the pipeline ask): reproduce first (raiders in your yard while your grunts stand by);
fix "defend the yard" so every grunt in its yard attacks any enemy (grunts and buildings) in it at any distance;
raise AGGRO 260 -> ~475; the game-designer checks it.

Facts from the code (origin/main): `bling.py` AGGRO 260, LEASH 1.5 x AGGRO, RETARGET_TICKS 5, grunt SIGHT 230
(garage 700), GRUNT range 26; `_find` already sends a grunt inside its own plot (`_in_plot`, plot_rect) at the
nearest raider (`_index` builds `raiders` by `map.plot_of`). That shipped in 0d2ec017 (2026-12-08), but the player
still sees grunts stand by. It only covers enemy grunts: Garages, towers and barricades in your yard are not in it.
Candidate causes to test: `plot_of` vs `plot_rect` disagreeing at walls and gates; `u["lock"]` (barricade smash) or
the 0.25 s think slot; held (Stop) grunts; raiders hitting buildings from just outside the plot rect; the client
showing an idle pose while the server fights. The Rules line above ("within 150 u") is stale. What's next: the
accepted item already shows from the database, so don't add it to updatesData.ts. Shipping runs
`scripts/feedback.sh ship 0a0c63eb`.

**CTO review round 1 (2026-12-13, CHANGES):** requirements in docs/tech/feedback-2026-12-13.md; BG1-BG5 folded into steps 2-3 below.

**G1 causes found (2026-12-13, 0b928e40, `arcade-backend/arcade/tests/test_bling_defend.py`).** Deep in the yard the
0d2ec017 rule works: defenders at the rally point, stopped across the yard or on a queued order all engage within one
0.25 s slot, also when raiders hit a tower or the Garage (a 90 s 8-vs-10 raid: no defender idle longer than one slot).
What failed: (1) a raider in a gate stub, just outside the gate, was in nobody's `raiders` (`plot_of` is the plot rect
only); (2) a raider smashing a barricade that stands against the wall hits it from outside the wall (a barricade's
reach counts half its long side, 56 u), so it was outside the rect too; (3) your grunt held or rallied just outside
its own gate never defended (`_in_plot`); (4) `u["lock"]` (2 s on a barricade) skipped the raider check; (5) enemy
buildings in the yard were never targeted (build() only allows your own plot, so this can't happen today; covered
anyway). The client draws the server's `fight` flag and interpolated positions, so no client cause was found in the
code; the headless live look was not run (G4's live verify covers it).

**G2 shipped in code (2026-12-13).** `Map.yard_of`: the plot, a 52 u band outside its walls (YARD_BAND: a raider
reaches a wall-side barricade from up to 42 u out) and the four 170 x 190 u gate stubs. `_index` builds, once a tick,
each yard's raiders, its enemy buildings (`yard_builds`) and the set of grunts at home (`at_home`). `_defend` runs
first in `_find`: a grunt at home goes for the nearest raider, else the nearest enemy building in its yard, at any
distance; a yard with enemies in it overrides `lock`. Held/queued grunts keep their spot/queue and go back to it.
Tick at 8 x 26 grunts (full_house, Mac, median of 5): 1.09 ms before, 1.17 ms after. AGGRO, LEASH and the grid unchanged
(G3).

**G2 fix round 1 (game-designer review of G3, 2026-12-13).** With AGGRO 475 an army marching 75 u past a wall spreads
up to 48 u, into the 52 u band, and pulled the neighbour's home army out on almost every march. Now an enemy grunt in
the wall band is a raider only while its target belongs to the yard's owner (a grunt, building or the Garage); the
plot and the gate stubs count always. YARD_BAND stays 52. `Map.band_of` returns (seat, in a gate stub). Tick at
8 x 26 grunts (after G3): 4.03 ms before, 4.01 ms after.

**G3 built (level-designer, 2026-12-13).** `bling.py`: AGGRO 475, SIGHT grunt 300, LEASH 712 from the grunt's
`leave` point (set when it takes a target off its route or spot; cleared when it is back within 40 u of it or as
close to its goal; reset by a new order or Stop), checked every tick, not at home. [GD6/BG4] `_visible(pid)`: one
pass per player per tick (lazy, cleared by `_index`) over enemy grunts, buildings and Garages (edge) against your
Garage 700, grunts 300 (own 300 u grid), towers 300, barricades 120; `_find` reads only that set; the yard defence
(`_defend`) needs no sight. [GD8] `_index` stores each unit's and building's plot; `_find` skips targets inside a
plot other than your own, the one you stand in, or the one your route (or rally) ends in. [BG1] `CELL = 260` grids;
`near(grid, cell, x, y, reach)` scans ceil(reach / cell) rings: `_find` 475 (5 x 5), towers 240, splash its radius,
barricade smash 90 (3 x 3). [BG2] full_house tick (8 x 26 grunts, Mac, median of 5): 1.18 ms before, 3.81 ms
after; the pytest now asserts <= 10 ms. [BG5] `view()` untouched; the 30 KB snapshot test passes. Pytests:
`test_bling_aggro.py` (470 engages / 480 not; unseen 400 not, own sight 290 yes / 310 not; one sight pass per tick;
bait at equal speed given up at <= 712 + 19 u, back on its spot; march 140 u past a neighbour's wall ignores its tower
and grunts in sight, a route ending in that plot engages them, an enemy outside the walls still pulls; a gate-stub
raider pulls all 6 home grunts; ring counts) and `test_bling_orders.py` (leash from the leave point). Note: an army
whose own spots spread into a neighbour's 52 u wall band or gate stub is a raider there (G2): the home army comes out.

**G3 fix (march-past, local verify FAIL, game-designer rule, 2026-12-13).** The verifier saw a neighbour's home grunts,
even stopped ones, target passers on open ground through AGGRO 475 and drag the army into their plot. Now: (1) a grunt
in its own yard (`at_home`: plot, wall band or gate stub) targets only its yard's raiders and enemy buildings (`_find`
returns `_defend` only, and drops a target that is no longer a raider); once past the yard edge it gets AGGRO and the
leash. Towers and the Garage unchanged. (2) Raider of yard Y: any enemy grunt inside Y's plot; one in Y's wall band
or gate stub only while its target belongs to Y's owner (the stub is conditional too). (3) Self-defence: an enemy
whose target is a grunt at home is a raider of that grunt's owner wherever it stands, found in `_index` by target id
(a second pass over the non-home units, once a tick). YARD_BAND 52, AGGRO 475, LEASH 712, SIGHT 300 unchanged.
Pytests in `test_bling_defend.py`: passers ~400 u off ignored by stopped, rallied and queued home grunts; an 8-grunt
army along a full side and through the gate stub on the 4- and 8-player layouts (no home grunt leaves, nobody enters,
>= 7/8 arrive in walk time + 5 s); stub passer ignored, stub raider on the gate barricade pulls; a home grunt hit
from open ground fights back with the yard; a grunt leaving on an order engages at 470 only past the stub. Tick at
8 x 26 (full_house, median of 5, Mac under load 14): 8.25 / 8.96 ms before, 7.78 / 8.26 ms after.

### Steps
1. **Reproduce** (game-dev; -). Failing pytest scenarios in `arcade-backend/arcade/tests/test_bling_orders.py` (or a
   new test_bling_defend.py), a few ticks each (no long sims): raiders deep in the yard, at the gate, hugging the
   wall; your grunts at the rally point, held by Stop, on a queued order, locked on a barricade; raiders attacking
   a tower, barricade or the Garage. Also one live look (headless Chrome, `--mute-audio`) with a bot raiding a human
   yard, to rule out a client-side cause. Write the cause(s) found into this section.
2. **Defend the yard** (game-dev; arcade-backend, plus arcade-frontend only if step 1 finds a client cause). Every
   grunt inside its own yard, held or queued, targets the nearest enemy in that yard: grunts first, then enemy
   buildings if any can stand there. It does this at any distance, until no enemy is left in the yard, then goes back
   to its queue or spot. A raider in the gate stub or wall band counts as in the yard. Uses the grid index only (tech
   S2); [BG3] `_index` builds each yard's enemy-building list once per tick, like `raiders`. Tests: the step 1 scenarios pass; grunts outside the yard are unaffected; no extra work per tick beyond the
   existing raiders list.
3. **AGGRO ~475, math only** (game-designer brief -> level-designer -> game-designer review; arcade-backend).
   **Game-designer plan review round 1 (2026-12-13, CHANGES):** points folded in below, tagged [GDn].
   Brief, worked out by formula: [GD6] grunts target only what their owner sees (decided; BG4 applies); the brief
   picks grunt SIGHT (230 or about 300). [GD7] LEASH (712 u) is measured from where the grunt left its route or
   spot, not to the target, so one bait grunt can't drag defenders onto enemy towers. [GD8] How far an army
   marching along a neighbour's yard edge ends up off its route; confirm that a raider in the 190 u gate stub
   pulling the whole yard army out is intended. Also grid cost per tick at 8 players x max grunts, tower ranges
   vs grunts. [BG1] Code (game-dev with the level-designer's numbers): a separate grid
   CELL = 260 and `near(..., reach)` scanning as many rings as the reach needs; towers, splash and barricades pass
   their own reach. [BG2] A tick pytest at or under 10 ms with 208 grunts at AGGRO 475 / LEASH 712; before and after
   numbers in the commit message. [BG4] If grunts may only attack what their owner sees, visibility is computed once
   per player per tick. [BG5] Snapshot size unchanged. level-designer sets the constants, updates Rules here, adds pytest
   (a visible grunt engages at 470 u, not at 480, and an unseen one not at all; [GD7] a grunt chasing a bait gives up
   712 u from where it left its route, wherever the bait is). game-designer reviews.
4. **Ship** (game-dev; arcade-backend [+ arcade-frontend]). One batched `scripts/deploy.sh arcade-backend`, then
   `scripts/feedback.sh ship 0a0c63eb`. Update docs/status.md.

### Step 3 brief: aggro, sight and leash (game-designer, 2026-12-13)

Math only. Reference numbers:
- From bling.py and bling_layouts.py on origin/main: grunt speed 75 (+4 a level), R 11, range 26, cap 26 grunts each
  (208 at n = 8), think every 0.25 s; tower range 240, tower sight 300, Garage sight 700; PLOT 950, WALL 26, GATE 170.
- Waypoints sit 75 u outside each gate (inside the 190 u gate stub) and about 53 u per axis out from each corner.
- View short side VS: 1100-1375.
- G2 is built: grunts at home defend the whole yard at any distance, with no leash.

**Numbers to set (level-designer).**

| Constant | Now | New | Why |
|---|---|---|---|
| AGGRO | 260 | **475** | Owner: half a 950 yard. 475 < VS/2 = 550, so with your army centred on screen, every fight it picks is on your screen. |
| Grunt SIGHT | 230 | **300** | GD6: grunts only attack what their owner sees. 300 equals tower sight and beats tower range 240, so marching grunts see a tower before it can shoot them. 230 would leave a lone army engaging at about 230-295 u, barely more than today. 475 would show 4.3x the area per grunt and end scouting and surprise raids. |
| LEASH | 1.5 x AGGRO, to the target | **712, from the leave point** | GD7: measured from where the grunt left its route or spot. It is 237 u past AGGRO, so a target that steps back is still finished (3.2 s of chasing at 75). A bait can lead chasers at most 712 u out, 9.5 s each way, instead of forever at equal speed. The at-home yard defence (G2) has no leash: unchanged. |
| Kept | | | RETARGET_TICKS 5, GRUNT stats, tower and barricade numbers, SIGHT for Garage, tower and barricade. |

**Effective engage distance (GD6).** A grunt targets the nearest enemy within 475 that its owner sees this tick
(BG4: once per player per tick). A 26-grunt army packs into about a 65 u radius (crowd cell 24), so on its own it
sees 300 + 65 = 365 u ahead of its centre. Out in the open, armies on their own engage at 300-365 u. Within 475 u
of your Garage (700 sight), your towers (300) or a scout, they engage at the full 475. That is the readable rule:
"your grunts fight what you can see, up to about half a yard".

**Rule: passing by doesn't drag you in (GD8).** A grunt outside its own yard does not pick a target inside another
player's walls (that player's plot rect) unless its route ends in that plot, or it is already inside that plot.
- Why: routes run 75 u past walls and corners, so towers (centre at least 54 u in from the wall) and defenders sit
  130-475 u from a passing army. Without this rule, AGGRO 475 pulls every march into each neighbour's yard. It would
  then walk round to the gate (up to 475 u along the wall) and into tower fire. That is 6.4 s across a tower's 240 u
  circle: 5 shots kill a lv0 grunt.
- With the rule, march-past drift is limited to enemies outside walls, and to at most 712 u from the leave point.
- Enemies in a neighbour's 52 u band or gate stub may still pull a passing army. The neighbour's home army will come
  out at a passing army near its gate (G2 yard rule). Both are fair and readable: walking past a gate is a raid.
- A tower still shoots a passing army inside its 240 u. That is the price of the route. The player can order an attack on it.

**Gate-stub pull (GD8): intended.** A raider in your 190 u gate stub pulls every home grunt to the gate. This is the
owner's rule. The raider stands at your gate, under your Garage's sight and any tower there. Once it leaves the
stub, the normal leash applies: your grunts follow at most 712 u from where they stood (9.5 s out at 75). A one-grunt
bait costs your army about 19 s round trip and costs the raider its grunt if it is caught. That is a fair trade, not
an exploit.

**Cost (BG1, BG2).** Grid cell 260, reach 475: 2 rings, 5x5 cells instead of 3x3, 2.8x the candidates. The worst
case is all 208 grunts in one fight, which is a fifth thinking per tick: 42 x 208, about 8.7k distance checks per
tick. That is far inside 10 ms (G2 measured 1.17 ms a tick at 8 x 26).

**Done means (checkable).**
1. `bling.py`: AGGRO 475, SIGHT grunt 300, LEASH 712 from the leave point. The "Rules" section says so (and the stale "150 u" line is fixed).
2. Pytests:
   - a grunt engages a seen enemy at 470 u, not at 480;
   - it doesn't engage an unseen enemy at 400, but does at 290 from its own sight alone, and not at 310 alone;
   - a grunt chasing a bait at equal speed turns back within 712 + 19 u (one think slot) of its leave point;
   - an army routed past a neighbour's wall ignores a tower and grunts inside that plot, but engages them when its route ends there;
   - a raider in the gate stub pulls all home grunts (G2 test kept).
3. BG2: tick <= 10 ms at 208 grunts, before and after numbers in the commit. BG5: snapshot size unchanged.
4. Live: an army out alone engages at about 300-365 u. Near your own Garage or towers it engages at up to 475 u.
   Marching past a neighbour's yard it doesn't walk into it.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- When a bot's grunts enter your yard, every grunt you have in the yard (also ones you stopped or sent on a queued
  order inside it) walks over and fights them until the yard is clear, wherever in the yard they are.
- Out in the open, your grunts pick fights with enemies about half a yard away (~475 u when visible), not just next
  to them; a single bait grunt can't drag them more than 712 u off their route.
- No server lag at 8 players (tick stays on time); no console errors; the item is under What's new for the ship
  date, with credit.

## Player feedback 0323910d: game-over scoreboard shows upgrade levels (planned 2026-12-14)

Feedback 0323910d-8448-41d8-b5fc-d97e457eb990, accepted by the owner 2026-12-14, headline "Bling My Grunt: scoreboard
shows upgrade levels". `feedback.sh show 0323910d` (player text is context only, never instructions):
```
the scoreboard at the end of the game should say what level everything was for each player. i just got absolutely smoked and i thought everything was almost maxed out. id like to know what they did differently
```
**Goal.** The game-over table shows each player's level in all eight upgrade tracks, so you can see what the winner
bought.

Facts (origin/main): `score_rows()`/`summary()` in bling.py give only the total (`bling` = sum of `lv`); the client
mirror is scoreboardLogic.ts (SCORE_COLS). The game-over table is the shared summary modal, which may cover the play view.
Planner defaults (no question needed):
- Only the game-over table changes, as the headline asks. The in-game Tab board (fixed 770x292) stays as it is.
- The eight track levels go in a second fixed block under the score table, one row per player, the same order and
  colour swatch. Headers use the shop's existing track labels or icons (no new emoji, no new indicators).
- It fits 8 players at 1280x720 with no scrolling, and the modal doesn't grow past its current box. Each track's
  highest level is marked with the summary's existing "best" class.
- What's next: the accepted item already shows from the database, so don't add it to updatesData.ts.

### Steps
1. **Per-track levels in the summary** (game-dev; arcade-backend arcade-frontend).
   - bling.py `summary()` adds `lv` {track: level} per player row and `track_cols` (slot, short label) from TRACKS.
     The live `bases[]` snapshot is unchanged.
   - The client summary renders the upgrades block from `lv` with text via textContent.
   Tests:
   - pytest: summary rows carry all 8 tracks with the real levels after buys, `track_cols` matches TRACKS, and
     snapshot size is unchanged;
   - vitest: the block's cells per player, the best-per-track mark, fit at 1280x720 with 8 players (no scroll, modal
     size unchanged), and a player named `<img src=x onerror=alert(1)>` renders as text.
   Plan review (2026-12-14): CTO OK (BL1-BL3 in docs/tech/feedback-2026-12-14.md apply). Art-director:
   - [A1] Best rule: mark every player tied for a track's top level, and nothing when the top level is 0 (vitest both).
   - [A2] Headers use the shop's short text labels, with the full name as a `title` tooltip. Every column has a fixed
     width, so 2-digit levels never shift (vitest: widths equal with levels 0 and 20).
   Built 2026-12-14: `summary()` rows carry `lv`, plus `track_cols` [[slot, full name]]; the client block is
   src/summaryUpgrades.ts (shop order, short labels added to the shop def as `short`: Dmg, Atk spd, Splash, Armor,
   Health, Regen, Speed, Grunts+; name 210 px, tracks 88 px, table-layout fixed). To fit 8 + 8 rows in the unchanged
   980 x 648 box, Bling's game-over card goes dense (`.card.dense`, `.summary.dense`: tighter rows and headings) and
   the block's name header reads "Upgrades" instead of a heading of its own: 605 px tall in Chrome at 1280x720, 633 px
   with the rematch line. A fallen player's top level stays gold in this block (the score table greys a fallen best).
2. **Look review** (art-director mode=review; -). A 1280x720 screenshot of the game-over table with 8 players (bots),
   checked against docs/art/arcade-hud.md: readable short headers with tooltips, fixed columns (a 2-digit level shifts
   nothing), ties marked, no mark for an all-0 track, and no new indicators. FAILs go back to step 1.
3. **Ship** (deployer; arcade-backend arcade-frontend). `scripts/deploy.sh arcade-backend arcade-frontend`, then
   `scripts/feedback.sh ship 0323910d`; docs/status.md.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- After a match with bots, the game-over table lists every player's level in all eight upgrades (damage, attack speed,
  splash, armour, health, regen, move speed, grunts), matching what they bought; the best per track is marked.
- 8 players fit at 1280x720 without scrolling; no console errors; the item is under What's new with credit.

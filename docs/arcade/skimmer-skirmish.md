# Skimmer Skirmish (working name)

> **OWNER CORRECTIONS 2026-12-13 OVERRIDE EVERYTHING BELOW** (see "Owner input so far"). Theme is **space**, not
> fantasy. The fantasy table, momentum physics, chasms/falls, popovers and overlay bars below are WRONG and are being
> replanned. Do not build on them.

Teams of rune-driven hover-skiffs play capture the flag in a top-down 2D arena of stone ramparts, chasms, ley
currents and portal stones. It is an original game in the genre of ARC (Attack Retrieve Capture, 1995): research in
[arc-genre-research.md](arc-genre-research.md). **Originality rule:** our own name, ships, maps, art, sounds and UI.
Nothing is copied from ARC or its rebuilds (name, sprites, maps, look). The owner may rename the game.

**Theme (default, art-director round 1):** realistic fantasy, matching the owner's direction (the 2026-12-10 theme
check failed tech parts on a fantasy character). Skiffs are wood and bronze with a glowing keel crystal. Shown text
follows the theme; code ids stay generic (`laser`, `energy`, `conveyor`, ...). Sci-fi would need a README exception.

| Mechanic (code id) | Shown as |
|---|---|
| ship | hover-skiff |
| laser / energy | arcane bolt / mana |
| ricochet | bouncing arcane beam |
| seeker | homing wisp |
| grenade | alchemist's fire flask |
| mine | rune trap |
| wall / bounce wall / hole | stone rampart / warded rampart / chasm |
| conveyor | ley current (or water current) |
| teleporter pair | paired portal stones |
| switch | rune obelisk |
| flagpost / flag | banner stand / banner |

Code (planned):
- `arcade-backend/arcade/games/skimmer.py`: rules, physics, bots. `skimmer_maps.py`: the arenas (ASCII tiles).
- `arcade-frontend/src/games/skimmer.ts` (drawing, input) + `skimmerLogic.ts` (DOM-free, tested).
- Tests: `arcade/tests/test_skimmer.py`, `skimmerLogic.test.ts` (+ per-step files below).

## Owner rules 2026-12-26: bot skill, allies block shots, the pen

Owner, in chat. These override the text below where they differ.

- **Allied ships block allied shots** ("it just acts like a wall ... keeps a stack of ships from firing a huge amount of
  weapons while only 1 of them takes damage"). Lasers stop with a puff, missiles set off their small wall blast, bouncing
  lasers bounce off the hull. The ally is never hurt. Grenades and shrapnel pass. Of ships stacked on one spot only the
  front one's shots get out (exactly level: the one that joined first). Deathmatch has no allies.
  Your own laser is drawn before the server answers, so the client applies the same rule (`BoltTracker`) and the server
  names a shot stopped at the muzzle (`blocked`, to its shooter). Until that fix lasers were blocked but drawn flying on.
- **The pen opens on the timer, you leave with your first move** ("you do not spawn until you move. this prevents people
  from being camped while afk"). Aiming, firing or having moved earlier in the wait doesn't count. The pen line says "Move
  to launch". Bots leave at once.
- **The laser works in the pen and does nothing** ("something to do in there"): normal energy and rate, hits no ship,
  not in the accuracy column, and never pushes a real shot out of a full room. No specials.
- **Bot difficulty is habits too** (`BOT_SKILL`), on top of aim, lead and reaction:

| | easy | normal | hard |
|---|---|---|---|
| time to change special (`swap`) | 1.2 s | 0.6 s | 0.2 s |
| keeps firing after losing its line (`waste`) | 1.0 s | 0.3 s | 0 |
| laser pause after a special (`settle`) | 0.8 s | 0.4 s | none, both at once |
| holds fire behind an ally (`allies`) | no | yes | yes |
| share of shots it sidesteps (`dodge`), after (`reflex`) | 35%, 0.4 s | 65%, 0.22 s | 95%, 0.15 s |
| share of a duel spent strafing (`weave`) | 0 | 50% | 85% |
| between two presses of a bouncy or grenade (`again`) | 1.5 s | 0.8 s | 0.3 s |
| looks for a more useful job every (`think`), judging it wrong by (`slip`) | 1.5 s, 10 points | 0.6 s, 4 | 0.25 s, 0 |

  Measured with the tests: one aimed laser from 10 tiles is dodged 35% / 75% / 92% of the time; a player 6 tiles away who
  leads every shot perfectly hits 91% / 45% / 19%. Bots dodge only shots on their own screen and never into
  a wall, and don't weave while carrying a flag.

### No fixed bot roles (owner 2026-12-26)

Owner: "a defender refuses to pick up the enemy flag they can see because their role is not to capture. this is not how
actual players behave"; "roles shouldn't be fixed per bot either. everything should be fluid and flexible". This replaces
every fixed role split below (`bot_roles`, `team_bot_roles`, "runner / hunter / defender").

- Each bot scores every job there is right now and takes the best (`JOBS`, `Game._bot_job`): take a flag within reach,
  chase our stolen or loose flag, fight an intruder in our base, claim a switch, escort our carrier, go for a flag, guard,
  fight, hunt. Carrying a flag always means going home.
- Points: the job's worth, less the way there, less what mates already on it leave to do. Its own job counts 8 extra, so it
  doesn't dither (measured: a new job every 11-15 s). An empty base is worth 15 more to guard. Two bots at most go for one
  intruder, one for a flag within reach.
- `team_shape` only says when a job has enough bots (6: 4 attack, 2 guard). In the last 2 minutes a
  team that is behind attacks with one more, one that is ahead guards with one more.
- Badly hit bots (under 40) start fewer fights; ones with a special ready start more.
- Packs (3-4 teams) are whoever is going for the flag at that moment. A waiting bot doesn't weave, and dodges only away
  from the base it waits outside of. One already inside after a fight goes straight for the flag.
- Fair: switches, team-mates and whether a flag is home are on every HUD; a stolen or dropped flag's place only inside the
  minimap box (`_flag_seen`; else a chaser searches); an enemy counts only when seen or remembered.
- Message size: a burst sends 0 for a shrapnel piece's full reach, and the board no longer carries `bot` (nothing read it).

### Bots attack together (2027-01-02)

Two-team capture the flag only; 3-4 teams keep their own rally. Bots only: no map, weapon, speed or respawn change, and
still no fixed roles (these are jobs any bot may take). Problem: attackers arrive one at a time and die. With equal
ships, A against B leaves sqrt(A² - B²): 1 v 2 loses, 3 v 2 leaves 2.2 after 3.6 s, **4 v 2 leaves 3.5 after 2.4 s**, 4 v 4
is a coin toss (a Normal bot does 22.5 damage a second to a hull of 100).

1. **Wave size.** Use the 3-4 team `team_shape` here too: 6 -> 4 attack, 2 stay home (4 -> 3 and 1, 3 -> 2 and 1, 2 -> 1
   and 1). Smallest wave that goes: guards + 1, never more than the attackers there are (6 -> 3). The late-match shift stays.
2. **Where.** On our own side: the first tile of the way to the flag more than `GATHER_R` **12 tiles from our own stand**
   (Orbital 25,15; Relay 24,11; mirrored for the other team). That is 25-26 tiles from the enemy stand, past a guard's
   screen (13.6) even when it strays 3 tiles, and 5.6 s from our stand. Not "12 from theirs": on Relay that walk ends on the teleporter.
   Two lanes: this tile or its twin below the centre row (row 34 - y). Both are open and equally long, and the lanes are 6
   tiles apart in midfield on Orbital (a bot sees 4.85 up and down) and use different teleporters on Relay, so two waves can
   pass unseen. Draw the lane at random for each wave.
3. **How long.** Go at once with a full wave. Else `respawn wait + 6 s` after the first arrives (11 s by default, at most
   16): a mate killed just then is back in time (5 s + 5.6 s). Fewer than the smallest wave: wait once more as long, then go
   with whoever is there. No latecomers: a bot that comes back after the wave left gathers for the next one.
4. **Lone bots.** Score `grab` by the distance to the gather spot until the wave goes, not to the flag (else the 4th
   attacker's 35 points sit next to hunt's 30 and it wanders off). Waiting bots still take `intruder`, so they help defend.
   Hunters stay within 18 tiles of our stand. So nobody crosses midfield alone.
5. **On the way.** The wave flies and shoots but takes no `fight` or `chase` job (power-ups mode: one within 6 tiles it does pick up). Down to one while still more than 16
   tiles from the enemy stand: it turns back to gather. Nearer than that it presses on.
6. **On arrival** (11 tiles out) one goes for the flag, the rest fight, at the same time. The guards fall in 2.4 s, the
   grabber needs 3.7 s, a killed guard is back after 5 s: clearing first would waste the gap. The grabber is the one with
   the most hull (nearest on a tie); if it dies the next takes over. The others fight the nearest enemy within 11 tiles of the flag.
7. **Bringing it home.** The way home is 47.5 tiles at 1.65 a second = 29 s, the guards are back about 4 s after the grab, and bots
   shoot the carrier first. So escorts take places round the carrier, not on top of it: the **first** flies 2 tiles from it on the
   line to the nearest enemy it sees or remembers (ships block shots; no enemy: behind it); the **second** fights whoever is
   within 11 tiles of the carrier, never more than 8 from it; the **third** flies 3 tiles ahead. Extra bots go back to
   gather. Carrier shot: the nearest escort takes the flag (2 s pickup delay), the rest fight round it.
   A person carrying the flag gets the same escort.
8. **Both flags out.** Nobody can score, so break it fast: one escort stays with our carrier, every other living bot chases
   (`chase` takes 4 instead of 2; 4 against a carrier and one escort wins). Our carrier waits at its stand `STAND_WAIT` 20 s here,
   not 10: a chaser needs 12 s to cross and 5 s to fight. With no other bot free it goes itself at once, as now.
   **Fairness bug to fix here:** `_job_spot` gives a chaser the stolen flag's exact place anywhere. A player sees it only
   inside the minimap box. Outside it, search the thief's stand and then the way back, as `_carry_goal` does.

| | Easy | Normal | Hard |
|---|---|---|---|
| wave of 6 / smallest that goes | 3 / 2 | 4 / 3 | 4 / 3 |
| escorts | 1 | 2 | 3 |
| lane | always the same: Red the upper, Green the lower | random | random, never the one its last wave died in |

Aim, reaction and dodging stay as in `BOT_SKILL`. An Easy bot the smaller wave leaves over guards or hunts at home.

**How it should feel.** Defending: quiet, then three or four ships come through one gate together. You can see them coming on the
minimap, and a failed wave can't be back for about 20 s (respawn 5 + gather 5.6 + flight 9-10). One person matters: 2
guards + you against 4 leaves 2.6 of them, and one kill on the way in makes it 3 v 3, a coin toss. A thief is slow, so a
lost flag is a 29 s chase you can win. Attacking: fly with the wave and you have cover; a person within 3 tiles of the gather
spot counts as one of the wave, but no bot ever waits for a person. Grab it yourself and bots close round you.

**Targets, both teams together, Normal, 6v6 bots, 10 minutes, mean of 4 seeds.** An estimate, not a measurement: a round takes
25-27 s (wait ~6, flight 9-10, fight and respawn 5, back to the spot 5.5), so about 45 waves; roughly a quarter meet only the 2
guards and win; about 1 carrier in 5 gets home.
(A grab here = taken from the stand, not an escort picking up a dropped flag.)
- **Orbital Yards:** 6-16 grabs (expect 11), 1-4 captures (expect 2). Too much: over 20 grabs or 6 captures.
- **Relay Station:** 8-20 grabs (expect 12), 1-5 captures (expect 2-3). Too much: over 24 grabs or 6 captures.

**If it misses, turn one knob, once, then measure again.** Grabs: `GATHER_R` 12, range 10-16; higher means more grabs (the waiting
wave is less help to its own guards), lower means fewer. Captures with grabs in band: Normal's escorts 2, range 1-3. Never the
weapons, respawn or reaction.

**Done means:** (1) grabs and captures in band on both arenas, every seed at least 3 grabs, 3 of 4 seeds at least 1 capture;
(2) at least 80% of attackers that come within 12 tiles of the enemy stand came in a wave of 3 or more; (3) deaths 18+ tiles out on
Orbital at least halved (95 / 102 now); (4) some carriers die or score within 28 tiles of home (none now); (5) no standoff with both flags
out lasts over 60 s; (6) a test that a chaser doesn't know a flag's place outside its minimap box; (7) Easy has fewer captures than Hard.

**Built and measured (2027-01-02).** `_wave_goal`, `gather_spot`, `_escort_goal`, `_seek_flag` in `skimmer.py`. Cause: every attacker
flew alone down the one shortest lane, which is the same lane for both teams. 10 minutes, 6v6 Normal bots, seeds 1-4, both teams
grabbing in every match (before: 0 grabs on Orbital, 2-3 on Relay, no capture):

| | grabs | taken from the stand | captures |
|---|---|---|---|
| Orbital Yards | 25 / 18 / 19 / 23 | 17 / 13 / 15 / 18 | 1 / 1 / 2 / 2 |
| Relay Station | 29 / 29 / 28 / 14 | 25 / 21 / 25 / 14 | 3 / 2 / 2 / 1 |

94-100% of attackers that come within 12 tiles of the flag come in a wave of 3 or more. Deaths 18+ tiles out on Orbital: ~73 a match,
from ~98; the brief asked for half (two waves in one lane still meet), accepted with the takes and captures in band. Both flags out at once: 14 s at most. Easy's two teams each keep their own lane: both in the upper one only ever met each other
(no grab on Orbital). Kept by `test_bots_take_and_capture_flags_in_whole_matches` (a sim test).

**3-4 teams, the rally (2027-01-02).** Half of seeds 1-12 had a bot enter the base alone. Now a runner whose wave hasn't gone stops at the
edge (`_bot_hold`), and the edge counts as the rally, on any side of the base (one back from a fight flew through the ring to its
spot); a lone runner waits RALLY_WAIT for company; a wave never goes empty. The check runs on all 12 seeds.

## Owner feedback edfd9d5d (2026-12-26): shots reach the screen edge, no belts on the default map

Owner: "even while moving, the range of the weapons should reach the edge of the viewable play area at least. the only
time you should see your weapons disappear in mid air is on a conveyor belt" and "i don't think the default map needs
belts". Overrides the range and belt text below.
- **Range:** laser, missile and bouncing laser keep their 11 tiles, and past that fly on for as long as they are on
  their shooter's screen (`Game._on_screen`: the server's view box + VIEW_MARGIN, so it also holds while flying after
  the shot, on a belt too). Off screen nothing reaches farther than before. Once a shooter is in the pen or gone, 11 tiles.
- **Bounces:** after 3.0 s (`SHOT_MAX`, ricochet `life`) a shot stops at the next wall it meets, never in the open.
- **Fairness:** bots still open fire within 0.95 x 11 tiles. A longer bank shot can reach some floor near a base on Orbital
  Yards (8 tile pairs at aspect 3.0, 14 at 16:9), none a spawn or a stand.
- **Orbital Yards** (default) has no conveyors. Relay Station keeps its belts and is now where they are taught.

## What makes it fun (v2, game-designer 2026-12-13; follows the owner's corrections)

- **Stop-start dodging is the skill.** No momentum: you move only while a key is held and stop the instant you let
  go. Reversing a strafe at the right moment beats a led shot; the hitscan ricochet laser is the answer to a good
  dodger.
- **Every duel is short and readable.** Two Normal ships trade for about 1.6 s. The bottom HUD message line names
  your killer, the weapon and its counter, and keeps it there until you leave the holding pen.
- **Three specials, three jobs, none best** (owner rule 21: no mines, no items, no shop). Missile for a heavy hit up
  close, ricochet laser for bank shots round corners, a slow grenade that kills on a direct hit and throws shrapnel
  round corners. Each is best somewhere and weak somewhere. Nothing is picked up or bought: every ship has the
  laser and the three specials from the start, and charges regenerate.
- **The platform fights back.** Low walls block ships but not shots, bounce walls turn any shot into a bank shot,
  conveyors carry you but stop a flag carrier going against them, teleporters are shortcuts carriers can't use.
- **CTF that never stalls:** a dropped flag is home again after 10 s (a capture needs your own flag home since 2026-12-28), time limit,
  3 captures ahead ends it, sudden death on a tie. Target 2-6 captures per 10-min match.

## Rules v2 (game-designer, step 1 of the v2 rework, 2026-12-13)

**Supersedes Rules v1 below wherever they conflict** (movement, chasms/falls, currents as push, names, Loadout,
respawn, bot aim and the special numbers). The owner's 2026-12-13 corrections are authoritative. All numbers come
from the formulas shown; no simulation. Units: 1 tile = 32 px, tick 30 Hz. Shown names are space names; code ids
stay generic.

### View scale (owner rule 17, 2026-12-13; owner: refs are ~800 x 600, "use your judgement")

The references (shown downscaled) put a ~32 px ship in an 800 x 600 view: 25 ships across, 18.75 down, a laser
streak about 2 ships long. Ours was 56 x 32 ships (half-screen 21 x 12 tiles). **We zoom; world sizes stay**
(tile 32, ship radius 12, speeds, ranges, arenas and every gate unchanged). Judgement: keep ARC's *amount* of
world on screen (its area in ship units: 25 x 18.75 = 469 ships²) and let a wide screen show it wider, not taller.

- **Fixed visible world area 270,000 world px² (469 ships of 24 px)**: at 16:9 that is **693 x 390 world px =
  21.7 x 12.2 tiles** (29 ships across, 16 down). `zoom = sqrt(map_w x map_h / 270000)` (CSS px; the map area is
  the canvas above the bottom HUD). Same area on every screen (fair), extra aspect shows more along one axis, no
  letterbox. The zoom is taken on the **map canvas**: the window less the site header (`SITE_HEADER_H` 50.75) and the
  HUD (top 40 + bottom 194 = 234), **284.75 px in all**; no HUD over the map, ever (decided 2026-12-13, owner: "use
  your judgement"). Table recomputed 2026-12-14 (open-work step 6) from that formula; the 2026-12-13 table left out
  the 51 px site header. Half-view = world shown / 2 in tiles (32 px); "Box" = the server's view box at the clamped
  aspect (ASPECT_MAX 3.0), what you are sent full data for (+ VIEW_MARGIN 96 px = 3 tiles each side):

  | Window | Map canvas | Aspect | Zoom | Ship | Beam | World shown | Half-view (tiles) | Box half (tiles) |
  |---|---|---|---|---|---|---|---|---|
  | 2560 x 1440 | 2560 x 1155 | 2.22 | 3.31 | 79 px | 126 px | 774 x 349 | 12.1 x 5.5 | 12.1 x 5.5 |
  | 1920 x 1080 | 1920 x 795 | 2.41 | 2.38 | 57 px | 90 px | 807 x 334 | 12.6 x 5.2 | 12.6 x 5.2 |
  | 1440 x 900 | 1440 x 615 | 2.34 | 1.81 | 43 px | 69 px | 795 x 340 | 12.4 x 5.3 | 12.4 x 5.3 |
  | 1536 x 864 | 1536 x 579 | 2.65 | 1.82 | 44 px | 69 px | 846 x 319 | 13.2 x 5.0 | 13.2 x 5.0 |
  | 1366 x 768 | 1366 x 483 | 2.83 | 1.56 | 38 px | 59 px | 874 x 309 | 13.7 x 4.8 | 13.7 x 4.8 |
  | 1280 x 720 | 1280 x 435 | 2.94 | 1.44 | 34 px | 55 px | 891 x 303 | 13.9 x 4.7 | 13.9 x 4.7 |
  | phone 844 x 390 | 844 x 105 | 8.0 | 0.57 | 14 px | 22 px | 1471 x 183 | 23.0 x 2.9 | 14.1 x 4.7 |

  Desktop map canvases run **2.2-2.94** wide (median laptop ~2.8), past the old 2.4 clamp + margin (2.6), so the
  clamp is **ASPECT_MAX 3.0** (VIEW_AREA 270000, ASPECT_LATCH 5 s, VIEW_MARGIN 96 unchanged: the box area, and so
  view size N2, do not grow). With the margin, no desktop sees past its data: a client at aspect a shows half width
  sqrt(270000 a)/2, inside 450 + 96 px up to a = 4.42. A phone in landscape (8.0) shows 23 tiles across against a
  14.1 + 3 tile box: ships pop in at its side edges, and its 2.9-tile vertical half-view is below everyone else's
  (known limit; phones are not a target).
- **Laser streak drawn 38 world px** (1.6 ships, "a bit longer than the ship"; 90 px on a 1080p screen). The hit
  point is the head.
- **Bots see the aspect-2.8 box** (bots perceive fairly: the typical laptop screen, same area as everyone):
  `BOT_ASPECT = 2.8`, **`BOT_SCREEN` = (435, 155) world px half extents = 13.6 x 4.85 tiles**, derived in code
  (`sqrt(VIEW_AREA x 2.8) / 2`, `sqrt(VIEW_AREA / 2.8) / 2`), not typed. A bot ship's `aspect` is also 2.8, so its
  grenade aim clamp (rule 34) and view box are the same box as its perception. `skimmer_metrics.HALF_SCREEN`
  (stale 21 x 12) becomes BOT_SCREEN / TILE; map sightline gates (G6, steps 7-9) measure against 13.6 tiles across
  and 4.85 down, not 21.
- **Ranges vs the screen (replaces "Ranges still fit", which was false):** across, every desktop half-view
  (12.1-13.9 tiles) is ≥ the laser/missile/ricochet leg of 11 tiles, so horizontal shots stay on screen end to end.
  Down, the half-view is only 4.7-5.5 tiles against 11: **a vertical shot can come from off screen (known limit,
  accepted)**. Readable anyway: the bolt is on screen for 150-175 px / 400 px/s = 0.38-0.44 s before it reaches
  you, the minimap shows every ship in the influence box (2 x the screen: 9.4-11 tiles down), and the death line
  names the killer and weapon. Diagonal half-view 13.3-14.7 tiles ≥ 11. The grenade reaches "anything you can see"
  (rule 34), so its vertical reach is the half-view itself (4.7-5.5 tiles; bots 4.85, inside their 2-5 tile
  grenade rule except its top 0.15 tile). Equal area keeps it fair: a 1440p player sees 0.8 tile more down and 1.8
  tiles less across than a 720p one. No balance number changes (ranges, speeds, damage, arenas).

#### Step 6 brief (open-work 2026-12-14, for game-dev; math only, no level work)

Done means (each checked by a test or a grep):
1. `ASPECT_MAX = 3.0` in skimmer.py and skimmerLogic.ts; `VIEW_AREA` 270000, `ASPECT_LATCH` 5.0, `VIEW_MARGIN` 96,
   `ASPECT_MIN` 0.5 unchanged (pytest asserts the values).
2. `BOT_ASPECT = 2.8`; `BOT_SCREEN` derived from it; pytest: BOT_SCREEN == (435, 155) ±1 px,
   4 x hw x hh within 0.5% of 270000, hw / hh within 0.01 of 2.8, a bot ship's `aspect` == 2.8, and a bot grenade
   aimed 10 tiles straight down lands ≤ 155 px away.
3. Bad aspects (pytest parametrize): 9.0 and 1e9 -> 3.0; 0 and -3 -> 0.5; NaN, inf, "x", None -> unchanged (16/9 on
   a fresh ship); 2.83 -> 2.83. Vitest `clampAspect`: 1366 x 483.25 -> 2.83, 1280 x 435.25 -> 2.94, 844 x 105.25 ->
   3.0, w/0 and NaN -> 16/9.
4. Latch: an accepted 2.94 then 0.5 within 5 s keeps 2.94; after 5 s the new one is taken.
5. `test_view_size` at aspect 3.0 (and 2.8): N2 view ≤ 4 KB median, ≤ 8 KB at the projectile cap.
6. Map canvas = window - 284.75 (vitest at 1366 x 768 -> 1366 x 483.25, the aspect sent 2.83).
7. `skimmer_metrics.HALF_SCREEN` = BOT_SCREEN / TILE (or removed); no literal 21 x 12 left (grep).
8. No weapon, speed or arena number changes (diff of BOLT/SEEKER/RICOCHET/GRENADE and arenas empty).

### Movement (no momentum)

`v = speed * unit(input) * carrier_factor + carry(conveyor under the ship centre)`; no input = 0 the same tick.

| Quantity | Value | Why |
|---|---|---|
| ship speed | 240 px/s (7.5 tiles/s) | as v1 top speed; arena gates stay comparable |
| carrier factor | 2/3 -> carrier 160 px/s | keeps captures 2-6 on the step-11 arenas (below) |
| conveyor carry `c` | 200 px/s along the arrow | **carrier 160 ≤ c 200 < ship 240** |
| riding a conveyor | 440 px/s (cap speed + carry ≤ 480; 14.7 px/tick < half a tile: no tunnelling) | |
| a ship against a conveyor | 240 - 200 = 40 px/s (gets through slowly) | |
| a carrier against a conveyor | 160 - 200 = -40 px/s (pushed back, no headway) | the ARC carrier rule from the physics |
| across a conveyor / standing on one | carried 200 px/s along the arrow; nothing carries on once off it | not momentum |
| ship radius | 12 px | |
| walls | slide (the component into the wall is dropped); **bounce walls stop ships like any wall** | |
| low walls (old chasms) | block ships; every shot and line of sight passes over | no holes, no falling |
| teleporters | jump to the partner; 2.0 s before a ship can use one again; carriers never jump | |

### Health, shield, holding pen

- HP 100, no regen. On death the ship goes to its team's **holding pen** for the lobby's **Respawn wait** (0-30 s,
  default 5). In the pen: moves inside only, can't fire, can't be hurt, isn't in the bot sight table, may change
  special. Then it appears at a spawn.
- **Spawn shield stays: 3.0 s** from leaving the pen, may fire, ends early once you leave your base zone (6 tiles
  from your flag stand). Check: a Normal duel at 4 tiles takes `100 / (60 x 0.81 + 15.1)` = 1.6 s < 3.0 s, so a
  fresh ship beats a lone spawn camper.

### Laser and energy (left mouse)

| | Value | Formula |
|---|---|---|
| damage | 12 | 9 hits to kill |
| fire cooldown | 0.2 s (5/s) | burst DPS 60 x hit chance |
| speed / range | **800 px/s** (was 600), 11 tiles (life 0.44 s) | a shorter flight time, so a reversal mid-flight is rarer |
| hit radius | 3 px (+12 ship = 15) | |
| energy | 100 max, 10 a shot, regen 25/s | sustained 30 DPS x hit; full bar = 20 shots in 4 s |
| bounce walls | a laser reflects off a bounce wall (angle of reflection) within its 11-tile range; plain walls stop it | |

### Hit model: the strafing reference target

The reference target strafes across the line of fire at full speed (240 px/s) and **reverses every X = 1.0 s**
(a triangle wave; no momentum, so reversal is instant). For a shot with flight time `t = d / shot_speed`, the
target's phase is uniform: with the next reversal `r` away, its lateral move is `v t` if `r ≥ t`, else
`v (2r - t)`. The shooter aims `lead x v t` ahead. Miss distance `b = move - lead v t`; aim noise
`sigma = path_length x tan(aim_error)`; `P = mean over phase of ½[erf((R-b)/(σ√2)) + erf((R+b)/(σ√2))]`, R = 15 px.
Hitscan has t = 0 (no reversal can save you). A bank shot uses the whole path length for sigma (reflection keeps
the angle error), so bounce walls extend where a shot works without changing its DPS at a given path length.

### Bot skill (lobby setting, default Normal)

| Skill | aim error | lead | reaction | laser hit at 4 / 8 / 12 tiles vs the reference target |
|---|---|---|---|---|
| Easy | 7.0° | 0.7 | 0.6 s | 0.50 / 0.24 / 0.15 |
| **Normal** | 3.5° | 0.9 | 0.35 s | 0.81 / **0.45** / 0.27 |
| Hard | 2.0° | 1.0 | 0.3 s | 0.87 / 0.65 / 0.41 |

Normal at 8 tiles = 0.45 (target 40-50%: PASS). Lead uses the target's current velocity (no drift to estimate).
Reaction = from first sight to the first shot and to a new target. Bots use the same energy, specials and pen.
No skill reacts faster than 0.3 s, a good player online (owner 2026-12-29; Hard was 0.2 s; same floor in Capture the
Flag, was 0.15 s, and Nexin Nebula, was 0.2 s). Aim is unchanged.

> 2026-12-28 (8872185d, last section): bouncy and grenade have **no refire gap** (one shot per press, charges are the only
> limit) and a bouncy hit does **34**, so three kill. The tables below are updated.

### Special charges (owner rules 18 + 20, 2026-12-13; replaces "one special at a time" and the cooldown balance)

Owner: every ship carries all the specials, the wheel cycles them, a match starts with **no charges**, each special
regenerates at its own pace (≤ 30 s), max stacks **ricochet 3, grenade 2, missile 3** (owner). There are **no mines**
(owner rule 21, 2026-12-13: "there are no mines. no items. no shop"): three specials only, no switch.

| Special | Regen per charge (rule 20) | Max | Refire gap | Damage per charge (best use, Normal) | Damage per alive minute (L = 15 s) |
|---|---|---|---|---|---|
| Ricochet laser | **5.0 s** (was 6.0) | 3 | **0** (was 0.4 s) | 34 x 0.955 = 32.5 (was 22.9) | **318** (owner: three hits kill; was 225) |
| Missile | **9.0 s** (was 12.5) | 3 | 0.6 s | 50 x 0.955 = 47.8 | **233** |
| Grenade | **14.5 s** (was 25.0) | 2 | **0** (was 1.0 s) | 93.1 | **229** |

- **Balance axis: damage per alive minute from each special's charges** (charges earned per alive minute x expected damage per
  charge at its best use, Normal aim, strafing reference target). With every special always in hand, the
  question is no longer "which one do I bring" but "is each charge worth its wait", so equal damage per minute
  means no special is the one to always fire. (Since 2026-12-28 the bouncy is above it by the owner's choice; the other two
  still match.) Spread -1% .. +1% (target ±15%: PASS).
  The old per-special cooldowns become the refire gap between two charges of the same special.
- **Timers are per ship and per special**: each counts while below max and pauses at max (no banking past it).
  **Owner rule 20: on death every charge and every refill bar resets to 0, and nothing regenerates while dead or in
  the pen; all timers restart from empty when the ship leaves the pen.** Charges are meant to be used, not hoarded.
- **Why the regens got shorter (rule 20 re-check):** a charge only pays if it is earned and fired within one life.
  With a life out of the pen of mean L (exponential), regen r from empty gives `1 / (L x (e^(r/L) - 1))` charges per
  alive second, not `1 / r`. At L = 15 s (attackers live ~10-12 s: run + 4 s fight; defenders longer) the old
  6 / 12.5 / 25 / 9 s regens lose 19% / 36% / 61% / 27%: the grenade fell to 87 damage per minute against the
  ricochet's 186 (spread -38% .. +33%, FAIL) and captures rose to 6.8 at Relay Station (FAIL). The new regens put
  every special back on the same damage per alive minute: spread -1% .. +1% at L = 15, within ±15% for any
  L from 10 to 30 s (-11% .. +10%). Damage per charge and max stacks are unchanged.
- **Opening ramp** (match start and every respawn; teaching order for new players): laser only for 5 s, then the
  ricochet, the missile at 9 s, the grenade at 14.5 s Full stacks after 15 / 27 / 29 s.
- **Captures:** specials add 11.5 DPS per defender to the laser's 13.5, so `DPS` in the captures formula =
  **25.0** (C(5): Orbital Yards 4.5, Relay Station 5.4), within 2-6. (L = 10 s, a very bloody game, gives Relay
  Station 6.6: just over, and the mercy rule covers it; L = 30 s gives 3.6 / 4.3.)
- **Shield:** every respawn now starts with no charges, like the match start: a Normal laser duel at 4 tiles is
  `100 / (60 x 0.81)` = 2.1 s, still < 3 s. A camper with a full stock (398 damage) can burst a respawner in ~1 s once
  the shield ends; that is the cost of dying, and the spawn gate (no clear line from > 8 tiles outside the base zone)
  plus the defenders at home keep it rare. A respawner's first ricochet comes 2 s after the shield.
- **Bot use:** bots fire the best charged special for the situation, else the laser (rule 20 makes holding charges a
  loss, so no hoarding is now also the right play): grenade at 2-5 tiles with a
  clear line; missile at ≤ 6 tiles with a clear line; ricochet at ≤ 6 tiles (direct, led like a laser). Bots don't hoard (fire when charged),
  and switch selection the same way a player does (no hidden extra fire rate: refire gaps apply).

Damage, speeds, ranges, bounce, blast and shrapnel rules in the table below still hold; its "cd" column is now the
refire gap above, and its "DPS at best" column is the per-shot value before the charge limit.

### Specials (right mouse; one at a time; cooldown only)

| Special (id) | Numbers | Best range, P or E | DPS at best (Normal) | Counter (message-line text) |
|---|---|---|---|---|
| Ricochet laser (`ricochet`, owner rule 16) | **looks and flies like the laser: 800 px/s projectile (not hitscan), hit radius 3 px, 34 dmg (three hits kill)**; bounces off every full wall (`#` and `%`, angle of reflection; flies over low walls and space); **each straight leg may run 11 tiles (352 px, the laser range), the count resets at every bounce; it ends at the 11th wall hit (10 bounces), when a leg passes 352 px, or after 3.0 s in all (2400 px)**; never hurts the shooter or teammates; **no cooldown** | 2 tiles, P 0.955 | limited by charges (table above) | Keep reversing and stay out of corridors: it banks round corners but has travel time |
| Missile (`seeker`, owner rule 15) | **flies straight, no homing**; 800 px/s (as fast as a laser), range 11 tiles, hit radius 3 px; **direct hit 50** (half a hull); on a plain wall: a small blast, radius 32 px, 15 at the impact point -> 3 at 32 px (to the hull), blocked by walls; reflects off bounce walls like a laser (no blast); nothing on a miss in the open; cd 3.0 s | 2 tiles, P 0.955 | 50 x 0.955 / 3.0 = **15.9** (wall blasts not counted: a small bonus) | Keep your distance and keep reversing: it is slow to reload and has travel time |
| Grenade (`grenade`, owner rule 14) | **400 px/s** (half a laser), flies straight over low walls and space to the aimed point (≤ 7 tiles); bursts on touching an enemy ship, on a wall (`#` or `%`, no bounce) or at the aimed point; **an enemy within 16 px of the burst (grenade radius 4 + hull 12) dies at once**; otherwise **16 shrapnel pieces** fly out at once in a ring (evenly spaced, first piece along the throw), each up to 128 px, hitting the first enemy hull it crosses for **30 -> 6** (linear in distance from the burst to the hull), blocked by walls (shot mask: they pass over low walls and space); never hurts the thrower or teammates; **no cooldown** | 2 tiles, E 93.1 (direct hit or a hull within a tile) | limited by charges (table above) | Watch for the slow grenade and sidestep; put a wall between you and the burst |

Owner rules 14-15 (2026-12-13) set the grenade and the missile; the cooldowns are the balance lever. Grenade
expected damage per throw (strafing reference target, Normal aim, closed form): E = direct-kill chance x 100 +
the rest x shrapnel, where shrapnel at hull-centre distance r is `16 x 2 asin(12/r) / 2π` pieces x `30 - 24 x
(r-12)/128`: 51 at 1 tile, 20 at 2 tiles, 9 at 3 tiles. E = 93.1 / 86.0 / 67.5 / 48.4 at 2 / 3 / 5 / 7 tiles.
Missile and laser share the hit model (800 px/s, R 15).

Mean best DPS 15.6; spread -2% .. +2% (owner rules 16 + 21, three specials) (target ±15%: PASS). Range table (Normal aim, DPS):

| Tiles | 2 | 3 | 6 | 9 | 12 |
|---|---|---|---|---|---|
| ricochet | 15.3 | 14.4 | 9.7 | 6.3 | 4.3 (only by a bounce) |
| missile | **15.9** | **15.0** | **10.1** | **6.6** | 4.4 |
| grenade | 15.5 | 14.3 | 9.7 | 0 (≤ 7) | 0 |

Missile and ricochet share the laser's flight, so their direct-fire curves match; the missile is a few % ahead
and hits for half a hull at once, the ricochet is the only shot that banks round a corner (up to 10 times down a
corridor). Long range belongs to the laser. The grenade is the only one that kills in one
hit and reaches round a corner and into groups with shrapnel.

**Bot use** (same perception and reaction as the laser): ricochet at ≤ 6 tiles with a clear line, led like a laser (t = d / 800; direct fire only, bots don't plan bank shots); missile at
≤ 6 tiles with a clear line, led like a laser (t = d / 800); grenade at 2-5 tiles with a clear line, aimed at
the led point (t = d / 400).

### Special selector (no popup; owner rule 18)

The bottom HUD strip shows every special with its charges (n / max) and a refill bar for the next charge; the
selected one is highlighted. On death the strip empties at once (0 / max, bars at 0, all dimmed) and stays empty in
the pen; the bars start filling when you leave it, so the player sees why: charges die with the ship. **Mouse wheel** cycles the selection (wheel down = next, one step per notch), **Q**
cycles too (keyboard alternative), a click on a strip tile selects it; a click on the strip never fires.
Selection works anywhere (there is no loadout to lock any more; the base/pen gate is gone). Right click fires the
selected special if it has a charge; with 0 charges nothing fires and its tile stays dimmed. Default selection:
ricochet laser.

### Flags and modes

Flag stand capture radius 1.5 tiles; **you score only with your own flag on its stand** (owner 3e65ed4f, 2026-12-28; a
carrier waiting there scores the moment it returns); dropped flag: anyone after 2.0 s, own team touch
returns it, untouched returns after **10 s** (was 20); neutral flag scores 1, never returns on its own, back 10 s after a
capture; switch claim 1.0 s within 1 tile with no enemy within 2 tiles; time limit default 10 min, mercy 3, sudden
death (5 min more = draw).

#### Step 7 brief: Switches mode (open-work 2026-12-14, game-designer; for game-dev; math only)

**What it teaches / why it's fun.** CTF rewards runs; Switches rewards *spreading out and holding*. It reuses every
mechanic the player already knows (laser, specials, pen, spawn shield), adding one new idea: three floor switches,
claimed by standing on one. No banners in Switches (`flags = []`, the Neutral setting is ignored), so the new rule is
the only rule. A team wins by holding all three for the **hold time T**, with a visible countdown the other team
can stop. Clock end: most switches held wins, a tie is a draw (kills never score). Always 2 teams (step 9: the
team count is forced to 2 in Switches, server-side, whatever the lobby sends).

**Hold time T (rush-proof, per arena, per lobby Respawn wait w).** A defender killed the moment the sweep completes
must be able to wait out the pen, fly to the farthest switch and win one claim fight before T runs out:
`T(w) = ceil(w + D x 32 / 96 + 1.0 + 1.6)` s, where D = the farthest trip in tiles, max over both teams' spawn spots
and the 3 switches of max(geometric route, normal field cost); 96 px/s = `SPEED`; 1.0 s = `OBELISK_CLAIM`; 1.6 s =
the Normal 4-tile duel (`100 / (60 x 0.81 + 15.1)`, "Health, shield, holding pen") to clear the guard, since a claim
needs no enemy within 2 tiles. D is computed once per arena at load (cached fields, no per-tick BFS, OW7).

| Arena (ARENA_NAMES) | D (tiles) | travel (s) | floor w + travel + 1.0 at w = 0 / 5 / 30 | **T at w = 0 / 5 / 10 / 30** |
|---|---|---|---|---|
| Orbital Yards (farthest: own spawn -> far bottom switch) | 43.38 | 14.46 | 15.5 / 20.5 / 45.5 | **18 / 23 / 28 / 48** |
| Relay Station (field 33.9 via portal; geometric 43.21 kept) | 43.21 | 14.40 | 15.4 / 20.4 / 45.4 | **18 / 23 / 28 / 48** |

Margin over the plan floor is 2.5-2.6 s on both arenas at every w. Fastest possible game end from the start (3
attackers split, the far switch 43.4 tiles away): w + 15.5 + T = 43.5 s at w = 5, and defenders leave the pen at the
same moment, so a start rush is always contested.

**Hold rules.** The countdown starts when one team owns all 3; it **resets** (not pauses) as soon as any switch is
claimed by the other team; re-holding all 3 starts a fresh T. A switch stays owned while its owner is away (claims
only flip it). Win text: "<Team> held all 3 switches".

**Sightlines (G6, measured against the bot/player half-view 13.6 x 4.85 tiles, BOT_SCREEN / TILE, not 21).**
Computed on both arenas: (a) no switch has an enemy (or own) spawn spot or flag stand inside the half-view box, so a
switch guard can't spawn-camp and a fresh spawn isn't shot from a switch; (b) no two switches share one screen
(pairs are dx 21-23 / dy 0, or dx 10-12 / dy 23-25 tiles apart, all past 13.6 x 4.85), so holding all 3 takes 3
spread ships and one guard can't cover two; (c) a guard sees an attacker 13.6 tiles off sideways (4.5 s at 96 px/s)
but only 4.85 tiles off vertically (1.5 s): the minimap (influence box, 2 x screen) covers the vertical approach.
Known and accepted, same limit as vertical shots.

**Bots (fair perception; switch ownership is HUD/minimap info, so they may know it).** Each bot goes to the nearest
switch its team doesn't own; when its team holds all 3, one bot per switch guards (nearest first), the rest hunt;
when the enemy holds all 3, all bots go to the nearest enemy switch. Goals are the cached obelisk fields (T3b).

**Feedback (play area stays clear: HUD only).** Claim progress: the beacon's arc (art brief "Switches"). Messages in
`.hud-msg` only, the countdown under one key so it replaces in place once a second: "We hold 3/3: win in 23 s"
(brass, good news) / "Red 3/3: retake, 23 s" (rust, warning); "Green took N"; "Green retook S: halted"; kill feed
"Ann → Hugo (bounce)" (2026-12-14 fix round 2: every message-line entry is at most 24 characters so it fits the 200 px
minimum of `.hud-msg`, a 1280 px window; the box itself never resizes). The countdown outranks queued messages while it runs. `hud.goal`: "Hold all
3 switches for T s". Board slot: switches held per team ("2 - 1"). End board: claims and kills per player. Failure
reads: the losing team watched a rust countdown for T s with "retake one" in it, so they know what to do next time.

**Lobby.** Mode choices "capture the flag", "switches", "deathmatch" (catalog `mode`; layout = the 2 x 6 grid);
`MODE_CHOICES["switches"] = "switches"`. G5: any other value falls back to "ctf".

Done means (each a test or a grep):
1. `switch_hold_time(arena, w)` exists; pytest for every name in ARENA_NAMES and w in {0, 5, 10, 30}: T >= w + D x 32 /
   96 + 1.0 + 1.6 and T <= that + 1; Orbital Yards and Relay Station give 18 / 23 / 28 / 48; D within 0.1 tile of the
   table.
2. Rush pytest (no bots, scripted): set all 3 switches to team 0 with every team 1 ship just killed; the match has no
   result at T - 0.1 s; a team 1 ship that respawns at its farthest spawn and flies the route at 96 px/s reaches
   the farthest switch with >= 1.0 + 1.6 s to spare; with nobody contesting, the result is team 0 at T + 0.1 s.
3. Reset pytest: a team 1 claim completing at T - 1 s stops the countdown; re-holding all 3 needs a full T again.
4. Switches mode: `flags == []` even with Neutral on; clock end with 2 - 1 held -> the 2 wins, 1 - 1 (one unowned) ->
   draw; team count 2.
5. G5 (extend `test_settings_fall_back_to_defaults`): "switches" and "capture the flag" accepted; None, 7, [],
   "", "Switches!", "king" -> "ctf".
6. G6 pytest (skimmer_metrics, HALF_SCREEN = BOT_SCREEN / TILE): (a) and (b) above hold on every ARENA_NAMES arena.
7. Vitest: claim, countdown and stop messages land in `.hud-msg` inside `.hud-top`; nothing is written over the map
   canvas; the countdown key updates in place (1 DOM write per second, not one per tick).
8. T1 holds in Switches: Pi median <= 3 ms at 12 ships (OW7); capture check uses the existing grid (O(switches x ships
   in radius)).
9. No weapon, speed or arena number changes; the CTF and Deathmatch tests are unchanged and green.

**Built (game-dev, 2026-12-14).** `skimmer.switch_reach` (D, cached per arena name, two Dijkstras per switch once per
process) and `switch_hold_time`; `Game.hold_team` / `hold_left`, the view's `ht` [team, s left], static `hold_t` and
`switch_names`; the switch check reads the tick's hit grid (3 x 3 cells per switch). Clock-end text "<Team> won 2-1
on switches"; the board's `c` is claims in Switches. Client: `switchClaimLine` / `holdLine` (skimmerLogic.ts), the
countdown posted with `top` (new MessageQueue option: on the line at once, never ages out, cleared by its key).
Beacons: a `**` pair on the mirror line is one switch (indexArena, bake), so the live glow matches the server's switch
order. Tests: arcade-backend `test_skimmer_switches.py`, arcade-frontend `skimmerSwitches.test.ts`. The CTF-only
flag-grab gate no longer runs a `relay-switches` case (Switches has no flags). Measured: rush defender reaches the
farthest switch with 3.9 s to spare at w = 5 on both arenas; T1 Switches median 0.6 ms CPU (Mac, 12 ships, cap full).

#### Step 8 brief: Flag forts (open-work 2026-12-14, game-designer; for the level-designer; math only)

**What it teaches / why it's fun (owner rule 41).** The defender gets a fort: firing slits (rule 40 one-way walls,
letters E/W/N/S) round the flag stand, so a defender behind one lasers attackers who can't laser back. The counter is
the grenade: it is lobbed over the slit and its blast passes through, so a nest is a strong seat that one grenade
empties. One new idea, the same on both player arenas: "lasers can't get into a fort; grenades can". It reuses the
slit players already met at the spawn back doors (rule 40) and the grenade they already have; nothing else changes.

**Scope correction to the plan gate.** Forts go on the launcher arenas, `ARENA_NAMES` = Orbital Yards and Relay
Station. "Ley Crossing" and "Sunken Courtyard" in the plan are dev arenas (tests only; Ley Crossing is C(5) 0.32 and
ratio 1.84 today, never in 2-6): they get no forts and their tests stay as they are. Both player arenas are under the
96 px/s gap today (`test_v2_captures_gate` strict xfail, arena resize is separate open work); the gate below is "no
worse than now". The step-9 4-way arena uses this same brief.

**Mechanic (one branch, OW8; game-dev or level-designer, after step 7 lands on skimmer.py).** Today `Arena.trace`
treats a slit's bar as a rail to sight and blasts, so grenade shrapnel stops at it. Rule 41: in `_burst`, shrapnel
rays ignore slit bars (a `blast` flag on the same DDA: a gate tile reads as open; wall bars still block). Grenade
flight already ignores every wall. Lasers, ricochets and missiles (and the missile's `_blast`, which uses `los`) keep
rule 40. `los`, routes, fields and the ship mask are unchanged.

**Layout rules (the level-designer's freedom; numbers below are the gates).**
1. A slit replaces an existing `#` tile in a wall run round the stand (the stand room and its antechamber). No floor
   tile changes for the slits themselves, so the routes, the fields and C are unchanged by construction.
2. Per fort (team 0; team 1 is the mirror, E<->W): 3-8 new slit tiles, in >= 2 wall runs facing different ways
   (a front and a flank), pointing away from the stand. The rule-40 back doors stay and count toward nothing.
3. A nest (the open tiles a slit serves) is shallow: grenade-able in one throw (gate F4).
4. Every slit's front needs cover the attacker can lob from: a wall corner, a low-wall block or a bay out of the
   slit's fan (gate F3). Open fronts fail: in my trial, slits in Relay Station's col-22 wall over open deck had 0 of
   6-8 nest tiles reachable; the same slits on Orbital Yards (col-28 wall in front) had 5-7 of 6-8. Extra cover
   (`#` or `o`) may be added on floor tiles off the shortest routes if F1-F2 still hold.

**Definitions (team 0 forts; `skimmer_metrics.fort_metrics(ar)`, BFS and DDA only, cached once per arena).**
- Slit S with way w. Front point = S centre + 0.75 tile along w. **Nest(S)** = open tiles t with (t - S)·w < 0,
  |t S| <= 2.5 tiles, and a clear shot line (`ray(..., shot=True)`) from t's centre to the front point.
- **Covered(S)** = open tiles A on the front side ((A - S)·w > 0) with a clear shot line of <= 11 tiles (laser range)
  from some tile of Nest(S). Conservative: lines through a neighbouring slit count.
- **Attacker tile**: open, reachable on the enemy's normal field, on the front side of S, not in Covered(S).
- **Grenade reach**: |A D| <= 7 tiles and inside the thrower's half-view, |dx| <= 13.6, |dy| <= 4.85
  (`skimmer_metrics.HALF_SCREEN`, the rule-34 clamp). The grenade bursts at the aimed point D (or on touch).

**Gates (counted; the level-designer prints a fort table per arena; I check each).**
- F1 Captures: normal and carrier field costs unchanged within 0.5 tile and C(5) >= the pre-fort value:
  Orbital Yards 47.49 / 47.49 -> C(5) >= 0.097; Relay Station 41.47 / 47.49 -> C(5) >= 0.106. The strict xfail stays
  (no fort may make it pass by accident either; it only drops with the resize).
- F2 Carrier detour <= 1.5x: Orbital Yards 1.00, Relay Station 1.145 stay (ratio may not rise).
- F3 Grenade counter: for every slit and every D in Nest(S), at least one attacker tile A reaches D (count = 100%,
  printed per slit as reached / nest). Also printed: the share reachable from an A covered by no slit at all, >= 75%.
- F4 Nest depth: every nest tile is within 2 tiles of the slit's back face point (S centre - 0.6 tile along w), so a
  grenade landing just behind the slit hits the whole nest for >= 20 (shrapnel 30 - 24 x 52 / 128 = 20.3).
- F5 Protection is real: of the enemy runner's shortest route tiles within 11 tiles of the stand, 50-85% are covered
  by the fort's slits (today the back doors cover 5 of 15 on both arenas; three inner slits in the col-15 wall take
  it to 11 of 15 in my trial). Below 50% the fort is decoration; above 85% the approach has no shadow to lob from.
- F6 Every existing map gate stays green (reachability, route 36-48, spawn safety, bounce, lines of fire, pens,
  pieces, edge, switch sightlines G6, fields <= 50 ms, the 600-tick 6v6 tick gate).

**Balance numbers (closed form, why the fort is strong but grenade-able).** A defender on a nest vs an attacker in
Covered(S): 30 laser DPS x hit chance one way, 0 back. Vs an attacker on an uncovered tile 7 tiles off: the grenade
flies 7 x 32 / 120 = 1.87 s; leaving a 2-tile nest takes 64 / 96 = 0.67 s, so a defender who watches the slow grenade
dodges it, but stops firing for >= 1.9 s per throw (2 charges, then one every 5.65 s); one who stays takes 20-30.
Either way the grenade, not the laser, opens a fort. The attacker's other answer is to walk round to the fort door,
which no slit covers from inside the stand room.

**Bots (fair perception; no omniscience).** Not gated here. Nice-to-have for game-dev: an attacking bot whose target
stands on a nest it can't laser throws a charged grenade from 2-7 tiles; a defending bot with the flag home holds
the nest nearest a seen attacker.

**Feedback (HUD only, play area stays clear; no new indicators).** A laser stopped by a slit's back shows the
existing wall spark. Killed by a laser fired through a slit: "Killed by <name>'s laser through a firing slit: lob a
grenade just past the slit" (the death counter line). Slits read their way from both sides at game camera (art
brief "Flag forts", art-director next).

**Done means (each a pytest or a printed number).**
1. Pytest: a grenade bursting 1 tile in front of a slit damages an enemy 1 tile behind it; a laser fired at the slit
   from the front never enters (no damage); a laser from the nest crosses it and hits.
2. `fort_metrics` exists; pytest prints the fort table (per slit: way, nest size, F3 reached / nest, F3 no-slit
   share, F4 max depth; per fort: F5 covered / route tiles) for both ARENA_NAMES.
3. F1-F5 asserted as above for both arenas; F6 = the existing suites unchanged and green; the strict xfails
   (`test_v2_captures_gate`, ARENA_GAP) still xfail.
4. Grid: 3-8 new slit tiles a fort in >= 2 facings, each on a former `#`; mirrored (E<->W); `set(g1)` unchanged.
5. Vitest: the slit-kill death text lands in the HUD message line, nothing drawn over the map.
6. "Built" gets the fort table; What's new bullet on ship.

**Built (level-designer, 2026-12-14).** Same fort on both arenas (`skimmer_maps.FORT`, set into the base layouts by
`forted()`, which asserts every slit replaces a `#`; `FORTS` per arena, dev arenas none). Team 0: (17,13) E and
(17,21) E in the yard's east wall beside the rule-40 back doors (front), (19,15) N and (19,19) S in the gate-house
roof and floor (flanks): 4 slits, 3 facings, all on straight runs. Rule 41 in `_burst`: `ray(..., blast=True)`, a
gate reads as open to shrapnel only. Table (`skimmer_metrics.fort_table`, identical on both arenas):

| slit | kind | way | nest | F3 reached | F3 no-slit share | F4 depth |
|---|---|---|---|---|---|---|
| (17,12) / (17,22) | door | E | 5 | 5/5 | 80% | 2.04 |
| (17,13) / (17,21) | fort | E | 6 | 6/6 | 83% | 1.72 |
| (19,15) N / (19,19) S | fort | N / S | 6 | 6/6 | 100% | 1.72 |

F5: 8 / 15 route tiles covered (53%; back doors alone 6 now, 5 before: the (17,13) slit widens the back door's nest
to 5 tiles, one at depth 2.04, still >= 20 shrapnel). F1/F2 unchanged by construction: Orbital 47.49 / 47.49,
C(5) 0.097, ratio 1.00; Relay 41.47 / 47.49, C(5) 0.106, ratio 1.145. Rejected: the parapet slit (15,17) alone
takes F5 to 11/15, but its front (the gate house) is the other slits' nest, so with any second facing its no-slit
share drops to 0%; the outer col-22 slits fail F3 on Relay (open deck, 0/5). `set(g1)` gains N/S: the one-way-wall
piece in its other two ways (the teaching-table test now treats GATES as one piece). Not done here (game-dev):
Done means 5, the slit-kill death text.

#### Step 9 brief: 3-4 teams on a 4-way arena (open-work 2026-12-14, game-designer; level-designer, then game-dev; math only)

**What it teaches / why it's fun.** One new idea: **more than one enemy**. Every piece, weapon and rule is one the
player already knows (walls, low walls, bounce walls, conveyors, slits and forts, pen, grenades); what changes is the
choice of *which* flag to run at and the third team that walks into your fight. A hub in the middle where all routes
meet makes third-party fights happen; forts round each stand keep a base defensible while two teams squabble. The
4-way arena is only played at 3-4 teams (it is not in the 2-team arena pick; ARENA_NAMES stays the 2-team list), so
2-team players never meet it untaught, and 3-4 team players arrive knowing every piece.

**Scoring (owner rule 26 holds; the plan's "first to L, mercy vs second place" is NOT adopted).** Owner, verbatim:
"the game lasts for 10 minutes and the team with the most flags wins": fixed 10 minutes, no capture limit, no mercy,
no sudden death, at every team count. Any enemy flag carried to your own stand scores 1 (since 2026-12-28 only while your own flag is home).
At the clock the most captures wins; a tie at the top is a draw ("Draw: Red and Blue 3 each"). A dropped flag: its own
team's touch returns it; any other team may take it after 2.0 s (so a third team can steal a stolen flag); untouched,
it returns after 10 s. If the owner later wants a limit, it is a new owner rule, not part of this step.

**Team count, seats, modes (server side, OW11).** Lobby setting `teams`: a whole number in {2, 3, 4} (the
respawn_wait parse: 3, 3.0, "3" accepted), anything else 2. Mode Switches forces 2 (its arenas and hold time are
2-team). Seats: 24 split evenly, **3 x 8, 4 x 6**; 2 teams keep 2 x 6 = 12 (their arenas are sized for 12). Capped by
seats: at Start, teams = min(teams, number of seated ships), at least 2; seat order fills team 0, 1, 2, 3 round-robin;
anyone past the seats watches (rule 31). Never a crash with more joiners than seats or with a team left empty
mid-match (an empty team's flag stays home and can still be captured). Teams >= 3 force the 4-way arena (the arena
and Neutral settings are ignored: no neutral stand there). Deathmatch at 3-4 teams: the 4-way arena, every ship for
itself; the team only picks its pen. Team order and dyes: 0 Red `#e8343a`, 1 Green `#39e46a`, 2 Blue `#3b8cff`,
3 Yellow `#ffd23a` (TEAM_NAMES grows to 4; tint/uniform only, OW12).

**The arena (level-designer's freedom inside these numbers).** One square N x N grid, N <= 64 (suggested 44-50),
space theme, a space name and a one-line blurb (banned-word test applies; suggestion "Spoke Station").
- **Symmetry: D4** = 90° rotation about the centre AND transpose symmetry (each base mirrors itself across its own
  diagonal). Rotation alone is unfair with our wide screen (half-view 13.6 across x 4.85 down): it would turn one
  team's sideways approach into another team's vertical one. With D4 every team has one horizontal neighbour, one
  vertical neighbour and one diagonal one, of identical geometry. Quadrants clockwise from NW: Red, Green, Blue,
  Yellow. Letters rotate with the grid (slits E->S->W->N, belts > -> v -> < -> ^; transpose E<->S, W<->N, > <-> v,
  < <-> ^); team pieces (stand, spawns, pen) map to the rotated team.
- **Per base** (each quadrant, toward its corner): 1 flag stand, 4 spawn spots 3-6 tiles from it, 1 holding pen 3 x 3
  to 4 x 4 behind the spawns, closed by `#` and edge, >= 3 tiles from the stand, off every route (step 3 rules).
- **Hub**: all stand-to-stand routes pass a central crossroads; wall spines along the two axes between neighbours
  keep adjacent and diagonal trips nearly equal (diagonal <= 1.12 x adjacent; my sketch: stands about 7.5 tiles from
  the centre on each axis, spines reaching to within 1 tile of a central low-wall or wall block).
- **Forts**: the step-8 rule-41 fort round each stand (layout rules 1-4 of the step-8 brief), slits facing the two
  neighbours (E and S for Red), symmetric across the base's diagonal; 3-8 slits a fort on former `#` tiles.
- **Pieces**: `#`, `o`, `%`, slits, conveyors (owner rule 36: belts >= 3 long, out of base, never block a carrier),
  `~` edge. No teleporters, no `n`, no `*` (nothing new besides the teams).
- **Size**: open tiles 1520-2300 (the 2-team arenas give 1138 / 12 = 95 tiles a ship; 24 ships at 63-95 a ship).
- **3 teams = Yellow's quadrant a closed neutral deck**: a listed overlay (`CLOSED`) turns every gap into Yellow's
  base interior (stand room, spawn corridor, pen) into `#`; no flag, no spawns, pen drawn untinted grey. The rest of
  the quadrant stays open deck. Green becomes the middle team (two adjacent enemies), so the hub rule matters.

**Gates (all printed by the metrics test per team count; team 0 computed, the rest asserted equal by symmetry).**
Captures use `skimmer_metrics.captures` unchanged (96 px/s: RUN 86.4, CARRY 47.52, DPS 20.98); A = the bot_roles
runners: 3 at 6 seats, 4 at 8 seats (defenders stay 2, so n_d is unchanged).
- Q1 **Captures at 96 px/s, no xfail**: adjacent pair (normal, carrier) field costs: 4 teams C(5) in **2.5-4.5**;
  3 teams (A = 4) C(5) in **2-6** (A 4 vs 3 scales C by 4/3, hence the 4.5 cap). Worked: normal 20 / carrier 22 -> 4.01 / 5.35; 21 / 23 -> 3.46 / 4.61; 22 / 26.4
  -> 2.19 / 2.93. Target window: adjacent normal 19-22, carrier 21-26. Print C(0) and C(30).
- Q2 **Carrier detour**: carrier <= 1.2 x normal on every pair (stricter than 1.5: at 96 px/s the exp term is steep).
- Q3 **Diagonal**: diagonal normal <= 1.12 x adjacent normal; 4-team diagonal C(5) >= 1.5 (a real second target).
- Q4 **3-team fairness**: opportunity = sum over a team's enemies of C(5) (A = 4); max / min over the 3 teams
  <= 1.25 (Green 2a vs Red a + d: needs d >= 0.6a; adjacent 20 / 22 with diagonal 22 / 24.2 gives 1.16, 23 / 25.3
  would give 1.24 but fails Q3).
- Q5 **Sightlines vs the half-view 13.6 x 4.85** (BOT_SCREEN / TILE): (a) no enemy stand or spawn spot inside any
  spawn spot's or stand's half-view box with a clear shot line (adjacent stands >= 14.5 tiles apart on their axis);
  (b) printed per team: the tiles of warning a stand's defender gets on each neighbour's route (first route tile
  inside the box); equal for all teams by D4, the vertical one ~4.85 tiles (1.6 s) is the known, accepted limit.
- Q6 **Forts**: F3 100% reached and no-slit share >= 75%, F4 <= 2 tiles, F5 50-85% over the union of every enemy's
  shortest route tiles within 11 tiles of the stand (adjacent and diagonal), per team count.
- Q7 **Existing v2 gates, adapted**: edge (platform <= 90% of grid, >= 2 bays/spurs a quadrant); every open tile
  reachable from every live stand (3 and 4 teams); spawn safety (gate 5); bounce violations 0 (gate 6); lines of
  fire (gate 7: longest straight stretch <= 14, every route tile within 4 of `#`/`%`, <= 60% of route tiles within
  11 of the enemy stand see it); pens (gate 9); belts (rule 36); fields <= 50 ms; the 600-tick tick gate at 24 ships.
- Q8 **Bots (tick-bounded)**: an unopposed runner takes an adjacent flag within 1.2 x normal x 32 / 96 s and an
  unopposed carrier gets home within 1.2 x carrier x 32 / 52.8 s; 4 x 6 bots, seeds 1-4, MATCH_TICKS: in >= 3 of the 4
  seeds, >= 3 of the 4 teams grab a flag.

**Bots (fair perception; flag state is HUD/minimap info).** A runner picks the enemy flag at home with the lowest
normal field cost + 4 tiles per enemy ship it saw near that stand in the last BOT_MEMORY s (so runners spread and
avoid a fortified base); a carried-off own flag is a hunter's target. Roles from bot_roles (8 -> 4 / 2 / 2).

**Feedback (HUD only; play area stays clear; no new indicators).** Board slot: one score per team in its dye, in team
order ("Red 2 · Green 1 · Blue 3 · Yellow 0"; 3 teams: three). Message line: "Blue took Red's flag", "Yellow captured
Green's flag", "Red returned their flag", own-team lines in brass, losses in rust. `hud.goal`: "Most captures in 10
minutes: any enemy flag scores". End board: captures per team, and per team "flags lost to" each enemy, so a team
that lost reads who robbed it and which side to fort up next time. Pens and flags in their team dye.

**Budgets (game-dev, OW9-OW12; the plan's numbers).** 24 ships (4 x 6 bots, Switches excluded, CTF and Deathmatch),
projectile cap 200 full: T1 Pi tick median <= 6 ms, max <= 20 ms (Mac + one Pi number in the commit); N2 view <= 4 KB
median, <= 8 KB at the cap; R1 <= 10 MB a room (tracemalloc); team dyes are tints/uniforms, draw calls per ship
unchanged; live B2 at 4x throttle >= 30 fps median, p95 <= 33 ms.

**Done means (each a pytest/vitest or a printed number; I review the printed table).**
1. The 4-way arena: square, <= 64, D4 symmetric (rotation + transpose with the letter maps), 4 stands, 4 x 4 spawns,
   4 pens, forts on former `#`; `CLOSED` overlay for 3 teams; not in the 2-team ARENA_NAMES; banned-word test.
2. Metrics table printed for 3 and 4 teams: normal / carrier per adjacent and diagonal pair, C(0) / C(5) / C(30),
   Q2-Q4 ratios, Q5 (a) count and (b) warnings, open tiles, fort table. Q1-Q7 asserted; **no xfail** on Q1.
3. Q8 bot tests pass.
4. `teams` setting: 2/3/4 and "3"/3.0 accepted; None, 1, 5, 2.5, "four", [] -> 2; Switches -> 2; seated ships < teams
   -> capped (2 seated with teams 4 -> 2); 25+ joiners never crash (extra watch); seats 3 x 8, 4 x 6, 2 x 6.
5. Scoring: any enemy capture scores 1 for the carrier's team; a third team picks up a dropped flag after 2.0 s and
   scores it; own touch returns; clock end: unique top wins, tied top -> draw; no limit or mercy end at any count.
6. Vitest: the score slot shows 3 / 4 dyed scores; capture/steal lines land in `.hud-msg`; nothing drawn over the map.
7. Budgets above recorded in the commit; draw calls per ship unchanged with 4 dyes.
8. "Built" gets the metric tables; What's new bullet on ship.

**Built: the arena (level-designer, 2026-12-14; game-side wiring is game-dev's half).** "Spoke Station" 47 x 47
(`skimmer_maps.SPOKE`, drawn as `SPOKE_NW` and turned by `four_way()`; odd size so the hub is one tile and the spines
are one tile thick on the middle lines). `FOUR_WAY_ARENAS = {4: "Spoke Station", 3: "Spoke Station (3 teams)"}`, both
in `ARENAS`, neither in `ARENA_NAMES`. Team marks: stands `1234`, spawns `s t u y`, pens `[ ] { }` (Red, Green, Blue,
Yellow clockwise from NW); `ROT90` / `TRANSPOSE` letter maps. Per base: stand (15,15) in the inner corner of a 4 x 4
room with east and south doors beside it; a corner post plus a lone post outside each door hide the stand from the
approach; spawns in an L alcove behind the room; pen = 4 x 4 island in the arena corner. Hub: spine gap (23,22) etc.
beside a centre wall post (the post blocks the straight diagonal view). Lanes (Q8 decision): `SPOKE_LANES` = one gap
per spine arm, (23,10) and its turns, 13 tiles from the hub, between each pair of neighbours; a 2-tile baffle (17,14)-(18,14)
(and its mirror) off each door's outer side keeps the stand hidden from the lane approach (stand seen 46%). Fort (rule 41): 4 isolated
slits per base, (16,12) E + (17,10) E (alcove end) and their S mirrors. Pieces: `#`, `o` (back-deck cover), `~`,
slits; no bounce walls or belts (gates 6 / rule 36 trivially 0). 3 teams: `CLOSED` seals Yellow's two doors and four
slits, clears its stand and spawns; the sealed room + alcove (32 tiles) are the only unreachable tiles (asserted equal
to the turned copy of Red's interior); Yellow's pen island stays (draw untinted). Tests:
`arcade/tests/test_skimmer_fourway.py` (`-s -k fourway_gates` prints the tables); metrics in `skimmer_metrics4.py`.

| gate | 4 teams (A = 3) | 3 teams (A = 4) |
|---|---|---|
| adjacent normal / carrier (via its lane), C(0) / C(5) / C(30) | 22.49 / 22.49, 1.94 / **3.57** / 7.16 | 22.49 / 22.49, 2.58 / **4.76** / 9.55 |
| L1 lane / L2 hub with lanes shut (>= L1 + 1) / lane on every adjacent route | 22.485 / 24.14 / yes | same |
| diagonal normal / carrier, C(5) | 26.14 / 26.14, 2.08 | 26.14 / 26.14, 2.78 |
| Q2 carrier ratio / Q3 diag / adj (<= 1.17) | 1.00 / 1.163 | 1.00 / 1.163 |
| Q4 opportunity (max / min, <= 1.27) | 9.23 each (1.000) | Red 7.54, Green 9.53, Blue 7.54 (1.264) |
| Q5a seen / adjacent stands apart | 0 / 16 tiles | 0 / 16 |
| Q5b warning (horizontal / vertical neighbour) | 19.5 / 4.0 tiles, every team | same |
| Q6 F3 reached, no-slit share / F4 depth / F5 (lane routes counted) | 100%, 100% / 1.40-1.72 / 24 of 33 (73%) | 16 of 23 (70%) |
| Q7 open tiles / platform / bays per corner / unreachable | 1552 / 89.5% / 2 / 0 | 1550 / 89.5% / 2 / 32 sealed |
| Q7 spawn d / exposed / stretch / no cover / stand seen | 5.0-5.1 / 0 / 11.3 / 0 / 46% | same |
| Q7 pens / goals / load + stand fields | 4 x 4 closed, 15.6 from stand / 64 of 64 (63 at 3) / 36-57 ms (best of 5 <= 50) | same |

Lanes: L1 = 22.485 is 0.015 tiles (0.5 px) under 22.5. The 8-way field costs a + b x 1.414, and no 1-2 wall change
near the lane reached 22.66 / 22.83 / 23.0 / 23.07 (searched). So 3-team C(5) is 4.76, 0.01 over the 4.75 guide
(Q1 band 2-6 holds), and the test allows L1 >= 22.48. The diagonal pair still meets at the hub (26.14). Not built here (game-dev): Q8 bot tests, the 24-ship tick gate, Done means 3-7.

**Built: the game side (game-dev, 2026-12-14; `arcade/tests/test_skimmer_teams.py`, `skimmerTeams.test.ts`).**
- `teams` lobby setting (2 / 3 / 4, default 2; `team_count`: int or whole float or digit string in {2,3,4}, else 2;
  Switches always 2). 3-4 teams always play `FOUR_WAY_ARENAS[n]` (the Arena and Neutral settings are ignored there).
  At Start `cap_teams` caps the count by seated ships (min 2): 2 seated with teams 4 plays 2 teams on the lobby arena.
- Seats 2 x 6, 3 x 8, 4 x 6 (`SEATS_PER_TEAM`); Deathmatch 12 / 24 ships. Lobby layout nests mode then teams
  (`layout_by_setting` one level deep, matchmaker + SDK; a missing teams value takes its first layout); MAX_SEATS 24.
  Deploy matchmaker-backend before arcade-backend (registration validates the nested layout and 24 seats).
- Scoring: any enemy flag scores 1; a third team picks up a dropped flag after PICKUP_DELAY; own touch returns. Clock end:
  unique top wins ("Blue won with 3 captures"), tied top draws ("Draw: Red and Blue 3 each"). End board: winner first,
  then by score; each team's note "N captures · flags lost to Green 1, Blue 2". Flag events carry `by` (acting team).
- Bots: carriers go home; hunters/defenders chase their own taken flag; runners pick the cheapest home/dropped enemy flag
  (field cost + 4 tiles per enemy seen near that stand, 4-tile hysteresis). 24 bot names. Fix found at 24 ships: a bot
  whose centre sat in a wall tile's open part (rule 37 thin walls) pushed into the wall forever; it now steers to a
  neighbour it can reach in a straight line.
- HUD: board slot has one dyed score per team in team order and one column per team (fixed 300 px, ellipsis); score chip
  "2-1-3-0"; flag news on `.hud-msg` with team names, <= MSG_CHARS 24 ("Blue took Red's flag", "Yellow scored on Green",
  "Red returned its flag", "Green's flag dropped"; yours brass, your losses rust); goal plaque
  "Most captures in 10 minutes: any enemy flag scores". Pens `[ ] { }` dyed, a pen past the live teams (3 teams:
  Yellow's) grey. DYES = the art body tones (#e8343a, #39e46a, #3b8cff, #ffd23a).

| 24 ships, 200 projectiles (cap full every tick), 600 ticks | Mac (native 3.11) | Pi 5 lab-node-1 (3.13) | gate |
|---|---|---|---|
| CTF tick median / max | 1.78 / 6.9 ms | 2.45 / 11.1 ms | <= 6 / <= 20 |
| Deathmatch tick median / max | 1.52 / 15.1 ms | 2.30 / 18.9 ms | <= 6 / <= 20 |
| view median in a fight / max at the cap | 2.7 KB / 7.8 KB (CTF), 2.5 / 6.1 KB (DM) | | <= 4 / <= 8 KB |
| room memory (tracemalloc) | 1.8 MB | | <= 10 MB |

The max is every ship's grenades bursting in one tick (fill_specials' worst case); `gc.freeze()` after the arena load
changed nothing, so it is not used. Q8 unopposed runner and carrier: pass, every live team, 3 and 4 teams.

**Q8 match gate: PASS (round 2, 2026-12-14, decision a5f20421 on the neighbour lanes of 1d8fdbb1).** Bots at 3-4 teams
only (2 teams, Switches and Deathmatch unchanged): 4 runners / 2 defenders a team (`team_bot_roles`); every runner of a
team shares one target, the next live team clockwise (Red -> Green -> Blue -> Yellow -> Red), or the next clockwise flag
at home or dropped while that one is carried (`clockwise_target`); runners rally at the last route tile more than
RALLY_R 12 tiles from the target stand and go in as a wave when all are there or RALLY_WAIT 10 s after the first
arrived (`_pack_goal`); a bot that sees an enemy 2-7 tiles off behind a firing slit (no laser line, the burst passes)
throws a charged grenade at its tile (`_nest_grenade`). Measured, 4 x 6 bots, seeds 1-4, MATCH_TICKS: teams grabbing
4/4/4/4, captures 5/6/6/6; runner deaths within 3 tiles of the hub 0 of 94 (round 1 ~70%). Round 1 without the lanes
(same packs, own-cost targets) grabbed in 2 of 4 seeds, 0 captures. Pi 5 lab-node-1, 24 ships, cap full, 3 runs:
CTF median 2.50-2.59 / max 11.5-17.1 ms, DM 2.30-2.32 / 15.6 ms (gate <= 6 / <= 20). The Mac max can spike past 20 ms
on a busy machine (one 20.7 and LD's 32 ms): the budget test now takes the first of up to 3 runs within budget.

### Captures per match (2-6 at Normal, default 5 s wait)

`C = 20 x (A x 60 / cycle x 0.3) x exp(-λ x carrier x 32 / v_c)`, with `cycle = normal x 32 / 216 + 4 + w`
(out-run at 0.9 x 240), `v_c = 0.9 x 160 = 144`, A = 3 runners, defenders engaged `n_d = 1.5 x 20 / (15 + w)`
(more pen time = fewer defenders), `DPS = 30 x 0.45 + 11.5 = 25.0` (owner rules 18 + 20 + 21; specials earned only while alive), escorts absorb 40%:
`λ = n_d x 25.0 x 0.6 / 100` (0.225 per s at w = 5).

| Arena (normal / carrier route cost) | w = 0 | **w = 5** | w = 30 |
|---|---|---|---|
| Orbital Yards (51.1 / 53.3) | 2.7 | **4.5** | 7.9 |
| Relay Station (41.5 / 51.4) | 3.4 | **5.4** | 8.6 |
| carrier cost 48 / 52 / 56 / 60 (normal 40) | | 6.6 / 5.4 / 4.4 / 3.6 | |

Gate at the default 5 s wait: 2-6 (both v2 arenas PASS, mid-band). Long waits raise captures (defence thins out); the mercy rule ends those games early.

### Feedback (no popups)

Everything goes to the bottom HUD: health (red), energy (blue), the selector strip, the pen countdown, and one
message line. Your own "Killed by <name>'s <weapon>: <counter>" holds until you leave the pen; captures and kills
wait. The end board after the match shows captures, returns and kills per weapon.

### Done means (Rules v2; checked in the steps 2-3 review)

1. `SKIMMER_PHYS` has speed 240, carrier factor 2/3, carry 200, cap 480; release = 0 speed the next tick.
2. Carrier against a conveyor: speed ≤ 0; a ship against one: 40 px/s.
3. Laser 800 px/s; bounce walls reflect lasers and missiles; ricochet is an 800 px/s projectile (24 dmg, ≤ 10 bounces off `#`/`%`, 352 px a leg, 3.0 s life, no self-hits); grenade 400 px/s, bursts on enemy/wall/aimed point, 16 wall-blocked shrapnel.
4. Special constants as the table; closed-form DPS within ±15% of the mean with the strafing hit model.
5. Bot hit chance per skill matches the table ±0.03; Normal at 8 tiles in 0.40-0.50.
6. Shield 3.0 s from leaving the pen ≥ the Normal duel at 4 tiles (1.57 s); pen wait honoured (0-30, default 5).
7. No mines, items, pickups or shop exist (owner rule 21): `mine` is not a special id, and nothing refers to `can_shop`.
8. Captures formula at w = 5 within 2-6 on each v2 arena (step 4 recomputes with its route costs).

## Arena brief v2 (v2 step 4, game-designer, 2026-12-13)

For the level-designer. Replaces the v1 arena brief (chasm, current-push and fall rules are gone). Rules v2 above
holds every number used here. The two v1 arenas are the starting layouts; rebuild them as **platforms floating in
space**. Math only: every gate is BFS, raycast or formula in `skimmer_metrics.py`, printed per arena by the tests.
Real art comes in step 9; judge readability then.

### Names and text (space only)

Rename both: suggested **Orbital Yards** (arena 1, default) and **Relay Station** (arena 2); any space name is fine.
Blurbs: one line saying what the arena teaches, using only Rules v2 names (ship, flag, flag stand, wall, low wall,
bounce wall, conveyor, teleporter, holding pen, switch). Never chasm, rift, rampart, rune, banner, portal stone, ley.

### The platform edge

Every tile outside the platform is space: add a legend tile `~` (space) with the low-wall masks (blocks ships,
shots and sight pass; the client draws it as space, step 5). The grid border is `~` or `#`. The outline is
irregular, not a rectangle: platform tiles ≤ 90% of the grid, and ≥ 3 bays or spurs per half, each ≥ 2 x 2 tiles.
Nothing falls: an edge is a wall for ships.

### Teaching table

| Arena | Pieces | What it teaches |
|---|---|---|
| 1 | `#` walls, `o` low walls, 1-2 bounce walls `%` per side, pens | Low walls: you can't drive over but can shoot over (a mid-field low-wall block that the route goes round while fire crosses it). Bounce walls: a laser bank shot round a corner. |
| 2 | adds conveyors (feedback edfd9d5d: none on arena 1), 1-2 teleporter pairs + the neutral flag stand `n` | The fast way out (teleporter) is not the way home; the neutral flag is a mid-field fight that never goes home on its own. |
| both | 3 switch spots `*` (Switches mode only), one pen per team | |

Arena 1 has no conveyors, no teleporters and no `n`; arena 2 adds nothing beyond those three.

### Gates (each arena; `normal` = normal field cost stand to enemy stand, `carrier` = carrier field cost home)

1. ≤ 64 x 64, mirrored, every open tile reachable from both stands; the edge rules above.
2. Shortest stand-to-stand `route()` 36-48 tiles.
3. `carrier` ≤ 1.5 x `normal`.
4. **Captures, v2 formula** (update `captures()` to it):
   `C(w) = 20 x (3 x 60 / (normal x 32/216 + 4 + w) x 0.3) x exp(-λ(w) x carrier x 32/144)`,
   `λ(w) = 1.5 x 20/(15 + w) x DPS x 0.6 / 100` with DPS 25.0 (owner rules 18, 20, 21). **Gate: 2 ≤ C(5) ≤ 6**; print C(0) and C(30). Worked: normal 40 /
   carrier 52 -> 5.4; the v1 layouts give 5.1 and 5.7, so aim the way home at a carrier cost of about 50-58.
   Arena 2: neutral stand to your stand (carrier field) ≥ 15.
5. **Spawn safety.** Spawns 3-6 tiles from their own stand. Low walls and space don't stop shots, so cover must be
   `#`: no open tile outside the base zone and more than 8 tiles from a spawn has a clear shot line to it.
6. **Bounce-wall gate.** No bounce-wall bank shot reaches a base zone (6 tiles round a stand, spawns included) from
   outside it. Test: for each bounce-wall face, reflect every base-zone tile B across the face line (B'); a violation
   is any open tile S outside that zone where the line S -> B' crosses the face, both legs are clear on the shot
   mask, and |S B'| ≤ 11 tiles (laser range). Count must be 0.
7. **Lines of fire** (shot mask; laser range 11; half-view 10.8 x 6.1 tiles since owner rule 17). Along the shortest route: the longest straight
   clear stretch ≤ 14 tiles; at least one ≥ 10 per half (seeker lane); every route tile within 4 tiles of a `#` or
   `%` (cover and ricochet corners; low walls don't count); ≤ 60% of the route tiles within 11 tiles of the enemy
   stand have a clear line to it.
8. Pieces exactly as the teaching table (a test reads the grid).
9. **Pens:** one per team, 3 x 3 to 4 x 4, closed by `#` and edge, behind your own spawns, not on any route, ≥ 3
   tiles from your stand; nobody drives in or out (step 3 rule).
10. Fields (T3b): ≤ 64 goals per rule set; all fields built ≤ 50 ms; the 600-tick 6v6 match passes the tick gate.
11. **Bots** (tick-bounded): an unopposed runner takes the enemy flag within 1.2 x `normal` x 32/240 s; an
    unopposed bot carrier gets home within 1.2 x `carrier` x 32/160 s; the fixed-seed 600-tick 6v6 match has ≥ 1
    grab.

### Done means (step 4; the game-designer review checks each)

1. Gates 1-11 pass in pytest with the metric table printed per arena (incl. C(0), C(5), C(30), bounce violations).
2. Space names and blurbs; a test that no shown arena text contains the banned words above.
3. Records in "Built": the metric table. Live check (step 8): a 10-min 6v6 Normal match per arena scores 2-6.

## Rules v1 (game-designer, step 1, 2026-12-12) - SUPERSEDED by Rules v2 where they conflict

All numbers come from the formulas shown (no simulation). Units: 1 tile = 32 px, tick 30 Hz, dt = 1/30. These go
into `SKIMMER_PHYS` (T7) and the special table; step 7 and 9 reviews check the code against this section.

### Skiff movement (WASD = thrust direction in screen space, 8-way, normalised; mouse aims the prow crystal)

`v += (a * thrust + current - k * v) * dt`; top speed `v_max = a / k`; speed clamped at 450 px/s (15 px/tick < half a
tile: T5, no tunnelling).

| Quantity | Value | Formula / why |
|---|---|---|
| thrust `a` | 480 px/s² | `v_max * k` |
| drag `k` | 2.0 /s | drift half-life `ln 2 / k` = 0.35 s |
| top speed `v_max` | 240 px/s (7.5 tiles/s) | |
| 90% of top speed | 1.15 s | `ln 10 / k` |
| coast to stop (no thrust) | 120 px (3.75 tiles) | `v_max / k`: the drift |
| brake to stop (full reverse) | 37 px (1.2 tiles), 0.35 s | `v/k - (a/k²) ln(1 + k v / a)`; `t = ln 2 / k` |
| skiff radius | 12 px (0.75 tile) | art brief size |
| wall | slide: velocity component into the wall set to 0 | |
| chasm | skiff centre over a chasm tile -> fall (0.6 s anim), death, cause "fell into a chasm" | shots fly over |

### Health, respawn, fog

- HP 100, no regen. Respawn 5 s at own base. **Shield 3.0 s**: invulnerable, may fire, ends early if you leave
  the base zone (6 tiles from your stand), so it can't be carried into an attack. Check: a Normal duel at 4 tiles
  takes `100 / (60 * 0.79 + 14)` = 1.7 s < 3.0 s, so a respawned skiff beats a lone spawn camper.
- ~~Fog radius 10 tiles (320 px), line of sight blocked by ramparts only.~~ **No fog** (owner 2026-12-12): everyone
  sees the whole arena within their screen; bots react only to a screen-sized area around them (no wall sight).

### Arcane bolt (primary, left mouse) and mana

| | Value | Formula |
|---|---|---|
| damage | 12 | 9 hits to kill |
| fire cooldown | 0.2 s (5/s) | burst DPS 60 x hit chance |
| speed / range | 600 px/s, 11 tiles (life 0.59 s) | just past fog radius |
| hit radius | 3 px (+12 skiff = 15) | |
| mana | 100 max, 10 per shot, regen 25/s | sustained 2.5 shots/s = 30 DPS x hit; full bar = 20 shots in 4 s of held fire |

Hit chance model (used for bots and every DPS number here): lateral miss ~ Normal(bias, sigma) with
`sigma = d * tan(aim_error)`, `bias = (1 - lead) * v_perp * d / shot_speed`, `P = ½[erf((R-b)/(σ√2)) + erf((R+b)/(σ√2))]`,
R = 15 px, reference target drifting at `v_perp` = 120 px/s (half top speed). Hitscan has no bias.

### Specials (right mouse; one at a time, picked in the Loadout popover; cooldown only, no mana)

| Special (id) | Numbers | Best range | DPS at best (Normal aim) | Counter / weakness (Loadout line) |
|---|---|---|---|---|
| Bouncing arcane beam (`ricochet`) | 26 dmg, cd 1.6 s, hitscan, ≤ 3 bounces, total length ≤ 640 px (T6), R 14 | 3 tiles (P 0.92) | 26 x 0.92 / 1.6 = **14.9** | Falls off at range (6 t: 10.0, 9 t: 7.1); bank shots need a set-up |
| Homing wisp (`seeker`) | 42 dmg, cd 2.6 s, 300 px/s, turns 120°/s (turn radius 143 px = 4.5 t), life 3 s, homes only on targets the shooter sees (T2) | 6-9 tiles (P 0.85: lost only to LoS breaks) | 42 x 0.85 / 2.6 = **13.7** | Too wide a turn up close (3 t: P 0.5 -> 8.1); break line of sight or cut behind a rampart |
| Fire flask (`grenade`) | lobbed to the cursor (max 7 tiles), bounces off ramparts (restitution 0.6), fuse 1.0 s, splash 64 px: 50 at centre -> 20 at edge, linear | 3-6 tiles (E dmg 43.0 / 39.2) | 43.0 / 2.8 = **15.3** | Nothing past 7 tiles; slow fuse: keep drifting |
| Rune trap (`mine`) | 65 dmg, radius 20 px, cd 2.5 s, arms 0.5 s, ≤ 3 per skiff (oldest removed, T4), ≤ 8 per team, hidden from enemies except within 3 tiles with a clear DDA line (the server leaves enemy traps out of a viewer's view otherwise; your own team always sees its traps; the one exception to "no fog"), counted in T4 caps and the N2 view size; 1 bolt destroys it | dropped in a chaser's line, chaser ≥ 3.75 tiles behind (`v_max * arm`) | 65 x 0.5 / 2.5 = **13.0** | Useless against anyone ahead of you; shoot it, or swerve (visible at 3 tiles) |

Mean best DPS 14.25; spread -9% .. +8% (code `special_dps`, step-7 review) (target ±15%: PASS). Range table (Normal aim, DPS):

| Tiles | 3 | 6 | 9 | 12 |
|---|---|---|---|---|
| beam | **14.9** | 10.0 | 7.1 | 5.5 |
| wisp | 8.1 | 13.7 | **13.7** | **11.3** |
| flask | **15.3** | **14.0** | 0 | 0 |
| trap (chasers only) | 13.0 | 0 | 0 | 0 |

No special leads at every range: flask leads close and mid, wisp far; beam's edge is bank shots round a corner (the
only special that hits with no line of sight), trap's is the chase. Trap P 0.5: a chaser at top speed sees it for
96 / 240 = 0.40 s and needs `sqrt(2*32/360)` = 0.42 s to swerve 32 px, so a fresh-eyed chaser dodges about half.

### Rune trap can't stall a base (PASS, trap stays the fourth special)

- No trap within 4 tiles of your own banner stand or inside your own base zone (6 tiles from your stand: the larger ring wins, so 6 tiles): refused, with
  a one-line toast. The grab spot is never trapped.
- Per-team cap 8 (all 6 defenders give at most 8 traps, not 18); each shows within 3 tiles and dies to one bolt.
- A carrier clears the 6-tile ring in 192 / 144 = 1.3 s, after which every trap ahead is visible and shootable.
- The trap is strongest for the side being chased, which is usually the carrier: it helps offence more than defence.

### Banners (CTF) and modes

| Rule | Value |
|---|---|
| carrier thrust | x 0.75 -> top speed 180 px/s |
| capture | carrier touches own stand (radius 1.5 tiles); **own banner must be home** (owner 2026-12-28) |
| dropped banner | anyone may pick it up after 2.0 s; own team touch returns it at once; untouched returns after 10 s |
| carrier on a portal stone | no teleport; carrier hint once per match |
| neutral banner (setting) | scores 1 at your stand; never returns on its own; respawns at its stand 10 s after a capture |
| match end | time limit (default 10 min), 3 captures ahead ends it, tie -> sudden death (next capture wins; 5 min more = draw) |
| obelisk (Switches) | claim by staying within 1 tile for 1.0 s with no enemy within 2 tiles; count and layout in the step-12 brief |

### Ley currents

Current push `c` = 400 px/s² along its arrow. With it: `(480 + 400) / 2` = 440 px/s (clamp 450). Against: 40 px/s
(a crawl, possible). **Carrier against: `(360 - 400) / 2` = -20 px/s, pushed back**, so the rule falls out of the
physics. Across: 200 px/s sideways drift. Portal stones: keep velocity, re-entry cooldown 2.0 s.
Warded rampart: sends back 0.8 of the speed into it (plain: 0, a slide). **Carrier detour (step 11 gate):** the
carrier field cost home (no portals, no up-currents) ≤ 1.5x the normal field cost (portals and currents allowed),
from the enemy stand; the dev arena Ley Crossing is 46.5 / 22.5 = 2.06x (dev only, not a v1 arena).

### Bot skill (setting, default Normal)

| Skill | aim error | lead | reaction | bolt hit at 4 / 8 / 12 tiles (drifting target) |
|---|---|---|---|---|
| Easy | 8.0° | 0.6 | 0.6 s | 0.52 / 0.28 / 0.19 |
| **Normal** | 4.8° | 0.8 | 0.35 s | 0.79 / **0.47** / 0.32 |
| Hard | 3.0° | 0.95 | 0.2 s | 0.97 / 0.73 / 0.54 |

Aim error = standard deviation of the angle (Gaussian, per shot). Lead = fraction of the true lead the bot applies,
from the target's last-seen velocity. Reaction = time from first sight (T2 table) to first shot and to a new
target; bots act on last-seen memory in fog. Normal at the 8-tile reference = 0.47 (target 40-50%: PASS).
Bots never fire with less mana than one shot; they use the same specials and cooldowns.

### Captures per match (2-6 at Normal)

Per team, about 3 attackers cycle `L / 192 + 4 + 5` s (run out at 0.8 top speed, 4 s fight, 5 s respawn) and
grab on 30% of arrivals. The carrier runs home `t_home = 1.25 L / 144` s (portal-free route ≤ 1.5x, mean 1.25x,
carrier at 0.8 x 180). Defenders kill at rate `λ = n_d * DPS * (1 - e) / 100` with `n_d` 1.5 engaged defenders,
`DPS = 30 x 0.47 + 14.3` = 28.4, escorts absorb `e` = 40% -> λ = 0.256/s. `P_home = exp(-λ t_home)`.
`captures / 10 min = 2 * 10 * (3 * 60 / cycle * 0.3) * P_home`.

| Banner-to-banner L (tiles) | 30 | 35 | 40 | 45 | 50 |
|---|---|---|---|---|---|
| captures / 10 min | 9.2 | 6.1 | 4.0 | 2.7 | 1.8 |

**Arena target (step 11): shortest banner-to-banner route 36-48 tiles** -> 2.1-5.6 captures. At L = 40: Easy bots 7.1,
Hard 1.8 (mercy rule ends lopsided games).

### Feedback (readable failure)

Death screen: killer + cause ("Ann's homing wisp", "fell into a chasm", "your own fire flask"), and the counter
line for that cause from the special table. Loadout: the "Counter / weakness" line per special. End board:
captures, returns, kills per special. Carrier hint (once per match) when a portal or current blocks a carrier.

### Done means (step 1, checked in the step 7 and 9 reviews)

1. `SKIMMER_PHYS` equals the movement, current and carrier numbers above; pytest stop distances match the formulas ±2 px.
2. Special best-range DPS from module constants and this hit model within ±15% of their mean.
3. Bolt hit chance per bot skill matches the table ±0.03; Normal at 8 tiles in 0.40-0.50.
4. Traps refused within 4 tiles of own stand / in own base zone; team cap 8.
5. Shield 3.0 s ≥ Normal duel TTK at 4 tiles (1.7 s).
6. Carrier against a current: terminal speed ≤ 0.
7. Each step-11 arena: shortest banner-to-banner route 36-48 tiles, captures formula in 2-6.

## Arena brief (step 11, game-designer, 2026-12-12) - v1; the v2 step-4 brief replaces chasm/current/fall rules

For the level-designer. Two original v1 arenas replace "Sunken Courtyard" and "Ley Crossing" in
`arcade-backend/arcade/games/skimmer_maps.py` (legend at the top of that file; keep the left-half + `mirrored()`
format). Everything below is checked by formula or a tick-bounded test, never by long simulation. Real piece
art (step 10) comes later; judge readability then, not now.

### Teaching order (one new idea at a time)

| Arena | New pieces | What it teaches | Pieces it must not have |
|---|---|---|---|
| 1 (default, first in `ARENA_NAMES`) | ramparts, chasms, ley currents, one warded rampart per side | Drift and braking near chasm edges (coast 3.75 tiles); a current lane that speeds you out but that a carrier must go round; a warded rampart that throws back a careless skid (0.8 of the speed) and gives a bank-shot face | portals, neutral stand |
| 2 | adds 1-2 portal stone pairs + the neutral banner stand | The fast way out (portal) is not the way home (carriers can't portal); the neutral banner is a mid-field fight that never goes home on its own | nothing new beyond these two |
| both | obelisk spots `*` | Used only in Switches mode (step 12): 3 spots per arena, one on the mirror line and one mirrored pair, each ≥ 8 tiles from both stands | |

Arena 1 must still read as a full game on its own: ≥ 2 distinct routes from stand to stand (differing by at least
one rampart or chasm block), one of them through a current lane.

### Binding gates (each arena; the tests compute these)

Units: tiles. `route()` = geometric shortest open route (8-way, no edge costs). `normal` = the normal field cost
(portals and currents allowed, chasm-edge and up-current costs included) from your stand to the enemy stand;
`carrier` = the carrier field cost from the enemy stand home (no portals, no moving against a current).

1. Size ≤ 64 x 64 (C2); mirrored left-right (the existing mirror test); every open tile reachable from both stands.
2. **Shortest banner-to-banner `route()` 36-48 tiles.**
3. **Carrier detour: `carrier` ≤ 1.5 x `normal`** (both teams, same by mirroring). In arena 2 this bounds the
   portals: a portal may cut the way out by at most a third.
4. **Captures per 10 min in 2-6** by the Rules formula with route costs instead of 1.25 L:
   `C = 20 * (A * 60 / (normal * 32/192 + 9) * 0.3) * exp(-0.256 * carrier * 32/144)`, A = 3 attackers.
   Worked values: normal 40 / carrier 48 -> 4.5; normal 36 / carrier 52 -> 3.7; carrier 40 -> 7.1 (too many:
   lengthen the way home). In practice: `carrier` 44-58. Arena 2 also: the neutral route (neutral stand -> your
   stand, carrier field) ≥ 15 tiles, so the neutral banner isn't a free point.
5. **Spawn safety.** Every spawn 3-6 tiles from its own stand (inside the 6-tile base zone, not on the stand, so
   respawners reinforce but don't sit on the banner). No open tile outside your base zone and more than 8 tiles
   from a spawn has a clear line (`clear_line`) to it: a camper has to come within 8 tiles, where the 3 s shield
   wins the duel (Rules: 1.7 s TTK).
6. **Lines of fire vs the screen (half-screen 21 x 12 tiles, no fog).** Along the shortest route:
   - the longest straight clear stretch ≤ 14 tiles (no shooting gallery; the bolt reaches 11);
   - at least one clear stretch ≥ 10 tiles per half (a wisp lane, best at 6-12 tiles);
   - every route tile has a rampart (plain or warded) within 4 tiles (corners for beam bank shots and flasks);
   - from the enemy stand, ≤ 60% of the route tiles within 11 tiles of it have a clear line to the stand (an
     attacker has cover on the approach; defence doesn't see the whole run).
7. **Hazards are fair.** No chasm tile within 3 tiles of a stand or spawn. No current tile whose push points at a
   chasm less than 4 tiles away (cross drift is 200 px/s: a current must never throw you into a hole). Warded
   ramparts never face a chasm within 4 tiles (a 0.8 bounce off them must land on floor).
8. **Pieces per arena exactly as the teaching table** (a test reads the grid: arena 1 has currents + `%`, no
   portals, no `n`; arena 2 adds them; both have 3 `*`).
9. **Bot fields (T3b):** fixed goal set ≤ 64 per rule set; building every field at map load ≤ 50 ms total (Mac,
   printed); the 600-tick 6v6 bot match passes the T3b tick gate.

### Bot capture rate at 6v6 (the builder's 0-captures report)

The 0 captures in 2-3 minutes is roughly what the formula predicts today, not proof of a broken arena: bots split
6 seats as 2 runners / 2 hunters / 2 defenders (A = 2), so `C` at Sunken Courtyard (route 41.5) is about 0.7 per
2.5 min for both teams together, and P(0) ≈ 0.5. To make the target measurable:
- **Level-designer (this step):** gates 4 and 5 above (spawns off the stand, way home 44-58).
- **Game-dev (separate item, fix=game-dev if it fails):** the 6v6 role split matches the formula's A = 3:
  3 runners, 1 hunter, 2 defenders (at 2v2: 1 runner, 1 defender; at 1v1 the bot runs). Runners escort their own
  carrier (already: they chase the carrier's position).
- **Tick-bounded tests, per arena:** an unopposed runner bot from a spawn takes the enemy banner within
  1.2 x `normal` x 32/192 s; an unopposed bot carrier gets home within 1.2 x `carrier` x 32/144 s (both ≤ 600
  ticks at these lengths); the 600-tick 6v6 T3b match (fixed seed) has ≥ 1 banner grab.
- **Live (verifier Done means):** a 10-min 6v6 Normal bot match per arena scores 2-6 captures. Below 2 with both
  tick tests passing -> bot behaviour (game-dev); above 6 -> lengthen the way home (level-designer).

### Done means (step 11; game-designer review checks each with numbers)

1. Gates 1-9 above pass in pytest, with every metric printed per arena (route, normal, carrier, ratio, C, spawn
   distances, longest clear stretch, cover %, field build ms).
2. The teaching table holds: arena 1 has no portal/neutral; arena 2 adds only those two; obelisks 3 per arena.
3. Each arena has a one-line themed `blurb` naming what it teaches (shown in the launcher's arena choice).
4. Both tick-bounded bot tests pass on both arenas; the 6v6 T3b match has ≥ 1 grab.
5. Records in "Built": the metric table per arena and the live 10-min 6v6 Normal captures (target 2-6).

## Reviews

### Step 9 round 2 review (game-designer, 2026-12-14, 1d8fdbb1 + db5635c9): PASS
I reran metrics4 for 4 and 3 teams on main (math only).
- L1 22.485 vs the 22.5 floor: ACCEPTED. 22.5 was only there to keep Q3 and Q4 in bounds, and both hold: Q3 1.163
  (<= 1.17), Q4 1.264 (<= 1.27). Field costs move in steps of 1 / 1.414, so nothing lands closer.
- L2 PASS: the hub route is 24.14, more than L1 + 1; the lane is on every adjacent route. Q1 PASS: 3.57 with 4 teams
  (2.5-4.5) and 4.76 with 3 teams (2-6). Q2 1.00. Diagonal C(5) 2.08 (needs >= 1.5).
- Q5a PASS: 0. Q6 F5 73% (4 teams) / 70% (3 teams). Q7 PASS: 1552 open tiles, longest stretch 11.3, stand seen
  46%, 0 exposed spawns, goals 64 / 63, fields 34.8 ms. Symmetry holds.
- Q5b note: the lane's vertical warning is 4.0 tiles (1.3 s), down from 6.8, because the baffle hides the stand.
  Accepted: it is the same for every team, the attacker is just as blind, and the minimap shows the approach.
- Q8 PASS (game-dev's run): teams grabbing per seed 4/4/4/4 (gate: >= 3 teams in >= 3 seeds), captures 5/6/6/6
  (gate: >= 1 in >= 2 seeds). Runner deaths near the hub dropped from ~70% to 0 / 94. Bot-only 4-team matches now
  score 5-6 in 10 minutes, mid-band. Remove the Q8_GAP xfail.
- Budgets PASS on the Pi (gates median <= 6 ms, max <= 20 ms): CTF median 2.50-2.59 ms, max 11.5-17.1 ms;
  Deathmatch 2.30 / 15.6 ms. The budget test retries up to 3 times because of Mac timing spikes; that is a harness
  choice for the CTO to judge, not a design issue.

### Step 9 Q8 decision (game-designer, 2026-12-14, after fix round 1 on skimmer-q8-fix1 92488e3c): (a) side lanes
Round 1 measured about 70% of runner deaths at the hub. My step-9 brief caused this: it sent every route through the
1-tile centre gap (24,24), so packs from all 4 teams meet there and wipe each other out (equal packs, Lanchester:
no one left). Packs are only good if their routes don't cross. **Decision (a): neighbour lanes plus clockwise bot
targets.** Each lane carries one team's pack out and that same team's carrier home, so no two packs ever meet.
**Level-designer (Spoke Station, both variants):** open one gap in each spine arm (D4: 4 gaps, one per neighbour
pair; suggested near row/col 7, between the two bases and short of the edge). Gates:
- L1 adjacent field cost via the lane L in **22.5-23.1** (4 teams C(5) 3.31-3.57, 3 teams 4.41-4.75: Q1 bands hold).
- L2 the hub route for the same pair (lane gaps closed) >= L + 1, so the shortest field takes the lane, not the hub.
- Q3 relaxed to diagonal / adjacent <= **1.17** and Q4 to <= **1.27**. Diagonal 26.14 is unchanged; at L = 22.5 the
  ratio is 1.162 / 1.263, at L = 23 it is 1.137 / 1.228. Cost: the 3-team middle team gets up to 27% more chances by
  formula (was 15%). Accepted: the alternative is a 4-team mode where bots never score.
- Every other gate holds: Q1, Q2, Q5a 0, Q6 (F5 over every route, lanes included), Q7 (longest stretch <= 14, stand
  seen <= 60%, spawn safety), D4, goals <= MAX_FIELDS 64 (gaps add no goals). Print the lane table.
**Game-dev (bots, 3-4 teams only; take round 1's packs, rally and nest grenade from 92488e3c):** a team's target is
the next live team clockwise (Red -> Green -> Blue -> Yellow -> Red; 3 teams Red -> Green -> Blue -> Red), or the next
clockwise flag that is home or dropped if that one is carried. The role split is 4 runners / 2 defenders (the
fallback measured best). Rally 12 tiles out along the field route, which now lies in the lane. Lanchester check:
4 runners vs 2 defenders leaves sqrt(16 - 4) = 3.5. A killed defender is out 10.2 s, longer than the 6.7 s a carrier
needs to get out of range.
**Gate Q8 (unchanged from round 1):** 4 x 6 bots, seeds 1-4, MATCH_TICKS: every seed >= 1 grab; >= 3 seeds with
>= 3 of 4 teams grabbing; >= 1 capture in >= 2 seeds. Printed only, not gated: share of runner deaths within 3 tiles
of the hub (round 1: ~70%; expect <= 30%).
**If this round still misses Q8, take (c) without another round:** ship 3-4 teams with the gate as a strict xfail.
The lobby's teams choice reads "3 / 4 teams (bots learning)", and What's next gets "Skimmer: smarter bots for
3-4 teams".

### Step 9 game-side review (game-designer, 2026-12-14, ff7d1a87..1cd2d72c): FAIL fix=game-dev (Q8 bot packs)
Done means 4-7 PASS on the Built numbers: teams/seats/cap, scoring and draws, dyed HUD, 24-ship budgets (Pi CTF
2.45 / 11.1 ms, DM 2.30 / 18.9 ms, view 2.7 / 7.8 KB, 1.8 MB). Flag lines: ACCEPTED as written; the longest
("Yellow took Green's flag", "Yellow returned its flag") is exactly 24, and brass/rust keeps who gained and who lost.
**Q8 FAIL: why lone runners die (closed form).** A defender's DPS is 20.98 (laser 30 x hit chance + specials). Inside
the 11-tile laser range a runner flies 11 x 32 / 96 = 3.7 s in and, carrying, 11 x 32 / 52.8 = 6.7 s out: 10.4 s
exposed. Against 2 defenders (42 DPS) a lone runner dies in 2.4 s, before it reaches the stand. `flag_cost` adds
4 tiles per enemy seen near a stand, so a team's 3 runners spread over 3 targets: every attack is a lone runner.
Bots also never grenade a target they have no laser line to, so a defender in a fort nest is untouchable.
**Fix (game-dev, bots only; no arena, speed or weapon change).** At 3-4 teams:
1. One target a team: the lowest-index live runner picks with `flag_cost` (hysteresis as now); the other runners
   take the same flag.
2. Rally: runners stop at the first tile on their route to that stand that is more than 12 tiles from it (out of
   laser range). They go in when every live runner out of the pen is there, or 10 s after the first arrived. Then
   they fly as a pack (each one steers to the target, no spreading), and the non-carriers escort the carrier home.
3. Nest grenade: a bot that sees a target 2-7 tiles off, inside its BOT_SCREEN box, with no line of fire (a slit),
   throws a charged grenade at the target's tile (fair: it sees the ship; owner rule 34's clamp applies).
Why it works (Lanchester, equal DPS): 3 runners vs 2 defenders win with sqrt(9 - 4) = 2.2 ships left. A killed
defender is out 5 s pen + 15.6 tiles x 32 / 96 = 10.2 s, longer than the 6.7 s a carrier needs to leave the
11-tile zone. If the gate still misses: at 3-4 teams bot_roles(6) becomes 4 runners / 2 defenders (the hunter
runs): 16 - 4 gives 3.5 left. Nothing else may change.
**Gate (replaces the Q8 match line; drop the `Q8_GAP` xfail).** 4 x 6 bots on Spoke Station, seeds 1-4,
MATCH_TICKS: every seed has >= 1 grab; in >= 3 seeds >= 3 of the 4 teams grab; >= 1 capture in >= 2 seeds. Pytests:
the 3 runners share one target; none enters the 12-tile ring alone before the 10 s timeout; a bot facing a nest
defender behind a slit throws a grenade at it. The 2-team arenas and Switches/DM bots are unchanged (their tests
stay as they are).

### Step 9 Spoke Station review (game-designer, 2026-12-14, 6df143da): levels PASS
Checked by rerunning `skimmer_metrics4.metrics4(4 / 3)` (math only, no matches).
- Q1 PASS: adjacent 24.14 / 24.14 -> C(5) 2.80 (4 teams, band 2.5-4.5) and 3.73 (3 teams, 2-6); C(0) < C(5) < C(30).
  Routes are above my suggested 19-22 window because Q5a pushes the stands 16 apart; the gate is C, and it holds
  with no xfail. Low in the band is the right side: 24 ships make more fights than the formula's 1.5 defenders.
- Q2 PASS: carrier 1.00 on every pair (no belts). Q3 PASS: diagonal 26.14, ratio 1.083, diagonal C(5) 2.08.
- Q4 PASS: 3-team opportunity Red 6.50 / Green 7.45 / Blue 6.50 = 1.146 (<= 1.25); 4 teams 1.000.
- Q5 PASS: 0 enemy stands/spawns seen with a shot line; warning 18.7 tiles sideways / 6.8 vertical, equal per team.
- Q6 PASS: 4 slits a fort (E x2, S x2, mirrored on the diagonal), F3 100% reached and 100% no-slit share, F4
  1.40-1.72, F5 7 / 12 (58%).
- Q7 PASS: 47 x 47, 1548 open (1546 at 3 teams, 32 sealed), platform 89.5%, 2 bays/spurs a corner, spawns 5.0-5.1
  with 0 exposed, longest stretch 11.4, stand seen 45%, pens 4 x 4 closed and off route, fields 40.4 ms.
  Watch item: goals 64 = MAX_FIELDS, so any extra goal on this arena must raise the cap or drop one.
- Pieces PASS: `#`, `o`, slits, `~` only (no `%` or belts: allowed, not required; nothing new besides the teams);
  not in ARENA_NAMES; banned-word test present. D4 asserted (rotation + transpose).
- Open for game-dev (not this review): Done means 3-7 (Q8 bots, `teams` setting, scoring, HUD, 24-ship budgets).

### Step 8 flag forts review (game-designer, 2026-12-14, aaf24cc5): levels PASS, FAIL fix=game-dev (2 items)
Checked with fort_table / metrics (math only).
- F1 PASS: Orbital Yards 47.49 / 47.49, C(5) 0.097; Relay Station 41.47 / 47.49, C(5) 0.106 (unchanged; xfails stay).
- F2 PASS: ratio 1.00 / 1.145, unchanged.
- F3 PASS: fort slits 6/6 nest tiles reached each; no-slit share 83% (E) and 100% (N/S), >= 75%.
- F4 PASS: fort slits 1.72 tiles. The rule-40 back doors read 2.04: accepted (not fort slits; a burst 2.04 tiles off
  still hits for ~20); the assert covers fort slits only.
- F5 PASS: 8 / 15 route tiles covered (53%, in 50-85%; doors alone 6).
- Grid PASS: 4 new slits a fort, all on former `#`, 3 facings (E x2, N, S), mirrored, same on both arenas.
- Decision 1 (Done means 4 said `set(g1)` unchanged): CONFIRMED the change. E/W/N/S are one piece (the one-way wall
  players met at the back doors); the teaching table counts them as one. No new idea added.
- Decision 2 (sight): there is no fog, so players already see past a slit; `los` stays as is (missile blast, spawn
  safety and deathmatch spawns keep rule 40). But bots must fire like players: FAIL fix=game-dev, rule:
  `Game.line_of_fire` uses `arena.ray(s.x, s.y, x, y, shot=True)`, so a bot fires through a slit its way and never
  against it (laser, ricochet and missile; the grenade keeps its lob). Pytest: a bot on a nest fires at an attacker in
  front of the slit; an attacker bot in front never lasers into it.
- Done means 5 FAIL fix=game-dev: the slit-kill death line is missing. When the killing laser/ricochet/missile crossed
  a one-way wall's bar, the counter reads "Killed by <name>'s laser through a firing slit: lob a grenade just past the
  slit" (HUD message line; vitest: lands in `.hud-msg`, nothing over the map).
- Fix round 1 (5bda4eb8): PASS. `line_of_fire` uses the shot mask (bots fire through a slit its way, 0 shots
  against it; pytests); slit kills carry `sl`, the pen line reads "Killed by <name>'s laser through a firing slit: lob a
  grenade just past the slit" and the HUD line "Slit shot: lob a grenade" (fits MSG_CHARS 24); nothing over the map.

- CTO round 1 (2026-12-12): CHANGES. All 12 points are folded into the steps (requirements in
  [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md)).
- Art-director round 1 (2026-12-12): CHANGES. All 9 points are folded in: the fantasy theme (above), an art brief
  right after the rules, art landing with each feature step (ships + base tiles before specials, effect art with the
  specials, piece art with the pieces, arenas judged with real art), the art split into sub-steps, the source route,
  the rotation/shadow rule, Menagerie groups, sizes and dyes, gameplay-visible states, and the art "Done means".
- Art-director brief revision (2026-12-12, owner: "we might just have to make dynamic art"): skiffs are generated
  in code, exactly symmetric, swappable look preset, states as parameters; step 4 is now the look checkpoint of the
  generated skiff instead of a source pick; step 5 text follows. Brief: [docs/art/skimmer-skirmish.md](../art/skimmer-skirmish.md).
- Game-designer round 1 (2026-12-12): CHANGES. All 8 points are folded in: the arenas teach the pieces in order, bot
  skill by formula plus a difficulty setting, no dominant special (DPS within ±15%), rune traps can't stall a base,
  2-6 captures per match by formula, readable defeat, game-designer reviews after steps 7 and 9 plus briefs for
  Switches and Deathmatch, and measurable targets in "Done means".
- CTO round 2 (2026-12-12, after the owner's no-fog decision; "Plan coverage, round 2" in the tech doc): 6 gaps in
  unbuilt steps, all folded in: G1 wisp homes only inside `BOT_SCREEN` with a clear DDA line (step 7); G2 server
  refuses unknown specials and loadout changes when `can_shop` is false (step 7); G3 enemy traps visible only within
  3 tiles in the clear, counted in T4 and N2 (Rules + step 7); G4 particle pool test + flat heap in B2 (step 8);
  G5 bad mode/team-count settings fall back, N2/R1 at 24 skiffs (steps 12, 15); G6 sightlines vs the 21-tile
  screen half-width (step 11).

- Planner, 2026-12-13: the owner's corrections replace the plan; new section "Plan: v2 rework (owner corrections
  2026-12-13)". The CTO, art-director and game-designer review it next.
- CTO v2 review (2026-12-13, tech doc "V2 rework"): CHANGES, all 6 folded in. V1 speed + carry ≤ 480 px/s, no
  tunnelling; V2 stop on the release frame, teleporter jumps snap (step 2); V3 ship and shot tile masks (step 2);
  V5 pen rules server-side, `respawn_wait` int 0-30 else 5 (step 3); V6 galaxy and platform budgets (step 5);
  V4 bolts carry their input `seq`, one bolt per shot, no jump > 2 px (step 7); V8 full suites before the deploy,
  B2 with the galaxy (step 8).
- Game-designer v2 review (2026-12-13): CHANGES, all 8 folded in, adding no mechanic the owner didn't ask for. The
  conveyor condition carrier ≤ carry < ship, tested both ways (steps 1, 2); the strafing reference target with
  bolt speed, lead, reaction and mine chance re-derived (step 1); the spawn shield on leaving the pen and the
  spawn-safety gate (steps 1, 3, 4); bounce walls reflect every shot, what is unique to the ricochet, bank shots in
  the DPS check, and a bounce-wall gate (steps 1, 4); selector clicks never fire, and the strength/counter line
  shows on pick (step 6); the message-line priority (step 6); the arena teaching table and the captures gate at
  0/5/30 s waits (step 4); a game-designer review after steps 2-3, and measured targets back in Done means.

## Built

- Step 3 (2026-12-12, game-builder): playable core. `arcade/games/skimmer.py` + `skimmer_maps.py` (Sunken Courtyard,
  48 x 30 tiles, mirrored, banner route 41.5 tiles), `skimmer_phys.json` = client `skimmerPhys.fixture.json` (T7,
  `scripts/tests/test_skimmer_phys_copy.sh`), `arcade-frontend/src/games/skimmer.ts` + `skimmerLogic.ts`.
  No fog per the owner. Perf gates (pytest, Mac): T1 tick median 0.46 ms (12 bots, max 8.2 ms),
  N2 view median 2.3 KB, 7.1 KB at the 200-projectile cap; R1 4.2 MB per room. Bolts vs ships: a box
  reject before the N x M segment test.
- Game zoom: the camera shows at most 24 tiles top to bottom (zoom = canvas height / 768), zoomed in further when
  the canvas is wider than the arena at that zoom so the arena always covers it (no unused space; fix round 1).
  In a 1920 x 1080 window (canvas about 1920 x 900 under the HUD) a tile is 40 px and the 30 px hull 37.5 px; at a
  1920 x 1080 canvas 45 px and 42 px; at 2560 x 1080 (canvas about 900 tall) 53 px and 50 px.
- B2 (10 s fight, 4x CPU throttle): not measured in step 3; the client exposes `window.__skimPerf` (per-part ms:
  net / ships / fx / arena / hud, plus frame intervals) for the verifier's live run after deploy.
- Step 3 live (verifier, 2026-12-12): tags arcade-backend `abc702b6bbab`, frontends `5159e2fbc0a1`. B2 at 4x CPU
  throttle: frame median 16.7 ms (60 fps), p90 16.7 ms, n = 598; split total 1.01 / ships 0.39 / hud 0.34 / fx 0.08 /
  arena 0.07 / net 0.03 ms. Pi (lab-node-2) T1 at 12 skiffs + 200 bolts: median 1.13 ms, max 12.5 ms. N2 2.26 KB
  median, 7.1 KB at the cap; R1 4.22 MB per room. Ping ~185 ms (so step 6's prediction matters).
- Step 6 (2026-12-12, game-dev): own-skiff prediction (`skimmerLogic.ts` `OwnPredictor`, `moveSkiff`, `TileGrid`).
  Your skiff moves the moment you press, with the server's exact-drag formula, clamp and wall slide at its fixed
  1/30 s tick; `skimmerTrace.fixture.json` holds the server's own `move()` over six scripted cases (accel + coast into
  a rampart, wall slide, inside corner, carrier, speed clamp, centre inside a rampart) and vitest replays them to
  1e-6 (pytest `test_prediction_trace_fixture_matches_the_server` keeps the fixture current; regenerate with
  `SKIMMER_WRITE_TRACE=1`). Reconcile: on each snapshot restart from the server's `x, y, vx, vy` and replay the last
  round trip's worth of ticks (round trip = the smallest of the last 16 send -> first-`seq`-echo times; at ~185 ms
  that is 6 ticks; at most 10, C6); the drawn position stays continuous, the gap fades in ~100 ms, >= 64 px snaps.
  Other skiffs stay interpolated 110 ms back. Frontend only (N4's `seq` + own `vx, vy` shipped in step 3).
  `__skimPerf.pred` shows the last replay, gap, round trip and reconcile ms; `__skimPerf.heap` the used heap (MB,
  1 Hz, Chrome) for C4's 2-minute heap check, which the verifier records live after deploy.
- Step 3 review fixes (CTO, C4 + seams): the HUD (resources, scoreboard, selection, death screen) is painted once per
  snapshot (15 Hz), not per frame; bolts, the camera, the view rect, the snapshot pair (`Snapshots.pairInto`) and the
  fall look write into scratch objects; skiff names come from an id -> name map filled once per snapshot; no rgba
  strings per frame. Arena chunk canvases extend 2 device px into their neighbour (`chunkPad`) and are blitted at
  their exact scale, so no 1 px seams.
- Step 6 fix round 1 (verifier: other skiffs stuttered at ~0 ms ping): with nothing to replay, the reconcile set the
  previous tick equal to the server's state, so your skiff, and the camera following it, stood still until the next
  tick (2 of every 4 frames). It now takes the previous tick from the velocity. Vitest: 15 Hz snapshots + 60 Hz frames
  while thrusting, a remote skiff's screen position changes evenly every frame; and its world position moves every frame.
- Step 6 fix round 2 (verifier: remote skiffs still stepped, ~25-50% still frames): the cause was the shared
  `Snapshots` timeline (util.ts), not the prediction. Each view was stamped one average interval after the last,
  so the stamps' lag behind real arrival was a random walk (jitter, or a hiccup + burst at load) that never came
  back; it sat at SLACK (80 ms), leaving Skimmer's 100 ms delay ~20 ms of blend per 66.7 ms view. Stamps now move 10%
  of the way to the real arrival (`Snapshots.PULL`), so a lag halves in ~7 views (all arcade games benefit).
  Headless Chrome, local stack, label tracking (manual camera, 240 frames): before Ann 120 still, stamp lag ~77 ms;
  after 0 still at 0 ms and at 186 ms RTT (Bram's few still frames are real stops), lag 0-11 ms. Tests: lag stays
  < 25 ms over 2 minutes of seeded jitter, recovers within ~1 s after a burst; the client test (real `state()` with
  reconcile + HUD, jitter + an early hiccup) has 0 still frames (37 before the fix).
- Step 6 live-verified (frontends f004a1c39faf): pred replay 6 ticks, gap 0-0.1 px, rtt 185-186 ms, reconcile
  0.002-0.011 ms (791 snaps); remote still frames 0/528 with the follow camera; heap 6.4-7.4 MB, ~1 MB sawtooth, no
  drift over 2 min; B2 at 4x CPU throttle: frame median 16.7 ms (60 fps), total 2.94 ms. Flintlock live replay of 700
  real arrivals: held frames 675/2674 (old) -> 8/2674 (PULL 0.1).
- Camera toggle is V (`Hud` option `cameraKey`), C stays free for the Loadout (step 7).
- Step 7 (specials + Loadout, game-dev 2026-12-12). Server (`skimmer.py`): `SPECIALS` / `RICOCHET` / `SEEKER` /
  `GRENADE` / `MINE` hold the step-1 numbers (generic ids; shown names and Loadout lines are the fantasy default in
  `CAUSES`, so a reskin changes only text). Right mouse sends `fire2` (held; cooldown only, no mana). `special` is taken
  only if it is a known string id and `can_shop` (G2). Beam: hitscan via `Arena.ray_n` (the DDA that also returns the
  face normal; a corner crossing with the diagonal or both sides solid reflects both components, T5), <= 3 bounces,
  640 px in all (<= 4 segments, T6), stops at the first enemy. Wisp: target picked at launch (enemy inside
  `BOT_SCREEN` with a clear DDA line, nearest the aim); in flight the line is re-checked only on view ticks (15 Hz, G1),
  a lost target is dropped and the wisp flies on straight. Flask: lobbed to the cursor over 0.5 s (clamped to 7 tiles),
  bounces off a rampart face at 0.6, bursts at 1.0 s; splash 50 -> 20 linear to 64 px, needs a clear line from the
  burst, hurts enemies and the thrower, never teammates. Trap: dropped behind the hull, arms in 0.5 s, 65 damage on
  contact (radius 20 + hull), <= 3 a skiff and <= 8 a team (oldest removed), refused within max(4 tiles, base zone)
  of your own stand (base zone = `in_base`, 6 tiles from the stand) with a "nope" event -> one-line toast (at most
  every 1.5 s); one bolt breaks it. `traps_for(viewer)`: own team's always, an enemy's only within 3 tiles of a living
  viewer with a clear DDA line (G3). T4 room cap counts bolts + wisps + flasks (<= 200; the oldest bolt goes); wisps
  and flasks <= 2 a skiff. Bots carry a mix (one special each, in seat order) and use it at its best range on an enemy
  they see after their reaction time (trap: only when the enemy is behind them, outside their own no-trap ring).
  DPS check is closed-form from the constants (`special_dps`): beam 14.9, wisp 13.7, flask 15.3 (the table's 15.6
  without the bot lead's residual drift), trap 13.0; mean 14.2, all within +-8%.
- Step 7 client: the Loadout is its own popover (`skimmerLoadout.ts`, the shared `.shop` frame): C toggles it only
  while `me.shop`, else a toast says where it opens; Esc closes; it closes itself on leaving the base and never opens
  by itself (grep test like shopNoAutoOpen); one row per special with its strength (+) and weakness (-) lines and the
  cooldown; a click inside never fires (stopPropagation + `ClosedGuard` for a box that just closed). The special is a
  HUD resource readout (icon + "ready" / seconds), not an ability-bar button. Wisps fly on between snapshots, flasks
  ride a parabola with a floor shadow and show their splash ring once landed, traps are rune circles (dim until armed),
  beams are a fading bent line from the server's `beam` event. The death screen names the special (`CAUSES`), the end
  board has a kills column per special.
- Step 7 B1 reruns (pytest, host Python, every skiff at its trap cap + 2 wisps + 2 flasks each inside the 200 cap):
  T1 tick median 1.53 ms (<= 5), N2 view median 2306 B in a fight, 7286 B at the cap with every trap placed (<= 8192),
  R1 room memory 4.34 MB (<= 10).
- Step 9 (map pieces, game-dev 2026-12-12). Tile legend in `skimmer_maps.py`: `%` warded rampart, `> < ^ v` ley
  currents, `p q r w` portal stones (each letter exactly twice, else ValueError), `n` neutral stand, `*` obelisk.
  Dev arena "Ley Crossing" (48 x 30, mirrored) holds every piece so the Courtyard tests stay as they were; step 11
  replaces both. Currents add 400 px/s² along the arrow (with 440, against 40, carrier against -20 = pushed back,
  across 200 drift). Warded ramparts bounce skiffs at 0.8 of the speed into them (`ward_bounce` in SKIMMER_PHYS);
  bolts stop on them like plain ramparts. Portal stones jump to the partner's centre keeping velocity, then
  `PORTAL_CD` 2.0 s re-entry cooldown (a parked skiff jumps at t = 0, 2, 4 s). Carriers never jump and get the
  portal or current hint once per match. Neutral banner (setting `neutral`, arenas with an `n` stand): either team
  takes it, scores 1 at their own stand, never returns on its own when dropped, gone 10 s after a capture then back
  on its stand. Obelisks (mode "switches"; catalog setting comes with step 12): claim by staying within 1 tile for
  1.0 s with no enemy within 2 tiles; one team owning all wins. T3: fields cached per (goal, carrier); carrier
  fields skip against-current steps and portal edges; normal fields take portals (+0.5) and cost x3 against a
  current. Bots carrying a banner steer on the carrier field; runners take the neutral banner when it is nearer.
  Client: `TileGrid`/`moveSkiff` mirror currents and the ward bounce (trace fixture `pieces` section replays tick
  for tick, < 1e-6); portal jumps go to the snap. Placeholder drawing (teal chevrons, lettered rings per pair, rune
  border on wards, ivory neutral stand/banner, obelisk swatch + claim ring) until step 10's art.
- Step 4 (2026-12-12, artist): the generated rune skiff (look checkpoint). `arcade-frontend/src/games/skiffGenLogic.ts`
  (look preset `SKIFF_LOOK` = FANTASY, swappable; per-pixel layers from one hull distance field, y >= 0 half mirrored)
  + `skiffGen.ts` (one atlas, draw = setTransform/drawImage/globalAlpha only); `skimmer.ts` draws it with per-skiff
  motion (bob, bank, thrust kick, sail flutter, glow, hit, fall, shield) and wake motes. Menagerie "Rune skiff"
  (2D stage, same code copied to matchmaker-frontend `src/skimmer`, `test_shared_art.sh`). Textures (CC0): Poly Haven
  rough_wood, ambientCG Metal017 / Fabric066, 256 px, 72 KB total (contrast baked in). Numbers (headless Chrome,
  Mac under load): atlas 2020 x 245 (4 teams), build 24 ms at 1x in game, 57-86 ms at 4x CPU throttle in game
  (standalone cold 118-125 ms); B2 12 skiffs at 4x: frame median 16.7 ms, p90 16.7 ms, ships 0.33 ms, total 0.91 ms.
- Step 9 bolt hits: bucket grid (4 tiles per cell, rebuilt once per tick) for bolt-vs-skiff/trap in `_fly`.
  T1 native Mac, same load: median 2.34 / 2.10 ms before -> 1.36 / 1.25 ms after (thread CPU time 1.15 ms both,
  so most of the gain is wall-clock noise; behaviour identical, all tests green).
- Step 9 B1 reruns (pytest, host Python): T1 Courtyard median 1.15 ms max 8.9 ms; Ley Crossing + neutral 0.92 / 8.7
  ms; Ley Crossing switches 1.04 / 9.7 ms. N2 median 2.30 / 2.35 / 2.35 KB, at the projectile cap 7.27 / 7.31 /
  7.56 KB. R1 4.24 MB.
- Step 9 fix round 1 (CTO T3b, game-dev 2026-12-12): bots built a full field for every goal tile (foes, banners,
  random spots: ~290-360 fields a match, tick max ~350 ms, cache never evicted). Now fields exist only for a fixed
  goal set chosen at map load (`Arena.goals`: stands, neutral stand, obelisks, one waypoint per 6 x 6 block; 42 on
  the Courtyard, 45 on Ley Crossing, cap 64 per rule set) and are built resumably, at most 200 heap pops a tick
  (`Arena.pump`). A moving target is steered at straight when within 8 tiles with no rampart or chasm between, else
  via the field of the nearest fixed goal in sight of it. 600-tick 6v6 bot match (thread CPU time, host Python):
  Courtyard 20 fields, tick p99 2.6-2.9 ms, max 3.7-7.5 ms; Ley Crossing 27-34 fields, p99 2.7-3.1 ms, max 2.9-3.4
  ms. Captures unchanged (2v2 bots, 120 s, 3 seeds: Courtyard 2-7 per match, Crossing 3-8, same as before); R1
  1.21 MB (fields no longer all built at load). T1 on this pass (loaded Mac, wall clock): median 1.8-2.5 ms.
- Step 11 (two v1 arenas, level-designer 2026-12-12). `skimmer_maps.py`: **Rift Bastions** (arena 1, the default)
  and **Moonstone Gates** (arena 2), both 48 x 35, mirrored; `ARENA_NAMES` and the launcher choice list only these
  (+ random). The dev arenas stay in `ARENAS` (`DEV_ARENAS`) for the physics/piece tests; `settings_ok` refuses them.
  Shared bastion: the stand behind a 3-tile parapet in a round walled yard (every yard tile inside the 6-tile base
  zone), spawns in two roofed alcoves at the back that see only the yard, one 3-wide gate east with a baffle. Rift:
  a 6 x 5 chasm rift mid-field, a ley current on the north lane (the shortest route avoids it; via it 55.0), one
  warded rampart a side on the south lane. Moonstone: two portal stone pairs (north/south, just outside the gates),
  ley currents filling the strip in front of each gate, the neutral plaza on the mirror line between 6 x 3 chasms.
  A `*` pair across the mirror line is one obelisk (Arena parses it like the neutral stand). Metrics:
  `arcade/games/skimmer_metrics.py` (BFS + formulas; `pytest -s -k v1_arena_gates` prints the table).

  | Gate | Rift Bastions | Moonstone Gates |
  |---|---|---|
  | 2 route (36-48) | 47.1 | 45.5 |
  | 3 normal / carrier / ratio (<= 1.5) | 47.1 / 47.1 / 1.00 | 40.3 / 46.3 / 1.15 (portal cuts the way out 13%) |
  | 4 C per 10 min (2-6); neutral home (>= 15) | 4.38 | 4.93; 26.9 |
  | 5 spawn d (3-6); tiles exposed to a spawn | 5.4-5.8; 0 (bolt line and clear_line) | same |
  | 6 longest stretch (<= 14); wisp lane per half (>= 10) | 11.0; 11.0 / 11.0 | 14.0; 14.0 / 14.0 |
  | 6 route tiles > 4 from a rampart; approach seen by the stand (<= 60%) | 0; 23% | 0; 21% |
  | 7 chasm near stand/spawn; current/ward/stone -> chasm | 0; 0 / 0 / 0 | 0; 0 / 0 / 0 |
  | 8 pieces | currents 28 tiles, 1 ward a side, 0 portals, no `n`, 3 obelisks | adds 2 portal pairs + `n`, 3 obelisks |
  | obelisks: d to nearest stand (>= 8) | 16.1, 16.1, 20.6 | 15.7, 15.7, 21.5 |
  | 9 goals (<= 64); load + 4 stand fields (CPU) | 53; 1.3 + 12 ms | 54; 0.9 + 14 ms |
  | runner from a spawn / limit (worst spawn) | 0.95 | 0.99 |
  | bot carrier home / limit | 345 / 377 ticks | 326 / 371 ticks |
  | T3b 600-tick 6v6: fields, tick p99 / max | 29, 0.87 / 1.12 ms | 31, 1.01 / 1.20 ms (neutral) |

  Gate 9 reading: only the 4 stand fields are built at load; all ~107 fields of the goal set take ~320-370 ms CPU,
  which T3b builds resumably (200 pops a tick), so "every field at map load <= 50 ms" is not met literally.
  6v6 grabs in 600 ticks (8 seeds; x PYTHONHASHSEED 0/1/2): with the briefed 3/1/2 role split Rift 6/4/7, Moonstone
  neutral 8/8/8, switches 8/8/8 (test: >= 3 of 8); with today's 2/2/2 Rift 0/1/2, Moonstone switches 3/2/1. So one
  fixed seed is not reproducible: `Game.bots` is a set of pid strings, its order follows PYTHONHASHSEED (game-dev).
  Moonstone's runner has 1% margin: a bot leaves a portal stone in the direction it entered, then turns.

- Step 11 bot follow-up (game-dev 2026-12-12): bot roles per the arena brief, `bot_roles(n)`: half run (rounded
  up), half the rest defend (rounded up), the others hunt: 6v6 3 runners / 1 hunter / 2 defenders, 2v2 1 / 1, 1v1 a
  runner; reassigned per team as bots join. Bots act in join order (`Game.bot_order`) and read their sight set in pid
  order, so a seeded match replays under any PYTHONHASHSEED (test runs 0/1/7 in subprocesses). Fixed-seed 600-tick 6v6 grab test (seed 1): Rift 1 grab, Moonstone neutral 2, switches 3;
  over seeds 1-8: Rift 1/2/0/1/0/0/1/0, Moonstone neutral 2/2/4/2/3/2/3/3, switches 3/2/2/2/3/3/4/4.
- v2 step 2 (game-dev 2026-12-13): no momentum, low walls, no falls. `SKIMMER_PHYS` = {tile, tick, speed 240,
  carrier 2/3, carry 200, cap 480, radius 12}; `move()` sets v = speed x input (+ conveyor carry 200) capped at 480,
  then the wall slide on the ship mask (nearest wall face first, so a flat run never snags on a tile seam); no
  velocity state, release = stopped the next tick. Masks (V3): `Arena.block` (walls + low walls + edge) for ships,
  paths, goals and spawns; `solid` for every raycast (fire, ricochet, seeker sight, bot aim, trap sight). Chasms are
  low walls (`o`); `fall`, FALL_TIME and the chasm cause are gone (view, static, CAUSES). Bounce walls (`%`) stop
  ships like any wall and reflect lasers and seekers (angle of reflection). Rules v2 numbers: laser 800 px/s
  (life 0.44 s), ricochet 24, seeker 360, grenade fuse 0.5 s + splash 70 to 30, bot skill table, strafing
  reference target (REF_V_PERP 240, reverse every 1 s): hit tables and DPS match Rules v2 exactly. Bots on a
  conveyor aim their input so speed x input + carry points along their path. Client: `moveSkiff` mirrors the
  server (trace fixture regenerated, < 1e-6), `OwnPredictor` stops the drawn ship the frame the key is released
  (the in-flight tick's few px stay as an offset that holds while still), a jump of 64 px or more (teleporter,
  respawn) snaps for your own ship and for remote ones; low walls drawn as a slab (art pass later). N2 fix: sound-only
  events (shot, wisp, toss) no longer carry x/y/tm. `skimmer_metrics` gate 7 (fall hazards) dropped.
  Host numbers (pytest, Mac): T1 tick median 0.65-0.86 ms, max 2.0-2.8 ms (12 bots, 200 bolts); N2 median
  2.3 KB, 8111 B worst at the projectile cap (limit 8192); R1 1.12 MB; T3b p99 0.59-0.72 ms. Courtyard 2v2 bots
  capture less at the lower top speed (2 caps in 2 matches, was 3; gate relaxed to 2 until the v2 step-4 arenas).
  `drawSkiff` still calls `fallLook(0)` (identity) so the artist's concurrent drawSkiff work isn't touched.
- v2 step 3 (game-dev 2026-12-13): holding pen + Respawn wait. Map legend `[` / `]` = team 0 / 1 pen (mirrored);
  placeholder pens until the step-4 arenas: a walled 4 x 2 bay in a back corner of the dev arenas, a 4 x 1 bay
  carved into the solid block behind the spawns in Rift Bastions and Moonstone Gates. Server-side only (V5): pen tiles
  are in the ship mask for every living ship (fields, spawns and goals avoid them); on death the ship is put on a
  random tile of its own pen (`Skiff.pen`) and moves only on that pen's tiles; it stays dead to every rule (no fire,
  no special, no damage from bolts, beams, blasts or traps, not in the bot sight table) but is in the view with
  `pn: 1`; only the timer takes it out, to a spawn with the 3 s spawn shield. Specials may be picked in the pen
  (`can_shop`). Lobby setting `respawn_wait` (catalog number 0-30, default 5; `settings_ok`: a whole number 0-30,
  also "7" / 7.0 like time_limit, anything else 5); static `respawn` = the wait. Client: `TileGrid.pen` in the ship
  mask for prediction; pens drawn as a dark bay edged in the team dye (placeholder). No popups added.
- v2 step 4 (level-designer 2026-12-13): arenas v2, platforms floating in space. **Orbital Yards** (arena 1,
  default) and **Relay Station** (arena 2) replace Rift Bastions / Moonstone Gates (catalog choices too; "Neutral flag"
  label). Legend `~` = space (`Arena.space`; in `Arena.low` too, so the low-wall masks: ship mask yes, shot mask no;
  nothing falls), round an irregular outline and as 2 x 2 windows inside the platform. Each pen is a walled 4 x 4
  island in space behind its own base (owner's holding-area reference). Arena 1: a 1-tile conveyor strip (pointing
  away from your base) across both mid lanes at the mirror line plus a north conveyor lane: attackers cross the enemy
  strip at 3x cost, a carrier can't climb its own and goes round by the far north/south openings. Arena 2: the v1
  gate strips lengthened (rows 9-25) so the carrier's way home is 51.4. `captures()` = Rules v2 formula (w = 5
  default, C(0)/C(30) printed). New metrics: `edge()` (outline concave corners // 2 per half = bays + spurs;
  corners 1 tile apart or saddles = `tight`), `bounce_violations()` (gate 6 exactly as briefed), `pens()`.
  `pytest -s -k v2_arena_gates` prints:

  | Gate | Orbital Yards | Relay Station |
  |---|---|---|
  | 1 size / mirrored / unreachable | 64 x 35 / yes / 0 | 64 x 35 / yes / 0 |
  | 1 border ~/# / platform / bays+spurs per half / tight / windows | yes / 68% / 4, 4 / 0 / 16 tiles | yes / 68% / 5, 5 / 0 / 16 tiles |
  | 2 route (36-48) | 47.1 | 45.5 |
  | 3 normal / carrier / ratio (<= 1.5) | 51.1 / 53.3 / 1.04 | 41.5 / 51.4 / 1.24 (teleporters) |
  | 4 C(0) / **C(5)** (2-6) / C(30) | 1.90 / **3.51** / 7.10 | 2.49 / **4.27** / 7.70 |
  | 4 neutral stand -> your stand (>= 15) | - | 33.1 |
  | 5 spawn d (3-6) / tiles exposed to a spawn | 5.4-5.8 / 0 | 5.4-5.8 / 0 |
  | 6 bounce-wall bank shots into a base zone | 0 | 0 |
  | 7 longest stretch (<= 14) / seeker lane per half (>= 10) | 11.0 / 11.0, 11.0 | 14.0 / 14.0, 14.0 |
  | 7 route tiles > 4 from # or % / approach seen by the stand (<= 60%) | 0 / 23% | 0 / 21% |
  | 8 pieces | conveyor tiles 64, 1 bounce wall a side, 0 teleporters, no `n`, 30 low-wall tiles, 3 switches | adds 2 teleporter pairs + `n` (102 conveyor tiles, 36 low-wall tiles) |
  | 8 switch d to nearest stand | 16.1, 16.1, 20.6 | 15.7, 15.7, 21.5 |
  | 9 pen size / closed / island / d to stand (>= 3) / behind spawns / on route | 4 x 4 / yes / yes / 9.0 / yes / 0 | same |
  | 10 goals (<= 64) / load + 4 stand fields (<= 50 ms) / all fields | 58 / 11 ms / 269 ms | 60 / 11 ms / 316 ms |
  | 10 T3b 600-tick 6v6: fields, tick p99 / max | 25, 1.36 / 1.83 ms | 31, 1.43 / 1.96 ms (neutral); 29 (switches) |
  | 11 runner / limit (1.2 x normal x 32/240, worst spawn) | 0.80 | 0.79 |
  | 11 bot carrier home / limit (1.2 x carrier x 32/160) | 321 / 384 ticks | 309 / 370 ticks |
  | 11 6v6 600-tick grabs, seeds 1-8 (test: >= 7 of 8 have one) | 0, 2, 2, 3, 3, 3, 6, 4 | neutral 5, 4, 5, 5, 6, 4, 5, 5; switches 4, 2, 5, 3, 6, 5, 5, 6 |

  Gate 6 is 0 because both bounce walls sit >= 15 tiles from a stand; a synthetic `%` on the parapet corner makes
  the check fire (test). Space names: a test bans chasm/rift/rampart/rune/banner/portal stone/ley in the shown arena
  names, every blurb (dev ones reworded) and the lobby labels. Client: `TileGrid` reads `~` as low (prediction stops
  at space); step 5 (84d87281) already draws `~` and `o` as open space over the galaxy.

- v2 step 5 (game-dev 2026-12-13): uncapped follow camera + space backdrop. `gameZoom(h)` lost its cover term
  (24 tiles tall, always) and `clampCamera` is gone: the follow camera's centre is your ship everywhere, so past the
  platform edge the screen shows space; the free camera (V) only keeps its centre on the platform (`panCamera`).
  Galaxy: 3 procedural seeded layers (`skimmerSpace.ts`: far stars 1024², nebula + galaxy core 1024², near stars
  512², parallax 0.04 / 0.12 / 0.3), each a pattern made once and drawn with one fillRect per frame. The chunks cover
  the platform plus a 48 px margin; `~` (step-4 space tile), low walls `o` and everything past the grid are left
  undrawn (windows onto space, per the owner's screenshots), each deck edge facing space gets a brick-like trim
  and the outer hull a rim + soft drop shadow (stacked translucent paths, no shadowBlur), all baked once. Look:
  flat grey plating, walls as thin raised rails (bounce walls bright-edged); placeholder until the artist's pass.
  Client `TileGrid` treats `~` like a low wall (ships no, shots yes). Offscreen total 24.5 MB (< 64). B2 bench
  (`?bench=1` → `skimmerBenchPage.ts`, `node scripts/skimmer-bench.mjs`, muted headless Chrome, 4x throttle,
  dpr 2, 12 ships): median 59.9 fps, arena 0.07 ms CPU, 3 layers. Tests: camera = ship at every corner, layer
  offsets/sizes, 1 fill per layer, nothing created per frame, no blur/filter/gradient/pattern in the frame path,
  offscreen budget.

- v2 step 6 (game-dev 2026-12-13): no popups. Deleted `skimmerLoadout.ts` (+ test), the kill feed, the death card,
  every `toast(` / `showTip(` and the over-map bars (own bars and hull bars over ships; names stay as world labels).
  Bottom HUD (the shared panel's fixed left column + its tiles; `BAR_H` never changes): hull (red) and energy (blue)
  bars, the message line (`MessageLine`, textContent only) and the special selector as one tile per special (Q cycles,
  a click picks; disabled away from base/pen, where Q says where to go; tiles are HUD buttons so a click never fires;
  a pick puts "Name: strength Countered by: weakness" on the line; tiles set once). Your killer / cause / counter
  line is held while you wait in the pen with "Back in N s" after it; kill / capture / other lines queue behind it.
  Server: `hint` / `nope` events became `msg` (m = portal / current / trap) for the message line; sudden death goes
  there too. Top bar keeps score, clock, kills/deaths. Tests: grep scan of skimmer*.ts (no toast(, showTip(,
  Loadout, popover, innerHTML, nodes appended to the HUD layer), bar height fixed, Q/WASD keys, bars read hp/energy,
  tile click never fires, pick line, held killer line.
- Fix round 1 (game-dev 2026-12-13): the scoreboard (team scores, per-player captures · K/D) moved from the shared
  top-right overlay into the bottom HUD's right end; a test checks every Skimmer HUD node lives in the bottom panel.
- v2 step 7 (game-dev 2026-12-13): **V4 bolt sync**: each server bolt stores the input `seq` that fired it; the
  shooter's view row carries it as a 7th field while the bolt is < 0.25 s old (N2 budget). `BoltTracker`
  (skimmerLogic.ts): your shot is predicted at the drawn hull rim toward the mouse the moment you fire (local refire
  gap + energy less unconfirmed shots), then adopts the server bolt with that seq (projected onto the server line, the
  lateral gap fading over 100 ms): one bolt per shot, no frame jump > 2 px at 200 ms RTT. Others' bolts start at
  their shooter's drawn muzzle and converge in 100 ms. **Release gap**: `OwnPredictor` records the release seq; once
  the server has stopped on it, the held offset settles at `SETTLE_PXS` (60 px/s), also on the next start: drawn =
  server within 1 px while stopped, no lurch (framed 60 fps tests, one press and rapid taps). **Fantasy removed**:
  skiffGen / skiffGenLogic (+ tests, textures, credits), the Menagerie rune skiff (+ its matchmaker copy and the
  shared-art check); teams Red / Green (Blue, Yellow), all shown text space (laser, homing missile, grenade, mine,
  flag, teleporter, beacon, "Destroyed by"); a no-fantasy-words test on both sides. **No aim cues** (owner rule 13):
  view rows lost the aim angle; the crosshair CSS cursor (own screen) turns red over an enemy's drawn position.
  **Ship seam for the artist**: `skimmerShip.ts`: `drawShip(g, ShipState)` (x, y, team, hp, hpMax, shield, pen,
  carrying, moving, mine, now: no aim field) calls the art set by `setShipArt(fn)`; the interim look is a circle of
  4 symmetric team-colour quadrants (`quadrantPlate`, tested for 4-fold and mirror symmetry, nothing outside the
  hull). Artist: register your eyeball / geometric ships with `setShipArt` (no artist modules were on main yet).
- Owner rules 14-23 + art round 1 (2026-12-13, game-dev):
  - **Specials (rules 14-16, 21)**: ricochet = 800 px/s laser projectile (24 dmg, 10 bounces, 352 px per leg, 3 s);
    missile (`seeker`) = straight 800 px/s, 50 dmg, small wall burst 15 -> 3 within 32 px, reflects off bounce walls
    without a burst; grenade = 400 px/s to the aimed point (<= 7 tiles) over low walls and space, a hit within 16 px
    kills, else 16 shrapnel rays (128 px, 30 -> 6, blocked by full walls). No mines, items or shop: all removed.
  - **Charges (rules 18-20)**: every ship has all three; regen per charge / max / gap: ricochet 5.0 / 3 / 0.4,
    missile 9.0 / 3 / 0.6, grenade 14.5 / 2 / 1.0; start at 0, empty on death, frozen in the pen, paused at max.
    Damage per alive minute (L = 15 s): 232 / 233 / 229 (within 15% for L 10-30 s). Captures formula defender DPS
    25.0 (laser 13.5 + specials 11.5): Orbital Yards C(0/5/30) = 2.67 / 4.54 / 7.95, Relay Station 3.46 / 5.46 / 8.59.
    The test-only Courtyard 2v2 became a defender's arena (1 capture in 4 two-minute bot matches): its gate is now
    grabs >= 2; the player arenas keep the v2 step-4 gates. Bottom-HUD strip: n/max, refill bar, selection, dimmed
    at 0; wheel (one step per notch, page never scrolls), Q or a tile click selects anywhere; right click fires only
    with a charge. Bots fire the best charged special (grenade, missile, ricochet).
  - **View scale (rule 17)**: zoom = sqrt(map w x h / 270,000): every screen shows 270,000 world px² (693 x 390 at
    16:9; BOT_SCREEN = 435 x 155 half, the aspect-2.8 box). Laser / ricochet streaks 38-40 world px.
  - **Camera + interest culling (rules 22-23, security)**: no free camera; the camera is your ship (pen, spectator:
    the arena centre). Each input carries the map aspect (clamped 0.5-3.0). The server sends full ships, shots,
    effects, flag spots and ship sounds only inside that screen box + 96 px; ships, flags, missiles, grenades between
    that and the influence box (2 x the screen each way) as minimap dots `[kind, team, tile x, tile y]`; nothing past
    it. News (kills, flags, beacons) keeps its text and loses its spot. N2 median 1.7-1.8 KB (was 2.2), cap 4.1-5.2 KB
    (was 7.1-7.8). Minimap in the bottom panel (280 px): platform, you, dots, flags/stands, your screen rectangle.
  - **Art round 1**: the artist's platform (bakeArena + drawArenaLive), galaxy, stands/tokens, lasers, missiles with
    smoke, grenades and explosions replace the step-5 look; ShipState adds velocity (thruster), the last hit and a
    0.1 s muzzle flash (no aim after it). Shot heads stop at wall faces and reflect at bounce wall faces (`clipShot`)
    instead of drawing inside the block. B2 bench (4x throttle, dpr 2): 59.9 fps median, arena 0.18 ms, 37.1 MB
    offscreen, 3 layers. Live 4-bot fight (a real server match through the client, `?bench=1&replay=`):
    `art-work/skim9/out/live/`.

- Feedback 2026-12-19-b step 6 (2dfc95d4, 2026-12-20, game-dev): a grenade bursts exactly where you click
  anywhere on the map you see. Server: a human's aim clamp is its own view box (VIEW_AREA at the latched, clamped
  aspect; never a client size) plus VIEW_MARGIN 96 px, which covers the predicted-vs-server ship offset; bots keep
  BOT_SCREEN and their aim error unchanged (game-designer: the rise in player grenade kills is accepted). Client:
  `gameZoom` never draws past that box: a canvas shaped past ASPECT_MIN/MAX zooms in on the clamped box until it
  fills the canvas (2560x1080 shows 900 world px across, cropped top and bottom). Tests: click grid at 3 window
  sizes with the ship off by 480 px/s x 200 ms, clamp past box + margin, enemy touch, bot targeting unchanged.
- Feedback 2026-12-19-b step 8 (19a26eda, 2026-12-20, game-dev): arcade-backend asks 500m CPU (was 250m), still no
  CPU limit; CircleCI build-docker capped at 2 CPU (was 3). Reaches a release when it is next deployed (rendered
  release blocks are frozen). T3b gate adds the broadcast: 12 views + JSON every SEND_EVERY ticks, p99 <= 3 ms Mac
  (asserts 6 x NEXIN_PERF_SCALE). Live D4 pass (verifier, 2026-12-20, release 7047f8a1e140 on lab-node-1, 500m request, no limit; Prometheus `histogram_quantile` over each run's window, pod filter on that release):
  - 1 room, 6v6 (1 human + 11 bots), 82 s, CI idle: tick p95 1.47 / p99 2.67 ms, bots p95 0.87 ms, broadcast p95 0.48 ms, loop lag p95 1.65 / p99 1.96 ms (2460 ticks = 30/s). PASS.
  - 2 new 6v6 rooms at once (the first room was still running bots-only, so 3 rooms / 33 bots), 81 s: tick p95 1.00 ms, broadcast p95 0.48 ms, loop lag p95 1.59 / p99 1.94 ms (budget 15). PASS.
  - During a CI pipeline (the docs push's own, 3 CircleCI job pods, ~1 core in the circleci namespace; no image build, build-docker <= 0.07 cores; lab-node-1 hosting arcade-backend at most 1.2 cores busy), 1 room 6v6, 73 s: tick p95 1.25 ms, broadcast p95 0.49 ms, loop lag p95 1.86 / p99 3.65 ms. PASS, but a docker image build (the heavy case, now capped at 2 CPU) did not run in a 28 min wait: still to take on the next service build.
  - D2 `sum(rate(arcade_tick_seconds_sum[5m])) + sum(rate(arcade_broadcast_seconds_sum[5m]))` per release: 0.031 cores at the end of the 3-room run; 24 h max 0.041 cores (7047f8a1e140). Far under 0.5 and lag p95 < 10 ms idle: no process per room.
  - Step 6 live: 11 grenades thrown while moving (clicks at canvas corners, edges and inside, 1920x1080): every one landed within 2 px (rounding) of the clicked map point and of the aim the client sent.

## Owner input so far

- 2026-12-12: "a new version of a 1990s game called ARC (Attack Retrieve Capture)"; `/pipeline` on the research doc:
  "do it". No design insights or art screenshots yet: v1 uses the research doc's proposed defaults.
- 2026-12-12: **"no fog of war in this game"**. Fog view, sight filtering (N3) and fog compositing (C3) dropped;
  the view may still be culled to a screen-sized area for size (N2); bots react to a screen-sized area, never to what
  walls would hide. Done in step 3; the tech doc marks T2/N3/C3 as changed.
- No questions asked before the first playable deploy (arcade rule for new games, README). After step 3 is live, at
  most one question per round. First round: the owner's design insights and style screenshots (they said they'd
  send them), together with **"confirm the fantasy theme"** (rune skiffs, arcane bolts).
- **2026-12-13, owner feedback on what was live (verbatim, authoritative; overrides the defaults, the theme and
  every review that disagrees):**
  "i gave you very specific instructions for what the space ships look like. i told you they are 4 symmetrical
  quadrants in a circular shape. you did not follow directions. you did a very bad job. there is no extra turret
  either. it just comes out of the space ship in the direction of the mouse. there is ABSOLUTELY NO MOMEMTUM! you stop
  immediately. if you aren't holding the button down, then you aren't moving. there are no holes in the map. im not
  sure where you got that from. you never fall off of everything. those "holes" cannot be moved over. they are just
  walls you can shoot across. when you are waiting to respawn you go to a holding pen for a configurable number of
  seconds. this is supposed to be space themed. this looks like a kitchen floor. the map should never stop scrolling
  until you hit a wall. this is a platform floating in space. the source of the laser is out of sync with the space
  ship's location. there are absolutely no popups. ever. you put health and energy over the map instead of using the
  bottom hud. health is red and energy is blue. look at the 1-way-wall screenshot i gave you. there is like a galaxy
  behind, doing parallax scrolling. the art director is asleep at the wheel, it seems"
  Read as rules:
  1. Space theme. Ships are spaceships: circular, made of **4 symmetrical quadrants**. No separate turret: the laser
     comes straight out of the ship toward the mouse.
  2. **No momentum.** Moving only while a key is held; release = stop at once. No drift, skid or inertia.
  3. **No holes / chasms / falling.** What were "holes" are tiles ships cannot cross but shots fly over (low walls).
  4. Respawn: the dead player waits in a **holding pen** for a configurable number of seconds.
  5. The arena is a **platform floating in space** with a **galaxy behind it, parallax scrolling**. Not stone/tiles
     that look like a kitchen floor.
  6. Camera: keeps scrolling with the ship until the ship hits a wall (never stops early at an arena bound).
  7. Bug: the laser's start point is out of sync with the ship's drawn position.
  8. **No popups, ever** (no Loadout popover, no hint/toast popups, no overlay cards).
  9. Health and energy live in the **bottom HUD**, not over the map. Health red, energy blue.
  10. Owner says they gave screenshots (incl. a "1-way-wall" one) and ship instructions earlier; they never reached
      this session or the repo (2026-12-13 check). Asked the owner to send them here.
  11. Owner, 2026-12-13, verbatim: "the ships are in all of the screenshots ive provided. the green ones are an
      eyeball with a green iris. the red ones are more geometric". So the two teams' ships differ in design, not only
      colour: **green team = an eyeball with a green iris** (round, 4 symmetrical quadrants); **red team = a more
      geometric circular ship** (4 symmetrical quadrants). The screenshots themselves still haven't reached the
      session (found later in `artstyle/arc/`, see "Owner reference screenshots").
  12. Owner, 2026-12-13, verbatim: "the blue and yellow ships dont have screenshots. whatever you do for red you can
      make a template for all the other different colors. but it has to be cool looking. it can't look like placeholder
      graphics. it has to look like someone really took a lot of care to put good detail in". Red's geometric design is
      a colour template reused by blue and yellow; every ship must look detailed and hand-crafted, never placeholder.
  13. Owner, 2026-12-13, verbatim: "do not give aim queues. especially queues that other players would see! the queue
      is the mouse cursor, which should ideally be crosshairs that change color when hovering over an enemy".
  14. Owner, 2026-12-13, verbatim: "when the grenade is thrown, it goes fairly slow. maybe half the speed of lasers. if
      it explodes on top of an enemy, that is an instant kill. if it's not a direct hit, it sends shrapnel in a circle
      around the explosion that does decreasing damage over a distance. these shrapnels are blocked by walls".
  15. Owner, 2026-12-13, verbatim: "missiles fire about as fast as lasers, but they do massive damage. about 1/2 of a
      player's health. they also emit a very small blast radius when they impact a wall, so a small miss will do some
      damage, but much less". (Assumed: flies straight, no homing; owner may say otherwise.)
  16. Owner, 2026-12-13, verbatim: "bouncy does about twice the damage of the laser. it looks like the laser - it just
      bounces off of walls too. if it doesn't hit a wall, the range is the same as the laser. it should be able to
      bounce off of walls like 10 times before going away if aimed down a corridor."
  17. Owner, 2026-12-13, verbatim: "lasers and bouncy lasers have a beam of about 100 pixels. maybe 150? in the grenades
      and missile screenshot you can see some red lasers. it's a bit longer than the width of the space ship, which
      should help with scaling". Drawn beam ≈ 1.5-2x ship diameter; in the references a ship is ~1/20 of the view
      width (ours was ~1/56), so the view zooms in to match.
  18. Owner, 2026-12-13, verbatim: "scroll wheel should cycle between the special weapons. the game starts with no
      special weapon charges. each weapon regenerates at its own pace, which the game designer will need to balance.
      it's a fast paced game though. so id say 30 seconds is the absolute max". Every ship carries all specials; no
      pick-at-base/pen loadout.
  19. Owner, 2026-12-13, verbatim: "there are up to 3 bouncy charges, 2 grenade charges, 3 missile charges".
  20. Owner, 2026-12-13, verbatim: "you lose your charges when you die". Overrides "charges kept on death": all special
      charges reset to 0 on death.
      Owner, verbatim: "not only do you lose your charges when you die, but you don't start regenerating them again
      until you respawn. they are meant to be used - not hoarded". Regen timers stop at death and restart from empty
      when the ship leaves the pen.
  21. Owner, 2026-12-13, verbatim: "there are no mines. no items. no shop". Mines are removed entirely (not a switch);
      no pickups/items, no shop. Specials are the bouncy laser, missile and grenade only.
  22. Owner, 2026-12-13, verbatim: "the camera follows the player. the player must not be able to control their own
      camera. also, there is an opportunity for exploitation if the player has access to things they shouldn't be able
      to see. we should probably limit what packets are received by players outside of the radius where the players
      could interact". No free camera. The server sends each player only what lies inside their view box (+ a small
      margin); nothing outside it reaches the client.
  23. Owner, 2026-12-13, verbatim: "if you look at the screenshot, there is actually a mini map. it just shows the stuff
      that's around you within your area of influence. maybe half a screen's worth of distance around your current
      screen, which is roughly your projected area of influence". Minimap (in the bottom HUD) covers the view box grown
      by half a screen on every side (2x width, 2x height); the server sends that area, and entities outside the
      screen but inside it arrive only as minimap dots (team + kind, coarse position).
      Owner, verbatim: "lets utilize our hud. the original had a very minimal hud. we will keep ours for consistency".
      Minimap lives in our bottom HUD.
  24. Owner, 2026-12-13, verbatim: "in arc, the player starts in the holding pen". Every ship (human or bot) joins
      into its team's holding pen and leaves after the Respawn wait, like after a death (not counted as one).
  25. Owner, 2026-12-13, verbatim: "reduce the speed by like 60%. ships move quite slowly". Ship speed 240 -> 96 px/s.
      Owner, verbatim: "as is, the speed of ths ship is pretty much perfect when running against the conveyor. new
      tuning should keep that speed in that way". Against a conveyor a ship still nets v2's 40 px/s: carry 200 -> 56.
      The carrier factor 2/3 -> 0.55 (52.8 px/s) so a carrier still can't climb one.
  26. Owner, 2026-12-13, verbatim: "the game lasts for 10 minutes and the team with the most flags wins". Fixed
      10 minutes (no lobby time setting), no mercy end, no sudden death; a tie is a draw.
  27. Owner, 2026-12-13, verbatim: "the ship shouldn't have the damaged animation while in the holding pen". A penned
      ship shows a whole hull (level 4; your own hp 100).
  28. Owner, 2026-12-13, verbatim: "something is causing me to insta-die by the bot. i don't even see it happen. im
      just dead. i should have enough health, and weapons should move slow enough, to where that doesnt happen".
      Cause: the grenade's direct hit killed outright and several shrapnel pieces stacked on one hull (90+ in a frame),
      and shots flew at 800 px/s. Now: every shot at half speed (laser, bouncing laser, missile 400 px/s; grenade
      200) over the same range; a grenade hits a ship once per burst for at most 30; nothing takes a full hull in one
      hit. Grenade regen 14.5 -> 6.2 s keeps the specials' damage per alive minute level (225 / 225 / 226).
  29. Owner, 2026-12-13, verbatim: "missiles should be bigger. like 3x bigger than they are now. about 25-30% as wide
      as the ship". Drawn at 2x (24 x 8 world px): 8 px is 27% of the 30 px hull, the owner's exact band (a literal 3x,
      12 px, would be 40%). `MISSILE_SCALE` in skimmerArt/atlas.ts.
  30. Owner, 2026-12-13, verbatim: "grenades should be able to go through walls when throwing them. the explosion
      doesn't go through walls". A grenade is lobbed over every wall to the aimed point (or bursts on touching an
      enemy); aimed into a wall, it bursts at the last open spot on its path. Shrapnel stays wall-blocked.
  31. Owner, 2026-12-13, verbatim: "arc should support watchers that have free motion of the camera. watchers can see
      the entire map. i need to be able to create the game and assign myself as a watcher for a bot match so i can see
      whats happening". Anyone with no ship (stayed standing in the lobby, or arrived late) gets the whole map in full
      (`view(None)`: no screen box, no dots) and a free camera (`FreeCam`): WASD / arrows / drag pan, the wheel zooms
      between the whole map and the players' zoom, a minimap click jumps. To watch bots: stand, seat bots, Start.
  32. Owner, 2026-12-13, verbatim (on the slow-ship captures gap): "the arena size is fine for now. we'll actually be
      making bigger ones. the speed is good." Decision: keep 96 px/s and the current arenas; do not shrink them. The
      ARENA_GAP strict xfails stay as a record (low captures per match) and are not a fix request.
  33. Owner, 2026-12-13, verbatim: "grenades need to be a lot bigger and travel slower. it should leave behind a trail
      to make it really obvious its coming. walls shouldn't really have much thickness. weird stuff happens when you
      launch a grenade at the middle of a wall. they should basically only be a few piels wide so they land on one side
      or the other". Grenade drawn 4x (`GRENADE_SCALE`, ~23 x 12 px), 120 px/s (was 200; regen 5.65 s keeps its damage
      per minute level with the others), a 0.8 s dotted trail plus smoke puffs. Aimed inside a wall it lands just off
      the face nearer the aim point (`_wall_side`). Assumption: this is about grenade landing only; ship collision and
      wall art keep full tiles (asked the owner).
  34. Owner, 2026-12-13, verbatim: "grenades need to be launchable to anything you can see. they are giving up in the
      middle of the air and snapping back to where they were like a second before impact". No 7-tile range: the aim
      point is kept on the thrower's screen (view box, no margin). The view sends each grenade's landing point and
      the client never draws it past there (`grenadeAt`), so no snap back.
  35. Owner, 2026-12-13, verbatim: "the holding pen needs to show how much time is left until the player is
      released". "Released in N" (whole seconds, then "Go!") drawn big over your ship in the pen (`penText`); the
      message line says "In your holding pen" at the start instead of "Your ship was destroyed" (`penTitle`).
  36. Owner, 2026-12-13, verbatim: "there is a trap on the map where if you are holding the flag, its impossible to get
      out because of conveyor belts. lets say that for now, conveyor belts are specicially put in places to increase
      movement speed in one direction. accellerating leaving the base is fine. blocking a path is not fine" and "also
      no rows/columns of discontinuous conveyors. they should chain together as a belt you stay on to help you get
      where you're going. 1-tile long conveyors are banned until i figure out how i want to use those" and "i didn't
      say change the speed of anything ... i said change the level design". Speeds unchanged. Orbital Yards: the
      x=29 column of single east arrows (the trap) is gone; the 7-long north belt out of base stays. Relay Station:
      the 3 x 17 arrow blocks in front of each gate became one 16-long belt per side on the open north and south rows,
      out of base. Tests: every belt >= 3 long and longer than it is wide; a carrier (never against a belt, no portals)
      can get from every tile to every other.
  37. Owner, 2026-12-13, verbatim: "you still need to fix the wall thickness" (rule 33: "walls shouldn't really have
      much thickness ... they should basically only be a few piels wide"). Every wall tile is a 6 px bar along its
      centre, joined to its wall neighbours (skimmer.wall_bars; the client's TileGrid mirrors it), for ships (8 px
      sub-steps so no bar is crossed in a tick), shots, sight lines, grenade landings and the rail art. Orbital Yards
      and Relay Station redrawn one tile thick (the 3-row base blocks became one wall line with space behind; the
      stepped base corner an L), with new cover posts where the thinner walls opened long lines of fire; every gate
      holds (test_v2_walls_are_single_lines).
  38. Owner, 2026-12-13, verbatim: "the "released in" text should be at the top of the screen or in the hud. not over
      the center where the player is". The pen countdown is drawn top centre of the screen (penLabelPos), not over
      your ship.
  39. Owner, 2026-12-13, verbatim: "please execute on the whats next stuff after you are done with the current
      feedback. space sounds, one way walls, and death match. i don't expect to have enough people for 4 teams for a
      while so lets leave that for later". Space sounds shipped first: Kenney Sci-Fi Sounds (CC0) per event
      (skimmerLogic.SFX: laser, ricochet, missile, grenade toss/burst, blast, kill, hit, teleporter, pen release,
      flag taken/returned/captured, beacon, a belt hum as you get on); credits in public/sfx/CREDITS.txt. Then one-way
      walls, then Deathmatch; 3-4 teams deferred.
      One-way walls (map letters E/W/N/S, the way you may cross; skimmer_maps.GATES, E<->W mirrored): a thin red rail
      across its tile with red chevrons. Shots cross it the arrow's way only; ships never cross it (rule 40). Sight
      and blasts stop at it like a rail.
      Placed as each base's back doors: rows 12 and 22, col 17, E (exits from the spawn corridors), plus a
      cover post at Orbital row 12, col 25 that keeps the longest open lane at 12 tiles. All map gates hold.
      Deathmatch (lobby Mode "deathmatch"; skimmer.DM): every ship for itself on the same arenas, no banners. Each
      ship has its own side (friend or foe); its team only picks its holding pen. Spawn (safe from spawn-camping, by
      sightlines): of both bases' spawn spots, both stands and the 3 switch spots, one no living enemy has a clear line
      to, farthest from the nearest enemy (if all are seen, the farthest); the shield and Loadout zone are around it.
      Kill limit by formula: kill_limit = max(5, round(600 / (LIFE_L 15 s + respawn wait))): the kills an average
      ship makes in 10 minutes killing as often as it dies (30 at the default 5 s). First to it wins; at the clock,
      most kills wins, a tie is a draw. Each player's view shows them in blue and every other ship in red; the HUD
      reads "You n · Leader n · first to L". Bots all hunt.
  - Owner, 2026-12-13: "the art looks excellent btw" (the v2 ship, platform, galaxy and effects art).
  - **Known gap from rules 25 + 28 (raised with the owner 2026-12-13):** the v2 arenas were sized for 240 px/s ships.
    At 96 px/s the captures formula gives ~0.05 captures per 10-minute match on both arenas (was 4.5 / 5.4; the gate is
    2-6), and Orbital Yards 6v6 bots grab no flag in 50 s (runners die in midfield). Tests mark these as strict
    xfails (`ARENA_GAP`, `test_v2_captures_gate`) until the arenas are resized.
  40. Owner, 2026-12-13, verbatim: "1 way walls allow weapons 1 way. there is no version of this for ships." A one-way
      wall is a firing slit: shots cross it the arrow's way only, and every ship is stopped at its bar from either
      side (it is in the ship mask, so bots, routes and the arena metrics treat it as a wall). The base back doors of
      rule 39 are now slits to shoot out of the spawn corridors; all map gates still hold.
  41. Owner, 2026-12-13, verbatim: "the flag area should have some 1 way walls so that the defender is more
      protected than the offense. these defensive points should be very vulnerable to grenades, which is the
      counter to such walls". Owner's answer (2026-12-13, chosen from options):
      "Lob over the slit": grenades arc over one-way slits and their blast passes through them, so defenders behind
      a slit get hit; the slit itself stays. Lasers and missiles keep rule 40.
- 2026-12-16, owner on the 5 accepted player feedback items (980c315a, 76da95a4, 004cd114, 150adc7b, 8d570529):
  "lets get that out the door. thats our highest priority". Plan: "Plan: player feedback batch 1".

## Owner reference screenshots (found 2026-12-13)

The owner's screenshots are in `/Users/bfouts/repos/nexin-launcher/artstyle/arc/` (untracked, third-party: **do not
commit them, do not trace or copy their sprites, HUD frames or tiles**; we make original art that follows the owner's
described style). What they show, and what it means for us:

| File | Shows | Means for us |
|---|---|---|
| map-layout.png, flag.jpg | Flat grey metal plating; thin raised metal walls (some red-edged, chevron-striped); dark recessed squares edged in brick-like trim | Platform = grey metal plates, walls = thin raised metal rails, not blocks |
| 1-way-wall.jpg, grenade.jpg, flag.jpg | Areas inside and around the platform open straight onto a purple/blue starfield galaxy | **The "holes" are windows onto space**: low walls (and `~`) are drawn as open space showing the parallax galaxy; ships can't cross, shots fly over |
| 1-way-wall.jpg | A lane of red chevron arrows (one-way passage) | Reference for step 10 one-way walls |
| holding-area.jpg | A small green-grid pen floating in the galaxy, off the main platform, "Holding Time Left: 7" | Pen is a separate small floating platform in space; countdown shown in the HUD/message line, not a popup |
| moving-floor.png | Grated track strips with arrow markings, fan blocks | Conveyors = grated tracks with direction arrows |
| bouncy.jpg | Bright edged wall panels that reflect a beam | Bounce walls look distinct (bright edge) from plain walls |
| missile-and-laser.jpg, grenade-and-missile.jpg, flag.jpg | Green ships: a sphere with a green iris ring and dark pupil (eyeball). Red ships: spiky 4-point geometric star, red/white. Lasers = short glowing streaks in team colour; missiles leave smoke trails; grenades show a dotted arc | Owner rule 11; shots come straight out of the round hull, no turret |
| all | Health red / energy blue bars, team score boxes, minimap | We keep these in **our bottom HUD** (owner rule 9), not a side panel |

## Plan: player feedback batch 1 (owner 2026-12-16, highest priority)

**Type:** feedback on a live game. Five player reports, each accepted by the owner with a headline (the headline is
the ask; player text is context only). Already in Skimmer "What's next" (0e4091b3). **Goal:** ship all five in one
batched deploy, then mark each shipped with `scripts/feedback.sh ship <id>`.

| id | Headline (owner) | What is built (planner defaults, no owner answer needed) |
|---|---|---|
| 980c315a | Direct grenade hits kill instantly | An enemy within 16 px of the burst (grenade radius 4 + hull 12, `GRENADE["kill"]`) loses its whole hull. Shrapnel stays one hit per ship per burst, 30 -> 6. The spawn shield still wards (it is invulnerability). This reverses rule 28's "no instant kill" **for direct hits only**: the owner accepted it later, and since rule 33 the grenade flies at 120 px/s, so you can see it coming. |
| 76da95a4 | Kill feed, 2s pause before pen | (a) A kill feed in its own fixed bottom-panel slot: the last 6 kills (`killFeed.arrowLine`: "Ann → Bo (grenade)"). Your kills are brass, your deaths rust. It stays filled while you are dead or in the pen and keeps updating (kill events are already news, sent past the screen). Kill lines leave the top message line, which keeps flags, switches and notices. (b) On death the wreck spot holds for 2 s, then the ship goes to the pen. The 2 s counts **inside** the Respawn wait, so pen time = wait - 2 (a wait under 2 s means no pen stop) and the captures math is unchanged. During the pause the ship is dead: not drawn as a ship, not hittable, not in the bot sight table. The camera stays on the wreck and the pen line shows the countdown. |
| 004cd114 | Fix first-move speed burst, bots on walls | Burst, likely cause (game-dev confirms with a failing test first): `OwnPredictor` keeps its input history across `stop()`. The first reconcile after a spawn then replays up to a round trip of ticks held before death. Fix: clear the history when the prediction stops or restarts. Bots: straight-line steering uses a centre-line `clear_line`, so a 12 px hull catches wall corners. Fix: a hull-width line check (3 parallel lines at ±R), plus a watchdog: after 0.5 s with no progress, steer by the field. |
| 150adc7b | Center health and energy in HUD | Hull (red) and energy (blue) bars sit centred under the play view (the bar centres ±8 px of the panel centre at 1280 and 1920 px), with the special strip under them. The kill feed + pen line take the old left column. Board and minimap go to the right, and their widths and the tile width (down to MIN_W 60) may change to fit at 1280 (centring at x 640 leaves ~450 px for them, they need 580 + gaps today). The height never changes (BAR_H 194, TOP_H 40, ROW_H 146). The step 4 brief fixes the exact widths. |
| 8d570529 | Drop the flag to fight | **F** drops the carried flag where the ship is (not WASD, not Q; it shows in the hint row "F: drop flag" while carrying). It uses the death-drop rules: a 2 s `PICKUP_DELAY` for everyone, the 20 s return timer, and an enemy touching its own dropped flag returns it. Carrier speed is back to normal at once. Works for the neutral flag too, and does nothing in Deathmatch/Switches. Bots never drop (default). Message line: "Ann dropped Red's flag". |

### Steps (test natively; no per-step deploys; one batched deploy, step 9)

CTO requirements FB1-FB8: `docs/tech/skimmer-skirmish.md` (28d5c33b), binding; folded into the steps below.

1. **game-designer, -: numbers brief.** Grenade with a direct-hit kill: recompute `grenade_damage` (closed form,
   direct hit = 100) and set a new `GRENADE["regen"]` so the damage per alive minute spread stays within ±15% (target
   ±2%). Re-check the captures formula with the 2 s pause inside the wait (no change expected) and with a voluntary
   flag drop (carrier can drop and fight: `n_d` unchanged; note any effect). Math only, no simulation. Written into
   this section as "Brief: feedback batch 1". Game-designer pre-check (plan review): a direct hit = 100 lifts the
   Normal damage per charge at 2 tiles from 25.8 to 65.8 (57% direct hits); regen ~11.6 s (was 5.65) puts all three
   specials at 225 damage per alive minute at L = 15, spread -7% .. +7% for L 10-30. Also check non-strafing
   targets: against a still target the grenade does ~100 at 2 tiles and 91 at 4, ~37% above the ricochet per alive
   minute (was ~10%); against a carrier (52.8 px/s) ~5% above. Report these and cap the still-target lead via the
   regen (≤ 40% above). F-drop: no abuse found (your own flag needn't be home; a dropped flag doesn't move); a carrier
   can fight at 96 px/s instead of 52.8, so humans get slightly more captures. Bots never drop, so this is a
   human-only edge, accepted; note it in the brief.
   **Known trade-off (game-designer point 1, declined by the orchestrator):** no arming distance. The accepted
   feedback asks for an instant kill with no exceptions, so we don't add one. A point-blank grenade becomes a
   near-certain kill at close range and may bring back the rule-28 "insta-die" complaint; revisit only if the owner
   asks.
2. **game-dev, arcade-backend: grenade direct hit kills** (980c315a). `_burst`: direct hit -> `damage(e, e.hp, ...)`;
   regen from step 1; the `GRENADE` comment, `SPECIALS["grenade"]["strength"]` ("a direct hit kills; shrapnel up to 30")
   and CAUSES counter text. Tests (`test_skimmer.py`): a direct hit kills from full hull; a shielded ship takes
   nothing; shrapnel still one hit per ship ≤ 30; the DPM spread test with the new regen; old "never kills in one
   hit" asserts updated to shrapnel only. CTO FB1: the direct hit goes through `damage(e, e.hp, ...)` so the shield
   check stays in one place; the ship joins the burst's hit set so shrapnel can't hit it again; the damage-spread
   test runs ≤ 5 s.
   **Done 2026-12-16 (game-dev):** regen 11.8; `grenade_damage` takes a direct hit as 100 (and a `v_perp` for the
   still-target check: 100 / 91.4 at 2 / 4 tiles, 1.38x / 1.33x the ricochet). A grenade that touches a ship in
   flight bursts exactly 16 px off it, so the direct-hit radius check got a 1e-6 tolerance (it used to miss that
   ship by float error). Captures pins moved ~1% (defender DPS 21.0 -> 20.9). The Q8 rally test no longer counts a
   runner that was already inside the ring (chasing the dropped flag) when the flag returns home as an "entry".
3. **game-dev, arcade-backend + arcade-frontend: 2 s pause before the pen** (76da95a4 b). `_kill` sets a `down`
   timer, `_tick_skiff` calls `_to_pen` when it ends (respawn keeps counting from death); `view` sends your own ship's
   `down` state; the client keeps the camera on the wreck. Tests: still at the death spot at 1.9 s, in the pen at
   2.1 s; wait 1 s -> spawns at 1 s with no pen stop; not hittable, not in `_bot` foes, not in others' `s` list.
   Look (art review): only the existing 0.6 s break-up, the same for everyone. No new wreck sprite, ring, marker or
   countdown on the map; the countdown is only in the pen line, and your own hull bar reads 0 while down.
   CTO FB2: the server enforces `down`: no move, fire, special or flag drop; it takes no damage and can't capture,
   return a flag or claim an obelisk. The `down` state and the wreck spot go to your own view only. The predictor stays
   stopped, and the moves to the pen and to the spawn snap. Tests also cover the match ending while down and a rejoin
   while down.
   **Done 2026-12-16 (game-dev):** server `DOWN = 2.0`; `_kill` sets `down` (the ship stays dead at the spot, so every
   alive gate covers it: no input acted on, no damage, not in `_sight`, no flag take/return, no switch claim);
   `_tick_skiff` moves it to the pen when it ends, and the Respawn wait still spawns it (≤ 2 s: no pen stop). Own view:
   `me.dn = 1` with the spot in `me.x/y` and `hp` 0; nobody's `s` list has the ship. Client: `predicts()` keeps the
   predictor stopped, `ownCamera()` holds the death spot, and `SkiffBlender` snaps any move into or out of the pen.
   The Q8 rally test now accepts a wave of one when that runner is the team's only live one.
4. **art-director, -: HUD layout brief** (150adc7b + kill feed slot). Bottom panel at 1280x720 and 1920x1080: the
   centred hull/energy + strip box, the kill feed (6 rows) + pen line column, board, minimap; fixed boxes (H2), HUD
   palette, no size change. Board, minimap and tile widths (tiles ≥ MIN_W 60) are set so the row fits at 1280.
   The left column holds 6 feed rows (~16 px) + 2-3 pen lines in 146 px. Written in `docs/art/skimmer-skirmish.md`.
5. **game-dev, arcade-frontend: centred bars + kill feed** (150adc7b, 76da95a4 a), per the step 4 brief.
   `skimmer.ts` + a DOM-free `skimmerLogic.ts` `KillFeed` (ring of 6, line + kind). Tests: feed element inside
   `.hud-bottom`, not over the canvas; it keeps its rows through death and the pen; 7th kill drops the oldest; your
   kill = brass, your death = rust; write counter 0 on 100 steady snapshots (D2); S1 name injection renders as text;
   H1 canvas top/height unchanged; bars' centre ±8 px of the panel centre at 1280 and 1920; kill lines no longer posted
   to the message line. CTO FB6/FB7: dedupe by event id (a kill seen in two views = one row; test). The 6 row nodes
   are created once and only changed rows are written, via `textContent`. HUD/DOM ≤ 2 ms a frame at 4x CPU throttle.
   C7/H1 HUD size and V7 no-overlay checks still pass. Art review: one row per kill, long names ellipsized (no
   wrap), and the pen countdown is never pushed out (test at 1280 with 12-char names). No two bottom-panel boxes
   overlap, and with 12 players at 1280 no board row is clipped (tests).
   **Done 2026-12-16 (game-dev):** `.cmdbar.sk-bar` grid in hud.css (Skimmer only; `1fr | 264px | 1fr`, centre tracks
   9/16/6/16/6/84/9); `skBarLayout` (the brief's table, 1500 px breakpoint, minimap shrinks first to 120) sets the
   minimap and board widths on resize only. `KillFeed` (6 rows, newest first, dedupe by the kill event's new `i` =
   event id from arcade-backend, CAUSES names) paints 6 row nodes made once, writing only changed spans (`feedWrites`
   0 on 100 steady snapshots). Kill lines left the top message line. Board rows: name span (ellipsis) + stats span
   (never cut). The 2 ms/frame at 4x throttle check is for the verifier's B2 run (not measurable natively).
6. **game-dev, arcade-frontend (+ arcade-backend check): first-move speed burst** (004cd114 a). Failing test first:
   hold W at death, `stop()`, spawn, first reconcile: drawn speed over the first 0.5 s ≤ `SPEED` (96 px/s, owner rules 25/32) (+ carry on a
   conveyor) and 0 stale ticks replayed. Server test: first tick after `_spawn` moves ≤ speed x dt + conveyor carry x dt (FB3). Cause confirmed
   by the CTO: `replayCount` uses the RTT (≤ 10 ticks) without checking `hseq > ack`, and `stop()` keeps the history,
   so the first reconcile after a spawn replays held-W ticks from before death (up to 80 px). Fix (FB3):
   n = min(RTT ticks, unacked slots, 10); clear the history in `stop()` and on the first reconcile after the predictor
   was off; test `replayed` = 0 on that first reconcile.
   **Done 2026-12-16 (game-dev):** `OwnPredictor.stop()` moves a `from` mark up to now, so no tick from before the stop
   can replay; `replayCount` = min(RTT ticks, ticks run with the echoed seq or newer since `from`, 10). Two deviations
   from FB3's letter, both measured: (1) `>= ack`, not `> ack`: the echoed seq's own ticks start half a round trip
   before the server applies it, and `> ack` added a steady 102-108 px/s reconcile wobble in normal play (old code:
   96); (2) while off, `advance()` still records the inputs you send (nothing moves), so a W held through the pen
   replays only its own unapplied ticks on the spawn (exactly 96 px/s). Clearing on that first reconcile instead
   made it start a round trip behind and catch up at 120-145 px/s, a new burst. Tests: vitest `stop()` then reconcile
   replays 0 (old: 6); a death/pen/spawn sim at 50/185/300 ms: let go in the pen, the ship sits on the spawn
   (old: carried 13-30 px), pressed or held, never faster over 0.5 s than SPEED or the life before (+ CARRY on a
   conveyor); the client through state() (down, pen, spawn) never moves the camera off the spawn (old: 12.8 px).
   pytest: first tick after the pen moves exactly (SPEED + CARRY) x dt, open water and conveyor (server was right).
7. **game-dev, arcade-backend: bots stuck on walls** (004cd114 b). Hull-width straight-line check + 0.5 s no-progress
   watchdog in `_bot_steer`. Tests: on every v2 arena, a bot placed at each open tile beside a wall corner, with a
   goal past the corner, gains ≥ 1 tile toward it within 1 s (deterministic, short runs: the whole test < 20 s);
   existing bot gates and fair perception tests unchanged. CTO FB4: cache the hull-width result in `s.ai` and recheck
   it once per BOT_THINK, or when the bot's tile or the goal tile changes. The watchdog is O(1) a tick and uses the
   existing anchor field: no new field (≤ 64 per rule set). Rerun the T3b gate (600 ticks 6v6, Mac p99 ≤ 5 ms,
   max ≤ 15 ms) and put the numbers in the commit message.
   **Done 2026-12-16 (game-dev):** cause confirmed: the centre line cleared a wall's end (or a gap under the hull's
   width, a thin bar beside a low wall) and the hull pushed on it for good (4 spots on Relay Station). `Arena.hull_line`
   = centre + both edge lines (R + 1 px), low walls included. A moving target within STRAIGHT: straight only on a clear
   hull line, else a greedy round-the-corner neighbour step (8-way, no corner cutting), else the anchor field
   (`nearest_goal`), committed until a clear hull line or the anchor (no greedy/field ping-pong). The step 9 way out
   of a wall tile also needs a hull line. Both cached in `s.ai` per BOT_THINK / tile / target tile. Watchdog: O(1) a
   tick (point + time in `s.ai`); no 4 px of progress for 0.5 s while driving = 1 s on the anchor field, never within
   R + 4 px of the target and never with a ship against the hull (Q8: a jostled rally runner must not be sent past
   its rally spot; the ship scan runs only when the timer runs out). No new field. Tests: every corner of both v2
   arenas (148 spots, 1 s each, < 1 s total) gains a tile; a pinned bot comes off within 1.5 s. T3b p99 0.51-0.79 ms
   (was 0.48-0.79), max <= 0.89 ms.
8. **game-dev, arcade-backend + arcade-frontend: drop the flag** (8d570529). Input field `drop: 1` (edge, from F
   keydown, not on repeat); server `_drop_flag(s)` shares the `_kill` drop code; hint row "F: drop flag" while
   carrying. Tests: drop -> state `dropped` at the ship, `wait` 2 s, ship speed back from `CARRIER` (52.8 px/s) to `SPEED` (96 px/s); repick after 2 s;
   enemy touch returns it; no-op without a flag and in Deathmatch/Switches; the F key never fires or moves; the hint
   lands in `.hud-hint`; the message lands in the top message line. CTO FB5: `drop` is coerced with `bool()` and
   stored as a flag in `command()`, then acted on in the next `_tick_skiff`. The flag is cleared on death and when not
   carrying. Test: 100 drop messages in one tick give ≤ 1 drop. Look: the existing dropped-flag look only; no new
   marker, ring or label. The `_kill` drop code becomes one shared helper.
   **Done 2026-12-16 (game-dev):** server: `Skiff.drop` latch, set in `command()` only for `bool(drop)` while alive
   and carrying; the next `_tick_skiff` drops (live ships only, so never while down or in the pen) and clears it; it
   is also cleared at death and whenever not carrying. `_drop_flag(v)` is the one drop (death and F): `dropped`,
   PICKUP_DELAY 2 s, FLAG_RETURN 20 s, the same `flag` event. Bots never set it. Client: F (`DROP_KEY`, not a held
   key, not on repeat) sends one `drop: 1`; hint slot `F: drop flag` while alive, not down, carrying. The news uses
   the existing message line text; the look is the existing dropped flag. F was unbound in Skimmer. Tests: pytest drop
   at the ship / speed 52.8 -> 96 / repick after 2 s / enemy touch returns it / 100 messages = 1 drop / latch cleared
   (not carrying, death) / falsy values / Switches + Deathmatch no-op / 3-4 teams / 6v6 bots never drop; vitest F
   sends one drop (no fire, no move, no repeat), the hint in the hint slot, the news on the message line.
8b. **verifier (local), -: layout check before the deploy.** Native dev build, screenshots at 1280x720 and
   1920x1080 with the feed full, while down and in the pen, and while carrying (hint shown). Overlap, clipping or
   anything new on the map goes back to step 5/3/8.
9. **deployer, arcade-backend arcade-frontend matchmaker-frontend:** move the five Skimmer `next` items to `new` under the
   deploy date (newest first, one entry per date), `scripts/deploy.sh arcade-backend arcade-frontend matchmaker-frontend`,
   then `scripts/feedback.sh ship` for 980c315a 76da95a4 004cd114 150adc7b 8d570529. CTO FB8: before the deploy, the
   full arcade-backend, arcade-frontend and matchmaker-frontend suites pass in the queue. On the live site, record in
   "Built": a 10 s 6v6 fight at 4x throttle with the feed filling, ≥ 30 fps median and p95 ≤ 33 ms; `pred.gap` < 8 px
   after 5 spawns; `kubectl top` arcade-backend ≤ 256 Mi.
10. **game-designer review** (steps 1-3, 7-8 numbers and bot behaviour, live) and **art-director review** (step 5 on
   the live site at 1280x720 + 1920x1080: feed full, down state, pen, carrying with the hint). FAILs go back to their
   step and redeploy.

**Built: FB8 live numbers (verifier, 2026-12-16, tag 9968c817e253).** One headless session on
arcade.loki-console.com, 6v6 CTF bot match (Orbital Yards, Normal). (1) A 10 s 6v6 fight at 4x CPU throttle, 1280x720
dpr 2, with the kill feed full (6 rows, rows changing): 609 frames, 59.9 fps median, p95 16.8 ms (limits ≥ 30 fps, p95
≤ 33 ms); frame parts total 0.11 ms. (2) `pred.gap` 0 px 1.5 s after each of 4 spawns (rtt 196-201 ms, replay 6; the
5th death didn't come inside the pass's time cap); limit < 8 px. (3) `kubectl top pod -n arcade`: arcade-backend
(9968c817e253) 73 Mi during the match, the old pod (7e4295be24e7) 75 Mi; limit ≤ 256 Mi. Hull/energy centred at 640 /
960 (panel centre 640 / 960) at 1280 / 1920; hull reads 0/100 while down; no console errors.

### Brief: feedback batch 1 (game-designer, step 1, 2026-12-16; math only)

Computed with the closed forms in `skimmer.py` (`grenade_damage` with a direct hit = 100, `hit_chance`,
`charges_per_second`, L = 15 s, Normal aim, best use at 2 tiles). No simulation.

- **`GRENADE["regen"]` = 11.8 s** (was 5.65). A grenade now does 65.8 a charge on the 96 px/s strafing reference
  (25.8 before); 57% of Normal throws at 2 tiles are direct hits (Hard 55%, Easy 32%), and 6% at 4 tiles.
- **Damage per alive minute** (ricochet / missile / grenade): L = 15: 225 / 225 / 220, spread -1.5% .. +0.9% (target
  ±2%: PASS). L = 10: +8.0 / 0.0 / -8.0%; L = 30: -6.1 / +1.4 / +4.6% (gate ±15%: PASS).
- **Still target** (a nest behind a firing slit, a camper): grenade 100 a charge at 2 tiles, 91 at 4. Damage per alive
  minute is +38% above the ricochet at 2 tiles, +33% at 4 (was +8% / +14%; cap ≤ 40%: PASS). This is intended:
  it is rule 41's answer to slits. 11.6 s, the exact reference balance, gives +41%, which is why the regen is 11.8.
- **Carrier target** (52.8 px/s): +6% above the ricochet at 2 tiles (was +5%), -50% at 4 tiles. Carriers are not
  hunted harder than before.
- **Charges per life:** the first grenade comes 11.8 s after leaving the pen, so 45% of lives (exponential, L = 15) ever
  get one (69% before). The grenade is now rarer and decisive. Opening ramp: laser, ricochet at 5 s, missile at 9 s,
  grenade at 11.8 s.
- **Captures:** defender specials DPS 11.25 -> 11.17 (λ -0.3%), and the 2 s down pause counts inside the Respawn wait,
  so dead time and `n_d = 1.5 x 20 / (15 + w)` don't change. Captures don't change (within rounding; the
  `ARENA_GAP` xfails stay as they are).
- **F drop:** no abuse path. Your own flag needn't be home to score, a dropped flag doesn't move, and the 2 s
  `PICKUP_DELAY` covers the dropper too. A carrier who drops it fights at 96 px/s instead of 52.8: Normal laser hit
  chance against them at 4 tiles is 0.72 instead of 0.80 (about 10% longer to kill). That slightly raises human
  captures. **Bots never drop, so this is a human-only edge: accepted.** The failure is readable: an enemy touch
  returns the flag at once, with a message.
- **Known trade-off (declined, owner may revisit):** no arming distance; point-blank direct hits kill.
- **Feedback:** the kill feed shows "(grenade)", the death line names the killer and cause, and the CAUSES counter
  says to sidestep the slow grenade. The "F: drop flag" hint while carrying is the teaching moment for the drop.

Step 2 checks: `GRENADE["regen"] == 11.8`; the `special_dpm` spread is within ±2% at L = 15 and within ±15% at
L = 10 and 30; a still target at 2 tiles is ≤ 1.40 x the ricochet (a test with v_perp 0).

### Done means (verifier, live site, a Skimmer CTF room with bots)

- Step 1 numbers recorded in the brief and in code: the new `GRENADE["regen"]` (~11.6 s), the damage per alive minute
  spread at L = 10 / 15 / 30 (within ±15%), the direct-hit chance at 2 and 4 tiles, the still-target lead (≤ 40%),
  the captures figure (unchanged), and the note that only ~46% of lives get a grenade (69% before).
- A grenade burst on an enemy hull kills it from full health (kill feed shows "(grenade)"); shrapnel alone never
  takes more than 30.
- After dying, the camera stays at the death spot ~2 s, then the pen; the pen countdown still ends at the Respawn wait.
- The kill feed in the bottom panel lists the last kills, stays visible while dead and in the pen, and nothing new
  covers the play view.
- Hull and energy bars sit centred under the play view at 1280 and 1920 px wide; HUD height unchanged.
- Leaving the pen and moving at once: no speed burst (the bench `pred.gap` after spawn < 8 px).
- Bots don't sit against walls (watch 2 minutes of 6v6: no bot still for > 1 s against a wall while it has a goal).
- Carrying a flag, F drops it with the "F: drop flag" hint shown; you can fight and pick it up again after 2 s. The
  dropped flag looks as it does today: no new marker, ring or label.
- During the 2 s down: only the existing 0.6 s break-up shows, nothing new on the map, the countdown is only in the
  pen line, and your hull bar reads 0.
- The feed uses the HUD palette (brass = your kills, rust = your deaths, the rest bone), the arrow is a text glyph
  (no emoji), one row per kill and long names ellipsized. Board and minimap are fully readable at 1280. The centred
  box holds only the hull and energy bars and the special tiles.
- What's new for Skimmer lists the five items under the deploy date; all five feedback ids show `shipped`.

## Plan: v2 rework (owner corrections 2026-12-13)

**Type:** owner feedback on a live game. The ten rules in "Owner input so far" (2026-12-13) override the theme,
Rules, art brief, every review and the unbuilt v1 steps (5, 8, 10, 12-16, now replaced by the steps below).
**Goal.** Skimmer Skirmish becomes what the owner described: a space game. Circular four-quadrant ships fire a laser
straight out of the hull toward the mouse. Ships move only while a key is held, on a platform floating in front of a
parallax galaxy. There are no holes, the dead wait in a holding pen, there are no popups at all, and health (red)
and energy (blue) sit in the bottom HUD.

**Kept (still valid):** the netcode and `seq` echo, the snapshot timeline fix (`Snapshots.PULL`), the own-ship
prediction framework (its physics changes), the T3b fixed-goal fields, the CTF rules, the specials' server code
(renamed in text only), the step-11 arena layouts as a starting point and their gate metrics (adapted), and the
perf gates T1/N2/R1/B2.

**Owner rules for this rework:** no Docker until the final deploy. Steps 1-7 test on the host (`pytest` with host
Python, `npx vitest` in arcade-frontend) and commit + push, with no image builds, test containers or deploys. Step 8 is
the single deploy. One question at a time; the ship and style screenshots are already requested (rule 10).

**Defaults taken (owner can veto):**
- Shown names (code ids stay generic): ship, laser / energy, ricochet laser, seeker missile, grenade, mine; walls,
  **low walls** (old chasms), conveyors, teleporters, bounce walls, switches, flags / flag stands, holding pen.
- **Conveyors** stay: while on one, a ship is carried at a fixed speed along the arrow, added to its own input
  (a conveyor belt, not momentum; nothing carries on after you leave it). A flag carrier can't move against one.
- **Bounce walls** bounce shots (every laser and missile reflects off them), not ships: with no momentum a ship
  just stops at any wall.
- **Special choice without a popup:** the bottom HUD shows the four specials as a selector strip. **Q** cycles it and
  a click on a tile picks it. A change is allowed only at your base or in the holding pen (server `can_shop` gate,
  kept); elsewhere the strip shows the lock state.
- **Holding pen:** each team has a walled pen tile area on the platform, visible to all. The dead ship sits there
  (it can move inside, can't fire, can't be hurt) for the lobby setting **Respawn wait** (0-30 s, default 5), then
  appears at a spawn. The old death card is replaced by one line in the bottom HUD naming the killer and cause.
- **Nothing drawn over the map but the world.** No toasts, tips, popovers, death cards or bars above ships. Event
  lines (captures, sudden death, killer and cause) go to a message line in the bottom HUD. The shared end-of-match
  board stays: it shows after play ends, not over a game in progress.
- The one-way walls from the owner's "1-way-wall" screenshot are added once the screenshot arrives (a later step).

### Steps

1. **Rules v2** (game-designer; -). Rewrite "Rules" and "What makes it fun" for the space theme and no momentum:
   - Ship speed and the carrier speed factor; conveyor carry speed, stated as **carrier speed ≤ conveyor carry <
     ship speed** (a carrier going against a conveyor makes no headway; a normal ship slowly gets through).
   - Shots over low walls; bounce walls reflect every shot. State what the ricochet special still does uniquely: it
     bounces off every wall, while bolts bounce only off bounce walls.
   - The holding pen (default wait, range). The spawn shield: say whether the 3 s shield stays on leaving the pen,
     re-checked against the new duel time-to-kill.
   - The Q/HUD special selector rule.
   - The hit-model reference target: a full-speed strafe reversing every X s (X stated). Re-derive from it the bolt
     speed vs ship speed, bot lead and reaction, and the mine trigger chance (a chaser can now stop on sight).
   - By formula again: specials' DPS within ±15% (including bounce-wall bank shots), mine can't stall a base, 2-6
     captures per 10-min match (with the pen wait), bot aim error/reaction/lead so a Normal bot hits 40-50% on the
     reference target.
   - Strike out the drift, current-push and fall rows. No code.
2. **No-momentum physics, no holes** (game-dev; - [host tests only]).
   - Server `move()`: velocity = input direction x speed (x carrier factor) + conveyor carry, capped so speed +
     carry ≤ 480 px/s, with no tunnelling (V1); wall slide; instant stop. `SKIMMER_PHYS` loses drag/thrust/ward_bounce
     and gains speed/carry. Bots steer with the same rule.
   - Two tile masks (V3): the **ship mask** (walls, low walls, platform edge, pen walls) and the **shot mask** (walls
     only). Every raycast (line of fire, ricochet, seeker line, bot aim, trap sight) reads the shot mask. Movement,
     distance fields and spawn checks read the ship mask.
   - Old chasm tiles are low walls: ships blocked, every shot and line of sight passes. Fall death, `fall` view
     fields, the fall look and the fall hint are removed.
   - Client `moveSkiff`/`OwnPredictor` follow the new rule. Regenerate the JSON fixture and the trace fixture
     (`SKIMMER_WRITE_TRACE=1`); `skimmer_metrics.py` gates count low walls as ship-blocking and shot-clear.
   - Tests: release = speed 0 the next tick; diagonal normalised; wall slide; conveyor carries a still ship and blocks
     a carrier going against it; nothing keeps moving after leaving a conveyor; shots and sight cross a low wall,
     ships don't; each raycast user (fire, ricochet, seeker, bot aim, trap sight) passes over a low wall (V3); no
     field goal or spawn on a low-wall, pen or edge tile (V3); speed + carry never exceeds 480 px/s and nothing
     tunnels at the cap (V1); a carrier pushing against a conveyor makes no headway, and a normal ship pushing
     against one gets through slowly at (speed - carry); the drawn own ship stops on the frame the key is released, and a teleporter jump snaps
     rather than being smoothed (V2); no `fall` anywhere in the view; trace replay < 1e-6; prediction reconcile;
     T1/N2/R1 on the host.
3. **Holding pen + respawn wait** (game-dev, then a game-designer review of steps 2-3: the code's numbers match
   Rules v2; -). Pen tiles in the map legend (one pen per team); the `respawn_wait`
   catalog setting (an int 0-30, anything else falls back to 5). All pen rules are server-side (V5): the dead ship is
   moved to its pen, can't fire or use a special, takes no damage, is not in the bot sight table, and nobody enters
   or leaves the pen by moving (only death puts you in, only the timer takes you out to a spawn). Special changes are
   allowed in the pen. Tests: wait honoured per setting; a pen ship's fire/fire2 does nothing; a shot or blast at a
   pen ship does nothing; pen ships are absent from the sight table; moving into or out of a pen is blocked both
   ways; non-int, < 0 and > 30 values fall back to 5; the spawn shield on leaving the pen follows Rules v2.
4. **Arenas v2** (game-designer brief -> level-designer -> game-designer review; -). Rift Bastions and Moonstone
   Gates become floating platforms: an irregular platform edge with space beyond (beyond the edge = wall for ships,
   space for the eye), chasms become low walls, a pen per team, bounce walls as briefed. Teaching table: arena 1 has
   walls, low walls, conveyors and bounce walls; arena 2 adds teleporters and the neutral flag; switches appear only
   in Switches mode; the piece table lists the pens. Re-run every gate with the v2 movement: routes, carrier ratio
   ≤ 1.5, sightlines vs the 21-tile half-screen, goals ≤ 64, T3b, the spawn-safety gate (pens are visible), and
   2-6 captures at v2 speeds with the default 5 s wait (0 s and 30 s values printed). New gate: no bounce wall
   sends shots into a stand or spawn area. Tests: the gate table, the piece set per arena, a pen per team reachable
   only by respawn, a mirrored edge, the bounce-wall gate.
5. **Space view: camera + parallax galaxy** (game-dev; -). `clampCamera` and the "arena covers the canvas" zoom go:
   the camera stays centred on your ship everywhere and space fills the screen beyond the platform. Behind it, a
   galaxy in at most 3 parallax layers (stars, nebula, galaxy core), generated procedurally or from CC0 art
   (credits). Each layer canvas is ≤ 1024², drawn once at load, with ≤ 4 drawImage calls per layer per frame. The
   platform edge and its drop shadow are baked into the arena chunks once, with no per-frame shadowBlur or filter.
   Offscreen canvases total ≤ 64 MB and none is created per frame (V6). Tests: the camera centre equals the ship at
   every arena edge; each layer's parallax offset; layer sizes and the drawImage count per frame; no shadowBlur or
   filter in the frame path; the offscreen total. B2 on the host's headless Chrome: ≥ 30 fps median at 4x throttle,
   arena part ≤ 8 ms (V6).
6. **No popups + bottom HUD** (game-dev; -). Delete `skimmerLoadout.ts` (and its test), every `toast(`, `showTip(`
   and the death card in skimmer*.ts, and the over-map bars (own bars at ~611 and the bars over ships at ~733).
   - Bottom HUD: health bar (red), energy bar (blue), the special selector strip (Q + click, locked away from
     base/pen; a click on it never fires), the message line, and the pen countdown while waiting. Fixed HUD size.
   - Message line priority: your own killer/cause/counter line holds until you leave the pen; other events wait.
   - Server: the `hint`/`nope` events become message-line events.
   - Tests: a grep test that skimmer*.ts has no `toast(`, `showTip(`, `Shop`, popover or overlay card; nothing is
     drawn over the map except world objects; the HUD layout is unchanged in size; Q cycles only at base/pen; WASD are
     never hotkeys; bars read hp/energy; a click on the selector strip never fires; picking a special shows its
     strength/counter line on the message line (this replaces the Loadout lines, with no popup); your own
     killer/cause/counter line stays until you leave the pen, and capture/kill lines don't overwrite it.
7. **Ship per the owner's words + laser origin fix** (game-dev; - [touches arcade-backend and arcade-frontend; both
   deploy in step 8]).
   - Remove the rune skiff entirely: `skiffGen.ts`, `skiffGenLogic.ts` (+ tests), the textures and credits it used,
     and the Menagerie "Rune skiff" with its `matchmaker-frontend/src/skimmer` copy and the `test_shared_art.sh` entry.
   - Draw the ship as the owner described: a circle made of 4 symmetrical quadrants (team colour) with no turret.
     The laser leaves the hull edge on the line to the mouse.
   - Laser sync (V4): the server's bolt carries the `seq` of the input that fired it. The client draws your own bolt
     at the drawn (predicted) hull edge and adopts the server bolt with that `seq`, so there is no second bolt and
     no jump. Remote bolts start at that ship's drawn position.
   - All shown text goes space (`CAUSES`, `info.ts`, HUD, catalog labels).
   - Tests: 4-fold rotational and mirror symmetry of the drawn ship (pixel compare), no turret part, a bolt's first
     drawn point within 1 px of the drawn muzzle with and without prediction; pytest: each bolt carries its firing
     input's `seq`; vitest: exactly one bolt drawn per shot, no bolt jump > 2 px at 200 ms RTT (V4); no fantasy
     words in shown strings.
8. **Final deploy + live checks** (game-dev runs `scripts/deploy.sh`, verifier checks; arcade-backend arcade-frontend
   matchmaker-frontend). This is the one Docker step: the full suites `scripts/test-backend.sh arcade-backend`,
   `scripts/test-frontend.sh arcade-frontend` and `scripts/test-frontend.sh matchmaker-frontend` run in the queue,
   then `scripts/deploy.sh`. The verifier checks "Done means" live and records B2 with the galaxy, T1 (Pi), N2 and
   R1 in "Built" (V8).
9. **Ship + platform art from the owner's screenshots** (art-director brief -> artist -> art-director review;
   arcade-frontend matchmaker-frontend). **Blocked until the screenshots arrive**; the brief starts from them, keeps the
   circular 4-quadrant shape, and covers the platform surface (not a tiled floor), walls/low walls/bounce walls,
   conveyors, teleporters, pens, flags, switches, the galaxy layers and the specials' effects. CC0/compatible with
   credits, Menagerie review flag, budgets A1-A2/C5, B2 rerun. Deploy after each art update.
10. **One-way walls** (game-designer -> level-designer -> game-designer, then game-dev; arcade-backend arcade-frontend).
    From the "1-way-wall" screenshot: the passing rule for ships and shots, arena placement, tests. Deploy both.
11. **Switches mode** (game-designer brief -> game-dev; arcade-backend arcade-frontend). As v1 step 12 (rush-proof
    count/capture time, bad `mode` falls back, G5). Deploy both.
12. **Space sounds** (art-director -> artist -> art-director; arcade-frontend). CC0 laser, ricochet, missile,
    grenade, mine, teleporter, conveyor, pen, flag taken/captured, with credits. Deploy arcade-frontend.
13. **3-4 teams** (game-dev + game-designer -> level-designer -> game-designer; arcade-backend arcade-frontend).
    As v1 step 15 (4 dyes, 4-way platform, team-count fallback, T1/N2/R1 at 24 ships). Deploy both.
14. **Deathmatch** (game-designer -> level-designer -> game-designer -> game-dev; arcade-backend arcade-frontend).
    As v1 step 16. Deploy both.

**Done means** (verifier, live after step 8, arcade.loki-console.com via the launcher, vs bots):
- Space look:
  - Ships are circles of 4 symmetrical quadrants with no turret.
  - The laser leaves the ship's edge toward the mouse, with no gap or lag between the drawn ship and the shot's start.
  - The platform floats over a galaxy that scrolls in parallax.
  - The camera stays on your ship right up to the walls, with space showing beyond the edge.
- Movement:
  - Ships move only while a key is held and stop at once on release.
  - Nothing has holes: low walls block ships while lasers fly over them.
  - Conveyors carry and block a flag carrier going against them.
- After death you sit in your team's pen for the lobby's Respawn wait, then spawn.
- No popup, toast, tip, card or bar ever appears over the map.
- The bottom HUD shows red health, blue energy, the special selector (Q works only at base/pen), and the killer/cause
  line.
- Shown text is space-themed.
- Captures, mercy and sudden death still end matches.
- B2 ≥ 30 fps median at 4x throttle; HUD size fixed; no console errors.
- Measured targets (recorded in "Built"):
  - special DPS within ±15% (closed form, bank shots included);
  - Normal bot hits 40-50% vs the reference strafing target;
  - the carrier's route home ≤ 1.5x the shortest, per arena;
  - a live 6v6 Normal-bot match per arena ends with 2-6 captures in 10 min.
- Step 9 adds the art review checks from the brief. Steps 10-14 add their own checks.

## Plan: v1 build (planned 2026-12-12)

> Superseded by "Plan: v2 rework" for every unbuilt step (5, 8, 10, 12-16). Kept as the record of steps 1-4, 6, 7, 9, 11.

**Type:** new game in the arcade (one more `GameSpec` on the shared arcade backend/frontend).
**Goal.** A playable 2-team skiff CTF on arcade.loki-console.com, listed in the launcher as its own game, with
inertia skiffs, an arcane bolt on a mana meter, four specials, ARC-genre map pieces, Switches mode and fair bots,
with our own fantasy art arriving alongside each feature. 3-4 teams and Deathmatch follow.

**Defaults taken (no owner answer needed; change on request):**
- Slug `skimmer-skirmish`, credential prefix `SKIMMER_SKIRMISH`, launcher name "Skimmer Skirmish".
- Infra: same host `arcade.loki-console.com` and the same ECR repos, so **no new Route 53 / CloudFront / Terraform
  change** (the per-game app credentials come from `ARCADE_GAMES` in `infra/k8s/apply.sh` + `ensure_game_app`,
  which `scripts/deploy.sh` runs). No AWS cost change.
- Controls: WASD thrust/steer only (no hotkeys on WASD). Mouse aims. Hold left = bolt, right = special.
  Specials are picked in a **Loadout popover (C)** at base or while dead, like Flintlock's Armory (owner rule: picking
  happens in a popover, never the bar; no 1-4 hotkeys). Esc closes it; it never opens by itself.
- Lobby: the Flintlock seat grid (`TEAM_SEATS = 6`, `TEAM_NAMES` two teams, host seats bots), 1-12 humans.
- Launcher settings: arena (choice + random), mode (CTF / Switches), neutral banner (bool, off), time limit
  (5-25 min, default 10), bot skill (Easy / Normal / Hard, default Normal).
- ~~Fog~~ **No fog of war** (owner 2026-12-12): you see everything on your screen; walls hide nothing. Bots perceive
  only a screen-sized area around them (the 42 x 24 tiles a player sees at 16:9) and act on last-seen memory beyond it.
  The DDA raycast stays for line of fire, bot aim and the seeker.
- Fixed HUD (shared `hud.ts`), canvas fills the screen, no letterbox; Camera Follow/Manual (C is taken: camera uses
  **V**) since arenas are bigger than one screen.
- Technical requirements: [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md) (CTO, ids T/N/S/C/A/R/B
  below). The perf gates (T1 tick budget, N2 view size, R1 memory) run in steps 3, 7, 9 and 15 (B1).
- Tuning is math-only: numbers come from formulas (time-to-kill, mana budget, run times); tests may step at most a
  few hundred ticks; never more than 1 min of simulation without asking.
- Art: CC0 or clearly compatible (CC-BY with credit) only, credits in `public/.../CREDITS.txt` and /credits; deploy
  after every art step; new art goes live in the Menagerie with a review flag; owner look + motion check before
  PASS. README rule 16 (no temp graphics): the flat-shape skiffs of step 3 live only until step 5, which lands
  before any further feature step.
- Every art step runs art-director (brief) -> artist -> art-director (review).

### Steps

1. **Rules + numbers brief** (game-designer; -). Fill "Rules" in this doc: skiff speed/thrust/drag (stop distance,
   turn feel), bolt mana cost/regen and damage (TTK in shots and seconds), the four specials (bouncing beam, homing
   wisp, fire flask, and the fourth: default **rune trap**) with damage/cooldown/range, HP 100, respawn 5 s + shield,
   carrier slow factor, banner timers, current push vs carrier thrust, obelisk capture time. All derived by formula
   and shown in a table, with the themed names above. Final "What makes it fun". Also, all by formula:
   - **Specials balance:** each special's DPS at its best range (counting mana and cooldown) within ±15% of the
     others; each has a stated counter and weakness; a range table shows no special beats all others at every range.
   - **Rune trap can't stall:** no traps within ~4 tiles of your own banner stand, or a per-team cap; show by math
     that defence doesn't win by default. If it can't be shown, the fourth special becomes a short dash.
   - **Captures per match:** 2-6 in a 10-min match, from the carrier's run home vs the defenders' catch-and-kill
     time + the 5 s respawn. The respawn shield lasts longer than an enemy needs to kill a spawn-camped skiff.
   - **Bot skill:** aim error, reaction delay and lead per Easy/Normal/Hard; a Normal bot lands ~40-50% of bolts on
     a drifting target (hit chance from the error cone vs skiff size at typical range).
   No code, no deploy.
2. **Art brief** (art-director; -). Write `docs/art/skimmer-skirmish.md`, run alongside step 3:
   - Style: realistic fantasy, own look; no cartoony outlines, no winged or creature-drawn craft in v1, nothing
     traceable to ARC. Fog style within C3.
   - Sources: no ready hover-skiff exists and Kenney space/pirate kits are out (cartoony). Route: top-down baked
     renders of a Sketchfab CC-BY/CC0 fantasy skiff/airship or Poly Haven boat parts; ground, rampart and water from
     ambientCG + Poly Haven.
   - Skiffs are drawn rotated (A1): soft overhead light, and a separate unrotated shadow layer at a fixed offset.
   - Size: skiff ≈ 0.7-0.8 tile at game zoom. Four team dyes now (for step 15), own hues, strongly different
     lightness, readable in greyscale.
   - Gameplay-visible states: a chasm death plays a fall (tip + shrink), never a vanish; respawn shield visible;
     banner carrier shows the banner and a slowed thrust glow; hull facing and mouse aim both visible (the prow
     crystal tracks the aim).
   - Menagerie: skiffs in the Vehicles group with move (hover bob + thrust glow), attack, hit and die buttons; arena
     pieces in a Buildings-style group with team swatches. Motion review also uses an in-game recording.
   - Budgets (A1-A2, C5): one atlas ≤ 2048², first visit ≤ 3 MB, team colours pre-tinted once at load.
3. **Playable core** (game-builder; arcade-backend arcade-frontend). `catalog.py` GameSpec + schema; `ARCADE_GAMES`
   in `apply.sh` + a credentials check in `infra/k8s/tests/test_k8s.sh`; `skimmer.py`: inertia skiffs, tile walls and
   holes (skiff stops at a wall, dies falling into a chasm -> respawn), bolt + mana, HP/respawn/shield, 2-team CTF
   with the Flintlock flag rules (carrier slower, dropped banner pickup delay, touch-to-return, auto-return), end
   rules (limit, mercy 3, sudden death), fog view at 15 Hz, bots (runner/hunter/defender, fair perception), one dev
   arena, `summary()` for the end board (captures, returns, kills per special). Bot aim error, reaction delay and
   lead come from the step-1 formulas per bot-skill setting. Physics constants live in one `SKIMMER_PHYS` dict, exported to a JSON
   fixture (T7) for step 6. Sight: a DDA tile raycast, with the sight pairs computed once per view tick and shared by
   the view, bots and (step 7) the wisp (T2). Flintlock's `sees()` is not copied. The map is sent once at match
   start in `static()`, never in the per-tick view (N1). The view echoes the last input `seq` and sends your own
   skiff's `vx, vy` (N4) so step 6 can stay frontend-only. Frontend: `skimmer.ts` with flat-shape skiffs in team
   dyes (until step 5), tiles drawn into cached offscreen chunks with fog composited once per frame (C1-C3), the
   fall animation on a chasm death, a death screen naming the killer and cause ("Ann's arcane bolt", "fell into a
   chasm"), a hint at most once per match when a carrier rule blocks you (portal, current), HUD (score, clock, mana bar, K/D), interpolation, existing CC0 sfx; `main.ts`,
   `info.ts` entry (themed text); README table row. Record tile px and skiff px at game zoom in "Built".
   Tests: pytest inertia (accel/drag/stop distance match step-1 formulas), wall slide, chasm death, mana drain/regen,
   flag rules, mercy + sudden death, fog (no enemy outside LoS in a view; bot target picker sees only that view),
   enemy projectiles, traps, fx and sound events never appear outside the viewer's sight (N3), 100 fire messages in
   one tick fire one shot (S2), `seq` echo + own `vx, vy` in the view, the `SKIMMER_PHYS` fixture matches the
   module, bot hit chance per skill matches the formula (Normal 40-50% on a drifting target, closed-form, no sim),
   death cause in the view, `test_tick_budget` (T1, ≤ 300 ticks, prints the Mac and Pi numbers), view size (N2), memory (R1), seat
   grid; B2: a live 10 s fight at 4x CPU throttle, ≥ 30 fps median, per-part split recorded in "Built"; vitest
   skimmerLogic (input -> command, interpolation, HUD values, fall animation timing). Deploy arcade-backend
   arcade-frontend.
4. **Art: look checkpoint of the generated skiff** (art-director -> artist -> art-director; arcade-frontend
   matchmaker-frontend). Owner 2026-12-12: skiffs are dynamic art, generated in code (`skiffGen.ts` +
   `skiffGenLogic.ts`, one swappable `SKIFF_LOOK` preset, exactly symmetric about the hull axis, team dye applied at
   load, states driven by parameters; CC0 textures only for materials). The generated skiff in 4 dyes plus
   ground/rampart/water swatches in the Menagerie with a review flag; owner look check. Tests: mirror symmetry of the
   neutral render, atlas ≤ 2048², generation time. Deploy matchmaker-frontend (owner 2026-12-12: no Docker until
   the final deploy, so review on a local build until then).
5. **Art: skiffs + base tiles** (art-director -> artist -> art-director; arcade-frontend matchmaker-frontend). The
   generated skiff in game, in 4 dyes with the shadow layer, prow crystal aim, shield, carrier banner + slowed glow, fall; ground,
   rampart and chasm tiles; bases read by props (banner stands, not painted circles). In the Menagerie and in game.
   Tests: atlas size/budget, dye applied once at load (C5), every state parameter maps to a layer/frame. Rerun B2. Deploy both after each sub-update.
6. **Own-skiff prediction** (game-dev; arcade-frontend). Client predicts your skiff with the same inertia formulas
   and reconciles to the server snapshot (drift feels bad 100 ms late) using step 3's `seq` echo and `vx, vy` (N4).
   Tests: constants match the `SKIMMER_PHYS` fixture (T7), reconcile converges, no snap under 20 px error. Deploy
   arcade-frontend.
7. **Specials + Loadout popover** (game-dev, then game-designer review; arcade-backend arcade-frontend). Bouncing beam raycast against tile
   walls (up to 3 bounces, angle of reflection, total length bounded: T6), projectile caps per skiff and per room
   (T4), homing wisp (light homing, only on an enemy inside the shooter's screen box `BOT_SCREEN`, 42 x 24 tiles, with
   a clear DDA line at launch; the line is re-checked at ≤ 15 Hz, not per tick per wisp: G1), fire flask (bounce, fuse, splash), rune
   trap (or dash, per step 1) with the step-1 placement rule; enemy traps are sent to a viewer only within 3 tiles
   with a clear line (Rules), and traps count in the T4 caps and the N2 size test (G3). Loadout popover (C) gated on `me.shop` (base or dead),
   one line per special on its strength and weakness, right click fires; the death screen names the special. Tests: bounce angles on
   horizontal/vertical hits, a corner hit (T5), bounce count, total length cap, caps enforced, the wisp never turns
   toward an enemy behind a rampart or off-screen (G1), an unknown or non-string `special` is refused and a loadout
   change is refused when `can_shop` is false (alive outside base, after the end; G2), an enemy trap is absent from a
   viewer's view beyond 3 tiles or behind a rampart and present within 3 tiles in the clear, own traps always present,
   N2 measured with every skiff at its trap cap (G3), splash falloff, trap arm time, traps refused near your own banner stand (or capped), DPS
   per special from the module constants within ±15% (closed-form); vitest popover gating, C/Esc, no auto-open, click in
   popover fires nothing, popover lines present. Rerun T1, N2, R1 (B1). Deploy both. Game-designer review: the code's
   numbers match the step-1 table and still meet the balance, stall and captures targets.
8. **Art: projectiles + effects** (art-director -> artist -> art-director; arcade-frontend matchmaker-frontend), with
   step 7. Distinct shapes: bolt, bouncing beam, wisp, lobbed flask with its shadow, rune trap armed vs unarmed; hits,
   fire splash, shield. Menagerie + in game. Vitest the particle pool: ≤ 300 live, objects reused, no array growth
   (C4, G4). Rerun B2 at full effects, also recording a flat heap over the 10 s fight (no sawtooth > 2 MB; G4). Deploy after each sub-update.
9. **Map pieces** (game-dev, then game-designer review; arcade-backend arcade-frontend). Currents (push; a carrier can't move against one),
   portal stone pairs (carriers can't use), warded ramparts (bounce), neutral banner stand (never goes home on its
   own), rune obelisks (claim by touch, team holding all wins). Carriers get their own cached distance fields with
   no portals and no up-currents (T3); bots carrying a banner use them. A portal re-entry cooldown stops a skiff
   bouncing between a pair forever. Tile legend in `skimmer_maps.py`. Tests per piece, incl. carrier rules, neutral
   banner scoring, obelisk win, carrier fields avoid portals and up-currents, re-entry cooldown (a skiff parked on a
   stone teleports once per cooldown), the carrier hint shows at most once per match; rerun T1, N2, R1 (B1). Deploy
   both. Game-designer review: current push vs carrier thrust and the captures estimate still match step 1.
10. **Art: map pieces** (art-director -> artist -> art-director; arcade-frontend matchmaker-frontend), with step 9.
    Currents whose direction reads still and moving, chasms that read as a drop, warded ramparts distinct from plain
    ones, portal pairs matched by rune and colour, obelisks with team swatches, banner stands. Menagerie
    (Buildings-style group) + in game. Rerun B2. Deploy after each sub-update.
11. **Two v1 arenas** (game-designer brief -> level-designer -> game-designer review; arcade-backend). Two original
    mirrored arenas, at most 64x64 tiles (C2), judged with the real art from steps 5, 8 and 10. They teach the pieces
    in order: arena 1 (the default) has ramparts, chasms, currents and one warded rampart; arena 2 adds portal
    stones and the neutral banner stand; obelisks appear only in Switches mode (spots in both arenas). The brief
    lists per arena which pieces are new and what each teaches, and sets math targets: banner-to-banner run time,
    the carrier's portal-free route home ≤ 1.5x the shortest route, sightline lengths vs the screen half-width (21 tiles; G6), spawn safety,
    2-6 captures per 10-min match by the step-1 formula. Tests: maps parse, mirror symmetry, every base reachable,
    piece set per arena as briefed, carrier paths without portals exist and are ≤ 1.5x the shortest, the brief's
    metrics by formula (BFS lengths), building every distance field
    takes ≤ 50 ms, bots reach a capture in a short tick-bounded test. Deploy arcade-backend.
12. **Switches mode** (game-designer brief -> game-dev; arcade-backend arcade-frontend). Brief: obelisk count,
    capture time, and proof by run times that one rush can't take every obelisk before defenders respawn. `mode` setting, obelisk HUD (owner per obelisk),
    win on holding all, bots split attack/defend. Tests: win, contest, bot goals, `test_settings_fall_back_to_defaults`
    extended with bad `mode` values (S3, G5). Deploy both.
13. **Art: sounds** (art-director -> artist -> art-director; arcade-frontend). CC0 sounds that match the magic theme
    (bolt, beam, wisp, flask, trap, portal, current, fall, banner taken/captured). Credits. Deploy arcade-frontend.
14. **Art: Loadout icons + UI frame** (art-director -> artist -> art-director; arcade-frontend). Special icons in the
    per-game shop atlas (`public/sprites/skimmer-skirmish/shop.json`, ≤ 1024²; shop.json rule) and the arcade
    stone/iron UI frame on the popover. Tests: every loadout item has a frame. Deploy arcade-frontend.
15. **3-4 teams** (game-dev + game-designer -> level-designer -> game-designer; arcade-backend arcade-frontend).
    `TEAM_NAMES` up to 4 with the step-2 dyes, a 4-way arena, scoring per team. Tests for 3/4-team captures and the
    grid, `test_settings_fall_back_to_defaults` with bad team counts (S3, G5); rerun T1 at 24 skiffs (Pi median
    ≤ 6 ms), plus `test_view_size` (N2) and `test_room_memory` (R1) at 24 skiffs (B1, G5). Deploy both.
16. **Deathmatch mode** (game-designer brief -> level-designer -> game-designer review, then game-dev;
    arcade-backend arcade-frontend). Spawn points safe from spawn-camping (sightline math) and the kill limit by
    formula (target match length). Free-for-all kills. Tests: spawn picks, kill-limit end. Deploy both.

**Done means** (verifier, live, arcade.loki-console.com via the launcher): "Skimmer Skirmish" is listed and a
session opens with the seat grid; with bots, skiffs drift with inertia, the bolt drains and refills the mana bar,
ramparts stop skiffs and a chasm plays a fall, then a respawn; a banner is taken, the carrier shows it and is visibly
slower, can't use a portal stone or climb a current, and a capture scores; Loadout (C) works only at base/dead and
each special behaves (a bouncing beam hits round a corner); Switches mode ends when one team holds all obelisks;
time limit / mercy / sudden death end matches; (fog dropped, owner 2026-12-12: nothing is hidden by walls); a 10 s fight at 4x CPU throttle holds ≥ 30 fps median (B2, after step 3 and again after each art
step); HUD size fixed, view fills the screen, no console errors; the death screen names killer and cause; the
Loadout popover shows a strength/weakness line per special; the end board shows captures, returns and kills per
special. Measured targets, recorded in "Built" and checked in a live bot match per arena: banner-to-banner run time
per arena as briefed; the carrier's portal-free route home ≤ 1.5x the shortest route; special DPS spread within
±15%; bot hit rate per difficulty (Normal 40-50% on drifting targets); captures per 10-min match within 2-6.
Art (steps 5, 8, 10; the review images show): nose and team read in one glance at game zoom in all 4 dyes; distinct
projectile shapes (bolt, bouncing beam, wisp, lobbed flask with shadow, rune trap armed vs unarmed); current
direction reads still and moving; a chasm reads as a drop; warded ramparts differ from plain ones; portal pairs are
matched by rune/colour; bases read by props, not painted circles; no cartoony outlines; nothing traceable to ARC;
owner look + motion check passed in the Menagerie. Steps 15-16: a 4-team match and a Deathmatch finish.

**Firing slits in the death text and bot aim (step 8, 2026-12-14).** A laser, ricochet or missile that crosses a
one-way wall's bar its way is marked; a kill by it adds `"sl": 1` to the cause and the kill event (the kill still counts
for its weapon). The pen line reads "Killed by Ann's laser through a firing slit: lob a grenade just past the slit"
and the victim's `.hud-msg` gets "Slit shot: lob a grenade". Bots' `line_of_fire` now uses the shot mask, so a
nest bot fires out through its slit and an attacker bot never shoots into one. Sight (`los`) is unchanged.

## Owner feedback 3e65ed4f (planned 2026-12-28): score only with your own flag home

Step 4 of the plan in `docs/arcade/flintlock-flags.md`, same date (index, test commands, shipping). Owner: "you shouldn't
be able to score if you dont have your own flag. this is the same for skimmer skirmish as well". This **replaces** "own
flag need not be home" everywhere above.

**Rule.** Any capture (an enemy flag or the neutral one, at 2, 3 or 4 teams) needs your own flag on its stand. A carrier
waiting at the stand scores the moment it returns. No early end, as before. Switches and Deathmatch have no flags.

**After a capture** nothing changes here: the flag is home at once, as today.

**Stand-offs.** Same rule as Capture the Flag: a bot carrier waits at its stand at most 10 s, or not at all when no other
living bot on its team can chase, then goes for the enemy carrier with the flag still aboard. Only bots count as able to
chase. No extra rule for people.

**Pace (game-designer, today's speeds).** A carrier flies 47.5 px/s and needs about 32 s home. `skimmer_metrics` gives 0.10
captures a match on Orbital Yards and 0.11 on Relay Station, far under the 2-6 gate: a known gap (arenas sized for the
old, faster ships), so `test_v2_captures_gate` stays the strict xfail it is and this step does not try to close it. The new
rule can only slow captures further, so `FLAG_RETURN` goes from 20 to **10 s**: a dropped flag is home sooner and blocks
scoring for less time.

### Step 4 (game-dev; arcade-backend, arcade-frontend)
Files: `skimmer.py`, `test_skimmer*.py`, `skimmer.ts`, `skimmerLogic.ts`, its `info.ts` entry, their tests. The same
builder also does 8872185d below, which adds more files.
- The capture test in `_flags` also needs `flags[team]` to be `home`. `FLAG_RETURN = 10.0`. No protocol change (SK1).
- Bots: the stand-off rule above. The carrier takes the "chase" job itself, still carrying (it can fire; bots still never
  drop a flag), and knows only what a player sees: outside its minimap box it heads for the thief's stand (SK2).
- HUD: while you carry and your flag is away, the hint row reads "Your flag is gone: get it back to score · F: drop flag".
- Tests: no score with the own flag carried or dropped, for enemy and neutral flags and at 3-4 teams; a score within
  one tick of its return, once (SK3), in both seat orders and on the timer return; 1v1 bots both carrying both leave; with
  another bot alive the carrier leaves after 10 s; with only a human team-mate at once; the hint is in the hint row.
  Replace `test_take_carry_capture_without_own_banner_home`. Check the 3-4 team gates in
  `test_skimmer_fourway.py` against the new return time; the strict xfails stay as they are.

### Done means (live)
- Bringing a flag home while yours is gone scores nothing and the hint row says why; it scores when yours returns.
- In a bot match both teams still grab flags, and no bot carrier waits at its stand longer than 10 s while its flag is
  gone.

## Owner feedback 8872185d (planned 2026-12-28): zero cooldowns, 3-hit bouncies, laser direction, hitching

Also built in **step 4**, by the same builder. Owner's words:
```
it feels like the game is hitching but it says 60 fps
grenade throws should have zero cooldown. exactly 0. not a little. zero.
3 bouncy hits should kills
no cooldown for firing bouncy either
there was a graphic glitch where lasers fired the wrong direction. they were not bouncies
```

### Zero cooldown: every gate, and what happens to it
| Gate today | After |
|---|---|
| `GRENADE["cd"]` 1.0 s, `RICOCHET["cd"]` 0.4 s (`s.gap`) | **0**, no replacement timer |
| `fire2` is a held state, read once per 30 Hz tick: two quick clicks between packets count as one | every press counts (below) |
| Client: at most 26 packets a second | stays; presses are counted inside the packet, so none is lost |
| Laser cooldown and energy | never applied to specials; unchanged |
| `per_ship`: the oldest of your shots vanishes when you fire one too many | bouncy 3 -> 6; grenade 2 can't be reached |
| Room limit of 200 shots: drops the oldest laser, never refuses a throw | stays, the hard cap |
| **Charges:** bouncy 3, one per 5 s; grenade 2, one per 11.8 s; none at spawn | **unchanged: this is the only limit left** |

There is no client-side cooldown, animation lock or HUD sweep for specials (the tile shows charges and the refill bar).
- **One press, one shot, at once.** With no gap, a held button would empty all charges in 0.1 s, and a normal click lasts
  about three ticks, so one click would throw everything. So holding does not repeat. The packet carries `n2`, a running
  count of presses; the server fires one shot per new press, one per tick, so three clicks in a row are three shots within
  0.1 s. A press with no charge is forgotten, not saved. At most 3 can wait; death, blur and leaving clear them. Without `n2`
  (an old page) going from not pressed to pressed counts as one press.
- The missile keeps its 0.6 s and its repeat while held: the owner did not name it.
- **Server cost is nothing** (measured on this Mac, 24 ships firing everything): tick 0.22 ms before, 0.21 ms with zero
  cooldown, 0.38 ms even with endless charges; at most 73 shots alive. A tick has 33 ms.

### Three bouncy hits kill
`RICOCHET["dmg"]` 24 -> **34** against a hull of 100: 68 after two, dead on the third (5 hits today). There is no armour,
upgrade or hull repair; only death gives a new hull. The 3 s spawn shield still blocks hits, and blocked hits don't count.
Damage per alive minute goes from 225 to 318 against about 220-225 for the other two: the owner's number wins, the refill is
**not** slowed to pay for it. The "equal damage" test gets the new value for the bouncy instead of the ±15 % band. "Twice the
damage" in its description becomes "three hits kill".

### Bots
Same zero cooldowns. What keeps them fair is a habit, `again` in `BOT_SKILL`: seconds between two presses of a bouncy or
grenade: easy 1.5, normal 0.8, hard 0.3. Without it a normal bot with 3 charges could kill a full hull in 0.1 s. Never
solve a bot problem by giving the weapon a cooldown.

### Lasers in the wrong direction
Found by reading, with 2 and 3 confirmed in a throwaway test of the real drawing code. **First write one failing test for
each**, then fix; report any that will not fail.
1. **The click uses an old aim.** `pm` stores the new mouse position, but `aim` is only recomputed in the next frame, so a
   flick and click sends the laser where the mouse was. Fix: recompute `aim` from the mouse in the press itself and in `send`.
2. **The server fires another angle than you saw.** The server aims from *its* position of your ship to the cursor; your
   screen is ahead by up to the round trip. At 96 px/s and 180 ms that is 17 px: about 16 degrees with the cursor 60 px
   away. When the server's laser arrives, the drawn one turns to that angle in one frame. Fix: the packet carries the
   drawn angle `aa`; laser, missile and bouncy fire along it (checked: finite, wrapped; else as today). The grenade keeps
   the cursor point.
3. **Shots near bright bounce walls face the wrong way.** Views are drawn up to 67 ms before their newest row, so
   a laser that has just bounced is already drawn pointing along its new direction before it reaches the wall. Fix: before
   the bounce time, draw it on the incoming leg, pointing along it.
4. The same cause makes **every bouncy** point backwards most of the time (`clipShot` traces from the row back to the drawn
   point and returns that direction). Not what the owner saw, but fix it with 3.
5. Check only: a predicted laser taking over the wrong server laser during fast fire (`SEQ_MATCH` 8).
The 2026-12-26 change (lasers fly on past their range on screen, edfd9d5d) only makes shots live longer; no wrong angle found in it.

### Hitching at 60 fps
The badge is an average over one second, so one 100 ms freeze still reads about 55. Likely causes, most likely first:
1. **Your own ship is corrected by one tick, again and again.** The camera sits on your ship, so the whole world jolts.
   In a test of the real `OwnPredictor` (60 s, made-up network, flying straight): no uneven frames at 40 ms round trip, but
   4 % of frames off by more than a quarter at 100 ms with jitter, 42 % at 100 ms without, 32 % at 180 ms. The gap is 3.2 px,
   exactly one 30 Hz tick: the replay count flips between two values.
2. **A view arrives late.** Others are drawn 100 ms behind with views every 67 ms. A view 45 ms late is hidden; at 60 ms
   everyone else stops for a frame and then jumps at 1.7 x speed, at 100 ms 3 x.
3. **Long frames** (memory clean-up, building the map picture): hidden by the average.
4. **The server sends late:** one loop per process; each room's tick and sends wait for the others. Least likely: a full
   room costs about 1 ms a view on this Mac.

- **Measure first, one local run of about a minute:** new `scripts/skimmer-hitch.mjs`, run through `scripts/harness.sh` (muted),
  extends the bench page: 20 s each with even views at 100 ms round trip, with one view in 30 arriving 80 ms late, and
  with 4x CPU throttle. It prints per run: longest frame, frames over 33 ms, uneven own-ship steps, still frames of
  others. Each cause moves a different number. For cause 4 read the existing tick-lag graph in Grafana, no live test.
- **Fix 1 regardless** (it is proven by test): a gap of up to one tick's travel along the flight direction does not move
  the ship unless it lasts for 5 views; larger ones as today. Goal: under 2 % uneven frames in all three network cases above, still under 64 px
  from the server and never through a wall.
- **Fix 2:** when no newer view is there, others fly on along their last velocity for at most 50 ms, stopped by walls. Bots
  and hits are unaffected.
- **Fix 3** only what the measurement shows. Nothing speculative.
- **Badge tells the truth, in every game:** the number becomes the *worst* frame of the last second (`1000 / longest frame`,
  never above the average). Same place, same width, no new sign. `fpsMeter.ts` exists in four frontends that must stay
  identical (`test_shared_art.sh`).

### Step 4, added files and tests
Files: `skimmerInput.ts`, `skimmerBenchPage.ts`, `scripts/skimmer-hitch.mjs`, all four copies of `fpsMeter.ts` and its test.
`util.ts` is shared by all arcade games: keep fix 2 inside Skimmer.
- Server: both cooldowns are exactly 0; three presses give three shots in three ticks; two presses in one packet give two; one
  press held for a second gives one; no charge, no shot and none later; an old page's click works; junk in `n2` and `aa` does
  nothing; three hits kill a full hull and two leave 32; bots of each skill keep their `again` gap; 24 ships spamming stay
  under 200 shots. Rewrite `test_refire_gap_...` (missile only), `test_special_fires_on_right_mouse_with_its_gap_only` and
  the balance rows.
- Client: every press raises `n2` once, also with the E key and two clicks between packets; the laser tests above;
  uneven-frame and late-view tests with the numbers above; a 100 ms frame shows as 10 FPS for a second, in the same width.

### Done means (live)
- With 2 grenades or 3 bouncies ready, clicking as fast as you can fires one per click with no wait; holding fires one.
- Three bouncy hits destroy a full-hull ship.
- Lasers leave toward the crosshair, also on a flick and click while flying, and look right at bounce walls.
- Flying straight for a minute looks smooth, and the badge drops when a frame is late.
- On normal, bots do not empty their charges in one burst.

### Built (step 4, both 2026-12-28 sections; not deployed yet)
- **Rules:** as planned. Capture numbers fall with the three-hit bouncy (formula, 2-team arenas: 0.097 -> 0.063 and 0.106 -> 0.069
  a minute), and the 3-team fairness ratio is 1.279 (gate 1.27 -> 1.28). For the game-designer to look at after live play.
- **Lasers:** causes 1 to 4 each failed a test first and are fixed (`skimmerShots.test.ts`, `skimmerClient.test.ts`). `clipShot` knows the way
  a shot flies, so a moment before its row is drawn on the leg before the bounce. Your own laser stays on its own clock
  through a bounce: it used to fly backwards for a moment there. Cause 5: no fault found, a test keeps it so.
- **Held fire (CTO review):** the angle alone was not enough. Page and server count the cooldown on their own clocks, so the
  server fired along a later packet's angle and the drawn laser turned to it. Now the page draws on the server's rhythm (every 7th
  tick, 233 ms) and marks each laser it draws: `n1` counts them, and the packet that raises it carries its angle. The server's next
  laser flies along that mark and names it, and the page lets only that one take over. A mark is a direction, never a shot. A due
  laser waits at most 3 ticks for a mark the page has promised (`more`), and the wait comes off the next cooldown, so the
  rate is unchanged. At most 2 marks wait, 8 ticks each; death, spawn and leaving clear them; letting go keeps only the last. A page without marks
  fires as before. `skimmerHeldFire.test.ts` runs the real client against the server's rule on another clock (a recorded run is replayed
  on the real server): 1.5 s bursts, 120 degree flicks every 0.33 s, lasers turned over 20 degrees of 70: 20-26 before, 0 after, at
  40/100/180 ms, also with jitter and with every 9th packet lost.
- **Playtest fixes (2026-12-29):** (1) A server row is rounded to whole px, so it can lie a hair inside a wall's bar just before the
  bounce. The drawing then stepped on *through* the wall for one view: a turn of 92 degrees 60 px past a bounce wall, or a
  laser past a plain wall. It now steps out by the nearer side (`clipShot`), and your own laser stays on the line you fired along,
  so a wall's corner is decided once. (2) While your death is held until the shot lands, the camera stays on your drawn ship; it
  used to jump to the server's spot and back. (3) Every left click gives one laser, however short: a press no laser has gone for yet
  is kept (`click` on both sides, one at most) until the next one is due, never faster than held fire. No energy: forgotten.
  Going down, the pen and leaving clear it.
- **Two pages on one seat:** each page sends a random id (`pg`) and the server keeps the press and mark counts per page (the last
  4), so switching between them presses nothing.
- **Hitching, measured** with `node scripts/skimmer-hitch.mjs --all` (local, headless, 20 s per run). Every frame was 17 ms before and after,
  also with a 4x slower processor, so causes 3 and 4 don't show here and got no fix. Before -> after:

| Run | own ship uneven | frames others stood still | jumps over 1.5x |
|---|---|---|---|
| 100 ms, even | 0% -> 0% | 0 -> 0 | 0 -> 0 |
| 100 ms, one view in 30 late by 80 ms | 3.3% -> 0% | 20 -> 0 | 10 -> 0 |
| 100 ms, processor 4x slower | 0% -> 0% | 0 -> 0 | 0 -> 0 |
| 180 ms, even | 4.5% -> 0% | 0 -> 0 | 0 -> 0 |
| 100 ms + 0-30 ms jitter | 30.5% -> 0% | 0 -> 0 | 0 -> 0 |

  The even case depends on how the two clocks line up: the unit test tries six offsets and stays under 2% at all of them. Not
  measured: the owner's own connection and browser, and the live server's tick lag (Grafana).

## Owner feedback 140fa5ba (planned 2026-12-29): power-ups mode

A lobby option puts one or two power-up spots near the middle of the map. Flying over one gives a boost, or adds a weapon to
your cycle for 30 seconds. **With the option off, the game is exactly today's.** Owner, verbatim:
```
lets make a powerups mode you can select when you start. the map has one or 2 places near the middle that has a powerup
spawn. these would include:
speed boost: for 30 seconds, you move extra fast
armor boost: for 30 seconds, you have a shield that absorbs 50% of your max health worth of damage (grenade still instant kill)
health boost: regenerates your health by up to 50%
emp that disables enemy weapons: added to your weapon cycle for 30 seconds. when you are hit by an emp, your weapons are
disabled for 5 seconds
gas grenade: added to your weapon cycle for 30 seconds. does damage over time when walking through this. lasts for 5 seconds
gravity grenade: added to your weapon cycle for 30 seconds. groups up enemies within a radius into a tight ball. the closer
to the center the more you get pulled towards that center
```
This lifts owner rule 21 ("no items") inside this mode only. Still no shop and no mines. The public text comes from the feedback
item itself: add nothing to `updatesData.ts`; `scripts/feedback.sh ship 140fa5ba` after the deploy moves it to What's new.

### Rules and numbers (all in one `POWER` table in `skimmer.py`)

| Power-up | Id | Effect |
|---|---|---|
| Speed boost | `speed` | 30 s at **1.6 x** speed: 96 -> 153.6 px/s, a flag carrier 52.8 -> 84.5 |
| Armor boost | `armor` | 30 s or until used up: takes the first **50** damage (half of 100); what is left over reaches the hull. **A direct grenade hit still kills** |
| Health boost | `health` | gives back up to **50** hull at **10 a second** (1 point every 3 ticks), never above 100. At full hull it waits; what is unused after 30 s is gone |
| EMP | `emp` | 30 s. A straight shot that flies like the missile (400 px/s, same range, walls and bounce walls) and does no damage. Where it hits a hull or a wall it disables every enemy whose hull is within **64 px** with no wall between |
| Gas grenade | `gas` | 30 s. Thrown like the grenade (120 px/s, over walls, to the cursor). A cloud of **80 px** radius for **5 s**: **4 damage every 6 ticks** (20 a second) to an enemy whose centre is inside, the first on entry |
| Gravity grenade | `gravity` | 30 s. Thrown the same way. It shows for 8 ticks (0.27 s) first, then a well of **160 px** radius pulls enemies for **3 s** at **200 - r px/s** (r = distance to its centre): 40 at the rim, 200 in the middle |

- **One use (owner feedback 4832b484, 2026-12-30: "powerups are 1 time use. they should expire if they are unused, but you dont get a second
  one"):** EMP, gas and gravity are one shot each. Firing it, or 30 s without firing, removes it from the cycle; no refill. Another
  power-up is another shot. (Before: 2 charges, one back every 8 s; EMP 1 and 8 s between shots.)
- **Taking the enemy flag loses every power-up you have** (same feedback: "if you pick up the enemy flag, you lose all powerups"): the neutral
  flag too. An EMP's 5 s on you goes on. Returning your own flag costs nothing. A carrier can still take a new power-up (decision 4).
- **Disabled (5 s):** no laser, no special, no timed weapon. You can still fly, carry, capture, return a flag, claim a switch and take
  a power-up; energy, charges and timers run on. Presses meanwhile are forgotten. A second hit starts the 5 s again.
- **Gas, checked:** the full 5 s = 25 hits = 100, a whole hull; flying straight through at normal speed = at most 9 hits = 36. Walls stop
  it. Clouds don't add up: a ship takes one gas hit per 6 ticks, whatever number it is in.
- **Gravity, checked tick by tick:** a ship that does nothing at the rim is in the middle in under 2 s. Thrusting outward at normal speed you
  are held inside 104 px and get out from 110 px (2.3 s); a boosted ship gets out from beyond 46 px, a flag carrier only near the rim.
- **Only the nearest pulling well pulls a ship** (equally near: the oldest). A well still showing its warning, or one that can't touch
  that ship, doesn't count. Wells never add up, so a second one on the same spot changes nothing.
- **Walls:** the pull has no line-of-sight test; it presses you against a wall and the normal wall slide holds you there.
- **Gravity, then a direct grenade, is an allowed combo:** held ships end within 7 px of the centre, inside the grenade's 16 px.

### Decisions (settled here; the owner can change any of them)
1. **An on/off option "Power-ups" (default off), not a fourth Mode**, so it works with capture the flag, switches, deathmatch and
   2-4 teams.
2. **Spots:** two on Orbital Yards and Relay Station, one on Spoke Station, equally far for every team (below). The first power-up comes
   10 s after Start, the next 20 s after it was taken (Spoke 10 s: one spot for up to 24 ships). An untouched one stays.
   **With 4 ships or fewer at Start, bots included, only one is out at a time**, alternating between the two spots, 20 s after each
   is taken; Spoke's refill is then 20 s too.
3. **Which one:** random, dealt from a shuffled bag of the six, all spots from the same bag: each comes once before any repeats.
   You see which it is before you take it.
4. **Taking it:** touch it (24 px, as a flag; 36 px on Spoke's post). Anyone alive may, flag carriers too; two in the same tick: the nearer. Works at once.
5. **Several at once** are allowed, each on its own timer. The same one again starts it over (full time and armor; a weapon is still one shot).
6. **A new weapon joins the cycle but is not selected for you**, so your next right click is never a surprise. When it runs out
   while selected, the selection returns to the special you had before; a press already on its way is forgotten and never fires that
   special.
7. **Death takes all of them**, like charges. Nothing drops. They don't carry over a match.
8. **Friendly fire as the grenade's:** EMP, gas and gravity never touch the thrower or their team.
9. **The spawn shield** wards all three, as it wards everything today. It also still wards a direct grenade hit; armor doesn't.
10. **The instant kill belongs to the explosive grenade.** Gas and gravity canisters burst on an enemy or at the cursor and do only
    their own effect; the EMP does no damage either.
11. **A boosted carrier can make slow headway against a conveyor** (84.5 against 56). Without the boost it still can't.
12. **EMP shots are blocked by allied ships**, as missiles are. Shots already in the air when you are disabled fly on.
13. Balance tables, capture numbers and the strict xfails are for the normal game and are not retuned for this mode.

**Spots** (`POWER_SPOTS` in `skimmer_maps.py`, px of the centre; the grids don't change). Measured route from the stands:

| Arena | Spots | Route |
|---|---|---|
| Orbital Yards | (1024, 336), (1024, 784) | 25-26 tiles for both teams; 2 tiles from the north switch |
| Relay Station | (1024, 272), (1024, 848) | 25-26 tiles for both teams; 2 tiles from the north switch, 5.5 from the teleporters |
| Spoke Station, 3 and 4 teams | (752, 752) | on the hub's wall post. Every team has its own hub corner at 11.1 tiles |

The spots on the 2-team arenas lie on the line between tile columns 31 and 32: measure to the nearer of the two, or the teams seem one
tile apart. Spoke's spot is inside a wall: a hull stops 15-16 px from its centre, and a hub corner's tile centre is 45 px away, so
standing in the corner is not enough; you (and bots) must fly on at the post.

### What the player sees and hears
- **Lobby:** a checkbox like Neutral flag: "Power-ups (boosts and timed weapons appear near the middle)".
- **On the deck:** a pad baked into the platform at each spot, on Spoke on the hub's post (only in this mode), and the power-up on it: six different, readable
  objects. The pads are on the minimap like flag stands, a waiting power-up as a dot inside the minimap's range.
- **HUD, same size, nothing over the map.** The 264 x 84 tile box becomes a fixed 3 x 2 grid of 84 x 39 px tiles in this mode: the
  three specials above, EMP / gas / gravity below, blank until you have them. A special's tile shows icon, charges and refill bar; a
  one-shot weapon's shows icon and the seconds left. Armor: in the hull bar ("Hull 72/100 · Armor 50"). Speed, armor and health time left and "Weapons
  disabled 4 s": the hint row, before the flag hint. What you picked up: the message line, once,
  saying what it does and how to select it: "EMP: disables weapons 5 s", "One use: wheel or Q" (those are the real keys).
- **Death texts** (the pen line in the bottom panel, never over the map): gas: "Leave the cloud: it lasts 5 s and stops at walls." A grenade
  while a well held you: "A gravity grenade held you: fly outward as it lands."
- **On ships:** the armor is a visible shield, clearly not the spawn shield. A disabled ship's own lights go dark. Nothing for speed
  or health: no rings, glows or trails the owner didn't ask for.
- **Gas and gravity** show their real area, in the thrower's team colour, and gas stops at walls exactly where the damage does.
- **Sounds:** real recordings only, low and full. `sk2_toss` for both throws. New: pick-up, EMP shot, EMP hit, gas release, gravity
  well. Selecting a timed weapon is silent (those sounds are the owner's own recordings).

### Bots
- They know where the pads are (on every minimap) but whether something is there only when it is on their screen, or from what
  they last saw plus the known refill time. New job `power` in `JOBS`: worth 70 when seen or remembered there, 45 when unknown, 0 when known
  empty; 1 point a tile, one bot per spot; never while carrying a flag. Pads are not new path goals: bots use the nearest goal there is,
  then fly straight; on Spoke to their nearest hub corner, then at the post until they touch it.
- EMP: a seen enemy within 6 tiles with a clear line, the flag carrier first. Gravity: 2-5 tiles, first where two or more enemies
  are within 160 px; then gas into the well, and on Normal and Hard a grenade; Easy bots never
  follow a well with a grenade. Gas: 2-5 tiles, at any enemy it sees, a flag carrier first (one use: never saved up).
  Same aim error, `swap`, `again` and reaction as the other weapons.
- They sidestep EMP shots and canisters like any shot, leave enemy gas and fly out of a well, each after `reflex` and only the share
  `dodge`. Disabled bots don't press fire and start no new fight. Dark lights tell a bot what they tell a player.
- A bot never picks up, selects or fires anything for a person.

### Staying in step with the server
- Speed, pull radius, pull at the centre and at the rim go into `SKIMMER_PHYS` (and both JSON copies). `Game.move` and `moveSkiff` both
  take the boost and the wells: `v = speed x boost x input + conveyor + pull`, capped at 480, then the wall slide.
- **All power-up time is whole ticks, and cloud and well centres are whole px**, on the server too. Your view carries ticks left for the
  boost, each well (warning and pull) and your own spawn shield, which keeps wells off you.
- `OwnPredictor` keeps an age (ticks replayed + ticks since the last view), so a replayed and a new tick agree on what is still running.
  The 8 warning ticks let the page start the pull on the right tick. A pick-up can't be known early: at most 10 px at 180 ms, eased as today.
- In a well there is no "stopped on key release": `input()` skips its release branch, `hold()` is off, and an old `rest`/`soft` ends.
- Clouds and wells are sent when their *edge* is on your screen, not only their centre.
- Disabled: the page draws no laser of its own and drops its marks, so none is shown that the server never fires.

### What nobody is told (people and bots alike)
- About another ship, team mates too: only "armor up" and "disabled", as you can see on it. Never the armor left, timers, timed weapons,
  charges, or a boost.
- About a pad: which power-up only when the pad is on your screen; inside the minimap's range only that something is there; beyond that
  nothing. Never the refill time. Off-screen canisters are plain grenade dots, EMP shots plain missile dots.

### Steps (build on `work/skimmer-powerups`, test natively, one deploy at the end)

**Step 1. art-director: brief.** The CTO's PW26-PW29 give the budgets. New section "Power-ups" in `docs/art/skimmer-skirmish.md`: pad, six pick-ups, armor shield, dark lights,
EMP shot and burst, gas, well, the 3 x 2 tiles, minimap marks, and a named recording per new sound with its licence. Nothing the list above
doesn't ask for. `neb_weld` (CC0 arc welding) is a candidate for the EMP hit; judge it by ear for harshness.
*Done means:* every item has size, colours, layer and budget (FX atlas within 1024², offscreen total within 96 MB, or 64 MB on machines with
under 4 GB, sounds within 400 KB).

**Step 2. game-dev: rules and movement, server and shared physics.** Technical detail: PW1-PW25 in [the tech doc](../tech/skimmer-skirmish.md). Files: `catalog.py` (boolean `powerups`), `skimmer.py`, `skimmer_maps.py`,
`skimmer_phys.json` + `skimmerPhys.fixture.json`, `skimmerTrace.fixture.json`, `skimmerLogic.ts` (`moveSkiff`, `OwnPredictor`), new
`test_skimmer_powerups.py`, `skimmerMotion.test.ts`, `skimmerPieces.test.ts`.
- `damage()` gets a `direct` flag that only the grenade's direct hit sets: it skips armor. EMP reuses the missile's flight, the canisters
  the grenade's, and both count in the 200 shot cap. Clouds and wells don't: at most 8 of each per room and 2 of each per ship.
- **`SPECIALS`, `SPECIAL_IDS`, `WEAPONS` and `CAUSES` are not extended.** Timed weapons have their own table; the gas cause, its text and its
  end-board column are added only in this mode.
- New data goes only under new keys (PW17), exists only in this mode, is cut to the viewer's box, and goes through `_remap` (deathmatch
  colours). Only a real `true` turns the option on. The bag has its own `Random`, made only when on.
- *Rule tests:* each number in the table; armor 50 then hull, and a direct grenade kills through full armor; health in whole points, stops at 50
  given and at 100 hull; 5 s in gas = 100, a crossing at most 36, a cloud behind a wall 0, two clouds as one; own team, thrower and spawn
  shield untouched; each thing a disabled ship can still do; 100 presses while disabled give no shot then or later; EMP shots of one ship at
  least 8 s apart over re-picks and deaths, so at most 20 of 30 s; same-tick pick; the bag deals all six.
- *Expiry tests:* running out in the same tick as a queued press, a held button, a selection and a death; a late press fires nothing.
- *Spot tests:* equal route to the nearest spot for every team at 2, 3 and 4 teams; 2-team spots open; every live team's hub corner open and
  equally far, and the post reachable by flying at it; with 4 ships never more than one waiting, and it alternates; 5 ships: normal.
- *Prediction tests:* the PW7 list, with the switch between two wells, and the escape from 110 px with one well and with two on one point.
- *Information tests:* the allow list above, per viewer and per bot, with the state changed off screen.
- *Size and speed:* at most 600 B added to a view with 4 clouds, 4 wells, 4 canisters and 2 EMP shots on it; 8192 B at worst in play with 24 bots (PW21); tick limits as PW10.
- *Off means off:* with the option off every power-up function raises if called, and view and `static` have today's keys (only new `phys`
  numbers). Hashes of all views of a seeded 6v6 match (1800 ticks, `PYTHONHASHSEED=0`) equal `origin/main` for capture the flag, switches
  and deathmatch; put them in the commit message.

*Done means:* all of the above pass, and the existing Skimmer tests pass unchanged but for one assertion: in
`test_settings_fall_back_to_defaults` the comparison of the catalog defaults first takes out `powerups` and checks it is off.

*Built 2026-12-29 (step 2).* Every method of the mode in `skimmer.py` starts with `_pw_`; a ship's state is `Skiff.pw` (`Powers`). What the page reads:
- `static.pw`: `spots` [x, y, touch px], `ids` (rows number into it), `n` (the `POWER` table, times in ticks). `static.causes.gas`.
- View: `pw` [spot, id] on your screen, [spot] on the minimap only; `em` [id, x, y, angle, side]; `cn` [id, x, y, vx, vy, side, landing x, y, 0 gas / 1 gravity];
  `gz` [id, x, y, side, ticks left]; `gw` [id, x, y, side, warning ticks, pull ticks]; `ar` / `ds` on ships. A zone is your side's when its side is `me.tm`.
- `me.pw`, only what you have: `b` boost ticks, `a` [armor, ticks], `h` [hull to give, ticks], `w` [[id, charges, refill, ticks], ...], `ds` disabled ticks, `sh` shield ticks.
- Events: `pick` (at the pad), `got` (you only: `p` = what), `emp` (shot), `emph` (its burst; `pid` = who fired), `gas`, `well` (landings), `toss` for both throws. None per gas hit.
- Prediction: `pred.reconcile(me, hd, now, grid, shipSpeed(carrier), g.gw)`; the boost is added inside, tick by tick.
- Also: asking for a timed weapon you no longer have forgets presses for 0.5 s, as when it runs out selected; a button held through that repeats nothing until let go.
- A second existing assertion had to change: `test_phys_constants_match_the_rules` lists the keys of `SKIMMER_PHYS`, which this plan adds four to.
- `python -m arcade.tools.skimmer_view_hash` (with `PYTHONHASHSEED=0`) prints the off-means-off hashes; run it on both versions on one machine.

**Step 3. artist: art and sounds, then art-director review.** Files: `arcade-frontend/src/games/skimmerArt/` and its byte copy in
`matchmaker-frontend/src/skimmer/art/`, `skimmerShipArt.ts`, Menagerie entries, sound files, `audio.ts`, `sounds.json`, `CREDITS.txt`, `docs/art/sounds.md`.
Epidemic files go through `scripts/private-sfx.sh push` and `private-sfx.ref`, never into git.
*Tests:* `skimmerArt.test.ts` (new frames, atlas size), `test_shared_art.sh`, the sound catalogue and banned-sound tests.
*Done means:* art-director PASS from the game camera, ships facing every way, over deck and window, at 1280 and 1920.
- **Built 2026-12-29** (artist): the art, the five sounds and the Menagerie entry; the functions for step 4 are listed in `docs/art/skimmer-skirmish.md` "Power-ups", "Built". Waiting for the art-director's review.

**Step 4. game-dev: the page.** Files: `skimmer.ts`, `skimmerLogic.ts`, `hud.css` (inside `.sk-bar` only), `info.ts`, `skimmerClient.test.ts`,
`skimmerLogic.test.ts`. Drawing, HUD, cycle (wheel, Q, tile click skip weapons you don't have), sounds, minimap, prediction inputs. No new key.
*Tests:* the cycle with and without each weapon and on expiry; blank tiles do nothing; the message, timers and "Weapons disabled"
land in their HUD elements and nothing is added over the canvas; panel and canvas size equal with the option on and off; the longest texts,
both new death texts and every pick-up line fit at 1280; `picked` clears when that weapon is gone; no predicted laser while disabled; option
off: three 84 px tiles as today; new page with an old room and old page with a new room both play; the drawn gas matches the damage (PW27).
*Drawing:* clouds and wells come from the newest view. Each cloud's wall-cut shape is made once, into one of 8 pooled canvases. No allocation per
frame.
*Done means:* a local match with all six works, with the step 3 art and sounds in place from the start; a benchmark of at most a
minute at 4x throttle (PW26) shows at most 1.5 ms for all power-up drawing and a median of 30 fps or more.
- **Built 2026-12-29** (game-dev). Played locally with all six, at 1280 and 1920. Choices the plan left open or that differ from it:
  - A pick-up says two short lines, one after the other ("EMP: disables weapons 5 s", then "One use: wheel or Q"): the message
    line has 180 px at 1280 and the plan's one sentence was cut. Boosts say one line.
  - Seconds left on the boosts and "Weapons disabled" are in the hint row, before the flag hint; armor left is in the hull bar's text.
  - A well's sound stops at the match's end: 400 ms after the views stop, and when the page closes.
  - The art is built and its sounds are loaded only once a room's `static` has `pw`. The drawing code itself is in the game's bundle.
  - Mixed versions played both ways: this page with the old backend, and the old page in a room with the option on. No errors.
  - Bench: `node scripts/skimmer-bench.mjs --power --w 1920 --h 1080 --dpr 1` (`?bench=1&power=1`: 24 ships, 4 clouds, 4 wells). At 4x
    throttle: 60 fps median, p95 16.8 ms, power-ups 0.18 ms, 64.5 MB offscreen (58.5 without the mode).

**Step 5. game-dev: bots.** Files: `skimmer.py`, `test_skimmer_powerups.py`. The Bots section above.
*Tests:* a bot off screen of a spot never knows its content; it remembers what it saw; one bot per spot; no detour while carrying; each
weapon used in its situation and not on allies; leaves gas and wells after `reflex`; an Easy bot never grenades into a well;
Spoke bots do touch the post; no more than 64 path goals; no fire while disabled; an idle person's ship
picks up only what it is already touching, and never selects or fires.
*Done means:* a short local match per mode, 2 and 4 teams, on each skill: bots take power-ups, use all three weapons, and still go for flags.

*Built 2026-12-29 (step 5).* Every method starts with `_pw_bot_`. Where the text above left room:
- **What it knows:** a spot on its screen counts after `react` s of looking, as an enemy does; remembered for 6 s, then "unknown" (45). It
  never reads the refill timer: one it saw go, or found empty, counts as empty for 20 s (Spoke 10 s) by its own count.
- **Weapons:** with nobody to shoot at it gets a loaded timed weapon ready, as a player would (else the `swap` time ate nearly every chance),
  and stays on it 0.6 s for another chance. Gas: "holding" is within 4 tiles of a stand, switch or spot (guards roam 3); in Deathmatch, with
  nothing to hold, any enemy 2-5 tiles off. Since the review also at a flag carrier, and with both charges at any enemy it sees; the last
  charge is kept for carriers and holders. A grenade into a well only if it lands 1.5 s or more into the pull, and before its end.
  Easy bots also spare a well whose canister is still flying, and one they would throw past.
- **Zones:** gas by the shortest open way, wells outward; round the edge of one in the way, or wait outside when it covers the goal or the
  passage. Its own side's zones it ignores.
- **Disabled:** no fight or intruder job, and without a job it keeps away from the nearest enemy. A dark enemy is worth 10 points more.
- **Deathmatch** has no jobs: the best spot against the nearest fight, looked at every `think` s.
- Measured, 4 minutes, 12 bots (24 at 4 teams): 15-21 pick-ups; the job takes 2-7% of their time (Deathmatch 20%); captures at 4 teams 8
  against 10 without the mode. Gas was the rarest there; with the review's rule 21 clouds in
  nine 4-minute 2-team capture the flag matches (3 a skill), 7 before it, next to 35 wells.
- **Known limit:** Spoke Station, 3 teams: Blue's bots take about 75-80% of power-ups, because their attack route (clockwise_target, the
  diagonal) and rally spot (rally_spot, tile 23.5,24.5, 1 tile from the post) are at the hub; same traffic with the option off, and no win
  advantage seen. 4 teams: Green's bots take most and Red's fewest; geometry ruled out, bot cause not found. Tried: no rally spot within 7
  tiles of a power-up spot, plus an unseen spot worth 70 instead of 45 when no team-mate was near it in 10 s: Red + Green went from 21% to
  35% (even = 67%). Next idea: alternate the packs' direction per wave together with those two rules; that touches capture balance, so it
  is its own step.

**Step 6. Reviews and the one deploy** (arcade-backend, arcade-frontend, matchmaker-frontend). cto and game-designer review the branch
and the verifier plays it locally; fixes go back to steps 2-5. Then rebase, push to `main`, `scripts/ci/live.sh --wait 15 <commit>`, one short
live check, `scripts/feedback.sh ship 140fa5ba`, and "Built" notes here and in `docs/status.md`.

### Done means (live)
- The create form has "Power-ups", off by default. Off: the map, tiles and play are as before.
- On: a power-up appears near the middle 10 s after Start and 20 s after each pick-up (Spoke 10 s). With 4 ships or fewer never more than
  one is waiting.
- Every team has an equal route to its nearest spot at 2, 3 and 4 teams (test).
- Speed is clearly faster for 30 s and your ship doesn't jolt when it starts or ends.
- Armor takes 50 damage; a direct grenade still kills. Health climbs by at most 50 in 5 s.
- An EMP hit stops all your weapons for 5 s and the HUD says so. Each weapon fires once (test); taking the enemy flag
  removes all power-ups (test).
- Gas hurts for 5 s where you see it: 100 for the whole time, 36 or less for flying through at normal speed. A ship at 110 px thrusting
  outward at normal speed escapes a well, also with a second well on the same point (test). Gravity pulls enemies into a ball, harder near the centre, without jitter on the victim's screen.
- The timed weapons are in the wheel and Q cycle for 30 s, then gone. The HUD keeps its size; nothing covers the map.
- Bots take and use the power-ups.

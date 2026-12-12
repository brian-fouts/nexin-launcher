# Skimmer Skirmish (working name)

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

## What makes it fun (draft; the game-designer finalises it in step 1)

- **Drift is the skill.** Skiffs carry momentum: you skid round corners, strafe while sliding and line up shots
  mid-drift. Easy to steer, hard to steer well.
- **Bank shots.** The bouncing beam turns ramparts into mirrors, so a good player hits you around a corner.
- **The map fights back.** Currents push carriers off line, portal stones are shortcuts carriers can't use, and
  chasms punish a sloppy skid. Every route home is a trade-off.
- **CTF that never stalls** (the Flintlock pacing): time limit, 3 captures ahead ends it, sudden death on a tie.

## Reviews

- CTO round 1 (2026-12-12): CHANGES. All 12 points are folded into the steps (requirements in
  [docs/tech/skimmer-skirmish.md](../tech/skimmer-skirmish.md)).
- Art-director round 1 (2026-12-12): CHANGES. All 9 points are folded in: the fantasy theme (above), an art brief
  right after the rules, art landing with each feature step (ships + base tiles before specials, effect art with the
  specials, piece art with the pieces, arenas judged with real art), the art split into sub-steps, the source route,
  the rotation/shadow rule, Menagerie groups, sizes and dyes, gameplay-visible states, and the art "Done means".
- Game-designer round 1 (2026-12-12): CHANGES. All 8 points are folded in: the arenas teach the pieces in order, bot
  skill by formula plus a difficulty setting, no dominant special (DPS within ±15%), rune traps can't stall a base,
  2-6 captures per match by formula, readable defeat, game-designer reviews after steps 7 and 9 plus briefs for
  Switches and Deathmatch, and measurable targets in "Done means".

## Owner input so far

- 2026-12-12: "a new version of a 1990s game called ARC (Attack Retrieve Capture)"; `/pipeline` on the research doc:
  "do it". No design insights or art screenshots yet: v1 uses the research doc's proposed defaults.
- No questions asked before the first playable deploy (arcade rule for new games, README). After step 3 is live, at
  most one question per round. First round: the owner's design insights and style screenshots (they said they'd
  send them), together with **"confirm the fantasy theme"** (rune skiffs, arcane bolts).

## Plan: v1 build (planned 2026-12-12)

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
- Fog: you see a radius in line of sight (chasms don't block sight, ramparts do); teammates and banner carriers
  always. Bots use exactly the same perception and act on last-seen memory.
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
4. **Art: source pick + look checkpoint** (art-director -> artist -> art-director; matchmaker-frontend). Candidate
   skiff renders and ground/rampart/water swatches in the Menagerie with a review flag; owner look check. Deploy
   matchmaker-frontend.
5. **Art: skiffs + base tiles** (art-director -> artist -> art-director; arcade-frontend matchmaker-frontend). Skiff
   sprites in 4 dyes with the shadow layer, prow crystal aim, shield, carrier banner + slowed glow, fall; ground,
   rampart and chasm tiles; bases read by props (banner stands, not painted circles). In the Menagerie and in game.
   Tests: atlas size/budget, pre-tint once (C5), frame keys present. Rerun B2. Deploy both after each sub-update.
6. **Own-skiff prediction** (game-dev; arcade-frontend). Client predicts your skiff with the same inertia formulas
   and reconciles to the server snapshot (drift feels bad 100 ms late) using step 3's `seq` echo and `vx, vy` (N4).
   Tests: constants match the `SKIMMER_PHYS` fixture (T7), reconcile converges, no snap under 20 px error. Deploy
   arcade-frontend.
7. **Specials + Loadout popover** (game-dev, then game-designer review; arcade-backend arcade-frontend). Bouncing beam raycast against tile
   walls (up to 3 bounces, angle of reflection, total length bounded: T6), projectile caps per skiff and per room
   (T4), homing wisp (light homing, only on targets the shooter can see), fire flask (bounce, fuse, splash), rune
   trap (or dash, per step 1) with the step-1 placement rule. Loadout popover (C) gated on `me.shop` (base or dead),
   one line per special on its strength and weakness, right click fires; the death screen names the special. Tests: bounce angles on
   horizontal/vertical hits, a corner hit (T5), bounce count, total length cap, caps enforced, the wisp never turns
   toward a fogged target, splash falloff, trap arm time, traps refused near your own banner stand (or capped), DPS
   per special from the module constants within ±15% (closed-form); vitest popover gating, C/Esc, no auto-open, click in
   popover fires nothing, popover lines present. Rerun T1, N2, R1 (B1). Deploy both. Game-designer review: the code's
   numbers match the step-1 table and still meet the balance, stall and captures targets.
8. **Art: projectiles + effects** (art-director -> artist -> art-director; arcade-frontend matchmaker-frontend), with
   step 7. Distinct shapes: bolt, bouncing beam, wisp, lobbed flask with its shadow, rune trap armed vs unarmed; hits,
   fire splash, shield. Menagerie + in game. Rerun B2. Deploy after each sub-update.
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
    the carrier's portal-free route home ≤ 1.5x the shortest route, sightline lengths vs fog radius, spawn safety,
    2-6 captures per 10-min match by the step-1 formula. Tests: maps parse, mirror symmetry, every base reachable,
    piece set per arena as briefed, carrier paths without portals exist and are ≤ 1.5x the shortest, the brief's
    metrics by formula (BFS lengths), building every distance field
    takes ≤ 50 ms, bots reach a capture in a short tick-bounded test. Deploy arcade-backend.
12. **Switches mode** (game-designer brief -> game-dev; arcade-backend arcade-frontend). Brief: obelisk count,
    capture time, and proof by run times that one rush can't take every obelisk before defenders respawn. `mode` setting, obelisk HUD (owner per obelisk),
    win on holding all, bots split attack/defend. Tests: win, contest, bot goals. Deploy both.
13. **Art: sounds** (art-director -> artist -> art-director; arcade-frontend). CC0 sounds that match the magic theme
    (bolt, beam, wisp, flask, trap, portal, current, fall, banner taken/captured). Credits. Deploy arcade-frontend.
14. **Art: Loadout icons + UI frame** (art-director -> artist -> art-director; arcade-frontend). Special icons in the
    per-game shop atlas (`public/sprites/skimmer-skirmish/shop.json`, ≤ 1024²; shop.json rule) and the arcade
    stone/iron UI frame on the popover. Tests: every loadout item has a frame. Deploy arcade-frontend.
15. **3-4 teams** (game-dev + game-designer -> level-designer -> game-designer; arcade-backend arcade-frontend).
    `TEAM_NAMES` up to 4 with the step-2 dyes, a 4-way arena, scoring per team. Tests for 3/4-team captures and the
    grid; rerun T1 at 24 skiffs (Pi median ≤ 6 ms), N2, R1 (B1). Deploy both.
16. **Deathmatch mode** (game-designer brief -> level-designer -> game-designer review, then game-dev;
    arcade-backend arcade-frontend). Spawn points safe from spawn-camping (sightline math) and the kill limit by
    formula (target match length). Free-for-all kills. Tests: spawn picks, kill-limit end. Deploy both.

**Done means** (verifier, live, arcade.loki-console.com via the launcher): "Skimmer Skirmish" is listed and a
session opens with the seat grid; with bots, skiffs drift with inertia, the bolt drains and refills the mana bar,
ramparts stop skiffs and a chasm plays a fall, then a respawn; a banner is taken, the carrier shows it and is visibly
slower, can't use a portal stone or climb a current, and a capture scores; Loadout (C) works only at base/dead and
each special behaves (a bouncing beam hits round a corner); Switches mode ends when one team holds all obelisks;
time limit / mercy / sudden death end matches; enemies and their shots, traps and effects outside line of sight
never appear; a 10 s fight at 4x CPU throttle holds ≥ 30 fps median (B2, after step 3 and again after each art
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

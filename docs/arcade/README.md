# Nexin Arcade

Multiplayer games on one host, https://arcade.loki-console.com, each listed separately in the launcher.
Original names, art (drawn on a 2D canvas) and levels. The mechanics follow genres popularised by classic Warcraft III
custom maps (research in the older docs: castle-fight, pimp-my-peon, ice-escape, polar-escape, shroom-world,
assassins and pudge-wars design docs).

| Launcher name | Genre | Players | Doc |
|---|---|---|---|
| Bounty Hunters | stealth arena deathmatch | 1-8 + bots | [bounty-hunters.md](bounty-hunters.md) |
| Chonk Sticks | team hook-shot arena | 1-10 + bots | [chonk-sticks.md](chonk-sticks.md) |
| Castle Squabble | lane auto-battler | 1-8 + bots | [castle-squabble.md](castle-squabble.md) |
| Bling My Grunt | FFA base wars + upgrades | 1-8 + bots | [bling-my-grunt.md](bling-my-grunt.md) |
| Ice Shenanigans | co-op sliding maze | 1-8 | [ice-shenanigans.md](ice-shenanigans.md) |
| Polar Pickup | co-op sliding maze + rescue | 1-8 | [polar-pickup.md](polar-pickup.md) |
| Sugar Rush Funhouse | co-op walking maze | 1-8 | [sugar-rush.md](sugar-rush.md) |
| Capture the Flag | team capture the flag, 3D shots and heights (three.js) | 1-12 + bots | [flintlock-flags.md](flintlock-flags.md) |
| Skimmer Skirmish | team hover-skiff capture the flag, top-down 2D | 1-12 + bots | [skimmer-skirmish.md](skimmer-skirmish.md) |
| Nexin Nebula | team space combat over one capturable station, top-down (three.js) | 1-12 + bots, always 12 ships | [nexin-nebula.md](nexin-nebula.md) |
| Nexin Tanks | tanks from four cities on one big map, no end, top-down (canvas); build 1: driving, cannon, holding cell | 1-16, no bots yet | [nexin-tanks.md](nexin-tanks.md) |
| Nexin Siege | soldiers fight over flags in steel bases, top-down (three.js); step 3: rifleman, Cinder Basin, 1 to 5 flags | 1-12, bots fill up | [nexin-siege.md](nexin-siege.md) |

The three maze games share one engine: [escape-games.md](escape-games.md).

## Rule for new games (owner, 2026-12-03)

No new game produces blocking questions until a play-testable version is deployed on production and playable from
the launcher. Build with sensible defaults, deploy, then ask (at most one question per game, after the whole batch is
live). Every game doc says **what makes it fun**.

## Bots perceive like players (owner, 2026-12-11)

Owner: "when we make bots.. they should not have access to complete omnipotent information. they perceive other
players with the same rules and limitations as players, and they remember where they were last seen, what direction
they were moving, and whether they had important things to know (ex. carrying a flag, low health, etc). ive seen bots
attack me from off screen and they shouldn't have known where i was".

- A bot targets, dodges and chases only what a player in its seat would see: the game's fog of war and line of sight
  **and** the screen a player gets (where the fog reaches past the screen edge, the screen wins: Flintlock's
  `BOT_SCREEN`). Public info (scoreboard, HUD, flag banners, a flag carrier's marker) is fair.
- What it lost sight of, it remembers in `games/base.py` `Sightings`: last-seen spot, heading (velocity), notes such as
  `carry` / `low`; `guess()` carries the spot on along the heading for a moment; memories fade (`BOT_MEMORY` per game)
  and are dropped on arrival when nobody is there.
- Every bot change adds a test that the bot ignores what it can't see (`arcade/tests/test_bot_perception.py`).
- Applied: Bounty Hunters (fog + memory hunt), Chonk Sticks (rock line of sight + memory aim), Flintlock Flags (screen
  + fog, hunters chase last-seen). Castle Squabble has no fog (the field is public). Bling My Grunt bots pick targets
  by public info (base spots, Garage HP on the scoreboard); their grunts fight by unit range.

## Architecture

- **arcade-backend** (Django + Channels on daphne, port 8030, namespace `arcade`, no database). `arcade/catalog.py`
  lists the games; `arcade/nexin.py` registers one `nexin_game.GameServer` per game with the matchmaker, each with
  its own app credentials (`<SLUG>_APP_ID` / `<SLUG>_SECRET`, generated into `infra/secrets/arcade.env` and
  provisioned by `infra/k8s/apply.sh` via `ensure_game_app`). Control endpoint per game:
  `POST /internal/<slug>/sessions` (in-cluster only).
- **Room** (`arcade/room.py`): one asyncio task per session. Lobby (host = first player, host sets bots and
  starts), then a fixed clock (20-30 Hz) that steps the game and sends each connection its own view (10-15 Hz).
  Games are plain Python classes (`arcade/games/*.py`) that never await: `add_player`, `command`, `step`, `view`.
  Server-authoritative: browsers only send inputs; per-player views (Bounty Hunters hides cloaked enemies).
- Drop-in: players joining after the start get a seat in every game except Bling My Grunt (bases are placed at the
  start; late arrivals watch). Watchers: up to 10 per session. Rematch through the SDK, as in Hold'em.
- **arcade-frontend** (Vite + TypeScript, canvas 2D, no framework): `/<slug>?ticket=…` opens
  `wss://arcade.loki-console.com/ws/arcade/<slug>/`. Snapshot interpolation (render ~100 ms in the past).
  Sounds: CC0 clips reused from the Tower Defense and Hold'em sets (`public/sfx/CREDITS.txt`).
- Deploy: `scripts/deploy.sh arcade-backend arcade-frontend`. Tests: `scripts/test-backend.sh arcade-backend`,
  `scripts/test-frontend.sh arcade-frontend`.
- Infra: ECR `loadstone-gaming/arcade-{backend,frontend}`, Route 53 CNAME + CloudFront alias
  `arcade.loki-console.com` (Terraform, `infra/terraform/proxy`).

## Shared HUD (owner, 2026-12-08)

Owner: "There should be a consistent HUD across all of the games. This is where the details about selected unit(s)
will go"; "a resources indicator at the top of the screen. For now it'll just be coins, but in the future there may be
more so leave room to expand"; "the S key should clear the command queue and make the selected units stop moving.
They will still respond to agro, if they have it"; "if the game world is larger than 1 screen, then I should be able
to choose my camera mode (follow or manual)".

- `arcade-frontend/src/games/hud.ts` (+ pure `hudLogic.ts`, tested): every game builds one `Hud`. Top bar = resources
  (slot order coins, wood, stone, iron, mana, then a game's own counters; max 6). Games without coins yet show their
  own counters (mazes: level, continues, score, time; Bounty: score, K/D, streak; Chonk: bank score, K/D, level).
  Bottom panel = `commandBar.ts`: the selection (or you, where you are the one unit) on the left, option tiles right.
  The canvas sits between the two bars.
- **S = Stop** (and a Stop tile) in every game with move orders: backend `stop` clears the route.py queue and halts
  (mazes `{stop: 1}`, Bounty/Chonk `act: "stop"`, Bling `act: "stop", ids` = the selected grunts hold their spot,
  AGGRO still pulls them into fights). In the WASD games S is also "move down": the press clears the queue, holding it
  still walks down. Bling's camera pans with the arrow keys only now (S is Stop).
- **Camera Follow/Manual**: a HUD toggle + **C** where the world is bigger than the screen (mazes: shown only then,
  Manual = arrow keys; Bling: Follow eases after the selected grunts, else all yours; panning by hand switches to
  Manual). Castle Squabble (big map, step 6): Follow = your castle centred; Manual = arrows, screen edge, drag.
- One-time tip the first time you can afford something in a shop (Bling, Castle; remembered per game in localStorage).
- **Look:** all HUD styling is in `src/games/hud.css` (CSS variables first); the stone/iron art pass restyles only that file.
- **Message log (feedback 2026-12-17 step 2):** games with `new Hud(c, { log: true })` (Chonk Sticks, the escape games;
  Capture the Flag in step 7) get a 5-row log at the top of a wider left column (340 px, 400 px from 1500 px), the
  status as a 2-line strip under it, a hovered tile's details over the whole column. `hud.log(text, kind)` takes what
  *happened* (kills, deaths, bullseyes, headshots, revives, pickups, teach lines); the top message line keeps "now"
  notices. A cue or hint the 2-line status strip clips goes to the hint row. `grid`/`stopAt`: fixed tile grids (Chonk
  5 x 2 at 70 px: Hook Q E R Shop / Stop F G C blank, so the board fits 3 columns at 1280; long item names get a
  short tile label, `chonkInventoryLogic.SHORT_LABEL`). Layout: docs/art/arcade-hud.md "Bottom-panel message log + CTF
  layout"; limits: hud-messages.md D5.

## Play area stays clear: HUD message slots (owner 2026-12-13)

Owner: "nothing will obscure the play area unless it can't fit on the hud ... there is a huge blank spot at the bottom
of the screen and you have to put stuff over the play area? absolutely not". Goal: every message, tip, banner, countdown,
score list and cooldown box leaves the play view for a fixed HUD slot. HUD and viewport size never change (TOP_H 40,
BAR_H 194). Stays over the play view: world-anchored labels (names, GO!, stall cues, damage pops), Castle's edge arrow,
the Bling and Skimmer Skirmish minimaps, Bling's Tab scoreboard (`scoreboard.ts` `.sb`, a full stats table that can't fit in the HUD), and
the lobby / connection-lost / game-over / pause modals and the shop popover. No new indicators,
no share in game. Checkers is already clean. Technical requirements: `docs/tech/hud-messages.md` (H1-H3, D1-D6, T1-T3,
S1-S3, V1-V3), all binding. Look: art brief `docs/art/arcade-hud.md` "HUD message slots: play area stays clear"
(binding for steps 1-4): HUD palette only (bone, rust `--hud-danger`, brass); message kinds: normal = bone,
warning/under attack/lag = rust `--hud-danger`, good news = brass `--hud-brass-hi`; the old toast colours #ff8080,
#ffd43b, #69db7c map to these kinds per the brief; cyan `.cmdtile.fill` #7fd4ff -> brass `--hud-brass`.
Board rows are recessed slabs (like `.cmdbar-status`), not raised iron-rimmed tiles, so they don't look clickable.

Slots (defaults chosen by the planner, no owner answer needed):
- Top bar centre = the existing Hud message line (`opts.messages`, `MessageLog`, `writes.msg`), extended and turned on
  for every game; no second message API. It replaces shell `.toasts`/`ToastClock`, the lag banner, Castle's
  under-attack text, Flintlock `.ff-feed`, escape event toasts. Queue (D5): one visible line ~4 s, max 8 pending, same
  key replaces in place, identical text within the TTL merges into "x2". Fade = one class change + CSS transition (D4).
- Top bar left of the resources = `hud.goal(text)` for "first to N / time / castle HP".
- Bottom-left status = respawn countdowns, "Watching" titles, Flintlock `.ff-banner` (via `select`).
- Bottom hint row = build/contextual tips and the one-time afford tip (`.hud-tip` moves here).
- Unused tile cells = `hud.board(rows)` scoreboard / team lists / race standings (`.hud-sb` moves here). Can't-fit rule
  (H3): rows beyond the free cells become one "+N more" row, your own row always shows; never grow the panel, never fall
  back to an overlay. Cooldown abilities become command tiles with `cool`.
- Every slot is a fixed box: width/height or grid cell, `overflow: hidden`, nowrap + ellipsis with full text in `title`,
  `contain: layout size` (H2).

Rules for steps 1-4: DOM writes only on key change, each slot with a write counter (D2); no layout reads
(`getBoundingClientRect`, `offset*`, `client*`, `getComputedStyle`) on per-frame or per-snapshot paths (D1); text via
`textContent`/`esc()`, colours checked against `^#[0-9a-fA-F]{3,8}$` or the HUD palette names, else default (S1, S2); no internal
info in messages (S3).

Steps (test natively, one batched deploy at the end):
1. game-dev, arcade-frontend + matchmaker-frontend: `hud.ts`/`hudLogic.ts`/`commandBar.ts`/`hud.css`/`main.ts`: extend
   the message line (D5 queue) and enable it for all games; remove `main.ts` `.toasts`/`ToastClock` and the lag banner
   in favour of it; add `goal` and `board` (+N more rule); move `.hud-tip` into the hint row and `.hud-sb` into `board`;
   `CommandBar.update` rounds `cool` to 5 % steps (or 10 Hz, coarser) and writes class/style only on change (D3);
   recolour messages and `.cmdtile.fill` to the HUD palette, board rows as recessed slabs (art brief); `fpsMeter.ts`
   moves from bottom-right (over the panel) to the right end of the top bar.
   Owner 2026-12-13 (later): the ping sits in the FPS badge next to the framerate in every game; no lag messages
   (no banner, no lag line, no "Back after" notice) and no separate ping badge.
   Tests: V1 DOM test per slot inside `.hud-top`/`.hud-bottom`; H1 geometry worst cases (50 queued messages, a 200-char
   message, an 80-char goal, more board rows than cells, every tile cooling) with canvas top/height unchanged; V2 write
   counters for message, goal, board, status, hint, tiles (100 steady frames = 0 writes; 10 s cooldown ≤ 21 writes per
   tile); S1 injection test with a player named `<img src=x onerror=alert(1)>` in board and message; S2 bad colour falls
   back; fps meter inside `.hud-top`. ("Messages moved off the play area" is already in `next` of each affected game, added 2026-12-13; the deploy moves it to `new`.)
   Built 2026-12-13 (for steps 2-4): `Hud` always has the message line; `c.toast(...)`, server errors reach it
   via `GameClient.notice` (every game returns `notice: hud.notice`; Skimmer keeps its own `.sk-msg`), queued in
   `MessageQueue` (hudLogic.ts; colours become kinds `warn`/`good`/`normal` via `msgKind`). New: `hud.goal(value, label)`,
   `hud.board(rows)` (was `scoreboard`; `ScoreRow.out` for eliminated), `hud.hold(loading)`; tips (`showTip`/`afford`) sit in
   the hint row `.hud-hint` (260 px, one line, ellipsized, full text in `title`: keep tips short); `tipLift` and `toastTop`
   are gone. The FPS badge sits in `.hud-top` (`.hud-fps`). Tests: `arcade-frontend/src/games/hudSlots.test.ts`.
2. game-dev, arcade-frontend: Bounty, Chonk, Castle, Flintlock per the inventory (drop duplicate "Watching" labels;
   Bounty's 4 ability boxes and Chonk's Hook become tiles; Chonk respawn + "U: shop" to status, still visible with the
   shop open). Tests: messages land in HUD elements; V3 grep test per game (no screen-space `label(` except the
   allow-listed world labels; nothing appended to `.stage`/`c.hud` outside the bars except minimaps (Bling, Skimmer), edge arrow, Bling's
   Tab scoreboard `.sb`, modals, shop).
   Built 2026-12-13: Bounty and Chonk scores -> goal + board; respawn countdowns -> status (`Selection.respawn`, rust
   label + bone number; `watching` dims the title); Chonk's Hook -> a tile with its cooldown, "U: shop" -> status
   (`Selection.banner`); Castle's attack line -> message line (warn, keyed), HP + clock -> goal, build hint -> the new
   `hud.hint(text)` (standing text of the hint row; one-time tips still win), and its map lost the 60/10 px strips;
   Flintlock's feed -> message line (plain text, brass/rust by your side), its banner -> status (`banner`).
   Tests: `hudOverlays.test.ts`.
3. game-dev, arcade-frontend: Bling (grunt card + icon grid -> bottom panel, instruction/timer -> goal + hint, "Garage
   fell" -> title) and the escape.ts games (Ice Shenanigans, Polar Pickup, Shroom World/Sugar Rush (one game; the shroom-world slug
   opens /sugar-rush): boost tile, tips ->
   hint, standings + players -> board, drop camera toast and "Watching"), and Skimmer Skirmish (`skimmer.ts`: confirm
   its "Watching" text and minimap sit in the HUD, or move them). Same tests incl. V3.
   Built 2026-12-13: Bling's grunt card -> `hud.units(cells, onPick)` icon grid in the board slot (click picks, "+N"
   overflow), clock -> goal, instruction -> hint, "Your Garage fell" -> status title. Escape games: Boost tile with
   the recharge as its cooldown, tips + WAITING_RIVAL -> hint, race standings (`raceRows`) + players -> board, race
   type -> goal, "Watching" -> status (dim), camera toast dropped, the 44/16 px strips gone (map fills the canvas).
   Skimmer: one message line, the HUD's (its own `MessageLine`/`.sk-msg` removed; news and notices -> top bar); the
   pen line (countdown + killer/counter) stays in its bottom-panel box, the canvas pen countdown is gone; watching ->
   hint; minimap and board were already in the bottom panel. Tests: `hudOverlays.test.ts`.
4. game-dev, tower-defense-frontend: App.tsx/index.css. TD has no bars today: stat pills, wave box, speed/sound/Quit
   buttons and help legend float over a full-screen map (`.game`, `.viewport`, `.overlay` are inset:0). Add a fixed
   stone-style top bar (stats, wave, timer, buttons, message line) and a fixed bottom bar (legend, watch badge,
   build/place hints); fit the map viewport to the space between them with no blank margins. Wave banner, 3-2-1
   countdown and toasts go into the top bar's message line. Orchestrator decision: this is a fixed one-time layout and
   the bars never change size during play, so it is consistent with the HUD-never-resizes rule. Pause + game-over
   modals stay. Bars, banner, countdown, message line
   and legend are `React.memo` with primitive props (T1); countdown re-renders once per integer change, one `setTimeout`
   per toast cleared on unmount (T2). Vitest: each lands in the bar element, bar sizes unchanged, render-count test
   (unchanged props = no re-render), S1/S2 tests.
   Built 2026-12-13: `tower-defense-frontend/src/ui/bars.tsx` (StatSlots, WaveBox, MessageLine, Controls, BottomBar,
   Legend; `useToasts`), view between `--td-top-h: 52px` / `--td-bottom-h: 36px`, symmetric camera fit; the place hint
   and spectator chips also moved into the bottom bar; build menu and selection panel stay as popovers. Tests:
   `bars.test.tsx` (react-test-renderer dev dependency for the render counts).
5. game-dev, holdem-frontend: App.tsx:92-94 `.toast` error/notice/fatal over the table -> a message line in its own
   bar (bar keeps its size; the fatal "Back to the launcher" link stays clickable there), HUD palette per the brief.
   Vitest: each lands in the bar element, bar size unchanged, S1 injection test.
6. cto, -: measurement before the deploy (native dev build, 4x CPU throttle, 10 s each): Castle late game and Flintlock
   with 8 players + kill feed: HUD update p95 ≤ 1 ms, HUD style+layout p95 ≤ 1 ms per frame, no forced reflow (D6);
   TD wave 40: React commit per snapshot p95 ≤ 2 ms, bar sizes unchanged (T3). Misses go back to step 1-5.
7. art-director, -: "before" baseline: live 1280x720 shots of each game's busy moment (current site), taken before
   step 8 so step 9 can compare.
8. deployer, arcade-frontend tower-defense-frontend holdem-frontend matchmaker-frontend: move the `next` items to `new`
   under the deploy date, then `scripts/deploy.sh arcade-frontend tower-defense-frontend holdem-frontend matchmaker-frontend`.
9. art-director: re-run the baseline tools in `art-work/hud-baseline-tools/` on the live site at 1280x720 and
   compare with `art-work/hud-baseline/`: every game (2 views each, incl. Skimmer Skirmish, Hold'em, Checkers;
   Shroom World/Sugar Rush is one game, one shot set), plus two cases forced with input: Chonk dead with the shop open,
   and Castle's "under attack" message; against the Done means of `docs/art/arcade-hud.md` "HUD message slots"; FAILs go back to step 1-5.

Done means: on the live site at 1280x720, in every game (Bounty, Chonk, Castle, Flintlock, Bling, Ice Shenanigans,
Polar Pickup, Shroom World/Sugar Rush, Skimmer Skirmish, Tower Defense, Hold'em, Checkers), nothing covers the play view
except world labels, Castle's arrow, the minimaps, Bling's Tab scoreboard and modal lobby/end/pause/shop screens; arcade HUD bars are the same size as before and TD's new bars never change size during play;
messages appear in the top bar; the step 6 measurements meet D6/T3 targets; What's new lists the change; art-director PASS against `docs/art/arcade-hud.md`.

## Known limits of v1

- No client-side prediction: your own movement shows ~100 ms + network latency late. Fine for the co-op mazes and the
  RTS-style games; the arena games would feel snappier with prediction.
- Bots are simple (they aim with a wobble, they don't path-find around walls cleverly).
- Balance numbers are first guesses; they live at the top of each game module.

# Nexin Arcade

Nine multiplayer games on one host, https://arcade.loki-console.com, each listed separately in the launcher.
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

## Play area stays clear: HUD message slots (owner 2026-12-13)

Owner: "nothing will obscure the play area unless it can't fit on the hud ... there is a huge blank spot at the bottom
of the screen and you have to put stuff over the play area? absolutely not". Goal: every message, tip, banner, countdown,
score list and cooldown box leaves the play view for a fixed HUD slot. HUD and viewport size never change (TOP_H 40,
BAR_H 194). Stays over the play view: world-anchored labels (names, GO!, stall cues, damage pops), Castle's edge arrow,
the Bling minimap, and the lobby / connection-lost / game-over / pause modals and the shop popover. No new indicators,
no share in game. Checkers is already clean.

Slots (defaults chosen by the planner, no owner answer needed):
- Top bar centre = `hud.message(text, color?)`: newest message, one line, ~4 s, queued (replaces shell `.toasts`, the
  lag banner, Castle's under-attack text, Flintlock `.ff-feed`, escape event toasts). Top bar also gets `hud.goal(text)`
  for "first to N / time / castle HP" (left of the resources).
- Bottom-left status = respawn countdowns, "Watching" titles, Flintlock `.ff-banner` (via `select`).
- Bottom hint row = build/contextual tips and the one-time afford tip (`.hud-tip` moves here).
- Unused tile cells = `hud.board(rows)` scoreboard / team lists / race standings (`.hud-sb` moves here); cooldown abilities
  become command tiles with `cool` seconds / ready state.

Steps (test natively, one batched deploy at the end):
1. game-dev, arcade-frontend + matchmaker-frontend: `hud.ts`/`hudLogic.ts`/`commandBar.ts`/`hud.css`: add `message`,
   `goal`, `board`, tile `cool`; move `.hud-tip` into the hint row and `.hud-sb` into `board`; `main.ts` toasts + lag
   banner -> `hud.message`. Tests: hudLogic/commandBarLogic (queue, board fits free cells, cooldown tile), DOM test that a
   message lands inside `.hud-top` and the canvas top/height are unchanged. Add "Messages moved off the play area" to
   `next` of each affected game in `updatesData.ts` (+ updates test).
2. game-dev, arcade-frontend: Bounty, Chonk, Castle, Flintlock per the inventory (drop duplicate "Watching" labels;
   Bounty's 4 ability boxes and Chonk's Hook become tiles; Chonk respawn + "U: shop" to status, still visible with the
   shop open). Tests per game: no `label()` calls in screen space except world labels; messages land in HUD elements.
3. game-dev, arcade-frontend: Bling (grunt card + icon grid -> bottom panel, instruction/timer -> goal + hint, "Garage
   fell" -> title) and the escape games (Ice Shenanigans, Polar Pickup, Shroom World: boost tile, tips -> hint, standings
   + players -> board, drop camera toast and "Watching"). Same tests.
4. game-dev, tower-defense-frontend: App.tsx/index.css: wave banner, 3-2-1 countdown, toasts, help legend, watch badge
   -> its top/bottom bars (bars keep their size); pause + game-over modals stay. Vitest: each lands in the bar element.
5. game-dev (deploy.sh): `scripts/deploy.sh arcade-frontend tower-defense-frontend matchmaker-frontend`, after moving
   the `next` items to `new` under the deploy date.
6. art-director: live 1280x720 screenshots of every game (2 views each) against the rule; FAIL items go back to step 2-4.

Done means: on the live site at 1280x720, in every arcade game and Tower Defense, nothing covers the play view except
world labels, Castle's arrow, the minimap and modal lobby/end/pause/shop screens; HUD bars are the same size as before;
messages appear in the top bar; What's new lists the change; art-director PASS.

## Known limits of v1

- No client-side prediction: your own movement shows ~100 ms + network latency late. Fine for the co-op mazes and the
  RTS-style games; the arena games would feel snappier with prediction.
- Bots are simple (they aim with a wobble, they don't path-find around walls cleverly).
- Balance numbers are first guesses; they live at the top of each game module.

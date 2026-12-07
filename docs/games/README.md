# The real-time games

Seven multiplayer games, each its own service: its own backend, its own frontend, its own namespace and its own host
`https://<slug>.loki-console.com`, each listed separately in the launcher. What they have in common lives in
[`shared/`](../../shared/README.md). Original names, art (drawn on a 2D canvas, 3D where noted) and levels. The
mechanics follow genres popularised by classic Warcraft III custom maps (research in the older docs: castle-fight,
pimp-my-peon, ice-escape, polar-escape, shroom-world, assassins and pudge-wars design docs).

| Launcher name | Slug (host, namespace, folders) | Genre | Players | Doc |
|---|---|---|---|---|
| Bounty Hunters | `bounty-hunters` | stealth arena deathmatch | 1-8 + bots | [bounty-hunters.md](bounty-hunters.md) |
| Chonk Sticks | `chonk-sticks` | team hook-shot arena | 1-10 + bots | [chonk-sticks.md](chonk-sticks.md) |
| Castle Squabble | `castle-squabble` | lane auto-battler | 1-8 + bots | [castle-squabble.md](castle-squabble.md) |
| Bling My Grunt | `bling-my-grunt` | FFA base wars + upgrades | 1-8 + bots | [bling-my-grunt.md](bling-my-grunt.md) |
| Ice Shenanigans | `ice-shenanigans` | co-op sliding maze | 1-8 | [ice-shenanigans.md](ice-shenanigans.md) |
| Polar Pickup | `polar-pickup` | co-op sliding maze + rescue | 1-8 | [polar-pickup.md](polar-pickup.md) |
| Shroom World | `sugar-rush` (the old name; it is the credential and URL key) | co-op walking maze | 1-8 | [sugar-rush.md](sugar-rush.md) |

The three maze games share one engine: [escape-games.md](escape-games.md).

## Rule for new games (owner, 2026-12-03)

No new game produces blocking questions until a play-testable version is deployed on production and playable from
the launcher. Build with sensible defaults, deploy, then ask (at most one question per game, after the whole batch is
live). Every game doc says **what makes it fun**.

## Architecture (owner, 2026-12-07: every game has its own backend and frontend; a shared directory is fine)

Each game `<slug>` is two folders and one namespace:

- **`<slug>-backend`** (Django + Channels on daphne, port 8030, no database): the game's own package (`bounty/`,
  `chonk/`, …) with `game.py` (the simulation), `spec.py` (name, players, the launcher's create-form settings) and its
  tests; `config/` points Django at `gamekit` and names the spec. Matchmaker credentials are this game's own
  `MATCHMAKING_APP_ID` / `MATCHMAKING_SECRET` (from `infra/secrets/<slug>.env`, created by `infra/k8s/apply.sh`).
  Control endpoint: `POST /internal/sessions` (in-cluster only). WebSocket: `/ws/<slug>/`.
- **`<slug>-frontend`** (Vite + TypeScript, no framework): `src/main.ts` starts the shared page shell with this
  game's `info.ts` (lobby text) and renderer; the maze games use the shared maze client. `vite.config.ts` names the
  shared asset folders the game uses (e.g. Castle Squabble: sounds + Kenney castle models), so each game ships and
  preloads only its own files. Private character art (where used) is pinned by its own `art.lock`.
- **`infra/k8s/<slug>/`**: namespace, backend (one replica, replaced not rolled: sessions are in memory), frontend,
  Ingress for `<slug>.loki-console.com` (`/api`, `/ws` → backend, the rest → frontend) and the ECR refresher's Role.
- **Shared** ([`shared/`](../../shared/README.md)): `shared/python/gamekit` (the room/lobby clock, matchmaker link,
  WebSocket consumer, health + control views, geometry, the maze engine) and `shared/web` (page shell, lobby, audio,
  helpers, 3D art, the maze client, sounds and textures). Both reach the Docker builds as the `shared` build context.
- The list of games for the scripts is `scripts/games.sh`; Terraform's is `local.gamekit_games`
  (`infra/terraform/proxy/ecr-games.tf`: two ECR repos and a DNS record per game; the hosts are CloudFront aliases).

How a game runs: the **Room** (`gamekit/room.py`): one asyncio task per session. Lobby (host = first player, host
sets bots and starts), then a fixed clock (20-30 Hz) that steps the game and sends each connection its own view
(10-15 Hz). Games are plain Python classes that never await: `add_player`, `command`, `step`, `view`.
Server-authoritative: browsers only send inputs; per-player views (Bounty Hunters hides cloaked enemies). Drop-in:
players joining after the start get a seat in every game except Bling My Grunt (bases are placed at the start; late
arrivals watch). Watchers: up to 10 per session. Rematch through the SDK, as in Hold'em. The frontend renders ~100 ms
in the past (snapshot interpolation). Sounds: CC0 clips reused from the Tower Defense and Hold'em sets
(`shared/web/public/sfx/CREDITS.txt`).

## Everyday commands

- Tests: `scripts/test-backend.sh <slug>-backend`, `scripts/test-frontend.sh <slug>-frontend`; the shared code:
  `scripts/test-backend.sh shared`, `scripts/test-frontend.sh shared/web`.
- Deploy one game: `scripts/deploy.sh --game <slug>` (both services); every game: `scripts/deploy.sh --game all`.
  A change in `shared/` changes every game's image tag, so deploy the games it affects.
- New game: add `<slug>-backend` + `<slug>-frontend` (copy the smallest one, Bling My Grunt), `infra/k8s/<slug>/`,
  a line in `scripts/games.sh`, `local.gamekit_games` and the CloudFront aliases in Terraform, and the host in the
  matchmaker's preloader (`matchmaker-frontend/src/preload.ts`).

## History

Until 2026-12-07 all seven ran as one "arcade": a single `arcade-backend` + `arcade-frontend` on
`arcade.loki-console.com/<slug>`. The owner asked for one backend and one frontend per game. The arcade's matchmaker
Apps are kept (each game's `<slug>.env` takes its credentials over from `infra/secrets/arcade.env`), so the launcher
entries stay the same. The old arcade ECR repos, DNS record and CloudFront alias are marked RETIRED in Terraform and
go once the cutover is done.

## Known limits

- No client-side prediction: your own movement shows ~100 ms + network latency late. Fine for the co-op mazes and the
  RTS-style games; the arena games would feel snappier with prediction.
- Bots are simple (they aim with a wobble, they don't path-find around walls cleverly).
- Balance numbers are first guesses; they live at the top of each game's `game.py`.
- The maze client (`shared/web/src/escape/`) still holds all three maze themes (ice board, shroom theme) behind one
  renderer; splitting the themes into the three frontends is the next step if they keep diverging.

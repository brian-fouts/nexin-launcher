# shared/

Code and files the real-time games share ([docs/games/README.md](../docs/games/README.md)). Every game is its own
service (`<slug>-backend`, `<slug>-frontend`); nothing here runs on its own. Each game's Docker build gets this folder
as the `shared` build context (`scripts/build-push.sh`), so a change here changes every game's image tag.

What belongs here: what at least two games use and that has no game-specific rules. A game's rules, balance numbers,
levels, lobby text and renderer stay in its own folders.

## python/gamekit (the backends)

| Module | What |
|---|---|
| `spec.py` | `GameSpec`: what a backend tells gamekit about its one game (`<pkg>/spec.py`, named by `settings.GAME_SPEC`) |
| `base.py` | `BaseGame` (the interface the Room drives) + geometry helpers |
| `room.py` | the lobby and game clock of one session |
| `nexin.py` | the game's matchmaker link (`MATCHMAKING_APP_ID` / `MATCHMAKING_SECRET`) |
| `consumer.py`, `asgi.py` | the WebSocket at `/ws/<slug>/` |
| `views.py`, `urls.py`, `settings.py`, `apps.py` | health, the control endpoint, base Django settings |
| `escape.py` | the maze engine of Ice Shenanigans, Polar Pickup and Shroom World (each brings its own Preset + levels) |
| `testing.py` | test helpers the games' tests use |

Tests: `scripts/test-backend.sh shared` (gamekit/tests: the Room, with a tiny stand-in game).

## web (the frontends)

`src/`: `shell.ts` (the page: top bar, lobby, game-over card, socket, frame loop; a game's `main.ts` calls
`startGame(INFO, renderer)`), `lobby.ts`, `util.ts`, `audio.ts`, `types.ts`, `input.ts`, `fpsMeter.ts`,
`preloadManifest.ts`, the 3D art (`art/`, `td/`, `build/polarCoat.ts`, `iceBoardCamera.ts`) and the maze client
(`escape/`). `public/`: sounds, Kenney models, ice textures; a game copies only the folders it names.
`vite.game.ts`: the Vite config every game uses (`@shared/...` imports, one copy of three.js, the shared files,
`preload.json`).

Some files are byte-identical copies of the matchmaker's or Tower Defense's originals (those builds can't see
`shared/`): `scripts/tests/test_shared_art.sh` and `test_preload_copies.sh` check them. Edit the original, then copy.

Tests: `scripts/test-frontend.sh shared/web` (typecheck + vitest). Each game's own tests run with the game.

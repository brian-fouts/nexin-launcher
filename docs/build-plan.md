# Build plan: matchmaker v2

> Status: **building (owner said start 2026-11-28).** Steps 1–3 done; **All 7 steps built and deployed 2026-11-28.** Remaining: the owner's browser run of the acceptance checklist. Spec: [matchmaker-spec.md](matchmaker-spec.md).
> Every step ships with automated tests (repo rule) and keeps the live site working; v1 is removed only at the end.

## Steps

| # | Step | Done when | Tests |
|---|---|---|---|
| 1 | **Matchmaker v2 core** (`api/v2/`): in-memory GameServer + Session registry, register (with `control_url`) / heartbeat / expiry after 15 s, snapshot reconciliation, session creation by calling the game's control API and returning connection instructions, 15-min grace timer, `…/complete`, ticket issue + validate with every rule (capacity, roster lock, watchers allowed + limit, singleton = no create). | API works against a fake game server in tests; v1 untouched. | pytest: one test per rule in spec §1/§4 (control API faked: success, 409, unreachable → 503), including the race for the last seat, matchmaker restart (404 → re-register → snapshot restores sessions), grace cancel on reconnect, singleton exempt from grace. |
| 2 | **Identity**: signed alias cookie, `identity/alias|me|logout`, Discord flow issuing the same cookie. | A browser gets an alias without any password; Discord sign-in still works. | pytest: cookie signing/tampering, name validation, anonymous watcher allowed, anonymous player refused. |
| 3 | **Game-server SDK** (`sdk/python/nexin_game/`): register/heartbeat loop, the control endpoint (`POST <control_url>sessions`, token-checked), ticket validation, session registry API, rematch calls. | A tiny example game in the tests can host a session end to end against the real v2 matchmaker (in-process). | pytest with a fake matchmaker plus one integration test against step 1. |
| 4 | **Checkers on v2** via the SDK: ticket-bound WebSocket (no `identify`), locked roster, start on 2nd player, read-only watchers with limit 10, end-before-start = "game abandoned", stalemate = side to move has no legal move, "<name> won", Rematch flow. | Two browsers play, a third watches, rematch works, on the cluster. | pytest: rules engine (stalemate, turn-aware no-move check), consumer tests with channels' WebsocketCommunicator for seating/watching/full/resume/rematch. |
| 5 | **Launcher v2 UI**: alias prompt, landing page (games + active sessions + active users), game page (session list, Create dialog rendered from the schema + Allow watchers, Join / Watch / Resume / full, "server is full" for singletons), live updates over `/ws/launcher/`. | The owner's flow works on matchmaker.loki-console.com. | vitest + React Testing Library for each button state and the create form; one API-mocked flow test. |
| 6 | **Tower Defense on v2**: SDK, single player + watchers, Play again, ticket WebSocket (`room` param goes away), arm64 build, k8s manifests + Ingress (`towerdefense.loki-console.com` or a path; DNS/CloudFront alias), game credentials. | Listed on the landing page, playable and watchable. | pytest for session/watcher handling; existing frontend unit tests stay green; `infra/k8s/tests` extended. |
| 7 | **Provisioning + cleanup**: `apply.sh` generates game credentials (D7) and seeds `App` rows; remove v1 (`server_store`, `room_store`, `/apps` pages, Create App, regenerate secret, password register/login, `ip_address`/`port` exposure (pod IPs shown to users today; spec §8), `/ws/matchmaker/`), the `nexin-admin` account. | No password or app-secret UI anywhere; only v2 remains. | Full test suites; infra tests; the privacy test (spec §8: no IPs, ports, internal names or `control_url` in any launcher response); the acceptance checklist below. |

Order rationale: the matchmaker and SDK define the contract (1–3); checkers proves it with the real two-player
case (4); the UI then has real data (5); Tower Defense proves "many games" and single-player (6); cleanup last (7).

## Acceptance checklist (end of step 7, on the public site)

1. A new browser lands on `/`, is asked for an alias, sees Checkers and Tower Defense with counts.
2. Without an alias: can watch a session, can't create or join (buttons explain why).
3. Alias A creates a checkers session (Allow watchers on); alias B joins; the game starts; browser C watches.
4. A fourth browser sees the session as **(full)** with **Watch**; once 10 watchers are in, Watch disappears.
5. A closes the tab: A sees **Resume** on the game page; others still see (full); after A resumes the game continues.
6. A win shows "<name> won" to players and watchers; Rematch → B accepts within 60 s → new session, C moved along.
7. A session with no players for 15 min disappears; a session abandoned before B joined disappears at once.
8. Tower Defense: Play → runs single-player; a watcher can follow; game over → Play again.
9. Stopping the checkers deployment removes Checkers from the landing page within ~15 s; starting it brings it back.
10. Restarting the matchmaker: games and running sessions reappear within a few seconds.

## Out of scope for this plan

Chat, LFG, automatic matchmaking, unique names, history/leaderboards, multiple worlds per singleton game, any
singleton (open-world) game (the mode is built and tested in steps 1–3 and 5, but no singleton game exists yet).

## Differences from the spec (as built)

- Live updates: the launcher **polls `/api/v2` every 3 s** instead of `/ws/launcher/`. Simpler; enough for now.
- `…/complete` also carries the final `roster` and `watchers`, so Play again / Rematch right after a short game doesn't
  depend on a heartbeat having reported the roster first.
- Tower Defense watchers see the wave, towers and gold, **not the enemies**: the simulation runs in the player's
  browser. Streaming it would mean moving the simulation server-side or relaying the player's state.
- Checkers' Rematch proposes straight away with the old session's settings (checkers has no settings to choose).
- `nexin-admin` (the account that used to own Checkers) still exists but can't sign in: password login is gone.
  Game apps now belong to the system user `nexin-games`. Deleting `nexin-admin` waits for the owner's OK.


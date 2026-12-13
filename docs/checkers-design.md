# Checkers: design notes

Checkers = `game-backend` (Django/channels: `games/consumers.py`, `games/nexin.py`, `games/checkers.py`) +
`game-frontend` (`src/pages/Checkers.tsx`, `src/game/protocol.ts`). Original v2 contract: docs/build-plan.md row 4.

## 1. Lobby: wait for a player or play a bot (owner 2026-12-13)

*Superseded by docs/matchmaker-spec.md §13 (step 5): the lobby lives in the launcher (`/join/<id>`), Checkers launches
with its full roster (a bot fills the open seat on Start) and has no in-game lobby or Invite.*

**Owner, verbatim:** "checkers should have a screen just like the other competative games that allow the host to
wait for a player or to assign a bot. the game should load assuming that the roster is locked"

**Goal.** Checkers gets the same pre-game lobby as the arcade's competitive games (Castle Squabble style "sides"
lobby, `arcade-frontend/src/lobby.ts` + `arcade-backend/arcade/room.py`): the host waits for a friend or fills the
empty seat with a bot, then clicks Start. The board only appears after Start, with both seats fixed (roster locked):
the board view never shows "Waiting for an opponent".

**Today.** No lobby, no bot. The first player sits on the board waiting; `connect()` locks the roster and starts the
game the moment a 2nd player connects; seat colour = roster index.

**Owner answers so far:** none needed. Defaults chosen (change on request):
- Host = the session creator (`session.creator_id`), else the first player in; passes to the other human if the host
  leaves the lobby. Same rule as arcade `room.py`.
- Two sides, Black (moves first) and Red, one seat each. The creator sits on Black; the next player sits on the open
  seat; either may "Sit here" to swap to an empty side. Anyone beyond 2 players gets the existing "session is full".
- Start: host only, greyed out for the 3 s start grace (`start_in`, as arcade `START_GRACE_SECONDS`). Both seats
  taken: "Start game". One empty: first click asks "Start with 1 bot?", second click starts. Real pointer clicks only.
- No auto-start when the 2nd player arrives: the host decides (owner 2026-12-09 rule for arcade lobbies).
- Bot: one strength, rules-based (iterative-deepening alpha-beta over whole turns, bounded by a 20k-node cap and a
  250 ms deadline per move, random tie-break), plays after a ~0.7 s pause, finishes multi-jumps. Named "Bot" on the board and in "<name> won". Checkers is perfect
  information, so the bot sees only what a player sees.
- Lobby empty (everyone left before Start): waits 120 s, then ends "game abandoned" (CTO D1, arcade
  `LOBBY_EMPTY_SECONDS`), so a host reload doesn't kill the session.
- A player who leaves the lobby frees their seat (CTO L1). A seat is therefore never held by a disconnected human
  at Start: an open seat at Start gets the bot (CTO L2 choice).
- Rematch: with two humans unchanged; in a bot game the matchmaker treats it as single-player (one eligible
  player, `api/v2/views.py`) and sends the human straight to a new session, which opens in the lobby again.

### Steps

CTO requirements: docs/tech/checkers-lobby.md (D1, L1-L5, B1-B6, R1, F1-F2, T1-T7), all folded in below.

1. **game-dev, game-backend: lobby phase + Start.** `games/consumers.py`, `games/nexin.py`: session data gains
   `phase` (lobby | playing | ended), `host`, `colors` {identity_id: "black"|"red"}, `bot` (colour or None),
   `lobby_since`; host handling on connect/disconnect. SDK `roster="unlocked"` until Start, then `lock_roster` +
   `mark_started` exactly once (L1, L5); a second Start is a no-op. Start checked on the server (L2): host only,
   lobby only, server clock ≥ grace 3 s, open seat -> bot. `side` (L3): exactly "black"/"red", lobby only, empty
   side only; unknown types and malformed input ignored, nothing raises out of `receive_json`; `move` only in
   playing. `_color()` reads `colors`. Lobby view (L4): seat keys ("black"/"red") + `you`/`host` flags, names, no
   identity ids. Empty lobby (D1): one `loop.call_later(120)` handle per session next to `_channels`, started when
   the last player leaves, cancelled on any join, callback re-checks phase == lobby and nobody connected.
   Tests (`test_consumer_v2.py`): 2nd join stays in lobby; non-host / during-grace / second Start refused or no-op;
   Start locks roster once; swap side changes who moves first; host handover; T1 rejoin at 60 s keeps session and
   host, 121 s empty ends it, leaving after Start unchanged; T2 B joins, leaves, C joins and sits Red; T3 `{}`,
   `{"type":"side","side":5}`, `{"type":"start","x":[]}`; T4 no identity id in any message to another socket;
   watcher sees lobby; old "two players start" test updated. Deploy: none (batched in step 4).
2. **game-dev, game-backend + infra: the bot.** New pure `games/bot.py`: `choose_move(board, color, must_continue,
   rng, node_cap=20000, deadline_ms=250)`, iterative-deepening alpha-beta, captures first, multi-jumps searched as
   one move, terminal = no generated moves (no `game_result` per node), no per-node logging, injected rng (B2, B3,
   B6). Search runs on a module-level `ThreadPoolExecutor(max_workers=2)`; the 0.7 s pause is `asyncio.sleep`
   (B1). Per-session `ply` counter; at most one pending bot task per session, not owned by a consumer, cancelled
   on complete/close/rematch; the move is applied only if still playing, bot's turn, ply unchanged (B4), through
   the same legality helper as human moves (B5). "Bot won" result; bot-game rematch takes the single-player path.
   `infra/k8s/checkers/backend.yaml`: CPU limit 1000m, requests unchanged (R1).
   Tests: `test_bot.py` (always legal, forced jump, finishes multi-jump, winning capture, seeded determinism, T5
   wide many-kings position returns within deadline + 50 ms, node cap respected, p95 ≤ 150 ms over 20 mid-game
   positions); consumer tests (start with bot, bot replies, bot as Black moves first, bot win reason, bot-game
   rematch redirects the human, human disconnect mid-think is safe, T6 stale result dropped after
   complete/rematch, T7 two slow fake searches in flight don't delay another session's broadcast > 100 ms).
   Deploy: none.
   **Done (2026-12-13):** `games/bot.py` (material + advancement eval, whole turns incl. multi-jumps, terminal =
   no generated turn: no pieces loses, pieces but no move = stalemate); consumers `play_hop` is the one rules path
   for humans and the bot; `_BOT_POOL` (2 threads); `_bot_tasks` one per session, cancelled on game end, matchmaker
   close (`nexin._on_close`) and rematch; bot multi-jump hops are broadcast 0.35 s apart. Mac: the search always
   ends at the 250 ms deadline mid-game (depth 6-8, ~15k nodes), so the Mac p95 test bound is 300 ms (CTO: 2x of
   150 ms, no flakes); node cap and deadline+50 ms are asserted strictly. `infra/k8s/tests/test_k8s.sh` checks the
   1000m CPU limit.
3. **game-dev, game-frontend + matchmaker-frontend: lobby screen.** New `src/game/lobby.ts` (pure model + start
   button logic, ported from arcade `lobby.ts` sides mode) and a plain-DOM lobby view, re-rendered only on state
   messages (F1): Black and Red columns, chips (crown for host, "(you)"), "open seat (a bot if you start)", "Sit
   here", host's Start with countdown (display only, F2: sends just `{"type":"start"}`) and "Start with 1 bot?"
   confirm, non-hosts see "Waiting for the host to start". Board not mounted during the lobby; countdown timer
   cleared on unmount; "Waiting for an opponent" removed. `protocol.ts` types updated. Tests: `lobby.test.ts`
   (host/non-host, grace label, confirm flow, pointer-only click), `protocol.test.ts`, render tests: no board in
   lobby, no timer left after unmount. Deploy: none.
   **Done (2026-12-13):** `src/game/lobby.ts` (lobbyModel, startButton, startClick pointer-only, screenFor, `countdown`
   helper that leaves no timer after stop) and `src/pages/CheckersLobby.tsx` (plain DOM, Black/Red columns, crown and
   "(you)" chips, "Open (a bot if you start)" for the host, "Open" for others, Sit here, Start with countdown and
   "Start with 1 bot?" confirm + "Wait for a player", Invite). The confirm resets when a seat fills or frees.
   `Checkers.tsx` mounts the board only once phase is not lobby; `statusText` has no waiting state; `canMove` needs
   phase playing. Tests: `lobby.test.ts`, `protocol.test.ts`, `CheckersLobby.test.tsx` (server-rendered markup).
4. **game-dev (deployer), deploy + measure:** move the Checkers `next` item to `new` under the deploy date in
   `matchmaker-frontend/src/updates/updatesData.ts`; `scripts/deploy.sh game-backend game-frontend
   matchmaker-frontend` (backend.yaml CPU limit ships with game-backend). Then B2: time `choose_move` on the pod
   (`kubectl exec`, 20 mid-game positions, p95 ≤ 400 ms) and R1: 2 bot games running, `kubectl top` (peak memory
   x1.5 < 512Mi, no bot reply > 2 s); write both numbers under "Measurements" below.

What's next entry (added now): Checkers `next`: "Play a bot or wait for a friend".

### Done means (verifier, live site)

- Browser A creates a Checkers session: sees the lobby (A on Black with a crown, Red open), not the board. Start is
  greyed for ~3 s, then the first click asks "Start with 1 bot?", the second starts; the board shows A vs Bot, the bot
  answers each move within ~2 s, including multi-jumps, and a game can be finished ("A won" / "Bot won").
- Browser A creates again, B joins: both see the lobby, B on Red, B has no Start button; nothing starts until A
  clicks Start; then both boards show A (black) vs B (red) with no waiting state; a 3rd player gets "session is full".
- A watcher sees the lobby, then the board. Rematch works in both game types.
- An empty lobby left for under 2 min can be rejoined with a new ticket from the launcher.
- The launcher's What's new shows the Checkers entry under the deploy date.

### Measurements (2026-12-13, live pod, tag f75953a5b293)

- Bot move on the pod, p95 over 20 mid-game positions (plies 8-60 of seeded self-play): 250 ms (p50 250, max 250;
  the 250 ms search deadline binds), limit 400 ms: PASS.
- `kubectl top` while two bot-vs-bot self-play loops ran in the pod for 75 s (heavier than 2 human-vs-bot games):
  CPU peak 1000m (the 1000m limit; throttled), memory peak 87Mi, x1.5 = 131Mi < 512Mi: PASS. Slowest bot move
  under that saturation 300 ms (< 2 s).

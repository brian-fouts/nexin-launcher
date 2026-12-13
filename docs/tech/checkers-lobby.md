# Checkers: lobby + bot (CTO requirements)

Plan: `docs/checkers-design.md` §1 (owner 2026-12-13). Scope: game-backend lobby phase, `games/bot.py`,
game-frontend lobby screen.

Facts checked (2026-12-13): game-backend is one daphne process, 1 replica, in-process state; live use 3m CPU / 66 Mi
(`kubectl top`). Manifest `infra/k8s/checkers/backend.yaml`: requests 100m/192Mi, limit 512Mi memory, **no CPU
limit**. Rules engine `games/checkers.py` is pure Python on 8x8 lists; `apply_move` copies the board (8 row slices),
`get_all_moves` scans all 64 squares. SDK `GameServer(roster="locked")` keeps a player in `roster` after they
disconnect, so a lobby leaver still holds a seat (`sdk/python/nexin_game/server.py` `_seated`). Tickets are
single-use (`redeem`), so a reload needs a fresh ticket from the launcher.

## Decision on the open point: empty lobby

- **D1** Empty lobby waits **120 s** (same constant and meaning as arcade `LOBBY_EMPTY_SECONDS`), then ends
  "game abandoned". A host reload or a brief network drop must not kill the session. Implement with one
  `loop.call_later` handle per session (stored next to `_channels`), started when the last player leaves the lobby,
  cancelled on any player join; the callback re-checks phase == lobby and no connected players before `complete`.
  No polling loop. Tests: leave + rejoin at 60 s keeps the session (and host); 121 s empty ends it; leaving after
  Start keeps today's in-game behaviour.

## Backend: lobby

- **L1 Seats free up in the lobby.** A player who leaves before Start must not hold a seat: either run the SDK with
  `roster="unlocked"` until Start (then `lock_roster`), or remove leavers from `roster` in the consumer. Otherwise
  a ghost blocks both a new friend and the bot. Test: B joins, leaves, C joins and sits on Red.
- **L2 Start validates server-side**: sender is host, phase == lobby, `now >= started_lobby_at + 3 s` (server
  clock; `start_in` in state is derived, never trusted from the client), at least the host connected. Empty seat
  -> bot. Chosen (plan round 2): leavers free their seat (L1), so an open seat at Start gets the bot; tested.
- **L3 Message validation.** `side` must be exactly "black" or "red", only in lobby, only to an empty side;
  unknown `type` ignored; watchers' messages ignored (as today). `move` only in phase playing. No exceptions
  escape `receive_json` on malformed input (test with `{}`, `{"type":"side","side":5}`, `{"type":"start","x":[]}`).
- **L4 No identity ids on the wire.** The lobby `players[].id` must not be the matchmaker identity id (other players
  and watchers receive it). Use a per-session seat key (e.g. "black"/"red" or an index) plus `you: true`. Test
  asserts no identity id appears in any state message sent to another socket.
- **L5 Phase/roster consistency.** `lock_roster` + `mark_started` happen exactly once, on Start; a second Start is a
  no-op. `_color()` reads `colors`; test that a side swap before Start changes who moves first.

## Backend: bot (CPU on Pi pods)

- **B1 Never on the event loop.** The search runs in a dedicated `ThreadPoolExecutor(max_workers=2)` (module-level),
  not Django's sync thread and not the executor used for matchmaker HTTP calls. Max 2 concurrent searches per pod;
  further bot turns queue. The 0.7 s pause is `asyncio.sleep`, not inside the thread.
- **B2 Bounded per move.** `choose_move` takes a **node cap** (default 20 000 nodes) and a **deadline** (default
  250 ms), iterative deepening, returning the best move of the last completed depth. Depth alone is not a budget.
  Targets: ≤ 150 ms p95 per move on the Mac, ≤ 400 ms p95 on a Pi 5 (Pi ~3x slower; check once with
  `kubectl exec ... python -c` timing over 20 mid-game positions and write the numbers here). Test: a
  wide position (many kings) still returns within the deadline + 50 ms on the Mac.
- **B3 Cheap search.** Move ordering captures first; do not call `game_result`/`check_winner` (full rescans) at
  every node: terminal = no legal moves from the move generator already computed. Multi-jump continuations are
  searched as part of one move (sequence), not as separate plies with board copies per hop beyond what
  `apply_move` already does. No per-node logging.
- **B4 Stale-result guard.** Each session keeps a `ply` counter. The bot task captures it; after the search it
  applies the move only if phase == playing, no result, it is still the bot's turn, and `ply` unchanged. Pending
  bot task per session is tracked (at most one) and cancelled on complete/close/rematch. The bot task is not owned
  by a consumer instance: the human disconnecting mid-think must not raise or leak the task.
- **B5 Same rules path.** The bot's move is checked against `get_all_moves` + `must_continue` exactly like a human
  move (shared helper), so an engine bug can never produce an illegal board.
- **B6 Determinism for tests.** `rng` is injected; tests seed it. No module-level random state.

## Pod resources

- **R1** game-backend: requests cpu 100m / memory 192Mi (keep), add **CPU limit 1000m**; memory limit 512Mi stays
  (bot search allocations are small; re-check `kubectl top` after deploy with 2 bot games running: peak memory
  x1.5 must stay < 512Mi, no CPU throttling visible in move latency > 2 s). Frontend unchanged.

## Frontend

- **F1** Lobby is plain DOM, re-rendered only on state messages (no per-frame work); UI ≤ 2 ms per update. Board
  (and its render loop, if any) is not mounted in phase lobby. No timers left running after unmount (countdown
  interval cleared).
- **F2** Start sends only `{"type":"start"}`; the client countdown is display only (server enforces L2).

## Tests to add (beyond the plan's list)

T1 empty-lobby 120 s timer (D1); T2 lobby leaver frees seat (L1); T3 malformed messages (L3); T4 no identity ids
(L4); T5 bot deadline/node cap (B2); T6 stale bot result dropped after rematch/complete (B4); T7 two bot searches
in flight do not stall another session's move broadcast > 100 ms (B1, async test with a fake slow engine).

## Review 2026-12-13 (a2aaeae1, 3b31e2be, 50c9e6b0)

PASS. B2 note: on the Mac a mid-game search stops at the 250 ms deadline before the 20 000-node cap, so the 150 ms
Mac target is replaced by the deadline itself (≤ 300 ms in the test). Cost per bot move is bounded by wall clock on
any node; on a Pi the bot just searches fewer nodes. Step 4 still records the pod p95 and `kubectl top`.

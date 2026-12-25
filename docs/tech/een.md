# Een: technical requirements (CTO)

Plan: `docs/een-design.md` "Plan v1" (81d30ac5). Scope: `arcade-backend/arcade/games/een.py`, catalog entry,
`arcade-frontend/src/games/een.ts` + `eenLogic.ts`, card atlas, `infra/k8s/apply.sh` (EEN:Een).

Facts checked (2026-12-19): arcade-backend runs as per-release pods (requests 250m/128Mi, limit 384Mi memory, no CPU
limit); live use 5-6m CPU, 69-90 Mi. Room forwards `input` only from seated players in phase playing
(`room.py command`), sends `game.view(pid)` to each socket (watchers get `view(None)`), filters `fx` by `"to"` and
`fx_visible`/`fx_strip`. Een is a turn-based card game: no new pod, no manifest change.

## Pod resources

- **R1** No change to `infra/k8s/arcade/*.yaml`. Een adds < 1 Mi per room and < 1% CPU; verify once after deploy
  with `kubectl top pods -n arcade` during a 4-seat game (each pod stays < 150 Mi, well under the 384Mi limit).
  **Verified 2026-12-19 (PASS):** live 4-seat game (1 player + 3 bots) on release c64460c38e30; three samples over
  30 s: Een's pod 68-69 Mi / 7-12m CPU; the other live releases 63-80 Mi; arcade-frontend 7-8 Mi. All < 150 Mi.
- **R2** `een.py` `step()` ≤ 0.3 ms on the Mac (≤ 1 ms on a Pi 5) with 4 seats incl. bot turns; `TICK` ≤ 10,
  `SEND_EVERY` so views go out at ≤ 10 Hz. Serialized view ≤ 2 KB at a 25-card hand. Test: time 1 000 steps of a
  seeded 4-bot game, assert mean < 0.3 ms; assert `len(json.dumps(view))` < 2048.

## Hidden information (must never leak)

- **H1** `view(pid)` holds only that player's hand. Opponents: seat, name, card count, Een!-called flag. Watchers
  (`view(None)`) and the results panel: counts only (revealing hands after `result` is set is allowed).
- **H2** The draw pile (contents and order), the RNG state and the seed are never in any view, `static`, fx or log.
- **H3** Draw events: the drawn card's face goes only in an fx with `"to": pid`; everyone else gets `{who, n}`.
  Same for the penalty draws (stack, Catch). Played cards are public (they hit the discard).
- **H4** Card ids are opaque face codes (e.g. `"r7"`, `"bD2"`, `"w"`), never deck positions or counters that
  reveal draw order.
- **H5** Test (`test_een.py`): play a seeded 4-seat game to the end; for every send to seat B and to a watcher,
  assert none of A's hand codes (that aren't public on the discard) appear in `view`/`fx`/`static`, and no key
  named `deck`/`draw_pile`/`hands` exists.

## Server authority and input validation

- **S1** Every rule runs on the server: legal play (card is in the sender's hand, matches colour/symbol or is Wild,
  or is a Draw Two while a stack is pending), whose turn it is, colour pick (one of the 4 names, only while that
  player is picking), Een! (only in the window the plan defines), Catch (only while a target's uncalled window is
  open; first valid Catch wins, later ones are no-ops). Anything else is ignored silently.
- **S2** `command()` never raises: test `{}`, `{"type":"input"}`, `{"play": 5}`, `{"play":"zz"}`, `{"color":[]}`,
  a play out of turn, a play of a card not held, a second Catch, a huge string (ignored, no echo).
- **S3** Timers use the server clock (`self.t`); the view sends remaining seconds (rounded to 0.1 s), never a
  client-set deadline. Timeout and disconnect pass the turn by a fixed clock rule (`_time_up`): never the bot function (owner's hard rule
  2026-12-25: a bot never decides for a person).
- **S4** Rematch builds a fresh game: new shuffle from `random.Random()` (OS entropy), new card state; tests inject
  a seeded rng.
- **S5** App credentials only through `apply.sh` / `ensure_game_app` (secret stays out of git). No share/invite UI.

## Bots

- **B1** One pure function `bot_decide(view, rng) -> action | None` taking only `self.view(bot_id)`; it never reads
  the game object. Test: patch the game so any attribute read from inside `bot_decide` fails, or pass a deep copy and
  assert the decision is unchanged when other hands/draw pile are shuffled.
- **B2** Incremental: a bot computes its view and decides only when an action is due (its turn after think time,
  a colour pick, an Een!/Catch reaction timer), not every tick. Decision O(hand), ≤ 0.1 ms; no search, no simulation.
- **B3** Think and reaction times are timestamps on `self.t` checked in `step()` (no sleeps, no tasks). A stale
  decision (turn already passed, card no longer held) is dropped, not applied.

## Browser frame budget (30 FPS, 33 ms; mid-range laptop, CPU 4x throttle)

- **F1** Split: game logic ≤ 1 ms, card tweens ≤ 2 ms, effects ≤ 1 ms, render submit ≤ 4 ms, UI/DOM ≤ 2 ms.
  Steady frame (no tween) ≤ 8 ms total at 4x throttle.
- **F2** Draw calls ≤ 30 and triangles ≤ 5 000 on the heaviest scene (25-card hand, 3 opponents x 25 backs, discard,
  pile): all cards share one atlas material (InstancedMesh or merged quads); opponent fans may be one instanced mesh.
- **F3** Texture memory ≤ 32 MB GPU total (RGBA + mipmaps): card atlases ≤ 2048 px a side, table texture
  ≤ 1024 x 1024. Download for all Een art ≤ 2 MB. Note: 54 frames do not fit a 1024² atlas at a readable size
  (8 x 5 frames of 128 x 204 = 40); the brief must pick 2048 x 1024 or two atlases.
- **F4** No per-frame allocations: hand layout, highlight and DOM text are recomputed only when the view changes;
  tweens reuse vectors. No GC spike > 5 ms in a 10 s recording.
- **F5** Render on demand: when nothing tweens and no timer text changes, skip `renderer.render` (or cap at
  the timer's 10 Hz); a card game must not spin the GPU at 60 FPS idle.
- **F6** Step 5 writes the measured numbers here: `renderer.info` (calls, triangles, textures) and a 10 s
  Performance capture at 4x throttle, heaviest scene. ≤ 1 minute of measurement.

## Done checks (verifier)

- **V1** In two browsers, one WS frame captured from player B's socket shows no card code of A's hand (H1-H3).
- **V2** No console errors; HUD size fixed; frame numbers in F6 within F1-F3.

## Protocol (step 4, `arcade-backend/arcade/games/een.py`)

- Card codes = atlas keys (docs/art/een.md): `<c><n>`, `<c>S`, `<c>R`, `<c>D2` with c in g a j m, `w`; the discard
  shows a played Wild as `w_<c>` once its colour is picked (plain `w` while its player picks).
- Input (`{"type":"input", ...}`): `{"play": code}`, `{"draw": true}` (a second press after drawing a fitting card
  keeps it and passes), `{"color": "j"}` (or the name, e.g. `"jade"`), `{"een": true}`, `{"catch": true | pid}`.
- View: `turn, left` (s, 0.1), `dir, color, stack, pick, top, hist` (last 6 discards), `pile` (count), `seats`
  [{id, n, c, een, bot}], `win` [{who, left}] (open catch windows), `over, winner`; own seat only: `me` {id, hand,
  called, drawn, pick, can (playable codes), een_ok, catch_ok, msg (HUD status line, 5 s)}. Static: colour names,
  catch/pick seconds. `summary()` (room, at the end): winner + the rest with cols left / stack / catch draws.
- fx: `deal, turn, play{who,card}, drew{who,n,why}` (public), `got{to,cards}` (private), `een, caught{who,by,n},
  color, skip, reverse, shuffle, win`, `msg{to,text}` ("Time's up: played for you", "Pick a colour", the caught
  teaching line).
- Measured (Mac, step 4): mean `step()` ~0.002 ms with 4 bots; view ~0.65 KB (25-card hand < 2 KB, tested).
- A start with one seat (0 bots chosen) gets one bot: Een needs 2 seats.

## Step 5 built (game-dev, 2026-12-19): table client

- Files: `arcade-frontend/src/games/een.ts` (client), `eenLogic.ts` (pure: layout, hit test, keys, HUD text, tweens,
  render gate), `eenTable.ts` (three.js: one InstancedMesh of cards on the atlas material, one instanced shadow mesh,
  tiled oak table, vignette, a placard mesh per opponent, painted as the gallery's),
  `eenHud.ts` (shared HUD: goal plaque = whose turn + clock, counters = direction / colour emblem / stack; bottom panel
  status line + a fixed 4 x 2 tile grid: Draw (Space), Een! (E), Catch (C), colour tiles 1-4 only while picking).
- F4/F5: layout, faces and DOM text recompute only when `viewKey` changes (the clocks and the status line are not in
  it); tweens reuse one pose object per card; a frame renders only while a card moves or after a change (RenderGate);
  the 10 Hz clock is HUD text only (one goal write a second), never a render. The WebGL frame is copied onto the page
  canvas (as Capture the Flag) only when it rendered.
- Bench: `/een?bench` (eenBenchPage.ts + eenBench.ts: the F2 scene, 25-card hands for all four seats, a looping script
  of deal, draw, plays, a stack of 4, a Wild + colour, a Catch; `&step=N` holds a step). Measure:
  `node arcade-frontend/scripts/een-bench.mjs --url http://localhost:<port>/een?bench --out <dir>` (muted headless
  Chrome under scripts/harness.sh, ~40 s: trace, screenshots, screencast frames, a WebM of the table canvas).
- **F6 measured (2026-12-19, local production build, headless Chrome 1280 x 800 at dpr 2, heaviest scene: four
  25-card hands, pile, discard; 10 s trace at 4x CPU throttle after a 6 s warm-up):** `renderer.info` calls 7,
  triangles 434 (four pile backs; 422 without), textures 6 (F2 ok). FireAnimationFrame p50 0.05 ms, p95 0.7-1.4 ms, max ~18 ms (a step that
  re-lays 100 cards); WebGL render p95 1.4-1.9 ms; 115 renders, ~530 skipped frames in 10 s of non-stop scripted play
  (F1 ok). Held step: 0 renders in 2 s (F5 ok), heap +32 KB in 2 s (the HUD clock text; frames allocate nothing
  else). No console errors or warnings; the `/een?cards` table view draws its 38 cards (V2 ok).
  **F4 open:** scavenges are 1.5-1.9 ms, but each 10 s of non-stop play (a move every 1.5 s) ends one incremental
  major GC whose finalize pause is 4-11 ms at 4x across 8 runs, worse while other Docker jobs load the Mac (1-3 ms unthrottled): it marks the whole ~5.5 MB heap (three.js,
  DOM), not new garbage (it frees ~0.2 MB). Fewer allocations only space these out; for the CTO to accept or
  tighten (real games move every few seconds, not every 1.5 s).
- Shader: every `#include` in `CARD_FRAG` starts its own line (a mid-line directive fails to compile and no card
  draws; test in `eenTable.test.ts`, console check in the bench).
- Phones (portrait, or too narrow for side fans beside the piles): the others sit in rows of backs at the top, each
  with its placard at the right edge, and the piles move below the rows (as the gallery's phone layout); your hand
  tightens to fit the width down to the index strips. Tested at 360 x 480 to 1920 x 880 with four 25-card hands:
  every card on screen, hand / piles / opponents never overlap, placards clear of every card (`eenLogic.test.ts`).
- The table's WebGLRenderer has no `preserveDrawingBuffer` (CTO, F5): each rendered frame is copied onto the page
  canvas in the same task, and the page canvas keeps the last frame while nothing renders (test in `eenTable.test.ts`).
- Art review round 1 fixes (2026-12-19): a card in flight takes the last instance slots (`drawOrder`), so it draws
  over every resting card (instances draw in slot order; the z lift alone did nothing). Dimmed hand cards multiply
  by `linearDim(0.6)` = 0.6^2.2 in linear light, 60% on screen after the sRGB encode (79% before). The top-bar
  direction, colour and stack readouts have fixed widths (hud.css `.hud-res-een-*`), so the stack never shifts.
  The bench also records the opening deal (`deal-*.jpg`) and a 390 x 844 phone run (`phone-*.jpg`, `phone.png`).
- Phone HUD (round 1, 360-390 px): the readouts vanished because the top bar's fixed boxes (clock plaque 190, message
  line ≥ 200, FPS 136) left the readout box 0 px (the fixed widths only made it certain). Below 560 px Een's top bar
  shows the clock without its label, the three readouts as fixed icon slots (30 / 38 / 46 px), no FPS box, and the
  message line takes the rest. The bottom grid (`TileGrid.narrow`, opt-in, shared CommandBar) shrinks its tiles below
  560 px so all 8 fit beside a status column of ≥ 130 px (45 px tiles at 360, 53 at 390); the bar's height is
  unchanged. Tests in `eenHud.test.ts`; the bench measures both widths in the browser (`--phone-hud`, V2 check).

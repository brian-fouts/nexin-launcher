# Een: design answers (owner)

A colour-and-number matching card game (shedding game): skip, reverse, draw two, wild.
Asked for by Zero. Not branded as UNO: own name, own card art.

## Owner answers

1. **Name and look** (2026-12-19): called **Een** (Dutch for "one"). Cards carry the Nexin logo
   and match the Nexin art style.

2. **Players** (2026-12-19): 2–4 per game; bots fill empty seats (a solo player can play against bots).
   Bots see only their own hand and the table, like a human player.

3. **House rules** (2026-12-19): **stacking** (answer a draw-two with a draw-two; the next player
   draws the total) and the **"Een!" call** (a player down to one card must press "Een!", or draws
   two if caught). Not used: draw-until-you-can-play (draw one), jump-in.

4. **Game end** (2026-12-19): one round; the first player to empty their hand wins. No points.

Played through launcher rooms like the other arcade games (no share/invite inside the game).

## Plan v1 (planned 2026-12-19)

**Goal:** a play-testable Een on arcade.loki-console.com/een, listed in the launcher, for 2-4 players with bots in
empty seats, using styled Nexin card art from the first playable. Lean: it is a turn-based card game on the existing
arcade service (no new pod, host, DNS or CloudFront change: `arcade.loki-console.com` already serves every arcade game).

### Rules (owner answers above + defaults; owner can override any default)

- **Deck (default, the owner's card list):** four colours, each 0 x1, 1-9 x2, Skip x2, Reverse x2, Draw Two x2; plus
  4 Wilds = 104 cards. No Wild Draw Four (not in the owner's list). Colours are Nexin's own (art-director names them,
  e.g. ruby, amber, emerald, sapphire), never UNO's look (no tilted white oval, no UNO logo/typography).
- Deal 7 each. Flip until the first card is a number card. Dealer seat random; play starts left of it, clockwise.
- On your turn: play a card matching the top card's colour or number/symbol, or a Wild (pick a colour); or **draw
  one**. A drawn card that fits may be played right away; otherwise the turn passes. No draw-until-playable, no jump-in.
- Skip: next player loses their turn. Reverse: direction flips (with 2 players it acts as Skip). Draw Two: see stacking.
- **Stacking (owner):** a pending Draw Two may be answered only with a Draw Two (any colour; not a Wild, Skip or
  Reverse); the stack grows by 2. The first player who can't or won't answer draws the whole stack and loses their turn.
- **"Een!" call (owner):** the Een! tile is live while you hold 2 cards on your turn and while you hold 1 uncalled
  card. If you drop to 1 card without calling, a **catch window of 3 s** opens (server clock, independent of the next
  player's moves). Inside it, the first press wins: your own Een! closes it safely; another player's **Catch** makes you
  draw 2. Card counts are public, so catching needs no hidden information.
- Edge rules (for tests and bots): you may finish on an action card or a Wild; a winning Draw Two ends the game and
  nobody draws; pressing Een! at the wrong time costs nothing (ignored); calling Een! and then drawing keeps the call.
- Een! teaching (kid-friendly): the Een! HUD tile looks active while you hold 2 cards (tile state only, nothing on the
  table); when you are caught, the HUD status line says "Press Een! (E) before you play your second-to-last card."
- Draw pile empty: shuffle the discards (all but the top card) into a new draw pile.
- **End (owner):** one round; first empty hand wins; results panel with, per player, the hand size left plus cards
  drawn from stacks and from catches; Rematch through the SDK.
- **Turn timer (default, owner can override):** 60 s per turn when only one human is seated (solo vs bots), 25 s with
  two or more humans; 10 s for the colour pick. **Out of time or away (owner's hard rule 2026-12-25: a bot never
  decides for a person; was: the bot logic played the turn):** the clock rule passes the turn and chooses nothing. You
  draw what you must (1, or the whole pending stack; nothing more if you had drawn already) and the turn passes; no card
  is played, no "Een!" is called, nobody is caught for you. An unpicked Wild keeps the colour that was in play before it.
  The HUD status line says what happened: "Time's up: you drew a card", "Time's up: the colour stays amber". A
  disconnected player's turn passes after 5 s (`AWAY_SECONDS`; a page reload fits inside) instead of the whole turn; it
  is theirs again the moment they are back. If nobody plays a card for 5 minutes (`NO_PLAY_SECONDS`) the match ends:
  "Nobody won: no card was played for 5 minutes", said once on the results screen, above one table of everybody.
- **Seats:** launcher lobby `_list(4, "Players")` with a bots count (default 3); Start needs 2+ seats filled (humans +
  bots). Roster locked: late arrivals watch (up to 10 watchers). No share/invite in the game.
- **Bots (fair perception, owner):** a bot decides from exactly the per-player view a human gets (own hand, top card,
  current colour, direction, pending stack, public card counts, the discard history). Think time 0.8-1.6 s; plays a
  matching colour before a matching symbol, saves Wilds, answers a stack when it can, picks its most-held colour;
  calls Een! 90% of the time. Catching is kid-friendly: each bot tries a catch only by chance and reacts after
  1.5-2.5 s, so a player who forgot can still call Een! right after playing.

### Numbers (formulas, fixed in step 4; step 8 only confirms them)

- Round length 1.5-5 min with 4 seats, at least 1 min with 2-3 (was 2-6 min; game-designer step 8, 2026-12-20): bots
  now think 1.2-2.0 s so a kid can follow three quick bot plays, and short rounds are fine for a kid's game. About 0.67
  cards shed per turn from a 7-card hand, so about 10.4 turns each; a human turn ~4 s, a bot turn ~1.84 s (mean think
  x 1.15): 1 human + 3 bots is about 1.7 min, 4 humans about 2.8 min.
- Bot Een! call rate 90%.
- Catch rate for a missed call 40-60%, whoever sits next: with n other bots each trying with chance p and reacting
  inside the 3 s window, P(caught) = 1 - (1 - p)^n; p is set per bot count (about 0.5 with 1 bot, 0.29 with 2,
  0.21 with 3) so P(caught) stays near 50% (formula test).
- A simple-strategy human vs 3 bots wins >= 25%: bots use the same simple strategy with no extra information, so by
  symmetry each seat wins ~25%; the human's own Een! (taught, rarely missed) only adds to that.

### Screen (HUD rules: fixed HUD, play area stays clear)

- Rendering: three.js orthographic top-down table (as Capture the Flag and Fang), all cards as instanced quads on
  one atlas material, rendered on demand (tech F2, F5).
- Play view: a top-down card table filling the screen (no letterbox; the table texture tiles, never stretches, with
  a vignette, on 16:9, ultrawide and phone); draw pile and discard in the centre; opponents around it as fanned card
  backs, each with a name + card-count placard drawn on the table beside the fan (never floating DOM boxes over the
  table); your hand fanned along the bottom. Fitting cards are raised, others dimmed: no glow, outline or ring.
  A played Wild shows on the discard in its chosen colour. Click a card to play it.
- HUD top bar: whose turn + timer, direction, current colour, pending stack (+N).
- HUD bottom panel: status line (last action, "Rusty caught you: +2", "Pick a colour") and tiles Draw (Space),
  Een! (E), Catch (C), and the four colour tiles (1-4) that appear only while picking a Wild's colour. No key on WASD
  other than E/C. Only the final results panel may cover the table.
- Sounds: real recordings only, no musical cues (no music-box `turn` note; art README 2026-12-19). From the Hold'em
  set: `shuffle`, `deal1`/`deal2` (deal and draw), `flip` (play), your turn = a recorded card/chip tap (`check`, Kenney
  card-place, or `chat`); Een! and Catch = a real recorded human voice call (CC0 or Epidemic Sound), picked in the
  brief. Every file copied into `arcade-frontend/public/sfx/` gets its own named CREDITS.txt line and an entry in
  `matchmaker-frontend/src/pages/sounds.json`. No synthesized sounds.

### Steps

Technical requirements: [docs/tech/een.md](tech/een.md) (CTO, 748fae14); IDs below refer to it.

1. **Brief** (art-director). Write `docs/art/een.md`: card front/back in the Nexin style (dark stone/iron/aged brass,
   bone text, system serif numerals), Nexin logo (`holdem-frontend/public/nexin-logo.png`) on every back and on the
   Wild face, the four colours each with its own emblem shape (colour-blind readable, not flat primaries),
   Skip/Reverse/Draw Two/Wild symbols (CC0 or CC-BY with credit), baked text in Cinzel (OFL, approved in the art
   README), a tiling table surface (CC0, repeat <= 1024 x 1024, vignette), the sounds above (your-turn tap, Een!/Catch
   voice), the 256 x 256 launcher picture (game-listing.md), and explicit "not UNO" checks (no tilted white oval, no
   italic red logo, no UNO red/yellow/green/blue). **Atlas (tech F3, decided):** one
   `arcade-frontend/public/sprites/een/cards.json` + one 2048 x 1024 image, 58 frames of 136 x 204 px (15 x 5 grid:
   52 coloured faces + Wild + 4 "Wild as <colour>" + back); all Een art <= 2 MB download, <= 32 MB GPU memory incl.
   mipmaps. Deploy: none.
2. **Card atlas, table and sounds** (artist). Source + bake tool in `arcade-frontend/tools/een-cards/` (reproducible),
   atlas and texture under `arcade-frontend/public/`, sounds copied into `public/sfx/` with CREDITS.txt, credits in
   `matchmaker-frontend/src/pages/creditsData.ts`, sounds in `matchmaker-frontend/src/pages/sounds.json`, the 256 x 256
   launcher picture. Card gallery at `arcade.loki-console.com/een?cards` shows the cards on the table texture at
   in-game size and zoom (a hand, the discard with a coloured Wild, an opponent fan), not only a flat sheet.
   Tests: atlas has all 58 keys, every frame inside the 2048 x 1024 image, file sizes sum <= 2 MB (F3), every new
   sfx file has its own CREDITS.txt line and a sounds.json entry, credits list every new file, launcher picture is
   256 x 256. Deploy: `arcade-frontend matchmaker-frontend` (art rule: deploy after every art step).
3. **Art review** (art-director) on the live card gallery; fixes loop back to the artist. Deploy after each fix.
4. **Rules engine and bots** (game-dev). `arcade-backend/arcade/games/een.py`, catalog entry
   `GameSpec("een", "Een", "een", (1, 4), [_bots(3, 3)], lobby=_list(4))`, `"EEN:Een"` in `ARCADE_GAMES` in
   `infra/k8s/apply.sh` (S5). Requirements and tests in `arcade/tests/test_een.py`:
   - Rules: deck = 104; every play rule; reverse = skip with 2; stack 2+2+2 then draw 6; only a Draw Two answers a
     stack; finishing on an action card or Wild; a winning Draw Two ends the game with no draw; the 3 s catch window
     (own Een! closes it, first Catch wins, closes on time regardless of the next player); wrong-time Een! costs
     nothing; Een! then draw keeps the call; reshuffle keeps the top card; timer 60 s solo / 25 s with 2+ humans and
     the "Time's up" status; caught message text; results carry stack and catch draws; a seeded bot-only game ends
     with one winner.
   - **Numbers (formula tests, no simulation):** round-length estimate in 1.5-5 min at 4 seats (at least 1 min with 2-3) from the constants; call rate 0.9;
     P(caught) in 0.40-0.60 for 1-3 other bots; the strategy function runs for bots only.
   - **Hidden info (H1-H5):** card ids are face codes (`r7`, `bD2`, `w`), never deck positions; drawn faces only in
     fx with `"to": pid`, others get `{who, n}` (also stack and Catch penalties); a seeded 4-seat game played to the
     end asserts no send to seat B or a watcher (view, fx, static) holds A's non-public card codes and no key
     `deck`/`draw_pile`/`hands`/seed exists anywhere.
   - **Input validation (S1, S2):** server checks turn, card held, legality, colour pick, Een!/Catch windows (first
     Catch wins); `command()` never raises on `{}`, `{"type":"input"}`, `{"play": 5}`, `{"play":"zz"}`,
     `{"color":[]}`, out-of-turn play, card not held, a second Catch, a huge string.
   - **Timers (S3):** turn and colour-pick deadlines on `self.t`; the view sends remaining seconds (0.1 s); timeout
     and disconnect pass the turn by the clock rule (`_time_up`), never through the bot function (owner 2026-12-25).
   - **Bots (B1-B3):** one pure `bot_decide(view, rng)` fed only `view(bot_id)`; test: shuffling other hands and the
     draw pile leaves the decision unchanged; decide only when an action is due, think/reaction times are `self.t`
     timestamps, stale decisions dropped; O(hand), no search.
   - **Rematch (S4):** fresh game shuffled from `random.Random()` (OS entropy); tests inject a seeded rng.
   - **Perf (R2):** `TICK` <= 10, views <= 10/s; 1,000 steps of a seeded 4-bot game, mean `step()` < 0.3 ms;
     `len(json.dumps(view))` < 2048 with a 25-card hand.
   Deploy: none yet (batched with step 5).
5. **Table client** (game-dev). `arcade-frontend/src/games/een.ts` + pure `eenLogic.ts`, registered in `main.ts`
   FACTORIES and `info.ts`; three.js orthographic table using the step-2 atlas (no placeholder shapes).
   - **Frame budget (F1-F5):** heaviest scene (25-card hand + 3 opponent fans of 25 + discard + pile) <= 30 draw calls,
     <= 5,000 triangles, one atlas material (InstancedMesh); hand layout, highlight and DOM text recomputed only when
     the view changes, no per-frame allocations; render on demand (no render while idle except the 10 Hz timer).
   - Tests: hand layout fits 1-25 cards without overflow, playable-card highlighting, click/keys send the right input,
     colour tiles only while picking, every message lands in the HUD status element (not over the canvas), HUD size
     unchanged, layout not recomputed for an unchanged view, idle frames skip render.
   - **F6:** record `renderer.info` (calls, triangles, textures) and a 10 s Performance capture at 4x CPU throttle of
     the heaviest scene in `docs/tech/een.md` (<= 1 min of measurement).
   Deploy: none yet (art review first).
6. **Play-screen art review** (art-director) on step 5's local build, before deploy: in motion (deal, draw, play and
   stack tweens; no pops, no cards passing through each other), card readability at real size on a retina screen,
   placards on the table, every message in its HUD slot. Fixes loop back to game-dev. Deploy: none.
7. **Ship** (game-dev). Run `infra/k8s/apply.sh` (Een app credentials via ensure_game_app) and deploy
   `arcade-backend arcade-frontend matchmaker-frontend`, moving the Een and Nexin bullets from `next` to `new`
   (deploy date) in `updatesData.ts`. **After deploy (R1):** `kubectl top pods -n arcade` during a 4-seat game;
   every arcade pod < 150 Mi; note the number in `docs/tech/een.md`. No manifest change.
   **Done 2026-12-19:** Een credentials were already in the cluster (arcade-backend-secret, App "Een" in the
   matchmaker); arcade-backend + arcade-frontend live (c64460c38e30, then 0a6671d16ea2); What's new moved; R1 PASS
   (63-80 Mi). CI fix on the way: verify-art used `shasum`, absent from the CI deploy image, and rolled frontends back.
8. **Bot and pacing check** (game-designer review; level-designer only if a number is off): confirms the step-4
   numbers (round length, call rate, catch rate, win share, timers) from the formulas and the live play-through, no
   simulation. Deploy: `arcade-backend` only if a number changes (expected: none).

### Done means (verifier, live site)

- Launcher lists Een; a solo player starts with 1-3 bots and a full round plays to a winner and results panel.
- Two browsers (two accounts) + bots in one room: each sees only their own hand; turns, Skip, Reverse, Draw Two
  stacking and the Een!/Catch penalty all work (3 s window, teaching message in the HUD status line); the results
  panel lists stack and catch draws; Rematch works.
- **V1:** a WebSocket frame captured on player B's socket contains none of player A's hand card codes.
- Art: the Nexin logo on every back and on the Wild, readable at hand size; the 4 colours distinct by hue and emblem;
  a played Wild shows its picked colour; nothing UNO-like (no tilted white oval, italic red logo, UNO
  red/yellow/green/blue); the table fills the screen; the launcher picture is live; Sounds and Credits pages list
  every new file.
- No message, tip or countdown is drawn over the table; HUD size never changes; no console errors (V2); F6 numbers
  recorded and within F1-F3; R1 pod memory recorded.
- What's new shows Een under the deploy date.

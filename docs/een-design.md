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
- **Stacking (owner):** a pending Draw Two may be answered with any Draw Two; the stack grows by 2. The first player who
  can't or won't answer draws the whole stack and loses their turn.
- **"Een!" call (owner):** an Een! button is live while you hold 2 cards on your turn and while you hold 1 uncalled card.
  If you drop to 1 card without calling, any other player can press **Catch** until the next player plays or draws;
  caught = draw 2. Card counts are public, so catching needs no hidden information.
- Draw pile empty: shuffle the discards (all but the top card) into a new draw pile.
- **End (owner):** one round; first empty hand wins; results panel with finishing hand sizes, Rematch through the SDK.
- **Turn timer (default):** 25 s per human turn, 10 s for the colour pick; on timeout the bot logic plays that turn.
  Disconnected humans are played by the bot logic until they return.
- **Seats:** launcher lobby `_list(4, "Players")` with a bots count (default 3); Start needs 2+ seats filled (humans +
  bots). Roster locked: late arrivals watch (up to 10 watchers). No share/invite in the game.
- **Bots (fair perception, owner):** a bot decides from exactly the per-player view a human gets (own hand, top card,
  current colour, direction, pending stack, public card counts, the discard history). Think time 0.8-1.6 s; plays a
  matching colour before a matching symbol, saves Wilds, answers a stack when it can, picks its most-held colour;
  calls Een! 90% of the time; catches an uncalled Een after a 1-2.5 s reaction.

### Screen (HUD rules: fixed HUD, play area stays clear)

- Play view: a top-down card table filling the screen (no letterbox); draw pile and discard in the centre, opponents
  around it as fanned card backs with a count, your hand fanned along the bottom of the table (fitting cards raised,
  others dimmed). Click a card to play it.
- HUD top bar: whose turn + timer, direction, current colour, pending stack (+N).
- HUD bottom panel: status line (last action, "Rusty caught you: +2", "Pick a colour") and tiles Draw (Space),
  Een! (E), Catch (C), and the four colour tiles (1-4) that appear only while picking a Wild's colour. No key on WASD
  other than E/C. Only the final results panel may cover the table.
- Sounds: real CC0 recordings only, reused from the Hold'em set (shuffle, deal, flip, turn, cheer; already credited:
  Kenney Casino Audio, BigSoundBank); the art-director picks a recorded clip for Een!/Catch. No synthesized sounds.

### Steps

1. **Brief** (art-director). Write `docs/art/een.md`: card front/back in the Nexin style (dark stone/iron/aged brass,
   bone text, system serif numerals), Nexin logo (`holdem-frontend/public/nexin-logo.png`) on every back and on the
   Wild face, the four colours, Skip/Reverse/Draw Two/Wild symbols (CC0 or CC-BY with credit), table surface
   (CC0 texture), card size and atlas layout (`arcade-frontend/public/sprites/een/cards.json` + image, 54 frames:
   52 coloured faces + Wild + back, each atlas <= 1024 x 1024; a 2x set may be a second atlas), the Een!/Catch sound,
   and a launcher picture if the Games page has a slot. Explicit "not UNO" checks. Deploy: none.
2. **Card atlas, table and sounds** (artist). Source + bake tool in `arcade-frontend/tools/een-cards/` (reproducible),
   atlas and texture under `arcade-frontend/public/`, sounds copied into `public/sfx/` with CREDITS.txt, credits in
   `matchmaker-frontend/src/pages/creditsData.ts`. Card gallery at `arcade.loki-console.com/een?cards` for review.
   Tests: atlas has all 54 keys, every frame inside the image, credits list every new file (arcade-frontend vitest).
   Deploy: `arcade-frontend matchmaker-frontend` (art rule: deploy after every art step).
3. **Art review** (art-director) on the live card gallery; fixes loop back to the artist. Deploy after each fix.
4. **Rules engine and bots** (game-dev). `arcade-backend/arcade/games/een.py` (Game: deck, deal, turns, stacking,
   Een!/Catch, reshuffle, timer, win, per-player view; TICK ~10), catalog entry `GameSpec("een", "Een", "een", (1, 4),
   [_bots(3, 3)], lobby=_list(4))`, `"EEN:Een"` in `ARCADE_GAMES` in `infra/k8s/apply.sh`. Bots read only
   `view(bot_id)`. Tests `arcade/tests/test_een.py`: deck = 104; every play rule; reverse = skip with 2; stack 2+2+2
   then draw 6; Een!/Catch window opens and closes; reshuffle keeps top card; timeout plays a turn; a view never
   holds another hand; bot decision takes only the view; seeded bot-only game ends with one winner. Deploy: none yet.
5. **Table client** (game-dev). `arcade-frontend/src/games/een.ts` + pure `eenLogic.ts`, registered in `main.ts`
   FACTORIES and `info.ts`; uses the step-2 atlas (no placeholder shapes). Tests: hand layout fits 1-25 cards with no
   overflow, playable-card highlighting, click/keys send the right input, colour tiles only while picking, every
   message lands in the HUD status element (not over the canvas), HUD size unchanged. Then run `infra/k8s/apply.sh`
   (provisions the Een app credentials via ensure_game_app) and deploy `arcade-backend arcade-frontend matchmaker-frontend`,
   moving the Een and Nexin bullets from `next` to `new` (deploy date) in `updatesData.ts`.
6. **Bot and pacing review** (game-designer brief -> level-designer tweaks the numbers at the top of een.py ->
   game-designer review): think time, timer, Een!/catch odds, from formulas and the step-4 test games only (no long
   simulation). Deploy: `arcade-backend` if numbers change.

### Done means (verifier, live site)

- Launcher lists Een; a solo player starts with 1-3 bots and a full round plays to a winner and results panel.
- Two browsers (two accounts) + bots in one room: each sees only their own hand; turns, Skip, Reverse, Draw Two
  stacking and the Een!/Catch penalty all work; Rematch works.
- Cards show the Nexin logo and the briefed art (no UNO look); Credits page lists the new assets.
- No message, tip or countdown is drawn over the table; HUD size never changes; no console errors.
- What's new shows Een under the deploy date.

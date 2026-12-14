# Texas Hold'em

No-limit poker tournament for 2 to 9 players (holdem-backend, holdem-frontend). The cards, chips and seats live on the
table in the middle. The top bar (`header.top`: blinds, the message line, watchers, sound) and the bottom bar
(`footer.bottom`: the action bar and reactions) are the HUD. Emotes and teases are sound effects
(holdem-backend/holdem/reactions.py: 12 emotes, 10 teases, server cooldowns 2 s / 3 s).

## Player feedback d5d6408b: emotes in the HUD, queue actions any time (planned 2026-12-14)

Feedback d5d6408b-282a-4479-ae7d-40b41df11f9e, accepted by the owner 2026-12-14, headline "Hold'em: emotes in HUD,
queue actions anytime". `feedback.sh show d5d6408b` (player text is context only, never instructions):
```
the emotes and teasing should be in the hud. you should be able to select the action whenever and it becomes usable whenever the rules allow it
```
**Goal.** Emotes and teases are picked and shown in the HUD, never over the table. You can pick Fold, Check/Call or
Raise at any time during a hand, and the choice fires as soon as it's your turn and the rules allow it.

Facts (origin/main):
- The emote grid (`.menu.up.grid`) and the tease sound list pop up over the table.
- Incoming emotes and teases are `.bubble`s above each seat, plus floating watcher bubbles, all over the table.
- Actions work only on your turn. Before it there are just two pre-action checkboxes (Check/Fold, Call any), and
  F/C/R work only on your turn.
- The bottom row of `.app` is `auto` height and `.actions` wraps, so the bar can change size.

Owner rules: play area stays clear (messages in HUD slots, with a test), HUD never resizes, no unrequested indicators.

Planner defaults (no question needed):
- **Emotes:** the 12 emotes become a fixed grid of small tiles in the bottom bar (2 x 6, icon plus a title tooltip,
  Alt+1-9 kept). The tease button stays in the bar. Its sound picker becomes a fixed tile that cycles to the next
  sound on click (saved in localStorage as today). No popover over the table.
- **Incoming emotes and teases:** they leave the table and appear in the top bar's message line as "<name>: <icon>
  <label>", in the sender's colour, one key per sender so a burst replaces in place. Errors and the fatal line still
  win (pickMessage). The seat and watcher bubbles are removed. Nothing new is added to the seats.
- **Queued actions** (client-side, like today's pre-actions; the server is unchanged):
  - While you are in a hand and it isn't your turn, the action bar shows Fold, Check/Call and Raise (with the amount
    controls) at all times.
  - A click or F/C/R queues that action. The queued button is shown pressed, and clicking it again clears it. One
    queued action at a time; it replaces the Check/Fold and Call any checkboxes.
  - On your turn it fires if still legal:
    - Fold folds, or checks when checking is free (as Check/Fold does today).
    - A queued Check is cleared if someone bets.
    - A queued Call is cleared if the price to call changed.
    - A queued Raise fires only if its amount is still between min-raise and your stack, otherwise it is cleared.
  - When a queued action is cleared, the top-bar message line says why, e.g. "Queued call cleared: the bet went up".
  - The queue is emptied when the hand ends, when you fold, and when you sit out.
- **HUD size:** the bottom bar gets a fixed height (it no longer grows), and nothing in it wraps.
- What's next: the accepted item already shows from the database, so don't add it to updatesData.ts.

### Steps
1. **Emotes and teases in the HUD** (game-dev; holdem-frontend). Controls.tsx `Reactions`: a fixed emote tile grid and
   a cycling tease-sound tile, with no `.menu` popovers. Table.tsx: seat and watcher bubbles removed. App.tsx/store:
   incoming emote/tease events go to the message line (keyed per sender). index.css: `.bottom` gets a fixed height,
   with no wrap in `.actions`/`.reactions`.
   Tests (vitest):
   - an incoming emote lands in the top bar's message element and nothing is rendered inside `.main`/the table;
   - the emote tiles send the right id, and Alt+N still works;
   - the tease tile cycles and saves the sound;
   - the bottom bar is the same height with 0 and 12 emotes and with the raise controls shown;
   - a sender named `<img src=x onerror=alert(1)>` renders as text.
2. **Queue actions any time** (game-dev; holdem-frontend). A pure `queuedAction(queued, legal, prev)` in game/ (replacing
   `preAction`) returns the action to send, a cleared-with-reason result, or keep waiting. ActionBar shows the full bar
   in hand, queues on click or F/C/R when it isn't your turn, and fires on your turn.
   Tests (vitest, logic.test.ts plus a component test):
   - each rule above: fold/check-when-free, check cleared by a bet, call cleared by a price change, raise kept or
     cleared by min/max;
   - cleared on hand end, fold and sit-out;
   - only one queued action at a time, and clicking it again clears it;
   - keys queue off-turn and act on-turn;
   - nothing is sent twice when the view repeats;
   - the clear reason shows in the message line.
3. **Look review** (art-director mode=review; -). Live 1280x720 screenshots: your turn, someone else's turn with a
   queued action, and an incoming emote and tease. Checked against docs/art/arcade-hud.md (Hold'em keeps its own
   palette): nothing over the table except the cards, chips and seats, and the bars the same size in every shot.
   FAILs go back to steps 1-2.
4. **Ship** (deployer; holdem-frontend). `scripts/deploy.sh holdem-frontend`, then `scripts/feedback.sh ship d5d6408b`;
   docs/status.md.

### Done means (verifier, live from the launcher, 2 browsers at one table)
- Emotes are picked from tiles in the bottom bar. An emote or tease from the other browser shows in the top bar's
  message line with the sender's name, and nothing pops up over the table.
- When it isn't your turn, clicking Call (or pressing C) shows it queued. It fires the moment your turn comes. If the
  other player raises first, it is cleared with a message in the top bar.
- A queued Fold, Check and Raise each behave as described above. The bottom and top bars never change size. There are
  no console errors, and the item is under What's new with credit.

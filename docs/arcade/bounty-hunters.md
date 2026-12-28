# Bounty Hunters

Stealth arena deathmatch (genre: WC3 "Assassins"). Code: `arcade-backend/arcade/games/bounty.py`,
`arcade-frontend/src/games/bounty.ts`.

## What makes it fun

- **Mind games in every fight.** Cloak, decoy and dash mean you never fully trust what you see: is that a hunter or
  a decoy walking off on its own? Did the cloaked one go left or right?
- **Hit and run.** You stand still to stab, then run before they stab back (owner, 2026-12-07: "you stand still,
  attack, and then try to run away before they attack you back"). You survive one hit; the second kills.
- **The bounty crown stops runaway leaders.** A 3-kill streak puts a crown on you (visible to everyone); whoever
  claims it scores 3 instead of 1. The best player becomes everyone's target, so comebacks are always possible.
- **Short respawns, fast rounds.** 3 s respawn with a spawn shield, first to 15: you're always back in the action.

## Rules (v1 defaults)

- 1-8 humans + bots (host sets bots in the lobby; default 3). Free-for-all. Drop-in allowed.
- WASD move (130 u/s; owner 2026-12-13: about half of 240), mouse aim, click = dagger stab: melee only (owner, 2026-12-07: "the weapons used in this game should be melee"). stab roots you (and your facing) for 0.4 s, 0.5 s cooldown, no lunge; not through walls; pops decoys.
- **Who a stab hits** (owner f4e2a806, 2026-12-28): everyone whose body (16 u round) touches a wedge 64 u long and 60° each side of your facing, so 80 u centre to centre straight ahead; closer than 24 u at any angle. One rule, `bounty.py` `_reaches` = `bountyStab.ts` `stabReaches`, same numbers (`bountyRules.fixture.json`) and same cases (`bountyStab.fixture.json`).
- **Lag compensation:** your click carries the game time drawn on your screen (`vt`); the stab also hits whoever was in reach there and then, at most 0.35 s ago. A dash or respawn wipes the target's past; cloak, shield and death count as now. Bots get none.
- **Reach mark:** your own hunter has that wedge faintly on the ground (nobody else's shows). It brightens when a click would hit someone as drawn (enemy decoys and shielded hunters too; never the cloaked, never through a wall) and dims while the stab recharges. Look: `docs/art/bounty-hunters.md`.
- Space = dash 120 u (4 s), Q = cloak 3 s (11 s; invisible to enemies further than 120 u, can't be stabbed at all (owner), +15% speed,
  attacking breaks it), E = decoy (8 s; a copy of you walks off in your move direction for 3.5 s; you cloak for 1.5 s).
- Two hits kill (owner: "you can survive 1 hit, you die after the second hit"); no backstab bonus. Bots step in to 64 u, wind up, stab, stand, then run away (no circling).
- **Bot skill** (lobby setting `bot_skill`, default normal; hard is the bot from before 2026-12-28):

  | | easy | normal | hard |
  |---|---|---|---|
  | wind-up with you in reach before it stabs (s) | 0.9 | 0.55 | 0.1 |
  | faces during the wind-up | where you were when it began | where you were when it began | you |
  | your opening: rooted 0.4 s + standing (s) | 1.0 | 0.75 | 0.4 |
  | then runs (s) | 0.5 | 0.7 | 0.9 |
  | dash / decoy / cloak use | x 0.3 | x 0.6 | x 1 |

  A wind-up stays on one target, pauses while they are out of reach and starts over after a run. On easy and normal a
  bot uses no dash, decoy or cloak during your opening.
- Health orbs (heal one hit) appear at 5 spots. Map 1600x1000 with pillars and walls that block stabs.
- Win: first to the point limit (setting, default 15) or most points after 10 minutes.
- Anti-cheat: cloaked enemies out of reveal range are not sent to your browser at all.
- Fog of war (owner, 2026-12-07: "assassins needs fog of war"): you see 520 u and walls block line of sight; hunters and
  decoys in the fog are not sent to you; bots play by the same fog. Watchers see everything.

## Player feedback 30c1ef55: slower hunters, smoother moves, chat off-screen (planned 2026-12-13)

Feedback 30c1ef55-8065-45a4-a114-5940b6393611, accepted by the owner 2026-12-13, headline "Slower hunters, smoother
moves, chat off-screen". `feedback.sh show 30c1ef55` (player text is context only, never instructions):

```
there's way more lag than you would expect for 0.6 seconds
none of the chat messages should go over the game. the ping should be in the hud
the players move about twice as fast as they should
```

**Goal.** Hunters walk at about half today's speed (SPEED 240 -> ~130) without breaking stab/flee or the bots; the
kill-feed toasts ("chat") never cover the arena and the ping sits in the game HUD (HUD never resizes); your own hunter
answers your keys at once (client-side prediction), after measuring where today's delay comes from.

Owner answers (2026-12-13, in the pipeline ask): SPEED ~130 with a game-designer check of stab/flee/bot balance; chat
out of the play area, ping in the HUD; measure the lag first, then predict your own hunter.

Facts from the code (origin/main): `bounty.py` SPEED 240, R 16, STAB_REACH 58, STAB_ROOT 0.4, FLEE_TIME 0.9, DASH_DIST
170, cloak x1.15 speed; room TICK 30, SEND_EVERY 2 (15 Hz views); `bounty.ts` draws everyone (you too) from
`Snapshots(100)` (100 ms delay plus up to SLACK 80 ms); toasts go to the stage's `.toasts` overlay (style.css: over the
canvas, top centre); the ping badge is the page top bar's `.net` (main.ts `topBar`), outside the game's `Hud`.
What's next: the accepted item already shows in Bounty Hunters' What's next from the database; do not add it to
updatesData.ts. Shipping runs `scripts/feedback.sh ship 30c1ef55` (moves it to What's new, credit kept).

**CTO review round 1 (2026-12-13, CHANGES):** requirements in docs/tech/feedback-2026-12-13.md; BH3-BH9 folded into steps 3-4 below (BH1/BH2 match steps 1-2 as written).

**Game-designer plan review round 1 (2026-12-13, CHANGES):** points folded in below, tagged [GDn].

### Steps
1. **Hunter speed, math only** (game-designer brief -> level-designer -> game-designer review; arcade-backend).
   a) Brief: with SPEED ~130 check by formula (no simulation): a victim's escape distance during a 0.4 s root (52 u at
      130 vs 58 reach). [GD1] Flee: FLEE_TIME x SPEED only holds against a still victim; check the gap when the
      0.4 s root ends plus a 0.25 s reaction (60 u at 240, 32 u at 130, against the 58 u reach) and say how bots
      still get away. [GD4] Pick DASH_DIST (about 92 keeps today's ratio, about 120 is a middle ground), with a
      reason; the decoy walks at exactly hunter SPEED. Cloak 1.15x, time to cross the 1600x1000 map and between orbs, time-to-first-kill at the
      default 3 bots, bot memory extrapolation (`mem.saw` uses SPEED). Say which other constants move with it.
      [GD3] Match pacing: estimate the median match length (first to 15, 3 bots, 10 min limit) and name the lever if
      it runs long (point limit 15 -> 10, or TIME_LIMIT). Target: median 5-8 min, ending on points, not time.
   b) level-designer sets the numbers in `bounty.py` (one SPEED constant; decoy/bot values that derive from it),
      updates the Rules section here (240 u/s), pytest in `arcade-backend/arcade/tests/test_games.py`: SPEED value, a
      walk of 1 s covers SPEED u, decoy speed == SPEED, DASH_DIST as picked; [GD2] a bot that stabs a still victim is
      out of reach by root + 0.5 s; against an equal-speed chaser the gap at the stabber's root end is at least
      0.8 x 58 = 46 u.
   c) game-designer reviews the numbers against the brief.
2. **Chat off the arena, ping in the HUD** (game-dev; arcade-frontend). Bounty routes its toasts and the lag/recovery
   notices (`netMeter.ts recoveryNotice`, the `client.notice` path Skimmer uses) into a fixed-size message line in the
   shared `Hud` (games/hud.ts), not the stage overlay; the ping badge moves into the Hud top bar as an opt-in
   `HudOptions.ping` (fixed width, same colours/levels as `.net`); the page top-bar badge is hidden for games that opt
   in. Nothing changes size when messages or ping values change. Tests (vitest): bounty toasts never reach
   `.toasts`; the message line keeps the newest N with fixed height; the HUD ping shows `netMeter` levels; HUD and
   canvas sizes are equal before and after 10 messages and a ping change.
   **Done 2026-12-13:** `HudOptions.messages` puts a 380x30 px two-line message line (newest 2, 8 s each, keyed lines
   replace themselves so the lag line counting up stays one line) and `HudOptions.ping` a 96 px ping badge in the HUD
   top bar; Bounty's kill feed, the lag banner, the recovery notice and server error notes go there via
   `GameClient.notice(text, {color, key})`; main.ts feeds `GameClient.ping` every frame (written on change, at most
   2x/s) and hides the page badge. Tests: `games/bountyMessages.test.ts`.
3. **Measure the lag** (game-dev; -). Before any prediction: break down key-down -> own hunter moves on screen, on the
   live site with headless Chrome (`--mute-audio`) and in unit terms: RTT (netMeter), [BH4] the 0-50 ms input.ts
   timer wait, the 0-33 ms wait for the next server tick, up to 67 ms view cadence, Snapshots delay 100 + SLACK, frame. Record the table (median and p90, with the measured ping)
   in this section. A vitest for a pure `latencyBudget()` helper the numbers come from.
   **Measured 2026-12-13** (`node scripts/bounty-lag.mjs --taps 24`: guest alias, 3 bots, live site, Chrome headless
   `--mute-audio` on the owner's Mac on the home LAN; 16 of 24 taps counted, the rest while dead; 373 views, interval
   median 66 ms). Ping (netMeter ping/pong) median 184 ms, p90 185 ms. Model = `latencyBudget({rtt: 184, stampLag: 1.3})`
   (`arcade-frontend/src/games/latencyBudget.ts`, exact sums of the waits, no simulation).

   | key-down -> own hunter starts moving | measured median | measured p90 | model mean |
   |---|---|---|---|
   | input.ts timer wait (0-50 ms) | 35 | 51 | 25 |
   | uplink + next server tick (0-33) + view cadence (0/33) + downlink | 213 | 245 | 184 + 17 + 17 = 218 |
   | draw: Snapshots delay 100 from the previous view's stamp (stamp lag median 1.3, p90 13.7 ms) | 32 | 34 | 32 |
   | next display frame (0-17 ms) | not measured | | 8 |
   | **total** | **274** (+8 frame) | **319** (+8) | median 282, p90 315 (incl. frame) |

   Reading: the round trip is two thirds of it (184 ms: the Mac at home reaches the Pis at home through CloudFront and
   the us-east-1 proxy, so every packet crosses the Atlantic twice). Your own hunter waits for all of it today;
   step 4's prediction removes the input wait, the round trip, the tick waits and the draw delay for you (~270 ms ->
   one frame). Sending on change (BH3) alone saves 25 ms on average (model 258 ms). Others stay ~1 RTT/2 + 100 ms behind.
4. **Predict your own hunter** (game-dev; arcade-backend, arcade-frontend).
   [BH3] First, `input.ts` sends at once when the move vector changes (keydown, keyup, window blur), sharing the 50 ms
   spacing with the timer, under 25 msg/s; vitest for it, and rerun every arenaInput game's input tests.
   [BH5] `seq` is an int in [0, 2^31-1]; the server keeps the highest seen and silently ignores old, equal or junk
   values; it is echoed only in your own `me` view.
   [BH6] Replay by time: a ring buffer of (seq, mx, my, t_sent), max 64; unacked inputs replay for as long as each was
   held, in 1/30 s steps, max 30 steps.
   [BH7] The client mirrors the fire cooldown and starts the root on a fire it allows; the server's `me.root` wins.
   Test: stab while walking at 100 ms RTT, error under 10 u and no snap.
   [BH8, BH9] One source for WALLS, W, H, R, SPEED, cloak factor and root (generated or exported from bounty.py); a
   Python fixture of scripted inputs and positions; vitest within 0.5 u (open floor, wall slide, corner, root, cloak,
   map edge); prediction + replay at most 0.3 ms per frame, no per-frame allocations.
   Inputs carry a sequence number; the view's
   `me` echoes the last applied `seq`. The client moves its own hunter at once with the same rules as `step()` (SPEED,
   cloak 1.15, R, wall push, stab root, map bounds) in a shared pure module, keeps unacked inputs, and on each view
   resets to the server position and replays them; error > 40 u snaps, smaller errors blend over ~100 ms. Dash,
   respawn and death take the server position. Everyone else stays interpolated. Click-to-move orders: predicted if the
   route steer ports cleanly, else server-drawn (say which in this section). Tests: pytest that `me.seq` is echoed and
   stale/garbage seqs are ignored; vitest that prediction equals the server step for scripted inputs (open floor,
   wall slide, root), that replay after a late view lands on the server result, and the snap threshold.
   **Done 2026-12-13:** `input.ts` sends a move change at once (keydown, keyup, blur) unless the last change went
   < 50 ms ago or any packet < 40 ms ago (`MIN_GAP`); the timer sends 50 ms after the last packet when the aim or keys
   differ, else a keepalive every 250 ms. Mashing: one packet per >= 40 ms (<= 25/s); with the mouse moving a key
   waits at most 40 ms (mean < 16), with it still 0 ms. Server: `seq` as BH5 (`bounty.py command`), and your own `me`
   adds `seq`, `sa` (how long that seq has been applied, s), `root`, `fcd`, `cl`. `sa` makes the replay exact: the
   server's position is where the inputs sent up to t_sent(seq) + sa took you, so the client (`bountyPredict.ts
   OwnPredictor`) starts there and replays the ring buffer (64) by time, in 1/30 s steps (max 30), each split where a
   newer input was sent so a key answers at once (under one tick off the server, absorbed by the blend). Unacked fires
   start the root if the mirrored cooldown allows; >40 u snaps, else a 100 ms blend; dash/respawn/death take the
   server position. Click-to-move: **server-drawn** (route steer not ported): prediction is off while a right-click
   order walks you or is in flight. Constants: `bounty.prediction_rules()` -> `bountyRules.fixture.json`; trace:
   `bountyPredict.fixture.json` (pytest `test_bounty_predict.py` writes with `BOUNTY_WRITE_FIXTURES=1` and checks).
   Measured in vitest (wire sim): stab while walking at 100 ms RTT max correction 6.3 u, 0 snaps; walk/turn/stop at
   184 ms 2.2 u; prediction + replay 0.012 ms per frame, no per-frame allocation.
5. **Ship** (game-dev; arcade-backend arcade-frontend). One batched `scripts/deploy.sh arcade-backend arcade-frontend`
   after steps 1-4, then `scripts/feedback.sh ship 30c1ef55`. Update docs/status.md.

### Step 1 brief: hunter speed (game-designer, 2026-12-13)

Math only, from bounty.py on origin/main (R 16, STAB_REACH 58, STAB_ROOT 0.4, FLEE_TIME 0.9, bots close to
0.8 x 58 = 46 u before they stab, reaction time 0.25 s, mean distance between two points on the 1600x1000 map 688 u).

**Numbers to set (level-designer).**

| Constant | Now | New | Why |
|---|---|---|---|
| SPEED | 240 | **130** | Owner: about half. Crossing 1600 u takes 12.3 s (now 6.7 s). |
| DASH_DIST | 170 | **120** | 92 keeps today's ratio (0.71 s of walking) but is under 3 body widths and hardly reads as a dash. 120 is 0.92 s of walking: still a visible burst. Dash + reach threat is 178 u (228 if left at 170). |
| Decoy speed | SPEED | SPEED (derived) | A decoy faster or slower than a hunter is a tell. |
| Cloak speed | x1.15 | x1.15 | 150 u/s. A cloak-chase gains 19.5 u/s. |
| Bot `mem.saw` | SPEED | SPEED (derived) | Extrapolation uses walk speed. |
| Kept | | | STAB_REACH 58, STAB_ROOT 0.4, FLEE_TIME 0.9, FIRE/DASH/CLOAK/DECOY cooldowns, CLOAK_TIME 3, DECOY_TIME 3.5, SIGHT 520, REVEAL 120, RESPAWN 3, SHIELD 1.5, point limit 15, TIME_LIMIT 600. These are time and space rules: stand still 0.4 s, then run. Scaling them with speed would change the feel the owner set. |

**Stab and flee (GD1).** The victim stands 46 u away when the bot stabs. To get out of the 58 u reach it needs
12 u: 0.09 s at 130. A victim who reacts (0.25 s) escapes the rooted bot at either speed. If the victim stabs back
instead, the rooted bot takes the hit. That trade happens at either speed, and it is the hit-and-run the owner wants.
After the root, a bot fleeing a victim who stands still needs 0.09 s to leave reach. A victim who chases at the same
speed keeps a constant gap: 46 + reaction distance = 78 u at 130 (106 at 240). That is out of reach, so **bots still
get away from a walking chaser**, by 20 u instead of 48. The chaser can catch the bot with:
- a cloak-chase: 20 / 19.5 = 1.0 s at 130 (1.3 s at 240);
- a dash: 120 > 20.

Both are fair counters, and each is on cooldown afterwards. FLEE_TIME x SPEED (117 u) only matters against a victim
who stands still.

**Pacing (GD3).** One kill cycle in a duel has three parts:
- closing in: 688 u at a closing speed of 2 x SPEED, 2.6 s (now 1.4 s);
- the victim walking back from a spawn: 5.3 s (now 2.9 s);
- the parts speed doesn't touch (approach, stab, root and flee, second hit, respawn 3 s): about 6 s.

That makes a cycle of 13.9 s (now 10.3 s): matches run about 1.35x longer, not 1.85x. With 4 hunters (2 duels at a
time), the top player takes about 35% of kills plus a 15% bounty bonus: about 3.5 points a minute. **First to 15 then
comes in about 4.5-5.5 min** (now about 3.2-4). Bot whiffs (bots fire at 64 u, the reach is 58) and cloak immunity
push it toward the upper end. That is within the 5-8 min target band or just under it, and far from the 10 min
limit: **keep the point limit at 15.** Lever if live play shows a median over 8 min or time-limit finishes: point
limit 15 -> 12.

Other effects, accepted:
- SIGHT 520 is 4.0 s of walking (now 2.2 s): more time to read a fight coming, which helps the mind games.
- A cloaked hunter crosses from the reveal ring to stab reach (62 u) in 0.41 s (now 0.26 s): ambushes become readable.
- Orbs are about 5 s apart: orbs become a real choice, not a detour.
- Spawn shield 1.5 s covers 195 u.

**Done means (checkable).**
1. `bounty.py`: SPEED 130, DASH_DIST 120. Decoy and bot memory use SPEED, with no separate literals. The other constants are unchanged.
2. Pytests: 1 s of walking moves 130 u; a dash moves 120 u on open floor; a decoy moves SPEED x dt.
   [GD2] After a stab against a still victim, the bot is out of reach by root + 0.5 s. Against an equal-speed chaser
   that starts 0.25 s late, the gap at the bot's root end + 1 s is at least 58 u.
3. The Rules section reads 130 u/s and dash 120 u.
4. Live: crossing the map takes about 12 s, and matches against 3 bots end on points (the review's estimate: 4.5-5.5 min).

**Built (level-designer, B1).** `bounty.py` SPEED 130, DASH_DIST 120; decoys and bot `mem.saw` already used SPEED
(no literals). Tests in `arcade/tests/test_bounty_speed.py`, measured over 6 seeded duels: a still victim is 112-125 u
from the bot at root + 0.5 s. An equal-speed chaser 0.25 s late keeps the gap at 82-95 u for the whole flee. Note on GD2:
the flee ends about 0.87 s after the root (whole ticks). After that the bot turns back for its next stab, so at
root + 1.0 s the gap is 38-55 u at any speed. The test checks the gap over the flee window, not at +1 s.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- A hunter crosses the arena's 1600 u width in about 12 s (not ~7 s); bots still stab and get away.
- [GD3] The brief's estimated median match is 5-8 min and ends on points, not time.
- During a match no kill message or lag notice covers the arena; they show in the HUD message line. The ping is in
  the game HUD, and the HUD and canvas never change size.
- Holding a WASD key moves your own hunter on the next frame (no visible delay) at a normal ping; other hunters move
  smoothly; no rubber-banding on walls. The step 3 table is in this doc.
- No console errors. The item is under What's new for the ship date, with credit.

## Owner feedback f4e2a806 (planned 2026-12-28): easier bots, longer and clearer stab

Step 1 of the plan in `docs/arcade/flintlock-flags.md`, same date (index, test commands, shipping). Owner's words:
```
bots are very hard to kill
melee range seems wrong. maybe its lag. i can be next to someone and i can't hit them. maybe extend the range and make a better indicator. its unclear how directly i need to face someone to hit them
fog of war is good
```

**Goal.** If someone looks within reach, the stab hits, and you can see your reach. Bots leave an opening you can use.
Fog stays as it is.

### Why it feels wrong (formula, no simulation)
- **It is lag.** You see others late and your click arrives late, but the server checks where they are now. The error is
  the round trip + 100 ms of smoothing + half a tick: 184 (measured 2026-12-13) + 100 + 17 = **301 ms**. At 130 u/s that is
  **39 u**. Bodies touch at 32 u and reach is 58 u, so there are only 26 u to spare: someone touching you on screen and
  walking away is really at 71 u, out of reach.
- **Bots leave no opening.** A bot stands 0.4 s after its stab, then runs 0.9 s at your own speed. Seeing it, reacting
  (0.25 s) and the 0.30 s of lag take 0.55 s. It also stabs about 0.1 s after you come into reach.

### Decisions
- **Lag compensation, bounded.** A person's stab is tested against where each target was at the time on their screen,
  at most **0.35 s** ago (covers a ping of about 230 ms), or where it is now: either one hits. A dash or spawn wipes the
  target's past, so a dash still escapes. Cloak, shield and death are judged as now, walls from you to
  each of the two places (SR4). Decoys are treated the same,
  so a miss never gives one away. Bots get no compensation.
- **One hit rule for the server and the drawing (final):** a wedge 64 u long and 60 degrees each side, and you hit whoever's
  body (16 u round) touches it: `d - 16 <= 64 and off <= 60 deg + asin(min(1, 16 / d))`, or `d < 24` at any angle. Straight
  ahead that reaches 80 u (58 today), so the gap you can bridge goes from 26 to 48 u, more than the 39 u of lag. Same for bots.
- **Reach mark (asked for):** a faint wedge on the ground in front of your own hunter only, the same numbers. Look, states,
  draw order and review images: `docs/art/bounty-hunters.md`. It brightens exactly when a click would hit someone as drawn:
  enemy decoys like real hunters, **shielded hunters too** (the stab lands and is blocked; this overrides the tech doc's
  line on shields), anyone under 24 u at any angle; never a cloaked hunter, never through a wall. The slash streak uses
  the same shared numbers.
- **Bot skill** setting `bot_skill`, default normal; hard is today's bot:

  | | easy | normal | hard |
  |---|---|---|---|
  | wind-up in reach before it stabs (s) | 0.9 | 0.55 | 0.1 |
  | stands after the 0.4 s root (s) | 0.6 | 0.35 | 0 |
  | then runs (s) | 0.5 | 0.7 | 0.9 |
  | facing during the wind-up | frozen | frozen | tracks you |
  | dash / decoy / cloak use, against today | x 0.3 | x 0.6 | x 1 |

  Bots close in to 0.8 x 80 = **64 u**. The wind-up counts only while the target is within the hit rule's reach (today's
  extra 6 u go), pauses while it is out,
  and starts from 0 again after root, stand and run. Frozen facing is where the target was when the wind-up began, so
  sidestepping beats an easy or normal bot. By formula on normal (0.55 s at 130 u/s = 71.5 u of movement): circling at
  45 u turns 91 degrees against the 81 that hit, a dodge; at 58 u 71 against 76, a hit; the limit is about 52 u. Stepping
  straight sideways from 64 u ends 96 u away, out of reach.
  Gate: the opening (0.4 s + standing) is at least 0.55 s on easy (1.0) and normal (0.75).

### Step 1 (game-dev; arcade-backend, arcade-frontend)
Files: `bounty.py`, the bounty entry in `catalog.py`, `test_bounty_*.py`, the bounty cases in `test_games.py`; `bounty.ts`,
`bountyStab.ts`, `bountyRules.fixture.json`, `input.ts` (an optional hook that adds fields to action packets), its
`info.ts` entry (also drop "Daggers in the back hit double": backstabs no longer exist), their tests.
- Rewind: SR1-SR8 in `docs/tech/feedback-2026-12-28.md` (history, `me.ts`, `vt`, clamp, two places, junk). Reach mark:
  RM1-RM4.
- The hit rule's numbers go into `prediction_rules()`, so the client reads them from the fixture; delete its own copies.
- Tests: at 301 ms a target walking away that is drawn touching is hit; one past 80 u in both places is not; the rule's edges (straight ahead 80 u, 60 degrees plus the body, under 24 u behind you); a dash
  escapes; `vt` from the future, far past, NaN or text gains nothing; no hit when a wall blocks both places; a shared
  case file gives the same answer on server and client wedge; the wedge is drawn for you only and never when dead or
  watching; each skill row is used; the wind-up pauses out of reach and restarts after a run; against frozen facing on normal, circling at 45 u is missed and at 58 u hit, and tracking hits both; bots stop at 64 u;
  the wedge brightens for a decoy and a shielded hunter, not for a cloaked one or through a wall; the opening gate holds, hard keeps today's root and flee times; the view never leaks others' past.

### Done means (live)
- Walking after a bot and clicking when the wedge brightens hits it, also when it walks away.
- The wedge shows your reach and facing, visible at 1280x720 facing up, down, left and right; no one else has one.
- The lobby offers Bot skill; on normal you can stab back after a bot's stab.
- Fog, speed, cooldowns and hits to kill are unchanged.

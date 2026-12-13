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
- WASD move (240 u/s), mouse aim, click = dagger stab: melee only (owner, 2026-12-07: "the weapons used in this game should be melee"). stab roots you (and your facing) for 0.4 s, 0.5 s cooldown, no lunge, hits everyone within 58 units (centre to centre) in a 55° arc each side of your facing; not through walls; pops decoys.
- Space = dash 170 u (4 s), Q = cloak 3 s (11 s; invisible to enemies further than 120 u, can't be stabbed at all (owner), +15% speed,
  attacking breaks it), E = decoy (8 s; a copy of you walks off in your move direction for 3.5 s; you cloak for 1.5 s).
- Two hits kill (owner: "you can survive 1 hit, you die after the second hit"); no backstab bonus. Bots step in, stab, then run away for ~1 s (no circling).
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
3. **Measure the lag** (game-dev; -). Before any prediction: break down key-down -> own hunter moves on screen, on the
   live site with headless Chrome (`--mute-audio`) and in unit terms: RTT (netMeter), [BH4] the 0-50 ms input.ts
   timer wait, the 0-33 ms wait for the next server tick, up to 67 ms view cadence, Snapshots delay 100 + SLACK, frame. Record the table (median and p90, with the measured ping)
   in this section. A vitest for a pure `latencyBudget()` helper the numbers come from.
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
5. **Ship** (game-dev; arcade-backend arcade-frontend). One batched `scripts/deploy.sh arcade-backend arcade-frontend`
   after steps 1-4, then `scripts/feedback.sh ship 30c1ef55`. Update docs/status.md.

### Done means (verifier, live at arcade.loki-console.com from the launcher)
- A hunter crosses the arena's 1600 u width in about 12 s (not ~7 s); bots still stab and get away.
- [GD3] The brief's estimated median match is 5-8 min and ends on points, not time.
- During a match no kill message or lag notice covers the arena; they show in the HUD message line. The ping is in
  the game HUD, and the HUD and canvas never change size.
- Holding a WASD key moves your own hunter on the next frame (no visible delay) at a normal ping; other hunters move
  smoothly; no rubber-banding on walls. The step 3 table is in this doc.
- No console errors. The item is under What's new for the ship date, with credit.

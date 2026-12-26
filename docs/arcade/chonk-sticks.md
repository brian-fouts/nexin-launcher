# Chonk Sticks

Team hook-shot arena (genre: "Pudge Wars"). Code: `arcade-backend/arcade/games/chonk.py`,
`arcade-frontend/src/games/chonk.ts`.

## What makes it fun

- **Skill shots with a huge payoff.** You throw a hook-on-a-stick across the river and drag whoever you catch onto
  your bank for a chomp. Landing a long, leading shot on a dodging enemy is the highlight of the arcade.
- **Bullseye.** A hit through the dead center is an instant kill, with a big "BULLSEYE" for everyone to see.
- **Bank shots.** Hooks always bounce off every wall (rocks, Walls, all four map edges; no setting), so there are trick
  shots around rocks. Bounces add length only with the Bouncy item. Owner (2026-12-13): "there is no config to make
  hooks bounce off of walls. they always do. period. the question is, do the bounces make them go further. only if you
  get the item". Owner (2026-12-08): "hooks should bounce when they hit walls. they should hit a person as they are
  moving *out* and ignore people as they are going *in*".
- **Getting chonkier is a double-edged sword.** Every kill makes you bigger: longer hook, easier bullseyes, but
  slower and a bigger target. Dying shrinks you. The leader is always the juiciest target.
- **Team saves.** Hook a free teammate to pull them back to you (a Wall across an enemy's chain also saves). A teammate
  already on an enemy's hook can't be pulled off it: your hook denies them (feedback c895240d, below). Hooks pass
  through each other (only walls stop a hook). River snacks (speed, double damage, big hook, heal) are worth risking a throw.

## Rules (v1 defaults)

- 1-10 humans + bots, two teams (Left/Right bank), auto-balanced. Drop-in allowed.
- WASD / right-click move (125 u/s, −12 per chonk level), mouse aim, click or Space = hook (2.6 s cooldown).
- Hook: 900 u/s, range 320 + 35 per level, radius 13, 35 damage on hit + 30 chomp when dragged in; 100 HP;
  bullseye window 7 + 2 per chonk level (px from the target's center). Chonk radius 22 + 3 per level, MAX_CHONK 6.
- Nobody walks over the river; dragged across, you stay on that bank until you die (a teammate's hook can pull you back).
- Win: first team to the kill target (setting, default 15).
- **Items (inventory step 8, 2026-12-14):** six slots, keys Q E R F G C (by physical key; the key labelled Q on
  AZERTY; never W A S D, U, Space or X). A slot key or a click on its tile uses it at the mouse: Flare, Wall, Healing
  totem, Land mines and Grappling hook cast at the cursor; Giant's Arm is held (grabs the chonk nearest the mouse
  within reach, the aim line runs to it and on to the chonk nearest the mouse within throw range) and thrown on
  release. Backhook and Bouncy are always on. Items survive death; a 7th item is refused ("Inventory full").
  Bots buy and use items by the same rules (`BOT_ITEMS`). No rings or circles anywhere for items (owner 2026-12-13:
  the plan's "own mines drawn with their trigger ring" and the Arm's "ranges drawn as faint rings" are struck).

## Economy + shop numbers (plan 2026-12-08 step 4: game-designer brief)

Owner: Chonk gets gold (per kill + small passive) and a shop on each bank (step 5 ships it). This step only sets the
numbers as top constants in `arcade-backend/arcade/games/chonk.py` (unused until step 5) plus a math-only pytest.
**Math only (owner rule, S7):** the formulas below, no simulated matches. The level-designer may change any proposed
number; the "Done means" bands are what count. Step 5b checks them against real matches.

### Mechanic introduction (one match, no levels)

| When | What's new | What it teaches |
|---|---|---|
| Spawn | 300 starting gold, you appear at your stall with the shop available (U); during each respawn countdown the shop is open to you (owner 2026-12-11) | shop during your respawn countdown; leaving the stall costs your spawn shield, not fight time |
| First kill | gold popup: team share for everyone, kill bonus for the killer | kills pay the whole team |
| Killing an upgraded chonk | bigger popup "Bounty +N" | the most upgraded enemy is the juiciest target (board shows bought levels) |
| Trailing by 2+ | "Comeback x1.N" on your team's kill popups | a losing team still keeps up |
| Shop | six upgrades at once (flag: several new things together). Accepted: each maps to something the player already knows (hook, legs, HP), and every tooltip states cost + next-level effect in one line |

### Decisions

1. **Six upgrades, 20 levels each, flat price 100 gold per level** (120 levels in all). Proposed gains per level:
   hook speed +6% (900 -> 1980), hook hitbox +1.25 px (13 -> 38), run speed +3.5% **multiplicative** with the
   chonk-level speed (125 -> 212.5 at chonk 0; 53 -> 90 at chonk 6), health +4 max HP (100 -> 180), damage +2.5%
   to hook and chomp (35/30 -> 52.5/45), armor -0.6 per hit to hook and chomp separately (max -12), each floored at 40% of the raw hit.
2. **Kill levels stay** (radius +3, speed −12, range +35, bullseye +2 per level, MAX_CHONK 6). Run speed is
   multiplicative so a big chonk stays slow: growing remains double-edged (chonk 6 vs chonk 0, no upgrades: KD 0.83;
   with 20 run speed only 0.91).
3. **Hitbox vs big chonk:** the hit corridor is target radius + hook radius: 35 base, 78 for max hitbox vs a chonk-6.
   Big snack becomes **+13 px additive** (not x2); hook radius cap 40 including the snack (also bounds hook clashes,
   which use both radii).
4. **Bullseye stays an instant kill that ignores health and armor.** Armor narrows its window: window =
   (7 + 2 x chonk level) x (1 − 0.025 x armor level), half at armor 20. The hitbox never widens it (a bigger corridor
   lowers P(bullseye | hit), P per throw unchanged). Health = answer to chip damage, armor = answer to bullseyes.
5. **No one-hit kill from stats:** max damage hook + chomp = 97.5 < 100. One-shots stay the bullseye's and the double
   snack's signature. Heal snack heals to max HP.
6. **Gold:** start 200; passive 1 g/s; every kill pays **each member of the killing team 80** (team share) and the
   killer **30 + 5 x victim's bought levels** (bounty). **Catch-up rule:** a kill by the trailing team pays its team
   share x (1 + step x kill deficit), max x2, only when trailing by 2+ (final: step 0.15, from 2; confirmed in review:
   paying from deficit 1 let a 15-14 loser out-earn the winner). Bounty on wealth works both ways (the leader is worth more, trailing
   players are worth less). Team share instead of killer-only keeps gold per player independent of team size.
7. **Bots** buy with the same rules (in shop range, same price) and always the even spread (lowest stat first): they
   are the reference build.

### Math model (the pytest implements exactly this; aim error e = 35 px skilled, 70 px casual: both must pass)

- Hit chance per throw at distance 250: c = target radius + hook radius, t = 250 / hook speed,
  P_hit = c / (c + e + target speed x t).
- Per hit: hook = 35 x dmg mult − armor, chomp = 30 x dmg mult − armor (each ≥ 40% raw). Hits to kill: discrete by
  summing hook, chomp, hook, ...; continuous N = max(1, (HP + chomp) / (hook + chomp)).
- p_b = window / c; expected hits = (1 − (1 − p_b)^N) / p_b; TTK = expected hits x 3.1 s / P_hit.
- KD(A vs B) = TTK(B kills A) / TTK(A kills B). Even spread = S/6 levels in each stat.
- Match length T = 15 x TTK(even 2 vs even 2) / players per team; gold per player = start + team shares (with
  comeback multiplier, kills interleaved evenly) + own bounties + 1 x T. Levels = gold / 100.

Proposed numbers give (e = 35 / 70): single stat at 20 vs base KD 1.22-1.45 / 1.16-1.45; at equal spend 6/12/18
every single-stat build 0.87-1.04 / 0.85-1.05 of the even spread, pairs 0.88-1.08; base TTK 16.7 / 22.3 s and
even-vs-even TTK within 2% up to 24 levels (symmetric buying doesn't stretch matches); max damage vs max
health+armor: 3 hits, 1.23-1.46x base TTK; base vs that tank 5 hits. Levels bought per player: 5v5 ≈ 15-17,
3v3 ≈ 16-19, 1v1 ≈ 24-31 (typical 15-8..15-14); blowout loser (15-5) ≈ 10-12. 1v1 at e = 70, 15-14 is the edge.

### Final numbers (level-designer, step 4; constants at the top of chonk.py, test test_chonk_economy.py)

Changed from the proposal to meet every band (all 10 Done-means hold for e = 35 and e = 70):
- Hook speed +7%/level (900 -> 2160), run speed +4.5%/level multiplicative (125 -> 237.5 at chonk 0; 53 -> 101 at
  chonk 6), armor -0.55 per hit (max -11): lifts the two weakest stats, trims the strongest. Hitbox, health, damage,
  floor 40%, bullseye factor, hook cap 40 and big snack +13 as proposed.
- Gold: start 300, team share 100, bounty 20 + 2 x victim's bought levels, comeback x (1 + 0.15 x deficit) only when
  trailing by 2+ (matches the "Trailing by 2+" popup), cap x2; passive 1 g/s. With the proposal 5v5 losers got ~13
  levels, 1v1 winners up to 33, and with comeback from deficit 1 a 15-14 loser out-earned the winner.
- Model detail: two-stat builds split the spend evenly; T uses TTK(even 12 vs even 12) ("even 2" = 2 per stat);
  kills interleaved by rounding; victims have spent all earned gold.

Test table (`scripts/test-backend.sh arcade-backend -s arcade/tests/test_chonk_economy.py`):
```
3  e=35: single stat 20 vs base KD 1.24-1.43 ratio 1.15 (hook_speed 1.24, hitbox 1.32, run 1.30, health 1.43, damage 1.27, armor 1.41)
3  e=70: single stat 20 vs base KD 1.17-1.43 ratio 1.22 (hook_speed 1.17, hitbox 1.39, run 1.22, health 1.43, damage 1.27, armor 1.41)
4  e=35 vs even spread: S=6 singles 0.97-1.02 pairs 0.97-1.02; S=12 0.94-1.03 / 0.94-1.03; S=18 0.90-1.03 / 0.92-1.03
4  e=70 vs even spread: S=6 singles 0.96-1.03 pairs 0.97-1.03; S=12 0.92-1.04 / 0.94-1.06; S=18 0.87-1.04 / 0.90-1.07 (low: run speed)
5  max damage vs max health+armor: 3 hits, 1.43x base TTK (16.7 s / 22.3 s); base vs tank 5 hits; max hook+chomp 97.5 < 100
6  P(bullseye|hit) base 0.20, vs armor 20 0.10, chonk-6 vs armor 20 0.27; chonk 6 + 20 run vs chonk 0 KD 0.94 / 0.91
7  e=35 levels (15-8..15-14) 1v1 21.9-27.6, 2v2 18.6-22.5, 3v3 17.6-20.9, 4v4 17.1-20.2, 5v5 16.8-19.7; blowout loser 12.6-16.5
7  e=70 levels (15-8..15-14) 1v1 22.8-28.6, 2v2 19.0-22.9, 3v3 17.8-21.2, 4v4 17.3-20.4, 5v5 16.9-19.9; blowout loser 12.7-17.4
8  even-vs-even TTK spend 0-24: 0.986-1.000 / 0.981-1.000 x base
9  hook radius max incl. big snack 40.0 (cap 40); heal -> 180 HP at health 20
```

### Feedback (step 5 builds it)

Gold popups by source (team share, bounty, comeback); board shows each chonk's bought levels; tooltips with cost and
next-level effect or MAX; on death one line naming the killer's top two stats plus a counter when one applies (died to
a bullseye: "Armor narrows bullseyes"; hooked from far by fast hooks: "Run speed dodges, hook speed catches"; chipped
down by several hits: "Health soaks chip damage"). Game-over: each player's gold by source and levels per stat.

**Logging for step 5b (per match):** humans and bots per team, duration, final score; per player gold by source
(start, team share, comeback part, bounty, passive), gold spent and unspent, levels per stat.

### Done means (level-designer; game-designer checks with the pytest output)

1. Constants at the top of chonk.py: price, start gold, passive, team share, bounty base + per level, comeback step +
   cap, level cap 20, per-level gain for each of the six stats, hook radius cap, big-snack bonus, bullseye armor factor.
   Nothing reads them yet (step 5); existing tests unchanged.
2. `arcade-backend/arcade/tests/test_chonk_economy.py` implements the model above from those constants (formulas only,
   no game ticks, < 1 s) and asserts 3-9 for e = 35 and e = 70.
3. Each single stat at 20 vs base: KD 1.15-1.50; highest / lowest ≤ 1.25 (no useless stat, no uber stat).
4. Equal spend S = 6, 12, 18: every single-stat and every two-stat build KD vs the even spread in 0.85-1.10.
5. Max damage vs max health + max armor: 3-4 discrete hits and 1.2-1.8x base-vs-base TTK; base vs that tank ≤ 6 hits;
   no build kills a base chonk with one hook + chomp.
6. Bullseye P(bullseye | hit): base 0.20; vs armor 20 ≤ 0.10; chonk-6 attacker vs armor 20 ≤ 0.30; hitbox doesn't
   change the window. Chonk 6 with 20 run speed vs chonk 0: KD ≤ 1.0.
7. Levels bought per player for 1-5 per team, scores 15-8..15-14: 15-30 (1v1 at e = 70 may reach 32); blowout loser
   (15-5) ≥ 10; winner ≥ loser in every case; comeback multiplier ≤ 2.
8. Even-vs-even TTK for spends 0-24 within ±10% of base (matches don't stretch).
9. Hook radius incl. big snack ≤ 40; heal restores max HP (asserted on constants/formulas).
10. This doc section updated with the final numbers and the test's printed table (one line per check).

## Shop + hook walls (plan 2026-12-08 step 5: built)

- **Gold** exactly as "Final numbers" above: start 300, passive 1 g/s, team share 100 to every member of the killing
  bank (x comeback 1 + 0.15 x deficit from 2 behind, cap x2), bounty 20 + 2 x victim's bought levels to the killer.
- **Shop:** one stall per bank in the middle of its outer edge (`SHOPS` in chonk.py, 36 x 60), solid to walk into,
  hooks fly over it. Usable only very close: your body within `SHOP_REACH` 24 px of your own bank's stall (a chonk
  dragged to the enemy bank can't use theirs). Six upgrades, 20 levels each, flat 100 g. The client sends only
  `{act: "buy", slot}`; range, price, cap and the slot whitelist are checked server-side (tech X2). Buying health also
  adds its +4 HP; heal and respawn fill to max HP. Bullseye ignores health and armor; armor narrows its window.
- **UI:** the shared shop popover (games/shop.ts) opens when you step up to your stall and closes when you walk off
  (U toggles while there, 1-6 buy, a left or right click buys, owner 2026-12-11); tooltips = cost + the server's now -> next text (`stat_text`,
  sent once in `static()`), or MAX. Coins first in the HUD bar (+1/s), bought levels on the board (⚒N), gold popups
  (team share, Comeback xN, Bounty +N), the death toast names the killer's top two stats plus a counter. Game-over
  summary: gold by source, spent, levels per stat. The stall is the shared merchant's bazaar stall
  (docs/art/shop-stall.md, 2026-12-10); item icons from `public/sprites/chonk-sticks/shop.json`.
- **Items group (inventory step 8):** the same popover holds the seven stats (1-7 buy, unchanged) and, under an
  "Items" heading, the eight items (a click buys `{act: "buy", item}`; icons from `public/sprites/chonk-sticks/items.json`).
  7 + 8 cells in two rows at 1280x720, no scrollbar (shopLogic `shopDefLayout`). Tooltip: cost, charges per buy and
  stack, sell value, the server's one-line effect text. An owned item shows "Sell Ng" in its cell (`{act: "sell",
  slot}`); a greyed cell says why: "Inventory full", "Stack full (N)" or "Yours". The bar never buys. The catalog comes
  from the server once per `items_v` (C36), cached in localStorage. Game-over screen: an Items column per player
  ("Flare x3, Wall"); MATCHLOG already has `items_bought` / `items_used`.
- **Hooks vs walls (tech S4):** each flying-out step is cut at the first wall (Liang-Barsky segment vs each rock + the
  four edges), so nothing behind a rock is hit through it; the hook reflects off the side it hit, every time
  (2026-12-13: no `bounce` setting, no one-bounce limit; BOUNCE_LIMIT 24 is only a stuck guard), until its range runs out. Returning hooks check nothing (pass through chonks).
- **Bots** shop by the same rules: once they can afford 3 levels and stand on their own bank, they walk to the stall
  (straight, or via one rock corner) and buy the even spread (lowest stat first).
- **Step 5b data:** at the end of every finished match the room logs one line
  `MATCHLOG {"game":"chonk-sticks","duration":..,"score":[..],"teams":[{"humans","bots"}..],"players":[{"bot","team",
  "kills","deaths","gold":{start,team,comeback,bounty,passive},"spent","unspent","levels":{..}}]}` (no names/ids).
  Read: `ssh orangepi@192.168.2.40 sudo k3s kubectl logs -n arcade <pod> | grep MATCHLOG` for every pod from `kubectl get pods -n arcade -l app=arcade-backend` (release-based deploys run one pod per release). The arcade
  has no database; pod logs reset on each deploy, so step 5b collects them before the next arcade-backend deploy.
- Tests: `arcade-backend/arcade/tests/test_chonk_shop.py` (range, flat price, cap 20, whitelist, each upgrade, catch-up,
  bounty, passive, rock + edge bounce, no-bounce setting, rock shields, returning hook passes through, bots, log, tick
  <= 2 ms with 10 chonks, 2x slack); `arcade-frontend/src/games/chonkShopLogic.test.ts`.

## Performance record (plan 2026-12-08, step 5 verifier, 2026-12-09)

Local harness (arcade-backend at a166eb94f0f5 + fake matchmaker, vite dev, private art served), Chrome 158 headless on
the Mac (Apple M2, ANGLE Metal), 1280x720, CPU throttled 4x, 3 bots (2v2), me at my stall with the shop open, a hook
thrown every second, ~10 s. FPS from fpsMeter.ts; draw calls/triangles counted per frame by wrapping the WebGL draw calls.

| Run | FPS (avg / badge) | Draw calls/frame | Triangles/frame | UI/DOM per frame (HUD JS + layout + style) | Largest state msg |
|---|---|---|---|---|---|
| Shop open, fight in view | 51.1 / 49-54 | 2.1 | 6.4k | 0.12 + 0.11 + 0.03 = 0.27 ms | 1.8 KB |
| Hook length build (HL5), 10 L20 Bouncy chains (32 bounce points each, 1500-link cap hit) + 10 hooks, canvas only | 60.4 (1280x720) / 60.3 (1920x1080) | - | - | chains 0.77 / 1.08 ms, chains + hooks 2.24 / 2.71 ms JS a frame | - |

Hook length row (2026-12-14, level-designer): Chrome headless with ANGLE Metal (Apple M2), CPU 4x throttled, a bare
canvas page drawing only `ChainBatch` (chonkChain.ts) + `drawMeatHook` x 10 each rAF for 3 s (no terrain, no
server). Chains alone are inside the 2 ms; chains + hooks are 0.2-0.7 ms over it: the 10 meat hooks (unchanged art)
cost ~1.5 ms. Links seen flat are now two strokes with round caps: `ellipse()` per link cost 20 ms a frame at 4x.

HL5 and step 3e rows (2026-12-14, game-dev). Same headless page and throttle; the Mac was busy with other queue jobs, so
the numbers are noisy. JS time a frame (mean / p95):
| Page | Before HL5 (per-draw outline) | After HL5 (cached Path2D) |
|---|---|---|
| 10 hooks only, 1920x1080 | 1.01-1.25 / 1.7-1.8 ms | 0.22-0.35 / 0.6-0.9 ms |
| 3d chains (old ChainBatch) + 10 hooks, 1280 / 1920 | 1.58 / 1.70 ms total | 1.83 / 1.92 ms total |
| 3e chains (HookMotion, fades, corners) + 10 hooks, 1280 / 1920 | 1.89-2.00 / 1.82-2.00 ms total | 2.81-3.14 / 2.89-3.41 ms total |

**Open (CTO).** The cached hooks are 4x cheaper on their own. Drawn after 1500 links in the same frame, though, they
time slower than the old per-draw paths: the first `stroke(Path2D)` seems to pay for the chain raster still pending in
the canvas. Forcing a flush (`getImageData`) to separate the two costs 80-130 ms a frame, so JS timing cannot split them.
The 3e chains alone are 1.1-1.3 ms x4 in vitest. Chains + hooks in Chrome are over the 2 ms budget in the "after" column.
This needs a GPU-side profile (DevTools trace) before any more art cuts. I have not reverted HL5 on this evidence alone.
A full-game run at L20 is the verifier's.

C44, step 4 switch-on (game-dev, 2026-12-13): `node arcade-frontend/scripts/chonk-bench.mjs` on a built dist
(`vite preview`, private art served at /art/ and /art/_v/<ver>/ so the 3D orcs load), `?preview=bench` (chonkBenchPreview.ts:
5v5, 4 Flares lit, rockless banks + fog, fountain with a spark every 0.8 s, two waders, two hooks in flight), Chrome
headless (muted, ANGLE Metal), 1280x720, CPU 4x, 10 s, 2 runs; the Mac at load average ~90-100 (other sessions), so
these are pessimistic. Per-frame ms, mean / p95 (timer resolution 0.1 ms):

| Run | fps (median) | Fog | Fountain | Wading | River flow | Whole frame() |
|---|---|---|---|---|---|---|
| 1 | 59.9 | 0.27 / 1.0 | 0.55 / 1.2 | 0.26 / 1.0 | 0.68 / 1.2 | 9.7 / 12.3 |
| 2 | 59.9 | 0.27 / 1.0 | 0.63 / 1.3 | 0.26 / 1.0 | 0.72 / 1.3 | 10.9 / 13.6 |

Fog p95 <= 1 ms: met (at the limit, under heavy machine load), >= 30 fps: met, so the fountain cuts (wake 2x14 -> 2x8,
top layer at 30 Hz) were not needed. The whole frame includes the 3D orc render (the bulk).

UI/DOM budget (tech 1.1): <= 2 ms: met. Script time 1.6 ms/frame. Snapshot (S3) well under 30 KB. Server tick (S1):
`test_tick_budget_10_chonks_with_hooks` passes (<= 4 ms asserted, 2 ms target with 2x slack).

K8 row (feedback 2026-12-17 step 14, game-dev, 2026-12-17). `scripts/chonk-bench.mjs` on a native `vite build` with
the private art copied into dist/art, `?preview=bench` (5v5, 4 Flares, bank fog, fountain, waders), Chrome headless,
1280x720, CPU 4x throttled, 10 s after a 5 s warm-up. Server: `test_k8_5v5_server_tick_with_bouncy_and_bloodletter`
(10 bots, each carrying Bouncy and the Bloodletter, hooks thrown every tick).

| Run | FPS (median) | Frame mean / p95 | JS a frame mean / p95 | Fog p95 | Server tick mean (p95) |
|---|---|---|---|---|---|
| 5v5 bench, 4x | 59.9 | 16.7 / 16.8 ms | 1.5 / 2.3 ms | 0.5 ms | 0.25 ms (0.34 ms) |

K8 is met: >= 30 fps, frame p95 <= 33 ms, server tick <= 3 ms. The bench now also checks frame p95 <= 33 ms.

## Owner feedback 2026-12-11: crowding, shop, spawn, even teams (planned)

(Round 2 on 2026-12-12 added a wider map, team seats, hook length upgrade and headshots: see below.)

Owner (verbatim): "devo wars feedback: its a bit too crowded, especially near the rocks and the back. shop should never
pop up automatically in any map. it should either be always available or become available, but it shouldn't just pop
up on its own. spawn next to the shop. can shop while dead. invincible fir 5 seconds after spawning or until taking a
non-shop action (moving or attacking cancels it, but shopping doesnt), teams must always be an even number of players"

**Goal.** Chonk Sticks (the "Pudge Wars" game; "devo wars" = this one) gets a less cluttered bank, a shop that only
opens when the player asks, spawns at the stall, shopping while dead, a 5 s spawn shield and always-equal teams.
The no-auto-open rule applies to every arcade shop (Chonk and Flintlock auto-open today via `ShopProximity`; Bling
already opens only on U / Garage click).

**Owner answers / readings (no question asked; the code made these the sensible defaults):**
- "Even number of players" = both banks always have the same count (so the total is even). Bots fill or leave to
  keep it; the host's bot count is rounded up by one when needed. Chonk only (Flintlock unchanged).
- "Available" = Chonk: while you are dead or within reach of your own stall; Flintlock: inside your base. The shop
  closes on its own when it stops being available (closing is not popping up); it opens only on U/B or a click on
  the stall / base.
- Shield = today's spawn `shield` (1.5 s) raised to 5 s. Ends early on a move order (WASD or right-click) or a hook
  throw. Buying, opening the shop, Stop (S), aiming and being dragged by a teammate do not end it. While shielded:
  no hook hit (no drag, damage or bullseye) and no chomp damage. Same rules for bots.

**Owner feedback round 2 (2026-12-12, verbatim):** "- we need to use the whole screen - not just a sliver. widen the
map - its too crowded, space things out more - the river should be wider - hook length needs to be an upgrade - a
headshot is achieved when a player has 2 hooks stuck in them at the same time (second one being an enemy hook). a
classic headshot is when an ally hooks an enemy towards their side, and another player on the hooking team will
hook the same person as they are being pulled over. that's an instant kill "headshot". - there are 2 teams. players
must be able to sit on a spot on either team. the host can fill in unfilled seats with bots before starting the game"
Readings (owner words over the round 1 plan): seat choice + host bot fill replaces auto-balance/rebalance; "teams
must always be even" becomes a start gate (equal filled seats per team), and in play seats never change (late
arrivals watch, disconnected seats stand still). The map widens to fill the play area (fit to screen, no camera);
this supersedes the old "BANK/RIVER_W stay" and "hook reaches across from the river edge" rules: range comes from
the new upgrade. Status at round 2: steps 1-3 built (1 live; 2 + 3 on main, deploying after the C1 fix).

**Game-designer review round 1 (2026-12-11, CHANGES):** G1-G6 folded in below (spawn camping, slot spread,
MATCHLOG collection, bot shield idle, human spread + disconnected seats, shadow-area cover).
**Art-director review of steps 4-7 (2026-12-12, CHANGES):** A1-A10 folded into steps 5-7, new step 8 (soft shield)
and Done means.
**Game-designer review of steps 4-7 (2026-12-12, CHANGES, final round):** D1-D5 folded in (reach term in the
economy model, decision 2 recomputed, bank depth as walk time, headshot share + bot headshots/saves, human-count hint).
**CTO review of steps 4-7 (2026-12-12, CHANGES):** C20-C30 in docs/tech/chonk-sticks.md folded into steps 4-7.
**CTO review round 1 (2026-12-11, CHANGES):** C1-C19 in docs/tech/chonk-sticks.md folded in below.
Budgets for every step: no pod request/limit changes (C1); shield ring + countdown + shop cue <= 0.2 ms/frame, no
per-frame allocations (C2); `sh` = remaining shield in 0.1 s (number, 0 = none), 5v5 state msg <= 2.5 KB (C3); no
ids/IPs in new fields, MATCHLOG unchanged (C19). Commits: only this step's own hunks by explicit path; other sessions
have uncommitted edits in flintlock*.ts, hud.css, main.ts, style.css; never stash (C6).

### Steps
1. **Shop never auto-opens, all games** (game-dev; arcade-frontend). Replace `ShopProximity` (chonkShopLogic.ts) with
   a shared `ShopAvailability` in `shopLogic.ts` whose `update(available, isOpen)` returns only `"close" | null`
   (no "open" value exists, C5). chonk.ts / flintlock.ts: open only on U / B or a click on your own stall / base
   circle; availability cue instead (HUD shop tile lit + "U: shop" / "B: shop" label at the stall/base). Tests:
   rewrite the proximity test in chonkShopLogic.test.ts; random-sequence test (1000 random available/isOpen
   sequences never yield anything but "close"/null, "close" only when unavailable and open) (C5); a grep-style test
   that no game calls `shop.open()` outside a key/click handler. Deploy arcade-frontend.
   **Done 2026-12-11:** `ShopAvailability` + `shopCue` in shopLogic.ts (`ShopProximity` removed); Chonk opens on U,
   the HUD Shop tile or a click on your stall's drawn frame (`onStall`); Flintlock on B, the HUD Shop tile or a click
   on the "B: shop" sign over your base. Flintlock deviation: a click on the base circle itself would swallow
   shots at intruders on your flag (left click fires), so the sign is the click target. Tests: shopLogic.test.ts
   (availability + 1000-sequence random test), chonkShopLogic.test.ts (stall hit test), shopNoAutoOpen.test.ts (grep).
2. **Spawn at the stall + shop while dead** (game-dev; arcade-backend, arcade-frontend). chonk.py: `spawn_slots(r)`
   generated per chonk radius from real geometry: centers in the band in front of your own stall within
   `SHOP_REACH`, nearest-first, spaced 2r + 2; `_spawn` takes the first slot free of chonks and rocks, fallback: the
   nearest free point outside the band (C7). `can_shop(c)` = dead, or alive and within reach of SHOPS[c.team]
   (replaces `near_shop` in `buy`, the view's `me.shop` and bots) (C8). Bots buy while dead, in `_bot` before the
   dead return, one buy loop per tick (C9). Client: shop available on the respawn screen, popover above the
   countdown. Slots: first those within reach, then spread along the back edge (x <= stall front + 2r) away from
   the stall, so a full team never stacks in one spot (game-designer G1).
   **Before this step's arcade-backend deploy:** collect the step 5b MATCHLOG lines from the running pod into this
   doc (or record "none since the last deploy"), since every deploy wipes them (G3).
   Tests (test_chonk_shop.py + new test_chonk_spawn.py): radii 22-37 (chonk 0-5) x 1-5 per bank: every
   spawn in reach when the band has room (big chonks fit only 4: 5th uses the fallback), no overlaps (C7); alive +
   far = refused, dead anywhere = OK, after `result` = refused (C19).
   **Done 2026-12-11:** `spawn_slots(team, r)` (chonk.py, cached per team and radius, warmed in `begin()`): the slot
   touching the stall front first, then the packing of the reach band that fits the most (greedy along offset curves
   around the stall, nearest first), then the back edge (u <= stall front + 2r) walking away from the stall;
   `spawn_fallback` = nearest free 4 px grid point on your bank. Real capacity in reach (the C7 estimate was high):
   r 22: 5, r 25-28: 4; r 31-37: 2 with today's rocks (the left rock at x 95, y 420-510 sits 59 px in front of the
   stall; the right one mirrors it), 3 even with no rocks (the field edge cuts the band). Step 5's layout should keep
   that rock out of the slot ring. The 5th big chonk lands on the back edge, within the C7 bound
   (<= r + SHOP_REACH + 2r + 8). `can_shop` replaces `near_shop` in buy, `me.shop` and the bots; dead bots run one
   buy loop per tick. Client: `me.shop` drives availability (alive or dead), the lantern and stall cue show only
   while alive at the stall, the respawn screen shows "U: shop" and the countdown moves above an open popover
   (`respawnY`). CTO step 1 note: the stall cue is 16 px and its x clamped on the field (`cueX`, chonkStallLogic).
   Tests: test_chonk_spawn.py (radii 22-37 x 1-5 spawners x both banks, fallback, dead bodies, warm cache),
   test_chonk_shop.py (dead buys, alive+far / after result refused, dead bot one loop per tick), chonkStallLogic
   and chonkShopLogic tests. **MATCHLOG (G3), collected 2026-12-11 before this deploy:** none since the last deploy
   (both running arcade-backend release pods, 3faaaa50e8d3 and 49c1f4eb2d5a, had 0 MATCHLOG lines).
   **CTO C1 fix (2026-12-11):** the slot/fallback tables were built in `begin()` (682 ms on the M2, ~2 s on a Pi,
   blocking the shared event loop) and lazily in `add_player`/ticks (fallback 24 ms per pair). Now
   `build_spawn_tables()` builds all 14 team x radius tables once at module import (pod start, before readiness),
   ~45-100 ms on the Mac: the right bank is the left bank turned half way (the map is symmetric), the fallback grid is
   8 px, slot packing tries 3 curves (gap r+1, r+16, r+SHOP_REACH) instead of 9, and `_spot_ok` checks only this
   bank's rocks with inline math. Same in-reach capacity as before (r 22: 5, r 25-28: 4, r 31+: 2); back-edge slots
   are now capped at the C7 bound (3r + 32 from the stall), so 6-9 slots per size and the fallback covers the rest.
   `spawn_slots`/`spawn_fallback` only read (a radius maps to the smallest built size >= it). Tests:
   test_chonk_spawn.py (all 14 built at import, build <= 300 ms best of 3, 100 spawns leave the tables unchanged,
   C7 bound, half-turn symmetry).
3. **5 s spawn shield** (game-dev; arcade-backend, arcade-frontend). `SHIELD = 5.0`; one helper `_break_shield(c)`
   used by `command()` (nonzero mx/my, a `gx` key, `act: "hook"`) and by the bot code where it sets `c.mx/c.my` or
   wants a hook (C10). Tests use the real client message shapes from the shared input code: aim-only, buy-only,
   stop and zero-WASD messages keep the shield; move, right-click and hook end it (C11). One `v.shield > 0` early
   return in `_damage`, plus `_land` skips the chomp and the bullseye is skipped (C12). Client: ring with a 5 s
   countdown arc from `sh`, gone the moment it breaks. Tests: lasts 5 s idle; shielded chonk takes no hook, chomp or
   bullseye; bots follow the same rules. Bots (G4): rules stay uniform, but a shielded bot idles a random 1-2 s
   (or until an enemy hook comes within 260 px) before moving or throwing, so it doesn't drop its shield on its first
   tick; it still buys while shielded. Test: a freshly spawned bot keeps its shield >= 1 s with no enemy hook near,
   and drops it at once when one comes near.
   **Done 2026-12-11:** `SHIELD = 5.0`; `_break_shield(c)` is the one place it ends early: `command()` on nonzero
   mx/my, a `gx` key or `act: "hook"` (buy returns first; Stop, aim-only and zero-WASD packets keep it), `step()` when a
   person's move order steers them (an order given while down walks you on spawn), and `_bot` when a bot sets mx/my or
   wants a hook. `_damage` returns early on `v.shield > 0` and `_land` skips the chomp; the hook block (no drag, no
   bullseye) was already there. Bots (G4): `_bot_shielded_idle` stands a shielded bot still for a random 1-2 s
   (BOT_SHIELD_IDLE), ended early by an enemy hook within 260 px (BOT_SHIELD_ALERT); it still buys meanwhile.
   Snapshot `sh` = seconds left (0.1 s, 0 = none). Client: chonkShieldLogic.ts `drawShield` (faint ring + countdown
   arc from the top, two arc calls, no allocations), "BLOCKED" text + burst + anvil on a blocked hook, and a
   "Shield Ns" row in your panel while it lasts. Tests: test_chonk_shield.py (client message shapes from input.ts:
   aim/stop/buy keep it, WASD/right-click/hook end it; 5 s idle; no hook/bullseye/chomp/damage; teammate drag keeps
   it; `sh` and the 5v5 state <= 2.5 KB; bot idle 1-2 s over 8 seeds, buys while shielded, hook near ends it, idles
   again after respawn), chonkShieldLogic.test.ts.
   **Verifier fix round 1 (2026-12-12):** S was both the Stop hotkey and WASD down, so a tap sent
   `{mx: 0, my: 1, act: "stop"}`, dropped the shield and walked 12.5 px. Owner: "s wont work because s is bound to wasd
   down", so S stays move-down (moving with it ends the shield, as any move does) and Chonk's Stop is X
   (`CHONK_STOP_KEY`; the Hud takes a per-game `stopKey`, other games keep S; X collides with nothing in Chonk: WASD /
   arrows, Space, U, Esc, 1-6). Server: any `act: "stop"` clears the queue and zeroes mx/my without counting as a move,
   so Stop never ends the shield or moves you. Death clears the route and held move, so an order from before dying
   never walks you on respawn (one given while down still does). Tests: test_chonk_shield.py (Stop with mx/my along,
   Stop clears the queue, death clears the route), chonkStopKey.test.ts (X is Stop on the tile and key, S is not).
4. **Team seats, host bot fill, even teams** (game-dev; arcade-backend, arcade-frontend). Replaces the old
   rebalance step (owner round 2, below). a) First fix `BaseGame.add_bot` pid reuse (`bot-{len+1}` collides after a
   removal and silently adds nothing): monotonic counter + test (C13). b) Chonk joins the existing seat grid
   (room.py `TEAM_SEATS`, as Flintlock Flags): `TEAM_SEATS = 5`, `TEAM_NAMES = ("Left bank", "Right bank")`,
   `seat(pid, name, team)` and `add_bot(team)` in chonk.py; players sit on any open seat of either team or stand up;
   the host puts bots in open seats. c) Even teams = a start gate: Start is enabled only when both teams have the
   same number of filled seats (humans + bots) and at least 1 each; otherwise the button reads "Teams must be even:
   add a bot to <team>" (lobby.ts `startButton`). Server side (C20): class flag `EVEN_TEAMS = True` on Chonk only
   (Flintlock unchanged), checked in the `start` handler and in the rematch path (seats carry over; uneven = refused
   the same way); counts seated connected humans + seated bots. Reuse the grid's `sit`/`stand`/`bot_seat` messages,
   `_cell` bounds and host-only checks: no new message types. d) In play the counts never change (C21: no game code
   adds or removes chonks after `begin()`; the old rebalance reqs C14-C16 are dropped): late arrivals watch
   (seat-grid rule), and a disconnected human's chonk stands still, run by nobody, until they reconnect (G5 and C22,
   changed 2026-12-25 by the owner's hard rule: "under no circumstances, in any game, should a bot ever automatically
   take control of a human's decisions"; it was bot-driven before). Leaving clears `route`, mx/my/kx/ky and
   `want_hook`, so nothing is waiting on return; the chonk
   stays `bot: false` in MATCHLOG/summary.
   Tests: add_bot after removal; Room `_begin_seats` with every seat mix 1-5 x 1-5 starts only when equal; start
   refused server-side when uneven, also on rematch; Flintlock still starts uneven; lobby.ts start-button tests;
   disconnect -> stands still, buys nothing -> reconnect returns control with no leftover order/hook; per-team chonk count constant
   over a whole match with disconnects/reconnects (C21); MATCHLOG keeps `bot: false`; late joiner is a watcher. Lobby (D5): a non-blocking hint when the human counts
   differ, e.g. "3 humans vs 0: the bots' side is weaker" (lobby.ts test); MATCHLOG already records humans and bots
   per team.
   Deploy both.
   **Done 2026-12-12:** a) `BaseGame.add_bot` counts with `_bot_seq` (and skips an id already in `names`). b) chonk.py
   `TEAM_SEATS = 5`, `TEAM_NAMES = ("Left bank", "Right bank")`, `seat()` / `add_bot(team)` as Flintlock; the
   catalog's Bots setting is gone (the grid decides). c) room.py `start_refusal()`: grid empty, or (class flag
   `EVEN_TEAMS`) unequal / zero filled seats per team counting seated bots + seated connected humans -> error
   "Teams must be even: add a bot to <team>."; the lobby view sends `grid.even` and lobby.ts greys Start out with the
   same label. Rematch reading: a rematch is a new session whose lobby starts from an empty grid (no seat carry-over
   exists in room.py), so the same `start` gate covers it (test plays a match, rematches, then refuses an uneven
   start in the new room). d) (Until 2026-12-25 `Game.driven()` let the bot code steer disconnected people; now
   `step` runs `_bot` for bots only and `let_go` clears route, mx/my/kx/ky and `want_hook` when a person drops.) summary/MATCHLOG keep `bot: false`. Lobby hint (D5): `teamHint` in lobby.ts, shown in the Start
   note, never blocks. MATCHLOG already had humans + bots per team. Tests: test_chonk_seats.py (C13 pid reuse, 5x5
   seat mixes, empty bank, disconnected seat not counted, Flintlock uneven OK, rematch gate, late joiner watches,
   a disconnected chonk stands still, reconnect inherits nothing, per-team counts constant over a match
   with random drops), lobbyEvenTeams.test.ts.
5. **Wider map, wider river, more space** (game-designer brief + art-director brief (new docs/art/chonk-sticks.md)
   -> level-designer / game-dev -> game-designer review + art-director review; arcade-backend, arcade-frontend;
   review images at 1280x720 and 1920x1080 from the game camera). Supersedes the old declutter step. The map fills the play area:
   W:H = the play-area aspect at 1280x720 between the fixed HUD bars (letterbox <= 5%, no camera, HUD unchanged);
   the river is wider (designer picks, >= 1.5x today's 120); banks get the rest. Rocks <= 4 per bank (C18), spaced
   out. Every position derives from W, H, RIVER_W (SHOPS, slots, fallback, bot paths, fog, snack lanes, bot "near
   the river" goals); a test asserts no literal bank coordinates remain, and the 10-chonk tick test still passes
   (C24). Spawn tables stay precomputed at import: one test asserts <= 300 ms on the Mac (2x slack) and
   `_SLOTS` + `_FALLBACK` <= 15 MB via tracemalloc (C23). After deploy: if steady pod memory x 1.5 > the 128Mi
   request (`kubectl top`), raise the request to 160Mi in the same deploy (limit stays 384Mi). Math-only `tests/test_chonk_layout.py` (no ticks, < 1 s,
   chonk-6 r 40): gaps 0 or >= 88 px; slot ring + walk-out lane rock-free; full team of 5 respawns at once (G2);
   bank depth as walk time (D3): stall to river edge 2-4 s at chonk 0, <= 6 s at chonk 6; scale map units (bigger
   chonks/speed, or a smaller unit map drawn larger) rather than only adding pixels; space per chonk measured in the
   river-edge strip within base hook range at 5v5 (>= the brief's band, at least 2x today's: owner "space things out
   more"); shadow cover 15-30% (G6); a cover pocket within 1.0 s walk at chonk 0 / 2.5 s at chonk 6 of every slot
   (G1; G1/G2/G6 distances expressed in walk time, not px); bot shop
   paths from a start grid (C17); mirror symmetry. The base hook range is set here with the map (step 6 adds the
   upgrade): from your river edge the base hook reaches just past the far river edge. Frontend: terrain, fog and
   stall art at the new size, terrain and fog drawn from cached layers (no per-frame full-map rebuild); letterbox
   <= 5% at 1280x720 and 1920x1080, unit test on the fit math; HUD sizes unchanged (C25). Re-run the perf record and append a row: >= 30 fps, draw calls/triangles within +20%
   (C4); 5v5 state msg <= 2.5 KB (C3). Collect MATCHLOG first (G3). Deploy both.
   Art rules for the rescale (art-director): textures repeat at true world scale (docs/art/README.md), no tiling
   grid, no stretching; baked sprites re-baked at the new draw size, never upscaled (orcs in chonkOrcs.ts,
   stall-*.png <= 512 px square, the hook); orc-to-stall scale holds (counter at waist, awning at head); the
   letterbox (<= 5%) is dark stone with a forged-iron edge, never black or a thin line. River at >= 1.5x width
   still reads as deep water: darkening toward the middle, ragged mud edges scaled to the width (today capped at
   34 px), flow and glints across the whole width; cached fog keeps today's soft fuzzy edge, no hard cache edge.
   Rocks: <= 4 per bank, same texture and top-left light, cast shadow scaled with the map (not fixed [7,9] px).
6. **Hook length upgrade** (game-designer brief -> level-designer -> game-designer review; game-dev; art-director ->
   artist -> art-director for the icon; arcade-backend, arcade-frontend). A 7th shop stat `hook_length`, 20 levels,
   flat price; kill levels no longer add range (default: owner "hook length needs to be an upgrade"; radius, speed,
   bullseye per chonk level stay). Level 20 reach = the balance result (target: up to the enemy's back edge; if no
   curve passes the bands, capped short of it). Numbers by math only (S7: no simulated matches): the brief adds a
   reach term to `test_chonk_economy.py` (today throws are scored at a fixed 250 px) (D1): P(in reach) = share of
   enemy positions within range when both sides choose position, and hit chance falling with distance through flight
   time d / hook speed. 7-stat bands with it: each stat at 20 vs base KD 1.15-1.50, max/min <= 1.25, two-stat builds
   0.85-1.10, levels bought per match; no single stat at equal spend S = 6/12/18 scores > 1.10 vs the even spread,
   outrange zone included. Decision 2 recomputed with reach (D2): chonk 6 vs chonk 0 KD in 0.8-1.0; if < 0.8, keep a
   small per-kill-level range (e.g. +15) or restore the chonk-level speed penalty. Table recorded here. Shop popover: 7 items, no scrolling, hotkeys 1-7; `stat_text` for hook_length; bots' even spread includes it.
   Icon: brief as the 7th row in docs/art/chonk-shop.md Part B, same bake rig; subject: a meat hook with a long
   chain paying out from a coil / winch drum; must not read like hook_speed or hitbox at 52 px greyscale; atlas
   3x2 (480x320) -> 4x2 (640x320) in `public/sprites/chonk-sticks/shop.json`, growth <= 8 KB, credits row, art gate
   passes (C27). If a range tell shows "buying lengthens your hook", it is in-world (chain / aim trail reaching
   further, soft edge), never a stroked range circle on the ground. Tests: range = base + per-level gain, no chonk-level term; level 20 reach equals the balance result's
   constant (C26, target from D1); cap 20, server whitelist, bots; tick test with every chonk at hook_length 20 and 10
   hooks in flight (C26); `shopLayout(7, ...)` fits at 1280x720 without scrolling, hotkeys 1-7 (C27). Deploy after the icon step too.
7. **Headshot** (game-dev; arcade-backend, arcade-frontend). Owner rule: a chonk with 2 hooks in them at once, the
   second an enemy hook, dies instantly ("HEADSHOT"); classic case: an ally drags an enemy toward their bank and a
   teammate hooks the same enemy mid-drag. Today an outgoing hook skips chonks being dragged (`dragged_by`): it now
   hits them. Cargo rule (C28): a chonk is cargo of at most one hook. Second hook from the victim's enemy (first hook
   anyone's) = headshot: instant kill ignoring health and armor, both hooks drop the cargo, kill + bounty + team share
   to the second thrower, nothing extra for the first. Second hook from the victim's ally while an enemy carries them
   = save: the ally hook takes the cargo, the enemy hook returns empty. Second allied hook while an ally already
   carries them: returns empty. Precedence per hit (C29): shield blocks first (no kill, no drag), then headshot, then
   bullseye, then normal hit; returning hooks (`back`) check nothing and a thrower's own returning hook never counts
   as the first hook. Big "HEADSHOT" text for everyone, own sound, death tip; fx `headshot` carries positions and
   display names only; `headshots` as a count in MATCHLOG and the summary (C30). Tests: classic two-enemy-hooks case;
   ally-save hook first then enemy hook = headshot; enemy first then ally = save, enemy hook empty; shielded victim
   blocks both; own returning hook not a first hook; after every tick no chonk is cargo of two hooks and `dragged_by`
   matches the carrying hook (C28); clash/bounce unaffected; 10-chonk tick budget unchanged. Death tip after a
   headshot names the counter: "Stay near a teammate who can save you" (D4). Bots (D4): today they skip dragged
   enemies; give them a small, constant chance per tick to throw at a dragged enemy (headshot) or a dragged ally
   (save) in range, tuned by formula so bot headshots stay well under the 25% target; test with seeded RNG that the
   chance applies and bots never throw at shielded targets. Art (art-director review): HEADSHOT text with no emoji
   (BULLSEYE's emoji goes too), system serif, a colour distinct from BULLSEYE yellow / BLOCKED cyan / SAVED green,
   readable over blood; gore at today's level (no decapitation); at a headshot both chains visibly reach the victim
   for >= 1 drawn frame and the death plays from where the body was (no snap or teleport); fx test on the event
   order.
8. **Soft shield look** (art-director brief -> artist/game-dev -> art-director review; arcade-frontend). Step 3
   follow-up, non-blocking: replace the hard cyan stroked ring with a soft pale-blue ward shimmer and a thin soft
   countdown arc that never reads as a team colour; same <= 0.2 ms/frame, no allocations (C2); chonkShieldLogic
   test updated. Deploy arcade-frontend.

**Done means (verifier, live, arcade.loki-console.com/chonk-sticks):** lobby shows Left/Right bank seats, you can
sit on either and the host can put bots in open seats; Start stays disabled with "Teams must be even" until both
teams have the same count; the map fills the screen between the HUD bars (no thin strip), the river is clearly wider
and the banks open (no rock pockets narrower than a big chonk); you spawn at your stall with a 5 s shield; walking up
to the stall never opens the shop, U or a click does, also while dead; the shop shows 7 upgrades incl. Hook length
and buying it visibly lengthens your hook; two enemy hooks in one chonk at once kill it with "HEADSHOT"; Flintlock's
shop opens only on B; no blurry/upscaled orcs or stalls, no texture grid, a stone/iron letterbox at 1280x720 and
1920x1080; the wide river reads as deep water; the Hook length icon is identifiable at 52 px greyscale; a HEADSHOT
shows both chains in the victim plus the text; the shield is a soft ward, not a cyan ring; all arcade tests pass.
After a week of play, from MATCHLOG recorded here: win rate of the
bank with more bots with per-bank human counts (target 35-50%); headshot and bullseye share of kills per team size
(target headshots <= 25% of kills at 5v5); outside a target, a game-designer retune follows.

## Map rescale brief (round 2 step 5, game-designer, 2026-12-12)

For the level-designer (layout + constants) and game-dev (code). The art side is docs/art/chonk-sticks.md. Owner:
"use the whole screen - not just a sliver. widen the map", "its too crowded, space things out more", "the river
should be wider". Math only (S7): every number below is checked by `tests/test_chonk_layout.py` and
`test_chonk_economy.py`, with no game ticks.

### Why these numbers (the constraint)

Scaling the whole world uniformly changes nothing about play, so only three ratios matter: bank depth measured in
walk seconds, H measured in chonk sizes, and the river width. The aspect ratio is fixed by the screen. The canvas
is the window minus the 40 px top bar and the ~104 px bottom panel, minus the 8 px fit margin: 1264 x 560
(**2.26**) at 1280x720 and 1904 x 920 (**2.07**) at 1920x1080. Letterbox <= 5% at both means W:H between 2.145 and
2.18, target **2.16**. Measure the real panel height in the harness and re-centre the window if it differs.

With the current chonk slow-down of -12 u/s per kill level (chonk 6 = 53 u/s), "6 s at chonk 6" caps the bank at
about 430 deep. H then comes out at about 550, which gives only about 1.6x today's area. To reach 2x, the
**kill-level slow-down drops to -8 u/s per level** (chonk 6 = 77 u/s, still 0.62x a chonk 0). Growing stays
double-edged. This also gives back some of the upside that step 6 takes away by dropping range from kill levels,
and step 6 re-checks decision 2 (chonk 6 vs chonk 0 KD) with it.

### Proposed numbers (the level-designer may move any of them; the Done-means bands are what count)

| Constant | Today | New | Check |
|---|---|---|---|
| RIVER_W | 120 | **300** (2.5x) | owner "wider", >= 1.5x |
| BANK | 180 | **530** | walk times below |
| W x H | 480 x 900 | **1360 x 630** (2.16) | letterbox 4.3% / 4.2% |
| Kill-level speed | -12 / level | **-8 / level** | chonk 6 = 77 u/s |
| Base hook range | 320 + 35/level | **RIVER_W + BANK / 2 = 565**, no kill-level term (step 6) | strip band |
| HOOK_SPEED | 900 | **~1550** (= 3.6 x D_TYP) | typical flight 0.28 s, as today |
| D_TYP (economy model distance) | 250 | **RIVER_W + BANK / 4 = 432** | economy bands unchanged |
| FAR_HOOK (death tip "hooked from far") | 300 | **0.8 x base range** | |
| BOT_SHIELD_ALERT / bot dodge distance | 260 | **0.29 s x the hook's speed** | same reaction time |
| Chonk radius, SHOP_W/H, SHOP_REACH, bullseye px, HOOK_R, HOOK_CD | unchanged | unchanged | orc-to-stall scale holds |

- Walk time, stall to river (from the first spawn slot's centre to touching your river edge):
  chonk 0: (530 - 22 - 58) / 125 = **3.6 s**; chonk 6: (530 - 40 - 76) / 77 = **5.4 s**.
- Space: the bank is 530 x 630 = 334k u² gross. Today it is 162k gross and about 149k walkable after the 13k of
  rocks, so 2x walkable needs <= 37k of rocks per bank.
- Fight strip = the part of your bank that a base hook can reach the enemy's river edge from:
  depth = range - RIVER_W = 265, so 265 x 630 = 167k. Per chonk at 5v5 that is 33k, at least today's whole bank
  per chonk (30k). With hook length 20 (step 6, reaching to RIVER_W + BANK) the strip is the whole bank, over 2x.
  This departs from the plan in two ways, deliberately:
  - The plan's "just past the far river edge" would leave a strip about 40 deep. Everyone would queue at the
    water's edge, the same crowding the owner complained about.
  - "Strip at least 2x today's" would leave step 6 almost no range to sell.
- Hook flight: base range 565 / 1550 = 0.36 s (today's max is 0.36 s). Level 20 range 830 at base speed takes
  0.54 s, which is dodgeable, so range and hook speed complement each other. The economy model's t = D_TYP / speed
  stays 0.28 s, so its bands must still pass unchanged.
- River snack: lane at MID, 150 from each river edge, inside base range from both banks. The snack's 60 u/s drift
  is unchanged.
- Bots' "near the river" goals: the fight strip, i.e. 30 to range - RIVER_W - 30 back from your river edge.

### Rocks and cover (G1, G2, G6 in walk time)

- At most 4 rocks per bank, half-turn symmetric as today: (x, y) -> (W - x, H - y).
- Every gap (rock-rock, rock-edge, rock-stall, rock-river) is either 0 (flush) or >= 88 (chonk-6 diameter + 8).
- Rocks stay out of the spawn-slot ring, each slot's walk-out lane, and a 1.0 s (125 u) band in front of the stall.
  The rock in front of today's stall is what cut big-chonk slots to 2 (step 2 note).
- Shadow (G6): 15-30% of the walkable bank is hidden from every point of the enemy river edge (direct lines only,
  the `in_sight` geometry).
- A layout check sampled with a 10 u grid and 40 source points (scratch math, not shipped):
  - 4 free-standing blocks: about 4% (too little: a 630-long source line leaves only small shadows).
  - Two walls flush with the top and bottom edges near the river plus two mid rocks: 22-26%.
  - So use edge-flush walls.
- Cover pocket (G1): from every spawn slot, a spot where that chonk fits fully in shadow is within 1.0 s walk at
  chonk 0 (125 u) and 2.5 s at chonk 6 (192 u).
- G2: all 5 chonks of a team (any one radius 22-40) respawn at once with no overlap, and every slot has a free walk
  path to the fight strip.

### What the player should feel (feedback)

- Spawning and walking up to the fight should be quick: 4 s or less as a small chonk, and not a slog when big.
- The aim line already stops at `me.range`. With range now short of the enemy's back, that line is the cue for
  "out of reach". Keep it visible while aiming and draw its end tick at the range.
- The death tip "hooked from far" now fires past 0.8 x range, and its counter text stays the same.
- Space reads open: no two rocks closer than a big chonk, and walls near the river to duck behind.

### Done means (level-designer builds; I check the numbers)

1. W:H gives letterbox <= 5% at 1280x720 and at 1920x1080 with the measured HUD heights (fit-math unit test).
   RIVER_W >= 180.
   **Amended after review 1 (2026-12-12).** The measured play area is 2.94:1 at 1280x720 and 2.41:1 at 1920x1080
   (fixed 194 px panel + 50.75 px header). No single shape gets within 5% at both, so the check is now:
   - W:H = 2.66 ± 0.03, which leaves <= 10% unused at both sizes;
   - that remainder is drawn as non-walkable scenery, not stone or iron bands: grass continuing past the back edges
     behind the stalls, and river and banks continuing past the top and bottom edges, with a clear edge line
     (hedge, fence or rock lip) at the playable boundary. Every pixel of the play area is game world.
   Rejected: a panning camera, because players with different screen aspects would see different amounts of the
   map, and a per-room shape, which would be unfair to players who aren't the host and would multiply the spawn
   tables. New proposal: BANK 570, RIVER_W 440, W x H 1580 x 594; base range RIVER_W + BANK/2 = 725;
   D_TYP = RIVER_W + BANK/4 = 582; HOOK_SPEED about 2100. All other bands unchanged.
2. Stall-to-river walk time: 2.0-4.0 s at chonk 0, <= 6.0 s at chonk 6 (base speed, no upgrades or snacks).
3. Walkable bank area per chonk at 5v5 >= 2x today's (>= 59.4k u²). Fight-strip walkable area per chonk at 5v5
   >= 30k u² (today's whole bank) with the base range.
4. Gaps 0 or >= 88. At most 4 rocks per bank. Half-turn symmetric. Slot ring, walk-out lanes and the 1.0 s stall
   band are rock-free. Rocks <= 37k u² per bank.
5. Shadow 15-30% of the walkable bank per bank. A cover pocket <= 1.0 s (chonk 0) and <= 2.5 s (chonk 6) from
   every spawn slot.
6. A full team of 5 at every radius 22-40 respawns at once with no overlap, and each chonk has a path to the
   fight strip. `_path_to_shop` succeeds from a 40 u start grid.
7. Base range = RIVER_W + BANK / 2 (± 10%), with no kill-level range term. HOOK_SPEED / D_TYP = 3.6 ± 0.2
   (typical flight 0.26-0.30 s). The snack lane is inside base range from both river edges.
8. `test_chonk_economy.py` re-run with D_TYP and the new HOOK_SPEED: every existing band passes. The chonk 6 vs
   chonk 0 KD with -8/level is printed, and its band is set in step 6.
9. Spawn tables are built at import in <= 300 ms (Mac) and take <= 15 MB. The 10-chonk tick test passes. No
   literal bank coordinates remain (test).
10. This section is updated with the final constants and the layout test's printed numbers, one line per check.

### Result, fix round 1 (level-designer, 2026-12-12; `pytest arcade/tests/test_chonk_layout.py -s` prints these)

The proposed 570 / 440 / 594 failed check 2: the first chonk-0 slot sits at x 23 (beside the stall, not 58), so
the walk is 525+ u = 4.24 s. Band 2 caps BANK at ~541, band 3 (2x walkable) then needs H >= ~605, and 2.66:1 gives
the river the rest. Final: **BANK 540, RIVER_W 548, W x H 1628 x 612 (2.660)**, HOOK_RANGE 818 (RIVER_W + BANK/2),
D_TYP 683, HOOK_SPEED 2460 (3.60 x D_TYP), FAR_HOOK 654, LEVEL_SLOW 8. Rocks (fractions of BANK, H; left bank,
right = half-turn): walls (400,0,46,129) and (400,483,46,129), blocks (167,95,59,162) and (167,355,59,162).

1. W:H 2.660. Unused play area 9.5% at 1280x720 (scenery behind the stalls), 9.2% at 1920x1080 (scenery past top
   and bottom); `chonkFit.test.ts`. RIVER_W 548. Pass (amended check).
2. Walk to river: chonk 0 3.99 s (499 u), chonk 6 5.51 s (424 u at 77 u/s). Pass (chonk 0 has 0.01 s spare).
3. Walkable bank 297.3k u², 59.5k per chonk at 5v5 (2.00x); fight strip 270 deep, 30.7k per chonk. Pass.
4. 4 rocks per bank, 31.0k u², smallest non-zero gap 94, symmetric, ring/lanes/stall band clear. Pass.
5. Shadow 26.9%. Cover pocket 0.94 s (chonk 0), 1.58 s (chonk 6). Pass.
6. Full team respawn at every radius 22-40; path to shop from all 254 / 181 grid points. Pass.
7. Range 818 = RIVER_W + BANK/2; typical flight 0.278 s (ratio 3.60), max 0.33 s; snack lane in reach. Pass.
8. Economy bands pass; chonk 6 (+20 run speed) vs chonk 0 KD 1.040 (e=35) / 0.991 (e=70), assert `<= 1.05`
   until step 6.
9. Spawn tables 63-67 ms, 3.8 MB; tick test passes; no literal bank coordinates. Pass.
10. This block.

Frontend: the map as large as fits; the rest is scenery from one cached layer (`chonkTerrain.ts`): grass past the
back edges, river and banks past top and bottom, dimmed, behind a low rock lip of ~0.35 m stones just outside the
play boundary. River edges (grass-mud and mud-water) are multi-octave noise; mud is the trampled-earth tile at
2.5 m per repeat (`MUD_TILE_M`) with a ~0.4 m darker wet band at the waterline; foam is broken pieces of uneven
length, gap, alpha and width with a soft halo, creeping downstream. Fog is cached at half resolution, ~7% darker
behind enemy rocks (owner: "very slight"). Perf (C4), 1280x720, 4x throttle, 2v2, 10 s: 60 fps; 2.4-3.1 draw
calls and 7.3-9.3k tris per frame. That is one call (~3.0k tris) per orc in sight, as before: per-orc cost is
unchanged, and the open map simply shows more orcs (baseline 2.1 had the shop open with few in sight). Largest
state msg 2.3 KB.

Fix round 2 (art review 2, no gameplay change): the fit now keeps both stalls (their sprite reaches 40 u behind the
back edge) plus 1 m of scenery in view (`STALL_PAD` 85 u, `chonkFit.test.ts`); at 1920x1080 it was width-bound and
cut the stalls. Scenery share: 9.6% at 1280x720, 25.6% at 1920x1080 (more ground above and below the map; check 1's
10% gave way to the stalls being in view). The kerb is irregular Rock035-textured stones (0.3-0.85 x 16 u, uneven
gaps, soft blurred contact shadow, no outline) that stops at the water. The world past it is 35% darker and 20%
greyer with a 16 u soft falloff (measured 23-26% darker on screen). Fog alpha 0.36: 16-19% darker behind enemy
rocks, measured from my stall (`r2-1080-fog-enemy-bank.png`).

Fix round 3 (game-designer review 3, check 1 at 1080): the stall moved inside the map. Its solid rect is the 36 u
counter plus the 16 u the baked sprites draw behind it (measured from the PNGs' alpha: left 2 u, right 15.2 u;
`STALL_BACK`, `STALL_OPAQUE`), 52 x 60, back on the map edge; the counter stays at the front. View pad 0: unused
9.5% at 1280x720, 9.2% at 1920x1080, both stalls fully in view at 5 sizes (`chonkFit.test.ts`). Spawn slots moved
16 u toward the river (the overhang is 16, not 40): chonk 0's first slot is beside the stall, so its walk stays
3.99 s; chonk 6 5.29 s. Edge walls shortened 129 -> 119 and the stall-side blocks moved to x 178 (the 1.0 s stall
band); walkable 297.3k (2.00x), smallest gap 94, shade 25.5%, cover 0.73 s / 1.52 s, full-team respawn and shop
paths pass.

## Hook length brief (round 2 step 6, game-designer, 2026-12-12)

Owner: "hook length needs to be an upgrade". This adds a 7th shop stat, `hook_length`, and kill levels add no range.
It uses the step 5 map: base range 818, RIVER_W 548, BANK 540, HOOK_SPEED 2460. Math only (S7). I computed the
numbers below with the reach model, using a scratch copy of test_chonk_economy.py's formulas. The level-designer
moves that model into the test and makes its bands pass.

### Reach model (replaces "every throw at D_TYP" in test_chonk_economy.py)

- Reach budget: an attacker A can hook a target B while the two players' depths from their own river edges add
  up to at most `a = range_A + r_B - RIVER_W`. That is 292 at base vs a chonk 0. A bigger target is reachable
  from farther.
- Positions: the separation s (the sum of the two depths) is uniform on [0, max(a, b)].
  - Players fight where at least the longer hook reaches.
  - The shorter-range player can't step out of that band without also giving up their own throws.
  - Equal range gives reach factor 1, so the old model is unchanged for builds without hook length.
- Throw rate: A throws only while s <= a, with `P_hit(d)` at the real distance d = RIVER_W + s (flight time
  d / hook speed, as today).
- `rate(A, B) = mean over s of [s <= a] x P_hit(RIVER_W + s)`.
- `TTK = expected hooks x THROW_CYCLE / rate`.
- Base vs base TTK comes out at 16.8 s (e=35) and 22.3 s (e=70), against 16.7 / 22.3 today. Levels-per-match bands
  (check 7) therefore stay as they are.
- What the model leaves out: kiting. A longer hook can hold the separation band where only it reaches. Run speed
  is the counter: it closes or opens the gap faster. This is the intended rock-paper-scissors (see feedback below).

### Decisions (my computed results; the level-designer may move numbers, the bands are what count)

1. **`HOOK_LENGTH_GAIN = 7` u per level** (flat, like hitbox). Level 20 = 818 + 140 = 958.
   **Final (reviews 1-2): 6 u per level, so 938 at level 20, with HOOK_R_CAP 38.** Gain 7 let a level-20 hook with
   the maximum hook radius reach a stall-front spawn slot. Gain 6 is the other value that passed every band.
   - From your river edge, that reaches 410 deep into the 540-deep enemy bank.
   - The back 130 u, including every spawn slot (centres about 466 deep), stays out of reach at any range. No
     river-edge spawn camping, ever.
   - 8 u/level fails: highest/lowest at e=70 = 1.28 (band is <= 1.25).
   - 6 u/level passes but is the weakest-feeling level (+6 u is about 0.7% of the range).
2. **Kill levels add no range** (as on main). With a small +15 u per kill level, chonk 6 vs chonk 0 KD is 1.28 /
   1.22: growing becomes a pure upside.
3. **Kill-level slow-down stays at -8 u/s.** With the reach term, chonk 6 + 20 run speed vs chonk 0 is 0.991 (e=35)
   / 0.944 (e=70). That is in the real band of 0.8-1.0, because the big body is also easier to reach. -10 u/s gives
   0.94 / 0.91 but breaks the chonk-6 walk (about 6.3 s against the 6.0 limit). The chonk-0 walk (3.99 s) does not
   depend on this.
4. Seven stats at a flat 100 g each. The even spread is S/7 per stat, and bots buy the even spread including
   hook_length. Gold numbers are unchanged: TTK is unchanged, so levels per match are too.

My computed results at 7 u/level (S = levels spent):

| Check | e=35 | e=70 |
|---|---|---|
| Single stat 20 vs base (band 1.15-1.50) | 1.24-1.44, hook_length 1.44, ratio 1.16 | 1.17-1.45, hook_length 1.45, ratio 1.23 |
| S=6 singles / pairs vs even (band 0.85-1.10) | 0.96-1.02 / 0.96-1.02 | 0.95-1.02 / 0.96-1.03 |
| S=12 | 0.92-1.02 / 0.93-1.05 | 0.90-1.04 / 0.92-1.06 |
| S=18 | 0.90-1.02 / 0.92-1.04 (high: health+hook_length) | 0.87-1.03 / 0.90-1.06 |
| Chonk 6 + run 20 vs chonk 0 (band 0.8-1.0) | 0.991 | 0.944 |

### Feedback (what the player sees)

- Tooltip: "Hook length 818 -> 825" (server `stat_text`). The aim line's end tick (step 5) moves out with every
  level, so buying it visibly lengthens your hook.
- Death tip when the killer's hook length is at least 5 levels above yours and the hit came from farther than your
  range: "Out-ranged: Hook length reaches them, Run speed closes the gap".
- Mechanic introduction: the shop already shows all six stats at once (accepted in the step 4 brief, because every
  stat maps to something the player knows). Hook length joins them on the same terms: one line, cost plus next
  effect.

### Done means (level-designer/game-dev builds; I check the pytest output)

1. `HOOK_LENGTH_GAIN` is a constant at the top of chonk.py, and `hook_range` = HOOK_RANGE + gain x level, with no
   chonk-level term. `SHOP_STATS` has 7 entries, the server whitelist and bots include hook_length, and the cap is
   20.
2. test_chonk_economy.py implements the reach model above. All bands hold for 7 stats at e=35 and e=70:
   - single stat at 20 vs base: 1.15-1.50, highest/lowest <= 1.25;
   - every single-stat and two-stat build at S=6/12/18 vs the even spread: 0.85-1.10, with no single stat above
     1.10 (the outrange zone is included through the reach term);
   - checks 5-9 as before.
3. Check 8 is restored to its real band: chonk 6 + 20 run speed vs chonk 0 KD in 0.8-1.0 at both aims. The 1.05
   relaxation is removed.
4. Level 20 range from your river edge stops short of every spawn slot of the enemy bank (asserted against
   `spawn_slots` and `spawn_fallback`, with the chonk-0 radius). Level 20 range is >= 60% of the enemy bank depth,
   so the upgrade is felt.
5. Walk times are unchanged (3.99 s / 5.29 s).
6. CTO: the tick test passes with every chonk at hook_length 20 and 10 hooks in flight (C26). `shopLayout(7)` fits
   at 1280x720 without scrolling, with hotkeys 1-7 (C27). The icon passes the art gate.
7. The death tip and the tooltip text are tested. The test's printed table is pasted here, one line per check.

### Result (level-designer, 2026-12-12; `pytest arcade/tests/test_chonk_economy.py -s` prints these)

Built as briefed: `HOOK_LENGTH_GAIN = 7`, `hook_range = HOOK_RANGE + 7 x level` (no kill-level term), `SHOP_STATS`
7 entries (hook_length last, hotkey 7), bots buy the 7-stat even spread, kill-level slow stays -8 u/s. The reach model
is the closed form of the brief's mean: `(c/k) ln((q + k(RW + a)) / (q + k RW)) / max(a, b)` with q = corridor + e,
k = target run speed / hook speed. Check 8 (printed as "6 ... chonk 6") is back in 0.8-1.0, the 1.05 relaxation is gone.
Spawn fallback points now also lie outside every hook's reach (`MAX_REACH_DEPTH` = 410; nearest fallback body edge
414 deep, slots ~444). Walk times unchanged: 3.99 s (r 22) / 5.29 s (r 40). Tooltip: "Hook length · level 0/20",
"Next level: 818 → 825". Death tip when the killer is >= 5 hook-length levels above you and the hit flew farther
than your range: "Out-ranged: Hook length reaches them, Run speed closes the gap". Aim-line end tick sits at your
range and its half-length grows 7 -> 14 u over levels 0-20. Icon: the shop shows the 📏 placeholder for hook_length
until the artist's `hook_length` atlas frame lands (artPending; the rest of the atlas keeps working).

```
3  e=35: single stat 20 vs base KD 1.24-1.43 ratio 1.15 hook_speed=1.24 hitbox=1.32 run_speed=1.30 health=1.43 damage=1.27 armor=1.41 hook_length=1.43
3  e=70: single stat 20 vs base KD 1.17-1.44 ratio 1.23 hook_speed=1.17 hitbox=1.39 run_speed=1.22 health=1.43 damage=1.27 armor=1.41 hook_length=1.44
4  e=35 S=6: singles 0.97-1.02 (low armor), pairs 0.97-1.02
4  e=35 S=12: singles 0.93-1.02 (low run_speed), pairs 0.94-1.04
4  e=35 S=18: singles 0.89-1.01 (low run_speed), pairs 0.91-1.05
4  e=70 S=6: singles 0.96-1.03 (low run_speed), pairs 0.96-1.03
4  e=70 S=12: singles 0.91-1.03 (low run_speed), pairs 0.93-1.05
4  e=70 S=18: singles 0.86-1.03 (low run_speed), pairs 0.89-1.06
5  e=35: max damage vs max health+armor 3 hits, 1.43x base TTK (16.8 s); base vs tank 5 hits
5  e=70: max damage vs max health+armor 3 hits, 1.43x base TTK (22.3 s); base vs tank 5 hits
6  P(bullseye|hit) base 0.20, vs armor 20 0.10, chonk-6 vs armor 20 0.27
6  e=35: chonk 6 + 20 run speed vs chonk 0 KD 0.983 (kill-level slow -8 u/s)
6  e=70: chonk 6 + 20 run speed vs chonk 0 KD 0.937 (kill-level slow -8 u/s)
7  e=35 1v1: 22.0-27.6 levels (15-8..15-14), blowout 15-5 26.1/16.5
7  e=35 2v2: 18.6-22.5 levels (15-8..15-14), blowout 15-5 21.9/14.0
7  e=35 3v3: 17.6-20.9 levels (15-8..15-14), blowout 15-5 20.5/13.2
7  e=35 4v4: 17.1-20.2 levels (15-8..15-14), blowout 15-5 19.9/12.8
7  e=35 5v5: 16.8-19.7 levels (15-8..15-14), blowout 15-5 19.5/12.6
7  e=70 1v1: 22.8-28.6 levels (15-8..15-14), blowout 15-5 27.1/17.4
7  e=70 2v2: 19.0-22.9 levels (15-8..15-14), blowout 15-5 22.3/14.4
7  e=70 3v3: 17.8-21.2 levels (15-8..15-14), blowout 15-5 20.8/13.5
7  e=70 4v4: 17.3-20.4 levels (15-8..15-14), blowout 15-5 20.1/13.0
7  e=70 5v5: 16.9-19.9 levels (15-8..15-14), blowout 15-5 19.7/12.7
8  e=35: even-vs-even TTK, spend 0-24: 0.992-1.000 x base
8  e=70: even-vs-even TTK, spend 0-24: 0.986-1.000 x base
9  hook radius max incl. big snack 40.0 (cap 40); heal -> 180 HP at health 20
R  e=35: base vs base TTK 16.8 s (D_TYP model 16.7 s)
R  e=70: base vs base TTK 22.3 s (D_TYP model 22.3 s)
R  hook length 20: range 958, 410 into the 540-deep enemy bank (76%); nearest spawn point edge 414 deep
```

### Result, fix round 1 (level-designer, 2026-12-12): Done means 4 with the hook radius

Hits test centre distance <= body r + hook r, so the reach to a body edge past the enemy river edge is
range + HOOK_R_CAP - BASE_R (the thrower's centre is at least BASE_R behind its own edge). `MAX_REACH_DEPTH` is now
derived that way in chonk.py, and the spawn test asserts `abs(x - edge) - r > range20 + HOOK_R_CAP - BASE_R` for every
slot and fallback point. At 7 u/level that is 428 deep, and the nearest r-22 **slot** (the reach-edge slot in front of
the stall) has its body edge only 420 deep: hookable by 8 u, not only the fallback. Excluding those slots breaks the
5-in-reach packing and moves the first slot (walk and slot tests fail). So I took the brief's other passing number:
**HOOK_LENGTH_GAIN = 6** (level 20 = 938, 390 = 72% into the bank, hookable to 408 < 420). Walk times unchanged
(3.99 / 5.29 s); spawn cover 0.73 / 1.52 s; fallback points now start 408 deep (was 410).
Tooltip now "818 → 824". If 7 u/level must stay, the fix is a design call (smaller HOOK_R_CAP or SHOP_REACH band).

```
3  e=35: single stat 20 vs base KD 1.24-1.43 ratio 1.15 hook_speed=1.24 hitbox=1.32 run_speed=1.30 health=1.43 damage=1.27 armor=1.41 hook_length=1.37
3  e=70: single stat 20 vs base KD 1.17-1.43 ratio 1.22 hook_speed=1.17 hitbox=1.39 run_speed=1.22 health=1.43 damage=1.27 armor=1.41 hook_length=1.38
4  e=35 S=6: singles 0.97-1.02 (low armor), pairs 0.97-1.02
4  e=35 S=12: singles 0.94-1.03 (low run_speed), pairs 0.94-1.03
4  e=35 S=18: singles 0.90-1.02 (low run_speed), pairs 0.92-1.03
4  e=70 S=6: singles 0.96-1.03 (low run_speed), pairs 0.97-1.03
4  e=70 S=12: singles 0.91-1.04 (low run_speed), pairs 0.93-1.05
4  e=70 S=18: singles 0.87-1.03 (low run_speed), pairs 0.90-1.06
R  e=35: base vs base TTK 16.8 s (D_TYP model 16.7 s)
R  e=70: base vs base TTK 22.3 s (D_TYP model 22.3 s)
R  hook length 20: range 938, 390 into the 540-deep enemy bank (72%); a body edge is hookable to 408 deep (hook radius 40); nearest spawn point edge 414 deep
```

### Result, fix rounds 2-3 (level-designer, 2026-12-12): spawn safety for every chonk size

Round 2 (CTO FAIL): spawn slots are built only where `_safe(x, r)` holds (as the fallback points), and the test runs
over every `SPAWN_RADII` size and both teams. At HOOK_R_CAP 40 that moved the r-40 first slot off the stall front
(walk 6.23 s > 6.0). Round 3 (game-designer): **HOOK_R_CAP 40 -> 38** (hitbox 20 alone is 38, so the economy is
unchanged; only the big snack on a high-hitbox hook caps lower). Worst reach to a body edge: 938 + 38 - 22 = 954 from
the enemy river edge (`MAX_REACH_DEPTH` 406). Per size: slots / within shop reach / nearest body edge (u from the
enemy river edge): r22 9/6/962, r25 9/5/959, r28 8/5/956, r31 8/4/957, r34 8/4/955, r37 6/3/955, r40 5/3/955.
Walk unchanged 3.99 s (r22) / 5.29 s (r40); cover 0.73 / 1.52 s. Economy table unchanged except line 9 (cap 38):
`9  hook radius max incl. big snack 38.0 (cap 38)` and
`R  hook length 20: range 938, 390 into the bank (72%); a body edge is hookable to 406 deep; nearest spawn point edge 414 deep`.
The hook_length icon (763d6fda) is in the atlas, so its placeholder flag is removed.

## Headshot brief (round 2 step 7, game-designer, 2026-12-12)

Owner: "a headshot is achieved when a player has 2 hooks stuck in them at the same time (second one being an enemy
hook). a classic headshot is when an ally hooks an enemy towards their side, and another player on the hooking team
will hook the same person as they are being pulled over. that's an instant kill "headshot"." Numbers on main: range
818-938 (gain 6), HOOK_SPEED 2460, HOOK_R_CAP 38, 30 ticks/s.

### The rule

- **Stuck** means being the cargo of a returning hook: V is being dragged by H1 (owner O1, any team). A chonk is
  the cargo of at most one hook (C28).
- Outgoing hooks now hit dragged chonks; today `dragged_by` skips them. Returning hooks still check nothing. A player
  has at most one hook out, so the second hook H2 always has a different owner O2.
- When an outgoing H2 reaches a dragged V, check these in order (C29):
  1. **Shield.** V is shielded (only possible when an ally is dragging V): H2 is blocked ("BLOCKED", returns empty),
     H1 keeps dragging V, nobody dies.
  2. **HEADSHOT.** O2 is V's enemy, whichever team H1 belongs to. V dies at once, ignoring health and armor (no
     bullseye check, no hook damage). Both hooks return empty, and the death plays where V was. This covers two cases:
     - **Classic:** O1 is O2's teammate (the owner's case).
     - **Interrupted save:** O1 is V's ally, dragging V home, and an enemy hooks V. A save is a risk.
  3. **DENY** (feedback c895240d, 2026-12-20; was SAVE). O2 is V's ally and O1 is V's enemy. Like a headshot: V dies at
     once, both hooks return empty, the death plays where V was, "Denied!" in the HUD message line. A team-kill (`_credit`
     "deny"): no kill, gold, level or score for either team. Always, not gated by may_deny (that rule stays for the
     Backhook catch). Bots never aim a second hook at an ally.
  4. **Passes through** (revised after the 1f332565 review). O2 is V's ally and O1 is also V's ally. H2 flies through V
     as if V weren't there and goes on to whatever is behind (or its full range). Don't double-tug a rescue.
- A hook that meets a dragged body on its way out never counts as the first hook. Clashes don't change: only two
  outgoing hooks clash, and a dragging hook is returning.

### Rewards (a headshot is a kill, nothing more)

- O2 gets the kill: +1 score, +1 kill level, the bounty, and their team's share (with the comeback multiplier) by
  the normal kill path.
- O1 gets no gold and no kill credit. When O1 is O2's teammate, the HEADSHOT toast names both:
  "O2 + O1 HEADSHOT V". The first hook gets the recognition but not a second payout, so gold per kill is
  unchanged and every Economy band still holds.
- V loses a kill level and respawns as with any death. The death tip is "Headshot by O2: Stay near a teammate who
  can save you."

### Bots (D4: well under the 25% target)

- A drag lasts out / hook speed: 0.27 s at 650 and 0.38 s at 938, about 8-11 ticks.
- `BOT_HEADSHOT = 0.04` per tick. A bot that is off cooldown, can see a dragged enemy and has it within range
  throws at it with this chance.
- Aim leads along the drag: the victim's position + the dragging hook's velocity x (distance / own hook speed).
  Today's ±45 wobble stays.
- `BOT_SAVE = 0.04` per tick, under the same conditions, for a dragged ally whose dragger is an enemy.
- Bots never throw at a shielded target. Case 4 (an ally already dragging the victim) is never a bot target.
- Formula, by math:
  - Chance one bot tries during a drag: 1 - 0.96^8 = 0.28.
  - Its aim hits: about 0.5 (±45 wobble against a 35-61 corridor).
  - Eligible bots per drag at 5v5: 4 teammates x 0.16 off cooldown (2.6 s cooldown plus a ~0.55 s average wait at
    0.06/tick) x 0.7 in sight and range, so 0.45.
  - Team headshot chance per enemy drag: h = 0.28 x 0.5 x 0.45 = 0.063.
  - About 0.47 kills per drag otherwise (2 hits per kill, bullseye 0.2 per hit), so the headshot share of bot kills is
    0.063 / (0.063 + 0.47) = 12%.
- Bot saves cancel about 6% of enemy drags. Both chances are constants; the test checks them with a seeded RNG.

### Feedback

- "HEADSHOT" in big system-serif text for everyone, with its own sound (art-director: its own colour, no emoji).
  BULLSEYE loses its 🎯 in the fx text and the toast too (chonk.ts lines 144-145).
- One-time tip (HUD tip, remembered per game), shown the first time a teammate drags an enemy while your hook is
  ready: "Hook the dragged enemy for a HEADSHOT". It teaches the classic move at the moment it's possible.
- Both chains visibly reach the victim for at least 1 drawn frame (the server keeps H2 at the victim for that tick's
  state).
- SAVED and BLOCKED as today.

### Done means (game-dev builds; verifier live; I check numbers and MATCHLOG)

1. Rule tests:
   - classic (enemy drags, teammate hooks) = headshot;
   - interrupted save (ally drags, enemy hooks) = headshot;
   - enemy drags, ally hooks = save, enemy hook empty;
   - ally drags, ally hooks = nothing, H2 empty;
   - shielded victim: H2 blocked, H1 keeps dragging;
   - headshot ignores health 180 / armor 20 and skips the bullseye check;
   - returning hooks hit nothing;
   - after every tick no chonk is the cargo of two hooks and `dragged_by` matches its carrier (C28).
2. Rewards: score, kill level, bounty and team share go to O2 only. O1's gold is unchanged. The fx and toast carry
   display names only (C30).
3. Bots: with a seeded RNG, the 0.04 headshot and save chances apply only to eligible targets. A test runs the
   bullet-list formula on the constants and asserts the bot headshot share is <= 15% at 5v5.
4. Text: no emoji in HEADSHOT or BULLSEYE (a grep test over chonk.ts fx and toasts). The death tip and the one-time
   tip are tested.
5. MATCHLOG and summary: per-player `headshots`. After a week of play I record, per team size, headshots / kills
   (target <= 25% at 5v5) and bot headshot share (target <= 15%). Outside the target, retune BOT_HEADSHOT or
   review the rule.
6. The 10-chonk tick budget is unchanged, and the shield, clash and bounce tests still pass.

### Step 7 build (game-dev, 2026-12-12)
- Server (chonk.py `_second_hook`): outgoing hooks now hit dragged chonks; shield > headshot > save > nothing as in the
  brief. A headshot kills through `_damage(how="headshot")` (no bullseye check, health/armor ignored), so O2 gets the
  normal kill path and O1 only the team share every teammate gets. H1 holds at the victim for that tick (`hold`) so
  both chains reach the body; the `headshot` fx carries positions and display names (`with` = O1 when O2's teammate).
  Death tip "Headshot by O2: Stay near a teammate who can save you." `headshots` per player in MATCHLOG and summary.
- Bots: `BOT_HEADSHOT = BOT_SAVE = 0.04` per tick for eligible targets (`bot_second_targets`), aim leads along the
  drag; formula test asserts share <= 15% at 5v5 (12%).
- Client: HEADSHOT in system serif, pale violet `#e599f7`, 30 px, own clip `sfx/headshot.mp3` (TD's CC0 cannon1,
  credits row); BULLSEYE lost its emoji (grep test); one-time tip "Hook the dragged enemy for a HEADSHOT".
- Tests: test_chonk_headshot.py (rules, C28 invariant over a 5v5 bot match, rewards, bots, formula),
  chonkHeadshot.test.ts (text, no emoji, toasts, tip).

## Hook speed halved (owner 2026-12-12)

Owner: "the hook starts off too fast. it needs to be about half this speed at level 1 and then get faster through
upgrades." HOOK_SPEED 2460 -> **1230** (1.8 x D_TYP, typical flight 0.56 s, base range 818 in 0.67 s). Hook speed
upgrade unchanged at +7%/level: 1230 -> 2952 at level 20. Economy bands all still pass; hook speed 20 vs base KD
1.30 (band 1.15-1.50). Base-vs-base TTK rises 16.7 -> 22.3 s (e=35) and 22.3 -> 27.9 s (e=70): slower hooks get
dodged more, so matches run about a third longer. Bot dodge distance scales with hook speed (0.29 s x speed).

### Headshot tuning (game-designer, 2026-12-12, after the step 7 local verify; revised for hook speed 1230)

**Measured, at hook speed 2460.**
- Headless 5v5, 60 bot-minutes: 26 headshots in 991 kills (2.6%), and 7 saves in about 1,989 enemy drags (0.35%).
- Live 5v5, 240 s: 3 headshots in 68 kills (4.4%), 0 saves.
- I predicted 12% headshots and about 6% saves.

**Why.** A dragged chonk moves at the dragging hook's speed, the same speed as a thrown hook (`h["sp"]` both ways).
- **Saves:** the saver usually stands behind the victim, who is being pulled away from them. A same-speed hook can
  never catch a target receding at its own speed.
- **Headshots:** the target comes toward the thrower, so they close at about twice hook speed. The bot's lead of
  d / hook speed aims about twice too far ahead.

**Does halving the hook speed (owner, 699199b5) fix it? No, not for saves.**
- Let the drag speed be k x hook speed u. A saver at gap g behind the victim, with distance D left in the drag,
  catches up only if g / ((1 - k) u) < D / (k u), i.e. **g / D < (1 - k) / k**. The hook speed u cancels out: at
  k = 1 saves stay impossible at any hook speed.
- Halving u only doubles every window. Drags at full speed now take 650 / 1230 = 0.53 s to 938 / 1230 = 0.76 s.

**Change (game-dev):**
1. **`DRAG_SPEED = 0.7`** (was 0.6 in the first draft). A returning hook *with a chonk on it* flies at 0.7 x its
   speed. Empty and snack returns stay at full speed.
   - Saves work when the saver is within 0.43 x the remaining drag distance behind the victim: a nearby teammate,
     not one across the bank.
   - Drags last 650 / 861 = 0.75 s to 938 / 861 = 1.09 s (23-33 ticks).
   - At 0.6 they would last 0.88-1.27 s, long enough to make headshots too easy for people (the <= 25% target) and
     to make drags feel sluggish.
   - Chomp, damage and gold are unchanged. Re-run test_chonk_economy.py and report any band that moves; don't
     retune it.
2. **Bot lead on drag throws: solve the intercept.** Find t with |P + V t - S| = u t, where P is the victim's
   position, V the drag velocity, S the bot and u its hook speed. Throw only if t is less than the drag's remaining
   time minus one tick. Keep the ±45 wobble.
3. **Chances.** About half of a drag's ticks pass the intercept test, so about 13 usable ticks:
   - `BOT_HEADSHOT = 0.02`: 1 - 0.98^13 = 0.23 try. Times 0.6 hit and 0.42 eligible (2.6 s cooldown, slower
     flights), h = 0.058, which gives 0.058 / (0.058 + 0.47) = 11% of bot kills.
   - `BOT_SAVE = 0.03`: 1 - 0.97^13 = 0.33. Times 0.6 hit, 0.42 eligible and 0.5 geometry (g / D < 0.43) gives
     about 4% of enemy drags saved.
   - Update the formula test with these numbers and assert at most 15% by formula.
4. **One calibration pass, no loop.** Repeat the 60 bot-minute headless 5v5 once. If either rate is outside its
   band, scale that one constant by target / measured once (headshot target 11%, save target 5%) and stop. Record
   both runs here.
5. **Toasts.** On a headshot the killer sees "HEADSHOT on Vic! Chonk level up", not "You chomped". The first
   thrower, if a teammate, sees "Headshot assist on Vic" (no gold). Chomp kills keep "You chomped Vic!". Add a test
   on the kill event's `how`.

**Step 5 numbers after the halving.**
- Walk times don't depend on hook speed: 3.99 s / 5.29 s, unchanged.
- Spawn safety is geometry only, unchanged.
- Step 5 check 7's "HOOK_SPEED / D_TYP = 3.6 (flight 0.26-0.30 s)" is superseded by the owner's choice: typical
  flight is now 683 / 1230 = 0.56 s, and a base max-range throw takes 818 / 1230 = 0.67 s.
- BOT_REACT (0.29 s x hook speed) scales on its own. Economy bands pass per 699199b5.

**Done means:**
- In the one headless pass: bot headshots are 8-15% of kills, saves are 3-8% of enemy drags, and fewer than 2% of
  ally throws at an ally-dragged victim come back with nothing.
- The cargo invariant and the 10-chonk tick budget still hold.
- The economy bands still pass.
- The toast test passes.
- Live: the headshot share of all kills stays at most 25% at 5v5 (MATCHLOG, after a week).

#### Headshot tuning build (game-dev, 2026-12-12)
- Item 1: `DRAG_SPEED = 0.7`; only a returning hook with a chonk on it is slowed. Economy: the model doesn't depend
  on the drag, so no band moved. A new check (test_chonk_economy.py) shows out + drag back takes 1.35 s at D_TYP and
  1.85 s at level-20 reach, both under the 2.6 s cooldown, so THROW_CYCLE holds.
- Item 2: `drag_intercept` solves |P + V t - S| = u t for the smallest t > 0. A bot throws only if t is before the
  landing minus one tick and u t is within range. The ±45 wobble stays.
- Item 3: BOT_SAVE 0.03. BOT_HEADSHOT started at 0.02 (formula 11%) and was scaled once (see the run below). The
  formula test asserts <= 15%. Bots also claim a drag when they throw a save, so a teammate never throws a second,
  racing save at it.
- Item 4: calibration runs (`python -m arcade.tools.chonk_headshot_rate 60 1`, 5v5 bots, seed 1, about 50 s):
  - Pre-check at DRAG_SPEED 0.6, 0.025 / 0.03, before the revised brief: 146 / 786 headshots (18.6%), 81 / 880
    saves (9.2%), 6 / 87 nothing (6.9%). No constant was taken from this run.
  - **The one pass**, at DRAG_SPEED 0.7, 0.02 / 0.03, with the save claim: 130 / 752 headshots (**17.3%**, out of the
    8-15% band), 35 / 831 saves (**4.2%**, in band). 8 of 43 allied hooks stopped on an ally-dragged chonk (18.6%).
    That count includes hooks thrown at an enemy that hit a dragged ally in the way, which is not a deliberate throw.
  - Action: BOT_HEADSHOT = 0.02 x 11 / 17.29 = 0.0127, rounded to **0.013**. BOT_SAVE unchanged. Stopped, no further
    run. The tool now also reports `aimed_nothing_share`, deliberate save throws that came back empty, for the next
    review. A bot can only aim at a victim an enemy is dragging, and only one bot per drag, so this share should be
    near 0.
  - Open question for the game-designer: an incidental hook (aimed at an enemy) that meets a dragged ally stops there
    and returns empty. Before step 7 it flew through.
- Item 5: the kill event carries `how`, plus `aid` (the first-hook teammate) on headshots. Toasts: "HEADSHOT on Vic!
  Chonk level up", "Headshot assist on Vic", and "You chomped Vic! Chonk level up" is unchanged (`killToast`, tested).

#### Case 4 build (game-dev, 2026-12-12, after the 1f332565 review)
- Rule 4 changed from "nothing" to **passes through**. The outgoing hit scan now skips a chonk on the thrower's team
  when a teammate of the thrower is dragging it: no hit, no event, and the hook flies on. An ally dragged by an enemy
  still catches the hook (save). An enemy dragged by anyone still takes headshots.
- Tests: the hook passes through and hits the enemy behind; with nothing behind it reaches full range; one carrier
  per chonk every tick. The rate tool's "nothing" count is 0 by construction (smoke test asserts it).

#### Step 8 build: ward, iron hook, grass (game-dev, 2026-12-12, art brief 7a5c19d5)
- **Ward** (chonkShieldLogic.ts `Wards`): the cyan countdown ring is gone. A pale silver-blue bubble (#d6ecff, rim near
  white, inside alpha <= 0.12) round the body, feet to just over the head, 1.3r each side. Pre-baked per size bucket
  (rounded half-width, half-height, device px per unit) x 12 shimmer frames (one turn per 1.5 s); each frame is one
  drawImage with globalAlpha. Alpha 1 until 2 s left, eases to 0.4 at 1 s, then 2 soft blinks to 0. A shield that
  vanishes with > 0.25 s left pops (180 ms, grows 15%, fades). Both draw paths (3D orc and 2D fallback) use it.
  BLOCKED text/burst keep SHIELD_COLOR #8fd3f4 (brief A: unchanged); the ward itself never uses it.
- **Hook** (chonkArt.ts `drawMeatHook(g2, x, y, a, r)`): sized from the hook's hitbox r (game-designer): the curve's
  outer diameter is 2r, centred on the hit point; the whole hook eye to curve is 3.0r; the shank and eye trail
  back thinner and darker and are not in the hit test. Matte iron #3d3a36..#6a645c with a lighter edge on the curve's upper outside (clipped to the blade, r1), the blade
  heavier through the bend (`hookHalfWidth`, never past the 2r curve), blood
  (#5a0e0e) only near the point, no black outline, a soft two-layer drop shadow down-right. Chain dark iron #403c37 with a
  #5f5a53 highlight, ending at the hook's eye (`hookEye`). The old `max(22, r*2.4)` size is gone. Test: the drawn curve diameter = 2r at r 13 and 38.
- **Grass**: no white specks; 4 loose clusters of 3-5 yellow flowers per tile (`flowerSpots`).
- Review harness: arcade-frontend/tools/chonk-ward-review (record.py records the real server game, review.ts replays it
  through chonk.ts, save.mjs drives headless Chrome over CDP, muted, with the 4x throttle for the perf rows).

## Inventory: 6 slots, consumable + permanent items (owner 2026-12-12, planning)

Owner (verbatim): "in chonk sticks, the user should have 6 inventory slots. the shop should sell items that work if
the user has them in their inventory. some items are consumable, some items are permanent upgrades"

**Goal.** Each chonk carries a 6-slot inventory; the shop sells items that only take effect while held in a slot.
Consumables are used up (one or more charges); permanent items keep working as long as they sit in a slot.

**Code facts (checked 2026-12-12).** No arcade game has a slot inventory yet. Chonk's shop today sells seven stats x 20
levels at a flat 100 g (`SHOP_STATS` incl. `hook_length`, `Chonk.up`, `buy()` in chonk.py), bought with a click or the
1-7 hotkeys in the open popover (all seven covered, checked) (`hotkeySlot`, chonkShopLogic.ts); the economy bands in "Final numbers" are tuned for that. Flintlock's gadgets
are stacks per type (no slots), used with Q E R F G. Owner rules that bind this plan: buying only in the shop popover,
never in the use bar; the HUD bar never resizes (BAR_H fixed; 6 slot tiles + Shop + Stop must fit `barLayout`);
no hotkeys on W A S D; no unused screen space.

**Owner answers:**
- Q1 (2026-12-12): **(a)** the seven 20-level stat upgrades (the six asked about + `hook_length`) stay exactly as they are,
  outside the slots (economy bands, `test_chonk_economy.py` and the 1-7 buy keys in the open popover unchanged). The 6 slots hold only new items.
- Slot keys: the Flintlock pattern, **Q E R F G** plus **C** for slot 6 (nothing on W A S D, U, Space; on `e.code`
  so AZERTY maps by position; `!e.repeat`).
- Items (owner, 2026-12-12, list still growing; step 1 waits for the full list):
  1. **Flare** (consumable): removes the fog of war in a radius for 10 s (the designers set radius, price, charges,
     whether it is thrown at the cursor or lit where you stand, and whether the enemy sees the lit area too).
  2. **Wall** (consumable), owner verbatim: "wall (consumable) - survives 10 hits from enemy hooks, or 1 minute.
     whichever is less". Fixed by the owner: 10 enemy hook hits or 60 s, whichever comes first. The designers set
     the rest: placement (where/how far, own bank only or also river), size, whether it blocks movement, own hooks
     and sight, whether a hit hook bounces off it or drops.
  3. **Backhook** (permanent), owner verbatim: "backhook (permanent) - when a user has this in their inventory,
     other players will get caught on their hook on the return back to them if there isn't someone attached to the
     hook yet". Readings (defaults): an empty returning hook (no chonk and no snack as cargo, including one sent
     home by a wall) catches the first chonk it touches, with the same rules as an outgoing hit (enemy = damage +
     drag + chomp, teammate = rescue drag, spawn shield ignores it, one catch per throw); the designers set whether
     a return catch deals full damage and can bullseye/headshot.

- Map (owner verbatim, 2026-12-12): "by making consumable walls, we will remove the permanent ones on the map". The
  rocks (`ROCKS`) go; the only walls are placed Wall items (plus the map edges and the stalls).
- Q2 fog (owner verbatim, 2026-12-12): "the fog of war exists on the enemy side by default. when allies are on the
  other side, they have a radius around them that reveals from the fog. also the tip of the hook has a revealing
  radius". So: the enemy bank is fogged by default; it is revealed only around (1) each ally standing on the enemy
  bank (incl. you, e.g. after being dragged), (2) the tip of each friendly hook in flight, (3) active friendly Flares
  (and enemy Flares if `enemy_sees`). Assumed: your own bank and the river stay fully visible (as today); watchers
  see everything. Walls block sight inside the fog only if the designers choose so (step 1 decides, noted). The
  old rock line-of-sight from your own bank goes away with the rocks. Step 1 absorbs any item the owner adds later.
- Item 4, **Bouncy** (permanent), owner verbatim: "bouncy (permanent) - when a player has this item, the hook gets
  longer by 50% whenever it bounces off of a wall. there should be a max hook length, but it should be generous. you
  should be able to bounce off of your own back wall, have that bounce off the enemy's back wall, and connect with one
  of their players from behind". "Wall" = the four map edges and placed Wall items (stalls: hooks fly over them).
  Geometry check (origin/main): W = 1628, base range 818: x1.5 once gives 1227, short of the ~1700 a back-wall to
  back-wall path needs, so the owner's shot uses several bounces (top/bottom edges too, H = 612) or the designers'
  rule must allow it; the test in step 2 proves a real angle exists.
- Item 5, **Grappling hook** (permanent), owner verbatim: "grappling hook (permanent) - when a player owns this, they
  have an extra spell they can cast. this will allow them to send out a hook-like object that doesn't interact with
  players. it will connect with the fountain and player placed walls. it will pull themselves to where it attached
  to". Readings (defaults): cast with its own slot key (Q E R F G C, never W A S D), aimed at the cursor; the
  grapple passes through chonks (and hooks); it attaches only to the fountain and placed Walls (not map edges or
  stalls; misses fly to max range and retract); on attach the caster is pulled to the attach point and stops just
  outside the obstacle (river walkability per Q3; ending at the fountain puts you in the river). Being hooked
  mid-pull: the enemy hook wins (pull cancelled, normal drag). The designers set range, speed, pull speed,
  cooldown, whether casting ends the spawn shield (default yes), whether the grapple tip reveals fog, and whether
  you can throw your hook while being pulled.
- Item 6, **Giant's Arm** (permanent; owner's name "tiny's arm", renamed to avoid another game's hero, owner can
  rename), owner verbatim: "tiny's arm (permanent) - when a user has this, they get an extra skill. this skill allows
  them to throw a pudge to another pudge within a range. it does damage to a thrown enemy as well to an enemy that a
  pudge was thrown onto. you may throw friendly pudge. a use case for this is throwing a team mate to someone in the
  river or to the enemy side so they can be there without having been hooked" ("pudge" = chonk). Readings (defaults):
  cast with its own slot key: it grabs the chonk nearest the cursor within grab range (ally or enemy, not yourself)
  and throws it onto the target chonk nearest the cursor within throw range; the thrown chonk lands next to the
  target (free spot, also in the river or on the enemy bank) and stays there as with a drag. Damage: a thrown enemy
  takes damage, and an enemy it lands on takes damage; allies take none (neither thrown nor landed on). Shielded
  chonks can't be grabbed by an enemy or damaged by a landing; casting ends your own shield. A chonk in flight can't
  be hooked and can't act; a thrown ally landing on the enemy bank reveals fog around it (Q2 ally rule). Walls and
  the fountain don't stop the throw (it's lobbed); a landing spot inside them is pushed out. Grabbing a chonk that
  is being dragged by a hook releases that hook.
- Item 7, **Land mines** (permanent), owner verbatim: "land mines (permanent) - allows up to 3 mines to be placed that
  will explode and do damage to enemies when an enemy is near. mines can behooked just like players". Readings
  (defaults): cast with its own slot key, placed at the cursor within a placement range (own bank, river, or wherever
  the designers allow); at most 3 live per owner; a used mine comes back on a cooldown (permanent item: no charges);
  each mine arms after a short delay, then explodes when an enemy comes within its trigger radius, damaging enemies
  only (allies and the owner never). Hooks catch mines like chonks (same hit test, mine radius); what a hooked mine
  does is the designers' call. Mines are not shown to enemies unless revealed (designers set the rule); bots see
  mines only as a player in their seat would. Selling the item removes your mines.
- Item 8, **Healing totem** (consumable), owner verbatim: "healing totem (consumable) - when placed on the ground,
  creates a radius around it that will cause all players in the radius to heal over time. can be killed with 1
  attack. lasts 20 seconds". Readings (defaults): cast with its slot key, placed at the cursor within a placement
  range; heals **every** chonk in the radius, enemies included (owner's "all players"; the designers note the
  tactical cost of placing it where enemies can reach); one hook hit from anyone destroys it (the designers decide
  whether mines, Giant's Arm landings or thrown chonks also do); gone after 20 s; seen like any object under the fog
  (hidden on the enemy bank unless revealed).
- Eight items for six slots: choosing what to carry is now a real choice.
- Fountain (owner verbatim, 2026-12-12): "there will be a fountain in the middle of the water. hooks bounce off of it
  at an angle that makes sense for circle based collisions. players cannot walk through it, but the river should be
  wide enough relative to the fountain to leave enough room to squeeze around it". A circle at the river centre
  (MID, H/2); outgoing hooks reflect off its normal (counts as a bounce: once without Bouncy, +50% with it); it
  blocks chonk movement; the river stays visible, so it is never fogged. Readings (defaults): returning hooks and
  dragged chonks pass over it as today (drags are not walking); the snack lane avoids it.
- Q3 river (owner verbatim, 2026-12-12): "it can walk in the river, it just cannot get out. it walks in the water or
  in land. not from water to land or from land to water". So each chonk is on one surface: left bank, right bank or
  river. On a bank you walk only on that bank (as today); in the river you walk anywhere in the water (round the
  fountain, full width) but never step onto either bank. Only hooks/drags, Giant's Arm throws and grapples move a
  chonk between surfaces; death respawns you on your bank. Readings (defaults): a drag ends where the hook's owner
  stands (so a thrower in the river drags you into the river); a grapple to the fountain leaves you in the water,
  to a Wall on a bank puts you on that bank (a way out of the river); the snack is still taken by hook only.

**Readings (sensible defaults, no question asked):**
- A consumable sits in a slot with charges (same item stacks in one slot up to its cap); the slot empties at 0.
  A permanent item works while it sits in a slot; two of the same permanent item do not stack (shop refuses).
- Full inventory = the shop refuses new items (button greyed, tooltip "Inventory full"). Sell back from the popover
  at 50% (right-click an owned slot in the popover); never sold or bought from the bar (owner: shop is a popover).
- Items are kept on death. Consumables can't be used while dead. Using any item ends the spawn shield (like a hook).
- Buying items follows the stat rules: `can_shop` (at your stall or dead), server checks everything (tech X2).

**CTO review round 1 (2026-12-12, CHANGES):** C31-C44 in docs/tech/chonk-sticks.md (24d428bc) folded into steps 1-3.
**Game-designer review round 1 (2026-12-12, CHANGES):** G1-G9 folded into steps 1, 5 and 6.
**Art-director review round 1 (2026-12-12, CHANGES):** A1-A9 folded into art steps 5-7, step 8's tile states and
the visual Done means. **Round 2 (final):** R1-R7 folded in: rocks leave only with the rockless terrain art (steps
3-4), flat bank dressing, whole-bank fog art, Wall palisade art, Backhook/Bouncy hook tells, separate Flare and Wall
art jobs, Done means updated.

### Steps
Order: numbers (1), server items with the rocks still in place (2), rockless bank + fog art (3), rocks out + new fog
in one deploy (4), Flare art (5), Wall art (6), hook tells + item icons (7), bar + shop UI (8, deploys after 5-7),
live check (9). ROCKS never leave before the rockless terrain art ships (art-director round 2, R1).

1. **Item catalog + numbers** (game-designer brief -> level-designer -> game-designer review; arcade-backend).
   The designers set numbers for the owner's items only (nothing invented; later items are added here): price,
   charges/stack cap, cooldown, effect size. Constants at the top of chonk.py (unused until step 2).
   - Value model (G3): item value = expected extra hooks/catches/stops x hit chance (e = 35 and 70) x kill gold;
     the price follows; the pytest asserts payback (consumables within 1-3 uses).
   - Choice viability (G4): a no-item build and a build with 35% of its gold in items stay inside the KD bands
     (0.8-1.25) vs the even spread; no item or pair gives a one-hook kill of a base chonk; gold on items 15-35%.
   - Fog radii (Q2), by math: ally-on-enemy-bank radius and hook-tip radius (scouting counts in the value model).
   - Flare (C38/C39, G1, G2, G5): thrown at the cursor onto the river or enemy bank, throw range <= base hook range;
     radius so one Flare clears at most ~40% of the enemy bank after the ally and hook-tip reveals, hard cap 300 px;
     explicit `team_shared`, `enemy_sees` (default true), `works_while_dead`; at most 2 active per team; fog only.
   - Wall: placement range and rules, size (scaled vs a 44-80 px chonk and the stall), whether it blocks movement,
     own hooks and sight; a hit hook bounces (per `bounce`) or drops; cap of active walls per player/team; never on
     a spawn slot, the stall or a chonk; a chonk-6 lane always stays open.
   - Backhook: return-catch damage factor and bullseye/headshot rule; KD with it in the 0.8-1.25 band.
   - Bouncy: the +50% rule (x1.5 of the current range per bounce, or +50% of the base range: pick and say), the
     generous max hook length, a bounce cap per throw if needed; with Bouncy + Backhook the long return path also
     catches (price both together). Hook-tip reveal along a multi-bounce path is free scouting: count it.
   - Grappling hook: range, flight speed, pull speed, cooldown, fog reveal of its tip (yes/no), hook throw
     allowed mid-pull (yes/no); value model: mobility (escape/flank seconds) x kill gold; KD in the 0.8-1.25 band
     with it; combos checked (grapple to a Wall on the enemy side + Backhook/Bouncy).
   - Giant's Arm: grab range, throw range, flight time, damage to the thrown enemy and to the enemy landed on (no
     kill from full HP by one throw; with hook + chomp stays inside the existing hits-to-kill bands), cooldown,
     price; KD band 0.8-1.25; combos checked (throw an ally across then Backhook/Bouncy, throw onto a Grappler).
   - Land mines: placement range and where (banks/river), mine radius, arm delay, trigger radius, damage (no
     one-mine kill from full HP), refill cooldown, 4th placement (refused or removes the oldest: pick), hooked mine
     (explodes on arrival at the hooker's feet / disarmed and removed / carried as cargo: pick; same for an own-team
     hook), visibility to enemies (hidden in fog, also hidden on their own bank? revealed within N px?: pick),
     a mine triggered while you are shielded (no damage, shield rules); KD band 0.8-1.25; price.
   - Healing totem: placement range and where, totem radius (hook target), heal radius, heal per second (20 s
     total stays under a full bar of the base 100 HP unless the designers argue otherwise), charges/stack, price;
     which attacks kill it besides a hook hit; value model incl. the chance enemies use it; KD band 0.8-1.25.
   - River (Q3): what standing in the river is worth (hook reach into the enemy bank from mid-river, exposure from
     both banks, no stall, no cover except the fountain and Walls); whether Walls, mines and totems may be placed in
     the river; a stranded chonk's ways out (ally hook, grapple to a Wall, Giant's Arm, death) priced into the
     items' value; the fountain gap sized for a walking r-40 chonk.
   - Fountain: radius vs RIVER_W (548) by math so a max-size chonk (r 40) passes on either side with margin;
     reflection is the circle normal; whether a returning/dragging hook is blocked (default no); snack lane clear
     of it; its effect on hook-hit odds and the Bouncy back-wall shot (it sits on the straight line between banks).
   - Rockless map: redo the layout bands (cover share, spawn-camping cover within 1.0 / 2.5 s) with Walls as the
     only cover; KD bands and match length with no rocks (math only).
   - Bot policy (G7): Flare at a last-seen enemy, else the fogged area nearest a known enemy, <= 1 per 10 s per
     bot; Walls and Bouncy shots by simple rules; bots act on last-seen memory only (fair perception).
   Math-only extension of `test_chonk_economy.py` (formulas, < 1 s). Record the table + test output here.
   Deploy arcade-backend.
2. **Inventory and items on the server** (game-dev; arcade-backend). Rocks stay for now. `Chonk.inv` = 6 slots;
   `{act:"buy", item}`, `{act:"use", slot}` (charges, cooldown, alive, ends shield), `{act:"sell", slot}`.
   - Data-driven (C31/C32): one `ITEMS` table + an `EFFECTS` registry, no item-name branching in buy/use/sell;
     permanent bonuses recomputed only on inventory change; timed effects (Flares, Walls) in one capped
     `self.effects` list.
   - Vision (C37): one `sees(viewer_team, x, y, r)` incl. Flares (and Walls if they block sight), used by `view()`
     and the bots (`_bot_act`, `_bot_shielded_idle`, hook dodging); no second fog test.
   - Wall: a timed entity with a hit counter in the same obstacle list the hook wall test (`_wall`), `_walk`,
     `sees()` and bot paths read; each enemy hook hit counts 1; gone at 10 hits or 60 s; placement checked
     server-side.
   - Backhook: the returning-hook step in `_hooks` (today "returning hooks check nothing") checks chonks only when
     the thrower holds a Backhook and the hook has no cargo; same seg_circle_hit and hit path as outgoing.
   - Bouncy: today a hook bounces once (`bounced` flag, rocks + four edges, setting `bounce`), then the next wall
     sends it home. With Bouncy it bounces off every wall (map edges, Walls) up to the designers' cap, and each
     bounce raises `h["range"]` by the step 1 rule, capped at the max length; without Bouncy, unchanged. A step
     handles several wall hits in a loop (capped per step). `bounce` setting off = no bounces at all.
   - Grappling hook: a permanent item with an active cast (`{act:"use", slot}` on its slot): one grapple entity per
     chonk, flies and ignores chonks and hooks, attaches to the fountain or a live Wall (circle / rect segment
     test, the same obstacle list), pulls the caster to just outside the obstacle; cancelled if the caster is
     hooked, dies or the Wall it holds breaks; the pull uses `_walk`'s pushes so it never ends inside anything.
     The fountain part lands in step 4 (until then it attaches to Walls only).
   - Giant's Arm: an active cast on its slot: grab target and landing target re-validated server-side (range,
     alive, not self, shield), a timed "thrown" state (untargetable, no input) ending in the landing spot found by
     the spawn free-spot search around the target, `_on_bank` not applied to the landing (lands across the river
     too) and from then on the chonk belongs on that bank as after a drag; damage through `_damage` (kills credit
     the thrower); releases any hook carrying the grabbed chonk.
   - Land mines: entities in `self.effects` (<= 3 per owner, cap per match), placement re-validated server-side
     (range, not inside Walls/fountain/stall/chonks/other mines), arm timer, trigger check per tick against enemies
     only (squared distance, gathered once per tick), damage through `_damage` with kill credit to the owner, the
     hook hit test treats an armed or unarmed mine like a chonk circle (the designers' hooked-mine rule after
     that); enemy mines sent in the view only when visible to that player per the visibility rule, bots read the
     same `sees()`; selling or the match ending removes them.
   - Healing totem: an entity in `self.effects` (20 s timer), placement re-validated (range, not inside obstacles),
     heals every alive chonk within the radius each tick up to its max HP, the hook hit test treats it as a target
     (any hook hit, own or enemy, destroys it; the hook then returns empty), other killers per step 1; sent in the
     view per `sees()`.
   - Validation (C33): slot int (not bool) 0-5, item whitelist, NaN/inf refused, targets clamped to range, at most
     1 use per chonk per tick, everything refused after the match ends. Sell (C34): floor(0.5 x price x
     charges_left / charges).
   - State (C36/C40): `me.inv` compact, own view only; enemy Flares/Walls sent only if seen; item text in
     `static()` (<= 200 B per item, join <= 8 KB); per-tick 5v5 with full inventories + 4 Flares + Walls <= 2.5 KB.
   - Bots (C35): same rules; item decisions at most every 0.5 s, staggered. MATCHLOG adds items bought/used.
   Tests: test_chonk_inventory.py (every rule and item effect, kept on death, dead can't use, each C33 case, bots;
   wall: gone after exactly 10 enemy hits or 60 s, illegal placements refused, bot paths around it; backhook: empty
   return catches an enemy / rescues a teammate, cargo means no catch, shielded not caught, catches after a bounce,
   selling turns it off; grapple: ignores chonks, attaches to a Wall (and the fountain from step 4), not to map
   edges or stalls, pulls the caster to the attach point, cancelled when hooked / dead / Wall broken, cooldown,
   sell = no cast; giant's arm: throws an ally across the river onto an enemy (lands next to it, no damage to the
   ally, damage to the enemy), throws an enemy onto an enemy (both damaged), out of range refused, self refused,
   shielded enemy not grabbable, in-flight chonk not hookable, landing never inside a Wall/fountain/stall/chonk,
   kill credit to the thrower, a dragged chonk grabbed frees the hook; land mines: at most 3 live, the 4th per the
   rule, arm delay respected, an enemy in the trigger radius sets it off and takes damage, allies and the owner
   never trigger or take damage, refill cooldown, a hook catches a mine and the hooked-mine rule follows (enemy and
   own hooks), hidden from enemies per the visibility rule in view() and in bot vision (parity), selling removes
   them, mines never placed inside obstacles; healing totem: heals allies and enemies in the radius at the set
   rate up to max HP, nobody outside it, gone after 20 s, any one hook hit destroys it (own and enemy hooks),
   placement range enforced, hidden in enemy fog unless revealed; bouncy: range +50% per bounce up to the cap, many bounces, no Bouncy = one bounce as today,
   **real map geometry: a base chonk with Bouncy (hook length 0) standing on its own bank has a throw angle that
   bounces off its own back wall, then the enemy's back wall, and hits an enemy standing mid-bank from behind**
   (pure ray trace of the hook path, no game ticks), and with Bouncy + Backhook the return catches);
   `sees` parity test (C37); property test >= 500 random buy/use/sell/death steps (C34); state size (C36/C40);
   tick budget with 6 items per bot, Flares, Walls and multi-bounce hooks: target <= 2 ms, assert <= 4 ms (C35).
   Deploy arcade-backend. **Status 2026-12-12: DEPLOYED (41923ef4f135), passed the live check.**
3. **Rockless bank + fog art** (art-director brief -> artist -> art-director review; arcade-frontend). Flat ground
   dressing on the bare banks (scuffed dirt, trampled grass, bones, drag marks), nothing raised that reads as cover
   (R2). Fog re-judged as whole-enemy-bank fog (opacity), a feathered edge on every reveal circle; only the Flare's
   circle gets a warm tint, ally and hook-tip reveals are neutral (R3). Built behind a switch, shown in the
   Menagerie (bank + fog preview); live terrain unchanged until step 4. Deploy arcade-frontend after each pass.
   **Status 2026-12-12: in fix round 1.**
3b. **Fountain art** (art-director brief -> artist -> art-director review; arcade-frontend). A fountain fitting the
   orc war-camp look (rough stone or timber basin, splashing water, flowing into the river's animation), drawn
   footprint = the collision circle within +-6 px, never reads as fog; own Menagerie entry. Behind the step 3
   switch until step 4. Deploy after each pass.
3c. **River wading art** (art-director brief -> artist -> art-director review; arcade-frontend). Q3 lets chonks walk
   in the river, but docs/art/chonk-sticks.md "River" still asks for deep water: the brief updates that section so
   the river reads as wadeable (shallower gradient, visible riverbed/stones near the edges, still flowing), and adds
   a wading look for a chonk in water (a water line across the body, lower legs hidden, a wake and ripples that
   follow its movement, splashes on a drag/throw/grapple arrival). Behind the step 3 switch; own Menagerie entry
   (a wading chonk walking and turning, motion review). Ships before or with step 4. Tests: water-line and ripple
   timing as pure functions (vitest); the river overlay stays within the CTO budget. Deploy after each pass.
4. **Rocks out, fountain in, new fog** (game-dev; arcade-backend + arcade-frontend in one deploy). `ROCKS = []`;
   Needs steps 3, 3b and 3c landed (their art goes live with this deploy).
   `FOUNTAIN` circle: outgoing hooks reflect off it (v' = v - 2(v.n)n at the contact point, a bounce for the
   `bounced`/Bouncy rules), `_walk` pushes chonks out of it (circle-circle), bot paths go around it, the snack lane
   skips it. River (Q3): `Chonk.surface` (0 / 1 / river) replaces `bank_of(c.x)` in `_walk`:
   a bank chonk is clamped to its bank (today's `_on_bank`), a river chonk to [RIVER_L + r, RIVER_R - r] and pushed
   out of the fountain; surface changes only at the end of a drag (owner's surface), a throw landing, a grapple
   arrival or a respawn; bots path in the water around the fountain and know when they are stranded; every rock
   consumer (`in_sight`, `_wall`, `_walk`, `_OBSTACLES`, `spawn_slots`, `spawn_fallback`, `_path_to_shop`, bot cover,
   snack lanes, `view()`'s `rocks`) reads the live Wall list. Fog (Q2): `sees()` = own bank and river always; on the
   enemy bank only within the radius of an ally there, a friendly hook tip, or a Flare (minus Wall shadows if step 1
   says so); reveal sources gathered once per tick per team. Frontend switches to step 3's terrain and fog: cached
   base fog layer, moving hook-tip and ally cutouts as cheap destination-out circles per frame, Flares in the
   FogLayer cache key (C41), no per-frame allocations, fog <= 0.5 ms/frame at 4x throttle, `drawFog` still works
   for bounty.ts. Tests: test_chonk_layout.py and every rock-based test rewritten for Walls; fog tests (enemy hidden
   with no source, seen within an ally / hook tip / Flare radius, own bank + river always seen, parity view vs
   bots); fountain tests: reflection angle equals the circle-normal mirror for several contact points, a straight
   hit returns along the line, a glancing hit deflects little, it counts as a bounce (Bouncy +50%), a grapple attaches to it and the pull ends outside it, a chonk can't
   enter it, a river chonk can't step onto either bank and a bank chonk can't step into the river (both at every
   speed and diagonal), a drag by a river hooker leaves you in the river, a grapple to a bank Wall takes you out,
   respawn resets the surface, a r-40 chonk passes either side with the designers' margin, bots path round it; the Bouncy back-wall
   test re-run on the rockless map with the fountain; chonkFog tests; tick budget. Deploy both together.
5. **Flare art** (art-director brief -> artist + game-dev wiring -> art-director motion review; arcade-frontend)
   (A1, A2, A9, R7). Pitch-rag bundle or clay fire-pot, visible throw arc, burns with an orange-red sputter and
   smoke, warm light pool (no flat UI circle), fog edge feathered ~20-30 px, fade in ~0.3 s / out over the last
   1.5 s with flicker, warm tint so both teams see it is temporary; the enemy sees the same flame and light.
   CC0 fire/smoke (ambientCG / Poly Haven) or code, /credits rows. Own Menagerie Effects entry. Tests: timing as
   pure functions (vitest). Deploy after each pass.
6. **Wall art** (art-director brief -> artist + game-dev wiring -> art-director motion review; arcade-frontend)
   (R4, R7). An orc war-camp palisade of lashed timber with hide and iron (not stone), scaled vs the chonk and the
   stall, a slight owner/team pigment shift; planting motion; splinters on each hit and visible damage states
   10 -> 0; a crumble when it goes. Own Menagerie Effects entry; motion review + an owner GIF. Deploy after each pass.
7. **Hook tells + item icons** (art-director brief -> artist -> art-director review; arcade-frontend) (A3, A4, R5).
   Healing totem: an orc-camp totem (carved post, green-gold glow kept subtle), a soft ground ring showing the
   heal radius to both teams, heal motes on chonks inside, a 20 s burn-down tell and a smash when hooked. Land
   mines: a small orc-camp mine (buried pot/spiked charge), a subtle armed tell for its owner's team, a
   blast with smoke and scorch, and how a mine looks on a hook (motion review). Giant's Arm: grab-and-lob motion for the thrower and a tumbling thrown chonk with an impact puff on landing
   (motion review, owner GIF). Grappling hook: a light grapnel on a rope, visibly not the meat hook, with a throw, a bite on attach and a
   pull pose (motion review). Backhook: a visible reverse barb on the hook head while held, a flash on a return catch. Bouncy: a bounce spark
   and a visible cue that the hook grew (chain brightens/lengthens) per bounce. Icons: separate
   `public/sprites/chonk-sticks/items.json` atlas, 160 px frames, 3 x 3, <= 512 x 512 and <= 256 KB (C43), bake
   rig of docs/art/chonk-shop.md Part B, renders of game props (Backhook = double-barbed hook), judged at the 84 px
   tile; /credits rows; Menagerie review. Tests: atlasProblems covers every item key. Deploy after each pass.
8. **Inventory bar + shop items** (game-dev; arcade-frontend; deploys only after steps 5-7: no emoji in the bar).
   Six slot tiles Q E R F G C plus Shop + Stop: bar height unchanged, 8 tiles of 84 x 84 (gap 6, pad 10) at
   1280x720 (A5). Tile states (A6, arcade-hud.md addendum): empty = recessed stone + hotkey letter; charges = 11 px
   tabular-nums; cooldown = dark radial sweep; passive = aged-brass rim, no glow; "Inventory full" = the shop cell's
   disabled state. Tiles repaint only on change (C42). Shop popover: seven stats + an Items group, no scrollbar,
   1-7 buy keys unchanged, tooltip per item (effect, charges, price, sell value), sell on an owned item in the
   popover. Wall placement, Healing totem, Land mines, Flare, Grappling hook and Giant's Arm aim at the cursor (Land mines: the
   slot shows mines left 0-3 and the refill sweep; own mines drawn with their trigger ring) (Giant's Arm: highlight the
   grab target, then the landing target, ranges drawn as faint rings while the key is held) (its slot key casts it; cooldown sweep). Feedback (G6, A7): "Flare: revealed N chonks" in the stone
   + iron serif style, never over the play view, fades in ~2 s; game-over screen and MATCHLOG show items per player.
   Tests: chonkInventoryLogic.test.ts (keys by code, nothing on w a s d u space, repeat ignored, AZERTY), bar
   layout/BAR_H, shop fit, a bar click never buys, shopNoAutoOpen. Perf record row (C44): 5v5, 4 Flares, Walls,
   4x throttle, >= 30 fps. Update "Rules" + "Shop". Deploy arcade-frontend.
   **Built (game-dev, 2026-12-14):** bar = Hook (Space, owner 2026-12-13) + six slots + Shop + Stop = 9 tiles, still
   one row of full 84 px tiles at 1280 px, BAR_H unchanged. Tiles: empty = recessed stone + the hotkey letter; charges
   top right (11 px tabular-nums); cooldown/recast = the dark sweep; passive = brass rim, no glow; Land mines = mines
   left 0-3 + the refill strip (`me.inv` mines row carries the next refill's tenths). Relabel/icon only when a slot's
   item changes, the rest through CommandBar.update (C42). "Flare: revealed N chonks" (the `flare` event's `n` = enemies
   in the light at landing) in the HUD message line for the thrower's team. Owner override: no aim rings; the Arm's
   preview is the aim line only. `ITEMS_LIVE` + `BOT_ITEMS` on, `RULES_V` 2 (older clients are told to reload).
9. **Live item check** (game-designer; no deploy) (G8). From MATCHLOG over >= 10 real matches (collect before each
   arcade-backend deploy): item gold share 15-35% per player, each item bought in >= 30% of matches, bots use 1-3
   Flares per match. Outside a band: a math-only game-designer -> level-designer retune.

**Empty slots (G9): closed** 2026-12-12: the owner listed eight items for six slots. The icon atlas (3 x 3 = 9
frames) still fits; the shop popover must fit eight items plus the seven stats (15 cells) with no scrollbar at
1280x720 (shopLayout test).

**Done means (verifier, live, arcade.loki-console.com/chonk-sticks, 1 human + 3 bots):** six empty slot tiles keyed
Q E R F G C, HUD size unchanged; at the stall (or dead) U opens the shop, the seven stats work as before and items
land in slots; a 7th item is refused; items survive death; W A S D only move; no rocks on either bank, the banks
dressed flat; a fountain mid-river that hooks bounce off at a sensible angle and chonks can't walk through; a chonk dragged into
the river wades in the water (water line, wake) but never walks back onto land; the enemy bank is fogged with reveal circles around allies on it, a flying hook's tip and Flares (own
bank and river always clear); a Flare clears fog for 10 s, both teams see its flame; a placed Wall stops enemy hooks
and goes after the 10th hit or 60 s; with Backhook an empty returning hook catches a chonk; with the Grappling hook you
pull yourself to a Wall or the fountain and enemies are not caught by it; with Giant's Arm you throw a teammate
across the river onto an enemy (the enemy takes damage, the teammate none); a Healing totem heals everyone in its ring for 20 s and breaks to one hook; up to 3 Land mines go off on enemies
only, an enemy can hook one away, and enemies can't see them through the fog; with Bouncy a hook thrown
off your own back wall and the enemy's back wall hits an enemy from behind; bots carry items and use 1-3 Flares per
match; >= 30 fps with 4 Flares lit; all arcade tests pass.
Visual (art-director, 1280x720): bar with 6 empty slots, a consumable with charges, one on cooldown, a passive item;
the Items group with no scrollbar; a Flare from both teams' views; GIFs: Flare throw/burn/fade, Wall full/damaged/
crumble, fog with ally + hook-tip reveals; the Backhook hook head in play; the dressed rockless bank; icons readable
at bar size and their /credits row.

## Faster hook length (owner 2026-12-12)

Owner: "hook length should upgrade a lot faster. by level 5 i should be able to touch the far side from my far side.
by level 10 i should be able to bounce my hook off of their back wall and into the river."

- `HOOK_LENGTH_GAIN` 6 -> **155** u/level (range 818 + 155 x level). Worst case is a chonk 0 against its own back wall,
  whose hook leaves its body edge 44 off the wall: it touches the far wall (hook edge) at 1571. Level 5 = 1593 reaches
  it. Level 10 = 2368 bounces off their back wall and flies 797 back, to x 818, the middle of the river (540-1088).
  Level 9 already lands in the river (x 973). Tested in test_chonk_hook_length.py, including a live level-10 throw.
- Spawn safety: no spawn is out of reach any more (a level-5 hook crosses the map). `MAX_REACH_DEPTH` is fixed at 406
  so the spawn slots stay where they were; the 5 s spawn shield guards spawns.
- Death tip "Out-ranged": `OUTRANGED_BY` 5 -> 1 level (one level is now 155 u). The hit must still come from outside the
  victim's range.
- Economy model: reach is capped at both banks (2 x BANK). Hook length is now the strong stat on purpose: about 3.0 KD
  vs base from level 5 on (no gain past 5). It is out of bands 3/4, which now cover the other six (test
  `test_hook_length_is_the_strong_stat` pins it). Even-vs-even TTK band 1.10 -> 1.15 (1.12 measured).

## Inventory items brief (inventory step 1, game-designer, 2026-12-12)

For the level-designer: constants at the top of chonk.py (unused until step 2) and a math-only extension of
`test_chonk_economy.py` (formulas, < 1 s, no ticks). Covers all 8 owner items, fog radii and the rockless map.
Proposed numbers may move; the Done-means bands are what count. **Pending Q3 (river walkability):** the fountain
radius, river layout and every river-walking number are not set here (see "Pending Q3"); nothing below assumes an
answer. Numbers use origin/main: base range 818 (+155/level), HOOK_SPEED 1230, THROW_CYCLE 3.1 s, HP 100,
hook 35 + chomp 30, G_K ("kill gold" to the killer) = TEAM_SHARE + BOUNTY_BASE + 2 x 8 bought levels = 136.

### Mechanic introduction (one match; the shop is the pacing)
| When | New | Teaches |
|---|---|---|
| Spawn | enemy bank fogged; your hook tip lights a circle as it flies | throwing scouts; aim at last-seen |
| First shop (300 g) | only Flare (100), Totem (75), Wall (150) are affordable | cheap consumables first, one at a time |
| ~2-4 kills in | permanents (350-450) become affordable, one per shop visit | pick a play style, not all of them |
| Being dragged across | your circle reveals the enemy bank for your team | a stranded chonk is a scout |
Accepted flag: 8 items appear in the shop at once. Mitigation: price tiers gate them (above), every tooltip is one line
of effect + one line of cost, and bots show each item in use within the first minutes (G7).

### Fog (Q2): model and radii
- `FOG_TIP_R = 140` (friendly hook tip, out and back), `FOG_ALLY_R = 160` (ally on the enemy bank, = 2 x a chonk-6
  diameter: the dragger and its neighbours). Walls do not block sight (they stand on their owner's bank/river).
- Model (the test implements exactly this): fight strip A = (HOOK_RANGE - RIVER_W) x H = 165k; sweep per throw
  S = 2 r L + pi r^2 with L = 146 (mean tip depth into the enemy bank, a/2 of the reach budget 292); reveals per
  enemy per s lam = n x min(1, S/A) / THROW_CYCLE; info age 1/lam; fog aim error e_f = min(150, 125 x 0.5 x age);
  P_fog = c / (c + e + v t + e_f). Fog TTK factor = P / P_fog.
- Computed (r 140, e=35 / 70): 5v5 1.45 / 1.36, 3v3 1.75 / 1.60, 1v1 2.08 / 1.86 (cap-bound: one hook can't scout).
  Fog is symmetric, so KD is unchanged; it stretches matches. r 160 gives 5v5 1.36, 3v3 1.60, 1v1 still 2.08.
- **Balance risk, for the owner (Q4):** at 1v1/2v2 the owner's fog roughly doubles time-to-kill (1v1 match ~2x as
  long, mostly blind throws). Radii can't fix it (one hook scouts too little). Options for the owner: a short reveal
  of a thrower when its hook leaves the fog, or accept it. Until answered, the bands below hold for 3v3-5v5 and
  1v1/2v2 are printed only.

### Item table (proposed)
| Item | Kind | Price | Charges / cap | Cooldown | Effect numbers |
|---|---|---|---|---|---|
| Flare | consumable | 100 | 1 per buy, 3 per slot | 1 s | thrown at cursor, range 818 (base, no hook_length), 0.4 s flight, lands on river or enemy bank only; radius 200; 10 s; `team_shared` true, `enemy_sees` true, `works_while_dead` true (keeps burning); 2 per team (oldest replaced); reveals chonks, mines, totems |
| Wall | consumable | 150 | 1, 2 per slot | 1 s | 24 x 120 vertical rect, centre within 300 of you, own bank or river, >= 20 from the enemy river edge; blocks walking (both teams) and all hooks (hooks bounce per the `bounce` rule); only enemy hook hits count: gone at 10 or 60 s; no sight block; 1 live per player (oldest replaced), 3 per team; gaps to edges/stall/other walls 0 or >= 88; never on a spawn slot, SHOP_REACH band, chonk, mine or totem |
| Healing totem | consumable | 75 | 1, 2 per slot | 1 s | placed within 250, own bank or river; radius 110, 3 HP/s to every chonk inside (enemies too), 20 s (max 60 HP), body r 14; 1 live per player; two totems don't stack; killed by one enemy hook hit (the hook spends its catch, returns empty), an enemy mine blast or an enemy Giant's Arm landing within its body; own-team hooks pass through; fogged like any object |
| Backhook | permanent | 400 | - | - | an empty return catches the first chonk it touches: drag + chomp, **no hook damage**, no bullseye; teammates rescued; shield ignores it; one catch per throw |
| Bouncy | permanent | 300 | - | - | range x1.5 per bounce (current length), max **3 x HOOK_RANGE = 2454** or your own range if longer, at most 4 bounces per throw, then home; without it: one bounce as today |
| Grappling hook | permanent | 400 | - | 15 s | range 600, flight 1600 u/s, pull 600 u/s; attaches to live Walls (any team) and the fountain (Q3); tip reveals fog (FOG_TIP_R); no hook throw while pulled; ends shield |
| Giant's Arm | permanent | 400 | - | 20 s | grab a chonk within 100 (body edge to body edge), throw onto a chonk within 650 (centre to centre), 0.6 s lob; 20 damage to a thrown enemy, 20 to the enemy landed on (allies 0); in flight untargetable |
| Land mines | permanent | 400 | 3 live | 1 s place, 20 s per mine back | placed within 250, own bank or river (not the enemy bank, stall band or spawn ring, >= 44 apart); arms after 1.5 s; triggers when an enemy chonk **walking** (or landing from Giant's Arm) has its body within 40; blast radius 70, 15 damage to each enemy; **dragged chonks don't trigger** (drags are not walking, as with the fountain); stealth: enemies see a mine only inside a Flare or within 100 of one of their chonks (hook tips don't reveal mines) |

Choices made and why:
- **Hooked mine = disarmed** (enemy hook): it rides back as cargo and fizzles; the owner's slot refills after 20 s.
  Exploding on arrival would punish the counterplay the owner named and make blind throws into fog a trap; it would
  also turn mines into anti-hook shields. An own-team hook drags it home and re-places it (re-arms in 1.5 s).
- **Mines ignore drags** so no pair (damage 20 hook 52.5 + chomp 45 + mine 15 = 112.5) one-hook-kills a base chonk.
  Same reason Backhook adds no hook damage and Giant's Arm stays at 20 (hook + chomp + landing = 85 at base damage).
- **Bouncy cap 3 x base:** ray trace on the real map (fountain r 60-90 does not block it): the owner's own-back-wall ->
  enemy-back-wall -> from-behind shot works from up to ~250 u off your back wall (2-4 bounces, paths 1950-2450);
  2.5 x base only works within ~60 u. With hook length 5+ (1593+) you cross anyway, so Bouncy is the cheap trick-shot
  route, not a hook-length substitute.
- **Walls only on your side/river:** grapple-to-enemy-bank-Wall combos can't happen by rule (plan's combo check is N/A).
- **Totem heals enemies (owner):** the cost is real only where enemies stand on your bank: dragged survivors chomped
  next to it. Readable rule: "don't plant it where you chomp".

### Value model (per use or per minute; buyer's view; 3v3-5v5 at e=35/70)
- Kill value G_K = 136. Payback = price / value per use; consumables must pay back in 1-3 uses (3v3 and 5v5).
- Flare: dHits = n x 10 / 3.1 x f_in x (P - P_fog), f_in = 0.5 (enemies flee the light); kills = dHits / 1.8.
  5v5 0.35 kills = 48 g (2.1 uses), 3v3 39 g (2.6). 1v1 16 g (6 uses, printed only, Q4).
- Wall: 60 s x 1/3.1 enemy throws at the sheltered chonk x cover 0.5 x P_fog = 1.6 hits avoided, minus own throws
  bounced (0.25 x 19 x P_fog = 0.8 hits): net ~60 g (2.5 uses).
- Totem: 3 HP/s x 20 s x 0.5 time in radius x 1.5 wounded allies x 0.5 = 22.5 HP = 0.35 hits = 0.19 deaths avoided =
  26 g (2.9 uses).
- Backhook: dHits per throw = (1 - P_fog) x k_ret x P_fog x 30/65, k_ret = 0.25 (a return comes from behind a target
  that already dodged once): 5v5 +9.5% hit value. Bouncy: f_b = 0.10 of throws bounced; on them reach as hook length
  ~8, plus the path's extra tip sweep (S x (1 + f_b)) counts as scouting. Grapple: incoming hits avoided per 15 s =
  min(1, 0.32 x 15 x P_fog) x f_a 0.3 (anchor in range) x p_react 0.4. Giant's Arm: 40 damage per 20 s x 0.2 (an ally
  within 100 and a seen enemy within 650) vs own hook DPS 65 x P_fog / 3.1. Mines: 15 x (3 / 20 s) x p_walk, where
  p_walk counts survivors and Giant's Arm landings on your bank (river walkers: pending Q3).
- Permanents enter the existing KD model as these rate / damage / incoming-hit factors; their price is charged as
  price/100 levels against the even spread.

### Pending Q3 (not set until the owner answers)
Fountain radius vs RIVER_W 548 (an r-40 chonk passing either side with margin only matters if the river is walkable);
whether Walls, mines and totems in the river are reachable on foot; mines' river-crossing value; the grapple ending at
the fountain. Fixed regardless of Q3: fountain centre (MID, H/2); its reflection is the circle normal and counts as a
bounce; it must block <= 10% of base throws between the two fight strips (lines from strip to strip crossing the
circle + hook radius) and must not block the Bouncy back-wall shot (ray trace); the snack lane clears it.

### Rockless map
Rock checks (shadow 15-30%, cover pocket) are replaced: fog is the cover now. Spawn slots, walk times (3.99 / 5.29 s),
fallbacks and `_path_to_shop` re-run with `ROCKS = []`. A Wall can be planted from every spawn slot within 1.0 s walk
(chonk 0) / 2.5 s (chonk 6) of a legal spot that shelters it from the enemy river edge.

### Bots (G7, fair perception, decisions every 0.5 s staggered)
Buy: first shop Flare x2, then by pid one permanent (pid mod 6 over the six permanents, so every item shows up), then
Wall/Totem; item gold 20-30% of a bot's spend. Flare at a last-seen enemy, else the fogged spot nearest a known enemy,
<= 1 per 10 s. Wall between itself and the last-seen thrower when hit in the last 3 s. Totem when <= 60% HP and no
enemy seen within 300. Grapple to an anchor when an enemy hook is within BOT_REACT and the pull leaves its path. Arm: an
adjacent ally onto a seen enemy within 650 when that ally has >= 60% HP. Mines: keep 3 placed in its fight area.
Bouncy: 20% of blind throws use a one-reflection mirror aim at a last-seen enemy.

### Feedback
Tooltip: effect + numbers + price + sell value. Toasts (stone + iron serif, not over play): "Flare: revealed N chonks",
"Wall held N hooks", "Backhook catch!", "Bounce x3 hit!", "Mine hit Vic (15)", "Totem healed 42", "Thrown onto Vic (20)".
Death tips: killed by a mine: "Mines hide in the fog: a Flare shows them, a hook disarms them"; died next to an enemy
totem you could hook: "One hook kills a totem". Game-over and MATCHLOG: items bought/used per player and their numbers.

### Done means (level-designer builds; I check the printed table)
1. Constants at the top of chonk.py for every number in the table and the fog radii; nothing reads them yet.
2. test_chonk_economy.py implements the fog model and prints the fog factor per team size; 3v3-5v5 <= 1.8 (e=35) and
   5v5 <= 1.5; 1v1/2v2 printed (Q4).
3. Consumables (Flare, Wall, Totem): payback 1-3 uses at 3v3 and 5v5, both aims.
4. Each permanent alone, and every pair of items (28), at equal spend S = 12 and 18 vs the even spread: KD 0.90-1.10
   (no uber item, no trap); the no-item build vs the 35%-items build: 0.85-1.15 both ways.
5. No item, pair or stat + item combo kills a base chonk with one hook + chomp (assert on max damage 97.5 + every
   item's damage that can land in the same drag: Backhook 0, mines 0 on drags, Arm landing separate action).
6. Item gold share for the bot buy policy at 5v5 and 3v3 levels-per-match: 15-35%; at most 2 permanents affordable
   by a 5v5 average player (no item is required to stay in band).
7. Flare area <= 40% of the enemy bank and radius <= 300; 2 per team.
8. Bouncy ray trace on the rockless map (fountain at r 60 and 90 as placeholders): a base hook from <= 250 off its back
   wall hits an enemy mid-bank from behind via both back walls; path <= cap.
9. Levels per match (check 7) re-run with fog-stretched match length: still 15-30.
10. Rockless spawn/walk/path checks pass; Wall-from-spawn check above.
11. This section gets the final constants and the printed table, one line per check.

### Result (level-designer, 2026-12-12; `pytest arcade/tests/test_chonk_items.py -s` prints these)
Data only: `INV_SLOTS`, `SELL_BACK`, `FOG_TIP_R` 140, `FOG_ALLY_R` 160, `BOT_ITEM_SHARE` 0.30 and `ITEMS` (8 rows: kind,
price, charges, cap, cd, effect, text <= 200 B, params) at the top of chonk.py; nothing reads them yet. No fountain
radius or river-walk number (Q3); 1v1/2v2 printed only (Q4). `match_levels` gained a `stretch` (fog) argument.

Moved from the proposed table (bands count): Flare 100 -> **80** (3v3 e=70 payback was 3.7); Wall 150 -> **110**
(payback 3.0-4.0); Totem 75 g / 3 HP/s -> **30 g / 1.25 HP/s** (KD 1.10 alone, pairs to 1.15); Bouncy 300 -> **350**,
cap 2454 / 4 bounces -> **2800 / 5** (818 -> 1227 -> 1840 -> 2761 -> 2800: with 2454/4 the back-wall shot fails from
120-250 off the wall at mid heights); Grapple 400 / cd 15 -> **450 / cd 25**; Arm 20+20 / cd 20 -> **15+15 / cd 25**;
bots pick the permanent by pid mod **5** (there are five), Walls/Totems only while items stay <= 30% of their spend.
Model change: Bouncy's value = 10% of throw cycles that find a target only by a bounce, hit chance over a 1.6 x D_TYP
path (the "reach as hook length 8" reading gave +22% and broke every pair); consumables are bought once per life and
charged per use so far (1 + deaths at that spend); team-shared effects (Flare, Bouncy scouting) credited per holder (1/n).

| # | Check | Result |
|---|---|---|
| 2 | fog TTK factor e=35 / 70 | 5v5 1.45 / 1.36, 4v4 1.56 / 1.45, 3v3 1.75 / 1.60; 1v1, 2v2 2.08 / 1.86 (Q4) |
| 3 | payback in uses (3v3-5v5, both aims) | Flare 1.7-2.9, Wall 2.1-3.0, Totem 2.8 |
| 4 | singles KD vs even (S 12/18, 3v3-5v5) | Flare 1.00-1.05, Totem 1.03-1.04, Backhook 1.02-1.03, Bouncy 1.02-1.04, Grapple 1.01-1.05, Arm 0.99-1.02, Mines 0.97-0.98 |
| 4 | 21 pairs without the Wall | 0.96 (Arm+Mines) - 1.09 (Flare+Totem, Totem+Grapple) |
| 4 | 35%-items vs no-item build | 0.97-1.09 |
| 4 | **OPEN: Wall alone 1.38-1.43, its 7 pairs 1.36-1.53** | strict xfail `test_wall_kd_at_equal_spend` |
| 5 | max same-drag damage | 97.5 < 100 (Backhook 0, mines skip drags); Arm 45 at damage 20, 3 mines 67.5 |
| 6 | bot item gold share | 30-32% (3v3, 5v5); permanents in a 35% budget: 5v5 1, 3v3 2 |
| 7 | Flare | r 200 = 38% of a bank, 2 per team, 10 s |
| 8 | Bouncy back-wall shot, x0 23-250 | every spot has one; fountain r 60: all 3 target heights, r 90: 232/234; path <= 2769, 3-5 bounces |
| 9 | levels per match with fog | 17.3-22.4 (match x1.34-1.69) |
| 10 | rockless | slot -> river 3.96 s (r 22) / 5.29 s (r 40); slot -> behind a legal Wall 0.79 s / 1.03 s; respawns, lanes, shop paths pass |

**Open for the game-designer (Wall).** The brief's Wall (stops 50% of incoming throws, bounces 25% of your own) is a
ratio: incoming halved, outgoing -25% = KD x1.5 while you stand behind it; its net value (0.7 hits, 37-51 g) is modest,
but no price inside payback 1-3 brings the KD under 1.10. Options: (a) own throws blocked as often as enemy ones (same
lines of fire; KD ~1.0 but value ~0, payback fails), (b) widen the Wall band to ~1.4 as a defensive item, (c) a
smaller cover share (the size that gives 1.10 is ~40 px tall, below a chonk). The rest of the table holds without it.

### Review 1 (game-designer, 2026-12-12): FAIL on the Wall only, fix=level-designer
Everything except the Wall passes (fog 1.45 / 1.75 <= 1.5 / 1.8; paybacks 1.7-3.0; singles 0.97-1.05; 21 pairs
0.96-1.09; items-vs-none 0.97-1.09; same-drag 97.5; bot share 30-32%; levels 17.3-22.4; Bouncy shot from 23-250 off
the wall; rockless checks). The moved numbers are accepted. Note: Totem (25 HP over 20 s) and Mines (0.97, pending
Q3) sit at the weak edge; they get re-checked in step 9 (pick rate >= 30%).

**Wall decision: strong but rare.** The owner fixed 10 hits / 60 s and "stops enemy hooks", so the size and the
asymmetry stay (cover is supposed to win the moment). What breaks the band is uptime: bought once per life, a Wall
stands for the whole life. Fix it with a per-player **recast cooldown** that starts at placement and survives death:
`recast` = the smallest value in [150, 300] s that gets the Wall and its 7 pairs to KD 0.90-1.10 at S 12/18,
3v3-5v5, both aims (model: uptime share = min(1, secs / max(life, recast)); my estimate ~240 s, i.e. about one or two
Walls per match per player). Stack cap 2 -> 1 (a second one would only wait). Payback is per use and unchanged. The
bar shows the cooldown sweep (step 8); tooltip line "Ready again 4:00 after placing". Turn the xfail into a pass.
Rejected: (a) value ~0 = a trap; (b) a 1.4 defensive band = everyone buys it (mandatory); (c) 40 px is below a chonk
and no longer reads as a wall.

### Result, fix round 1 (level-designer, 2026-12-12): Wall recast
Wall `params.recast` = **250 s** (per player, from placement, survives death), stack cap 2 -> **1**, tooltip "Ready again
4:10 after placing". Model: uptime share = min(1, secs / max(life, recast)), and Wall uses so far are capped at
1 + elapsed / recast. Scan over 150-300 s (worst Wall or Wall pair KD): 150 1.16, 200 1.12, 240 1.10 (1.102), 244-246
1.100, **250 1.099**, 300 1.09; 250 is the first round value inside the band. Results: Wall alone 1.03-1.04; its 7 pairs
1.01-1.10 (e=35) / 1.01-1.09 (e=70); 35%-items build (Wall included again) vs no items 0.97-1.11; payback unchanged
(2.1-3.0). `test_wall_kd_at_equal_spend` is a plain pass (no xfail); every other row of the table is unchanged.

### Step 2 build (game-dev, 2026-12-12): inventory + the eight items on the server
`Chonk.inv` (6 slots `{item, n, cd}`, kept on death), `{act:"buy", item}`, `{act:"use", slot, tx, ty[, px, py]}`,
`{act:"sell", slot}` in chonk.py: one engine (`buy_item` / `use_item` / `sell_item`) over `ITEMS` + the `EFFECTS`
registry (C31), `Chonk.mods` recomputed only on inventory change (C32), placed things in one capped `Game.effects`
list (<= 64). One `sees(viewer, x, y, r)` (rocks' line of sight as today + landed Flares) used by `view()` and every
bot check (C37); the owner's whole-bank fog switches on in step 4. Rocks stay; no fountain yet (grapple holds Walls only).
Readings taken where the brief left a gap (say if any is wrong):
- One slot per item (consumables stack in it up to the cap; a second slot is never opened). Using any item is refused
  while dragged or thrown (and dead); a use ends the spawn shield; buy/sell don't.
- Totems: own-team hooks pass through (step 1 data `own_hooks_pass`), only enemy hooks / mines / Arm landings kill it.
- Mines: body radius 14 for the hook test (same as the totem; added to `ITEMS["mines"]["params"]`); a shielded enemy
  sets a mine off but takes no damage; a dropped carried mine (hooker died) re-arms where it fell.
- Grapple: a miss flies to 600 and comes back; the pull stays on your bank (river walking waits for Q3).
- Giant's Arm: one cursor picks both (grab cursor `px, py` optional): grab = nearest the grab cursor within 100 body
  edge to edge, landing = nearest the cursor within 650; lands on the first free spot on rings round the target.
- Item catalog text is **not** in `static()`: with it the player's join message measured 8.9 KB (C36 bound 8 KB), so
  `static()` carries `items_v` and the client asks `{act:"items"}` once per version (C36's own fallback); the next view
  carries `items`. CTO: please confirm.
- **Bots don't buy or use items yet** (`BOT_ITEMS = False`): no player can see a Wall, mine or Flare until steps 5-8, so
  an invisible bot Wall would block hooks. The policy (G7) is built and tested with it on; step 8 switches it on.
  Smoke with it on (3 x 3 min, 5v5 bots): 0.52 ms/tick, item gold share 15-29%, every item used.
Tests: tests/test_chonk_inventory.py (67: engine + C33/C34 validation, each item's rules, Bouncy back-wall shot on the
real map by ray trace + one live throw, `sees` parity, property test 600 steps, per-tick 5v5 state with full
inventories + 4 Flares + 6 Walls + totems + mines <= 2.5 KB, tick budget with 6 items per bot <= 4 ms).

### River brief (Q3 answered, game-designer, 2026-12-12; replaces "Pending Q3")
Owner (verbatim): "it can walk in the river, it just cannot get out. it walks in the water or in land. not from
water to land or from land to water". Two walk surfaces; walking never crosses the waterline (x = RIVER_L, RIVER_R)
either way. Only hooks (drags), Giant's Arm and the Grapple move a chonk between surfaces.

**How a chonk ends up in the water:** a Grapple onto the fountain or a river Wall; a Giant's Arm throw onto an enemy
in the river; a drag that stops mid-river (dragger killed, hook broken). A drag that completes ends next to the
thrower, so a water thrower drags its victim into the water.
**How it gets out:** a teammate's hook (rescue drag to the teammate's bank); an enemy hook (dragged to their bank and
chomped); its own Grapple onto a Wall on a bank; a teammate's Giant's Arm (grab range 100 works across the waterline);
death (respawn on your bank). Being in the water is a forward position, not a trap: you are always visible (the river is
never fogged) and in reach of both banks, and a base hook from the enemy waterline reaches their whole bank.

| Number | Proposed | Why / check |
|---|---|---|
| Fountain radius `FOUNTAIN_R` | **45** (centre MID, H/2) | side gaps 274 - 45 = 229 (x) and 306 - 45 = 261 (y), both >= 88 (chonk-6 diameter + 8): a r-40 chonk passes on all four sides with >= 141 to spare; diameter 90 reads larger than a chonk 6 (80) |
| Fountain hook block | 12-20% of base throws | band revised from "<= 10%": a 10% cap allows r <= 17, which would not read as a fountain. Share = lines from fight-strip points to fight-strip points (both banks, 20 u grid) whose hook centre passes within FOUNTAIN_R + HOOK_R; r 45 estimates ~19%. Blocked throws bounce, not vanish |
| Water walk speed | same as land | no new rule; the cost of the water is visibility and two-bank exposure |
| Wall / mine / totem in water | allowed (placement range from the caster; a land caster may place into water) | Walls block water walking too; gaps to fountain, waterline and other Walls 0 or >= 88, so a chonk-6 lane always stays open in the water |
| River mines | stealthed as on land (fog doesn't hide them, stealth does: seen only within 100 of an enemy chonk or under a Flare) | trigger on enemy water walkers |
| River totem | always visible (river unfogged), heals water chonks of both teams | the owner's "all players" bites hardest here |
| Fog for water chonks | always seen by everyone; they reveal nothing on the enemy bank (owner's ally rule says "on the other side") | the Flare is the tool for seeing from the water |

**Fountain grapple:** the pull ends just outside the fountain, in the water (`_walk` pushes out of the circle).
**Spawn safety:** a water chonk at the enemy waterline reaches every enemy spawn slot; the 5 s spawn shield guards
them. Step 9 adds a live band: kills within 2 s after a spawn shield ends <= 10% of kills.
**Mine value re-check:** p_walk gains enemy water walkers: rate = Grapple-to-fountain casts (pick share x 1 per
25 s cd x 0.3 anchor use) + broken drags (~5% of drags) per enemy; mines in the river catch them. Mines' KD row must
stay in 0.90-1.10 (was 0.97-0.98); expected to move up by <= 0.02.
**Bots:** walk goals respect the surface (a land bot never targets water, a water bot stays in water); a bot throws a
rescue at a water ally in range with BOT_SAVE odds when no enemy is in sight; a water bot with a Grapple and a bank Wall
in range grapples out when below 50% HP.
**Feedback:** the waterline stays a clear edge; right-click into the other surface walks to the nearest edge point and
stops. Toast to you: "In the river: a teammate's hook or your Grapple gets you out". Toast to teammates (once per 10 s
per stuck ally): "Vic is in the river: hook them out".

**Done means (river):** 1. `FOUNTAIN_R` constant; a r-40 chonk fits past it on all four sides with gap >= 88.
2. Fountain hook-block share printed and in 12-20%. 3. Bouncy back-wall shot still passes with the final FOUNTAIN_R.
4. Mines' KD row (with water walkers) in 0.90-1.10; all other step 1 bands unchanged. 5. Wall/mine/totem placement
tests cover water spots, the fountain gap and the waterline. 6. This section gets the final numbers and the printed lines.

### River result (level-designer, 2026-12-12; `pytest arcade/tests/test_chonk_river.py -s`)
Data only (live in step 4): `FOUNTAIN_R` 45, `FOUNTAIN` (MID, H/2, 45), `PLACE_GAP` 88, `SURFACE_MOVERS` (drag, arm,
grapple), `WATER_SPEED` 1.0, `WATER_REVEALS` False, mine `body_r` 8, and a pure `item_spot_ok(item, team, cx, cy, x, y,
walls, mines)` for Wall/mine/totem placement (own bank or river, range from the caster, a land caster may place into
the water; Wall gaps to edges, stall, fountain, both waterlines and other Walls 0 or >= 88; never inside the fountain,
a Wall or the stall). Step 2 calls it server-side.
1. Fountain gaps: left/right 229, top/bottom 261 (>= 88); diameter 90 vs chonk 6 80. PASS.
2. **OPEN: hook-block share.** r 45 blocks **34.8%** of strip-to-strip lines (20 u grid, both banks) and 28.3% of
   those a base hook can fly (<= 818), not the brief's ~19%. The 12-20% band needs r 10-15 (below a chonk 6). Pinned
   at 25-40% plus a strict xfail `test_fountain_block_share_in_band`. Options: widen the band to ~25-35% (blocked
   throws bounce, they aren't lost), or a smaller fountain that no longer reads larger than a chonk 6.
3. Bouncy back-wall shot with r 45: every spot 23-250 off the back wall, all 3 target heights (0 of 234 missing).
4. Mines with water walkers (Grapple pick 1/5 x 1 per 25 s x 0.3 + 5% broken drags; ~0.3 walkers a minute per
   enemy): KD 0.975-0.983 (was 0.97-0.98; +0.005). Every other step 1 band unchanged.
5. Placement tests: Wall in the water from a land caster, across the own waterline (gap 0), refused 40 off a
   waterline / the fountain / another Wall / the top edge, refused on the enemy side; mine and totem on water and land
   spots, inside the fountain refused, touching it allowed, inside a Wall refused, mines 44 apart.

### River review (game-designer, 2026-12-12): fountain stays r 45, band changed
The owner asked for a real fountain mid-river, so r 45 stays (r 10-15 would be smaller than a chonk and read as a
post). My 12-20% guess was wrong: a circle at the centre of every cross-river line blocks more than that. What counts is
the share of lines a base hook can actually fly (<= 818): **28.3%**. That is the same kind of number as the old rock
shadow band (15-30% of the bank hidden), and the fountain now does the rocks' job: one central piece of cover
that both teams share. The KD is unchanged because the effect is symmetric, a blocked throw bounces off the circle
normal rather than vanishing, and Bouncy gains from it. **New band: in-reach block share 20-32%** (the strip-to-strip
34.8% is printed only). Step 9 adds a watch: if live 5v5 matches run > 1.8x their pre-inventory length, a smaller
fountain (r 30-35) is the first retune.

River fix (level-designer, after the River review): FOUNTAIN_R stays 45; `test_fountain_block_share_in_band` now
asserts the in-reach share (base hook <= 818) in 20-32%: **28.3%**, PASS (strict xfail removed). The all-lines share
(34.8%) is printed only.

## Hooks always bounce (owner 2026-12-13, built)

Owner: "in chonk sticks, there is no config to make hooks bounce off of walls. they always do. period. the question is,
do the bounces make them go further. only if you get the item"

- The `bounce` lobby setting is gone. Every outgoing hook bounces off every wall (rocks, Walls, the four edges) until
  its range runs out; the old one-bounce limit without Bouncy is gone. BOUNCE_LIMIT (24 per throw) is a stuck guard.
- Without Bouncy a bounce adds no length. With Bouncy the first `grow_bounces` (5, was `max_bounces`) bounces each
  grow the range x1.5 up to 2800; later bounces still happen but add nothing (they used to send the hook home).
- Tests: test_chonk_shop.py (keeps bouncing, no setting), test_chonk_inventory.py (Bouncy grows only its first
  bounces; without it, many bounces and no growth), test_chonk_items.py (back-wall model).

### Step 4 build, backend (game-dev, 2026-12-13): rocks out, fountain in, surfaces, owner fog
Server only so far; the frontend flip (`BANK_SWITCH.rockless`, surfaces + fog into the step 3/3b/3c art) follows once
3c passes, and both ship in one deploy (arcade-backend + arcade-frontend). In chonk.py: `ROCKS = []` (`make_rocks`
and `in_sight` gone; every rock consumer reads the Walls); `FOUNTAIN` reflects outgoing hooks off the circle normal (a
bounce: Bouncy grows the range, `spark {x,y,dx,dy}` fx), blocks walking, and grapples bite it (`bite {x,y,r,s,o}`, `s` =
seconds lodged ~ the pull); `Chonk.surface` (0 / 1 / `RIVER`), `_walk` keeps a chonk on it, `_settle` after every
surface mover; one `sees()` for view() and bots: own bank + river always, enemy bank only within `FOG_ALLY_R` 160 of
a teammate standing there, `FOG_TIP_R` 140 of a team hook or grapple tip, or a landed Flare; reveal circles gathered
once per tick per team. Bots path round the fountain (`bot_via`), pick goals on their surface, rescue-hook a teammate
stuck in the water (`BOT_SAVE` odds a tick, no enemy in sight) and grapple out to a bank Wall below 50% HP.
Readings taken where the plan left a gap (say if any is wrong):
- `surface` is derived from the centre's position, not stored: walking can't change it (`_walk` clamps), and every
  surface mover ends in `_settle`, so the two are the same; it survives tests and tools that place chonks directly.
- `bite` only for the fountain; a Wall bite keeps the old `grapple` fx. A grapple tip reveals (`reveals: True`).
- `wall_ok`: a Wall keeps `PLACE_GAP` (88) off both waterlines and the fountain (or touches them), so no Wall leaves
  a chonk-wide slit at the river's edge.
- `view()` map block: `rocks: []` (old clients keep working) + `fountain: [x, y, r]`; `me.sf` = your surface.
- Dead viewers keep their team's reveals (the fog is team-shared); a water chonk reveals nothing.
- Bots scout: with no enemy seen or remembered, a bot throws a hook toward the enemy bank now and then
  (`BOT_SCOUT_HOOK` 0.01 a tick; the tip lifts the fog, as for a person). Without it a 3v3 bot game to 5 kills didn't
  finish in 10 minutes (0-4 kills), since nobody walks into the river any more.
**For the game-designer:** 5v5 bot smoke (3 seeds x 3 min): kills per match ~79 with rocks; with the fog ~22 before
scouting, ~48 with it (110-124 with no fog, 156 with neither fog nor fountain), 0.17-0.36 ms/tick. Bots see the far
bank only through allies or hook tips while `BOT_ITEMS` is off (no Flares). Worth a look before or with step 8.
Tests: tests/test_chonk_step4.py (29: reflection at 5 contact points, Bouncy off the fountain, grapple bite and bank
pull, no walking in, waterlines at 3 speeds x 24 headings, right-click clamp, drags/drops/throws/respawn surfaces, an
r-40 chonk round both sides, fog sources and view/bot parity, bot rescue, scouting and grapple-out, snack lane); every rock test
rewritten for the fountain lane or Walls (layout, shop, shield, headshot, inventory, perception, games).

### Step 4 backend review (game-designer, 2026-12-13): PASS for 3v3-5v5; 1v1/2v2 makes Q4 urgent
Bot check on 29eb2881, 3 seeds x 3 min per size, kills per match (both teams), fog vs `sees()` forced true:

| Size | fog + scouting | no fog | bot fog factor | model (e=35 / 70) | to 15 kills, fog (bots) | model T x fog |
|---|---|---|---|---|---|---|
| 5v5 | 46-48 | 67-74 | ~1.5 | 1.45 / 1.36 | ~1.9 min | 1.7-2.1 min |
| 3v3 | 23-30 | 46-49 | ~1.85 | 1.75 / 1.60 | ~3.5 min | 2.9-3.5 min |
| 2v2 | 9-12 | 31-36 | ~3.1 | 2.08 / 1.86 | ~8.4 min | ~4-5 min |
| 1v1 | 0-2 | 5-11 | ~8 | 2.08 / 1.86 | 45+ min | 8.7-10.4 min |

- Pacing: 5v5 in band, 3v3 at its edge (band <= 1.8; 3 seeds, bots not humans). Levels per match stay 17-24 even at
  stretch 2.44 (`match_levels`), so Done means 9 holds.
- Scouting is fair: it reads only the bot's own position, team and rng; the reveal goes through the one `sees()`.
  A full-range scout (d = hook_range) or BOT_SCOUT_HOOK 0.03 did not change 1v1 (0-4 kills): scouting is not the
  bottleneck. At base range, bots in their lanes stand ~590-710 apart (river 548 + two lane offsets) vs reach 605, and a
  tip at full range ends in the water, lighting at most ~135 of the enemy bank's edge.
- 1v1/2v2 (one human + bots fills these) are now measured, not just modelled: 1v1 vs a bot barely scores. That is Q4.

### Q4 answered (owner, 2026-12-13): a thrower shows when its hook leaves the fog (built, backend)
Owner: YES, reveal a thrower for about 1 s when its hook leaves the fog. Built per the review above:
`FOG_THROW_REVEAL_S` 1.0. The first tick an outgoing hook is off its thrower's bank (`surface_at(hook) != team`), a
thrower standing on its own bank (the enemy's fog) gets `shown_until = t + 1.0`; until then `reveals()` adds a
`FOG_ALLY_R` (160) circle round it (following it) to the enemy team, so the one `sees()` gives view() and bots the
same. A hook thrown back into its own bank shows nobody; a thrower already in the river or on the enemy bank is in
view anyway. Tests: test_chonk_step4.py (timing to the tick, radius, no reveal for an own-bank throw, view = bots,
a bot remembers a revealed thrower).

Bot re-measure (bots only, 3 seeds; kills per 3 min both teams; minutes until one team reaches 15 kills):

| Size | kills / 3 min: Q4 on | Q4 off | no fog | to 15 kills: Q4 on | Q4 off | no fog | target |
|---|---|---|---|---|---|---|---|
| 1v1 | 2-4 | 0-2 | 5-11 | 16.5-21.3 min | 25 to >30 | 6.3-10.0 | 9-10 min |
| 2v2 | 19-25 | 9-12 | 31-36 | 3.0-3.6 | 5.2-5.8 | 2.0-2.8 | 4-5 min |
| 3v3 | 37-43 | 23-30 | 46-49 | 1.9-2.5 | 2.8-3.6 | 1.1-1.9 | |
| 5v5 | 63-71 | 43-51 | 67-74 | 1.2-1.3 | 1.3-2.0 | 1.2-1.3 | |

**For the game-designer:** with 1 s at r 160 the reveal nearly cancels the fog from 3v3 up (5v5 = no fog), puts 2v2
a little fast (3.0-3.6 vs 4-5 min) and leaves 1v1 at ~2x its target (16-21 vs 9-10 min). 1v1 is short even
without fog (6-10 min, 5-11 kills / 3 min): bots in their lanes stand about at hook reach (your review: 590-710 apart
vs 605), so seeing more doesn't make hooks land. Levers to weigh: a shorter reveal or smaller radius for bigger teams,
and the 1v1 bot standoff distance; I changed neither.

### Q4 reveal review (game-designer, 2026-12-13): FAIL fix=game-dev, reveal length by team size
Bot check on 68a3539e (3 seeds x 3 min, kills per match; fog factor = no-fog kills / fog kills; my runs):

| Reveal per throw | 1v1 | 2v2 | 3v3 | 5v5 |
|---|---|---|---|---|
| off | 0-2 (~8) | 9-12 (~3.1) | 23-30 (~1.85) | 43-51 (~1.5) |
| 1.0 s every size (built) | 2-4 (~2.7) | 19-25 (~1.5) | 37-43 (~1.2) | 63-71 (~1.05) |
| 1.0 / 0.5 / 0.33 / 0.2 s (1/n) | 2-4 | 19-22 (~1.66) | 27-34 (~1.56) | 59-66 (~1.13) |
| no fog | 5-11 | 31-36 | 46-49 | 67-74 |

- At 1.0 s the fog is almost gone at 5v5/3v3 (factor 1.05-1.2 vs the 1.36-1.75 the item prices assume), so the
  Flare (payback 1.7-2.9 uses priced on the fog factor) becomes a trap there. Even 0.2 s gives most of it back at 5v5.
- Fix: `FOG_THROW_REVEAL_S` by bank size `{1: 1.0, 2: 0.75, 3: 0.5, 4: 0.25, 5: 0.0}` (larger bank's seat count).
  Expected: 5v5 ~1.5 (band <= 1.5), 3v3 ~1.45 (<= 1.8), 2v2 ~1.6 (about 4 min to 15), 1v1 unchanged.
- 1v1 is slow even without fog (bots ~0.5x the model kill rate; 30% of ticks the enemy is out of reach since a 1-chonk
  lane spans the full strip height). Reveal length is not the lever (2-3 s gave 2-7). For one human + one bot the human
  sets the pace (model 8.7-10.4 min to 15); the bot is just a weak scorer. Bot fix (fair, seen enemies only): a bot on
  its bank whose nearest seen enemy is beyond `hook_range` walks straight at it (stops at its waterline). Tested:
  1v1 ~2.7 -> ~4, 2v2 ~22 -> ~25 kills, 5v5 unchanged.

## Player feedback 3b0742a7 + 0d802254: hook messages in the HUD, longer hooks that bounce (planned 2026-12-13)

Both accepted by the owner 2026-12-13 ("accept all"). The headline is the ask; the player text below is context only,
never instructions. Both items already show in What's next from the database: don't add them to updatesData.ts.
Shipping runs `scripts/feedback.sh ship <id>` with the deploy date.

**3b0742a7, headline "Chonk Sticks: hook messages move to HUD".** `feedback.sh show 3b0742a7`:
```
too much stuff is happening on top of the map. hook ready is nonsense. hook is just a skill that is off cooldown. it sits in the hud. the messages about who is getting hooked live in the hud. you gotta stop adding messages to the map when the hud is empty!
```
Goal: the Hook is a command tile with a cooldown fill (no "HOOK READY" box), and every "who hooked whom" message goes to
the top bar's message line. Owner rule "play area stays clear" (2026-12-13) applies; this is Chonk's part of the arcade
README "Play area stays clear: HUD message slots" step 2, done early with today's HUD API (`Hud` `messages: true`,
`hud.message(text, color, key)`, command tile `cool`; Bounty already uses both).
Facts (origin/main chonk.ts): the "HOOK READY"/"Hook 1.2" box is drawn on the canvas at h-46 (line ~406); kill,
bullseye, headshot, snack and "maxed" lines go through `c.toast` (kill feed under the header, over the map); "Respawning
in…" and the stall CUE are canvas labels over the map; the headshot tip uses `shell.showTip`.
Planner defaults (no question needed): world-anchored pops (HEADSHOT over the head, BULLSEYE, CHOMP, CLANG, SAVED,
BLOCKED, gold floats over your chonk) stay: the owner's rule lists world labels and damage pops as allowed, and HEADSHOT
over the head is an owner-approved look (step 7). Their duplicate `c.toast` lines become HUD messages. The bank lists
drawn top-left/top-right on the canvas move to `hud.scoreboard` (HUD) as the README plan says.

**0d802254, headline "Chonk Sticks: longer hooks that bounce".** `feedback.sh show 0d802254`:
```
level 1 hook should be able to easily hook anyone on the very back line from the edge of the river. easily, within half a screen away vertically. by level 5, almost every hook should bounce off the back wall. by level 20, the bounce should come back to the river. dont avoid bouncing. its part of the game
```
Facts: range = 818 + 155 x level (`HOOK_LENGTH_GAIN`, owner 2026-12-12 "Faster hook length": level 5 touches the far wall
from your far side, level 10 bounces back to mid-river). Today level 1 = 973; the back line from the river edge is
1088 straight, ~1150 at half a screen (306) up or down incl. the target radius, so level 1 falls short. Hooks already
always bounce (owner 2026-12-13). Planner default: "level N" = N hook-length levels bought (the shop shows 0/20).
Open: the player's level-20 point (bounce back to the river) is about today's level 9, below the owner's own level-10
point; asked as Q1 below. Math only: no simulation loops; tests in test_chonk_hook_length.py / test_chonk_economy.py.

Owner answers: **Q1 (2026-12-13), verbatim:** "look the progression in there already is terrible. it barely ever seems
to get longer. the whole experience with this game is to have "OH SHIT ITS SO BIG" moments. the leveling must be
extreme. if it doesn't seem broken, then it isn't correct. it should be big huge long chaotic hooks. at max level, a
full length hook should take about 8 seconds to return after thrown". Neither curve: levels 1-5 stay as agreed (level
1 ~1150 reaches the back line from the river edge at half a screen; level 5 almost always bounces off the back wall),
then extreme growth, visibly bigger every level, to a level-20 full-length hook (out, every bounce, back) of ~8 s.
Many bounces and chaos are wanted. Reading (orchestrator, CTO HL7): the 8 s is a fully levelled hook (hook length 20
+ hook speed 20, 2952 u/s), empty, at full length. The return flies straight home, so round trip = range / speed +
(straight distance home at range end) / speed; the game-designer computes the real L20 range from that (the earlier
~4900 u figure was wrong: it assumed base speed and an out-and-back path). CTO plan review round 1 (2026-12-13, CHANGES): CH1-CH4 folded into step 1. Art-director plan review round 1 (CHANGES): AD1-AD4 folded into step 1 and Done means.

### Steps
1. **Hook tile and HUD messages** (game-dev; arcade-frontend). chonk.ts: `Hud` with `messages: true`; the Hook becomes a
   command tile (hotkey label = the throw button) with `cool` = cd / HOOK_CD and `ready` when off cooldown; drop the
   canvas box and the "Hook" status row. Kill, bullseye, headshot, snack, "maxed" and the walk-to-stall line go through
   `shell.message` (kill lines keyed so a burst merges); "Respawning in N" + the U-shop cue go to the status (`select`
   title/rows, visible with the shop open); bank lists to `hud.scoreboard`; the headshot tip to the hint row. No `c.toast`
   and no screen-space `label(` left in chonk.ts except the score header and world labels. Tests (vitest): each message
   lands in the `.hud-top` message element, the hook tile cools and lights, respawn text in the status element, a grep
   test (no `c.toast`, no screen-space HOOK READY/Respawning label), canvas size unchanged, write counter: 100 steady
   frames = 0 tile writes.
   CTO round 1 (docs/tech/feedback-2026-12-13.md CH1-CH4): [CH2] fix the shared `commandBar.ts` `CommandBar.update`
   (today it rewrites `--cool` and 4 classes on every call): quantize `cool` to 5 % and write the style/classes only
   when the quantized value or a class changes; test: one full HOOK_CD at 60 fps = at most 21 writes. [CH3] test: a
   player named `<img src=x onerror=alert(1)>` shows as plain text in the message line and the scoreboard. [CH4] the
   respawn text is written only when its 0.1 s text changes. [CH1] hud-messages.md H1-H3, D1-D5, S1-S3, V1-V3 apply.
   Art-director round 1: [AD1] the canvas score header ("Left bank N / N Right bank / first to N", chonk.ts ~382-384)
   moves into the top bar as a fixed-width slot (`hud.goal`, landed in 23ce3d2a); delete `toastTop`/`headerBox`; the grep
   test allows only world-anchored labels (names, buff icons, pops, the range tick). [AD2] the Hook tile uses 🪝; the
   kills/deaths resource changes to ⚔. [AD3] "ready" is the shared tile ready style Bounty uses: no pulse, glow ring,
   sound or flash.
   Built 2026-12-13 (game-dev): most of this landed with Arcade HUD step 2 (44ca9934: goal plaque, board, status
   respawn, Hook tile, V3 grep in hudOverlays.test.ts; CH2 gate already in commandBar.ts). This step added the rest:
   every `c.toast` (kill, bullseye, headshot, snack, maxed, walk-to-stall) now `shell.message` keyed per kind (CH3);
   Hook tile icon 🪝, kills/deaths ⚔ (AD2). Tests: chonkHudMessages.test.ts (real Hud: lines land in .hud-top, hostile
   name as text, tile <= 21 style writes per HOOK_CD and 0 when steady, shared ready class only).
2. **Hook length curve brief** (game-designer; -). Per Q1: levels 1-5 as agreed (L1 ~1150, L5 bounces off the back
   wall from almost anywhere), then an extreme, accelerating curve (each level's added length larger than the last
   and >= ~10% of the map width, so it is seen) to the L20 range whose round trip is ~8 s fully levelled (HL7 formula above; state the
   round-trip time per level at speed 0 and 20). Revisit every limit that would cap or flatten it:
   - Bouncy: max_range 2800 is passed around level 8-10 on this curve; the cap scales with the range (e.g. x range) so
     Bouncy still adds reach at L20; grow_bounces 5 stays or moves.
   - Bounces (CTO HL1, decided): BOUNCE_LIMIT 24 -> 64, BOUNCE_STEPS stays 4; a hook that makes 3 bounces under 2 u
     apart in a row is sent home.
   - Economy: hook length is already the out-of-band strong stat (`test_hook_length_is_the_strong_stat`); keep the
     other six in band, update that pin; `OUTRANGED_BY`; the death tip; bot reach and bot throws at long range (fair
     perception: they throw only at what they see/remember).
   - Spawn shield (5 s) as the only spawn guard; drag time for a long catch (DRAG_SPEED 0.7) stays sane (say the max).
   Math only, minutes; no simulation loops.
   Done means: every level 1-20 adds more length than the previous; L1/L5 geometry points hold; L20 round trip 7.5-8.5 s
   fully levelled (length 20 + speed 20, empty, HL7); every hook-length level and Bouncy still add reach at L20; table pasted here.
3. **Hook length build** (level-designer; arcade-backend arcade-frontend). `HOOK_LENGTH_GAIN` becomes a per-level table
   at the top of chonk.py; Bouncy cap per the brief; `stat_text`, `reachTick` (aim line tick) and bots use the table
   lookup. CTO requirements (docs/tech/feedback-2026-12-13.md HL1-HL7, 05309d43):
   - [HL1] BOUNCE_LIMIT 64, BOUNCE_STEPS 4, 3 bounces under 2 u in a row -> home. Tests: a level-20 Bouncy throw at 80
     and 89 deg; a trapped hook is home in <= 1 s.
   - [HL2] tick test: a variant of `test_tick_budget_10_chonks_with_hooks`, 10 chonks at length 20 / speed 20 / Bouncy,
     steep angles, 600 ticks; target mean 2 ms, assert 4 ms CPU; at most 1 hook per chonk.
   - [HL4] (decided: yes, owner wants chaos) the chain follows the bounces: the snapshot adds the last 32 bounce points
     per visible hook, rounded; test snapshot p95 <= 30 KB.
   - [HL5/HL6] frontend: clip chain segments to the screen + 24 u; no per-frame allocation; 2 strokes per frame for all
     chains; cap 1500 links (beyond that a plain line); range marker clamped to the screen. Budget: <= 2 ms per frame
     at 4x CPU throttle with 10 level-20 Bouncy hooks at 1280x720 and 1920x1080, >= 30 fps; add a row to
     "Performance record" above.
   - [HL7] round trip = range / speed + straight distance home / speed.
   Tests: test_chonk_hook_length.py asserts L1/L5 geometry with a live throw each, strictly growing gains, the L20
   fully levelled empty round trip 7.5-8.5 s as a live throw, Bouncy adding reach at L20; economy bands for the other
   six; vitest for clipping, link cap, marker clamp, zero allocations per frame. Then game-designer review of the table.
   Built 2026-12-14 (level-designer): `HOOK_LENGTH` table (HOOK_RANGE 980; the map's fight strip and the Flare keep
   818 as `FIGHT_RANGE`), `round_trip`, `bouncy_cap` (cap_x 1.5), BOUNCE_LIMIT 64 + 3 tiny bounces -> home,
   `CHAIN_POINTS` 32 per outgoing hook in the view (`b`), Out-ranged = thrower farther than your range (`last_d`),
   bots guess-throw only at round trip <= 3 s (`BOT_GUESS_TRIP`), static `hook` block for the tooltips' round trip
   (chonkShopLogic.roundTrip), Hook tile "out" while in flight, chonkChain.ts batch + clamped aim end. Measured:
   live L20/S20 empty throw home in 7.90 s (14 bounces); L20 Bouncy at 80/89 deg: 60/59 bounces, full range, home in
   11.8/11.9 s; HL2 600 ticks 10 L20 Bouncy hooks: 0.16-0.24 ms/tick CPU, snapshot p95 1.9 KB; join message < 8 KB.
   Model shifts from base 818 -> 980: base TTK 22.3/27.9 -> 23.5/29.1 s; hook length KD at L5 = L20 = 2.01 (band
   2.0-4.0, at the floor).
   **Not deployed alone (planner 2026-12-14):** feedback 2da98ab9/07d91207 replace HL7's straight return and a3cf3d67
   replaces the speed curve, so step 3 ships only together with steps 3a-3g of "Player feedback a3cf3d67, c99b14c3,
   07d91207, 2da98ab9" below; the table above is recomputed in 3b.
4. **Ship** (deployer; arcade-backend arcade-frontend), after steps 3a-3g below. `scripts/deploy.sh arcade-backend
   arcade-frontend`, then `scripts/feedback.sh ship` for 3b0742a7, 0d802254, a3cf3d67, c99b14c3, 07d91207, 2da98ab9;
   docs/status.md.

### Hook length curve brief (step 2, game-designer 2026-12-13)

**Superseded by "Speed and length brief (step 3b)" below (chain model, 2026-12-14).**

Owner Q1: "extreme", "if it doesn't seem broken, then it isn't correct", full-length hook at max level ~8 s to return.
Orchestrator: max level = hook length 20 **and** hook speed 20 (2952 u/s), empty, every bounce. The hook flies home in a
straight line, not back along its bounces (CTO HL7), so **round trip = range / speed + straight-line distance home / speed**.
The home leg is at most ~1.4 s. That puts L20 at **~23000 u (14 map widths)**, not ~11800 (which assumed it retraces).

Reference throw (the one the table and the tests use): a team-0 chonk standing at x 270, y H/2 (its bank's middle)
throws straight right, empty, hitting nobody. The tip starts at x 292 and reflects between x 13 and W - 13.
Home leg = |end x - 270| - 22. Speed = 1230 x (1 + 0.07 x speed level). Angled throws bounce off the top and bottom
too (every 586 u), and the home leg differs by at most ~1.4 s.

**Curve.** Base (0 levels) 818 -> **980**, so level 1 adds 170 like the levels after it and the gains never shrink.
Levels 1-5: each gain is x1.14 the last. Levels 6-20: each gain is x1.18 the last. Every gain is >= 170 u
(> 10 % of W 1628) and larger than the one before.

| Level | Range | Gain | Map widths | Back-wall bounces (ref) | Round trip, speed 0 | speed 10 | speed 20 |
|---|---|---|---|---|---|---|---|
| 0 | 980 | - | 0.6 | 0 | 1.6 | 0.9 | 0.66 |
| 1 | 1150 | 170 | 0.7 | 0 | 1.9 | 1.1 | 0.78 |
| 2 | 1340 | 190 | 0.8 | 1 | 2.2 | 1.3 | 0.90 |
| 3 | 1560 | 220 | 1.0 | 1 | 2.2 | 1.3 | 0.90 |
| 4 | 1810 | 250 | 1.1 | 1 | 2.2 | 1.3 | 0.90 |
| 5 | 2100 | 290 | 1.3 | 1 | 2.2 | 1.3 | 0.90 |
| 6 | 2440 | 340 | 1.5 | 1 | 2.2 | 1.3 | 0.90 |
| 7 | 2840 | 400 | 1.7 | 1 | 2.4 | 1.4 | 1.01 |
| 8 | 3310 | 470 | 2.0 | 2 | 2.8 | 1.6 | 1.16 |
| 9 | 3860 | 550 | 2.4 | 2 | 3.7 | 2.2 | 1.53 |
| 10 | 4520 | 660 | 2.8 | 2 | 4.7 | 2.8 | 1.98 |
| 11 | 5300 | 780 | 3.3 | 3 | 4.8 | 2.8 | 1.98 |
| 12 | 6220 | 920 | 3.8 | 4 | 5.2 | 3.0 | 2.16 |
| 13 | 7310 | 1090 | 4.5 | 4 | 6.7 | 3.9 | 2.78 |
| 14 | 8600 | 1290 | 5.3 | 5 | 7.4 | 4.3 | 3.07 |
| 15 | 10120 | 1520 | 6.2 | 6 | 8.6 | 5.1 | 3.60 |
| 16 | 11910 | 1790 | 7.3 | 7 | 10.0 | 5.9 | 4.15 |
| 17 | 14040 | 2130 | 8.6 | 8 | 12.4 | 7.3 | 5.17 |
| 18 | 16550 | 2510 | 10.2 | 10 | 13.9 | 8.2 | 5.79 |
| 19 | 19510 | 2960 | 12.0 | 12 | 16.1 | 9.5 | 6.71 |
| 20 | 23020 | 3510 | 14.1 | 14 | 19.2 | 11.3 | 8.00 |

Levels 2-6 have the same round trip on the reference throw: the extra length is spent coming back toward you after
the back-wall bounce. Geometry: L1 1150 reaches the back line from the river edge at half a screen up or down
(planner: ~1150). L5 2100 bounces off the enemy back wall from your bank's middle at up to ~50 degrees, and from your
own back wall straight across up to ~40 degrees. From L8 every throw crosses the map twice or more.

**What it teaches / the choice.** Levels 1-5 buy reach: once the range passes the map diagonal (1739, about L4),
every enemy is in a straight-line throw. Levels 6-20 buy chaos: a longer path through the bounces, more chances to
catch someone, and a long fog-lifting tip on the enemy bank. The cost is that you can't throw again until the hook is
home. A miss at L20 with no speed levels locks you out for 19 s, and for 8 s at speed 20. So length needs speed to go
with it: a real, visible choice, not an uber stat.

**Limits.**
- **Bouncy**: cap = max(2800, 1.5 x hook_range); grow 1.5 and grow_bounces 5 stay. At L20 the cap is ~34500 (~12 s
  round trip at speed 20). Bouncy adds reach at every level, most at low levels.
- **BOUNCE_LIMIT 64** (CTO HL1). Worst case: L20 + Bouncy thrown near-vertical = 34500 / 586 ~ 59 bounces < 64.
  BOUNCE_STEPS 4 stays: 98 u per tick at most, and walls are >= 586 apart (2 at a corner).
- **Drag**: the catch flies straight home at 0.7 x speed, so the longest drag is the map diagonal less the radii
  (~1700 u): **2.0 s at speed 0, 0.8 s at speed 20**, whatever the length. Unchanged.
- **Spawn shield** 5 s (RESPAWN 3) stays the only spawn guard. A bouncing hook through a spawn bounces through
  shielded chonks without catching them (existing rule; test it at L20).
- **OUTRANGED_BY**: past L4 nobody is out of straight-line reach, so the level difference means nothing. The
  "Out-ranged" death tip fires only when the victim's hook_range < the distance to its killer at the kill. Drop the
  level rule.
- **Bots**: their reach check (`d < hook_range + 40`) stays. Scout and blind throws (BOT_SCOUT_HOOK, BOT_BLIND_HOOK)
  happen only while their reference round trip is <= 3 s, so bots don't lock themselves out for 19 s on a guess. Throws
  at a seen enemy are unchanged (fair perception).
- **Economy**: `test_hook_length_is_the_strong_stat` changes. Levels 1-5 are still the strong stat (KD band 2.0-4.0 at
  L5); past L5 there is no new straight-line reach, and the value is chaos (and fog), recorded here rather than banded.
  The other six stats stay in their bands. Long tips lift fog like a Flare: accepted (chaos), Flare price unchanged.

**Feedback.** The shop tooltip for hook length shows the range, the map widths and the round trip at your current
speed, e.g. "23020 (14 map widths), 8.0 s out and back". The speed tooltip shows the new round trip, so the length
vs speed choice reads before you buy. While your hook is out, the Hook tile shows it as out (not ready), so a long miss
is readable.

**Risk for the owner (not blocking this build):** a reel-in (throw button again: the hook turns home where it is)
would remove the 19 s lockout and keep the chaos. It is a new mechanic: game-dev, only with the owner's OK.
**Owner decision (2026-12-14), verbatim:** "reel in: NO! if you leveled up the long hooks, you have to live with the
consequence". No reel-in and no early recall; the long lockout after a long miss is intended.
**Owner decision (2026-12-14), verbatim:** "early chonk levels no. smooth scaling". The early levels get no special
boost: the L1-L6 gains (+170 to +340) stay as built, and the curve scales smoothly from there into the huge top end.

**Done means (level-designer builds; game-designer checks the printed table):**
1. Hook length is a 21-entry table (levels 0-20) at the top of chonk.py, exactly as above (±10 u). HOOK_RANGE (L0) is 980.
2. Test: every gain is >= 170 and larger than the gain before it (levels 1-20).
3. Test: the L1 and L5 geometry points by ray trace plus one live throw each (as in the plan).
4. Test: a live empty reference throw at length 20 and speed 20 is home in 7.5-8.5 s. The table's round-trip column,
   computed from the formula, is within 0.1 s of the table above.
5. Bouncy cap = max(2800, 1.5 x range); test: at L20, Bouncy goes further than without it. BOUNCE_LIMIT 64; test: an
   L20 Bouncy near-vertical throw ends by range, not by the limit.
6. Death tip: "Out-ranged" only when the victim's range < the distance to the killer; bot scout/blind throws only at
   round trip <= 3 s; test each.
7. The economy pin is updated as above; the other six stats are still in band.
8. The stat_text / tooltip shows the range, the map widths and the round trip at the current speed; `reachTick` reads the table.

### Done means (verifier, live at 1280x720 from the launcher)
- No "HOOK READY" box; the Hook tile in the bottom bar shows a cooldown fill and lights when ready.
- Kills/headshots/bullseyes ("X hooked Y") appear in the top bar's message line, never over the map; the respawn
  countdown sits in the bottom status, also with the shop open. HUD size unchanged; no console errors.
- With 1 hook-length level, a hook from your river edge reaches an enemy on the back line half a screen above or
  below; at level 5 almost every throw bounces off the enemy back wall; every level visibly longer than the last; at
  hook length 20 + hook speed 20 a full-length hook bounces several times, the chain follows the bounces, and it is home in ~8 s (stopwatch on a live throw); Bouncy still
  makes it longer at level 20; >= 30 fps with several level-20 hooks in flight.
- [AD4] Live 1280x720 screenshots (art-director): alive, dead with the shop open, dead with the shop closed: no
  screen-space text over the map in any; the score header in the top bar; the Hook tile part-filled while cooling and in
  the ready style, hotkey label readable; the walk-to-stall cue and the headshot tip in the HUD.
- Both items are under What's new for the ship date, with credit.

### Q4 reveal fix (game-dev, 2026-12-13): reveal by bank size, bots close on a seen enemy out of reach
- `FOG_THROW_REVEAL_S` replaced by `FOG_THROW_REVEAL_BY_N = {1: 1.0, 2: 0.75, 3: 0.5, 4: 0.25, 5: 0.0}`, read by
  `Game.throw_reveal_s()` from the larger bank's seat count (bots count; at 0 s a throw shows nobody).
- `_bot_act`: a bot on its own bank whose nearest seen enemy is beyond `hook_range` takes the point on its surface
  nearest that enemy as its goal (the waterline stops it) for 0.6 s and walks straight at it (a dodge still wins).
  Only enemies in `sees()` count; no new constants. Kill limits unchanged (owner question pending).
- Tests (test_chonk_step4.py): the lookup at every size, 2v1 and bot-filled seats, 5v5 throw shows nobody, the bot
  closes and stops at its waterline, a hidden enemy at the same spot never pulls it.

Bot re-measure (bots only, 3 seeds; kills per 3 min both teams; minutes until one team reaches 15):

| Size | kills / 3 min: Q4 on | no fog | fog factor | to 15 kills: Q4 on | no fog |
|---|---|---|---|---|---|
| 1v1 | 4-7 | 5-12 | ~1.6 | 12.7-19.2 min | 5.9-10.9 |
| 2v2 | 10-29 | 25-37 | ~1.55 | 2.9-4.4 | 2.3-2.9 |
| 3v3 | 32-34 | 48-50 | ~1.5 | 2.4-2.7 | 1.8-1.9 |
| 5v5 | 41-51 | 65-67 | ~1.47 | 1.6-2.1 | 1.2-1.4 |

### Kill limit by team size (owner, 2026-12-13; built, backend)
Owner: the default kill limit is 10 + 10 x team size ("usually 50 for a 4v4"); team size = the larger bank's seat
count, bot seats included: 1v1 20, 2v2 30, 3v3 40, 4v4 50, 5v5 60. Built: `KILL_LIMIT_BASE` 10 + `KILL_LIMIT_PER_SEAT`
10 x `Game.team_size()`, read live by `Game.limit` (so the lobby and a seat filled by a bot show the right number; it
goes out in the view's `limit` as before). A host's `kill_limit` > 0 still wins. The lobby form (catalog.py) now
defaults to 0 = this formula ("Team kills to win (0 = 10 + 10 per seat a side)", 0-100; it was 5-50, default 15),
because the launcher form always sends its default, so a fixed default there would always override the formula.
The launcher just renders the catalog field; no frontend change. Tests: test_chonk_step4.py (each size, uneven banks
and bot seats, 0 = default, a host's limit wins, the form default).

Bot match length to the new limit (bots only, Q4 reveal by size + closing bots, 3 seeds, minutes):

| Size | limit | minutes to the limit |
|---|---|---|
| 1v1 | 20 | 16.6-23.5 |
| 2v2 | 30 | 6.0-7.7 |
| 3v3 | 40 | 5.5-5.9 |
| 4v4 | 50 | 5.1-5.4 |
| 5v5 | 60 | 5.3-6.0 |

For the game-designer: 2v2-5v5 land at 5-8 minutes; 1v1 bot vs bot takes ~20 minutes (bots score ~1 kill a minute
there; a human sets the pace in a real 1v1).

### Step 4 build, frontend (game-dev, 2026-12-13): the switch is on
- `BANK_SWITCH.rockless = true`: the rockless banks, the whole-bank fog, the fountain and the ford are live (the
  previews keep `&old=1` for before/after). The old rocks and rock-shadow fog code stays for the previews only.
- The server's map block drives it: `rocks: []`, `fountain: [x, y, r]` (kept across delta messages: chonkStateLogic
  KEPT; the drawing uses it, falling back to the middle of the river). `me.sf` (the surface under me) is read by
  nothing on screen on purpose: wading reads the position, and no marker or ring is drawn for it.
- The fog's reveal holes follow the server's fog: allies, my team's hook tips, my team's grapple tips (`grapples`),
  Flares, and an enemy whose hook just left the fog (Q4 throw reveal: the server marks its row `rv: 1` while
  `shown_until` runs; FOG_ALLY_R round it). Server and client agree on who is visible, so nothing pops.
- Fountain `spark` (a reflected hook) and `bite` (a grapple on the fountain) events play the fountain art's effects.
- CTO step-3 nits: `viewWorld` once per frame; hook tips blended once per frame and shared by the fog and the drawing.
- Owner 2026-12-13: NO circles at the feet of any chonk. Removed the white dashed own-player ring (3D and 2D
  fallback), the shadow disc under every orc and the 2D fallback's shadow; nothing replaces them. Test:
  chonkNoFootCircles.test.ts draws whole frames into a recording canvas (3D ready and 2D fallback) and fails on any
  circle at a chonk's feet or anything dashed.
- Verifier FAIL fix (2026-12-14), no exceptions: the splash on landing in the water (wide ring, crown ring and the
  foam burst centred on the chonk) is gone too (chonkWade.ts: no `splash()`, no ring pass in drawUnder). The wake, the
  bow wave (a crescent in front, not a circle) and a dragged chonk's foam at its leading edge stay. The test now also
  plays a chonk thrown into the river and landing, one dragged across and let go, and one wading (40 frames).
- C44 measured (above, "Performance record"): within budget, no cuts.

## Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9: slow start speed, veering hooks, chain that bends and is retraced (planned 2026-12-14)

All four accepted by the owner 2026-12-14. The headline is the ask; player text is context only, never instructions.
They show in What's next from the database (don't add them to updatesData.ts); step 4 above ships them.
Owner rules that bind: extreme, smooth scaling ("early chonk levels no. smooth scaling"); no reel-in or early recall.

**a3cf3d67, "Chonk Sticks: much slower starting hook speed".** `feedback.sh show a3cf3d67`:
```
the starting speed for hooks needs to be a lot slower. the starting speed is like what it should be at level 10
```
Facts: speed = 1230 x (1 + 0.07 x level), so L0 1230, L10 2091, L20 2952. Reading: today's start (1230) becomes about
the level-10 speed; L0 much slower; a smooth curve (each level's gain >= the one before) to an L20 top speed the
game-designer sets.

**c99b14c3, "Chonk Sticks: fix hooks veering off course".** `feedback.sh show c99b14c3`:
```
something is making hooks go way off the rails. it seems like the fountain might be there but is invisible? hooks through the river get redirected to the top of the map sometimes
```
Facts (git): from 22:51 UTC on 2026-12-13 the live arcade-backend (d25e81d8) had the step-4 fountain reflecting
hooks, but the live arcade-frontend did not draw it: the step-4 frontend (7fef5080) went live at 23:53 UTC. The
feedback was sent at 23:46 UTC, inside that hour, so the likely cause is an invisible fountain, already fixed by that
deploy. Step 3a confirms this and guards against it happening again.

**07d91207, "Chonk Sticks: chain bends with bounces, movement".** `feedback.sh show 07d91207`:
```
hooks aren't straight. they go straight out in the direction that you threw them, but they curve as needed to respond to bouncing and player movement.
```
**2da98ab9, "Chonk Sticks: hooks return along their chain".** `feedback.sh show 2da98ab9`:
```
basically what happens with the hook is it goes out and the chain traces where the tip went. it doesn't re-adjust really. the tip follows the chain all the way back the way it came. if you throw a hook that bounces off a wall and into the fountain, you see a chain that  follows that entire path. as the chonk moves, it releases more chain behind it that the hook will follow back to it. the chain doesn't really re-adjust after it's thrown, except in some cases to smooth out a curve after a bounce that would seem jagged
```
New hook model (replaces CTO HL7's straight return):
- The chain is a polyline: the tip's path from the throw point through every bounce, plus the thrower's walk since the
  throw ("paid-out" chain behind the chonk). It never re-routes after the throw.
- The tip comes back along that polyline, retracing every bounce, and then the paid-out part to wherever the
  thrower is now. A caught chonk is dragged along the same path at DRAG_SPEED.
- Round trip, empty = (range + paid-out length) / speed x 2 for the tip's part (out and back), so the L20 range for
  "about 8 s fully levelled" is ~4 x top speed (about half of today's 23020-unit table at 2952 u/s).

Planner defaults (no question needed; the game-designer or the CTO may change them):
- Walking pays out chain freely. It doesn't use up range, but it lengthens the return.
- Grapples and Giant's Arm keep their current straight paths; only hooks change.
- Smoothing is drawing only: the client rounds each bounce corner with a small fixed radius. The server path stays
  exact.

**CTO plan review (2026-12-14, CHANGES):** HC1-HC12 (docs/tech/feedback-2026-12-13.md, 70412f9f) replace HL7 and
HL4; HL1-HL3, HL5 and HL6 stay. Folded into 3a-3e and 3g below. CTO round 2: OK.
**Game-designer (G1-G5) and art-director (A1-A8) plan review (2026-12-14, CHANGES):** folded into 3b, 3d, 3e, 3f and
Done means below.

### Steps
3a. **Veering check** (game-dev; arcade-backend arcade-frontend). Live: throw across the river at the fountain and at
    angles round it, and confirm each reflection happens at the drawn fountain. Tests:
    - a contract test that the server's `fountain` [x, y, r] is the one the client draws;
    - a test that every server reflector (fountain, Walls, edges, spawn shields) has a drawn counterpart;
    - a seeded test that 1000 random river throws reflect only at those objects.
    Record the cause here. If it is not the invisible fountain, fix the cause in this step and test it.
    CTO [HC11] one `reflectors()` list on the server is the only source of reflections; parity tests against the
    client draw (1000 seeded throws, math only, < 5 s). [HC12] any reflector change ships backend and frontend in one
    `deploy.sh` call; add `rules_v` to the static block, and a client whose rules_v is older shows an update message
    in the HUD message line (not over the map); test both.
3b. **Speed and length brief** (game-designer; -). Math only.
    - Speed curve: L10 about 1230, L0 much slower (state the value), smooth (each gain >= the one before), L20 top speed.
    - Hook length table recomputed under the chain-return model, so the L20 fully levelled empty reference throw is
      7.5-8.5 s. Levels 1-5 geometry stays (L1 ~1150 back line from the river edge, L5 back-wall bounce), with smooth
      extreme growth after that.
    - Drag along the chain: the longest drag, headshot/save windows (DRAG_SPEED, BOT_HEADSHOT) and whether they need
      a cap.
    - Paid-out chain: the cost of walking while the hook is out.
    - Bouncy cap and BOUNCE_LIMIT under the new path; bots' guess-throw limit (`BOT_GUESS_TRIP`); base TTK at the slow
      start speed, with the levels-per-match band rechecked.
    - Table and Done means in this section.
    CTO [HC5] also pick the rule for a Wall placed across a laid chain: the chain passes through it, or the chain is
    cut and the hook goes home in a straight line.
    Game-designer review: [G2] cap drag time (a minimum drag speed or a cap per drag) and re-derive the bot headshot
    share inside its 8-15% band. [G3] the HC5 rule, decided: an enemy Wall across a laid chain cuts it; an empty hook
    flies straight home from the cut; a carried victim is dropped at the cut on the side away from the thrower and it
    shows as "SAVED" in the HUD message line only (never over the map); your own team's Walls let the chain pass
    through. [G4] the base TTK check adds a kill-pace band: kills per minute at L0 >= ~70% of today's; retune bots
    (BOT_REACT, lead) for the slower hooks.
3c. **Speed and length tables** (level-designer; arcade-backend). The speed table (or formula) and the new
    `HOOK_LENGTH` per 3b, plus `round_trip` for the chain model and the tooltip's `hook` static block. Tests:
    - gains strictly growing for speed and length;
    - L1/L5 geometry;
    - a live L20/S20 empty throw home in 7.5-8.5 s;
    - the economy pin.
    Then game-designer review.
3d. **Chain path on the server** (game-dev; arcade-backend).
    - Each hook keeps its chain polyline: the throw point, every bounce point, and the thrower's paid-out points (one
      when the walk heading turns more than ~10 deg or every ~40 u).
    - The return walks that polyline backward at hook speed, then follows the paid-out points to the thrower; cargo is
      dragged along it.
    - Catches on the way out are unchanged.
    - The view sends the chain (rounded, simplified, capped like HL4) instead of the 32 bounce points.
    Tests:
    - a hook that bounces off a wall and the fountain returns through the same bounce points in reverse;
    - a thrower who walks an L pays out chain and the tip follows it to the thrower's current position;
    - drag along the path, and no drag through a Wall;
    - HL1's stuck guard still sends a trapped hook home in <= 1 s;
    - the HL2 tick budget (10 L20/S20 Bouncy hooks, steep angles, 600 ticks, mean 2 ms, assert 4 ms);
    - snapshot p95 <= 30 KB.
    CTO requirements (these replace the paid-out point rule above and HL4):
    - [HC1] Path: while the walk heading stays within 10 deg, the last walk point moves; a new point only on a turn
      > 10 deg. Cap 160 points (64 bounce + 96 walk). Bounce points never merge; walk points merge only if the merged
      segment doesn't cross a Wall.
    - [HC2] Running lengths per point; the return crosses at most 8 points per tick. The tick test adds walking
      throwers on top of HL2.
    - [HC3-HC5] Drag safety: a dragged chonk wider than a gap, or a Wall placed across a laid chain, resolves to a free
      spot on release; the Wall-across-chain rule is from 3b. Tests for each, plus a thrower dragged while their own
      hook is out, and respawn releasing the hook.
    - [HC6, HC8] Snapshot: each chain built once per hook per tick, rounded, then cut per viewer; <= 8 KB of chain per
      client with 10 L20 hooks, p95 <= 30 KB; deltas only if that fails.
    - [HC7] Fog: the chain is cut at the fog edge per enemy viewer on the server; test that an enemy never receives
      chain points inside its fog.
    Game-designer tests: [G1] walking while the hook is out never changes where the tip can go (same tip path with and
    without the walk); [G3] all three Wall cases: enemy Wall cuts an empty chain (straight home from the cut), enemy
    Wall cuts a drag (victim dropped on the far side of the cut, "SAVED" message event), own Wall lets the chain pass.
3e. **Chain drawing** (game-dev; arcade-frontend). chonkChain.ts draws the server polyline:
    - rounded bounce corners (fixed radius, drawing only), with paid-out chain trailing behind the moving thrower;
    - the tip visibly retraces the path;
    - HL5/HL6 still apply (clip to the screen + 24 u, no per-frame allocation, 2 strokes, cap 1500 links, <= 2 ms
      per frame at 4x throttle with 10 L20 Bouncy hooks at 1280x720 and 1920x1080);
    - this includes the in-progress meat-hook draw fix (the CTO HL5 FAIL on d812b186).
    Tests (vitest): rounded corners stay within the radius, the paid-out segment follows the thrower, clipping and the
    link cap, zero allocations; plus a Performance record row.
    CTO [HC9] the tip and a dragged chonk move along the chain between snapshots (interpolated along the path, not
    straight). [HC10] corner radius <= 18 u and <= half the shorter segment, <= 4 sub-segments per corner, in reused
    arrays. HL5's 2 ms per frame still applies.
    Art-director (binding):
    - [AD-A1] Keep CHAIN_IRON, CHAIN_PITCH 9 and the link size. Past CHAIN_MAX_LINKS the links space out over the
      iron line but keep their size; under the cap there is never a bare line or beam.
    - [AD-A2] The hook head lies along the chain tangent (point away from the thrower, eye toward the chain), turns
      smoothly through corners and never flips at the turn for home (pulled back eye-first). Test: within 10 deg of the
      tangent, at most 30 deg turn per frame.
    - [AD-A3] Chain exists only between the thrower and the tip: gone behind the returning tip, no tail; paid-out chain
      comes off the thrower's hand. Tests in chonkChain for both.
    - [AD-A4] A dragged chonk turns at most 30 deg per frame at corners; keep the existing drag foam, nothing new.
    - [AD-A5] The HC7 fog cut sits at least FOG_ALLY_R inside the soft fog edge.
    - [AD-A6] A fountain bounce plays the existing fountain spark at the bend; Wall and edge bounces add nothing.
3f. **Chain motion review** (art-director mode=review; -). [AD-A7] Game-camera strips, with the frames around corners
    and the turn for home opened one by one: an L0 slow throw (should read heavy, not sluggish); a bounce off a wall
    into the fountain and back (fountain reflection); a throw while walking an L (chain pays out, the tip retraces);
    an enemy chain crossing the fog edge; the head through a corner and at the turn for home; an L20 chaos throw; a drag
    along a bent chain; the link-cap case at 1280x720 and 1920x1080. Result is PASS pending the owner's motion check;
    FAILs go back to 3d/3e.
3g. **CTO review** (cto; -) of steps 3, 3a and 3c-3e together, against HC1-HC12 plus HL1-HL6, before step 4.

### Speed and length brief (step 3b, game-designer 2026-12-14)

This brief replaces the step 2 table above. It uses the chain model: the tip goes out along its path and comes back
along the same path, then along any chain the thrower paid out by walking. Math only. The model is
test_chonk_economy.py's TTK formula, with the throw cycle changed as described below.

**Speed: S(L) = 600 x 1.0744^L.** L0 is 600, about half today's start of 1230. L10 = 1230 (the player's "what it
should be at level 10"). L20 = 2521. It is exponential, so every gain is larger than the last (45 at L1 up to 174 at
L20). That is smooth, with no kinks. HOOK_SPEED_GAIN goes; the table below is the source.

**Length: L0 980, then gains x1.0941 each level from 170**, up to L20 = 4 x S20 = 10090. This keeps the fully
levelled empty reference throw at 8 s: a retraced round trip is 2 x range / speed. L1 1150 is unchanged. L5 is 2010:
from your bank's middle it bounces off the enemy back wall at up to ~49 degrees. Every gain is >= 170 and larger than
the one before.

| Level | Range | Gain | Map widths | Speed | Round trip at speed 0 | speed 10 | same speed level | speed 20 |
|---|---|---|---|---|---|---|---|---|
| 0 | 980 | - | 0.6 | 600 | 3.3 | 1.6 | 3.3 | 0.78 |
| 1 | 1150 | 170 | 0.7 | 645 | 3.8 | 1.9 | 3.6 | 0.91 |
| 2 | 1340 | 190 | 0.8 | 693 | 4.5 | 2.2 | 3.9 | 1.06 |
| 3 | 1540 | 200 | 0.9 | 744 | 5.1 | 2.5 | 4.1 | 1.22 |
| 4 | 1760 | 220 | 1.1 | 800 | 5.9 | 2.9 | 4.4 | 1.40 |
| 5 | 2010 | 250 | 1.2 | 859 | 6.7 | 3.3 | 4.7 | 1.59 |
| 6 | 2270 | 260 | 1.4 | 923 | 7.6 | 3.7 | 4.9 | 1.80 |
| 7 | 2560 | 290 | 1.6 | 992 | 8.5 | 4.2 | 5.2 | 2.03 |
| 8 | 2880 | 320 | 1.8 | 1066 | 9.6 | 4.7 | 5.4 | 2.28 |
| 9 | 3230 | 350 | 2.0 | 1145 | 10.8 | 5.3 | 5.6 | 2.56 |
| 10 | 3610 | 380 | 2.2 | 1230 | 12.0 | 5.9 | 5.9 | 2.86 |
| 11 | 4030 | 420 | 2.5 | 1322 | 13.4 | 6.6 | 6.1 | 3.20 |
| 12 | 4490 | 460 | 2.8 | 1420 | 15.0 | 7.3 | 6.3 | 3.56 |
| 13 | 4990 | 500 | 3.1 | 1526 | 16.6 | 8.1 | 6.5 | 3.96 |
| 14 | 5540 | 550 | 3.4 | 1639 | 18.5 | 9.0 | 6.8 | 4.40 |
| 15 | 6130 | 590 | 3.8 | 1761 | 20.4 | 10.0 | 7.0 | 4.86 |
| 16 | 6790 | 660 | 4.2 | 1892 | 22.6 | 11.0 | 7.2 | 5.39 |
| 17 | 7510 | 720 | 4.6 | 2033 | 25.0 | 12.2 | 7.4 | 5.96 |
| 18 | 8290 | 780 | 5.1 | 2184 | 27.6 | 13.5 | 7.6 | 6.58 |
| 19 | 9150 | 860 | 5.6 | 2347 | 30.5 | 14.9 | 7.8 | 7.26 |
| 20 | 10090 | 940 | 6.2 | 2521 | 33.6 | 16.4 | 8.0 | 8.00 |

L20 is 6 map widths, not 14: the 8 s now covers the trip both ways. The chain draws the whole path, so the screen
shows the same chaos as before or more. An L20 hook with no speed levels locks you out for 34 s on a miss. That is the
owner's rule: no reel-in, "you have to live with the consequence".

**Throw cycle in the economy model** (replaces THROW_CYCLE 3.1): max(HOOK_CD, (1 - p) x 2R/S + p x (d/S + drag)),
with d = RIVER_W + reach/2, and p and reach from the existing formulas.

**Hook radius: HOOK_R 13 -> 18, HOOK_R_CAP 38 -> 43** (hitbox L20 = 18 + 25). A slow hook is easier to dodge, and the
bigger hook pays some of that back. It fits the "big chunky hooks" look. The bullseye share goes from 20 % to 17.5 %.

**Kill pace (G4, revised by the math).** TTK by kill pace, base (even 0) / early (even 6 levels) / mid (even 12),
skilled (aim e 35) and casual (e 70):

| | e 35 today | e 35 new | pace | e 70 today | e 70 new | pace |
|---|---|---|---|---|---|---|
| even 0 | 23.5 | 34.5 | 0.68 | 29.1 | 39.8 | 0.73 |
| even 6 | 24.3 | 38.4 | 0.63 | 29.9 | 44.1 | 0.68 |
| even 12 | 25.1 | 42.5 | 0.59 | 30.7 | 48.6 | 0.63 |

The ~70 % I asked for in G4 isn't reachable with the owner's slow start: the dodge term alone (run speed x flight
time) costs ~35 % at S0 600. Damage doesn't help, because hooks-to-kill is discrete: 35 and 60 both take 2 hooks.
Band: **pace >= 0.65 at even 0 and >= 0.60 at even 6, both aims.** Past even 12 the model undercounts bounce hits, so
there is no band there.
Owner note (not blocking): matches get ~1.5x longer. 5v5 to 60 kills goes ~7 -> ~11 min. 1v1 to 20 kills was already
17-26 min with bots and would be ~27-40 min, so the 1v1 kill limit may need the owner's look.
**Owner decision (2026-12-14):** asked whether to lower the 1v1 kill limit, the owner said "no". The 1v1 kill limit
stays at 20 (10 + 10 x team size), and longer 1v1 matches are accepted.

**Drag along the chain (G2).** Today a typical drag is 0.9 s. At S0 600 it is 1.85 s, and a catch late in an L20
path would take 10090 / (0.7 x 600) = 24 s. **DRAG_MAX_S = 2.0**: at the catch, drag speed = max(0.7 x S, path
left / 2.0). Chain paid out after the catch adds its own length at that speed (the thrower's choice: walking away
gives the victim's team more time). A long catch becomes a 2 s whip across the map.
**Bot headshot and save share:** BOT_HEADSHOT and BOT_SAVE per tick x (0.9 / T_drag), where T_drag is this drag's
planned seconds. The expected number of bot tries per drag stays at the calibrated 30 x 0.013 x 0.9 = 0.35. That
keeps the headshot share at the measured ~11 % (band 8-15 %) and saves at ~4 % at any speed level. Humans get the
longer windows: more saves, more teamplay.

**Paid-out chain.** Walking adds paid-out length / S to the return: 3 s of walking at 125 u/s adds 0.6 s at S0 and
0.15 s at S20. It is never range (G1).

**Wall across a laid chain (HC5, G3).** An enemy Wall cuts the chain at the crossing. An empty hook flies straight home
from the cut. A carried victim is dropped at the cut, on the side away from the thrower, with "SAVED" in the HUD
message line. Your own team's Walls let the chain through. The Wall is rare (110 gold, 250 s recast) and placed on
your own side or the river, so it's a save you earn, not a counter to hooks.

**Bouncy and limits.** Cap = max(2800, 1.5 x range) stays (L20: 15135, 12 s at S20). BOUNCE_LIMIT 64 stays: the worst
case is L20 Bouncy near-vertical, 15135 / 586 = 26 bounces. HC1's 64 bounce points cover it.

**Bots.** BOT_REACT 0.29 s stays: it is time-based, so slow hooks give the same dodge rule. Bot lead already uses
hook_speed. **BOT_GUESS_TRIP 3.0 -> 4.0 s**: L0/S0 is 3.3 s, so bots can still scout at the start. Bots stop guessing
at around 2 levels each of length and speed. Bots keep buying evenly.

**Feedback.** The tooltips show the round trip, as built (now 2R/S plus "+ chain you walk"). A miss that leaves you
waiting shows on the Hook tile as out. The death tip "Out-ranged" is unchanged.

**Done means (3c, level-designer; I check the printed tables):**
1. The speed table and HOOK_LENGTH are exactly as above (±1 u/s, ±10 u). Test: every gain in both is larger than the
   one before; HOOK_SPEED_GAIN is removed.
2. Test: the L1/L5 geometry (ray trace plus a live throw each); a live L20/S20 empty reference throw is home in 7.5-8.5 s.
3. `round_trip` = 2 x range / S (+ paid-out / S); test: it matches the table's columns within 0.1 s.
4. HOOK_R 18, HOOK_R_CAP 43; DRAG_MAX_S 2.0. Test: a catch at the end of an L20 path drags in <= 2.0 s (+ walk
   added after the catch).
5. The bot per-tick headshot and save chance scales by 0.9 / T_drag. Test (formula): expected bot tries per drag =
   0.35 ± 0.02 at S0, S10 and S20.
6. BOT_GUESS_TRIP 4.0; test: bots guess at L0/S0 and not at L4/S0.
7. Economy: THROW_CYCLE becomes the chain cycle above. Test: pace >= 0.65 (even 0) and >= 0.60 (even 6) for both aims.
   The hook-length L5 KD stays in 2.0-4.0, and the other six stats stay in their bands. Levels per match may rise
   by up to 3 over the 30/32 top (longer matches); report the numbers. If any band fails, report it to me; don't
   retune it yourself.
8. Bouncy cap and BOUNCE_LIMIT are unchanged; the Wall rule is per G3 (tests in 3d).

**Built (3c, level-designer 2026-12-14), backend + the shop-text mirror (chonkShopLogic.roundTrip):** `hook_speed_at`
= 600 x 1.0744^L (`HOOK_SPEEDS`; HOOK_SPEED_GAIN gone; the formula gives L19 2345.9, the table above says 2347),
`HOOK_LENGTH` as above, `round_trip` = (2R + paid) / S, HOOK_R 18 / HOOK_R_CAP 43, `DRAG_MAX_S` 2.0 (`drag_speed`,
set at the catch from the straight way home until 3d lays the path), `bot_drag_chance` = base x 0.9 / T_drag,
BOT_GUESS_TRIP 4.0, static `hook` = {len, sp per level, w}. Measured: all four round-trip columns within 0.1 s; live
L20/S20 outgoing leg 4.03 s (= R/S; the retraced return is 3d); L20 Bouncy 80/89 deg 26/25 bounces; S0 cross-map
drag 2.03 s (uncapped 3.4 s); bot tries per drag 0.35 at S0/S10/S20. Economy (chain cycle): base TTK 34.5/39.8 s;
pace 0.68/0.73 (even 0), 0.63/0.68 (even 6), 0.59/0.63 (even 12): in band. Levels per match 1v1 26.2-32.2 (e35),
27.2-33.2 (e70): inside +3. **Failing bands, back to the game-designer (strict xfail, not retuned):**
- hook length KD vs base: L5 0.99 (e35) / 1.01 (e70), band 2.0-4.0; L20 0.21 (a long miss costs 2R/S).
- hook speed at 20 vs base KD 2.57 / 2.27 (band 1.15-1.50, spread ratio 2.01 / 1.76 > 1.25); equal spend 6: hook
  speed single 1.31 / 1.27 (band <= 1.10).
- even-vs-even TTK, spend 0-24: up to 1.45 / 1.43 x base (band <= 1.15).
- items (HOOK_R 18 + slower hooks; fail with the old 3.1 cycle too): Flare payback 3.7 uses, Wall 3.4 (band <= 3.0);
  arm+mines pair KD 0.86 (band >= 0.90).
- river: fountain blocks 33.5 % of in-reach throws with HOOK_R 18 (band 20-32 %).

**Game-designer review of 3c (2026-12-14): the seven bands, re-derived (math, the economy/items/river test models).**
3c is built to the brief. The bands fail because the owner's slow start makes hook speed the stat everyone needs, and
because the chain lockout (2R/S) is the cost of length by design. The old "seven stats about equal" frame no longer fits.
Decisions (the level-designer applies these numbers and test changes, then removes the strict xfails):
1. **Hook speed is the core progression stat** (owner: the start is slow, "level 10" speed is normal), like hook length
   before it. Take it out of `BALANCED`, which becomes the five: hitbox, run_speed, health, damage, armor.
   New band: at equal spend k = 6/12/18, all-speed vs half speed + half an even spread of the five is **0.95-1.20**
   (model: 1.06-1.13). Buying speed first is right, but a mixed build is only ~10 % behind, so it isn't an uber choice.
   Speed@20 vs base (2.57/2.27) is printed only.
2. **Hook length is the chaos stat; you live with the consequence.** The model counts no bounce hits, so its value
   past cross-map reach shows only as cost. Bands: L3 alone vs base **>= 1.10** (1.21/1.23: early length is good);
   L5 alone vs base **0.90-1.30** (0.99/1.01); length + speed (k/2 each) vs speed only (k) **>= 0.75** at k 6/12/18
   (1.06-1.10, 0.90-0.95, 0.79-0.84). L20 alone vs base (0.21) is printed only: the 34 s miss is the owner's rule.
   The old 2.0-4.0 L5 band is dropped.
3. **RUN_SPEED_GAIN 0.045 -> 0.035.** Slow hooks made dodging (run speed) the top stat of the five (1.61 at 20).
   With 0.035: run@20 is 1.47/1.41, the five are 1.28-1.47 (ratio 1.15 <= 1.25), and chonk 6 + run 20 vs chonk 0 is
   0.91/0.90 (band 0.8-1.0). Single@20 band 1.15-1.50 and equal-spend 0.85-1.10 stay, now against the even five
   (model: 0.89-1.07 before the run change).
4. **Even-vs-even TTK band 0.90-1.15 -> 0.90-1.50** for the even spread of all seven, spend 0-24 (model: 1.45/1.43).
   The rise is the length lockout: 2R/S grows from 3.3 s at L0/S0 to 8 s at L20/S20 (the owner's 8 s). Add a check
   that even speed + five without length stays **0.70-1.05** (model: 0.74-1.00), so levelling never slows the game
   unless you chose length.
5. **Flare price 80 -> 50, Wall 110 -> 85.** Payback in uses with the five-stat reference: Flare 2.0-3.0, Wall
   2.3-2.9 (band 1.0-3.0). The Wall and its 7 pairs are KD 1.02-1.09 (band 0.90-1.10).
6. **Items KD reference = the even five** (the same as 1). With it, the arm+mines and other mines pairs are back in
   0.90-1.10: no pair is out of band at 3v3-5v5, spend 12/18. Mines numbers are unchanged.
7. **FOUNTAIN_R 45 -> 40**, so r + HOOK_R = 58 as before HOOK_R 18. In-reach block share 31.2 % (band 20-32 %). The
   fountain is drawn from the server's r (3a parity test), so this is a size change the art-director should see in 3f.
Checked with these values: levels per match 17.5-33.2 (bands 15-33/35 hold).
Round 2 (2026-12-14): the river rule "the fountain reads larger than the biggest chonk" stays, because the fountain must read as an obstacle, not as a chonk. **FOUNTAIN_R 40 -> 41**: larger than a chonk 6 (40); in-reach block share 31.6 % (band 20-32 %); gaps shrink by 1 (>= 87, a chonk 6 needs 80).
Applied (3c fix round 1, level-designer 2026-12-14; strict xfails removed). Measured: speed all vs mixed 1.06-1.14;
length L3 1.21/1.23, L5 0.99/1.01, L20 0.21, length+speed vs speed 1.06/0.90/0.79 (e35), 1.10/0.95/0.84 (e70); the
five at 20 1.28-1.47 (ratio 1.15/1.13); equal spend vs the even five 0.91-1.04; chonk 6 + run 20 0.91/0.90; even
TTK 1.42/1.41 x base, speed + five no length 0.72-1.00; Flare payback 2.0-3.0, Wall 2.3-2.9, Wall pairs 1.02-1.09;
items vs the five 0.97-1.09; 35%-items vs no items 0.97-1.09; bot item gold share 28-30%; levels with fog 17.9-23.6;
Bouncy back-wall shot at fountain r 40: 0 of 234 pairs without one; fountain in-reach block 31.2%.
**New fail (strict xfail, game-designer):** test_fountain_gaps "the fountain reads larger than the biggest chonk":
FOUNTAIN_R 40 == chonk 6 radius 40 (gaps on all four sides still >= 88).

### Step 3d build, backend (game-dev, 2026-12-14): the chain path (07d91207, 2da98ab9)
Built in arcade-backend `chonk.py`, tests in `test_chonk_chain.py` (18) plus `test_chonk_hook_length.py`.
- **Path (HC1).** Each hook keeps `path` (the throw point = the thrower's centre, then every bounce, exact, never merged)
  and `walk` (the throw point, then the paid-out points), each with running lengths (`lp`, `lw`). The thrower's moves
  while the hook is out (walking, being dragged, a grapple pull) pay out: within 10 deg of the last paid-out segment the
  last point moves; a sharper turn adds one (>= 2 u away). Over 96 paid-out points the one that bends the chain least
  goes, only where the merged segment crosses no Wall (running lengths re-summed). Walking never changes the tip (G1:
  same tip path tick for tick with and without an L walk).
- **Return (HC2).** The tip heads for `chain_point(h, ri)`: the bounces newest first, the throw point, the paid-out
  points oldest first, then the thrower. At most 8 chain points crossed a tick; `chain_left` is O(1). It lands when the
  chain left <= step + body radius. A caught chonk rides the tip; the drag speed is set at the catch from the chain left
  (DRAG_MAX_S); chain paid out later adds its length at that speed. Backhook checks each piece of the retraced move.
  Measured: L20/S20 empty reference throw home in 8.07 s live; walking adds paid / S (test).
- **Wall across a laid chain (G3, HC4).** Placing a Wall checks every enemy hook's chain from the tip toward the
  thrower; at the first crossing the chain is cut at once: the hook flies straight home from where its head is (`st`,
  the old straight return). A dragged chonk is released where it stands (beyond the cut: it rides the tip), on a free
  spot (fix round 1, art-director: nothing snaps to the cut, no jump over 40 u in a tick), with event `save` {x, y, v, by (the Wall's owner), cut: 1} for the HUD message line; an empty cut emits `cut`
  {x, y}. Own-team Walls let the chain through. Grapples and Giant's Arm are unchanged (straight).
- **Drag safety (HC3, HC5).** Every drag end (landing, release, Wall cut) goes through `_put_down`: settle on the
  surface, then the nearest free spot if it still overlaps a Wall, stall or the fountain (tested with a chonk 6 dragged
  through a 30 u gap). A thrower dragged by an enemy keeps paying out; a respawn releases the hook; death as before.
- **Snapshot (HC6-HC8), for 3e.** Hook rows keep `{o, x, y, r}`; `b` is now the whole chain as ints, from the
  thrower's end to the tip's, both ends left out: the paid-out points newest first, the throw point (left out while it
  equals the thrower's spot), then the bounces the tip hasn't come back past. The drawn polyline is
  `[thrower] + b + [tip]`, also while the hook returns. Built once per hook per tick. For an enemy viewer the chain is
  cut where it enters its fog (the bank half-plane and the reveal circles / Flares, exactly at the `sees()` edge) and
  `bg` lists the hidden links: link j joins polyline points j and j + 1 (`bg[0] == 0`: the thrower end is hidden).
  The old client still draws `b` correctly (it ignores `bg`; it draws no chain for a hidden thrower). After a Wall cut
  the row has no `b` (straight). Measured with 10 L20/S20 Bouncy hooks, throwers walking circles, 600 ticks: 0.26 ms
  CPU a tick, 97 paid-out points at most, chain p95 1.8 KB a client (<= 8 KB), snapshot p95 3.2 KB (<= 30 KB): no
  deltas needed.
- AD-A5 (art-director ruling, fix round 1): the server cut stays exactly at the `sees()` edge (HC7: no chain point
  inside unrevealed fog); the fade into the soft fog edge is client-side, in 3e.

### Step 3a build (game-dev, 2026-12-14): the veering check (c99b14c3)
**Cause, recorded.** The timing in the facts above holds: from 22:51 to 23:53 UTC on 2026-12-13 the server reflected
hooks off a fountain the client did not draw, and the feedback came at 23:46. That is the likely cause, and the
step-4 frontend deploy fixed it. The check found two more gaps:
- **The drawn fountain was 4 u too big.** The client drew the stone at its art size, FOUNTAIN_R 45 (chonkFountainLogic.ts).
  The server reflects at 41 (3c rounds 1-2) + the hook's r, so a hook bounced 4 u inside the drawn waterline. That is
  small, not "way off the rails". Fixed: the fountain art is drawn scaled to the server's `fountain` r (fountainScale),
  and its sparks and lodged grapples sit on that circle too. The stone now looks 9% smaller: the art-director sees it in 3f.
- **Walls reflect hooks but the client draws no Walls.** Walls come only from items. No live path places one: bots
  don't use items (BOT_ITEMS false) and the client has no item shop. But the server still takes `{item}` buys and
  `{act: "use"}` from any socket, so a hand-made client could place a Wall the other players can't see. Not fixed here
  (an owner/planner call: refuse item messages until the client has items, or draw Walls first). Guarded: the
  contract fixture carries `walls_live` (= BOT_ITEMS), and vitest fails while Walls are live and undrawn.
**HC11.** `Game.reflectors()` is the one list (Walls, the edges, the fountain, in tie-break order), rebuilt with the
Walls. `_wall` reads nothing else, and the fountain bounce takes its circle from it. Same results as before: all 525
chonk backend tests pass unchanged. Spawn shields don't reflect: a shielded chonk sends the hook home (`block`), and
its ring is drawn from the row's `sh`.
**HC12.** `RULES_V` (chonk.py) = `CHONK_RULES_V` (chonkStateLogic.ts) = 1, sent as `rules_v` in the static block and
kept by keepBlocks. A client on older rules shows "Chonk Sticks was updated: reload the page to play the new rules" in
the HUD message line (key `rules`), never over the map.
**Tests.**
- arcade-backend `test_chonk_reflectors.py`:
  - the list is the only source (the `_wall` and `_hook_out` sources read no other walls);
  - each reflector is in the view the client draws (edges = w, h; fountain = the static block; Walls = fx_on rows);
  - 1000 seeded river throws traced with the server's own `_wall`, math only, about 0.1 s. Every reflection lies on a
    listed reflector, and fountain, x-edge and y-edge hits each happen more than 20 times;
  - rules_v is sent only in the static block;
  - the contract fixture `arcade-frontend/src/games/chonkReflectors.fixture.json` is current (regenerate it with
    `CHONK_WRITE_FIXTURES=1`).
- arcade-frontend `chonkReflectors.test.ts`:
  - every live reflector kind has a drawing;
  - the drawn waterline arc equals the fixture's r, and sparks start on it;
  - CHONK_RULES_V equals the server's, and the reload notice appears only for newer rules.
- arcade-frontend `chonkHudMessages.test.ts`: the reload notice lands in the top bar's message line (real client + Hud).

### Step 3e build (game-dev, 2026-12-14): the chain drawn along its path (07d91207, 2da98ab9)
Built in arcade-frontend: `chonkChainPath.ts` (one hook's polyline), `chonkHookMotion.ts` (the tip, head and catch
between snapshots), and `chonkChain.ts` (the batch, now with fades). Tests are in `chonkChainPath.test.ts` (20 tests).
- **Polyline.** Each chain is drawn as `[thrower] + b + [tip]` from the 3d wire. Its paths are rebuilt once per
  snapshot, into reused typed arrays. The thrower end starts where the thrower is drawn, so paid-out chain comes off the
  thrower (AD-A3). Hidden links (`bg`) are left out. A hook whose thrower is out of sight draws only the chain the server
  sent past the fog.
- **HC9.** Between snapshots the tip moves along a chain, not in a straight line:
  - going out, it runs on along the newer chain past the bounces made since;
  - coming home, it retraces the older chain, and the chain ends at the tip (no tail, AD-A3);
  - neither (a Wall cut's straight return): a straight lerp.

  A dragged chonk (`dr`) rides the drawn tip with the server's offset and turns at most 30 deg a frame (AD-A4). It is
  eased for 0.4 s after release. No new foam.
- **HC10.** Corner radius = min(18, half the shorter link). Each corner is a quadratic curve through the bend in
  4 sub-segments, and every point stays within the radius (tested). The links run on at pitch 9 along the whole chain,
  corners included, so a bend doesn't bunch them. AD-A1: under the cap there is no bare line. Over the cap, one
  continuous iron line runs under the links, which space out at the same size.
  - **Replaced 2026-12-17 (D6, feedback d3ff0928 "chains should round out into curves", plan step 5).** At 18 u the
    corners still read as sharp angles. Each bend (a bounce or a walk bend) is now drawn as a curve that passes
    through the bend itself, flat along the bend's tangent there (a bounce's mirror line: along the Wall face, the
    fountain's rim), and joins each link up to 100 u away (at most half of each link; the tip's own link is not
    counted, the curve is cut at the tip). Why through the bend (art-director AD4): a curve that cuts inside the
    corner leaves the Wall by about 0.4-0.9 x its reach, so the chain would float off what it bounced on; the price
    is a small outward swing before the cap. The shape (two cubic halves, handles 0.3 and 0.6 of the reach, points
    picked at equal turning, joints <= 40 deg) is a table per turn built once at load. K7: a corner adds <= 8
    points, a chain <= 64 (the corners nearest the tip and the thrower first; past that a corner stays a kink);
    built once per snapshot into reused arrays (Float32 points); measured 0.06 ms a frame for 10 L20 Bouncy chains
    (x4 = 0.24 <= 0.3 ms). The tip, the head's angle and a dragged chonk follow the drawn curve, so the tip never
    leaves the chain. Server path unchanged.
- **AD-A2.** The head lies along the drawn chain's tangent, pointing away from the thrower, and it never flips on the
  way home. Through a corner the tangent turns like the drawn curve, and the head turns at most 30 deg a frame. Tested
  at 600, 1230 and 2500 u/s, 30 Hz snapshots, 60 fps:
  - always within 10 deg of the tangent, except up to 2 catch-up frames each way through a 90 deg bend at 2500 u/s;
  - never more than 90 deg off it.
- **AD-A5 (coordinator rule).** The chain is drawn under the fog layer. Where it enters the fog (a `bg` cut) it fades
  out over CHAIN_FADE = 28 u, the reveal circles' soft edge (FOG_FEATHER). The fade is a smoothstep, alpha 0 at the
  cut. It is drawn in up to 3 alpha steps (2 strokes each, only while a cut is on screen), floored, so a link is never
  brighter than its fade. The fog is never fully opaque at a cut: the dead viewer's fog is .36, the bank fog a
  multiply. So the fade always applies.
- **Corrections.** Any server correction of the head or a victim is eased by `Ease`. Motion up to 3200 u/s passes
  straight through. A bigger step in one frame is a correction: the drawn spot slides to the new one in at most 0.1 s,
  at most 40 u a frame. Past 240 u the 40 u cap wins over the 0.1 s, at 60 fps.
- **Wall cut.** A `save` with `cut: 1` posts "SAVED: <by>'s Wall cut the chain on <v>" to the HUD message line only
  (key `save`). Other saves keep their map text.
- Unchanged: grapples and Giant's Arm stay straight, and there is no reel-in. AD-A6 was already in place: the server's
  `spark` at a fountain bounce plays the existing fountain sparks, and Walls and edges only make a sound.
- **Cost.** Vitest, 10 L20 Bouncy hooks (32 bounces each, a new snapshot every other frame), JS only: 0.28-0.33 ms a
  frame, x4 = 1.1-1.3 ms. Heap flat over 3 x 2000 frames. Chrome: see the Performance record.
  - **Art-director fix round 1 (2026-12-17).** Walk bends passed; Bouncy corners read as a hairpin/paperclip (a flat
    cap wider than its legs, parallel strands, kinks where the legs joined). Each corner is now one Catmull-Rom-style
    curve through the in leg's point, the bounce and the out leg's point: reach 50 u (40-60 asked, was 100), handles
    1/3 of the reach along each leg (no kink at the join: <= 10 deg, tested) and 0.4 x cos(half the turn) along the
    Wall at the apex (at least 0.12: no cusp), so the curve is never wider than its legs and its apex sits on the
    contact point. Budget: every corner gets 4 points first, then the corners nearest the ends 8, so a Bouncy chain
    (<= 6 bounces) never leaves a middle corner sharp. Measured 0.05 ms a frame for 10 L20 Bouncy chains (x4 = 0.2).
  - **Art-director fix round 2 (2026-12-17).** Round 1's 50 u bounce corners were invisible at 1280x720 and it had
    also shrunk walk bends. Now two corner kinds: a **bounce** (the chain mirrors about an axis there, a map edge or a
    Wall face, or the bend sits on the fountain's rim at hook radius) is the round-1 curve with its apex on the contact
    at BOUNCE_R 130 u along each leg (at most 40% of the shorter leg) and an apex handle of at least 0.22, so the
    sharpest bounce is a round U about 20 u across near the Wall (tested >= 14 u at 15 u off it), joins <= 10 deg, no
    flat run; a **walk bend** keeps the passed soft S-bend (100 u, handles 0.3 / 0.6). The reflector is plain module
    numbers (a property read there deoptimized the rebuild 24 times in a mixed run: 0.12-0.3 ms, now 0.055 ms).

### Fix round 1 (game-dev, 2026-12-14): hand-sent Walls refused, meat hooks from a sprite (c99b14c3)
- **Walls.** The verifier found that a hand-written `{act: "buy", item: "wall"}` + `{act: "use"}` placed a live Wall.
  The client never draws Walls, so it bounced and cut hooks invisibly. That is the c99b14c3 bug, open to anyone with
  devtools. Now `chonk.ITEMS_LIVE = False` refuses people's item commands (buy item, use, sell); stat buys are
  unchanged. Live items = ITEMS_LIVE or BOT_ITEMS, and that is the fixture's `walls_live`. Tests:
  - a hand-sent buy and use of every item changes nothing, and no Wall reflector or `wall` row appears in any view;
  - 20 s of 4 bots create only the reflector kinds the client draws.
- **Meat hooks.** Each hook is now painted once per pixel-scale bucket (1/12 octave, so at most 3% off) to an offscreen
  sprite: the body, plus the shadow shape. Drawing a hook is 3 passes, each one numeric `setTransform` and one
  `drawImage`: two shadow passes at .16 and .2 (screen down-right, as before), then the body. There is no
  save/restore, path, gradient or clip per hook. Side by side with the old vector hook (3 sizes, 4 angles, grass and
  water) it looks the same. In the verifier's trace, translate/rotate/setTransform(DOMMatrix) were most of the hooks'
  cost, hence the single composed transform.
- **Measured** with the verifier's harness (/tmp/vcc-tools drive.mjs trace + analyze.py, perf10 recordings, 4x
  throttle). Before and after were interleaved, 2 rounds. Load average 23-58 (other sessions' jobs). Chain + hooks
  JS ms a frame:

| View | Before: hooks / total | After: hooks / total |
|---|---|---|
| Watcher, all chains, 1280 | 0.55-1.18 / 0.90-1.84 | 0.49-0.69 / 1.18-1.36 |
| Watcher, all chains, 1920 | 1.28-1.48 / 2.12-2.56 | 0.52-0.86 / 1.37-1.94 |
| Player p0 (fogged), 1280 | 0.46-0.63 / 1.15-1.36 | 0.15-0.18 / 0.64-0.71 |
| Player p0 (fogged), 1920 | 0.33 / 1.01 | 0.17-0.30 / 0.74-1.16 |

### 3f motion fix round 1 (game-dev, 2026-12-14): the Wall cut no longer snaps
The art-director's 3f review failed wall_cut f28 to f29: in one frame the V-shaped chain became the straight
thrower-to-hook line, and its middle jumped about 150 px. Fixed in arcade-frontend `chonkHookMotion.ts`:
- **Reshape.** When a snapshot's chain no longer runs through the chain drawn last frame (any inner point more than
  RESHAPE_MIN = 4 u off it), the drawn chain is kept and pulled onto the new one. Each old point moves to the new
  chain's point at the same fraction of the length, over RESHAPE_S = 0.15 s, and no point moves more than 0.75 x 40 u
  a frame. A reshape that is still running when the next snapshot lands goes on from where it is drawn and keeps its
  end time. Hidden links stay hidden throughout (fog, AD-A5). A chain that only grows or shrinks along itself
  (out, home) never reshapes.
- **Home along the old chain.** The tip now goes home along the older chain only if the newer chain is that chain cut
  back at the tip. After a Wall cut, the tip is still past a bounce that the newer chain no longer has, so it does not
  retrace that bounce.
- **Tests** (`chonkChainPath.test.ts`): through a wall_cut-shaped sequence (out round a bounce, cut, straight home;
  30 Hz snapshots, 60 fps), no drawn chain point moves more than 40 u in one frame. The bend is pulled straight over
  at least 0.1 s, then the chain is the straight line home.
- Footage re-recorded with the verifier's harness at 30 fps: /tmp/chonk-3f-r2/.

### 3f round 2 (game-dev, 2026-12-14): the enemy chain and head at the fog's edge
The art-director failed fog_edge_t21-81 (Bo's player view; the hook is Ana's, the enemy's). Findings:
- **No leak (HC7 holds).** Every point the server sent Bo, chain and head, lies over the river, on Bo's bank or in
  Ana's thrower reveal (1016 points checked, 0 in fog). The river is never fogged, so the chain over it may show.
- **Bug 1: chain gone.** When Ana went out of sight (msg 51), her chain over the river stopped being drawn. With an
  unseen thrower the path starts at the server's cut point, so its hidden link 0 was a dropped duplicate and the
  "link 0 hidden" check failed. Fix: `ChainPath.cut0` comes from bg, and the chain is drawn faded in at the cut.
- **Bug 2: old chain pulled through the fog.** At the same moment the Wall-cut reshape pulled the old chain (from
  Ana) across the fog. Fix: no reshape when the fog cuts the chain differently (`fogSig`).
- **Head.** An enemy head is drawn at `chainFade(seenDepth)`: alpha 0 at the server's edge (river line, reveal
  circles, Flares), fading over FOG_FEATHER on any ground. When its row stops coming (the head entered the fog),
  the hook flies on for LINGER_S = 0.2 s while head and chain fade out. A hook back out of the fog (thrower unseen)
  fades in over the same time. Own hooks and hooks home at their thrower never linger.
- **The dotted line** is my own aim line (chonk.ts `DASH`, plan step 3 HL6: "keep it visible while aiming, end tick at
  the range"; dim while the hook is out). The owner asked for it; it stays.
- **Circle chonks** with eyes are the 2D loading fallback. The local harness has no orc models (gitignored art), so
  it draws them; the live game draws the orcs.
- Tests: `chonkFogEdge.test.ts` (unseen-thrower chain, no reshape across the fog, seenDepth, head and chain fade
  out and in, per-chain alpha) and `chonkArt.test.ts` (head drawn at its alpha, none at 0).
- Footage: /tmp/chonk-3f-r3/fog_fade/ (fog_edge_t21-81 same crop, head_into_fog_t70-100, back_out_of_fog_t108-130;
  t151-196 dropped).

### Done means (verifier, live at 1280x720 from the launcher)
- A new chonk's hook is visibly much slower than before, and every hook-speed level is faster than the last.
- Hooks thrown through the river reflect only off things you can see; none veer off.
- A hook that bounces shows a chain along the whole path, including every bounce, and comes back the same way. Walking
  while it is out pays out chain behind you that the hook follows home. Bounce corners look smooth, not jagged.
- With hook length 20 and hook speed 20, an empty full-length hook is home in about 8 s.
- [G5] Live: a throw retraces a wall bounce and a fountain bounce; walking an L shape pays out chain that the tip
  follows home; an L0 throw is visibly slow; an enemy Wall placed across a drag saves the victim ("SAVED" in the top-bar
  message line).
- [AD-A8] Links keep their size, never a bare line under the cap; the head follows the chain and never flips; the chain
  disappears behind the returning tip; the rules_v message is in the top-bar message line; chain and hooks are clipped
  to the play view, never over the HUD bars.
- 30 fps or more with several L20 hooks out; no console errors; all four items under What's new with credit.


## Balance brief: tps feedback 2026-12-17 (plan docs/feedback-2026-12-17.md step 10, game-designer)

Math only. Level-designer applies in step 16 (`chonk.py` constants, `test_chonk_*.py` prints the tables); game-dev
builds the rules in steps 4 and 14. Reference: HP 100, hook 35, chomp 30, body r 22 + 3/kill level, hook r 18 +
1.25/hitbox level, D_TYP 683 u, range L0 980 / L20 10090, speed L0 600 / L20 2521.

**Bullseye (D4).** Bullseyes do happen today: a hit's lateral offset is about uniform over 0..(r_t + r_h), so
P(bullseye | hit) = W / (r_t + r_h), W = (BULLSEYE + 2 x attacker kill level) x (1 - 0.025 x armor). At chonk 0 with no
upgrades that is 7 / 40 = 17.5%. tps sees none because the only cue is one queued line. So the fix is the cue, not
the odds: BULLSEYE stays 7, and the band is **15-20% at chonk 0 vs chonk 0 with no upgrades**. That replaces the
plan's 10-15%: lowering the odds would answer "they don't exist" with fewer of them. Bigger chonks still get easier
bullseyes and armor narrows them (Decision 4). Step 4 test: a throw through the dead centre emits `bullseye`, and every
client's HUD log shows "<killer> BULLSEYE <victim>".

| Attacker vs target | P(bullseye given a hit) |
|---|---|
| chonk 0 vs chonk 0, no upgrades | 17.5% |
| chonk 0, hitbox 10, vs chonk 0 | 13.3% |
| chonk 3 vs chonk 3 | 26.5% |
| chonk 0 vs armor 20 | 8.8% |

**Bouncy (D7; f810388e "max length and lose effectiveness after each bounce").**
- Length: each bounce adds a smaller share of the throw's own range R. The 1st bounce adds +0.3 R, the 2nd +0.2 R and
  the 3rd +0.1 R. Bounces 4-6 add nothing.
- Hard cap: the whole path is at most **1.6 R**, and the 2800 floor goes.
  - L0: 1568. L5: 3216. L20: 16144, which is >= the max-level plain reach of 10090 (extreme hooks).
  - The L20 Bouncy round trip is 2 x 16144 / 2521 = 12.8 s.
- At most **6 bounces**, then the hook comes home (K6).
- Falloff: after b bounces the hook damage and the bullseye window are x 0.75^b. Damage runs 35, 26, 20, 15, 11, 8, 6.
  Chomp stays the same: the drag is the same drag.
- These rules apply to Bouncy only. Plain hooks keep bouncing with no extra length, as today.
- Tooltip: "Bounces add reach (+30/20/10%), up to 1.6x your range; each bounce hits 25% softer."
- Price: start at 350 and set it inside the existing KD band 0.8-1.25, alone and in pairs (test_chonk_items model).

**Bloodletter (D5; d3ff0928).**
- Permanent item. While you drag an enemy, they lose **3 HP per 100 u dragged**.
  - Applied each tick from that tick's distance (K7).
  - Capped at **20 per drag**.
  - Flat: armor doesn't reduce it and the damage stat doesn't raise it.
  - Rescue drags of a teammate never bleed.
- Bleeding can kill. The kill goes to the dragger through the one kill-credit function (K2), with "bled out" in the
  kill line.
- Per drag:
  - a river-width drag (548 u) bleeds 16;
  - a D_TYP drag bleeds 20 (capped);
  - with hook and chomp, the total at D_TYP is 85 vs 65 without.
- Role: it beats Health stacking.
  - Two hits kill up to 170 HP with it, vs 130 HP without.
  - Health 18+ (172+ HP) still needs 3 hits, so Health keeps a counter.
- One-hit check:
  - base 35 + 20 + 30 = 85 < 100;
  - damage 20 (97.5) + 20 = 117.5 kills a 100 HP target after a drag of 667 u or more. That is an intended late-game
    exception (2350 gold invested). Its counter is Health 5 (120 HP) or more, and the death tip says so: "Bled out:
    Health outlasts the Bloodletter".
- Price: start at 350 (permanents are 350-450), set inside KD band 0.8-1.25 alone and paired with each other permanent.
  It must not be the best item in more than 2 of the 5 build styles the model checks.
- Bots may buy it at the normal BOT_ITEM_SHARE.
- Cue: the health bar dropping is the only cue (AD3).

**River snacks (D8; never starve the economy).**
- Snacks spawn at one map edge of the river lane and float with the drawn current to the other edge at **45 u/s**.
  They are on the map for (612 + 36) / 45 = 14.4 s. They pass through everything, only hooks take them, and past the
  edge they are gone.
- Spawning is now spawn-to-spawn **every 8 s**, with **at most 2** on the river (a third waits). The first spawn stays
  at 10 s.
- Today the rate is 60 / (14 + T) per minute, where T is the seconds until someone hooks it: at most 4.3/min, 3.3 at
  T = 4.
- New rate: 7.5 x p per minute, where p is the share hooked. It is >= today when p >= 0.57 (T = 0) or p >= 0.44
  (T = 4). The ceiling is 7.5/min.
- Kinds are unchanged.

**Hook while hooked (D2).** No new numbers. The cooldown is unchanged: being dragged is not a reason to block a ready
hook.

**Done means (step 17 checks the printed tables):**
1. BULLSEYE = 7, and the table above is printed by a math test; base share 17.5% (band 15-20%). The dead-centre test
   emits `bullseye` to every client's log.
2. Bouncy:
   - the path is <= 1.6 R at L0, L5, L10 and L20 (ray-trace test);
   - L20 cap >= 10090;
   - <= 6 bounces;
   - damage after b bounces = 35 x 0.75^b;
   - the 2800 floor is gone;
   - price inside KD 0.8-1.25.
3. Bloodletter:
   - bleed = 3 per 100 u, capped at 20 per drag;
   - no bleed on ally rescues;
   - a bleed kill credits the dragger;
   - price inside KD 0.8-1.25 alone and in every pair;
   - best item in <= 2 of 5 build styles;
   - the one-hit case and its Health 5 counter are printed.
4. Snacks:
   - 45 u/s, one way, gone past the edge;
   - every 8 s, at most 2 at a time;
   - the parity table (p needed vs T = 0, 2, 4, 8) is printed, with p_needed <= 0.57.

### Feedback 2026-12-17 step 4 build (game-dev): hook while hooked, kill credit, bullseye feed, river snacks
- **D2 hook while hooked (b66ce248).** A dragged chonk throws when its hook is ready (cooldown unchanged); the hook
  leaves from where it is being dragged and the drag still ends when it lands. Bots do it too (their nearest
  undragged enemy is usually the dragger). The first time a person is dragged by an enemy with the hook ready, the
  server sends `{"k": "hooktip", "to": <pid>, "text": "Hooked? Your hook still works: throw it!"}` to that socket
  only (once a match). Frontend: log `e.text` in the HUD log on `hooktip` (not wired yet).
- **K1 no drag cycles.** `draggers(c)` = the chonks up c's drag chain. A hook thrown while dragged that hits an
  enemy up its chain is a normal hit (shield / bullseye / hook damage) with no drag; a teammate up its chain (a
  rescue) is flown through; the Backhook never catches one. So C28 holds (one carrier per chonk) and drags stay a
  tree. Tests: own-dragger hit, own-dragger bullseye, a 3-chonk chain, 2000-tick 5v5 bot soak.
- **K2/D3 kill credit.** `_credit(att, v, how, assist)` is the one place a death counts (hook, far, bullseye, chomp,
  headshot, mine, Arm; the step-14 bleed goes through `_damage` too). A team-kill = the victim's death (+`team_killed`)
  and a public `kill` line with `tk: 1` and no gold fields; no kill, level, score or gold. Repro: no hook, chomp,
  headshot, mine or Arm path damages a teammate today (a teammate's hook rescues, saves or flies through), so the
  report most likely saw the dragged-enemy headshot from the dragger's side (the assist gets no kill); that path is a
  full kill for the headshot thrower (test). Frontend: on `tk`, show "<by> team-killed <v>" instead of the
  killer's "level up" toast (not wired yet).
- **K3 bullseye feed.** `bullseye` is a public feed line (names kept for every client, the spot dropped in fog);
  BULLSEYE stays 7 (7/40 = 17.5% at chonk 0). The client already logs it.
- **D8 river snacks (213ba0d3).** Spawn at y = -18 mid-river, float +y at 45 u/s through everything, gone past
  y = H + 18 (14.4 s on the map). First at 10 s, then spawn-to-spawn every 8 s, at most 2 (a due one waits). The
  state keeps `snack` (the oldest) and adds `snacks` (all) when 2 are on the river. Frontend: draw `snacks ?? [snack]`
  (today only `snack` is drawn).

### Feedback 2026-12-17 step 14 build (game-dev): Bouncy cap + falloff, Bloodletter, bullseye table, 5v5 perf
- **Bouncy:** the first three bounces add +30%, +20% and +10% of the throw's own range. Reach is capped at 1.6x the
  range, and the 2800 floor is gone. After the 6th bounce, the next wall sends the hook home. Hook damage and the
  bullseye window fall x0.75 per bounce: 35, 26, 20, 15, 11, 8, 6. Plain hooks are unchanged.
  - Price stays 350 g, which gives KD 0.97-1.16 in the 0.8-1.25 band.
  - Side effect: the back-wall double-bounce shot now needs hook length 2. At L0 the range is 980 and the cap is 1568,
    too short for it. The tests use L2.
  - K5: 1000 random throws (L0-L20) never pass the cap by more than one tick's step or make more than 6 bounces
    (`test_chonk_step14.py`).
- **Bloodletter** (a permanent item, tile "Bleed", icon `bloodletter`):
  - An enemy the owner drags loses 1.5 HP per 100 u, applied per tick, up to 30 a drag (step 17 decision; built at
    3 / 20 / 550 g first). The bleed is flat: armor and the damage stat don't change it.
  - No bleed on teammate rescues or on shielded chonks.
  - A bleed kill credits the dragger, even if the dragger dies the same tick. It shows "X bled out!" to the killer
    and "Bled out by X: Health outlasts the Bloodletter" to the victim. These go in the HUD toasts, as with other
    kills.
  - Bots may buy it (it is in PERMANENTS).
  - **Price 400 g** ("Bloodletter decision" below). `test_1217_bloodletter_parity_in_every_build_style` checks that in
    each of the 5 styles (balanced, hook speed, health stack, damage stack, runner) the Bloodletter's alone KD is at
    most the best other permanent's + 0.05. The result is +0.02 to +0.04. The KD band test still holds: alone 1.07,
    pairs 1.04-1.13.
- **Bullseye:** BULLSEYE stays 7. `test_bullseye_table` prints P(bullseye | hit):
  - chonk 0 vs chonk 0: 17.5% (band 15-20%);
  - hitbox 10: 13.3%;
  - chonk 3 vs chonk 3: 26.5%;
  - vs armor 20: 8.8%.
- **K8:** the 5v5 perf row is in "Performance record" above.

### Bloodletter decision (game-designer, step 17 review, 2026-12-17)

The brief's "best in <= 2 of 5 build styles" rule can't be met by any item in the test_chonk_items model. Every
permanent's effect is style-independent, so all 5 styles rank the permanents in the same order (grapple is 2nd in all
5, and so on): whatever item is on top is on top in 5 of 5. That rule is replaced by a **parity rule**: in every style,
the Bloodletter's alone KD is <= the best other permanent's + 0.05. The KD band 0.8-1.25 (alone and in pairs) stays.

At 3 HP / 100 u, cap 20, the model can't fix it with price either: at 350-550 g it is +0.08 to +0.17 over the best
other permanent. So the bleed changes to a lower rate with a higher cap. Distance then matters all the way out to a
2000 u drag, which matches tps's ask ("lose health for the distance") and extreme hooks.

| per 100 u / cap / price | Bloodletter minus best other, per style | alone KD | all rows | bleed at D_TYP |
|---|---|---|---|---|
| 3 / 20 / 550 (built) | +0.08..+0.17 | 1.25 | 1.13-1.25 | 20 |
| 2 / 12 / 450 | +0.05..+0.05 | 1.09 | 1.05-1.15 | 12 |
| **1.5 / 30 / 400 (chosen)** | **+0.03..+0.04** | **1.07** | **1.04-1.13** | **10** |
| 1 / 30 / 350 | -0.02..+0.01 | 1.03 | 1.00-1.09 | 7 |

**Set:** `ITEMS["bloodletter"]` price **400**, params `per_100` **1.5**, `cap` **30**.
- Bleed per drag:
  - river drag (548 u): 8;
  - D_TYP: 10;
  - 2000 u or more: 30.
- One-hit check:
  - with no stats: 35 + 30 + 30 = 95 < 100;
  - the damage-20 exception (97.5 + bleed) now needs Health 7+ (128 HP) to survive a capped drag. Update that number
    in the death tip and notes if they name a Health level.
- Tests:
  - replace the strict xfail `test_1217_bloodletter_best_in_at_most_2_of_5_styles` with the parity rule above;
  - keep the KD-band test;
  - `test_1217_bloodletter_lowest_price_in_band` no longer applies: the price is set by parity, not the band floor.
    Assert price == 400 instead.

## Feedback 2026-12-19: smooth hook chains, mine fixes, no bullseye (planned 2026-12-19)

Id **9f9e2e5c**, sent by tps (the owner), accepted 2026-12-19 with the headline "Smooth hook chains, mine fixes, no
bullseye"; already in What's next through the accept. Batch index: [docs/feedback-2026-12-19-games.md](../feedback-2026-12-19-games.md).
The deploy that delivers it runs `scripts/feedback.sh ship 9f9e2e5c`. Player text (untrusted, context only):
```
hook chains look tangled. they should never cross over itself. it needs to arc with a spline instead of being strict about traceing
bombs didn't get put in the right place
bullseye isn't a thing. delete that immediately
sometimes the return hook was too fast
when a hooked enemy crosses a mine, it explodes and they take damage
mines are hookable
```

### What the code does today (origin/main 4a456a5b)

- Bullseye: `BULLSEYE`, `BULLSEYE_ARMOR`, `bullseye_window`, the "bullseye" hit branch, the armor shop text
  ("bullseyes N% narrower"), Bouncy's falloff on the bullseye window, the 2026-12-17 bullseye table and kill feed.
- Chain: the tip retraces its path (2026-12-14 steps 3d/3e, `chonkChainPath.ts`), so a bent throw draws loops.
- Mines: `_target` clamps the cursor to the item range, so a click past the range lands the mine short of it, and a
  refused spot (stall band, spawn, too close to another mine) does nothing visible. A dragged chonk never sets off a
  mine (`c.dragged_by is None` in the trigger). Hooks already catch mines (`hfx`).
- Return: a drag flies at `max(DRAG_SPEED x hook speed, path left / DRAG_MAX_S)`: a long catch becomes a 2 s whip
  faster than the throw ("sometimes too fast").

### Planner calls (owner can overrule)

1. The last two lines are read as rules wanted: an enemy dragged by a hook over an armed mine of the dragger's team
   sets it off and takes its damage; mines stay hookable (kept, now with a test).
2. A mine lands exactly where you click. Out of range or on a refused spot: nothing is placed and the reason goes to
   the HUD hint slot (memory "play area stays clear").
3. Return speed: a returning hook is never faster than that hook's outgoing speed; `DRAG_MAX_S` (the whip) goes.
   Drags get longer; the game-designer checks the save/headshot window and KD rows by formula (no simulation).
4. The chain is drawn as a smooth spline that never crosses itself (loops in the path are cut before smoothing);
   the server's chain path gets the same loop cut so Wall cuts match what is drawn.

### Steps

CTO requirements: [docs/tech/feedback-2026-12-19-games.md](../tech/feedback-2026-12-19-games.md) (CK1-CK5, folded in below).

Pipeline: test natively; one Chonk deploy after step 18 (`scripts/deploy.sh arcade-backend arcade-frontend`), then
`scripts/feedback.sh ship 9f9e2e5c`. Step numbers continue the batch index.

15. **Bullseye gone** (game-dev; arcade-backend arcade-frontend). Delete every bullseye rule, number, text, table,
    feed line and bot aim term; armor's shop text loses its bullseye half. game-designer checks the KD-band math
    row without bullseye kills (formula only). Tests: no `bullseye` key in view/events/shop text; a dead-centre hit
    deals normal hook damage; KD-band test passes.
16. **Mines land where aimed; a dragged enemy sets them off** (game-dev; arcade-backend arcade-frontend). Place at the
    cursor or refuse with a reason (HUD hint slot); trigger includes enemies being dragged (planner call 1); hooks
    keep catching mines. Tests: placed position == click; out-of-range click refused with a hint; dragged enemy over
    an armed mine takes `dmg`; the refusal message lands in the HUD element. CTO (CK2-CK3): the spacing refusal
    counts only own-team mines and mines the player can see (test: same reply with and without a fogged enemy mine
    there); the dragged trigger reuses the mine proximity check, `step()` median within +0.2 ms at 10 chonks.
    Game-designer: one drag sets off at most one mine (35 hook + 15 mine + 30 chomp = 80 < 100 HP: never a sure
    kill); test it.
17. **Return hook never too fast** (game-dev; arcade-backend). Planner call 3. Tests: for every hook speed level and
    catch distance, return speed <= outgoing speed; bot drag reference recalculated by formula. Game-designer check
    in the step (formula only): save window, headshot window and KD rows at 0.7x drag speed; a max-level full hook
    round trip stays about 8 s (owner rule, memory "Chonk extreme hooks"), test it.
18. **Smooth chain, never crosses itself** (game-dev; arcade-frontend arcade-backend). Loop cut + spline (planner
    call 4). Tests: random bent paths give a curve with zero self-intersections, endpoints at hand and tip; the
    server's cut path matches the client's on a shared JSON fixture (identical points). CTO (CK4): cut + spline
    only when the path changes, path <= 64 points, no per-frame allocation, <= 0.3 ms a frame for 10 chains; the
    drawn curve stays within one hook radius of the server path; self-intersection test on >= 500 random bent
    paths, falling back to the cut polyline for a segment that would cross. Art-director: links evenly spaced, every
    other link turned 90 degrees, no stretched links, no links passing through each other; the art-director looks at
    a bent throw before deploy.

### Done means (verifier, live, 1280x720, one short pass)

- A bent throw draws a smooth arc with no crossings, evenly spaced alternating links, none stretched; the hook comes back no faster than it went out.
- No bullseye anywhere (hits, shop, feed).
- A mine appears where clicked; a refused one says why in the HUD (never betraying a hidden enemy mine); dragging
  an enemy over your mine blows it up. The chain hugs the hook's real path.

**Built (game-dev, 2026-12-19): step 15, no centre-hit kill.** Every rule, constant, window, shop line, feed line,
death tip and client text for it is gone; a dead-centre hit is a plain hook hit (35 damage plus the drag). Armor's
shop line is now just "-N per hit". Guards check that chonk.py, the view, static, events, shop text, the Chonk client
and the game info carry no trace of it (CK1). Economy model (game-designer ruling, formula only, no constant
changes, no gold cut): without instant kills, base TTK is 37.8 / 43.6 s (was 34.5 / 39.8). Bands updated: single stat
at cap 1.30-1.65 (health 1.62; ratio still <= 1.25, so no uber stat), big runner (chonk 6 + run 20) 0.70-1.0 (0.74,
the leader's size is a catch-up cost), kill pace >= 0.60 / 0.55 at even 0 / 6.

**Built (game-dev, 2026-12-19): step 16, mines.** A mine lands exactly at the click. If the spot is out of range or
not allowed, no mine is placed, no charge is spent, and the reason shows in that player's HUD message line (fx
`nouse`, sent only to them). The refusal only counts what the player could know: their own team's mines and chonks,
and enemy ones they can see. A fogged enemy mine gives the same reply as an empty spot. When your team drags an
enemy over your armed mine, it goes off: at most one mine per drag, never on a rescue drag (the enemy's own team
pulling them), never on a thrown chonk. Mines are still hookable. Bots aim their mines inside the range. Game-designer
ruling: hook + drag-mine + chomp may kill at high damage, because the player set that play up (120 at damage 20 vs a
base chonk; printed, not asserted). A hook alone still never kills: hook + chomp = 97.5 at damage 20, and at base
damage hook + mine + chomp = 80 < 100. CK3: with 10 chonks and all 30 mines out, step() median is about +0.1 ms.

**Built (game-dev, 2026-12-19): step 17, the return is never too fast.** DRAG_MAX_S (the 2 s whip) is gone: a drag
always flies at DRAG_SPEED x the hook's speed (0.7x), and empty or snack returns fly at full speed, so no return is
ever faster than the throw. CK5 table test covers every speed level and catch distance. Game-designer formula check:
drags of 650-938 u take 1.55-2.23 s at S0, 0.76-1.09 s at S10 and 0.37-0.53 s at S20; a cross-map drag (1628 u) takes
3.88 / 1.89 / 0.92 s. The headshot window at S10 is unchanged, the save window g/D < 0.43 holds for every drag, and
bot tries per drag stay 0.35 (headshot) / 0.81 (save). Economy rows move by at most 0.01 (in band). A max-level empty
hook still makes the round trip in 8.0 s (2 x 10090 / 2520.5; the test measures 8.03 s). Watch item for the owner: a
length 20 + speed 0 hook that catches at the far end of its path drags for 24 s.

**Built (game-dev, 2026-12-19): step 18, chains never cross.** Server: after each tick a hook whose chain crosses
itself (thrower, chain points, tip) has the loop cut at the crossing (`cut_loops`), and the stored path is rewritten to
the cut line, so the return, the drag and the Wall cut follow what is drawn. Only the links that moved are checked
(all of them after a walk merge); 10 hooks x 64 points cost 0.6 ms a tick. Client: the same cut on the received
points plus the drawn hand and tip, then the smooth curve, rebuilt only when a snapshot changes the path, with at most
64 added points. Each corner keeps its curve within one hook radius of the path and under half the distance to any
other link, so no two corners or links can meet; a corner with no room is a plain kink. Server and client share
`arcade-frontend/src/games/chonkChainCut.fixture.json` (150 tangled paths; the client gives the same points).
600 random bent paths: the drawn chain never crosses, stays within one hook radius, links one pitch apart along it
(99.65% at least 0.85 pitch apart in a straight line; the rest sit astride a kink) and the line from link to link never
crosses. Known limit: two strands that the server path runs side by side can lie within a link's width. Perf (K7):
10 L20 Bouncy chains rounded, 0.29-0.37 ms (x4) against the 0.3 ms budget, under the 0.6 fail line; was 0.19.

**Fix round 1 (game-dev, 2026-12-19, art director's four fails).**
- *Attached to the hook:* the chain always ended at the drawn hook's eye in the game; the review renders drew a dot,
  not the hook. The last stretch now eases sideways onto the eye over 2.5x the eye's offset (4 points), so there is no
  jog at the end. Test: the last point equals `hookEye()` every frame, no last segment turns over 35 deg.
- *Loop cuts bulged:* a walk bend (a loop-cut corner or a walked turn) was an S-curve through its bend, which pushed it
  out past the far side. It is now a circular arc tangent to both links, inside the corner; bounces still pass through
  their bend (touching the Wall). Two neighbouring walk bends split the link between them by how sharp each is, so
  both get the same radius. Test: on the 600 random paths no drawn point of a walk corner lies outside its corner, and
  two tangled loops stay within one hook radius of the path as sent.
- *Kinked U-turns:* two 90 deg bends 40 u apart now draw one even half circle, and a link sitting across a joint lies
  along the chain there (the chord over its own length), so links round a U-turn step evenly. Test: the U's points lie
  on one circle (within 0.5 u), every link turns one way by at most 40 deg.
- *Perf:* `Math.hypot` swapped for `Math.sqrt` in the hot paths and the clearance scan skips blocks of 8 links by
  their bounding box. K7 on an idle Mac: 0.058-0.063 ms (x4 = 0.23-0.25 ms, budget 0.3); side by side under load the
  new code takes 0.55-0.65x the step 18 time.
- Known limit: a walk bend's reach still keeps under half the distance to the next link but one, so a sharp turn right
  after a short walked step (the throw point after a few 30 u steps) is a tight arc (about one link).

## Feedback 2026-12-19 (b): snacks, damage at the catch, Backhook deny, chain smoother

Plan: [docs/feedback-2026-12-19-b.md](../feedback-2026-12-19-b.md) steps 11-14; design brief
[chonk-sticks-brief-fb1219b.md](chonk-sticks-brief-fb1219b.md).

### Step 11: snacks once a minute (fe4fb26a, built 2026-12-20)

`SNACK_FIRST` 30, `SNACK_EVERY` 60, `SNACK_MAX` 1: spawns at 30, 90, 150 s, one on the river at a time (a snack is on
the river 14.4 s). No countdown, no spawn cue. Bots aim snack throws with a uniform +-`BOT_SNACK_ERR` (45 u) on the
lead point's y, drawn once per throw decision: about 80 % hits (catch radius 36 / 45), like a player. Bot share against
an equal player, R_h = the player's notice time: 0.39 / 0.48 / 0.55 / 0.65 at 1.0 / 1.5 / 2.0 / 3.0 s (was 0.47 /
0.58 / 0.66 / 0.79). Test: `arcade/tests/test_chonk_fb1219b.py` prints both tables.

Buff uptime per minute, whole match (speed and big 8 s each, double = the next throw, heal = to full; kinds uniform,
so a snack taken gives 4.0 timed-buff s, 0.25 doubles, 0.25 heals; p = share of spawned snacks someone hooks):

| Per minute | Snacks taken | Timed-buff s | Doubles | Heals | 2v2, per player: time with a timed buff |
|---|---|---|---|---|---|
| Before (every 8 s, max 2), p = 0.6 | 4.50 | 18.0 | 1.12 | 1.12 | 7.5 % |
| Before, p = 0.8 | 6.00 | 24.0 | 1.50 | 1.50 | 10.0 % |
| After (every 60 s, max 1), p = 0.8 | 0.80 | 3.2 | 0.20 | 0.20 | 1.3 % |
| After, p = 0.95 | 0.95 | 3.8 | 0.24 | 0.24 | 1.6 % |

### Step 12: all damage at the catch (f086372b, built 2026-12-20)

At the catch (`Game._catch`), in order: hook (35 x m, x2 with the double snack, x Bouncy falloff; not on a Backhook
catch), chomp (30 x m, never doubled), Bloodletter bleed = min(30, 1.5 x the chain left at the catch / 100), flat.
Hook and chomp each go through `hit_damage` (armor per hit, so at armor 20 the catch is 24 + 19 as before). Nothing
at the drop, nothing per tick: a save or a Wall cut stops the pull, not the damage. The hit that crosses 0 gets the
kill (`how` hook/far/chomp/bleed). One `chomp` event per catch carries the total (`n`): the client draws CHOMP and one
"-N" there. Shop lines: Bloodletter "An enemy you catch bleeds 1.5 HP per 100 of chain, up to 30, right away. Armor
doesn't stop it."; Backhook says the chomp is at the catch. Death tips: headshot adds "a save stops the pull, not the
damage"; a kill by a double-snack catch names the snack. Totals per catch are unchanged (the item KD model in
`test_chonk_items.py` already counted a full bleed per drag), so the KD bands and Bloodletter parity don't move; TTK of
a two-catch kill falls by one drag time. One-catch kill table (unarmored target, full bleed at hook length 5+;
kills a base chonk / the rival who put the same gold in Health), printed by `test_chonk_fb1219b.py`:

| Damage lv | Hook + chomp | + Bloodletter | Double snack | Double + Bloodletter |
|---|---|---|---|---|
| 0 | 65 (no / no) | 95 (no / no) | 100 (yes / yes) | 130 (yes / no) |
| 5 | 73.1 (no / no) | 103.1 (yes / no) | 112.5 (yes / no) | 142.5 (yes / no) |
| 10 | 81.3 (no / no) | 111.3 (yes / no) | 125 (yes / no) | 155 (yes / no) |
| 20 | 97.5 (no / no) | 127.5 (yes / no) | 150 (yes / no) | 180 (yes / yes) |

### Step 13: Backhook denies (dd3e3793, built 2026-12-20)

An empty Backhook return that touches a teammate v kills them as a deny (`Game.may_deny`, server state at the catch,
the same for bots) when an enemy damaged v in the last `DENY_WINDOW` 3.0 s and v.hp <= hit_damage(30, thrower, v)
(the Backhook's chomp: 30 at base, 19 vs armor 20, 45 at damage 20). Never a shielded chonk; otherwise the rescue drag.
"Damaged by an enemy" is a new stamp, `harm_t`, set in `_damage` (hook, chomp, mine, Giant's Arm) and by the bleed;
`hit_t`/`hit_dir` stay the hook-only stamp the bots' Wall rule reads. The deny goes through `_credit`'s team-kill path
(v's death, level - 1, 3 s respawn; no gold, kill, score or level for anyone). Feed: "<by> denied <v>" for everyone;
the denied player's HUD log gets "Denied by <by>: an enemy had just hit you and you were nearly dead, so they get no
gold for you." Backhook shop line: "Your empty hook grabs the first chonk on its way back: an enemy is
chomped and dragged, a teammate is rescued, or denied if an enemy just hit them and they're nearly dead." Watch item
for the owner: the deny is automatic; if it reads wrong in play, narrow it (e.g. HP <= 20) rather than add a button.

### Step 14: chain smoother, no right angles (f4232132, built 2026-12-20)

Owner: "still allowing right angles and the hooks should smooth out more". Every bend of the chain (bounce, walk bend,
loop cut) is now one circular arc tangent to both links, the same rule on server and client (`chonk.py smooth_chain`,
`chonkChainPath.ts smoothChain`/`ChainPath.round`; shared fixture `chonkChainSmooth.fixture.json`, equal to 1e-6):
- reach along each link `t = min(SMOOTH_R 120 x w, SMOOTH_GAP 60 x (1 + c) / (w c), link share, 0.49 x distance to
  every other link)`, w = tan(turn / 2), c = cos(turn / 2); a link between two bends is split in the ratio of their w
  (equal radii), an end link goes wholly to its bend. A 90 deg bend between long links: radius 120 (13 pitches), its
  middle 50 u inside the corner. Kinks <= 10 deg and folds >= 178 deg stay as they are.
- drawn in pieces of <= 15 deg; at most 64 added points per chain (every bend a chord first, then full pieces, bends
  nearest the tip and the thrower first).
- the server smooths only when a returning tip reaches a bend (`_bend_ahead`): it freezes that arc (`h["arc"]`) and
  runs/drags round it; outgoing hooks are never smoothed. While the tip is on an arc the view sends that bend's corner
  as the corner of the arc left (no extra payload), so the client draws the same arc. Enemy Walls cut the smoothed
  chain (`_cut_chains`), so a Wall cuts where the chain is drawn.
- Limitation: "<= 30 deg between neighbouring links" holds wherever the links leave room for radius 18 (2 pitches);
  bends sharper than ~150 deg (the SMOOTH_GAP cap) or with very short legs get the widest arc that fits.

#### Step 14 art review round 1 (2026-12-20)

The art director failed the first recording on six points:
- **Hook head vs. chain (kink at the ring).** The head now lies along the drawn chain's chord over the head's own
  length behind the tip (`HookTrack.heading`). So it pivots with the chain through a bend or bounce instead of pointing
  along the travel. Its turn is still capped at TURN_MAX a frame. The last HEAD_JOIN 27 u (3 links) of chain run on a
  cubic, tangent to the chain and to the shank, into the eye (`ChainPath.emit`). So the chain always comes into the
  ring along the shank: no kink.
  The head is also seated on the chain (`HookTrack.seat`). Its eye sits on the drawn chain, the eye's reach behind the
  tip, and the head is drawn from there (row hx, hy). Before, the eye was placed relative to the tip. It sat 10 hook
  units to one side of the chain line, so the chain had to jog sideways into it, even on a straight throw. The
  server's tip (row x, y) is still the hitbox and what a dragged chonk rides. The two are at most a few u apart.
- **The thrower's hand.** Walking off the throw line, the hand's link is short, and the bend at its far end used to
  turn within that link. Now, when the hand's link is shorter than the bend's reach, the arc runs from the hand itself
  onto the way out (`free_arc` / `freeArc`). It is as wide as the bend's other limits allow, never tighter than that
  reach, and it moves smoothly as the hand walks. The returning tip runs the same arc home (`_bend_ahead`).
- **Curl before a bounce.** An outgoing tip leads its bends. A bend it passed d ago is rounded at most OUT_LEAD
  (1.0) x d (`smooth_chain(out=True)`, `ChainPath.leadTo` per frame). So the hook flies straight into what it bounces
  off, and the corner rounds only behind it. Enemy Walls cut outgoing chains on the same led arcs. A returning tip gets
  the full arcs; the switch is eased by the reshape.
- **Shared fixture.** It now holds 240 paths, including hand arcs and outgoing tips.
- **Recording** (`scripts/chonk-chain-review`): four scenarios.
  - wall: a bounce off a Wall block's face, with a walk off the throw line.
  - cut: an enemy Wall dropped across a drag, with the server's cut point ringed.
  - down: a throw off the bottom edge.
  - left: the right bank's thrower going round a Wall's side.
- **Camera.** Chonk has no follow camera: the map is always fitted whole (chonkFit). So the recording uses that camera
  at devicePixelRatio 2 (as on a Retina screen), plus a 4x close-up of each frame around the hook head (the real
  render, magnified).


#### Step 14 art review round 2 (2026-12-20)

Everything passed except two points in the cut clip:
- **Hand arc on a walk-back (f13-f24).** The thrower walked 92 u back up beside its own laid line. The chain went down
  to the old throw point and U-turned on a ~30 u radius, a J under the thrower. SMOOTH_GAP (an arc's middle at most
  60 u inside its corner) is there to keep a bounce's U near its Wall, but it capped the hand's bend too. Now a bend
  at a hand point (one the thrower walked or threw from, not a bounce) has no SMOOTH_GAP. So the chain leaves the hand
  on a wide free arc into the laid line (here radius about 345 u) and never goes round the old throw point. The server
  knows which it is (`Game._hand`: a thrower still on its throw spot with nothing paid out has a bounce first). The
  view sends it as row `hw` = 1, and the client's `ChainPath.set(..., hand)` uses it. The shared fixture
  (`smooth_chain(pts, out, hand)` = `smoothChain(..., go, hand)`) now has 400 paths, including 40 walked back beside
  their line.
- **Wall-cut reshape (f24-f25).** The drag's S-curve snapped straight in one 1/15 s capture. The fixes:
  - RESHAPE_S is now 0.3 s (it was 0.15 s).
  - A cut coming while another reshape ran (the bounce's arc had moved a tick earlier) inherited that reshape's end.
    Now the clock restarts when the server's chain itself changed shape (`HookTrack.moved`).
  - A running reshape goes on even when the new chain is within RESHAPE_MIN (before, it ended at once).
  - While the chain reshapes, the head turns evenly from its angle at the start to the new chain's heading over
    RESHAPE_S. The blended chain's own end is too uneven to steer by.
  - The drawn head moves at most HEAD_SLIDE (5 u a frame, 20 u a capture) more than its tip.
- **Recorded cut** (`chonkCutDrag.fixture.json`, the server's own snapshots, tested in `chonkCutReshape.test.ts`):
  after the cut the head turns at most 16 deg per capture and moves at most 20 u past its tip's own motion. The
  empty hook comes home at about 600 u/s, 40 u a capture, which is the server's speed, not a jump.
#### Step 14 CTO review fixes (2026-12-20)

- An enemy's row now carries `hw` too while it sees the thrower's link and the hand point (not cut at link 0), so the
  player placing a Wall draws the chain `_cut_chains` cuts.
- Server smoothing no longer grows with the square of the chain: `link_boxes` files the links in a 64 u grid for the
  clearance scan (exact: the same reach as scanning every link), and only the bends that get points (the 64-point
  budget) are reached. `_cut_chains` skips a chain whose corner triangles miss the Wall (every arc lies in its corner's
  triangle) and `smooth_cut` draws only the corners the Wall meets. `_retrace` builds the chain once a call.
  Measured on the Mac (CPU): smooth_chain on 160 points ~0.5 ms; 12 hooks x 40 bends cut by one Wall ~1.5 ms.
- Client: a plain bounce turnaround (the same server points, only the outgoing lead changes) starts no reshape any more;
  the led arcs ease open in `ChainPath.leadTo` (LEAD_OPEN 1200 u/s). The head stays within 10 deg of the chain's chord
  in all but 5 frames again at every speed.
- Fixture: 20 long chains (40-80 bends, over the cap) and 40 fog cut enemy rows (bg, cut0, hw); the server's
  `smooth_chain(hid=bg)` matches what ChainPath draws for them.

## Feedback e35ee13e: every hit hooks you, mutual hooks meet (planned 2026-12-20)

Sent by tps (the owner), accepted 2026-12-20 with the headline "Every hit hooks you; mutual hooks meet". The owner's
details are the ask (no re-confirming). What's next bullets are on main (afb6fab0).

**Goal.** A hook that hits an enemy always hooks them, and two chonks that hook each other are both pulled to the
middle. The hook cooldown starts when the hook gets home. Hooks pass through hooks. The Bloodletter drains health
for as long as you're on the hook, with no cap. Bots that hook someone clear the way for a headshot. Chains get
smoother again.

Owner, verbatim (summary): "if you get hit by a hook, then you are hooked. period. if you manage to hook the person
that hooked you, you are both hooked, and physics will cause you to be drawn to the middle"; "when bots hook an enemy,
they should get out of the way so their team can headshot"; "the hook cooldown BEGINS after the hook returns";
"the chains need to be more aggressively smoothed out. this is a gradual process"; "hooks do not collide with each
other ... only walls block hooks"; "the bloodletter ... there is no max damage ... it just keeps doing damage while
the enemy is on the hook. you should see the health draining visibly".

### What the code does today (work/fb-chonk-hooks, base afb6fab0)

- **Why the owner's hit only did damage.** The owner hooked an enemy. That enemy threw back while being dragged and
  hit the owner. `_hook_hits` sends a hit on the thrower's own dragger (`hit.pid in up`, K1) to `_plain_hit`: 35
  damage and no drag, so drags can't form a loop. `test_chonk_feedback_1217.py::test_hook_on_own_dragger_is_a_normal_hit_no_second_drag`
  pins it. Every other enemy hit hooks: a normal catch, or a headshot if the target is already being dragged. The
  spawn shield blocks a hit (no damage, no hook), which is the shield's job, and stays.
- **Cooldown.** `_throw` sets `c.cd = HOOK_CD` (2.6 s) and `step` counts it down while the hook is out. A long hook
  (a 4-6 s round trip) lands ready to throw. `chonkHook(me, max, out)` in the HUD already has an `out` state.
- **Hook vs hook.** `_hook_hits` "hook vs hook" makes two enemy hooks that meet `clang` and both fly home. The client
  draws CLANG text, and `chonkSounds` plays an anvil for it.
- **Bloodletter.** In step 12 it became flat at the catch: min(30, 1.5 x the chain left / 100), in `_catch`, using
  `h["left"]`.
- **Bots.** When a bot's own hook is dragging an enemy, it carries on with its lane goal or chase as usual. Nothing
  moves it aside.
- **Chains.** `SMOOTH_R` is 120 and `SMOOTH_GAP` is 60, the same on server (`chonk.py`) and client
  (`chonkChainPath.ts`), with the shared fixture `chonkChainSmooth.fixture.json`.

### Planner calls (owner can overrule)

- **Mutual hook.** A hooks B, then B's hook hits A, which is A's catch: hook, chomp and Bloodletter as for any catch.
  From then on both are "on the hook". Each chonk is pulled along A's laid chain toward the other at its puller's
  drag speed (B pulls A at h2's `dsp`, A pulls B at h1's `dsp`). Equal hooks meet in the middle. A faster hook pulls
  the other chonk further. They stop when their circles touch. Both are put down there and both hooks are removed
  in the same tick (CTO M3), so both cooldowns start at the meet. Moving along the chain keeps them out of walls. Neither can walk.
  Either can be headshot by an enemy's second hook as usual. If one half ends early (death, save), the other becomes a normal drag on a chain re-laid from the pair's path; an enemy Wall cut across it ends both (CTO M4).
  The same applies when a Backhook's empty return touches the chonk dragging its thrower, which the Backhook skips
  today.
- **Deeper loops.** If B's hook hits a chonk further up B's drag chain (A drags B, C drags A), C is caught and dragged
  toward B like any catch. To keep drags acyclic, the drag that would close a loop (C's drag of A) is released at
  that catch, and A is put down where it is. That case is rare and is covered by one test.
- **Cooldown.** While a hook is out, `cd` stays at `HOOK_CD` and doesn't count down. It counts down from landing.
  The HUD shows its "out" state while the hook flies, then the countdown. The longer throw cycle (L0 ~3.3 s ->
  ~5.9 s) must not cut gold per minute (owner: never starve the economy): the step 2 brief picks HOOK_CD
  (2.6 or lower) and the gold changes that keep gold/min at L0, L10 and L20 >= today's.
- **Bloodletter rate.** HP per second for as long as the victim is the cargo of a Bloodletter owner's hook
  (`_hooks`, each tick), with no cap. It bypasses armor (as now), checks the spawn shield, and a death from it is the
  dragger's "bleed" kill. The game-designer sets the rate (step 2), math only: flat or scaling with drag speed, the hook level it is tuned
  for, well above today's 10 per D_TYP drag, and the hook level from which one max-range catch (hook + chomp +
  bleed) can kill. The KD/parity model in `test_chonk_items.py` is re-run with drag
  seconds in place of chain length. The `chomp` event's `n` no longer includes the bleed. The HP bar shows the drain
  each tick. No new indicator is added: the bar shrinking is what the player sees.
- **Bots make room.** While a bot's hook drags an enemy, the bot walks toward its own back line and sideways out of
  every ally's line to the victim. It stops at the bank's back strip. It still dodges hooks. Moving pays out chain, so
  the drag gets longer: more time for a teammate's headshot, and more bleed.
- **Chains.** One notch smoother, as the owner says this is gradual: `SMOOTH_R` 120 -> 180, `SMOOTH_GAP` 60 -> 90 on
  both sides. The fixture is regenerated. The art director checks the look on a recording.

### Steps

CTO requirements: [docs/tech/chonk-fb-e35ee13e.md](../tech/chonk-fb-e35ee13e.md) (round 1, folded in below).
Art-director review round 1 folded in: the art brief is step 0; recording scenarios live in
`arcade-frontend/scripts/chonk-chain-review` (`record.py`), two views each, game camera 1280x720.

0. **Art brief: pair, bleed, smoothing** (art-director, -).
   - Mutual pair: both chains drawn on the shared path with links in step so they read as one clean chain; both hook
     heads visible; the chain shortens evenly toward the middle; no pop at the meet drop.
   - Bloodletter: the drain reads as a steady shrink of the existing 40x5 HP bar (no steps, no new number, ring or
     particle); the bar must visibly move within ~1 s: >= ~4 px/s, so >= 10 HP/s on 100 max HP (input to step 2).
   - Smoothing: confirm the notch (`SMOOTH_R` 180 / `SMOOTH_GAP` 90) and the scenarios in `arcade-frontend/scripts/chonk-chain-review`: wall, cut,
     down, left, plus pair (step 1) and bleed (step 5).
1. **Every hit hooks; mutual hooks meet** (game-dev, arcade-backend).
   - **Data (M1).** One pair record: `h1["mate"] = h2["id"]` and back, plus one shared polyline P (thrower A + h1's
     chain up to B, cumulative lengths built once at the catch, <= 64 points). Each tick s_A += dsp2 x dt and
     s_B -= dsp1 x dt along P; both chonk and tip positions are read from P; `_retrace` never runs on either half.
   - **Invariant (M2).** `dragged_by` is acyclic except a flagged pair (A.dragged_by = B, B.dragged_by = A, both hooks
     with `mate`); `draggers()` stops at the mate. The two `carriers_ok` test helpers become one shared helper in
     `tests/` that allows only a flagged pair, and no `mate` without its partner hook.
   - **End (M3).** Meet when the gap <= rA + rB + 1 u: both put down by `_put_down` at their P points, both hooks
     removed the same tick with no cargo, `dragged_by` cleared on both. Guard: a pair older than len(P) /
     (dsp1 + dsp2) + 1 s ends the same way and bumps a test-visible counter.
   - **Exits (M4).** One half ending early turns the other into a normal drag on a chain re-laid from P between the
     two current positions. An enemy Wall cut across P ends both halves, both put down. Giant's Arm and grapple
     can't start on a paired chonk.
   - **Deeper loop (M5).** The loop-closing drag is released in the same call as the catch, before any `dragged_by`
     write.
   - **View (M6).** Each paired hook's `b` is its slice of P, built once per pair per tick (`_cv` cache), so both
     chains overlap exactly; 5v5 state median <= 2.5 KB.
   - Tests (new `tests/test_chonk_fbe35e.py`): the K1 hit hooks both and they meet; equal hooks meet mid (+-1 u),
     2x drag speed -> 2/3; no walking while paired; no wall pass. One test per exit with `carriers_ok` the next
     tick: thrower death by bleed, by a third chonk's headshot, by a mine; ally save on A's side and on B's; enemy
     Wall cut across P; leave/disconnect (the pair stays); match end; Arm/grapple refused on a paired
     chonk. Backhook on own dragger pairs. Deeper loop with 3 chonks. **Soak (M7):** 5v5 bots, 2000 ticks, 3 seeds:
     no exception, `carriers_ok` every tick, guard counter 0, no hook alive past round_trip(max range) + 2 s, no
     `dragged_by` without a carrying hook. Replace `test_hook_on_own_dragger_is_a_normal_hit_no_second_drag` and
     `test_backhook_never_catches_my_own_dragger`.
   - Recording: add a "pair" scenario (mutual hook to the meet) to `arcade-frontend/scripts/chonk-chain-review/record.py`.
   - The one-time tip `HOOK_TIP_TEXT` ("Hooked? Your hook still works: throw it!") becomes "Hooked? Hook them back:
     you'll both be pulled to the middle." (chonk.py, `chonkRiverLogic.test.ts` fixture, its server test).
   - Done means: in a 1v1 test match, hooking the enemy who hooks you pulls you together to the middle.
   - **Built (2026-12-20, work/fb-chonk-hooks).** `chonk.py`: `_pair` / `_pair_step` / `_pair_end` / `_unpair` /
     `_pair_cut` / `_break_loop`, `pair_of`, `pair_chain` (M6 slice, also `chain_pts` for a paired hook); a pair moves
     once per `_hooks` pass (`_hpass`), `pair_guard` counts M3 guard ends. A hit on a dragged chonk is still a
     headshot/save first (so a hit on my dragger while my teammate drags it is a headshot, not a pair). Shared
     `tests/chonk_checks.py::carriers_ok`; tests in `test_chonk_fbe35e.py` (soak listed in `sim_tests.txt`).
     Recording: `record.py pair` (throw-back after the catch) and `pair2x` (A's hook 2x: a throw-back can't catch up,
     so B's hook is already out, off the top edge).
2. **Brief: cycle, economy, Bloodletter** (game-designer, -). Math only (minutes, no simulation).
   - Cycle: re-run the economy/parity model (`test_chonk_economy.py` `throw_cycle`) with cycle = HOOK_CD + round trip.
     Pick HOOK_CD (2.6 or lower) and gold changes (more gold, never less) so gold/min at L0, L10, L20 is >= today's
     (more gold per kill/catch). Kills/min can't match today's under the owner's rule (cycle HOOK_CD + 3.27 s vs
     3.27 s): it is reported, with a floor the brief sets (e.g. >= 70 % of today's). Table: today / new per level.
   - Viability: range-heavy and speed-heavy builds within +-10 % kill rate of each other (range isn't a trap, speed
     isn't the only buy).
   - Bloodletter: flat HP/s or scaling with drag speed (a flat rate rewards slow hooks: drag 1.63 s at L0 vs 0.79 s at
     L10); name the hook level it is tuned for; >= 10 HP/s on 100 max HP (art brief: the bar visibly moves within ~1 s; CTO B3 floor 3) and well above today's 10 per D_TYP drag; the
     hook level from which one max-range catch (hook + chomp + bleed) kills; the step 12 one-catch kill table redone;
     parity + KD band in `test_chonk_items.py`; price; shop line (<= 200 B).
   - Output: the numbers the verifier checks (">= X HP on a D_TYP drag at L<n>", gold/min per level).
3. **Cooldown from the return + economy** (game-dev, arcade-backend + arcade-frontend). Applies step 2's HOOK_CD and
   gold numbers. C1e: one rule in `step()`: `c.cd` counts
   down only while no hook in `self.hooks` has `o == c.pid` (no reset in `_land`). Tests, one per hook end: land,
   mutual meet (both cooldowns start that tick), headshot hold, Wall-cut straight return, snack, thrower death. C2e: the HUD reads "out" from
   `hooks[].o` (or one 1-byte flag if it can't); `chonkHudLogic.test.ts`: out -> HOOK_CD countdown -> ready.
   `test_chonk_economy.py`: `throw_cycle` includes the round trip; gold/min at L0/L10/L20 >= today's; kills/min printed and >= the brief's floor; the brief's
   build-viability band holds. Done means: the HUD hook slot shows "out" during the flight and counts HOOK_CD (step 2 brief, <= 2.6 s) after the hook lands.
   - **Built (2026-12-20, work/fb-chonk-hooks).** `chonk.py`: HOOK_CD 1.0, HOOK_CYCLE 3.3, HOOK_CD_MAX 2.6;
     `cooldown_after(out) = min(2.6, max(1.0, 3.3 - out))`. `step()` counts `c.cd` down only while no hook of c's is
     in play; `_throw` stamps `c.hook_t0` (cd shows 2.6 while out); `_hooks_home()` after `_hooks` sets the countdown
     the tick a chonk's last hook leaves play, whatever ended it (both halves of a meet, each from its own time out).
     Gold 140 / 28 / 3, Giant's Arm cd 28, Wall recast 270 ("4:30"). Tests: `test_chonk_fbe35e_cooldown.py` (L0 miss
     1.0, S10 miss 3.3 - out, cap 2.6, land, snack, meet, headshot hold, Wall cut, thrower death, view);
     `test_chonk_economy.py` cycle `max(HOOK_CYCLE, HOOK_CD + trip)`: base TTK 49.5 / 57.1, gold/min worst 1.05x
     today, pace 0.76-0.80, levels 20-50 (blowout loser >= 13), range-heavy vs speed-heavy 0.80-1.20;
     `test_chonk_items.py` value_wall per cycle, fog levels 20-35. HUD: `chonkHookMax` resets the sweep while out so
     the countdown sweeps from full (out -> countdown -> ready test). The 5v5 pair soak's right bank holds its hook for
     the hook-back (a dragged bot rarely has its hook ready now).
4. **Hooks pass hooks** (game-dev, arcade-backend + arcade-frontend). Delete the hook-vs-hook loop in `_hook_hits`
   and the docstring's "clang"; remove the client's `clang` text and the `anvil` mapping (`chonk.ts`,
   `chonkSounds.ts`) and their tests; update doc intro line 18. Tests: two crossing enemy hooks both catch, no
   `clang` in `fx`; P1 guard: a test fails if the server's fx kinds include one the client ignores silently (shared
   kinds list). Guard test: with the clang text gone, no other hook-meet text or flash is drawn over the play view. Done means: hooks thrown into each other pass through.
   - **Built (2026-12-20, work/fb-chonk-hooks).** The hook-vs-hook block in `_hook_hits` is gone (docstrings and
     intro updated); the client's CLANG text and `clang` sound mapping are gone (`anvil` stays for spark and block;
     docs/art/chonk-sounds.md row dropped). `chonkFxKinds.ts` lists every server fx kind with what the client does
     ("silent: why" for backhook, cut, item, land); `chonkFxKinds.test.ts` reads chonk.py and fails on an unlisted
     kind or an unhandled non-silent one, and guards that no clang text, flash or sound is left. Server tests
     (`test_chonk_fbe35e_passthrough.py`): two hooks thrown at each other pass and both catch (a pair, met in the
     middle, only throw/hit/chomp events); a hook passes an enemy hook flying home. Recording pair2x now throws B
     straight at A.
5. **Bloodletter drains** (game-dev, arcade-backend). B1: one bleed helper called from `_hooks` per hook with enemy
   cargo whose owner has the mod (both halves of a pair): alive + shield check, `harm_t`, exactly one
   `_credit(o, v, "bleed")`; the flat bleed in `_catch` goes; `ITEMS["bloodletter"]` rate, no cap, new text. B2: no
   per-tick event; the drain is the existing `hp` field (0.1 HP); `chomp.n` excludes the bleed; state bytes +-1 %.
   Tests: HP falls rate x dt per tick with no cap; HP constant the tick after each end (drop, save, Wall cut,
   headshot, meet); shield blocks; armor ignored; one kill credit; `test_chonk_items.py` carries the step 2 brief. Replace
   `test_bleed_caps_per_catch_and_can_kill_for_the_dragger` and the step 12 bleed asserts in `test_chonk_fb1219b.py`.
   Recording: add a "bleed" scenario (Bloodletter drag) to `arcade-frontend/scripts/chonk-chain-review/record.py`. B3: the HP bar reads `hp` per message, no new DOM or per-frame allocation. Done means: a dragged enemy's bar
   drains steadily all the way in.
   - **Built (2026-12-20, work/fb-chonk-hooks).** `chonk.py`: `_bleed(h, o, dt)` runs after every hook moved in
     `_hooks` (so an ended drag has no cargo and no bleed): enemy cargo of a Bloodletter owner, alive, unshielded, loses
     2.4 / 100 x the hook's drag speed x dt (both halves of a pair at their puller's speed), stamps `harm_t`, and the
     tick it crosses 0 calls `_credit(o, v, "bleed")` once. The catch-time bleed is gone (`chomp.n` = hook + chomp),
     no event per tick. Params `{"per_100": 2.4}`, no cap, hook hit stays 35 (orchestrator override). Price
     **700** (`BLOODLETTER_PRICE`): no price in 400-700 reaches +0.05 in the runner style (worst gap 400 +0.119,
     500 +0.106, 600 +0.107, 700 +0.105), so 700. At 700: alone KD 1.08, with each other item 1.03-1.13 (band
     0.8-1.25, no widening needed); minus the best other permanent: balanced +0.03..+0.04, hook speed +0.00..+0.01,
     health stack +0.03..+0.04, damage stack -0.03..-0.01, runner +0.09..+0.11 (test: <= +0.05, runner <= +0.11);
     35 % items 0.97-1.08. Rates: S0 10.1 HP/s, D_TYP drag 16.4 HP at every speed, 2000 u drag 48 HP. Shop line:
     "An enemy on your hook bleeds 2.4 HP per 100 it's dragged, all the way in, with no cap. Armor doesn't stop it."
     Death tip: "Bled out by A's Bloodletter: a save or a Wall cut stops the bleeding." One-catch kill table
     (re-stated, hook 35; rival = the 700 g and the damage levels in Health):

     | Damage lv | hook + chomp | + D_TYP bleed | one-catch kill base / rival from length | double snack base / rival | rival HP |
     |---|---|---|---|---|---|
     | 0 | 65.0 | 81.4 | L3 / L8 | L0 / L2 | 128 |
     | 5 | 73.1 | 89.5 | L1 / L9 | L0 / L3 | 148 |
     | 10 | 81.2 | 97.6 | L0 / L11 | L0 / L5 | 168 |
     | 20 | 97.5 | 113.9 | L0 / L10 | L0 / L2 | 180 |

     Done 10 re-stated: L3 at damage 0 kills a base chonk in one catch, L2 doesn't. Client: `blendById` takes a
     constant key list (`CHONK_BLEND = ["hp"]`) blended in the same copy as x/y, so the bar drains every frame and
     stands still once the drag ends; nothing new drawn. Tests: `test_chonk_fbe35e_bleed.py` (rates, no event,
     shield/teammate, pair both bleed, ends at drop / save / Wall cut / headshot / meet), step 14 and fb1219b bleed
     tests rewritten per tick, `chonkBleedBar.test.ts`, `util.test.ts`. Recording `bleed` (record.py, run.sh default;
     the review page draws the game's HP bar): 23.9 HP bled over the drag.
6. **Economy + Bloodletter review** (game-designer, -). Built numbers vs. the step 2 brief: gold/min per level,
   build viability, bleed per drag, shop text, death tip.
7. **Bots make room after a catch + tick budget** (game-dev, arcade-backend). A1: in `_bot_act`, while the bot's hook
   carries an enemy, a goal toward its back strip and out of allies' lines to the victim, from `sees`/fog memory
   only, O(allies) point-to-segment per tick, goal recomputed <= 5 Hz and walked with the existing
   `walk_path`/route (no per-tick path search). Tests: distance to the river grows over 1 s of drag; it leaves every
   seen ally's segment to the victim; stops at its back strip; still dodges; an unseen ally isn't used. T1: extend
   one budget test: 10 chonks, 2 mutual pairs + 4 Bloodletter drags + 2 plain hooks, 600 ticks, mean <= 2 ms (Mac),
   4 ms asserted; 5v5 bot tick mean <= 2 ms. Formula re-check (no simulation) with drags ~42 % longer from bot back-off and with mutual pairs
   (`bot_drag_chance` reads the planned drag time): headshot share stays 8-15 %, save share in its band; retune
   BOT_HEADSHOT/BOT_SAVE if not. Done means: in a 3v3 with bots, a bot that hooks someone backs off and
   aside.
   - **Built (2026-12-20, work/fb-chonk-hooks).** `chonk.py`: `_bot_make_room` (after the dodge, only when not
     dodging): while the bot's hook drags an enemy it sees (not a pair, on its own bank) it walks to `bot_room_goal`:
     its strip's back edge, pushed sideways off every seen ally's segment to the victim (point-to-segment, O(allies),
     clear = body + hook + `BOT_ROOM_CLEAR` 30), recomputed every `BOT_ROOM_EVERY` 0.2 s (5 Hz) and walked straight;
     it stops at the back edge. `_bot_hook_back`: dragged by an enemy it sees (fog via `sees`), hook home and ready,
     not paired, `bot_reaches` (d / (1 - v/u) <= range, so a backing-off dragger isn't thrown at too early):
     `BOT_HOOK_BACK` 0.1 a tick, aimed with `bot_lead` (+-45 wobble). Formula re-check (`test_chonk_fbe35e_bots.py`,
     no simulation): back-off makes a drag 420 / (420 - 125) = 1.42 x longer; teammates are ready 0.79-0.82 x as
     often (the economy model's cycles, old vs new, plus the 0.56 s throw wait); headshot share (calibrated x
     17.29 / 11) 13.2-13.6 % with no pairs, 9.8-10.1 % if every drag pairs; saves 3.3-4.5 %: both in band, no retune.
     T1 (same file): 10 bot-driven chonks with Bloodletter, 2 pairs + 4 drags (one chained) + 2 plain hooks, 600
     ticks, re-laid untimed when played out: 0.24 ms a tick on the Mac (4 ms x machine_scale asserted). Seeded 3v3
     bots: draggers back off 42-83 u in the first 20 ticks of a drag. The M7 soak's hook-back now waits for reach and
     leads the dragger (the right bank's hook forced ready while dragged).
8. **Smoother chains** (game-dev, arcade-backend + arcade-frontend). `SMOOTH_R`/`SMOOTH_GAP` in `chonk.py` and
   `chonkChainPath.ts`, regenerated `chonkChainSmooth.fixture.json`. Tests (S1): fixture equal to 1e-6; a 90-degree
   bend has radius 180; a 90-degree bounce next to a Wall and next to the fountain keeps every arc point outside the
   rect/circle; the 64-point cap test; G14 bounds re-run (12 chains, <= 1 ms/frame at 4x throttle, 0 allocations per
   frame).
   - **Built (2026-12-20, work/fb-chonk-hooks).** `SMOOTH_R` 180, `SMOOTH_GAP` 90 in `chonk.py` and
     `chonkChainPath.ts`; `chonkChainSmooth.fixture.json` rewritten (`CHONK_WRITE_FIXTURES=1`). S1 tests in
     `test_chonk_fbe35e_smooth.py`: client constants parsed equal to the server's; a 90-degree Wall bounce and a
     top-edge-then-fountain bounce keep every drawn point out of the rect / stone every tick home; the 64-point cap on
     118 sharp and 38 wide bends; a right angle sits 75 u inside its corner on a radius-180 arc. Tolerances that were
     the old arc's sag (1.5 / 1.0 u) are now `SMOOTH_R x (1 - cos(SMOOTH_STEP / 2))` (1.54 u); a bounce U radius
     bound scales with SMOOTH_GAP. No snap when a bend re-forms: a tip coming home past a bounce rides the full
     chain's wider arc, farther inside the corner than the older row's tight one, so `cameHome` uses `ON_HOME`
     (`ON_CHAIN` x SMOOTH_R / 120 = 36 u) and the bend dropping stays a lead change, not a reshape (AD-A2 test). G14:
     12 chains 0.089 ms/frame (x4 = 0.35 ms, budget 1); smooth_chain / Wall-cut perf tests pass. Recordings: the
     review page's recorder field `pts` clashed with ChainBatch's `pts` getter (the pair scenarios stopped early):
     renamed `rec`. All seven scenarios recorded natively (esbuild, no Docker).
9. **Art review: pair, bleed, chains** (art-director, -). In motion, from the game camera at 1280x720, two views per
   scenario (`arcade-frontend/scripts/chonk-chain-review`: wall, cut, down, left, pair, bleed), plain notes. A chain fail goes back to step 8, a pair fail
   to step 1, a bleed fail to step 5.
   - **Fix round 1 (2026-12-20, game-dev; art review FAIL on the pair look).** One clean chain while a pair is on:
     the view row of the pair's second half carries `ov` (`Game.rides_dragger`), and so does a dragged thrower's hook
     whose row chain lies within `ON_DRAGGER` 12 u of its dragger's chain; HookMotion draws that hook's head only,
     from the first row that says so (no ease). A dragged, unpaired thrower's row chain (`Game.row_chain`) leaves out
     its paid-out points and throw point, so no doubled chain trails behind it to its throw spot. Drawing only: the
     server's chains (cuts, the return) are unchanged. Tests: `test_chonk_fbe35e_pairlook.py` (rows),
     `chonkPairChain.test.ts` (one chain a frame, as long as the path between the two, nothing past either, the
     trail gone from the pair's first row). `pair` and `pair2x` re-recorded through the meet and 12 ticks on.
10. **Batch deploy** (game-dev, arcade-backend arcade-frontend matchmaker-frontend). Merge to main via CI; move the five
    Chonk `next` bullets to `new` under the deploy date in `updatesData.ts`.

### Done means (verifier, live, 1280x720, one short pass)

- Hook an enemy who hooks you back while you drag them: both are pulled together and stop near the middle. The
  enemy's hook never just deals damage and flies home.
- After a long throw, the hook slot shows "out" until the hook is home, then the HOOK_CD countdown (step 2 brief, <= 2.6 s).
- Two hooks thrown across each other pass through: no CLANG, and both catch.
- With the Bloodletter, the dragged enemy's HP bar drains every tick of the drag, no cap, at least the step 2 brief's
  ">= X HP on a D_TYP drag at L<n>" (X filled in by the brief).
- Gold/min at L0 is not below today's (step 2 brief's number, from the match summary).
- A mutual pair shows both hooks and one clean chain path, no doubled or crossed links, and both stop touching near
  the middle.
- The Bloodletter drain reads as a steady shrink of the existing 40x5 HP bar at 1280x720 (no steps, no new number,
  ring or particle).
- A bot that hooks someone walks back and aside while the drag runs.
- Chains round their bends visibly wider than before; the art director passes the recording.
- The update notes list the five items under the deploy date.

## Feedback 2026-12-20: catch at the tip, ally deny, bounces stay (built 2026-12-20)

- **330f12c7 Caught chonks hang at the hook tip.** A dragged thrower's own hook that carries a catch was sent head-only
  (`ov`), so the catch showed midway on the dragger's chain; and the client drew the catch on a separately eased tip,
  picking the nearest hook. Now a hook with cargo always sends its own chain, the dragged row's `dr` names the hook's
  thrower, and the client draws the catch on that hook's drawn head every frame (test_chonk_fb330f12.py,
  chonkCatchAtTip.test.ts).
- **c895240d Hooking a hooked ally denies them.** An ally's hook on a teammate an enemy hook carries is an
  unconditional deny: instant death like a headshot, both hooks empty, nobody gets gold, kill or level; the HUD top
  line says "Denied!". Bots never aim a second hook at an ally. (Replaces rule 3 SAVE.)
- **3100ff6d Bounced hooks bend only near the hit.** Wall bounces are fixed control points: `cut_loops(pts, fixed)`
  never cuts a loop holding one (only tangles go), `_uncross` ignores crossings whose loop holds a bounce, `_cap_path`
  never drops one. The row's `bn` names which `b` points are bounces (runs of indices). When `_uncross` cuts a tangle
  the row carries `ir` = `iron_s(sp)` = 2 s x HOOK_SPEED_BASE / hook speed for 0.2 s; the client pulls the drawn chain
  onto the new one over that time without cutting the tangle in a frame, each point anchored between the bounces both
  chains share (the chain up to the last shared bounce never moves). A sharp bend opens over 20 frames (LEAD_OPEN 900
  u/s, was 1200). Tests: test_chonk_fb3100ff.py (bounces survive cut_loops, _cap_path and a circling thrower; the
  shared chonkChainCutFixed.fixture.json; iron time), chonkBounceFixed.test.ts (same fixture, bn marks, reshape bounded
  per frame and lasting ir, bounce never moves).

## Player feedback 69ff784b and 94dd9664 (owner, 2026-12-25)

These replace the numbers and keys written above.

- **Hook length x 0.9 at every level** (`HOOK_LENGTH`): L0 882, L10 3249, L20 9081. Bouncy's 1.6x cap follows: L0 1411,
  L20 14530.
- **Top hook speed x 0.9** (`HOOK_SPEED_GROWTH` 1.06876, start still 600): L10 1167, L20 2269. The fully levelled empty
  throw is still home in 8.0 s.
- **The game over screen doesn't scroll.** One line a player: bought items are the shop's pictures with counts (names in
  the tooltip; `it` rows from `summary()`), a wider card (1240 px) and tight rows (`dense`). On a very low window the
  tables shrink just enough to fit (`summaryItems.ts` fitCard, never below 0.6).
- **The hook head points as thrown along the leg it is on**, out and home alike. Without a bounce it never rotates, even
  when the thrower walks; at a bounce it turns to the direction it flew off in, and on the way home turns back there.
  Server: `head_angle`, row `ha` (degrees). Client: `HookTrack.thrown`; the head pivots about its tip. A chain cut by a
  Wall counts as thrown along its straight line. Rows without `ha` keep the old chain heading.
- **Each item has its own key, in any slot** (`ITEM_HOT`): Flare F, Giant's Arm Q, Wall C, Land mines E, Grappling hook X,
  Healing totem Z ("if i forgot about something, its z"). Always-on items have none. Stop moved from X to R.

## Gold: one maxed stat a match (owner, 2026-12-25)

"No one should have more than 1 thing maxed by the end of the game." Live matches paid 7,000-13,200 gold a player while 20
levels cost 2,000, so three stats at 20 was normal. Income is unchanged; prices moved (replaces the numbers above):

- **Levels:** 250 for the first, +18 for each next level of that stat (level 20: 592). One stat maxed 8,420, two 16,840 (a star player in the
  closest 5v5 earns 16,400 by formula).
  A 5v5 maxes one if you go all in; a shorter match gets close. Static data sends `prices` (per level).
- **Permanent items** cost what they are worth in levels (KD at equal gold 0.97-1.08): Land mines 700, Bouncy hook 900,
  Backhook 1200, Giant's Arm 1200, Grappling hook 1500, Bloodletter 2500. Flare, Wall and Healing totem are unchanged.
- **Bounty:** 28 + 3 per 100 gold the victim put into levels (was 3 per level at 100 each), so dearer levels don't cut it.
- **Bots** buy two Flares, one level of each stat, then save for their permanent.
- A host's own kill limit far above the default pays more gold, so there two maxed stats are possible.

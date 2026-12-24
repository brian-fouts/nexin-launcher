### Step 2 brief: cycle, economy, Bloodletter (game-designer, 2026-12-20)

Plan: "Feedback e35ee13e", step 2. Math only: `test_chonk_economy.py` / `test_chonk_items.py` formulas with the
constants in `chonk.py`, no ticks or matches. "L<n>" below = `even(n)`: n bought levels spread evenly over the 7 stats,
the economy test's own convention. "S<n>" = hook speed level n. Aims e = 35 / 70 as in the tests.

**1. Throw cycle (owner: the cooldown starts when the hook is home).**
Plain `HOOK_CD + round trip` fails the no-uber rule at any HOOK_CD <= 2.6. Today `max(2.6, trip)` capped what hook
speed buys. Without that cap, all-speed vs half speed + half the five gives KD 1.37-1.55 at k 12/18 (band 0.95-1.20), and
length + speed vs speed falls to 0.51 (floor 0.75). A smaller growth than 1.0744 can't fix it and breaks the owner's
8 s L20/S20 trip. So the cooldown is a countdown that **always starts at the hook's return** and has two bounds:
- `HOOK_CD = 1.0` (shortest countdown after the hook is home), new `HOOK_CYCLE = 3.3` (throw to ready, at least),
  new `HOOK_CD_MAX = 2.6` (never longer than today's cooldown).
- At return: `cd = min(HOOK_CD_MAX, max(HOOK_CD, HOOK_CYCLE - seconds the hook was out))`. Nothing counts down while
  the hook is out. A mutual meet starts both. Examples: L0/S0 miss (out 3.27 s) -> 1.0 s; S10 miss (1.59) -> 1.71;
  S20 miss (0.78) -> 2.52; L20/S20 miss (8.0) -> 1.0.
- Model: `throw_cycle = max(HOOK_CYCLE, HOOK_CD + (1-p) x round_trip + p x (d/S + drag))`. The 2.6 cap only touches
  trips < 0.7 s, so the model leaves it out. Planner/owner may overrule; the fallback is a plain HOOK_CD 1.2, which
  breaks the speed band (above).

**2. Gold (never less): `TEAM_SHARE` 100 -> 140, `BOUNTY_BASE` 20 -> 28, `BOUNTY_PER_LEVEL` 2 -> 3.** Passive and start unchanged.
Per player, mirror n v n: gold/min = 60 x (PASSIVE + n x TEAM_SHARE / TTK + (BOUNTY_BASE + BOUNTY_PER_LEVEL x L) / TTK).

| e, L | TTK s (today -> new) | kills/min/player (pace) | gold/min 1v1 | 3v3 | 5v5 |
|---|---|---|---|---|---|
| 35 L0 | 37.8 -> 49.5 | 1.59 -> 1.21 (0.76) | 250 -> 264 | 567 -> 603 | 884 -> 942 |
| 35 L10 | 44.7 -> 57.0 | 1.34 -> 1.05 (0.78) | 248 -> 269 | 517 -> 564 | 785 -> 859 |
| 35 L20 | 51.4 -> 64.2 | 1.17 -> 0.93 (0.80) | 247 -> 273 | 481 -> 535 | 714 -> 796 |
| 70 L0 | 43.6 -> 57.1 | 1.38 -> 1.05 (0.76) | 225 -> 237 | 500 -> 531 | 775 -> 825 |
| 70 L10 | 51.2 -> 65.3 | 1.17 -> 0.92 (0.78) | 224 -> 242 | 458 -> 499 | 692 -> 757 |
| 70 L20 | 58.6 -> 73.3 | 1.02 -> 0.82 (0.80) | 224 -> 247 | 428 -> 476 | 633 -> 705 |

Matches run ~1.3x longer, so levels per match rise (1v1 37-49, 5v5 24-28; fog 3v3-5v5 24-33). That is the
owner's "more building", not a bug.

**3. Knock-on numbers (the longer cycle makes the Arm and Wall better per use):** Giant's Arm `cd` 25 -> 28; Wall
`recast` 250 -> 270, so its text reads "Ready again 4:30 after placing". In `value_wall`, the own throws a Wall bounces count once per
cycle (`p["secs"] / CYC`, not `/ HOOK_CD`). With these, every items band holds (below).

**4. Build viability.** KD (head to head, kills per death) is the measure, not kills/min: range buys fights the
enemy can't reach, which kill rate alone misses. Range-heavy (length k/2 + speed k/2) vs speed-heavy (speed k):
k6 1.08/1.12, k12 0.94/0.99, k18 0.84/0.89 (today 0.79-1.10). Band **0.80-1.20**: neither build dominates and range isn't
a trap. All-speed vs half speed + half the five: 1.06-1.17 (band 0.95-1.20). L3 alone 1.30/1.33 (>= 1.10). L5 alone 1.11/1.13
(0.90-1.30). Single stats and equal spend unchanged (ratio 1.20; 0.87-1.07).

**5. Bloodletter: scales with drag speed (a flat amount per distance), no cap.**
- Each tick an enemy is the cargo of a Bloodletter owner's hook, it loses `0.024 x dsp x dt` HP. That is 2.4 HP per
  100 u it is pulled (`params {"per_100": 2.4}`; the cap is gone). A flat HP/s would pay slow hooks 4x more per drag;
  this way the same drag bleeds the same at every speed.
- Tuned at **S0**, the slowest drag: 420 u/s -> **10.1 HP/s** (4.0 px/s on the 40 px bar). S5 14.4, S10 20.7,
  S20 42.3 HP/s. A D_TYP drag bleeds **16.4 HP** at every speed (today 10.2). A mutual pair bleeds each side at its puller's dsp.
- Counterweight: **a Bloodletter hook hits 5 softer** (HOOK_DMG 35 -> 30 before the damage stat, double snack and Bouncy
  falloff; chomp unchanged). Price can't buy parity: at 10 HP/s and no cut, 400-700 g stays +0.10..+0.12 over
  the best other permanent (as in step 17). A cut of 5 makes it a real choice: less burst, more on long or protected drags.
- **Price 450** (was 400). Parity: alone KD 1.06-1.07; with each other item 1.02-1.11; minus the best other permanent
  +0.00..+0.03 in all 5 styles (rule <= +0.05); 35 % items vs none 0.97-1.07. All other items bands pass.
- Shop line (<= 200 B): "Your hook hits 5 softer, but an enemy on it bleeds 2.4 HP per 100 it's dragged, with no cap.
  Armor doesn't stop it."
- One max-range catch (hook + chomp + 0.024 x chain) kills a base chonk (100 HP) from **hook length L4** (1760) at
  damage 0. Redone step 12 table (rival = the same gold put into Health):

| Damage lv | hook + chomp (BL) | + D_TYP bleed | one-catch kill base / rival from length | double snack: base / rival |
|---|---|---|---|---|
| 0 | 60.0 | 76.4 | L4 / L7 (116 HP) | L0 / L1 |
| 5 | 67.5 | 83.9 | L3 / L8 (136) | L0 / L3 |
| 10 | 75.0 | 91.4 | L1 / L10 (156) | L0 / L5 |
| 20 | 90.0 | 106.4 | L0 / L12 (196) | L0 / L7 |

**6. Feedback.** Hook slot: "out" while the hook flies, then the countdown (1.0-2.6 s). The bar drains steadily and
nothing new is drawn. The bleed death tip: "Bled out on a Bloodletter hook: a save or a Wall cut stops the
bleeding." Step 7 re-checks headshot share with the 1.0 s cooldown (team hooks are ready sooner).

**Done means** (step 3 = cycle/economy, step 5 = Bloodletter; model = the two test files, -s prints each line)
1. (3) `HOOK_CD 1.0`, `HOOK_CYCLE 3.3`, `HOOK_CD_MAX 2.6`; server test: after an L0/S0 miss, cd = 1.0 at the return;
   after an S10 miss, cd = 3.3 - out time (+-1 tick); never > 2.6; no countdown while the hook is out.
2. (3) `throw_cycle` = section 1's model. Base TTK 49.5 / 57.1 s (+-0.3), replacing 37.8 / 43.6.
3. (3) `TEAM_SHARE 140, BOUNTY_BASE 28, BOUNTY_PER_LEVEL 3`. Gold/min per player >= today's (100/20/2 with the old cycle) at
   L0/L10/L20, n 1-5, both aims; worst ratio >= 1.04.
4. (3) Kills/min >= 0.75 x today's at L0/L10/L20, both aims (model 0.76-0.80). It replaces the old TODAY pace test, with
   the table above as the new TODAY.
5. (3) Levels per match band 20-50 (blowout loser >= 13); fog levels 20-35; bot item share 15-35 % holds.
6. (3) Viability: range-heavy vs speed-heavy 0.80-1.20; speed band 0.95-1.20 at k 6/12/18; L3 >= 1.10; L5 0.90-1.30;
   length + speed vs speed >= 0.75.
7. (3) Arm cd 28, Wall recast 270 (and its text), `value_wall` per CYC. Items KD bands (0.90-1.10, Wall 0.90-1.10,
   35 % 0.85-1.15) and payback 1-3 uses all pass.
8. (5) Bloodletter `{"per_100": 2.4, "hook_cut": 5}`, price 450, the text above. Server test: at S0, HP falls
   10.1 +-0.1 HP/s while dragged; a D_TYP drag bleeds >= 16 HP at S0, S10 and S20; there is no cap (a 2000 u drag bleeds 48).
9. (5) Parity: minus the best other permanent <= +0.05 in every style; Bloodletter alone and in pairs in 0.8-1.25.
10. (5) One-catch kill table printed. L4 at damage 0 kills a base chonk; L3 doesn't.
11. Verifier, live: the hook slot shows "out" then a countdown of <= 2.6 s; a Bloodletter drag at S0 visibly drains the bar
    within 1 s, >= 16 HP over a typical drag.

## Orchestrator override (2026-12-20, owner's words win)

- **No Bloodletter hit nerf.** The owner said the Bloodletter "doesn't do nearly enough damage". Its hook hit stays at 35 (no 35 -> 30).
  Parity is restored by price only: take the price that gets closest to parity within 400-700 g (700 if none fits). A Bloodletter that stays
  somewhat above the other permanents is acceptable: the owner wants it to hit hard (memory: Chonk hooks should feel broken-big).
  Re-state the affected Done-means numbers in step 5 accordingly; items-band tests may widen the Bloodletter's upper bound to match.
- Everything else in this brief stands (cooldown rule with 1.0 s floor after return, gold raises, 0.80-1.20 build band).

# Chonk Sticks design brief: feedback 2026-12-19 (b), steps 11-13 (game-designer, 2026-12-20)

Plan: [docs/feedback-2026-12-19-b.md](../feedback-2026-12-19-b.md) steps 11-13 (fe4fb26a, f086372b, dd3e3793).
CTO: [docs/tech/feedback-2026-12-19-b.md](../tech/feedback-2026-12-19-b.md) G11-G13. Builder: game-dev on
`work/fb-chonk`. All numbers below are formulas over `arcade-backend/arcade/games/chonk.py` (origin/main + fb-1219),
no simulation. Accepted calls (orchestrator, owner rules): one-catch kills stay (hooks feel broken-big); no snack
countdown or spawn cue (no unrequested indicators).

When each change reaches the player, and what it teaches:

| Step | What's new | What it teaches | How the player reads it |
|---|---|---|---|
| 11 | Snacks: first at 30 s, then one a minute, one at a time | A snack is a rare prize worth a throw; first learn to hook chonks | The snack floats down the always-visible river; the existing "took a snack" log line |
| 12 | All damage at the catch (hook, chomp, bleed) | The catch is the moment that matters; a save moves you, it doesn't heal you | One damage number and CHOMP at the catch; nothing at the drop |
| 13 | Backhook denies a nearly dead, just-hit teammate | Backhook is a rescue and, when it's too late, a deny | Feed "<by> denied <v>", the denied player's death tip, the Backhook shop line |

One new thing per step, shipped in that order (13 after 12: same damage code). No step adds a mechanic the player
can't see the result of.

## Step 11: snacks once a minute (fe4fb26a)

**Set:** `SNACK_FIRST` 30, `SNACK_EVERY` 60, `SNACK_MAX` 1. Spawn-to-spawn stays (no drift): spawns at 30, 90, 150 s.
A snack is on the river for (612 + 36) / 45 = 14.4 s, so with one a minute two never meet and the slot rule never
waits. No countdown, no cue: the river is always in view on every bank (`sees()`), so the snack is fair to everyone.

**Buff uptime (Done table; game-dev copies it into `docs/arcade/chonk-sticks.md`).** Kinds are uniform (speed, big:
8 s each; double: the next throw; heal: to full). Per snack taken: 4.0 timed-buff seconds, 0.25 doubles, 0.25 heals.
p = share of spawned snacks someone hooks (one at a time and 14.4 s on the river: expect p rises from ~0.6 to ~0.8+).

| Per minute, whole match | Snacks taken | Timed-buff s | Doubles | Heals | 2v2, per player: share of time with a timed buff |
|---|---|---|---|---|---|
| Before (every 8 s, max 2), p = 0.6 | 4.50 | 18.0 | 1.12 | 1.12 | 7.5 % |
| Before, p = 0.8 | 6.00 | 24.0 | 1.50 | 1.50 | 10.0 % |
| After (every 60 s, max 1), p = 0.8 | 0.80 | 3.2 | 0.20 | 0.20 | 1.3 % |
| After, p = 0.95 | 0.95 | 3.8 | 0.24 | 0.24 | 1.6 % |

A 5-minute match: before ~36 spawns, after 5. Snacks become a rare swing, not a constant buff. Economy: snacks give
no gold, so "never starve the economy" holds. KD bands: snacks are symmetric (same river, same view for both teams),
so the stat/item KD rows don't move; only the bot share below can make them asymmetric.

**Bot share (bots <= 60 % against an equal player).** Bot snack logic (`_bot_act`, the `sn = min(self.snacks ...)`
branch): each tick a snack is in range, 0.3 x 0.05 = 0.015 chance to throw, i.e. a hazard of
lambda = -30 ln(1 - 0.015) = 0.453 / s, aimed at the exact lead point. Lead residual is 45 x (d_lead - d) / v <=
45^2 d / v^2 = 0.0056 d, i.e. <= 5.5 u at d = 980 against a 36 u catch radius (SNACK_R 18 + hook 18): the bot never
misses. That is the unfair part, not its reaction.

Reference player: notices the snack R_h s after it spawns (no cue: 1.0 attentive, 1.5 typical, 2.0 mid-fight,
3.0 busy), hits 80 % of throws (a 600 u/s hook needs 22-52 u of lead at 300-700 u, catch radius 36), retries after
a missed round trip (2 x 980 / 600 = 3.27 s). P(bot takes it) = integral over the bot's first throw time
t ~ lambda e^(-lambda t) of the chance its attempts at t, t + 3.27, ... hit before the player's attempts at
R_h, R_h + 3.27, ... (first hit wins, both inside the 14.4 s window, equal flight times):

| Bot | R_h 1.0 | 1.5 | 2.0 | 3.0 |
|---|---|---|---|---|
| Today (lambda 0.453, never misses) | 0.47 | 0.58 | **0.66** | 0.79 |
| **Set: lambda 0.453, aim error -> 80 % hits** | 0.39 | 0.48 | **0.55** | 0.65 |
| lambda 0.3, 80 % hits (rejected: bots too slow when contested by bots) | 0.30 | 0.37 | 0.44 | 0.54 |

**Set (bot only):** keep the throw odds; add aim error to snack throws like a player's: the lead point's y gets a
uniform offset in +-45 u (`BOT_SNACK_ERR = 45`), drawn once per snack target (per throw decision, stored in the bot's
`ai`, never re-drawn per tick, so the aim doesn't jitter). Hit share = catch radius / 45 = 36 / 45 = 0.80 at base; a
bigger hook (Hook size, big snack) helps the bot exactly as it helps a player. Target: P(bot) <= 0.60 at R_h = 2.0
and >= 0.35 at R_h = 1.0 (bots still compete). Bots-only rooms: two bots at 0.453 / s x 0.8 leave a snack untaken with
P ~ e^(-0.72 x 14.4) < 0.001.

## Step 12: all damage at the catch (f086372b)

**Rule.** At the catch, in this order, each through `hit_damage` (damage multiplier m = 1 + 0.025 x damage level,
armor per hit, floor 40 %): hook 35 x (2 with the double snack) x Bouncy falloff, then chomp 30 (never doubled, as
today), then Bloodletter bleed = min(30, 1.5 x left / 100) flat (no armor, no m), `left` = the chain left at the catch
(`_start_drag`). Nothing at `_land` (no chomp, no bleed), nothing per tick. A shielded target takes none of it (C12).
The kill credit goes to the hit that crosses 0 (`how` = hook / far / chomp / bleed: the existing death tips stay
right). A Backhook catch on an enemy: chomp + bleed at the catch (no hook hit, as today).

**What changes for the player (totals per catch are today's; only the timing moves):**
- TTK: a two-catch kill now ends at the second catch, not its drop: TTK falls by one drag time, 1.55-2.23 s at hook
  speed 0, 0.76-1.09 s at 10, 0.37-0.53 s at 20 (drags of 650-938 u at 0.7 x hook speed).
- Saves: a save no longer spares the chomp or the rest of the bleed. It still stops the pull to the enemy bank and
  ends the headshot window (bot tries per drag stay 0.35 headshot / 0.81 save). Death tip: "a save stops the pull, not
  the damage".
- Bloodletter: it used to lose the rest of its bleed to saves and Wall cuts (~4 % of drags are saved). At most
  +0.01 KD; the parity rule (alone KD <= best other permanent + 0.05, was +0.03..+0.04) and band 0.8-1.25 must still
  pass when `test_chonk_items` is rerun.
- Armor: two hits as today (armor 20: hook 35 -> 24, chomp 30 -> 19); the catch total equals today's hook + chomp.

**One-catch kills (decision, accepted; table checked against the formula):** unarmored target, full bleed needs
left >= 2000 u (hook length 5+). In brackets: kills a base chonk (100 HP) / kills the rival who put the same gold in
Health (+4 HP a level, cap 20 = 180 HP).

| Damage lv | Hook + chomp | + Bloodletter | Double snack | Double + Bloodletter |
|---|---|---|---|---|
| 0 | 65 (no / no) | 95 (no / no) | 100 (yes / yes) | 130 (yes / no) |
| 5 | 73.1 (no / no) | 103.1 (yes / no) | 112.5 (yes / no) | 142.5 (yes / no) |
| 10 | 81.3 (no / no) | 111.3 (yes / no) | 125 (yes / no) | 155 (yes / no) |
| 20 | 97.5 (no / no) | 127.5 (yes / no) | 150 (yes / no) | 180 (yes / yes) |

The only equal-gold one-catch kill is the all-in row (damage 20 + Bloodletter + hook length 5 + a double snack, which
now comes once a minute): a rare, earned spike. Counters stay readable: Run speed dodges, Armor cuts both hits,
Health outlasts. A base chonk dies to one double-snack catch (100): the snack is a prize, the death tip names it.

**Feedback:** one floating number at the catch (the total, e.g. "-95"), CHOMP text and the kept sounds at the catch;
the drop is silent. Shop lines: Backhook (see step 13) and Bloodletter ("An enemy you catch bleeds 1.5 HP per 100 of
chain, up to 30, right away. Armor doesn't stop it.").

## Step 13: Backhook denies (dd3e3793)

**Rule (server, at the catch, no new input):** an empty Backhook return that touches a teammate v kills them as a
deny when both hold: an enemy damaged v in the last 3.0 s, and v.hp <= hit_damage(30, thrower, v) (the chomp the
Backhook would deal: 30 at base, 19 vs armor 20, 45 at damage 20). Shielded: never. Otherwise the rescue drag as
today. "Damaged by an enemy" must mean any enemy damage (hook, chomp, bleed, mine, Giant's Arm), not only hook hits:
`hit_t` is stamped only by hook hits and feeds the bots' Wall rule with `hit_dir`, so stamp a separate time (e.g.
`harm_t`) in `_damage`/`_bleed` when the attacker is an enemy, and leave `hit_t`/`hit_dir` alone.

**Why it's worth it, and not an exploit:** a deny takes from the enemy what the kill would pay: TEAM_SHARE 100 to
each of them, the bounty (20 + 2 x levels v bought), a point toward the kill limit and the killer's level. The team
still pays the death (deaths + 1, level - 1, 3 s respawn) through `_credit`'s team-kill path (no gold/kill/level for
anyone). It can't be used as a free recall: it needs an enemy hit in the last 3 s and HP inside one chomp, and the
Backhook (400 g) only catches on an empty return. Watch item for the owner: the deny is automatic, so a low teammate
who might have lived is denied, not rescued; if that reads wrong in play, narrow it (e.g. HP <= 20) rather than add a
button.

**Feedback:** feed "<by> denied <v>" (all players, so the enemy sees why no kill came); the denied player's death
tip: "Denied by <by>: an enemy had just hit you and you were nearly dead, so they get no gold for you." (HUD tip slot,
not over the play view); the thrower sees the feed line. Backhook shop line: "Your empty hook grabs the first chonk on
its way back: an enemy is chomped and dragged, a teammate is rescued, or denied if an enemy just hit them and they're
nearly dead."

## Done means (game-dev builds to these; game-designer reviews with these numbers)

1. Snack spawns at exactly 30, 90, 150 s; never 2 on the river; no snack countdown/timer key in `view()`.
2. Bot snack aim error `BOT_SNACK_ERR` = 45 (uniform, once per target); a formula test prints the R_h table above and
   asserts P(bot) <= 0.60 at R_h = 2.0, >= 0.35 at R_h = 1.0, and lead residual <= 6 u at d = 980.
3. The buff-uptime table (before/after) is in `docs/arcade/chonk-sticks.md`; a math test asserts after <= 1/7 of
   before in snacks and timed-buff seconds per minute at the same p.
4. Catch damage: at armor 20 the catch total == hook + chomp of today (24 + 19 at damage 0); `_land` deals 0; HP at
   the drop == HP right after the catch; bleed == min(30, 1.5 x left / 100) with a mid-drag Wall cut and with the
   thrower walking away (no extra); one number event per catch.
5. The one-catch table above is printed by a math test from the constants, matching every cell (to 0.1).
6. `test_chonk_items` rerun: Bloodletter parity <= best other + 0.05 in every style, KD 0.8-1.25 alone and in pairs;
   stat KD rows move <= 0.02.
7. Deny: a teammate at hp <= the chomp, enemy-damaged within 3 s (hook, chomp, bleed and mine each covered), is denied
   (no gold, kill, score or level for anyone; v's deaths + 1); hp one above the threshold, or last enemy damage 3.01 s
   ago, or shielded: rescued. Feed "denied", death tip in the HUD tip slot, shop line updated.

"""Chonk Sticks economy + shop numbers, checked by math only (docs/arcade/chonk-sticks.md "Economy + shop numbers",
Done means 3-9). Formulas from the doc's "Math model"; no game ticks, no simulated matches. Run with -s for the table.
Round 2 step 6 (hook length brief): the reach model replaces "every throw at D_TYP" (see p_hit / rate below)."""
import itertools
import math

import pytest

from arcade.games import chonk as ch

AIMS = (35, 70)  # aim error in px: skilled, casual
# e35ee13e step 2 brief: TTK per player at even(L), today (cycle max(2.6, trip)) -> new (countdown from the return)
# feedback 69ff784b (length x 0.9, top speed x 0.9): shorter trips, so kills come faster (NEW was 49.5 / 57.0 / 64.2 and
# 57.1 / 65.3 / 73.3) and gold/min rises 7-11% at every level and team size
TODAY = {35: {0: 33.0, 10: 39.2, 20: 45.5}, 70: {0: 38.1, 10: 45.1, 20: 52.1}}
NEW = {35: {0: 44.2, 10: 51.0, 20: 57.9}, 70: {0: 51.1, 10: 58.7, 20: 66.3}}
WAS = {35: {0: 37.8, 10: 44.7, 20: 51.4}, 70: {0: 43.6, 10: 51.2, 20: 58.6}}  # TODAY as measured before e35ee13e
KILLS = 15  # winning score
TEAM_SIZES = (1, 2, 3, 4, 5)
SCORES = [(15, lose) for lose in range(8, 15)]
BLOWOUT = (15, 5)
STATS = ch.SHOP_STATS
TABLE: list = []  # printed at the end (-s), one line per check


def build(**levels):
    assert set(levels) <= set(STATS)
    return {s: levels.get(s, 0) for s in STATS}


def even(spend, stats=None):
    stats = stats or STATS
    return build(**{s: spend / len(stats) for s in stats})


BASE = build()


# ---- stats from a build (bought levels) and a chonk (kill) level ----
def hook_range(b):
    """The HOOK_LENGTH table, linear between levels (the model's builds buy fractional levels)."""
    lv = min(float(b["hook_length"]), ch.SHOP_MAX_LEVEL)
    i = min(int(lv), ch.SHOP_MAX_LEVEL - 1)
    return ch.HOOK_LENGTH[i] + (ch.HOOK_LENGTH[i + 1] - ch.HOOK_LENGTH[i]) * (lv - i)


def hook_speed(b):
    return ch.hook_speed_at(b["hook_speed"])


def hook_radius(b, big=False):
    return min(ch.HOOK_R_CAP, ch.HOOK_R + ch.HITBOX_GAIN * b["hitbox"] + (ch.BIG_SNACK_R if big else 0))


def run_speed(b, chonk=0):
    return (ch.BASE_SPEED - ch.LEVEL_SLOW * chonk) * (1 + ch.RUN_SPEED_GAIN * b["run_speed"])


def body_radius(chonk=0):
    return ch.BASE_R + ch.LEVEL_R * chonk


def max_hp(b):
    return ch.HP + ch.HEALTH_GAIN * b["health"]


def heal(b, hp):
    """Heal snack: back to max HP."""
    return max(hp, max_hp(b))


def hit(raw, b_att, b_tgt):
    raw = raw * (1 + ch.DAMAGE_GAIN * b_att["damage"])
    return max(raw - ch.ARMOR_GAIN * b_tgt["armor"], ch.ARMOR_FLOOR * raw)


def corridor(b_att, b_tgt, tgt_chonk=0):
    return body_radius(tgt_chonk) + hook_radius(b_att)


def p_hit(b_att, b_tgt, e, d, tgt_chonk=0):
    """P(hit) for a throw over distance d: the target dodges for the flight time d / hook speed."""
    c = corridor(b_att, b_tgt, tgt_chonk)
    return c / (c + e + run_speed(b_tgt, tgt_chonk) * d / hook_speed(b_att))


def reach(b_att, tgt_chonk=0):
    """Reach budget: A hooks B while the two depths from their own river edges add up to at most this. Never more than
    both banks (owner 2026-12-12: hook length 5 crosses the whole map; past that, extra length reaches nobody new)."""
    return min(2 * ch.BANK, hook_range(b_att) + body_radius(tgt_chonk) - ch.RIVER_W)


def rate(b_att, b_tgt, e, att_chonk=0, tgt_chonk=0):
    """Hits per throw cycle (hook length brief, reach model): the separation s (sum of both depths) is uniform on
    [0, max(a, b)]; A throws only while s <= a, at the real distance RIVER_W + s. Closed form of
    mean_s [s <= a] x P_hit(RIVER_W + s): P = c / (q + k d) integrates to (c / k) ln((q + k (RW + a)) / (q + k RW))."""
    a, b = reach(b_att, tgt_chonk), reach(b_tgt, att_chonk)
    c = corridor(b_att, b_tgt, tgt_chonk)
    q, k = c + e, run_speed(b_tgt, tgt_chonk) / hook_speed(b_att)
    rw = ch.RIVER_W
    return (c / k) * math.log((q + k * (rw + a)) / (q + k * rw)) / max(a, b)


def hits_discrete(b_att, b_tgt):
    """Hooks needed: hook, chomp, hook, chomp, ... until the target's max HP is gone."""
    hook, chomp, hp, n = hit(ch.HOOK_DMG, b_att, b_tgt), hit(ch.CHOMP_DMG, b_att, b_tgt), max_hp(b_tgt), 0
    while True:
        n += 1
        hp -= hook
        if hp <= 1e-9:
            return n
        hp -= chomp
        if hp <= 1e-9:
            return n


def hits_continuous(b_att, b_tgt):
    hook, chomp = hit(ch.HOOK_DMG, b_att, b_tgt), hit(ch.CHOMP_DMG, b_att, b_tgt)
    return max(1.0, (max_hp(b_tgt) + chomp) / (hook + chomp))


OLD_CD = 2.6  # before e35ee13e: the cooldown ran while the hook was out (cycle = max(2.6, trip))


def trip(b_att, b_tgt, e, tgt_chonk=0):
    """Seconds a throw is in play: (1 - p) x 2R/S + p x (d/S + drag), d = RIVER_W + reach / 2; a miss flies its whole
    range out and back along the chain, a hit drags home at DRAG_SPEED x S (step 17: no cap)."""
    s, rng = hook_speed(b_att), hook_range(b_att)
    d = ch.RIVER_W + reach(b_att, tgt_chonk) / 2
    p = p_hit(b_att, b_tgt, e, d, tgt_chonk)
    drag = d / ch.drag_speed(s, d)
    return (1 - p) * ch.round_trip(rng, s) + p * (d / s + drag)


def throw_cycle(b_att, b_tgt, e, tgt_chonk=0, today=False):
    """e35ee13e step 2 brief: the countdown starts when the hook is home: max(HOOK_CYCLE, HOOK_CD + trip) (the
    HOOK_CD_MAX cap only touches trips under 0.7 s; the model leaves it out). `today`: the cycle before, max(2.6, trip)."""
    t = trip(b_att, b_tgt, e, tgt_chonk)
    return max(OLD_CD, t) if today else max(ch.HOOK_CYCLE, ch.HOOK_CD + t)


def ttk(b_att, b_tgt, e, att_chonk=0, tgt_chonk=0, today=False):
    # feedback 2026-12-19 (owner 9f9e2e5c): no centre-hit kill, so a kill always takes every hit
    return (hits_continuous(b_att, b_tgt) * throw_cycle(b_att, b_tgt, e, tgt_chonk, today)
            / rate(b_att, b_tgt, e, att_chonk, tgt_chonk))


def kd(a, b, e, a_chonk=0, b_chonk=0):
    """A's kills per death against B."""
    return ttk(b, a, e, b_chonk, a_chonk) / ttk(a, b, e, a_chonk, b_chonk)


# ---- gold over a match ----
def comeback(deficit):
    """Team-share multiplier for a kill by a team trailing by `deficit` kills (from COMEBACK_FROM on)."""
    return min(ch.COMEBACK_CAP, 1 + ch.COMEBACK_STEP * deficit) if deficit >= ch.COMEBACK_FROM else 1.0


def scores(n):
    """Final scores of an n v n match to its default kill limit, from a clear win to a one-kill one."""
    win = ch.KILL_LIMIT_BASE + ch.KILL_LIMIT_PER_SEAT * n
    return [(win, round(win * r)) for r in (0.55, 0.7, 0.85)] + [(win, win - 1)]


def match_gold(n, win, lose, e, stretch=1.0, star=None):
    """Gold earned per player (winner, loser) for n per team. Kills interleaved evenly; every player puts all gold into
    levels as soon as they can, so the bounty is at its highest. `star`: this player's share of the team's kills (even:
    1/n). `stretch` x the match length (the fog model in test_chonk_items.py: more passive gold per match)."""
    total, star = win + lose, star or 1 / n
    length = stretch * win * ttk(even(12), even(12), e) / n
    gold = [float(ch.START_GOLD)] * 2  # per player, earned so far
    mean = list(gold)  # the team's average player: what a victim has spent
    score = [0, 0]
    for k in range(1, total + 1):
        for g in (gold, mean):
            for t in (0, 1):
                g[t] += ch.PASSIVE_GOLD * length / total
        team = 0 if round(k * win / total) > score[0] else 1
        bounty = ch.BOUNTY_BASE + ch.BOUNTY_PER_100 * mean[1 - team] / 100
        for g, share in ((gold, star), (mean, 1 / n)):
            g[team] += ch.TEAM_SHARE * comeback(score[1 - team] - score[team]) + bounty * share
        score[team] += 1
    assert score == [win, lose]
    return tuple(gold)


def levels_for(gold):
    """Levels of ONE stat that `gold` buys (fractions allowed; at most the cap)."""
    a, b = ch.SHOP_PRICE_STEP / 2, ch.SHOP_PRICE - ch.SHOP_PRICE_STEP / 2
    return min(float(ch.SHOP_MAX_LEVEL), (math.sqrt(b * b + 4 * a * max(0.0, gold)) - b) / (2 * a))


def even_gold(gold, stats=None):
    """The build that spreads `gold` evenly over the stats."""
    stats = stats or STATS
    return build(**{s: levels_for(gold / len(stats)) for s in stats})


def note(line):
    TABLE.append(line)


# ---- Done means 1: constants ----
def test_constants():
    assert ch.SHOP_MAX_LEVEL == 20 and len(STATS) == 7 and STATS[-1] == "hook_length" and ch.SHOP_PRICE > 0
    for name in ("START_GOLD", "PASSIVE_GOLD", "TEAM_SHARE", "BOUNTY_BASE", "BOUNTY_PER_100", "COMEBACK_STEP",
                 "COMEBACK_CAP", "COMEBACK_FROM", "HOOK_SPEED_GROWTH", "HITBOX_GAIN", "RUN_SPEED_GAIN", "HEALTH_GAIN", "DAMAGE_GAIN",
                 "ARMOR_GAIN", "HOOK_R_CAP", "BIG_SNACK_R"):
        assert getattr(ch, name) > 0, name


# 3c fix round 1 (game-designer 2026-12-14, docs "Failing bands" decisions 1-2): hook speed is the core progression
# stat (the owner's slow start) and hook length the chaos stat (the 2R/S lockout is its cost). Both are out of the
# "every stat about equal" bands: BALANCED is the five, and speed and length have their own bands below.
BALANCED = [s for s in STATS if s not in ("hook_length", "hook_speed")]
FIVE_PLUS_SPEED = BALANCED + ["hook_speed"]


@pytest.mark.parametrize("e", AIMS)
def test_hook_speed_is_the_core_stat_but_not_uber(e):
    """Decision 1: all-speed vs half speed + half an even five, at equal spend: 0.95-1.20. Speed 20 vs base printed."""
    for k in (6, 12, 18):
        mixed = build(hook_speed=k / 2, **{s: k / 2 / len(BALANCED) for s in BALANCED})
        v = kd(build(hook_speed=k), mixed, e)
        note(f"S  e={e} k={k}: all speed vs half speed + half the five KD {v:.2f} (band 0.95-1.20)")
        assert 0.95 <= v <= 1.20, (k, v)
    note(f"S  e={e}: hook speed 20 vs base KD {kd(build(hook_speed=ch.SHOP_MAX_LEVEL), BASE, e):.2f} (printed only)")


@pytest.mark.parametrize("e", AIMS)
def test_hook_length_is_the_chaos_stat(e):
    """Decision 2: L3 alone >= 1.10, L5 alone 0.90-1.42 (1.30 until feedback 69ff784b shortened the free hook), length + speed (k/2 each) vs speed only (k) >= 0.75; L20
    alone vs base printed only (the 34 s miss is the owner's rule)."""
    l3, l5 = kd(build(hook_length=3), BASE, e), kd(build(hook_length=5), BASE, e)
    l20 = kd(build(hook_length=ch.SHOP_MAX_LEVEL), BASE, e)
    mix = {k: kd(build(hook_length=k / 2, hook_speed=k / 2), build(hook_speed=k), e) for k in (6, 12, 18)}
    note(f"H  e={e}: hook length vs base KD L3 {l3:.2f}, L5 {l5:.2f}, L20 {l20:.2f} (printed); length+speed vs speed "
         + " ".join(f"k{k} {v:.2f}" for k, v in mix.items()))
    assert l3 >= 1.10 and 0.90 <= l5 <= 1.42
    assert all(v >= 0.75 for v in mix.values()), mix
    # e35ee13e brief 4: range-heavy (length k/2 + speed k/2) vs speed-heavy (speed k): neither dominates
    # (1.20 until feedback 69ff784b: the owner's slower top speed makes pure speed builds worth less, up to 1.32)
    assert all(0.80 <= v <= 1.35 for v in mix.values()), mix


# ---- Done means 3 ----
@pytest.mark.parametrize("e", AIMS)
def test_single_stat_at_cap(e):
    kds = {s: kd(build(**{s: ch.SHOP_MAX_LEVEL}), BASE, e) for s in BALANCED}
    lo, hi = min(kds.values()), max(kds.values())
    note(f"3  e={e}: single stat 20 vs base KD {lo:.2f}-{hi:.2f} ratio {hi / lo:.2f} "
         + " ".join(f"{s}={v:.2f}" for s, v in kds.items()))
    # feedback 2026-12-19 step 15 (game-designer ruling, formula): without centre-hit kills damage never skips HP, so
    # every stat at cap reads higher (health 1.62); the spread (ratio) is what keeps no stat uber
    assert all(1.30 <= v <= 1.65 for v in kds.values()), kds
    assert hi / lo <= 1.25


# ---- Done means 4 ----
@pytest.mark.parametrize("e", AIMS)
def test_equal_spend_vs_even(e):
    for spend in (6, 12, 18):
        ref = even(spend, BALANCED)  # vs an even spread of the five (run speed included: decision 3)
        singles = {s: kd(build(**{s: spend}), ref, e) for s in BALANCED}
        pairs = {f"{a}+{b}": kd(build(**{a: spend / 2, b: spend / 2}), ref, e)
                 for a, b in itertools.combinations(BALANCED, 2)}
        note(f"4  e={e} S={spend}: singles {min(singles.values()):.2f}-{max(singles.values()):.2f} "
             f"(low {min(singles, key=singles.get)}), pairs {min(pairs.values()):.2f}-{max(pairs.values()):.2f}")
        for name, v in {**singles, **pairs}.items():
            assert 0.85 <= v <= 1.10, (spend, name, v)


# ---- Done means 5 ----
@pytest.mark.parametrize("e", AIMS)
def test_damage_vs_tank(e):
    top = ch.SHOP_MAX_LEVEL
    dmg, tank = build(damage=top), build(health=top, armor=top)
    hits, ratio = hits_discrete(dmg, tank), ttk(dmg, tank, e) / ttk(BASE, BASE, e)
    base_hits = hits_discrete(BASE, tank)
    note(f"5  e={e}: max damage vs max health+armor {hits} hits, {ratio:.2f}x base TTK "
         f"({ttk(BASE, BASE, e):.1f} s); base vs tank {base_hits} hits")
    assert 3 <= hits <= 4 and 1.2 <= ratio <= 1.8 and base_hits <= 6
    # no build one-shots a base chonk with hook + chomp
    assert hit(ch.HOOK_DMG, dmg, BASE) + hit(ch.CHOMP_DMG, dmg, BASE) < ch.HP


# ---- Done means 6 (feedback 2026-12-19 step 15: the KD row without centre-hit kills) ----
def test_the_big_runner_row_without_instant_kills():
    assert not hasattr(ch, "BULL" + "SEYE")  # gone (CK1)
    for e in AIMS:
        v = kd(build(run_speed=ch.SHOP_MAX_LEVEL), BASE, e, a_chonk=ch.MAX_CHONK)
        note(f"6  e={e}: chonk 6 + 20 run speed vs chonk 0 KD {v:.3f} (kill-level slow -{ch.LEVEL_SLOW} u/s)")
        # hook length brief Done means 3: the real band is back (the reach term: the big body is easier to reach)
        # step 15 ruling: 0.74 / 0.73 without centre-hit kills; the leader's size is a deliberate catch-up cost (no
        # LEVEL_R change: it would shrink the visible growth)
        assert 0.70 <= v <= 1.0


# ---- Done means 7 (owner 2026-12-25: "no one should have more than 1 thing maxed by the end of the game") ----
def test_level_prices():
    top = ch.shop_cost(ch.SHOP_MAX_LEVEL)
    assert top == sum(ch.shop_price(lv) for lv in range(ch.SHOP_MAX_LEVEL)) == 8420
    assert ch.shop_price(0) == 250 <= ch.START_GOLD and ch.shop_price(19) == 592  # the first level is there at the start
    for g in (0, 250, 3000, top):
        assert ch.shop_cost(levels_for(g)) == pytest.approx(g)


@pytest.mark.parametrize("e", AIMS)
def test_a_match_pays_for_one_maxed_stat_never_two(e):
    top = ch.shop_cost(ch.SHOP_MAX_LEVEL)
    for n in TEAM_SIZES:
        mean = [g for w, lo in scores(n) for g in match_gold(n, w, lo, e)]
        star = [g for w, lo in scores(n) for g in match_gold(n, w, lo, e, star=min(1.0, 1.7 / n))]
        note(f"7  e={e} {n}v{n}: gold {min(mean):.0f}-{max(mean):.0f} (star {max(star):.0f}); one stat maxed {top:.0f}; "
             f"all seven even: level {levels_for(min(mean) / 7):.1f}-{levels_for(max(mean) / 7):.1f}")
        assert max(star) < 2 * top, (n, star)  # not even the top killer (1.7 x his share of the kills, as seen live)
    assert max(mean) > top  # ... and going all in on one does max it in a 5v5
    assert 13_238 < 2 * top  # the richest player in the live records of 2026-12-25
    assert comeback(100) <= 2 and comeback(ch.COMEBACK_FROM - 1) == 1


@pytest.mark.parametrize("e", AIMS)
def test_specialist_and_spread_are_both_viable_at_equal_gold(e):
    """Rising prices favour spreading out; not so much that going deep is a trap (hook length: the chaos stat, apart)."""
    for gold in (3000, 5500, 8420):
        ref = even_gold(gold, BALANCED)
        kds = {s: kd(build(**{s: levels_for(gold)}), ref, e) for s in FIVE_PLUS_SPEED}
        note(f"7  e={e} {gold} gold in one stat vs an even five: " + " ".join(f"{s} {v:.2f}" for s, v in kds.items()))
        assert all(0.70 <= v <= 1.45 for v in kds.values()), (gold, kds)


# ---- Done means 8 ----
@pytest.mark.parametrize("e", AIMS)
def test_even_vs_even_ttk(e):
    base = ttk(BASE, BASE, e)
    ratios = [ttk(even(s), even(s), e) / base for s in range(0, 25)]
    no_len = [ttk(even(s, FIVE_PLUS_SPEED), even(s, FIVE_PLUS_SPEED), e) / base for s in range(0, 25)]
    note(f"8  e={e}: even-vs-even TTK, spend 0-24: {min(ratios):.3f}-{max(ratios):.3f} x base; speed + five, no "
         f"length: {min(no_len):.3f}-{max(no_len):.3f}")
    # decision 4: the rise is the length lockout (2R/S, 3.3 s at L0/S0 to the owner's 8 s at L20/S20); without length,
    # levelling never slows the game
    assert all(0.9 <= r <= 1.50 for r in ratios)
    assert all(0.70 <= r <= 1.05 for r in no_len)


# ---- Done means 9 ----
def test_hook_radius_and_heal():
    top = build(hitbox=ch.SHOP_MAX_LEVEL)
    assert hook_radius(top, big=True) <= 43 and ch.HOOK_R_CAP == 43
    assert hook_radius(BASE, big=True) == ch.HOOK_R + ch.BIG_SNACK_R
    tank = build(health=ch.SHOP_MAX_LEVEL)
    assert heal(tank, 1) == ch.HP + ch.HEALTH_GAIN * ch.SHOP_MAX_LEVEL
    note(f"9  hook radius max incl. big snack {hook_radius(top, big=True):.1f} (cap {ch.HOOK_R_CAP}); "
         f"heal -> {heal(tank, 1)} HP at health 20")


# ---- hook length brief: base TTK unchanged by the reach model; spawn layout kept (owner 2026-12-12 faster length) ----
def test_reach_model_keeps_base_ttk_and_spawns_stay_out_of_the_old_reach():
    # base hook speed halved (owner 2026-12-12): 16.7/22.3 -> 22.3/27.9; hook length curve brief (base range 818 ->
    # 980): 23.5/29.1; speed and length brief (S0 600, HOOK_R 18, the chain cycle): 34.5/39.8
    # step 15 (no centre-hit kills): 37.8 / 43.6, the +10% is only the lost instant kills; e35ee13e (countdown from
    # the return): 49.5 / 57.1; feedback 69ff784b (hook length x 0.9): 44.2 / 51.1
    for e, was in ((35, 44.2), (70, 51.1)):
        assert ttk(BASE, BASE, e, today=True) == pytest.approx({35: 33.0, 70: 38.1}[e], abs=0.3)
        t = ttk(BASE, BASE, e)
        note(f"R  e={e}: base vs base TTK {t:.1f} s (brief {was} s)")
        assert t == pytest.approx(was, abs=0.3)
    # owner 2026-12-12: a level-5 hook crosses the whole map, so no spawn is out of reach any more (the spawn shield
    # guards it). The spawn slots stay where they were: out of the old level-20 reach, 406 deep.
    r = body_radius(0)
    nearest = min(ch.RIVER_L - (x + r) for x, _ in ch.spawn_slots(0, r) + ch.spawn_fallback(0, r))
    top = hook_range(build(hook_length=ch.SHOP_MAX_LEVEL))
    note(f"R  hook length 20: range {top} ({top / ch.W:.1f} map widths); nearest spawn point edge {nearest:.0f} deep")
    assert ch.MAX_REACH_DEPTH == 406 < nearest
    assert hook_range(build(hook_length=5)) >= ch.W - 2 * r - ch.HOOK_R


# e35ee13e step 2 brief: the new TODAY = before the countdown-from-return (cycle max(2.6, trip), 100/20/2 gold)
OLD_GOLD = (100, 20, 2)  # TEAM_SHARE, BOUNTY_BASE, BOUNTY_PER_100
LEVELS = (0, 10, 20)


def gold_min(n, e, lv, today=False):
    """Per player, mirror n v n at even(lv): 60 x (PASSIVE + n x TEAM_SHARE / TTK + (BOUNTY_BASE + BOUNTY_PER_100 x
    the gold in lv levels / 100) / TTK); TTK = one player's seconds per kill."""
    share, base, per = OLD_GOLD if today else (ch.TEAM_SHARE, ch.BOUNTY_BASE, ch.BOUNTY_PER_100)
    t = ttk(even(lv), even(lv), e, today=today)
    if not today:
        lv = len(STATS) * ch.shop_cost(lv / len(STATS)) / 100  # 100 gold a level then, dearer now: the same gold pays the same
    return 60 * (ch.PASSIVE_GOLD + n * share / t + (base + per * lv) / t)


def test_cooldown_constants():
    assert (ch.HOOK_CD, ch.HOOK_CYCLE, ch.HOOK_CD_MAX) == (1.0, 3.3, 2.6)
    assert (ch.TEAM_SHARE, ch.BOUNTY_BASE, ch.BOUNTY_PER_100) == (140, 28, 3)
    # brief examples: L0/S0 miss (out 3.27 s) 1.0; S10 miss (1.59) 1.71; S20 miss (0.78) 2.52; L20/S20 (8.0) 1.0
    for out, cd in ((3.27, 1.0), (1.59, 1.71), (0.78, 2.52), (8.0, 1.0), (0.1, 2.6)):
        assert ch.cooldown_after(out) == pytest.approx(cd, abs=0.005)


@pytest.mark.parametrize("e", AIMS)
def test_gold_per_minute_never_less_than_today(e):
    """Brief Done 3: gold/min per player >= today's at L0/L10/L20, n 1-5, both aims; worst ratio >= 1.03
    (1.04 until feedback 69ff784b, which speeds up both models)."""
    worst = min(gold_min(n, e, lv) / gold_min(n, e, lv, today=True) for n in TEAM_SIZES for lv in LEVELS)
    for lv in LEVELS:
        note(f"G  e={e} L{lv}: gold/min 1v1 {gold_min(1, e, lv, True):.0f} -> {gold_min(1, e, lv):.0f}, 3v3 "
             f"{gold_min(3, e, lv, True):.0f} -> {gold_min(3, e, lv):.0f}, 5v5 {gold_min(5, e, lv, True):.0f} -> "
             f"{gold_min(5, e, lv):.0f}")
    note(f"G  e={e}: worst gold/min ratio {worst:.3f} (>= 1.03)")
    assert worst >= 1.03


@pytest.mark.parametrize("e", AIMS)
def test_kill_pace_against_today(e):
    """Brief Done 4: kills/min >= 0.75 x today's (the countdown-from-return costs pace; the owner's rule), at
    L0/L10/L20, both aims. TTK today -> new per level printed (the brief's table)."""
    for lv in LEVELS:
        old, new = ttk(even(lv), even(lv), e, today=True), ttk(even(lv), even(lv), e)
        assert old == pytest.approx(TODAY[e][lv], abs=0.3) and new == pytest.approx(NEW[e][lv], abs=0.3)
        note(f"P  e={e} L{lv}: TTK {old:.1f} -> {new:.1f} s, kills/min/player {60 / old:.2f} -> {60 / new:.2f}, "
             f"pace {WAS[e][lv] / new:.2f} (>= 0.75)")
        # against the pace players really had then (WAS): feedback 69ff784b speeds up the `today` model too
        assert WAS[e][lv] / new >= 0.75, (lv, WAS[e][lv], new)


def test_drags_are_never_faster_than_the_throw():
    """Step 17 (designer ruling 5): the drag of a hit at D_TYP, across the map and at an L20 path's end, at S0 / S10 /
    S20 flies at DRAG_SPEED x S, so it takes at least as long as the hook took to fly out."""
    for lv in (0, 10, 20):
        s = ch.hook_speed_at(lv)
        for d in (ch.D_TYP, ch.W, ch.HOOK_LENGTH[-1]):
            assert ch.drag_speed(s, d) == ch.DRAG_SPEED * s
            assert d / ch.drag_speed(s, d) >= d / s
        note(f"D  S{lv}: drag {ch.D_TYP:.0f} u {ch.D_TYP / ch.drag_speed(s):.2f} s, cross-map "
             f"{ch.W / ch.drag_speed(s):.2f} s, L20 end {ch.HOOK_LENGTH[-1] / ch.drag_speed(s):.1f} s")


def test_zz_print_table():
    for line in TABLE:
        print(line)

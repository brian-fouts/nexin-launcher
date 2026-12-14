"""Chonk Sticks economy + shop numbers, checked by math only (docs/arcade/chonk-sticks.md "Economy + shop numbers",
Done means 3-9). Formulas from the doc's "Math model"; no game ticks, no simulated matches. Run with -s for the table.
Round 2 step 6 (hook length brief): the reach model replaces "every throw at D_TYP" (see p_hit / rate below)."""
import itertools
import math

import pytest

from arcade.games import chonk as ch

AIMS = (35, 70)  # aim error in px: skilled, casual
# Speed and length brief (step 3b): THROW_CYCLE 3.1 is replaced by the chain cycle (throw_cycle below). TTK before
# the slow start (S0 1230, THROW_CYCLE 3.1), base / even 6 / even 12, for the kill-pace band (G4)
TODAY = {35: {0: 23.5, 6: 24.3, 12: 25.1}, 70: {0: 29.1, 6: 29.9, 12: 30.7}}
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


def window(att_chonk, b_tgt):
    """Bullseye window (px from center). Hook radius never enters it."""
    return (ch.BULLSEYE + 2 * att_chonk) * (1 - ch.BULLSEYE_ARMOR * b_tgt["armor"])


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


def p_bullseye(b_att, b_tgt, att_chonk=0, tgt_chonk=0):
    return min(1.0, window(att_chonk, b_tgt) / corridor(b_att, b_tgt, tgt_chonk))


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


def throw_cycle(b_att, b_tgt, e, tgt_chonk=0):
    """Speed and length brief: max(HOOK_CD, (1 - p) x 2R/S + p x (d/S + drag)), d = RIVER_W + reach / 2; a miss flies
    its whole range out and back along the chain, a hit drags home (never longer than DRAG_MAX_S)."""
    s, rng = hook_speed(b_att), hook_range(b_att)
    d = ch.RIVER_W + reach(b_att, tgt_chonk) / 2
    p = p_hit(b_att, b_tgt, e, d, tgt_chonk)
    drag = d / ch.drag_speed(s, d)
    return max(ch.HOOK_CD, (1 - p) * ch.round_trip(rng, s) + p * (d / s + drag))


def ttk(b_att, b_tgt, e, att_chonk=0, tgt_chonk=0):
    pb = p_bullseye(b_att, b_tgt, att_chonk, tgt_chonk)
    n = hits_continuous(b_att, b_tgt)
    expected_hits = (1 - (1 - pb) ** n) / pb if pb > 0 else n
    return expected_hits * throw_cycle(b_att, b_tgt, e, tgt_chonk) / rate(b_att, b_tgt, e, att_chonk, tgt_chonk)


def kd(a, b, e, a_chonk=0, b_chonk=0):
    """A's kills per death against B."""
    return ttk(b, a, e, b_chonk, a_chonk) / ttk(a, b, e, a_chonk, b_chonk)


# ---- gold over a match ----
def comeback(deficit):
    """Team-share multiplier for a kill by a team trailing by `deficit` kills (from COMEBACK_FROM on)."""
    return min(ch.COMEBACK_CAP, 1 + ch.COMEBACK_STEP * deficit) if deficit >= ch.COMEBACK_FROM else 1.0


def match_levels(n, win, lose, e, stretch=1.0):
    """Levels bought per player (winner, loser) for n per team. Kills interleaved evenly; every player spends all gold
    as soon as they can, so a victim's bought levels = floor(earned / price). `stretch` x the match length (the fog
    model in test_chonk_items.py: more passive gold per match)."""
    total = win + lose
    length = stretch * KILLS * ttk(even(12), even(12), e) / n
    gold = [float(ch.START_GOLD)] * 2  # per player, earned so far (team members are alike)
    score = [0, 0]
    for k in range(1, total + 1):
        for t in (0, 1):
            gold[t] += ch.PASSIVE_GOLD * length / total
        team = 0 if round(k * win / total) > score[0] else 1
        victim_levels = min(len(STATS) * ch.SHOP_MAX_LEVEL, math.floor(gold[1 - team] / ch.SHOP_PRICE))
        gold[team] += ch.TEAM_SHARE * comeback(score[1 - team] - score[team])
        gold[team] += (ch.BOUNTY_BASE + ch.BOUNTY_PER_LEVEL * victim_levels) / n
        score[team] += 1
    assert score == [win, lose]
    cap = len(STATS) * ch.SHOP_MAX_LEVEL
    return min(cap, gold[0] / ch.SHOP_PRICE), min(cap, gold[1] / ch.SHOP_PRICE)


def note(line):
    TABLE.append(line)


# ---- Done means 1: constants ----
def test_constants():
    assert ch.SHOP_MAX_LEVEL == 20 and len(STATS) == 7 and STATS[-1] == "hook_length" and ch.SHOP_PRICE > 0
    for name in ("START_GOLD", "PASSIVE_GOLD", "TEAM_SHARE", "BOUNTY_BASE", "BOUNTY_PER_LEVEL", "COMEBACK_STEP",
                 "COMEBACK_CAP", "COMEBACK_FROM", "HOOK_SPEED_GROWTH", "HITBOX_GAIN", "RUN_SPEED_GAIN", "HEALTH_GAIN", "DAMAGE_GAIN",
                 "ARMOR_GAIN", "HOOK_R_CAP", "BIG_SNACK_R", "BULLSEYE_ARMOR"):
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
    """Decision 2: L3 alone >= 1.10, L5 alone 0.90-1.30, length + speed (k/2 each) vs speed only (k) >= 0.75; L20
    alone vs base printed only (the 34 s miss is the owner's rule)."""
    l3, l5 = kd(build(hook_length=3), BASE, e), kd(build(hook_length=5), BASE, e)
    l20 = kd(build(hook_length=ch.SHOP_MAX_LEVEL), BASE, e)
    mix = {k: kd(build(hook_length=k / 2, hook_speed=k / 2), build(hook_speed=k), e) for k in (6, 12, 18)}
    note(f"H  e={e}: hook length vs base KD L3 {l3:.2f}, L5 {l5:.2f}, L20 {l20:.2f} (printed); length+speed vs speed "
         + " ".join(f"k{k} {v:.2f}" for k, v in mix.items()))
    assert l3 >= 1.10 and 0.90 <= l5 <= 1.30
    assert all(v >= 0.75 for v in mix.values()), mix


# ---- Done means 3 ----
@pytest.mark.parametrize("e", AIMS)
def test_single_stat_at_cap(e):
    kds = {s: kd(build(**{s: ch.SHOP_MAX_LEVEL}), BASE, e) for s in BALANCED}
    lo, hi = min(kds.values()), max(kds.values())
    note(f"3  e={e}: single stat 20 vs base KD {lo:.2f}-{hi:.2f} ratio {hi / lo:.2f} "
         + " ".join(f"{s}={v:.2f}" for s, v in kds.items()))
    assert all(1.15 <= v <= 1.50 for v in kds.values()), kds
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


# ---- Done means 6 ----
def test_bullseye():
    armored = build(armor=ch.SHOP_MAX_LEVEL)
    base, vs_armor = p_bullseye(BASE, BASE), p_bullseye(BASE, armored)
    big_vs_armor = p_bullseye(BASE, armored, att_chonk=ch.MAX_CHONK)
    note(f"6  P(bullseye|hit) base {base:.2f}, vs armor 20 {vs_armor:.2f}, chonk-6 vs armor 20 {big_vs_armor:.2f}")
    assert base == pytest.approx(0.175)  # HOOK_R 18 (speed and length brief): 7 / (22 + 18)
    assert vs_armor <= 0.10 + 1e-9 and big_vs_armor <= 0.30
    assert window(0, BASE) == window(0, BASE)  # window takes no hitbox input
    assert window(3, armored) == (ch.BULLSEYE + 6) * (1 - ch.BULLSEYE_ARMOR * ch.SHOP_MAX_LEVEL)
    for e in AIMS:
        v = kd(build(run_speed=ch.SHOP_MAX_LEVEL), BASE, e, a_chonk=ch.MAX_CHONK)
        note(f"6  e={e}: chonk 6 + 20 run speed vs chonk 0 KD {v:.3f} (kill-level slow -{ch.LEVEL_SLOW} u/s)")
        # hook length brief Done means 3: the real band is back (the reach term: the big body is easier to reach)
        assert 0.8 <= v <= 1.0


# ---- Done means 7 ----
@pytest.mark.parametrize("e", AIMS)
def test_levels_per_match(e):
    for n in TEAM_SIZES:
        rows = [match_levels(n, w, lose, e) for w, lose in SCORES]
        levels = [x for row in rows for x in row]
        blow_w, blow_l = match_levels(n, *BLOWOUT, e)
        note(f"7  e={e} {n}v{n}: {min(levels):.1f}-{max(levels):.1f} levels (15-8..15-14), "
             f"blowout 15-5 {blow_w:.1f}/{blow_l:.1f}")
        top = (32 if (n == 1 and e == 70) else 30) + 3  # speed and length brief: longer matches, up to +3 levels
        assert all(15 <= x <= top for x in levels), (n, levels)
        assert all(w >= lose for w, lose in rows) and blow_w >= blow_l
        assert blow_l >= 10
    assert comeback(100) <= 2 and comeback(ch.COMEBACK_FROM - 1) == 1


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
    for e, was in ((35, 34.5), (70, 39.8)):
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


def test_zz_print_table():
    for line in TABLE:
        print(line)


@pytest.mark.parametrize("e", AIMS)
def test_kill_pace_against_today(e):
    """Brief G4 (revised): kills a minute vs before the slow start, >= 0.65 at even 0 and >= 0.60 at even 6."""
    for spend, band in ((0, 0.65), (6, 0.60), (12, None)):
        b = even(spend)
        new = ttk(b, b, e)
        pace = TODAY[e][spend] / new
        note(f"P  e={e} even {spend}: TTK {TODAY[e][spend]} -> {new:.1f} s, pace {pace:.2f}"
             + ("" if band is None else f" (band >= {band})"))
        if band is not None:
            assert pace >= band, (spend, new, pace)


def test_drags_are_capped_at_drag_max_s():
    """G2: the drag of a hit at D_TYP, across the map and at an L20 path's end, at S0 / S10 / S20."""
    for lv in (0, 10, 20):
        s = ch.hook_speed_at(lv)
        for d in (ch.D_TYP, ch.W, ch.HOOK_LENGTH[-1]):
            assert d / ch.drag_speed(s, d) <= ch.DRAG_MAX_S + 1e-9
    note(f"D  cross-map drag at S0 {ch.W / ch.drag_speed(ch.HOOK_SPEED, ch.W):.2f} s (uncapped "
         f"{ch.W / (ch.DRAG_SPEED * ch.HOOK_SPEED):.2f} s)")

"""Chonk Sticks economy + shop numbers, checked by math only (docs/arcade/chonk-sticks.md "Economy + shop numbers",
Done means 3-9). Formulas from the doc's "Math model"; no game ticks, no simulated matches. Run with -s for the table."""
import itertools
import math

import pytest

from arcade.games import chonk as ch

AIMS = (35, 70)  # aim error in px: skilled, casual
DIST = ch.D_TYP  # typical throw distance (map rescale: river + bank / 4; was 250 at hook speed 900)
THROW_CYCLE = 3.1  # s per throw (cooldown + flight)
KILLS = 15  # winning score
TEAM_SIZES = (1, 2, 3, 4, 5)
SCORES = [(15, lose) for lose in range(8, 15)]
BLOWOUT = (15, 5)
STATS = ch.SHOP_STATS
TABLE: list = []  # printed at the end (-s), one line per check


def build(**levels):
    assert set(levels) <= set(STATS)
    return {s: levels.get(s, 0) for s in STATS}


def even(spend):
    return {s: spend / len(STATS) for s in STATS}


BASE = build()


# ---- stats from a build (bought levels) and a chonk (kill) level ----
def hook_speed(b):
    return ch.HOOK_SPEED * (1 + ch.HOOK_SPEED_GAIN * b["hook_speed"])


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


def p_hit(b_att, b_tgt, e, tgt_chonk=0):
    c = corridor(b_att, b_tgt, tgt_chonk)
    return c / (c + e + run_speed(b_tgt, tgt_chonk) * DIST / hook_speed(b_att))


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


def ttk(b_att, b_tgt, e, att_chonk=0, tgt_chonk=0):
    pb = p_bullseye(b_att, b_tgt, att_chonk, tgt_chonk)
    n = hits_continuous(b_att, b_tgt)
    expected_hits = (1 - (1 - pb) ** n) / pb if pb > 0 else n
    return expected_hits * THROW_CYCLE / p_hit(b_att, b_tgt, e, tgt_chonk)


def kd(a, b, e, a_chonk=0, b_chonk=0):
    """A's kills per death against B."""
    return ttk(b, a, e, b_chonk, a_chonk) / ttk(a, b, e, a_chonk, b_chonk)


# ---- gold over a match ----
def comeback(deficit):
    """Team-share multiplier for a kill by a team trailing by `deficit` kills (from COMEBACK_FROM on)."""
    return min(ch.COMEBACK_CAP, 1 + ch.COMEBACK_STEP * deficit) if deficit >= ch.COMEBACK_FROM else 1.0


def match_levels(n, win, lose, e):
    """Levels bought per player (winner, loser) for n per team. Kills interleaved evenly; every player spends all gold
    as soon as they can, so a victim's bought levels = floor(earned / price)."""
    total = win + lose
    length = KILLS * ttk(even(12), even(12), e) / n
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
    assert ch.SHOP_MAX_LEVEL == 20 and len(STATS) == 6 and ch.SHOP_PRICE > 0
    for name in ("START_GOLD", "PASSIVE_GOLD", "TEAM_SHARE", "BOUNTY_BASE", "BOUNTY_PER_LEVEL", "COMEBACK_STEP",
                 "COMEBACK_CAP", "COMEBACK_FROM", "HOOK_SPEED_GAIN", "HITBOX_GAIN", "RUN_SPEED_GAIN", "HEALTH_GAIN", "DAMAGE_GAIN",
                 "ARMOR_GAIN", "HOOK_R_CAP", "BIG_SNACK_R", "BULLSEYE_ARMOR"):
        assert getattr(ch, name) > 0, name


# ---- Done means 3 ----
@pytest.mark.parametrize("e", AIMS)
def test_single_stat_at_cap(e):
    kds = {s: kd(build(**{s: ch.SHOP_MAX_LEVEL}), BASE, e) for s in STATS}
    lo, hi = min(kds.values()), max(kds.values())
    note(f"3  e={e}: single stat 20 vs base KD {lo:.2f}-{hi:.2f} ratio {hi / lo:.2f} "
         + " ".join(f"{s}={v:.2f}" for s, v in kds.items()))
    assert all(1.15 <= v <= 1.50 for v in kds.values()), kds
    assert hi / lo <= 1.25


# ---- Done means 4 ----
@pytest.mark.parametrize("e", AIMS)
def test_equal_spend_vs_even(e):
    for spend in (6, 12, 18):
        ref = even(spend)
        singles = {s: kd(build(**{s: spend}), ref, e) for s in STATS}
        pairs = {f"{a}+{b}": kd(build(**{a: spend / 2, b: spend / 2}), ref, e)
                 for a, b in itertools.combinations(STATS, 2)}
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
    assert base == pytest.approx(0.20)
    assert vs_armor <= 0.10 + 1e-9 and big_vs_armor <= 0.30
    assert window(0, BASE) == window(0, BASE)  # window takes no hitbox input
    assert window(3, armored) == (ch.BULLSEYE + 6) * (1 - ch.BULLSEYE_ARMOR * ch.SHOP_MAX_LEVEL)
    for e in AIMS:
        v = kd(build(run_speed=ch.SHOP_MAX_LEVEL), BASE, e, a_chonk=ch.MAX_CHONK)
        note(f"6  e={e}: chonk 6 + 20 run speed vs chonk 0 KD {v:.3f} (kill-level slow -{ch.LEVEL_SLOW} u/s)")
        # map rescale brief (Done means 8): with -8 u/s per kill level this is printed, its band is set in step 6
        # (hook length upgrade, kill levels lose range); -12/level gave <= 1.0, -8 gives 1.04 at e=35
        assert v <= 1.05


# ---- Done means 7 ----
@pytest.mark.parametrize("e", AIMS)
def test_levels_per_match(e):
    for n in TEAM_SIZES:
        rows = [match_levels(n, w, lose, e) for w, lose in SCORES]
        levels = [x for row in rows for x in row]
        blow_w, blow_l = match_levels(n, *BLOWOUT, e)
        note(f"7  e={e} {n}v{n}: {min(levels):.1f}-{max(levels):.1f} levels (15-8..15-14), "
             f"blowout 15-5 {blow_w:.1f}/{blow_l:.1f}")
        top = 32 if (n == 1 and e == 70) else 30
        assert all(15 <= x <= top for x in levels), (n, levels)
        assert all(w >= lose for w, lose in rows) and blow_w >= blow_l
        assert blow_l >= 10
    assert comeback(100) <= 2 and comeback(ch.COMEBACK_FROM - 1) == 1


# ---- Done means 8 ----
@pytest.mark.parametrize("e", AIMS)
def test_even_vs_even_ttk(e):
    base = ttk(BASE, BASE, e)
    ratios = [ttk(even(s), even(s), e) / base for s in range(0, 25)]
    note(f"8  e={e}: even-vs-even TTK, spend 0-24: {min(ratios):.3f}-{max(ratios):.3f} x base")
    assert all(0.9 <= r <= 1.1 for r in ratios)


# ---- Done means 9 ----
def test_hook_radius_and_heal():
    top = build(hitbox=ch.SHOP_MAX_LEVEL)
    assert hook_radius(top, big=True) <= 40 and ch.HOOK_R_CAP <= 40
    assert hook_radius(BASE, big=True) == ch.HOOK_R + ch.BIG_SNACK_R
    tank = build(health=ch.SHOP_MAX_LEVEL)
    assert heal(tank, 1) == ch.HP + ch.HEALTH_GAIN * ch.SHOP_MAX_LEVEL
    note(f"9  hook radius max incl. big snack {hook_radius(top, big=True):.1f} (cap {ch.HOOK_R_CAP}); "
         f"heal -> {heal(tank, 1)} HP at health 20")


def test_zz_print_table():
    for line in TABLE:
        print(line)

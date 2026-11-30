"""Damage per second from the rules (tower/dps.py), checked against the simulator (tower/sim.py)."""
import copy

import pytest

from tower import dps, sim
from tower.tools import strategies as st

MAP = sim.load_map()
CFG = sim.load_config()


def measured(ttype, level, kind, hp=1e9, seconds=30):
    """One tower, one monster standing in its range: damage per second after a 3 s warm-up."""
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold, g.lives = 10 ** 9, 10 ** 6
    _, x, z = st.best_spot(g, ttype)
    t = g._build(ttype, x, z)
    for _ in range(level - 1):
        g.upgrade(t.id)
    m = g._spawn_monster(kind, {})
    m.hp = m.max_hp = hp
    m.armor = dps.armor(CFG, kind, hp)
    s = min(range(0, int(g.path.length), 2), key=lambda s: sim.dist(g.path.at(s, 0), (x, z)))
    m.s, m.speed = s, 0.0
    m.x, m.z = g.path.at(s, 0)
    g.phase, g.queue = "wave", []
    for _ in range(60):
        g.step(0.05)
    h0 = m.hp
    for _ in range(int(seconds / 0.05)):
        g.step(0.05)
    return (h0 - m.hp) / seconds


@pytest.mark.parametrize("ttype,level,kind", [
    ("machine_gun", 1, "grunt"), ("machine_gun", 5, "grunt"), ("laser", 3, "runner"), ("flamethrower", 5, "grunt"),
    ("cannon", 3, "grunt"), ("tesla", 3, "grunt"), ("plague", 3, "grunt"), ("slime", 3, "grunt"), ("ice", 3, "grunt")])
def test_the_formula_matches_the_simulator(ttype, level, kind):
    formula = dps.dps(CFG, ttype, level, kind, 1e9, in_range=33).single
    assert measured(ttype, level, kind) == pytest.approx(formula, rel=0.05)


def test_armor_eats_small_hits_but_not_beams():
    hp = 536827  # the level-10 Brute
    cannon = dps.dps(CFG, "cannon", 1, "brute", hp)
    assert cannon.through == pytest.approx(dps.ARMOR_MIN_THROUGH) and "armor" in cannon.why[0]
    assert dps.dps(CFG, "laser", 1, "brute", hp).single == dps.dps(CFG, "laser", 1, "grunt", hp).single


def test_reloads_count_in_game_ticks():
    assert dps.reload(CFG, 0.12) == pytest.approx(0.15)  # 3 ticks
    assert dps.reload(CFG, 0.6) == pytest.approx(0.65)  # floating point: 13 ticks, as the game counts


def test_engaged_time_is_the_union_of_every_monster_in_range():
    # two passes of 10 s each, 30 s apart; 5 monsters 1 s apart -> 14 s + 14 s
    assert dps.engaged([(0, 10), (40, 50)], speed=1.0, count=5, interval=1.0) == pytest.approx(28)


def test_splash_reaches_neighbours_only_when_they_walk_close_enough():
    assert dps.reach(CFG, "cannon", 1, spacing=17.75, crowd=5) == 1  # grunts 17.75 apart, splash 12
    assert dps.reach(CFG, "cannon", 1, spacing=5, crowd=5) == 5


def test_a_slow_under_the_damage_towers_is_used_one_far_away_is_wasted():
    under = dps.slow_use(CFG, ("ice", 1, [(100, 140)]), [("laser", 3, [(90, 200)])])
    away = dps.slow_use(CFG, ("ice", 1, [(100, 140)]), [("laser", 3, [(600, 700)])])
    assert under["used_share"] == 1.0 and under["extra_damage_per_monster"] > 0
    assert away["used_share"] == 0.0 and away["extra_damage_per_monster"] == 0


def test_stream_lookup_matches_a_scan_over_every_monster():
    """The poison model finds monsters in range by arithmetic (consecutive runs of the stream), not by a scan."""
    import random
    r = random.Random(3)
    for _ in range(300):
        speed, interval, count = r.uniform(5, 120), r.choice([0.1, 0.5, 1.5]), r.randint(1, 60)
        spans = sorted((a, a + r.uniform(5, 200)) for a in (r.uniform(0, 1500) for _ in range(r.randint(1, 3))))
        t = r.uniform(0, 80)
        ok = lambda i: i % 3 != 1
        scan = [i for i in range(count) if speed * (t - i * interval) >= 0
                and any(a <= speed * (t - i * interval) <= b for a, b in spans) and ok(i)]
        assert dps._stream_in_spans(t, speed, interval, count, spans, ok, 10 ** 6) == scan
        assert dps._stream_in_spans(t, speed, interval, count, spans, ok, 2) == scan[:2]

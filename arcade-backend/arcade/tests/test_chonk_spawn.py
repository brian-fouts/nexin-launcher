"""Chonk Sticks spawn slots at your own stall (owner feedback 2026-12-11 step 2, tech C7)."""
import random

import pytest

from arcade.games import chonk as ch

RADII = [ch.BASE_R + 3 * lv for lv in range(6)]  # 22..37: chonk 0-5


def gap(team, x, y):
    return ch.stall_gap(x, y, ch.SHOPS[team])


def in_reach(team, x, y, r):
    return gap(team, x, y) <= r + ch.SHOP_REACH


def fits(team, x, y, r):
    lo, hi = (r, ch.RIVER_L - r) if team == 0 else (ch.RIVER_R + r, ch.W - r)
    return (lo - 1e-6 <= x <= hi + 1e-6 and r <= y <= ch.H - r
            and all(ch.stall_gap(x, y, rc) >= r for rc in ch.ROCKS + ch.SHOPS))


def u_of(team, x):
    return x if team == 0 else ch.W - x


def spawn_n(team, r, n):
    """n chonks of radius r on one bank, spawned one after another through the real _spawn."""
    g = ch.Game({}, random.Random(1))
    out = []
    for i in range(n):
        c = ch.Chonk(f"p{i}", f"P{i}", team, i)
        c.level = (r - ch.BASE_R) // 3
        g.chonks[c.pid] = c
        g._spawn(c)
        out.append(c)
    return out


@pytest.mark.parametrize("team", [0, 1])
@pytest.mark.parametrize("r", RADII)
def test_slots_are_in_reach_first_then_along_the_back_edge(team, r):
    slots = ch.spawn_slots(team, r)
    assert len(slots) >= 5  # a full team always has a slot each
    reach = [in_reach(team, x, y, r) for x, y in slots]
    k = reach.index(False)
    assert k >= 2 and not any(reach[k:])  # every in-reach slot comes first ...
    assert all(u_of(team, x) <= ch.SHOP_W + 2 * r for x, y in slots[k:])  # ... then the back edge (G1)
    assert gap(team, *slots[0]) <= r + 1.5  # the first spawner touches the stall
    gaps = [gap(team, x, y) for x, y in slots[:k]]
    assert gaps == sorted(gaps)  # nearest first
    for i, (x, y) in enumerate(slots):
        assert fits(team, x, y, r)
        assert all(ch.dist(x, y, *q) >= 2 * r + 2 for q in slots[i + 1:])  # never stacked


@pytest.mark.parametrize("r", RADII[:3])
def test_small_chonks_fit_four_or_more_in_reach(r):
    assert sum(in_reach(0, x, y, r) for x, y in ch.spawn_slots(0, r)) >= 4


@pytest.mark.parametrize("team", [0, 1])
@pytest.mark.parametrize("r", RADII)
@pytest.mark.parametrize("n", [1, 2, 3, 4, 5])
def test_a_team_spawning_together_never_overlaps(team, r, n):
    cs = spawn_n(team, r, n)
    reach = sum(in_reach(team, x, y, r) for x, y in ch.spawn_slots(team, r))
    for i, c in enumerate(cs):
        assert c.alive and fits(team, c.x, c.y, r)
        if i < reach:
            assert in_reach(team, c.x, c.y, r)
        # C7: with 4 others at the stall, the 5th is at most r + SHOP_REACH + 2r + 8 from it
        assert gap(team, c.x, c.y) <= r + ch.SHOP_REACH + 2 * r + 8
        for o in cs[i + 1:]:
            assert ch.dist(c.x, c.y, o.x, o.y) >= 2 * r + 2


def test_respawn_lands_at_the_stall_and_can_shop():
    g = ch.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    for c in g.chonks.values():
        assert g.near_shop(c) and gap(c.team, c.x, c.y) <= c.r + 1.5
        c.alive, c.respawn = False, 0.01
        c.x, c.y = ch.MID, 100  # died anywhere
    g.step(1 / 30)
    for c in g.chonks.values():
        assert c.alive and g.near_shop(c) and g.view(c.pid)["me"]["shop"]


def test_every_slot_taken_uses_the_nearest_free_point():
    team, r = 0, ch.BASE_R
    g = ch.Game({}, random.Random(1))
    for i, (x, y) in enumerate(ch.spawn_slots(team, r)):  # someone stands on every slot
        o = ch.Chonk(f"o{i}", "O", team, i)
        o.x, o.y, o.alive = x, y, True
        g.chonks[o.pid] = o
    c = ch.Chonk("c", "C", team, 0)
    g.chonks["c"] = c
    g._spawn(c)
    assert fits(team, c.x, c.y, r)
    assert all(ch.dist(c.x, c.y, o.x, o.y) >= c.r + o.r + 2 for o in g.chonks.values() if o is not c)
    best = min(gap(team, x, y) for x, y in ch.spawn_fallback(team, r)
               if all(ch.dist(x, y, o.x, o.y) >= c.r + o.r + 2 for o in g.chonks.values() if o is not c))
    assert gap(team, c.x, c.y) == best


def test_a_dead_chonks_body_does_not_block_a_slot():
    team, r = 1, ch.BASE_R
    g = ch.Game({}, random.Random(1))
    d = ch.Chonk("d", "D", team, 0)
    d.x, d.y = ch.spawn_slots(team, r)[0]
    d.alive = False
    g.chonks["d"] = d
    c = ch.Chonk("c", "C", team, 1)
    g.chonks["c"] = c
    g._spawn(c)
    assert (c.x, c.y) == ch.spawn_slots(team, r)[0]


def test_every_table_is_built_at_import_so_no_match_or_tick_pays_for_it():
    """CTO C1 (step 2 review): all 14 team x radius tables exist right after import, before any Game."""
    keys = {(t, r) for t in (0, 1) for r in ch.SPAWN_RADII}
    assert len(keys) == 14 and set(ch._SLOTS) == keys and set(ch._FALLBACK) == keys


def test_the_import_time_build_is_cheap():
    """<= 150 ms on the Mac (C1); asserted with 2x slack, best of 3 so a busy machine doesn't flake it."""
    import time
    best = 9.0
    for _ in range(3):
        t = time.perf_counter()
        ch.build_spawn_tables()
        best = min(best, time.perf_counter() - t)
    assert best <= 0.3, f"spawn tables took {best * 1000:.0f} ms"


def test_spawning_never_builds_a_table():
    keys = (set(ch._SLOTS), set(ch._FALLBACK))
    ids = {k: id(v) for k, v in ch._SLOTS.items()} | {("fb",) + k: id(v) for k, v in ch._FALLBACK.items()}
    g = ch.Game({}, random.Random(4))
    for i in range(10):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    cs = list(g.chonks.values())
    for i in range(100):
        c = cs[i % len(cs)]
        c.level = i % (ch.MAX_CHONK + 1)
        g._spawn(c)
    assert (set(ch._SLOTS), set(ch._FALLBACK)) == keys
    assert ids == {k: id(v) for k, v in ch._SLOTS.items()} | {("fb",) + k: id(v) for k, v in ch._FALLBACK.items()}


@pytest.mark.parametrize("team", [0, 1])
@pytest.mark.parametrize("r", ch.SPAWN_RADII)
def test_out_of_reach_slots_stay_within_the_c7_bound(team, r):
    assert all(gap(team, x, y) <= 3 * r + ch.SHOP_REACH + 8 for x, y in ch.spawn_slots(team, r))


def test_the_right_bank_is_the_left_bank_turned_half_way():
    for r in ch.SPAWN_RADII:
        assert sorted(ch.spawn_slots(1, r)) == sorted((ch.W - x, ch.H - y) for x, y in ch.spawn_slots(0, r))
        assert all(fits(1, x, y, r) for x, y in ch.spawn_fallback(1, r))

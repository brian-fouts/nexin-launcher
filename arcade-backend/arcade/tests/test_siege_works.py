"""Nexin Siege, plan step 5: engineers, turrets and barricades (docs/arcade/nexin-siege-balance.md 7, tech B1 to B4)."""
import json
import math
import random

import pytest

from arcade.games import siege_bots, siege_data as D, siege_map
from arcade.games.siege_map import KERB, OPEN, SILL, WORKS
from arcade.games.siege_view import Viewer

from .test_siege import built
from .test_siege_gear import HAVEN
from .test_siege_play import game, hold, put, told

AT = (50.5, 56.5)


def engineer(g, pid="p1", x=AT[0], y=AT[1], a=0.0, **have):
    put(g, pid, *HAVEN)
    assert g.shop(g.soldiers[pid], "job", "engineer")
    s = put(g, pid, x, y, a)
    for k, n in have.items():
        s.pack.works[k.replace("_", "-")] = n
    s.weigh()
    return s


def place(g, s, key="turret-gun", dx=1.6, dy=0.0):
    return g.field.works.place(s, key, s.x + dx, s.y + dy)


def only(g):
    (b,) = g.field.works.all.values()
    return b


def earned(s, *kinds):
    """What he was paid for these deeds, without what everybody gets each second."""
    return sum(n for _, kind, n in s.paid if kind in kinds)


def run(g, seconds):
    for _ in range(round(seconds * D.TICK)):
        g.step(D.DT)


# ------------------------------------------------------------------ building
@pytest.mark.parametrize("key, seconds", [("turret-gun", 8), ("turret-rocket", 12), ("barricade", 3)])
def test_how_long_building_takes_and_what_it_pays(key, seconds):
    g = game(2)
    put(g, "p2", 20, 50)
    s = engineer(g, **{key.replace("-", "_"): 1})
    s.pack.gift = 0
    assert place(g, s, key) == ""
    b = only(g)
    assert b.done == 0 and b.hp == pytest.approx(b.b.health * D.BUILD_START) and s.pack.count(key) == 0
    hold(g, "p1", D.HEAL, 0.0, round(seconds * D.TICK) - 2)
    assert b.done < 1 and s.doing & 8
    hold(g, "p1", D.HEAL, 0.0, 4)
    assert b.done == 1 and b.hp == pytest.approx(b.b.health)
    assert earned(s, "built") == b.b.pay
    hold(g, "p1", D.HEAL, 0.0, 3)
    assert not s.doing & 8  # nothing left to do


def test_the_turret_of_the_start_kit_pays_nothing():
    g = game(2)
    put(g, "p2", 20, 50)
    s = engineer(g)
    assert s.pack.count("turret-gun") == 1 and place(g, s) == ""
    hold(g, "p1", D.HEAL, 0.0, 250)
    assert only(g).done == 1 and not earned(s, "built")


def test_work_stops_when_nobody_is_near_and_two_build_twice_as_fast():
    g = game(2, teams=[0, 0])
    s, o = engineer(g), engineer(g, "p2", 52.5, 54.8)
    assert place(g, s) == ""
    b = only(g)
    run(g, 1)
    assert b.done == 0
    for _ in range(D.TICK * 4 + 2):
        for p in ("p1", "p2"):
            g.command(p, {"type": "input", "n": g.soldiers[p].last + 1, "k": [D.HEAL], "a": [0.0]})
        g.step(D.DT)
    assert b.done == 1


def test_only_an_engineer_builds_and_only_what_he_carries():
    g = game(2)
    put(g, "p2", 20, 50)
    r = put(g, "p1", *AT)
    r.pack.works["turret-gun"] = 1
    assert place(g, r) == "job"
    s = engineer(g)
    assert place(g, s, "barricade") == "none" and place(g, s, "rifle") == "job" and place(g, s, None) == "job"
    assert not g.field.works.all


def test_the_page_asks_for_it_and_hears_why_not():
    g = game(2)
    put(g, "p2", 20, 50)
    s, v = engineer(g), Viewer("p1")
    g.view_text(v)
    v.confirm(v.seq)
    g.command("p1", {"act": "place", "what": "barricade", "x": 52, "y": 56.5})
    g.step(D.DT)
    assert ["no", "none"] in [e[-2:] for e in json.loads(g.view_text(v))["p"]]
    for junk in ({}, {"x": "a", "y": 1}, {"x": math.nan, "y": 1}, {"x": 1e9, "y": 1}, {"x": True, "y": 1}, {"x": 52, "y": 56, "what": ["turret-gun"]}):
        run(g, 0.5)
        g.command("p1", {"act": "place", "what": "turret-gun", **junk})
    assert not g.field.works.all
    run(g, 0.5)
    g.command("p1", {"act": "place", "what": "turret-gun", "x": 52, "y": 56.5})
    assert only(g).by is s


# ------------------------------------------------------------------ where
def test_nothing_is_built_at_a_camp_on_a_flag_or_on_somebody():
    g = game(2)
    u, v, w, h = g.map.safe[0]
    s = engineer(g, barricade=3)
    put(g, "p2", 20, 50)
    f = g.mode.flags[0]
    put(g, "p1", f.x - 1.6, f.y)
    assert place(g, s, "turret-gun", 1.6) == "" and math.hypot(only(g).x - f.x, only(g).y - f.y) >= 1.2
    g.field.works.raze(only(g), 2)
    for x, y in g.map.starts:
        put(g, "p1", x, y)
        assert place(g, s, "barricade") == "camp"
    p = put(g, "p2", AT[0] + 1.5, AT[1])
    put(g, "p1", *AT)
    s.pack.works["turret-gun"] = 1
    assert place(g, s, "turret-gun", 1.5) == ""
    b = only(g)
    assert math.hypot(max(abs(b.x - p.x) - 0.5, 0), max(abs(b.y - p.y) - 0.5, 0)) >= p.r


def _whole(m):
    """All floor that isn't taken can be walked to from a start."""
    n, seen, line = m.size, set(), [tuple(int(v) for v in m.starts[0])]
    seen.add(line[0])
    for x, y in line:
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if c not in seen and m.at(*c) in (OPEN, SILL):
                seen.add(c)
                line.append(c)
    return len(seen)


@pytest.mark.parametrize("seed", range(4))
def test_no_floor_is_ever_cut_off_however_much_is_built(seed, monkeypatch):
    monkeypatch.setattr(D, "WORKS_MAX", 10_000)
    g = game(2, seed)
    rng, m = random.Random(seed), g.map
    floor, spots = _whole(m), [(x, y) for y in range(m.size) for x in range(m.size) if m.at(x, y) == OPEN]
    s = engineer(g)
    ways, put_down, ask = [], 0, g.field.works._why_not
    g.field.works._why_not = lambda *a: (ways.append(ask(*a)), ways[-1])[1]
    for k in range(700):
        if k % 2:  # doors and corridors, where it matters
            x, y = rng.choice([c for c in rng.sample(spots, 40)])
            near = [c for c in spots if abs(c[0] - x) < 5 and abs(c[1] - y) < 5 and m.at(*c) == OPEN]
            x, y = min(near, key=lambda c: sum(m.at(c[0] + i, c[1] + j) in (OPEN, SILL) for i in (-2, -1, 0, 1, 2) for j in (-2, -1, 0, 1, 2))) if near else (x, y)
        else:
            x, y = rng.choice(spots)
        if m.at(x, y) != OPEN:
            continue
        put(g, "p1", x + 0.5, y + 0.5)
        key = rng.choice(list(D.BUILDS))
        s.pack.works[key] = 1
        why = place(g, s, key, rng.uniform(-2, 2), rng.uniform(-2, 2))
        for b in g.field.works.all.values():
            b.by, b.team = None, 99  # no limits here
        put_down += not why
    assert put_down > 200 and "way" in ways
    taken = sum(len(b.cells) for b in g.field.works.all.values())
    assert _whole(m) == floor - taken
    for b in list(g.field.works.all.values()):
        g.field.works.raze(b, 1)
    base = siege_map.load()
    assert (bytes(m.cells), bytes(m.free_feet), bytes(m.free_shot)) == (bytes(base.cells), bytes(base.free_feet), bytes(base.free_shot))
    assert _whole(m) == floor


def test_one_match_builds_on_its_own_map():
    g, o = game(2), game(2)
    built(g, "p1", "barricade", 50, 56)
    assert g.map.at(50, 56) == WORKS and o.map.at(50, 56) == OPEN == siege_map.load().at(50, 56)


# ------------------------------------------------------------------ how many
def test_four_turrets_a_team_two_an_engineer_and_his_oldest_makes_room():
    g = game(4, teams=[0, 0, 0, 1])
    put(g, "p4", 20, 50)
    men = [engineer(g, f"p{i + 1}", 40.5 + 8 * i, 56.5, turret_gun=3) for i in range(3)]
    for s in men[:2]:
        assert [place(g, s, "turret-gun", 0, d) for d in (-1.6, 1.6)] == ["", ""]
    assert place(g, men[2]) == "team" and men[2].pack.count("turret-gun") == 3
    first = g.field.works.mine(men[0], "turret")[0]
    assert place(g, men[0]) == "" and first.id not in g.field.works.all and len(g.field.works.all) == 4


# ------------------------------------------------------------------ barricades
def test_a_barricade_stops_people_and_shots_but_not_who_stands_right_behind_it():
    g = game(2)
    s, o = put(g, "p1", 47.5, 56.0), put(g, "p2", 56.0, 56.0)
    b = built(g, "p2", "barricade", 52, 55)
    hold(g, "p1", D.FWD, 0.0, 60)
    assert s.x < 52 - s.r + 0.01
    hp = b.hp
    put(g, "p1", 47.5, 56.0)
    g.field.shots.clear()
    hold(g, "p1", D.FIRE, 0.0, 30)
    assert b.hp < hp and o.hp == o.j.health
    put(g, "p1", 51.5, 56.0)
    hold(g, "p1", D.FIRE, 0.0, 40)
    assert o.hp < o.j.health


def test_a_grenade_flies_over_a_barricade():
    g = game(2)
    s, o = put(g, "p1", 48.5, 56.0), put(g, "p2", 54.5, 56.0)
    built(g, "p2", "barricade", 51, 55)
    s.reach = 6.0
    hold(g, "p1", D.THROW, 0.0, 1)
    run(g, 3)
    assert o.hp < o.j.health


def test_own_shots_do_nothing_to_it_and_two_rockets_break_a_turret():
    g = game(2)
    put(g, "p1", 20, 53), put(g, "p2", 20, 50)
    b = built(g, "p1", "turret-gun", 53, 56)
    f, w = g.field, D.WEAPONS["launcher"]
    for team, by, left in ((0, "p1", 250), (1, "p2", 0)):
        for _ in range(2):
            f.shoot(47.5, 56.5, 0.0, w, team, g.soldiers[by])
            for _ in range(40):
                f.step()
        assert max(0, b.hp) == left
    assert b.id not in f.works.all and g.map.at(53, 56) == OPEN


def test_destroying_pays_and_so_does_only_the_repair_of_what_an_enemy_did():
    g = game(2)
    s, o = engineer(g), put(g, "p2", 20, 50)
    b = built(g, "p1", "turret-gun", 52, 56)
    g.field.works.harm(b, 100, o)
    hold(g, "p1", D.HEAL, 0.0, 1)
    money, was = s.pack.money, g.field.steps
    hold(g, "p1", D.HEAL, 0.0, round(5 * D.TICK) + 2)
    assert b.hp == pytest.approx(250) and b.wound == pytest.approx(0, abs=1e-6)
    steady = sum(k % D.TICK == 0 for k in range(was + 1, g.field.steps + 1)) * D.PAY
    assert s.pack.money - money - steady == pytest.approx(50, abs=0.5)
    g.field.works.harm(b, 300, o)
    g.step(D.DT)
    assert earned(o, "wreck") == 60


# ------------------------------------------------------------------ turrets
def target(x, y, key="turret-gun", team=1, **of):
    """A turret at 50,56 and somebody at a place for three seconds."""
    g = game(2, teams=[0, team])
    put(g, "p1", 20, 50)
    b, o = built(g, "p1", key, 50, 56, **of), put(g, "p2", x, y)
    run(g, 3)
    return g, b, o


def test_a_turret_shoots_an_enemy_in_its_reach_after_half_a_second():
    g = game(2)
    put(g, "p1", 20, 50)
    built(g, "p1", "turret-gun", 50, 56)
    o = put(g, "p2", 56.5, 56.5)
    run(g, 0.4)
    assert not g.field.shots
    run(g, 2.5)
    assert o.hp < o.j.health


def test_a_turret_leaves_everybody_else_alone():
    for x, y, of in ((61.5, 56.5, {}), (56.5, 56.5, {"team": 0}), (56.5, 56.5, {"key": "turret-rocket"}), (56.5, 56.5, {"done": 0.9})):
        g, b, o = target(x, y, **of)
        assert o.hp == o.j.health and b.target is None and not g.field.shots, (x, y, of)


def test_a_turret_sees_what_a_soldier_there_would_see_and_nothing_in_a_safe_area():
    g = game(2)
    b, o = built(g, "p1", "turret-gun", 50, 56), g.soldiers["p2"]
    f, m = g.field, g.map
    seen = hidden = 0
    for dx in range(-9, 10):
        for dy in range(-6, 7):
            x, y = b.x + dx, b.y + dy
            if m.at(int(x), int(y)) != OPEN:
                continue
            put(g, "p2", x, y)
            can = f.sight.sees(b.x, b.y, x, y) and math.hypot(dx, dy) <= 10
            assert f.works._sees(b, o) == can
            seen, hidden = seen + can, hidden + (not can)
    assert seen and hidden
    u, v, w, h = m.safe[0]
    for y in range(v, v + h):
        for x in range(u, u + w):
            if m.at(x, y) != OPEN:
                continue
            put(g, "p2", x + 0.5, y + 0.5)
            b.x, b.y = x + 2.5, y + 0.5
            assert not m.is_haven(o.x, o.y) or not f.works._sees(b, o)


def test_a_turrets_kill_is_its_engineers():
    g = game(2)
    s = put(g, "p1", 20, 50)
    built(g, "p1", "turret-gun", 50, 56)
    o = put(g, "p2", 55.5, 56.5)
    o.hp, money = 5, s.pack.money
    run(g, 2)
    assert s.kills == 1 and s.pack.money - money >= D.KILL


def test_a_rocket_turret_breaks_a_gun_turret():
    g = game(2)
    put(g, "p1", 20, 50), put(g, "p2", 20, 53)
    a, b = built(g, "p1", "turret-rocket", 44, 56), built(g, "p2", "turret-gun", 55, 56)
    run(g, 9)
    assert b.id not in g.field.works.all and a.hp == 250


def test_it_falls_apart_a_minute_after_its_engineer_is_one_no_more():
    g = game(2)
    put(g, "p2", 20, 50)
    s = engineer(g)
    assert place(g, s) == ""
    put(g, "p1", *HAVEN)
    assert g.shop(s, "job", "rifleman")
    run(g, D.ORPHAN_S - 3)
    assert only(g)
    run(g, 5)
    assert not g.field.works.all and g.map.at(52, 56) in (OPEN, KERB)


# ------------------------------------------------------------------ what each side is told
def test_an_enemy_only_hears_how_damaged_it_looks_and_its_own_side_hears_it_anywhere():
    g = game(3, teams=[0, 0, 1])
    put(g, "p1", 54.5, 56.5), put(g, "p2", 20, 50), put(g, "p3", 55.5, 55.5)
    b = built(g, "p1", "turret-gun", 50, 56)
    b.hp = 140.0
    rows = {p: told(g, p)["q"][0] for p in ("p1", "p2", "p3")}
    assert [rows[p][5:] for p in rows] == [[1, 100, 57], [1, 100, 57], [0, 100, 50]]


def test_the_page_hears_when_it_is_whole_again():
    g = game(2)
    put(g, "p2", 20, 50)
    engineer(g)
    b, v, last = built(g, "p1", "turret-gun", 52, 56), Viewer("p1"), []
    g.field.works.harm(b, 60, None)
    for _ in range(4 * D.TICK):
        hold(g, "p1", D.HEAL)
        last += json.loads(g.view_text(v)).get("q", [])
        v.confirm(v.seq)
    assert b.hp == pytest.approx(250) and last[0][7] < 80 and last[-1][7] == 100


def test_an_enemy_that_did_not_see_it_go_keeps_it_as_last_seen():
    g = game(2)
    put(g, "p1", 20, 50)
    put(g, "p2", 46.5, 56.5)
    b, v = built(g, "p1", "barricade", 50, 56), Viewer("p2")
    def see():
        t = json.loads(g.view_text(v))
        v.confirm(v.seq)
        return t
    assert len(see()["q"]) == 1
    put(g, "p2", 20, 60)
    see()
    g.field.works.raze(b, 1)
    run(g, 2)
    assert "y" not in see()
    put(g, "p2", 46.5, 56.5)
    run(g, 0.2)
    t = see()
    assert t["y"] == [[1, 0]] and "q" not in t


# ------------------------------------------------------------------ bots
def test_bots_build_turrets_to_the_end():
    done = set()
    for seed in range(6):
        g = game(1, seed, soldiers=12)
        put(g, "p1", *HAVEN)
        for _ in range(120 * D.TICK):
            g.step(D.DT)
            done |= {b.key for b in g.field.works.all.values() if b.done >= 1}
            if g.result or "turret-gun" in done:
                break
        if "turret-gun" in done:
            return
    raise AssertionError(done)


@pytest.mark.parametrize("seed", range(8))
def test_a_bot_engineer_alone_finishes_what_it_puts_down(seed):
    """It used to run on along its old way while the one to the new turret was worked out."""
    g = game(1, seed, soldiers=2)
    (p,) = g.bots
    put(g, "p1", *HAVEN)
    s = put(g, p, 50, 56.5)
    s.pack.set_job("engineer")
    s.dress()
    g.brains[p].shop_at, g.bot_goal = None, lambda s: siege_bots.Goal(50, 52, 2.0)
    for _ in range(30 * D.TICK):
        g.step(D.DT)
        if g.field.works.all:
            break
    (b,) = g.field.works.all.values()
    for _ in range(round(1.15 * b.b.work_s * D.TICK)):
        g.step(D.DT)
        assert b.done >= 1 or math.hypot(s.x - b.x, s.y - b.y) < 3
    assert b.done >= 1


def test_however_many_repair_it_one_thing_gets_30_health_a_second_at_most():
    for many, rate in ((1, 20), (2, 30), (3, 30)):
        g = game(3, teams=[0, 0, 0])
        b = built(g, "p1", "turret-gun", 50, 56)
        g.field.works.harm(b, 200, None)
        for _ in range(D.TICK):
            for i in range(many):
                g.field.works.work(g.soldiers[f"p{i + 1}"], b)
            g.field.steps += 1
        assert b.hp == pytest.approx(50 + rate)


def test_a_bot_repairs_what_an_enemy_damaged():
    g = game(1, soldiers=2)
    (p,) = g.bots
    put(g, "p1", *HAVEN)
    s, b = engineer(g, p), built(g, p, "turret-gun", 54, 56)
    g.brains[p].shop_at = None
    g.field.works.harm(b, 150, None)
    for _ in range(20 * D.TICK):
        g.step(D.DT)
        if b.hp >= 249.9:
            return
    raise AssertionError((b.hp, s.x, s.y))


def test_a_bot_shoots_a_turret_down_from_where_it_cannot_shoot_back():
    g = game(1, soldiers=2, bot_skill="hard")
    (p,) = g.bots
    put(g, "p1", *HAVEN)
    s, b = put(g, p, 42.5, 46.6), built(g, "p1", "turret-gun", 55, 46)
    g.brains[p].shop_at, g.bot_goal = None, lambda s: None  # nowhere else to be
    for _ in range(25 * D.TICK):
        g.step(D.DT)
        if not b.alive:
            assert s.hp == s.j.health and not s.deaths
            return
    raise AssertionError((b.hp, s.x, s.y, s.hp))


@pytest.mark.parametrize("theirs", [True, False])
def test_a_bot_gets_past_a_closed_door(theirs):
    """Two barricades in the gap it was going through: round them, or through them when there is no other way near by."""
    g = game(1, 5, soldiers=2, bot_skill="hard")
    (p,) = g.bots
    s = g.soldiers[p]
    put(g, "p1", *HAVEN)
    f = g.mode.flags[0]
    put(g, p, f.x, f.y + 14) if g.map.at(int(f.x), int(f.y + 14)) == OPEN else put(g, p, *AT)
    cells = [(x, y) for y in range(40, 60) for x in range(38, 62) if g.map.at(x, y) == SILL]
    for x, y in cells[::2][:4]:
        if g.map.at(x, y + 1) in (OPEN, SILL) and not g.map.cuts(((x, y), (x, y + 1))):
            built(g, "p1" if theirs else p, "barricade", x, y)
    for _ in range(60 * D.TICK):
        g.step(D.DT)
        if f.by == s.n or f.team == s.team:
            return
    raise AssertionError((s.x, s.y, f.x, f.y))


def test_a_flag_never_comes_to_rest_on_or_closed_in_by_what_is_built():
    g = game(2)
    b, c = built(g, "p2", "turret-gun", 50, 56), built(g, "p2", "barricade", 52, 55)
    f = g.mode.flags[0]
    for t in (b, c):
        for dx, dy in ((0.95, 0.3), (-0.95, 0)):  # as near as a carrier can stand
            x, y = g.mode._rest(t.x + dx, t.y + dy, [], f)
            assert g.map.at(int(x), int(y)) in (OPEN, SILL) and math.hypot(x - t.x, y - t.y) < 3
        assert g.mode._rest(t.x, t.y, [], f) == f.home
    s = engineer(g, barricade=3)
    for x, y in (f.home, (f.x, f.y)):  # where it starts stays free, so there is always a way back to it
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if g.map.at(int(x + 1.8 * dx), int(y + 1.8 * dy)) == OPEN:
                put(g, "p1", x + 1.8 * dx, y + 1.8 * dy)
                place(g, s, "barricade", -1.8 * dx, -1.8 * dy)
        assert g.map.at(int(x), int(y)) in (OPEN, SILL)


def test_one_match_does_not_wait_for_the_ways_another_asked_for():
    """All matches in a process once shared one queue: bots stood waiting for what other matches' bots had asked for."""
    from arcade.games.siege_ways import Walker
    a, b = game(2), game(2)
    for goal in [(x, y) for y in range(100) for x in range(100) if a.map.at(x, y) == 0][::40]:
        a.map.ways.toward(Walker(), goal, *AT)
    w = Walker()
    assert b.map.ways.toward(w, (14, 50), *AT) is None
    for _ in range(5):  # what a step of a match with bots does
        b.map.ways.work()
    assert a.map.ways.asked and b.map.ways.toward(w, (14, 50), *AT)


def test_a_match_holds_only_so_much(monkeypatch):
    monkeypatch.setattr(D, "WORKS_MAX", 1)
    g = game(2)
    s = engineer(g)
    for why in ("", "team"):
        s.pack.works["barricade"] = 1
        assert place(g, s, "barricade", 1.5, 0) == why
        put(g, "p1", s.x, s.y + 6)


def test_bots_share_the_searches_for_a_way_round_in_one_step():
    """Ten bots before two barricades each: no step pays for more than SEARCHES of them, the others walk on, and every one has its way in time."""
    g = game(12, soldiers=12)
    brains = []
    for i in range(10):
        b = siege_bots.Brain(put(g, f"p{i + 1}", 30.5 + 4 * i, 31.5), g.rng, D.BOT_SKILL["normal"])
        for y in (29, 31):
            built(g, "p12", "barricade", 32 + 4 * i, y)
        b.cell = (34 + 4 * i, 31)
        while g.map.ways.toward(b.walker, b.cell, b.s.x, b.s.y) is None:
            g.map.ways.work()
        brains.append(b)
    found = []
    for _ in range(6):
        g.step(D.DT)
        was = len(found)
        for b in brains:
            x, y = b._past(g.field, b.cell, b.s.x + 1, b.s.y)
            assert (x, y) == (b.s.x + 1, b.s.y) or b.round
            if b.round and b not in found:
                found.append(b)
        assert len(found) - was <= D.SEARCHES
    assert len(found) == 10


def test_what_is_long_gone_is_forgotten():
    from arcade.games.siege_works import LATELY
    g = game(2)
    b = built(g, "p1", "barricade", 50, 56)
    g.field.works.harm(b, 9999, g.soldiers["p2"])
    assert b.id in g.field.works.gone
    run(g, LATELY / D.TICK + 1.1)
    assert not g.field.works.gone and not g.field.works.all


def test_a_flag_never_lands_in_a_nook_that_was_closed_in():
    """A turret in a nook, a barricade across it, the turret destroyed: an empty cell that touches the floor only by its corners."""
    g = game(2)
    nook, near = (50, 31), ((49, 31), (51, 31), (50, 30), (50, 32))
    for c in near:
        g.map.put(*c, WORKS)
    f, landed = g.mode.flags[0], set()
    for i in range(48):
        for r in (0.8, 1.0, 1.2, 1.4):
            x, y = nook[0] + 0.5 + r * math.cos(i * math.tau / 48), nook[1] + 0.5 + r * math.sin(i * math.tau / 48)
            if g.map.at(int(x), int(y)) != OPEN or (int(x), int(y)) == nook:
                continue
            for others in ([], [(x, y)], [(x - 1, y), (x + 1, y)], [(x, y), (x, y - 1.2), (x, y + 1.2)]):
                at = g.mode._rest(x, y, others, f)
                landed.add((int(at[0]), int(at[1])))
    assert len(landed) > 4 and nook not in landed


def test_a_turret_waits_while_a_walls_corner_is_in_its_line():
    """Sight goes from cell to cell, a shot doesn't: nothing is fired that would only hit the corner."""
    import random
    g, rng, blocked, fired = game(2), random.Random(7), 0, 0
    b, o = built(g, "p1", "turret-gun", 50, 56), g.soldiers["p2"]
    f = g.field
    for _ in range(6000):
        f.sight.step()  # it works out a few new places a step
        b.x, b.y = rng.randrange(20, 80) + 0.5, rng.randrange(20, 80) + 0.5
        put(g, "p2", b.x + rng.uniform(-9, 9), b.y + rng.uniform(-6, 6))
        if g.map.at(int(b.x), int(b.y)) != OPEN or g.map.at(int(o.x), int(o.y)) != OPEN or not f.works._sees(b, o):
            continue
        b.target, b.lock, b.cool, f.shots[:] = o, 0.0, 0.0, []
        f.works._turret(b)
        clear = f.clear(b.x, b.y, o.x, o.y)
        assert bool(f.shots) == clear
        blocked, fired = blocked + (not clear), fired + clear
    assert blocked and fired > 100

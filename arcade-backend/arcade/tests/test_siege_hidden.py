"""Nexin Siege, plan step 6: infiltrators (docs/arcade/nexin-siege-balance.md 8, tech V5, V10, V11). First of all: no message says a word about an
invisible enemy to a page that may not know of him."""
import json
import math
import random

import pytest

from arcade.games import siege_bots, siege_data as D
from arcade.games.siege import Game
from arcade.games.siege_field import Shot
from arcade.games.siege_view import Viewer

from .test_siege import built
from .test_siege_fight import brain
from .test_siege_gear import HAVEN
from .test_siege_play import game, hold, put, told
from .test_siege_works import engineer

Y = 31.5  # the open ground north of the central base, clear from x 20 to 83
LINE = 1.5707963  # down the screen


def spy(g, pid="p2", x=50.0, y=Y, a=0.0, gun=None, veiled=True):
    """An infiltrator, invisible already."""
    put(g, pid, *HAVEN)
    s = g.soldiers[pid]
    assert g.shop(s, "job", "infiltrator")
    if gun == "plasma":
        s.pack.money = 999
        g.shop(s, "buy", ["plasma"])
    put(g, pid, x, y, a)
    if gun == "blade":
        while s.w.n != D.WEAPONS["blade"].n:
            hold(g, pid, D.SWAP, a)
            hold(g, pid, 0, a, 14)
    s.energy = 100.0
    if veiled:
        for _ in range(16):
            s.energy = 100.0
            hold(g, pid, D.CLOAK, a)
        assert s.veiled
    return s


def follow(g, pid, keys, steps, v, a=0.0):
    """What this page is told while p2 holds these keys."""
    out = []
    for _ in range(steps):
        hold(g, "p2", keys, a)
        out.append(json.loads(g.view_text(v)))
        v.confirm(v.seq)
    return out


# ------------------------------------------------------------------ nothing tells of him
def test_no_message_of_whole_matches_tells_of_an_invisible_enemy():
    """Bots of all classes and people who sneak about, every message of every page read: nothing in it has an invisible enemy's number or place."""
    veiled = shimmers = found = 0
    for seed in (3, 8):
        g = game(4, seed, soldiers=16, flags=2)
        for p in ("p1", "p2"):
            g.shop(g.soldiers[p], "job", "infiltrator")
        g.shop(g.soldiers["p3"], "job", "engineer")
        pages = {p: Viewer(p) for p in g.soldiers}
        rng = random.Random(seed)
        for i in range(30 * 50):
            for p in ("p1", "p2", "p3", "p4"):
                s = g.soldiers[p]
                if i % 20 == 0:
                    s.pressing = rng.choice((1, 1, 9, 5, 0)) | rng.choice((0, 0, D.FIRE)) | (D.CLOAK if rng.random() < 0.8 else 0), rng.uniform(-3, 3)
                # their pages say they show the others a moment late: their shots and blades look back for them
                g.command(p, {"type": "input", "n": s.last + 1, "k": [s.pressing[0]], "a": [s.pressing[1]], "v": max(0, g.field.steps - i % 16)})
            if i == 300:
                built(g, "p3", "sensor", g.soldiers["p1"].x, g.soldiers["p1"].y)
            g.step(D.DT)
            for p, v in pages.items():
                me = g.soldiers[p]
                text = g.view_text(v)
                v.confirm(v.seq)
                got, mates = json.loads(text), g.field.friends(me.team)
                near = []
                for o in g.soldiers.values():
                    if not o.veiled or o.team in mates:
                        continue
                    if o.found & mates:
                        found += 1
                        continue
                    veiled += 1
                    d = math.hypot(o.x - me.x, o.y - me.y)
                    near.append(d)
                    assert o.n not in [r[0] for r in got.get("e", ())] and o.n not in [r[0] for r in got.get("t", ())]
                    for e in got.get("f", ()):  # a kill has no place: [kind, who did it, who died, with what]
                        assert o.n not in e[3:4] if e[0] != "kill" else o.n != e[2]
                    if any(abs(q.x - o.x) + abs(q.y - o.y) < 0.02 for q in g.soldiers.values() if q is not o):
                        continue  # somebody who can be seen stands on the very same spot
                    assert f"{o.x * 100:.0f},{o.y * 100:.0f}" not in text.split(',"h":')[0]
                rows = got.get("h", ())
                shimmers += len(rows)
                assert len(rows) <= sum(d <= D.SHIMMER_M for d in near)
                for r in rows:
                    assert len(r) == 4 and r[1] % 50 == r[2] % 50 == 0 and r[3] in (1, 2, 3)
    assert veiled > 5000 and shimmers > 5 and found > 5


def sneaks(hidden=None, x=50.0):
    """The same match twice: p1 looks at open ground, and p2 stands invisible in the middle of it."""
    out = []
    for _ in range(2):
        g = game(2, seed=5)
        put(g, "p1", 40, Y)
        spy(g, x=x)
        v = Viewer("p1")
        for _ in range(5):
            hold(g, "p2", D.CLOAK)
            g.view_text(v)
            v.confirm(v.seq)
        out.append((g, v))
    return out


@pytest.mark.parametrize("hidden", [
    lambda g: put(g, "p2", 47.2, 30.3, 2.0),  # elsewhere on the same open ground
    lambda g: put(g, "p2", 5, 95),  # not even there
    lambda g: setattr(g.soldiers["p2"], "hp", 20.0),
    lambda g: setattr(g.soldiers["p2"], "kitting", 90),
    lambda g: g.soldiers["p2"].pack.set_job("infiltrator"),
    lambda g: g.pay(g.soldiers["p2"], "flag", 50),
    lambda g: built(g, "p1", "turret-gun", 48.5, 33.5) and None,
])
def test_an_invisible_enemy_in_plain_sight_changes_no_byte(hidden):
    (a, va), (b, vb) = sneaks()
    hidden(b)
    if b.field.works.all:  # the same turret of p1's in both, and he beside it in one of them
        hidden(a)
        put(b, "p2", 5, 95)
    for g in (a, b):  # and what comes afterwards has the same numbers
        g.field.shots.append(Shot(g.field.next_id(), 42.5, 30.5, 1.5, D.WEAPONS["rifle"], 1, g.soldiers["p2"]))
    for i in range(40):
        one, two = a.view_text(va), b.view_text(vb)
        assert one == two
        for g, v in ((a, va), (b, vb)):
            v.confirm(v.seq)
            s = g.soldiers["p1"]  # he shoots up the screen, past them all, at what his page showed a moment ago
            g.command("p1", {"n": s.last + 1, "k": [D.FIRE if i == 20 else 0], "a": [-1.6], "v": g.field.steps - 9})
            hold(g, "p2", D.CLOAK)
            assert g.soldiers["p2"].veiled or g.soldiers["p2"].kitting


def test_turning_invisible_and_back():
    g = game(2)
    put(g, "p1", 40, Y, 0.0)
    s = spy(g, veiled=False)
    v = Viewer("p1")
    got = follow(g, "p2", D.CLOAK, 40, v)
    seen = [bool(m.get("e")) for m in got]
    assert seen.index(False) == D.VEIL_STEPS - 1 and not any(seen[D.VEIL_STEPS:])
    assert all(m["e"][0][5] & 16 for m in got[1:14])  # he fades: that may be seen
    assert got[-1]["me"] and told(g, "p2")["me"][31] == 15
    hold(g, "p2", 0)
    assert told(g, "p1")["e"][0][5] & 16 == 0 and not s.veiled


def test_his_own_side_always_sees_him():
    g = game(3, teams=[0, 1, 1])
    put(g, "p3", 80, 80)
    s = spy(g)
    row = next(r for r in told(g, "p3")["t"] if r[0] == s.n)
    assert row[5] & 16 and row[1] == 5000


def test_attacks_and_hits_show_him_for_a_while():
    g = game(2)
    put(g, "p1", 40, Y)
    s = spy(g)
    hold(g, "p2", D.CLOAK | D.FIRE, LINE)
    assert not s.veiled and s.shown == D.SHOWN_ATTACK - 1 and told(g, "p1")["e"]
    hold(g, "p2", D.CLOAK, LINE, 58)
    assert s.veil == 0
    hold(g, "p2", D.CLOAK, LINE, 16)
    assert s.veiled
    g.field.harm(s, 5, 0.0, g.soldiers["p1"], s.x, s.y)
    got = told(g, "p1")
    assert got["e"] and not s.veiled and s.shown == D.SHOWN_HIT
    hold(g, "p2", D.CLOAK, LINE, 28)
    assert s.veil == 0
    hold(g, "p2", D.CLOAK, LINE, 18)
    assert s.veiled


def test_it_costs_energy_and_ends_when_that_is_gone():
    for keys, per_s in ((0, 5), (D.FWD, 10)):
        g = game(2)
        put(g, "p1", 20, 90)
        s = spy(g, x=30, veiled=False)
        hold(g, "p2", D.CLOAK | keys, 0.0, 91)
        assert 100 - s.energy == pytest.approx(per_s * 91 / 30, abs=0.5)
    s.energy = 1.0
    hold(g, "p2", D.CLOAK, 0.0, 10)
    assert not s.veil and s.tired
    s.tired, s.energy, s.rest = False, 15.0, 30
    hold(g, "p2", D.CLOAK, 0.0, 5)
    assert not s.veil  # a fifth of it, to begin


def test_who_carries_a_flag_cannot_be_invisible():
    g = game(2, unlock=0)
    put(g, "p1", 20, 90)
    s = spy(g)
    s.cap = 5.0
    hold(g, "p2", D.CLOAK)
    assert not s.veiled and s.veil == 0
    hold(g, "p2", D.CLOAK, 0.0, 40)
    assert s.veil == 0


# ------------------------------------------------------------------ a shimmer
def test_a_shimmer_shows_close_by_in_front_and_after_a_moment():
    g = game(2)
    me = put(g, "p1", 45, Y, 0.0)
    spy(g, x=50.3, y=Y - 0.6)
    v = Viewer("p1")
    me.glints = {}
    got = follow(g, "p2", D.CLOAK, 12, v)
    first = next(i for i, m in enumerate(got) if "h" in m)
    assert first == D.SHIMMER_STEPS - 1 and got[-1]["h"] == [[got[first]["h"][0][0], 5050, 3100, 1]] and "e" not in got[-1]
    for x, strength in ((48.2, 2), (46.5, 3)):
        put(g, "p2", x, Y)
        assert follow(g, "p2", D.CLOAK, 2, v)[-1]["h"][0][3] == strength


@pytest.mark.parametrize("x, y, a", [(51.4, Y, 0.0), (48, Y, math.pi), (48, Y, 2.0)])  # too far, behind him, beside and behind
def test_no_shimmer_out_of_reach_or_behind(x, y, a):
    g = game(2)
    me = put(g, "p1", 45, Y, a)
    spy(g, x=70)
    me.gaze = a
    put(g, "p2", x, y)
    assert not any("h" in m for m in follow(g, "p2", D.CLOAK, 20, Viewer("p1")))


def test_no_shimmer_through_a_wall():
    g = game(2)
    put(g, "p1", 38.5, 45.5)
    spy(g, x=70)
    put(g, "p2", 43.5, 45.5)
    assert not any("h" in m for m in follow(g, "p2", D.CLOAK, 20, Viewer("p1")))


def test_whirling_the_mouse_doesnt_look_behind():
    """The aim may jump; what counts for a shimmer turns as a person would."""
    g = game(2)
    me = put(g, "p1", 45, Y, 0.0)
    spy(g, x=41, y=Y)
    v = Viewer("p1")
    for i in range(60):
        g.command("p1", {"n": me.last + 1, "k": [0], "a": [0.0 if i % 2 else math.pi]})
        assert all("h" not in m for m in follow(g, "p2", D.CLOAK, 1, v))


def test_each_shimmer_has_a_new_number_that_says_nothing():
    g = game(3, teams=[0, 1, 1])
    me = put(g, "p1", 45, Y, 0.0)
    put(g, "p3", 90, 90)
    spy(g, x=48)
    v, seen = Viewer("p1"), set()
    for _ in range(4):
        got = follow(g, "p2", D.CLOAK, 10, v)
        ids = {r[0] for m in got for r in m.get("h", ())}
        assert len(ids) == 1 and not ids & seen
        seen |= ids
        me.gaze = me.a = math.pi
        g.soldiers["p2"].energy = 100
        follow(g, "p2", D.CLOAK, 3, v)
        me.gaze = me.a = 0.0


# ------------------------------------------------------------------ what engineers build
def test_a_sensor_finds_him_for_its_side_only_and_while_it_stands():
    g = game(3, teams=[0, 1, 2])
    put(g, "p1", 40, Y)
    put(g, "p3", 40, 29.5)
    s = spy(g)
    t = built(g, "p1", "sensor", 46.5, Y)
    hold(g, "p2", D.CLOAK)
    (row,) = [r for r in told(g, "p1")["e"] if r[0] == s.n]
    assert row[1] == 5000 and row[5] & 16 == 0  # as anybody else ...
    assert row[5] & 64  # ... but the page knows that he is gone at once when it hears no more of him
    assert s.n not in [r[0] for r in told(g, "p3").get("e", ())]
    put(g, "p2", 46.5 + D.BUILDS["sensor"].sense + 0.3, Y)
    hold(g, "p2", D.CLOAK)
    assert s.n not in [r[0] for r in told(g, "p1").get("e", ())]
    put(g, "p2", 50, Y)
    t.done = 0.9
    hold(g, "p2", D.CLOAK)
    assert s.n not in [r[0] for r in told(g, "p1").get("e", ())]  # not finished
    t.done = 1.0
    hold(g, "p2", D.CLOAK)
    assert s.n in [r[0] for r in told(g, "p1")["e"]]
    g.field.works.harm(t, 999, s)
    hold(g, "p2", D.CLOAK)
    assert s.n not in [r[0] for r in told(g, "p1").get("e", ())]


def test_a_sensor_sees_through_no_wall():
    g = game(2)
    put(g, "p1", 38.5, 45.5)
    s = spy(g, x=70)
    built(g, "p1", "sensor", 38.5, 47.5)
    put(g, "p2", 43.5, 47.5)
    hold(g, "p2", D.CLOAK)
    assert s.veiled and not s.found


def test_an_engineer_builds_a_sensor():
    g = game(2)
    put(g, "p2", 20, 50)
    s = engineer(g, x=40, y=Y, sensor=1)
    assert g.field.works.place(s, "sensor", 41.6, Y) == ""
    hold(g, "p1", D.HEAL, 0.0, 5 * 30 + 2)
    (b,) = g.field.works.all.values()
    assert b.done == 1 and b.key == "sensor" and sum(n for _, k, n in s.paid if k == "built") == 25
    hold(g, "p1", 0, 0.0, 60)
    assert not g.field.shots  # it has no gun


def test_a_turret_aims_only_at_who_is_found():
    for sensor in (False, True):
        g = game(2)
        put(g, "p1", 20, 50)
        s = spy(g, x=56)
        t = built(g, "p1", "turret-gun", 50.5, Y)
        if sensor:
            built(g, "p1", "sensor", 50.5, 29.5)
        hold(g, "p2", D.CLOAK, 0.0, 40)
        assert (s.hp < s.j.health) is sensor and (t.a != 0.0 or t.target is not None) is sensor


def test_a_turret_loses_him_when_he_turns_invisible():
    g = game(2)
    put(g, "p1", 20, 50)
    s = spy(g, x=56, veiled=False)
    t = built(g, "p1", "turret-gun", 50.5, Y)
    hold(g, "p2", 0, 0.0, 8)
    assert t.target is s
    s.veil, s.veiled = 15, True
    hold(g, "p2", D.CLOAK, 0.0, 7)
    assert t.target is None


def solid(m, s):
    """Is any of him inside something, or off the map?"""
    from arcade.games.siege_move import push_out
    return not (s.r <= s.x <= m.size - s.r and s.r <= s.y <= m.size - s.r) or push_out(m, s.x, s.y, s.r) != (s.x, s.y)


def test_whoever_something_is_built_on_ends_up_on_free_floor_wherever_he_stood():
    rng, done, walls = random.Random(5), 0, 0
    for seed in (1, 2, 3):
        g = game(2, seed)
        e, o = engineer(g, "p1", 50, 50), spy(g)
        w, m = g.field.works, g.map
        floor = [(x, y) for y in range(m.size) for x in range(m.size) if m.ground >> y * (m.size + 1) + x & 1 and not m.is_haven(x, y)]
        edge = [c for c in floor if {*c} & {0, 1, 98, 99}]
        from arcade.games.siege_works import Built
        for i in range(700):
            x, y = rng.choice(edge if i % 3 == 0 and edge else floor)
            key = rng.choice(list(D.BUILDS))
            cells = ((x, y),) if D.BUILDS[key].cells == 1 else ((x, y), rng.choice(((x + 1, y), (x, y + 1))))
            beside = [(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if rng.random() < 0.3]
            if any(c not in floor for c in cells):
                continue
            o.x, o.y = x + rng.uniform(0, 1), y + rng.uniform(0, 1)
            if solid(m, o):
                continue
            for c in beside:  # other things of theirs around him
                if c in floor and c not in cells and c not in w.at and math.hypot(c[0] + 0.5 - o.x, c[1] + 0.5 - o.y) > 1.2:
                    w._set(Built(g.field.next_id(), "turret-gun", e, 0, (c,), 0.0, False))
            was = o.x, o.y
            if solid(m, o):
                continue
            b = w._set(Built(g.field.next_id(), key, e, 0, cells, 0.0, False))
            assert not solid(m, o) and m.ground >> int(o.y) * (m.size + 1) + int(o.x) & 1, (cells, was)
            walls += not g.field.clear(*was, o.x, o.y)
            done += (o.x, o.y) != was
            g.field.sight.field(int(o.x), int(o.y), False)
            for q in list(w.all.values()):
                w.raze(q, 2)
            assert b.id not in w.all
    assert done > 600 and walls == 0


def test_whoever_is_built_on_with_nothing_free_near_him_goes_further_out():
    from arcade.games.siege_map import WORKS
    g = game(2)
    e, o = engineer(g, "p1", 50, 90), spy(g, x=50.5, y=Y)
    for y in range(int(Y) - 5, int(Y) + 6):
        for x in range(44, 57):
            if g.map.ground >> y * (g.map.size + 1) + x & 1:
                g.map.put(x, y, WORKS)
    from arcade.games.siege_works import Built
    g.field.works._set(Built(g.field.next_id(), "turret-gun", e, 0, ((50, int(Y)),), 0.0, False))
    assert not solid(g.map, o) and math.hypot(o.x - 50.5, o.y - Y) > 5


def test_a_place_off_the_map_is_dark_through_a_scope():
    g = game(1)
    far = g.field.sight.far(40, 31)
    assert [far[i] for i in (-1, g.map.size ** 2, g.map.size ** 2 + 500)] == [0, 0, 0]


def test_a_stalking_bot_sprints_after_somebody_who_walks_away_and_a_sniper_keeps_his_distance():
    for vx, runs in ((3.0, True), (-3.0, False), (0.0, False)):
        g = game(2)
        b = brain(g, "p2", "infiltrator")
        put(g, "p1", 56, Y)
        s = put(g, "p2", 50, Y)
        s.energy, b.foe, b.back, b.held = 90, g.soldiers["p1"].n, (55.1, Y), 99
        b.memory.saw(b.foe, 5.0, 56.0, Y, vx, 0.0, first=1.0, safe=False)
        b.steer(g.field, 5.0)
        assert bool(s.keys & D.SPRINT) is runs and s.keys & D.FWD
    for d, key in ((20, D.FWD), (13, 0), (8, D.BACK)):
        g = game(2)
        b = brain(g, "p2", "infiltrator")
        s = put(g, "p2", 50, Y)
        put(g, "p1", 50 + d, Y)
        s.pack.money = 999
        s.pack.buy("plasma")
        s.dress()
        b.foe, b.held = g.soldiers["p1"].n, 99
        b.memory.saw(b.foe, 5.0, 50.0 + d, Y, 0.0, 0.0, first=1.0, safe=False)
        b.steer(g.field, 5.0)
        assert s.keys & (D.FWD | D.BACK) == key


def test_building_on_an_invisible_enemy_says_nothing_and_moves_him_aside():
    where = []
    for x in (70, 51.6):  # he is elsewhere, he is right there: it stands in the same place
        g = game(2)
        spy(g, x=x)
        s = engineer(g, x=50, y=Y, barricade=1)
        assert g.field.works.place(s, "barricade", 51.6, Y) == ""
        where.append([b.cells for b in g.field.works.all.values()])
    assert where[0] == where[1]
    o = g.soldiers["p2"]
    for cx, cy in next(iter(g.field.works.all.values())).cells:
        assert math.hypot(o.x - min(max(o.x, cx), cx + 1), o.y - min(max(o.y, cy), cy + 1)) > o.r - 1e-6


def test_a_medic_who_heals_him_does_not_give_him_away():
    g = game(3, teams=[0, 1, 1])
    put(g, "p1", 40, Y)
    s = spy(g)
    put(g, "p3", *HAVEN)
    g.shop(g.soldiers["p3"], "job", "medic")
    m = put(g, "p3", 51.5, Y)
    s.hp = 40
    g.command("p3", {"n": 0, "k": [D.HEAL], "a": [0.0]})
    hold(g, "p2", D.CLOAK)
    assert m.doing & 2 and s.hp > 40 and m.tends
    (row,) = told(g, "p1")["e"]
    assert row[0] == m.n and row[5] == 0
    assert next(r for r in told(g, "p2")["t"] if r[0] == m.n)[5] == 2  # his own side sees it


# ------------------------------------------------------------------ the blade
def stab(facing, gap=1.4, a=0.0, job=None):
    g = game(2)
    s = spy(g, x=50, gun="blade")
    o = put(g, "p1", 50 + gap, Y, facing)
    o.hp = 500
    hold(g, "p2", D.CLOAK, a)
    hold(g, "p2", D.CLOAK | D.FIRE, a)
    return 500 - o.hp, s, o, g


def test_the_blade_is_deadly_from_behind():
    vest = D.JOBS["rifleman"] and game(1).soldiers["p1"].armour
    assert stab(0.0)[0] == pytest.approx(85 * vest) and stab(1.0)[0] == pytest.approx(85 * vest)
    assert stab(1.2)[0] == pytest.approx(34 * vest) and stab(math.pi)[0] == pytest.approx(34 * vest)
    assert stab(0.0, gap=1.75)[0] == 0 and stab(0.0, a=1.2)[0] == 0  # out of reach, past him
    hurt, s, o, g = stab(0.0)
    assert not s.veiled and s.shown > 55 and s.ammo == 1 and [e[0] for e in told(g, "p1").get("f", ())] == []
    hold(g, "p2", D.FIRE, 0.0, 30 * 2 - 1)
    assert 500 - o.hp == pytest.approx(3 * 85 * vest)  # 1.5 a second


def chases(shows, past=None, a=0.0):
    """He stabs at someone who runs away from him at 4.5 m/s, 1.75 m off by now: just out of reach."""
    g = game(2)
    s = spy(g, x=50, gun="blade")
    o = put(g, "p1", 51.75 - 0.15 * 16, Y, 0.0)
    o.hp, o.past = 500, D.PAST_PEOPLE if past is None else past
    for i in range(16):
        o.x += 0.15
        msg = {"n": s.last + 1, "k": [D.FIRE if i == 15 else D.CLOAK], "a": [a]}
        if shows is not None:
            msg["v"] = g.field.steps + 1 - shows
        g.command("p2", msg)
        g.step(D.DT)
    return o.hp < 500


def test_the_blade_meets_him_where_its_page_showed_him():
    assert not chases(None) and not chases(0) and chases(4)
    assert chases(12)  # someone's page says it is later still: 4 steps back at most, as for shots
    assert D.PAST_PEOPLE == 4 and not chases(12, past=0)
    g = game(2)
    s, o = spy(g, x=50, gun="blade"), put(g, "p1", 51.4, Y, 0.0)
    o.hp, o.past = 500, D.PAST_MOST  # he came back to life here: where he was before doesn't count
    g.field.place(o, (80, 80))
    g.command("p2", {"n": s.last + 1, "k": [D.FIRE], "a": [0.0], "v": max(0, g.field.steps - 12)})
    g.step(D.DT)
    assert o.hp >= 100


def test_the_plasma_bolt_meets_him_where_its_page_showed_him():
    def hit(shows, past=D.PAST_PEOPLE):
        g = game(2)
        s, o = spy(g, gun="plasma", veiled=False), put(g, "p1", 55, Y)
        o.past = past
        for i in range(60):
            if i >= 30:
                o.y += 0.15 if i > 30 else 0.0
            msg = {"n": s.last + 1, "k": [D.FIRE if i >= 20 else 0], "a": [0.0]}
            if shows is not None:
                msg["v"] = max(0, g.field.steps + 1 - shows)
            g.command("p2", msg)
            g.step(D.DT)
            if g.field.shots and not hasattr(g, "fired"):
                g.fired = i
                o.y = Y - 0.15 * max(0, (5 - o.r) / (13 / 30)) + 0.15 * 4  # 4 steps past the line when it is there
        return o.hp < 100
    assert hit(4) and not hit(None)


def test_a_blade_kills_through_the_same_book_and_needs_a_clear_line():
    g = game(2)
    s = spy(g, x=50, gun="blade")
    o = put(g, "p1", 51.3, Y)
    o.hp = 20
    hold(g, "p2", 0)
    v = Viewer("p1")
    g.view_text(v)
    hold(g, "p2", D.FIRE)
    got = json.loads(g.view_text(v))["f"]
    assert not o.alive and s.kills == 1 and ["kill", s.n, o.n, 12] in got and "stab" in [e[0] for e in got]
    g = game(2)
    spy(g, x=50, gun="blade")
    put(g, "p2", 40.45, 45.5)
    o = put(g, "p1", 42.45, 45.5)  # across the wall at x 41
    hold(g, "p2", 0)
    hold(g, "p2", D.FIRE)
    assert o.hp == o.j.health


def test_a_blade_breaks_what_they_built():
    g = game(2)
    put(g, "p1", 20, 50)
    spy(g, x=50, gun="blade")
    b = built(g, "p1", "sensor", 51.5, Y)
    hold(g, "p2", D.FIRE, 0.0, 70)
    assert b.id not in g.field.works.all and not any(s.target for s in g.field.works.all.values())


# ------------------------------------------------------------------ the plasma sniper and its scope
def test_the_plasma_sniper_wants_aiming_first():
    g = game(2)
    put(g, "p1", 20, 50)
    s = spy(g, gun="plasma", veiled=False)
    s.pack.put("smg")  # with the core it would be too much
    s.dress()
    hold(g, "p2", 0, 0.0, 20)
    hold(g, "p2", D.FIRE | D.FWD, 0.0, 17)
    assert not g.field.shots and math.hypot(s.vx, s.vy) == pytest.approx(s.j.top * D.AIM_SLOW, rel=0.01)
    hold(g, "p2", D.FIRE, 0.0, 1)
    (q,) = g.field.shots
    assert q.w.damage == 85 and q.left * 13 / 30 <= 19
    hold(g, "p2", D.FIRE, 0.0, 74)
    assert s.ammo == 4
    hold(g, "p2", D.FIRE, 0.0, 2)
    assert s.ammo == 3


def snipes(x=40.0, a=0.0, out=25.0, steps=50, n=2, **kw):
    g = game(n, **kw)
    put(g, "p1", 20, 90)
    s = spy(g, x=x, gun="plasma", veiled=False)
    for _ in range(steps):
        g.command("p2", {"n": s.last + 1, "k": [D.SCOPE | D.CLOAK | D.FWD], "a": [a], "o": out})
        g.step(D.DT)
    return g, s


def test_through_the_scope_he_sees_further_where_nothing_is_in_the_way_and_nobody_near():
    g, s = snipes()
    assert s.scope == 15 and (s.ox, s.oy) == pytest.approx((25, 0)) and not s.veil and s.x == 40
    me, at = g.soldiers["p1"], lambda x, y: (put(g, "p1", x, y), g.step(D.DT), bool(told(g, "p2").get("e")))[2]
    assert at(75, Y) and at(60, Y + 1) and not at(44, Y)  # 35 m out; 4 m from him
    assert not at(68.5, 45.5) and not at(20, Y)  # behind walls; behind his back
    put(g, "p1", 75, Y)
    hold(g, "p2", 0, 0.0, 40)
    assert s.ox == 0 and not told(g, "p2").get("e") and at(44, Y)
    assert me.alive


def test_only_he_sees_more_and_the_box_is_no_larger():
    texts = []
    for out in (0.0, 25.0):
        g, s = snipes(n=3, teams=[0, 1, 1], out=out)
        put(g, "p1", 75, Y)
        put(g, "p3", 41, Y + 1)
        g.step(D.DT)
        texts.append(json.dumps({k: v for k, v in told(g, "p3").items() if k != "t"}))
    assert texts[0] == texts[1] and '"e"' not in texts[0]
    seen = [x for x in range(41, 84) if (put(g, "p1", x + 0.5, Y), g.step(D.DT), told(g, "p2").get("e"))[2]]
    assert max(seen) - min(seen) <= 2 * (s.half_w + D.VIEW_MARGIN) + 1


def test_the_view_goes_out_no_faster_than_it_may():
    g, s = snipes(steps=0)
    was = (0.0, 0.0)
    for i in range(80):
        g.command("p2", {"n": s.last + 1, "k": [D.SCOPE if i < 60 else 0], "a": [math.pi * (i // 20 % 2)], "o": 9e2})
        g.step(D.DT)
        assert math.hypot(s.ox - was[0], s.oy - was[1]) <= 40 / 30 + 1e-9 and math.hypot(s.ox, s.oy) <= 25 + 1e-9
        was = s.ox, s.oy
    for bad in ("x", None, -1, True, float("nan"), 1e9, [1]):
        g.command("p2", {"n": s.last + 1, "k": [D.SCOPE], "a": [0.0], "o": bad})
        assert s.out == 25


def test_he_hears_that_he_is_hit_while_he_looks_far_away():
    g, s = snipes()
    v = Viewer("p2")
    g.view_text(v)
    g.field.harm(s, 10, 0.0, g.soldiers["p1"], s.x, s.y)
    g.step(D.DT)
    assert [e[3] for e in json.loads(g.view_text(v))["f"] if e[0] == "hit"] == [s.n]


def test_a_scoped_shot_goes_all_the_way():
    g, s = snipes()
    o = put(g, "p1", 74, Y)
    hold(g, "p2", D.SCOPE | D.FIRE, 0.0, 90)
    assert o.hp < o.j.health
    g, s = snipes()
    hold(g, "p2", D.SCOPE | D.FIRE, 0.0, 2)
    assert g.field.shots[0].left >= 34 / 13 * 30 - 1


def test_the_scope_is_for_his_gun_only_and_ends_with_it():
    g, s = snipes()
    hold(g, "p2", D.SCOPE | D.SWAP, 0.0, 30)
    assert s.scope == 0 and s.ox == 0
    g = game(2)
    s = put(g, "p1", 40, Y)
    hold(g, "p1", D.SCOPE | D.FWD, 0.0, 30)
    assert s.scope == 0 and s.x > 41


# ------------------------------------------------------------------ bots
def watch(g, b, seconds, keys=D.CLOAK):
    """When this bot takes the shimmer for somebody, if it does."""
    for i in range(round(seconds * 30)):
        g.soldiers["p2"].energy = 100.0
        hold(g, "p2", keys)
        if any(n >= siege_bots.SHIMMER for n in b.memory.seen):
            return i / 30
    return None


def test_bots_notice_a_shimmer_sometimes_and_late():
    when = []
    for seed in range(24):
        g = game(2, seed)
        spy(g, x=48)
        put(g, "p1", 45, Y, 0.0)
        b = brain(g, "p1")
        g.field.m, b.goal = g.map, None
        s = g.soldiers["p1"]
        found = None
        for i in range(45):
            put(g, "p1", 45, Y, 0.0)
            hold(g, "p2", D.CLOAK)
            if found is None and any(n >= siege_bots.SHIMMER for n in b.memory.seen):
                found = i / 30
        when.append(found)
        assert s.alive
    late = [t for t in when if t is not None]
    assert 4 < len(late) < 24 and min(late) >= D.SHIMMER_STEPS / 30 + D.BOT_SKILL["normal"]["react"] - 0.05


def test_an_invisible_enemy_further_off_changes_nothing_a_bot_does():
    def run(x):
        g = game(2, 4)
        spy(g, x=70)
        put(g, "p1", 40, Y, 0.0)
        brain(g, "p1")
        out = []
        for _ in range(60):
            put(g, "p2", x, Y)
            hold(g, "p2", D.CLOAK)
            s = g.soldiers["p1"]
            out.append((s.x, s.y, s.a, s.keys))
            if abs(s.x - x) < 7:
                break
        return out
    near, none = run(56), run(95)
    assert len(near) > 20 and near == none[:len(near)]


def test_bot_infiltrators_sneak_stab_and_bot_engineers_bring_sensors():
    veiled, blades, sensors, whole = 0, 0, 0, 0
    for seed in range(4):
        g = Game({"soldiers": 16}, random.Random(seed))
        g.begin()
        for _ in range(30 * 100):
            g.step(D.DT)
            veiled += any(s.veiled for s in g.soldiers.values())
            whole += 1
        blades += sum(1 for n in g.news if '"kill"' in str(n)) and sum(s.kills for s in g.soldiers.values() if s.job == "infiltrator")
        sensors += sum("sensor" in str(s.pack.bought) or any(k == "sensor" for k in s.pack.works if s.pack.works[k]) for s in g.soldiers.values() if s.job == "engineer")
        sensors += sum(b.key == "sensor" for b in g.field.works.all.values())
    assert veiled > whole / 10 and blades > 3 and sensors > 0


def test_who_sees_what_is_decided_in_one_place():
    """Only siege_sight.py reads a field or asks for smoke; all others ask `Eyes` (tech, sight to the front, point 10)."""
    from pathlib import Path

    from arcade.games import siege_sight
    for p in Path(siege_sight.__file__).parent.glob("siege*.py"):
        if p.name != "siege_sight.py":
            text = p.read_text()
            assert ".field(" not in text and "hidden(" not in text.replace("def hidden(", "") and ".far(" not in text, p.name

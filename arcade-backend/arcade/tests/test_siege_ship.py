"""The dropship (docs/arcade/nexin-siege.md "Rules: the dropship", its "Done means (7b)"; docs/tech/nexin-siege.md "For step 7b")."""
import json
import math
import random
import time
from pathlib import Path

import pytest

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege import Game
from arcade.games.siege_gear import AMMO, Pack, price
from arcade.games.siege_land import sees
from arcade.games.siege_view import Viewer
from arcade.tools import siege_map_ship

from .test_siege import built
from .test_siege_play import aboard, game, hold, put, told, until
from .timing import perf_scale

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
WALK = D.FWD | D.BACK | D.LEFT | D.RIGHT


def steps(g, n):
    for _ in range(n):
        g.step(D.DT)


def drop(g, *pids):
    """These walk into the pit at once."""
    for p in pids:
        s = aboard(g, p)
        s.gate, s.old = 0, False
        s.x, s.y = g.ship.map.pit[0] + 0.5, g.ship.map.pit[1]
        s.keys = 0


# ------------------------------------------------------------------ the room
def test_the_ships_map_is_the_artists_plan_and_the_page_has_it():
    text = siege_map_ship.text()
    m = siege_map.load(siege_map.SHIP)
    assert (siege_map.FOLDER / siege_map.SHIPS[siege_map.SHIP]).read_text() == text
    assert (PAGE / f"{m.id}.{m.hash}.json").read_text() == text  # an older hash stays, for servers of that time
    assert siege_map.SHIP not in siege_map.MAPS and len(m.starts) == 24
    x, y, r = m.pit
    steps_, feet = m.way((x, y)), 0.5
    for u, v in m.starts:
        assert m.is_haven(u, v) and m.at(int(u), int(v)) == 0 and steps_[int(v) * m.size + int(u)] > 0 and math.hypot(u - x, v - y) > r + 2
        assert m.at(int(u - feet), int(v)) in (0, 2) and math.hypot(u - x, v - y) < 16
    inside = {(i, j) for i in range(x - r - 1, x + r + 1) for j in range(y - r - 1, y + r + 1)}
    assert all(m.at(*c) == 0 for c in inside)  # the collar round it is free
    assert {c for c in range(m.size ** 2) if steps_[c] >= 0} == {c for c in range(m.size ** 2) if m.cells[c] == 0}


def test_aboard_nobody_fights_builds_hides_or_heals():
    g = game(3, teams=[0, 1, 1], stay=True)
    a, b = g.soldiers["p1"], g.soldiers["p2"]
    assert g.shop(a, "job", "engineer") and g.shop(b, "job", "infiltrator") and not g.field.soldiers
    a.x, a.y, b.x, b.y = 20.5, 24.5, 22.5, 24.5
    a.grenades = b.grenades = 3
    everything = D.KEYS & ~WALK
    for k in range(200):
        hold(g, "p1", everything if k % 2 else D.FIRE | D.THROW, 0.0)
        hold(g, "p2", everything if k % 3 else D.CLOAK, 3.14)
        g.command("p1", {"act": "place", "what": "turret-gun", "x": a.x + 2, "y": a.y})
        g.command("p1", {"act": "car"})
    for s in (a, b):
        assert s.hp == s.j.health and s.grenades == 3 and not s.veil and not s.veiled and not s.scope and not s.heal and s.fought < 0
    f = g.ship.field
    assert not (f.shots or f.lobs or f.works.all or f.cars.all or g.field.works.all) and a.pack.works["turret-gun"] == 1
    assert json.loads(g.view_text(Viewer("p1")))["e"][0][0] == b.n  # everybody sees everybody


def test_only_aboard_there_is_a_shop():
    g = game(1, stay=True)
    s = g.soldiers["p1"]
    s.pack.money = 5000
    assert g.shop(s, "buy", ["combat"]) and g.shop(s, "sell", "combat") and g.shop(s, "job", "medic")
    drop(g, "p1")
    steps(g, 1)
    acts = (("buy", ["plate"]), ("sell", "combat"), ("job", "heavy"), ("put", "grenade"), ("take", "vest"), ("fill", None))
    assert s.falls and not any(g.shop(s, *a) for a in acts)  # in the light it is over
    steps(g, D.FALL_STEPS + 1)
    assert not s.aboard and not any(g.shop(s, *a) for a in acts)
    s.hp = 0.1
    g.field.harm(s, 5, 0.0, None, s.x, s.y)
    assert not any(g.shop(s, *a) for a in acts)


# ------------------------------------------------------------------ the pit
def test_from_ten_seconds_after_death_the_pit_takes_you_and_always_as_long():
    g = game(2)
    s, died = put(g, "p1", 29, 31.5), g.field.steps
    s.hp, s.grenades = 0.1, 0
    g.field.harm(s, 5, 0.0, None, s.x, s.y)
    steps(g, D.LIE_STEPS + 1)
    assert s.alive and s.aboard and s.hp == 100 and s.grenades == 2 and 253 <= told(g, "p1")["at"][2] <= 255
    s.x, s.y = 30.5, 30
    steps(g, 250)
    assert not s.falls
    assert until(g, lambda: s.falls, 1) and abs(g.field.steps - died - D.GATE_STEPS) <= 1
    for left in range(D.FALL_STEPS - 1, 0, -1):
        hold(g, "p1", D.FWD)
        assert s.falls == left and s.aboard and (s.x, s.y) == (30.5, 30) and (s.spot is not None) == (left < D.CHOOSE_STEPS)
    steps(g, 1)
    assert not s.aboard and s.alive and g.field.soldiers[s.n] is s and s.n not in g.ship.field.soldiers


def test_at_the_start_it_takes_you_at_once_and_a_heavy_is_there_in_three_seconds():
    for start in range(0, 24, 5):
        g = game(1, stay=True)
        s = g.soldiers["p1"]
        assert g.shop(s, "job", "heavy")
        s.x, s.y = g.ship.map.starts[start]
        n = 0
        while not s.falls:
            hold(g, "p1", D.FWD | D.SPRINT, math.atan2(30 - s.y, 30 - s.x))
            n += 1
            assert n <= 3 * 30, start


def test_you_may_stay_aboard_as_long_as_you_like():
    g = game(1, stay=True)
    steps(g, 60 * 30)
    assert g.soldiers["p1"].aboard


def test_ammo_is_bought_as_you_walk_into_the_pit():
    g = game(1, stay=True)
    s = g.soldiers["p1"]
    s.pack.money, s.ammo, s.spare = 500, 0, 0
    steps(g, 30)
    assert s.ammo == 0
    drop(g, "p1")
    steps(g, 1)
    assert (s.ammo, s.spare, s.pack.spent, s.pack.gun.spare) == (30, 120, 50, 120)


# ------------------------------------------------------------------ where you land
def place_at_random(g, rng):
    ground, n = g.map.floor.reached, g.map.size
    for s in g.soldiers.values():
        while True:
            x, y = rng.randrange(n), rng.randrange(n)
            if ground[y * n + x] and g.map.at(x, y) == 0:
                break
        if s.pid != "p1":
            put(g, s.pid, x + 0.5, y + 0.5)


@pytest.mark.parametrize("bot", [False, True])
def test_nobody_lands_in_sight_or_near_an_enemy(bot):
    g, rng = game(12, teams=[0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3], flags=3), random.Random(5)
    s, used, spent, near = g.soldiers["p1"], {}, [], 0
    lands, f = g.ship.lands, g.field
    assert len(lands.spots) == D.LANDS
    aboard(g, "p1")
    for k in range(500):
        place_at_random(g, rng)
        f.grid.rebuild([o for o in f.bodies.values() if o.alive], 1.0)
        g.ship.teams.clear()
        foes = [o for o in f.soldiers.values() if o.team != s.team]
        t = time.process_time()
        x, y = g.ship._spot(s)
        spent.append(1000 * (time.process_time() - t))
        used[x, y] = used.get((x, y), 0) + 1
        assert not any(sees(f, o, x, y) for o in foes)
        d = min(math.hypot(o.x - x, o.y - y) for o in foes)
        if d < 25:
            near += 1
            assert not [p for p in lands.spots if min(math.hypot(o.x - p[0], o.y - p[1]) for o in foes) >= 25 and lands.fits(f, {0}, *p)]
        assert 20 <= math.hypot(x - 50, y - 50) <= 48 and g.map.base_at(x, y) is None and g.map.at(int(x), int(y)) == 0
    assert len(used) >= 30 and near < 50
    spent.sort()
    assert spent[round(len(spent) * 0.95)] < 1 * perf_scale()


def test_the_rule_shrinks_the_distance_and_keeps_off_turrets_and_flags():
    g = game(3, teams=[0, 1, 1], flags=5)
    lands, rng, s = g.ship.lands, random.Random(2), g.soldiers["p1"]
    aboard(g, "p1")
    for x, y in ((50.5, 56.5), (80, 20)):
        for p in ("p2", "p3"):
            put(g, p, x, y)
        t = built(g, "p2", "turret-gun", 30.5, 30.5)
        seen = {lands.pick(g.field, s, g.mode.flags_at(), [], rng) for _ in range(60)}
        for p in seen:
            assert math.dist(p, (x, y)) >= 25 and math.dist(p, (t.x, t.y)) >= 20 and len(seen) > 5
        g.field.works.raze(t, 1)
    # somebody of another team on his way down counts as if he stood there
    a = lands.pick(g.field, s, [], [], random.Random(7))
    assert all(math.dist(lands.pick(g.field, s, [], [(1, *a)], random.Random(k)), a) >= 25 for k in range(20))


def test_near_the_middle_and_near_your_team_is_likelier():
    g = game(3, teams=[0, 0, 1])
    lands, s = g.ship.lands, aboard(g, "p1")
    put(g, "p3", 50, 50).alive = False
    put(g, "p2", 5, 50).alive = False
    rng, n = random.Random(1), 3000
    at = [lands.pick(g.field, s, [], [], rng) for _ in range(n)]
    inner = [p for p in lands.spots if math.dist(p, (50, 50)) < 34]
    a, b = sum(p in inner for p in at) / len(inner), sum(p not in inner for p in at) / (len(lands.spots) - len(inner))
    assert 1.2 < a / b < 1.7
    g.soldiers["p2"].alive = True
    at = [lands.pick(g.field, s, [], [], rng) for _ in range(n)]
    close = [p for p in lands.spots if math.dist(p, (5, 50)) < 55]
    far = [p for p in lands.spots if math.dist(p, (5, 50)) > 66]
    a, b = sum(p in close for p in at) / len(close), sum(p in far for p in at) / max(1, len(far))
    assert 2 < a / b < 4.5


def test_a_team_that_goes_in_together_lands_together_and_others_apart():
    g = game(6, teams=[0, 0, 0, 1, 1, 2], stay=True)
    drop(g, "p1", "p2", "p4")
    steps(g, 8 * 30)
    drop(g, "p3", "p5", "p6")
    a, b, c, d, e, f = g.soldiers.values()
    first = (a.x, a.y), (d.x, d.y)
    steps(g, D.FALL_STEPS + 1)
    assert math.dist((a.x, a.y), (b.x, b.y)) <= 12 and math.dist(first[0], (c.x, c.y)) <= 6.1 and math.dist(first[1], (e.x, e.y)) <= 6.1
    assert math.dist((a.x, a.y), (d.x, d.y)) >= 25 and min(math.dist((f.x, f.y), (o.x, o.y)) for o in (a, b, c, d, e)) >= 25
    steps(g, 20 * 30)
    alone = []
    for _ in range(6):
        steps(g, 11 * 30)
        drop(g, "p3")
        steps(g, D.FALL_STEPS + 1)
        alone.append(math.dist((a.x, a.y), (c.x, c.y)))
    assert max(alone) > 8


def test_an_enemy_where_the_team_landed_sends_the_next_one_elsewhere():
    g = game(3, teams=[0, 0, 1])
    drop(g, "p1")
    steps(g, D.FALL_STEPS + 1)
    a, b = g.soldiers["p1"], g.soldiers["p2"]
    put(g, "p3", a.x, a.y)
    drop(g, "p2")
    steps(g, D.FALL_STEPS + 1)
    assert math.dist((a.x, a.y), (b.x, b.y)) >= 25


def test_forty_at_once_all_land_in_time_and_apart():
    g = game(24, teams=[i // 3 for i in range(24)], stay=True, soldiers=24)
    for i in range(16):
        g.add_bot(100 + i // 3)
    g.fill = 0
    drop(g, *list(g.soldiers))
    for b in g.brains.values():
        b.shop_at = None
    steps(g, D.FALL_STEPS + 1)
    assert len(g.soldiers) == 40 and len(g.field.soldiers) == 40
    for s in g.field.soldiers.values():
        assert not any(o.team != s.team and sees(g.field, o, s.x, s.y) for o in g.field.soldiers.values())


# ------------------------------------------------------------------ what its page is told
def test_aboard_an_update_tells_nothing_of_the_battle():
    """Two battles that are public the same: the same updates, to the byte; and the other way round."""
    for where in ("aboard", "ashore"):
        texts = []
        for k in range(2):
            g = game(5, teams=[0, 0, 0, 1, 1], seed=3)
            g.mode.unlock = 9999
            aboard(g, "p1").old = False
            aboard(g, "p4").old = False
            put(g, "p2", 29, 31.5)
            g.soldiers["p3"].old = False
            if where == "aboard":  # the battle differs
                put(g, "p3", *((60, 50) if k else (29, 40)))
                put(g, "p5", *((31, 31.5) if k else (80, 80)))
                v = Viewer("p1")
                if k:
                    built(g, "p2", "turret-gun", 33.5, 31.5)
            else:  # the ship differs
                put(g, "p3", 60, 50)
                put(g, "p5", 80, 80)
                g.soldiers["p1"].x = 20 + 8 * k
                g.soldiers["p4"].x = 41 - 3 * k
                v = Viewer("p2")
            out = []
            for i in range(60):
                if where == "aboard" and k:
                    hold(g, "p5", D.LEFT, 3.1)
                    g.field.soldiers[g.soldiers["p3"].n].hp = 60
                    g.field.tell("boom", 29, 31.5, r=300)
                else:
                    g.step(D.DT)
                out.append(g.view_text(v, True))
            texts.append(out)
        assert texts[0] == texts[1]
        last = json.loads(texts[0][-1])
        if where == "aboard":
            assert not set(last) & set("bcqrh") and "g" not in last and [q[0] for q in last["e"]] == [4] and last["at"][:2] == [3, 1]
        else:
            assert last["g"] == [1] and [q[0] for q in last["t"]] == [3]  # a team-mate aboard: that he is, not where


def test_a_landing_looks_the_same_in_every_case():
    """The message of a landing tells where, and nothing about why there."""
    shapes = set()
    for crowd_ in (0, 9):
        g = game(2 + crowd_, teams=[0, 1, *range(2, 2 + crowd_)])
        g.command("p1", {"n": 0, "k": [0], "a": [0.0], "area": g.soldiers["p1"].area})
        drop(g, "p1")
        v, said = Viewer("p1"), []
        for _ in range(D.FALL_STEPS + 3):
            g.step(D.DT)
            said.append(json.loads(g.view_text(v, True)))
        falls = [u["at"] for u in said]
        assert [a[3] for a in falls[:D.FALL_STEPS]] == list(range(D.FALL_STEPS, 0, -1)) and [a[1] for a in falls] == [1] * D.FALL_STEPS + [0] * 3
        shapes.add(tuple(sorted(said[D.FALL_STEPS])))
        for u in said[:D.FALL_STEPS]:
            assert u["me"][2:4] == [30500, 30000]
    assert len({s - {"m", "k", "e"} for s in map(frozenset, shapes)}) == 1


def test_a_new_area_forgets_what_the_page_sent_and_knew():
    g = game(3, teams=[0, 0, 1])
    s = put(g, "p1", 29, 31.5)
    b = built(g, "p2", "turret-gun", 33.5, 31.5)
    v = Viewer("p1")
    assert len(json.loads(g.view_text(v))["q"]) == 1 and "q" not in json.loads(g.view_text(v))
    g.command("p1", {"n": 5, "k": [D.FWD] * 4, "a": [0.0] * 4, "area": s.area})
    was = s.area
    g.ship.take(s, False)
    assert s.area == was + 1 and not s.queue
    assert "q" not in json.loads(g.view_text(v))
    g.command("p1", {"n": 9, "k": [D.FWD] * 2, "a": [0.0] * 2, "area": was})
    assert not s.queue and not s.old
    g.command("p1", {"n": 11, "k": [D.FWD] * 2, "a": [0.0] * 2, "area": s.area})
    assert len(s.queue) == 2
    drop(g, "p1")
    steps(g, D.FALL_STEPS + 1)
    assert json.loads(g.view_text(v))["q"][0][0] > 1 and b.alive  # told again, under a new number


def test_many_built_things_come_in_several_updates():
    g = game(2, teams=[0, 0])
    w, s = g.field.works, g.soldiers["p2"]
    w.step = lambda: None
    from arcade.games.siege_works import Built
    cells = [(x, y) for y in range(20, 40) for x in range(20, 40) if g.map.at(x, y) == 0][:180]
    for c in cells:
        b = Built(g.field.next_id(), "sensor", s, 0, (c,), 0.0, False)
        w.all[b.id] = b
    v, got = Viewer("p1"), []
    for _ in range(3):
        text = g.view_text(v)
        assert len(text) < 8192
        got.append(len(json.loads(text).get("q", [])))
    assert got == [100, len(w.all) - 100, 0]


def test_48_aboard_fit_in_small_updates():
    g = game(24, teams=[i // 6 for i in range(24)], stay=True)
    for i in range(24):
        g.add_bot(100 + i // 3)
    views, sizes = {p: Viewer(p) for p in g.soldiers if p not in g.bots}, []
    for p in g.soldiers:
        aboard(g, p).old = False
        g.soldiers[p].gate = 1 << 30
    for _ in range(30):
        g.step(D.DT)
        sizes += [len(g.view_text(v, True)) for v in views.values()]
    sizes.sort()
    assert len(g.ship.field.soldiers) == 48 and sizes[int(len(sizes) * 0.95)] < 4096 and sizes[-1] < 8192


# ------------------------------------------------------------------ going up alive
def test_going_up_takes_five_still_seconds_and_health_comes_back():
    g = game(2)
    s = put(g, "p1", 29, 31.5)
    s.hp, s.grenades, s.pack.kits = 40, 1, 0
    g.command("p1", {"act": "up"})
    v = Viewer("p2")
    put(g, "p2", 29, 40)
    steps(g, 100)
    assert s.rises == 50 and told(g, "p1")["at"][4] == 50 and not s.aboard
    assert json.loads(g.view_text(v)).get("l") == [[28, 32]]  # heard within 12 m, to 2 m
    put(g, "p2", 29, 44)
    assert "l" not in json.loads(g.view_text(v))
    steps(g, 50)
    assert s.aboard and s.hp == 100 and s.grenades == 1  # nothing new for nothing
    assert told(g, "p1")["at"][2] == D.GATE_STEPS - 1 or told(g, "p1")["at"][2] == D.GATE_STEPS


@pytest.mark.parametrize("how", ["walk", "harm", "fire", "throw"])
def test_walking_harm_or_firing_breaks_it_off(how):
    g = game(2)
    s = put(g, "p1", 29, 31.5)
    g.command("p1", {"act": "up"})
    steps(g, 100)
    if how == "harm":
        g.field.harm(s, 1, 0.0, None, s.x, s.y)
    else:
        hold(g, "p1", {"walk": D.LEFT, "fire": D.FIRE, "throw": D.THROW}[how])
    hold(g, "p1", 0, steps=3)
    assert not s.rises and s.alive and not s.aboard
    g.command("p1", {"act": "up"})
    assert bool(s.rises) == (how == "walk")  # the others: not within 15 s
    if how != "walk":
        assert s.paid[-1][1:] == ("no", "ship_fight") and 430 < told(g, "p1")["at"][5] <= 450
        hold(g, "p1", 0, steps=450)
        g.command("p1", {"act": "up"})
        assert s.rises


def test_not_with_a_flag_not_from_a_seat_and_nobody_goes_up_unseen():
    g = game(2, flags=1)
    g.mode.unlock = 0
    flag = g.mode.flags[0]
    s = put(g, "p1", flag.x, flag.y)
    steps(g, 2)
    assert flag.by is s
    g.command("p1", {"act": "up"})
    assert not s.rises and s.paid[-1][2] == "ship_flag"
    s = aboard(g, "p2")
    assert g.shop(s, "job", "infiltrator")
    put(g, "p2", 29, 31.5)
    hold(g, "p2", D.CLOAK, steps=60)
    assert s.veiled
    g.command("p2", {"act": "up"})
    for _ in range(140):
        hold(g, "p2", D.CLOAK)
        assert not s.veiled and s.rises
    assert told(g, "p2")["t" if False else "me"][1] == 1


def test_his_own_turret_does_not_keep_him_and_outlives_his_stay_aboard():
    g = game(3, teams=[0, 1, 1])
    s, foe = g.soldiers["p1"], put(g, "p2", 36, 31.5)
    b = built(g, "p1", "turret-gun", 33.5, 31.5)
    aboard(g, "p1")
    g.shop(s, "job", "engineer")
    put(g, "p1", 29, 31.5)
    until(g, lambda: foe.hp < 100, 3)
    assert foe.hp < 100 and not g.ship.wait(s)
    aboard(g, "p1")
    steps(g, 70 * 30)
    assert b.alive


def test_ten_thousand_trips_bring_nothing_for_nothing():
    """Up and down again, other classes and things used in between, no death: no free thing comes twice, and no money."""
    rng = random.Random(4)
    for _ in range(100):
        p = Pack("rifleman")
        p.auto, p.money = False, 0.0
        seen = {"grenade": 0, "medkit": 0, "turret-gun": 0}
        mags, had = {}, 0
        first = {"grenade": 2, "medkit": 2, "turret-gun": 1}
        p.back()
        for _ in range(100):
            for _ in range(rng.randrange(3)):
                p.set_job(rng.choice(list(D.JOBS)))
                p.refill()
            p.down()
            assert p.grenades + seen["grenade"] <= first["grenade"] and p.kits + seen["medkit"] <= first["medkit"], (p.job, seen)
            assert p.works["turret-gun"] + seen["turret-gun"] <= 1
            for k, g in p.guns.items():
                now = max(0, g.spare) + (g.ammo if g.w.spare_kg else 0)
                assert now <= mags.get(k, 1 << 30)
                mags[k] = now
            if p.grenades and rng.random() < 0.3:
                p.grenades -= 1
                seen["grenade"] += 1
            if p.kits and rng.random() < 0.3:
                p.kits -= 1
                seen["medkit"] += 1
            if p.count("turret-gun") and rng.random() < 0.3:
                p.use("turret-gun")
                seen["turret-gun"] += 1
            if rng.random() < 0.3:
                p.gun.ammo = rng.randrange(p.gun.ammo + 1)
            p.up()
            had += p.money
        assert had == 0


# ------------------------------------------------------------------ selling
def test_selling_gives_half_back_and_the_start_kit_in_its_place():
    g = game(1, stay=True)
    s = g.soldiers["p1"]
    s.pack.money = 2000
    assert g.shop(s, "buy", ["battle", "plate", "shotgun", "grenade", "medkit", "ammo-battle"])
    was = s.money
    assert was == 2000 - sum(map(price, ("battle", "plate", "shotgun", "grenade", "medkit", "ammo-battle")))
    assert s.pack.told()[10] == {"battle": 1, "plate": 1, "shotgun": 1, "grenade": 1, "medkit": 1, "ammo-battle": 1}
    for k in ("battle", "plate", "shotgun", "grenade", "medkit"):
        assert g.shop(s, "sell", k) and not g.shop(s, "sell", k)
        was += int(price(k) / 2)
        assert s.money == was
    assert s.pack.carried == ["rifle", "pistol"] and s.pack.armour == "vest" and s.grenades == 2 and s.pack.kits == 0
    for k in ("rifle", "vest", "pistol", "grenade", "ammo-rifle", "ammo-battle", None, 7, ["plate"], "nonsense"):
        assert not g.shop(s, "sell", k)
    assert g.shop(s, "buy", ["battle"]) and g.shop(s, "sell", "ammo-battle")  # its magazine was kept with it


def test_what_is_free_is_used_up_first_and_never_sold():
    p = Pack("rifleman")
    assert p.buy("grenade") and p.grenades == 3 and p.sold() == {"grenade": 1}
    p.grenades -= 2
    assert p.sold() == {"grenade": 1}
    p.grenades -= 1
    assert p.sold() == {}
    p.back()
    assert p.grenades == 2 and p.sold() == {} and not p.sell("grenade")


def test_the_energy_core_goes_for_50_once_no_energy_gun_is_left():
    p = Pack("rifleman")
    p.money = 1000
    assert p.buy("plasma-rifle") and D.CORE not in p.sold() and not p.sell(D.CORE)
    was = p.money
    assert p.sell("plasma-rifle") and p.carried[0] == "rifle" and p.sell(D.CORE) and p.money == was + int(price("plasma-rifle") / 2) + 50 and not p.bought


def test_standard_spares_come_once_a_match_with_each_gun():
    p = Pack("rifleman")
    p.money = 5000
    assert p.buy("battle")
    p.guns["battle"].spare = 0
    assert p.sell("battle") and p.buy("battle") and p.guns["battle"].spare == 0
    p.back()
    assert p.guns["battle"].spare == 0


def test_an_order_is_done_once():
    g = game(1, stay=True)
    s = g.soldiers["p1"]
    s.pack.money = 1000
    for i, n in ((1, 1), (1, 1), (3, 2), (2, 2), (-4, 2), (3, 2), (True, 2), ("9", 2), (4, 3)):
        g.command("p1", {"act": "buy", "what": ["medkit"], "i": i})
        assert s.pack.kits == n, i
    assert s.pack.told()[11] == 4
    g.set_connected("p1", False)
    g.set_connected("p1", True)
    g.command("p1", {"act": "buy", "what": ["medkit"], "i": 4})
    assert s.pack.kits == 3 and told(g, "p1")["w"][11] == 4


def worth(p) -> float:
    return sum(n * price(k) for k, n in {**p.paid, **dict.fromkeys(p.bought, 1)}.items())


def test_ten_thousand_random_orders_never_bring_more_than_was_paid():
    """Money and half of what he still has of what he paid for never come to more than what he earned."""
    rng = random.Random(8)
    for n in range(20):
        g = game(1, seed=n, stay=True)
        s, sent, earned = g.soldiers["p1"], 0, float(D.MONEY)
        things = [*D.WEAPONS, *D.ARMOUR, *AMMO, *D.ITEMS, *D.BUILDS, D.CORE]
        for _ in range(500):
            p, was = s.pack, s.pack.money + worth(s.pack) / 2
            act = rng.choices(("buy", "sell", "take", "put", "job", "fill", "die", "go", "use", "back", "pay"), (9, 9, 2, 2, 2, 1, 1, 1, 3, 1, 1))[0]
            if act in ("buy", "sell", "take", "put", "job", "fill"):
                what = rng.choice(list(D.JOBS)) if act == "job" else rng.choice(sorted(p.sold()) or things) if act == "sell" and rng.random() < 0.7 else rng.choice(things)
                sent += rng.choice((1, 1, 1, 0, -1))
                g.command("p1", {"act": act, "what": [what] * rng.randrange(1, 4) if act == "buy" else what, "i": sent})
            elif act == "die":
                aboard(g, "p1")
                g.ship.take(s)
            elif act == "go":
                put(g, "p1", 29, 31.5)
            elif act == "back":
                s.stow()
                p.up()
                aboard(g, "p1")
            elif act == "pay":
                p.money += 200
                was += 200
                earned += 200
            else:
                s.grenades, p.kits = max(0, s.grenades - 1), max(0, p.kits - 1)
                s.ammo, s.spare = s.ammo // 2, s.spare - rng.randrange(s.spare + 1) if s.spare > 0 else s.spare
                if p.count("turret-gun"):
                    p.use("turret-gun")
                s.stow()
            assert s.pack.money + worth(s.pack) / 2 <= was + 1e-6, act
            assert s.pack.money + worth(s.pack) / 2 <= earned + 1e-6 and s.pack.money >= 0
            assert all(c <= max(s.pack.whole(k), 0) for k, c in s.pack.sold().items() if k in s.pack.paid)


# ------------------------------------------------------------------ pages of before the dropship
def test_an_older_page_shops_while_it_is_dead_and_lands_by_itself():
    g = game(2, stay=True)
    s, v = g.soldiers["p1"], Viewer("p1")
    g.command("p1", {"n": 0, "k": [D.FWD, D.FWD], "a": [0.0, 0.0]})
    g.step(D.DT)
    u = json.loads(g.view_text(v))
    assert s.old and u["me"][1] == 0 and u["me"][10] == 150 + 30 - 1 and not set(u) & {"at", "t", "e", "g"}
    g.command("p1", {"act": "pad", "to": 2})
    g.command("p1", {"act": "buy", "what": ["combat"]})
    assert json.loads(g.view_text(v))["w"][1] == 1
    assert until(g, lambda: not s.aboard, 6.1)
    u = json.loads(g.view_text(v))
    assert u["me"][1] == 1 and u["me"][2] == round(s.x * 1000)
    g.command("p1", {"n": 2, "k": [D.LEFT, D.LEFT], "a": [0.0, 0.0]})
    x = s.x, s.y
    steps(g, 5)
    assert (s.x, s.y) != x
    at = s.x, s.y
    s.hp = 0.1
    g.field.harm(s, 5, 0.0, None, s.x, s.y)
    steps(g, D.LIE_STEPS + 5)
    u = json.loads(g.view_text(v))
    assert s.aboard and u["me"][1] == 0 and 250 < u["me"][10] <= 300 and u["me"][2:4] == [round(at[0] * 1000), round(at[1] * 1000)]
    assert until(g, lambda: not s.aboard, 10)


# ------------------------------------------------------------------ bots
def test_bots_shop_walk_into_the_pit_and_land_with_their_team():
    g = game(1, stay=True, soldiers=13)
    landed = set()
    for _ in range(12 * 30):
        g.step(D.DT)
        landed |= {s.pid for s in g.field.soldiers.values()}
    assert landed == g.bots
    assert any(g.soldiers[p].pack.bought for p in g.bots) and g.soldiers["p1"].aboard
    assert all(b.area == b.s.area for b in g.brains.values() if not b.s.aboard)


def test_a_bot_without_ammo_goes_up_by_the_same_rule():
    from .test_siege_gear import drained
    g, b = drained(200)
    s = b.s
    for o in g.brains.values():
        if o is not b:
            put(g, o.s.pid, 2, 2).alive = False
            o.s.back = 1e9
    put(g, "p1", 3, 3)
    assert until(g, lambda: s.rises, 3) and until(g, lambda: s.aboard, 5.5)
    assert until(g, lambda: not s.aboard, 20) and s.pack.guns["rifle"].spare > 0
    b.s.fought = g.field.steps
    b.up_at = 0.0
    s.pack.money = 5000
    steps(g, 14 * 30)
    assert not s.rises  # not within 15 s


def test_a_bot_goes_up_to_buy_at_most_every_two_minutes():
    g = game(1, soldiers=12)
    b = next(iter(g.brains.values()))
    b.s.pack.money, b.goal, b.foe = 5000, None, None
    assert b.leaves(10.0) and not b.leaves(11.0) and not b.leaves(129.0) and b.leaves(131.0)
    b.s.pack.money = 0
    assert not b.leaves(500.0)
    b.s.pack.money, b.foe = 5000, 3
    assert not b.leaves(1000.0)


def test_a_hurt_bot_goes_to_its_medic_or_out_of_sight_and_not_for_ever():
    g = game(1, soldiers=12)
    b = next(b for b in g.brains.values() if not b.s.j.tool)
    mate = next(o for o in g.soldiers.values() if o.team == b.s.team and o is not b.s)
    for o in list(g.soldiers.values()):
        if o not in (b.s, mate):
            put(g, o.pid, 2, 2).alive = False
    put(g, mate.pid, 60, 20)
    if mate.j.tool:
        aboard(g, mate.pid)
        g.shop(mate, "job", "rifleman")
        put(g, mate.pid, 60, 20)
    s = put(g, b.s.pid, 50.5, 20)
    s.hp, s.pack.kits = 20, 0
    b.again = 0.0
    b.memory.saw(99, 50.0, 50.5, 30.0, 0.0, 0.0, first=40.0, safe=False)
    b._see = lambda field, t: setattr(b, "foe", 99)
    b.think(g.field, 50.0, None)
    assert b.hides == (b.refuge is not None)
    if b.refuge:
        assert not g.field.clear(50.5, 30.0, b.refuge.x, b.refuge.y)
    aboard(g, mate.pid)
    assert g.shop(mate, "job", "medic")
    put(g, mate.pid, 60, 20)
    b.again, b.hides = 0.0, False
    b.think(g.field, 50.0, None)
    assert b.hides and (b.refuge.x, b.refuge.y) == (60, 20)
    b.think(g.field, 61.0, None)
    assert not b.hides and b.again > 61

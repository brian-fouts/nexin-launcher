"""Nexin Tanks: when bots come, where they go, what they may do, and that they build a city and defend it."""
import math
import random
import time

import pytest

from arcade.games import tanks_bots, tanks_mayor
from arcade.games import tanks_data as D
from arcade.games.tanks import MENU, Game
from arcade.games.tanks_nav import FAR


def start(seed=1, build=True):
    """One person with a city at site 0, who has placed a house."""
    g = Game({}, random.Random(seed))
    g.add_player("ann", "Ann")
    g.command("ann", {"act": "start", "site": 0})
    if build:
        house(g)
    return g


def house(g):
    cx, cy = g.map.sites[0][:2]
    g.command("ann", {"act": "build", "kind": "house", "item": None, "x": cx + 7, "y": cy - 3})
    assert g.cities[0].count("house") == 1


def run(g, seconds, each=None):
    for i in range(round(seconds * D.TICK)):
        if i % 600 == 0:
            for p in list(g.players.values()):
                if p.pid not in g.bots:
                    g.command(p.pid, {"act": "here"})
        g.step(D.DT)
        if each:
            each()


@pytest.fixture(scope="module")
def played():
    """Four and a half minutes with one idle person, before rivals come for the city nobody defends, and what was true at every step."""
    g = start(3)
    seen = {"teams": 0, "most": 0, "ann": set(), "bots": [], "ms": []}

    def each():
        seen["teams"] = max(seen["teams"], len(g.teams))
        seen["most"] = max(seen["most"], *(len(g._of(t)) for t in g.teams))
        p = g.players["ann"]
        seen["ann"].add((p.keys, sum(p.bag.values()), p.score))
        seen["bots"].append(len(g.bots))
    run(g, 270, each)
    return g, seen


# ------------------------------------------------------------------ coming
def test_no_bot_comes_before_a_person_has_placed_a_building():
    g = start(build=False)
    run(g, 60)
    assert not g.bots
    house(g)
    run(g, 20)
    assert 2 <= len(g.bots) <= 7  # one at a time, a few seconds apart


def test_one_person_gets_eleven_bots_in_three_full_cities_and_the_last_site_stays_free(played):
    g, seen = played
    assert len(g.bots) == 11 and seen["teams"] == 3 and seen["most"] == D.PER_CITY
    assert [len(g._of(t)) for t in g.teams] == [4, 4, 4]
    assert all(b <= a + 1 for a, b in zip(seen["bots"], seen["bots"][1:]))


def test_a_mayor_can_keep_bots_out_and_only_the_mayor():
    g = start()
    g.command("ann", {"act": "bots", "yes": False})
    run(g, 90)
    assert len(g._of(0)) == 1 and len(g.teams) == 3 and len(g.bots) == 8
    assert not any(p.team == MENU for p in g.players.values())
    g.command("ann", {"act": "bots", "yes": True})
    g.command(next(iter(g.bots)), {"act": "bots", "yes": False})
    assert g.teams[0].bots_ok
    run(g, 40)
    assert len(g._of(0)) == 4


def test_a_full_house_of_bots_never_keeps_a_person_out_of_the_game(played):
    g, _ = played
    assert g.add_player("bo", "Bo")
    g.command("bo", {"act": "start", "site": next(i for i in range(4) if i not in g.teams)})
    assert g.players["bo"].team >= 0
    g.command("bo", {"act": "leave"})


# ------------------------------------------------------------------ never for a person
def test_nobody_plays_for_a_person_who_stands_still(played):
    g, seen = played
    assert {(k, n) for k, n, _ in seen["ann"]} == {(0, 0)}  # not a key pressed, nothing picked up
    assert g.cities[0].count("house") <= 1 and not g.cities[0].known  # and nothing built or researched with their coins
    assert g.teams[0].mayor == g.players["ann"].n or g.players["ann"].tank is None


def test_a_bot_that_holds_the_post_for_people_spends_nothing_and_gives_it_back():
    g = start()
    run(g, 60)
    ann = g.players["ann"]
    before = len(g.cities[0].buildings)
    g._hurt(ann, 500, 0, -1)
    g.step(D.DT)
    m = g._by_n(g.teams[0].mayor)
    assert m.pid in g.bots and g.teams[0].successor == ann.n
    run(g, 8)
    assert len(g.cities[0].buildings) == before and ann.tank is None
    run(g, 12)
    assert ann.tank and g.teams[0].mayor == ann.n


def test_a_person_who_asks_a_bot_city_is_let_in_and_becomes_mayor(played):
    g, _ = played
    team = next(t for t in g.teams if t != 0)
    q = g._of(team)[-1]
    g._to_menu(q, None)  # a free place
    g.ai.brains[q.pid].menu_at = g.t + 99
    assert g.add_player("cy", "Cy")
    g.command("cy", {"act": "ask", "team": team})
    run(g, 3)
    cy = g.players["cy"]
    assert cy.team == team and g.teams[team].mayor == cy.n


def test_bots_who_lost_their_city_wait_before_they_start_again_and_leave_its_ground_alone():
    g = start(7)
    run(g, 60)
    team = next(t for t in g.teams if t != 0)
    lost = [q.pid for q in g._of(team)]
    g._fall(team, "orbed")
    run(g, 12)
    assert all(g.players[q].team == MENU for q in lost)
    run(g, 30)
    assert all(g.players[q].team not in (MENU, team) for q in lost)
    assert team not in g.teams and len(g.teams) == 3


# ------------------------------------------------------------------ cities
def test_bot_mayors_build_their_drawn_city_with_turrets_before_it_can_be_orbed(played):
    g, _ = played
    for t in (t for t in g.teams if t != 0):
        c, plan, _ = g.ai.city(t)
        n = len(c.buildings)
        assert plan and n >= 13, n
        have = {(b.kind, b.item, b.x, b.y) for b in c.buildings.values()}
        assert have <= {tuple(b) for b in plan["build"]} | {(b.kind, b.item, b.x, b.y) for b in list(c.buildings.values())[:2]}
        assert g.field.count(t, "turret") >= plan["first"]
        spots = {(x, y) for _, x, y in plan["turrets"]}
        assert all((q.x, q.y) in spots for q in g.field.things.values() if q.kind == "turret" and q.team == t)


def test_no_orbable_city_without_its_first_turrets():
    g = start()
    c = g.cities[0]
    c.coins, c.known = 1e6, set(D.ITEMS)
    assert tanks_mayor.opens(c, "factory", "orb") and not tanks_mayor.opens(c, "research", "orb")
    while len(c.buildings) < D.ORBABLE:
        i = len(c.buildings)
        c.buildings[1000 + i] = type(c.centre)(1000 + i, "house" if i % 3 else "factory", None if i % 3 else tanks_mayor.ORDER[i // 3], 60 + 6 * i, 40)
    w = tanks_mayor.wanted(c, None)
    assert tanks_mayor.opens(c, *w[:2]) and not c.orbable
    c.coins = tanks_mayor.RICH - 1
    assert tanks_mayor.next_building(c, None, 0) is None and tanks_mayor.next_building(c, None, 6)
    c.coins = tanks_mayor.RICH  # its turrets may be shot down as fast as it places them: it doesn't wait for ever
    assert tanks_mayor.next_building(c, None, 0)


def test_a_mayor_passes_over_what_still_waits_for_research():
    g = start()
    c = g.cities[0]
    c.coins, c.known = 5000, {"laser"}
    x, y = c.site[0], c.site[1]
    plan = {"first": 0, "build": [("factory", "orb", x + 20, y), ("house", None, x + 30, y), ("house", None, x + 40, y)]}
    assert tanks_mayor.next_building(c, plan, 0) == ("house", None, x + 30, y)


def test_a_bot_mayor_without_income_gives_up_research_that_has_no_factory(monkeypatch):
    monkeypatch.setattr(D, "UPKEEP", 2.0)  # dear enough for a loss
    g = start()
    c = g.cities[0]
    assert tanks_mayor.burden(c) is None
    for i, item in enumerate(D.ITEMS[:6]):
        c.buildings[1000 + i] = type(c.centre)(1000 + i, "research", item, 60 + 6 * i, 40)
        c.buildings[1000 + i].housed = True
    c.coins = 0
    assert c.income < 0 and tanks_mayor.burden(c).kind == "research"


def test_raiders_go_home_when_a_new_city_rises_where_they_destroyed_one():
    g = start(5)
    run(g, 30)
    ann = g.players["ann"]
    b = next(p for p in g.players.values() if p.pid in g.bots and p.team not in (ann.team, -1) and g.teams[p.team].mayor != p.n)
    brain = g.ai.brains[b.pid]
    b.bag["laser"] = 1
    b.tank[:] = [ann.tank[0] + 8, ann.tank[1] + 3, math.pi, 0.0]
    brain.job, brain.until = ("raid", ann.team), g.t + 200
    hp = ann.hp
    run(g, 12)
    assert ann.tank and ann.hp == hp and (not brain.job or brain.job[0] != "raid")
    g.cities[ann.team].born = -999.0  # an old city gets no such mercy
    b.tank[:] = [ann.tank[0] + 8, ann.tank[1] + 3, math.pi, 0.0]
    run(g, 6)
    assert ann.tank is None or ann.hp < hp


# ------------------------------------------------------------------ eyes and ways
def test_a_bot_only_knows_of_rivals_what_was_on_its_own_screen(monkeypatch):
    monkeypatch.setattr(tanks_bots, "PEACE", 40.0)  # raids start sooner
    g = start(5)
    ok, edge = [], D.VIEW_PAD + 5  # the middle of a building whose edge is in the strip a page is sent beyond its screen

    def each():
        for pid, b in g.ai.brains.items():
            p = g.players.get(pid)
            if p and p.tank and p.team >= 0 and b.known:
                new = set(b.known) - set(getattr(b, "was", ()))
                b.was = set(b.known)
                for i in new:
                    r = b.known[i]
                    x, y = g.ai._mid(r)
                    ok.append(abs(x - p.tank[0]) <= p.wide / 2 + edge and abs(y - p.tank[1]) <= p.high / 2 + edge)
                    q = g.field.things.get(i)
                    assert q is None or q.kind not in ("mine", "dfg")  # hidden things stay hidden
    run(g, 300, each)
    assert ok and all(ok)


def test_the_chart_leads_from_every_site_to_every_other():
    g = start()
    nav = g.ai.nav
    for _ in range(4000):
        nav.step()
    assert nav.ready
    for a in range(4):
        for b in range(4):
            c = nav.cell(*g.map.sites[a][:2])
            assert nav.charts[b][c] != FAR
            steps = 0
            while nav.charts[b][c] > 2 and steps < 60:
                c, steps = nav.ahead(b, c, 24), steps + 1
            assert nav.charts[b][c] <= 2, (a, b)


def test_a_search_goes_round_what_is_in_the_way_and_stays_out_of_the_corners():
    g = start()
    nav = g.ai.nav
    while not nav.ready:
        nav.step()
    cx, cy = g.map.sites[0][:2]
    a, b = nav.cell(cx - 8, cy + 10), nav.cell(cx + 8, cy + 10)
    wall = {nav.cell(cx, cy + 10 + 2 * i) for i in range(-2, 3)}
    got = []
    nav.search(a, b, wall, {}, got.append)
    while nav.jobs:
        nav.step()
    way = got[0]
    assert way[0] == a and way[-1] == b and not wall & set(way)
    for p, q in zip(way, way[1:]):
        d = q - p
        assert abs(d) in (1, nav.n, nav.n + 1, nav.n - 1)


def test_the_page_can_not_choose_an_exact_place():
    g = start(build=False)
    p = g.players["ann"]
    p.bag["base"] = 1
    p.tank[:] = [g.map.sites[0][0] + 0.0, g.map.sites[0][1] + 8.0, math.pi / 2, 0.0]
    g.command("ann", {"act": "use", "item": "base", "at": [p.tank[0] + 0.3, p.tank[1] + 3.0]})
    t = next(q for q in g.field.things.values() if q.kind == "turret")
    assert (t.x, t.y) == (round(p.tank[0], 2), round(p.tank[1] + 2.7, 2))


def test_eleven_bots_leave_most_of_a_step_free():
    """The middle step, so that a busy machine doesn't fail it: a step is 33 ms; on the cluster a core is some 3 times slower."""
    g = start(2)
    run(g, 150)
    ms = []
    for _ in range(600):
        a = time.perf_counter()
        g.step(D.DT)
        ms.append((time.perf_counter() - a) * 1000)
    assert len(g.bots) == 11 and sorted(ms)[300] < 5, sorted(ms)[300]


def test_bot_names_say_that_they_are_bots():
    g = start()
    run(g, 60)
    names = [g.players[b].name for b in g.bots]
    assert all(n.endswith("(bot)") for n in names) and len(set(names)) == len(names)
    assert len(tanks_bots.NAMES) >= 14


def test_a_bot_without_a_gun_neither_fights_nor_raids():
    g = start()
    run(g, 20)
    pid, b = next((q, b) for q, b in g.ai.brains.items() if g.players[q].tank and g.players[q].team != 0)
    p, foe = g.players[pid], g.players["ann"]
    p.bag.clear()
    foe.tank[:] = [p.tank[0] + 5, p.tank[1], 0.0, 0.0]
    assert not tanks_bots.armed(p) and not g.ai._fight(p, b) and b.foe is None
    p.bag["laser"] = 3
    assert tanks_bots.armed(p) and g.ai._fight(p, b) and b.foe[0] == foe.n


# ------------------------------------------------------------------ out of the mayor's way
def mates(g):
    return [g.players[q] for q in g.bots if g.players[q].team == 0 and g.players[q].tank]


def test_bots_of_a_city_keep_moving_outside_its_built_up_part():
    g = start()
    run(g, 40)
    assert mates(g)
    still, spots, near = {}, 0, 0

    def look():
        nonlocal spots, near
        for p in mates(g):
            spots += 1
            near += math.dist(p.tank[:2], (g.cities[0].site[0], g.cities[0].site[1])) < 12
            at, t = still.get(p.pid, ((-99, -99), 0.0))
            if math.dist(at, p.tank[:2]) > 1.5:
                still[p.pid] = (tuple(p.tank[:2]), g.t)
            else:
                assert g.t - t < 5, "it parks"
    run(g, 40, look)
    assert near < spots * 0.25


def test_bots_drive_off_the_ground_the_mayor_points_at():
    g = start()
    run(g, 40)
    p = mates(g)[0]
    cx, cy = g.map.sites[0][:2]
    x, y = cx + 7, cy + 7
    p.tank[:] = [x + 3.0, y + 3.0, 0.0, 0.0]

    def point():
        g.command("ann", {"act": "plan", "x": x, "y": y})
    run(g, 4, point)
    assert not g._parked(0, x, y)


def test_a_teammate_bot_never_stops_a_building_but_any_other_tank_does():
    g = start()
    run(g, 40)
    p, ann = mates(g)[0], g.players["ann"]
    cx, cy = g.map.sites[0][:2]
    x, y = cx + 7, cy + 7
    ann.tank[:] = [x + 3.0, y + 3.0, 0.0, 0.0]
    g.command("ann", {"act": "build", "kind": "house", "item": None, "x": x, "y": y})
    assert g.cities[0].count("house") == 1
    ann.tank[:] = [cx, cy + 25.0, 0.0, 0.0]
    p.tank[:] = [x + 3.0, y + 3.0, 0.0, 0.0]
    g.command("ann", {"act": "build", "kind": "house", "item": None, "x": x, "y": y})
    assert g.cities[0].count("house") == 2 and not g._parked(0, x, y)
    assert not any(a < p.tank[0] < a + w and b < p.tank[1] < b + h for a, b, w, h in g.field.solids.values())


# ------------------------------------------------------------------ the orb
def strike(people=False):
    """A full bot team whose orb lies on its bay, and a rival city that can be orbed."""
    g = start(2)
    run(g, 60)
    team = next(t for t in g.teams if t != 0)
    c, rival = g.cities[team], g.cities[0]
    run(g, 20)
    for r, item in ((c, "orb"), (rival, "orb")):
        i = g.next_id()
        x, y = r.site[0] + 9, r.site[1] + 5
        r.buildings[i] = type(r.centre)(i, "factory", item, x, y)
    f = c.find("factory", "orb")
    f.stock = 1
    rival.born = -999.0
    bots = [p for p in g._of(team) if p.pid in g.bots]
    for p in bots:
        p.bag.update(laser=1, medkit=2)
    return g, team, bots, f


def test_a_bot_takes_the_orb_to_a_rival_and_its_mates_go_along_but_never_the_mayor():
    g, team, bots, _ = strike()
    who = set()
    far = []

    def each():
        m = g._by_n(g.teams[team].mayor)
        if m and m.tank and m in bots:
            far.append(math.hypot(m.tank[0] - g.cities[team].site[0], m.tank[1] - g.cities[team].site[1]))
            assert not m.bag.get("orb")
        who.update((p.pid, g.ai.brains[p.pid].job[0]) for p in bots if g.ai.brains[p.pid].job)
    run(g, 90, each)
    jobs = {j for _, j in who}
    assert {"orb", "escort"} <= jobs and max(far) < 75


def test_a_person_gets_the_first_chance_at_the_orb():
    g, team, bots, f = strike()
    g.ai.orbs.clear()
    assert g.ai._may_take(team, False) and not g.ai._may_take(team, True)
    g.t += tanks_bots.ORB_WAIT
    assert g.ai._may_take(team, True)
    f.stock = 0
    assert not g.ai._may_take(team, False) and team not in g.ai.orbs

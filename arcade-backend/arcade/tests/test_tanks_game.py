"""Nexin Tanks, build 2 in the running game: the main menu, mayors, building, items, turrets, raids and what a page is told."""
import json
import math

import pytest

from arcade.games import tanks_data as D
from arcade.games.tanks import MENU, Game, front
from arcade.tests.test_tanks import arm, game, put, run


def act(g, pid, name, **more):
    g.command(pid, {"act": name, **more})


def city(g, pid="p1"):
    return g.cities[g.players[pid].team]


def rich(g, pid="p1"):
    c = city(g, pid)
    c.coins = 10 ** 6
    c.known |= set(D.ITEMS) - {"orb"}
    return c


def give(g, pid, item, n=1):
    g.players[pid].bag[item] = n


def heard(g, k, **more):
    return [e for e in g.fx if e["k"] == k and all(e.get(a) == b for a, b in more.items())]


def build(g, kind, item=None, x=95, y=71):
    act(g, "p1", "build", kind=kind, item=item, x=x, y=y)
    return city(g).find(kind, item)


# ------------------------------------------------------------------ the main menu
def test_everybody_arrives_in_the_main_menu_and_starts_a_city():
    g = Game({})
    g.add_player("a", "Ann")
    v = g.view("a")
    assert v["menu"]["news"] is None and "me" not in v and "th" not in v
    act(g, "a", "start", site=2)
    p = g.players["a"]
    assert [b.kind for b in g.cities[2].buildings.values()] == ["centre"] and p.bag == {}
    assert p.team == 2 and p.tank and g.teams[2].mayor == p.n and g.cities[2].coins == D.START_COINS
    g.add_player("b", "Bo")
    act(g, "b", "start", site=2)
    assert g.players["b"].team == MENU and heard(g, "no", to="b", why="taken")


def test_asking_to_join_and_the_mayors_answer():
    g = game(1)
    g.add_player("b", "Bo")
    b = g.players["b"]
    act(g, "b", "ask", team=0)
    assert g.view("b")["menu"]["asked"] == 0 and g.view("p1")["own"]["asks"] == [[b.n, "Bo"]]
    act(g, "p1", "answer", n=b.n, yes=False)
    assert b.team == MENU and b.news == ["declined", ""]
    act(g, "b", "ask", team=0)
    assert b.news == ["wait", ""]
    g.t += D.ASK_AGAIN
    act(g, "b", "ask", team=0)
    act(g, "b", "answer", n=b.n, yes=True)  # not theirs to say
    assert b.team == MENU
    act(g, "p1", "answer", n=b.n, yes=True)
    assert b.team == 0 and b.tank


def test_an_unanswered_request_ends_by_itself_and_is_never_a_yes():
    g = game(1)
    g.add_player("b", "Bo")
    act(g, "b", "ask", team=0)
    for _ in range(round((D.REQUEST_SECONDS + 1) * D.TICK)):
        g.step(D.DT)
    assert g.players["b"].news == ["silent", ""] and g.players["b"].team == MENU


def test_fired_means_the_main_menu_with_nothing():
    g = game(5)
    p = g.players["p5"]
    give(g, "p5", "laser", 5)
    act(g, "p5", "fire", n=g.players["p1"].n)
    assert g.players["p1"].team == 0
    act(g, "p1", "fire", n=p.n)
    assert p.team == MENU and not p.bag and p.news == ["fired", ""] and not p.tank


# ------------------------------------------------------------------ mayors and losing
def test_the_mayor_dies_and_a_teammate_is_mayor_in_the_same_step():
    g = game(5)
    a, b = g.players["p1"], g.players["p5"]
    g._hurt(a, 100, g.players["p2"].n, 1)
    g.step(D.DT)
    assert a.foot and g.teams[0].mayor == b.n and heard(g, "mayor", n=b.n)
    run(g, 16)
    assert a.tank and g.teams[0].mayor == b.n


def test_a_team_all_in_the_cell_has_lost_and_its_city_is_gone():
    g = game(6)
    g._hurt(g.players["p1"], 100, g.players["p2"].n, 1)
    g.step(D.DT)
    assert 0 in g.cities
    n = len(g.field.solids)
    g._hurt(g.players["p5"], 100, g.players["p2"].n, 1)
    g.step(D.DT)
    assert 0 not in g.cities and 0 not in g.teams and len(g.field.solids) == n - 2
    assert g.players["p1"].news == ["wiped", "Ann 2"] and g.players["p1"].team == g.players["p5"].team == MENU
    act(g, "p1", "start", site=0)
    assert g.players["p1"].tank


def test_two_that_destroy_each_other_in_one_step_both_lose():
    g = game(2)
    g._hurt(g.players["p1"], 100, g.players["p2"].n, 1)
    g._hurt(g.players["p2"], 100, g.players["p1"].n, 0)
    g.step(D.DT)
    assert not g.cities and [p.team for p in g.players.values()] == [MENU, MENU]


def test_the_last_one_leaving_takes_the_city_along():
    g = game(2)
    act(g, "p1", "leave")
    g.step(D.DT)
    assert set(g.cities) == {1}


# ------------------------------------------------------------------ building
def test_only_the_mayor_builds_and_it_costs_coins():
    g = game(5)
    c = city(g)
    act(g, "p5", "build", kind="house", item=None, x=95, y=71)
    assert c.count("house") == 1
    b = build(g, "house")
    assert b and c.count("house") == 2 and c.coins == D.START_COINS - D.COST["house"] and b.id != 0


@pytest.mark.parametrize("bad", [{}, {"kind": 1}, {"kind": "house", "x": "1", "y": 2}, {"kind": "house", "x": 1.5, "y": 2},
                                 {"kind": "centre", "x": 95, "y": 71}, {"kind": "factory", "item": "gun", "x": 95, "y": 71},
                                 {"kind": "house", "x": 10 ** 12, "y": 0}, {"kind": "house", "item": [], "x": 95, "y": 71}])
def test_nonsense_builds_nothing(bad):
    g = game(1)
    act(g, "p1", "build", **bad)
    for name in ("answer", "name", "fire", "raze", "use", "ask", "start", "nothing"):
        act(g, "p1", name, n="x", id="x", item=5, team=[], site="0")
    assert len(city(g).buildings) == 2


def test_nobody_builds_over_a_tank_of_their_own_or_a_rival():
    g = game(2)
    rich(g)
    for pid in ("p1", "p2"):
        put(g, pid, 98, 74)
        assert build(g, "hospital") is None
        put(g, pid, 200, 60)
    assert build(g, "hospital") is not None


def test_tanks_arrive_together_on_the_command_centres_bay():
    g = game(8)
    for p in g.players.values():
        c = g.cities[p.team]
        g._arrive(p)
        assert c.centre.on_bay(*p.tank[:2]) and p.tank[2] == math.pi / 2
    a, b = (p for p in g.players.values() if p.team == 0)
    assert a.tank != b.tank  # side by side while there is room


def test_a_building_stops_tanks_but_its_bay_lets_them_in():
    g = game(1)
    rich(g)
    b = build(g, "factory", "wall")
    put(g, "p1", 98, 81, -math.pi / 2)
    run(g, 3, p1=D.FWD)
    x, y = g.players["p1"].tank[:2]
    assert b.on_bay(x, y) and y == pytest.approx(b.y + 4 + D.TANK_R, abs=0.1)


# ------------------------------------------------------------------ items
def test_research_then_a_factory_makes_items_and_a_tank_takes_them_from_the_bay():
    g = game(1)
    c = city(g)
    c.coins = 10 ** 5
    build(g, "research", "laser", 95, 71)
    run(g, D.RESEARCH_SECONDS + 0.1, p1=D.FWD * 0)
    assert "laser" in c.known
    f = build(g, "factory", "laser", 95, 81)
    run(g, D.MAKE["laser"] * 6)
    assert f.stock == 4
    put(g, "p1", 98, 86)
    act(g, "p1", "grab")
    assert g.players["p1"].bag == {"laser": 1} and f.stock == 3
    run(g, D.MAKE["laser"] * 2)
    assert f.stock == 3  # the fourth is in their tank
    put(g, "p1", 98, 91)
    run(g, 0.05, p1=D.FIRE)
    assert g.players["p1"].bag["laser"] == 1 and heard(g, "shot", w=1)
    g.players["p1"].bag.clear()  # as when a tank is destroyed
    run(g, D.MAKE["laser"] * 2)
    assert f.stock == 4  # lost with the tank, and made again


def test_dying_loses_everything_you_carry():
    g = game(5)
    give(g, "p1", "wall", 3)
    g._hurt(g.players["p1"], 100, 0, 1)
    g.step(D.DT)
    assert g.players["p1"].bag == {}


def test_losing_a_factory_takes_its_items_from_every_bag_and_switches_its_turrets_off():
    g = game(5)
    rich(g)
    for i, kind in enumerate(("research", "factory")):
        build(g, kind, "base", 95, 71 + 8 * i)
    give(g, "p1", "base")
    give(g, "p5", "base")
    put(g, "p1", 95, 89)
    act(g, "p1", "use", item="base")
    q = next(iter(g.field.things.values()))
    assert q.kind == "turret" and g._works(0, "base")
    act(g, "p1", "raze", id=city(g).find("factory", "base").id)
    assert g.players["p5"].bag == {} and not g._works(0, "base") and q.id in g.field.things
    build(g, "factory", "base", 95, 79)
    run(g, D.REARM + 0.1)
    assert g._works(0, "base")


def test_a_medkit_and_the_hospital_repair():
    g = game(1)
    rich(g)
    p = g.players["p1"]
    give(g, "p1", "medkit")
    act(g, "p1", "use", item="medkit")
    assert p.bag["medkit"] == 1 and heard(g, "no", why="healthy")
    p.hp = 10
    act(g, "p1", "use", item="medkit")
    assert p.hp == 100 and p.bag["medkit"] == 0
    h = build(g, "hospital")
    assert h.housed
    put(g, "p1", 98, 76)
    p.hp = 50
    run(g, 1)
    assert p.hp == pytest.approx(70, abs=1)
    second = build(g, "hospital", x=h.x, y=h.y + 8)
    assert second and second.housed
    put(g, "p1", second.x + 3, second.y + 5)
    p.hp = 50
    run(g, 1)
    assert p.hp == pytest.approx(70, abs=1)


# ------------------------------------------------------------------ raids
def test_a_building_without_housing_falls_to_one_shot_and_a_housed_one_does_not():
    g = game(2)
    c = rich(g)
    b = build(g, "factory", "wall")
    assert b.housed
    put(g, "p2", 98, 83, -math.pi / 2)
    arm(g, "p2")
    run(g, 1, p2=D.FIRE)
    assert b.id in c.buildings
    act(g, "p1", "raze", id=c.find("house").id)
    assert not b.housed
    was = g.cities[1].coins
    run(g, 1, p2=D.FIRE)
    assert b.id not in c.buildings and g.cities[1].coins >= was + D.RAID["building"] and g.players["p2"].razed == 1


def test_a_bomb_destroys_a_housed_building_but_never_the_command_centre():
    g = game(2)
    c = city(g)
    house = c.find("house")
    give(g, "p2", "bomb", 5)
    put(g, "p2", house.x + 3, house.y + 9.2, -math.pi / 2)
    act(g, "p2", "use", item="bomb")
    run(g, D.BOMB_FUSE + 0.1)
    assert c.find("house") is None
    put(g, "p2", c.centre.x + 3, c.centre.y + 9.2, -math.pi / 2)
    act(g, "p2", "use", item="bomb")
    run(g, D.BOMB_FUSE + 0.1)
    assert c.centre.id in c.buildings


def stands(g, item, x, y, team):
    """A thing of `team` with its middle at (x, y)."""
    return g.field.put(item, (x, y, 0.0, 0.0), team, "nobody", (x, y))[0]


@pytest.mark.parametrize("team", [0, 1])
def test_a_gun_destroys_everything_that_was_placed_whoever_placed_it(team, monkeypatch):
    """Owner: items, bombs, mines, turrets, buildings and walls; only terrain and command centres take no damage."""
    monkeypatch.setattr(Game, "_works", lambda *_: False)  # the turrets are silent
    monkeypatch.setattr(D, "BOMB_FUSE", 99.0)
    for gun in ("laser", "rocket"):
        for item in ("bomb", "mine", "dfg", "wall", "base", "plasma", "sleeper"):
            g = game(1)
            put(g, "p1", 95, 90, -math.pi / 2)
            give(g, "p1", gun)
            q = stands(g, item, 95, 82, team)
            run(g, 12, p1=D.FIRE | D.ROCKET)
            assert q.id not in g.field.things and heard(g, "burst", th="turret" if item in D.TURRETS else item), (gun, item)


def test_a_gun_destroys_buildings_with_housing_too_but_never_a_command_centre():
    g = game(1)
    c = rich(g)
    b = build(g, "factory", "wall")
    give(g, "p1", "laser")
    put(g, "p1", 98, 83, -math.pi / 2)
    was = c.coins
    run(g, 5, p1=D.FIRE)
    assert b.housed and 0 < b.hp < D.BUILDING_HP
    assert [r[7] >> 2 for r in g._rows(g.players["p1"], g._eye("p1")).values() if r[0] == b.id] == [1]  # the page shows it burn
    run(g, 8, p1=D.FIRE)
    assert b.id not in c.buildings and c.coins - was < 200 and g.players["p1"].razed == 0  # your own earns nothing
    put(g, "p1", c.centre.x + 3, c.centre.y + 9, -math.pi / 2)
    run(g, 20, p1=D.FIRE)
    assert c.centre.id in c.buildings


def test_turrets_and_bots_never_damage_their_own_city(monkeypatch):
    g = game(1)
    c = rich(g)
    b, w = build(g, "factory", "wall"), stands(g, "wall", 90, 90, 0)
    me = g.players["p1"]
    g.bots.add("p1")
    for by in (0, me.n):
        for id_ in (b.id, w.id):
            for _ in range(99):
                g._struck(id_, 25, 0, by)
    assert b.hp == D.BUILDING_HP and w.hp == D.WALL_HP


def peek(g, q, late):
    """Look straight at it, move into range, one shot, back up `late` seconds after it, and again."""
    p = g.players["p1"]
    out, hurt, was = None, 0, p.hp
    for _ in range(60 * D.TICK):
        d = q.y - p.tank[1]
        keys = 0
        if out is None and d <= 13.4 and p.cd <= 0:
            keys, out = D.FIRE, g.t + late
        if out is not None and g.t >= out - 1e-9:
            keys |= D.BACK if d < 14.7 else 0
            if d >= 14.6:
                out = None
        elif d > 13.2:
            keys |= D.FWD
        p.queue.append((0, keys))
        g.step(D.DT)
        hurt, was, p.hp = hurt + was - p.hp, D.HEALTH, D.HEALTH
        if q.id not in g.field.things:
            return hurt
    raise AssertionError("it still stands")


def test_one_shot_and_back_out_beats_a_turret_and_standing_there_does_not(monkeypatch):
    """Owner: look straight at it, move forward into range, fire 1 shot, back up immediately, repeat."""
    monkeypatch.setattr(Game, "_works", lambda *_: True)

    def raid():
        g = game(1)
        put(g, "p1", 176, 150, math.pi / 2)
        give(g, "p1", "laser")
        monkeypatch.setattr(g.map, "at", lambda x, y: 0)
        return g, stands(g, "base", 176, 166, 1)
    assert peek(*raid(), 0.0) == 0
    assert peek(*raid(), 0.4) >= 40  # too late
    g, q = raid()
    put(g, "p1", 176, 153, math.pi / 2)
    run(g, 7, p1=D.FIRE)
    assert g.players["p1"].tank is None or g.players["p1"].hp <= 40 or g.players["p1"].foot


def test_a_turret_tricked_into_shooting_its_own_team_is_the_rivals_kill():
    g = game(6)
    a, foe = g.players["p1"], g.players["p2"]
    g._hurt(a, 100, 0, 0, foe.n)
    g.step(D.DT)
    assert foe.kills == 1 and a.foot


def test_a_dfg_holds_a_rival_for_three_seconds():
    g = game(2)
    give(g, "p1", "dfg")
    put(g, "p1", 100, 92)
    act(g, "p1", "use", item="dfg")
    put(g, "p1", 100, 80)
    put(g, "p2", 98.3, 92)
    arm(g, "p2")
    run(g, 0.1, p2=D.FWD)
    x = g.players["p2"].tank[0]
    run(g, D.FREEZE - 0.3, p2=D.FWD | D.FIRE)
    assert g.players["p2"].tank[0] == x and not heard(g, "shot", o=g.players["p2"].n)
    run(g, 1.5, p2=D.FWD)
    assert g.players["p2"].tank[0] > x


# ------------------------------------------------------------------ what a page is told
def test_a_rival_is_told_nothing_of_hidden_things_but_your_team_is():
    g = game(2)
    rich(g)
    for item in ("mine", "dfg", "sleeper"):
        give(g, "p1", item)
        put(g, "p1", 90, 84)
        act(g, "p1", "use", item=item)
    put(g, "p1", 92, 95)
    put(g, "p2", 100, 90)
    hidden = {q.id for q in g.field.things.values()}
    assert len(hidden) == 3
    mine = {r[0] for r in g.view("p1")["th"]}
    foe = json.dumps(g.view("p2"))
    assert hidden <= mine and not hidden & {r[0] for r in json.loads(foe)["th"]}
    assert not any(g.fx_visible("p2", e) for e in heard(g, "used"))


def test_things_go_out_once_and_again_when_they_change_or_leave_the_screen():
    g = game(1)
    v = g.view("p1")
    assert len(v["th"]) == 2 and "own" in v
    w = g.view("p1", v["bv"])
    assert "th" not in w and "un" not in w and "own" not in w
    put(g, "p1", 200, 200)
    assert len(g.view("p1", v["bv"])["un"]) == 2
    put(g, "p1", 76, 84)
    assert len(g.view("p1", v["bv"])["th"]) == 2
    assert "th" in g.view("p1")  # a fresh page starts from nothing


def test_a_rivals_coins_and_plans_are_never_told():
    g = game(2)
    rich(g)
    v = json.dumps(g.view("p2"))
    assert "1000000" not in v and str(g.view("p2")["own"]["known"]) == "[]"


def test_ten_minutes_without_a_key_or_click_ends_it_after_a_warning():
    g = game(2)
    for _ in range(round((D.AWAY_SECONDS - 5) * D.TICK)):
        if g.steps % 90 == 0:
            act(g, "p2", "here")
        g.step(D.DT)
    assert heard(g, "idle", to="p1") and "p1" in g.players and not heard(g, "idle", to="p2")
    run(g, 6)
    assert "p1" not in g.players and "p2" in g.players and heard(g, "away", to="p1")


def test_a_full_game_with_big_cities_is_quick_and_small():
    import time
    g = game(16)
    for t, c in g.cities.items():
        c.coins, c.known = 10 ** 6, set(D.ITEMS)
        x0, y0 = c.site[:2]
        for k in range(24):
            c.build("house" if k % 3 == 0 else "factory", None if k % 3 == 0 else D.ITEMS[k % 9], x0 - 50 + k % 8 * 8, y0 + 20 + k // 8 * 8)
        for b in c.buildings.values():
            g.field.unblock(b.id)
            g.field.block(b.id, b.solid)
        for k in range(30):  # ten of each kind
            g.field.put(D.TURRETS[k % 3], (x0 - 30 + k * 3, y0 + 45, math.pi / 2, 0), t, "p1")
    for i, p in enumerate(g.players.values()):
        p.tank[:] = [46.0 + i * 3, 128.0, i * 0.4, 0.0]
    took, sizes = [], []
    for k in range(240):
        for pid, p in g.players.items():
            p.hp, p.bag["laser"] = 10 ** 9, 99
            g.command(pid, {"n": p.last + 1, "k": [D.FIRE | (D.LEFT if p.n % 2 else D.FWD)]})
        t0 = time.perf_counter()
        g.step(D.DT)
        if k % 2:
            sizes += [len(json.dumps(g.view(pid, g.board_v), separators=(",", ":"))) for pid in ("p1", "p9")]
        took.append(time.perf_counter() - t0)
    assert sorted(took)[120] < 0.008 and sorted(sizes)[len(sizes) // 2] < 2600


def test_rockets_wait_for_the_orb_research():
    g = game(1)
    c = rich(g)
    c.known.discard("rocket")
    assert build(g, "research", "rocket") is None
    c.known.add("orb")
    assert build(g, "research", "rocket") is not None


def test_the_command_centre_with_its_cell_stops_tanks_and_shots():
    g = game(2)
    x, y, w, h = city(g).centre.solid
    put(g, "p1", x + 2, y + h + 3, -math.pi / 2)
    run(g, 2, p1=D.FWD)
    assert g.players["p1"].tank[1] >= y + h + D.TANK_R - 1e-6
    arm(g, "p1")
    run(g, 0.1, p1=D.FIRE)
    assert heard(g, "shot")[-1]["d"] < 3


def test_a_house_goes_on_all_open_ground_near_the_centre():
    g = game(1)
    c = city(g)
    g.players["p1"].tank[:] = [c.site[0], c.site[1] + 30.0, 0.0, 0.0]
    for b in [b for b in c.buildings.values() if b.kind == "house"]:
        c.buildings.pop(b.id)
        g.field.unblock(b.id)
    cx, cy = c.site[:2]
    no = []
    for x in range(cx - 19, cx + 15, 2):
        for y in range(cy - 19, cy + 15, 2):
            own = abs(x + 3 - cx) < 6 and abs(y + 3 - cy) < 6
            rock = any(g.map.at(x + i + 0.5, y + j + 0.5) for i in range(6) for j in range(6))
            if not own and not rock and not c.fits(g.map, x, y, g._taken(0, x, y)):
                no.append((x - cx, y - cy))
    assert not no


def test_a_tank_arrives_beside_the_bay_when_walls_fill_it():
    g = game(1)
    c, p = city(g), g.players["p1"]
    for k in range(3):
        g.field.put("wall", (0, 0, 0, 0), 0, "p1", at=(c.site[0] - 2 + 2 * k, c.site[1] + 2.0))
    g._arrive(p)
    assert not any(a < p.tank[0] < a + w and b < p.tank[1] < b + h for a, b, w, h in g.field.solids.values())


@pytest.mark.parametrize("x,y", [(-9, 3), (3, 3), (-9, -3), (3, -3), (-3, 3), (-5, 3), (-3, -9)])
def test_buildings_stand_wall_to_wall_with_the_centre_and_before_its_bay(x, y):
    """The owner's spot was the first: left of the centre's front, refused by an invisible strip kept for arriving tanks."""
    g = game(1)
    c = city(g)
    for b in [b for b in c.buildings.values() if b.kind == "house"]:
        c.buildings.pop(b.id)
        g.field.unblock(b.id)
    assert build(g, "house", x=c.site[0] + x, y=c.site[1] + y) is not None

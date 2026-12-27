"""Of Fire and Fang: the bots' wall goes round a person's building in the line's place, and the page can ask before the click
(docs/arcade/of-fire-and-fang.md "Numbers (TP)" item 13 b and d). Set-up states, no matches."""
import json
import math
import random

import pytest

from arcade.games import fang, fang_bend as B, fang_plans as P, fang_town as T
from arcade.games.fang_plans import ident
from arcade.games.fang_village import FOOT, KINDS, NAV_FREE
from arcade.tests import test_fang_repair as rp
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind
from arcade.tests.test_fang_walls import BEFORE, blocked, put, run, village, words
from arcade.tests.timing import best_of, perf_scale

H = rp.H


def closed(line):
    return [k for k in range(len(line)) if P.meets(line[k], line[(k + 1) % len(line)]) is None] == []


def bend_pieces(g):
    return [p for chain in g.town_bends.values() for p in chain]


def see_gone(g):
    g._side_sees_buildings(H, force=True)
    g.hknown_ver += 1


def bent(kind="tower", side="south", **kw):
    """`blocked`, the building old enough and the bend begun: (game, building, the straight line's length)."""
    g, b = blocked(kind, side, bends=True, **kw)
    n = g.town_line()
    b.since = g.t - 100
    run(g, 1.1)
    assert g.town_bends
    return g, b, n


# --------------------------------------------------------------------------------------------------------- the bots' work
@pytest.mark.parametrize("kind, side", [("tower", "south"), ("forge", "south"), ("bell", "west"), ("torch", "west")])
def test_the_ring_closes_round_a_persons_building(kind, side):
    g, b = blocked(kind, side, bends=True)
    said, n = words(g), g.town_line()
    b.since = g.t
    run(g, 58)
    assert not g.town_bends and g.wall_inside() is None  # not before it has been there for 60 s
    run(g, 60)
    new = bend_pieces(g)
    assert 0 < len(new) <= B.BEND_MAX and all(p[0] == "wall" for p in new)
    assert g._wall_plan()[0] == [] and g.wall_inside() is not None and closed(g.town_lay()["line"])
    assert g.town_line() == n - 1 + len(new) == g.town_static()["ring_n"]
    assert said == ([BEFORE] if kind == "forge" else [])  # no gap: nothing to tell; a forge is worked from inside now
    known = {g._plan_ident(r): r for r, _ in g.hrows.values()}
    assert all(known[P.ident(p)][7] == 3 and g.buildings[known[P.ident(p)][0]].owner in g.bots for p in new)
    assert g.buildings[b.bid] is b and not b.done and b.work == 0 and b.owner == "h0"
    if kind == "forge":
        assert b.f == 0 and g.wall_inside().cells >= {g._smith_cell(b.cx, b.cy, b.at)}


def test_it_lies_outside_with_its_braces_toward_the_town():
    g, b, _ = bent()
    x0, y0, x1, y1 = (f(c[k] for c in (g._plan_foot(p) for p in g.town_lays[g.town_plan]["line"])) for k, f in enumerate((min, min, max, max)))
    for p in bend_pieces(g):
        a = g._plan_foot(p)
        assert a[0] < x0 + 2 or a[1] < y0 + 2 or a[2] > x1 - 2 or a[3] > y1 - 2
        assert not (a[0] < b.x1 and b.x0 < a[2] and a[1] < b.y1 and b.y0 < a[3])
        dx, dy = fang.fang_village.DOOR_DIR[p[3]]
        assert dx * (b.cx - (a[0] + a[2]) / 2) + dy * (b.cy - (a[1] + a[3]) / 2) > 0


@pytest.mark.parametrize("n", [1, 3, 6])
def test_wherever_the_building_stands_the_line_is_closed_or_the_gap_stays(n):
    """Each kind on each cell of the line: a chain joins it to one ring, nobody gets out but by the gates, the building is
    inside and untouched. A finished building of its own kind or a site makes no difference."""
    g = village(n, plan=T.FIRELIGHT)
    g._wall_plan()
    line = [e for e in g._plan_pieces() if e[1][0] == "line"]
    for e in line:
        put(g, g._piece_item(e))
    rows, found, tried, cost = dict(g.hrows), 0, 0, []
    ring = list(g._plan_ring)
    for k, e in enumerate(line):
        at = e[1]
        for kind in ("tower", "torch", "forge"):
            w, d = FOOT[kind]
            for i in range(at[1] - w + 1, at[3]):
                for j in range(at[2] - d + 1, at[4]):
                    foot = i, j, i + w, j + d
                    run_ = [a for a in ring if P.overlap(a[1:], foot)]
                    if any(o[1][0] != "line" and P.overlap(o[1][1:], foot) for o in g._plan_pieces()):
                        continue
                    g.hrows = {b: r for b, r in rows.items() if g._plan_ident(r[0]) not in run_}
                    g.hknown_ver += 1
                    if any(P.overlap(g._plan_ident(r)[1:], foot) for r, _ in g.hrows.values()):
                        continue
                    runs = g._stretches(run_)
                    tried += 1
                    got = []
                    cost.append(best_of(lambda: got.append([g.bend_for(r, (kind, foot, 0)) for r in runs]), 1))
                    if None in got[0]:
                        continue
                    found += 1
                    new = list(g.town_lay()["line"])
                    for r, chain in zip(runs, got[0]):
                        assert len(chain) <= B.BEND_MAX
                        at_ = next(m for m, p in enumerate(new) if P.ident(p) == r[0])
                        new = new[at_:] + new[:at_]
                        new[:len(r)] = chain
                        assert not any(P.overlap(P.cells(p), foot) for p in chain)
                    assert closed(new), (kind, foot)
                    solid = {(KINDS[r[1]], *r[2:6], r[9]) for r, _ in g.hrows.values() if KINDS[r[1]] not in NAV_FREE}
                    solid |= {(p[0], *g._plan_foot(p), p[3]) for c in got[0] for p in c}
                    assert g._flood_inside(solid) is not None, (kind, foot)
    g.hrows = rows
    print(n, f"{found} of {tried}", f"slowest {max(cost):.2f} ms, average {sum(cost) / len(cost):.2f}")
    assert found >= 0.6 * tried


def test_the_towns_only_gate_is_never_replaced_a_second_one_can_be():
    def gate_taken(plan):
        g = village(plan=plan)
        g._wall_plan()
        gate = next(e for e in g._plan_pieces() if e[0][0] == "gate")
        b = g.place_building("bell", gate[2][0] + 1, gate[2][1], owner="h0")
        for e in g._plan_pieces():
            if e[1][0] == "line" and e is not gate:
                put(g, g._piece_item(e))
        rp.see(g, b)
        b.since = g.t - 100
        return g, words(g)
    g, said = gate_taken(T.STONE_RING)
    assert g.can_bend()
    run(g, 3)
    assert not g.town_bends and said == ["Gap in the south wall: your bell is in its place."]
    g, said = gate_taken(T.FIRELIGHT)
    run(g, 3)
    assert said == [] and bend_pieces(g) and all(p[0] == "wall" for p in bend_pieces(g))
    g, said = gate_taken(T.FIRELIGHT)
    at = next(p for p in g._plan_ring if p not in {g._plan_ident(r) for r, _ in g.hrows.values()})
    assert g.bend_for((at,))
    other = next(b for b in g.buildings.values() if b.kind == "gate")
    g.hrows[other.bid][0][7] = 1  # the second one isn't up
    g.hknown_ver += 1
    assert g.bend_for((at,)) is None


def test_where_nothing_fits_the_gap_stays_and_is_told():
    g, b = blocked("tower", bends=True)
    said = words(g)
    b.since = g.t - 100
    at = P.ident(next(p for p in g.town_lays[g.town_plan]["line"] if P.ident(p) not in {g._plan_ident(r) for r, _ in g.hrows.values()}))
    walk = bytearray(g.nav.static_walk)
    for y in range(int(b.y0) - 12, int(b.y0), 2):  # rocks all along
        for x in range(int(b.x0) - 30, int(b.x1) + 30, 2):
            walk[g.nav.cell_of(x + 1, y + 1)] = 0
    g.nav.static_walk = bytes(walk)
    run(g, 10)
    assert not g.town_bends and said == ["Gap in the south wall: your tower is in its place."] and at in g._plan_ring


@pytest.mark.parametrize("how", ["easy", "no bot"])
def test_without_a_bot_that_builds_walls_the_gap_is_told(how):
    g, b = blocked("tower", bends=True, **({"skill": "easy"} if how == "easy" else {"bots": 0}))
    said = words(g)
    b.since = g.t - 100
    run(g, 3)
    assert not g.town_bends and said == ["Gap in the south wall: your tower is in its place."]


# ------------------------------------------------------------------------------------------------- what comes after
def test_a_finished_bend_stays_when_the_building_goes_and_is_rebuilt_in_its_place():
    g, b, n = bent()
    run(g, 60)
    new = bend_pieces(g)
    assert g._wall_plan()[0] == []
    g.destroy_building(b.bid)
    see_gone(g)
    run(g, 5)
    assert bend_pieces(g) == new and g._wall_plan()[0] == [] and g.wall_inside() is not None
    at = P.ident(new[1])
    wall = next(o for o in g.buildings.values() if g._plan_ident(o.row()) == at)
    g.destroy_building(wall.bid)
    see_gone(g)
    run(g, 40)
    assert bend_pieces(g) == new and g._wall_plan()[0] == [] and g.wall_inside() is not None
    straight = {P.ident(p) for p in g.town_lays[g.town_plan]["line"]}
    assert not any(g._plan_ident(o.row()) in straight - set(g._plan_ring) for o in g.buildings.values())  # no double wall


@pytest.mark.parametrize("stand, straight", [(0, True), (1, True), (2, False)])
def test_the_building_goes_before_the_bend_is_done_the_line_with_fewer_pieces_left_holds(stand, straight):
    g, b, n = bent()
    g.hero_bot = lambda u, dt: None
    new = bend_pieces(g)
    assert len(new) == 3
    for p in new[:stand]:
        put(g, g._piece_item((p, None, P.spot(g, p), None)))
    for o in [o for o in g.buildings.values() if o.kind == "wall" and not o.done]:
        g.destroy_building(o.bid)
    g.destroy_building(b.bid)
    see_gone(g)
    run(g, 2)
    assert bend_pieces(g) == ([] if straight else new)
    assert g.town_line() == (n if straight else n + 2) and len(g._wall_plan()[0]) == 1 or stand == 0 and len(g._wall_plan()[0]) == 1


def test_what_stands_in_the_bends_own_way_is_gone_round_too():
    g, b, _ = bent()
    g.hero_bot = lambda u, dt: None
    first = bend_pieces(g)
    x, y = P.spot(g, first[1])
    del g.hero_bot
    for o in [o for o in g.buildings.values() if o.kind == "wall" and not o.done]:
        g.destroy_building(o.bid)
    see_gone(g)
    c = g.place_building("tower", x, y - 1, owner="h0")
    rp.see(g, c)
    c.since = g.t - 100
    g.hknown_ver += 1
    run(g, 90)
    assert g._wall_plan()[0] == [] and g.wall_inside() is not None
    new = bend_pieces(g)
    foot = g._plan_ident(c.row())[1:]
    assert new and new != first and not any(P.overlap(P.cells(p), foot) for p in new) and closed(g.town_lay()["line"])
    assert len(new) <= B.BEND_MAX


def test_a_piece_of_it_a_person_takes_down_stays_down():
    g, b, _ = bent()
    run(g, 60)
    p = bend_pieces(g)[1]
    wall = next(o for o in g.buildings.values() if g._plan_ident(o.row()) == P.ident(p))
    assert g.may_undo("h0", wall) and g.plan_piece(wall)
    g._person_removed(wall)
    g.destroy_building(wall.bid)
    see_gone(g)
    run(g, 30)
    assert P.ident(p) in g.town_out and not any(g._plan_ident(o.row()) == P.ident(p) for o in g.buildings.values())


def test_a_change_of_plan_keeps_the_bend():
    g, b, _ = bent()
    run(g, 60)
    new = bend_pieces(g)
    g.switch_plan(T.WATCHPOSTS)
    run(g, 2)
    assert bend_pieces(g) == new and [q for q in g._wall_plan()[0]] == [] and g.wall_inside() is not None
    assert g.town_static()["plan"][0] == T.WATCHPOSTS


def test_a_village_only_bots_run_has_the_plans_own_line():
    g = village(plan=T.FIRELIGHT)
    assert g.town_lay() is g.town_lays[T.FIRELIGHT]
    g.bot_village = lambda: True
    assert not g.can_bend()


# ------------------------------------------------------------------------------------------- a storehouse on the line
def day_one(plan, f, done, seed):
    """As seen: 3v3, Hard, Fast, a storehouse at (84, 57) early on day 1, the person elsewhere; to the first dusk."""
    g = fang.Game({"bot_skill": "hard", "speed": "fast"}, random.Random(seed))
    g.seat("h0", "P", H)
    for side in (H, H, 1 - H, 1 - H, 1 - H):
        g.add_bot(side)
    g.begin()
    g.town_round = None
    g.switch_plan(plan)
    said, b = words(g), None
    while g.phase != "night":
        g.step(1 / g.TICK)
        if b is None and g.t > 5 and getattr(g.can_place("storehouse", 84, 57, f=f), "code", "") != "occupied":
            b = g.place_building("storehouse", 84, 57, f=f, owner="h0", done=done)
    return g, b, said


@pytest.mark.parametrize("done", [True, False])
@pytest.mark.parametrize("f", range(4))
@pytest.mark.parametrize("plan", range(3))
def test_the_ring_closes_by_the_first_dusk_round_a_storehouse_whichever_way_its_door_faces(plan, f, done):
    g, b, said = day_one(plan, f, done, 10 * plan + f)
    town = g.wall_inside()
    assert b.f == f and g._wall_plan()[0] == [] and town is not None and said == []
    assert g.nav.cell_of(*b.door) in town.cells


def bent_round_a_store(f, done):
    """The line stands but for where a person's storehouse is, and the bots have closed it round that: (game, storehouse)."""
    g = village(plan=T.FIRELIGHT)
    g._wall_plan()
    v = g.m["village"]
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    it = next(i for i in line if i[1] == "wall" and i[4] and i[3] < v["y"] and abs(i[2] - v["x"]) < 9)
    b = g.place_building("storehouse", it[2], it[3], f=f, owner="h0", done=done)
    for i in line:
        x0, y0, x1, y1 = g.footprint(i[1], i[2], i[3], i[4])
        if not (x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1):
            put(g, i)
    rp.see(g, b)
    b.since = g.t - 100
    run(g, 60)
    assert g.town_bends and g._wall_plan()[0] == []
    return g, b


def brings(g, b):
    """Somebody inside with a load for storehouse b."""
    town = g.wall_inside()
    assert g.nav.cell_of(*b.door) in town.cells
    u = rp.workers(g)[0]
    u.x, u.y = g.nav.center(min(town.cells, key=lambda k: math.dist(g.nav.center(k), (b.cx, b.cy + 8))))
    u.leader, u.job, u.carry, u.path, u.preq, u.dest, u.by_hand = None, ("hold", u.x, u.y), ("wood", 7), [], None, None, True
    g.dusk_jobs[u.uid] = u.job
    return u


@pytest.mark.parametrize("night", [False, True])
@pytest.mark.parametrize("when", ["before the bend", "after it closed"])
@pytest.mark.parametrize("f", range(4))
def test_goods_go_in_and_out_of_a_storehouse_on_the_line_from_inside(f, when, night):
    g, b = bent_round_a_store(f, when == "before the bend")
    assert g.wall_inside() is not None or not b.done
    if not b.done:
        g._complete(b)
        rp.see(g, b)
        run(g, 1.1)
    town, u = g.wall_inside(), brings(g, b)
    assert b.f == f
    if night:
        rp.clock(g, g._night_times()[1] + 5)
    way = set()
    run(g, 15, each=lambda: way.add(g.nav.cell_of(u.x, u.y)))
    assert u.carry is None and way <= set(town.cells)  # nobody goes out by the gate for it


@pytest.mark.parametrize("f", range(4))
def test_a_wall_of_the_bend_that_falls_is_built_again_and_the_goods_still_come_from_inside(f):
    g, b = bent_round_a_store(f, True)
    (new,) = g.town_bends.values()
    ids = {ident(p) for p in new}
    town, u = set(g.wall_inside().cells), brings(g, b)
    solid = {(b.kind, b.x0, b.y0, b.x1, b.y1, b.f) for b in g.buildings.values() if b.done and b.kind not in NAV_FREE}

    def opens(w):
        return g._flood_inside(solid - {(w.kind, w.x0, w.y0, w.x1, w.y1, w.f)}) is None
    walls = [w for w in g.buildings.values() if g._plan_ident(w.row()) in ids]
    wall = next(filter(opens, walls), walls[0])  # (the storehouse itself may keep the town closed)
    hole = opens(wall)
    at = g._plan_ident(wall.row())
    g.destroy_building(wall.bid)
    see_gone(g)
    run(g, 1.1, stock={"wood": 0})
    assert len(g._wall_plan()[0]) == 1 and (g.wall_inside() is None) is hole and (hole or f % 2)
    assert g.nav.cell_of(*b.door) in town and g._on_due(*b.door) is None
    way = set()
    run(g, 60, each=lambda: way.add(g.nav.cell_of(u.x, u.y)))
    assert u.carry is None and way <= town
    assert g._wall_plan()[0] == [] and any(g._plan_ident(w.row()) == at and w.done for w in g.buildings.values())
    assert g.wall_inside() is not None and {ident(p) for v in g.town_bends.values() for p in v} == ids


def test_a_question_that_comes_too_early_waits_and_isnt_lost():
    g, b = blocked("tower", bends=True)
    x, y = b.cx, b.cy
    g.destroy_building(b.bid)
    see_gone(g)
    assert answer(g, "tower", x, y) == B.AROUND
    assert ask(g, "tower", x + 12, y + 12, wait=False) == []  # a page's clock runs on while the game's lags
    out, was = [], g.emit
    g.emit = lambda k, **e: out.append((round(g.t - t0, 2), k, e["r"]))
    t0 = g.t
    while not out and g.t < t0 + 1:
        g.t += 1 / g.TICK
        g.asks_tick()
    g.emit = was
    assert out == [(pytest.approx(B.ASK_S, abs=2 / g.TICK), "wallask", B.NOTHING)]


def test_no_bend_leaves_a_storehouse_without_a_side_toward_the_town():
    g = village(plan=T.FIRELIGHT)
    g._wall_plan()
    v = g.m["village"]
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    it = next(i for i in line if i[1] == "wall" and i[4] and i[3] < v["y"] and abs(i[2] - v["x"]) < 9)
    b = g.place_building("storehouse", it[2], it[3], f=0, owner="h0", done=True)
    for i in line:
        x0, y0, x1, y1 = g.footprint(i[1], i[2], i[3], i[4])
        if not (x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1):
            put(g, i)
    rp.see(g, b)
    m = g._bend_ground()
    at = g._plan_ident(b.row())[1:]
    (run_,) = g._stretches({p for p in m.ring if p[1] < at[2] and at[0] < p[3] and p[2] < at[3] and at[1] < p[4]})
    assert g.bend_for(run_) is not None
    grid = bytearray(m.grid)  # the three sides it has inside are built up
    for i in range(at[0] - 1, at[2] + 1):
        for j in range(at[1], at[3] + 1):
            grid[(j - m.j0) * m.w + i - m.i0] = 0
    m.grid = bytes(grid)
    assert g.bend_for(run_) is None


# ------------------------------------------------------------------------------------------------------ before the click
def ask(g, kind, x, y, f=0, pid="h0", wait=True):
    out, was = [], g.emit
    g.emit = lambda k, **e: out.append((k, e))
    if wait:
        g.t += B.ASK_S
    g.command(pid, {"t": "plan", "a": "ask", "k": kind, "f": f, "x": x, "y": y})
    g.asks_tick()
    g.emit = was
    return out


def answer(*a, **kw):
    (k, e), = ask(*a, **kw)
    assert k == "wallask" and e["to"] == "h0"
    return e["r"]


def test_the_page_hears_what_the_wall_does_there():
    g, b = blocked("tower", bends=True)
    x, y, wall = b.cx, b.cy, KINDS[0]
    g.destroy_building(b.bid)
    see_gone(g)
    at = next(e for e in g._plan_pieces() if e[1][0] == "line" and e[1] not in {g._plan_ident(r) for r, _ in g.hrows.values()})
    (px, py), f = at[2], at[0][3]
    assert answer(g, "tower", x, y) == B.AROUND
    assert answer(g, wall, px, py, f) == answer(g, "gate", px, py, (f + 2) % 4) == B.NOTHING  # that is the piece
    assert answer(g, "tower", *(g.m["village"][k] for k in "xy")) == B.NOTHING
    g.bot_skill = "easy"
    assert answer(g, "tower", x, y) == B.GAP
    before = json.dumps(g.town_static())
    answer(g, "tower", x, y)
    assert json.dumps(g.town_static()) == before and not g.town_bends  # asking changes nothing


def test_the_answer_is_what_happens_then():
    for kind in ("tower", "bell"):
        g, b = blocked(kind, bends=True)
        g2, b2 = blocked(kind, bends=True)
        g2.destroy_building(b2.bid)
        see_gone(g2)
        said = answer(g2, kind, b.cx, b.cy)
        b.since = g.t - 100
        run(g, 1.1)
        assert (said == B.AROUND) == bool(g.town_bends)


def test_an_ask_has_a_clock_of_its_own_and_nonsense_gets_no_answer():
    g, b = blocked("tower", bends=True)
    x, y = b.cx, b.cy
    n = len(g._follow_t.get("h0", ()))
    assert ask(g, "tower", x, y) and not ask(g, "tower", x, y, wait=False)
    assert len(g._follow_t.get("h0", ())) == n  # orders aren't held up
    for bad in ({"k": "castle"}, {"k": 3}, {"k": ["wall"]}, {"f": 4}, {"f": True}, {"f": None}, {"x": "a"}, {"x": 1e9}, {"y": None}):
        g.t += 1
        out, g.emit = [], lambda k, **e: out.append(k)
        g.command("h0", {"t": "plan", "a": "ask", "k": "tower", "f": 0, "x": x, "y": y, **bad})
        g.asks_tick()
        assert out in ([], ["wallask"])  # a place off the map is cut to its edge
        del g.emit
    g.town_plan = -1
    assert not ask(g, "tower", x, y)


def gap_more(g, n=1, kind="torch", owner="h0"):
    """n standing walls of the line, each a few pieces from the next gap, make way for a person's `kind`: their buildings."""
    out, ring = [], g._plan_ring
    for _ in range(n):
        known = {g._plan_ident(r) for r, _ in g.hrows.values()}
        items = {e[1]: g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"}
        gone = {k for k, at in enumerate(ring) if at not in known}
        far = lambda k: min(min((k - o) % len(ring), (o - k) % len(ring)) for o in gone)  # noqa: E731
        k = next(k for k, at in enumerate(ring) if at in known and items[at][1] == "wall" and far(k) >= 2)
        at, it = ring[k], items[ring[k]]
        g.destroy_building(next(b.bid for b in g.buildings.values() if g._plan_ident(b.row()) == at))
        see_gone(g)
        dx = 1.0 if it[4] else 0.0
        b = g.place_building(kind, it[2] - dx, it[3] - (0.0 if it[4] else 1.0), f=0, owner=owner)
        assert b is not None, it
        rp.see(g, b)
        g.hknown_ver += 1
        out.append(b)
    return out


def test_a_gap_elsewhere_that_nothing_fits_changes_no_answer_here():
    g, b = blocked("tower", bends=True)
    x, y = b.cx, b.cy
    g.destroy_building(b.bid)
    see_gone(g)
    gap_more(g)
    real, seen = g.bend_for, []

    def nowhere(run_, more=None):
        seen.append(run_)
        return None if any(at in run_ for at in other) else real(run_, more)
    rows = [r for r, _ in g.hrows.values()]
    items = {e[1]: g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"}
    known = {g._plan_ident(r) for r in rows}
    other = {at for at, it in items.items() if at not in known and g._in_its_place(it, rows) is not None}
    assert other
    g.bend_for = nowhere
    assert answer(g, "tower", x, y) == B.AROUND and seen and not other & set(seen[0])


def test_the_places_beside_it_that_buildings_keep_out_are_one_gap_with_it():
    g, b = blocked("tower", bends=True)
    ring, known = g._plan_ring, {g._plan_ident(r) for r, _ in g.hrows.values()}
    k = next(k for k, at in enumerate(ring) if at not in known)
    left = {e[1]: e for e in g._plan_pieces() if e[1] in (ring[k], ring[k - 1])}
    g._in_its_place = lambda it, rows: b
    assert g._widened((ring[k],), left, []) == (ring[k - 1], ring[k])
    g._in_its_place = lambda it, rows: None
    assert g._widened((ring[k],), left, []) == (ring[k],)


def test_one_search_a_tick_for_everybody_and_only_the_latest_question_counts():
    g, b = blocked("tower", bends=True)
    x, y = b.cx, b.cy
    g.destroy_building(b.bid)
    see_gone(g)
    out, searched, real = [], [], g.wall_leaves
    g.emit = lambda k, **e: out.append((e["to"], e["kd"], e["r"]))
    g.wall_leaves = lambda *a: searched.append(a) or real(*a)
    for pid, kind in (("a", "tower"), ("b", "bell"), ("c", "tower"), ("a", "torch"), ("a", "forge")):
        g.t += B.ASK_S
        g.wall_ask(pid, {"k": kind, "f": 0, "x": x, "y": y})
    g.asks_tick()
    assert [o[:2] for o in out] == [("b", "bell")] and len(searched) == 1
    g.asks_tick()
    g.asks_tick()
    assert [o[:2] for o in out] == [("b", "bell"), ("c", "tower"), ("a", "forge")] and len(searched) == 3
    g.t += 1
    g.wall_ask("d", {"k": "tower", "f": 0, "x": x, "y": y})
    g.asks_tick()
    assert len(searched) == 3 and out[-1][0] == "d"  # known already
    g.hknown_ver += 1
    g.t += 1
    g.wall_ask("d", {"k": "tower", "f": 0, "x": x, "y": y})
    g.asks_tick()
    assert len(searched) == 4


def test_a_look_searches_two_gaps_and_tells_nobody_about_the_others_yet():
    g, b = blocked("tower", bends=True)
    gap_more(g, 4)
    missing = {i for i in g._plan_ring if i not in {g._plan_ident(r) for r, _ in g.hrows.values()}}
    runs = g._stretches(missing)
    assert len(runs) >= 5
    seen = []
    g.bend_for = lambda run_, more=None: seen.append(run_)  # nothing fits anywhere
    of = {at: b for at in missing}
    told = [set(g.bend_round(of)) for _ in range(4)]
    assert [len(t) for t in told[:2]] == [sum(map(len, seen[:2])), sum(map(len, seen[:4]))]
    assert told[-1] == missing and len(seen) == len(runs)
    g.hknown_ver += 1  # a change: who waited longest comes first, nobody is left out for good
    seen.clear()
    for _ in range(len(runs)):
        g.hknown_ver += 1
        g.tick_no += g.TICK
        g.bend_round(of)
    assert set(seen) == set(runs)


def test_somebody_who_stands_in_a_gap_begins_no_bend_and_a_building_beside_waits():
    """One of each at once: a tower in one gap, a posted worker in another."""
    g, b = blocked("tower", bends=True)
    b.since = g.t - 100
    ring, known = g._plan_ring, {g._plan_ident(r) for r, _ in g.hrows.values()}
    hole = next(k for k, at in enumerate(ring) if at not in known)
    at = ring[(hole + len(ring) // 2) % len(ring)]
    it = next(g._piece_item(e) for e in g._plan_pieces() if e[1] == at)
    g.destroy_building(next(o.bid for o in g.buildings.values() if g._plan_ident(o.row()) == at))
    see_gone(g)
    v = rp.workers(g)[0]
    v.x, v.y, v.leader, v.carry, v.path, v.job = it[2], it[3], None, None, [], ("hold", it[2], it[3])
    v.stand, v.by_hand = (v.job, "h0"), True
    said, got, real = words(g), [], g.bend_round
    g.bend_round = lambda blocked_, start=True: got.append((dict(blocked_), start)) or real(blocked_, start)
    run(g, 12)
    assert got and all(set(bl.values()) == {b} and at not in bl and not start for bl, start in got)
    assert not g.town_bends and len(said) == 1 and "somebody you posted stands" in said[0]
    v.x, v.y = g.m["village"]["x"], g.m["village"]["y"]
    v.job, v.stand = ("hold", v.x, v.y), None
    run(g, 60)
    assert g.town_bends and g._wall_plan()[0] == [] and len(said) == 1


def test_ten_gaps_and_six_people_asking_stay_cheap():
    g, b = blocked("tower", bends=True)
    gap_more(g, 9)
    x, y = b.cx, b.cy
    ps = [f"p{i}" for i in range(6)]
    ticks = []

    def asked():
        g.hknown_ver += 1
        g.t += 1
        for i, pid in enumerate(ps):
            g.wall_ask(pid, {"k": ("tower", "bell", "forge")[i % 3], "f": i % 4, "x": x + i % 2, "y": y})
    for _ in range(5):
        asked()
        while g._asks:
            t = best_of(g.asks_tick, 1)
            ticks.append(t)
    ticks.sort()
    slow = ticks[-3]  # a pause of the machine isn't ours
    g.tick_no += 11 - g.tick_no % g.TICK

    def look():
        g.hknown_ver += 1
        g._gap_tick()
    once = best_of(look)
    print(f"ask {slow:.2f} ms a tick, look {once:.2f} ms")
    assert slow < 8.0 * perf_scale() and once < 5.0 * perf_scale()


# ------------------------------------------------------------------------------------------------- the vampires' side
def test_no_vampire_or_watcher_learns_of_a_bend_or_an_answer():
    g, b, _ = bent()
    for pid in [p for p in g.by_pid if g._side_of(p) != H] + [WATCHER]:
        assert "plan" not in json.dumps(g.static(pid)) and "ring_n" not in g.static(pid)
    e = {"k": "wallask", "side": H, "to": "h0", "r": 2}
    assert [p for p in [*g.by_pid, WATCHER] if g.fx_visible(p, e)] == ["h0"]
    v = next(p for p in g.by_pid if g._side_of(p) != H)
    assert ask(g, "tower", b.cx, b.cy, pid=v) == []

    def start(g):
        g.town_round = None
        g.switch_plan(T.FIRELIGHT)

    def with_bend(g):
        start(g)
        ring = [P.ident(p) for p in g.town_lay()["line"]]
        g._swap(ring[3:4], [("wall", 40, 40, 0), ("wall", 42, 40, 0)])
    a, c = assert_vampire_blind(with_bend, start)
    assert a.town_bends and not c.town_bends


def test_the_look_once_a_second_is_cheap():
    g, b = blocked("tower", bends=True)
    b.since = g.t + 1e6  # never due: the search is asked again with every change
    g.tick_no += 11 - g.tick_no % g.TICK

    def look():
        g.hknown_ver += 1
        g._gap_tick()
    first, again = best_of(look), best_of(g._gap_tick)
    print(f"{first:.2f} ms after a change, {again:.2f} ms else")
    assert first < 4.0 * perf_scale() and again < 0.5 * perf_scale()

"""Nexin Siege: finding ways and the check that nobody is walled in, as needed for a map of 200 x 200 m (tech C3, B1, 7c)."""
import json
import math
import random
import tracemalloc

import pytest

from arcade.games import siege_bots, siege_data as D, siege_map, siege_ways
from arcade.games.siege_map import KERB, OPEN, SILL, WALL, WORKS
from arcade.games.siege_ways import SIDES, Floor, Walker, Ways
from arcade.tools.siege_ways_check import fourfold, old_walk, shortest, waits, walk

from .test_siege import built
from .test_siege_play import aboard, game, put
from .test_siege_works import AT, engineer, place, run

BIG = fourfold()
MAPS = [siege_map.load("cinder-basin"), siege_map.load("twin-ridge"), BIG]
NAMED = pytest.mark.parametrize("m", MAPS, ids=["basin", "ridge", "big"])


def floor_cells(m) -> list:
    return [(c % m.size, c // m.size) for c in range(m.size ** 2) if m.floor.reached[c]]


def hall(*rows) -> Floor:
    """A floor drawn in text, filled up with wall to a square: "." can be walked on."""
    n = max(len(rows), *map(len, rows))
    return Floor(n, bytes(c == "." for r in [*rows, *[""] * (n - len(rows))] for c in r.ljust(n, "#")))


# ------------------------------------------------------------------ the floor
@NAMED
def test_the_steps_out_of_a_cell_are_the_ones_feet_can_take(m):
    n, f, walks = m.size, m.floor, (OPEN, SILL)
    for y in range(n):
        for x in range(n):
            want = {(dx, dy) for dx, dy in SIDES if m.at(x, y) in walks and m.at(x + dx, y + dy) in walks and m.at(x + dx, y) in walks and m.at(x, y + dy) in walks}
            assert {SIDES[i] for i in range(8) if f.out[y * n + x] >> i & 1} == want, (x, y)


@NAMED
def test_what_hangs_together_is_what_a_flood_reaches(m):
    d = m.way(m.floor.home)
    assert list(m.floor.reached) == [int(k >= 0) for k in d]
    assert m.match().ground == sum(1 << i // m.size * (m.size + 1) + i % m.size for i, k in enumerate(d) if k >= 0)


def test_a_thin_wall_splits_a_square():
    f = hall(".#..", ".#..", ".#..", ".#..")
    assert len(f.stands) == 2 and f.links == [(), ()]
    w = Walker()
    ways = Ways(f)
    assert ways.toward(w, (3, 0), 0.5, 0.5) is None
    ways.work()
    assert w.lost and ways.toward(w, (3, 0), 0.5, 0.5) == (3.5, 0.5)  # no way: the goal itself, as ever


def same(a: Floor, b: Floor):
    """The same floor, whatever its parts are numbered."""
    assert a.free == b.free and a.out == b.out and a.off == b.off
    name = {-1: -1}
    for p, q in zip(a.part, b.part):
        assert name.setdefault(p, q) == q
    for p, q in name.items():
        if p >= 0:
            assert a.stands[p] == b.stands[q] and {name[o]: far for o, far in a.links[p]} == dict(b.links[q])


def test_a_floor_that_changes_is_as_if_it_had_been_so_from_the_start():
    m, rng = MAPS[0], random.Random(3)
    f, free = m.floor, bytearray(m.floor.free)
    for _ in range(25):
        cells = {(rng.randrange(1, 99), rng.randrange(1, 99)) for _ in range(rng.randrange(1, 6))}
        shut, opened = [c for c in cells if free[c[1] * 100 + c[0]]], [c for c in cells if not free[c[1] * 100 + c[0]]]
        f = f.turned(shut, opened)
        for x, y in cells:
            free[y * 100 + x] ^= 1
    same(f, Floor(100, free))
    assert m.floor.free != f.free  # the one it came from stays


def test_what_all_matches_share_is_small():
    tracemalloc.start()
    f = Floor(BIG.size, BIG.feet())
    size = tracemalloc.get_traced_memory()[0]
    tracemalloc.stop()
    assert size < 3e6 and len(f.out) == 40_000


# ------------------------------------------------------------------ ways
@NAMED
def test_ways_are_as_short_as_before_and_never_through_a_wall(m):
    """`walk` takes only steps that feet can take."""
    rng, cells, ours, before = random.Random(5), floor_cells(m), 0, 0
    for _ in range(8):
        goal, ways = rng.choice(cells), Ways(m.floor)
        d = shortest(m.floor, goal[1] * m.size + goal[0])
        for _ in range(8):
            start = rng.choice(cells)
            out, far = walk(ways, start, goal)
            old, best = old_walk(m, start, goal), d[start[1] * m.size + start[0]]
            assert best <= far <= max(1.12 * old, old + 25), (start, goal)
            ours, before = ours + far, before + old
    assert ours < before


def test_a_place_can_be_reached_exactly_when_a_flood_gets_there():
    """A map with many pieces: half the cells of a few squares are solid at random."""
    rng = random.Random(8)
    n = 32
    for _ in range(6):
        f = Floor(n, bytes(rng.random() < 0.62 for _ in range(n * n)))
        cells = [c for c in range(n * n) if f.free[c]]
        for _ in range(60):
            a, b = rng.choice(cells), rng.choice(cells)
            got = walk(Ways(f), (a % n, a // n), (b % n, b // n))
            assert (got is not None) == (a in shortest(f, b))


def test_others_than_soldiers_have_floors_of_their_own():
    """Creatures keep out of safe areas, a vehicle needs room beside it."""
    m = MAPS[0]
    beasts = Floor(m.size, bytes(a and not b for a, b in zip(m.feet(), m.haven)))
    wheels = Floor(m.size, m.feet(lambda c: c == OPEN, 1))
    rng = random.Random(2)
    for f, flood in ((beasts, None), (wheels, lambda goal: m._flood([goal], lambda c: c == OPEN, 1))):
        cells = [(c % 100, c // 100) for c in range(10_000) if f.free[c]]
        for _ in range(20):
            a, b = rng.choice(cells), rng.choice(cells)
            got = walk(Ways(f), a, b)
            assert (got is not None) == (a[1] * 100 + a[0] in shortest(f, b[1] * 100 + b[0]))
            if flood:
                assert (got is not None) == (flood(b)[a[1] * 100 + a[0]] >= 0)
            assert got is None or all(f.free[y * 100 + x] for x, y in got[0])


def test_who_asks_soon_knows_where_to_go():
    """Alone within half a second, and sixteen at once within one, on 200 x 200 m."""
    rng = random.Random(4)
    assert max(waits(BIG, 1, rng)[0] for _ in range(40)) <= D.TICK / 2
    assert max(waits(BIG, 16, rng)[-1] for _ in range(8)) <= D.TICK
    assert max(waits(BIG, 16, rng, same=True)[-1] for _ in range(4)) <= D.TICK / 2


def test_a_step_does_no_more_than_its_share(monkeypatch):
    spent = [0]
    for kind in (siege_ways._Far, siege_ways._Leg):
        def work(self, to, cells, was=kind.work):
            left = was(self, to, cells)
            spent[0] += cells - left
            return left
        monkeypatch.setattr(kind, "work", work)
    rng, cells, ways, most = random.Random(6), floor_cells(BIG), Ways(BIG.floor), 0
    for _ in range(40):
        for _ in range(4):
            x, y = rng.choice(cells)
            ways.toward(Walker(), rng.choice(cells), x + 0.5, y + 0.5)
        spent[0] = 0
        ways.work()
        most = max(most, spent[0])
    assert 300 < most <= siege_ways.CELLS_A_STEP


def test_what_a_match_keeps_is_bounded():
    rng, cells = random.Random(9), floor_cells(BIG)
    tracemalloc.start()
    ways = Ways(BIG.floor)
    for _ in range(250):
        x, y = rng.choice(cells)
        ways.toward(Walker(), rng.choice(cells), x + 0.5, y + 0.5)
        while ways.asked:
            ways.work()
    size = tracemalloc.get_traced_memory()[0]
    tracemalloc.stop()
    assert size < 4e6 and len(ways.fars) <= siege_ways.FARS_KEPT


def test_those_who_go_the_same_way_share_it():
    ways, goal = Ways(BIG.floor), (150, 50)
    for i in range(6):
        w = Walker()
        ways.toward(w, goal, 20.5 + i, 50.5) if BIG.floor.free[50 * 200 + 20 + i] else None
        while ways.asked:
            ways.work()
    assert len(ways.fars) == 1 and len(ways.legs) <= 2


def test_pushed_off_his_way_he_goes_on_from_there():
    ways, rng, w, m = Ways(BIG.floor), random.Random(1), Walker(), BIG
    c, goal = (20, 20), (150, 150)
    c, goal = (min(floor_cells(m), key=lambda o, at=at: math.hypot(o[0] - at[0], o[1] - at[1])) for at in (c, goal))
    for step in range(3000):
        if c == goal:
            break
        to = ways.toward(w, goal, c[0] + 0.5, c[1] + 0.5)
        if to is not None:
            c = int(to[0]), int(to[1])
            assert m.floor.free[c[1] * m.size + c[0]]
        if step % 7 == 0:  # somewhere else near by
            for _ in range(4):
                i = c[1] * m.size + c[0]
                out = m.floor.steps[m.floor.out[i]]
                i += rng.choice(out)[0]
                c = i % m.size, i // m.size
        ways.work()
    assert c == goal


# ------------------------------------------------------------------ what changes in a match
def test_a_gate_that_opens_and_a_passage_that_falls_in_are_known_to_all():
    m = MAPS[0].match()
    other, base = MAPS[0].match(), m.bases[0]
    doors = [(i, j) for x, y, w, h in base["doors"] for i in range(x, x + w) for j in range(y, y + h)]
    goal, start = (50, 50), tuple(int(v) for v in m.starts[0])
    w = Walker()
    m.turn({c: WALL for c in doors})
    assert walk(m.ways, start, goal) is None and not m.ways.floor.reached[50 * 100 + 50]
    m.turn({c: OPEN for c in doors[:4]})
    out, _ = walk(m.ways, start, goal)
    assert set(out) & set(doors[:4]) and m.ways.floor.reached[50 * 100 + 50]
    assert walk(other.ways, start, goal) and other.plain is MAPS[0].plain  # the others' ground is as it was
    # somebody on his way when it happens
    m = MAPS[0].match()
    while m.ways.toward(w, goal, *MAPS[0].starts[0]) is None:
        m.ways.work()
    m.turn({c: WALL for c in doors})
    for _ in range(40):
        m.ways.toward(w, goal, *MAPS[0].starts[0])
        m.ways.work()
    assert w.lost


def test_a_closed_passage_only_counts_for_who_knows_of_it():
    f = hall("." * 24, "." * 11 + "#" + "." * 12, *["#" * 11 + "#" + "#" * 12] * 2, "." * 24, *["." + "#" * 22 + "."] * 3)
    ways, a, b = Ways(f), Walker(), Walker()
    ways.shut(b, frozenset({(11, 0)}))
    for w in (a, b):
        ways.toward(w, (20, 1), 2.5, 0.5)
        while ways.asked:
            ways.work()
    assert a.leg is not None and not a.lost and b.lost
    assert ways.floor is f and len(ways.floors) == 1


def test_a_bot_takes_another_way_when_its_own_team_has_closed_this_one():
    """Nobody shoots down what his own side has built: it goes through another of the doors."""
    g = game(1, 5, soldiers=2)
    (p,) = g.bots
    s, base = g.soldiers[p], g.map.bases[0]
    aboard(g, "p1")
    g.bot_goal = lambda _: siege_bots.Goal(50.5, 50.5, 0.0)
    x, y, w, h = max(base["doors"], key=lambda d: d[1])  # the southern one, of 4 m
    for i in range(x, x + w):
        built(g, p, "barricade", i, y)
    b = g.brains[p]
    b.shop_at = None
    put(g, p, x + w / 2, min(y + h + 5, 97)) if g.map.at(int(x + w / 2), min(y + h + 5, 97)) == OPEN else put(g, p, *AT)
    for _ in range(40 * D.TICK):
        g.step(D.DT)
        if math.hypot(s.x - 50.5, s.y - 50.5) < 1.5:
            return
    raise AssertionError((s.x, s.y, b.walker.shut, b.round))


# ------------------------------------------------------------------ nobody is walled in
def cut_off(m, cells) -> bool:
    """The same question, answered by a flood of the whole map."""
    n = m.size
    left = {(i % n, i // n) for i in range(n * n) if m.ground >> i // n * (n + 1) + i % n & 1} - set(cells)
    line = [next(iter(left))]
    left.discard(line[0])
    for x, y in line:
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if c in left:
                left.discard(c)
                line.append(c)
    return bool(left)


def answer(m, cells):
    """And how many steps it took."""
    for steps in range(200):
        got = m.cuts(cells)
        if got is not None:
            return got, steps
        m.spread()
    raise AssertionError("no answer")


@pytest.mark.parametrize("band", [1, 3, siege_map.BAND])
def test_the_check_is_right_however_much_shows_at_once(monkeypatch, band):
    monkeypatch.setattr(siege_map, "BAND", band)
    m, rng = MAPS[0].match(), random.Random(band)
    cells, said, waited = floor_cells(MAPS[0]), set(), 0
    for _ in range(110):
        x, y = rng.choice([(x, y) for x, y in cells if x < 99 and y < 99])
        two = ((x, y), rng.choice(((x + 1, y), (x, y + 1))))
        if not all(m.ground >> b * 101 + a & 1 for a, b in two):
            continue
        got, steps = answer(m, two)
        assert got == cut_off(m, two), two
        said.add(got)
        waited += steps > 0
        if not got:
            for c in two:
                m.put(*c, WORKS)
    for x, y in [c for c in cells if MAPS[0].free_feet[c[1] * 100 + c[0]] and m.free_feet[c[1] * 100 + c[0]]][::200]:  # a nook of one cell, then closed
        for c in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            got, steps = answer(m, (c,))
            assert got == cut_off(m, (c,))
            said.add(got)
            if not got:
                m.put(*c, WORKS)
    assert said == {True, False} and (waited > 0 or band > 1)


def test_a_far_answer_is_spread_over_steps():
    m = BIG.match()  # its floor is one ring now: beside a cell of it the two ends only meet on the far side
    m.ground = sum(1 << y * 201 + x for y in range(1, 199) for x in range(1, 199) if x in (1, 198) or y in (1, 198))
    got, steps = answer(m, ((100, 1),))
    assert got is False and 1 < steps < siege_map.SPREADS
    m.ground &= ~(1 << 198 * 201 + 100)  # broken on the far side: now it does cut
    assert answer(m, ((100, 1),))[0] is True


def test_what_changes_meanwhile_is_asked_anew(monkeypatch):
    monkeypatch.setattr(siege_map, "BAND", 1)
    monkeypatch.setattr(siege_map, "SPREADS", 1)
    m = MAPS[0].match()
    cells = next(((x, y),) for x, y in floor_cells(MAPS[0]) if m.cuts(((x, y),)) is None)
    m.spread()
    m.put(*next(c for c in floor_cells(MAPS[0]) if abs(c[0] - cells[0][0]) > 20), WORKS)
    assert m.cuts(cells) is None and m._cut[1] is m.ground


@pytest.fixture
def slow(monkeypatch):
    """Every answer takes ten steps."""
    cuts, spread = siege_map.SiegeMap.cuts, siege_map.SiegeMap.spread
    monkeypatch.setattr(siege_map.SiegeMap, "cuts", lambda m, cells: cuts(m, cells) if vars(m).get("spreads", 0) >= 10 else None)
    monkeypatch.setattr(siege_map.SiegeMap, "spread", lambda m: (spread(m), setattr(m, "spreads", vars(m).get("spreads", 0) + 1)))


def test_what_he_puts_down_waits_for_the_answer(slow):
    g = game(2)
    s = engineer(g, turret_gun=1)
    g.command("p1", {"act": "place", "what": "turret-gun", "x": s.x + 1.6, "y": s.y})
    assert not g.field.works.all and s in g.field.works.waits and not [p for p in s.paid if p[1] == "no"]
    at = s.x
    run(g, 1.5)
    (b,) = g.field.works.all.values()
    assert s.pack.count("turret-gun") == 0 and abs(b.x - at - 1.6) < 1 and not g.field.works.waits and not [p for p in s.paid if p[1] == "no"]


def test_who_waited_for_nothing_hears_why(slow, monkeypatch):
    g = game(2)
    s = engineer(g, barricade=1)
    assert place(g, s, "barricade") == "wait"
    monkeypatch.setattr(type(g.map), "cuts", lambda *_: True)
    g.step(D.DT)
    assert [p[-1] for p in s.paid if p[1] == "no"] == ["way"] and s.pack.count("barricade") == 1 and not g.field.works.waits


def test_nobody_waits_for_ever(slow, monkeypatch):
    from arcade.games.siege_works import WAITS
    g = game(2)
    s = engineer(g, barricade=1)
    monkeypatch.setattr(type(g.map), "cuts", lambda *_: None)
    assert place(g, s, "barricade") == "wait"
    run(g, (WAITS + 2) / D.TICK)
    assert not g.field.works.waits and [p[-1] for p in s.paid if p[1] == "no"] == ["way"]


@pytest.mark.parametrize("what", ["dies", "goes", "changes his mind"])
def test_who_waited_and_is_gone_builds_nothing(slow, what):
    g = game(3)
    s = engineer(g, turret_gun=1, barricade=1)
    assert place(g, s) == "wait"
    if what == "dies":
        s.alive = False
    elif what == "goes":
        g._leave("p1")
    else:
        assert place(g, s, "barricade") == "wait"
    run(g, 2)
    assert [b.key for b in g.field.works.all.values()] == (["barricade"] if what == "changes his mind" else [])


def test_two_who_wait_never_close_a_way_together():
    """Each of the two alone would leave a way open. Once the first stands, the other's answer is worked out anew."""
    g = game(2)
    m = g.map
    x, y = next((x, y) for x, y in floor_cells(MAPS[0]) if MAPS[0].free_feet[y * 100 + x] and all(MAPS[0].free_feet[b * 100 + a] for a, b in ((x - 2, y), (x + 2, y), (x, y - 1), (x, y + 1)))
                and 30 < x < 70 and not any(m.is_haven(x + i, y) for i in range(-3, 4)))
    for c in ((x, y - 1), (x, y + 1)):
        m.put(*c, WORKS)
    west, east = ((x - 1, y),), ((x + 1, y),)
    assert m.cuts(west) in (None, False)
    assert answer(m, west)[0] is False
    m.put(*west[0], WORKS)
    assert answer(m, east)[0] is True


# ------------------------------------------------------------------ bots
@pytest.mark.parametrize("name, seed", [("cinder-basin", 3), ("twin-ridge", 4)])
def test_no_bot_stands_where_it_wants_to_leave(monkeypatch, name, seed):
    """A minute with 16 bots: nobody with somewhere to go and no enemy in mind stays within 1 m for 4 s."""
    monkeypatch.setattr(siege_map, "MAPS", {**siege_map.MAPS, **siege_map.YARDS})
    g = siege_game(name, seed)
    since: dict = {}
    for step in range(60 * D.TICK):
        g.step(D.DT)
        for b in g.brains.values():
            s = b.s
            goal = b.refuge if b.hides else b.goal
            if not s.alive or b.foe is not None or goal is None or b.shop_at is not None or b.mends or math.hypot(goal.x - s.x, goal.y - s.y) < goal.slack + 1.5:
                since.pop(s.n, None)
                continue
            x, y, n = since.get(s.n, (s.x, s.y, step))
            since[s.n] = (x, y, n) if math.hypot(x - s.x, y - s.y) <= 1 else (s.x, s.y, step)
            assert step - since[s.n][2] < 4 * D.TICK, (s.x, s.y, goal)


def siege_game(name, seed):
    from arcade.games.siege import Game
    g = Game({"map": name, "flags": 3, "soldiers": 16}, random.Random(seed))
    g.seat("p1", "Ann", 0)
    g.begin()
    return g


def test_the_stand_in_is_a_map_bots_can_play_on(monkeypatch):
    """Sixteen of them on 200 x 200 m: they get to flags."""
    load = siege_map.load
    monkeypatch.setattr(siege_map, "load", lambda *a: load(*a) if siege_map.SHIP in a else BIG)
    g = siege_game("cinder-basin", 2)
    for _ in range(60 * D.TICK):
        g.step(D.DT)
        if any(f.by for f in g.mode.flags):
            return
    raise AssertionError([(round(s.x), round(s.y)) for s in g.soldiers.values()])


@pytest.mark.parametrize("x, y", [(30.0, 31.0), (31.0, 31.0), (28.9, 31.4), (30.0, 36.8), (33.2, 34.2)])
def test_a_bot_does_not_dither_before_a_parked_car(x, y):
    """Which corner it goes by is settled by where its way goes on behind the car, not by the next cell."""
    from .test_siege_cars import bots, ready
    g = game(1, soldiers=2)
    put(g, "p1", 20, 90)
    (b,) = bots(g)
    ready(g, 30, 33.8, 0.0)
    b.x, b.y = x, y
    b.queue.clear()
    g.brains[b.pid].shop_at = None
    to = siege_bots.Goal(30.0, 37.0 if y < 35 else 31.0)
    g.bot_goal = lambda _: to
    for _ in range(4 * D.TICK):
        g.step(D.DT)
        if math.hypot(b.x - to.x, b.y - to.y) < 1.2:
            return
    raise AssertionError((b.x, b.y))

"""Nexin Siege's large map, Cinder Basin at 200 x 200 m (docs/arcade/nexin-siege.md "The larger map"): the designer's numbers, held on the finished
file. Path lengths and sight lines, and one short match for the bots."""
import gzip
import itertools
import json
import math
import random
from pathlib import Path

import pytest

from arcade.games import siege_bots, siege_map
from arcade.games import siege_data as D
from arcade.games.siege_map import OPEN, SILL, WALL, problems
from arcade.tools import siege_map_large as large
from arcade.tools import siege_ways_check as ways_check
from arcade.tools.siege_map_basin import to_line
from arcade.tools.siege_map_check import Check, alike, seconds

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
RAW = (siege_map.FOLDER / siege_map.COMING[large.ID]).read_text()
M, FILE = siege_map.load(large.ID), json.loads(RAW)
C, N = Check(M), M.size
FLAG = tuple(M.places[0])
FREE = set(C.free)


def test_the_file_is_what_its_script_makes_and_the_page_has_the_same():
    assert RAW == large.text()
    if PAGE.exists():  # CI sees only this folder
        assert (PAGE / f"{large.ID}.json").read_text() == RAW == (PAGE / f"{large.ID}.{M.hash}.json").read_text()
    assert len(gzip.compress(RAW.encode())) < 30_000  # the limit is 400,000 (M5)


def test_nobody_is_offered_it_yet():
    from arcade.games.siege import Game
    assert large.ID not in siege_map.MAPS and siege_map.DEFAULT == "cinder-basin"
    assert Game({"map": large.ID}).map.id == "cinder-basin"


def test_it_may_be_played_and_says_what_7b_and_7c_need():
    assert N == 200 and problems(M) == [] and M.dressed and not M.has_safe and M.safe == []
    assert len(M.minerals) == 5 and M.named("mineral 1") == M.minerals[0] and all(c in FREE and M.at(*c) == OPEN for c in M.minerals)
    shops = [b["id"] for b in M.bases if "workshop" in b]
    assert shops == ["west", "east"] and C.drive(*(b["workshop"] for b in M.bases if "workshop" in b)) < math.inf
    assert 140 <= len({tuple(p) for p in M.starts}) <= 150
    assert M.landscape >= math.ceil(D.VIEW_W_MAX + D.VIEW_MARGIN)


# ------------------------------------------------------------------ no symmetry (the owner)
def test_it_is_no_turned_or_mirrored_copy_of_itself():
    assert alike(FILE) == []  # 20 m for the large places, the workshops and the mineral places, about the flag and the map's middle


def plan(b) -> list:
    """What is wall, doorway and floor in a building, row by row."""
    return [[M.at(x, y) if M.at(x, y) in (WALL, SILL) else OPEN for x in range(b["x"], b["x"] + b["w"])] for y in range(b["y"], b["y"] + b["h"])]


@pytest.mark.parametrize("id_", ["centre", "west", "east", "north", "south", "warren"])
def test_nor_is_any_large_building(id_):
    """Laid over itself mirrored either way or turned by half, a fifth or more of its walls and doorways fall on something else."""
    p = plan(next(b for b in M.bases if b["id"] == id_))
    p = p[:27] if id_ == "centre" else p  # without the annex, which is on one side only anyway
    solid = sum(c != OPEN for row in p for c in row)
    for other in ([row[::-1] for row in p], p[::-1], [row[::-1] for row in p[::-1]]):
        off = sum(a != OPEN and a != b for r, q in zip(p, other) for a, b in zip(r, q))
        assert off >= 0.2 * solid, (id_, off, solid)


def test_the_sides_are_balanced():
    for half in (lambda x, y: x < 100, lambda x, y: y < 100):
        assert 2 <= sum(half(*p) for p in M.minerals) <= 3
        assert sum(half(*b["workshop"]) for b in M.bases if "workshop" in b) == 1
        assert 6 <= sum(half(b["x"] + b["w"] / 2, b["y"] + b["h"] / 2) for b in M.bases) <= 9
        assert 0.4 * len(M.starts) < sum(half(*p) for p in M.starts) < 0.6 * len(M.starts)


# ------------------------------------------------------------------ snipers
def test_the_lanes_are_long_but_not_too_long_and_each_has_its_own_direction():
    assert 2 <= len(large.LANES) <= 4
    headings = [math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180 for a, b in large.LANES.values()]
    for a, b in itertools.combinations(headings, 2):
        assert 40 <= min(abs(a - b), 180 - abs(a - b))
    for a, b in large.LANES.values():
        assert 60 <= math.dist(a, b) <= 90
        near = [min(FREE, key=lambda c: math.dist(c, p)) for p in (a, b)]  # from one end somebody at the other is in sight
        assert any(math.dist(c, near[1]) < 6 for c in C.field(*near[0], 100))
        assert all(to_line(x, y, a, b) >= 7 for x, y in M.starts) and all(to_line(x + 0.5, y + 0.5, a, b) >= 15 for x, y in M.minerals)


@pytest.mark.parametrize("place", M.minerals)
def test_no_sniper_rules_a_mineral_place(place):
    """At most 80 m2 of ground see it from beyond 60 m, and from each of them there is a way in with 8 m in sight at most."""
    far = C.exposed(place)
    assert len(far) <= 80
    some = []
    for p in far:  # one for every few metres
        if all(math.dist(p, q) > 4 for q in some):
            some.append(p)
    assert all(C.unseen(p, place) <= 8 for p in some)


def test_the_flag_is_not_seen_from_far_off():
    assert C.exposed(FLAG) == []


# ------------------------------------------------------------------ the ground
def test_mineral_places_are_far_apart_and_beside_no_door_or_road():
    roads = [ends for r in large.ROADS for ends in zip(r, r[1:])]
    warren = next(b for b in M.bases if b["id"] == "warren")
    for p in M.minerals:
        assert 35 <= math.dist(p, FLAG) <= 78 and min(to_line(*p, *r) for r in roads) > 10
        inside = warren["x"] < p[0] < warren["x"] + warren["w"] and warren["y"] < p[1] < warren["y"] + warren["h"]
        assert inside or min(math.dist(p, (x + w / 2, y + h / 2)) for b in M.bases for x, y, w, h in b["doors"]) >= 15
    assert min(math.dist(a, b) for a, b in itertools.combinations(M.minerals, 2)) >= 45
    assert sorted(math.dist(p, FLAG) < 50 for p in M.minerals) == [False] * 3 + [True] * 2  # two near, three far


def test_landing_points():
    roads = [ends for r in large.ROADS for ends in zip(r, r[1:])]
    to_goal = [C.spread(tuple(p)) for p in [*M.minerals, *(b["middle"] for b in M.bases)]]
    for x, y in M.starts:
        c = int(x), int(y)
        assert 30 <= math.dist((x, y), FLAG) <= 75 and c in FREE and not M.floor_at(*c)
        assert min(math.dist(c, p) for p in M.minerals) >= 20 and min(to_line(x, y, *r) for r in roads) >= 4
        assert C.cover[c[1] * N + c[0]] <= 6 and min(d[c[1] * N + c[0]] for d in to_goal) <= 50
    assert min(math.dist(a, b) for a, b in itertools.combinations(M.starts, 2)) >= large.APART


def test_every_building_has_two_ways_in_or_more_on_two_sides():
    for b in M.bases:
        assert len(b["doors"]) >= 2
        for x, y, w, h in b["doors"]:
            assert max(w, h) >= 4 and all(M.at(i, j) in (OPEN, SILL) and (i, j) in FREE for i in range(x, x + w) for j in range(y, y + h))
        assert len({(w == 1, x if w == 1 else y) for x, y, w, h in b["doors"]}) >= 2


def test_cover_is_near_everywhere_and_no_open_ground_is_out_of_reach():
    cover = [C.cover[y * N + x] for x, y in C.free]
    assert max(cover) < 6 and sum(cover) / len(cover) < 2.5
    assert all((i % N, i // N) in FREE for i, c in enumerate(M.cells) if c == OPEN)


@pytest.mark.parametrize("b, flag", list(zip(M.bases, M.places)), ids=[b["id"] for b in M.bases[:5]])
def test_the_flag_rooms_can_be_held_but_not_by_two_turrets(b, flag):
    doors = C.ways_in(C.room(flag))
    held = set(C.turrets(flag).values())
    assert len(doors) >= 5 and all(len(d) == 4 for d in doors)
    assert max(v.bit_count() for v in held) <= 3 and max((v | w).bit_count() for v in held for w in held) < len(doors)
    assert C.outranged(flag) == []


def test_a_grenade_off_a_wall_gets_every_turret_in_keystones_vault():
    """Two turrets hold four of its five doorways: none of them stands where only somebody in its sight can hurt it."""
    spots = C.banked(FLAG)
    assert set(spots) == set(C.turrets(FLAG)) and min(spots.values()) >= 5


def test_the_roads_are_in_the_file():
    """The page draws them (siegeRoad.ts); siegeMapLogic.test.ts holds them clear."""
    assert M.roads == [[list(p) for p in r] for r in large.ROADS] and siege_map.load("cinder-basin").roads == []


def test_keystones_flag_is_as_near_to_every_side():
    b = M.bases[0]
    ways = [C.metres((x + (-3 if x == b["x"] else w + 2 if w == 1 else w // 2), y + (-3 if y == b["y"] else h + 2 if h == 1 else h // 2)), FLAG)
            for x, y, w, h in b["doors"][:-1]]
    assert max(ways) < 1.5 * min(ways) and max(map(seconds, ways)) < 5  # the annex is the long way round


def test_a_car_gets_from_shop_to_shop_and_to_every_mineral_place_but_the_warrens():
    shop = next(b["workshop"] for b in M.bases if b["id"] == "west")
    for i, p in enumerate(M.minerals):
        near = [(x, y) for x in range(p[0] - 6, p[0] + 7) for y in range(p[1] - 6, p[1] + 7) if math.dist((x, y), p) <= 6 and C.road[y * N + x]]
        assert bool(near) != (i == 2), p
        assert i == 2 or C.drive(shop, near[0]) < math.inf
    halls = [(x, y) for b in M.bases[:5] for x, y in C.room(b["middle"]) if M.floor_at(x, y)]
    assert not any(C.road[y * N + x] for x, y in halls)


# ------------------------------------------------------------------ bots
def test_bots_know_where_to_go_in_time():
    rng = random.Random(5)
    assert max(ways_check.waits(M, 1, rng)[0] for _ in range(60)) <= D.TICK / 2
    for same in (False, True):
        assert max(ways_check.waits(M, 16, rng, same)[-1] for _ in range(8)) <= D.TICK


def test_bots_get_to_every_place_and_nobody_stands_still(monkeypatch):
    """Sixteen of them, each on a round of its own over every building and mineral place; the dropship's stand-in lets them land."""
    from arcade.games.siege import Game
    yard = ways_check.with_yards(large.ID)
    assert problems(yard) == []
    monkeypatch.setattr(siege_map, "load", lambda *_: yard)
    g = Game({"soldiers": 16}, random.Random(4))
    g.seat("p1", "Ann", 0)
    g.begin()
    places = [*M.minerals, *(tuple(b["middle"]) for b in M.bases)]
    left, aim, since = set(places), {}, {}

    def goal(s):
        """The nearest place nobody has been to yet, each bot another one."""
        k = aim.get(s.n)
        if k is None or k not in left:
            taken = [aim[n] for n in aim if n != s.n]
            k = aim[s.n] = min(left or places, key=lambda p: (taken.count(p), math.dist(p, (s.x, s.y))))
        return siege_bots.Goal(k[0] + 0.5, k[1] + 0.5)
    g.bot_goal = goal
    for step in range(90 * D.TICK):
        g.step(D.DT)
        for b in g.brains.values():
            s, to = b.s, b._pad(g.map) if b.hides else b.goal
            if s.alive:
                left -= {p for p in left if math.dist((s.x, s.y), (p[0] + 0.5, p[1] + 0.5)) < 4}
            if not s.alive or b.foe is not None or to is None or b.shop_at is not None or b.mends or math.hypot(to.x - s.x, to.y - s.y) < to.slack + 1.5:
                since.pop(s.n, None)
                continue
            x, y, n = since.get(s.n, (s.x, s.y, step))
            since[s.n] = (x, y, n) if math.hypot(x - s.x, y - s.y) <= 1 else (s.x, s.y, step)
            assert step - since[s.n][2] < 3 * D.TICK, (s.x, s.y, to)
        if not left:
            return
    raise AssertionError(left)

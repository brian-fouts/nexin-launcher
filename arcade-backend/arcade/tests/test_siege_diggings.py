"""Nexin Siege's second map, The Diggings (docs/arcade/nexin-siege-bug-hunt.md, section 9): what can be worked out before its mode exists.
Path lengths, widths and sight lines, no matches."""
import gzip
import heapq
import math
import os
import subprocess
import sys
from pathlib import Path

import pytest

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege import Game
from arcade.games.siege_map import LOW, OPEN, SILL, WALL, SiegeMap, problems
from arcade.tools import siege_map_diggings as dig
from arcade.tools.siege_map_check import CAR, TURNS, Check, draw, nearest_copy, seconds, twins

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
M = siege_map.load(dig.ID)
C = Check(M)
N = M.size
PAD = C.pads()[0]
B = {b["id"]: b for b in M.bases}
NESTS = ["west", "east", "north"]
MOUTHS = [f"{k} mouth {i}" for k in NESTS for i in (1, 2, 3)]
CORES = [f"{k} core" for k in NESTS]
CRATES = [f"{k} crate" for k in NESTS]
HOLES = [f"{k} hole" for k in M.mode["holes"]]
on = lambda name: (M.marks[name][0] + 0.5, M.marks[name][1] + 0.5)  # noqa: E731
walk = lambda x, y: M.at(x, y) in (OPEN, SILL)  # noqa: E731
GATE = B["camp"]["doors"][0]


def spread(start, ok) -> dict:
    """Metres from here in steps of a cell, over the cells that are `ok`."""
    d, q = {start: 0.0}, [(0.0, start)]
    while q:
        k, (x, y) = heapq.heappop(q)
        if k > d[x, y]:
            continue
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                c, e = (x + i, y + j), k + math.hypot(i, j)
                if (i or j) and e < d.get(c, math.inf) - 1e-9 and ok(*c) and ok(x + i, y) and ok(x, y + j):
                    d[c] = e
                    heapq.heappush(q, (e, c))
    return d


def foot(name) -> set:
    """The cells that a generator, a mouth, a core or a crate fills."""
    (x, y), (w, h) = M.marks[name], M.mode["foot"][name.split()[1 if "mouth" in name else -1]]
    return {(i, j) for i in range(x - w // 2, x - w // 2 + w) for j in range(y - h // 2, y - h // 2 + h)}


def room_for(ok) -> set:
    """Where the middle of something 3 m wide can be, all of it in one piece with the camp's gate."""
    fits = {(x, y) for y in range(1, N - 1) for x in range(1, N - 1) if all(ok(i, j) for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1))}
    q = [(GATE[0] + 3, GATE[1])]
    seen = set(q)
    assert seen <= fits
    while q:
        x, y = q.pop()
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if c in fits and c not in seen:
                seen.add(c)
                q.append(c)
    return seen


BUILT = set().union(*map(foot, ["generator", *MOUTHS, *CORES, *CRATES]))
creature = lambda x, y: walk(x, y) and not M.haven[y * N + x]  # noqa: E731
WIDE = room_for(creature)  # Plateback 2 m, Delver 2.6 m


# ------------------------------------------------------------------ the file
def test_the_file_is_what_its_script_makes_and_the_page_has_the_same():
    raw = (siege_map.FOLDER / siege_map.WAITING[dig.ID]).read_text()
    assert raw == dig.text()
    if PAGE.exists():  # CI sees only this folder
        assert (PAGE / f"{dig.ID}.json").read_text() == raw
        assert (PAGE / f"{dig.ID}.{siege_map.load(dig.ID).hash}.json").read_text() == raw  # what the page asks for
    assert len(gzip.compress(raw.encode())) < 10_000


def test_it_is_not_offered_until_its_page_exists():
    from arcade import catalog
    assert dig.ID not in siege_map.offered() and siege_map.DEFAULT != dig.ID and not siege_map.HUNT
    form = {f["key"]: f for f in catalog.GAMES["nexin-siege"].schema}
    assert form["map"]["choices"] == ["Cinder Basin"] and "bots" not in form
    for name in (dig.ID, M.name):
        assert Game({"map": name}).map.id == siege_map.DEFAULT  # asked for anyway: the first map


def test_the_switch_offers_it():
    """SIEGE_HUNT=1 in the environment: to build the page with."""
    code = ("from arcade import catalog\nfrom arcade.games.siege import Game\n"
            "form = {f['key']: f for f in catalog.GAMES['nexin-siege'].schema}\n"
            "g = Game({'map': form['map']['choices'][1], 'bots': form['bots']['default']})\nprint(g.map.id, g.mode.kind)\nassert 'co-op' in form['map']['choices'][1] and 'creatures' in form['map']['help'] and len(form['map']['choices'][1]) < 64")
    out = subprocess.run([sys.executable, "-c", code], env={**os.environ, "SIEGE_HUNT": "1"}, capture_output=True, text=True, cwd=Path(__file__).parents[2])
    assert out.stdout.split() == [dig.ID, "hunt"], out.stderr


def test_a_server_of_one_match_takes_it_with_the_switch():
    """As docs/game-servers.md has it: the title's environment is that of the announcement and of every match."""
    code = ("from types import SimpleNamespace as N\nfrom arcade import catalog, nexin, warm\nfrom nexin_game import MatchmakerClient\n"
            "assert list(nexin.games()) == ['nexin-siege'] and set(warm.load()) == {'nexin-siege'}\n"
            "spec = catalog.GAMES['nexin-siege']\nsrv = nexin.build(spec, MatchmakerClient('http://mm', 'a', 's', transport=lambda *a: (200, {})))\n"
            "name = next(f for f in srv.declaration()['settings_schema'] if f['key'] == 'map')['choices'][1]\n"
            "ask = {'settings': {'map': name, 'bots': '0'}, 'lineup': [{'team': i // 3, 'seat': i % 3, 'identity_id': str(i), 'name': 'A'} for i in range(12)]}\n"
            "say = lambda: srv.handle_control({'authorization': f'Bearer {srv.control_token}'}, ask)[0]\n"
            "first, second = say(), say()\ns, = srv.live_sessions()\ng = spec.game_class()(s.settings)\n"
            "print(first, second, g.mode.kind, len(s.roster))")
    env = {**os.environ, "SIEGE_HUNT": "1", "NEXIN_GAME": "nexin-siege", "NEXIN_CAPACITY": "1", "NEXIN_START_ID": "x", "DJANGO_SETTINGS_MODULE": "config.settings"}
    out = subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True, cwd=Path(__file__).parents[2])
    assert out.stdout.split() == ["201", "409", "hunt", "12"], out.stderr


def test_nothing_keeps_it_from_being_played():
    assert M.dressed and problems(M) == [] and M.mode["kind"] == "hunt"
    assert list(B) == ["camp", "west-nest", "east-nest", "north-nest", "wheelhouse"] and len({b["landmark"] for b in M.bases}) == 5
    assert all(M.named(k) == v for k, v in M.marks.items()) and {"generator", *MOUTHS, *CORES, *HOLES, *CRATES} == set(M.marks)
    assert "Fallen Crane" in draw(M) and "west hole" in draw(M)


def test_soft_earth_is_read_and_older_files_have_none():
    assert len(M.earth) == N * N and sum(M.earth) > 2000
    assert sum(siege_map.load("cinder-basin").earth) == 0 == sum(siege_map.load("twin-ridge").earth)
    d = dig.build()
    del d["earth"]
    assert not any(SiegeMap(d).earth)


# ------------------------------------------------------------------ the camp
def test_thirty_two_people_start_with_room_and_have_ways_out():
    assert len(M.starts) == len(set(M.starts)) == 32 and all(M.is_haven(*p) for p in M.starts)
    assert min(math.dist(a, b) for a in M.starts for b in M.starts if a != b) > 2 * D.BODY_MAX + 0.5
    for x, y in M.starts:
        assert all(walk(math.floor(x + i), math.floor(y + j)) for i in (-D.BODY_MAX, D.BODY_MAX) for j in (-D.BODY_MAX, D.BODY_MAX))
    assert len(C.exits(M.safe[0])) == 4 and all(len(w) >= 3 for w in C.exits(M.safe[0]))


def test_the_yard_round_the_generator():
    b = B["camp"]
    yard = [(x, y) for x in range(b["x"] + 1, b["x"] + 21) for y in range(b["y"] + 1, b["y"] + 17)]
    assert all(M.at(x, y) != SILL for x, y in yard) and set(yard) > foot("generator")  # 20 x 16 m
    assert sum(walk(*c) for c in yard) > 32 * 7  # m2 each, everybody at home
    x0, y0, x1, y1 = b["x"], b["y"], b["x"] + 21, b["y"] + 17
    gaps = {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) if (x in (x0, x1) or y in (y0, y1)) and walk(x, y)}
    # the gate, a doorway west, one from the workshop, and two from the safe area, which creatures can't use
    south = {(x, y1) for x in [*range(42, 46), *range(54, 58)]}
    assert gaps == {(x, y0) for x in range(47, 53)} | {(x0, y) for y in range(81, 85)} | {(x1, y) for y in range(78, 82)} | south
    assert all(M.haven[(y + 1) * N + x] for x, y in south)
    assert GATE[2:] == [6, 1] and all(M.at(x, GATE[1]) == OPEN for x in range(GATE[0], GATE[0] + 6))


def test_something_to_do_within_seconds():
    assert seconds(C.metres(PAD, B["camp"]["workshop"])) < 5 and seconds(C.metres(PAD, on("generator"))) < 3
    first = [on(f"west mouth {i}") for i in (1, 2, 3)]
    assert seconds(min(C.metres(PAD, p) for p in first) - 30) < 4  # a pack starts when somebody is within 30 m


# ------------------------------------------------------------------ no mirror image (the owner)
def test_the_map_is_no_mirror_image_of_itself():
    """Mirrored or turned by half, every nest is at least 10 m from any other, and so is every surge hole, turned by a quarter too."""
    middle = [(N / 2, N / 2)]
    nests = [(B[f"{k}-nest"]["x"] + B[f"{k}-nest"]["w"] // 2, B[f"{k}-nest"]["y"] + B[f"{k}-nest"]["h"] // 2) for k in NESTS]
    assert nearest_copy(nests, middle, own=False, turns=("a half turn", "a mirror, left for right", "a mirror, top for bottom"))[0] >= 10
    assert nearest_copy([M.marks[k] for k in HOLES], middle)[0] >= 10
    assert twins(M.rocks, N) <= 0.1 * len(M.rocks)
    for turn in TURNS:  # the rows of boulders that are seen at a glance, more loosely
        assert twins(dig.RIDGE, N, 3, turn) <= 0.25 * len(dig.RIDGE), turn
    even = [(14, 50), (86, 50), (50, 16)]  # as it was: two nests are each other's mirror image
    assert nearest_copy(even, middle, own=False)[0] == 0 and twins([[20, 30, 1, 1], [80, 31, 1, 1], [50, 5, 1, 1]], N) == 3


# ------------------------------------------------------------------ walking
@pytest.mark.parametrize("nest, metres", [("west-nest", 61), ("east-nest", 69), ("north-nest", 86)])
def test_the_walks_are_as_long_as_designed(nest, metres):
    assert C.metres(PAD, B[nest]["middle"]) == pytest.approx(metres, rel=0.05)


def test_every_nest_has_a_metal_way_and_a_shorter_one_over_earth():
    start = (int(PAD[0]), int(PAD[1]))
    metal, short = spread(start, lambda x, y: walk(x, y) and not M.earth[y * N + x]), spread(start, walk)
    for k in NESTS:
        to = tuple(B[f"{k}-nest"]["middle"])
        if k == "east":  # the strip inside its gate is metal, the rest of the yard is earth
            assert to not in metal and M.earth[to[1] * N + to[0]] and all(M.floor_at(x, y) == "." for x in range(74, 80) for y in range(37, 45) if walk(x, y))
        else:
            assert 8 < metal[to] - short[to] < 25, k
        a = C.way(PAD, to)
        soft = sum(M.earth[int(y0 + (y1 - y0) * i / 50) * N + int(x0 + (x1 - x0) * i / 50)] * math.dist((x0, y0), (x1, y1)) / 50
                   for (x0, y0), (x1, y1) in zip(a, a[1:]) for i in range(50))
        assert soft > (10 if k != "north" else 3), (k, soft)
        assert metal.keys() >= {M.marks[f"{k} core"]}


def test_soft_earth_is_only_where_a_moundjaw_may_be():
    steps = [(x, y) for x, y in C.free if M.at(x, y) == SILL] + [(i, j) for b in M.bases for x, y, w, h in b["doors"] for i in range(x, x + w) for j in range(y, y + h)]
    far = C._far(steps)
    for i in (i for i, v in enumerate(M.earth) if v):
        x, y = i % N, i // N
        assert M.at(x, y) == OPEN and not M.floor_at(x, y) and not M.haven[i] and far[i] >= 4, (x, y)


def test_a_car_gets_into_every_yard_and_into_no_hall():
    road = lambda c: C.road[c[1] * N + c[0]]  # noqa: E731
    for k in NESTS:
        assert road(M.marks[f"{k} mouth 1"]) and road(M.marks[f"{k} mouth 2"])
        hall = C.room(on(f"{k} core"))
        assert M.marks[f"{k} mouth 3"] in hall and not any(map(road, hall))
        assert len(C.ways_in(hall)) >= 2
        assert C.drive(B["camp"]["workshop"], on(f"{k} mouth 1")) / CAR < 9
    wheelhouse = C.room(B["wheelhouse"]["middle"])
    assert len(C.ways_in(wheelhouse)) == 4 and not any(map(road, wheelhouse))


# ------------------------------------------------------------------ creatures
def test_surge_holes():
    x, y, w, h = M.safe[0]
    pad = [(i, j) for i in range(x, x + w) for j in range(y, y + h) if walk(i, j)]
    for k in HOLES:
        a, b = M.marks[k]
        assert 25 <= C.metres(on(k), on("generator")) <= 35, k
        assert math.hypot(max(x - a - 1, a - x - w, 0), max(y - b - 1, b - y - h, 0)) > 20, k
        assert not any(C.sees(p, (a, b)) for p in pad), k
        assert all(M.earth[j * N + i] for i in range(a - 1, a + 2) for j in range(b - 1, b + 2)), k


def test_every_creature_gets_from_everywhere_to_everything():
    """The widest too, none of them through the safe area."""
    for k in [*HOLES, *MOUTHS, *CORES, "generator"]:
        assert M.marks[k] in WIDE, k


def test_what_the_mode_builds_fits_and_blocks_no_way():
    assert all(walk(*c) for c in BUILT) and len(BUILT) == 12 + 9 * 4 + 3 * 9 + 3
    left = room_for(lambda x, y: creature(x, y) and (x, y) not in BUILT)
    for k in [*HOLES, *MOUTHS, *CORES, "generator"]:
        x, y = M.marks[k]
        assert any(max(abs(i - x), abs(j - y)) <= 4 for i, j in left), k


def test_the_delver_gets_to_the_generator_without_entering_a_hall():
    open_ = room_for(lambda x, y: creature(x, y) and M.at(x, y) == OPEN)
    assert {M.marks[k] for k in HOLES} | {M.marks["generator"]} <= open_


def test_nobody_is_out_of_reach_outside_the_safe_area():
    reach = spread(M.marks["west hole"], creature)
    assert [c for c in C.free if c not in reach and not M.haven[c[1] * N + c[0]]] == []
    assert not any(M.haven[y * N + x] for x, y in reach)


def test_no_dead_ends():
    """No pocket that something 3 m wide fits into but doesn't get to, and every hall and yard has a second way out."""
    free = set(C.free)
    pockets = [(x, y) for x, y in free if all(creature(i, j) for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1)) and (x, y) not in WIDE]
    assert len(pockets) <= 2, pockets
    for b in M.bases:
        assert len(b["doors"]) >= 3, b["id"]


def test_closing_one_way_into_the_yard_leaves_one_not_much_longer():
    """Barricades steer: creatures take an open way that is at most 15 m longer (section 4)."""
    doors = [GATE, B["camp"]["doors"][1], [60, 78, 1, 4]]
    for k in HOLES:
        was = spread(M.marks[k], creature)[M.marks["generator"]]
        for x, y, w, h in doors:
            shut = {(i, j) for i in range(x, x + w) for j in range(y, y + h)}
            assert spread(M.marks[k], lambda i, j: creature(i, j) and (i, j) not in shut)[M.marks["generator"]] - was <= 15, (k, x, y)


def test_rock_pillars_for_the_delver():
    p = [tuple(c) for c in M.mode["pillars"]]
    assert len(p) >= 6 and min(math.dist(a, b) for a in p for b in p if a != b) >= 8
    for x, y in p:
        assert {(i, j) for i in range(x - 2, x + 2) for j in range(y - 2, y + 2) if M.at(i, j) == WALL} == {(x - 1, y - 1), (x, y - 1), (x - 1, y), (x, y)}
    for k in HOLES:
        w = [(a + (c - a) * i / 20, b + (d - b) * i / 20) for (a, b), (c, d) in zip(C.way(on(k), on("generator")), C.way(on(k), on("generator"))[1:]) for i in range(21)]
        assert sum(min(math.dist(c, q) for q in w) < 7 for c in p) >= 2, k


def test_ammo_crates():
    """One at each nest, on free ground outside its car gate where nothing digs (metal; the north one has a plate of its own), and no further on foot from any mouth or core of its nest than 30 m."""
    for k in NESTS:
        x, y = M.marks[f"{k} crate"]
        b = B[f"{k}-nest"]
        assert M.middles[f"{k} crate"] == {"west": (28.5, 47.65), "east": (71.5, 40.65), "north": (39.9, 27.5)}[k]  # where the artist set it
        assert M.at(x, y) == OPEN and (M.floor_at(x, y) or k == "north") and not M.earth[y * N + x] and not M.haven[y * N + x]
        assert not (b["x"] <= x < b["x"] + b["w"] and b["y"] <= y < b["y"] + b["h"])
        for what in (*(f"mouth {i}" for i in (1, 2, 3)), "core"):
            assert C.metres(on(f"{k} crate"), on(f"{k} {what}")) <= 30, (k, what)
    # a car still gets past each of them, and into the yards
    left = bytes(0 if (i % N, i // N) in BUILT else c in (OPEN, SILL) for i, c in enumerate(M.cells))
    fits = {(x, y) for x in range(1, N - 1) for y in range(1, N - 1) if all(left[j * N + i] and M.at(i, j) == OPEN for i in (x - 1, x, x + 1) for j in (y - 1, y, y + 1))}
    shop = tuple(int(v) for v in B["camp"]["workshop"])
    there = spread(shop, lambda x, y: (x, y) in fits)
    for k in NESTS:
        x, y = B[f"{k}-nest"]["middle"]
        assert any(math.dist(c, (x, y)) < 6 for c in there), k


# ------------------------------------------------------------------ open ground
def test_cover_and_edge():
    cover = [C.cover[y * N + x] for x, y in C.free if not M.haven[y * N + x]]
    assert max(cover) < 6 and sum(cover) / len(cover) < 2.5
    assert M.landscape >= math.ceil(D.VIEW_W_MAX + D.VIEW_MARGIN)
    assert all(c in free or M.at(*c) != OPEN for free in [set(C.free)] for c in ((x, y) for y in range(N) for x in range(N)))  # no open ground is out of reach, the corners too
    assert sum(c == LOW for c in M.cells) > 100


@pytest.mark.parametrize("b", M.bases, ids=list(B))
def test_you_know_where_you_are_from_one_screen(b):
    x, y, w, h = b["mark"]
    assert sum(M.at(i, j) == WALL for i in range(x, x + w) for j in range(y, y + h)) >= 12
    sees = lambda i, j: max(x - i - 0.5, i + 0.5 - x - w, 0) < D.VIEW_W and max(y - j - 0.5, j + 0.5 - y - h, 0) < D.VIEW_H  # noqa: E731
    all_ = [(i, j) for i in range(b["x"] + 1, b["x"] + b["w"] - 1) for j in range(b["y"] + 1, b["y"] + b["h"] - 1) if walk(i, j)]
    assert sum(sees(*c) for c in all_) > 0.65 * len(all_)  # the nests are higher than a screen: not from their far halls and wings
    assert sees(*b["middle"])


def test_each_nest_has_its_own_floors():
    floors = [tuple(M.floor_at(*M.marks[f"{k} {what}"]) for what in ("core", "mouth 2")) for k in NESTS]
    assert floors == [(".", ","), (";", ""), (",", ".")]

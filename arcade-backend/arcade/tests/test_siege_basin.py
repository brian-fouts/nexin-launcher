"""Nexin Siege's first map, Cinder Basin: every rule of a good map that can be worked out (docs/arcade/nexin-siege.md "First map", balance
sections 1, 7 and 9). Path lengths, reaches and sight lines, no matches."""
import gzip
import json
import math
from pathlib import Path

import pytest

from arcade.games import siege_data as D
from arcade.games import siege_map
from arcade.games.siege_map import KERB, LOW, OPEN, SILL, WALL, SiegeMap, problems
from arcade.games.siege_sight import Sight
from arcade.tools import siege_map_basin as basin
from arcade.tools.siege_map_check import CAR, Check, alike, draw, seconds

PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend/public/siege"
M = siege_map.load(basin.ID)
C = Check(M)
PADS = C.pads()
IDS = [b["id"] for b in M.bases]
each_base = pytest.mark.parametrize("b, flag", list(zip(M.bases, M.places)), ids=IDS)


def inside(b):
    """The walkable cells within a base's walls."""
    return [(x, y) for y in range(b["y"] + 1, b["y"] + b["h"] - 1) for x in range(b["x"] + 1, b["x"] + b["w"] - 1)
            if M.at(x, y) == OPEN and M.floor_at(x, y)]


# ------------------------------------------------------------------ the file
def test_the_file_is_what_its_script_makes_and_the_page_has_the_same():
    raw = (siege_map.FOLDER / siege_map.MAPS[basin.ID]).read_text()
    assert raw == basin.text()
    if PAGE.exists():  # CI sees only this folder
        assert (PAGE / f"{basin.ID}.json").read_text() == raw
        assert (PAGE / f"{basin.ID}.{siege_map.load(basin.ID).hash}.json").read_text() == raw  # what the page asks for
        assert (PAGE / f"{basin.ID}.ae0626dbece1.json").exists()  # live on 2027-01-02: while a release rolls out its servers still play on it
    assert len(gzip.compress(raw.encode())) < 10_000  # the limit is 400,000 (M5)


def test_it_is_the_map_that_is_played_and_the_yard_is_not_offered():
    assert siege_map.DEFAULT == basin.ID in siege_map.MAPS and "twin-ridge" not in siege_map.MAPS
    for id_ in siege_map.MAPS:
        m = siege_map.load(id_)
        assert m.dressed and problems(m) == []
    assert problems(siege_map.load("twin-ridge")) == [] and siege_map.load("twin-ridge").rocks == []  # a file without the newer parts


def test_it_has_the_bases_flags_and_mode_of_the_brief():
    assert IDS == ["centre", "west", "east", "north", "south"] and [b["id"] for b in M.bases if "workshop" in b] == ["west", "east"]
    assert len({b["name"] for b in M.bases}) == 5
    assert M.places == [b["middle"] for b in M.bases] and M.places[0] == [50, 50]
    assert all(b["w"] * b["h"] < M.bases[0]["w"] * M.bases[0]["h"] for b in M.bases[1:])  # the centre is the largest
    assert M.mode["teams"] == {"max_size": 10, "count": 0} and (M.mode["flags"], M.mode["hold_s"], M.mode["time_s"]) == (1, 60, 1200)
    assert sorted(PADS) == [(19, 19), (19, 81), (81, 19), (81, 81)] and len(M.starts) == 32


# ------------------------------------------------------------------ what the format gained
def spoilt(change):
    d = basin.build()
    change(d)
    return problems(SiegeMap(d))


def test_a_kerb_stops_feet_and_wheels_but_not_sight_or_turrets():
    x, y = 33, 50  # south of Keystone's west door
    assert M.at(x, y) == KERB and M.at(x, y - 1) == SILL and M.at(x, y + 1) == WALL
    assert M.way((50, 50))[y * M.size + x] == -1 and not M.free_feet[(y - 1) * M.size + x - 1]
    assert Sight(M).sees(x - 1.5, y + 0.5, x + 2.5, y + 0.5) and C.sees((x - 2, y), (x + 2, y)) and C.shoots((x - 2, y), (x + 2, y))
    assert not C.sees((x - 2, y + 1), (x + 2, y + 1))
    d = basin.build()
    del d["kerbs"]  # as somebody reads it who doesn't know of them: wall
    assert SiegeMap(d).at(x, y) == WALL


def test_every_doorway_in_a_north_south_wall_has_its_kerb():
    south = [(x, y) for x, y in C.free if M.at(x, y) == SILL == M.at(x, y - 1) != M.at(x, y + 1)]
    assert len(south) == 17 and all(M.at(x, y + 1) == KERB for x, y in south)
    assert all([M.at(x, y - k) for k in range(5)] == [SILL] * 4 + [WALL] for x, y in south)  # 4 m without the kerb
    assert any("hides who stands in it" in p for p in spoilt(lambda d: d["kerbs"].pop(0)))


@pytest.mark.parametrize("change, says", [
    (lambda d: d["props"].pop(0), "nothing to show"),
    (lambda d: d["props"].append(["crate", 50, 50]), "isn't low cover"),
    (lambda d: d["rocks"].append([50.5, 50.5, 1.5, 1]), "isn't solid"),
])
def test_everything_solid_has_something_to_draw(change, says):
    assert any(says in p for p in spoilt(change))


def test_floors_and_rocks_are_read():
    assert M.floor_at(50, 50) == "." and M.floor_at(5, 50) == "," and M.floor_at(78, 50) == ";" and M.floor_at(30, 30) == ""
    x, y, _, tall = M.rocks[0]
    assert M.is_rock(int(x), int(y)) and M.at(int(x), int(y)) == (WALL if tall else LOW) and not M.is_rock(50, 50)
    assert "Keystone" in draw(M)


# ------------------------------------------------------------------ the doorway fight
@each_base
def test_every_base_has_ways_in_wide_enough(b, flag):
    assert len(b["doors"]) >= 4
    for x, y, w, h in b["doors"]:
        gate = b.get("workshop") and h == 1 and all(M.at(i, y) == OPEN for i in range(x, x + w))
        assert (w, h) == (6, 1) if gate else {w, h} == {1, 4} and all(M.at(i, j) == SILL for i in range(x, x + w) for j in range(y, y + h))
    assert len({(x in (b["x"], b["x"] + b["w"] - 1), x if w == 1 else y) for x, y, w, h in b["doors"]}) >= (3 if b["id"] != "north" else 2)


@each_base
def test_the_flag_room_can_be_held_but_not_by_two_turrets(b, flag):
    """Enough ways in, far enough apart: wherever two turrets stand, half of some doorway or more is out of their reach or sight."""
    doors = C.ways_in(C.room(flag))
    held = set(C.turrets(flag).values())
    assert len(doors) >= 5 and all(len(d) == 4 for d in doors)
    assert max(v.bit_count() for v in held) <= 3
    assert max((v | w).bit_count() for v in held for w in held) < len(doors)
    assert any(v.bit_count() >= 2 for v in held)  # and a turret is worth its price


@each_base
def test_no_turret_in_it_is_safe_from_a_start_rifle(b, flag):
    assert C.outranged(flag) == []


@each_base
def test_you_know_where_you_are_from_one_screen(b, flag):
    x, y, w, h = b["mark"]
    for i, j in inside(b):
        assert max(x - i - 0.5, i + 0.5 - x - w, 0) < D.VIEW_W and max(y - j - 0.5, j + 0.5 - y - h, 0) < D.VIEW_H, (i, j)


def test_no_two_bases_look_alike():
    floors = [frozenset(M.floor_at(x, y) for x, y in inside(b)) for b in M.bases]
    assert len(set(floors)) == 5 and len({b["landmark"] for b in M.bases}) == 5


def test_nobody_gets_stuck_in_a_gap():
    """Two metres are free all the way, from every safe area to every place."""
    n = M.size
    ok = {(x, y) for x, y in C.free if all(c in (OPEN, SILL) for c in (M.at(x + 1, y), M.at(x, y + 1), M.at(x + 1, y + 1)))}
    q = [(int(M.starts[0][0]), int(M.starts[0][1]))]
    seen = set(q)
    while q:
        x, y = q.pop()
        for c in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if c in ok and c not in seen:
                seen.add(c)
                q.append(c)
    there = {(x + i, y + j) for x, y in seen for i in (0, 1) for j in (0, 1)}
    missing = [c for c in C.free if c not in there]
    assert len(missing) < 0.01 * n * n and not any(M.is_haven(*c) for c in missing)
    assert all((int(x), int(y)) in there for x, y in [*M.starts, *map(tuple, M.places)])


# ------------------------------------------------------------------ ways and times
def test_the_centre_is_as_far_from_every_safe_area():
    metres = [C.metres(p, M.places[0]) for p in PADS]
    assert max(metres) < 1.05 * min(metres)
    assert 8 < min(map(seconds, metres)) and max(map(seconds, metres)) < 9.7  # balance 1: 9.6 s
    assert max(seconds(d, D.JOBS["heavy"].top) for d in metres) < 12.5


def test_every_safe_area_has_a_workshop_and_another_base_near():
    shop = [min(C.metres(p, M.places[i]) for i in (1, 2)) for p in PADS]
    other = [min(C.metres(p, M.places[i]) for i in (3, 4)) for p in PADS]
    assert max(map(seconds, shop + other)) < 7  # 6.9 s
    assert max(a + b for a, b in zip(shop, other)) < 1.15 * min(a + b for a, b in zip(shop, other))


def test_from_an_outer_base_to_the_centre():
    for flag in M.places[1:]:
        assert 5 < seconds(C.metres(flag, M.places[0])) < 7.5  # balance 1: 7.4 s


def test_a_car_gets_from_base_to_base_and_into_no_hall():
    n = M.size
    for b in M.bases:
        near = [(x, y) for y in range(b["y"] - 4, b["y"] + b["h"] + 4) for x in range(b["x"] - 4, b["x"] + b["w"] + 4)
                if 0 <= x < n and 0 <= y < n and C.road[y * n + x]]
        assert near, b["id"]
        bay = C.room(b["workshop"]) if "workshop" in b else set()
        halls = {c for c in inside(b) if M.floor_at(*c)} - bay
        assert halls and not any(C.road[y * n + x] for x, y in halls), b["id"]
        gates = [d for d in b["doors"] if max(d[2:]) == 6]
        assert len(gates) == (2 if bay else 0) and all(any(C.road[y * n + i] for i in range(x, x + w)) for x, y, w, h in gates)
    shops = [b["workshop"] for b in M.bases if "workshop" in b]
    assert C.drive(*shops) / CAR < 11
    # both are as far from the centre's two fronts
    for front in ((50, 32), (50, 68)):
        a, b = (C.drive(s, front) for s in shops)
        assert abs(a - b) < 0.1 * max(a, b)


# ------------------------------------------------------------------ open ground
def test_cover_is_never_more_than_a_second_away():
    assert max(C.cover[y * M.size + x] for x, y in C.free) < 6  # a rifleman runs 6 m/s
    spread = [C.cover[y * M.size + x] for x, y in C.free]
    assert sum(spread) / len(spread) < 2.5


def test_there_is_no_long_empty_walk():
    """From anywhere to the nearest doorway of a base, or back into a safe area: a few seconds."""
    doors = [c for b in M.bases for x, y, w, h in b["doors"] for c in ((i, j) for i in range(x, x + w) for j in range(y, y + h))]
    far = C._far(doors + [c for pad in M.safe for way in C.exits(pad) for c in way])
    worst = max((far[y * M.size + x], (x, y)) for x, y in C.free)
    assert seconds(worst[0] * 1.2) < 4.7, worst


@pytest.mark.parametrize("pad", M.safe)
def test_nobody_can_lock_a_safe_area(pad):
    ways = C.exits(pad)
    assert len(ways) == 3 and all(len(w) == 4 for w in ways)
    assert C.locks(pad) <= 1  # one enemy with a rifle covers one of the three


def test_a_sniper_has_long_lines_but_never_an_open_field():
    longest, worst, at = C.sniping(4)
    assert 30 < longest <= 35
    # whoever is seen from 20 m or more is out of sight again after this far: 1 s of sprinting, and the bolt alone takes 20 / 13 = 1.5 s
    assert worst < 8.1, at


def test_the_edge_never_shows():
    assert M.landscape >= math.ceil(D.VIEW_W_MAX + D.VIEW_MARGIN)
    assert all(b["x"] >= 2 and b["y"] >= 2 and b["x"] + b["w"] <= 98 and b["y"] + b["h"] <= 98 for b in M.bases)


def test_a_way_is_the_same_however_it_is_worked_out():
    for goal in ((50, 50), (46, 61), (80, 20)):
        assert M.way(goal) == M._flood([goal], lambda c: c in (0, 3))


def test_a_match_starts_on_it():
    from arcade.games.siege import Game
    g = Game({"flags": 5})
    assert g.map is not M and g.map.plain is M.cells and len(g.mode.flags) == 5  # its own copy: people build on it
    for i in range(12):
        g.seat(f"p{i}", f"Ann {i}", i)
    g.begin()
    assert all(M.is_haven(s.x, s.y) for s in g.soldiers.values())
    assert json.loads(json.dumps(g.static()))["map"] == basin.ID


# ------------------------------------------------------------------ the tools, for other maps than this one
def plain(n, **more):
    """An empty map of this size with one hut, rocks, and no safe area."""
    s = basin.Sheet(n)
    hut = {"id": "hut", "at": (n // 2, n // 2), "plan": ["#====####", "#.......#", "#.......#", "=.......=", "=.......=", "=.......=", "=.......=", "k.......k", "#.......#", "####====#"], "props": []}
    s.base(hut)
    low = lambda x, y: (4.5, 3.0, [(1.1, 0), (0.75, 0)]) if x < n // 2 else (basin.COVER, basin.PASS, basin.BOULDERS)  # noqa: E731
    s.rocks_between(basin.gaps(hut), roads=[[(0, 10), (n, 10)]], gear=[], shoulders=[], ridge=[], twin=False, style=low)
    x, y = hut["at"]
    starts = [[i + 0.5, j + 0.5] for j in range(n) for i in range(n) if s.c[j * n + i] == OPEN and not s.floor[j * n + i]][::7]
    return {"id": "plain", "name": "Plain", "size": n, "landscape": 28, "safe_areas": False, "cells": siege_map.pack(WALL if c == KERB else c for c in s.c),
            "kerbs": [[i % n, i // n] for i, c in enumerate(s.c) if c == KERB], "floors": siege_map.pack(s.floor), "props": s.props, "rocks": s.rocks,
            "bases": [{"id": "hut", "x": x, "y": y, "w": 9, "h": 10, "middle": [x + 4, y + 4], "doors": basin.gaps(hut)}], "safe": [], "starts": starts,
            "places": [[x + 4, y + 4]], "mode": {"kind": "flags"}, **more}


def test_a_map_of_another_size_without_safe_areas():
    m = SiegeMap(plain(60))
    assert m.size == 60 and problems(m) == [] and not m.has_safe and siege_map.load(basin.ID).has_safe
    c = Check(m)
    assert max(c.cover[y * 60 + x] for x, y in c.free if not m.floor_at(x, y)) < 6.5
    assert all(m.at(x, 10) == OPEN for x in range(60))  # the road stays free
    assert not any(tall for x, _, _, tall in m.rocks if x < 30) and any(tall for x, _, _, tall in m.rocks if x > 30)  # each side its own stones
    assert len(m.rocks) == len({(x, y) for x, y, _, _ in m.rocks})


@pytest.mark.parametrize("more, says", [
    ({"safe_areas": True}, "outside the safe areas"),
    ({"safe": [[2, 2, 12, 10]]}, "says it has none"),
    ({"starts": [[2.5, 10.5]]}, "fewer than 100 starting places"),
])
def test_safe_areas_are_a_setting_of_the_map(more, says):
    assert any(says in p for p in problems(SiegeMap(plain(60, **more))))


def grown(large, minerals, shops=()):
    """The file of a map of 200 m, as far as its plan goes, with these large places (their middles), mineral places and workshops."""
    bases = [{"id": f"b{i}", "x": x - 12, "y": y - 12, "w": 24, "h": 24, **({"workshop": [x + 5, y]} if i in shops else {})} for i, (x, y) in enumerate(large)]
    return {"size": 200, "bases": bases, "places": [[106, 96]], "names": {f"mineral {i}": list(p) for i, p in enumerate(minerals)}}


def test_a_map_that_is_a_turned_or_mirrored_copy_of_itself_is_found():
    large, minerals = [(55, 27), (118, 26), (29, 112), (138, 150), (181, 158)], [(154, 52), (83, 56), (35, 112), (144, 119), (89, 164)]
    assert alike(grown(large, minerals, shops=(0, 4))) == []
    for turned in ((157, 165), (55, 165), (157, 27)):  # the first place after a half turn about the flag, and in both mirrors
        assert any(p.startswith("large places") for p in alike(grown([large[0], turned], minerals)))
    assert any("quarter" in p for p in alike(grown(large, [(150, 90), (110, 150)])))  # a quarter turn about the middle
    assert any(p.startswith("mineral") for p in alike(grown(large, [*minerals[:4], (103, 170)])))  # on a mirror's line: its own copy
    assert any(p.startswith("workshops") for p in alike(grown([(40, 40), (160, 150)], minerals, shops=(0, 1))))
    assert alike(json.loads(basin.text()))  # the small map is laid out evenly, and the check sees that

"""Nexin Tanks, build 1: the map, driving, shooting, the holding cell and what a page is told."""
import json
import math
import time
from collections import deque
from pathlib import Path

import pytest

from arcade import catalog
from arcade.games import tanks_data as D
from arcade.games import tanks_drive as drive
from arcade.games import tanks_map
from arcade.games.tanks import Game, front, view_box

FRONT = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games"


class Open:
    """Ground without end."""
    def at(self, x, y):
        return 0


def game(n=2):
    """Without bots; test_tanks_bots.py has them. Every city has a house already, beside its command centre."""
    g = Game({})
    g.ai.wake = lambda: None
    for i in range(n):
        pid = f"p{i + 1}"
        assert g.add_player(pid, f"Ann {i + 1}")
        if i < 4:  # the first four each start a city, the others join them in turn
            g.command(pid, {"act": "start", "site": i})
        else:
            g._join(g.players[pid], i % 4)
    for c in g.cities.values():
        b = c.build("house", None, c.site[0] + 7, c.site[1] - 3)
        g.field.block(b.id, b.solid)
        c.coins = float(D.START_COINS)
    g.begin()
    return g


def arm(g, *pids, n=D.CARRY["laser"]):
    """Lasers for these, as if they had been to their factory."""
    for pid in pids:
        g.players[pid].bag["laser"] = n


def put(g, pid, x, y, a=0.0):
    g.players[pid].tank[:] = [float(x), float(y), a, 0.0]


def run(g, seconds, **keys):
    """Steps the game while each named player's page sends its keys, one per step."""
    for _ in range(round(seconds * D.TICK)):
        for pid, k in keys.items():
            if pid in g.players:
                g.command(pid, {"n": g.players[pid].last + 1, "k": [k]})
        g.step(D.DT)


# -------------------------------------------------------------------- map
def test_every_city_has_its_own_ground_and_neighbours_are_half_a_minute_apart():
    m = tanks_map.load()
    around = lambda s, sx, sy, turn: [m.at(s[0] + (sx * u if not turn else sy * v) + 0.5, s[1] + (sy * v if not turn else sx * u) + 0.5)
                                      for v in range(-40, 40, 2) for u in range(-40, 40, 2)]
    plain = [around(s, 1, 1, False) for s in m.sites]
    assert all(sum(map(bool, a)) > 60 and {1, 2} <= set(a) for a in plain)  # lava and rock inside every city's town
    for i, a in enumerate(plain):
        for j, s in enumerate(m.sites):
            for sx, sy, turn in ((sx, sy, t) for sx in (1, -1) for sy in (1, -1) for t in (False, True)):
                if (i, sx, sy, turn) == (j, 1, 1, False):
                    continue
                b = around(s, sx, sy, turn)
                same = sum(1 for p, q in zip(a, b) if p and p == q)
                assert same < 0.5 * sum(map(bool, a)), (i, j, sx, sy, turn)  # however it is turned or mirrored
    for a, b in zip(m.sites, [*m.sites[1:], m.sites[0]]):
        assert 28 <= math.dist(a, b) / D.SPEED <= 36


def test_rock_and_lava_fill_whole_squares_of_every_citys_building_grid():
    m = tanks_map.load()
    for cx, cy in m.sites:
        x0, y0 = (cx - D.BUILD // 2) % D.GRID, (cy - D.BUILD // 2) % D.GRID
        for y in range(y0, m.h - 1, D.GRID):
            for x in range(x0, m.w - 1, D.GRID):
                assert len({m.at(x + a, y + b) for a in range(D.GRID) for b in range(D.GRID)}) == 1, (x, y)


def test_nothing_stands_close_to_a_centre_and_there_is_lava_and_rock():
    m = tanks_map.load()
    for cx, cy in m.sites:
        assert not any(m.at(cx + x + 0.5, cy + y + 0.5) for x in range(-6, 6) for y in range(-6, 6))
        x, y, w, h = drive.cell_box((cx, cy))
        assert not any(m.at(x + i, y + j) for i in range(-1, int(w) + 2) for j in range(-1, int(h) + 2))
    assert m.tiles.count(1) > 5000 and m.tiles.count(2) > 5000


def test_a_tank_reaches_every_city_and_all_open_ground():
    m = tanks_map.load()
    w = m.w
    free = bytearray(w * w)
    for y in range(1, w - 1):
        for x in range(1, w - 1):
            free[y * w + x] = not any(m.tiles[(y + j) * w + x + i] for j in (-1, 0, 1) for i in (-1, 0, 1))
    seen, q = bytearray(w * w), deque([m.sites[0][:2]])
    seen[m.sites[0][1] * w + m.sites[0][0]] = 1
    while q:
        x, y = q.popleft()
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            k = (y + b) * w + x + a
            if free[k] and not seen[k]:
                seen[k] = 1
                q.append((x + a, y + b))
    assert all(seen[s[1] * w + s[0]] for s in m.sites)
    # ground no tank can get near would look like a place to go
    lost = sum(1 for y in range(2, w - 2) for x in range(2, w - 2) if not m.tiles[y * w + x]
               and not any(seen[(y + j) * w + x + i] for j in (-1, 0, 1) for i in (-1, 0, 1)))
    assert lost < w * w * 0.002


def test_the_page_has_the_same_map_and_the_drives_are_current():
    if not FRONT.exists():
        pytest.skip("no frontend beside this backend")
    from arcade.tools import tanks_drive_record
    assert (FRONT / "tanksMap.json").read_text() == tanks_map.FILE.read_text()
    assert json.loads((FRONT / "tanksDrive.fixture.json").read_text()) == json.loads(json.dumps(tanks_drive_record.record()))


# -------------------------------------------------------------------- driving
def test_full_speed_in_half_a_second_a_stop_as_fast_and_backing_up_at_once():
    s = (0.0, 0.0, 0.0, 0.0)
    for _ in range(15):
        s = drive.drive(Open(), *s, D.FWD)
    assert s[3] == pytest.approx(6.0)
    for _ in range(15):
        s = drive.drive(Open(), *s, 0)
    assert s[3] == pytest.approx(0.0)
    for _ in range(30):
        s = drive.drive(Open(), *s, D.BACK)
    assert s[3] == pytest.approx(-D.REVERSE)
    s = (0.0, 0.0, 0.0, D.SPEED)
    for _ in range(8):  # from full speed it rolls back after a quarter of a second
        s = drive.drive(Open(), *s, D.BACK)
    assert s[3] <= 0 and s[0] < 1


def test_it_never_moves_sideways_and_turns_half_a_circle_a_second():
    s = (0.0, 0.0, 0.0, 0.0)
    for _ in range(30):
        s = drive.drive(Open(), *s, D.RIGHT)
    assert (s[0], s[1]) == (0.0, 0.0) and abs(abs(s[2]) - math.pi) < 1e-9
    for _ in range(60):
        x, y, a, v = s
        s = drive.drive(Open(), *s, D.FWD | D.LEFT)
        off = (s[0] - x) * -math.sin(s[2]) + (s[1] - y) * math.cos(s[2])
        assert abs(off) < 1e-9


def test_lava_rock_and_walls_stop_a_tank():
    m = tanks_map.load()
    for k in range(40):
        a = k * math.pi / 20
        cx, cy = m.sites[0][0], m.sites[0][1] + 6
        walls = [(cx - 3, cy - 9, D.BUILD, D.BUILD - D.BAY)]  # the command centre
        s = (float(cx), float(cy), a, 0.0)
        for _ in range(400):
            s = drive.drive(m, *s, D.FWD, walls)
            assert m.at(s[0], s[1]) == 0
            for x, y, w, h in walls:
                assert not (x < s[0] < x + w and y < s[1] < y + h)


@pytest.mark.parametrize("other", ["p2", "p5"])  # a rival, a teammate
def test_tanks_drive_through_each_other_and_push_nobody(other):
    g = game(5)
    put(g, "p1", 66, 90)
    put(g, other, 60, 90)
    run(g, 3, **{other: D.FWD})
    assert g.players["p1"].tank[:2] == [66.0, 90.0]
    x, y = g.players[other].tank[:2]
    assert x > 75 and y == 90.0  # as far as on empty ground, and straight on


def test_sending_more_steps_never_drives_faster():
    g = game(1)
    put(g, "p1", 76, 90)
    x = g.players["p1"].tank[0]
    for i in range(30):
        g.command("p1", {"n": i * 30, "k": [D.FWD] * 30})
        g.step(D.DT)
    assert g.players["p1"].tank[0] - x <= 6.0
    assert g.players["p1"].ack <= g.players["p1"].last


def test_a_silent_page_stops_its_tank():
    g = game(1)
    put(g, "p1", 76, 90)
    run(g, 1, p1=D.FWD)
    run(g, 1)
    assert g.players["p1"].tank[3] == 0


@pytest.mark.parametrize("msg", [{}, {"n": "1", "k": [1]}, {"n": 1, "k": "x"}, {"n": True, "k": [1]}, {"n": -1, "k": [1]},
                                 {"n": 1, "k": ["a"]}, {"n": 1, "k": [None]}, {"n": 1e9, "k": [1]}, {"act": 5}])
def test_nonsense_is_ignored(msg):
    g = game(1)
    g.command("p1", msg)
    g.step(D.DT)
    assert g.players["p1"].keys == 0


# -------------------------------------------------------------------- shooting
def test_you_start_without_a_gun_and_shoot_only_what_you_picked_up():
    g = game(2)
    put(g, "p1", 60, 90)
    put(g, "p2", 66, 90)
    assert g.players["p1"].bag == {}
    run(g, 2, p1=D.FIRE | D.ROCKET)
    assert not any(e["k"] == "shot" for e in g.fx) and g.players["p2"].hp == 100
    arm(g, "p1")
    run(g, 1.4, p1=D.FIRE)
    assert sum(e["k"] == "shot" for e in g.fx) == 3 and g.players["p1"].bag["laser"] == 1  # one laser keeps firing


def test_four_lasers_in_one_and_a_half_seconds_destroy_a_tank():
    g = game(2)
    arm(g, "p1")
    put(g, "p1", 60, 90)
    put(g, "p2", 66, 90)
    t = 0
    while g.players["p2"].tank and t < 200:
        run(g, D.DT, p1=D.FIRE)
        t += 1
    assert g.players["p2"].tank is None
    assert 1.5 <= t * D.DT <= 1.8  # the time between the first shot and the fourth, and the flight
    assert (g.players["p1"].kills, g.players["p2"].deaths) == (1, 1)


def test_a_laser_reaches_its_range_from_the_muzzle_and_no_further():
    for gap, hit in ((D.LASER["range"] + D.MUZZLE + D.SHOT_HIT_R - 0.05, True), (D.LASER["range"] + D.MUZZLE + D.SHOT_HIT_R + 0.05, False)):
        g = game(2)
        put(g, "p1", 60, 90)
        put(g, "p2", 60 + gap, 90)
        arm(g, "p1")
        run(g, 0.1, p1=D.FIRE)
        run(g, 1)
        assert (g.players["p2"].hp < 100) is hit


def test_shots_fly_straight_over_lava_and_stop_at_rock():
    m = tanks_map.load()
    lava = next((x, y) for y in range(60, 250) for x in range(20, 240)
                if all(m.at(x + i, y) == 0 for i in (-3, -2, -1, 4, 5)) and all(m.at(x + i, y) == 1 for i in range(4)))
    assert drive.rock_ahead(m, lava[0] - 2, lava[1] + 0.5, 1, 0, 8) == 8
    rock = next((x, y) for y in range(60, 250) for x in range(20, 240)
                if all(m.at(x - i, y) != 2 for i in (1, 2, 3)) and m.at(x, y) == 2)
    assert drive.rock_ahead(m, rock[0] - 2, rock[1] + 0.5, 1, 0, 8) == pytest.approx(2)


def test_friendly_fire_counts_but_earns_nothing():
    g = game(5)  # the fifth joins the first one's city
    a, b = g.players["p1"], g.players["p5"]
    assert a.team == b.team
    put(g, "p1", 60, 90)
    put(g, "p5", 66, 90)
    arm(g, "p1")
    run(g, 2.5, p1=D.FIRE)
    assert b.tank is None and a.kills == 0


def test_a_shot_hits_the_first_tank_in_its_way():
    g = game(3)
    put(g, "p1", 60, 90)
    put(g, "p2", 65, 90)
    put(g, "p3", 69, 90)
    arm(g, "p1")
    run(g, 0.1, p1=D.FIRE)
    run(g, 1)
    assert g.players["p2"].hp == 75 and g.players["p3"].hp == 100


# -------------------------------------------------------------------- the holding cell
def test_the_cell_holds_a_person_on_foot_for_fifteen_seconds():
    g = game(6)  # the sixth is in the second one's city, so it isn't lost
    p = g.players["p2"]
    g._hurt(p, 100, 1, 0)
    g.step(D.DT)
    x, y, w, h = drive.cell_box(g.map.sites[p.team])
    run(g, 14.9, p2=D.FWD | D.LEFT | D.FIRE)
    assert p.tank is None and x < p.foot[0] < x + w and y < p.foot[1] < y + h
    assert not g.shots
    run(g, 0.2)
    assert p.foot is None and p.hp == 100
    assert not any(bx < p.tank[0] < bx + bw and by < p.tank[1] < by + bh for bx, by, bw, bh in g.field.solids.values())


@pytest.mark.parametrize("i", range(4))
def test_the_cell_is_inside_the_command_centre_on_every_site(i):
    g = game(4)
    c = g.cities[i]
    x, y, w, h = drive.cell_box(c.site)
    bx, by, bw, bh = c.centre.solid
    assert bx < x and by < y and x + w < bx + bw and y + h < by + bh
    assert not any(k[0] < x + w and x < k[0] + k[2] and k[1] < y + h and y < k[1] + k[3] for k in front(c.site))  # its ground is the building's own


def test_nobody_in_the_cell_can_be_hit():
    g = game(6)  # the sixth is in the second one's city, so it isn't lost
    p = g.players["p2"]
    g._hurt(p, 100, 1, 0)
    g.step(D.DT)
    put(g, "p1", p.foot[0], p.foot[1] + 8, -math.pi / 2)
    arm(g, "p1")
    run(g, 5, p1=D.FIRE)
    assert p.deaths == 1


# -------------------------------------------------------------------- people
def test_four_cities_of_four_and_no_more():
    g = game(16)
    assert not g.add_player("p17", "Late")
    assert sorted(sum(p.team == t for p in g.players.values()) for t in range(4)) == [4, 4, 4, 4]
    assert all(g.cities[p.team].centre.on_bay(*p.tank[:2]) for p in g.players.values())  # there is room for three; a fourth joins them


def test_a_place_is_kept_for_a_minute_and_the_tank_stands_still():
    g = game(2)
    put(g, "p1", 60, 90)
    run(g, 1, p1=D.FWD)
    g.set_connected("p1", False)
    run(g, 1)
    at = list(g.players["p1"].tank)
    run(g, 58)
    assert g.players["p1"].tank == at
    g.set_connected("p1", True)
    run(g, 5)
    assert "p1" in g.players
    g.set_connected("p1", False)
    run(g, 60.1)
    assert "p1" not in g.players and "p1" not in g.names
    assert g.add_player("p1", "Ann")


def test_leaving_frees_the_place_at_once():
    g = game(2)
    g.command("p1", {"act": "leave"})
    assert "p1" not in g.players


# -------------------------------------------------------------------- what a page is told
def test_a_page_knows_only_what_is_on_its_screen():
    g = game(2)
    put(g, "p1", 60, 90)
    put(g, "p2", 60 + view_box(D.ASPECT_DEFAULT)[0] / 2 + D.VIEW_PAD + 1, 90)
    assert g.view("p1")["tanks"] == []
    put(g, "p2", 70, 90)
    v = g.view("p1")
    assert [r[0] for r in v["tanks"]] == [g.players["p2"].n]
    assert "hp" not in json.dumps(v["tanks"]) and len(v["tanks"][0]) == 5  # a rival's health stays its own


def test_sounds_and_shots_far_away_are_not_told_either():
    g = game(3)
    put(g, "p1", 60, 90)
    put(g, "p2", 66, 90)
    arm(g, "p1")
    run(g, 0.05, p1=D.FIRE)
    shot = next(e for e in g.fx if e["k"] == "shot")
    assert g.fx_visible("p1", shot) and g.fx_visible("p2", shot)
    assert not g.fx_visible("p3", shot) and not g.fx_visible(None, shot)


def test_a_watcher_sees_nothing_of_the_map():
    assert set(game(2).view(None)) == {"t", "bv", "board", "teams"}


def test_the_player_list_goes_out_only_when_it_changed():
    g = game(2)
    v = g.view("p1")
    assert "board" in v and "board" not in g.view("p1", v["bv"])


def test_an_update_is_small_and_a_step_quick():
    g = game(16)
    for i, p in enumerate(g.players.values()):
        p.tank[:] = [60.0 + i % 4 * 3, 84.0 + i // 4 * 3, i * 0.4, 0.0]
        p.hp = 10 ** 9
        p.bag["laser"] = 10 ** 6
    took = []
    for _ in range(300):
        for pid, p in g.players.items():
            g.command(pid, {"n": p.last + 1, "k": [D.FIRE | (D.LEFT if p.n % 2 else D.FWD)]})
        t0 = time.perf_counter()
        g.step(D.DT)
        took.append(time.perf_counter() - t0)
    assert len(json.dumps(g.view("p1", g.board_v), separators=(",", ":"))) < 2000
    assert sorted(took)[150] < 0.004


def test_it_is_in_the_catalog():
    s = catalog.GAMES["nexin-tanks"]
    assert s.lobby["seats"] == 16 and s.roster == "unlocked" and not s.roster_locked
    assert s.game_class() is Game


def test_every_window_shows_the_same_area_in_its_own_shape():
    for a in (0.2, 1, 1.75, 2.9, 50):
        w, h = view_box(a)
        assert w * h == pytest.approx(D.VIEW_AREA)
    g = game(2)
    put(g, "p1", 60, 90)
    put(g, "p2", 60, 90 + 14)
    assert g.view("p1")["tanks"] == []  # a wide window doesn't reach that far down
    g.command("p1", {"aspect": 1.0})
    assert len(g.view("p1")["tanks"]) == 1
    for bad in ("2", None, True, float("nan"), [1]):
        g.command("p1", {"aspect": bad})
    assert len(g.view("p1")["tanks"]) == 1

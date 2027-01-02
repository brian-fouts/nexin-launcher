"""Nexin Siege, plan step 2: the map file and its mode, movement, sight, what a page is told, and what a step costs."""
import asyncio
import gzip
import json
import math
import random
import re
from pathlib import Path
from types import SimpleNamespace

import pytest

from arcade import catalog, room
from arcade.games import siege, siege_data as D, siege_map, siege_modes, siege_move, siege_sight
from arcade.games.siege import Game
from arcade.games.siege_field import Body, Shot
from arcade.games.siege_works import Built
from arcade.games.siege_view import UNCONFIRMED_MAX, Viewer
from arcade.tools import siege_map_make, siege_move_record

from .conftest import FakeServer, Sock, seat
from .timing import perf_scale, tickwise_min

GAMES = Path(siege.__file__).parent
PAGE = Path(__file__).resolve().parents[3] / "arcade-frontend"


@pytest.fixture(autouse=True)
def the_yard(monkeypatch):
    """The engine is tested on its own small layout, so that changing the map people play breaks nothing here (that one: test_siege_basin.py)."""
    monkeypatch.setattr(siege_map, "DEFAULT", "twin-ridge")


def game(n=2, seed=1, **settings):
    """n soldiers, each alone in a team, standing far from each other in the safe areas."""
    g = Game(settings, random.Random(seed))
    for i in range(n):
        assert g.seat(f"p{i + 1}", f"Ann {i + 1}", i)
    g.begin()
    return g


def put(g, pid, x, y, a=0.0):
    s = g.soldiers[pid]
    s.x, s.y, s.a, s.vx, s.vy = x, y, a, 0.0, 0.0
    return s


def told(g, pid):
    return json.loads(g.view_text(Viewer(pid)))


def hold(g, pid, keys, a, steps=1):
    for _ in range(steps):
        g.command(pid, {"type": "input", "n": g.soldiers[pid].last + 1, "k": [keys], "a": [a]})
        g.step(D.DT)


# ------------------------------------------------------------------ the map file (M1, M4, M5)
def test_the_map_file_is_what_its_script_makes_and_the_page_has_the_same():
    raw = (GAMES / siege_map.YARDS["twin-ridge"]).read_text()
    assert raw == siege_map_make.text()
    if PAGE.exists():  # CI sees only this folder
        assert (PAGE / "public/siege/twin-ridge.json").read_text() == raw
    assert len(gzip.compress(raw.encode())) < 400_000


def test_the_map_has_what_the_balance_doc_says():
    m = siege_map.load()
    assert m.size == 100 and [b["middle"] for b in m.bases] == [[50, 50], [14, 50], [86, 50], [50, 14], [50, 86]]
    assert sorted((x + w / 2, y + h / 2) for x, y, w, h in m.safe) == [(19, 19), (19, 81), (81, 19), (81, 81)]
    assert sum("workshop" in b for b in m.bases) == 2
    assert m.mode["kind"] == "flags" and m.mode["teams"] == {"max_size": 10, "count": 0} and m.mode["flags"] == 1
    assert (m.mode["hold_s"], m.mode["time_s"]) == (60, 1200) and m.mode["tiebreaks"]


def test_every_map_in_the_selector_may_be_played():
    for id_ in siege_map.MAPS:
        assert siege_map.problems(siege_map.load(id_)) == []


@pytest.mark.parametrize("spoil, says", [
    (lambda d, c: [c.__setitem__(48 * 100 + 35 + 100 * j, 1) for j in range(2)], "narrower"),
    (lambda d, c: [c.__setitem__(y * 100 + x, 1) for x, y, w, h in d["bases"][0]["doors"] for x in range(x, x + w) for y in range(y, y + h)], "on foot"),
    (lambda d, c: [c.__setitem__(50 * 100 + x, 1) for x in (49, 50)], "objective inside"),
    (lambda d, c: d.__setitem__("landscape", 10), "edge"),
    (lambda d, c: d["starts"].append([50, 30]), "outside the safe"),
    (lambda d, c: (c.__setitem__(3250, 1), c.__setitem__(3351, 1)), "corner"),
    (lambda d, c: [c.__setitem__(y * 100 + x, 3) for y in (41, 58) for x in range(5, 11)], "workshop"),
])
def test_a_broken_map_is_kept_out(spoil, says):
    d = siege_map_make.build()
    c = bytearray(siege_map.unpack(d["cells"], 10_000))
    spoil(d, c)
    d["cells"] = siege_map.pack(c)
    assert any(says in p for p in siege_map.problems(siege_map.SiegeMap(d)))


def test_ways_lead_to_any_named_place():
    m = siege_map.load()
    assert {"centre", "west", "east workshop"} <= set(m.names)
    for name, goal in m.names.items():
        x, y = m.starts[0]
        for _ in range(400):
            x, y = m.toward(goal, x, y)
        assert (int(x), int(y)) == goal, name


@pytest.mark.parametrize("given, flags", [(None, 1), (3, 3), ("2", 2), (0, 1), (99, 5), ("x", 1), (True, 1), ([], 1), (2.5, 1)])
def test_bad_settings_fall_back(given, flags):
    g = Game({"flags": given, "map": given}, random.Random(1))
    assert len(g.mode.flags) == flags and g.map.id == "twin-ridge"


# ------------------------------------------------------------------ the mode is the map's business (M2, M3)
def test_only_the_game_and_the_modes_know_there_is_a_mode():
    for name in ("data", "move", "sight", "field", "view", "bots"):
        code = (GAMES / f"siege_{name}.py").read_text()
        code = re.sub(r'""".*?"""|#.*', "", code, flags=re.S)
        assert not re.search(r"\bflags?\b|\.mode\b|siege_modes", code, re.I), name
    for name in ("field", "bots", "view"):  # who is a friend is the mode's answer (Bug Hunt E1)
        assert not re.search(r"\.team\s*[!=]=", (GAMES / f"siege_{name}.py").read_text()), name


class MostKills(siege_modes.Mode):
    """A second mode: no flags, two sides, most kills."""
    kind = "kills"

    def __init__(self, game, cfg, settings):
        super().__init__(game, cfg, settings)
        self.score, self.calls = {}, []

    def friends(self, team):
        return {t for t in range(100) if t % 2 == team % 2}

    def start(self):
        self.calls.append("start")

    def death(self, s, by):
        self.score[by.team % 2] = self.score.get(by.team % 2, 0) + 1

    def view(self):
        return [self.score.get(0, 0), self.score.get(1, 0)]

    def result(self):
        return "Side 1 won" if self.score.get(0, 0) >= 1 else None


def test_a_mode_without_flags_plays_on_the_same_soldiers(monkeypatch):
    monkeypatch.setitem(siege_modes.MODES, "kills", MostKills)
    m = siege_map.load()
    monkeypatch.setattr(m, "mode", {"kind": "kills", "teams": {"max_size": 10, "count": 2}})
    g = game(3)
    assert g.mode.calls == ["start"]
    put(g, "p1", 46, 51.5)
    put(g, "p3", 49, 51.5)  # p1's friend by the mode's word, in another team; first in the line of fire
    put(g, "p2", 52, 51.5)
    for _ in range(120):
        hold(g, "p1", D.FIRE, 0.0)
        if g.result:
            break
    assert g.result == "Side 1 won" and g.soldiers["p3"].hp == 100 and g.soldiers["p2"].deaths == 1
    assert '"m":[1,0]' in g.view_text(Viewer("p1")) or g.field.steps % siege_modes.PUBLIC_EVERY


def test_a_flag_is_carried_counted_dropped_and_wins():
    g = game(2)
    a, f = put(g, "p1", 50, 50), g.mode.flags[0]
    g.step(D.DT)
    assert f.by is None  # still locked
    g.t = 90
    g.step(D.DT)
    assert f.by is a and a.tags == {"no_ride", "no_cloak"} and a.cap == 5.5
    for _ in range(30):
        g.step(D.DT)
    assert g.mode.count == pytest.approx(1, abs=0.07)
    a.hp = 1
    put(g, "p2", 53, 50, math.pi)
    for _ in range(20):
        hold(g, "p2", D.FIRE, math.pi)
    assert not a.alive and f.by is None and not a.tags and a.cap == math.inf and (f.x, f.y) == (a.x, a.y)
    b = put(g, "p2", f.x, f.y)
    for _ in range(61 * 30):
        g.step(D.DT)
        if g.result:
            break
    assert f.by is b and g.result == "Ann 2 won" and g.mode.count == pytest.approx(33)  # 30 s, and 3 for the one in the team


# ------------------------------------------------------------------ moving (P1)
def test_the_pages_fixture_is_up_to_date():
    if siege_move_record.FILE.exists():
        assert json.loads(siege_move_record.FILE.read_text()) == json.loads(json.dumps(siege_move_record.record()))


def body(x, y, vx=0.0, vy=0.0):
    return SimpleNamespace(x=x, y=y, vx=vx, vy=vy)


@pytest.mark.parametrize("job", list(D.JOBS))
def test_a_soldier_stops_in_a_second_and_turns_round_at_once(job):
    m, j = siege_map.load(), D.JOBS[job]
    s = body(50, 32)
    for _ in range(6):
        siege_move.move(m, s, D.RIGHT, -math.pi / 2, j.top, 1.0, j.r)
    assert s.vx == pytest.approx(j.top)
    steps = 0
    while s.vx:
        siege_move.move(m, s, 0, 0.0, j.top, 1.0, j.r)
        steps += 1
    assert steps * D.DT == pytest.approx(1.0, abs=0.05)
    s = body(50, 32, j.top)
    for _ in range(6):  # the opposite key: 0.2 s
        siege_move.move(m, s, D.LEFT, -math.pi / 2, j.top, 1.0, j.r)
    assert s.vx <= 0


def test_weight_slows_and_stops():
    assert D.load_factor(35, 35) == 1 and D.load_factor(35.01, 35) == pytest.approx(0.5, abs=0.001)
    assert D.load_factor(52.5, 35) == 0 and D.load_factor(90, 35) == 0
    m, s = siege_map.load(), body(50, 32)
    for _ in range(30):
        siege_move.move(m, s, D.FWD, 0.0, 6.0, 0.0, 0.4)
    assert (s.x, s.vx) == (50, 0)


def test_nobody_ends_up_in_a_wall():
    m, rng = siege_map.load(), random.Random(4)
    for _ in range(40):
        s = body(*rng.choice(m.starts))
        a = rng.uniform(-3, 3)
        for i in range(400):
            a += rng.uniform(-0.3, 0.3)
            siege_move.move(m, s, rng.choice((1, 1, 1, 4, 8, 2)), a, 8.9, 1.0, 0.5)
            assert m.at(int(s.x), int(s.y)) in (siege_map.OPEN, siege_map.SILL)


# ------------------------------------------------------------------ shots
def test_a_shot_bounces_as_often_as_its_weapon_says_and_stops_at_a_safe_area():
    m = siege_map.load()
    s = SimpleNamespace(x=44.0, y=53.5, vx=-11.0, vy=0.0, bounces=1, over=0)  # off the wall at x 42, back through the hall, ends at 58
    flew = 0
    while siege_move.fly(m, s):
        flew += 1
    assert s.bounces == 0 and s.vx == 11 and s.x == pytest.approx(58, abs=0.01) and flew * D.DT * 11 == pytest.approx(18, abs=0.4)
    s = SimpleNamespace(x=27.0, y=19.0, vx=-11.0, vy=0.0, bounces=3, over=0)
    steps = 0
    while siege_move.fly(m, s):
        steps += 1
        assert steps < 30
    assert s.x == pytest.approx(25, abs=0.01) and s.bounces == 3


def test_a_kerb_stops_feet_but_not_shots_or_sight():
    m = siege_map.load("cinder-basin")
    i = m.cells.index(siege_map.KERB)
    x, y, r = i % m.size + 0.5, i // m.size - 0.5, D.JOBS["rifleman"].r  # in the doorway, just north of it
    s = body(x, y)
    for _ in range(30):
        siege_move.move(m, s, D.FWD, math.pi / 2, 6.0, 1.0, r)
    assert s.x == pytest.approx(x) and s.y == pytest.approx(i // m.size - r)
    shot = SimpleNamespace(x=x, y=y, vx=0.0, vy=11.0, bounces=0, over=0)
    assert all(siege_move.fly(m, shot) for _ in range(3)) and shot.y > i // m.size
    assert siege_sight.Sight(m).sees(x, y, x, y + 1)


def test_a_shot_goes_over_low_cover_only_from_close_behind_it():
    m = siege_map.load()  # crates at x 47-48, y 47
    near = SimpleNamespace(x=46.5, y=47.5, vx=11.0, vy=0.0, bounces=0, over=5)
    far = SimpleNamespace(x=44.0, y=47.5, vx=11.0, vy=0.0, bounces=0, over=5)
    assert all(siege_move.fly(m, near) for _ in range(10))
    assert not all(siege_move.fly(m, far) for _ in range(10))


def test_a_hundred_fire_messages_fire_one_shot():
    g = game(1)
    put(g, "p1", 50, 32)
    for i in range(100):
        g.command("p1", {"n": i, "k": [D.FIRE], "a": [0.0]})
    g.step(D.DT)
    assert len(g.field.shots) == 1
    assert len(g.soldiers["p1"].queue) <= D.QUEUE_MAX


def test_the_shots_of_a_full_room_always_fit():
    assert D.peak_shots(40, 8) <= D.SHOTS_MAX


def test_who_is_hit_and_who_is_not():
    g = game(3)
    a, b = put(g, "p1", 46, 51.5), put(g, "p2", 52, 52)
    g.soldiers["p3"].team = 0
    c = put(g, "p3", 49, 51.5)
    hold(g, "p1", D.FIRE, 0.0, 30)
    assert b.hp < 100 and c.hp == c.j.health and a.hp == a.j.health
    put(g, "p2", 20, 19)  # in a safe area
    put(g, "p1", 27, 19)
    hp = b.hp
    hold(g, "p1", D.FIRE, math.pi, 30)
    assert hp < b.hp <= hp + 25.1  # which heals


# ------------------------------------------------------------------ near and in sight (T4, T5)
def test_a_soldier_alone_is_looked_at_by_nobody():
    g = game(2)
    put(g, "p1", 2, 2)
    put(g, "p2", 97, 97)
    g.step(D.DT)
    g.field.grid.checks = 0
    hold(g, "p1", D.FIRE, 0.0, 5)
    assert g.field.grid.checks <= 5  # its own shots meet itself in its own square, nobody else
    g.field.grid.checks = 0
    assert g.field.grid.near(20, 20, 60, 40) == [] and g.field.grid.checks == 0


def test_walls_block_sight_both_ways_and_low_cover_does_not():
    s = siege_sight.Sight(siege_map.load())
    assert s.sees(38.5, 45.5, 39.5, 52.5) and not s.sees(38.5, 45.5, 46.5, 45.5)  # the inner wall at x 41
    assert s.sees(38.5, 50.0, 55.5, 50.0)  # through the doorway, over the crates
    rng = random.Random(2)
    for _ in range(400):
        x, y = rng.uniform(25, 75), rng.uniform(25, 75)
        tx, ty = x + rng.uniform(-20, 20), y + rng.uniform(-10, 10)
        s.left = 8
        assert s.sees(x, y, tx, ty) == s.sees(tx, ty, x, y)


def test_sight_is_kept_until_a_wall_near_it_changes_and_new_places_wait_their_turn():
    s = siege_sight.Sight(siege_map.load())
    assert s.sees(50.5, 32.5, 55.5, 32.5)
    assert s.sees(50.5, 32.5, 56.5, 32.5) and s.made == 1
    s.sees(5.5, 95.5, 6.5, 95.5)
    s.put(53, 32, True)
    assert not s.sees(50.5, 32.5, 55.5, 32.5) and s.made == 3
    s.sees(5.5, 95.5, 6.5, 95.5)
    assert s.made == 3  # too far from that wall to change
    s.put(53, 32, False)
    assert s.sees(50.5, 32.5, 55.5, 32.5)
    s.left = 0
    assert s.field(10, 90) is None and s.field(10, 90, wait=False) is not None


def test_other_bodies_live_in_the_same_grid_sight_and_view():
    """What Bug Hunt needs of the engine (E2)."""
    class Bug(Body):
        def act(self, field):
            self.x += 0.1
    g = game(1)
    put(g, "p1", 46, 51.5)
    b = Bug(77, 900, 9, 0.6, 20)
    b.x, b.y, b.alive = 50.0, 51.5, True
    g.field.add(b)
    g.step(D.DT)
    assert b.x == 50.1 and [e[0] for e in told(g, "p1")["e"]] == [77] and told(g, "p1")["e"][0][4] == 9
    hold(g, "p1", D.FIRE, 0.0, 40)
    assert not b.alive and g.soldiers["p1"].kills == 1


# ------------------------------------------------------------------ what a page is told (V1, V2, V11, N1, N3)
@pytest.mark.parametrize("aspect, w, h", [(16 / 9, 19.5, 10.97), (1.95, 19.5, 10), (2.2, 22, 10), (5, 23, 10), (0.5, 19.5, 13)])
def test_every_window_shows_at_least_the_same(aspect, w, h):
    assert siege.view_half(aspect) == (pytest.approx(w, abs=0.01), pytest.approx(h, abs=0.01))


def test_an_enemy_is_told_of_only_on_your_screen_and_in_sight_and_your_team_always():
    g = game(3)
    put(g, "p1", 38.5, 45.5)
    g.soldiers["p3"].team = 0
    g.field.steps += 1
    for (x, y), there in (((39.5, 52.5), True), ((46.5, 45.5), False), ((38.5, 70.5), False)):
        put(g, "p2", x, y)
        g.field.grid.rebuild(g.field.bodies.values(), 1.0)
        g.field.steps += 1
        assert ("e" in told(g, "p1")) == there
    row = told(g, "p1")["t"][0]
    assert row[0] == 3 and row[-1] == g.soldiers["p3"].hp  # far away, behind walls, with health


def test_an_enemy_row_says_nothing_that_cannot_be_seen():
    g = game(2)
    put(g, "p1", 46, 51.5)
    put(g, "p2", 50, 51.5)
    g.step(D.DT)
    was = told(g, "p1")["e"]
    b = g.soldiers["p2"]
    b.hp, b.ammo, b.load, b.kills, b.ack = 3, 1, 0.5, 9, 44
    g.field.steps += 1
    assert told(g, "p1")["e"] == was and len(was[0]) == 6


def built(g, pid, key, x, y, done=1.0, a=0.0):
    """Something of this soldier's, standing with its (first) cell here."""
    c = (int(x), int(y))
    b = Built(g.field.next_id(), key, g.soldiers[pid], g.soldiers[pid].team, (c,) if D.BUILDS[key].cells == 1 else (c, (c[0], c[1] + 1)), a)
    b.done, b.hp = done, b.b.health
    return g.field.works._set(b)


def twins(seconds=0.5):
    """The same match twice: p1 in a side room of the central base, p2 behind its wall."""
    out = []
    for _ in range(2):
        g = game(2, seed=5)
        put(g, "p1", 38.5, 45.5)
        put(g, "p2", 46.5, 45.5)
        v = Viewer("p1")
        for _ in range(round(seconds * 30)):
            g.step(D.DT)
            g.view_text(v)
            v.confirm(v.seq)
        out.append((g, v))
    return out


def shoot(g):
    g.field.shots.append(Shot(g.field.next_id(), 46.5, 45.5, 0.0, D.WEAPONS["rifle"], 1, g.soldiers["p2"]))


def hit(g):
    g.soldiers["p2"].hp -= 10
    g._tell("hit", 46.5, 45.5, n=2)


@pytest.mark.parametrize("hidden", [
    lambda g: put(g, "p2", 47.5, 46.5, 2.0),  # a soldier
    shoot, hit,  # a shot, a hit and its sound
    lambda g: built(g, "p2", "turret-gun", 46.5, 46.5),
    lambda g: built(g, "p2", "barricade", 47.5, 46.5),
    lambda g: (g.shop(g.soldiers["p2"], "buy", ["barricade"]), g.pay(g.soldiers["p2"], "no", 0, "way")),  # his own news
    lambda g: g.command("p2", {"n": 0, "k": [D.LEFT | D.FIRE] * 2, "a": [0.0] * 2}),
    lambda g: g.command("p2", {"n": 0, "k": [D.THROW] * 2, "a": [0.0] * 2, "d": 3}),  # a grenade
    lambda g: (setattr(g.soldiers["p2"], "alive", False), g.shop(g.soldiers["p2"], "job", "medic"), g.shop(g.soldiers["p2"], "buy", ["shotgun"])),
    lambda g: g.pay(g.soldiers["p2"], "flag", 50),
])
def test_what_you_cannot_see_changes_no_byte_of_what_you_get(hidden):
    (a, va), (b, vb) = twins()
    hidden(b)
    for g in (a, b):  # afterwards something in plain sight, whose numbers must not have moved on
        g.field.shots.append(Shot(g.field.next_id(), 38.5, 47.5, 1.5, D.WEAPONS["rifle"], 1, g.soldiers["p2"]))
        built(g, "p1", "turret-gun", 37.5, 50.5)
    for _ in range(4):
        one, two = a.view_text(va), b.view_text(vb)
        assert one == two
        for g in (a, b):
            g.step(D.DT)
    assert '"b":[[1,' in a.view_text(Viewer("p1")) and '"q"' in a.view_text(Viewer("p1"))


def test_joining_tells_nothing_about_the_hidden():
    (a, _), (b, _) = twins()
    put(b, "p2", 48.5, 44.5)
    shoot(b)
    assert a.view_text(Viewer("p1")) == b.view_text(Viewer("p1")) and a.static() == b.static()


def test_news_has_no_place_and_the_mode_rounds_what_it_shows():
    g = game(2)
    put(g, "p1", 50, 50)
    put(g, "p2", 5, 95)
    g.t = 90
    g.soldiers["p1"].hp = 0.5
    v = Viewer("p2")
    g.view_text(v)
    for _ in range(3):
        g.step(D.DT)
    g.field.shots.append(Shot(1, 49.2, 50, 0.0, D.WEAPONS["rifle"], 1, g.soldiers["p2"]))
    for _ in range(20):
        g.step(D.DT)
    t = json.loads(g.view_text(v))
    assert t["f"] == [["kill", 2, 1, 1]] and t["m"][0][0][:2] == [50, 50] and "e" not in t


def test_a_shot_is_sent_once_and_again_only_when_a_body_stops_it():
    g = game(3)
    put(g, "p1", 46, 51.5)
    put(g, "p2", 52, 51.5)
    v, new, gone = Viewer("p3"), [], []
    put(g, "p3", 49, 55)
    for i in range(40):
        hold(g, "p1", D.FIRE if i < 4 else 0, 0.0)
        t = json.loads(g.view_text(v))
        v.confirm(v.seq)
        new += t.get("b", [])
        gone += t.get("x", [])
    assert [b[0] for b in new] == [1] == gone
    assert new[0][3:5] == [1100, 0] and new[0][5] == D.WEAPONS["rifle"].n


def test_a_turret_is_sent_when_it_comes_into_view_or_changes():
    g = game(1)
    put(g, "p1", 46, 51.5)
    t, v, sent = built(g, "p1", "turret-gun", 50.5, 51.5), Viewer("p1"), 0
    for i in range(20):
        g.step(D.DT)
        if i == 10:
            g.field.works.harm(t, 100, None)
        sent += "q" in json.loads(g.view_text(v))
        v.confirm(v.seq)
    assert sent == 2


def test_a_page_that_does_not_confirm_gets_no_more_until_it_does():
    g, v = game(1), Viewer("p1")
    got = [g.view_text(v) for _ in range(20)]
    assert sum(t is not None for t in got) == UNCONFIRMED_MAX + 1 and got[-1] is None
    for junk in (None, "9", -1, 10 ** 9, True, 2.0):
        v.confirm(junk)
    assert g.view_text(v) is None
    v.confirm(v.seq)
    assert g.view_text(v) is not None


@pytest.mark.parametrize("msg", [
    {}, {"n": "1", "k": [1], "a": [0]}, {"n": 1, "k": 5, "a": [0]}, {"n": 1, "k": [1]}, {"n": 1, "k": ["x"], "a": [0]}, {"n": -1, "k": [1], "a": [0]},
    {"n": 1, "k": [1], "a": [math.inf]}, {"n": 1, "k": [1], "a": [math.nan]}, {"n": 1, "k": [1], "a": ["1"]}, {"n": 1 << 60, "k": [1], "a": [0]},
    {"n": True, "k": [1], "a": [0]}, {"aspect": math.nan}, {"aspect": "9"}, {"aspect": 1e9}, {"n": None, "k": None, "a": None}])
def test_junk_is_ignored(msg):
    g = game(1)
    g.command("p1", msg)
    g.step(D.DT)
    s = g.soldiers["p1"]
    assert not s.queue and s.keys == 0 and (s.half_w, s.half_h) == (D.VIEW_W, D.VIEW_H)


def test_keys_no_longer_heard_of_are_let_go():
    g = game(1)
    s = put(g, "p1", 40, 32)
    hold(g, "p1", D.FWD, 0.0, 5)
    for _ in range(D.HOLD_STEPS):
        g.step(D.DT)
    assert s.keys == D.FWD
    g.step(D.DT)
    assert s.keys == 0
    hold(g, "p1", D.FWD, 0.0)
    g.set_connected("p1", False)
    assert s.keys == 0


# ------------------------------------------------------------------ the room (T3)
class TextSock(Sock):
    def __init__(self):
        super().__init__()
        self.texts = []

    async def send(self, text_data=None):
        self.texts.append(json.loads(text_data))


class Spec(catalog.GameSpec):
    def game_class(self):
        return Game


def siege_room(n):
    session = SimpleNamespace(session_id="s1", settings={}, watchers_allowed=True, lineup=[])
    r = room.Room(Spec("siege-test", "Siege", "siege", (1, 24), roster_locked=False), session, FakeServer(), rng=random.Random(1), load_gate=False)
    r.server.room = r
    r._later = lambda *a: None
    return r, [TextSock() for _ in range(n)]


def test_each_step_sends_to_half_of_the_pages_and_each_gets_15_a_second():
    async def go():
        r, socks = siege_room(6)
        for i, s in enumerate(socks):
            await r.connect(s, seat(f"a{i}"))
        assert r.phase == "playing" and all(s.sent[0]["type"] == "hello" for s in socks)
        await r._broadcast_share(0)
        for s in socks:
            s.texts.clear()
        for step in range(1, 31):
            r.tick(D.DT)
            had = sum(len(s.texts) for s in socks)
            await r._broadcast_share(step)
            assert sum(len(s.texts) for s in socks) - had == 3
            for i, s in enumerate(socks):
                await r.command(s, {"type": "input", "c": s.texts[-1]["g"]["u"] if s.texts else 0})
        assert all(len(s.texts) == 15 for s in socks)
        t = socks[0].texts[-1]
        assert t["type"] == "state" and t["phase"] == "playing" and t["g"]["me"][0] == 1 and "room" not in t and "static" not in t
        await r.disconnect(socks[0])
        assert socks[0] not in r.viewers
    asyncio.run(go())


def test_who_joins_gets_the_map_by_name_and_everybody_the_new_name():
    async def go():
        r, (a, b) = siege_room(2)
        await r.connect(a, seat("a"))
        await r.connect(b, seat("b"))
        first = b.texts[0]
        assert first["static"]["map"] == "twin-ridge" and len(first["static"]["who"]) == 2 and len(json.dumps(first)) < 48_000
        await r._broadcast_share(None)
        assert len(a.texts[-1]["static"]["who"]) == 2
    asyncio.run(go())


# ------------------------------------------------------------------ cost (T2, N1)
def crowd(people=24, bots=16, seconds=4):
    """Everybody in the central base, everybody shooting. What each step and each step's views take, and every update's size."""
    import time
    g = Game({}, random.Random(3))
    g.mode.unlock, g.mode.need = 0, lambda team: 9999
    for i in range(people):
        g._enter(f"p{i + 1}", f"Ann {i}", i // 6, "heavy" if i % 2 else "rifleman")
    for i in range(bots):
        g.add_bot(100 + i // 4)
    b = g.map.bases[0]
    g.field.starts = [(x + 0.5, y + 0.5) for x in range(b["x"] + 1, b["x"] + b["w"] - 1) for y in range(b["y"] + 1, b["y"] + b["h"] - 1)
                      if not g.map.at(x, y)]
    g.field.respawn_s = 0.1
    for s in g.soldiers.values():
        g.field.place(s)
    for i in range(8):
        built(g, f"p{i + 1}", "turret-gun", *g.field.starts[i * 60])
    views, steps, sends, sizes = [Viewer(f"p{i + 1}") for i in range(people)], [], [], []
    for k in range(round(seconds * 30)):
        for i in range(people):
            s = g.soldiers[f"p{i + 1}"]
            s.keys, s.a, s.dry = (D.LEFT if (k // 20 + i) % 2 else D.RIGHT) | D.FIRE, (i * 1.7 + k * 0.02) % 6.28, 0
        t = time.thread_time()
        g.step(D.DT)
        steps.append(1000 * (time.thread_time() - t))
        t = time.thread_time()
        for v in views[k % 2::2]:
            sizes.append(len(g.view_text(v)))
            v.confirm(v.seq)
        sends.append(1000 * (time.thread_time() - t))
    return g, steps, sends, sizes


def test_a_full_fight_fits_the_step_and_the_wire():
    runs = []

    def once(which):
        r = crowd()
        runs.append(r)
        return r[which]
    siege_map.load()
    step, send = tickwise_min(lambda: once(1), 3), tickwise_min(lambda: once(2), 3)
    k = perf_scale() / 2.5  # the limits are a Pi's (T2)
    for name, costs, median, p95 in (("step", step, 6, 12), ("views", send, 7, 10)):
        v = sorted(costs[30:])
        assert v[len(v) // 2] < median * k and v[int(len(v) * 0.95)] < p95 * k, name
    g, _, _, sizes = runs[0]
    sizes = sorted(sizes[24:])
    assert sizes[len(sizes) // 2] < 2000 and sizes[int(len(sizes) * 0.95)] < 4000 and sizes[-1] < 8000
    assert g.field.dropped == 0

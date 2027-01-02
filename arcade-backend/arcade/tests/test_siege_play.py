"""Nexin Siege, plan step 3: the rules of a match, who comes and goes, late inputs, and the bots."""
import json
import math
import random

import pytest

from arcade import catalog
from arcade.games import siege_bots, siege_data as D, siege_map, siege_modes
from arcade.games.siege import Game
from arcade.games.siege_field import Shot
from arcade.games.siege_sight import FH, FW, SPAN, Sight
from arcade.games.siege_view import Viewer

SPEC = catalog.GAMES["nexin-siege"]


def game(n=2, seed=1, teams=None, stay=False, **settings):
    g = Game(settings, random.Random(seed))
    for i in range(n):
        assert g.seat(f"p{i + 1}", f"Ann {i + 1}", teams[i] if teams else i)
        g.set_connected(f"p{i + 1}", True)
    g.begin()
    return g if stay else ashore(g)


def ashore(g):
    """Everybody off the dropship at once, one yard for each team."""
    yards: dict = {}
    for s in g.soldiers.values():
        if s.aboard:
            k = yards.setdefault(s.team, len(yards)) % len(g.map.safe)
            free = [p for p in g.map.starts if g.map.pad_at(*p) == k and not any((o.x, o.y) == p for o in g.field.soldiers.values())]
            g.ship.land(s, *(free or g.map.starts)[0])
    return g


def aboard(g, pid):
    """He is on the dropship, alive, as if he had gone up there."""
    s = g.soldiers[pid]
    if not s.aboard:
        g.ship.take(s, False)
    return s


def put(g, pid, x, y, a=0.0):
    s = g.soldiers[pid]
    if s.aboard:
        g.ship.land(s, x, y)
    s.x, s.y, s.a, s.vx, s.vy = x, y, a, 0.0, 0.0
    return s


def send(g, pid, keys, a=0.0):
    g.command(pid, {"type": "input", "n": g.soldiers[pid].last + 1, "k": [keys], "a": [a], "area": g.soldiers[pid].area})


def hold(g, pid, keys, a=0.0, steps=1):
    for _ in range(steps):
        send(g, pid, keys, a)
        g.step(D.DT)


def told(g, pid):
    return json.loads(g.view_text(Viewer(pid)))


def until(g, done, seconds):
    for _ in range(round(seconds * 30)):
        g.step(D.DT)
        if done():
            return True
    return False


# ------------------------------------------------------------------ the offer
def test_what_the_launcher_offers():
    assert SPEC.players == (1, 12) and not SPEC.roster_locked and SPEC.lobby["seats"] == 12 and len(SPEC.lobby["teams"]) == 4
    form = {f["key"]: f for f in SPEC.schema}
    assert (form["flags"]["min"], form["flags"]["max"], form["flags"]["default"]) == (1, 5, 1)
    assert [siege_map.load(c.lower().replace(" ", "-")).name for c in form["map"]["choices"]] == form["map"]["choices"]
    assert len(form["map"]["choices"]) == len(siege_map.MAPS)
    assert form["bot_skill"]["choices"] == list(D.BOT_SKILL)
    assert Game({"map": "Cinder Basin"}).map.id == "cinder-basin"


def test_people_start_as_riflemen_and_no_squad_of_bots_has_two_of_a_special_class():
    for seed in range(6):
        g = game(4, seed, teams=[0, 0, 0, 0], soldiers=20)
        assert len(g.soldiers) == 20 and {s.job for p, s in g.soldiers.items() if p not in g.bots} == {"rifleman"}
        squads = {}
        for p in g.bots:
            squads.setdefault(g.soldiers[p].team, []).append(g.soldiers[p].job)
        assert any(len(j) > 1 for j in squads.values())
        for jobs in squads.values():
            assert all(jobs.count(j) < 2 for j in ("heavy", "medic", "engineer")) and "rifleman" in jobs
            assert len(set(jobs)) == min(len(jobs), 4)  # four have one of each


# ------------------------------------------------------------------ holding the flag
@pytest.mark.parametrize("members, need", [(1, 33), (2, 36), (4, 42), (10, 60)])
def test_how_long_a_team_has_to_hold(members, need):
    g = game(members, teams=[0] * members)
    g.step(D.DT)
    assert g.mode.need(0) == need


def test_the_maps_own_time_is_the_most_it_can_be():
    g = game(10, teams=[0] * 10)
    g.mode.hold = 45
    g.step(D.DT)
    assert g.mode.need(0) == 45


def test_a_team_cannot_shed_people_to_need_less():
    z = siege_modes.Sizes()
    z.note(0, {1: 1})
    z.note(50, {1: 6})
    z.note(60, {1: 2})
    z.note(359, {1: 2})
    assert z.most(1) == 6  # until 5 minutes after the last of them left
    z.note(361, {1: 2})
    assert z.most(1) == 2
    assert z.most(7) == 0


def test_who_never_came_does_not_count_as_a_member():
    g = Game({}, random.Random(1))
    g.seat("p1", "Ann", 0)
    g.seat("p2", "Bob", 0)
    g.set_connected("p1", True)
    g.set_connected("p2", False)
    g.begin()
    g.step(D.DT)
    assert g.mode.need(0) == 33 and list(g.soldiers) == ["p1"]
    g.set_connected("p2", True)  # he made it after all: in his own squad
    assert g.soldiers["p2"].team == 0


def test_alone_with_the_flag_for_33_seconds_wins():
    g = game(1)
    put(g, "p1", 50, 50)
    assert until(g, lambda: g.result, 60) and g.result == "Ann 1 won"
    assert g.t == pytest.approx(20 + 33, abs=0.2)
    assert told(g, "p1")["m"][1:] == [0, 33, 33] or g.mode.view()[1:] == [0, 33, 33]
    s = g.summary()
    assert s["teams"][0]["won"] and s["cols"][2] == ["held", "Flag held"] and s["teams"][0]["players"][0]["held"] == "0:33"


def test_at_the_time_limit_whoever_holds_it_wins():
    g = game(2)
    g.t = 1200 - 15
    put(g, "p2", 50, 50)
    assert until(g, lambda: g.result, 20) and g.result == "Ann 2 won" and g.t == pytest.approx(1200, abs=0.1)
    g = game(2)
    g.t = 1199
    assert until(g, lambda: g.result, 5) and g.result == "Draw"


def test_everybody_hears_at_once_who_took_the_flag():
    g = game(2)
    g.t = 30
    put(g, "p1", 50, 50)
    v = Viewer("p2")
    g.view_text(v)
    g.step(D.DT)
    m = json.loads(g.view_text(v))["m"]
    assert m[0][0][2:] == [0, g.soldiers["p1"].n] and m[1] == 0


# ------------------------------------------------------------------ energy, reload, safe areas
def test_a_sprint_is_fast_and_ends_when_the_energy_does():
    g = game(1)
    s = put(g, "p1", 29, 31.5)
    hold(g, "p1", D.FWD | D.SPRINT, 0.0, 20)
    assert s.vx == pytest.approx(D.JOBS["rifleman"].top * D.SPRINT_X)
    steps = 0
    while not s.tired:
        s.x = 29.0
        hold(g, "p1", D.FWD | D.SPRINT)
        steps += 1
    assert (steps + 20) * D.DT == pytest.approx(5, abs=0.1)
    s.x = 29.0
    hold(g, "p1", D.FWD | D.SPRINT, 0.0, 10)
    assert s.vx == pytest.approx(D.JOBS["rifleman"].top, abs=0.01)
    hold(g, "p1", 0, 0.0, 30 + 48)
    assert s.energy >= 20 and not s.tired


@pytest.mark.parametrize("keys", [D.SPRINT, D.SPRINT | D.BACK, D.SPRINT | D.FWD | D.LEFT, D.SPRINT | D.RIGHT, D.SPRINT | D.FWD | D.FIRE])
def test_a_sprint_goes_straight_ahead_and_without_shooting(keys):
    g = game(1)
    s = put(g, "p1", 29, 31.5)
    hold(g, "p1", keys, 0.0, 15)
    assert s.energy == D.ENERGY and math.hypot(s.vx, s.vy) <= 6.001


def test_the_gun_is_up_a_moment_after_a_sprint():
    g = game(1)
    put(g, "p1", 29, 31.5)
    hold(g, "p1", D.FWD | D.SPRINT, 0.0, 10)
    hold(g, "p1", D.FIRE, 0.0, 5)
    assert not g.field.shots
    hold(g, "p1", D.FIRE, 0.0, 2)
    assert len(g.field.shots) == 1


def test_who_carries_the_flag_cannot_sprint():
    g = game(1)
    s = put(g, "p1", 29, 31.5)
    s.cap = 4.1
    hold(g, "p1", D.FWD | D.SPRINT, 0.0, 20)
    assert s.vx == pytest.approx(4.1) and s.energy == D.ENERGY
    assert told(g, "p1")["me"][16] == 410


def test_reloading():
    g = game(1)
    s = put(g, "p1", 29, 31.5)
    hold(g, "p1", D.RELOAD)
    assert s.reload == 0  # full
    hold(g, "p1", D.FIRE)
    hold(g, "p1", D.RELOAD)
    assert s.reload == 60 and s.ammo == 29
    hold(g, "p1", D.FIRE, 0.0, 59)
    assert s.ammo == 29 and len(g.field.shots) <= 1
    hold(g, "p1", 0, 0.0, 2)
    assert s.ammo == 30


def test_nothing_on_the_map_heals_or_sells():
    """The four yards were safe areas before the dropship."""
    g = game(2)
    for x, y in ((29, 31.5), *(p for p in g.map.starts[::8])):
        s = put(g, "p1", x, y)
        s.hp, s.grenades = 50, 0
        assert not until(g, lambda: False, 1) and s.hp == 50 and s.grenades == 0
        assert not g.safe(s) and not g.map.is_haven(s.x, s.y)


def test_everybody_starts_on_the_dropship_and_all_teams_share_it():
    g = game(8, teams=[0, 0, 0, 1, 1, 2, 2, 3], stay=True)
    at = [(s.x, s.y) for s in g.soldiers.values()]
    assert len(set(at)) == len(at) == 8 and all(s.aboard and s.alive and g.ship.map.at(int(s.x), int(s.y)) == 0 for s in g.soldiers.values())
    assert not g.field.soldiers


# ------------------------------------------------------------------ late inputs: the soldier goes the page's own way
def test_late_messages_move_nobody_off_the_pages_way():
    a, b, rng = game(1), game(1), random.Random(3)
    one, two = put(a, "p1", 29, 31.5), put(b, "p1", 29, 31.5)
    plan = [(rng.choice((D.FWD, D.FWD | D.LEFT, D.RIGHT, D.BACK, D.FIRE)), i // 9 * 0.3) for i in range(120)]
    for k, f in plan:
        send(a, "p1", k, f)
        a.step(D.DT)
    late, sent = [], 0
    for step in range(140):
        if step < 120:
            late.append((step + rng.choice((0, 0, 1, 2, 4)), *plan[step]))
        while late and max(t for t, *_ in late[:1]) <= step:  # in order, some of them late
            send(b, "p1", *late.pop(0)[1:])
            sent += 1
        b.step(D.DT)
        if two.ack == 119:
            break
    assert sent == 120 and two.ack == one.ack
    assert (two.x, two.y, two.ammo) == (pytest.approx(one.x, abs=0.15), pytest.approx(one.y, abs=0.15), one.ammo)


def test_nobody_walks_more_steps_than_went_by():
    g = game(1)
    s, walked = put(g, "p1", 29, 31.5), 0
    for step in range(300):
        before = s.ack
        for _ in range(3):  # a page that runs three times too fast
            send(g, "p1", D.FWD, 0.0)
        g.step(D.DT)
        s.x, walked = 29.0, walked + 1
        assert len(s.queue) <= D.QUEUE_MAX and s.owed == 0 and s.ack > before
    x = s.x
    hold(g, "p1", D.FWD)
    assert s.x - x <= 6 * D.DT + 1e-6


# ------------------------------------------------------------------ what a page needs to show its own shots and others' hits
def test_your_own_shot_names_the_input_it_was_fired_on_and_nobody_elses_does():
    g = game(2)
    put(g, "p1", 29, 31.5)
    put(g, "p2", 34, 34)
    hold(g, "p1", 0, 0.0, 5)
    hold(g, "p1", D.FIRE)
    assert [len(b) for b in told(g, "p1")["b"]] == [12] and told(g, "p1")["b"][0][-2:] == [5, 0]
    assert [len(b) for b in told(g, "p2")["b"]] == [10]


def test_a_shot_that_hit_somebody_hidden_ends_when_its_place_comes_into_view():
    g = game(3)
    put(g, "p1", 38, 32)
    put(g, "p2", 46, 32)
    s = g.soldiers["p3"]
    put(g, "p3", 10, 90)
    q = Shot(g.field.next_id(), 44.0, 32.0, 0.0, D.WEAPONS["rifle"], 2, s)
    g.field.shots.append(q)
    v = Viewer("p1")
    g.step(D.DT)
    assert "b" in json.loads(g.view_text(v))
    sees = g.field.sight.field
    dark = bytes(len(sees(38, 32)))
    g.field.sight.field = lambda *a, **k: dark  # out of sight while it hits
    while g.soldiers["p2"].hp == 100:
        g.step(D.DT)
        assert "x" not in json.loads(g.view_text(v))
    assert g.field.spent
    g.step(D.DT)
    del g.field.sight.field
    g.step(D.DT)
    assert json.loads(g.view_text(v))["x"] == [1]


def test_hits_say_which_way_they_came():
    g = game(2)
    put(g, "p1", 29, 31.5)
    put(g, "p2", 33, 31.5)
    v, got = Viewer("p2"), []
    g.view_text(v)
    for _ in range(20):
        hold(g, "p1", D.FIRE)
        got += json.loads(g.view_text(v)).get("f", [])
        v.confirm(v.seq)
    hits = [e for e in got if e[0] == "hit"]
    assert hits and hits[0][3] == g.soldiers["p2"].n and abs(hits[0][4]) <= 1


# ------------------------------------------------------------------ people come and go
def test_who_is_gone_for_ten_seconds_has_left_and_comes_back_to_their_team_and_score():
    g = game(3, teams=[0, 0, 1])
    g.t = 30
    s = put(g, "p1", 50, 50)
    g.step(D.DT)
    f = g.mode.flags[0]
    s.kills = 4
    assert f.by is s
    g.set_connected("p1", False)
    until(g, lambda: False, 9)
    assert f.by is s and "p1" in g.soldiers  # a hiccup of the line costs nothing
    until(g, lambda: False, 1.2)
    assert f.by is None and "p1" not in g.soldiers and (f.x, f.y) == (50, 50)
    assert [p["n"] for t in g.summary()["teams"] for p in t["players"]].count("Ann 1") == 1
    g.set_connected("p1", True)
    g.command("p2", {"act": "leave"})  # the Launcher link, then the line closes: gone at once
    g.set_connected("p2", False)
    g.step(D.DT)
    assert "p2" in g.saved
    assert g.soldiers["p1"] is s and s.alive and s.team == 0 and s.kills == 4 and s.aboard


def test_bots_fill_up_make_room_and_keep_to_teams_of_their_own():
    g = game(1, soldiers=8)
    assert len(g.soldiers) == 8 and len(g.bots) == 7
    people = {g.soldiers["p1"].team}
    assert all(g.soldiers[b].team not in people for b in g.bots)
    for i in range(2, 6):
        assert g.add_player(f"p{i}", f"Bob {i}")
        g.set_connected(f"p{i}", True)
    until(g, lambda: False, 6)
    assert len(g.soldiers) == 8 and len(g.bots) == 3
    teams = [s.team for p, s in g.soldiers.items() if p not in g.bots]
    assert len(set(teams)) == 5 and not {g.soldiers[b].team for b in g.bots} & set(teams)
    for i in range(2, 6):
        g.set_connected(f"p{i}", False)
    until(g, lambda: False, 16)
    assert len(g.soldiers) == 8 and len(g.bots) == 7 and not {p for p in g.saved} & g.bots


def test_no_two_bots_have_the_same_name():
    g = game(8, soldiers=24)
    for _ in range(4):  # they come and go with people
        until(g, lambda: len(g.soldiers) == 24, 30)
        names = [s.name for s in g.soldiers.values()]
        assert len(names) == len(set(names)) == 24
        g.fill = 12
        until(g, lambda: len(g.soldiers) == 12, 30)
        g.fill = 24


def test_a_bot_with_the_flag_is_not_sent_home():
    g = game(1, soldiers=2)
    (b,) = g.bots
    g.soldiers[b].cap = 5.5
    g.add_player("p9", "Zed")
    until(g, lambda: False, 3)
    assert b in g.soldiers


@pytest.mark.parametrize("given, n", [(0, 0), (None, 0), ("x", 0), (99, 16), (-4, 0), (5, 4)])
def test_bad_numbers_of_soldiers(given, n):
    assert len(game(1, soldiers=given).bots) == n


# ------------------------------------------------------------------ bots
def duel(gap=6.0, skill="normal", seed=1):
    """A person who stands still and a bot, in plain sight of each other."""
    g = game(2, seed, bot_skill=skill)
    b = siege_bots.Brain(g.soldiers["p2"], g.rng, D.BOT_SKILL[skill])
    g.brains["p2"] = b
    g.bots.add("p2")
    put(g, "p1", 38, 32)
    put(g, "p2", 38 + gap, 32, math.pi)
    return g, b


@pytest.mark.parametrize("skill", list(D.BOT_SKILL))
def test_a_bot_needs_time_to_react_and_misses(skill):
    first, misses = [], 0
    for seed in range(6):
        g, b = duel(8, skill, seed)
        shots = []
        g.field.shoot = lambda x, y, a, *r, s=shots, g=g, **_: s.append((g.t, abs(math.remainder(a - math.pi, math.tau))))
        until(g, lambda: False, 4)
        first.append(shots[0][0])
        misses += sum(off > math.atan2(0.5, 8) for _, off in shots)
    assert min(first) >= D.BOT_SKILL[skill]["react"] - 1e-9 and misses > 5


def test_a_bot_knows_nothing_of_who_it_cannot_see():
    """Somebody off its screen or behind a wall changes nothing it does."""
    def run(x, y):
        g, b = duel()
        put(g, "p2", 40.5, 38.5)
        out = []
        for _ in range(60):
            put(g, "p1", x, y)
            g.step(D.DT)
            s = g.soldiers["p2"]
            out.append((s.x, s.y, s.a, s.keys))
        assert not any(k & D.FIRE for *_, k in out)
        return out
    assert run(3, 95) == run(95, 95)
    m = siege_map.load()
    sight = Sight(m)
    behind = [(x, y) for y in range(34, 46) for x in range(50, 59) if m.at(x, y) == siege_map.OPEN and not any(
        sight.field(i, j, wait=False)[(y - j + FH) * SPAN + x - i + FW] for i in range(38, 45) for j in range(35, 43) if m.at(i, j) == siege_map.OPEN)]
    assert behind and run(behind[0][0] + 0.5, behind[0][1] + 0.5) == run(3, 95)


def test_a_bot_remembers_where_it_saw_somebody_and_looks_there_without_shooting_on():
    g, b = duel()
    until(g, lambda: b.foe is not None, 1)
    was = dict(b.memory.seen[g.soldiers["p1"].n])
    put(g, "p1", 3, 95)
    until(g, lambda: False, 0.5)
    m = b.memory.seen.get(g.soldiers["p1"].n)
    assert m and math.hypot(m["x"] - was["x"], m["y"] - was["y"]) < 1 and not g.soldiers["p2"].keys & D.FIRE
    until(g, lambda: False, siege_bots.FORGET_S + 1)
    assert g.soldiers["p1"].n not in b.memory.seen


def test_bots_take_the_flag_and_fight_over_it():
    g = game(1, seed=4, soldiers=12)
    taken = []
    for _ in range(90 * 30):
        g.step(D.DT)
        if g.mode.flags[0].by and g.mode.flags[0].by not in taken:
            taken.append(g.mode.flags[0].by)
        if g.result:
            break
    assert taken and sum(s.kills for s in g.soldiers.values()) >= 5
    assert g.soldiers["p1"].vx == g.soldiers["p1"].keys == 0  # and nobody played for the one who sat there


def test_a_bot_holds_a_direction_as_long_as_a_hand_would():
    g, held, short, n = game(0, seed=3, soldiers=12), {}, 0, 0
    for _ in range(1800):
        g.step(D.DT)
        for s in g.soldiers.values():
            k, (was, steps) = s.keys & siege_bots.WALK, held.get(s.n, (None, 0))
            if not s.alive:
                held.pop(s.n, None)
            elif k == was:
                held[s.n] = (k, steps + 1)
            else:
                n, short = n + 1, short + (was is not None and steps < 6)
                held[s.n] = (k, 1)
    assert n > 300 and short < n * 0.05  # only a life that begins or ends cuts one short


def test_a_place_on_the_move_is_few_goals():
    m = siege_map.load()
    for x, y in ((50, 50), (14, 50), (62.2, 45.1)):
        c = m.spot(x, y)
        assert m.at(*c) in (siege_map.OPEN, siege_map.SILL) and abs(c[0] - x) < 5 and abs(c[1] - y) < 5

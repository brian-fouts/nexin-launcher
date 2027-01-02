"""Nexin Siege, Bug Hunt step H1 (docs/arcade/nexin-siege-bug-hunt.md): the camp, the west nest, the first surge, and Scuttlers."""
import dataclasses
import json
import math
import random
import re
from pathlib import Path

import pytest

from arcade.games import siege_creatures as C
from arcade.games import siege_data as D
from arcade.games import siege_hunt as hunt
from arcade.games import siege_hunt_data as H
from arcade.games import siege_map, siege_modes
from arcade.games.siege import Game
from arcade.games.siege_view import Viewer
from arcade.games.siege_works import Built
from arcade.tools import siege_hunt_record

from .timing import perf_scale, tickwise_min

GAMES = Path(hunt.__file__).parent
SCUTTLER = H.KINDS["scuttler"]
GATE = (31.5, 49.5)  # outside the west nest


@pytest.fixture(autouse=True)
def switched_on(monkeypatch):
    monkeypatch.setattr(siege_map, "HUNT", True)


def game(n=1, bots=0, seed=1, teams=None, **settings):
    g = Game({"map": "The Diggings", "bots": bots, **settings}, random.Random(seed))
    for i in range(n):
        assert g.seat(f"p{i + 1}", f"Ann {i + 1}", teams[i] if teams else 0)
        g.set_connected(f"p{i + 1}", True)
    g.begin()
    return g


def put(g, pid, x, y, a=0.0):
    s = g.soldiers[pid]
    s.x, s.y, s.a, s.gaze, s.vx, s.vy = x, y, a, a, 0.0, 0.0
    return s


def run(g, seconds, done=None):
    """The game goes on; people stand there, awake."""
    for _ in range(round(seconds * D.TICK)):
        for pid, s in g.soldiers.items():
            if pid not in g.bots:
                s.idle = 0
        g.step(D.DT)
        if done is not None and done():
            return True
    return done is None


def to_stage(g, kind):
    """On to the first stage of this kind, without playing."""
    while g.mode.stage.kind != kind:
        g.mode._next()
    return g.mode


def creature(g, x, y, a=0.0, raids=False, name="west mouth 1"):
    """A Scuttler on its feet."""
    b = g.mode._birth(name)
    b.state, b.left, b.x, b.y, b.a, b.aim, b.raids, b.sent = C.WALKS, 0, x, y, a, a, raids, False
    b.was_at = x, y
    return b


def calm(g, kind="push"):
    """That stage, with nobody coming by himself."""
    m = to_stage(g, kind)
    m._packs = lambda *a: None
    m.to_come = m.sends = 1000
    return m


def told(g, pid, v=None):
    return json.loads(g.view_text(v or Viewer(pid), True), object_pairs_hook=once)


def once(pairs):
    """An update is written by hand: no key may stand in it twice, or the page loses one of the two."""
    assert len({k for k, _ in pairs}) == len(pairs), [k for k, _ in pairs]
    return dict(pairs)


# ------------------------------------------------------------------ the numbers (sections 3, 5, 6, 13)
def test_strength_and_what_follows_from_it():
    """Section 3's table, for threat normal."""
    for people, bots, s, alive, generator in ((1, 0, 0.8, 4, 720), (1, 3, 2.6, 9, 2340), (6, 0, 5.8, 19, 5220), (12, 0, 11.8, 37, 10620), (24, 0, 23.8, 40, 11430)):
        assert H.strength(people, bots) == pytest.approx(s) and H.alive_most(s) == alive and H.generator(s) == pytest.approx(generator)
    assert H.strength(0, 0) == 0.8 and H.alive_most(99) == 40
    assert [H.turrets_most(s) for s in (0.8, 5.8, 23.8, 40)] == [2, 3, 9, 10]


def test_how_much_comes():
    push, surge = (next(q for q in H.MATCH if q.kind == k) for k in ("push", "surge"))
    assert push.budget(1) == pytest.approx(1820, rel=0.02) and push.health == 1300 and push.creatures(1) == pytest.approx(39, abs=0.1) and surge.budget(1) == pytest.approx(700, rel=0.02)
    assert push.creatures(1) * SCUTTLER.health + push.health / 2 == pytest.approx(push.budget(1))
    assert push.health * 0.8 / 5 == 208 and push.health * 0.8 * 2 / 5 == 416  # alone: a mouth, the core
    for kind in ("push", "surge"):
        loads = [q.load for q in H.MATCH if q.kind == kind]
        assert loads == sorted(loads) and loads[-1] <= 0.85
    assert [q.time for q in H.MATCH] == [25, 145, 15, 60, 45, 15, 60]
    second = H.MATCH[6]
    assert (second.load, second.load_few, second.g) == (0.68, 0.54, 1.25) and round(second.creatures(0.8)) == 19 and second.creatures(2) == pytest.approx(61.2, abs=0.1)


def test_a_surge_of_one_kind_stops_growing_and_pays_the_same():
    surge, push = H.MATCH[3], H.MATCH[1]
    assert round(surge.creatures(12.7)) == round(surge.creatures(23.8)) == 297 and surge.worth(12.7) == 1 == surge.worth(0.8)
    assert surge.creatures(23.8) * surge.worth(23.8) == pytest.approx(surge.creatures(1) * 23.8)  # as much money as if it went on growing
    assert push.creatures(23.8) == pytest.approx(push.creatures(1) * 23.8) and push.worth(23.8) == 1
    mixed = dataclasses.replace(surge, mix=(("scuttler", 0.5), ("scuttler", 0.5)))  # with a second kind it grows by heavier ones
    assert mixed.creatures(23.8) == pytest.approx(mixed.creatures(1) * 23.8) and mixed.worth(23.8) == 1
    g = game(2)
    m = g.mode
    m._strength = lambda: 25.4
    to_stage(g, "surge")
    put(g, "p1", 44.4, 97.3)
    assert m.sends == 297
    s, c = g.soldiers["p1"], m._birth("west hole")
    before = s.pack.money
    assert g.field.harm(c, 1e6, 0.0, s, c.x, c.y)
    m.death(c, s)
    assert s.pack.money == before + 8 and sum(n for _, k, n in s.paid if k == "bug") == 8
    m._strength = lambda: 12.7  # half of them leave: just as many come, for the ordinary pay
    m._shrink()
    assert m.sends == pytest.approx(297, abs=1) and m._birth("west hole").worth == 1


def test_a_scuttler_is_as_designed():
    k = SCUTTLER
    assert (k.health, k.speed, k.damage, k.every, k.warning, k.pay) == (30, 5.25, 8, 36, 12, 4) and 0.9 <= k.apart <= 1.0
    assert k.r <= D.BODY_MAX and k.speed <= D.FASTEST  # what the look for shots counts on
    assert k.damage <= 10 and k.damage < min(j.health for j in D.JOBS.values())  # no announcement beyond its crouch is needed
    kill = lambda w: (math.ceil(k.health / w.damage) - 1) / w.rate  # noqa: E731
    for key, s in (("rifle", 0.4), ("battle", 0.5), ("smg", 0.6), ("hmg", 0.33), ("launcher", 0), ("plasma", 0)):
        assert kill(D.WEAPONS[key]) == pytest.approx(s, abs=0.08), key


def test_every_start_kit_can_do_it_alone_and_pay_for_its_ammo():
    hits, firing = 0.8, 0.6
    for j in D.JOBS.values():
        w = D.WEAPONS[j.gun]
        full = w.magazine / w.rate
        rate = w.damage * w.rate * full / (full + w.reload) * hits * firing
        for q in H.MATCH:
            if q.load:
                assert q.budget(0.8) / rate < q.time, (j.name, q.name)
        assert w.spare_price / (full + w.reload) <= D.PAY * 1.01


def test_no_soldier_rule_knows_about_it():
    for name in ("data", "move", "sight", "gear", "view", "bots"):
        code = re.sub(r'""".*?"""|#.*', "", (GAMES / f"siege_{name}.py").read_text(), flags=re.S)
        assert not re.search(r"siege_hunt|siege_creatures|scuttler", code, re.I), name


def test_the_pages_fixture_is_up_to_date():
    if siege_hunt_record.FILE.exists():  # not in the container: the page is not there
        assert json.loads(siege_hunt_record.FILE.read_text()) == json.loads(json.dumps(siege_hunt_record.record()))


# ------------------------------------------------------------------ the stages
def test_the_stages_follow_each_other_and_the_last_one_won_wins():
    g = game()
    m, seen = g.mode, []
    s = put(g, "p1", 50, 76)
    seen.append(m.view()[1])
    assert m.view() == [0, 0, 750, -1, 0, 0, -1, 8]
    assert run(g, 25.1, lambda: m.stage.kind == "push") and g.t == pytest.approx(25, abs=0.05)
    assert m.view()[1:5] == [1, 5100, 0, 0]
    money = s.pack.money
    for b in m.mouths:
        g.field.works.harm(b, 1e6, s)
    g.step(D.DT)
    assert m.view()[4] == 1 + 2 + 4 + 8 and m.core.open
    g.field.works.harm(m.core, 1e6, s)
    g.step(D.DT)
    assert m.stage.kind == "dig" and m.view()[5] == 1 and s.pack.money == pytest.approx(money + 0.1 * (3 * 208 + 416) + 50, abs=3)
    assert ["nest", 50] in [[k, n] for _, k, n in s.paid]
    assert run(g, 15.1, lambda: m.stage.kind == "surge")
    assert m.view()[6] == 100 and m.sends == round(H.MATCH[3].creatures(0.8))
    stages = []
    put(g, "p1", 44.4, 97.3)
    while g.result is None and g.t < 400:
        run(g, 1)
        if m.at not in stages:
            stages.append(m.at)
            holes = m.view()[5]
            assert holes == {3: 1, 4: 0, 5: 1 + 2, 6: 1 + 2}[m.at]  # alone: the west, then west and north
        for c in list(m.den.all):
            if g.field.harm(c, 1e6, 0.0, s, c.x, c.y):
                m.death(c, s)
    assert stages == [3, 4, 5, 6] and g.result == "You won: The Diggings are quiet" and m.won(0) and m.sent == m.sends
    assert ["surge", 50] in [[k, n] for _, k, n in s.paid]
    assert g.match_log()["won_by"] == "people" and g.summary()["teams"][0]["won"]


def test_without_a_defence_the_generator_breaks():
    g = game(seed=3)
    m = to_stage(g, "surge")
    put(g, "p1", 44.4, 97.3)  # he stays in the safe area
    assert run(g, 300, lambda: g.result is not None)
    assert "generator broke in surge 1" in g.result and "Scuttlers" in g.result and g.result.endswith("Be at the generator when the ground shakes") and not m.won(0) and not g.summary()["teams"][0]["won"]
    assert g.match_log()["won_by"] == "creatures" and g.match_log()["generator"] == 0
    assert not m.generator.alive and told(g, "p1")["q"][0][-1] == 0


def test_a_turret_is_the_tip_only_for_those_who_were_at_home():
    g = game()
    m = to_stage(g, "surge")
    put(g, "p1", 50, 76)
    g.soldiers["p1"].hp = 1e9
    run(g, 6)
    put(g, "p1", 44.4, 97.3)  # the camp's safe area is near, but not at home
    run(g, 4)
    assert m.home == pytest.approx(6, abs=1) and m.beats == 10 and m._tip().startswith("Try a turret")
    run(g, 6)
    assert m._tip().startswith("Be at the generator")


def test_kills_put_no_price_on_anybody_here():
    g = game(2)
    m = calm(g)
    s = put(g, "p1", 50, 76)
    for _ in range(8):
        c = creature(g, 50, 70)
        g.field.harm(c, 1e6, 0.0, s, c.x, c.y)
        g.field.fallen.append((c, s, 1))
        g.step(D.DT)
    assert s.kills == 8 and not m.bounties and s.price == 0 and not s.streak and all(len(r) == 3 for r in told(g, "p1")["k"])


def test_twenty_minutes_are_all_there_are():
    g = game()
    g.t = 1199.9
    run(g, 0.3)
    assert g.result.startswith("You lost: out of time in ready") or g.result.startswith("You lost: out of time in push 1")


def test_a_quiet_gives_the_generator_a_quarter_back(monkeypatch):
    monkeypatch.setattr(hunt.Hunt, "stages", (*H.MATCH[:5], *H.MATCH[1:]))
    g = game()
    m = to_stage(g, "quiet")
    b = m.generator
    g.field.works.harm(b, b.full / 2, None)
    run(g, 44.9)
    assert m.stage.kind == "quiet" and b.hp / b.full == pytest.approx(0.75, abs=0.01) and m.view()[1] == 4
    run(g, 0.2)
    assert m.stage.kind == "push" and m.at == 5 and all(x.alive for x in m.mouths)
    run(g, 2)
    assert b.hp / b.full == pytest.approx(0.75, abs=0.01)


def test_everybody_is_on_one_side():
    g = game(3, teams=[0, 1, 2])
    f = g.field
    assert f.friends(0) == f.friends(2) >= {0, 1, 2} and C.TEAM not in f.friends(0) and f.friends(C.TEAM) == {C.TEAM}
    a, b = put(g, "p1", 48, 76), put(g, "p2", 51, 76)
    a.keys = D.FIRE
    for _ in range(40):
        a.dry = 0
        g.step(D.DT)
    assert b.hp == 100 and len(told(g, "p3")["t"]) == 2
    with_ = len(g.static()["teams"])
    assert with_ == 3  # friends stay a squad


# ------------------------------------------------------------------ the nest and the generator
def test_a_mouth_takes_its_share_along_and_the_core_waits():
    g = game()
    m = calm(g)
    s = put(g, "p1", *GATE)
    m.to_come = 30.0
    g.field.works.harm(m.core, 50, s)
    assert m.core.hp == 416 and not m.core.open
    g.field.works.harm(m.mouths[1], 1e6, s)
    g.step(D.DT)
    assert m.to_come == pytest.approx(20) and m.view()[4] == 2 and not m.core.open
    g.field.works.harm(m.mouths[0], 1e6, s)
    g.step(D.DT)
    assert m.to_come == pytest.approx(10)
    g.field.works.harm(m.mouths[2], 1e6, s)
    g.step(D.DT)
    assert m.to_come == 0 and m.core.open


def test_bullets_and_rockets_hurt_a_mouth_and_pass_through_the_generator():
    g = game()
    m = calm(g)
    s = put(g, "p1", 24.5, 43, math.pi)
    b = m.mouths[0]  # (19, 43)
    b.resize(1000)
    s.keys = D.FIRE
    for _ in range(30):
        s.dry = s.idle = 0
        g.step(D.DT)
    assert 1000 - b.hp >= 20 and (1000 - b.hp) % 10 == 0
    was = b.hp
    g.field.shoot(24.5, 43, math.pi, D.WEAPONS["launcher"], 0, s)
    for _ in range(40):
        g.step(D.DT)
    assert was - b.hp >= 80 and was - b.hp < 200  # no engineer built it: a rocket does no more to it
    gen, hp = m.generator, m.generator.hp
    g.field.shoot(gen.x - 4, gen.y, 0.0, D.WEAPONS["launcher"], 0, s)
    for _ in range(40):
        g.step(D.DT)
    assert gen.hp == hp


def test_nobody_walks_over_what_stands_there():
    g = game()
    m = g.map
    for name in m.marks:
        for x, y in hunt.cells(m, name) if " hole" not in name else ():
            assert m.at(x, y) == siege_map.KERB and g.field.clear(x + 0.5, y + 0.5, x + 0.5, y + 0.9)
    assert siege_map.load("the-diggings").at(50, 81) == siege_map.OPEN  # the file's map stays as it is
    assert g.field.works._why_not(g.soldiers["p1"], D.BUILDS["barricade"], ((21, 43), (21, 44))) in ("room", "keep")


def test_an_engineer_mends_the_generator_and_is_paid_for_what_creatures_did():
    g = game()
    s = put(g, "p1", 47, 81.5)
    g.shop(s, "job", "engineer")
    s.pack.set_job("engineer")
    s.dress()
    gen = g.mode.generator
    g.field.works.harm(gen, 100, None)
    hp, money = gen.hp, s.pack.money
    for _ in range(60):
        s.keys, s.dry, s.idle = D.HEAL, 0, 0
        g.step(D.DT)
    assert gen.hp - hp == pytest.approx(40, abs=2) and s.pack.money - money == pytest.approx(20 + 2 * D.PAY, abs=2)


# ------------------------------------------------------------------ waking and packs
def test_a_pack_wakes_when_somebody_is_within_30_m_on_foot():
    g = game()
    m = to_stage(g, "push")
    near, n = m.lair.near["west"], g.map.size
    far = [(x, y) for y in range(n) for x in range(n) if m.lair.g.free[y * n + x] and y * n + x not in near]
    close = min(far, key=lambda c: min(math.dist(c, (b.x, b.y)) for b in m.mouths))
    assert min(math.dist(close, (b.x, b.y)) for b in m.mouths) < 28  # nearer than that, but not on foot
    put(g, "p1", close[0] + 0.5, close[1] + 0.5)
    run(g, 2)
    assert not m.awake and not m.den.all
    put(g, "p1", *GATE)
    run(g, 2)
    assert m.awake and m.den.all


def test_a_shot_wakes_it_too():
    g = game()
    m = to_stage(g, "push")
    m.lair.near["west"], keep = {}, m.lair.near["west"]
    try:
        put(g, "p1", 21.5, 50.5)
        run(g, 1)
        assert not m.awake
        g.field.shoot(21.5, 50.5, 0.0, D.WEAPONS["pistol"], 0, g.soldiers["p1"])
        run(g, 1)
        assert m.awake
    finally:
        m.lair.near["west"] = keep


def test_packs():
    """In a push as many as may be alive, 4 s apart, never more alive than allowed, and none out of a mouth with somebody beside it."""
    g = game(6)
    m = to_stage(g, "push")
    for i in range(6):
        put(g, f"p{i + 1}", 8 + i * 0.4, 58).hp = 1e9  # beside mouth 3
    births, was = [], set()
    for _ in range(12 * 30):
        run(g, D.DT)
        now = {c.n for c in m.den.all}
        births += [(g.t, min(m.lair.mids, key=lambda k: math.dist(m.lair.mids[k], c.hole))) for c in m.den.all if c.n not in was]
        was |= now
        assert len(m.den.all) <= H.alive_most(m.s) == 19
    assert len(births) == 19 and {h for _, h in births} == {"west mouth 1", "west mouth 2"}
    assert births[-1][0] - births[0][0] < 3  # one pack
    for c in list(m.den.all)[:5]:
        g.field.harm(c, 99, 0.0, g.soldiers["p1"], c.x, c.y)
        m.death(c, g.soldiers["p1"])
    run(g, 4.3)
    assert len(m.den.all) == 19


def test_alone_a_push_comes_in_halves_too():
    g = game()
    m = to_stage(g, "push")
    put(g, "p1", *GATE).hp = 1e9
    run(g, 4.9)
    assert m.sent == 2
    run(g, 1)
    assert m.sent == 4 == H.alive_most(m.s)


def test_surges_come_in_halves():
    g = game(6)
    m = to_stage(g, "surge")
    for i in range(6):
        put(g, f"p{i + 1}", 44 + i * 0.5, 97.3)
    run(g, 4.9)
    assert m.sent == 10
    run(g, 2)
    assert m.sent == 19


def test_nobody_switches_a_nest_off_by_standing_there():
    g = game(3)
    m = to_stage(g, "push")
    for i, b in enumerate(m.mouths):
        put(g, f"p{i + 1}", b.x + 2, b.y)
    run(g, 2)
    assert m.den.all


def test_past_its_time_a_nest_goes_on_at_half_rate_without_pay():
    g = game()
    m = to_stage(g, "push")
    s = put(g, "p1", *GATE)
    run(g, 1)
    for c in list(m.den.all):
        g.field.harm(c, 99, 0.0, s, c.x, c.y)
        m.death(c, s)
    assert any(k == "bug" for _, k, _ in s.paid)
    m.to_come, m.began = 0.0, g.t - 146
    s.paid.clear()
    gaps, last = [], None
    for _ in range(45 * 30):
        put(g, "p1", *GATE).hp = 100
        run(g, D.DT)
        if any(c.state == C.CLIMBS and c.left == H.CLIMB - 1 for c in m.den.all):
            gaps.append(g.t - last if last else 0)
            last = g.t
        for c in list(m.den.all):
            if c.state != C.CLIMBS:
                g.field.harm(c, 99, 0.0, s, c.x, c.y)
                m.death(c, s)
    assert m.unpaid and max(gaps) >= 9.7 and len(gaps) >= 4 and not any(k == "bug" for _, k, _ in s.paid)


def test_two_sides_for_any_group_and_nobody_can_sit_on_the_way_in():
    for people, holes in ((1, 1), (2, 1), (3, 3), (12, 3)):
        g = game(people)
        m = to_stage(g, "surge")
        assert m.view()[5] == holes, people
    g = game()
    m = to_stage(g, "surge")
    put(g, "p1", *m.lair.mids["west hole"])
    run(g, 1)
    assert m.den.all


def test_money_for_a_creature_is_shared_by_damage():
    g = game(2)
    m = calm(g)
    a, b = put(g, "p1", 44.4, 97.3), put(g, "p2", 46, 97.3)
    was = a.pack.money, b.pack.money
    for _ in range(4):
        c = creature(g, 24, 52)
        g.field.harm(c, 22.5, 0.0, a, c.x, c.y)
        assert g.field.harm(c, 22.5, 0.0, b, c.x, c.y)
        m.death(c, b)
    assert (a.pack.money - was[0], b.pack.money - was[1]) == (12, 4) and b.kills == 4 and c not in m.den.all and c.n not in g.field.bodies


# ------------------------------------------------------------------ strength during a match
def test_who_leaves_makes_it_easier_at_once_and_who_comes_only_in_the_next_stage():
    g = game(4)
    m = calm(g)
    s, gen = put(g, "p1", 44.4, 97.3), m.generator
    m.to_come = 60.0
    g.field.works.harm(gen, gen.full / 4, None)
    g.field.works.harm(m.mouths[0], m.mouths[0].full / 2, s)
    g.add_player("p5", "Late")
    g.set_connected("p5", True)
    run(g, 1.1)
    assert m.s == pytest.approx(3.8) and m.to_come == 60
    for pid in ("p3", "p4", "p5"):
        g._leave(pid)
    run(g, 1.1)
    assert m.s == pytest.approx(1.8) and m.to_come == pytest.approx(60 * 1.8 / 3.8)
    assert gen.full == pytest.approx(1620) and gen.hp / gen.full == pytest.approx(0.75) and m.mouths[0].hp / m.mouths[0].full == pytest.approx(0.5)
    g.add_player("p6", "Later")
    g.set_connected("p6", True)
    m._next()
    m._next()
    assert m.stage.kind == "surge" and m.s == pytest.approx(2.8)


def test_who_touches_nothing_for_30_s_does_not_count():
    g = game(2)
    m = calm(g)
    for _ in range(32 * 30):
        g.soldiers["p1"].idle = 0
        g.step(D.DT)
    assert m.s == pytest.approx(0.8)


def test_bots_fill_up_to_four_and_make_room():
    g = game(1, bots="auto")
    assert len(g.bots) == 3 and {g.soldiers[b].job for b in g.bots} == {"medic", "heavy", "engineer"} and g.mode.s == pytest.approx(2.6)
    g.add_player("p2", "Bob")
    g.set_connected("p2", True)
    run(g, 2)
    assert len(g.bots) == 2
    assert len(game(1, bots="auto", seed=2).bots) == 3 and len(game(5, bots="auto").bots) == 0
    assert len(game(1, bots=0).bots) == 0 and len(game(1, bots="12").bots) == 12 and len(game(1, bots="x").bots) == 4 and len(game(1, bots=99).bots) == 12
    g = game(12, bots=12, teams=[i // 3 for i in range(12)])
    assert len(g.soldiers) == 24
    for i in range(12):
        assert g.add_player(f"q{i}", f"Q{i}")
        g.set_connected(f"q{i}", True)
    run(g, 14)
    assert len(g.soldiers) == 24 and not g.bots and not g.add_player("z", "Zed")


def test_a_late_one_and_one_who_comes_back():
    g = game(2)
    calm(g)
    s = g.soldiers["p2"]
    s.pack.money = 777
    g.set_connected("p2", False)
    run(g, 11)
    assert "p2" not in g.soldiers
    g.set_connected("p2", True)
    assert g.soldiers["p2"] is s and s.pack.money >= 777 and s.alive and g.map.is_haven(s.x, s.y)


def test_turrets_of_the_whole_side_are_limited():
    g = game(3, teams=[0, 1, 2])  # S 2.8: 2
    got = []
    for i in range(3):
        s = put(g, f"p{i + 1}", 42 + 4 * i, 76)
        s.pack.set_job("engineer")
        s.dress()
        got.append(g.field.works.place(s, "turret-gun", s.x + 1.5, s.y))
    assert got == ["", "", "team"]


# ------------------------------------------------------------------ what a creature knows (section 4; 13.3)
def sees(g, c, seconds=0.5, hold=True):
    """Whether it goes for somebody within that time, its feet held still."""
    for _ in range(round(seconds * 30)):
        x, y, a = c.x, c.y, c.a
        run(g, D.DT)
        if c.target is not None or c.place is not None or c.spot is not None or c.state != C.WALKS:
            return True
        if hold:
            c.x, c.y, c.a, c.vx, c.vy = x, y, a, 0.0, 0.0
    return False


YARD = (14.5, 41.5)  # open floor in the west nest's yard; it is free to the south


@pytest.mark.parametrize("dx, dy, a, hit", [
    (0, 7.5, math.pi / 2, True), (0, 9.5, math.pi / 2, False),  # down the screen: 8 m
    (0, 5, -math.pi / 2, False), (0, 3.5, -math.pi / 2, True),  # behind it: 4 m
])
def test_what_it_sees(dx, dy, a, hit):
    g = game()
    calm(g)
    c = creature(g, *YARD, a)
    put(g, "p1", YARD[0] + dx, YARD[1] + dy)
    assert g.field.sight.sees(*YARD, YARD[0] + dx, YARD[1] + dy)
    assert sees(g, c) == hit


def test_twelve_metres_wide_and_never_through_a_wall():
    for gap, hit in ((11, True), (13, False)):
        g = game()
        calm(g)
        c = creature(g, 34.5, 64.5, 0.0)  # on the causeway
        put(g, "p1", 34.5 + gap, 64.5)
        assert g.field.sight.sees(34.5, 64.5, 34.5 + gap, 64.5) and sees(g, c) == hit
    g = game()
    calm(g)
    c = creature(g, 13.5, 51.5, math.pi)  # the hall's wall is between
    put(g, "p1", 10.5, 51.5)
    assert not g.field.sight.sees(13.5, 51.5, 10.5, 51.5) and not sees(g, c)


def test_somebody_in_a_safe_area_is_left_alone():
    g = game()
    calm(g)
    c = creature(g, 50.5, 88.5, math.pi / 2)
    put(g, "p1", 50.5, 91.5)
    assert not sees(g, c)


def test_an_invisible_one_is_a_shimmer_near_and_in_front():
    for dy, a, hit in ((5, math.pi / 2, True), (7, math.pi / 2, False), (3, -math.pi / 2, False)):
        g = game()
        calm(g)
        c = creature(g, *YARD, a)
        s = put(g, "p1", YARD[0], YARD[1] + dy)
        s.pack.set_job("infiltrator")
        s.dress()
        for _ in range(30):
            s.keys, s.dry, s.energy, s.idle, s.veil, s.veiled = D.CLOAK, 0, 100.0, 0, D.VEIL_STEPS, True
            x, y = c.x, c.y
            g.step(D.DT)
            assert c.target is None
            if c.spot:
                break
            c.x, c.y, c.a = x, y, a
        assert (c.spot is not None) == hit
        if hit:
            assert c.spot[:2] == (round(s.x * 2) / 2, round(s.y * 2) / 2)


def test_it_hears_shots_and_hammers_along_the_ground_not_through_rock():
    g = game()
    m = calm(g)
    n, lay = g.map.size, m.lair.g
    x, y = GATE
    m.den.listens = True
    for loud in (D.HEARD_SHOT, D.HEARD_BUILDING):
        w = lay.heard(x, y)
        d = lay.metres([int(y) * n + int(x)])
        for at in random.Random(5).sample([c for c in d if 2 < d[c] < 40 and lay.free[c]], 40):
            m.den.noises.clear()
            m.den.noise(x, y, loud)
            m.den.step()
            got = m.den.hears(at % n + 0.5, at // n + 0.5, -1)
            if abs(d[at] - loud) > 4:  # a noise counts from the middle of its 4 m square
                assert (got is not None) == (d[at] < loud), (loud, d[at])
            if got:
                assert got == (int(x) + 0.5, int(y) + 0.5)
        assert w is lay.heard(x + 0.1, y)


def test_it_goes_where_it_heard_you_searches_and_goes_back():
    g = game()
    m = calm(g)
    c = creature(g, 20.5, 46.5, math.pi)
    s = put(g, "p1", *GATE)
    g.step(D.DT)
    g.field.shoot(s.x, s.y, 0.0, s.w, 0, s)
    assert run(g, 0.5, lambda: c.place is not None) and c.target is None
    put(g, "p1", 50, 76)
    g.field.shots.clear()
    assert run(g, 6, lambda: math.dist((c.x, c.y), GATE) < 2.5)
    at = g.t
    assert run(g, 8, lambda: c.place is None) and 4.5 <= g.t - at <= 6.5
    assert run(g, 8, lambda: m.lair.home["west mouth 1"][int(c.y) * 100 + int(c.x)] <= 4)


def test_one_that_sees_you_calls_those_near_it():
    g = game()
    calm(g)
    put(g, "p1", YARD[0], YARD[1] + 7)
    a = creature(g, *YARD, math.pi / 2)
    b, far = creature(g, YARD[0] + 4, YARD[1], -math.pi / 2), creature(g, 22.5, 59.5, math.pi / 2)
    run(g, 0.3)
    assert a.target is g.soldiers["p1"] and b.place is not None and far.place is None


def test_nothing_it_cannot_know_changes_what_it_does():
    """The same match with and without somebody, something or somebody invisible that no creature can see or hear."""
    def way(change):
        g = game(2, seed=9)
        m = calm(g)
        cs = [creature(g, 20.5, 46.5, 0.0), creature(g, 21.5, 53.5, 1.0), creature(g, 30, 74, 0.0, raids=True)]
        put(g, "p1", 44.4, 97.3)
        put(g, "p2", 46, 97.3)
        change(g, m)
        out = []
        for _ in range(6 * 30):
            run(g, D.DT)
            out.append([(c.x, c.y, c.a, c.state) for c in cs])
        return out
    nobody = way(lambda g, m: None)

    def turret(g, m):
        s = put(g, "p2", 69, 64)
        s.pack.set_job("engineer")
        s.dress()
        assert not g.field.works.place(s, "turret-gun", 70.5, 64)

    def hidden(g, m):
        s = put(g, "p2", 20.5, 57)  # 10 m from one, behind a wall of the yard's gear or just too far to shimmer
        s.pack.set_job("infiltrator")
        s.dress()
        s.veil, s.veiled = D.VEIL_STEPS, True
        g.field._input = lambda q: None
    for change in (lambda g, m: put(g, "p2", 85, 60), turret, hidden):
        assert way(change) == nobody
    assert way(lambda g, m: put(g, "p2", 25, 50)) != nobody


# ------------------------------------------------------------------ biting
def test_it_stands_still_warns_leaps_bites_and_waits():
    g = game()
    calm(g)
    c = creature(g, *YARD, math.pi / 2)
    s = put(g, "p1", YARD[0], YARD[1] + 5)
    log = []
    for _ in range(150):
        run(g, D.DT)
        log.append((c.state, s.hp, c.x, c.y))
    states = [k for i, (k, *_) in enumerate(log) if not i or log[i - 1][0] != k]
    assert states[:6] == [C.WALKS, C.WARNS, C.STRIKES, C.SETTLES, C.WALKS, C.WARNS]
    i = next(i for i, q in enumerate(log) if q[0] == C.WARNS)
    warned = [q for q in log[i:i + 40] if q[0] in (C.WARNS, C.STRIKES, C.SETTLES)]
    assert len({q[2:] for q in log[i:i + 12]}) == 1 and [q[0] for q in log[i:i + 13]] == [C.WARNS] * 12 + [C.STRIKES]
    assert math.dist(log[i][2:], log[i - 2][2:]) < 0.2  # it had stopped before
    drops = [i for i in range(1, len(log)) if log[i][1] < log[i - 1][1]]
    assert log[drops[0] - 1][1] - log[drops[0]][1] == pytest.approx(8 * 0.85) and {b - a for a, b in zip(drops, drops[1:])} <= {35, 36, 37, 38}


def test_who_is_gone_as_it_leaps_is_not_bitten():
    g = game()
    calm(g)
    c = creature(g, *YARD, math.pi / 2)
    s = put(g, "p1", YARD[0], YARD[1] + 4)
    assert run(g, 3, lambda: c.state == C.WARNS)
    run(g, 11.5 * D.DT)
    a = c.a
    s.y += 1.7  # out of its reach
    for _ in range(8):
        run(g, D.DT)
    assert s.hp == 100 and c.state in (C.STRIKES, C.SETTLES) and c.a == pytest.approx(a, abs=0.3)


def test_it_turns_with_you_while_it_warns_and_not_after():
    g = game()
    calm(g)
    c = creature(g, *YARD, math.pi / 2)
    s = put(g, "p1", YARD[0], YARD[1] + 4)
    assert run(g, 3, lambda: c.state == C.WARNS)
    while c.state == C.WARNS:
        s.x += 4 * D.DT
        assert c.leaps == 0
        run(g, D.DT)
    assert math.remainder(math.atan2(s.y - c.y, s.x - c.x) - c.a, math.tau) == pytest.approx(0, abs=0.15) and c.a < math.pi / 2 - 0.2
    a, x, y = c.a, c.x, c.y
    while c.state == C.STRIKES:
        s.x -= 8 * D.DT
        run(g, D.DT)
        assert c.a == a
    assert math.hypot(c.x - x, c.y - y) > 0.2


def leap(x, y, a, other=None):
    """How far one leaps from there with nobody to bite, or with somebody at `other`; whether he is bitten."""
    g = game()
    calm(g)
    s = put(g, "p1", *(other or (44.4, 97.3)))
    c = creature(g, x, y, a)
    c._think = lambda f: None
    c.state, c.left, c.aim = C.WARNS, 1, a
    steps = 0
    while c.state in (C.WARNS, C.STRIKES):
        run(g, D.DT)
        steps += c.state == C.STRIKES and math.hypot(c.x - x, c.y - y) > 0
    return math.hypot(c.x - x, c.y - y), s.hp < 100, g, c


def test_how_far_it_leaps():
    x, y = YARD
    far, bit, *_ = leap(x, y, math.pi / 2)
    assert far == pytest.approx(1.5) and not bit
    far, bit, *_ = leap(x, y, math.pi / 2, (x, y + 1.7))  # it stops where it meets him
    assert 0.5 <= far <= 1.0 and bit
    assert leap(x, y, math.pi / 2, (x, y + 2.8))[1] and not leap(x, y, math.pi / 2, (x, y + 3.1))[1]
    far, _, g, c = leap(50.5, 88.5, math.pi / 2)  # the safe area's edge
    assert far < 1.5 and not g.map.is_haven(c.x, c.y)
    for i in range(12):  # never into a wall
        _, _, g, c = leap(18.5, 47.5, i * 0.52)
        assert g.map.at(int(c.x), int(c.y)) in (siege_map.OPEN, siege_map.SILL)


def test_who_it_had_before_it_it_keeps_to_two_metres():
    for had, hit in ((False, False), (True, True)):
        g = game()
        calm(g)
        c = creature(g, *YARD, math.pi / 2)
        c.target, c.had = put(g, "p1", YARD[0], YARD[1] + 2.2), had  # 1.8 m to his edge
        assert (c._prey(g.field) is not None) == hit


def test_it_kills_and_the_page_hears_of_what():
    g = game()
    calm(g)
    creature(g, *YARD, math.pi / 2)
    s = put(g, "p1", YARD[0], YARD[1] + 3)
    s.hp = 5
    assert run(g, 3, lambda: not s.alive)
    assert g.news[-1][1] == f'["kill",0,{s.n},{SCUTTLER.weapon}]' and s.deaths == 1 and s.back > 9


def test_while_it_climbs_out_it_can_be_hit_and_does_nothing():
    g = game()
    m = calm(g)
    b = m._birth("west mouth 1")
    s = put(g, "p1", *b.out)
    for i in range(30):
        assert b.state == C.CLIMBS and s.hp == 100
        run(g, D.DT)
    assert b.state == C.WALKS and math.dist((b.x, b.y), b.out) < 0.01
    b = m._birth("west mouth 2")
    g.step(D.DT)
    b.hp = 5
    put(g, "p1", b.out[0] + 2.5 * math.cos(b.a), b.out[1] + 2.5 * math.sin(b.a), b.a + math.pi)  # in front of it: the mouth is in the way from behind
    s.keys = D.FIRE
    for _ in range(25):
        s.dry = 0
        g.step(D.DT)
    assert not b.alive and s.kills == 1


def test_they_keep_apart_and_out_of_walls():
    g = game(3)
    m = calm(g)
    for i in range(3):
        put(g, f"p{i + 1}", 50 + i, 97.3)
    cs = [creature(g, 22 + i % 4 * 0.3, 70 + i // 4 * 0.3, raids=True) for i in range(16)]
    for k in range(12 * 30):
        run(g, D.DT)
        for c in cs:
            x, y = int(c.x), int(c.y)
            assert g.map.at(x, y) in (siege_map.OPEN, siege_map.SILL) and not g.map.is_haven(c.x, c.y), (k, c.x, c.y)
        if k > 60:
            gaps = sorted(math.dist((a.x, a.y), (b.x, b.y)) for i, a in enumerate(cs) for b in cs[:i])
            assert gaps[0] > 0.4
    near = sorted(min(math.dist((a.x, a.y), (b.x, b.y)) for b in cs if b is not a) for a in cs)
    assert near[0] > 0.6 and near[8] > 0.75 and m.generator.hp < m.generator.full
    assert all(math.hypot(c.x - 50, c.y - 81.5) < 9 for c in cs)


def test_from_every_hole_and_mouth_they_get_to_the_generator():
    for name in ("west hole", "north hole", "west mouth 1", "west mouth 2", "west mouth 3"):
        g = game()
        m = calm(g)
        put(g, "p1", 44.4, 97.3)
        c = m._birth(name)
        c.raids = True
        assert run(g, 30, lambda: c.state == C.GNAWS), name
        assert run(g, 2, lambda: m.generator.hp == m.generator.full - 8)


def test_they_stand_all_round_the_generator():
    """Not in a queue behind the first ones: 13 get to it, and the other side of it too."""
    g = game(4)
    m = to_stage(g, "surge")
    for i in range(4):
        put(g, f"p{i + 1}", 44.4 + i, 97.3)
    run(g, 20)
    at = [c for c in m.den.all if c.state == C.GNAWS]
    assert len(m.den.all) == H.alive_most(m.s) == 13 and len(at) >= 12
    assert min(c.x for c in at) < 48 and max(c.x for c in at) > 52 and min(c.y for c in at) < 80


def test_in_a_surge_only_who_is_near_draws_them_off():
    for gap, hit in ((7.5, True), (10, False)):
        g = game()
        calm(g, "surge")
        c = creature(g, 34.5, 64.5, 0.0, raids=True)
        put(g, "p1", 34.5 + gap, 64.5)
        run(g, 0.2)
        assert (c.target is not None) == hit


# ------------------------------------------------------------------ what is built
def build(g, pid, key, x, y):
    b = g.field.works._set(Built(g.field.next_id(), key, g.soldiers[pid], 0, ((int(x), int(y)),), 0.0))
    g.soldiers[pid].pack.set_job("engineer")  # else it falls apart
    b.done, b.hp = 1.0, b.b.health
    return b


def test_a_barricade_steers_them_and_when_it_costs_too_much_they_bite_through():
    def go(works):
        g = game()
        m = calm(g)
        g.field.works._why_not = lambda s, b, cells: ""
        made = []
        for cells in works:
            b = Built(g.field.next_id(), "barricade", g.soldiers["p1"], 0, cells, 0.0)
            b.done, b.hp = 1.0, b.b.health
            made.append(g.field.works._set(b))
        put(g, "p1", 44.4, 97.3)
        c = creature(g, 63.5, 60, math.pi / 2, raids=True)
        ok = run(g, 60, lambda: m.generator.hp < m.generator.full)
        return ok, made, g.t, c
    gate = [((x, 72), (x + 1, 72)) for x in (47, 49, 51)]
    ok, made, free, _ = go([])
    assert ok
    ok, made, t, _ = go(gate)  # round by the workshop or the west doorway
    assert ok and all(b.hp == b.b.health for b in made) and t - free < 15 / 5.25 + 2.5
    doors = [((39, y), (39, y + 1)) for y in (81, 83)] + [((60, y), (60, y + 1)) for y in (78, 80)]
    ok, made, _, _ = go(gate + doors)
    assert ok and sum(not b.alive for b in made) == 1


def test_they_go_for_a_turret_they_see_and_it_for_them():
    g = game()
    calm(g)
    put(g, "p1", 14.5, 48.5)
    b = build(g, "p1", "turret-gun", 14.5, 46.9)
    put(g, "p1", 44.4, 97.3)
    cs = [creature(g, 13.5 + i, 41, math.pi / 2) for i in range(4)]
    for c in cs:
        c.hp = 1e6
    assert run(g, 5, lambda: any(c.state == C.GNAWS for c in cs)) and run(g, 3, lambda: b.hp < 250)
    assert any(c.hp < 1e6 for c in cs)
    for c in cs:
        c.hp = 1
    assert run(g, 6, lambda: not g.mode.den.all) and g.soldiers["p1"].kills == 4


def car(g, x, y, a=0.0, crew=()):
    from arcade.games.siege_cars import Car
    c = Car(g.field.next_id(), "car", 0, x, y)
    c.done, c.paid, c.hp, c.a = 1.0, c.spec.price, c.spec.health, a
    g.field.cars.all.append(c)
    for i, pid in enumerate(crew):
        s = g.soldiers[pid]
        c.seats[i], s.rides = s, (c, i)
        s.x, s.y = x, y
    return c


def test_who_sits_in_a_car_is_bitten_through_it():
    g = game()
    calm(g)
    c = car(g, 30.5, 64.5, 0.0, ["p1"])
    bugs = [creature(g, 38.5, 62.5 + i, math.pi) for i in range(4)]
    s = g.soldiers["p1"]
    assert run(g, 5, lambda: c.hp < c.spec.health) and s.hp == 100 and any(b.target is c for b in bugs)
    c.hp = 1
    assert run(g, 3, lambda: not s.alive) and g.news[-1][1] == f'["kill",0,{s.n},{SCUTTLER.weapon}]'


def test_an_empty_car_is_left_alone_unless_it_is_in_the_way():
    g = game()
    m = calm(g)
    put(g, "p1", 44.4, 97.3)
    aside = car(g, 45.5, 66, 0.0)
    creature(g, 50.5, 62.5, math.pi / 2, raids=True)
    assert run(g, 10, lambda: m.generator.hp < m.generator.full) and aside.hp == aside.spec.health
    c = car(g, 50.5, 72.5, 0.0)  # across the gate of the yard
    creature(g, 50.5, 62.5, math.pi / 2, raids=True)
    run(g, 8)
    assert c.hp < c.spec.health and aside.hp == aside.spec.health


def test_cars_run_them_over():
    g = game()
    calm(g)
    c = car(g, 30.5, 64.5, 0.0, ["p1"])
    b = creature(g, 40, 64.5, math.pi)
    s = g.soldiers["p1"]
    for _ in range(120):
        s.keys, s.dry, s.idle = D.FWD, 0, 0
        g.step(D.DT)
        if not b.alive:
            break
    assert not b.alive and s.kills == 1 and c.alive


def test_cars_of_the_whole_side_are_limited():
    assert [H.cars_most(n) for n in (1, 8, 9, 17, 24)] == [1, 1, 2, 3, 3]
    g = game(2, teams=[0, 1])
    got = []
    for pid, (x, y) in zip(("p1", "p2"), g.field.cars.bays * 2):
        s = put(g, pid, x, y - 2.5)
        s.pack.set_job("engineer")
        s.dress()
        s.pack.money = 500
        g.field.cars.all and g.field.cars.all[0].__setattr__("x", 5)
        got.append(g.field.cars.press(s))
    assert got == ["", "cars"]


def test_a_rocket_turret_leaves_the_nest_alone():
    g = game()
    m = calm(g)
    put(g, "p1", 21.5, 47.5)
    b = build(g, "p1", "turret-rocket", 21.5, 46)
    run(g, 3)
    assert b.target is None and all(q.hp == q.full for q in m.mouths)


# ------------------------------------------------------------------ shots
def test_a_shot_meets_a_creature_where_the_page_showed_it():
    """15 steps back at most, as for bots."""
    for late, hit in ((12, True), (0, False)):
        g = game()
        calm(g)
        s = put(g, "p1", 14.5, 46.3, -math.pi / 2)
        c = creature(g, 14.5, 44.5)
        c._walk = c._think = lambda f: None
        for i in range(20):  # it ran to the side in the last moments
            c.x = 14.5 + max(0, i - 11) * 0.3
            g.step(D.DT)
        was, s.ack = c.hp, 0
        s.shows = g.field.steps - late
        g.field.shoot(s.x, s.y, -math.pi / 2, D.WEAPONS["rifle"], 0, s)
        for _ in range(6):
            s.shows += 1
            g.step(D.DT)
        assert (c.hp < was) == hit


# ------------------------------------------------------------------ ammo crates
def test_an_ammo_crate_sells_ammo_and_nothing_else():
    g = game()
    s, (x, y) = g.soldiers["p1"], g.map.middles["west crate"]
    s.pack.auto = False
    put(g, "p1", x, y + 1.9)
    s.ammo, s.spare, s.pack.money = 0, 0, 400
    g.command("p1", {"act": "buy", "what": "medkit"})
    assert s.pack.kits == 0 and s.pack.money == 400
    g.command("p1", {"act": "fill"})
    assert (s.ammo, s.spare, s.pack.money) == (30, 120, 400 - 5 * 10)
    put(g, "p1", x, y + 2.5)
    s.spare = 0
    g.command("p1", {"act": "fill"})
    assert s.spare == 0
    put(g, "p1", x, y + 1.9)
    run(g, 1)
    assert s.spare == 0
    s.pack.auto = True
    run(g, 1)
    assert s.spare == 120


def test_the_camp_fills_up_your_ammo_by_itself():
    g = game()
    s, (x, y) = g.soldiers["p1"], g.map.starts[0][:2]
    assert g.map.is_haven(x, y)
    for auto, spare, left in ((False, 0, 400), (True, 120, 360)):
        s.pack.auto = auto
        put(g, "p1", x, y)
        s.ammo, s.spare, s.pack.money = 30, 0, 400
        run(g, 1)
        assert (s.spare, s.pack.money) == (spare, pytest.approx(left, abs=3))


def test_a_crate_is_no_way_to_shoot_without_reloading():
    g = game()
    s, (x, y) = g.soldiers["p1"], g.map.middles["west crate"]
    put(g, "p1", x, y + 1.9)
    for _ in range(8 * 30):
        s.keys, s.dry, s.idle = D.FIRE, 0, 0
        g.step(D.DT)
    assert s.spare <= 90


def test_a_bot_without_ammo_goes_to_the_crate():
    g = game(0, bots=1)
    calm(g)
    pid = next(iter(g.bots))
    s = put(g, pid, 31.5, 58)
    for gun in s.pack.guns.values():
        if gun.spare >= 0:
            gun.ammo = gun.spare = 0
    s.ammo = s.spare = 0
    s.pack.money, g.brains[pid].shop_at = 400, None
    assert run(g, 8, lambda: s.spare > 0) and math.dist((s.x, s.y), g.map.middles["west crate"]) < 2.1


# ------------------------------------------------------------------ what a page is told
def test_a_creature_is_told_while_it_is_seen():
    g = game()
    calm(g)
    put(g, "p1", YARD[0], YARD[1] + 7)
    c = creature(g, *YARD, 0.5)
    c._walk = c._think = lambda f: None
    g.step(D.DT)
    u = told(g, "p1")
    assert u["n"] == [[c.n, 1450, 4150, 50, 8 * SCUTTLER.n]] and "e" not in u and 1000 <= c.n < 10_000
    q = {r[1]: r for r in u["q"]}
    assert set(q) >= {20, 21} and q[20][5:] == [1, 100, 100] and q[21][5:] == [0, 100, 100]  # the generator: known wherever it is
    put(g, "p1", 50, 76)
    g.step(D.DT)
    assert "n" not in told(g, "p1")


def test_its_core_shows_as_closed_then_open_then_broken():
    g = game()
    m = calm(g)
    s, v = put(g, "p1", 8.5, 46.5), Viewer("p1")
    v.confirm(v.seq)
    row = lambda: next(r for r in told(g, "p1", v)["q"] if r[1] == 22)  # noqa: E731
    g.step(D.DT)
    assert row()[6:] == [0, 100]
    for b in m.mouths:
        g.field.works.harm(b, 1e6, s)
    g.step(D.DT)
    assert row()[6:] == [100, 100]
    g.field.works.harm(m.core, m.core.full * 0.3, s)
    assert row()[6:] == [100, 75]
    g.field.works.harm(m.core, 1e6, s)
    assert row()[6:] == [100, 0]


def test_no_byte_changes_with_a_creature_nobody_sees():
    def texts(change):
        g = game(seed=4)
        m = calm(g)
        put(g, "p1", 50, 76)
        m.den.step()
        a = creature(g, 8.5, 54.5)
        if change:
            creature(g, 9.5, 50.5)
            a.x, a.hp = 7.5, 3
        v, out = Viewer("p1"), []
        for _ in range(20):
            run(g, D.DT)
            out.append(g.view_text(v, True))
        return out
    assert texts(False) == texts(True)


def test_numbers_of_creatures_do_not_count_them():
    g = game()
    m = calm(g)
    ns = [m._birth("west mouth 1").n for _ in range(200)]
    assert len(set(ns)) == 200 and ns != sorted(ns) and min(ns) >= 1000 > len(g.soldiers)


# ------------------------------------------------------------------ whole matches with bots
def test_bots_win_a_whole_match():
    g = game(0, bots="auto", seed=2)
    seen = set()
    while g.result is None and g.t < 600:
        g.step(D.DT)
        seen.add(g.mode.stage.kind)
        assert len(g.mode.den.all) <= H.alive_most(g.mode.s)
    assert seen == {"ready", "push", "dig", "surge", "quiet"} and g.mode.over is True, g.result
    assert sum(s.kills for s in g.soldiers.values()) > 20 and g.field.dropped == 0


def test_one_poor_bot_against_what_was_made_for_twelve_lose():
    g = game(0, bots=1, seed=2, bot_skill="easy")
    g.mode._strength = lambda: 11.8
    to_stage(g, "surge")
    g.mode.generator.hp *= 0.2  # it takes five minutes else
    while g.result is None and g.t < 1201:
        g.step(D.DT)
    assert g.mode.over is False and "generator broke" in g.result


def test_a_bot_never_moves_a_person():
    g = game(1, bots="auto")
    to_stage(g, "surge")
    s = g.soldiers["p1"]
    for _ in range(300):
        at = s.x, s.y
        g.step(D.DT)
        assert (s.x, s.y) == at or not s.alive


# ------------------------------------------------------------------ cost (T2, N1, 13.5)
def swarm(seconds=4):
    """24 people and as many Scuttlers as may be alive, in the yard round the generator, everybody shooting and biting, nobody dying."""
    import time
    g = game(24, seed=3, teams=[i // 6 for i in range(24)])
    m = calm(g, "surge")
    m.generator.resize(1e7)
    yard = [(x + 0.5, y + 0.5) for x in range(41, 60) for y in range(73, 88) if g.map.at(x, y) == siege_map.OPEN]
    for i in range(24):
        put(g, f"p{i + 1}", *yard[i * 9 % len(yard)])
    wild = [creature(g, *yard[i * 7 % len(yard)], raids=i % 2 == 0) for i in range(H.alive_most(m.s))]
    assert len(wild) == 40
    for c in wild:
        c.hp = 1e9
    for i in range(2):
        put(g, f"p{i + 1}", 44 + 8 * i, 78)
        build(g, f"p{i + 1}", "turret-gun", 45.5 + 8 * i, 78)
    views, steps, sends, sizes = [Viewer(f"p{i + 1}") for i in range(24)], [], [], []
    for k in range(round(seconds * 30)):
        for i in range(24):
            s = g.soldiers[f"p{i + 1}"]
            s.keys, s.a, s.dry, s.idle, s.hp = (D.LEFT if (k // 20 + i) % 2 else D.RIGHT) | D.FIRE, (i * 1.7 + k * 0.02) % 6.28, 0, 0, 100.0
        t = time.thread_time()
        g.step(D.DT)
        steps.append(1000 * (time.thread_time() - t))
        t = time.thread_time()
        for v in views[k % 2::2]:
            sizes.append(len(g.view_text(v)))
            v.confirm(v.seq)
        sends.append(1000 * (time.thread_time() - t))
    return g, steps, sends, sizes


def test_the_largest_swarm_fits_the_step_and_the_wire():
    runs = []

    def once(which):
        r = swarm()
        runs.append(r)
        return r[which]
    step, send = tickwise_min(lambda: once(1), 2), tickwise_min(lambda: once(2), 2)
    k = perf_scale() / 2.5  # the limits are a Pi's (T2)
    for name, costs, median, p95 in (("step", step, 6, 12), ("views", send, 7, 10)):
        v = sorted(costs[30:])
        print(name, v[len(v) // 2], v[int(len(v) * 0.95)], v[-1])
        assert v[len(v) // 2] < median * k and v[int(len(v) * 0.95)] < p95 * k, name
    g, _, _, sizes = runs[0]
    sizes = sorted(sizes[24:])
    print("bytes", sizes[len(sizes) // 2], sizes[int(len(sizes) * 0.95)], sizes[-1])
    assert sizes[len(sizes) // 2] < 2000 and sizes[int(len(sizes) * 0.95)] < 4000 and sizes[-1] < 8000
    assert g.field.dropped == 0 and len(g.field.bodies) == 64


def test_ways_are_searched_a_bit_at_a_time():
    """However many want one, the searches of a step together look at no more than CELLS_A_STEP cells."""
    g = game()
    m = calm(g)
    lay, rng = m.lair.g, random.Random(2)
    cells = [i for i, v in enumerate(lay.free) if v and m.lair.to_generator[i] >= 0]
    for _ in range(30):
        m.den.ask(rng.choice(cells), m.lair.to_generator, -1, frozenset(rng.sample(cells, 200)))
    looked = []
    for _ in range(400):
        was = sum(q.left for q in m.den.searches.values())
        seen = {id(q): q.left for q in m.den.searches.values()}
        m.den.step()
        looked.append(sum(seen[id(q)] - q.left for q in m.den.searches.values()))
        assert was >= 0
    assert max(looked) <= H.CELLS_A_STEP and not m.den.searches


def test_modes_that_are_not_this_one_get_none_of_it():
    g = Game({"map": "Cinder Basin", "soldiers": 4}, random.Random(1))
    g.begin()
    assert isinstance(g.mode, siege_modes.Flags) and g.field.noise is None and not g.field.supplies and g.field.works.most is None and not g.field.works.all
    assert siege_modes.ground(siege_map.load()) is siege_map.load()


def test_no_corner_of_the_map_holds_them():
    """From every free cell people can walk to there is a way to the generator, and from the four corners they really get there."""
    g = game(2)
    m = calm(g, "surge")
    G, reached, n = m.lair.g, g.map.ways.floor.reached, g.map.size
    lost = [(c % n, c // n) for c in range(n * n) if G.free[c] and reached[c] and m.lair.to_generator[c] < 0]
    assert lost == []
    put(g, "p1", 44.4, 97.3)
    put(g, "p2", 46, 97.3)
    wild = []
    for cx, cy in ((0, 0), (n, 0), (0, n), (n, n)):
        cells = sorted((c for c in range(n * n) if G.room[c] and reached[c]), key=lambda c: math.dist((c % n, c // n), (cx, cy)))
        wild += [creature(g, c % n + 0.5, c // n + 0.5, raids=True) for c in cells[:40:20]]
    assert run(g, 45, lambda: all(math.dist((c.x, c.y), (m.generator.x, m.generator.y)) < 6 for c in wild)), [(c.x, c.y) for c in wild]


def test_the_form_says_how_many_the_lobby_lets_in():
    from arcade.catalog import GAMES, HUNT_MAP
    low, high = GAMES["nexin-siege"].players
    assert HUNT_MAP == f"The Diggings (co-op, {low} to {high})" and high == GAMES["nexin-siege"].lobby["seats"]
    assert Game({"map": HUNT_MAP}, random.Random(1)).map.name == game(1).map.name

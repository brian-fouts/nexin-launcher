"""Nexin Siege, step 6e: a streak of kills puts a bounty on a soldier, and the killing blow takes all of it (docs/arcade/nexin-siege.md, Rules: bounties)."""
import json
import math
import random

import pytest

from arcade.games import siege_bots, siege_data as D
from arcade.games.siege_field import Lob
from arcade.games.siege_view import Viewer

from .test_siege import built
from .test_siege_cars import ready, sit, together
from .test_siege_gear import HAVEN, kinds
from .test_siege_play import game, put


def kill(g, who, by, w=1):
    """This soldier dies now, by that one or by nobody, through the field and the game as in a fight."""
    s = g.soldiers[who]
    if not s.alive:
        g.field.place(s)
    assert g.field.harm(s, 9999, 0.0, by, s.x, s.y)
    g.field.fallen.append((s, by, w))
    g.step(D.DT)


def streak(g, pid, n, first=2):
    for i in range(n):
        kill(g, f"p{first + i}", g.soldiers[pid])


def bounty(s):
    return [n for _, kind, n in s.paid if kind == "bounty"]


def news(g, kind):
    return [e for e in (json.loads(t) for _, t in g.news) if e[0] == kind]


def test_it_starts_at_the_third_kill_and_doubles_to_1600_at_seven():
    g = game(12)
    s, prices = g.soldiers["p1"], []
    for i in range(9):
        kill(g, f"p{i + 2}", s)
        prices.append(s.price)
    assert prices == [0, 0, 100, 200, 400, 800, 1600, 1600, 1600]
    assert news(g, "streak") == [["streak", s.n, n, b] for n, b in ((3, 100), (4, 200), (5, 400), (6, 800), (7, 1600))]
    assert kinds(s)[-1] == ("kill", 100) and not bounty(s)  # nothing for himself but what a kill pays


def test_the_killing_blow_gets_all_of_it_once():
    g = game(12)
    s, foe, helper = g.soldiers["p1"], g.soldiers["p11"], g.soldiers["p12"]
    streak(g, "p1", 5)
    had, foes, helps = s.pack.money, foe.pack.money, helper.pack.money
    s.harm[helper.n] = 60.0
    kill(g, "p1", foe)
    assert bounty(foe) == [400] and foe.pack.money - foes == pytest.approx(500, abs=2) and helper.pack.money - helps == pytest.approx(50, abs=2)
    assert abs(s.pack.money - had) < 2 and s.price == 0  # new money: he loses nothing
    assert news(g, "kill")[-1] == ["kill", foe.n, s.n, 1, 400] and len(news(g, "kill")[0]) == 4
    kill(g, "p1", helper)
    assert not bounty(helper)


def test_the_same_enemy_counts_once_in_a_streak():
    g = game(3)
    for _ in range(5):
        streak(g, "p1", 2)
    s = g.soldiers["p1"]
    assert s.kills == 10 and s.price == 0 and len(s.streak) == 2
    kill(g, "p1", g.soldiers["p2"])
    g.field.place(s)
    streak(g, "p1", 1)
    assert len(s.streak) == 1  # a new life, a new streak


def test_his_own_side_neither_counts_nor_gets_it():
    g = game(8, teams=[0, 0, 1, 2, 3, 1, 2, 3])
    s, mate = g.soldiers["p1"], g.soldiers["p2"]
    streak(g, "p1", 3, 3)
    assert s.price == 100
    kill(g, "p2", s)  # as a grenade may, from 6c on
    assert s.price == 100 and mate.n not in s.streak
    kill(g, "p1", mate)
    assert not bounty(mate) and s.price == 0 and len(news(g, "kill")[-1]) == 4
    kill(g, "p1", g.soldiers["p3"])
    assert not bounty(g.soldiers["p3"])  # it went with him


@pytest.mark.parametrize("by", ["himself", "nobody"])
def test_who_dies_by_himself_takes_it_with_him(by):
    g = game(6)
    s = g.soldiers["p1"]
    streak(g, "p1", 4)
    kill(g, "p1", s if by == "himself" else None)
    assert s.price == 0 and not any(bounty(o) for o in g.soldiers.values()) and not any(len(e) > 4 for e in news(g, "kill"))


def test_his_own_grenade():
    g = game(6)
    s = put(g, "p1", 50.5, 56.5)
    streak(g, "p1", 3)
    for i in range(2, 7):
        put(g, f"p{i}", *HAVEN)
    s.hp = 1
    q = Lob(g.field.next_id(), s, 0.0)
    q.vx = q.vy = 0.0
    g.field.lobs.append(q)
    for _ in range(D.LOB_FUSE + 2):
        g.step(D.DT)
    assert not s.alive and s.price == 0 and not any(bounty(o) for o in g.soldiers.values())


def test_a_turret_kills_for_who_built_it():
    """Its kills raise his streak, and a hunted man it kills pays him."""
    g = game(7)
    s, foe = put(g, "p1", *HAVEN), g.soldiers["p2"]
    streak(g, "p1", 2, 3)
    streak(g, "p2", 3, 4)
    built(g, "p1", "turret-gun", 50, 56)
    for o in ("p3", "p4", "p5", "p6", "p7"):
        put(g, o, *HAVEN)
    g.field.place(foe) if not foe.alive else None
    put(g, "p2", 54.5, 56.5)
    foe.hp, foe.streak = 5, {101, 102, 103}
    for _ in range(4 * D.TICK):
        g.step(D.DT)
        if not foe.alive:
            break
    assert not foe.alive and bounty(s) == [100] and foe.n in s.streak and s.price == 100


def test_a_car_kills_for_who_drives_or_shoots():
    g = game(9)
    foe = put(g, "p3", 30, 27)
    put(g, "p1", 30, 32)
    put(g, "p2", 30, 31)
    for i in range(4, 10):
        put(g, f"p{i}", *HAVEN)
    together(g, "p1", "p2")
    c = ready(g, team=g.soldiers["p1"].team)
    sit(g, c, "p1", "p2")
    driver = g.soldiers["p1"]
    driver.streak = {101, 102, 103, 104}
    c.hp = 1
    g.field.shoot(foe.x, foe.y, math.pi / 2, D.WEAPONS["launcher"], foe.team, foe)
    for _ in range(40):
        g.step(D.DT)
    assert not driver.alive and bounty(foe) == [200] and {driver.n, g.soldiers["p2"].n} == foe.streak  # the crew of a car that blows up
    # and somebody it runs over
    g = game(6)
    s, foe = put(g, "p1", 30, 32), g.soldiers["p2"]
    for i in range(3, 7):
        put(g, f"p{i}", *HAVEN)
    c = ready(g, team=s.team)
    sit(g, c, "p1")
    put(g, "p2", c.x + 3, c.y)
    foe.hp, foe.streak = 1, {101, 102, 103}
    s.streak = {105, 106}
    for _ in range(30):
        c.v = 9.0
        g.command("p1", {"n": s.last + 1, "k": [D.FWD], "a": [0.0]})
        g.step(D.DT)
        if not foe.alive:
            break
    assert not foe.alive and bounty(s) == [100] and s.price == 100


def test_it_stays_when_he_changes_class_or_leaves_and_comes_back():
    g = game(8)
    s, foe = g.soldiers["p1"], g.soldiers["p8"]
    streak(g, "p1", 4)
    put(g, "p1", *HAVEN)
    assert g.shop(s, "job", "medic") and s.price == 200
    g.command("p1", {"act": "leave"})
    g.set_connected("p1", False)
    g.step(D.DT)
    assert "p1" not in g.soldiers
    kill(g, "p6", s)  # his turret, say, or a grenade on its way: paid, but it is no streak of somebody who isn't here
    assert s.price == 200 and s.kills == 5
    g.set_connected("p1", True)
    assert g.soldiers["p1"] is s and s.price == 200
    kill(g, "p1", foe)
    assert bounty(foe) == [200] and s.price == 0


def test_a_kill_after_his_death_is_no_streak():
    g = game(6)
    s, foe = g.soldiers["p1"], g.soldiers["p2"]
    streak(g, "p1", 2, 3)
    for a, b in ((s, foe), (foe, s)):  # two who kill each other in the same step
        assert g.field.harm(a, 9999, 0.0, b, a.x, a.y)
        g.field.fallen.append((a, b, 1))
    g.step(D.DT)
    assert not s.streak and not foe.streak and s.kills == 3 and foe.kills == 1


def test_everybody_is_told_the_price_and_nothing_else_of_him():
    g = game(6)
    s = put(g, "p1", *HAVEN)
    v = Viewer("p2")
    g.view_text(v)
    streak(g, "p1", 3)
    g.mode.news = True
    put(g, "p2", 97, 50)
    g.step(D.DT)
    got = json.loads(g.view_text(v))
    assert [s.n, 3, 0, 100] in got["k"] and all(len(r) == 3 for r in got["k"] if r[0] != s.n)  # an older page reads the first three
    assert ["streak", s.n, 3, 100] in got["f"] and s.n not in [r[0] for r in got.get("e", ())]


def test_the_page_that_gets_it_is_told_for_what():
    g = game(6)
    v, foe = Viewer("p6"), g.soldiers["p6"]
    streak(g, "p1", 3)
    g.view_text(v)
    kill(g, "p1", foe)
    got = json.loads(g.view_text(v))
    assert got["p"] == [["kill", 100], ["bounty", 100]] and ["kill", foe.n, g.soldiers["p1"].n, 1, 100] in got["f"]


def test_a_mode_without_bounties_has_none(monkeypatch):
    from arcade.games.siege_modes import Flags, Mode
    assert Flags.bounties and not Mode.bounties
    monkeypatch.setattr(Flags, "bounties", False)
    g = game(6)
    streak(g, "p1", 4)
    kill(g, "p1", g.soldiers["p6"])
    assert not news(g, "streak") and not bounty(g.soldiers["p6"])


def test_no_order_of_things_pays_one_twice():
    """1,000 random deaths, changes of class, leavings and comings back, against a plain account of who is worth what."""
    g, rng = game(10, teams=[0, 0, 1, 1, 2, 2, 3, 3, 4, 5]), random.Random(6)
    worth, lives, all_ = {}, {}, dict(g.soldiers)
    due = 0
    for _ in range(1000):
        here = [p for p in all_ if p in g.soldiers]
        what, pid = rng.random(), rng.choice(here)
        s = g.soldiers[pid]
        if what < 0.75 or len(here) < 6:
            by = rng.choice([None, *all_.values()])
            if by is not None and by is not s and by.team != s.team:
                due += worth.get(pid, 0)
                if by.alive and by.pid in g.soldiers:
                    mine = lives.setdefault(by.pid, set())
                    mine.add(pid)
                    worth[by.pid] = (0, 0, 0, 100, 200, 400, 800, 1600)[min(7, len(mine))]
            kill(g, pid, by)
            worth[pid], lives[pid] = 0, set()
        elif what < 0.85:
            put(g, pid, *HAVEN)
            g.shop(s, "job", rng.choice(list(D.JOBS)))
        elif what < 0.93:
            g._leave(pid)
        elif len(here) < len(all_):
            g.set_connected(next(p for p in all_ if p not in g.soldiers), True)
        for o in g.soldiers.values():
            if not o.alive and rng.random() < 0.7:
                g.field.place(o)
        assert {p: s.price for p, s in all_.items()} == {p: worth.get(p, 0) for p in all_}
        for s in all_.values():
            due -= sum(bounty(s))
            s.paid.clear()
        assert due == 0


def test_a_bot_takes_the_hunted_one_of_two_it_sees():
    """Only between those before its eyes; the one a little nearer stays the first if nothing is on the other's head."""
    for price, first in ((0, "p1"), (3, "p2")):
        g = game(3)
        for p, x, y in (("p1", 50.5, 56.5), ("p2", 55.8, 56.5), ("p3", 53.0, 56.5)):
            put(g, p, x, y)
        g.soldiers["p2"].streak = set(range(100, 100 + price))
        b = siege_bots.Brain(g.soldiers["p3"], g.rng)
        g.step(D.DT)
        b._see(g.field, g.t)
        assert b.foe == g.soldiers[first].n

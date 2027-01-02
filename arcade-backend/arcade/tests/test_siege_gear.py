"""Nexin Siege, plan step 4: money, the shop, carried weight and classes (docs/arcade/nexin-siege-balance.md 4 to 6)."""
import asyncio
import json

import pytest
from prometheus_client import REGISTRY

from arcade.games import siege_data as D
from arcade.games.siege_gear import AMMO, Pack, price
from arcade.tools import siege_move_record

from .conftest import Clock, Sock, lineup, make_room, seat
from .test_siege_play import game, hold, put, told

HAVEN, FIELD = (80.0, 20.5), (50.5, 56.5)


def shopper(job="rifleman", money=None, n=2):
    g = game(n)
    s = put(g, "p1", *HAVEN)
    assert g.safe(s)
    if job != "rifleman":
        assert g.shop(s, "job", job)
    if money is not None:
        s.pack.money = money
    return g, s


# ------------------------------------------------------------------ the tables
def test_the_page_has_the_same_tables():
    if siege_move_record.GEAR.exists():  # not in the server's own image, where CI runs this; it is where both are checked out
        assert json.loads(siege_move_record.GEAR.read_text()) == json.loads(json.dumps(siege_move_record.gear()))


def test_the_start_kits_weigh_what_the_numbers_say():
    assert {j: Pack(j).weight() for j in D.JOBS} == {"rifleman": 16, "heavy": 31, "medic": 17, "engineer": 25, "infiltrator": 10}


@pytest.mark.parametrize("job, more, kg", [
    ("rifleman", ["battle", "plate"], 34.5), ("rifleman", ["battle", "plate", "shotgun"], 40), ("heavy", ["launcher", "rocket", "rocket"], 49),
    ("heavy", ["launcher", "plate"], 57), ("medic", ["combat", "shotgun"], 28.5),
    ("infiltrator", ["plasma", "vest"], 25), ("infiltrator", ["grenade", "grenade", "medkit", "plasma"], 22)])
def test_full_kits_weigh_what_the_numbers_say(job, more, kg):
    p = Pack(job)
    p.money = 9999
    assert all(p.buy(k) for k in more)
    assert p.weight() == pytest.approx(kg)


def test_over_the_limit_is_clearly_slower_and_far_over_it_nobody_moves():
    assert [D.load_factor(35 * (1 + o), 35) for o in (0, 0.1, 0.25, 0.5, 2)] == pytest.approx([1, 0.4, 0.25, 0, 0])
    g, s = shopper(money=5000)
    ran = []
    for more in ([], ["plate", "battle", "shotgun"], ["grenade"] * 12 + ["smg"] + ["medkit"] * 6):
        put(g, "p1", *HAVEN)
        g.command("p1", {"act": "buy", "what": more[:12]})
        g.command("p1", {"act": "buy", "what": more[12:]})
        x, y = s.x, s.y
        hold(g, "p1", D.LEFT, 1.5707963, 20)  # along the camp, x up
        ran.append(abs(s.x - x) + abs(s.y - y))
    assert ran[0] > 2.5 and 0 < ran[1] < ran[0] / 2 and ran[2] == 0


# ------------------------------------------------------------------ buying
def test_the_first_click_is_possible_at_second_zero_for_every_class_and_overloads_nobody():
    for job in D.JOBS:
        p = Pack(job)
        want = p.missing()
        assert want and sum(map(price, want)) <= p.money
        for k in want:
            assert p.buy(k)
        assert p.weight() <= p.j.limit
        p.money = 9999
        for _ in range(9):  # and all the sets after it
            for k in p.missing():
                assert p.buy(k)
        assert p.missing() == [] and p.weight() <= p.j.limit


def test_buying_needs_money_your_class_and_a_safe_place():
    g, s = shopper(money=290)
    g.command("p1", {"act": "buy", "what": ["combat"]})
    assert s.pack.armour == "vest" and s.money == 290  # 300
    for k in ("launcher", "hmg", "nonsense", None, 7, ["rifle"], {"a": 1}, "ammo-battle", "pistol", "rifle", "vest"):
        assert not g.shop(s, "buy", k)
    s.pack.money = 1000
    put(g, "p1", *FIELD)
    assert not g.shop(s, "buy", ["combat"]) and not g.shop(s, "job", "heavy") and s.money == 1000
    s.alive = False  # waiting to come back
    assert g.shop(s, "buy", ["combat"]) and s.money == 700 and s.armour == 0.75


def test_a_large_gun_takes_the_others_place_and_everything_bought_stays_yours():
    g, s = shopper(money=5000)
    assert g.shop(s, "buy", ["shotgun", "battle", "smg"])
    assert s.pack.carried == ["battle", "shotgun", "smg", "pistol"] and s.w.name == "Battle rifle"
    assert g.shop(s, "take", "rifle") and s.pack.carried == ["rifle", "shotgun", "smg", "pistol"]
    assert g.shop(s, "put", "smg") and not g.shop(s, "put", "pistol") and not g.shop(s, "take", "plate")
    was = s.money
    s.hp = 0.1
    g.field.harm(s, 5, 0.0, None, s.x, s.y)  # it dies
    for _ in range(round(10.5 * 30)):
        g.step(D.DT)
    assert s.alive and s.pack.carried == ["rifle", "shotgun", "pistol"] and {"battle", "smg"} <= s.pack.bought and s.money >= was


def test_the_start_kits_ammo_comes_back_for_nothing_but_what_you_bought_and_used_is_gone():
    g, s = shopper(money=500)
    assert g.shop(s, "buy", ["grenade", "ammo-rifle"])
    assert (s.grenades, s.spare) == (3, 150)
    put(g, "p1", *FIELD)
    s.ammo, s.spare, s.grenades = 3, 0, 0
    s.stow()
    g.step(D.DT)
    assert s.grenades == 0
    put(g, "p1", *HAVEN)
    for _ in range(20):
        g.step(D.DT)
    assert (s.ammo, s.spare, s.grenades) == (30, 120, 2)


def test_what_you_leave_behind_does_not_come_back_by_itself():
    g, s = shopper()
    assert g.shop(s, "put", "grenade") and g.shop(s, "put", "grenade") and g.shop(s, "put", "ammo-rifle")
    for _ in range(40):
        g.step(D.DT)
    assert s.grenades == 0 and s.spare == 90
    assert g.shop(s, "buy", "grenade") and s.grenades == 1


# ------------------------------------------------------------------ classes
def test_a_class_changes_what_you_are_and_keeps_what_you_bought():
    g, s = shopper(money=800)
    assert g.shop(s, "buy", ["smg", "combat"])
    s.hp = 50
    assert g.shop(s, "job", "heavy")
    assert (s.j.health, s.hp, s.r, s.w.name, s.pack.armour) == (130, 65, 0.5, "Machine gun", "combat")  # as hurt as before
    assert not g.shop(s, "job", "wizard") and not g.shop(s, "job", ["heavy"])
    assert g.shop(s, "job", "rifleman") and s.pack.carried == ["rifle", "smg", "pistol"] and s.hp == 50
    assert g.shop(s, "job", "medic") and s.pack.armour == "combat" and s.pack.kits == 2


def test_changing_to_and_fro_fills_no_bag():
    g, s = shopper()
    for _ in range(5):
        for j in ("medic", "heavy", "rifleman"):
            g.shop(s, "job", j)
    assert (s.grenades, s.pack.kits, s.money) == (2, 0, D.MONEY)


# ------------------------------------------------------------------ money
def kinds(s):
    return [(k, n) for _, k, n in s.paid]


def test_deeds_pay_and_the_page_is_told_once():
    g = game(3, teams=[0, 1, 2])
    a, b, c = (g.soldiers[f"p{i}"] for i in (1, 2, 3))
    for s, x in ((a, 46), (b, 50), (c, 54)):
        put(g, s.pid, x, 56.5)
    from arcade.games.siege_view import Viewer
    v = Viewer("p1")
    g.view_text(v)
    g.field.harm(b, 40, 0.0, c, b.x, b.y)
    g.field.harm(b, 500, 0.0, a, b.x, b.y)
    g._rewards(b, a)
    assert kinds(a) == [("kill", 100)] and kinds(c) == [("assist", 50)] and kinds(b) == []
    g.field.steps += 1
    assert json.loads(g.view_text(v))["p"] == [["kill", 100]] and "p" not in json.loads(g.view_text(v))


def test_your_own_grenade_pays_nothing():
    g = game(2)
    s = g.soldiers["p1"]
    g.field.harm(s, 500, 0.0, s, s.x, s.y)
    g._rewards(s, s)
    assert s.kills == 0 and not s.paid and s.deaths == 1


def test_a_flag_pays_who_takes_it_from_others_once_a_minute_and_who_holds_it():
    g = game(2)
    a, b = g.soldiers["p1"], g.soldiers["p2"]
    f = g.mode.flags[0]
    put(g, "p1", *FIELD)
    put(g, "p2", 5, 95)
    a.pack.money = b.pack.money = 0
    g.t, f.team = 100, 1  # the others had it
    g.mode.touch(a, 0)
    assert f.by is a and kinds(a) == [("flag", 50)]
    was = a.pack.money
    for _ in range(300):
        g.mode.step(D.DT)
    assert a.pack.money - was == pytest.approx(20, abs=0.5) and b.pack.money == 0
    g.mode._drop(a)
    f.team = 1
    g.mode.touch(a, 0)
    assert kinds(a) == [("flag", 50)]
    g.mode.death(a, b)  # who stops the carrier
    assert kinds(b) == [("carrier", 50)]


def test_steady_pay_stops_for_who_touches_nothing():
    g = game(2)
    a, b = g.soldiers["p1"], g.soldiers["p2"]
    for i in range(60 * 30):
        if i % 2 == 0:
            g.command("p1", {"n": a.last + 1, "k": [D.LEFT if i % 300 < 150 else D.RIGHT, 0], "a": [0.0, 0.0]})
            g.command("p2", {"n": b.last + 1, "k": [0, 0], "a": [0.0, 0.0]})  # an open page, nobody at it
        g.step(D.DT)
    assert 58 <= a.money - D.MONEY <= 61 and 28 <= b.money - D.MONEY <= 31


# ------------------------------------------------------------------ bots
def test_bots_buy_with_their_own_money_as_people_do():
    g = game(1, soldiers=12)
    spent = {}
    for _ in range(8 * 30):
        g.step(D.DT)
    for p in g.bots:
        s = g.soldiers[p]
        cost = sum(price(k) for k in s.pack.bought)
        spent[s.job] = cost
        assert s.pack.money >= 0 and s.pack.money + cost <= D.MONEY + 10 + 150 * (s.kills + 1) and s.kg <= s.j.limit  # nothing for nothing
    assert all(c for j, c in spent.items() if j != "infiltrator")  # its first set is grenades and a medkit
    assert not g.soldiers["p1"].pack.bought  # nobody buys for a person
    assert g.soldiers["p1"].job == "rifleman"


def test_only_bots_that_like_it_buy_a_shotgun():
    for likes in (True, False):
        g = game(1, soldiers=12)
        b = next(b for b in g.brains.values() if b.s.job == "rifleman")
        b.close, b.s.pack.money = likes, 5000
        for _ in range(8):  # as many visits to the shop
            b.shop_at = g.t - 1 if g.t > 1 else 0.001
            b.s.x, b.s.y = next((x + w / 2, y + h / 2) for x, y, w, h in g.map.safe)
            g.t += 10
            g._bot_shop(b)
        assert "battle" in b.s.pack.bought and ("shotgun" in b.s.pack.bought) is likes


def test_money_and_gear_last_one_match():
    g, s = shopper(money=2000)
    g.shop(s, "buy", ["plate"])
    assert game(2).soldiers["p1"].pack.bought == set() and game(2).soldiers["p1"].money == D.MONEY


def test_the_page_is_told_what_it_has_only_when_that_changed():
    from arcade.games.siege_view import Viewer
    g, s = shopper(money=1000)
    v = Viewer("p1")
    assert json.loads(g.view_text(v))["w"] == [1, 0, 0, [[1, 30, 120], [8, 12, -1]], [], [0, 0, 0, 0]]
    g.step(D.DT)
    assert "w" not in json.loads(g.view_text(v))
    g.command("p1", {"act": "buy", "what": ["battle"]})
    got = json.loads(g.view_text(v))
    assert got["w"] == [1, 0, 0, [[4, 15, 45], [8, 12, -1]], ["battle"], [0, 0, 0, 0]] and got["me"][18] == 4 and got["me"][24] == 500
    assert "w" not in told(g, "p2").get("e", [{}])[0]


def test_every_ammo_has_a_gun():
    assert set(AMMO.values()) == {k for k in D.WEAPONS if k not in ("pistol", "blade")}


@pytest.mark.asyncio
async def test_a_crashed_match_is_counted():
    r = make_room("nexin-siege", {}, lineup(["a"]), clock=Clock())
    a = Sock()
    await r.connect(a, seat("a"))

    def count():
        return REGISTRY.get_sample_value("arcade_crashed_rooms_total", {"game": "nexin-siege"}) or 0.0
    was = count()

    def boom(*_):
        raise RuntimeError("no")
    r.game.step = boom
    if getattr(r, "task", None):
        r.task.cancel()
    await asyncio.wait_for(r._run(), 5)
    assert count() == was + 1 and r.phase == "ended"

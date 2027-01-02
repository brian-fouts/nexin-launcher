"""Nexin Siege, plan steps 4 and 6b: money, the shop, carried weight, classes, ammo that costs money and energy guns with their core
(docs/arcade/nexin-siege-balance.md 4 to 6 and its last section)."""
import asyncio
import copy
import json
import random
from types import SimpleNamespace

import pytest
from prometheus_client import REGISTRY

from arcade.games import siege_data as D
from arcade.games.siege_gear import AMMO, Pack, price, sets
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
    assert {j: Pack(j).weight() for j in D.JOBS} == {"rifleman": 17, "heavy": 33, "medic": 19, "engineer": 27, "infiltrator": 12}


@pytest.mark.parametrize("job, more, kg", [
    ("rifleman", ["battle", "plate"], 35.5), ("rifleman", ["battle", "plate", "shotgun"], 41), ("heavy", ["launcher", "rocket", "rocket"], 51),
    ("heavy", ["launcher", "plate"], 59), ("medic", ["combat", "shotgun"], 30.5),
    ("infiltrator", ["plasma", "vest"], 31), ("infiltrator", ["smoke", "medkit", "plasma", "-smg"], 22), ("infiltrator", ["plasma", "-smg"], 20)])
def test_full_kits_weigh_what_the_numbers_say(job, more, kg):
    p = Pack(job)
    p.money = 9999
    assert all(p.put(k[1:]) if k[0] == "-" else p.buy(k) for k in more)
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
                assert p.put(k[1:]) if k[0] == "-" else p.buy(k)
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


def test_grenades_come_back_for_nothing_and_ammo_only_for_money():
    g, s = shopper(money=500)
    assert g.shop(s, "buy", ["grenade", "ammo-rifle"])
    assert (s.grenades, s.spare) == (4, 150)
    put(g, "p1", *FIELD)
    s.ammo, s.spare, s.grenades = 3, 0, 0
    s.stow()
    g.step(D.DT)
    assert s.grenades == 0
    put(g, "p1", *HAVEN)
    for _ in range(20):
        g.step(D.DT)
    assert (s.ammo, s.spare, s.grenades) == (3, 0, 3)  # the safe area gives no ammo
    s.pack.money = 25
    g.command("p1", {"act": "fill"})
    assert (s.ammo, s.spare, s.money) == (30, 33, 5)  # as far as the money goes
    s.pack.money = 500
    g.command("p1", {"act": "fill"})
    assert (s.ammo, s.spare, s.money) == (30, 93, 480)  # and no magazine more than it takes
    g.command("p1", {"act": "fill"})
    assert s.money == 480
    put(g, "p1", *FIELD)
    s.spare = 0
    g.command("p1", {"act": "fill"})
    assert s.spare == 0


def dies(g, s, steps=round(10.5 * 30)):
    s.hp = 0.1
    g.field.harm(s, 5, 0.0, None, s.x, s.y)
    assert not s.alive
    for _ in range(steps):
        g.step(D.DT)
    assert s.alive


def test_who_comes_back_loads_what_he_has_and_buys_the_rest_if_he_wants_that():
    g, s = shopper(money=0)
    s.ammo, s.spare = 4, 40
    dies(g, s)
    assert (s.ammo, s.spare, s.pack.spent) == (30, 14 + 30, 10)  # it earns while it waits: one magazine
    g.command("p1", {"act": "auto", "what": False})
    s.pack.money, s.ammo, s.spare = 500, 0, 0
    dies(g, s)
    assert (s.ammo, s.spare, s.pack.spent) == (0, 0, 0) and s.money >= 500 and s.pack.told()[6:8] == [0, 0]
    g.command("p1", {"act": "auto", "what": True})
    dies(g, s)
    assert (s.ammo, s.spare, s.pack.spent) == (30, 120, 50) and s.pack.told()[6:8] == [1, 50]


def test_the_start_gun_is_filled_first_and_nobody_is_slowed_down_by_it():
    p = Pack("heavy")
    p.money = 999
    assert p.buy("launcher")
    for g in p.guns.values():
        g.ammo = 0
        g.spare = min(g.spare, 0)
    assert p.lacks() == ["ammo-hmg"] * 4 + ["rocket"] * 3
    p.money = 70
    assert p.fill() == 60 and p.guns["hmg"].spare == 160 and p.guns["launcher"].ammo == 0 and p.money == 10
    p.money = 999
    assert p.fill() == 65 and p.weight() == 47
    p.grenades = 5
    for g in p.guns.values():
        g.ammo = 0
        g.spare = min(g.spare, 0)
    assert p.weight() == 40
    p.grenades = 13  # 48: room for one belt, and for what goes into the guns
    assert p.lacks() == ["ammo-hmg"] * 2 + ["rocket"]
    p.grenades = 15  # not even for that: only into the guns, where it weighs nothing
    assert p.lacks() == ["ammo-hmg", "rocket"]
    p.guns["launcher"].ammo = 1
    assert p.lacks() == ["ammo-hmg"]
    p.grenades = 16  # he wants to be too heavy
    assert len(p.lacks()) == 6


def test_a_gun_comes_with_its_standard_spares_once_in_a_match():
    g, s = shopper(money=5000)
    assert g.shop(s, "buy", "battle") and s.spare == 45
    s.ammo = s.spare = 0
    for _ in range(3):
        assert g.shop(s, "take", "rifle") and g.shop(s, "take", "battle")
    assert (s.ammo, s.spare) == (0, 0)
    g.shop(s, "job", "heavy")
    s.spare = 0
    for job in ("medic", "heavy", "rifleman", "heavy"):
        g.shop(s, "job", job)
    assert s.w.name == "Machine gun" and s.spare == 0


# ------------------------------------------------------------------ energy guns and the core
def test_the_first_energy_gun_brings_the_core_which_weighs_only_beside_one(monkeypatch):
    monkeypatch.setattr(D, "OFF", frozenset())
    p = Pack("infiltrator")
    p.money = 499
    assert p.cost("plasma") == 500 and not p.buy("plasma")
    p.money = 1000
    assert p.adds("plasma") == 13 and p.buy("plasma") and p.money == 500 and D.CORE in p.bought and p.cored and p.weight() == 25
    assert p.cost("plasma-carbine") == 200 and p.adds("plasma-carbine") == 3 and p.buy("plasma-carbine") and p.weight() == 28  # one core for both
    assert not p.buy(D.CORE) and not p.take(D.CORE) and not p.put(D.CORE)
    assert p.put("plasma") and p.weight() == 20 and p.put("plasma-carbine") and p.weight() == 12 and not p.cored
    p.set_job("rifleman")
    assert p.cost("plasma-rifle") == 400 and p.weight() == 17  # the core is kept, through death too
    p.back()
    assert D.CORE in p.bought


def test_an_energy_gun_has_a_charge_that_comes_back_for_nothing():
    g, s = shopper("infiltrator", money=500)
    assert g.shop(s, "buy", ["-smg", "plasma"]) and s.money == 0 and s.pack.carried == ["plasma", "blade", "pistol"]
    assert (s.ammo, s.spare) == (5, -1) and not [a for a in AMMO if AMMO[a] == "plasma"] and s.pack.lacks() == []
    put(g, "p1", *FIELD)
    s.ammo = 1
    hold(g, "p1", D.RELOAD, 0.0, 2)
    hold(g, "p1", 0, 0.0, 117)
    assert s.reload > 0 and s.ammo == 1
    hold(g, "p1", 0, 0.0, 3)
    assert s.ammo == 5 and s.spare == -1
    hold(g, "p1", D.SWAP, 0.0, 2)
    assert s.doing & 128  # everybody who sees him sees the core, whatever is in his hand
    assert g.soldiers["p2"].doing & 128 == 0


def test_what_makes_room_stays_if_the_money_is_short():
    g, s = shopper("infiltrator", money=450)
    assert not g.shop(s, "buy", ["-smg", "plasma"]) and "smg" in s.pack.carried
    s.pack.smokes, s.pack.kits, s.pack.money = 1, 1, 500
    s.dress()
    assert s.pack.offers() == [("Shoot from afar", ["-smg", "plasma"])]


def test_a_gun_can_be_kept_out_of_the_shop_and_a_rifleman_chooses_between_two(monkeypatch):
    assert not D.OFF
    monkeypatch.setattr(D, "OFF", frozenset({"plasma-rifle", "plasma-carbine"}))
    g, s = shopper(money=5000)
    assert not g.shop(s, "buy", "plasma-rifle") and "plasma-rifle" not in s.pack.told()[4]
    assert all("Never runs dry" != name for name, *_ in sets("rifleman"))
    assert g.shop(s, "buy", s.pack.missing()) and [name for name, _ in s.pack.offers()] == ["More punch"]
    monkeypatch.setattr(D, "OFF", frozenset())
    assert s.pack.offers() == [("More punch", ["battle"]), ("Never runs dry", ["plasma-rifle"])]
    assert g.shop(s, "buy", ["plasma-rifle"]) and [name for name, _ in s.pack.offers()] == ["Close quarters"]  # chosen


def test_no_ammo_is_sold_for_the_gun_that_the_new_one_replaces():
    g, s = shopper(money=5000)
    assert g.shop(s, "buy", s.pack.missing())
    s.ammo = s.spare = 0
    s.stow()
    assert s.pack.offers() == [("More punch", ["battle"]), ("Never runs dry", ["plasma-rifle"])] and s.pack.lacks() == ["ammo-rifle"] * 5
    g, s = shopper("infiltrator", money=5000)
    s.smokes, s.pack.kits, s.ammo, s.spare = 1, 1, 0, 0
    s.stow()
    assert s.pack.offers() == [("Shoot from afar", ["-smg", "plasma"])]


def test_the_free_turret_waits_until_he_can_carry_it():
    g, s = shopper("engineer", money=5000)
    for what in ("combat", "sensor"):
        assert g.shop(s, "buy", what)
    s.pack.works["turret-gun"] = s.pack.gift = 0
    s.pack.out = 1  # his turret stands, and he dies with the sensor
    kg = s.pack.weight()
    assert kg <= s.pack.j.limit < kg + 10
    s.pack.back()
    assert s.pack.count("turret-gun") == 0 and s.pack.weight() <= s.pack.j.limit and not s.pack.short()
    s.pack.use("sensor")
    assert s.pack.short()
    s.pack.refill()
    assert s.pack.count("turret-gun") == 1 == s.pack.gift and not s.pack.short()
    s.pack.use("turret-gun")
    s.pack.refill()
    assert s.pack.count("turret-gun") == 0  # one a life


def test_another_class_gives_no_second_free_turret():
    g, s = shopper("engineer")
    b = next(iter(D.BUILDS))
    assert b == "turret-gun" and s.pack.count(b) == 1
    s.pack.use(b)
    g.field.works.all[999] = SimpleNamespace(id=999, by=s, b=D.BUILDS[b], key=b)
    g.field._supply(s)
    assert s.pack.count(b) == 0
    assert g.shop(s, "job", "medic")
    g.field._supply(s)
    assert g.shop(s, "job", "engineer") and s.pack.count(b) == 0
    del g.field.works.all[999]


def test_what_you_leave_behind_does_not_come_back_by_itself():
    g, s = shopper()
    assert all(g.shop(s, "put", "grenade") for _ in range(3)) and g.shop(s, "put", "ammo-rifle")
    for _ in range(40):
        g.step(D.DT)
    assert s.grenades == 0 and s.spare == 90 and s.pack.lacks() == []  # nor is it bought for him
    s.spare = 30
    assert s.pack.lacks() == [] or s.pack.weight() and (s.stow() or s.pack.lacks() == ["ammo-rifle"] * 2)
    assert g.shop(s, "buy", "grenade") and s.grenades == 1


USED = (*D.BUILDS, "grenade", "smoke", "smg")  # what he puts down, throws or leaves behind


@pytest.mark.parametrize("job", D.JOBS)
def test_every_set_shows_and_holds_all_it_names(job):
    """Its button comes up for somebody who buys what is offered, builds, throws and leaves his small gun behind, and one click gives him all of it."""
    named, todo, been = {name: want for name, want, _ in sets(job)}, [()], set()
    held = set()
    while todo and held != set(named):
        way = todo.pop(0)
        g, s = shopper(job)
        p = s.pack
        for what in way:  # again from the start: a pack can't be copied
            p.money = 9999.0
            if what in USED:
                assert g.shop(s, "put", what)
            else:
                g.shop(s, "buy", dict(p.offers())[what])
                want = named[what]
                if all(p.count(k) >= n if n else not p.count(k) for k, n in want.items()):
                    held.add(what)
        assert p.weight() <= p.j.limit + 1e-6
        p.money = 9999.0
        state = json.dumps([p.told(), p.grenades, p.smokes, p.kits])
        if state in been:
            continue
        been.add(state)
        todo += [(*way, name) for name, _ in p.offers() if name in named] + [(*way, k) for k in USED if p.count(k)]
    assert held == set(named)


def test_no_set_puts_him_over_his_limit():
    """Bought as the shop does it, from every kind of pack: guns half empty, spares gone, plate on."""
    g, tried = game(1), 0
    s = g.soldiers["p1"]
    for seed in range(12):
        r = random.Random(seed)
        for i in range(400):
            if i % 40 == 0:
                s.pack = Pack(r.choice(list(D.JOBS)))
            p = s.pack
            p.money = 5000.0
            keys = [k for k in (*D.WEAPONS, *D.ARMOUR, *AMMO, *D.ITEMS, *D.BUILDS) if p.sells(k)]
            r.choice((p.buy, p.buy, p.take, p.put))(r.choice([*keys, *p.carried]))
            for q in (p.guns[k] for k in p.carried):
                q.ammo = r.choice((q.ammo, 0, q.w.magazine))
                q.spare = r.choice((q.spare, min(q.spare, q.w.magazine)))
            if p.loaded() > p.j.limit:
                continue
            for name, keys in p.offers():
                s.pack = copy.deepcopy(p)
                s.dress()
                g.shop(s, "buy", keys)
                assert s.pack.weight() <= s.pack.j.limit + 1e-6, (p.job, name, keys, p.told())
                tried += 1
            s.pack = p
    assert tried > 1000
    s.pack = p = Pack("heavy")  # one thing in the set: it is loaded all the same
    p.money, p.guns["hmg"].ammo, p.guns["hmg"].spare = 5000.0, 0, 80
    s.dress()
    before = p.loaded()
    g.shop(s, "buy", ["medkit"])
    assert p.weight() == pytest.approx(before + D.ITEMS["medkit"].kg) and p.guns["hmg"].ammo == 80


def test_a_set_keeps_to_what_you_left_behind_and_only_buying_more_lifts_it():
    g, s = shopper()
    s.pack.money = 5000
    for _ in range(2):
        assert g.shop(s, "put", "ammo-rifle")
    s.ammo = s.spare = 0
    (name, keys), = s.pack.offers() if s.stow() is None else ()
    assert name == "Ready to go" and keys.count("ammo-rifle") == 3
    assert g.shop(s, "buy", keys)
    assert (s.ammo, s.spare) == (30, 60) and s.pack.fewer["ammo-rifle"] == 2
    s.ammo = s.spare = 0
    s.stow()
    s.pack.back()
    assert s.pack.guns["rifle"].spare == 60, "two, as he said, in his next life too"
    s.dress()
    assert g.shop(s, "buy", ["ammo-rifle"]) and s.pack.fewer["ammo-rifle"] == 3
    assert g.shop(s, "buy", ["ammo-rifle"]) and "ammo-rifle" not in s.pack.fewer


def test_one_click_fills_as_much_as_he_can_carry():
    for job in D.JOBS:
        for guns in (("plasma",), ("launcher",), ("shotgun",), ("battle",), ("battle", "shotgun")):
            for stones in range(0, 30, 3):
                p = Pack(job)
                p.money = 9999
                if not all(p.buy(k) for k in guns):
                    continue
                p.grenades = stones / 2
                for k in p.carried:
                    if p.guns[k].w.spare_kg:
                        p.guns[k].ammo = p.guns[k].spare = 0
                light = p.weight() <= p.j.limit
                p.fill()
                was = p.weight()
                assert p.lacks() == [] and p.fill() == 0, (job, guns, stones)
                assert not light or was <= p.j.limit + 1e-6


@pytest.mark.parametrize("what", ("take", "put", "buy"))
def test_nothing_happens_for_an_empty_name(what):
    g, s = shopper("infiltrator")  # without armour, whose name is empty then
    s.pack.armour = ""
    was = s.pack.money, list(s.pack.carried)
    assert not g.shop(s, what, "") and (s.pack.money, list(s.pack.carried)) == was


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
    assert (s.grenades, s.pack.kits, s.money) == (3, 0, D.MONEY) and s.smokes == 0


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
    assert 73 <= a.money - D.MONEY <= 76 and 36 <= b.money - D.MONEY <= 39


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
        b.close, b.likes, b.s.pack.money = likes, 0, 5000
        for _ in range(8):  # as many visits to the shop
            b.shop_at = g.t - 1 if g.t > 1 else 0.001
            b.s.x, b.s.y = next((x + w / 2, y + h / 2) for x, y, w, h in g.map.safe)
            g.t += 10
            g._bot_shop(b)
        assert "battle" in b.s.pack.bought and ("shotgun" in b.s.pack.bought) is likes


def drained(money, job="rifleman"):
    """A bot in the field with only the pistol left."""
    g = game(1, soldiers=12)
    b = next(iter(g.brains.values()))
    b.s.pack = Pack(job)
    b.s.dress()
    b.shop_at, b.s.alive, b.s.hp, b.s.reload = None, True, b.s.j.health, 0
    put(g, b.s.pid, *FIELD)
    b.s.pack.money = money
    for gun in b.s.guns:
        gun.ammo = gun.w.magazine if gun.key == "pistol" else 0
        gun.spare = min(gun.spare, 0)
    b.s.draw(0)
    return g, b


def test_a_bot_with_only_its_pistol_left_fights_on_and_fetches_ammo_when_it_can_pay():
    g, b = drained(5)
    for _ in range(4):
        b.think(g.field, 50.0, None)
        assert not b.hides and b.want == "pistol"
    b.s.draw(len(b.s.guns) - 1)
    b.think(g.field, 51.0, None)
    assert not b.hides
    b.s.pack.money = 200
    b.think(g.field, 52.0, None)
    assert b.hides and b.broke  # also with the pistol in its hand
    put(g, b.s.pid, *HAVEN)
    for _ in range(6 * 30):
        g._bot()
        g.t += D.DT
        g.field.steps += 1
    assert b.s.pack.guns["rifle"].ammo == 30 and b.s.pack.guns["rifle"].spare == 120 and not b.hides


def test_bots_pay_for_their_ammo_and_half_the_riflemen_take_the_plasma_rifle(monkeypatch):
    monkeypatch.setattr(D, "OFF", frozenset())
    got = []
    for likes in (0, 1):
        g, b = drained(5000)
        b.likes, b.close, b.light = likes, False, True
        put(g, b.s.pid, *HAVEN)
        b.shop_at = g.t = 1.0
        g._bot_shop(b)
        got.append(b.s.pack.carried[0])
        assert b.s.pack.guns["rifle"].spare == 120 and b.s.money <= 5000 - 50 - 400 - 360
    assert got == ["battle", "plasma-rifle"]
    g, b = drained(5000, "medic")
    b.light, b.close = True, False
    put(g, b.s.pid, *HAVEN)
    b.shop_at = g.t = 1.0
    g._bot_shop(b)
    assert "plasma-carbine" in b.s.pack.carried


def test_money_and_gear_last_one_match():
    g, s = shopper(money=2000)
    g.shop(s, "buy", ["plate"])
    assert game(2).soldiers["p1"].pack.bought == set() and game(2).soldiers["p1"].money == D.MONEY


def test_the_page_is_told_what_it_has_only_when_that_changed():
    from arcade.games.siege_view import Viewer
    g, s = shopper(money=1000)
    v = Viewer("p1")
    assert json.loads(g.view_text(v))["w"] == [1, 0, 0, [[1, 30, 120], [8, 12, -1]], [], [0, 0, 0, 0], 1, 0, [], []]
    g.step(D.DT)
    assert "w" not in json.loads(g.view_text(v))
    g.command("p1", {"act": "buy", "what": ["battle"]})
    got = json.loads(g.view_text(v))
    assert got["w"] == [1, 0, 0, [[4, 15, 45], [8, 12, -1]], ["battle"], [0, 0, 0, 0], 1, 0, [[1, 30, 120]], []] and got["me"][18] == 4 and got["me"][24] == 500
    assert "w" not in told(g, "p2").get("e", [{}])[0]


def test_every_ammo_has_a_gun():
    assert set(AMMO.values()) == {k for k, w in D.WEAPONS.items() if k not in ("pistol", "blade") and not w.energy}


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

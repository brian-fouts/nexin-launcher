"""Of Fire and Fang, RP fix round 2: X at a building. A person's client sends {"t": "attack"} and never a building id
(arcade-frontend fangLogic strikeMsg), so every test here goes through the message handler with exactly that."""
import pytest

from arcade.games import fang
from arcade.games import fang_vampire as fvp

from .test_fang_creatures import FAR, at, beast, owned_setup
from .test_fang_repair import build, clock
from .test_fang_sabotage import DT, act, beside, know, night_with, vamp

X = {"t": "attack"}


def press(g, pid="v0"):
    g.command(pid, dict(X))


def steps(g, secs):
    for _ in range(round(secs / DT)):
        g.step(DT)


def foe_at(g, x, y):
    s = next(u for u in g.units.values() if u.kind == fang.SOLDIER)
    s.x, s.y, s.job, s.cd = x, y, None, 1e9
    g._sight()
    return s


def off(b, u):
    """The unit step from b's centre out to u."""
    return (0 if b.x0 <= u.x <= b.x1 else 1 if u.x > b.x1 else -1), (0 if b.y0 <= u.y <= b.y1 else 1 if u.y > b.y1 else -1)


@pytest.mark.parametrize("kind", ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse", "forge"])
def test_x_claws_the_building_it_stands_at_for_a_quarter(kind):
    g, b, u = night_with(kind)
    press(g)
    assert u.target == ("b", b.bid)
    hp, dmg = b.hp, g.strike_dmg(u) * fvp.BUILDING_MULT
    for _ in range(round(2.1 / DT)):
        u.hp = u.max
        g.step(DT)
    assert hp - b.hp == pytest.approx(2 * dmg)


def test_x_breaks_a_gate_down_and_stops():
    g, b, u = night_with("gate")
    b.hp = 10.0
    press(g)
    steps(g, 4)
    assert b.bid not in g.buildings and u.target is None
    press(g)
    assert u.target is None or u.target[1] in g.buildings  # nothing destroyed is ever taken


def test_mashing_x_never_holds_the_claws_back():
    g, b, u = night_with("gate")
    hp = b.hp
    for i in range(round(3.1 / DT)):
        if i % 4 == 0:
            press(g)
        u.hp = u.max
        g.step(DT)
    assert hp - b.hp == pytest.approx(3 * g.strike_dmg(u) * fvp.BUILDING_MULT, rel=0.05)


def test_the_nearest_known_solid_one_within_2_m():
    g, b, u = night_with("gate")
    dx, dy = off(b, u)
    beside(g, u, b, 2.05)
    press(g)
    assert u.target is None
    beside(g, u, b, 1.95)
    b.solid = False  # a site nobody worked on yet
    press(g)
    assert u.target is None
    b.solid = True
    press(g)
    assert u.target == ("b", b.bid)
    x, y = u.x + dx * 1.0, u.y + dy * 1.0
    near = g.buildings[g.add_building(x - 0.4, y - 0.4, x + 0.4, y + 0.4, 2.5, kind="torch")]
    g.vknown.discard(near.bid)
    u.target = None
    press(g)
    assert u.target == ("b", b.bid)  # one its side never saw changes nothing
    g.vknown.add(near.bid)
    u.target = None
    press(g)
    assert u.target == ("b", near.bid)


def test_an_unknown_building_or_an_unseen_foe_gives_the_same_nothing():
    """S3: a press beside something the vampires don't know about answers as a press beside nothing."""
    g, b, u = night_with("gate")
    g.vknown.discard(b.bid)
    g.fx = []
    press(g)
    known = (u.target, u.act, list(g.fx))
    beside(g, u, b, 30)
    press(g)
    assert known == (u.target, u.act, g.fx) == (None, None, [])


def test_people_first_then_the_building_and_a_new_press_switches():
    g, b, u = night_with("gate")
    dx, dy = off(b, u)
    s = foe_at(g, u.x + dx * 1.5, u.y + dy * 1.5)
    assert s.uid in g.seen[fang.VAMPIRES]
    press(g)
    assert u.target == s.uid  # the gate is as near
    foe_at(g, u.x + dx * 20, u.y + dy * 20)
    u.target = None
    press(g)
    assert u.target == ("b", b.bid)
    foe_at(g, u.x + dx * 1.5, u.y + dy * 1.5)
    g.step(DT)
    assert u.target == ("b", b.bid)  # its own choice until it presses again
    press(g)
    assert u.target == s.uid


def test_walking_off_ends_it_for_good_and_a_step_within_reach_does_not():
    g, b, u = night_with("gate")
    press(g)
    dx, dy = off(b, u)
    u.x, u.y = u.x + dx * 0.3, u.y + dy * 0.3
    g.step(DT)
    assert u.target == ("b", b.bid)
    g.command("v0", {"t": "move", "dx": dx, "dy": dy})
    steps(g, 1.0)
    g.command("v0", {"t": "move", "dx": 0, "dy": 0})
    g.step(DT)
    assert u.target is None
    hp = b.hp
    beside(g, u, b)
    steps(g, 2.5)
    assert b.hp == hp and u.target is None  # back at the gate: not without a press


def test_x_at_a_wall_never_breaks_off_a_channel():
    g, b, u = night_with("gate")
    act(g, b)
    was = u.act
    press(g)
    assert u.act == was and was[0] == "sabotage" and u.target is None
    for kind in ("feed", "ritual"):
        u.act = (kind, 10 ** 9, g.t + 4)
        press(g)
        assert u.act[0] == kind and u.target is None


def test_with_a_body_in_hand_x_drops_it_first_as_before():
    g, b, u = night_with("gate")
    s = foe_at(g, u.x, u.y)
    g.kill(s.uid)
    g._sight()
    g.command("v0", {"t": "hide"})
    assert u.act[0] == "drag"
    press(g)
    assert u.act is None and s.drag is None and u.target == ("b", b.bid)


def test_by_day_and_starving_the_blow_keeps_its_rules():
    g, b, u = night_with("gate")
    clock(g, 100.0)
    u.hp = 0.0
    press(g)
    assert u.target == ("b", b.bid)
    hp, weak = b.hp, g.strike_dmg(u) * fvp.BUILDING_MULT
    u.next_strike = g.t
    g._strike(u, g._f())
    assert hp - b.hp == pytest.approx(weak)
    u.hp = u.max
    assert g.strike_dmg(u) * fvp.BUILDING_MULT > weak


def test_a_named_target_that_fails_never_turns_into_a_wall():
    g, b, u = night_with("gate")
    for bad in ({"tg": 99999}, {"b": 99999}, {"b": "1"}, {"tg": [1]}):
        g.command("v0", {**X, **bad})
        assert u.target is None


def test_a_hero_never_claws_and_no_bot_gets_the_fallback():
    g, b, u = night_with("gate")
    h = g.units[g.by_pid["h0"]]
    h.x, h.y = u.x, u.y
    u.x, u.y = u.x + 60, u.y
    g._sight()
    press(g, "h0")
    assert h.target is None
    beside(g, u, b)
    h.x += 60
    g._sight()
    g.bots.add("v0")
    press(g)
    assert u.target is None and not g.engage(u) and u.target is None  # a bot's bare engage() is as it was


def test_a_disconnected_persons_claws_stop():
    g, b, u = night_with("gate")
    press(g)
    g.set_connected("v0", False)
    hp = b.hp
    steps(g, 3)
    assert u.target is None and b.hp == hp


@pytest.mark.parametrize("sub,kind,ok", [("bear", "wall", True), ("boar", "gate", True), ("bear", "tower", False), ("wolf", "wall", False)])
def test_a_steered_creature_batters_with_the_clients_message(sub, kind, ok):
    g, v, c = owned_setup(sub)
    bid = g.add_building(FAR[0] - 1, FAR[1] + 1.2, FAR[0] + 1, FAR[1] + 2.2, 2.5, kind=kind)
    g.vknown.add(bid)
    b = g.buildings[bid]
    b.hp = b.max = 300.0
    for i in range(round(3.1 / DT)):
        if i % 4 == 0:
            g.command("v0", {"t": "attack", "u": c.uid})  # mashed: the wind-up goes on
        g.step(DT)
    assert (c.target == ("b", bid)) is ok and (b.hp < 300) is ok and v.target is None

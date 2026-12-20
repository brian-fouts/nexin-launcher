"""Chonk Sticks feedback e35ee13e step 5 (CTO B1-B2): the Bloodletter drains per tick while an enemy is on the hook
(2.4 HP per 100 u pulled, no cap), through one helper; the drain stops the tick any drag ends; no per-tick event."""
import json

import pytest

from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok
from arcade.tests.test_chonk_fbe35e import DT, LANE, game, give, hook, paired, park, setup_pair, teams

BL = ch.ITEMS["bloodletter"]["params"]


def rate(h):
    return BL["per_100"] / 100 * h["dsp"]


def test_brief_numbers_s0_s10_s20():
    """Brief Done 8: at S0 the drain is 10.1 HP/s; a D_TYP drag bleeds >= 16 HP at every speed; no cap."""
    s0 = BL["per_100"] / 100 * ch.drag_speed(ch.hook_speed_at(0))
    assert s0 == pytest.approx(10.1, abs=0.1)
    for lv in (0, 10, 20):
        dsp = ch.drag_speed(ch.hook_speed_at(lv))
        assert BL["per_100"] / 100 * dsp * (ch.D_TYP / dsp) >= 16.0
    assert BL["per_100"] * 2000 / 100 == pytest.approx(48.0)


def drag_setup(g, a, b):
    """A drags enemy B along the lane (a plain drag, B 300 u away)."""
    park(g, (a, b))
    a.x, a.y, b.x, b.y = LANE, 590.0, LANE, 290.0
    h = hook(a, b.x, b.y, back=True, cargo=b.pid)
    b.dragged_by = a.pid
    g.hooks = [h]
    return h


def test_a_plain_drag_drains_at_the_drag_speed_and_sends_no_event():
    g = game()
    (a, _), (b, _) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    g.fx.clear()
    hp = b.hp
    for _ in range(10):
        g.step(DT)
    assert hp - b.hp == pytest.approx(10 * rate(h) * DT) and b.harm_t == g.t
    assert {e["k"] for e in g.fx} <= {"hooktip"}  # B2: the drain is the hp field, no event of its own
    assert "hp" in json.dumps(g.view(a.pid)["chonks"])


def test_no_bleed_while_shielded_or_on_a_teammate():
    g = game()
    (a, c), (b, _) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    b.shield = 5.0
    g._hooks(DT)
    assert b.hp == ch.HP
    h["cargo"], b.dragged_by, c.dragged_by = c.pid, None, a.pid
    c.x, c.y = h["x"], h["y"]
    g._bleed(h, a, DT)
    assert c.hp == ch.HP


def test_both_halves_of_a_mutual_pair_bleed_at_their_pullers_speed():
    g = game()
    (a, _), (b, _) = teams(g)
    give(g, a, "bloodletter")
    give(g, b, "bloodletter")
    h1, h2 = setup_pair(g, a, b)
    pr = paired(g)
    ha, hb = a.hp, b.hp
    g._hooks(DT)
    assert ha - a.hp == pytest.approx(BL["per_100"] / 100 * pr["dsp"][1] * DT)  # A is on B's hook (h2)
    assert hb - b.hp == pytest.approx(BL["per_100"] / 100 * pr["dsp"][0] * DT)
    for _ in range(600):
        if not g.hooks:
            break
        g._hooks(DT)
    ha, hb = a.hp, b.hp
    g._hooks(DT)
    assert (a.hp, b.hp) == (ha, hb)  # the meet ends both drains


def constant_after(g, b, n=5):
    hp = b.hp
    for _ in range(n):
        g.step(DT)
        carriers_ok(g)
    return b.hp == hp


def test_drain_stops_at_the_drop():
    g = game()
    (a, _), (b, _) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    while h in g.hooks:
        g.step(DT)
    assert b.hp < ch.HP and constant_after(g, b)


def test_an_allys_second_hook_denies_instead_of_saving():
    """Feedback c895240d (was test_drain_stops_at_a_save): an ally's hook on a bleeding drag is a deny, not a save:
    the drain's victim dies at once, nobody scores, nothing bleeds after."""
    g = game()
    (a, _), (b, e) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    g.step(DT)
    e.x, e.y = b.x + 300, b.y
    g.hooks.append(hook(e, b.x + b.r + e.hook_r + 6, b.y, vx=-1.0, vy=0.0, hid=7))
    g.fx.clear()
    kills = a.kills
    g.step(DT)
    assert [(x["how"], x.get("tk")) for x in g.fx if x["k"] == "kill"] == [("deny", 1)] and "save" not in [x["k"] for x in g.fx]
    assert not b.alive and b.dragged_by is None and a.kills == kills and h["cargo"] is None
    assert constant_after(g, b)


def test_drain_stops_at_a_wall_cut():
    g = game()
    (a, _), (b, e) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    g.step(DT)
    my = (a.y + b.y) / 2
    assert g._add_fx({"k": "wall", "tm": e.team, "o": e.pid, "x": LANE, "y": my, "rect": (LANE - 60, my - 12, 120, 24),
                      "hits": 99, "t": 60.0})
    g.step(DT)
    assert h["cargo"] is None and b.dragged_by is None
    assert constant_after(g, b)


def test_a_headshot_ends_the_drag_with_one_kill_credit():
    g = game()
    (a, c), (b, _) = teams(g)
    give(g, a, "bloodletter")
    h = drag_setup(g, a, b)
    g.step(DT)
    c.x, c.y = b.x + 300, b.y
    g.hooks.append(hook(c, b.x + b.r + c.hook_r + 6, b.y, vx=-1.0, vy=0.0, hid=7))
    g.fx.clear()
    for _ in range(5):
        g.step(DT)
    assert not b.alive and [x["how"] for x in g.fx if x["k"] == "kill"] == ["headshot"]

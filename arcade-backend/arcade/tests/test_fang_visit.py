"""Of Fire and Fang, the vampire bot's nightly visit ("The vampire bot visits every night", Numbers (VB1) in
docs/arcade/of-fire-and-fang.md; VB-R1 to VB-R11 in docs/tech/of-fire-and-fang.md)."""
import math
import random

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_village as fv
from arcade.tests.test_fang_night11 import bots, vampires


# ------------------------------------------------------------------------------------------- 5a: fair light (VB-R1)
def hide_from_vampires(g, bid=None, uid=None):
    """The vampire side never sees building `bid` nor unit `uid` (out of sight whatever the bot does)."""
    see, sees, revealed = g._side_sees_buildings, g.sees, g.revealed

    def buildings(side, only=None, force=False):
        real = g.buildings
        if side == fang.VAMPIRES and bid in real:
            if only is not None:
                only = [b for b in only if b.bid != bid]
            g.buildings = {k: b for k, b in real.items() if k != bid}
        try:
            see(side, only, force)
        finally:
            g.buildings = real

    g._side_sees_buildings = buildings
    g.sees = lambda a, t: False if a.side == fang.VAMPIRES and t.uid == uid else sees(a, t)
    g.revealed = lambda a, t: False if a.side == fang.VAMPIRES and t.uid == uid else revealed(a, t)


def fair_run(hidden, ticks=200):
    """A vampire bot prowling a village of three still workers at night; `hidden`: with a torch and a villager in the
    middle of it that its side has not seen. Everything it decided, tick by tick."""
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(3))
    g.seat("h0", "Ada", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    v = vampires(g)[0]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER, fang.CREATURE)]:
        g.units.pop(u.uid)
    for i in range(3):
        a = 2 * math.pi * i / 3
        w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(vx + 14 * math.cos(a), vy + 14 * math.sin(a)), 25, 3.0)
        w.job, w.ordered_t = ("hold", w.x, w.y), 1e9
    v.x, v.y = g._walkable(vx + 34.0, vy)
    g.t = g.static()["day_s"] + 38.0  # 200 ticks: past night second 40, where it stops only prowling
    g.step(0.0)
    if hidden:
        torch = g._new_bid()  # the id its building takes
        x, y = g._walkable(vx, vy - 3.0)
        w = g._unit(fang.VILLAGER, fang.HUMANS, x, y, 25, 3.0)
        w.job, w.ordered_t = ("hold", x, y), 1e9
        hide_from_vampires(g, bid=torch + 1, uid=w.uid)
        b = g.place_building("torch", vx - 1.0, vy + 1.0, done=True)
        assert b.bid == torch + 1 and b.light in g.lights and b.light[3]
    out = []
    for _ in range(ticks):
        g.step(0.05)
        st = g.bn(v)
        out.append(repr((v.x, v.y, v.mx, v.my, v.prey, v.target, v.goal, v.dest, v.flee, v.act, v.hp,
                         {k: st[k] for k in st if k != "day"})))
    if hidden:
        assert b.bid not in g.vknown and w.uid not in g.knowledge(v.pid).seen
    return g, out


def test_an_unseen_torch_and_an_unseen_villager_leave_the_bots_decisions_byte_equal():
    _, plain = fair_run(False)
    g, hidden = fair_run(True)
    assert plain == hidden
    assert sum(1 for lt in g.lights if lt[3]) == len(g.known_pools()) + 1  # they do differ: one light it doesn't know


def test_every_place_a_bot_judges_goes_by_the_lights_its_side_remembers():
    g = bots(1, 1)
    v = vampires(g)[0]
    g.t = g.static()["day_s"] + 10.0
    g.step(0.0)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = g._walkable(vx + 38.0, vy)
    lit_r = g.known_lit_r()
    assert g.bot_light(x, y) < g.T_DETECT and g._dark_way(x - 1, y, x + 1, y)
    hide_from_vampires(g, bid=990)
    b = fv.Building(990, "torch", x - 0.2, y - 0.2, x + 0.2, y + 0.2)
    b.light = [round(x, 1), round(y, 1), fv.LIGHT_R["torch"], 1]
    g.buildings[990] = b
    g.lights.append(b.light)
    g.static_version += 1
    assert g.torch_light(x, y) > 0.9  # really lit; nobody in the coven saw it
    assert g.bot_light(x, y) < g.T_DETECT and g._dark_way(x - 1, y, x + 1, y)
    assert g.known_lit_r() == lit_r < g.village_lit_r()  # `_contact_r` keeps the real one
    assert g._contact_r() == g.village_lit_r() + 8.0
    v.x, v.y = x - 12.0, y
    dark = g._flee_spot(v, [])
    g.vrows[990] = (g._vrow(b), g._light_of(b))  # now it saw it
    g.vknown_ver += 1
    assert g.bot_light(x, y) > 0.9 and not g._dark_way(x - 1, y, x + 1, y)
    assert g.known_lit_r() == g.village_lit_r()
    assert g.bot_light(*g._flee_spot(v, [])) < g.T_DETECT and g.bot_light(*dark) is not None
    w = g._unit(fang.VILLAGER, fang.HUMANS, x - 12.0, y, 25, 3.0)
    w.body = (w.x, w.y)
    assert g.bot_light(*g.bot_drag_spot(v, w, [])) < g.T_DETECT
    b.light[3] = 0  # gone out: its side sees lights live, as built
    g.static_version += 1
    assert g.bot_light(x, y) < g.T_DETECT

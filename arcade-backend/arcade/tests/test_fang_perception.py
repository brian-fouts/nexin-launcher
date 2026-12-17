"""cto K2 (Of Fire and Fang, started in step 4b with the simple sight radius; step 7 extends it to the knowledge store):
300 seeded ticks with random moves, day and night. For every player and every send, the serialized view and its
effects never hold an enemy unit (id or position) that player's side does not see by the rule, measured independently
here from the positions at send time; vampires see by rule too, never omnisciently."""
import json
import math
import random

import pytest

from arcade.games import fang

ROW = 7


def independent_sees(g, viewer, target):
    """The N11 rule + concealment (owner 2026-12-17), written again from the tables (not via Game.sees)."""
    night = g.phase == "night"
    torch = 0.0
    if g.phase != "day":
        for lx, ly, lr, lit in g.lights:
            d = math.hypot(lx - target.x, ly - target.y)
            if lit and d < lr:
                torch = max(torch, 1 - (d / lr) ** 2)
    sky = fang.MOON_LIGHT if night else fang.SHADE_LIGHT if target.kind == fang.VAMPIRE and g.shade.in_shade(target.x, target.y, g.sun) else fang.SUN_LIGHT
    if viewer.side == fang.HUMANS and target.kind == fang.VAMPIRE and max(sky, torch) < fang.CONCEAL_LIGHT:
        return False
    r = fang.SIGHT[viewer.side]["night" if night else "day"]
    reach = max(r["see"], r["lit"] if torch >= fang.CONCEAL_LIGHT and g.phase != "day" else 0.0)
    return math.hypot(viewer.x - target.x, viewer.y - target.y) <= reach + 1e-9


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_no_view_or_effect_holds_an_unseen_enemy(seed):
    rng = random.Random(seed)
    g = fang.Game({"speed": "fast"}, random.Random(seed))
    humans = [f"h{i}" for i in range(4)]
    vamps = [f"v{i}" for i in range(3)]
    for p in humans:
        g.seat(p, p, fang.HUMANS)
    for p in vamps:
        g.seat(p, p, fang.VAMPIRES)
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for p in humans + vamps:  # everyone near the village, so sight edges are crossed all the time
        u = g.units[g.by_pid[p]]
        u.x, u.y = g._walkable(vx + rng.uniform(-50, 50), vy + rng.uniform(-30, 60))
    checked = enemies_seen = 0
    for tick in range(300):
        if tick == 150:
            g.t = g.static()["day_s"] - 1.0  # into dusk and the night for the second half
        if tick % 10 == 0:
            for p in humans + vamps:
                g.command(p, {"t": "move", "dx": rng.uniform(-1, 1), "dy": rng.uniform(-1, 1)})
        g.step(1 / g.TICK)
        fx, g.fx = g.fx, []
        if tick % g.SEND_EVERY:
            continue
        for p in humans + vamps:
            me = g.units[g.by_pid[p]]
            v = g.view(p)
            text = json.dumps(v) + json.dumps([e for e in fx if g.fx_visible(p, e)])
            own = [u for u in g.units.values() if u.side == me.side and u.alive]
            rows = v["u"]
            for i in range(0, len(rows), ROW):
                t = g.units[rows[i]]
                if t.side == me.side:
                    continue
                checked += 1
                if t.side != fang.WILD:
                    enemies_seen += 1
                assert any(independent_sees(g, o, t) for o in own), (tick, p, t.uid)
            for u in g.units.values():  # an unseen enemy's id never appears as a unit row
                if u.side not in (me.side, fang.WILD) and not any(independent_sees(g, o, u) for o in own):
                    assert u.uid not in rows[::ROW]
            for e in fx:  # effects: nothing positional about the enemy, except an attack on you (owner 2026-12-17)
                if not g.fx_visible(p, e):
                    continue
                if e["k"] == "arrow":  # step 5: archers shoot only what the humans see; the vampire learns of the
                    shooter = g.units[e["a"]]  # archer only by being shot or by seeing it
                    assert me.side == fang.HUMANS or e["tg"] == me.uid or any(independent_sees(g, o, shooter) for o in own)
                elif "side" in e:
                    assert e["side"] == me.side  # the side's own news (bells, builds, upkeep)
                else:
                    assert "x" not in json.dumps(e)
            assert '"me"' in text
    assert g.phase in ("dusk", "night") and checked > 0 and enemies_seen > 0


def test_own_vampire_learns_whether_it_is_hidden_and_humans_never_do():
    """art 1.4b: the own vampire draws darker while hidden from humans, so its view says so (its own only)."""
    g = fang.Game({"speed": "normal"}, random.Random(3))
    g.seat("h", "h", fang.HUMANS)
    g.seat("v", "v", fang.VAMPIRES)
    g.begin()
    g.step(1 / g.TICK)
    vu = g.units[g.by_pid["v"]]
    assert g.view("v")["me"]["hidden"] == (vu.light < fang.CONCEAL_LIGHT)
    assert "hidden" not in g.view("h")["me"]
    g.t = g.static()["day_s"] + 10.0  # night: in the dark, away from torches, it is hidden
    vu.x, vu.y = g._walkable(g.m["village"]["x"] + 120, g.m["village"]["y"])
    g.step(1 / g.TICK)
    assert g.view("v")["me"]["hidden"] is True
    assert "hidden" not in json.dumps(g.view("h"))

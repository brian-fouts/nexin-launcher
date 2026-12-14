"""Chonk Sticks step 3a (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9", feedback
c99b14c3 "hooks veering off course"; CTO HC11/HC12): one reflectors() list is the only source of reflections, each
reflector has a drawn counterpart in the client's view, 1000 seeded river throws reflect only off them (math: the
server's own _wall, no game ticks), and the static block carries rules_v. The client's side of the contract is
arcade-frontend src/games/chonkReflectors.fixture.json (written here with CHONK_WRITE_FIXTURES=1; vitest checks it)."""
import inspect
import json
import math
import os
import random
import time
from pathlib import Path

import pytest

from arcade.games import chonk as ch

FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/chonkReflectors.fixture.json"  # absent in the container
WRITE = bool(os.environ.get("CHONK_WRITE_FIXTURES"))


def game(seed=3):
    g = ch.Game({"kill_limit": 999}, random.Random(seed))
    for p in "ab":
        g.add_player(p, p.upper())
    g.begin()
    return g


def wall(g, team, x, y):
    """A live Wall at (x, y) the way _use_wall makes one (its rect from the Wall params)."""
    p = ch.ITEMS["wall"]["params"]
    rect = (x - p["w"] / 2, y - p["h"] / 2, p["w"], p["h"])
    g._add_fx({"k": "wall", "tm": team, "o": "a", "x": x, "y": y, "rect": rect, "hits": p["hits"], "t": 60})
    return rect


def contract():
    """What the client must draw: the static block's reflectors and the kinds that can stand in a match."""
    g = game()
    v = g.view("a")
    return {
        "rules_v": ch.RULES_V,
        "w": v["w"], "h": v["h"], "fountain": v["fountain"],
        "reflectors": [list(r) for r in g.reflectors()],
        "kinds": ["wall", "edges", "fountain"],
        # Walls are only placed through items: none live while bots don't use them (BOT_ITEMS) and people's item
        # commands are refused (ITEMS_LIVE). The day they go live the client must draw Walls (vitest fails on this flag until it does).
        "walls_live": bool(ch.ITEMS_LIVE or ch.BOT_ITEMS),
    }


# ---------------------------------------------------------------- HC11: one list
def test_reflectors_is_the_only_source_of_reflections():
    g = game()
    kinds = [r[0] for r in g.reflectors()]
    assert kinds == ["edges", "fountain"]  # no Walls placed yet; no rocks (inventory step 4)
    assert g.reflectors()[1][1:] == tuple(ch.FOUNTAIN)
    src = inspect.getsource(ch.Game._wall)
    assert "self._refl" in src and "FOUNTAIN" not in src and "_wrects" not in src and "ROCKS" not in src
    bounce = inspect.getsource(ch.Game._hook_out)
    assert "self._wall(" in bounce and "FOUNTAIN" not in bounce and "first_wall" not in bounce
    r = wall(g, 0, 700, 200)
    assert [x[0] for x in g.reflectors()] == ["wall", "edges", "fountain"] and g.reflectors()[0][1:5] == r
    g._fx_remove(g._wall_fx[0])
    assert [x[0] for x in g.reflectors()] == ["edges", "fountain"]


def test_each_reflector_is_in_the_view_the_client_draws():
    g = game()
    r = wall(g, 0, 700, 200)
    v = g.view("a")
    for rf in g.reflectors():
        if rf[0] == "edges":
            assert rf[1:] == (0, 0, v["w"], v["h"])
        elif rf[0] == "fountain":
            assert list(rf[1:]) == v["fountain"]  # the client draws the fountain at this r (chonkFountain.ts)
        else:
            fx = g._wall_fx[rf[5]]
            assert rf[1:5] == r
            assert ["wall", fx["tm"], round(fx["x"]), round(fx["y"])] in [row[:4] for row in v["fx_on"]]


# ---------------------------------------------------------------- 1000 seeded river throws (math only)
def trace(g, x, y, a, hr, length, bounces=8):
    """A hook's straight flight from (x, y) at angle a, reflected the way _hook_out does at every reflector _wall
    finds, for `length` u: the reflection points with the reflector kind hit."""
    vx, vy = math.cos(a), math.sin(a)
    hits = []
    left = length
    for _ in range(bounces):
        x2, y2 = x + vx * left, y + vy * left
        w = g._wall(x, y, x2, y2, hr)
        if w is None:
            break
        t, axis, what = w
        x, y = x + (x2 - x) * t, y + (y2 - y) * t
        left -= left * t
        hits.append((x, y, axis, what))
        if axis == "f":
            fx, fy, fr = what
            d = math.hypot(x - fx, y - fy) or 1.0
            nx, ny = (x - fx) / d, (y - fy) / d
            vx, vy = ch.reflect(vx, vy, nx, ny)
            x, y = fx + nx * (fr + hr + 0.5), fy + ny * (fr + hr + 0.5)
        elif axis is None:
            break
        else:
            x, y = x - vx * 0.5, y - vy * 0.5
            if axis == "x":
                vx = -vx
            else:
                vy = -vy
    return hits


def on_reflector(g, x, y, axis, what, hr):
    """The reflection point lies on a reflector of the list (within 1e-6 u, a hook of radius hr on the fountain)."""
    for rf in g.reflectors():
        if rf[0] == "fountain" and axis == "f":
            if abs(math.hypot(x - rf[1], y - rf[2]) - (rf[3] + hr)) < 1e-6 and what == rf[1:4]:
                return True
        elif rf[0] == "edges" and axis in ("x", "y") and what is None:
            if (axis == "x" and min(abs(x - rf[1]), abs(x - rf[3])) < 1e-6) or \
                    (axis == "y" and min(abs(y - rf[2]), abs(y - rf[4])) < 1e-6):
                return True
        elif rf[0] == "wall" and what is g._wall_fx[rf[5]]:
            rx, ry, rw, rh = rf[1:5]
            if rx - 1e-6 <= x <= rx + rw + 1e-6 and ry - 1e-6 <= y <= ry + rh + 1e-6:
                return True
    return False


def test_1000_seeded_river_throws_reflect_only_off_the_reflectors():
    t0 = time.perf_counter()
    g = game()
    wall(g, 0, ch.RIVER_L - 150, 150)  # a Wall on each bank: Walls, edges and the fountain all get hit
    wall(g, 1, ch.RIVER_R + 150, ch.H - 150)
    rng = random.Random(3)
    kinds = {"f": 0, "x": 0, "y": 0}
    for _ in range(1000):
        x, y = rng.uniform(ch.RIVER_L, ch.RIVER_R), rng.uniform(0, ch.H)
        fx, fy, fr = ch.FOUNTAIN
        if math.hypot(x - fx, y - fy) < fr + ch.HOOK_R + 1:
            continue
        a = rng.uniform(-math.pi, math.pi)
        for x1, y1, axis, what in trace(g, x, y, a, ch.HOOK_R, rng.uniform(800, 6000)):
            assert on_reflector(g, x1, y1, axis, what, ch.HOOK_R), (x, y, a, x1, y1, axis)
            if axis in kinds:
                kinds[axis] += 1
    assert all(n > 20 for n in kinds.values()), kinds
    assert time.perf_counter() - t0 < 5


# ---------------------------------------------------------------- HC12: rules_v
def test_rules_v_rides_the_static_block():
    g = game()
    v = g.view("a")
    assert v["rules_v"] == ch.RULES_V >= 1
    again = g.view("a", since=v["bv"])
    assert "rules_v" not in again and "fountain" not in again  # only with the static block (client keeps it)


def test_client_contract_fixture_is_current():
    """chonkReflectors.fixture.json = this contract (CHONK_WRITE_FIXTURES=1 writes it). A reflector or rules change
    without the client's side fails here and in vitest: ship both in one deploy.sh call (HC12)."""
    want = contract()
    if WRITE:
        FIXTURE.write_text(json.dumps(want, indent=1) + "\n")
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted (container): vitest checks the fixture there")
    assert json.loads(FIXTURE.read_text()) == want


# ---------------------------------------------------------------- fix round 1: no hand-sent Wall while items are off
def test_hand_sent_item_buy_and_use_are_refused_and_no_wall_is_ever_sent():
    """Verifier 2026-12-14: the client has no item shop, but a hand-written buy + use placed a live Wall the client never
    draws (c99b14c3). While items are off the server refuses them: no item, no Wall reflector, no wall row in any view."""
    assert ch.ITEMS_LIVE is False and ch.BOT_ITEMS is False
    g = game()
    a = g.chonks["a"]
    a.gold = 10_000
    sx, sy, sw, sh = ch.SHOPS[a.team]  # at the stall
    a.x = sx + sw + a.r + 2 if a.team == 0 else sx - a.r - 2
    a.y = sy + sh / 2
    for item in ch.ITEMS:
        g.command("a", {"act": "buy", "item": item})
    assert a.inv == [None] * len(a.inv) and a.gold == 10_000
    assert g.buy_item("a", "wall")  # even with a Wall in the slot (a path that isn't a person's command), use is refused
    for slot in range(len(a.inv)):
        g.command("a", {"act": "use", "slot": slot, "tx": a.x + 120, "ty": a.y})
        g.command("a", {"act": "sell", "slot": slot})
    assert any(a.inv)  # sell refused too
    for _ in range(30):
        g.step(1 / 30)
        assert [r[0] for r in g.reflectors()] == ["edges", "fountain"]
        for pid in "ab":
            assert not any(row[0] == "wall" for row in g.view(pid).get("fx_on", []))


def test_every_reflector_kind_creatable_while_items_are_off_is_drawn():
    """Extends HC11: with items off, every reflector kind a live match can create is one the client draws (the
    fixture's kinds minus Walls; vitest checks DRAWN against the fixture)."""
    c = contract()
    assert c["walls_live"] is False
    live = [k for k in c["kinds"] if k != "wall" or c["walls_live"]]
    assert live == ["edges", "fountain"]
    g = ch.Game({"kill_limit": 999}, random.Random(5))
    for _ in range(4):
        g.add_bot()
    g.begin()
    for _ in range(600):  # 20 s of bots: no reflector beyond the drawn kinds ever appears
        g.step(1 / 30)
        assert {r[0] for r in g.reflectors()} <= set(live)

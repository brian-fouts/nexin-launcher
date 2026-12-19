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
            if lit and d <= lr:
                torch = max(torch, 1 - 0.6 * (d / lr) ** 2)  # N13 pool
    depth = 0 if night or target.kind != fang.VAMPIRE else g.shade.depth(target.x, target.y, g.sun)
    sky = fang.MOON_LIGHT if night else (fang.SUN_LIGHT, fang.SHADE_LIGHT)[depth] if depth < 2 else fang.DEEP_LIGHT
    dist = math.hypot(viewer.x - target.x, viewer.y - target.y)
    if viewer.side == fang.HUMANS and target.kind == fang.VAMPIRE and max(sky, torch) < 0.4:
        # hidden, except to the one character it touched or attacked (CL2): within 1.5 m now, or still revealed
        return dist <= 1.5 + 1e-9 or (g.revealed(viewer, target) and dist <= 40.0)
    r = fang.SIGHT[viewer.side]["night" if night else "day"]
    reach = max(r["see"], r["lit"] if torch >= 0.4 and g.phase != "day" else 0.0)
    return dist <= reach + 1e-9 or (viewer.side == fang.HUMANS and target.kind == fang.VAMPIRE
                                    and g.revealed(viewer, target) and dist <= 40.0)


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
    sites = []
    for tick in range(300):
        if tick % 30 == 5:  # humans keep building, some sites far from every vampire (K2: static leak)
            h = g.units[g.by_pid[humans[tick // 30 % len(humans)]]]
            b = g.place_building("torch", *g._walkable(h.x + rng.uniform(-8, 8), h.y + rng.uniform(-8, 8)))
            if b is not None:
                sites.append(b)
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
            if me.side == fang.VAMPIRES:  # K2: the static holds only buildings the vampire side has seen
                st = g.static(p)
                ids = {row[0] for row in st["buildings"]}
                assert ids == {bid for bid in g.buildings if bid in g.vknown}
                hidden = [b for bid, b in g.buildings.items() if bid not in g.vknown]
                for b in hidden:
                    assert b.light is None or list(b.light) not in st["lights"]
                    eyes = [u for u in g.units.values() if u.alive and u.side == fang.VAMPIRES]
                    assert not any(math.hypot(u.x - b.cx, u.y - b.cy) < 8 for u in eyes)  # nobody this close missed it
    assert g.phase in ("dusk", "night") and checked > 0 and enemies_seen > 0 and sites


def test_vampires_learn_a_new_building_only_by_seeing_it_and_hidden_changes_never_resend_their_static():  # K2
    g = fang.Game({"speed": "normal"}, random.Random(4))
    g.seat("h", "h", fang.HUMANS)
    g.seat("v", "v", fang.VAMPIRES)
    g.begin()
    starter = set(g.buildings)
    assert {r[0] for r in g.static("v")["buildings"]} == starter  # the starter village counts as seen
    v = g.units[g.by_pid["v"]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x0, y0, x1, y1 = g.play
    v.x, v.y = g._walkable(*max(((x0, y0), (x1, y0), (x0, y1), (x1, y1)),
                                key=lambda c: math.hypot(c[0] - vx, c[1] - vy)))  # far off: the farthest play corner
    for _ in range(10):
        g.step(1 / g.TICK)
    key = g.static_key("v")
    d = fang.SIGHT[fang.HUMANS]["day"]["see"] * 0.6  # off the village centre, in the hero's sight (90 m map)
    b = g.place_building("wall", *g._walkable(vx + d, vy + d))
    assert b is not None and b.bid not in {r[0] for r in g.static("v")["buildings"]}
    assert b.bid in {r[0] for r in g.static("h")["buildings"]}
    for _ in range(10):
        g.step(1 / g.TICK)
    assert g.static_key("v") == key  # nothing changed for the vampire: no resend
    v.x, v.y = b.cx + 3, b.cy + 3
    v.mx = v.my = 0.0
    for _ in range(10):
        g.step(1 / g.TICK)
    assert b.bid in {r[0] for r in g.static("v")["buildings"]} and g.static_key("v") != key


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


def test_vampires_keep_a_buildings_row_as_last_seen_and_never_learn_its_owner():  # K2 (cto, step 6b round 1)
    g = fang.Game({"speed": "normal"}, random.Random(4))
    g.seat("h", "h", fang.HUMANS)
    g.seat("v", "v", fang.VAMPIRES)
    g.begin()
    hero = g.units[g.by_pid["h"]]
    v = g.units[g.by_pid["v"]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    g.res.update(wood=999, stone=999)
    x, y = g._walkable(vx + 25, vy + 25)
    hero.x, hero.y = x, y - 6
    b = g.place_building("tower", x, y, pay=True, hero=hero, owner="h")
    assert b is not None and b.owner_uid == hero.uid
    v.x, v.y = b.cx + 3, b.cy + 3  # the vampire sees the fresh site ...
    v.mx = v.my = 0.0
    for _ in range(10):
        g.step(1 / g.TICK)
    seen = [r for r in g.static("v")["buildings"] if r[0] == b.bid][0]
    assert seen[7] == 0 and seen[11] == 0
    v.x, v.y = g._walkable(150, 450)  # ... and goes far off
    for _ in range(10):
        g.step(1 / g.TICK)
    before = json.dumps(g.static("v")["buildings"])
    key = g.static_key("v")
    b.work = 0.6 * b.work + 0.6 * 20  # a worker builds it unseen: stage, HP and solid change
    g._solidify(b)
    b.hp = b.max * 0.7
    b.stone = True
    g.static_version += 1
    for _ in range(10):
        g.step(1 / g.TICK)
    assert b.row()[7] != seen[7] or b.row()[8] != seen[8]
    assert json.dumps(g.static("v")["buildings"]) == before and g.static_key("v") == key  # byte-identical, no resend
    v.x, v.y = b.cx + 4, b.cy + 4  # seen again: the new values show
    for _ in range(10):
        g.step(1 / g.TICK)
    now = [r for r in g.static("v")["buildings"] if r[0] == b.bid][0]
    assert now[11] == 1 and now[6] == 1 and now[8] == b.row()[8] and g.static_key("v") != key
    assert all(r[10] == 0 for r in g.static("v")["buildings"])  # never whose it is
    assert [r for r in g.static("h")["buildings"] if r[0] == b.bid][0][10] == hero.uid


def _fog_game():
    g = fang.Game({"speed": "normal"}, random.Random(4))
    g.seat("h", "h", fang.HUMANS)
    g.seat("v", "v", fang.VAMPIRES)
    g.begin()
    return g


def _steps(g, n=10):
    for _ in range(n):
        g.step(1 / g.TICK)


def _row(g, pid, bid):
    return next((r for r in g.static(pid)["buildings"] if r[0] == bid), None)


def test_vampires_remember_a_gone_building_until_they_see_its_spot_again():  # K2 round 3, owner's fog rule
    g = _fog_game()
    hero, v = g.units[g.by_pid["h"]], g.units[g.by_pid["v"]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    g.res.update(wood=999, stone=999)
    x, y = g._walkable(vx + 25, vy + 25)
    hero.x, hero.y = x, y - 6
    b = g.place_building("torch", x, y, pay=True, hero=hero, owner="h")
    v.x, v.y = b.cx + 3, b.cy + 3  # seen ...
    v.mx = v.my = 0.0
    _steps(g)
    assert _row(g, "v", b.bid) is not None
    v.x, v.y = g._walkable(150, 450)  # ... then the vampire goes far off
    _steps(g)
    before, key = json.dumps(g.static("v")), g.static_key("v")
    assert g.cancel_site("h", b.bid)  # cancelled out of every vampire's sight
    _steps(g)
    assert json.dumps(g.static("v")) == before and g.static_key("v") == key  # byte-identical: still there
    v.x, v.y = b.cx + 4, b.cy + 4  # the spot seen again: gone
    _steps(g)
    assert _row(g, "v", b.bid) is None and g.static_key("v") != key


def test_humans_see_an_unseen_building_as_last_seen_hp_and_removal_both_ways():  # the owner's fog rule (humans)
    g = _fog_game()
    hero = g.units[g.by_pid["h"]]
    far = g._walkable(470, 470)  # no human within sight of it (the village is ~280 m off)
    assert all(math.hypot(u.x - far[0], u.y - far[1]) > 60 for u in g.units.values() if u.side == fang.HUMANS)
    b = g.place_building("wall", *far, done=True)
    _steps(g)
    assert _row(g, "h", b.bid) is None  # never seen by a human: not in their static (the watcher sees it)
    assert _row(g, None, b.bid) is not None
    g._side_sees_buildings(fang.HUMANS, only=[b], force=True)  # a human saw it whole
    seen = _row(g, "h", b.bid)
    assert seen[8] == 100
    before, key = json.dumps(g.static("h")), g.static_key("h")
    b.hp = b.max * 0.4  # a vampire hits it where no human sees
    g.static_version += 1
    _steps(g)
    assert json.dumps(g.static("h")) == before and g.static_key("h") == key  # still as last seen, no resend
    hero.x, hero.y = b.cx, b.cy - 6  # a human comes to look: the damage shows
    hero.mx = hero.my = 0.0
    _steps(g)
    assert _row(g, "h", b.bid)[8] == 40
    hero.x, hero.y = g.m["village"]["x"], g.m["village"]["y"]  # leaves; the wall is broken unseen
    _steps(g)
    key = g.static_key("h")
    g.destroy_building(b.bid)
    _steps(g)
    assert _row(g, "h", b.bid)[8] == 40 and g.static_key("h") == key  # remembered standing
    hero.x, hero.y = b.cx, b.cy - 6
    _steps(g)
    assert _row(g, "h", b.bid) is None  # seen gone


def test_a_placers_own_ghost_site_is_in_its_static_at_once_with_the_owner_uid():
    g = _fog_game()
    hero = g.units[g.by_pid["h"]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = g._walkable(vx + 25, vy + 25)
    hero.x, hero.y = x, y - 6
    b = g.place_building("wall", x, y, pay=True, hero=hero, owner="h")
    r = _row(g, "h", b.bid)
    assert r is not None and r[10] == hero.uid and r[11] == 0  # a ghost, the placer's

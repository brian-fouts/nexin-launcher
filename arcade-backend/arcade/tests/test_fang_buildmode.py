"""Of Fire and Fang step 6b, build mode (docs/arcade/of-fire-and-fang.md step 6b; cto RO1-RO4 in
docs/tech/of-fire-and-fang.md; game-designer N4 cancel / ghost sites): facing f 0-3, sticky paid placement (S2 order,
24 unbuilt sites a player, 4 place acts a second), cancel with refund, ghost sites until the first worker-second, one
nav bump a tick, the static resent at most twice a second."""
import asyncio
import json
import math

import pytest

from arcade.games import fang, fang_sun
from arcade.games import fang_village as fv

from .conftest import BOT, Clock, Sock, lineup, make_room, seat
from .test_fang_village import at, game, lead, open_spot, run, unit, vil, villagers


def place(g, pid="h0", k="wall", x=None, y=None, f=0, **kw):
    if pid in g.by_pid and g.units[g.by_pid[pid]].side == fang.HUMANS:
        lead(g, pid)  # 6c: a site needs a worker follower (FO2)
    n = len(g.buildings)
    g.command(pid, {"t": "place", "k": k, "f": f, "x": x, "y": y, **kw})
    return list(g.buildings.values())[-1] if len(g.buildings) > n else None


def spot(g, k="wall", f=0, near=None):
    """A free spot for `kind` at facing f near the hero, the hero moved beside it."""
    hero = unit(g, "h0")
    near = near or vil(g, -14.0, 6.0)
    res, g.res = g.res, {k: 99999 for k in g.res}  # the spot, whatever the stock (restored below)
    try:
        return _spot(g, hero, k, f, near)
    finally:
        g.res = res


def _spot(g, hero, k, f, near):
    for dx in range(0, 40, 2):
        for dy in range(0, 30, 2):
            x, y = near[0] + dx, near[1] + dy
            if g.can_place(k, x, y, along_x=f % 2 == 0) is None:
                hero.x, hero.y = x, y - 10
                if g.can_place(k, x, y, along_x=f % 2 == 0, hero=hero) is None:
                    return x, y
    raise AssertionError("no spot")


def _grid(g, lo, hi, step, axis=0):
    """Whole-metre coordinates lo..hi metres (step) from the village centre along x (axis 0) or y (axis 1)."""
    c = int(round(g.m["village"]["xy"[axis]]))
    return range(c + lo, c + hi + 1, step)


def refused(g, pid="h0"):
    return [e for e in g.fx if e.get("k") == "refused" and e.get("to") == pid]


# ------------------------------------------------------------------------------------------- RO1 / RO2 facing
@pytest.mark.parametrize("kind", fv.KINDS)
@pytest.mark.parametrize("f", range(4))
def test_every_kind_and_facing_touches_only_its_footprint_casts_on_it_and_has_its_door_on_the_f_side(kind, f):
    g = game()
    g.res.update(wood=999, stone=999)
    x, y = spot(g, kind, f)
    b = place(g, k=kind, x=x, y=y, f=f)
    assert b is not None and b.f == f and b.along_x == (f % 2 == 0)
    w, d = fv.FOOT[kind] if f % 2 == 0 else fv.FOOT[kind][::-1]
    assert (b.x1 - b.x0, b.y1 - b.y0) == (2 * w, 2 * d)  # the swapped (w, d)
    before = bytes(g.nav.walk), bytes(g.nav.gate)
    g._solidify(b)
    changed = sorted(k for k in range(len(before[0])) if (before[0][k], before[1][k]) != (g.nav.walk[k], g.nav.gate[k]))
    want = [] if kind in fv.NAV_FREE else sorted(g.nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1))
    assert changed == want  # I1
    if fv.BOX[kind]:
        x0, y0, x1, y1, h = b.box
        bw, bd, bh = fv.BOX[kind] if f % 2 == 0 else (fv.BOX[kind][1], fv.BOX[kind][0], fv.BOX[kind][2])
        assert (x1 - x0, y1 - y0, h) == pytest.approx((bw, bd, bh))
        assert (x0 + x1) / 2 == pytest.approx(b.cx) and (y0 + y1) / 2 == pytest.approx(b.cy)  # sits on the footprint
        assert b.x0 - 1e-9 <= x0 and x1 <= b.x1 + 1e-9 and b.y0 - 1e-9 <= y0 and y1 <= b.y1 + 1e-9
    dx, dy = fv.DOOR_DIR[f]
    ddx, ddy = b.door[0] - b.cx, b.door[1] - b.cy
    assert ddx * dx + ddy * dy > 0  # the door / ladder side follows f
    assert g.static()["buildings"][-1][9] == f


def test_shade_layer_stays_equal_to_a_full_recompute_after_one_of_each_facing():  # SH4
    g = game()
    g.res.update(wood=999, stone=999)
    s = g.shade
    s.dyn.advance([20, 21, 22])
    for _ in range(20):
        s.dyn.step()
    for f in range(4):
        x, y = spot(g, "tower", f, near=vil(g, -18.0 + 9 * f, 8.0))
        b = place(g, k="tower", x=x, y=y, f=f)
        g._solidify(b)
    for _ in range(40):
        s.dyn.step()
    for bk in list(s.dyn.cnt):
        assert list(s.dyn.get(bk)) == list(s.dyn.full(bk)), bk


@pytest.mark.parametrize("bad", [None, -1, 4, 1.0, "1", True, [0]])
def test_a_bad_facing_and_a_leftover_r_are_no_ops(bad):
    g = game()
    x, y = spot(g)
    n, res = len(g.buildings), dict(g.res)
    msg = {"t": "place", "k": "wall", "x": x, "y": y}
    if bad is not None:
        msg["f"] = bad
    g.command("h0", msg)
    g.command("h0", {"t": "place", "k": "wall", "x": x, "y": y, "r": 1})  # the old field, not aliased
    assert len(g.buildings) == n and g.res == res and not refused(g)


# ------------------------------------------------------------------------------------------- sticky, paid per click
def test_each_place_pays_in_the_same_call_and_an_unaffordable_one_pays_nothing():
    g = game()
    x, y = spot(g)
    wood = g.res["wood"]
    b = place(g, x=x, y=y)
    assert b is not None and g.res["wood"] == wood - fv.COST["wall"]["wood"]  # paid at click time
    g.res["wood"] = 3
    x2, y2 = spot(g, near=(x, y + 6))
    n = len(g.buildings)
    assert place(g, x=x2, y=y2) is None and len(g.buildings) == n and g.res["wood"] == 3
    r = refused(g)
    assert r and r[-1]["why"].startswith("Not enough") and not refused(g, "h1")
    assert all(e.get("to") == "h0" for e in g.fx if e.get("k") == "refused")  # to that player only


def test_the_25th_unbuilt_site_and_the_201st_building_are_refused_before_paying():
    g = game(humans=2)
    g.res.update(wood=9999)
    hero = unit(g, "h0")
    hero.x, hero.y = vil(g, -6.0, 10.0)
    made = 0
    for gx in _grid(g, -22, 22, 6):  # the clearing round the hero (COMMAND_R)
        for gy in _grid(g, 0, 22, 4, axis=1):
            if made == fv.MAX_SITES:
                break
            if g.can_place("torch", gx, gy, hero=hero) is None:
                g._place_t.clear()
                if place(g, k="torch", x=gx, y=gy) is not None:
                    made += 1
    assert made == fv.MAX_SITES
    x, y = spot(g, "torch", near=vil(g, -14.0, -4.0))
    hero.x, hero.y = x, y - 6
    g._place_t.clear()
    wood = g.res["wood"]
    assert place(g, k="torch", x=x, y=y) is None and g.res["wood"] == wood
    assert refused(g)[-1]["why"] == "Too many building sites"
    # the other player still may (per player); then the 200-building cap
    h1 = unit(g, "h1")
    h1.x, h1.y = hero.x, hero.y
    assert place(g, "h1", k="torch", x=x, y=y) is not None
    x, y = spot(g, near=(x + 6, y))  # found before the cap (which refuses every spot)
    px0, py0, px1, py1 = g.m["play"]
    while len(g.buildings) < fang.MAX_BUILDINGS:
        n = len(g.buildings)  # 1 m blocks in rows along the play rectangle's north edge, away from the spot
        bx, by = px0 + 4 + (n % 40) * 2, py1 - 4 - (n // 40) * 2
        g.add_building(bx, by, bx + 1, by + 1, 2)
    h1.x, h1.y = x, y - 6
    g._place_t.clear()
    wood = g.res["wood"]
    assert place(g, "h1", x=x, y=y) is None and g.res["wood"] == wood
    assert [e for e in g.fx if e.get("to") == "h1" and e.get("k") == "refused"][-1]["why"] == "Building limit reached (200)"


def test_the_5th_place_act_in_a_second_is_dropped_refused_ones_counted_too():
    g = game()
    g.res["wood"] = 0  # every click refused (nothing paid) ...
    x, y = spot(g)
    for _ in range(4):
        place(g, x=x, y=y)
    assert len(refused(g)) == 4
    g.res["wood"] = 500
    assert place(g, x=x, y=y) is None and refused(g)[-1]["c"] == "too_fast"  # ... but counted: the 5th is dropped
    assert place(g, x=x, y=y) is None and len(refused(g)) == 5  # step 7: "too fast" said once a second, not per act
    run(g, 1.05)
    assert place(g, x=x, y=y) is not None


# ------------------------------------------------------------------------------------------- cancel with refund (N4)
def test_cancel_refunds_all_before_work_and_the_unbuilt_share_after_and_others_sites_are_no_ops():
    g = game(humans=2)
    g.res.update(stone=999, wood=999)
    x, y = spot(g, "tower")
    b = place(g, k="tower", x=x, y=y)
    for v in villagers(g):
        if v.job and v.job[0] == "build":
            v.job = ("hold", v.x, v.y)  # nobody builds it yet
    res = dict(g.res)
    g.command("h1", {"t": "cancel", "b": b.bid})  # another player's site: a no-op
    assert b.bid in g.buildings and g.res == res
    g.command("h0", {"t": "cancel", "b": b.bid})
    cost = fv.COST["tower"]
    assert b.bid not in g.buildings and all(g.res[k] == res[k] + n for k, n in cost.items())  # 100% back
    b = place(g, k="tower", x=x, y=y)
    b.work = 0.37 * fv.BUILD_S["tower"]
    res = dict(g.res)
    g.command("h0", {"t": "cancel", "b": b.bid})
    assert all(g.res[k] == res[k] + math.floor(0.63 * n) for k, n in cost.items())  # floor((1 - p) x cost)
    for bad in ("1", None, 99999, True):
        g.command("h0", {"t": "cancel", "b": bad})  # no-ops
    done = [x for x in g.buildings.values() if x.done][0]
    g.command("h0", {"t": "cancel", "b": done.bid})
    assert done.bid in g.buildings


def test_a_cancelled_sites_builder_moves_on_to_another_site():
    g = game()
    x, y = spot(g)
    a = place(g, x=x, y=y)
    x2, y2 = spot(g, near=(x + 6, y))
    g._place_t.clear()
    b2 = place(g, x=x2, y=y2)
    builder = next(v for v in villagers(g) if v.job == ("build", a.bid))
    g.command("h0", {"t": "cancel", "b": a.bid})
    run(g, 0.5)
    assert builder.job[0] == "build" and builder.job[1] == b2.bid


# ------------------------------------------------------------------------------------------- ghost sites (N4, RO4)
def test_a_ghost_site_blocks_nothing_casts_nothing_takes_no_hits_then_turns_solid_at_its_first_worker_second():
    g = game()
    x, y = spot(g)
    walk = bytes(g.nav.walk)
    b = place(g, x=x, y=y)
    assert not b.solid and bytes(g.nav.walk) == walk and ("b", b.bid) not in g.shade.casters
    assert b.hp == pytest.approx(b.max * fv.SITE_HP0)
    v = unit(g, "v0")
    v.x, v.y = b.cx, b.cy + 0.2  # standing in the ghost's footprint
    v.target = ("b", b.bid)
    g._strike(v, 1.0)
    assert v.target is None and b.hp == pytest.approx(b.max * fv.SITE_HP0)  # can't be hit
    st = g.shade.dyn
    st.advance([30, 31])
    for _ in range(20):
        st.step()
    assert run(g, 40, until=lambda: b.solid)
    assert b.work >= fv.SOLID_WS and b.work < fv.SOLID_WS + 0.2
    assert all(not g.nav.walk[k] for k in g.nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1))
    assert ("b", b.bid) in g.shade.casters
    assert not (b.x0 - 0.5 <= v.x <= b.x1 + 0.5 and b.y0 - 0.5 <= v.y <= b.y1 + 0.5)  # moved off the footprint
    assert g.nav.walk[g.nav.cell_of(v.x, v.y)]
    for _ in range(40):
        st.step()
    for bk in list(st.cnt):
        assert list(st.get(bk)) == list(st.full(bk))  # incremental == full recompute


def test_site_hp_is_max_times_0_1_plus_0_9_progress():
    g = game()
    x, y = spot(g, "tower")
    g.res.update(stone=99)
    b = place(g, k="tower", x=x, y=y)
    seen = []
    run(g, 60, until=lambda: seen.append((b.progress(), b.hp)) or b.done)
    for p, hp in seen[::7]:
        assert hp == pytest.approx(b.max * (0.1 + 0.9 * p), abs=0.5)
    assert b.done and b.hp == pytest.approx(b.max, abs=0.5)


def test_30_sites_turning_solid_in_one_tick_bump_nav_version_and_rebuild_regions_once():
    g = game()
    g.res.update(wood=9999)
    hero = unit(g, "h0")
    sites = []
    for gx in _grid(g, -22, 22, 6):
        for gy in _grid(g, -20, 22, 4, axis=1):
            if len(sites) == 30:
                break
            hero.x, hero.y = gx, gy - 8
            if g.can_place("wall", gx, gy, hero=hero, owner=f"p{len(sites)}") is None:
                b = g.place_building("wall", gx, gy, pay=True, hero=hero, owner=f"p{len(sites)}")
                if b is not None:
                    sites.append(b)
    assert len(sites) == 30
    ver = g.nav.nav_version
    assert all(not b.solid for b in sites) and g.nav.nav_version == ver  # 30 places: no bump at all (ghosts)
    g._to_solid = list(sites)
    built = []
    real = g.paths.regions

    def counting(layer):
        hit = g.paths._regions.get(layer)
        if hit is None or hit[0] != g.nav.nav_version:
            built.append(layer)
        return real(layer)
    g.paths.regions = counting
    g._solidify_batch()
    assert g.nav.nav_version == ver + 1 and all(b.solid for b in sites)
    for _ in range(5):
        g.paths.regions("h")
    assert built == ["h"]


# ------------------------------------------------------------------------------------------- network (RO4)
@pytest.mark.asyncio
async def test_a_placement_burst_with_12_viewers_stays_under_0_6_mb_a_second():
    clock = Clock()
    r = make_room("of-fire-and-fang", {}, lineup(["a", "b", "c", "d", "e", "f"], ["g", "h", "i", "j", "k", BOT]),
                  clock=clock)
    socks = {}
    for pid in "abcdefghijk":
        socks[pid] = Sock()
        await r.connect(socks[pid], seat(pid))
    w = Sock()
    await r.connect(w, seat("w", "watcher"))
    assert r.phase == "playing"
    g = r.game
    g.res.update(wood=99999, stone=9999)
    for _ in range(40):  # the first statics are out
        r.tick(0.05)
        clock.t += 0.05
        if _ % 2:
            await r.broadcast()
    for s in list(socks.values()) + [w]:
        s.sent.clear()
    humans = [p for p in g.by_pid if g.units[g.by_pid[p]].side == fang.HUMANS and p not in g.bots]
    for pid in humans:
        lead(g, pid)  # 6c: each placer has a worker follower (FO2)
    px0, py0, px1, py1 = g.m["play"]
    spots = [(gx, gy) for gx in range(int(px0) + 4, int(px1) - 3, 4) for gy in range(int(py0) + 10, int(py1) - 3, 4)]
    spots = [p for p in spots if g.can_place("wall", *p) is None]  # step 5: the dense map's trees and props block some
    k = 0
    for tick in range(200):  # 10 s at 20 Hz, 24 places a second (6 a tick-second per player at the cap: 4)
        if tick % 5 == 0:
            for _ in range(6):  # 6 places every 0.25 s = 24 / s
                pid = humans[k % len(humans)]
                x, y = spots[k % len(spots)]
                hero = g.units[g.by_pid[pid]]
                hero.x, hero.y = x, y - 8
                kind = "torch" if k % 4 == 0 else "wall"  # step 5: the 60% light cap stops a torch-only burst ~85
                g.command(pid, {"t": "place", "k": kind, "f": 0, "x": x, "y": y})
                k += 1
        r.tick(0.05)
        clock.t += 0.05
        if tick % 2:
            await r.broadcast()
    total = sum(len(json.dumps(m, separators=(",", ":"))) for s in list(socks.values()) + [w] for m in s.sent)
    print(f"\nfang 6b burst: {total / 10 / 1e6:.3f} MB/s for 12 viewers, {len(g.buildings)} buildings")
    assert len(g.buildings) > 100
    assert total / 10 <= 0.6e6
    statics = [m for m in socks["a"].sent if "static" in m]
    assert len(statics) <= 21  # at most 2 a second (latest wins)

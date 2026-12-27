"""Of Fire and Fang step 7, per-player knowledge (docs/arcade/of-fire-and-fang.md Plan v1 step 7; cto K1-K5, H2, H3,
NV1-NV2, CL2-CL6, S3, FO3 in docs/tech/of-fire-and-fang.md). Short, bounded runs only."""
import json
import math

import pytest

from arcade.games import fang, fang_sunrules, perception
from arcade.games import fang_village as fv
from arcade.tests.test_fang_village import game, lead, unit, villagers

ROW = 7


def ticks(g, n):
    for _ in range(n):
        g.step(1 / g.TICK)


def ids(v):
    return set(v["u"][::ROW])


def put(u, x, y):
    u.x, u.y, u.mx, u.my = float(x), float(y), 0.0, 0.0


def night(g):
    g.t = g.static()["day_s"] + 5.0
    ticks(g, 2)
    assert g.phase == "night"


def noon(g):
    g.t = g.static()["day_s"] / 2
    ticks(g, 2)
    assert g.phase == "day"


def sunny(g, near, r=15.0, avoid=()):
    """A walkable spot in full sun near `near` (by day), nobody within 6 m and away from `avoid`."""
    for k in range(400):
        a, d = k * 2.39996, 4 + (k % 20) * r / 20
        x, y = near[0] + d * math.cos(a), near[1] + d * math.sin(a)
        if not g._free(x, y, fang.HUMANS) or g.shade_depth(x, y) > 0:
            continue
        if any(math.hypot(u.x - x, u.y - y) < 6 for u in g.units.values() if u.alive):
            continue
        if any(math.hypot(ax - x, ay - y) < 30 for ax, ay in avoid):
            continue
        return x, y
    raise AssertionError("no sunny spot")


def _corners(g, inset=4.0):
    x0, y0, x1, y1 = g.play
    return [(x0 + inset, y0 + inset), (x1 - inset, y0 + inset), (x0 + inset, y1 - inset), (x1 - inset, y1 - inset)]


def _quiet_corner(g):
    """The play corner farthest from the village: where `quiet` parks the townspeople."""
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    return max(_corners(g), key=lambda c: math.hypot(c[0] - vx, c[1] - vy))


def far(g, x, y):
    """The play corner farthest from (x, y), never the townspeople's (out of every sight and hearing on the 90 m map)."""
    q = _quiet_corner(g)
    return max((c for c in _corners(g) if c != q), key=lambda c: math.hypot(c[0] - x, c[1] - y))


def _walk_to(g, start, avoid, beyond):
    """The nearest walkable cell centre past twice REPORT_R from `start` with a clear straight walk from it, more than
    `beyond` from `avoid`: a hero spot a townsperson at `start` walks straight to."""
    nav, best = g.nav, None
    for k in range(nav.w * nav.h):
        if not nav.walk[k]:
            continue
        x, y = nav.x0 + (k % nav.w + 0.5) * nav.cell, nav.y0 + (k // nav.w + 0.5) * nav.cell
        d = math.hypot(x - start[0], y - start[1])
        if d <= 2 * perception.REPORT_R or math.hypot(x - avoid[0], y - avoid[1]) <= beyond or (best and d >= best[0]):
            continue
        if g._dda_clear(start[0], start[1], x, y) and g._free(x, y, fang.HUMANS):
            best = (d, x, y)
    assert best, "no spot to walk to"
    return best[1:]


def quiet(g):
    """Townspeople far off in one play corner (they never see, report or huddle unless a test brings one back), and the
    starter torches out: on the 90 m map the open ground the tests use is the village clearing, which they light."""
    for b in [b for b in g.buildings.values() if b.light is not None]:
        g.destroy_building(b.bid)
    qx, qy = _quiet_corner(g)
    sx = 1 if qx < g.m["village"]["x"] else -1
    sy = 1 if qy < g.m["village"]["y"] else -1
    for i, v in enumerate(villagers(g)):
        put(v, qx + sx * (i % 10) * 3, qy + sy * (i // 10) * 3)
        v.job, v.path, v.dest = None, [], None


def foe_rows(g, pid):
    me = unit(g, pid)
    return {i for i in ids(g.view(pid)) if g.units[i].side != me.side}


# ------------------------------------------------------------------------------------------------ K1: own eyes only
def test_a_player_sees_through_their_own_hero_only_never_a_teammates():
    g = game(humans=2)
    quiet(g)
    noon(g)
    x, y = _flat(g)
    h0, h1, vamp = unit(g, "h0"), unit(g, "h1"), unit(g, "v0")
    put(h0, x, y)
    put(h1, *far(g, x, y))
    put(vamp, x + 20, y)  # inside the human day sight
    ticks(g, 8)
    assert vamp.light >= fang.T_DETECT and vamp.uid in g.seen[fang.HUMANS]
    assert vamp.uid in foe_rows(g, "h0")
    assert vamp.uid not in foe_rows(g, "h1") and not g.view("h1")["k"]


def test_a_townspersons_sighting_reaches_a_player_only_as_a_report_after_its_walk():  # K4: delay = walk time
    g = game(vampires=2)  # the one in the noon sun may burn; the match goes on
    quiet(g)
    noon(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    w = villagers(g, fang.VILLAGER)[0]
    x, y = _flat(g)
    spot = (x + 10, y)  # 15 m from the townsperson: in its day sight (20 m at the 18 m camera)
    put(w, x - 5, y)
    put(hero, *_walk_to(g, (w.x, w.y), spot, fang.SIGHT[fang.HUMANS]["day"]["see"] + 5))  # out of sight of the spot
    put(vamp, *spot)
    ticks(g, 12)
    assert vamp.uid in g.tmem.get(w.uid).seen  # the townsperson saw it
    assert vamp.uid not in foe_rows(g, "h0") and not g.view("h0")["k"]  # nothing reached the player
    put(vamp, *far(g, hero.x, hero.y))  # gone: what's left is the memory
    g._take(hero, w)  # it walks to the hero (a follower)
    first_in = got = None
    for k in range(2000):
        g.fx = []
        g.step(1 / g.TICK)
        if first_in is None and math.hypot(w.x - hero.x, w.y - hero.y) <= perception.REPORT_R:
            first_in = k
        if any(e.get("k") == "report" and e.get("to") == "h0" for e in g.fx):
            got = k
            break
        assert not g.view("h0")["k"], k  # never before the walk is done
    assert got is not None and first_in is not None and 0 <= got - first_in <= perception.SLICES
    rep = next(e for e in g.fx if e.get("k") == "report")
    assert "x" not in rep and "y" not in rep and rep["kind"] == fang.VAMPIRE and rep["ago"] >= 1
    assert rep["u"] == vamp.uid  # the creature (already in the player's "k" rows): the client refreshes its line in place
    k = g.view("h0")["k"]
    assert [r[0] for r in k] == [vamp.uid] and math.hypot(k[0][2] - spot[0], k[0][3] - spot[1]) < 3


def test_a_report_reaching_a_bell_tells_every_human_player():
    g = game(humans=2)
    quiet(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    c0, c1 = [c for c in _corners(g) if c != _quiet_corner(g)][:2]  # far from the bell, apart
    put(unit(g, "h0"), *c0)
    put(unit(g, "h1"), *c1)
    w = villagers(g, fang.VILLAGER)[0]
    g.tmem[w.uid] = perception.Sightings(1e9)
    g.tmem[w.uid].saw(unit(g, "v0").uid, g.t, 50.0, 50.0, kind=fang.VAMPIRE, src="report")
    b = g.place_building("bell", vx + 4, vy + 30, done=True)
    put(w, b.cx + 2, b.cy)
    ticks(g, 8)
    assert {e["to"] for e in g.fx if e.get("k") == "report"} == {"h0", "h1"}
    assert all(unit(g, "v0").uid in [r[0] for r in g.view(p)["k"]] for p in ("h0", "h1"))


# ------------------------------------------------------------------------------------------------ the bell (K4)
def test_the_bell_gives_a_direction_only_to_heroes_in_earshot():
    g = game(humans=2)
    quiet(g)
    noon(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = _flat(g)
    b = g.place_building("bell", x - 10, y, done=True)
    hear = fv.BELL_HEAR - 5  # in earshot, far past the human day sight from the vampire
    put(unit(g, "h0"), b.cx - hear, b.cy)
    put(unit(g, "h1"), *far(g, b.cx, b.cy))  # past BELL_HEAR
    assert math.hypot(unit(g, "h1").x - b.cx, unit(g, "h1").y - b.cy) > fv.BELL_HEAR
    w = villagers(g, fang.VILLAGER)[0]
    put(w, b.cx + 1, b.cy + 1)
    vamp = unit(g, "v0")
    put(vamp, x + 10, y)
    bells = []
    for _ in range(20):
        g.fx = []
        g.step(1 / g.TICK)
        bells += [e for e in g.fx if e.get("k") == "bell"]
    assert bells and {e["to"] for e in bells} == {"h0"}
    e = bells[0]
    assert set(e) == {"k", "to", "b", "d"}  # no x / y, no picture
    assert e["d"] == perception.sector(vamp.x - b.cx, vamp.y - b.cy)
    assert g.knowledge("h0").bell[1] == e["d"] and g.knowledge("h1").bell is None
    assert hear + 20 > fang.SIGHT[fang.HUMANS]["day"]["see"]
    assert vamp.uid not in foe_rows(g, "h0")  # heard, not seen


def test_sectors_point_the_huds_way():
    assert [perception.sector(dx, dy) for dx, dy in ((0, 1), (1, 1), (1, 0), (0, -1), (-1, 0), (-1, 1))] == [0, 1, 2, 4, 6, 7]


# ------------------------------------------------------------------------------------------------ H2 line of sight
_FLAT = {}
# The open line `_flat` finds runs from x - BACK to x + AHEAD: the farthest offsets the tests below use (the tower 11 m
# back, a vampire 30 m out: past a 10 m torch pool 15 m out and up to the human day sight). On the 90 m map only the
# village clearing holds a line this long.
BACK, AHEAD = 11.0, 30.0


def _flat(g):
    """An open spot with a clear, gentle line along x from x - BACK to x + AHEAD: no canopy, no building, walkable,
    ground within 0.6 m, all in sun at noon (LOS and sight-range cases measure distances along it)."""
    key = g.map_id
    if key not in _FLAT:
        g = game()  # the map as a match starts (the starter torches standing), whatever the test did to its own game
        hg, tops, forest = g._los_model()
        nav = g.nav
        vx, vy = g.m["village"]["x"], g.m["village"]["y"]
        sun = fang.fang_sun.sun_at(fang.fang_maps.DAY_S * fang.fang_maps.time_factor(g.speed) / 2, g.speed)
        back, ahead = math.ceil(BACK / nav.cell), math.ceil(AHEAD / nav.cell)
        best = None
        for j in range(nav.h):
            y = nav.y0 + (j + 0.5) * nav.cell
            for i in range(back, nav.w - ahead):
                x = nav.x0 + (i + 0.5) * nav.cell
                ks = [j * nav.w + i + d for d in range(-back, ahead + 1)]
                if any(k in forest or k in tops or not nav.walk[k] for k in ks):
                    continue
                hs = [hg[k] for k in ks]
                if max(hs) - min(hs) > 0.6:
                    continue
                if any(g.shade.depth(x + k, y, sun, 1) for k in range(-back * 2, ahead * 2 + 1, 2)):
                    continue  # all in sun at noon
                d = math.hypot(x - vx, y - vy)  # the farthest from the village centre: clear of its buildings
                if best is None or d > best[0]:
                    best = (d, x, y)
        assert best, "no open line on the map"
        _FLAT[key] = best[1:]
    return _FLAT[key]


def test_los_a_wall_blocks_ground_to_ground_and_a_tower_sees_over_it():
    g = game()
    x, y = _flat(g)
    z = g._hgrid_at(x, y)
    assert g.los(x, y, z + 1.7, x + 20, y, z + 0.9)
    g.add_building(x + 9, y - 3, x + 9.6, y + 3, 2.8)  # a wall across the line
    assert not g.los(x, y, z + 1.7, x + 20, y, z + 0.9)
    assert g.los(x, y, z + 8.2 + 1.6, x + 20, y, z + 0.9, skip_a=2.3)  # a tower platform at x sees over


def test_los_a_hill_blocks_and_canopy_past_its_depth_blocks():
    g = game()
    x, y = _flat(g)
    z = g._hgrid_at(x, y)
    hg = g._los_model()[0]
    nav = g.nav
    for j in range(nav.h):  # a 4 m ridge across the line, 10 m out
        hg[j * nav.w + int((x + 10 - nav.x0) // nav.cell)] = z + 4.0
    assert not g.los(x, y, z + 1.7, x + 20, y, z + 0.9)
    # the 90 m map's wood is many small crowns (r 4.5 m), so its depth is a run of forest cells, not one crown
    g2 = game()
    hg2, _, forest = g2._los_model()
    nav = g2.nav
    best = []  # the longest straight run of forest cells along a row
    for j in range(nav.h):
        run = []
        for i in range(nav.w):
            k = j * nav.w + i
            run = run + [k] if k in forest else []
            best = run if len(run) > len(best) else best
    deep = perception.FOREST_SEE + 2 * nav.cell
    assert best and (len(best) - 1) * nav.cell > deep, "no wood deeper than the forest sight"
    j = best[0] // nav.w
    y2 = nav.y0 + (j + 0.5) * nav.cell
    xa = nav.x0 + (best[0] % nav.w + 0.5) * nav.cell
    zc = max(hg2[k] for k in best) + 30  # high above the ground and every crown: only the canopy rule can block
    assert not g2.los(xa, y2, zc, xa + deep, y2, zc)  # through the wood, past its depth
    assert g2.los(xa, y2, zc, xa + perception.FOREST_SEE - 2 * nav.cell, y2, zc)  # within its depth: seen through


def test_fm5_props_trunks_and_kit_rocks_block_sight_as_the_scenery_table_says():
    """FM5 (step 5): a ray through a sight-blocking prop (fang_scenery.blocks_sight), a tree trunk or a kit rock is cut
    below its top; a prop the table lets sight pass (a fence, a low bush) never cuts it; a ray over the top passes."""
    from arcade.games import fang_scenery as fs
    g = game()
    g._los_model()
    blockers = g._blockers
    kinds = {}
    for v in blockers.values():
        for b in v:
            kinds.setdefault(b[0], b)
    # a trunk
    tr = next(b for v in blockers.values() for b in v if b[0] == "c" and b[3] < 0.6 and b[4] > 4)
    _, x, y, r, top = tr
    z = g._hgrid_at(x, y)
    assert not g.los(x - 6, y, z + 1.7, x + 6, y, z + 0.9), "a trunk lets sight through"
    # every scenery row the table marks blocks sight is a blocker; no other row is
    rows = [p for p in g.m["scenery"] if fs.blocks_sight(p)]
    assert rows, "the map has no sight-blocking prop"
    want = {(round(p[1], 2), round(p[2], 2)) for p in rows}
    got = {(round(b[1], 2), round(b[2], 2)) for v in blockers.values() for b in v if b[0] == "c" and
           any(abs(b[1] - p[1]) < 1e-6 and abs(b[2] - p[2]) < 1e-6 for p in rows)}
    got |= {(round(b[1][1], 2), round(b[1][2], 2)) for v in blockers.values() for b in v if b[0] == "p"}
    assert want <= got
    p = rows[0]
    h = fs.height(p)
    gz = g._hgrid_at(p[1], p[2])
    g.los_cache.clear()
    blocked = g.los(p[1] - 6, p[2], gz + min(0.9, h - 0.2), p[1] + 6, p[2], gz + min(0.9, h - 0.2), skip_a=0.0, skip_b=0.0)
    assert not blocked, f"{p[0]} lets sight through"
    # a prop the table lets sight pass is no blocker
    for q in g.m["scenery"]:
        if not fs.blocks_sight(q):
            assert all(not (b[0] == "p" and b[1] is q) for v in blockers.values() for b in v)
    # a kit rock
    assert "e" in kinds, "no kit rock blocker"


def test_fm5_a_blocker_on_open_ground_cuts_a_ray_only_below_its_top():
    g = game()
    x, y = _flat(g)
    z = g._hgrid_at(x, y)
    g._los_model()
    assert g.los(x, y, z + 1.7, x + 20, y, z + 0.9)
    k = g.nav.cell_of(x + 10, y)
    g._blockers = dict(g._blockers)
    g._blockers[k] = (("c", x + 10, y, 0.75, 1.3),)  # a round bush, 1.3 m (over the table's 1.2 m)
    g.los_cache.clear()
    assert not g.los(x, y, z + 1.0, x + 20, y, z + 1.0)
    assert g.los(x, y, z + 1.7, x + 20, y, z + 1.7)  # over its top
    assert g.los(x, y + 1.0, z + 1.0, x + 20, y + 1.0, z + 1.0)  # beside it


def test_a_wall_hides_a_lit_vampire_from_the_hero_and_a_manned_tower_sees_it():
    g = game()
    quiet(g)
    noon(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    put(vamp, x + 14, y)
    ticks(g, 8)
    assert vamp.uid in foe_rows(g, "h0")
    g.add_building(x + 6, y - 6, x + 6.6, y + 6, 2.8)
    ticks(g, 8)
    assert vamp.uid in g.seen[fang.HUMANS] and vamp.uid not in foe_rows(g, "h0")  # in range and lit, behind a wall
    tb = g.add_building(x - 1.5, y - 7.5, x + 1.5, y - 4.5, 8.2, kind="tower")
    s = villagers(g, fang.SOLDIER)[0]
    put(s, x, y - 6)
    g.buildings[tb].post, s.post = s.uid, tb
    ticks(g, 8)
    assert vamp.uid in g.tower_live and vamp.uid in foe_rows(g, "h0")
    g.buildings[tb].post = None  # unmanned: nothing
    ticks(g, 8)
    assert vamp.uid not in foe_rows(g, "h0")


def test_a_manned_tower_adds_15_m():
    g = game()
    quiet(g)
    noon(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    fx, fy = _flat(g)
    put(hero, *far(g, fx, fy))
    reach = fang.SIGHT[fang.HUMANS]["day"]["see"] + perception.TOWER_ADD
    x, y = fx + AHEAD - (reach + 1), fy  # the far end of the open line is 1 m past the tower's reach
    tb = g.add_building(x - 1.5, y - 1.5, x + 1.5, y + 1.5, 8.2, kind="tower")
    s = villagers(g, fang.SOLDIER)[0]
    put(s, x, y)
    g.buildings[tb].post, s.post = s.uid, tb
    for d, want in ((reach - 1, True), (reach + 1, False)):
        put(vamp, x + d, y)
        g._sight()
        vamp.light, vamp.lit = 1.0, False
        g._update_towers()
        assert (vamp.uid in g.tower_live) is want, d


# ------------------------------------------------------------------------------------------------ H3 / NV1 / NV2
def test_at_night_a_vampire_at_a_lights_edge_is_seen_only_inside_it():  # H3
    g = game()
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    g.add_light(x + 15, y, fang.TORCH_R)
    assert 15 + fang.TORCH_R + 0.5 < fang.SIGHT[fang.HUMANS]["night"]["lit"]  # the pool's edge decides, not the range
    for d, want in ((fang.TORCH_R - 0.5, True), (fang.TORCH_R + 0.5, False)):
        put(vamp, x + 15 + d, y)
        ticks(g, 8)
        assert (vamp.uid in foe_rows(g, "h0")) is want, d


def _lit_ray(g):
    """NV2 needs a 66 m clear night line (a vampire LIT + 1 m behind a hero who then walks 15 m on), longer than the
    90 m map's open clearing: a walkable start and a direction (16 headings) along which every vampire eye -> hero
    pair the test uses is in the play rectangle with a clear LOS (thin canopy, up to FOREST_SEE, is see-through)."""
    nav, (x0, y0, x1, y1) = g.nav, g.play
    lit = fang.SIGHT[fang.VAMPIRES]["night"]["lit"]
    pairs = [(-lit - 1, 0)] + [(o - lit, o) for o in (0, 1, 2, 3, 4, 15)]
    for k in range(nav.w * nav.h):
        if not nav.walk[k]:
            continue
        px, py = nav.x0 + (k % nav.w + 0.5) * nav.cell, nav.y0 + (k // nav.w + 0.5) * nav.cell
        for a in range(16):
            dx, dy = math.cos(a * math.pi / 8), math.sin(a * math.pi / 8)
            pts = [(px + vo * dx, py + vo * dy, px + ho * dx, py + ho * dy) for vo, ho in pairs]
            if all(x0 <= p <= x1 and y0 <= q <= y1 for vx, vy, hx, hy in pts for p, q in ((vx, hx), (vy, hy))) and all(
                    g.los(vx, vy, g._hgrid_at(vx, vy) + perception.EYE[1], hx, hy,
                          g._hgrid_at(hx, hy) + perception.EYE[0] / 2) for vx, vy, hx, hy in pts):
                return px, py, dx, dy
    raise AssertionError("no clear night line")


def test_a_human_in_light_is_seen_by_a_vampire_at_50_m_not_51_and_a_carried_torch_counts():  # NV2
    g = game()
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    lit = fang.SIGHT[fang.VAMPIRES]["night"]["lit"]  # 50 m: light is seen from afar (FV1)
    x, y, dx, dy = _lit_ray(g)

    def along(o):
        return x + o * dx, y + o * dy
    put(hero, x, y)
    g.add_light(x, y, fang.TORCH_R)
    torch = g.lights[-1]
    for d, want in ((lit, True), (lit + 1, False)):
        put(vamp, *along(-d))
        ticks(g, 8)
        assert (hero.uid in foe_rows(g, "v0")) is want, d
    for k in range(5):  # carried: the pool walks with the hero
        put(hero, *along(k))
        torch[0], torch[1] = hero.x, hero.y
        put(vamp, *along(k - lit))
        ticks(g, 4)
    ticks(g, 4)
    assert hero.uid in foe_rows(g, "v0")
    torch[0], torch[1] = x, y  # dropped: the hero walks on into the dark, LIT m from the vampire
    put(hero, *along(15))
    put(vamp, *along(15 - lit))
    ticks(g, 8)
    assert hero.uid not in foe_rows(g, "v0")


def test_at_night_a_human_never_holds_a_vampire_outside_light_plus_8_m():  # NV2
    g = game()
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    for d in (3.0, 7.9, 12.0, 30.0):
        put(vamp, x + d, y)
        ticks(g, 8)
        assert vamp.uid not in foe_rows(g, "h0"), d  # dark: never, even at 3 m (no touch)


def test_shade_and_darkness_never_hide_a_human_from_a_vampire():
    g = game()
    quiet(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    d = fang.SIGHT[fang.VAMPIRES]["night"]["see"] - 5  # in the vampire's night sight, far past a human's
    put(vamp, x + d, y)
    night(g)
    put(hero, x, y)
    put(vamp, x + d, y)
    ticks(g, 8)
    assert hero.light < fang.T_DETECT and hero.uid in foe_rows(g, "v0")


# ------------------------------------------------------------------------------------------------ CL2 / CL3
def _dark_pair(humans=2, with_vampire=True):
    g = game(humans=humans)
    quiet(g)
    night(g)
    x, y = _flat(g)
    put(unit(g, "h0"), x, y)
    if humans > 1:
        put(unit(g, "h1"), x + 2.6, y)
    vamp = unit(g, "v0")
    put(vamp, *((x - 1.0, y) if with_vampire else far(g, x, y)))
    return g, vamp


def test_a_touch_reveals_the_vampire_to_that_hero_only_and_the_teammate_beside_gets_nothing():  # CL2
    g, vamp = _dark_pair()
    ref, _ = _dark_pair(with_vampire=False)
    for _ in range(12):
        put(vamp, unit(g, "h0").x - 1.0, unit(g, "h0").y)
        g.step(1 / g.TICK)
        ref.step(1 / ref.TICK)
    assert vamp.light < fang.T_DETECT
    assert vamp.uid in foe_rows(g, "h0")
    v1, r1 = g.view("h1"), ref.view("h1")
    assert vamp.uid not in ids(v1) and v1["k"] == r1["k"] == []
    assert len(json.dumps(v1["u"])) == len(json.dumps(r1["u"]))


def test_an_attack_reveals_to_the_attacked_hero_only_and_ends_after_the_hold():  # CL2
    g, vamp = _dark_pair()
    put(vamp, unit(g, "h0").x - 6, unit(g, "h0").y)  # out of touch range
    ticks(g, 4)
    g.on_vampire_hit(vamp, unit(g, "h0"))
    ticks(g, 6)
    assert vamp.uid in foe_rows(g, "h0") and vamp.uid not in foe_rows(g, "h1")
    ticks(g, int((fang_sunrules.HIT_REVEAL_S + 0.5) * g.TICK))
    assert vamp.uid not in foe_rows(g, "h0")
    assert [r[0] for r in g.view("h0")["k"]] == [vamp.uid]  # last seen where the reveal ended


def test_a_concealed_vampires_marker_stays_where_it_was_last_detected():  # CL3
    g = game()
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    g.add_light(x + 15, y, 10.0)
    put(vamp, x + 15, y)
    ticks(g, 8)
    assert vamp.uid in foe_rows(g, "h0")
    put(vamp, x + 28, y)  # out of the pool: dark
    ticks(g, 8)
    k0 = g.view("h0")["k"]
    assert [r[0] for r in k0] == [vamp.uid] and abs(k0[0][2] - (x + 15)) < 1
    for d in range(10):  # it moves about in the dark, even close by
        put(vamp, x + 28 - 2 * d, y + 12)
        ticks(g, 4)
        assert vamp.uid not in foe_rows(g, "h0")
        assert g.view("h0")["k"][0][2:4] == k0[0][2:4]


def test_a_view_has_the_same_shape_with_a_concealed_vampire_near_or_none():  # CL3 timing
    g, vamp = _dark_pair(humans=1)
    put(vamp, unit(g, "h0").x - 5, unit(g, "h0").y)
    ref, _ = _dark_pair(humans=1, with_vampire=False)
    ticks(g, 8)
    ticks(ref, 8)
    a, b = g.view("h0"), ref.view("h0")
    for k in ("u", "k"):
        assert a[k] == b[k]
    assert sorted(a) == sorted(b)


# ------------------------------------------------------------------------------------------------ S3
@pytest.mark.parametrize("act", ["attack", "feed"])
def test_an_unknown_id_gets_the_same_reply_as_a_missing_id(act):  # S3
    def run(tg):
        g = game()
        quiet(g)
        w = villagers(g, fang.VILLAGER)[0]
        vamp = unit(g, "v0")
        put(vamp, *far(g, w.x, w.y))  # w exists but is out of the vampire's sight
        ticks(g, 8)
        assert w.uid not in foe_rows(g, "v0")
        tgt = w.uid if tg == "unknown" else 99999
        g.fx = []
        r = g.command("v0", {"t": act, "tg": tgt})
        return r, g.fx, vamp.target, vamp.act, g.view("v0")["me"]
    assert run("unknown") == run("missing")


# ------------------------------------------------------------------------------------------------ CL6 missing notice
def _away(g):
    """Out of every human's sight: the play corner farthest from the storehouse."""
    return far(g, *g._store())


def _lost_one(g, follower=False):
    hero = unit(g, "h0")
    w = villagers(g, fang.VILLAGER)[0]
    if follower:
        g._take(hero, w)
    put(w, *_away(g))
    w.job, w.path, w.dest = (w.job if follower else None), [], None
    return w


def _hold(g, w, seconds):
    for _ in range(int(seconds * g.TICK)):
        if w.alive:
            put(w, *_away(g))
        g.step(1 / g.TICK)


def test_a_notice_fires_after_the_delay_not_before_once_with_a_name_and_where_the_village_last_saw_them():  # CL6
    g = game(settings={"speed": "fast"})
    night(g)
    hero = unit(g, "h0")
    sx, sy = g._store()
    put(hero, sx + 2, sy)
    w = _lost_one(g)
    put(w, sx + 3, sy + 3)  # checks in at the storehouse ...
    ticks(g, 8)
    put(w, *_away(g))  # ... then walks off, out of every human's sight, and is killed there
    t0 = g.vseen[w.uid]
    g.kill(w.uid, by=unit(g, "v0").uid)
    delay = perception.NOTICE_S * g._f()
    _hold(g, w, delay - (g.t - t0) - 0.5)
    assert w.uid not in g.missing
    notes = []
    for _ in range(int(2 * g.TICK)):
        g.fx = []
        g.step(1 / g.TICK)
        notes += [e for e in g.fx if e.get("k") == "missing"]
    assert w.uid in g.missing and len(notes) == 1  # the hero at the storehouse reads the board
    assert notes[0] == {"k": "missing", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(sx + 3, sy + 3)}
    assert notes[0]["at"] == "in the village" != g.place_name(*_away(g))  # never where it really is (K2)
    assert "x" not in notes[0] and "y" not in notes[0]
    _hold(g, w, 3)
    assert [k for k in g.board if k[1] == w.uid] == [("missing", w.uid)]


def test_a_witnessed_death_is_no_notice():
    g = game(settings={"speed": "fast"})
    night(g)
    w = villagers(g, fang.VILLAGER)[0]
    hero = unit(g, "h0")
    put(hero, w.x + 2, w.y)
    g.kill(w.uid, by=unit(g, "v0").uid)
    assert w.uid in g.dead_known
    ticks(g, int((perception.NOTICE_S * g._f() + 2) * g.TICK))
    assert w.uid not in g.missing


def test_a_returning_townsperson_cancels_the_notice():  # CL6
    g = game(settings={"speed": "fast"})
    night(g)
    sx, sy = g._store()
    put(unit(g, "h0"), sx + 2, sy)
    w = _lost_one(g)
    _hold(g, w, perception.NOTICE_S * g._f() + 1)
    assert w.uid in g.missing
    g.fx = []
    put(w, sx + 1, sy + 1)
    msgs = []
    for _ in range(12):
        g.fx = []
        g.step(1 / g.TICK)
        msgs += [e for e in g.fx if e.get("k") in ("missing", "back")]
    assert w.uid not in g.missing and [e["k"] for e in msgs] == ["back"]
    assert msgs[0] == {"k": "back", "to": "h0", "n": g.name_of(w.uid)}


def test_a_notice_reaches_a_far_hero_only_by_a_walk_or_a_bell():  # CL6 + K4
    g = game(humans=2, settings={"speed": "fast"})
    night(g)
    sx, sy = g._store()
    far = unit(g, "h1")
    put(unit(g, "h0"), sx + 2, sy)
    put(far, *next(c for c in _corners(g) if c not in (_quiet_corner(g), _away(g))))  # nowhere near the lost one
    w = _lost_one(g)
    g.kill(w.uid)
    _hold(g, w, perception.NOTICE_S * g._f() + 2)
    assert ("missing", w.uid) in g.knowledge("h0").news
    assert ("missing", w.uid) not in g.knowledge("h1").news  # nobody walked there
    c = next(v for v in villagers(g, fang.VILLAGER) if math.hypot(v.x - sx, v.y - sy) <= perception.STORE_R
             or not put(v, sx + 1, sy - 1))
    ticks(g, 8)
    assert ("missing", w.uid) in g.news_carry.get(c.uid, {})  # it picked the news up at the storehouse
    put(c, far.x + 3, far.y)
    ticks(g, 8)
    assert ("missing", w.uid) in g.knowledge("h1").news


def test_a_fallen_followers_count_and_upgrade_refund_wait_for_the_notice():  # FO3
    g = game(settings={"speed": "fast"})
    hero = unit(g, "h0")
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    put(hero, vx, vy)
    bid = g.add_building(vx + 5, vy + 8, vx + 9, vy + 8.6, 2.8)
    w = lead(g, "h0", 1)[0]
    q = g.quarry_node()  # audit 10: the quarry worker stops, so only the refund moves the stone count
    for u in g.units.values():
        if u.job == ("gather", q["i"]):
            u.job, u.carry = None, None
    g.res["stone"] = 100
    g.command("h0", {"t": "upgrade", "b": bid})
    assert g._upgrading.get(bid) == w.uid
    paid = g.res["stone"]
    put(w, *_away(g))
    ticks(g, 4)
    g.kill(w.uid)
    assert w.uid not in g.dead_known
    ticks(g, 20)
    assert g.view("h0")["me"]["fol"] == 1 and g.res["stone"] == paid  # still counted, no refund
    for _ in range(int((perception.NOTICE_DAY_S * g._f() + 2) * g.TICK)):
        g.step(1 / g.TICK)
        if ("missing", w.uid) in g.knowledge("h0").news:
            break
    assert ("missing", w.uid) in g.knowledge("h0").news  # its hero noticed (the job giver)
    ticks(g, 4)
    assert g.view("h0")["me"]["fol"] == 0 and g.res["stone"] == paid + fv.UPGRADE["wall"][0]


# ------------------------------------------------------------------------- UD0: a hidden body is still missed (CL6)
def _due(g, w, left):
    """The village last saw w at the storehouse; its notice is due in `left` seconds."""
    g.name_of(w.uid)
    g.vseen[w.uid], g.vseen_at[w.uid] = g.t - perception.NOTICE_S * g._f() + left, g._store()


def _told(g, seconds, pid="h0"):
    """What the player hears about the dead in this time."""
    out = []
    for _ in range(int(seconds * g.TICK)):
        g.fx = []
        g.step(1 / g.TICK)
        out += [e for e in g.fx if e.get("k") in ("missing", "taken", "back") and e.get("to") == pid]
    return out


def _killed_unseen(humans=1, at_store=True, left=3.0, follower=False):
    g = game(humans=humans, settings={"speed": "fast"})
    night(g)
    sx, sy = g._store()
    if at_store:
        put(unit(g, "h0"), sx + 2, sy)
    w = _lost_one(g, follower)
    _due(g, w, left)
    g.kill(w.uid, by=unit(g, "v0").uid)
    assert w.uid not in g.dead_known
    return g, w


@pytest.mark.parametrize("cover", ["never", "at once", "late", "after"])
def test_a_hidden_body_gives_the_same_one_notice_as_a_body_left_lying(cover):
    g, w = _killed_unseen()
    if cover == "at once":
        g._remove_body(w)
    got = _told(g, 2.5)
    assert got == [] and w.uid not in g.missing  # not before its time
    if cover == "late":
        g._remove_body(w)
    got = _told(g, 1.5)
    want = {"k": "missing", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(*g._store())}
    assert got == [want]  # a name and where the village last saw it: nothing of a body
    if cover == "after":
        g._remove_body(w)
    assert _told(g, perception.NOTICE_S * g._f() + 2) == []  # never two
    assert not g.fell and [k for k in g.board if k[1] == w.uid] == [("missing", w.uid)]
    assert (w.uid in g.units) == (cover == "never")


def test_a_vampire_covering_the_body_does_not_stop_the_notice():
    from arcade.games import fang_vampire as fvp
    g, w = _killed_unseen(left=fvp.HIDE_COVER_S + 4)
    v = unit(g, "v0")
    put(v, w.x + 1, w.y)
    v.act = ("cover", w.uid, g.t + 0.5)
    got = _told(g, 1)
    assert w.uid not in g.units and w.uid in g.fell and got == []
    assert [e["k"] for e in _told(g, fvp.HIDE_COVER_S + 5)] == ["missing"]


def test_a_body_cleared_by_the_cap_is_missed_too_and_an_animals_is_not():
    g, w = _killed_unseen()
    deer = g.spawn(fang.STAG, fang.WILD, *_away(g))
    g.kill(deer.uid)
    g.MAX_EVIDENCE = 0
    other = g.spawn(fang.STAG, fang.WILD, *_away(g))
    g.kill(other.uid)
    g._trim_bodies()
    assert not g.bodies and set(g.fell) == {w.uid}
    assert [e["n"] for e in _told(g, 4)] == [g.name_of(w.uid)]


def test_a_known_death_gives_no_notice_when_its_body_is_hidden():
    g = game(settings={"speed": "fast"})
    night(g)
    w = villagers(g, fang.VILLAGER)[0]
    put(unit(g, "h0"), w.x + 2, w.y)
    g.kill(w.uid, by=unit(g, "v0").uid)
    assert w.uid in g.dead_known
    g._remove_body(w)
    _due(g, w, 0.5)
    assert not g.fell and [e["k"] for e in _told(g, 3)] == [] and w.uid not in g.missing


def test_who_heard_the_scream_hears_no_notice_of_the_hidden_one():
    g, w = _killed_unseen(humans=2)
    g._taken(w, ["h1"])  # h1 was in earshot
    put(unit(g, "h1"), *g._store())
    g._remove_body(w)
    got = {"h0": [], "h1": []}
    for _ in range(4 * g.TICK):
        g.fx = []
        g.step(1 / g.TICK)
        for e in g.fx:
            if e.get("k") == "missing":
                got[e["to"]].append(e["n"])
    assert got == {"h0": [g.name_of(w.uid)], "h1": []}


def test_a_hidden_followers_count_is_right_once_its_hero_is_told():  # FO3
    g, w = _killed_unseen(at_store=False, follower=True)
    g._remove_body(w)
    assert g.view("h0")["me"]["fol"] == 1
    _told(g, 2)
    assert g.view("h0")["me"]["fol"] == 1  # not known yet
    assert [e["k"] for e in _told(g, 2)] == ["missing"]  # its job giver notices it
    assert g.view("h0")["me"]["fol"] == 0


def test_a_hidden_bodys_notice_tells_a_vampire_and_a_watcher_nothing():
    from arcade.tests.fang_leaks import assert_vampire_blind

    def setup(kept):
        def go(g):
            night(g)
            put(unit(g, "h0"), *g._store())
            w = _lost_one(g)
            _due(g, w, 0.5)
            g.kill(w.uid)
            g._remove_body(w)
            if not kept:
                g.fell.clear()  # as if nobody would ever miss it
        return go
    a, b = assert_vampire_blind(setup(True), setup(False), ticks=60)
    assert a.missing and not b.missing


# ------------------------------------------------------------------------------------------------ K5 cost
def test_eyes_update_at_5_hz_and_los_answers_are_cached():
    g = game(humans=4)
    calls = []
    real = g._update_player
    g._update_player = lambda pid: (calls.append(pid), real(pid))
    ticks(g, 40)
    assert all(calls.count(p) == 10 for p in g.by_pid)  # 40 ticks = 2 s = 10 updates each
    x, y = _flat(g)
    a = type("U", (), {"x": x, "y": y, "kind": fang.HERO})()
    b = type("U", (), {"x": x + 15, "y": y, "kind": fang.VAMPIRE})()
    g.rays = 0
    g.unit_los(a, b)
    g.unit_los(a, b)
    assert g.rays == 1 and g.los_hits >= 1


def test_townsfolk_names_are_unique_in_a_match_past_the_list():  # game-designer N12: 6v6 has 48 villagers
    first = [perception.nth_name(i) for i in range(60)]
    assert len(set(first)) == 60 and first[:len(perception.NAMES)] == list(perception.NAMES) and first[30] == "Ada 2"
    g = game()
    before = dict(g.tnames)  # the village's own, named as it first counts them
    for i in range(60 - len(before)):
        g.name_of(1000 + i)
    assert len(g.tnames) == 60 and sorted(g.tnames.values()) == sorted(first)  # every one different
    assert all(g.name_of(u) == n for u, n in before.items())  # stable once given


def test_a_report_names_the_townsperson_and_a_place_never_coordinates():  # game-designer N12
    g = game(humans=2)
    quiet(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    c0, c1 = [c for c in _corners(g) if c != _quiet_corner(g)][:2]  # far from the bell, apart
    put(unit(g, "h0"), *c0)
    put(unit(g, "h1"), *c1)
    w = villagers(g, fang.VILLAGER)[0]
    g.tmem[w.uid] = perception.Sightings(1e9)
    g.tmem[w.uid].saw(unit(g, "v0").uid, g.t, vx + 120.0, vy, kind=fang.VAMPIRE, src="report")
    b = g.place_building("bell", vx + 4, vy + 30, done=True)
    put(w, b.cx + 2, b.cy)
    ticks(g, 8)
    reps = [e for e in g.fx if e.get("k") == "report"]
    assert reps and all(e["n"] == g.name_of(w.uid) and e["at"] == "east of the village" for e in reps)
    assert all(set(e) == {"k", "to", "n", "kind", "ago", "at", "u"} for e in reps)  # a name, a place word, no x / y
    assert all(e["u"] == unit(g, "v0").uid for e in reps)  # the creature's id (already in "k"): the line refreshes in place


def test_the_wing_stage_is_seen_only_when_the_vampire_is_seen():  # N15 W4: the S3 look rides in the row's kind code
    from arcade.games import fang_vampire as fvp
    g = game()
    g.wings = True
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    vamp.level = 7
    x, y = _flat(g)
    put(hero, x, y)
    g.add_light(x + 15, y, 10.0)
    put(vamp, x + 15, y)
    ticks(g, 8)
    rows = g.view("h0")["u"]
    codes = {rows[i]: rows[i + 1] for i in range(0, len(rows), ROW)}
    assert codes[vamp.uid] == fvp.VAMPIRE_S3_CODE  # seen: the winged look
    put(vamp, x + 28, y)  # out of the pool: dark, concealed
    ticks(g, 8)
    view = g.view("h0")
    assert vamp.uid not in ids(view) and fvp.VAMPIRE_S3_CODE not in view["u"][1::ROW]
    assert [r[1] for r in view["k"]] == [fang.VAMPIRE]  # the marker keeps the kind, never the stage
    g.wings = False  # a real match: never the S3 code
    put(vamp, x + 15, y)
    ticks(g, 8)
    rows = g.view("h0")["u"]
    assert {rows[i]: rows[i + 1] for i in range(0, len(rows), ROW)}[vamp.uid] == fang.VAMPIRE


# ------------------------------------------------------------------- audit 2026-12-20 #1: night deaths are told
def _taken(g, n=1):
    out = []
    for _ in range(n):
        out += [e for e in g.fx if e.get("k") == "taken"]
        g.fx = []
        g.step(1 / g.TICK)
    return out + [e for e in g.fx if e.get("k") == "taken"]


def test_a_seen_death_tells_every_human_player_its_name_and_place():
    g = game(humans=2, settings={"speed": "fast"})
    night(g)
    w = villagers(g, fang.VILLAGER)[0]
    other = villagers(g, fang.VILLAGER)[1]
    put(other, w.x + 2, w.y)  # a townsperson sees it fall: the village knows (dead_known)
    put(unit(g, "h1"), *far(g, w.x, w.y))
    g.fx = []
    g.kill(w.uid, by=unit(g, "v0").uid)
    got = [e for e in g.fx if e.get("k") == "taken"]
    assert sorted(e["to"] for e in got) == ["h0", "h1"]
    assert got[0] == {"k": "taken", "to": got[0]["to"], "n": g.name_of(w.uid), "at": g.place_name(w.x, w.y)}
    assert "x" not in got[0] and "y" not in got[0]  # a place word only (K2)
    g.fx = []
    assert _taken(g, 4) == []  # once


def test_an_unseen_death_is_heard_only_by_a_hero_in_earshot_and_never_also_told_missing():
    g = game(humans=2, settings={"speed": "fast"})
    night(g)
    quiet(g)
    hero, deaf = unit(g, "h0"), unit(g, "h1")
    w = villagers(g, fang.VILLAGER)[0]
    x, y = _away(g)
    put(w, x, y)
    put(hero, *next(p for p in ((x + dx, y + dy) for dx in range(-26, 27, 2) for dy in range(-26, 27, 2))
                    if 2 * perception.REPORT_R < math.hypot(p[0] - x, p[1] - y) <= perception.SCREAM_R - 2
                    and g._free(*p, fang.HUMANS)))
    assert perception.REPORT_R < math.hypot(hero.x - x, hero.y - y) <= perception.SCREAM_R
    put(deaf, *far(g, x, y))
    g.fx = []
    g.kill(w.uid, by=unit(g, "v0").uid)
    assert w.uid not in g.dead_known
    got = [e for e in g.fx if e.get("k") == "taken"]
    assert [e["to"] for e in got] == ["h0"] and got[0]["at"] == g.place_name(x, y)
    assert g.death_known_to("h0", w.uid) and not g.death_known_to("h1", w.uid)
    # the notice still forms; h0, who heard the scream, gets no "missing" line for it
    msgs = []
    for _ in range(int((perception.NOTICE_S * g._f() + 2) * g.TICK)):
        if w.uid in g.units:
            put(w, x, y)
        g.fx = []
        g.step(1 / g.TICK)
        msgs += [e for e in g.fx if e.get("k") == "missing" and e.get("to") == "h0"]
    assert msgs == []


def test_a_body_found_later_tells_the_players_who_had_not_heard():
    g = game(settings={"speed": "fast"})
    night(g)
    quiet(g)
    w = villagers(g, fang.VILLAGER)[0]
    x, y = _away(g)
    put(w, x, y)
    put(unit(g, "h0"), *far(g, x, y))
    g.fx = []
    g.kill(w.uid, by=unit(g, "v0").uid)
    assert [e for e in g.fx if e.get("k") == "taken"] == []
    finder = villagers(g, fang.VILLAGER)[1]
    put(finder, x + 2, y)
    got = _taken(g, 8)
    assert got == [{"k": "taken", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(x, y), "f": 1}]

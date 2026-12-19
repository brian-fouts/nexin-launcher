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


def quiet(g):
    """Townspeople far off (they never see, report or huddle unless a test brings one back)."""
    for i, v in enumerate(villagers(g)):
        put(v, 120 + (i % 10) * 3, 520 + (i // 10) * 3)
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
    put(h1, x + 150, y + 150)
    put(vamp, x + 20, y)
    ticks(g, 8)
    assert vamp.light >= fang.T_DETECT and vamp.uid in g.seen[fang.HUMANS]
    assert vamp.uid in foe_rows(g, "h0")
    assert vamp.uid not in foe_rows(g, "h1") and not g.view("h1")["k"]


def test_a_townspersons_sighting_reaches_a_player_only_as_a_report_after_its_walk():  # K4: delay = walk time
    g = game(vampires=2)  # the one in the noon sun may burn; the match goes on
    quiet(g)
    noon(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    put(hero, vx, vy)
    w = villagers(g, fang.VILLAGER)[0]
    x, y = _flat(g)
    spot = (x + 20, y)
    put(w, x - 5, y)
    put(vamp, *spot)
    ticks(g, 12)
    assert vamp.uid in g.tmem.get(w.uid).seen  # the townsperson saw it
    assert vamp.uid not in foe_rows(g, "h0") and not g.view("h0")["k"]  # nothing reached the player
    put(vamp, 600, 600)  # gone: what's left is the memory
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
    k = g.view("h0")["k"]
    assert [r[0] for r in k] == [vamp.uid] and math.hypot(k[0][2] - spot[0], k[0][3] - spot[1]) < 3


def test_a_report_reaching_a_bell_tells_every_human_player():
    g = game(humans=2)
    quiet(g)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    put(unit(g, "h0"), vx - 100, vy - 100)
    put(unit(g, "h1"), vx + 100, vy + 100)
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
    put(unit(g, "h0"), b.cx - 60, b.cy)
    put(unit(g, "h1"), b.cx + 200, b.cy + 200)  # past BELL_HEAR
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
    assert vamp.uid not in foe_rows(g, "h0")  # 60 m off: heard, not seen


def test_sectors_point_the_huds_way():
    assert [perception.sector(dx, dy) for dx, dy in ((0, 1), (1, 1), (1, 0), (0, -1), (-1, 0), (-1, 1))] == [0, 1, 2, 4, 6, 7]


# ------------------------------------------------------------------------------------------------ H2 line of sight
_FLAT = {}


def _flat(g):
    """An open spot with a clear, gentle 60 m line both ways along x: no canopy, no building, walkable, ground within
    0.6 m, all in sun at noon (LOS and sight-range cases measure distances along it)."""
    key = g.map_id
    if key not in _FLAT:
        hg, tops, forest = g._los_model()
        nav = g.nav
        vx, vy = g.m["village"]["x"], g.m["village"]["y"]
        sun = fang.fang_sun.sun_at(fang.fang_maps.DAY_S * fang.fang_maps.time_factor(g.speed) / 2, g.speed)
        best = None
        for j in range(10, nav.h - 10, 3):
            y = nav.y0 + (j + 0.5) * nav.cell
            for i in range(40, nav.w - 40, 3):
                x = nav.x0 + (i + 0.5) * nav.cell
                ks = [j * nav.w + i + d for d in range(-32, 33)]
                if any(k in forest or k in tops or not nav.walk[k] for k in ks):
                    continue
                hs = [hg[k] for k in ks]
                if max(hs) - min(hs) > 0.6:
                    continue
                d = math.hypot(x - vx, y - vy)
                if d <= 60 or (best is not None and d >= best[0]):
                    continue
                if any(g.shade.depth(x + k, y, sun, 1) for k in range(-62, 63, 4)):
                    continue  # all in sun at noon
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
    g2 = game()
    cx, cy, r = max(g2.m["canopy"], key=lambda c: c[2])
    zc = g2._hgrid_at(cx, cy)
    assert 2 * r > perception.FOREST_SEE or pytest.skip("no canopy deeper than the forest sight")
    assert not g2.los(cx - r - 1, cy, zc + 30, cx + r + 1, cy, zc + 30)  # high above the ground, through the wood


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
    put(hero, 600, 40)
    fx, fy = _flat(g)
    x, y = fx - 30, fy
    tb = g.add_building(x - 1.5, y - 1.5, x + 1.5, y + 1.5, 8.2, kind="tower")
    s = villagers(g, fang.SOLDIER)[0]
    put(s, x, y)
    g.buildings[tb].post, s.post = s.uid, tb
    for d, want in ((54.0, True), (56.0, False)):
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
    g.add_light(x + 20, y, 10.0)
    for d, want in ((9.5, True), (10.5, False)):
        put(vamp, x + 20 + d, y)
        ticks(g, 8)
        assert (vamp.uid in foe_rows(g, "h0")) is want, d


def test_a_human_in_light_is_seen_by_a_vampire_at_50_m_not_51_and_a_carried_torch_counts():  # NV2
    g = game()
    quiet(g)
    night(g)
    hero, vamp = unit(g, "h0"), unit(g, "v0")
    x, y = _flat(g)
    put(hero, x, y)
    g.add_light(x, y, 10.0)
    torch = g.lights[-1]
    for d, want in ((50.0, True), (51.0, False)):
        put(vamp, x - d, y)
        ticks(g, 8)
        assert (hero.uid in foe_rows(g, "v0")) is want, d
    put(vamp, x - 50, y)
    for k in range(5):  # carried: the pool walks with the hero
        put(hero, x + k, y)
        torch[0] = hero.x
        put(vamp, hero.x - 50, y)
        ticks(g, 4)
    ticks(g, 4)
    assert hero.uid in foe_rows(g, "v0")
    torch[0] = x  # dropped: the hero walks on into the dark, 50 m from the vampire
    put(hero, x + 15, y)
    put(vamp, x + 15 - 50, y)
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
    put(vamp, x - 25, y)
    night(g)
    put(hero, x, y)
    put(vamp, x - 35, y)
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
    put(vamp, x - 1.0, y if with_vampire else y + 300)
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
        put(vamp, w.x + 60, w.y)  # w exists but is out of the vampire's sight
        ticks(g, 8)
        assert w.uid not in foe_rows(g, "v0")
        tgt = w.uid if tg == "unknown" else 99999
        g.fx = []
        r = g.command("v0", {"t": act, "tg": tgt})
        return r, g.fx, vamp.target, vamp.act, g.view("v0")["me"]
    assert run("unknown") == run("missing")


# ------------------------------------------------------------------------------------------------ CL6 missing notice
def _lost_one(g, follower=False):
    hero = unit(g, "h0")
    w = villagers(g, fang.VILLAGER)[0]
    if follower:
        g._take(hero, w)
    put(w, 600, 600)
    w.job, w.path, w.dest = (w.job if follower else None), [], None
    return w


def _hold(g, w, seconds):
    for _ in range(int(seconds * g.TICK)):
        if w.alive:
            put(w, 600, 600)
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
    put(w, 600, 600)  # ... then walks off, out of every human's sight, and is killed there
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
    assert notes[0]["at"] == "in the village" != g.place_name(600, 600)  # never where it really is (K2)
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
    put(far, sx + 150, sy + 100)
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
    g.res["stone"] = 100
    g.command("h0", {"t": "upgrade", "b": bid})
    assert g._upgrading.get(bid) == w.uid
    paid = g.res["stone"]
    put(w, 600, 600)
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
    put(unit(g, "h0"), vx - 100, vy - 100)
    put(unit(g, "h1"), vx + 100, vy + 100)
    w = villagers(g, fang.VILLAGER)[0]
    g.tmem[w.uid] = perception.Sightings(1e9)
    g.tmem[w.uid].saw(unit(g, "v0").uid, g.t, vx + 120.0, vy, kind=fang.VAMPIRE, src="report")
    b = g.place_building("bell", vx + 4, vy + 30, done=True)
    put(w, b.cx + 2, b.cy)
    ticks(g, 8)
    reps = [e for e in g.fx if e.get("k") == "report"]
    assert reps and all(e["n"] == g.name_of(w.uid) and e["at"] == "east of the village" for e in reps)
    assert all(set(e) == {"k", "to", "n", "kind", "ago", "at"} for e in reps)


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

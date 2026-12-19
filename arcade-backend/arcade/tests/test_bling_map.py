"""Bling My Grunt's new map (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 5; tech B8-B10): the step 4 layouts
wired into the game, seats at begin(), the camera limits in static(), the retuned economy and Garage, the bot rally
rule, the under-attack event and the game-over line."""
import math
import random
import time

import pytest

from arcade.games import bling, bling_layouts as L

DT = 1 / bling.TICK


def game(n, seed=1, settings=None):
    g = bling.Game(settings or {}, random.Random(seed))
    for k in range(n):
        g.add_player(f"p{k}", f"P{k}")
    g.begin()
    return g


def bots_game(n, seed=1):
    g = bling.Game({}, random.Random(seed))
    g.add_player("h", "H")
    for _ in range(n - 1):
        g.add_bot()
    g.begin()
    return g


# ---------------------------------------------------------------------------------------------------- layout and caps
@pytest.mark.parametrize("n", range(1, 9))
def test_every_garage_pair_is_farther_apart_than_the_widest_view_at_min_zoom(n):
    """B8: the 21:9 view (2.37 x view_short wide) at min zoom + the Garage footprint never holds two Garages."""
    g = game(n)
    st = g.static()
    vs = st["view_short"]
    assert vs == pytest.approx(1100 / st["min_zoom"], abs=0.1)
    need_x, need_y = L.ASPECT_MAX * vs + L.FOOT_X, vs + L.FOOT_Y
    seats = [(p["gx"], p["gy"]) for p in g.p.values()]
    assert len(set(seats)) == n
    for i, a in enumerate(seats):
        for b in seats[i + 1:]:
            assert abs(a[0] - b[0]) >= need_x + L.MARGIN or abs(a[1] - b[1]) >= need_y + L.MARGIN, (n, a, b)
    # the whole yard fits the short side at min zoom
    assert st["plot"] + 100 <= vs


# the real play canvas (screen minus the top bars and the command bar; verifier, step 5 fix round 1) and full screens
CANVASES = [(1280, 435), (1920, 795), (2560, 795), (3440, 795), (1280, 720), (1920, 1080), (2560, 1080), (720, 1280)]


def view_at_min_zoom(w, h, vs):
    """blingMap.ts viewBox at min zoom, in world units: the short side shows view_short, the view is pillarboxed /
    letterboxed to at most 2.37 x view_short by view_short."""
    s = min(w, h) / vs
    return min(w / s, L.ASPECT_MAX * vs), min(h / s, vs)


@pytest.mark.parametrize("n", range(1, 9))
@pytest.mark.parametrize("w,h", CANVASES)
def test_on_the_real_canvas_one_garage_per_view_and_the_whole_yard(n, w, h):
    g = game(n)
    st = g.static()
    vw, vh = view_at_min_zoom(w, h, st["view_short"])
    assert min(vw, vh) >= st["plot"] + 100  # your whole yard
    seats = [(p["gx"], p["gy"]) for p in g.p.values()]
    for i, a in enumerate(seats):
        for b in seats[i + 1:]:
            assert abs(a[0] - b[0]) >= vw + L.FOOT_X or abs(a[1] - b[1]) >= vh + L.FOOT_Y, (n, w, h, a, b)


@pytest.mark.parametrize("name", list(L.LAYOUTS))
def test_map_caps_and_nav_build_time(name):
    """B9: SIZE <= 8000, nav NODES <= 200, the nav build (NODES / NEXT / wall grid) <= 200 ms."""
    t = time.perf_counter()
    m = bling.Map(name)
    took_s = time.perf_counter() - t
    if took_s > 0.2:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: bling map build s {took_s} over its 0.2 budget (cto I2b)")
    assert took_s <= 0.4
    assert m.size <= 8000 and len(m.nodes) <= 200 and len(m.next) == len(m.nodes)
    # nav reaches every base from every waypoint, and every hop is wall-free
    for a in range(len(m.nodes)):
        for k in range(len(m.centres)):
            assert math.isfinite(m.dist[a][13 * k]), (name, a, k)
    for r in m.roads:  # worn paths stay clear of the walls (half a path width) and out of the yards
        pts = list(zip(r[::2], r[1::2]))
        for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
            assert bling.seg_clear(x1, y1, x2, y2, m.walls, 30), (name, r)
        for (x1, y1), (x2, y2) in zip(pts[1:-2], pts[2:-1]):
            assert bling.seg_clear(x1, y1, x2, y2, m.plots, 40), (name, r)


@pytest.mark.parametrize("name", ["hexagon", "ring8"])
def test_cross_map_walks_go_through_the_middle_not_round_the_plots(name):
    """The centre waypoint (game-designer, step 5): opposite seats walk about the straight line, not round the ring."""
    m = bling.MAPS[name]
    k = len(m.centres)
    for i in range(k):
        j = (i + k // 2) % k
        straight = math.dist(m.centres[i], m.centres[j])
        assert m.walk[i][j] <= 1.12 * straight, (name, i, j, m.walk[i][j], straight)


def test_walks_match_the_step_4_table_and_garage_hp_keeps_its_base():
    """Nearest nav paths as the layout spec (pair 3354, triangle 3500, grid4/hexagon/ring 3200); the n = 4 path is
    not under 3072, so GARAGE_HP keeps base 3000 (the brief's 2700 fallback is not needed)."""
    want = {"pair": 3354, "triangle": 3500, "grid4": 3200, "hexagon": 3200, "ring8": 3200}
    for name, d in want.items():
        assert bling.MAPS[name].nearest == pytest.approx(d, abs=1), name
        assert 30 <= L.walk_s(bling.MAPS[name].nearest) <= 60  # nearest walk at level 0 in the 30-60 s band
    assert bling.MAPS["grid4"].nearest >= 3072 - 1
    assert bling.GARAGE_HP == 3000


@pytest.mark.parametrize("n,layout", [(1, "pair"), (2, "pair"), (3, "triangle"), (4, "grid4"), (5, "hexagon"),
                                      (6, "hexagon"), (7, "ring8"), (8, "ring8")])
def test_layout_is_chosen_at_begin_from_the_final_count(n, layout):
    g = bling.Game({}, random.Random(3))
    g.add_player("h", "H")
    before = g.static_version
    for _ in range(n - 1):
        g.add_bot()
    g.begin()
    assert g.static_version > before  # room.py resends static() to everyone
    st = g.static()
    assert st["layout"] == layout and st["size"] == bling.MAPS[layout].size
    assert len(st["plots"]) == len(bling.MAPS[layout].centres)  # empty seats keep their walled plot
    homes = [p["home"] for p in g.p.values()]
    assert len(set(homes)) == n
    for p in g.p.values():
        assert (p["gx"], p["gy"]) == bling.MAPS[layout].centres[p["home"]]
        px, py, pw, ph = bling.MAPS[layout].plots[p["home"]]
        assert px < p["rally"][0] < px + pw and py < p["rally"][1] < py + ph  # the default rally is in your yard
    assert "gap" not in st and "n" not in st and "middle" not in st


def test_five_and_seven_leave_a_random_seat_empty():
    empties = set()
    for seed in range(12):
        g = game(5, seed)
        empties |= set(range(6)) - {p["home"] for p in g.p.values()}
    assert len(empties) >= 3  # not always the same seat


def test_static_sends_camera_limits_and_roads_and_the_view_stays_small():
    g = game(8)
    st = g.static()
    assert st["min_zoom"] == 1.0 and st["view_short"] == 1100.0
    assert st["roads"] and all(len(r) >= 8 and len(r) % 2 == 0 for r in st["roads"])
    # a worn path leaves every Garage's yard
    for cx, cy in g.map.centres:
        assert any(abs(bling.dist(r[e], r[e + 1], cx, cy) - bling.L.PLOT / 2) < 1 for r in st["roads"] for e in (0, -2))
    v = g.view("p0")
    assert isinstance(v["bases"][0]["home"], int) and isinstance(v["me"]["home"], int)


@pytest.mark.parametrize("name", list(bling.MAPS))
def test_worn_paths_start_at_a_gate_centre_and_run_straight_out_before_turning(name):
    """Art-director step 5 fix 2: each path starts at the centre of a gate, on the plot edge, and its first leg runs
    ROAD_STUB straight out, perpendicular to the wall (the client keeps the first 100 units of it straight)."""
    m = bling.MAPS[name]
    gates = {(round(cx + dx * bling.L.PLOT / 2), round(cy + dy * bling.L.PLOT / 2)): (dx, dy)
             for cx, cy in m.centres for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0))}
    for r in m.roads:
        for (gx, gy), (sx, sy) in (((r[0], r[1]), (r[2], r[3])), ((r[-2], r[-1]), (r[-4], r[-3]))):
            dx, dy = gates[(gx, gy)]  # KeyError: not a gate centre
            assert (sx, sy) == (gx + dx * bling.ROAD_STUB, gy + dy * bling.ROAD_STUB), (name, r)
    assert len({tuple(r) for r in m.roads}) == len(m.roads)  # each path once
    # every Garage is reachable from every other along the paths (through the yards they cross)
    links = {}
    for r in m.roads:
        a, b = (r[0], r[1]), (r[-2], r[-1])
        links.setdefault(a, set()).add(b)
        links.setdefault(b, set()).add(a)
    plot_gates = {}
    for g in gates:
        k = min(range(len(m.centres)), key=lambda i: bling.dist(*g, *m.centres[i]))
        plot_gates.setdefault(k, set()).add(g)
    reach, todo = {0}, [0]
    while todo:
        k = todo.pop()
        for g in plot_gates[k]:
            for o in links.get(g, ()):
                j = min(range(len(m.centres)), key=lambda i: bling.dist(*o, *m.centres[i]))
                if j not in reach:
                    reach.add(j)
                    todo.append(j)
    assert reach == set(range(len(m.centres)))


# ------------------------------------------------------------------------------------------------ economy and Garage
def test_step_4_constants():
    assert bling.INCOME == 5.0 and bling.KILL_PAY == 1.8 and bling.SIGHT["garage"] == 700
    assert bling.AGGRO == 475 and bling.SPAWN_EVERY == 2.5
    assert bling.Game({}, random.Random(1)).time_limit == 20 * 60


def test_kill_pay_and_garage_bounty_scale_with_the_victims_levels():
    g = game(2)
    assert g.worth("p1") == 18  # round(1.8 x 10)
    g.p["p1"]["lv"]["damage"] = 5
    assert g.worth("p1") == 27  # round(1.8 x 15)
    g.p["p1"]["lv"]["armor"] = 5  # 10 levels in all
    before = g.p["p0"]["gold"]
    g._damage(("g", "p1"), 10 ** 7, "p0")
    assert g.p["p1"]["out"] and g.p["p0"]["gold"] == before + 300 + 20 * 10


def test_garage_max_hp_grows_with_your_levels_and_current_hp_rises_with_it():
    g = game(2, settings={"starting_gold": 100000})
    p = g.p["p0"]
    assert p["garage"] == p["gmax"] == 3000
    g._damage(("g", "p0"), 1000, "p1")
    for _ in range(4):
        assert g.buy("p0", "armor")
    assert p["gmax"] == pytest.approx(3000 * (1 + 4 / 20))
    assert p["garage"] == pytest.approx(2000 + 600)  # damage kept, the growth added
    assert g.view("p1")["bases"][0]["hp"] == round(2600 / 3600, 2)
    assert next(r for r in g.score_rows() if r["id"] == "p0")["hp"] == round(100 * 2600 / 3600)


# ------------------------------------------------------------------------------------------ feedback: toast and line
def test_under_attack_event_at_most_every_ten_seconds_with_the_attackers_colour():
    g = game(3)
    g.fx.clear()
    for _ in range(5):
        g._damage(("g", "p0"), 10, "p2")
    ev = [e for e in g.fx if e["k"] == "under_attack"]
    assert len(ev) == 1 and ev[0]["pid"] == "p0" and ev[0]["by"] == "p2" and ev[0]["c"] == g.p["p2"]["color"]
    g.t += 9.9
    g._damage(("g", "p0"), 10, "p2")
    assert len([e for e in g.fx if e["k"] == "under_attack"]) == 1
    g.t += 0.2
    g._damage(("g", "p0"), 10, "p2")
    assert len([e for e in g.fx if e["k"] == "under_attack"]) == 2


def test_game_over_line_names_the_taker_and_how_far_your_army_was():
    g = game(3)
    g.units.clear()
    p = g.p["p0"]
    for d in (2800, 3000):
        g._spawn("p0")
        u = g.units[max(g.units)]
        u["x"], u["y"] = p["gx"] + d, p["gy"]
    g._damage(("g", "p0"), 10 ** 7, "p1")
    assert p["fell"] == "Your Garage fell to P1; your army was 2900 away"
    down = [e for e in g.fx if e["k"] == "garage_down"][-1]
    assert down["pid"] == "p0" and down["army"] == 2900 and down["by"] == "P1"
    g._damage(("g", "p2"), 10 ** 7, "p1")
    g.step(DT)
    s = g.summary()
    assert s["fell"]["p0"].startswith("Your Garage fell to P1") and "p1" not in s["fell"]
    assert "no grunts left" in s["fell"]["p2"]


# ------------------------------------------------------------------------------------------------------ bot rally rule
def think(g, pid):
    g.p[pid]["ai"]["t"] = 0
    g._bot(pid, DT)


def test_bots_muster_before_they_go_out():
    """(1): max(5, ceil(0.7 x count)) grunts and t >= 10 s."""
    g = bots_game(4)
    bot = sorted(g.bots)[0]
    g.units.clear()
    for _ in range(5):
        g._spawn(bot)
    g.t = 9
    think(g, bot)
    assert g.p[bot]["ai"]["tgt"] is None
    g.t = 10
    think(g, bot)  # 5 of 6: ceil(4.2) = 5
    assert g.p[bot]["ai"]["tgt"] is not None


def test_bots_pick_the_nearest_walk_and_spread_out():
    """(2): walk time x (0.5 + HP share) x 1.5 per bot already on that player: no dogpile on one player."""
    g = bots_game(8)
    g.t = 30
    g.units.clear()
    for b in g.bots:
        for _ in range(6):
            g._spawn(b)
    first = sorted(g.bots)[0]
    think(g, first)
    me = g.p[first]
    tgt = me["ai"]["tgt"]
    walk = g.map.walk[me["home"]]
    assert walk[g.p[tgt]["home"]] == min(walk[o["home"]] for q, o in g.p.items() if q != first)
    for b in sorted(g.bots)[1:]:
        think(g, b)
    picks = [g.p[b]["ai"]["tgt"] for b in g.bots]
    assert max(picks.count(q) for q in set(picks)) <= 2


def test_bots_commit_until_the_target_falls_or_the_army_is_down_to_two():
    """(3): no mid-walk switching; out or army < 3 -> rally home."""
    g = bots_game(4)
    bot = sorted(g.bots)[0]
    g.t = 30
    g.units.clear()
    for _ in range(6):
        g._spawn(bot)
    think(g, bot)
    tgt = g.p[bot]["ai"]["tgt"]
    g.p[tgt]["garage"] = 1  # a juicier target elsewhere changes nothing now
    others = [q for q in g.p if q not in (bot, tgt)]
    g.p[others[0]]["garage"] = 1
    think(g, bot)
    assert g.p[bot]["ai"]["tgt"] == tgt and g.p[bot]["rally"] == (g.p[tgt]["gx"], g.p[tgt]["gy"])
    for uid in list(g.units)[:4]:
        del g.units[uid]
    think(g, bot)
    p = g.p[bot]
    assert p["ai"]["tgt"] is None and p["rally"] == g._yard(p["gx"], p["gy"])


def test_bots_recall_when_raiders_swarm_a_hurt_garage():
    """(4): enemy grunts in the plot >= own grunts there + 3 and own Garage < 70%."""
    g = bots_game(2)
    bot = sorted(g.bots)[0]
    p = g.p[bot]
    g.t = 30
    g.units.clear()
    for _ in range(6):
        g._spawn(bot)
    for u in g.units.values():
        u["x"], u["y"] = p["gx"] + 2000, p["gy"]  # out in the field
    think(g, bot)
    assert p["ai"]["tgt"] == "h"
    for _ in range(3):
        g._spawn("h")
        u = g.units[max(g.units)]
        u["x"], u["y"] = p["gx"] + 100, p["gy"]
    g._index()
    think(g, bot)
    assert p["ai"]["tgt"] == "h"  # Garage still healthy
    p["garage"] = 0.6 * p["gmax"]
    think(g, bot)
    assert p["ai"]["tgt"] is None and p["rally"] == g._yard(p["gx"], p["gy"])


def test_bots_build_one_tower_on_the_gate_facing_the_nearest_neighbour():
    """(5): once t > 20 s, one tower, inside the plot, beside the gate toward the nearest neighbour."""
    g = bots_game(4)
    bot = sorted(g.bots)[0]
    p = g.p[bot]
    p["gold"] = 1000
    g.t = 15
    think(g, bot)
    assert not [b for b in g.builds.values() if b["owner"] == bot]
    g.t = 21
    for _ in range(5):
        think(g, bot)
        p["gold"] = 1000
    towers = [b for b in g.builds.values() if b["owner"] == bot and b["kind"] == "tower"]
    assert len(towers) == 1
    t = towers[0]
    near = min((o for q, o in g.p.items() if q != bot), key=lambda o: g.map.walk[p["home"]][o["home"]])
    to_gate = (t["x"] - p["gx"], t["y"] - p["gy"])
    to_near = (near["gx"] - p["gx"], near["gy"] - p["gy"])
    assert to_gate[0] * to_near[0] + to_gate[1] * to_near[1] > 0  # on the side facing it
    assert max(abs(to_gate[0]), abs(to_gate[1])) >= bling.PLOT / 2 - bling.WALL - 250


def test_bots_first_fight_comes_within_the_four_player_bound():
    g = bling.Game({}, random.Random(7))
    g.add_player("h", "H")
    for _ in range(3):
        g.add_bot()
    g.begin()
    fights = 0
    while g.t < 70 and not fights:
        g.step(DT)
        if any(u["fight"] for u in g.units.values()):
            fights = g.t
    # the first fight within step 4's first-clash bound for 4 players (61 s), the bots really go out
    assert 0 < fights <= 61, fights

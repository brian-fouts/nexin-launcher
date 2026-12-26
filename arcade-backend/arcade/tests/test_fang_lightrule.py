"""Of Fire and Fang step 36b: torch and brazier light with buildings in the way (fang_light.py, cto LS-R1 to R5; the numbers
of the brief "Numbers (LS)" items 1 and 8). Also writes the client twin's fixture (LS-R4). The towns in it are the plan
layouts, and those are the server's alone (TP-R1): cut into 8 m squares, each in its own frame and turned, shuffled, without
walls, gates, names, sizes or order. The squares can only be made where the layouts are (fang_plans.py); the check that the
server answers as the fixture says needs nothing but the fixture."""
import ast
import json
import math
import os
import random
import time
from pathlib import Path

import pytest

from arcade.games import fang_light as L
from arcade.games import fang_sun
from arcade.games.fang_village import BOX, KINDS, LIGHT_R

FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangLight.fixture.json"
TORCH, BRAZIER = LIGHT_R["torch"], LIGHT_R["brazier"]
TILE = 8  # m


def row(kind, x, y, f=0, hp=100, solid=1, stage=3, stone=0):
    w, d = {"storehouse": (6, 4), "tower": (4, 4), "forge": (4, 4), "wall": (4, 2), "gate": (4, 2)}.get(kind, (2, 2))
    if f % 2:
        w, d = d, w
    return [1, KINDS.index(kind), x - w / 2, y - d / 2, x + w / 2, y + d / 2, stone, stage, hp, f, 0, solid, 0]


def field(lights, rows=(), store=None):
    """A point of view with all its tables built."""
    f = L.Field(store or L.Tables())
    f.set([[*at, 1] for at in lights], L.boxes(rows))
    while f._todo:
        f.tables.tick()
        f.step()
    return f


def exact(x, y, lights, bxs):
    """The rule with the true geometry: (light, the strongest clear, the strongest cut)."""
    best = cut = 0.0
    for lx, ly, r in lights:
        d = math.hypot(x - lx, y - ly)
        if d > r:
            continue
        hits = []
        for b in L.in_reach(lx, ly, r, bxs):
            t = [((b[k] - (lx, ly)[k % 2]) / ((x - lx, y - ly)[k % 2] / d or 1e-18)) for k in range(4)]
            t0, t1 = max(min(t[0], t[2]), min(t[1], t[3])), min(max(t[0], t[2]), max(t[1], t[3]))
            if 0 < t0 < t1:
                hits.append((t0, t1))
        near, leave = min(hits, default=(L.FAR, L.FAR))
        p = fang_sun.pool(d, r)
        if d <= near + L.FACE or d < leave - L.SKIN:
            best = max(best, p)
        else:
            cut = max(cut, p)
    return best if best >= cut or best >= L.CLOSE else 0.0


# ------------------------------------------------------------------------------------------------------------- the rule
def test_what_blocks_is_the_three_buildings_as_drawn():
    assert L.LIGHT_BLOCKERS == {"storehouse", "forge", "tower"}
    assert L.boxes([row(k, 50, 50) for k in ("wall", "gate", "torch", "brazier", "bell")]) == ()
    for kind in L.LIGHT_BLOCKERS:
        w, d, _h = BOX[kind]
        assert L.boxes([row(kind, 50, 60)]) == ((50 - w / 2, 60 - d / 2, 50 + w / 2, 60 + d / 2),)
        assert L.boxes([row(kind, 50, 60, f=1)]) == ((50 - d / 2, 60 - w / 2, 50 + d / 2, 60 + w / 2),)
        assert L.boxes([row(kind, 50, 60, solid=0)]) == L.boxes([row(kind, 50, 60, hp=0)]) == ()  # a ghost site, rubble
        assert len(L.boxes([row(kind, 50, 60, stage=0, hp=5)])) == 1  # solid from its first worker-second


def test_behind_a_storehouse_it_is_dark_to_the_pools_edge_and_beside_it_as_before():
    f, plain = field([(50, 50, TORCH)], [row("storehouse", 50, 57)]), field([(50, 50, TORCH)])
    for d in (9.1, 9.5, 10.0):
        assert f.at(50, 50 + d) == 0.0 and plain.at(50, 50 + d) >= 0.4 - 1e-9
    for x, y in ((50, 45), (43, 50), (57, 50), (50, 54.9), (44.5, 58)):
        assert f.at(x, y) == plain.at(x, y) == pytest.approx(fang_sun.pool(math.hypot(x - 50, y - 50), 10))
    assert f.at(50, 61) == plain.at(50, 61) == 0.0  # out of the pool


@pytest.mark.parametrize("r,lit,dark", [(TORCH, 6.9, 7.2), (BRAZIER, 12.6, 12.9)])
def test_a_second_light_closes_the_shadow_from_as_near_as_the_brief_says(r, lit, dark):
    """A tower 3 m from a brazier; the spot 5 m behind it has 0.94 cut off, so only the 0.7 rule can close it."""
    rows, spot = [row("tower", 53, 50)], (56.0, 50.0)
    assert field([(50, 50, BRAZIER)], rows).at(*spot) == 0.0
    near = field([(50, 50, BRAZIER), (spot[0], spot[1] + lit, r)], rows).at(*spot)
    assert near == pytest.approx(fang_sun.pool(lit, r)) and near >= 0.7
    assert field([(50, 50, BRAZIER), (spot[0], spot[1] + dark, r)], rows).at(*spot) == 0.0


def test_a_weaker_light_will_do_where_the_cut_one_is_weaker_still_and_the_order_never_matters():
    rows, rnd = [row("tower", 50, 50), row("storehouse", 40, 58), row("forge", 58, 41, 1)], random.Random(4)
    lights = [(rnd.uniform(35, 65), rnd.uniform(35, 65), rnd.choice((TORCH, BRAZIER))) for _ in range(9)]
    a, b = field(lights, rows), field(lights[::-1], rows)
    pts = [(rnd.uniform(30, 70), rnd.uniform(30, 70)) for _ in range(2000)]
    assert [a.at(*p) for p in pts] == [b.at(*p) for p in pts]
    # C 0.5, X 0.45: lit by the clear one
    weak = field([(50, 60 - 9.57, TORCH), (59.13, 60, TORCH)], [row("tower", 50, 55)])
    assert weak.at(50, 60) == pytest.approx(fang_sun.pool(9.13, 10))


def test_a_building_never_shadows_its_own_inside_and_its_back_is_dark():
    f = field([(50, 50, TORCH)], [row("tower", 55, 50)])
    assert f.at(53.5, 50) > 0 and f.at(55, 50) > 0 and f.at(56.1, 50.2) > 0  # its face, its middle, just inside the far wall
    assert f.at(56.5, 50) == f.at(56.6, 50) == 0.0
    inside = field([(55, 50, TORCH)], [row("tower", 55, 50)])  # a light in the box: the box is not in its way
    assert inside.at(60, 50) == pytest.approx(fang_sun.pool(5, 10))


def test_walls_and_gates_in_every_state_change_nothing_and_no_version():
    f = field([(50, 50, TORCH)], [row("tower", 55, 50)])
    was = f.block_ver, f.light_ver, f.tables.built
    for kind in ("wall", "gate"):
        for o in ({}, {"hp": 40}, {"hp": 0}, {"solid": 0}, {"stone": 1}, {"f": 1}):
            f.set([[50, 50, TORCH, 1]], L.boxes([row("tower", 55, 50, hp=30, stone=1), row(kind, 47, 50, **o)]))
    assert (f.block_ver, f.light_ver, f.tables.built) == was


def test_without_buildings_it_is_the_light_of_today():
    rnd = random.Random(1)
    lights = [(rnd.uniform(0, 90), rnd.uniform(0, 90), rnd.choice((TORCH, BRAZIER))) for _ in range(32)]
    f = field(lights)
    for _ in range(2000):
        x, y = rnd.uniform(0, 90), rnd.uniform(0, 90)
        assert f.at(x, y) == pytest.approx(max(fang_sun.pool(math.hypot(x - a, y - b), r) for a, b, r in lights), abs=1e-12)


def test_the_table_against_the_true_geometry():
    """LS-R2: hardly any point differs, none farther than 0.08 m from the true edge (packed random towns: 0.2%)."""
    rnd, n, off = random.Random(2), 0, []
    for _ in range(12):
        bxs = L.boxes([row(rnd.choice(("storehouse", "forge", "tower")), 30 + 12 * i + rnd.randint(-2, 2), 30 + 12 * j + rnd.randint(-2, 2), rnd.randint(0, 1)) for i in range(3) for j in range(3)])
        lights = [(round(rnd.uniform(28, 58), 1), round(rnd.uniform(28, 58), 1), rnd.choice((TORCH, BRAZIER))) for _ in range(6)]
        entries = [(x, y, r * r, L.table(x, y, L.in_reach(x, y, r, bxs))) for x, y, r in lights]
        for _ in range(1500):
            x, y = rnd.uniform(24, 62), rnd.uniform(24, 62)
            n += 1
            if (L.light(entries, x, y) > 0) != (exact(x, y, lights, bxs) > 0):
                off.append((x, y, lights, bxs))
    far = 0.0
    for x, y, lights, bxs in off:  # how far the true edge is
        now = exact(x, y, lights, bxs) > 0
        far = max(far, next(d / 100 for d in range(1, 100) if any(
            (exact(x + d / 100 * math.cos(a / 16 * math.pi), y + d / 100 * math.sin(a / 16 * math.pi), lights, bxs) > 0) != now for a in range(32))))
    print(f"table against geometry: {len(off)} of {n} points differ, the true edge at most {far} m away")
    assert len(off) <= 0.003 * n and far <= 0.08


# ---------------------------------------------------------------------------------------------------- tables over time
def test_four_tables_a_tick_new_lights_first_and_the_old_one_serves_until_then():
    store = L.Tables()
    f = L.Field(store)
    lights = [[40.0 * i, 50.0, TORCH, 1] for i in range(6)]
    towers = [row("tower", 40 * i + 5, 50) for i in range(6)]
    f.set(lights, L.boxes(towers))
    assert store.built == 4 and len(f._todo) == 2
    store.tick()
    f.step()
    assert store.built == 6 and not f._todo and f.block_ver == 1
    # everything moves: the old answers stand until each light's new table is whole; a new light goes before them
    store.left = 0
    moved = [row("tower", 40 * i + 5, 56) for i in range(6)]
    f.set([*lights, [280.0, 50.0, TORCH, 1]], L.boxes([*moved, row("tower", 285, 50)]))
    assert f.at(8, 50) == 0.0 and f.at(288, 50) > 0 and len(f._todo) == 7  # not built yet: no shadow
    ver = f.light_ver
    store.tick()
    f.step()
    assert f.at(288, 50) == 0.0 and len(f._todo) == 3 and f.light_ver == ver + 1
    store.tick()
    f.step()
    assert not f._todo and f.at(8, 50) > 0
    idle = f.light_ver
    f.step()
    assert f.light_ver == idle


def test_a_building_gone_and_a_light_out_are_right_at_once_and_lit_again_builds_nothing():
    f = field([(50, 50, TORCH)], [row("tower", 55, 50)])
    n = f.tables.built
    f.tables.left = 0
    f.set([[50, 50, TORCH, 1]], ())
    assert f.at(58, 50) > 0
    f.set([[50, 50, TORCH, 0]], ())
    assert f.at(51, 50) == 0.0
    f.set([[50, 50, TORCH, 1]], L.boxes([row("tower", 55, 50)]))  # kept by content: there again without a build
    assert f.at(58, 50) == 0.0 and f.at(51, 50) > 0 and f.tables.built == n


def test_three_points_of_view_share_their_tables_and_only_so_many_are_kept():
    store, rows = L.Tables(), [row("tower", 55, 50)]
    a, b = field([(50, 50, TORCH)], rows, store), field([(50, 50, TORCH)], rows, store)
    assert store.built == 1 and a.at(58, 50) == b.at(58, 50) == 0.0
    for i in range(L.KEPT + 20):
        store.tick()
        store.get((float(i), 0.0, ((5.0, 5.0, 6.0, 6.0),)), build=True)
    assert len(store.kept) == L.KEPT and a.at(58, 50) == 0.0  # a view holds on to its own
    near, leave = L.table(0, 0, ((5.0, 5.0, 6.0, 6.0),))
    assert len(near) * near.itemsize + len(leave) * leave.itemsize == 4096


def test_the_costs():
    """LS-R5, R6 on the Mac (a Pi takes 2 to 3 times as long): printed; the limits here are loose, a busy machine is slow."""
    rnd = random.Random(5)
    rows = [row(rnd.choice(("storehouse", "forge", "tower")), 24 + 10 * i, 24 + 14 * j, rnd.randint(0, 1)) for i in range(5) for j in range(3)]
    bxs = L.boxes(rows)
    lights = [[round(rnd.uniform(18, 72), 1), round(rnd.uniform(18, 60), 1), BRAZIER if i % 8 == 0 else TORCH, 1] for i in range(32)]

    def best(fn, n=30):
        ms = []
        for _ in range(n):
            t = time.perf_counter()
            fn()
            ms.append((time.perf_counter() - t) * 1000)
        return min(ms)
    each = {r: [best(lambda x=x, y=y, r=r: L.table(x, y, L.in_reach(x, y, r, bxs)), 8) for x, y, q, _ in lights if q == r] for r in (TORCH, BRAZIER)}
    f = field([a[:3] for a in lights], rows)
    pts = [(rnd.uniform(18, 72), rnd.uniform(18, 60)) for _ in range(1000)]
    one = best(lambda: [f.at(*p) for p in pts]) / 1000
    today = best(lambda: [max([fang_sun.pool(math.hypot(x - a, y - b), r) for a, b, r, _ in lights]) for x, y in pts]) / 1000
    four = sum(sorted(v for vs in each.values() for v in vs)[-4:])
    print(f"table: torch {sum(each[TORCH]) / len(each[TORCH]):.3f} ms, worst {max(max(v) for v in each.values()):.3f}; four in a tick {four:.2f} ms; "
          f"a point against 32 lights {one * 1000:.1f} us, today {today * 1000:.1f}; an idle step {best(f.step) * 1000:.2f} us")
    assert max(max(v) for v in each.values()) < 4 and one < 0.1


# ---------------------------------------------------------------------------------------------------- the client's twin
def towns():
    """[(size, lights [(x, y, R)], boxes, the rectangle inside the line)] of the nine plan layouts, on the map."""
    P = pytest.importorskip("arcade.games.fang_plans")
    fang = pytest.importorskip("arcade.games.fang")
    out = []
    for s0 in (8, 24, 48):
        g = fang.Game({}, random.Random(3))
        for i in range(s0 // 8):
            assert g.seat(f"h{i}", f"H{i}", fang.HUMANS) and g.seat(f"v{i}", f"V{i}", fang.VAMPIRES)
        g.begin()
        rows, lights, (ox, oy) = [b.row() for b in g.buildings.values()], [tuple(a[:3]) for a in g.lights], P.origin(g)
        for plan in P.PLAN_IDS:
            lay = P.layout(plan, g.s0, g.tower_count())
            more = [row(p[0], *P.spot(g, p), p[3]) for p in lay["pieces"]]
            lit = [(*P.spot(g, p), LIGHT_R[p[0]]) for p in lay["pieces"] if p[0] in LIGHT_R]
            c = [P.cells(p) for p in lay["line"]]
            rect = (ox + 2 * min(a[0] for a in c), oy + 2 * min(a[1] for a in c), ox + 2 * max(a[2] for a in c), oy + 2 * max(a[3] for a in c))
            out.append((plan, s0, sorted(set(lights + lit)), L.boxes(rows + more), rect))
    return out


def answer(tile, x, y):
    return round(L.light(tile["entries"], x, y), 3)


def ready(tile):
    bxs = tuple(sorted(tuple(b) for b in tile["b"]))
    tile["entries"] = [(x, y, r * r, L.table(x, y, near) if (near := L.in_reach(x, y, r, bxs)) else None) for x, y, r in tile["l"]]
    return tile


def squares():
    """The towns as TILE m squares: `l` lights, `b` boxes, `g` the light at the middle of each square metre, `e` x, y and
    light of spots within 1 m of an edge (three of the towns). Every square about its own middle, turned by quarters."""
    rnd, seen, out = random.Random(36), set(), []
    for k, (_plan, _s0, lights, bxs, (x0, y0, x1, y1)) in enumerate(towns()):
        cut = []
        for i in range(math.ceil((x1 - x0) / TILE)):
            for j in range(math.ceil((y1 - y0) / TILE)):
                cx, cy, h, q = x0 + TILE * (i + 0.5), y0 + TILE * (j + 0.5), TILE / 2, rnd.randrange(4)

                def turn(x, y, cx=cx, cy=cy, q=q):
                    x, y = x - cx, y - cy
                    for _ in range(q):
                        x, y = -y, x
                    return round(x, 2), round(y, 2)
                mine = [a for a in lights if L.in_reach(a[0], a[1], a[2], ((cx - h, cy - h, cx + h, cy + h),)) or (abs(a[0] - cx) <= h and abs(a[1] - cy) <= h)]
                near = {b for a in mine for b in L.in_reach(*a, bxs)}
                tile = {"l": sorted([*turn(a[0], a[1]), a[2]] for a in mine),
                        "b": sorted([min(p[0], s[0]), min(p[1], s[1]), max(p[0], s[0]), max(p[1], s[1])] for p, s in ((turn(*b[:2]), turn(*b[2:])) for b in near))}
                rnd.shuffle(tile["l"])
                name = json.dumps([sorted(tile["l"]), tile["b"]])
                ready(tile)
                tile["g"] = [answer(tile, a + 0.5 - h, b + 0.5 - h) for b in range(TILE) for a in range(TILE)]
                tile["e"] = []
                cut.append(tile)
                if name not in seen or k in (0, 4, 8):
                    out.append(tile)
                seen.add(name)
        if k in (0, 4, 8):  # one town a size, one a plan
            n = tries = 0
            while n < 2000 and tries < 400000:
                tries += 1
                t, x, y = rnd.choice(cut), round(rnd.uniform(-TILE / 2, TILE / 2), 2), round(rnd.uniform(-TILE / 2, TILE / 2), 2)
                a = answer(t, x, y)
                if any((answer(t, x + c, y + s) > 0) != (a > 0) for c, s in ((1, 0), (-1, 0), (0, 1), (0, -1), (0.7, 0.7), (-0.7, 0.7), (0.7, -0.7), (-0.7, -0.7))):
                    t["e"] += [x, y, a]
                    n += 1
            assert n == 2000
    rnd.shuffle(out)
    return [{k: v for k, v in t.items() if k != "entries"} for t in out]


CONST = {"bins": L.BINS, "face": L.FACE, "skin": L.SKIN, "close": L.CLOSE, "fall": fang_sun.POOL_EDGE, "far": L.FAR, "torch": TORCH, "brazier": BRAZIER,
         "blockers": sorted(L.LIGHT_BLOCKERS), "tile": TILE}


def test_the_clients_copy_of_the_light_is_the_servers():
    if os.environ.get("FANG_WRITE_FIXTURES") == "1":
        FIXTURE.write_text("{\"const\":" + json.dumps(CONST) + ",\n\"squares\":[\n" + ",\n".join(json.dumps(t, separators=(",", ":")) for t in squares()) + "\n]}\n")
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted")
    fix = json.loads(FIXTURE.read_text())
    assert fix["const"] == CONST, "run FANG_WRITE_FIXTURES=1 pytest -k clients_copy (needs fang_plans.py)"
    edge = 0
    for t in fix["squares"]:
        ready(t)
        h = TILE / 2
        assert t["g"] == pytest.approx([answer(t, a + 0.5 - h, b + 0.5 - h) for b in range(TILE) for a in range(TILE)], abs=1e-9)
        e = [t["e"][k:k + 3] for k in range(0, len(t["e"]), 3)]
        assert [p[2] for p in e] == pytest.approx([answer(t, x, y) for x, y, _ in e], abs=1e-9)
        edge += len(e)
    assert edge == 6000


def test_the_fixture_has_no_map_metres_and_no_names():
    """TP-R1: squares about their own middle, never where on the map, and no word that says which town. The lights and the
    boxes themselves are in it: it is for tests and the light bench, and no build holds it (fangLight.test.ts)."""
    if not FIXTURE.is_file():
        pytest.skip("arcade-frontend not mounted")
    text = FIXTURE.read_text()
    fix = json.loads(text)
    assert set(fix) == {"const", "squares"} and all(set(t) == {"l", "b", "g", "e"} for t in fix["squares"])
    assert not any(w in text.lower() for w in ("plan", "ring", "firelight", "watchpost", "wall", "gate", "size", "s0", "turn"))
    assert all(abs(v) <= TILE / 2 + 2 * BRAZIER + 6 for t in fix["squares"] for q in (*t["l"], *t["b"]) for v in q)  # never map metres


def test_only_tests_name_the_fixture():
    """The game's own code never reads the fixture (its page side: fangLight.test.ts)."""
    for f in Path(__file__).resolve().parents[1].rglob("*.py"):
        if "tests" in f.parts:
            continue
        tree = ast.parse(f.read_text())
        docs = {id(n.body[0].value) for n in ast.walk(tree) if isinstance(n, (ast.Module, ast.FunctionDef, ast.ClassDef)) and n.body and isinstance(n.body[0], ast.Expr)}
        assert not [n for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and "fangLight" in n.value and id(n) not in docs], f

"""Of Fire and Fang, feedback 2026-12-19 step 7 (docs/arcade/of-fire-and-fang.md "Feedback 2026-12-19"; cto FC5):
build refusals say why, gathering works next to any tree, the follower count names its workers. Reproduced first on a
local stack (owner b110cd7a, 5015f617, 5da1c411): a refused order's reason went to the top bar's short message line
(cut off), the map had 3 wood points for 890 drawn trees (G beside most trees: "Nothing to gather here"), and a
soldiers-only group read "No worker follows you" while the status said "Following you 4"."""
import ast
import inspect
import json
import math
import os
import time
from pathlib import Path

import pytest

from arcade.games import fang
from arcade.games import fang_village as fv
from arcade.games.fang_sabotage import SAB_NO
from arcade.tests.test_fang_village import at, game, lead, open_spot, run, unit, villagers

FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangRefusals.fixture.json"
SAMPLE = {"what": "wood", "n": 4, "m": 6, "noun": "soldiers", "name": "Ada", "a": "a", "w": "sword", "place": "north-east of the village", "side": "north-east",
          "s": 11}


def to(g, pid="h0", kinds=("refused", "noorder", "armno")):
    return [e for e in g.fx if e.get("k") in kinds and e.get("to") == pid]


def fixture_rows():
    return {**{c: t.format(**SAMPLE) for c, t in fv.REFUSALS.items()},
            **{f"sab_{c}": t for c, t in SAB_NO.items()}}  # RP: a vampire's refused sabotage (fx sabno)


# ------------------------------------------------------------------------------------------- FC5: one refusal list
def test_the_client_fixture_is_the_server_refusal_list():
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted")
    rows = fixture_rows()
    if os.environ.get("FANG_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(rows, indent=1) + "\n")
    assert json.loads(FIXTURE.read_text()) == rows, "run FANG_WRITE_FIXTURES=1 pytest -k fixture_is_the_server"


def test_every_refusal_emit_goes_through_refuse_with_a_code():
    """No refused / noorder / armno fx is emitted except by `refuse` (code + text, to that player only)."""
    src = inspect.getsource(fv)
    tree = ast.parse(src)
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "attr", None) == "emit" and node.args and \
                isinstance(node.args[0], ast.Constant) and node.args[0].value in ("refused", "noorder", "armno"):
            raise AssertionError(f"line {node.lineno}: emit {node.args[0].value} outside refuse")
    assert all(t and (t[0].isupper() or t[0].isdigit()) for t in fixture_rows().values())


def test_a_refused_placement_lands_with_its_code_to_that_player_only():
    g = game(humans=2)
    lead(g, n=2)
    hero = unit(g, "h0")
    sh = next(b for b in g.buildings.values() if b.kind == "storehouse")
    g.fx = []
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": sh.cx, "y": sh.cy})  # on the storehouse
    e = to(g)
    assert [(x["k"], x["c"], x["why"]) for x in e] == [("refused", "blocked", "Blocked: pick open ground")]
    assert g.fx_visible("h0", e[0]) and not g.fx_visible("h1", e[0]) and not g.fx_visible("v0", e[0])
    assert hero.alive


@pytest.mark.parametrize("case", ["gather_nothing", "no_follower", "settler_full", "settler_short", "ring", "upgrade",
                                  "burn_far", "too_fast"])
def test_each_refused_order_says_why_with_a_known_code(case):
    g = game()
    hero = unit(g, "h0")
    g.t += 2.0
    g.fx = []
    if case == "gather_nothing":
        lead(g, n=1)
        x, y = open_spot(g)
        g._tree_near = lambda *a: None  # open ground: no tree, no node within reach
        at(g, "h0", 125, 480)
        g.command("h0", {"t": "order", "o": "gather", "x": 125, "y": 480})
    elif case == "no_follower":
        g.command("h0", {"t": "order", "o": "build", "x": hero.x, "y": hero.y})
        x, y = open_spot(g)
        at(g, "h0", x, y - 8)
        g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    elif case == "settler_full":
        g.vcap = 0
        g.command("h0", {"t": "settler"})
    elif case == "settler_short":
        g.res = {k: 0 for k in g.res}
        g.command("h0", {"t": "settler"})
    elif case == "ring":
        g.command("h0", {"t": "ring"})
    elif case == "upgrade":
        g.command("h0", {"t": "upgrade", "b": 999999})
    elif case == "burn_far":
        g.command("h0", {"t": "burn"})
    elif case == "too_fast":
        for _ in range(fv.FOLLOW_RATE + 1):
            g.command("h0", {"t": "order", "o": "hold"})
    e = to(g)
    assert e, case
    for x in e:
        assert x["c"] in fv.REFUSALS and x["why"], x
    want = {"gather_nothing": ["nothing_here"], "no_follower": ["no_sites"], "settler_full": ["full"],  # step 8: a site no longer needs one
            "settler_short": ["short"], "ring": ["no_bell"], "upgrade": ["no_wall"], "burn_far": ["no_nest"]}
    if case == "too_fast":
        assert e[-1]["c"] == "too_fast"
    else:
        assert [x["c"] for x in e] == want[case]


# ------------------------------------------------------------------------------ the follower count (5da1c411)
def test_four_worker_followers_build_with_no_no_worker_line():
    g = game()
    lead(g, n=4)
    hero = unit(g, "h0")
    assert len(g.followers(hero)) == 4 and all(v.kind == fang.VILLAGER for v in g.followers(hero))
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    n, g.fx = len(g.buildings), []
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    assert len(g.buildings) == n + 1 and to(g) == []
    me = g.view("h0")["me"]
    assert me["fol"] == 4 and me["fw"] == 4


def test_a_soldiers_only_group_is_named_as_soldiers_in_the_reason_and_the_count():
    g = game()
    hero = unit(g, "h0")
    for s in villagers(g, fang.SOLDIER)[:2]:
        g._take(hero, s)
    me = g.view("h0")["me"]
    assert me["fol"] == 2 and me["fw"] == 0
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    n, g.fx = len(g.buildings), []
    g.command("h0", {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})  # step 8: the site waits for a builder
    assert len(g.buildings) == n + 1 and to(g) == []
    g.command("h0", {"t": "order", "o": "build"})
    assert [(e["c"], e["why"]) for e in to(g)] == [
        ("soldiers_only", "No worker follows you, only 2 soldiers: F near a worker to build or gather")]


# ------------------------------------------------------------------------------ gathering by any tree (5015f617)
def far_tree(g, away=16.0):
    """A drawn tree in the play area at least `away` m from every map resource node (step 5: the dense 90 m map has
    none 25 m out; 16 m is past node_at's 14 m reach, so G there still makes a grove)."""
    x0, y0, x1, y1 = g.play
    for tx, ty, _ in g.m["trees"]:
        if x0 + 10 <= tx <= x1 - 10 and y0 + 10 <= ty <= y1 - 10 and \
                all(math.hypot(tx - n["x"], ty - n["y"]) >= away for n in g.nodes):
            return tx, ty
    raise AssertionError("no tree away from the map's nodes")


def test_most_drawn_trees_were_out_of_every_wood_points_reach():  # the repro, kept as a guard on the map data
    wood = [n for n in game().nodes if n["kind"] == "wood"]
    trees = game().m["trees"]
    near = sum(1 for tx, ty, _ in trees if any(math.hypot(tx - n["x"], ty - n["y"]) <= 14 for n in wood))
    assert near < len(trees)  # so G next to a tree must name that tree's grove, not a map point


def test_g_next_to_any_tree_starts_gather_trips_and_wood_comes_home():
    g = game()
    hero = unit(g, "h0")
    w = lead(g, n=1)[0]
    tx, ty = far_tree(g)
    at(g, "h0", tx + 2, ty)
    w.x, w.y = tx + 3, ty + 1
    g.t += 2.0
    n0, g.fx = len(g.nodes), []
    g.command("h0", {"t": "order", "o": "gather", "x": hero.x, "y": hero.y})
    assert to(g) == []
    assert w.job[0] == "gather" and w.leader is None
    node = g.nodes[w.job[1]]
    assert node["kind"] == "wood" and node.get("grove") and len(g.nodes) == n0 + 1
    assert math.hypot(node["x"] - tx, node["y"] - ty) < fv.GROVE_M * 1.5
    assert g.wood_stands(node), "a grove has chop stands"
    wood0 = g.res["wood"]
    assert run(g, 120, until=lambda: g.res["wood"] > wood0), "a load of wood reached the storehouse"
    assert g.res["wood"] >= wood0 + fv.CARRY
    # a second G in the same grove reuses its node
    w2 = lead(g, n=1)[0]
    w2.x, w2.y = tx + 3, ty - 1
    at(g, "h0", tx + 2, ty)
    g.t += 2.0
    g.command("h0", {"t": "order", "o": "gather", "x": tx + 2, "y": ty})
    assert w2.job == ("gather", node["i"]) and len(g.nodes) == n0 + 1


def test_the_map_wood_point_still_wins_next_to_its_own_patch():
    g = game()
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    assert g.node_at(wood["x"] + 3, wood["y"]) is wood


def test_a_new_grove_costs_a_few_ms_once_and_nothing_in_a_tick():
    g = game()
    tx, ty = far_tree(g)
    fv._WOOD_SIDES.clear()
    t0 = time.process_time()
    n = g.node_at(tx, ty)
    ms = (time.process_time() - t0) * 1000
    print(f"first G in a grove: {ms:.1f} ms (cpu)")
    assert n.get("grove") and ms < 20.0
    assert g._wood_geo.get(n["i"]) is not None  # its sides are built in the act, not in a later tick

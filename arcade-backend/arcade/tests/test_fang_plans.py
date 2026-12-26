"""Of Fire and Fang build plan step 24: the town plans' layouts (docs/arcade "Numbers (TP)", docs/tech TP-R1 to TP-R4,
TP-R24). Formulas and set-up states only, no match is run."""
import copy
import hashlib
import inspect
import json
import math
import random
import re
from types import SimpleNamespace

import pytest

from arcade.games import (fang, fang_botnight, fang_botplan as bp, fang_creatures, fang_maps, fang_night, fang_plans as P,
                          fang_sabotage, fang_sunrules, fang_vampire, fang_village as fv, fang_visit)
from arcade.games.fang_vampire import k_v

MIXES = [(h, v) for h in range(1, 7) for v in range(1, 7)]
VALE = fang_maps.MAPS[fang_maps.DEFAULT_MAP]


def tower_count(h, v):
    """The game's own count for a seat mix, without a match."""
    s0 = 4 * (h + v)
    seats = [SimpleNamespace(side=fang.HUMANS)] * h + [SimpleNamespace(side=fang.VAMPIRES)] * v
    me = SimpleNamespace(_players=lambda: seats, enclosure_r=lambda: fang_maps.enclosure_r(s0),
                         HUMANS_SIDE=fang.HUMANS, VAMPIRES_SIDE=fang.VAMPIRES)
    return bp.BotPlans.tower_count(me)


# every village a match can start with: (S0, towers) -> towers that must reach each piece of the line
CASES = {}
for _h, _v in MIXES:
    _key = 4 * (_h + _v), tower_count(_h, _v)
    CASES[_key] = max(CASES.get(_key, 2), 3 if k_v(_h, _v) >= 2.0 else 2)
S0S = sorted({s0 for s0, _t in CASES})


@pytest.fixture(scope="module")
def trials():
    """One started match per S0, to put layouts on and take them off again. A village with a bot hero starts with a
    brazier south of the storehouse, one of people only without: both kinds."""
    made = {}

    def get(s0, bots=True):
        if (s0, bots) not in made:
            h = min(6, s0 // 4 - 1)
            g = fang.Game({}, random.Random(3))
            for i in range(h):
                assert g.add_bot(fang.HUMANS) if bots else g.seat(f"h{i}", f"H{i}", fang.HUMANS)
            for i in range(s0 // 4 - h):
                assert g.seat(f"v{i}", f"V{i}", fang.VAMPIRES)
            g.begin()
            assert g.s0 == s0
            assert any(b.kind == "brazier" for b in g.buildings.values()) == bots
            made[s0, bots] = P._Trial(g)
        return made[s0, bots]
    return get


# --------------------------------------------------------------------------------------------- the plans are right
def test_there_is_a_layout_for_every_seat_mix():
    assert S0S == list(range(8, 49, 4)) == sorted(P.SIZE_OF)
    for s0, t in CASES:
        assert t in P.TOWERS[P.SIZE_OF[s0]], f"S0 {s0}: no spots for {t} towers"
    assert set(P.PLANS) == set(P.PLAN_IDS) and all(set(P.PLANS[p]) == set(P.SIZES) == set(P.LINES) for p in P.PLAN_IDS)
    for s0, t in CASES:  # nothing planned for a mix that can't be
        assert P.layout(P.FIRELIGHT, s0, t)["inner"] == [(k, i, j, f) for k, i, j, f in P.PLANS[P.FIRELIGHT][P.SIZE_OF[s0]]["towers"][t]]


@pytest.mark.parametrize("bots", (True, False))
@pytest.mark.parametrize("plan", P.PLAN_IDS)
def test_every_layout_passes_the_validator_on_the_map(plan, bots, trials):
    err = [e for (s0, t), need in CASES.items() for e in P.check(P.layout(plan, s0, t), trials(s0, bots), need)]
    assert not err, "\n".join(err)


def test_all_three_plans_fit_on_top_of_each_other_within_the_light_budget(trials):
    """Any switch: a piece of the next plan stands already or fits beside what stands. 20 lights, 47% at most."""
    err = [e for s0, t in CASES for e in P.check_together([P.layout(p, s0, t) for p in P.PLAN_IDS], trials(s0))]
    assert not err, "\n".join(err)
    assert P.MAX_LIGHTS <= fang.Game.MAX_LIGHTS and P.MAX_LIT < fv.LIT_CAP


def test_the_three_plans_share_one_line_today_so_a_switch_wastes_no_wall():
    for size in P.SIZES:
        assert {P.PLANS[p][size]["line"] for p in P.PLAN_IDS} == {"square"}
        ids = {frozenset(P.ident(q) for q in P.layout(p, P.SIZES[size]["s0"][0], min(P.TOWERS[size]))["line"]) for p in P.PLAN_IDS}
        assert len(ids) == 1


@pytest.mark.parametrize("size,pieces", [(8, 24), (12, 28), (24, 30), (28, 32), (36, 34), (40, 36), (48, 38)])
def test_a_line_has_the_brief_s_number_of_pieces(size, pieces):
    lay = P.layout(P.STONE_RING, P.SIZES[size]["s0"][0], min(P.TOWERS[size]))
    assert len(lay["line"]) == pieces and all(v % 2 == 0 for v in P.SIZES[size]["cells"])


COSTS = {  # brief item 4: 1v1, 3v3, 6v6 (wood, stone), builder seconds; the line in stone
    P.STONE_RING: ((342, 25, 141), (457, 45, 190), (597, 65, 252)),
    P.FIRELIGHT: ((377, 41, 147), (492, 61, 196), (632, 81, 258)),
    P.WATCHPOSTS: ((405, 40, 165), (553, 70, 231), (726, 100, 310))}


@pytest.mark.parametrize("plan", P.PLAN_IDS)
def test_costs_and_work_are_the_brief_s(plan):
    for (n, stone_line), want in zip(((1, 375), (3, 465), (6, 585)), COSTS[plan]):
        lay = P.layout(plan, 8 * n, tower_count(n, n))
        kinds = [p[0] for p in lay["pieces"]]
        assert tuple(sum(fv.COST[k].get(r, 0) for k in kinds) for r in ("wood", "stone")) + (
            sum(fv.BUILD_S[k] for k in kinds),) == want
        assert lay["stone"] == (plan == P.STONE_RING)
        if lay["stone"]:
            assert sum(fv.UPGRADE[p[0]][0] for p in lay["line"]) == stone_line


def test_what_stands_first_is_what_each_plan_is_for():
    for s0, t in CASES:
        first = {p: [q[0] for q in P.layout(p, s0, t)["pieces"]] for p in P.PLAN_IDS}
        n = len(P.LINES[P.SIZE_OF[s0]]["square"])
        assert first[P.STONE_RING][0] == "gate" and set(first[P.STONE_RING][:n]) == {"gate", "wall"}
        assert first[P.FIRELIGHT][:7] == ["tower"] + ["brazier"] * 4 + ["bell", "gate"]
        posts = 1 if s0 < 24 else 2 if s0 < 40 else 3
        assert first[P.WATCHPOSTS][:2 * posts + 4] == ["tower", "torch"] * posts + ["bell", "bell", "tower", "gate"]
        for p, kinds in first.items():
            assert kinds.count("gate") == (1 if p == P.STONE_RING else 2)
            assert (kinds[-1] == "forge") == (s0 >= 24) and kinds.count("forge") == (s0 >= 24)
            assert kinds.count("tower") == t + (posts if p == P.WATCHPOSTS else 0)


# --------------------------------------------------------------------------------------------- the wall as drawn
@pytest.mark.parametrize("plan", P.PLAN_IDS)
def test_the_wall_as_drawn_is_one_unbroken_line_on_all_four_sides(plan):
    """Owner 2026-12-25: walls ran beside each other and didn't connect. Boxes of 4.0 x 0.6 m: no gap at all along a side;
    at the four corners exactly the 0.70 m that step 25's corner look fills, and nothing left once it has."""
    assert fv.BOX["wall"][:2] == fv.BOX["gate"][:2] == (4.0, 0.6)
    for size, d in P.SIZES.items():
        line = P.layout(plan, d["s0"][0], min(P.TOWERS[size]))["line"]
        boxes = [P.drawn(p) for p in line]
        gaps = [P.gap(boxes[k], boxes[(k + 1) % len(line)]) for k in range(len(line))]
        corners = [k for k, m in enumerate(gaps) if m > 1e-9]
        assert len(corners) == 4 and all(abs(gaps[k] - 0.70) <= 0.01 for k in corners), (size, gaps)
        for k in corners:  # the corner look: the piece that ends short goes on to its neighbour's side
            a, b = line[k], line[(k + 1) % len(line)]
            assert P.meets(a, b) == "corner"
            short, other = (a, b) if a[3] % 2 else (b, a)
            x0, y0, x1, y1 = P.drawn(short)
            assert P.gap((x0, y0 - P.CORNER_GAP, x1, y1 + P.CORNER_GAP), P.drawn(other)) <= 1e-9
        # each side by itself: end to end, from one corner of the town to the other
        (w, h), (i0, j0) = d["cells"], d["at"]
        for f, u, lo, hi in ((2, 0, 2 * i0, 2 * (i0 + w)), (0, 0, 2 * i0, 2 * (i0 + w)),
                             (3, 1, 2 * j0 + 2, 2 * (j0 + h) - 2), (1, 1, 2 * j0 + 2, 2 * (j0 + h) - 2)):
            run = sorted((b[u], b[u + 2]) for p, b in zip(line, boxes) if p[3] == f)
            assert run[0][0] == lo and run[-1][1] == hi and all(a[1] == b[0] for a, b in zip(run, run[1:])), (size, f)


def test_the_old_round_ring_would_fail_where_the_plans_pass():
    """The check is worth something: the bots' round ring until step 27b had the parallel pieces the owner saw."""
    side = [("wall", 0, 0, 2), ("wall", 2, 1, 2)]  # the circle steps one cell sideways
    assert P.meets(*side) is None and P.gap(*map(P.drawn, side)) == pytest.approx(1.4)
    assert P.meets(("wall", 0, 0, 2), ("wall", 2, 0, 2)) == "straight"
    assert P.meets(("wall", 0, 0, 2), ("gate", 1, 1, 3)) == "corner"


# --------------------------------------------------------------------------------------------- the validator bites
def bad(plan=P.STONE_RING, s0=24, t=3, **change):
    lay = copy.deepcopy(P.layout(plan, s0, t))
    lay.update(change)
    return lay


def swap(lay, old, new):
    for key in ("line", "pieces", "inner", "posts"):
        lay[key] = [new if p == old else p for p in lay[key]]
    return lay


def says(err, word):
    return any(e.startswith(word) for e in err)


def test_validator_rule_a_gap_in_the_line():
    lay = bad()
    lay = swap(lay, lay["line"][2], (*lay["line"][2][:1], lay["line"][2][1] + 1, *lay["line"][2][2:]))
    assert says(P.check_line(lay), "gap")


def test_validator_rule_any_corner_gap_but_0_70():
    a = ("wall", 0, 0, 2)
    assert P.meets(a, ("wall", 1, 1, 3)) == "corner"
    assert P.meets(a, ("wall", 1, 2, 3)) is None  # 2.7 m
    assert P.meets(a, ("wall", 2, 1, 3)) is None  # past the end: diagonal
    assert P.meets(a, ("wall", 2, 0, 3)) == "corner"  # the other way to turn: also 0.70


def test_validator_rule_no_two_pieces_side_by_side():
    lay = bad()
    k, i, j, f = lay["line"][1]
    lay["line"].append((k, i, j + 1, f))
    assert says(P.check_line(lay), "side by side")


def test_validator_rule_four_corners_and_the_piece_count():
    lay = bad()
    lay["line"] = lay["line"][:-3]
    err = P.check_line(lay)
    assert says(err, "corners") or says(err, "gap")
    assert says(err, "line")


def test_validator_rule_no_gate_in_a_corner():
    lay = bad()
    ends = [p for k, p in enumerate(lay["line"]) if P.meets(p, lay["line"][(k + 1) % len(lay["line"])]) == "corner"]
    lay = swap(lay, ends[0], ("gate", *ends[0][1:]))
    assert says(P.check_line(lay), "gate in a corner")


def test_validator_rule_a_planned_gate_must_be_on_the_line():
    assert says(P.check_line(bad(gates=((-2, -8), (0, 0)))), "gates")


def test_validator_rule_the_wall_grows_as_one_line_from_the_first_gate():
    lay = bad()
    lay["pieces"][1], lay["pieces"][9] = lay["pieces"][9], lay["pieces"][1]
    assert says(P.check_line(lay), "order")
    lay = bad()
    lay["pieces"].insert(0, lay["pieces"].pop(1))
    assert "order: the wall doesn't start at the first gate" in P.check_line(lay)
    lay = bad()
    lay["pieces"].remove(lay["line"][5])
    assert "order: the walls built aren't the line" in P.check_line(lay)


def test_validator_rule_braces_and_builders_inside():
    lay = bad()
    k, i, j, f = lay["line"][3]
    assert says(P.check_line(swap(lay, lay["line"][3], (k, i, j, (f + 2) % 4))), "facing")


def test_validator_rule_towers_in_reach():
    lay = bad(s0=48, t=5)
    lay["inner"] = [("tower", 5, -8, 2)] * 5
    assert says(P.check_towers(lay), "towers")
    assert says(P.check_towers(bad(s0=48, t=5), need=5), "towers")
    assert says(P.check_towers(bad(towers=4)), "towers")
    assert says(P.check_towers(bad(P.WATCHPOSTS, posts=[("tower", 30, -1, 3)])), "post")


@pytest.mark.parametrize("s0,need,old", [
    (28, 3, ((-6, -6), (4, 4), (4, -6), (-6, 4))),  # 6v1: 2 archers at the first gate and the middle of the north
    (12, 2, ((3, 1), (-5, -3))), (16, 2, ((3, 1), (-5, -3)))])  # two corners 30.6 m from the second archer
def test_validator_rule_towers_reach_the_attacker_not_just_the_wall(s0, need, old):
    """Game-designer review of step 24: the first round's spots reached the wall but not who strikes it from 2.2 m out."""
    lay = bad(s0=s0, t=len(old))
    assert P.check_towers(lay, need) == []
    lay["inner"] = [P._tower(at) for at in old]
    assert says(P.check_towers(lay, need), "towers")


@pytest.mark.parametrize("plan", P.PLAN_IDS)
def test_in_every_seat_mix_enough_archers_reach_an_attacker_anywhere_along_the_wall(plan):
    """The same measured apart from the validator: a point every half metre, 2.2 m outside the wall's middle line."""
    for (s0, t), need in CASES.items():
        lay = P.layout(plan, s0, t)
        assert P.check_towers(lay, need) == [], (s0, t)
        mids = [(i + 1) * 2 for _k, i, _j, _f in lay["inner"]], [(j + 1) * 2 for _k, _i, j, _f in lay["inner"]]
        for p in lay["line"]:
            x0, y0, x1, y1 = P.drawn(p)
            dx, dy = fv.DOOR_DIR[p[3]]
            for k in range(9):
                x = (x0 + x1) / 2 - dx * 2.2 + (0 if dx else (k - 4) / 2)
                y = (y0 + y1) / 2 - dy * 2.2 + (0 if dy else (k - 4) / 2)
                assert sum(math.hypot(x - a, y - b) <= fv.TOWER_R for a, b in zip(*mids)) >= need, (s0, t, p)


def test_validator_rule_posts():
    lay = bad(P.WATCHPOSTS)
    assert P.check_posts(lay) == []
    assert says(P.check_posts(bad(P.WATCHPOSTS, posts=lay["posts"][:1])), "posts")
    near = swap(bad(P.WATCHPOSTS), lay["posts"][1], ("tower", 12, 4, 3))  # 24 degrees from the first
    assert any("degrees" in e for e in P.check_posts(near))
    out = swap(bad(P.WATCHPOSTS), lay["posts"][1], ("tower", 0, 18, 0))
    assert any("m out" in e for e in P.check_posts(out)) and any("no torch" in e for e in P.check_posts(out))
    bare = bad(P.WATCHPOSTS)
    bare["pieces"] = [p for p in bare["pieces"] if p[0] != "bell"]
    assert any("no bell" in e for e in P.check_posts(bare))
    wall = swap(bad(P.WATCHPOSTS), lay["posts"][0], ("tower", 8, -1, 3))
    assert any("against the wall" in e for e in P.check_posts(wall))


def test_validator_rule_can_place_names_plan_size_and_piece(trials):
    lay = bad()
    lay["pieces"].append(("bell", 0, 0, 0))  # on the hearth
    err = P.check(lay, trials(24))
    assert len(err) == 1 and err[0].startswith("stone_ring S0 24 T 3: can_place: bell at 0, 0: Blocked")


def test_validator_rule_nobody_shut_in_and_every_piece_reached(trials):
    """Bells round a free cell shut it off; a builder's side walled up can't be reached."""
    lay = bad()
    lay["pieces"] += [("bell", 4, 2, 0), ("bell", 4, 4, 0), ("bell", 3, 3, 0), ("bell", 5, 3, 0)]
    assert says(P.check_map(lay, trials(24)), "trap")
    lay = bad(P.FIRELIGHT)
    box = [(-1 + a, 1 + b) for a in range(3) for b in range(3) if (a, b) != (1, 1)]
    lay["pieces"] += [("bell", i, j, 0) for i, j in box] + [("bell", 0, 2, 0)]  # the middle one last
    assert says(P.check_map(lay, trials(24)), "builder")
    assert says(P.check_map(lay, trials(24)), "mender")


def test_validator_rule_a_gate_leads_somewhere(trials):
    lay = bad()
    k, i, j, f = lay["line"][0]
    for spot in ((i, j + 1), (i, j - 1)):
        blocked = copy.deepcopy(lay)
        blocked["pieces"].append(("bell", *spot, 0))
        assert says(P.check_map(blocked, trials(24)), "gate")


def test_validator_rule_the_closed_gates_close_the_town(trials):
    lay = bad()
    lay["pieces"].remove(lay["line"][7])
    assert says(P.check_map(lay, trials(24)), "open")


def test_validator_rule_the_smith_keeps_his_cell(trials):
    lay = bad()
    x, y = P.spot(trials(24).g, P.FORGE)
    stand = P._rel(trials(24).g, trials(24).g._smith_cell(x, y, P.FORGE[3]))
    lay["pieces"].insert(0, ("bell", *stand, 0))
    err = P.check_map(lay, trials(24))
    assert any("forge" in e and e.startswith("can_place") for e in err)


def test_validator_rule_room_at_every_gathering_spot(trials):
    g = trials(24).g
    water = next(n for n in g.nodes if n["kind"] == "water")
    i, j = P._rel(g, g.nav.cell_of(water["sx"], water["sy"]))
    lay = bad()
    lay["pieces"] += [("bell", a, b, 0) for b in range(j - 3, j + 4) for a in range(i - 3, i + 4)]
    assert says(P.check_map(lay, trials(24)), "gathering")


def test_validator_rule_nothing_on_a_hero_s_first_spot_or_in_a_tree(trials):
    g = trials(24).g
    x, y = g.m["spawns"]["heroes"][0]
    lay = bad()
    lay["pieces"].append(("bell", *P._rel(g, g.nav.cell_of(x, y)), 0))
    assert says(P.check_map(lay, trials(24)), "start")
    tree = next((x, y) for x, y, _s in g.m["trees"] if 20 < math.hypot(x - 91, y - 72.5) < 30 and g.can_place("tower", x, y) is None)
    lay = bad()
    lay["pieces"].append(("tower", *P._rel(g, g.nav.cell_of(*tree)), 0))
    assert says(P.check_map(lay, trials(24)), "tree")


def test_validator_rule_no_dark_wall_face(trials):
    lay = bad(s0=48, t=5)
    lay["pieces"] = [p for p in lay["pieces"] if p[0] != "torch"]
    assert says(P.check_map(lay, trials(48)), "dark")


def test_validator_rule_sizes_doubles_and_lights(trials, monkeypatch):
    lay = bad()
    lay["pieces"].append(lay["pieces"][-1])
    assert any("twice" in e for e in P.check(lay, trials(24)))
    lays = [P.layout(p, 24, 3) for p in P.PLAN_IDS]
    monkeypatch.setattr(P, "MAX_PIECES", 20)
    monkeypatch.setattr(P, "MAX_LIGHTS", 16)
    monkeypatch.setattr(P, "MAX_LIT", 0.38)
    assert any("size:" in e for e in P.check(lays[0], trials(24)))
    assert sum("lights:" in e for e in P.check_together(lays, trials(24))) == 2


def test_validator_rule_plans_that_block_each_other(trials):
    lays = [P.layout(p, 24, 3) for p in P.PLAN_IDS]
    k, i, j, f = next(p for p in lays[0]["pieces"] if p[0] == "torch")
    lays[1]["pieces"].append(("bell", i, j, 0))  # on the corner where the first plan's torch stands
    assert any("switch to firelight: bell" in e for e in P.check_together(lays, trials(24)))


# --------------------------------------------------------------------------------------------- another outline (TP-R24)
def test_the_format_carries_a_line_of_its_own_for_one_plan(trials):
    """The owner may want each plan's outline different: a made-up one, a cell farther west, used by one plan only."""
    at, gates = (-6, -8), ((2, -8), (5, -1))
    sizes = copy.deepcopy(P.LINES)
    sizes[8]["west"] = P.rect_line(12, 14, at, gates[0])
    plans = copy.deepcopy(P.PLANS)
    mine = plans[P.FIRELIGHT][8]
    mine.update(line="west", gates=gates)
    mine["inside"]["lights"] = tuple(("brazier", i, j, 0) for i, j in ((-4, -6), (3, -6), (3, 3), (-4, 3)))
    mine["towers"] = {2: (("tower", -4, -2, 1), ("tower", 3, 1, 3))}
    mine["inside"]["bell"] = (("bell", 0, 2, 0),)
    for plan in P.PLAN_IDS:
        lay = P.layout(plan, 8, 2, sizes, plans)
        assert P.check(lay, trials(8)) == []
        assert (lay["line"][0][1:3] == gates[0]) == (plan == P.FIRELIGHT)
    assert P.PLANS[P.FIRELIGHT][8]["line"] == "square"  # the real ones are untouched


def test_a_piece_is_the_same_piece_in_every_plan_and_either_way_round():
    assert P.ident(("wall", 3, 4, 2)) == P.ident(("gate", 3, 4, 0)) != P.ident(("wall", 3, 4, 1))
    assert P.ident(("torch", 3, 4, 0)) != P.ident(("brazier", 3, 4, 0))


# --------------------------------------------------------------------------------------------- server data only (TP-R1)
def test_the_map_and_its_hash_are_unchanged():
    """The plans are not map data for the client. A real map change alters these two on purpose; the plans never do."""
    raw = fang_maps.export_json(VALE)
    assert fang_maps.map_hash(VALE) == "61189a72f1fd1c75"
    assert hashlib.sha256(raw).hexdigest() == "61189a72f1fd1c75cb2d967dada0853b5994cbdb9777ad0d40bd084d5c8fcf4d"


def keys(o):
    if isinstance(o, dict):
        for k, v in o.items():
            yield k
            yield from keys(v)
    elif isinstance(o, (list, tuple)):
        for v in o:
            yield from keys(v)


def test_no_layout_reaches_a_vampire_a_watcher_or_the_public_static():
    g = fang.Game({}, random.Random(1))
    g.seat("h0", "H", fang.HUMANS)
    g.seat("v0", "V", fang.VAMPIRES)
    g.begin()
    sent = [g._static_all()] + [f(who) for who in ("v0", "nobody") for f in (g.static, g.view)]
    for m in sent:
        text = json.dumps(m)
        assert not {"plan", "plans", "pv", "pb", "lines"} & set(keys(m))
        assert not any(p in text for p in P.PLAN_IDS)
        for size, lines in P.LINES.items():
            pos = [P.spot(g, p) for p in lines["square"]]
            for a, b in zip(pos, pos[1:]):  # no two neighbours of a line in a row, whatever the wrapping
                assert not re.search(rf"\b{a[0]:g}(\.0)?, {a[1]:g}(\.0)?\D[^0-9]*({b[0]:g})(\.0)?, {b[1]:g}(\.0)?\D", text), size


def test_the_vampires_side_never_reads_the_plans():
    for m in (fang_vampire, fang_night, fang_visit, fang_sabotage, fang_sunrules, fang_creatures, fang_botnight, fang_maps):
        assert "fang_plans" not in inspect.getsource(m), m.__name__

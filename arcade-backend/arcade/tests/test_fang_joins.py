"""Of Fire and Fang step 25 part A (cto TP-R4): the client closes the openings between neighbouring walls in looks only,
so it may do so only where nobody walks through. This writes the client's fixture (fangJoins.fixture.json: the town
plans' wall line at three sizes and hand-placed pairs, moved to their own corner, no map coordinates) with what the server
says about each: the cells it blocks, and for a pair whether a human or a vampire body passes between the two pieces."""
import json
import math
import os
from pathlib import Path

import pytest

from arcade.games import fang
from arcade.tests.fang_line import line_items
from arcade.tests.test_fang_botplan import bot_game
from arcade.tests.test_fang_village import game

FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangJoins.fixture.json"
# the second piece's middle from the first's (the first runs along x, at 0, 0), its facing, the kinds; m
PAIRS = {
    "corner": ("wall", "wall", 3, 1, 1), "corner other way": ("wall", "wall", 3, -1, 3), "corner on the west end": ("wall", "wall", -3, 1, 1),
    "step": ("wall", "wall", 2, 2, 0), "step the other way": ("wall", "wall", -2, 2, 2),
    "gate ends on a wall": ("gate", "wall", 3, 1, 1), "wall ends on a gate": ("wall", "gate", 3, 1, 1), "wall steps onto a gate": ("wall", "gate", 2, 2, 0),
    "end to end": ("wall", "wall", 4, 0, 0),
    "tips only": ("wall", "wall", 4, 2, 0), "tips only, crosswise": ("wall", "wall", 3, 3, 1),
    "one cell between, crosswise": ("wall", "wall", 5, 1, 1), "one cell between, in line": ("wall", "wall", 6, 0, 0), "one row between": ("wall", "wall", 2, 4, 0),
    "gate ends on a gate": ("gate", "gate", 3, 1, 1), "gate steps onto a gate": ("gate", "gate", 2, 2, 0),
}


def flat_spot(g):
    """The middle of 24 x 24 m the server lets anyone walk, on the grid of a wall along x."""
    x0, y0, x1, y1 = g.play
    c = g.nav.cell
    for x in range(int(x0) + 16, int(x1) - 16, 2):
        for y in range(int(y0) + 16, int(y1) - 16, 2):
            if all(g._free(x + i * c, y + j * c) for i in range(-6, 7) for j in range(-6, 7)):
                return float(x), float(y)
    pytest.fail("no open ground")


def passes(g, a, b, side):
    """Whether a `side` body gets between the two pieces. It walks as _move does (0.1 m steps, _free at each), round the
    pair, with a fence running on from each piece's far end: the only way across is then between them."""
    far = [max(((p.cx + s * (p.x1 - p.x0 - 2) / 2, p.cy + s * (p.y1 - p.y0 - 2) / 2) for s in (1, -1)),
               key=lambda c, o=o: (c[0] - o.cx) ** 2 + (c[1] - o.cy) ** 2) for p, o in ((a, b), (b, a))]
    out = [(round((c[0] - p.cx)), round((c[1] - p.cy))) for c, p in zip(far, (a, b))]  # outward, along the piece
    x0, y0, x1, y1 = min(a.x0, b.x0) - 2, min(a.y0, b.y0) - 2, max(a.x1, b.x1) + 2, max(a.y1, b.y1) + 2

    def free(x, y):
        if not (x0 < x < x1 and y0 < y < y1) or not g._free(x, y, side):
            return False
        for (cx, cy), (ux, uy) in zip(far, out):
            along, across = (x - cx) * ux + (y - cy) * uy, abs((x - cx) * uy - (y - cy) * ux)
            if along > 0 and across <= 1:
                return False
        return True

    left = [(x0 + 0.05 + i / 10, y0 + 0.05 + j / 10) for i in range(round((x1 - x0) * 10)) for j in range(round((y1 - y0) * 10))]
    left = {key(*p): p for p in left if free(*p)}
    regions = 0
    while left:
        regions += 1
        todo = [left.popitem()[1]]
        while todo:
            x, y = todo.pop()
            for i, j in ((i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
                n = left.pop(key(x + i / 10, y + j / 10), None)
                if n:
                    todo.append(n)
    return regions == 1


def crosses(g, a, b, side=fang.HUMANS):
    """Whether a body walks straight from a cell of one piece into a cell of the other (two gates side on)."""
    ca, cb = ([g.nav.center(k) for k in g.nav.buildings[p.bid][0]] for p in (a, b))
    return any(abs(xa - xb) + abs(ya - yb) == 2 and all(g._free(xa + (xb - xa) * k / 20, ya + (yb - ya) * k / 20, side) for k in range(21))
               for xa, ya in ca for xb, yb in cb)


def key(x, y):
    return math.floor(x * 10), math.floor(y * 10)


def rows(g, bids, ox, oy):
    out = []
    for i, b in enumerate(bids):
        r = g.buildings[b].row()
        out.append([i + 1, r[1], *(round(v - o, 3) for v, o in zip(r[2:6], (ox, oy, ox, oy))), *r[6:10], 0, *r[11:]])
    return out


def shut_cells(g, bids, ox, oy, side):
    """The middles of these pieces' cells where a `side` body can't stand."""
    out = set()
    for b in (g.buildings[i] for i in bids):
        for k in g.nav.buildings[b.bid][0]:
            x, y = g.nav.center(k)
            if not g._free(x, y, side):
                out.add((round(x - ox, 3), round(y - oy, 3)))
    return sorted(map(list, out))


def scene(g, bids, extra=None):
    ox, oy = min(g.buildings[b].x0 for b in bids), min(g.buildings[b].y0 for b in bids)
    return {"rows": rows(g, bids, ox, oy), "shut": shut_cells(g, bids, ox, oy, fang.HUMANS), **(extra or {})}


def build():
    rings = {}
    for n in (1, 3, 6):
        g = bot_game(n, n)
        bids = [g.place_building(it["k"], it["x"], it["y"], f=it["f"], done=True).bid for it in line_items(g)]
        rings[f"{n}v{n}"] = scene(g, bids)
    pairs = {}
    for name, (ka, kb, dx, dy, f) in PAIRS.items():
        g = game(1, 1)
        x, y = flat_spot(g)
        a = g.place_building(ka, x, y, f=0, done=True)
        b = g.place_building(kb, a.cx + dx, a.cy + dy, f=f, done=True)
        assert (b.cx - a.cx, b.cy - a.cy) == (dx, dy), name
        pairs[name] = scene(g, [a.bid, b.bid], {"open": passes(g, a, b, fang.VAMPIRES) or crosses(g, a, b)})
    return {"rings": rings, "pairs": pairs}


def test_the_clients_join_fixture_is_what_the_server_says():
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted")
    got = json.loads(json.dumps(build()))
    if os.environ.get("FANG_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(got, separators=(",", ":")).replace('"rows"', '\n"rows"') + "\n")
    assert json.loads(FIXTURE.read_text()) == got, "run FANG_WRITE_FIXTURES=1 pytest arcade/tests/test_fang_joins.py"


def test_a_body_passes_only_where_the_pieces_dont_share_a_blocked_edge():
    p = build()["pairs"]
    assert [n for n in p if not p[n]["open"]] == [
        "corner", "corner other way", "corner on the west end", "step", "step the other way", "gate ends on a wall",
        "wall ends on a gate", "wall steps onto a gate", "end to end"]
    # one cell's tip, a cell between them: anyone passes; two gates side on: humans walk from one into the other

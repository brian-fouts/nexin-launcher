#!/usr/bin/env python3
"""Of Fire and Fang's torch light on the page is the server's (docs/tech/of-fire-and-fang.md LS-R4, TP-R1): the client's fixture
holds the server's constants and its answer at every spot, no map metres and no names. The backend's tests run without the
frontend's folder and skip this, so it runs here, without pytest.
Run: scripts/tests/test_fang_light_fixture.py [--self-test]   (test_shared_art.sh runs both)"""
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / "arcade-backend"), str(ROOT / "sdk" / "python")]
from arcade.games import fang_light as L, fang_sun  # noqa: E402
from arcade.games.fang_village import LIGHT_R  # noqa: E402

FIXTURE = ROOT / "arcade-frontend" / "src" / "games" / "fangLight.fixture.json"
TILE, EDGES = 8, 6000  # metres a square; spots beside an edge
CONST = {"bins": L.BINS, "face": L.FACE, "skin": L.SKIN, "close": L.CLOSE, "fall": fang_sun.POOL_EDGE, "far": L.FAR, "torch": LIGHT_R["torch"],
         "brazier": LIGHT_R["brazier"], "blockers": sorted(L.LIGHT_BLOCKERS), "tile": TILE}
NAMES = ("plan", "ring", "firelight", "watchpost", "wall", "gate", "size", "s0", "turn")
REACH = TILE / 2 + 2 * LIGHT_R["brazier"] + 6  # nothing in a square is farther from its middle than this


def problems(fix):
    """What is wrong with a fixture, as lines (none: it is the server's)."""
    out = []
    if fix.get("const") != CONST:
        out.append(f"constants {fix.get('const')}, the server's {CONST}")
    if set(fix) != {"const", "squares"} or not fix["squares"] or any(set(t) != {"l", "b", "g", "e"} for t in fix["squares"]):
        return [*out, "not the fields a fixture has"]
    names = [w for w in NAMES if w in json.dumps(fix).lower()]
    if names:
        out.append(f"names in it: {names}")
    wrong = edges = 0
    for t in fix["squares"]:
        if any(abs(v) > REACH for q in (*t["l"], *t["b"]) for v in q):
            out.append("map metres in it")
        bxs = tuple(sorted(tuple(b) for b in t["b"]))
        lights = [(x, y, r * r, L.table(x, y, near) if (near := L.in_reach(x, y, r, bxs)) else None) for x, y, r in t["l"]]
        spots = [(a + 0.5 - TILE / 2, b + 0.5 - TILE / 2) for b in range(TILE) for a in range(TILE)]
        e = [t["e"][k:k + 3] for k in range(0, len(t["e"]), 3)]
        if len(t["g"]) != len(spots):
            out.append("a square without all its spots")
        for (x, y), want in [*zip(spots, t["g"]), *(((x, y), v) for x, y, v in e)]:
            wrong += abs(round(L.light(lights, x, y), 3) - want) > 1e-9
        edges += len(e)
    if wrong:
        out.append(f"{wrong} spots lit otherwise than the server says")
    if edges != EDGES:
        out.append(f"{edges} spots beside an edge, not {EDGES}")
    return out


def self_test(fix):
    """Each thing it looks for is found when it is there."""
    def bad(change):
        f = {"const": dict(fix["const"]), "squares": copy.deepcopy(fix["squares"][:3])}
        change(f)
        return " | ".join(problems(f))
    assert "constants" not in bad(lambda f: None) and "otherwise" not in bad(lambda f: None)
    assert "constants" in bad(lambda f: f["const"].update(close=0.71))
    assert "1 spots lit otherwise" in bad(lambda f: f["squares"][1]["g"].__setitem__(5, f["squares"][1]["g"][5] + 0.001))
    assert "map metres" in bad(lambda f: f["squares"][0]["l"].append([600.0, 500.0, 10]))
    assert "names" in bad(lambda f: f["const"].update(plan=1)) and "fields" in bad(lambda f: f["squares"][0].update(n=1))


if __name__ == "__main__":
    fixture = json.loads(FIXTURE.read_text())
    if "--self-test" in sys.argv:
        self_test(fixture)
        print("ok   self-test")
        sys.exit(0)
    found = problems(fixture)
    print("\n".join(f"FAIL {p}" for p in found) or f"ok   {len(fixture['squares'])} squares are the server's")
    sys.exit(1 if found else 0)

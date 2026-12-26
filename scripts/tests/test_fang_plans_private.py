#!/usr/bin/env python3
"""Of Fire and Fang's town plan layouts stay on the server (docs/tech/of-fire-and-fang.md TP-R1): no frontend file but tests
and fixtures names their module or holds four neighbouring pieces of a wall line in a row, as cells or as map metres.
Run: scripts/tests/test_fang_plans_private.py [--self-test]   (test_shared_art.sh runs both)"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / "arcade-backend"), str(ROOT / "sdk" / "python")]
from arcade.games import fang_maps, fang_plans  # noqa: E402

TEXT = {".ts", ".tsx", ".js", ".mjs", ".json", ".html", ".css", ".txt", ".md"}
ROW = 4  # neighbouring pieces that make a layout
NUMBER = re.compile(r"-?\d+(?:\.\d+)?")


def runs():
    """Every run of ROW neighbouring pieces, either way round, as numbers: cells, corners in metres and middles."""
    v = fang_maps.MAPS[fang_maps.DEFAULT_MAP]["village"]
    px, py = fang_maps.MAPS[fang_maps.DEFAULT_MAP]["play"][:2]
    ox, oy = px + (v["x"] - px) // 2 * 2, py + (v["y"] - py) // 2 * 2
    out = set()
    for lines in fang_plans.LINES.values():
        for line in lines.values():
            cells = [p[1:3] for p in line]
            mids = [((a + c) / 2, (b + d) / 2) for a, b, c, d in map(fang_plans.cells, line)]
            for pts in (cells, [(ox + 2 * i, oy + 2 * j) for i, j in cells], [(ox + 2 * i, oy + 2 * j) for i, j in mids]):
                for way in (pts, pts[::-1]):
                    for k in range(len(way)):
                        out.add(tuple(float(n) for q in range(ROW) for n in way[(k + q) % len(way)]))
    return out


RUNS = runs()
STARTS = {r[:2] for r in RUNS}


def leaks(text):
    if "fang_plans" in text:
        return "names fang_plans"
    n = [float(x) for x in NUMBER.findall(text)]
    for k in range(len(n) - 1):
        if (n[k], n[k + 1]) in STARTS:
            for step in range(2, 7):  # x, y with up to four numbers between (kind, facing, size)
                got = tuple(v for q in range(ROW) for v in n[k + q * step:k + q * step + 2])
                if got in RUNS:
                    return "holds a wall line's pieces"
    return None


def files():
    for front in sorted(ROOT.glob("*-frontend")):
        for top in ("src", "public"):
            for p in (front / top).rglob("*"):
                if p.suffix in TEXT and p.is_file() and ".test." not in p.name and ".fixture." not in p.name and "fixtures" not in p.parts:
                    yield p


def main():
    if "--self-test" in sys.argv:
        line = fang_plans.LINES[24]["square"]
        assert leaks(str([list(p) for p in line])) and leaks("import x from 'fang_plans'")
        assert leaks(" ".join(f"{{x:{90 + 2 * i},y:{72 + 2 * j},f:1}}" for _k, i, j, _f in line))
        assert leaks("[1, 2, 3, 4, 5, 6, 7, 8, 9]") is None
        return 0
    bad = [f"{p.relative_to(ROOT)} {why}" for p in files() if (why := leaks(p.read_text(errors="ignore")))]
    print("\n".join(bad) or "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

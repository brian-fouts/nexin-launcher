"""The wrapping map (docs/tech/nexin-nebula.md P7, N4): Python and TypeScript give the same answers. This file writes the
answers both check: `NEBULA_WRITE_FIXTURES=1 pytest arcade/tests/test_nebula_wrap.py` rewrites
arcade-frontend/src/games/nebulaWrap.fixture.json."""
import json
import math
import os
import pathlib
import re

import pytest

from arcade.games import nebula_wrap as W

FRONT = pathlib.Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games"
FIXTURE = FRONT / "nebulaWrap.fixture.json"
M = W.MAP

VALUES = [0.0, 1e-9, -1e-9, -1e-17, 0.5, -0.5, 2999.5, 3000.0, 3000.5, 5999.97, M - 1e-9, M, M + 0.25, -M, 3 * M + 17.5,
          -3 * M - 17.5, 1e6, -1e6, 12345.678]
PAIRS = [(1500, 4500), (4500, 1500), (0, 3000), (3000, 0), (10, 5990), (5990, 10), (0, 5999.5), (5999.5, 0), (100, 200),
         (2999, 0.5), (5999.9, 0.1), (3000, 3000), (1, 3001.5), (1, 3000.5)]
CORNERS = [(x, y) for x in (3.0, M - 3) for y in (4.0, M - 4)]


def answers() -> dict:
    points = CORNERS + [(1500, 3000), (4500, 3000), (3000, 5999.5)]
    segs = []
    for cx, cy in points:
        for sx, sy, dx, dy in ((-60, 0, 80, 0), (60, 5, -80, 0), (0, 70, 0, -80), (-50, -50, 60, 60), (-60, 30, 80, 0),
                               (-60, 0, 20, 0), (3, 4, 0, 0), (-40, 0, -80, 0)):
            x, y = W.norm(cx + sx), W.norm(cy + sy)
            segs.append([x, y, dx, dy, cx, cy, 18, W.seg_circle(x, y, dx, dy, cx, cy, 18)])
    return {
        "norm": [[v, W.norm(v)] for v in VALUES],
        "diff": [[a, b, W.diff(a, b)] for a, b in PAIRS],
        "dist": [[*a, *b, W.dist(*a, *b)] for a in points for b in points],
        "blend": [[a, b, t, W.blend(a, b, t)] for a, b in PAIRS for t in (0, 0.25, 0.5, 1)],
        "near": [[a, b, W.near(a, b)] for a, b in PAIRS],
        "inView": [[*a, *b, 700, 300, W.in_view(*a, *b, 700, 300)] for a in points for b in points],
        "segCircle": segs,
    }


def test_the_browsers_fixture_holds_these_answers():
    if not FRONT.is_dir():
        pytest.skip("arcade-frontend not in this checkout (container run)")
    want = json.loads(json.dumps(answers()))
    if os.environ.get("NEBULA_WRITE_FIXTURES"):
        FIXTURE.write_text(json.dumps(want, separators=(",", ":")) + "\n")
    assert json.loads(FIXTURE.read_text()) == want


def test_a_normalized_position_is_always_on_the_map():
    for v in VALUES:
        r = W.norm(v)
        assert 0 <= r < M and math.copysign(1, r) == 1
        assert abs(((r - v) / M) - round((r - v) / M)) < 1e-9  # the same place, whole laps away
    assert -1e-17 % M == M and W.norm(-1e-17) == 0.0  # the trap P7 names


def test_the_tie_between_two_docks_has_one_answer():
    assert W.diff(1500, 4500) == W.diff(4500, 1500) == -3000


def test_every_answer_is_the_same_wherever_the_map_is_cut():
    """Shift everything by any amount: distances, sight and hits don't change."""
    for sx, sy in CORNERS + [(3000.0, 0.0), (0.0, 0.0)]:
        x, y, cx, cy = (W.norm(v) for v in (sx - 50, sy + 5, sx + 10, sy))
        assert W.dist(x, y, cx, cy) == pytest.approx(math.hypot(60, 5))
        assert W.seg_circle(x, y, 80, 0, cx, cy, 13) == pytest.approx((60 - 12) / 80)
        assert W.in_view(cx, cy, x, y, 60, 5.001) and not W.in_view(cx, cy, x, y, 59, 6)


def test_sent_positions_are_valid_after_rounding():
    """N4: round first, then normalize."""
    assert round(5999.97, 1) == 6000.0
    assert W.wire(5999.97, 1) == 0 and W.wire(5999.6) == 0 and W.wire(5999.4) == 5999 and W.wire(12.344, 2) == 12.34
    assert isinstance(W.wire(17.2), int)


def test_nebula_code_never_measures_raw_positions():
    """P7: the shared helpers don't wrap; only nebula_wrap's do."""
    files = [f for f in pathlib.Path(W.__file__).parent.glob("nebula*.py") if f.name != "nebula_wrap.py"]
    assert len(files) >= 4
    for f in files:
        src = f.read_text()
        assert not re.search(r"\b(seg_circle_hit|lerp|blendById|circle_rect_push|walk_path)\b", src), f.name
        assert not re.search(r"\.guess\(", src), f.name
        for names in re.findall(r"from \.base import ([^\n]+)", src):
            assert "dist" not in names.replace("(", "").split(", "), f.name

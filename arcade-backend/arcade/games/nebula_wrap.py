"""The wrapping map of Nexin Nebula (docs/tech/nexin-nebula.md P7): the map has no edges, so every distance is measured
the shortest way round. Positions live in [0, MAP); differences in [-MAP / 2, MAP / 2), so the exact tie between two
places half a map apart has one answer. `src/games/nebulaWrap.ts` is the same code for the browser; both are checked
against `nebulaWrap.fixture.json`. No `nebula*` file may subtract raw positions (test_nebula_wrap.py scans for it)."""
import math

MAP = 6000.0
HALF = MAP / 2


def norm(v: float) -> float:
    """The same place inside [0, MAP). `-1e-17 % 6000` is 6000.0 in Python: that is 0 here."""
    r = v % MAP
    return r if 0 < r < MAP else 0.0


def diff(a: float, b: float) -> float:
    """From a to b the shortest way round, in [-HALF, HALF)."""
    return norm(b - a + HALF) - HALF


def dist(ax: float, ay: float, bx: float, by: float) -> float:
    return math.hypot(diff(ax, bx), diff(ay, by))


def blend(a: float, b: float, t: float) -> float:
    """The place t (0..1) of the way from a to b, the shortest way round."""
    return norm(a + diff(a, b) * t)


def near(cam: float, p: float) -> float:
    """The copy of p nearest to the camera, unwrapped: draw at this coordinate."""
    return cam + diff(cam, p)


def in_view(cx: float, cy: float, x: float, y: float, hw: float, hh: float) -> bool:
    """Is (x, y) inside the box of half size (hw, hh) around (cx, cy)?"""
    return abs(diff(cx, x)) <= hw and abs(diff(cy, y)) <= hh


def hit(rx: float, ry: float, dx: float, dy: float, r: float) -> float | None:
    """How far along (0..1) a point first comes within r of the origin, moving from (rx, ry) by (dx, dy); None = never.
    (rx, ry) is already a difference: take it with diff()."""
    c = rx * rx + ry * ry - r * r
    if c <= 0:
        return 0.0
    b = rx * dx + ry * dy
    if b >= 0:  # moving away, or not at all
        return None
    a = dx * dx + dy * dy
    disc = b * b - a * c
    if disc < 0:
        return None
    t = (-b - math.sqrt(disc)) / a
    return t if t <= 1 else None


def seg_circle(x: float, y: float, dx: float, dy: float, cx: float, cy: float, r: float) -> float | None:
    """`hit` for map positions: a point at (x, y) moving by (dx, dy) against a circle at (cx, cy)."""
    return hit(diff(cx, x), diff(cy, y), dx, dy, r)


def wire(v: float, digits: int = 0) -> float:
    """A position as it is sent: round first, then normalize (round(5999.97, 1) is 6000.0, not a valid position)."""
    r = norm(round(v, digits))
    return int(r) if digits == 0 else r

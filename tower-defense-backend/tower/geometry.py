"""2D geometry on the ground plane (x, z). Shared by the map builder, the simulation and the placement rules."""
from __future__ import annotations

import bisect
import math

Point = tuple[float, float]


def dist(a: Point, b: Point) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def dist_to_segment(p: Point, a: Point, b: Point) -> float:
    ax, az = a
    dx, dz = b[0] - ax, b[1] - az
    l2 = dx * dx + dz * dz
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2))
    return math.hypot(p[0] - (ax + t * dx), p[1] - (az + t * dz))


def dist_to_polyline(p: Point, pts: list) -> float:
    return min(dist_to_segment(p, pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def catmull_rom(points: list, step: float = 2.0) -> list:
    """Smooth curve through the control points (centripetal-ish uniform Catmull-Rom), sampled about every `step`."""
    pts = [points[0]] + list(points) + [points[-1]]
    out: list = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        n = max(2, int(dist(p1, p2) / step))
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(
                0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                       + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(tuple(points[-1]))
    return [(round(x, 2), round(z, 2)) for x, z in out]


def segment_intersection(a: Point, b: Point, c: Point, d: Point):
    """Intersection point of segments ab and cd, or None."""
    r = (b[0] - a[0], b[1] - a[1])
    s = (d[0] - c[0], d[1] - c[1])
    den = r[0] * s[1] - r[1] * s[0]
    if abs(den) < 1e-12:
        return None
    t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den
    u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
    if 0 <= t <= 1 and 0 <= u <= 1:
        return (a[0] + t * r[0], a[1] + t * r[1])
    return None


class Path:
    """A polyline walked by distance s from its start. point(s) / tangent(s) / normal(s)."""

    def __init__(self, pts: list):
        self.pts = [tuple(p) for p in pts]
        self.cum = [0.0]
        for i in range(1, len(self.pts)):
            self.cum.append(self.cum[-1] + dist(self.pts[i - 1], self.pts[i]))
        self.length = self.cum[-1]

    def _seg(self, s: float) -> tuple[int, float]:
        s = max(0.0, min(self.length, s))
        i = max(0, min(len(self.pts) - 2, bisect.bisect_right(self.cum, s) - 1))
        seg = self.cum[i + 1] - self.cum[i]
        return i, 0.0 if seg == 0 else (s - self.cum[i]) / seg

    def point(self, s: float) -> Point:
        i, t = self._seg(s)
        a, b = self.pts[i], self.pts[i + 1]
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)

    def tangent(self, s: float) -> Point:
        i, _ = self._seg(s)
        a, b = self.pts[i], self.pts[i + 1]
        d = dist(a, b) or 1.0
        return ((b[0] - a[0]) / d, (b[1] - a[1]) / d)

    def normal(self, s: float) -> Point:
        tx, tz = self.tangent(s)
        return (-tz, tx)

    def at(self, s: float, lateral: float) -> Point:
        (x, z), (nx, nz) = self.point(s), self.normal(s)
        return (x + nx * lateral, z + nz * lateral)

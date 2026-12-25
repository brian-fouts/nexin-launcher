"""Internal sheet (never shown in the game): the six hull outlines in black on grey, for the black shape test.
Top: 4 px per world px, with the hit circle as a lighter disc behind (body and tips judged against it). Below, 1.5 x
the size on a 1280 x 720 screen at 8 headings; on the right all six made equally long (32 px, also x 1.5). Also prints how much of
its hit circle each hull fills and how far its tips reach. blender -b -P tools/nebula/build.py -- family writes to $NEBULA_OUT."""
import math, os
import numpy as np
from kit import save
from outlines import HULLS, closed

def fill(img, polys, cx, cy, k, a, color, holes=()):
    H, W = img.shape[:2]; SS = 3
    P = [[(cx + k * (x * math.cos(a) - y * math.sin(a)), cy + k * (x * math.sin(a) + y * math.cos(a))) for x, y in q] for q in [polys, *holes]]
    xs, ys = [p[0] for p in P[0]], [p[1] for p in P[0]]; x0, x1, y0, y1 = int(min(xs)) - 1, int(max(xs)) + 2, int(min(ys)) - 1, int(max(ys)) + 2
    Y, X = np.mgrid[y0 * SS:y1 * SS, x0 * SS:x1 * SS] / SS + 0.5 / SS; m = np.zeros(X.shape, bool)
    for q in P:
        for i in range(len(q)):
            (ax, ay), (bx, by) = q[i - 1], q[i]; m ^= ((ay > Y) != (by > Y)) & (X < (bx - ax) * (Y - ay) / ((by - ay) or 1e-9) + ax)
    c = m.reshape(y1 - y0, SS, x1 - x0, SS).mean((1, 3))[..., None]; img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1 - c) + np.array(color) * c

def build(out_models, out_tex):
    W, H = 1560, 1180; img = np.full((H, W, 3), 0.52, np.float32); x = 20; names = list(HULLS)
    circle = lambda r: [(r * math.cos(i / 48 * math.tau), r * math.sin(i / 48 * math.tau)) for i in range(48)]
    for n in names:
        h = HULLS[n]; w = h["size"][0] * 4; cx = x + w / 2
        fill(img, circle(h["r"]), cx, 180, 4, 0, (0.66,) * 3); fill(img, closed(n), cx, 180, 4, 0, (0, 0, 0), h["holes"]); x += w + 28
        o = closed(n); A = lambda q: abs(sum(q[i - 1][0] * q[i][1] - q[i][0] * q[i - 1][1] for i in range(len(q)))) / 2
        a = A(o) - sum(A(q) for q in h["holes"]); xs, ys = [p[0] for p in o], [p[1] for p in o]
        print(f"  {n}: {max(xs) - min(xs):.1f} x {max(ys) - min(ys):.1f}, fills {a / (math.pi * h['r'] ** 2) * 100:.0f}% of its hit circle, tips reach {max(math.hypot(*p) for p in o) / h['r'] * 100 - 100:.0f}% past it")
    for i, n in enumerate(names):
        for j in range(8):
            fill(img, closed(n), 70 + j * 112, 420 + i * 122, 1.5 * 0.83, j * math.pi / 4 + 0.2, (0, 0, 0), HULLS[n]["holes"])
            fill(img, closed(n), 980 + j * 74, 420 + i * 122, 1.5 * 32 / HULLS[n]["size"][0], j * math.pi / 4 + 0.2, (0, 0, 0), HULLS[n]["holes"])
    save(os.environ["NEBULA_OUT"] + "/hull-outlines.png", img[::-1], fmt="PNG")

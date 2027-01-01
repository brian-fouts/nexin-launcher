"""Numbers for the look guide's limits: python check.py"""
import numpy as np
from look import *
TURNS = {"tank-hull": (32, 1), "tank-turret": (32, 1), "mayor-hull": (32, 1), "mayor-turret": (32, 1), "tank-wreck": (8, 1), "driver": (8, 12)}  # headings, frames per heading
def drafts():
    """Names the sheets whose neighbouring headings are (nearly) the same picture: a draft with repeated headings."""
    bad = []
    for name, (n, per) in TURNS.items():
        if name not in META(): print("missing:", name); bad.append(name); continue
        for suffix in ("", "-paint") if "paint" in META()[name] else ("",):
            F = [np.asarray(cut(name, i * per, suffix), np.float32) for i in range(n)]; F = [f[..., :3] * f[..., 3:] / 255 for f in F]
            d = [np.abs(F[i] - F[(i + 1) % n]).mean() / max(F[i].mean(), 1e-3) for i in range(n)]; ok = min(d) > 0.05 and META()[name]["frames"] == n * per
            print(f"{name}{suffix}: smallest step between headings {min(d):.2f}", "ok" if ok else "DRAFT"); bad += [] if ok else [name + suffix]
    return bad
if __name__ == "__main__":
    h = np.asarray(cut("tank-hull"), np.float32)[..., 3] / 255; hp = np.asarray(cut("tank-hull", 0, "-paint"), np.float32)[..., 3] / 255
    t = np.asarray(cut("tank-turret"), np.float32)[..., 3] / 255; tp = np.asarray(cut("tank-turret", 0, "-paint"), np.float32)[..., 3] / 255
    T = np.zeros_like(h); TP = np.zeros_like(h); y, x = 88 - 56, 88 - 6 - 56; T[y:y + 112, x:x + 112] = t > 0.9; TP[y:y + 112, x:x + 112] = tp
    print("hull painted %.2f" % (hp.sum() / h.sum()), "turret %.2f" % (tp.sum() / (t > 0.9).sum()), "together %.2f" % ((hp * (1 - T) + TP).sum() / np.maximum(h, T).sum()))
    p = np.asarray(cut("tank-hull", 0, "-paint"), np.float32); m = p[..., 3] > 250; print("paint brightness on the hull: median %d, brightest tenth %d" % tuple(np.percentile(p[..., 1][m], (50, 90))))
    bad = drafts()
    if bad: sys.exit("not final: " + ", ".join(bad))

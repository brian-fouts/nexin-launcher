"""Checks the city's finished sheets: python test_city.py [-v]   (needs Pillow and numpy)"""
import json, math, sys, unittest
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[2] / "public/art-textures/tanks"
CITY = json.loads((ART / "city.json").read_text())
def load(f):
    with Image.open(ART / f) as im: return np.asarray(im.convert("RGBA"), np.float32)
def frames(name, paint=False):
    m = CITY[name]; a = load(m["paint" if paint else "file"]); return [a[i // m["cols"] * m["h"]:][:m["h"], i % m["cols"] * m["w"]:][:, :m["w"]] for i in range(m["frames"])]
def unlike(a, b): p, q = (x[..., :3] * x[..., 3:] / 255 for x in (a, b)); return np.abs(p - q).mean() / max(p.mean(), 1e-3)
SOLID = {"b-command": 4, "b-house": 6, "b-research": 6, "b-factory": 4, "b-hospital": 4}

class City(unittest.TestCase):
    def test_sheets_have_the_size_their_data_says(self):
        for n, m in CITY.items():
            for f in [m["file"]] + ([m["paint"]] if "paint" in m else []):
                h, w = load(f).shape[:2]; self.assertEqual((w, h), (m["cols"] * m["w"], math.ceil(m["frames"] / m["cols"]) * m["h"]), f)
    def test_no_frame_is_a_copy_of_the_next(self):
        for n, m in CITY.items():
            if m["frames"] == 1 or n in ("fx-laser-hit",) or n.endswith("-dark"): continue
            F = frames(n); low = min(unlike(a, b) for a, b in zip(F, F[1:])); self.assertGreater(low, 0.01, n)
        H = frames("turret-head"); P = frames("turret-head", True)
        for t in range(3):
            for i in range(16): j = t * 16 + (i + 1) % 16; self.assertGreater(unlike(H[t * 16 + i], H[j]), 0.04); self.assertGreater(unlike(P[t * 16 + i], P[j]), 0.02)
    def test_a_third_of_every_roof_is_the_teams(self):
        for n, rows in SOLID.items():
            for v, p in enumerate(frames(n, True)): part = (p[8:8 + rows * 64, 8:392, 3] > 128).mean(); self.assertGreaterEqual(part, 0.30 if n == "b-command" else 0.35, f"{n} {v}")  # its open yard holds the cell
    def test_flat_paint_is_white(self):
        for n, m in CITY.items():
            if "paint" in m and n != "turret-off": p = np.concatenate([f.reshape(-1, 4) for f in frames(n, True)]); self.assertGreater(np.percentile(p[p[..., 3] > 250][..., :3], 90), 235, n)
    def test_places_lie_inside_their_frame(self):
        for n, m in CITY.items():
            for k in ("emblem", "damage", "smoke", "item", "bay", "bits"):
                for x, y in np.asarray(m.get(k, [])).reshape(-1, 2): self.assertTrue(0 <= m["ax"] + x <= m["w"] and 0 <= m["ay"] + y <= m["h"], (n, k))
    def test_a_wall_fills_its_square(self):
        """2 x 2 tiles, solid to the edge (whole and cracked), nothing solid outside it: so neighbours close up."""
        m = CITY["wall"]; x, y = m["ax"] - 64, m["ay"] - 64
        for i, f in enumerate(frames("wall")):
            a = f[..., 3] > 200; self.assertFalse(a[:, :x - 1].any() or a[:, x + 129:].any() or a[:y - 1].any() or a[y + 129:].any(), i)
            if i < 2: self.assertGreater(a[y:y + 128, x:x + 128].mean(), 0.975); self.assertGreater(min(a[y, x:x + 128].mean(), a[y + 127, x:x + 128].mean(), a[y:y + 128, x].mean(), a[y:y + 128, x + 127].mean()), 0.9)
    def test_turrets_stay_on_their_square(self):
        """Foot, head, barrel at any heading, and switched off: nothing solid further than 1.0 tile from the middle along x or y."""
        for n in ("turret-base", "turret-head", "turret-barrel", "turret-off"):
            m = CITY[n]; far = np.hypot if n in ("turret-head", "turret-barrel") else (lambda x, y: np.maximum(abs(x), abs(y)))
            for i, f in enumerate(frames(n)): y, x = np.where(f[..., 3] > 200); self.assertLessEqual(far(x + 0.5 - m["ax"], y + 0.5 - m["ay"]).max(), 65, f"{n} {i}")
    def test_a_switched_off_turret_is_darker_without_its_colour(self):
        """In grey, off is at least a quarter darker than on (white paint)."""
        def grey(b, p): a = p[..., 3:] / 255; return (b[..., :3] * (1 - a) + p[..., :3] * a).mean(-1)[b[..., 3] > 250]
        for t in range(3): on = grey(frames("turret-head")[t * 16], frames("turret-head", True)[t * 16]).mean(); off = grey(frames("turret-off")[t], frames("turret-off", True)[t]).mean(); self.assertLess(off, 0.75 * on, t)
if __name__ == "__main__": unittest.main()

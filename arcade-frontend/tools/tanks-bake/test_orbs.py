"""Checks the sheets of orbs.json: python test_orbs.py [-v]   (needs Pillow and numpy)"""
import json, math, unittest
import numpy as np
import test_city
from test_city import ART, load, unlike
ORBS = json.loads((ART / "orbs.json").read_text())
def frames(name, paint=False):
    m = ORBS[name]; a = load(m["paint" if paint else "file"]); return [a[i // m["cols"] * m["h"]:][:m["h"], i % m["cols"] * m["w"]:][:, :m["w"]] for i in range(m["frames"])]
lum = lambda f: f[..., :3].mean(-1) * f[..., 3] / 255

class Orbs(unittest.TestCase):
    def test_every_sheet_is_there_as_the_page_expects(self):
        want = {"orb": (96, 96, 12, 48, 48), "orb-carried": (64, 64, 12, 32, 32), "blast-city": (512, 512, 24, 256, 256), "shot-rocket": (64, 20, 4, 63, 10), "fx-rocket-hit": (128, 128, 10, 64, 64), "pointers": (72, 56, 1, 28, 28)}
        self.assertEqual({n: tuple(m[k] for k in ("w", "h", "frames", "ax", "ay")) for n, m in ORBS.items()}, want)
        for n, m in ORBS.items():
            for f in [m["file"]] + ([m["paint"]] if "paint" in m else []): h, w = load(f).shape[:2]; self.assertEqual((w, h), (m["cols"] * m["w"], math.ceil(m["frames"] / m["cols"]) * m["h"]), f)
    def test_loops_run_on(self):
        """No two frames alike; the orbs also turn on without a jump. (The rocket's flame flickers, so its steps are uneven.)"""
        for n in ("orb", "orb-carried", "shot-rocket"):
            F = frames(n); d = [unlike(a, b) for a, b in zip(F, F[1:] + F[:1])]; self.assertGreater(min(d), 0.01, n)
            if n != "shot-rocket": self.assertLess(d[-1], 1.1 * max(d[:-1]), n)
    def test_the_orb_fits_its_square_and_glows(self):
        for n in ("orb", "orb-carried"):
            for f in frames(n):
                y, x = np.where(f[..., 3] > 230); self.assertLess(max(np.ptp(x), np.ptp(y)), 96, n); self.assertGreater((lum(f) > 180).mean(), 0.02, n)  # bright seams
                c = f[lum(f) > 180][..., :3].mean(0); self.assertTrue(c[2] > c[0] > c[1], (n, c))  # white-violet
    def test_the_blast_starts_white_grows_and_is_gone_at_the_end(self):
        F = frames("blast-city"); self.assertGreater(F[0][256, 256].min(), 245); self.assertEqual(F[-1][..., 3].max(), 0)
        size = [(f[..., 3] > 40).mean() for f in F]; self.assertGreater(size[10], size[4]); self.assertLess(size[21], 0.05)
        for f in F: self.assertEqual(max(f[0, :, 3].max(), f[-1, :, 3].max(), f[:, 0, 3].max(), f[:, -1, 3].max()), 0)  # its frame never shows
    def test_the_blast_draws_no_ring(self):
        """While the dust stands (frames 10 to 15) its middle is as covered as its border."""
        y, x = np.mgrid[0:512, 0:512] - 255.5; r = np.hypot(x, y)
        for f in frames("blast-city")[10:16]: a = f[..., 3]; self.assertGreater(a[r < 60].mean(), 0.75 * a[(r > 120) & (r < 170)].mean())
    def test_hit_ends_clear(self): self.assertLess(frames("fx-rocket-hit")[-1][..., 3].mean(), 3)
    def test_pointer_leaves_room_for_the_emblem(self):
        m = ORBS["pointers"]; p = frames("pointers", True)[0][m["ay"] - 11:m["ay"] + 11, m["ax"] - 11:m["ax"] + 11]; self.assertGreater(p[..., 3].min(), 250); self.assertLess(p[..., :3].mean(-1).std(), 14)  # calm
        a = frames("pointers")[0][..., 3] > 128; self.assertTrue(a[28, 66]); self.assertFalse(a[14, 60] or a[42, 60])  # the tip points right
if __name__ == "__main__": unittest.main(defaultTest="Orbs")

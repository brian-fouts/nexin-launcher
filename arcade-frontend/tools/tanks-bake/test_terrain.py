"""python -m unittest test_terrain (Pillow + numpy). Checks the terrain pictures and gives the TypeScript port numbers to compare with."""
import unittest
import numpy as np
import terrain_preview as t


class Terrain(unittest.TestCase):
    def test_files_match_their_data(self):
        for name, d in t.INFO.items():
            im = t.PIC[name]; sheet = (d["w"] * d["cols"], d["h"] * d["frames"] // d["cols"]) if d["cols"] > 1 else (d["w"], d["h"])
            self.assertEqual(im.size, sheet, name)

    def test_chance_is_fixed(self):
        self.assertEqual([t.hash_(*a) for a in ((0, 0, 0), (1, 2, 3), (-5, 7, 11), (511, 300, 7))], HASHES)

    def test_shore_joins(self):
        """Every variant crosses a piece's side at the same place, so any two neighbours fit."""
        a = np.asarray(t.PIC["lava-shore"])[..., 3].astype(int); f = lambda v, c: a[v * 64:v * 64 + 64, c * 64:c * 64 + 64]
        for v in range(4):
            for c in range(1, 15):
                for w in range(4):
                    for d in range(1, 15):
                        if (c >> 1 & 1, c >> 3 & 1) == (d & 1, d >> 2 & 1): self.assertLess(np.abs(f(v, c)[:, 63] - f(w, d)[:, 0]).max(), 200, (v, c, w, d))
                        if (c >> 2 & 1, c >> 3 & 1) == (d & 1, d >> 1 & 1): self.assertLess(np.abs(f(v, c)[63] - f(w, d)[0]).max(), 200, (v, c, w, d))

    def test_crust_is_mostly_dark(self):
        k = np.asarray(t.PIC["lava-crust"])[..., 3].mean() / 255; self.assertTrue(.62 < k < .78, k)

    def test_rock_covers_its_tiles(self):
        w = t.World(); full = w.t == t.ROCK; got = np.zeros_like(full); K = t.INFO["rock"]["kinds"]
        for x, y, k, f, s in w.rocks:
            tw, th = (K[k]["th"], K[k]["tw"]) if f else (K[k]["tw"], K[k]["th"]); r = got[y + t.EDGE:y + t.EDGE + max(1, int(th * s)), x + t.EDGE:x + t.EDGE + max(1, int(tw * s))]; r[:] = True
        self.assertTrue((got == full).all())
        for k in K:
            x, y, a, b = k["rect"]; al = np.asarray(t.PIC["rock"].crop((x + 16, y + 16, x + a - 16, y + b - 16)))[..., 3]; self.assertGreater((al > 127).mean(), .9, k["name"])


HASHES = [0, 1051857117, 919820142, 3412642706]

if __name__ == "__main__": unittest.main()

# Unit tests for scripts/art-motion.py's pure parts (plain Python 3, no packages): python3 -I scripts/tests/test_art_motion.py
import importlib.util, os, unittest
spec = importlib.util.spec_from_file_location("art_motion", os.path.join(os.path.dirname(__file__), "..", "art-motion.py"))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

class StripIndices(unittest.TestCase):
    def test_short_clip_keeps_every_frame(self):
        self.assertEqual(m.strip_indices(5), [0, 1, 2, 3, 4])
    def test_long_clip_spans_first_to_last_evenly(self):
        idx = m.strip_indices(46)
        self.assertEqual(len(idx), m.STRIP_FRAMES)
        self.assertEqual((idx[0], idx[-1]), (0, 45))
        gaps = [b - a for a, b in zip(idx, idx[1:])]
        self.assertLessEqual(max(gaps) - min(gaps), 1)

if __name__ == "__main__":
    unittest.main()

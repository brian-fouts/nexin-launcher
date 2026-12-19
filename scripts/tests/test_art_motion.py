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

class FilmSeconds(unittest.TestCase):
    def test_gaits_default_to_three_seconds(self):
        self.assertEqual(m.film_seconds(False), m.GAIT_SECONDS)
    def test_gaits_can_run_a_whole_sway_cycle(self):
        self.assertEqual(m.film_seconds(False, 8.5), 8.5)
    def test_actions_keep_their_cap(self):
        self.assertEqual(m.film_seconds(True, 8.5), m.MAX_ACTION_SECONDS)

class Base(unittest.TestCase):
    """Local by default: live runs spend the CloudFront free allowance (owner 2026-12-16)."""
    def test_default_is_the_local_preview(self):
        self.assertEqual(m.parse_args(["wolf", "/tmp/o"]).base, m.LOCAL)
    def test_live_is_opt_in(self):
        self.assertEqual(m.parse_args(["wolf", "/tmp/o", "--live"]).base, m.LIVE)
    def test_base_overrides(self):
        self.assertEqual(m.parse_args(["wolf", "/tmp/o", "--base", "http://x:1/"]).base, "http://x:1")
    def test_live_and_base_conflict(self):
        with self.assertRaises(SystemExit):
            m.parse_args(["wolf", "/tmp/o", "--live", "--base", "http://x:1"])

class Url(unittest.TestCase):
    def test_plain(self):
        a = m.parse_args(["fang-vampire", "/tmp/o"])
        self.assertEqual(m.menagerie_url(a, "side"), m.LOCAL + "/menagerie?pick=fang-vampire&review=side&detail=high")
    def test_victim(self):
        a = m.parse_args(["fang-vampire", "/tmp/o", "--victim", "stag"])
        self.assertTrue(m.menagerie_url(a, "game").endswith("&review=game&detail=high&victim=stag"))

if __name__ == "__main__":
    unittest.main()

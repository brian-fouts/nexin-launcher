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

class LoopSync(unittest.TestCase):
    """The paused clock froze procedural beasts (the loop stayed on the real clock): the loop is moved onto it."""
    def test_reschedules_the_loop_on_the_installed_clock(self):
        js = m.LOOP_SYNC_JS
        self.assertIn("cancelAnimationFrame(m.raf)", js)
        self.assertIn("requestAnimationFrame(m.loop)", js)
        self.assertIn("m.last = performance.now()", js)
    def test_a_frame_moves_last_on(self):
        self.assertTrue(m.loop_moved(1000.0, 1100.0))
    def test_a_stalled_loop_is_caught(self):
        self.assertFalse(m.loop_moved(1000.0, 1000.0))
        self.assertFalse(m.loop_moved(1000.0, None))
    def test_pages_without_the_loop_pass(self):
        self.assertTrue(m.loop_moved(-1, None))
    def test_sync_retries_then_fails_loudly(self):
        class Clock:
            def run_for(self, ms): pass
        class Page:
            clock = Clock()
            def __init__(self, lasts): self.lasts = list(lasts)
            def evaluate(self, js): return self.lasts.pop(0)
        m.sync_loop(Page([5.0, 5.0, 6.0, 7.0]))  # stalled once, then runs
        with self.assertRaises(RuntimeError):
            m.sync_loop(Page([5.0, 5.0] * 3))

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

class Lead(unittest.TestCase):
    def test_none_by_default(self):
        a = m.parse_args(["fang-vampire", "/tmp/o"])
        self.assertEqual((a.lead_label, a.lead_seconds), (None, 0.0))
    def test_label_and_seconds(self):
        a = m.parse_args(["fang-vampire", "/tmp/o", "--lead", "Sleep:2.5"])
        self.assertEqual((a.lead_label, a.lead_seconds), ("sleep", 2.5))
    def test_label_may_hold_a_colon(self):
        self.assertEqual(m.parse_lead("A: b:1"), ("a: b", 1.0))
    def test_needs_seconds(self):
        with self.assertRaises(SystemExit):
            m.parse_lead("Sleep")

if __name__ == "__main__":
    unittest.main()

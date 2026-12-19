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

class ClipButtons(unittest.TestCase):
    """The Menagerie's Pause toggle sits in the clip row (2026-12-19): filmed as a clip it froze every later take."""
    def test_clips_are_filmed(self):
        for kind in ("gait", "action"):
            self.assertTrue(m.is_clip({"label": "Walk", "kind": kind}))
    def test_page_controls_are_skipped(self):
        self.assertFalse(m.is_clip({"label": "\u23f8 Pause", "kind": "mng-pause"}))
        self.assertFalse(m.is_clip({"label": "Report frame", "kind": "mng-report"}))
        self.assertFalse(m.is_clip({"label": "x", "kind": None}))
    def test_die_revives_with_a_clip_and_the_loop_skips_controls(self):
        src = open(os.path.join(os.path.dirname(__file__), "..", "art-motion.py")).read()
        self.assertNotIn('.mng-buttons button").first.click()', src)
        self.assertIn("if not is_clip(btn):", src)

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
        self.assertIn("m.last = m.clock && m.clock.ms ? m.clock.ms() : performance.now()", js)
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

class Headings(unittest.TestCase):
    """Owner 2026-12-19: the game camera is overhead and offset, and a character can face any way."""
    def test_eight_evenly_from_behind(self):
        self.assertEqual(m.heading_yaws(8), [0, 45, 90, 135, 180, 225, 270, 315])
    def test_other_counts(self):
        self.assertEqual(m.heading_yaws(4), [0, 90, 180, 270])
        self.assertEqual(m.heading_yaws(1), [0])
        with self.assertRaises(SystemExit):
            m.heading_yaws(0)
    def test_names(self):
        self.assertEqual([m.heading_name(y) for y in (0, 90, 180, 270, 315)], ["behind", "right", "front", "left", "behind-left"])
    def test_default_views_are_the_game_camera_all_round_plus_side(self):
        a = m.parse_args(["fang-worker-girl", "/tmp/o"])
        self.assertEqual(a.headings, 8)
        self.assertEqual(a.view_list, [m.view_key(y) for y in m.heading_yaws(8)] + ["side"])
    def test_headings_flag(self):
        a = m.parse_args(["x", "/tmp/o", "--headings", "4", "--views", "side,game,front"])
        self.assertEqual(a.view_list, ["side", "game-000", "game-090", "game-180", "game-270", "front"])
    def test_url_carries_the_yaw(self):
        a = m.parse_args(["fang-worker-girl", "/tmp/o"])
        self.assertEqual(m.menagerie_url(a, "game-135"), m.LOCAL + "/menagerie?pick=fang-worker-girl&review=game&yaw=135&detail=high")

class Settle(unittest.TestCase):
    def test_default_about_a_second(self):
        self.assertEqual(m.parse_args(["x", "/tmp/o"]).settle, m.SETTLE_SECONDS)
        self.assertEqual(m.SETTLE_SECONDS, 1.0)
    def test_flag(self):
        self.assertEqual(m.parse_args(["x", "/tmp/o", "--settle", "2.5"]).settle, 2.5)
    def _film(self, acting_until, until_done, settle=1.0, gait=1.0):
        test = self
        class Shot:
            def screenshot(self, path): pass
        class Clock:
            def __init__(self): self.t = 0.0
            def run_for(self, ms): self.t += ms / 1000
        class Page:
            clock = Clock()
            def locator(self, sel): return Shot()
            def evaluate(self, js): return self.clock.t < acting_until
        page, pressed = Page(), []
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            paths, times = m.record(page, d, "c", 10, until_done, gait, settle, on_done=lambda: pressed.append(page.clock.t))
        return times, pressed
    def test_action_presses_stand_still_when_done_and_films_on(self):
        times, pressed = self._film(acting_until=0.95, until_done=True, settle=1.0)
        self.assertEqual(len(pressed), 1)
        self.assertAlmostEqual(pressed[0], 1.0, places=5)
        self.assertAlmostEqual(times[-1], 2.0, places=5)  # done at 1.0 + 1.0 s into Stand still
    def test_gaits_film_their_length_only(self):
        times, pressed = self._film(acting_until=0, until_done=False, gait=1.0)
        self.assertEqual(pressed, [])
        self.assertAlmostEqual(times[-1], 1.0, places=5)

class Compass(unittest.TestCase):
    def test_rows_per_clip_in_heading_order(self):
        idx = [{"view": v, "clip": "Fill bucket", "slug": "fill-bucket", "paths": [v], "times": [0.0]} for v in ("game-180", "side", "game-000", "game-090")]
        rows = m.compass_rows(idx)
        self.assertEqual(list(rows), ["fill-bucket"])
        clip, r = rows["fill-bucket"]
        self.assertEqual(clip, "Fill bucket")
        self.assertEqual([x[0] for x in r], ["000 behind", "090 right", "180 front"])
    def test_sheet_is_one_image_headings_by_times(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("Pillow not installed")
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            frames = []
            for i in range(20):
                p = os.path.join(d, f"f{i}.png"); Image.new("RGB", (64, 48), (i * 10, 0, 0)).save(p); frames.append(p)
            out = os.path.join(d, "c.png")
            m.make_compass([("000 behind", frames, [i / 15 for i in range(20)])] * 3, out, cols=8, cell=40)
            w, h = Image.open(out).size
            self.assertEqual((w, h), (110 + 8 * 40, 20 + 3 * 40))

if __name__ == "__main__":
    unittest.main()

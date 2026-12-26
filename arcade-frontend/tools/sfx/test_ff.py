"""Tests for the Of Fire and Fang clip recipes (ff_set.py) and their check (check_ff.py). Run: tools/sfx/run.sh test"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_ff as cf  # noqa: E402
import ff_set as fs  # noqa: E402

SR = fs.SR
BRIEF = ("ff_bell ff_bow_loose ff_arrow_wood ff_arrow_body ff_arrow_ground ff_swing ff_hit_body ff_claw ff_hiss ff_feed "
         "ff_hurt ff_fall ff_burn ff_fire_catch ff_fire_loop ff_chop ff_stone ff_water ff_build ff_batter ff_wall_break "
         "ff_bear ff_boar ff_wolf ff_deer ff_amb_day ff_amb_night ff_dawn ff_dusk ff_torch "
         "ff_repair ff_repair_stone ff_bar_break ff_brazier_fall ff_anvil").split()


def test_every_brief_clip_has_a_recipe_and_nothing_else():
    assert sorted(fs.CLIPS) == sorted(BRIEF)


def test_every_layer_uses_a_credited_source_and_every_source_is_used():
    used = {layer[0] for _, _, layers, _ in fs.CLIPS.values() for layer in layers}
    assert used == set(fs.SOURCES)


def test_loops_are_the_brief_loops_and_at_most_20s():
    loops = {n for n, c in fs.CLIPS.items() if c[1]}
    assert loops == {"ff_burn", "ff_fire_loop", "ff_torch", "ff_amb_day", "ff_amb_night"}
    assert all(fs.CLIPS[n][0] <= 20 for n in loops)
    assert all(fs.CLIPS[n][0] <= 6.5 for n in fs.CLIPS if n not in loops)


def test_no_shared_or_banned_file_names():
    for n in fs.CLIPS:
        assert n.startswith("ff_")
        assert not any(b in n for b in ("thud", "boom", "groan", "whoosh", "zap"))


def test_seam_check_accepts_a_cyclic_signal_and_rejects_a_jump():
    t = np.arange(SR) / SR
    cyc = 0.3 * np.sin(2 * np.pi * 5 * t) + 0.01 * np.sin(2 * np.pi * 700 * t)
    assert cf.seam_ok(cyc)
    assert not cf.seam_ok(np.concatenate([cyc[: SR // 4], cyc[SR // 2:]]) + np.linspace(0, 0.5, SR * 3 // 4))


def test_tune_semis_moves_a_partial_onto_a_minor_pentatonic():
    t = np.arange(SR // 2) / SR
    x = np.sin(2 * np.pi * 452.0 * t)  # between A4 (440) and A#4
    s = fs.tune_semis(x)
    assert abs((69 + 12 * np.log2(452 / 440) + s) - 69) < 0.01


def test_loop_render_wraps_without_a_seam():
    rng = np.random.default_rng(1)
    k = int(fs.XF * SR)
    body = int(2.0 * SR)
    mix = np.convolve(rng.standard_normal(body + k), np.ones(40) / 40, mode="same")
    t = np.arange(k) / k
    head = mix[:k] * np.sin(0.5 * np.pi * t) + mix[body:body + k] * np.cos(0.5 * np.pi * t)
    out = np.concatenate([head, mix[k:body]])
    assert len(out) == body and cf.seam_ok(out)


def test_problems_skip_edges_for_loops_but_not_for_one_shots():
    m = {"len": 1.0, "lufs": -20.0, "peak": -4.0, "attack": 1.0, "first": 0.5, "tail": -10.0, "hf": 0.01,
         "flat": 0.5, "cents": 0.0, "seam": True}
    assert cf.problems(dict(m), "ff_torch") == []
    assert set(cf.problems(dict(m), "ff_swing")) >= {"attack", "first", "tail"}
    assert "seam" in cf.problems(dict(m, seam=False), "ff_torch")


def test_only_the_bell_is_held_to_scale_and_flatness():
    m = {"len": 1.0, "lufs": -20.0, "peak": -4.0, "attack": 30.0, "first": 0.0, "tail": -90.0, "hf": 0.01,
         "flat": 0.5, "cents": 40.0, "seam": True}
    assert cf.problems(dict(m, len=0.5), "ff_hiss") == []
    assert set(cf.problems(dict(m, len=3.0), "ff_bell")) == {"flat", "scale"}


def test_no_voice_or_breath_in_the_feed():
    assert {layer[0] for layer in fs.CLIPS["ff_feed"][2]} == {334219, 860331}  # cloth and a dog lapping
    assert not any("male" in title.lower().split() for _, title in fs.SOURCES.values())


def test_repair_clips_keep_the_brief_lengths_and_land_with_the_picture():
    want = {"ff_feed": (1.0, 1.4), "ff_repair": (0.3, 0.5), "ff_repair_stone": (0.3, 0.5),
            "ff_bar_break": (0.9, 1.3), "ff_brazier_fall": (0.9, 1.3)}
    for name, (lo, hi) in want.items():
        assert lo <= fs.CLIPS[name][0] <= hi, name
    ats = {n: [layer[3] for layer in fs.CLIPS[n][2]] for n in ("ff_bar_break", "ff_brazier_fall")}
    assert ats["ff_bar_break"][0] == 0 and abs(ats["ff_bar_break"][1] - 0.3) < 0.03 and abs(ats["ff_bar_break"][2] - 0.48) < 0.03
    assert abs(ats["ff_brazier_fall"][1] - 0.45) < 0.03  # the bowl lands


def test_the_anvil_is_one_short_low_dead_blow():
    """Skills brief 12, measured on the shipped file: 0.25-0.45 s, the hit in the first 10 ms, down 20 dB within 0.15 s,
    strongest frequency under 400 Hz, at most 5% above 2 kHz, and what is left after 0.15 s is far under the blow."""
    x = fs.decode(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../public/sfx/ff_anvil.mp3"))
    m = cf.measure(x, "ff_anvil")
    assert cf.problems(m, "ff_anvil") == []
    assert 0.25 <= m["len"] <= 0.45 and m["hit_ms"] <= 10 and m["freq"] < 400
    n = int(0.01 * SR)
    env = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, mode="same"))
    k = int(env.argmax())
    assert env[k + int(0.15 * SR):].max() <= env[k] / 10
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    assert p[f > 2000].sum() <= 0.05 * p.sum()

    def tone(a, b):  # the strongest single frequency in a window
        y = x[int(a * SR):int(b * SR)]
        return np.abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 15)).max() / len(y)
    assert tone(0.15, 0.25) <= 0.3 * tone(0, 0.1)  # no tone outlives the thud
    assert m["ring_db"] <= 15 and m["ring_share"] <= 0.30  # from 0.06 s on, above 400 Hz


def test_a_blow_that_rings_on_is_refused():
    """The first ff_anvil had a 1,840 Hz tone standing 32 dB over its neighbours from 0.06 s, then 800 and 1,044 Hz."""
    t = np.arange(int(0.36 * SR)) / SR
    thud = np.random.default_rng(3).normal(size=len(t)) * np.exp(-t / 0.03)
    over, share = cf.ring(thud)
    assert over < 15 and share < 0.30
    over, share = cf.ring(thud + 0.05 * np.sin(2 * np.pi * 1840 * t) * np.exp(-t / 0.1))
    assert over > 15 and share > 0.30
    m = {"len": 0.36, "lufs": -20.0, "peak": -4.0, "attack": 8.0, "hit_ms": 6.0, "first": 0.001, "tail": -90.0, "hf": 0.0,
         "flat": 0.0, "cents": 0.0, "seam": True, "ring_db": 32.0, "ring_share": 0.1}
    assert cf.problems(m, "ff_anvil") == ["ring"]


def test_a_blow_on_a_contact_frame_may_not_start_late():
    m = {"len": 0.36, "lufs": -20.0, "peak": -4.0, "attack": 8.0, "hit_ms": 6.0, "first": 0.001, "tail": -90.0, "hf": 0.0,
         "flat": 0.0, "cents": 0.0, "seam": True}
    assert cf.problems(dict(m), "ff_anvil") == []
    assert cf.problems(dict(m, hit_ms=30.0), "ff_anvil") == ["attack"]

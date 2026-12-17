"""Tests for check_soft.py's measurements and for soft_set.py's clip table (run: tools/sfx/run.sh test)."""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_soft as cs  # noqa: E402
import soft_set as ss  # noqa: E402

SR = cs.SR


def tone(hz, dur=0.5, amp=0.5, atk=0.03):
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(t / atk, 1.0) if atk else np.ones_like(t)
    rel = np.clip((dur - t) / 0.05, 0, 1)
    return amp * np.sin(2 * np.pi * hz * t) * env * rel


def test_full_scale_1k_sine_reads_about_minus_3_lufs():
    # BS.1770: a 0 dBFS 997 Hz sine in one channel reads -3.01 LKFS
    t = np.arange(SR) / SR
    assert abs(cs.momentary_lufs(np.sin(2 * np.pi * 997 * t)) - (-3.01)) < 0.1


def test_short_clips_are_padded_to_400ms():
    x = tone(440, 0.2)
    padded = np.concatenate([x, np.zeros(int(0.2 * SR))])
    assert abs(cs.momentary_lufs(x) - cs.momentary_lufs(padded)) < 0.01


def test_attack_tracks_the_fade_in():
    assert cs.attack_ms(tone(440, atk=0.0)) < 5
    assert cs.attack_ms(tone(440, atk=0.05)) > 30


def test_hf_ratio_and_flatness_split_tones_from_noise():
    rng = np.random.default_rng(1)
    noise = rng.standard_normal(SR) * 0.1
    assert cs.hf_ratio(tone(440)) < 0.01
    assert cs.hf_ratio(noise) > 0.5
    assert cs.flatness(tone(440)) < 0.05
    assert cs.flatness(noise) > 0.5


def test_strongest_partial_and_scale_distance():
    f = cs.strongest_partial(tone(293.66, amp=0.3) + tone(587.33, amp=0.1))
    assert abs(f - 293.66) < 1
    note, cents = cs.scale_cents(293.66, cs.SCALES["skimmer"])
    assert note == "D4" and abs(cents) < 1
    note, cents = cs.scale_cents(440 * 2 ** (1 / 12), cs.SCALES["ice"])  # A#4 is off C major pentatonic
    assert abs(cents) > 25


def test_problems_flags_each_target():
    good = {"len": 0.5, "lufs": -20, "peak": -6, "attack": 20, "first": 0.0, "tail": -90, "hf": 0.01,
            "flat": 0.05, "cents": 3}
    assert cs.problems(good, "T", 0.6) == []
    for key, val, flag in [("lufs", -25, "lufs"), ("peak", -2, "peak"), ("peak", -40, "peak"),
                           ("attack", 3, "attack"), ("first", 0.01, "first"), ("tail", -40, "tail"),
                           ("hf", 0.2, "hf"), ("flat", 0.3, "flat"), ("cents", 40, "scale"), ("len", 0.9, "length")]:
        assert flag in cs.problems({**good, key: val}, "T", 0.6)
    assert cs.problems({**good, "flat": 0.3, "cents": 40}, "N", 0.6) == []
    assert cs.problems(good, "T", 0.6, {"codec": "mp3", "channels": 2, "rate": SR, "kbps": 96}) == ["format"]
    assert cs.problems(good, "T", 0.6, size=50 * 1024) == ["size"]


def test_every_brief_clip_has_a_recipe_from_recorded_sources():
    assert set(ss.CLIPS) == set(cs.CLIPS)
    for name, (length, layers, _) in ss.CLIPS.items():
        assert length <= cs.CLIPS[name][2], name
        for src, to, *_ in layers:
            assert src in ss.FILES, (name, src)
            assert ss.vcsl_path(src).endswith(".wav")
            if to is not None:
                sounding = ss.FILES[src][1]
                assert sounding is not None, (name, src)
                assert abs(ss.midi(to) - ss.midi(sounding)) <= 7, (name, src, to)  # small shifts keep the timbre
                assert ss.midi(to) % 12 in cs.SCALES[cs.CLIPS[name][0]], (name, to)  # every note on the game's scale


def test_detune_is_measured_from_the_recording():
    x = tone(ss.note_hz("A4") * 2 ** (0.3 / 12), dur=0.6)
    assert abs(ss.detune_semis(x, "A4") - 0.3) < 0.02
    try:
        ss.detune_semis(tone(ss.note_hz("C5"), dur=0.6), "A4")
        raise AssertionError("a C is not an A")
    except ValueError:
        pass

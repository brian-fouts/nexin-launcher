"""Tests for chonk_set.py's bounce split. Run: tools/sfx/run.sh test"""
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chonk_set as cs  # noqa: E402

SR = cs.SR


def burst(dur, amp=0.5, seed=0):
    t = np.arange(int(dur * SR)) / SR
    return amp * np.random.default_rng(seed).uniform(-1, 1, len(t)) * np.exp(-t / (dur / 4))


def quiet(dur):
    return np.zeros(int(dur * SR))


def test_three_hits_with_quiet_between_split_into_three_in_order():
    x = np.concatenate([quiet(0.05), burst(0.5, 0.5, 1), quiet(0.6), burst(0.4, 0.4, 2), quiet(0.3), burst(0.5, 0.3, 3)])
    parts = cs.split(x, 3)
    assert len(parts) == 3
    assert sum(len(p) for p in parts) == len(x)  # nothing lost: cuts sit in the quiet
    assert [round(np.abs(p).max(), 1) for p in parts] == [0.5, 0.4, 0.3]


def test_short_dips_inside_one_hit_do_not_split_it():
    hit = np.concatenate([burst(0.2, 0.5, 1), quiet(0.05), burst(0.2, 0.5, 2)])  # a rattle: 50 ms dip < 150 ms gap
    x = np.concatenate([hit, quiet(0.5), burst(0.3, 0.5, 3), quiet(0.5), burst(0.3, 0.5, 4)])
    assert len(cs.split(x, 3)) == 3


def test_too_few_hits_raises():
    with pytest.raises(ValueError):
        cs.split(np.concatenate([burst(0.3), quiet(0.5), burst(0.3)]), 3)


def test_every_clip_names_an_epidemic_download():
    assert all(src.startswith("ES_") and src.endswith(" - Epidemic Sound.wav") for src in [*cs.CLIPS.values(), cs.BOUNCE])


def test_wanted_builds_everything_by_default_and_only_named_clips_otherwise():
    assert cs.wanted([])[:3] == ["chonk_throw", "chonk_hooked", "chonk_death"]
    assert len(cs.wanted([])) == len(cs.CLIPS) + cs.BOUNCES + len(cs.LAYERED) + 1  # + chonk_headshot
    assert cs.wanted(["chonk_death", "chonk_hooked"]) == ["chonk_hooked", "chonk_death"]
    with pytest.raises(ValueError):
        cs.wanted(["chonk_nope"])


def test_headshot_keeps_one_whole_take_and_drops_the_rumble():
    t = np.arange(12 * SR) / SR
    say = lambda at: ((t >= at) & (t < at + 1.9)) * 0.5 * np.sin(2 * np.pi * 130 * t)
    x = cs.headshot(say(0.7) + say(5.9) + 0.2 * np.sin(2 * np.pi * 20 * t))
    assert len(x) == int(2.70 * SR) - int(0.55 * SR)
    lead, voice, tail = x[:int(0.1 * SR)], x[int(0.3 * SR):int(1.8 * SR)], x[-int(0.05 * SR):]
    assert np.sqrt((voice ** 2).mean()) > 0.3  # the take is all there ...
    assert max(np.abs(lead).max(), np.abs(tail).max()) < 0.05  # ... quiet around it, no second take, no rumble


# step 10 (docs/art/chonk-sounds.md): the layered set
NEW = ["chonk_catch1", "chonk_catch2", "chonk_save", "chonk_snag", "chonk_snack", "chonk_buy", "chonk_bite"]


def test_every_step_10_clip_has_a_recipe_from_named_epidemic_sources():
    assert sorted(cs.LAYERED) == sorted(NEW)
    for name, r in cs.LAYERED.items():
        assert r["layers"], name
        for key, a, b, rate, lp, g, at in r["layers"]:
            assert key in cs.SOURCES, (name, key)
            assert 0.3 <= rate <= 1.0, (name, key)  # slowed for weight, never sped up
            assert b is None or b > a
        assert 6000 <= r["lp"] <= 8000, name  # the edge stays (round 1 review: 6-8 kHz) ...
        assert 60 <= r.get("hp", cs.HP_HZ) <= 80, name  # ... and nothing a laptop can't play
        for lo, hi, db in r.get("eq", ()):
            if hi is None:
                assert db <= 3, name  # the top is never pushed: at most 10 % above 3 kHz


def test_no_cartoon_or_synth_source():  # banned names: src/bannedSounds.test.ts scans this folder
    for title in cs.SOURCES.values():
        low = title.lower()
        for bad in ("cartoon", "boing", "spring", "designed", "synth"):
            assert bad not in low, title


def test_layers_start_together_so_a_catch_is_one_moment():
    for name in ("chonk_catch1", "chonk_catch2"):
        starts = [at for *_, at in cs.LAYERED[name]["layers"]]
        assert min(starts) == 0
        chomp = [at for key, *_, at in cs.LAYERED[name]["layers"] if key in ("crunch", "crush")]
        assert chomp and all(0.05 <= t <= 0.12 for t in chomp)  # the bone chomp 50-120 ms in


def test_build_layered_mixes_filters_and_caps_the_length():
    rng = np.random.default_rng(0)
    noise = rng.uniform(-0.5, 0.5, 3 * SR)
    x = cs.build_layered("chonk_catch1", lambda k: noise)
    assert len(x) <= int(1.6 * SR)
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    assert p[f < 50].sum() / p.sum() < 0.01  # the high-pass: no rumble
    assert p[f > 10000].sum() / p.sum() < 0.01  # the low-pass


def test_layer_filters():
    rng = np.random.default_rng(3)
    x = rng.uniform(-0.5, 0.5, SR)
    f = np.fft.rfftfreq(SR, 1 / SR)
    share = lambda y, a, b: (np.abs(np.fft.rfft(y)) ** 2)[(f >= a) & (f < b)].sum() / (np.abs(np.fft.rfft(y)) ** 2).sum()
    assert share(cs.filt(x, 1000), 0, 1500) > 0.95
    assert share(cs.filt(x, ("hp", 2000)), 1500, SR) > 0.95
    assert share(cs.filt(x, ("bp", 500, 2000)), 300, 3000) > 0.9
    y = cs.layer(x, 0, 0.5, 1.0, None)
    assert y[0] == 0 and abs(y[-1]) < 1e-9  # faded at both cuts: no clicks


def test_eq_turns_a_band_up_or_down():
    rng = np.random.default_rng(4)
    x = rng.uniform(-0.5, 0.5, SR)
    f = np.fft.rfftfreq(SR, 1 / SR)
    e = lambda y, a, b: (np.abs(np.fft.rfft(y)) ** 2)[(f >= a) & (f < b)].sum()
    y = cs.eq(x, [(3000, None, -10), (250, 500, 9)])
    assert e(y, 6000, 20000) < e(x, 6000, 20000) * 0.2
    assert e(y, 300, 450) > e(x, 300, 450) * 4


def test_trim_ends_keeps_the_decay_and_drops_a_late_blip():
    t = np.arange(int(1.0 * SR)) / SR
    x = np.random.default_rng(5).uniform(-1, 1, len(t)) * np.exp(-t / 0.05)
    x[:int(0.01 * SR)] = 0
    x[int(0.9 * SR):int(0.91 * SR)] += 0.003  # a stray blip long after the decay died
    y = cs.trim_ends(x)
    assert 0.2 < len(y) / SR < 0.6  # follows the decay well past -45 dB, but stops before the blip
    z = cs.trim_ends(x[int(0.01 * SR):])  # starts at once: padded, so the first sample is silence
    assert np.all(z[:int(0.01 * SR)] == 0)


def test_thin_measures_a_low_thud_as_full_and_a_tick_as_thin():
    t = np.arange(int(0.6 * SR)) / SR
    thud = np.sin(2 * np.pi * 80 * t) * np.exp(-t / 0.15) + 0.05 * np.random.default_rng(1).uniform(-1, 1, len(t)) * np.exp(-t / 0.1)
    m = cs.thin(thud)
    assert m["body"] >= 0.25 and m["centroid"] < 1000 and m["low"] > 20
    tick = np.zeros(int(0.3 * SR))
    tick[:200] = np.random.default_rng(2).uniform(-1, 1, 200)
    m = cs.thin(tick)
    assert m["body"] < 0.05 and m["high"] > 10

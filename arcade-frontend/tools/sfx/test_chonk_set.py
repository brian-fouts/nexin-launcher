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
    assert len(cs.wanted([])) == len(cs.CLIPS) + cs.BOUNCES + len(cs.LAYERED)
    assert cs.wanted(["chonk_death", "chonk_hooked"]) == ["chonk_hooked", "chonk_death"]
    with pytest.raises(ValueError):
        cs.wanted(["chonk_nope"])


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
        assert r["lp"] <= 3000, name  # nothing thin on top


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


def test_build_layered_mixes_low_passes_and_caps_the_length():
    rng = np.random.default_rng(0)
    noise = rng.uniform(-0.5, 0.5, 3 * SR)
    x = cs.build_layered("chonk_catch1", lambda k: noise)
    assert len(x) <= int(1.6 * SR)
    t = cs.thin(x)
    assert t["high"] < 5  # white noise in, almost nothing above 3 kHz out


def test_thin_measures_a_low_thud_as_full_and_a_tick_as_thin():
    t = np.arange(int(0.6 * SR)) / SR
    thud = np.sin(2 * np.pi * 80 * t) * np.exp(-t / 0.15) + 0.05 * np.random.default_rng(1).uniform(-1, 1, len(t)) * np.exp(-t / 0.1)
    m = cs.thin(thud)
    assert m["body"] >= 0.25 and m["centroid"] < 1000 and m["low"] > 20
    tick = np.zeros(int(0.3 * SR))
    tick[:200] = np.random.default_rng(2).uniform(-1, 1, 200)
    m = cs.thin(tick)
    assert m["body"] < 0.05 and m["high"] > 10

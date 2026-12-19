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
    assert len(cs.wanted([])) == len(cs.CLIPS) + cs.BOUNCES
    assert cs.wanted(["chonk_death", "chonk_hooked"]) == ["chonk_hooked", "chonk_death"]
    with pytest.raises(ValueError):
        cs.wanted(["chonk_nope"])

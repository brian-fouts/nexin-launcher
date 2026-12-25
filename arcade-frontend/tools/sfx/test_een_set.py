"""Tests for een_set.py and the shipped een_call.mp3 (owner 7a98f1dd: it must say "een" in Dutch). Run: tools/sfx/run.sh test"""
import os
import sys

import numpy as np
import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import een_set as es  # noqa: E402

SR = es.SR
CALL = os.path.join(HERE, "../../public/sfx/een_call.mp3")


def band(x, lo, hi):
    p = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return 10 * np.log10(p[(f >= lo) & (f < hi)].sum() + 1e-20)


def voiced(x):
    """From the first to the last sample above -40 dB of the peak."""
    on = np.nonzero(np.abs(x) > 0.01 * np.abs(x).max())[0]
    return x[on[0]:on[-1] + 1]


def test_the_window_keeps_only_the_first_word():
    x = np.arange(SR, dtype=float)
    assert len(es.window("een_call", x)) == int(0.597 * SR)
    assert len(es.window("een_catch", x)) == SR


def test_an_unknown_clip_is_an_error(tmp_path):
    with pytest.raises(ValueError):
        es.main("/nowhere", str(tmp_path), ["een_nope"])


def test_een_call_is_not_from_epidemic():
    assert es.CLIPS["een_call"] == "Nl-een-tweecombinatie.ogg"


def test_the_shipped_call_is_a_dutch_een_not_an_english_one():
    x = voiced(es.decode(CALL))
    assert 0.24 < len(x) / SR < 0.35  # one short syllable, no second word
    vowel = x[int(0.04 * SR):int(0.13 * SR)]
    # /e:/ has its second formant near 2.1 kHz and nothing near 1.1 kHz; the vowel of "one" (and "un") is the reverse
    assert band(vowel, 1900, 2700) > band(vowel, 800, 1500) + 6
    n = x[int(0.17 * SR):int(0.23 * SR)]  # the closing n: still voiced, its energy in the low nasal murmur
    assert band(n, 80, 400) > band(n, 800, 5000) + 15
    assert np.sqrt((n ** 2).mean()) > 0.15 * np.sqrt((vowel ** 2).mean())
    end = x[-int(0.03 * SR):]  # and no t burst after it
    assert band(end, 2500, 8000) < band(vowel, 2500, 8000) - 20


def test_the_call_is_a_low_natural_voice_at_the_folder_level():
    x = es.decode(CALL)
    assert 90 < es.pitch(x) < 160
    assert abs(es.momentary_lufs(x) - es.LUFS) < 1.5

"""Builds Chonk Sticks' owner-picked Epidemic sounds (owner 2026-12-19): hook throw, death, bounce (x3), revive.

Run: RAW_DIR=<folder with the Epidemic WAVs> tools/sfx/run.sh chonk-build OUT_DIR
OUT_DIR is a scratch folder, never public/sfx: Epidemic files are never in git (public repo). Move the results to
private-sfx/arcade/ at the main checkout's root (docs/art/README.md "Epidemic files: private-sfx").
Sources (Epidemic Sound (subscription); raw downloads stay out of git):
  chonk_throw        "Chains, Handle, Heavy Chain, Lay Down On Ground" (fa72c200-eb8a-49f8-a700-da28879ad2a5)
  chonk_death        "Creatures, Monster, Monster Vocal, Screams 07" (2e31624d-a16a-477b-8896-7f27b0488123)
  chonk_bounce1..3   "Metal, Impact, Impact, Metal, Ladder, New" (833dd209-f9e3-4f06-9ab6-f4f0fcc5b92b): the file holds
                     three impacts; split at the silences between them, one clip each
  chonk_revive       "Magic, Angelic, Healing Spell, Buff, Positive, Cast 03" (9cbefa67-43a8-4f01-bbd5-d05d0c6932c6)
Edits: as een_set.py (mono, silence trimmed, short fades, -20 LUFS momentary max, soft limit at -3 dBFS, 64 kbps MP3).
No pitch or speed change.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_soft import SR, decode  # noqa: E402
from een_set import shape, trim  # noqa: E402
from ff_set import encode  # noqa: E402

CLIPS = {
    "chonk_throw": "ES_Chains, Handle, Heavy Chain, Lay Down On Ground - Epidemic Sound.wav",
    "chonk_death": "ES_Creatures, Monster, Monster Vocal, Screams 07 - Epidemic Sound.wav",
    "chonk_revive": "ES_Magic, Angelic, Healing Spell, Buff, Positive, Cast 03 - Epidemic Sound.wav",
}
BOUNCE = "ES_Metal, Impact, Impact, Metal, Ladder, New - Epidemic Sound.wav"
BOUNCES = 3
GAP_S, SPLIT_GATE_DB = 0.15, -40.0  # a split needs this much quiet (below the gate, relative to the peak) between hits


def split(x, n, gap=GAP_S, gate_db=SPLIT_GATE_DB, fs=SR):
    """Cuts x at its quiet stretches (>= gap s below gate_db of the peak) into sounding parts; returns the n loudest,
    in time order. Raises if fewer than n parts are found."""
    env = np.convolve(np.abs(x), np.ones(int(0.01 * fs)) / int(0.01 * fs), mode="same")
    loud = env > 10 ** (gate_db / 20) * np.abs(x).max()
    idx = np.nonzero(loud)[0]
    if len(idx) == 0:
        raise ValueError("silent input")
    parts, start, prev = [], idx[0], idx[0]
    for i in idx[1:]:
        if i - prev > gap * fs:
            parts.append((start, prev + 1))
            start = i
        prev = i
    parts.append((start, prev + 1))
    if len(parts) < n:
        raise ValueError(f"found {len(parts)} parts, need {n}")
    keep = sorted(sorted(parts, key=lambda p: -np.abs(x[p[0]:p[1]]).max())[:n])
    # each cut runs from midway through the quiet before it to midway through the quiet after (keeps the tails)
    out = []
    for k, (a, b) in enumerate(keep):
        lo = 0 if k == 0 else (keep[k - 1][1] + a) // 2
        hi = len(x) if k == len(keep) - 1 else (b + keep[k + 1][0]) // 2
        out.append(x[lo:hi])
    return out


def main(raw, out):
    os.makedirs(out, exist_ok=True)
    clips = {name: decode(os.path.join(raw, src)) for name, src in CLIPS.items()}
    for i, part in enumerate(split(decode(os.path.join(raw, BOUNCE)), BOUNCES), 1):
        clips[f"chonk_bounce{i}"] = part
    for name, x in clips.items():
        x = shape(trim(x))
        encode(x, os.path.join(out, name + ".mp3"), 64)
        print(f"{name}: {len(x) / SR:.2f} s, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

"""Builds Chonk Sticks' owner-picked Epidemic sounds (owner 2026-12-19): hook throw, hooked, death, bounce (x3), revive.

Run: RAW_DIR=<folder with the Epidemic WAVs> tools/sfx/run.sh chonk-build OUT_DIR [clip...]
(clips named: only those are built, so a swapped pick needs only its own WAV)
OUT_DIR is a scratch folder, never public/sfx: Epidemic files are never in git (public repo). Move the results to
private-sfx/arcade/ at the main checkout's root (docs/art/README.md "Epidemic files: private-sfx").
Sources (Epidemic Sound (subscription); raw downloads stay out of git):
  chonk_throw        "Chains, Handle, Heavy Chain, Lay Down On Ground" (fa72c200-eb8a-49f8-a700-da28879ad2a5)
  chonk_hooked       "Gore, Splat, Horror, Guts, Flesh, Blood, Squelch, Splat" (6a1d0802-48ae-4ad2-9778-906da9f3fb6e)
  chonk_death        "Creatures, Monster, Deep Close Breath" (7b5178f8-0b50-483d-b26b-7011b98a19be; owner 2026-12-19,
                     replaced "Monster Vocal, Screams 07")
  chonk_bounce1..3   "Metal, Impact, Impact, Metal, Ladder, New" (833dd209-f9e3-4f06-9ab6-f4f0fcc5b92b): the file holds
                     three impacts; split at the silences between them, one clip each
  chonk_revive       "Magic, Angelic, Healing Spell, Buff, Positive, Cast 03" (9cbefa67-43a8-4f01-bbd5-d05d0c6932c6)
Edits: as een_set.py (mono, silence trimmed, short fades, -20 LUFS momentary max, soft limit at -3 dBFS, 64 kbps MP3).
No pitch or speed change for those.

Step 10 (docs/art/chonk-sounds.md, 2026-12-20): chonk_catch1/2, chonk_save, chonk_snag, chonk_snack, chonk_buy and
chonk_bite are LAYERED from the Epidemic recordings in SOURCES (titles and ids there): each layer is cut, slowed (lower
pitch, more weight), low-passed, levelled and placed in time; the mix is low-passed, high-passed at 35 Hz, trimmed and
capped (catch 1.6 s, the rest 1.2 s), then shaped as above. No synthesis: every sample comes from a recording.
"""
import os
import sys

from fractions import Fraction

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_soft import SR, decode  # noqa: E402
from een_set import shape, trim  # noqa: E402
from ff_set import encode  # noqa: E402

CLIPS = {
    "chonk_throw": "ES_Chains, Handle, Heavy Chain, Lay Down On Ground - Epidemic Sound.wav",
    "chonk_hooked": "ES_Gore, Splat, Horror, Guts, Flesh, Blood, Squelch, Splat - Epidemic Sound.wav",
    "chonk_death": "ES_Creatures, Monster, Deep Close Breath - Epidemic Sound.wav",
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


# Step 10 (docs/art/chonk-sounds.md, 2026-12-20): layered clips, each mixed from Epidemic recordings into one file.
# A layer: (source key, cut start s, cut end s or None, rate (< 1 = slower and lower, for weight), low-pass Hz or None,
# gain dB, where it starts in the mix s). The whole mix is low-passed at "lp" Hz (heavy and low: nothing thin on top)
# and high-passed at 35 Hz (no rumble the speakers can't play), then mastered like the picks above.
SOURCES = {
    "stab": "Gore, Stab, Impact, Flesh, Hard, Deep, Dry",  # f70838d5-6cd5-425f-b191-58f21dc1acd7
    "stab2": "Gore, Stab, Impact, Bones, Flesh, Dry, Short 01",  # 32a87387-9c65-4718-b8f0-a2073daa592f
    "steel": "Metal, Impact, Steel, Whack",  # be344037-f477-4e32-a104-f0d533f315f9
    "squelch": "Gore, Splat, Horror, Guts, Flesh, Blood, Squelch, Splat",  # 6a1d0802 (chonk_hooked's source)
    "crunch": "Gore, Bone, Crush, Crunch",  # a2632461-482b-438b-84fb-479336d5930c
    "crush": "Gore, Bone, Break, Crush",  # 98849284-7bd6-4013-b427-b1f170571bd0
    "drip": "Gore, Splat, Dripping, Splatter, Long, Bloody Flesh, Guts 07",  # 0c5866b2-f4e1-4034-8de1-787cde2a9772
    "chain_drop": "Chains, Impact, Drop Chain To Ground",  # 9ab6ba25-187a-433a-aa08-9991b83a91f9
    "chain_soft": "Chains, Impact, Soft, Medium, Drop On Ground",  # f8825145-40a4-4a71-a506-0de809f6059b
    "thump_rattle": "Wood, Impact, Thump, With Metal Rattle 01",  # 73f460e0-d93f-414f-b870-f0c205ecc611
    "bag": "Objects, Bag, Backpack, Small, Full, Heavy, Down On Ground",  # cfca70c3-9a77-435d-afc4-563f84f9b78b
    "monster_bite": "Creatures, Monster, Gore, Bloody Bite, Chew, Meat, Bone, Teeth, Drip 01",  # b4e06bd0-fa0d-48df-acc0-87ff40a6d4ff
    "pouch": "Objects, Coin, Pouch, Leather, Drop, Full",  # 9aee28ac-1ed7-4f12-8ec6-7e36d3b2739e
    "pouch_carpet": "Objects, Coin, Money Pouch With Coins In, Drop On Carpeted Floor 01",  # 2a1bca69-bf52-472f-b4f8-3c01ff534c9f
    "block": "Rocks, Movement, Cement Block, Scratch, Impact",  # 18233814-50f7-46ad-b81d-f34174f79db0
    "axe_rock": "Rocks, Impact, Small, Axe, Hit",  # a1032d1d-eea1-4f77-8730-1a743988f31c
}
LAYERED = {
    # the catch: iron hook in (a steel whack slowed to a dull clank + a deep flesh stab + a heavy sack thud + a cement
    # block's low impact), the hooked squelch under it, the bone chomp 80-100 ms in, a wet drip/spatter for the tail
    "chonk_catch1": {"lp": 1600, "layers": [
        ("steel", 0, 0.5, 0.5, 2000, -7, 0), ("stab", 0, 0.4, 0.65, None, 0, 0), ("bag", 0, 0.3, 0.75, None, 4, 0),
        ("block", 1.0, 1.55, 0.8, None, 1, 0), ("squelch", 0, 0.55, 0.7, None, -3, 0.01),
        ("crunch", 0.03, 0.6, 0.65, None, -3, 0.08), ("drip", 0.2, 1.07, 0.75, None, -9, 0.45)]},
    "chonk_catch2": {"lp": 1700, "layers": [  # the other take: a second stab, the bone-break crush, the drip's start
        ("steel", 0, 0.5, 0.45, 2000, -7, 0), ("stab2", 0, 0.3, 0.65, None, 0, 0), ("bag", 0, 0.3, 0.65, None, 3, 0),
        ("thump_rattle", 0, 0.25, 0.75, 1200, -2, 0), ("squelch", 0, 0.55, 0.7, None, -4, 0.01),
        ("crush", 0.12, 0.6, 0.7, None, -3, 0.1), ("drip", 0.0, 0.8, 0.75, None, -9, 0.45)]},
    # a caught chonk dropped: a dull iron thunk (wood thump with a metal rattle), then a chain dropping, a wet touch
    "chonk_save": {"lp": 2500, "layers": [
        ("thump_rattle", 0, 0.5, 0.8, None, 0, 0), ("chain_soft", 0.06, 0.97, 0.65, None, -2, 0.03),
        ("drip", 0.2, 0.8, 0.8, None, -14, 0.1)]},
    # the hook thuds into a sack/crate (a heavy bag down, a thump with a metal rattle, the steel low), a chain jerk after
    "chonk_snag": {"lp": 2500, "layers": [
        ("bag", 0, 0.3, 0.75, None, 0, 0), ("steel", 0, 0.3, 0.5, 1500, -10, 0), ("thump_rattle", 0, 0.5, 0.9, None, -3, 0),
        ("chain_drop", 0.03, 0.4, 0.7, None, -6, 0.18)]},
    # a big creature's bite and crunch (the monster bite's second take), a low thud under it, a low wet swallow after
    "chonk_snack": {"lp": 1800, "layers": [
        ("monster_bite", 2.2, 3.25, 0.75, None, 0, 0), ("bag", 0, 0.3, 0.75, None, -4, 0),
        ("squelch", 0.1, 0.55, 0.6, 1200, -10, 0.35)]},
    # a full leather coin purse dropped (two takes), a low wooden thump under it; low-passed so no coin clinks ring
    "chonk_buy": {"lp": 2000, "layers": [
        ("pouch", 0.2, 0.7, 0.75, None, 0, 0), ("pouch_carpet", 0.05, 0.6, 0.8, None, -2, 0),
        ("thump_rattle", 0, 0.3, 0.9, 900, -6, 0)]},
    # an iron claw bites stone: a cement block's scratch and impact, a small axe on rock (slowed), the steel low under it
    "chonk_bite": {"lp": 2800, "layers": [
        ("block", 0.05, 1.0, 1.0, None, 0, 0), ("axe_rock", 0, 0.4, 0.6, 2500, -4, 0), ("steel", 0, 0.3, 0.45, None, -12, 0)]},
}
MAX_S = {"chonk_catch1": 1.6, "chonk_catch2": 1.6}  # the brief's caps (others 1.2 s)


def source_file(key):
    return f"ES_{SOURCES[key]} - Epidemic Sound.wav"


def butter(x, hz, kind, order=4, fs=SR):
    return signal.sosfiltfilt(signal.butter(order, hz, kind, fs=fs, output="sos"), x)


def repitch(x, rate):
    """Plays x at `rate` (0.8 = 20 % slower and lower, like tape): resampled, so length / rate."""
    if rate == 1:
        return x
    f = Fraction(rate).limit_denominator(40)
    return signal.resample_poly(x, f.denominator, f.numerator)


def layer(x, a, b, rate, lp):
    x = x[int(a * SR):None if b is None else int(b * SR)]
    if lp:
        x = butter(x, lp, "low")
    return repitch(x, rate)


def mix(parts):
    """parts: [(signal, gain dB, start s)] summed into one buffer."""
    n = max(int(at * SR) + len(x) for x, _, at in parts)
    out = np.zeros(n)
    for x, g, at in parts:
        i = int(at * SR)
        out[i:i + len(x)] += x * 10 ** (g / 20)
    return out


def build_layered(name, load):
    """One layered clip from its recipe; load(key) gives a source's mono samples at SR."""
    r = LAYERED[name]
    srcs = {}
    parts = []
    for key, a, b, rate, lp, g, at in r["layers"]:
        if key not in srcs:
            srcs[key] = load(key)
        parts.append((layer(srcs[key], a, b, rate, lp), g, at))
    x = butter(butter(mix(parts), r["lp"], "low"), 35, "high", order=2)
    x = trim(x)
    cap = int(MAX_S.get(name, 1.2) * SR)
    if len(x) > cap:  # the brief's length cap: fade out on the clip's own tail
        x = x[:cap]
    return x


def thin(x, fs=SR):
    """sounds-game-start.md's "not thin" numbers: body s (10 ms RMS within 30 dB of its peak, first to last), centroid Hz,
    % of the energy below 250 Hz and above 3 kHz, % in the strongest spectral peak (+-3 %), over the first 4 s."""
    x = x[:4 * fs]
    h = int(0.01 * fs)
    e = 20 * np.log10(np.sqrt(np.convolve(x ** 2, np.ones(h) / h, "same")) + 1e-10)
    on = np.nonzero(e > e.max() - 30)[0]
    p = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / fs)
    tot = p.sum()
    k = int(np.argmax(p))
    return {"body": (on[-1] - on[0]) / fs, "centroid": float((f * p).sum() / tot),
            "low": 100 * p[f < 250].sum() / tot, "high": 100 * p[f > 3000].sum() / tot,
            "tone": 100 * p[(f > f[k] * 0.97) & (f < f[k] * 1.03)].sum() / tot}


def wanted(only):
    """The clip names to build: all of them, or just `only` (unknown names raise)."""
    every = list(CLIPS) + [f"chonk_bounce{i}" for i in range(1, BOUNCES + 1)] + list(LAYERED)
    bad = [n for n in only if n not in every]
    if bad:
        raise ValueError(f"unknown clips: {bad}")
    return [n for n in every if not only or n in only]


def main(raw, out, only=()):
    os.makedirs(out, exist_ok=True)
    names = wanted(only)
    clips = {name: decode(os.path.join(raw, src)) for name, src in CLIPS.items() if name in names}
    if any(n.startswith("chonk_bounce") for n in names):
        for i, part in enumerate(split(decode(os.path.join(raw, BOUNCE)), BOUNCES), 1):
            if f"chonk_bounce{i}" in names:
                clips[f"chonk_bounce{i}"] = part
    for name, x in clips.items():
        x = shape(trim(x))
        encode(x, os.path.join(out, name + ".mp3"), 64)
        print(f"{name}: {len(x) / SR:.2f} s, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS")
    for name in [n for n in names if n in LAYERED]:
        x = shape(build_layered(name, lambda k: decode(os.path.join(raw, source_file(k)))))
        encode(x, os.path.join(out, name + ".mp3"), 64)
        t = thin(x)
        print(f"{name}: {len(x) / SR:.2f} s, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS, body {t['body']:.2f} s, "
              f"centroid {t['centroid']:.0f} Hz, <250 Hz {t['low']:.1f} %, >3 kHz {t['high']:.1f} %, tone {t['tone']:.1f} %")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])

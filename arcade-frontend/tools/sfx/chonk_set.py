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
pitch, more weight), filtered, levelled and placed in time; the mix is low-passed at 6-7.5 kHz, high-passed at 70-80 Hz,
tilted (EQ), trimmed to the end of its natural decay and
capped (catch 1.6 s, the rest 1.2 s), then shaped as above. No synthesis: every sample comes from a recording.

chonk_headshot (owner 2026-12-25): the announcer, from the headshot.mp3 the owner supplied (a GarageBand export, one take
looped 12 times over 65 s). HEADSHOT_CUT keeps the first take whole, "HEAD" to the released T; high-passed at 70 Hz (the
recording's rumble), then shaped as above. No pitch or speed change. The built clip is committed in public/sfx.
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
HEADSHOT, HEADSHOT_CUT = "headshot.mp3", (0.55, 2.70)  # s of the owner's file: its first take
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
# Round 1 review (2026-12-20): every mix opens to 6-7.5 kHz (the clank, crunch and coins keep their edge) and is tilted:
# "eq" turns 2.5-3 kHz and up down (so at most 10 % of the energy is above 3 kHz) and 220-520 Hz up (the weight laptop
# speakers can play); the mix is high-passed at 70-80 Hz (under 100 Hz at most 15 %). Layer filter: a number low-passes,
# ("hp", Hz) high-passes, ("bp", low, high) band-passes.
TILT = [(2500, None, -10), (220, 520, 9)]
LAYERED = {
    # the catch: iron hook in (a steel whack slowed to a dull clank + a deep flesh stab + a heavy sack thud + a cement
    # block's low impact), the hooked squelch under it, the bone chomp 80-100 ms in, a wet drip/spatter for the tail
    "chonk_catch1": {"lp": 7000, "eq": TILT + [(90, 250, 7)], "layers": [
        ("steel", 0, 0.5, 0.5, 5000, -7, 0), ("stab", 0, 0.4, 0.65, None, 0, 0), ("bag", 0, 0.3, 0.8, None, 6, 0),
        ("block", 1.0, 1.55, 0.8, None, 1, 0), ("squelch", 0, 0.55, 0.7, None, -3, 0.01),
        ("crunch", 0.03, 0.6, 0.65, None, -3, 0.08), ("drip", 0.2, 1.07, 0.75, None, -9, 0.45)]},
    "chonk_catch2": {"lp": 7000, "eq": [(2500, None, -12), (220, 520, 9)], "layers": [  # the other take
        ("steel", 0, 0.5, 0.45, 5000, -7, 0), ("stab2", 0, 0.3, 0.65, None, 0, 0), ("bag", 0, 0.3, 0.8, None, 0, 0),
        ("thump_rattle", 0, 0.25, 0.75, 1200, -2, 0), ("squelch", 0, 0.55, 0.7, None, -4, 0.01),
        ("crush", 0.12, 0.6, 0.7, None, -3, 0.1), ("drip", 0.0, 0.8, 0.75, None, -9, 0.45)]},
    # a caught chonk dropped: a dull iron thunk (wood thump with a metal rattle), then a chain dropping, a wet touch
    "chonk_save": {"lp": 7000, "eq": [(2500, None, -14), (220, 520, 9)], "layers": [
        ("thump_rattle", 0, 0.5, 0.8, None, 0, 0), ("chain_soft", 0.06, 0.97, 0.65, None, -2, 0.03),
        ("drip", 0.2, 0.8, 0.8, None, -14, 0.1)]},
    # the hook thuds into a sack (a heavy bag down, the steel whack for the hook), then the chain jerks taut (a chain
    # drop, clearly after the impact); no slowed steel, so no 61 Hz hum
    "chonk_snag": {"lp": 7000, "hp": 80, "eq": [(2500, None, -11), (220, 520, 6)], "layers": [
        ("bag", 0, 0.3, 0.9, None, 0, 0), ("steel", 0, 0.35, 0.75, None, -9, 0),
        ("chain_drop", 0.18, 0.6, 0.9, 3000, 8, 0.12)]},
    # a big creature's bite and crunch (the monster bite's second take), a low thud under it, a low wet swallow after
    "chonk_snack": {"lp": 7000, "eq": TILT + [(90, 250, 7)], "layers": [
        ("monster_bite", 2.2, 3.25, 0.75, None, 0, 0), ("bag", 0, 0.3, 0.75, None, -2, 0),
        ("squelch", 0.1, 0.55, 0.6, 1200, -10, 0.35)]},
    # a full coin purse set down: a short sack thud (band-passed, not boomy), the purse's coins shifting and settling
    # (its third take, then a quieter second settle), the carpet take's coins only; muffled on top, the shift at 1-3 kHz
    "chonk_buy": {"lp": 6000, "hp": 80, "eq": [(3000, None, -10), (1800, None, -5), (220, 520, 6), (90, 250, 7)], "layers": [
        ("bag", 0, 0.3, 1.0, ("bp", 120, 1500), -5, 0), ("pouch", 1.62, 2.3, 0.95, None, 2, 0.005),
        ("pouch", 0.98, 1.35, 0.9, ("bp", 150, 2500), -5, 0.2), ("pouch_carpet", 0.25, 0.8, 0.95, ("hp", 400), -8, 0.05)]},
    # an iron claw strikes stone: the axe-on-rock hit is the main layer, a sack thud under it for weight, 0.25 s of the
    # cement block's scrape as grit, then the axe's second hit, band-passed and quiet, as chips; the decay is the axe's own
    "chonk_bite": {"lp": 7500, "hp": 80, "eq": [(2500, None, 3), (220, 520, 4)], "layers": [
        ("axe_rock", 0, 0.42, 0.85, None, 0, 0), ("bag", 0, 0.3, 0.9, None, -6, 0),
        ("block", 0.2, 0.45, 0.9, ("bp", 250, 2500), -11, 0.03), ("axe_rock", 0.84, 1.3, 0.85, ("bp", 400, 5000), -13, 0.26)]},
}
HP_HZ = 70  # the mix high-pass (round 1 review: under 100 Hz at most 15 %)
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


def filt(x, f):
    """A layer's filter: None, a number (low-pass Hz), ("hp", Hz) or ("bp", low Hz, high Hz)."""
    if not f:
        return x
    if isinstance(f, (int, float)):
        return butter(x, f, "low")
    if f[0] == "hp":
        return butter(x, f[1], "high")
    return butter(x, [f[1], f[2]], "band")


def layer(x, a, b, rate, f):
    x = x[int(a * SR):None if b is None else int(b * SR)].copy()
    n_in, n_out = min(len(x), int(0.003 * SR)), min(len(x), int(0.02 * SR))  # no clicks at the cut points
    x[:n_in] *= np.linspace(0, 1, n_in)
    x[len(x) - n_out:] *= np.linspace(1, 0, n_out)
    return repitch(filt(x, f), rate)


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
    # top: open to 6-8 kHz (the edge of the clank, crunch, coins); bottom: off below 60-80 Hz (laptop speakers can't
    # play it, and it only muddies), the weight lives at 100-500 Hz
    x = eq(butter(butter(mix(parts), r["lp"], "low"), r.get("hp", HP_HZ), "high"), r.get("eq", ()))
    x = trim_ends(x)
    cap = int(MAX_S.get(name, 1.2) * SR)
    if len(x) > cap:  # the brief's length cap: fade out on the clip's own tail
        x = x[:cap]
    return x


def eq(x, bands):
    """Tilts the mix: each (low Hz, high Hz, dB) turns that band up or down (low 0 = everything below high, high None =
    everything above low), as x plus the band's own zero-phase filtered part scaled by (gain - 1)."""
    for lo, hi, db in bands:
        part = butter(x, hi, "low", 2) if not lo else butter(x, lo, "high", 2) if hi is None else butter(x, [lo, hi], "band", 2)
        x = x + (10 ** (db / 20) - 1) * part
    return x


def trim_ends(x, head_db=-45.0, tail_db=-60.0, gap_s=0.05, pre_s=0.015):
    """een_set.trim's start (15 ms before the first sound over head_db re the peak; padded with silence when the sound
    starts at once, so the first sample is 0). The end follows the natural decay: the clip ends at the first 50 ms after
    the peak that stays under tail_db, so grit, chips and drips keep their tail and a lone drop or blip after the sound
    has died is never kept (round 1 review: catch tails)."""
    peak = np.abs(x).max()
    env = np.convolve(np.abs(x), np.ones(64) / 64, mode="same")
    on = np.nonzero(env > 10 ** (head_db / 20) * peak)[0]
    h = int(0.01 * SR)
    quiet = np.sqrt(np.convolve(x ** 2, np.ones(h) / h, "same")) < 10 ** (tail_db / 20) * peak
    end, run, need = len(x), 0, int(gap_s * SR)
    for i in range(int(np.argmax(np.abs(x))), len(x)):
        run = run + 1 if quiet[i] else 0
        if run >= need:
            end = i - need + int(0.005 * SR)
            break
    pad = max(0, int(pre_s * SR) - on[0])
    return np.concatenate([np.zeros(pad), x[max(0, on[0] - int(pre_s * SR)):end]])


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


def headshot(x):
    """The first take of the owner's looped announcer file, without the rumble under the voice."""
    a, b = HEADSHOT_CUT
    return butter(x, HP_HZ, "high")[int(a * SR):int(b * SR)]


def wanted(only):
    """The clip names to build: all of them, or just `only` (unknown names raise)."""
    every = list(CLIPS) + [f"chonk_bounce{i}" for i in range(1, BOUNCES + 1)] + list(LAYERED) + ["chonk_headshot"]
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
    if "chonk_headshot" in names:
        clips["chonk_headshot"] = headshot(decode(os.path.join(raw, HEADSHOT)))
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

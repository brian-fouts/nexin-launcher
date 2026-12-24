"""Builds Een's two voice clips (docs/art/een.md "Sounds"): een_call (someone calls Een!) and een_catch (a Catch lands).

Run: RAW_DIR=<folder with the raw downloads> tools/sfx/run.sh een-build OUT_DIR [clip...]   (default: all)
OUT_DIR is a scratch folder. een_call is CC0: copy it to public/sfx (committed). een_catch is an Epidemic file, never in
git (public repo): move it to private-sfx/arcade/ at the main checkout's root (docs/art/README.md "Epidemic files:
private-sfx"). Raw downloads stay out of git. Sources:
  een_call  "Nl-een-tweecombinatie.ogg" by Marcel coenders, CC0 1.0 (licence read on the file page 2026-12-25),
            https://commons.wikimedia.org/wiki/File:Nl-een-tweecombinatie.ogg (sha1 50b81adcd7f92dfac344d44acae876bdf38fa8ca)
            A Dutch speaker says "één-tweecombinatie"; WINDOW keeps the opening "één" (the number, /e:n/): voice from
            0.30 s, vowel to 0.44, n to 0.60, cut before the t of "twee" bursts at 0.605. Owner 7a98f1dd: "this is
            called "een" the sound must be "een" in dutch" (it was an English man saying "one").
  een_catch, Epidemic Sound (subscription), owner 2026-12-19:
            "Voices, Female, Asian Game Character, A, Aha, Surprised" (32b077e0-b3c3-4f51-8017-28a7c6ed49d5)
Edits: mono, silence trimmed (-45 dB, 15 ms kept before the onset), 6 ms fade in, 60 ms fade out, -20 LUFS momentary
max (the arcade folder's master level, ff_set.MASTER_LUFS), soft limit at -3 dBFS, 64 kbps mono MP3. No pitch or
speed change (natural voices). Prints each clip's length and median pitch so a pitched-up voice shows (> 330 Hz).
The other Een sounds are byte copies of Hold'em clips (no edits).
"""
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_soft import SR, decode, momentary_lufs  # noqa: E402
from ff_set import encode  # noqa: E402

CLIPS = {
    "een_call": "Nl-een-tweecombinatie.ogg",
    "een_catch": "ES_Voices, Female, Asian Game Character, A, Aha, Surprised - Epidemic Sound.wav",
    "een_catch_alt": "ES_Voices, Reaction, Male, Says Ohhh 01 - Epidemic Sound.wav",  # brief's fallback; review only
}
WINDOW = {"een_call": (0.0, 0.597)}  # s of the source to keep before the silence trim
LUFS, PEAK_DB, GATE_DB, PRE, ATK, REL = -20.0, -3.0, -45.0, 0.015, 0.006, 0.06


def trim(x):
    env = np.convolve(np.abs(x), np.ones(64) / 64, mode="same")
    on = np.nonzero(env > 10 ** (GATE_DB / 20) * np.abs(x).max())[0]
    a, b = max(0, on[0] - int(PRE * SR)), min(len(x), on[-1] + int(0.03 * SR))
    return x[a:b]


def shape(x):
    t = np.arange(len(x)) / SR
    dur = len(x) / SR
    x = x * np.minimum(t / ATK, 1) * np.clip((dur - t) / REL, 0, 1) ** 2
    x = x * 10 ** ((LUFS - momentary_lufs(x)) / 20)
    lim = 10 ** (PEAK_DB / 20)
    k = 0.7 * lim
    mag = np.abs(x)
    over = mag > k
    x[over] = np.sign(x[over]) * (k + (lim - k) * np.tanh((mag[over] - k) / (lim - k)))
    return x


def pitch(x):
    """Median F0 (Hz) of the voiced 40 ms frames, by autocorrelation (70-600 Hz)."""
    n, out = int(0.04 * SR), []
    for i in range(0, len(x) - n, n // 2):
        f = x[i:i + n] - x[i:i + n].mean()
        if np.sqrt((f ** 2).mean()) < 0.05 * np.abs(x).max():
            continue
        ac = np.correlate(f, f, "full")[n - 1:]
        lo, hi = SR // 600, SR // 70
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] > 0.3 * ac[0]:
            out.append(SR / lag)
    return float(np.median(out)) if out else 0.0


def window(name, x):
    a, b = WINDOW.get(name, (0.0, len(x) / SR))
    return x[int(a * SR):int(b * SR)]


def main(raw, out, names=()):
    os.makedirs(out, exist_ok=True)
    unknown = [n for n in names if n not in CLIPS]
    if unknown:
        raise ValueError(f"unknown clip {unknown}")
    for name, src in CLIPS.items():
        if names and name not in names:
            continue
        x = shape(trim(window(name, decode(os.path.join(raw, src)))))
        path = os.path.join(out, name + ".mp3")
        encode(x, path, 64)
        print(f"{name}: {len(x) / SR:.2f} s, median pitch {pitch(x):.0f} Hz, peak {20 * np.log10(np.abs(x).max()):.1f} dBFS")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])

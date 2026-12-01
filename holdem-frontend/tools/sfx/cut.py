"""Cut Hold'em's sounds out of open recordings (owner, R4/R10/R11: open-source sound effects; emotes and teases
are sounds). Sources (credits in public/sfx/CREDITS.txt):
  bsb/<id>      BigSoundBank, CC0 1.0 (https://bigsoundbank.com/UPLOAD/{flac,bwf-en}/<id>.*)
  kenney/...    Kenney "Casino Audio", CC0 1.0 (https://kenney.nl/assets/casino-audio)
  commons/...   Wikimedia Commons, CC BY 3.0 (see CREDITS.txt for authors)

Run (needs ffmpeg + numpy), with the downloads under SRC:
  python3 cut.py SRC OUT    -> OUT/<name>.mp3 (mono, 44.1 kHz) + OUT/clips.json (name -> duration)
"""
import json
import os
import subprocess
import sys

import numpy as np

SR = 44100
K = "kenney/Audio"
CLIPS = {
    # table sounds
    "deal1": (f"{K}/card-slide-1.ogg", 0, 0.5, 0.2, {}),
    "deal2": (f"{K}/card-slide-3.ogg", 0, 0.5, 0.2, {}),
    "flip": (f"{K}/card-place-1.ogg", 0, 0.45, 0.2, {}),
    "fold": (f"{K}/card-shove-2.ogg", 0, 0.6, 0.25, {}),
    "check": (f"{K}/card-place-3.ogg", 0, 0.35, 0.15, {}),
    "chips1": (f"{K}/chips-stack-1.ogg", 0, 0.7, 0.3, {}),
    "chips2": (f"{K}/chips-stack-3.ogg", 0, 0.7, 0.3, {}),
    "chipsbig": (f"{K}/chips-handle-3.ogg", 0, 1.2, 0.5, {}),
    "shuffle": (f"{K}/card-shuffle.ogg", 0, 1.4, 0.5, {}),
    "turn": ("bsb/1867.flac", 0, 1.0, 0.6, {}),
    "level": ("bsb/2115.flac", 0, 2.0, 1.2, {}),
    "chat": (f"{K}/chip-lay-1.ogg", 0, 0.3, 0.15, {}),
    # teases (hurry up!)
    "t_clock": ("bsb/1567.flac", 0.5, 2.0, 0.5, {}),
    "t_crickets": ("bsb/1020.flac", 0.5, 2.0, 0.6, {}),
    "t_snore": ("bsb/0170.wav", 0, 2.0, 0.6, {}),
    "t_drumroll": ("bsb/2401.flac", 0, 2.0, 0.5, {}),
    "t_foghorn": ("bsb/1048.flac", 0, 2.0, 0.8, {}),
    "t_rooster": ("bsb/0104.wav", 0, 2.0, 0.6, {}),
    "t_kazoo": ("commons/kazoo.wav", 0, 2.0, 0.6, {}),
    "t_yawn": ("bsb/1406.flac", 0, 2.0, 0.6, {}),
    "t_musicbox": ("bsb/1867.flac", 0, 2.0, 0.8, {}),
    "t_oogah": ("bsb/2541.flac", 0, 1.6, 0.5, {}),
    # emotes
    "e_cheer": ("bsb/0020.wav", 1.0, 2.2, 0.9, {}),
    "e_clap": ("bsb/0812.wav", 0, 2.0, 0.8, {}),
    "e_trombone": ("commons/trombone.ogg", 0, 4.0, 0.8, {}),
    "e_laugh": ("bsb/2100.flac", 0, 2.2, 0.7, {}),
    "e_gasp": ("bsb/3534.flac", 0, 1.2, 0.4, {}),
    "e_boing": ("bsb/2277.flac", 0, 1.0, 0.4, {}),
    "e_rimshot": ("bsb/0433.wav", 0, 1.8, 0.7, {}),
    "e_kiss": ("bsb/2196.flac", 0, 0.8, 0.3, {}),
    "e_burp": ("bsb/1707.flac", 0, 1.2, 0.4, {}),
    "e_fart": ("bsb/0111.wav", 0, 1.4, 0.4, {}),
    "e_moneyrain": ("bsb/0193.wav", 0, 1.8, 0.7, {}),
    "e_gg": ("bsb/1926.flac", 0, 2.0, 1.0, {}),
}


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def onset(x, at):
    """First 10 ms window at or after `at` that reaches 30 dB below the loudest point after `at`."""
    i0 = int(at * SR)
    seg = x[i0:]
    win = int(0.005 * SR)
    n = len(seg) // win
    env = np.abs(seg[: n * win]).reshape(n, win).max(1)
    thr = env.max() * 10 ** (-30 / 20)
    k = int(np.argmax(env >= thr))
    return i0 + max(0, k * win - int(0.003 * SR))  # keep 3 ms before the hit


def cut(x, at, length, fade, loop=0.0):
    start = onset(x, at) if not loop else int(at * SR)
    n = int(length * SR)
    if loop:
        xf = int(loop * SR)
        y = x[start: start + n + xf].copy()
        ramp = np.linspace(0, 1, xf, dtype=np.float32)
        y[:xf] = y[:xf] * ramp + y[n: n + xf] * (1 - ramp)  # the tail flows into the head
        y = y[:n]
    else:
        y = x[start: start + n].copy()
        a = int(0.002 * SR)
        y[:a] *= np.linspace(0, 1, a, dtype=np.float32)
        f = min(int(fade * SR), len(y) // 2)  # a source shorter than the clip: fade what there is
        if f:
            y[-f:] *= np.linspace(1, 0, f, dtype=np.float32) ** 2
    peak = float(np.abs(y).max()) or 1.0
    return y * (0.89 / peak)  # -1 dBFS


def main(src, out):
    os.makedirs(out, exist_ok=True)
    info = {}
    for name, (path, at, length, fade, extra) in CLIPS.items():
        y = cut(load(os.path.join(src, path)), at, length, fade, extra.get("loop", 0.0))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        "-c:a", "libmp3lame", "-b:a", "96k", os.path.join(out, f"{name}.mp3")],
                       input=y.astype(np.float32).tobytes(), check=True)
        info[name] = round(len(y) / SR, 3)
    with open(os.path.join(out, "clips.json"), "w") as f:
        json.dump(info, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

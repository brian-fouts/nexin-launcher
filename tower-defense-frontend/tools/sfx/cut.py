"""Cut the game's sound clips out of CC0 recordings (owner: real sounds, not synthesized).

Sources (all CC0 1.0, no attribution required):
  bsb/<id>   BigSoundBank, https://bigsoundbank.com/ (download https://bigsoundbank.com/UPLOAD/{flac,bwf-en}/<id>.*)
  pack/...   "150 Combat Sound Effects", https://opengameart.org/node/195932 (Kenney, CoMiGo, Kronbits, lentikula)
  guns/...   "The Free Firearm Sound Library", https://opengameart.org/content/the-free-firearm-sound-library

Run (needs ffmpeg + numpy), with the downloads unpacked under SRC:
  python3 cut.py SRC OUT [clip...]    -> OUT/<name>.mp3 (mono, 44.1 kHz) + OUT/clips.json (name -> duration)
  python3 cut.py SRC OUT --arcade [clip...]  -> the arcade-only clips (ARCADE) into arcade-frontend/public/sfx
Each clip starts at its sound's onset (searched from `at`), is `len` seconds long, fades out over `fade`, and is
peak-normalized. `loop` clips crossfade their tail into their head so they repeat seamlessly.
"""
import json
import os
import subprocess
import sys

import numpy as np

SR = 44100
G = "guns/Prepared SFX Library"
P = "pack"
CLIPS = {
    # name: (source, at, len, fade, extra)
    "gun1": (f"{G}/AK-47/C_28P.wav", 0.55, 0.42, 0.3, {}),
    "gun2": (f"{G}/AK-47/C_28P.wav", 3.2, 0.42, 0.3, {}),
    "gun3": (f"{G}/AK-47/C_28P.wav", 5.95, 0.42, 0.3, {}),
    "cannon1": (f"{G}/CD/H_21P.wav", 0.4, 1.1, 0.6, {}),
    "cannon2": (f"{G}/CD/H_21P.wav", 3.0, 1.1, 0.6, {}),
    "lowboom1": (f"{P}/03_explosions_destruction/low_frequency_explosion_001_48kHz_16bit_1s_a63b8c61_s04.wav", 0, 1.0, 0.5, {}),
    "lowboom2": (f"{P}/03_explosions_destruction/low_frequency_explosion_000_48kHz_16bit_2s_84586419_s04.wav", 0, 1.6, 0.8, {}),
    "boom1": (f"{P}/03_explosions_destruction/explosion_crunch_002_48kHz_16bit_1.26s_e0852ce0_s04.wav", 0, 1.26, 0.6, {}),
    "boom2": (f"{P}/03_explosions_destruction/explosion_crunch_000_48kHz_16bit_0.78s_e875be4e_s04.wav", 0, 0.78, 0.4, {}),
    "boom3": ("bsb/1023.flac", 0, 1.6, 0.9, {}),
    "whoosh1": ("bsb/1796.flac", 0.15, 0.7, 0.3, {}),
    "whoosh2": ("bsb/1801.flac", 0.2, 0.6, 0.25, {}),
    "whoosh3": ("bsb/0573.flac", 0.05, 1.1, 0.4, {}),
    "torch": ("bsb/0930.wav", 3.0, 0.9, 0.5, {}),
    "ice1": ("bsb/2206.flac", 0.05, 1.1, 0.5, {}),
    "ice2": ("bsb/2205.flac", 0.2, 1.4, 0.6, {}),
    "glass": ("bsb/0148.wav", 0.0, 1.7, 0.7, {}),
    "slime1": (f"{P}/01_combat_melee/slime_000_48kHz_16bit_0.5s_691d3d6e_s04.wav", 0, 0.5, 0.2, {}),
    "slime2": (f"{P}/01_combat_melee/slime_001_48kHz_16bit_4.71s_56e4987f_s04.wav", 1.0, 0.6, 0.3, {}),
    "bubbles": ("bsb/1074.flac", 0.15, 1.0, 0.5, {}),
    "splash1": ("bsb/1529.flac", 0.05, 0.75, 0.4, {}),
    "splash2": ("bsb/1531.flac", 0.03, 0.9, 0.5, {}),
    "crackle1": ("bsb/1252.flac", 0.0, 0.45, 0.25, {}),  # electric fence shock (tesla chain)
    "crackle2": ("bsb/1252.flac", 3.1, 0.45, 0.25, {}),
    "weld": ("bsb/0952.wav", 0.18, 0.5, 0.25, {}),
    "beam": (f"{P}/02_combat_ranged/Laser Beam 4_s09.wav", 1.0, 2.0, 0, {"loop": 0.5}),
    "saucer": ("bsb/2121.flac", 1.0, 3.0, 0, {"loop": 0.6}),
    "roar": ("bsb/0930.wav", 8.0, 2.5, 0, {"loop": 0.5}),
    "fire": ("bsb/1340.flac", 5.0, 2.5, 0, {"loop": 0.5}),
    "whoomp": ("bsb/1340.flac", 0.0, 1.6, 0.9, {}),
    "scream": ("bsb/0477.wav", 0.0, 1.1, 0.15, {}),
    "groan1": ("bsb/2111.flac", 0.0, 1.2, 0.5, {}),
    "groan2": ("bsb/2112.flac", 0.0, 1.5, 0.6, {}),
    "sigh": ("bsb/1405.flac", 1.85, 1.3, 0.7, {}),
    "thud1": ("bsb/2452.flac", 0.05, 0.6, 0.3, {}),
    "thud2": (f"{P}/01_combat_melee/impact_punch_heavy_000_48kHz_16bit_0.65s_8fb58ba7_s02.wav", 0, 0.5, 0.25, {}),
    "wrench": ("bsb/0964.wav", 0.25, 0.9, 0.3, {}),
    "ratchet": ("bsb/0795.wav", 0.05, 0.8, 0.3, {}),
    "anvil": ("bsb/3589.flac", 0.1, 1.0, 0.6, {}),
    "tick": ("bsb/0007.wav", 0.18, 0.22, 0.12, {}),
    "wardrum": ("bsb/2338.flac", 0.0, 1.6, 1.0, {}),  # one bass tom hit (wave starts)
}

# Arcade-only clips (python3 cut.py SRC OUT --arcade): written to arcade-frontend/public/sfx, no clips.json.
ARCADE = {
    "clapper": ("bsb/1011.flac", 0.2, 0.5, 0.25, {}),  # film clapperboard (game starts)
    "flag": ("bsb/1789.flac", 0.3, 0.65, 0.3, {}),  # shaken nylon flag (CtF flag taken)
    "cork": ("bsb/0211.mp3", 0.0, 0.45, 0.25, {}),  # champagne cork pop (CtF power-up)
    "turret": ("bsb/2853.flac", 0.0, 0.55, 0.35, {}),  # one shotgun shot (Bling tower)
    "magic": ("bsb/2087.flac", 0.6, 1.4, 0.7, {}),  # small chime cluster (Castle magic shot)
    # wooden-stick whoosh with a dream-catcher chime cluster laid in after 0.15 s (Polar/Shroom teleport)
    "teleport": ("bsb/1797.flac", 0.1, 1.2, 0.6, {"layer": ("bsb/2079.flac", 0.3, 0.15, 0.6)}),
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


def cut(x, at, length, fade, loop=0.0, layer=None):
    start = onset(x, at) if not loop else int(at * SR)
    n = int(length * SR)
    if layer is not None:  # (samples, offset s, gain): a second recording mixed in
        lx, off, g = layer
        x = np.concatenate([x[start: start + n], np.zeros(max(0, n - len(x[start: start + n])), np.float32)])
        o = int(off * SR)
        seg = lx[: n - o]
        x[o: o + len(seg)] += g * seg
        start = 0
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
        f = int(fade * SR)
        if f:
            y[-f:] *= np.linspace(1, 0, f, dtype=np.float32) ** 2
    peak = float(np.abs(y).max()) or 1.0
    return y * (0.89 / peak)  # -1 dBFS


def main(src, out, names=None, arcade=False):
    """Render every clip, or only `names` (then clips.json is updated in place). --arcade: the ARCADE set."""
    os.makedirs(out, exist_ok=True)
    table = ARCADE if arcade else CLIPS
    js = os.path.join(out, "clips.json")
    info = {}
    if names and not arcade and os.path.exists(js):
        with open(js) as f:
            info = {k: v for k, v in json.load(f).items() if k in CLIPS}
    for name, (path, at, length, fade, extra) in table.items():
        if names and name not in names:
            continue
        layer = None
        if "layer" in extra:
            lp, lat, off, g = extra["layer"]
            lx = load(os.path.join(src, lp))
            layer = (lx[onset(lx, lat):], off, g)
        y = cut(load(os.path.join(src, path)), at, length, fade, extra.get("loop", 0.0), layer)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                        "-c:a", "libmp3lame", "-b:a", "96k", os.path.join(out, f"{name}.mp3")],
                       input=y.astype(np.float32).tobytes(), check=True)
        info[name] = round(len(y) / SR, 3)
    if arcade:
        return
    info = {k: info[k] for k in CLIPS if k in info}
    with open(js, "w") as f:
        json.dump(info, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    args = [a for a in sys.argv[3:] if a != "--arcade"]
    main(sys.argv[1], sys.argv[2], args or None, "--arcade" in sys.argv[3:])

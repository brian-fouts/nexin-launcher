"""Builds Skimmer Skirmish's power-up sounds (docs/art/skimmer-skirmish.md "Power-ups" 9) from CC0 recordings; nothing is
synthesized. Shares the filters, levelling and the measured "low and full" bar with nebula_set.py.

Run (Blender's Python has numpy and an mp3 encoder; no Docker):
  blender -b --factory-startup -P tools/sfx/skimmer_power_set.py -- RAW_DIR OUT_DIR [clip...]
RAW_DIR holds each source in SOURCES as <key>.wav, mono 44.1 kHz 16 bit (afconvert -f WAVE -d LEI16@44100 -c 1 --mix).

A layer: source, cut start s, cut end s, rate (< 1 = slower and lower), (high-pass, low-pass) Hz, gain dB, start in the mix s,
and its loudness over time as (s, 0..1) points from its own start. sk2_power is not here: a byte copy of neb_buy.mp3 (Epidemic).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nebula_set import SR, equalise, band, limit, load, loudness, measure, passes, spectral  # noqa: E402

SOURCES = {
    # an arc struck without its mains hum: the cuts below miss the humming takes, and the voice at 0-1.2 s
    "weld": "G32-12-Arc Welding by craigsmith (Freesound 438496), CC0",
    "whoomp": "BigSoundBank #1340 (gasoline fire catching), Joseph Sardin, CC0 (Tower Defense's whoomp.mp3)",
    "boom3": "BigSoundBank #1023 (distant explosion), Joseph Sardin, CC0 (this repo's boom3.mp3)",
    "roar": "BigSoundBank #0930 (blowtorch), Joseph Sardin, CC0 (this repo's roar.mp3)",
}
LUFS = -20
CLIPS = {
    # EMP fired: an arc is struck, with the weight of fire catching under it
    "sk2_emp": dict(layers=[("whoomp", 0.14, 0.42, 0.72, (55, 1500), 0, 0, [(0, 0.5), (0.05, 1), (0.39, 0.7)]),
                            ("weld", 6.02, 6.36, 0.6, (120, 2200), 0, 0, [(0, 1), (0.12, 0.8), (0.5, 0.1)])],
                    eq=[(1800, None, -5)], max=0.48, fade=0.2),
    # EMP burst: a low blast, the arc sputtering out over it
    "sk2_emp_hit": dict(layers=[("boom3", 0, 1.2, 0.8, (50, 1500), 0, 0, [(0, 1), (1.0, 0.8)]),
                                ("weld", 6.02, 6.6, 0.55, (110, 2000), 0, 0, [(0, 1), (0.25, 0.9), (0.3, 0.35), (0.42, 0.7), (0.5, 0.2), (0.66, 0.4), (0.95, 0)])],
                        eq=[(1700, None, -5)], max=0.95, fade=0.45),
    # gas let out: one full rush of air that dies away
    "sk2_gas": dict(layers=[("roar", 0.3, 1.2, 0.6, (70, 2000), 0, 0, [(0, 0), (0.06, 1), (0.35, 0.8), (1.35, 0.05)])],
                    eq=[(1500, None, -4), (100, 280, 3)], max=1.35, fade=0.6),
    # the well: 0.27 s of warning swells, then a rumble that sinks for the 3 s it pulls (the blast's own crack is cut off: a well does no damage)
    "sk2_well": dict(layers=[("roar", 0.1, 0.42, 0.45, (55, 900), 0, 0, [(0, 0.05), (0.27, 1), (0.6, 0.2)]),
                             ("boom3", 0.06, 1.64, 0.5, (38, 1100), 0, 0.24, [(0, 0.3), (0.12, 1), (3.0, 0.6)]),
                             ("roar", 0.5, 1.9, 0.45, (45, 700), 0, 0.27, [(0, 0.6), (0.4, 1), (3.0, 0.3)])],
                     eq=[(1000, None, -4), (150, 420, 3)], max=3.3, fade=0.5),
}


def build(spec, src):
    import numpy as np
    parts = []
    for key, a, b, rate, (hp, lp), db, at, shape in spec["layers"]:
        x = src(key)[int(a * SR): int(b * SR)].copy()
        n = len(x)
        x = np.interp(np.arange(0, n - 1, rate), np.arange(n), spectral(x, lambda f: (f < 0.45 * SR).astype(float)))
        x = band(x, hp, lp)
        x /= np.sqrt((x ** 2).mean()) + 1e-9  # every layer at one level: the gain is then the balance
        t = np.arange(len(x)) / SR
        x *= np.interp(t, [p[0] for p in shape], [p[1] for p in shape])
        edge = min(int(0.004 * SR), len(x) // 2)
        x[:edge] *= np.linspace(0, 1, edge)
        x[-edge:] *= np.linspace(1, 0, edge)
        parts.append((int(at * SR), x * 10 ** (db / 20) * 0.1))
    mix = np.zeros(max(at + len(x) for at, x in parts))
    for at, x in parts:
        mix[at: at + len(x)] += x
    mix = equalise(mix, spec["eq"])[: int(spec["max"] * SR)]
    n = min(int(spec["fade"] * SR), len(mix))
    mix[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    for _ in range(4):
        mix = limit(mix * 10 ** ((LUFS - loudness(mix)) / 20))
    return mix


def main(args):
    import aud
    import numpy as np
    raw, out, only = args[0], args[1], args[2:]
    os.makedirs(out, exist_ok=True)
    cache = {}

    def src(key):
        if key not in cache:
            cache[key] = load(os.path.join(raw, f"{key}.wav"))
        return cache[key]
    for name in only or CLIPS:
        x = build(CLIPS[name], src)
        aud.Sound.buffer(x.astype(np.float32).reshape(-1, 1), SR).write(
            os.path.join(out, f"{name}.mp3"), aud.RATE_44100, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, 96000)
        m = measure(x)
        print("PASS" if passes(m) else "FAIL", name, " ".join(f"{k}={float(v):.2f}" for k, v in m.items()), flush=True)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:])

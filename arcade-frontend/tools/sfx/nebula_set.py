"""Builds Nexin Nebula's Release 1 sounds (docs/art/nexin-nebula.md "Sounds") from recordings; nothing is synthesized.

Run (Blender's Python has numpy and an mp3 encoder; no Docker):
  blender -b --factory-startup -P tools/sfx/nebula_set.py -- RAW_DIR OUT_DIR [clip...]
RAW_DIR holds each source in SOURCES as <key>.wav, mono 44.1 kHz 16 bit (afconvert -f WAVE -d LEI16@44100 -c 1 --mix).
OUT_DIR is a scratch folder: most sources are Epidemic Sound (subscription), and those files are never in git (public
repo). They go in private-sfx/arcade/ (docs/art/README.md "Epidemic files: private-sfx").

Every clip is layers (source, cut start s, cut end s, rate < 1 = slower and lower or (first, last) for a wind-up, (high-pass, low-pass) Hz, gain dB,
start in the mix s), summed, equalised, trimmed to its own decay and levelled. One moment is one file.
Then it is measured on the encoded clip's own samples against the owner's "low and full" bar (sounds-game-start.md).
"""
import os
import sys
import wave

SR = 44100
SOURCES = {  # key: title, id (Epidemic Sound (subscription)) or the CC0 recording
    "m2": "Guns, Automatic, Machine Gun, Browning M2, Shots, Short Bursts 03 (0e1102d1-ee20-4446-a1cc-7f54d5b128bd)",
    "trash3": "Destruction, Crash & Debris, Trash, Metal, Impact 03 (4b2cd77f-ea07-439c-9ac3-3807f693b674)",
    "wreck": "Destruction, Crash & Debris, Junkyard, Heavy Junk, Wreckage, Crush, Dump, Impacts (fa51760f-5934-40f1-90ff-4478bf1856b9)",
    "container": "Metal, Movement, Shipping Container, Drag, Creak, Squeak, Heavy, Deep, Big Reverb 02 (b543f7d4-cd49-4f1b-bc02-15f7e018f643)",
    "fan": "Machines, Fan, Large, Industrial, Farm, Power Up, Down, Run, Slow Start Up (845c2338-2180-46ad-9979-5515f0da0e78)",
    "rocket": "Swooshes, Whoosh, Rocket, Launch, Pass By, Fast 01 (dc84e7d0-243e-45bc-956d-ad456a7f2d5f)",
    "slam": "Doors, Metal, Close, Slam, Heavy, Medium (759e43d9-50dc-4f4d-92d5-b3e5fb90bb80)",
    "boomreal": "Explosions, Real, Deep Low (68a5483f-a2d2-4e23-be02-a78f35f3bf2b)",
    "boom3": "BigSoundBank #1023, Joseph Sardin, CC0 (this repo's boom3.mp3)",
    "burst2": "Guns, Automatic, Gunshots, Machine Gun, Burst 02 (9bd427b0-fd27-4794-ab90-71dd7cc8d66c)",
    "burst3": "Guns, Automatic, Gunshots, Machine Gun, Burst 03 (62e7e6a4-e3f0-48c5-8564-d91a53d72416)",
    "bolt": "Mechanical, Latch, Metal Latch, Heavy, Lock, Unlock, Sanken (bafe7c08-6628-421c-ba36-f7e5f0220e75)",
    "purse": "Objects, Coin, Pouch, Leather, Drop, Full (9aee28ac-1ed7-4f12-8ec6-7e36d3b2739e)",
    "weld": "G32-12-Arc Welding by craigsmith (Freesound 438496), CC0",
    "roar": "BigSoundBank #0930, CC0 (this repo's roar.mp3)",
    "turret": "BigSoundBank #2853 Rifle: Shot #1, Joseph Sardin, CC0 (this repo's turret.mp3)",
    "whoomp": "BigSoundBank #1340, CC0 (Tower Defense's whoomp.mp3)",
}
# clip: layers, eq [(from Hz, to Hz or None, dB)], longest s, fade out s, LUFS
CLIPS = {
    # Scout and arm guns: the last round of each recorded burst, with its own tail. Three takes, so 8 a second is a gun
    "neb_shot1": dict(layers=[("m2", 0.318, 0.75, 0.9, (90, 4500), 0, 0)], eq=[(200, 600, 3)], max=0.42, fade=0.2, lufs=-20),
    "neb_shot2": dict(layers=[("m2", 1.443, 1.9, 0.9, (90, 4500), 0, 0)], eq=[(200, 600, 3)], max=0.42, fade=0.2, lufs=-20),
    "neb_shot3": dict(layers=[("m2", 2.588, 3.0, 0.9, (90, 4500), 0, 0)], eq=[(200, 600, 3)], max=0.42, fade=0.2, lufs=-20),
    "neb_gun": dict(layers=[("m2", 1.443, 2.1, 0.68, (75, 3500), 0, 0), ("boomreal", 0, 1.0, 1.2, (75, 900), -4, 0)],
                    eq=[(200, 600, 3)], max=0.7, fade=0.35, lufs=-18),
    # shots on hull or station: short dull steel over a slammed steel door's thump
    "neb_hit1": dict(layers=[("trash3", 0.0, 0.5, 0.75, (120, 2200), 0, 0), ("slam", 0.1, 0.6, 1.1, (90, 1200), -2, 0)],
                     eq=[(1500, None, -6)], max=0.4, fade=0.2, lufs=-20),
    "neb_hit2": dict(layers=[("trash3", 4.46, 4.96, 0.7, (120, 2000), 0, 0), ("slam", 3.6, 4.1, 1.1, (90, 1200), 3, 0)],
                     eq=[(1500, None, -6)], max=0.4, fade=0.2, lufs=-20),
    # a ship destroyed: the blast, then its wreckage
    "neb_ship_down": dict(layers=[("boom3", 0, 1.65, 0.9, (60, 5000), 0, 0), ("boomreal", 0, 2.4, 1.0, (60, 3000), 0, 0),
                                  ("wreck", 11.24, 12.77, 0.85, (100, 3500), -6, 0.08)],
                          eq=[(2500, None, -5)], max=2.0, fade=0.9, lufs=-16),
    # an arm breaks off: steel groans under load, then tears and crashes
    "neb_arm_break": dict(layers=[("container", 0.35, 1.2, 1.0, (70, 1500), 2, 0), ("wreck", 5.03, 7.0, 0.7, (90, 3000), 0, 0.22),
                                  ("slam", 0.1, 1.6, 0.7, (60, 2000), 2, 0.22)],
                          eq=[(2000, None, -6), (180, 500, 3)], max=2.1, fade=0.9, lufs=-16),
    # the orb destroyed: the biggest. Two real blasts, the station's steel groaning, scrap falling
    "neb_orb_down": dict(layers=[("boomreal", 0, 3.2, 0.72, (45, 3000), 3, 0), ("boom3", 0, 1.65, 0.7, (60, 4000), 0, 0),
                                 ("container", 8.4, 11.5, 0.9, (70, 1500), -2, 0.5), ("wreck", 11.24, 14.0, 0.65, (90, 3000), -7, 0.35)],
                         eq=[(2000, None, -5), (180, 500, 2)], max=3.9, fade=1.8, lufs=-14),
    # captured: clamps close, the station's machines wind up
    "neb_capture": dict(layers=[("slam", 0.1, 1.5, 0.8, (65, 1800), 0, 0), ("fan", 2.0, 6.3, (0.8, 1.9), (80, 900), 20, 0.15),
                                ("slam", 3.6, 4.8, 0.85, (65, 1800), 0, 1.7)],
                        eq=[(180, 600, 2)], max=3.0, fade=0.9, lufs=-18),
    # launch: the clamp lets go, the engine catches
    "neb_launch": dict(layers=[("slam", 3.6, 4.6, 0.95, (70, 2000), 0, 0), ("rocket", 0.2, 2.0, 0.8, (80, 2800), 5, 0.12)],
                       eq=[(2000, None, -4)], max=1.7, fade=0.7, lufs=-18),
    # the match starts: the launch's rocket (Tower Defense's torch is the same recording), lower and longer (art-director)
    "neb_start": dict(layers=[("rocket", 0.42, 2.1, 0.62, (65, 2000), 0, 0)], eq=[(1500, None, -5), (90, 300, 6)],
                      max=2.6, fade=0.9, lufs=-17),
    # the Siege gun: one heavy round slowed to a cannon's weight, the breech slamming back after it
    "neb_siege": dict(layers=[("boomreal", 0, 1.4, 1.15, (55, 2600), 2, 0), ("m2", 1.443, 2.2, 0.42, (60, 2600), 0, 0), ("slam", 3.6, 4.3, 0.8, (70, 1400), -5, 0.24)],
                      eq=[(1800, None, -5), (180, 500, 3)], max=1.3, fade=0.6, lufs=-16),
    # the Shockwave gun: the same action, deeper, and the air it throws forward
    "neb_shock": dict(layers=[("boomreal", 0, 1.8, 0.92, (45, 2000), 2, 0), ("m2", 2.588, 3.4, 0.36, (50, 2200), -1, 0), ("rocket", 0.42, 1.5, 0.55, (60, 900), 4, 0.03), ("slam", 3.6, 4.3, 0.7, (65, 1200), -6, 0.3)],
                      eq=[(1500, None, -6), (180, 450, 3)], max=1.7, fade=0.8, lufs=-16),
    # their shells burst. The bigger blast is lower and longer, and its gas rolls out after it
    "neb_blast_siege": dict(layers=[("boom3", 0, 1.65, 0.82, (55, 3600), 0, 0), ("boomreal", 0, 2.2, 0.9, (50, 2600), 0, 0)],
                            eq=[(2000, None, -5), (180, 500, 2)], max=1.8, fade=0.9, lufs=-16),
    "neb_blast_shock": dict(layers=[("boom3", 0, 1.65, 0.62, (45, 2800), 0, 0), ("boomreal", 0, 2.8, 0.7, (42, 2000), 2, 0), ("rocket", 0.42, 2.1, 0.5, (55, 800), 5, 0.12)],
                            eq=[(1600, None, -6), (180, 450, 3)], max=2.5, fade=1.2, lufs=-15),
    # a big ship destroyed: three blasts one after the other as on screen, then a lot of steel
    "neb_big_down": dict(layers=[("boom3", 0, 1.65, 0.75, (55, 4000), 0, 0), ("boomreal", 0, 2.6, 0.8, (45, 2600), 1, 0.16), ("wreck", 5.03, 7.4, 0.7, (90, 2800), -4, 0.3), ("container", 0.35, 1.2, 0.9, (70, 1400), 0, 0.5)],
                         eq=[(2000, None, -5), (180, 500, 2)], max=2.9, fade=1.3, lufs=-15),
    # the needle gun: one lighter round, its action's steel left ringing dully after it. Two takes
    "neb_needle1": dict(layers=[("burst2", 0.495, 0.95, 0.85, (100, 4200), 0, 0), ("trash3", 0.0, 0.4, 1.0, (250, 2600), -13, 0.03)],
                        eq=[(130, 260, 9), (2500, None, -3)], max=0.36, fade=0.2, lufs=-22),
    "neb_needle2": dict(layers=[("burst3", 1.095, 1.55, 0.85, (100, 4200), 0, 0), ("trash3", 4.46, 4.86, 0.95, (250, 2600), -11, 0.03)],
                        eq=[(130, 260, 11), (2500, None, -3)], max=0.36, fade=0.2, lufs=-22),
    # bought: a part drops in its mount and the latch is thrown. No coins
    "neb_buy": dict(layers=[("slam", 3.6, 4.3, 0.95, (80, 1500), 0, 0), ("bolt", 5.45, 6.0, 0.72, (90, 1700), 6, 0.16)],
                    eq=[(1800, None, -5), (180, 500, 3)], max=0.85, fade=0.35, lufs=-19),
    # docked: the two clamps close, one just after the other, and lock
    "neb_dock": dict(layers=[("slam", 0.1, 1.2, 0.85, (70, 1500), 0, 0), ("slam", 3.6, 4.5, 0.9, (70, 1500), -2, 0.17), ("bolt", 5.45, 6.0, 0.75, (90, 2000), 5, 0.42)],
                     eq=[(1800, None, -5), (180, 500, 2)], max=1.5, fade=0.6, lufs=-19),
    # gold: a full leather purse dropped, its coins only a dull shift inside
    "neb_gold": dict(layers=[("purse", 0.98, 1.2, 0.8, (90, 1500), 4, 0.02), ("purse", 0.22, 0.55, 0.7, (90, 1700), 6, 0), ("slam", 3.6, 4.0, 1.1, (90, 500), -10, 0)],
                     eq=[(1200, None, -7), (180, 450, 4)], max=0.55, fade=0.25, lufs=-21),
    # the plasma cannon: gas catching fire in a wide barrel, and the flame it leaves with
    "neb_plasma": dict(layers=[("whoomp", 0.17, 1.0, 0.85, (70, 2200), 0, 0), ("roar", 0.1, 1.2, 0.7, (80, 900), -8, 0.02)],
                       eq=[(1500, None, -5), (180, 500, 3)], max=0.75, fade=0.4, rate=64000, lufs=-18),
    # charged plasma: the fire swells in the barrel for as long as the charge takes (1.2 s), then a deeper, longer whoomp
    "neb_charge": dict(layers=[("roar", 0.02, 1.3, (0.6, 1.25), (70, 1500), 0, 0), ("whoomp", 0.2, 1.2, 0.8, (70, 900), -8, 0)],
                       eq=[(1200, None, -4), (180, 500, 3)], max=1.25, fade=0.08, swell=1.6, rate=64000, lufs=-20),
    "neb_charged": dict(layers=[("whoomp", 0.19, 1.0, 0.58, (50, 1800), 0, 0), ("roar", 0.1, 1.8, 0.55, (55, 800), -6, 0.03), ("boom3", 0, 1.2, 0.8, (50, 900), -8, 0)],
                        eq=[(1300, None, -5), (180, 450, 3)], max=1.4, fade=0.7, rate=64000, lufs=-16),
    # plasma bursts: a soft blast, then burning gas dies down. The charged one is lower and longer
    "neb_blast_plasma": dict(layers=[("boom3", 0, 1.4, 1.0, (70, 2600), 0, 0), ("whoomp", 0.0, 1.0, 0.72, (70, 1800), 0, 0.02)],
                             eq=[(1700, None, -5), (180, 500, 3)], max=1.2, fade=0.7, rate=64000, lufs=-18),
    "neb_blast_charged": dict(layers=[("boom3", 0, 1.65, 0.7, (50, 2400), 0, 0), ("whoomp", 0.0, 1.0, 0.45, (50, 1500), 2, 0.03), ("roar", 0.1, 2.0, 0.5, (55, 700), -6, 0.15)],
                              eq=[(1500, None, -6), (180, 450, 3)], max=2.1, fade=1.1, rate=64000, lufs=-16),
    # the Fighter's cannon: the rifle shot the owner likes, lowered, on a small blast
    "neb_cannon": dict(layers=[("turret", 0, 0.7, 0.72, (70, 3200), 0, 0), ("boom3", 0, 0.8, 1.15, (60, 900), -6, 0)],
                       eq=[(1600, None, -4), (180, 500, 3)], max=0.7, fade=0.35, rate=48000, lufs=-18),
    # the railgun: its transformer's hum swells for the 1 s a charge takes; then one hard shot cut short over a deep push
    "neb_rail_charge": dict(layers=[("weld", 40.0, 42.0, (0.62, 1.15), (55, 900), 0, 0), ("roar", 0.02, 1.2, (0.5, 1.0), (60, 500), -7, 0)],
                            eq=[(900, None, -6), (90, 260, 3)], max=1.05, fade=0.05, swell=1.8, rate=48000, lufs=-21),
    "neb_rail": dict(layers=[("turret", 0, 0.5, 0.92, (90, 3600), 0, 0), ("turret", 0, 0.7, 0.5, (55, 1600), 2, 0), ("boom3", 0, 1.0, 0.75, (45, 700), -3, 0.01)],
                     eq=[(1800, None, -4), (180, 450, 3)], max=0.85, fade=0.45, rate=48000, lufs=-16),
    # a missile leaves its tube: the motor catches and its rush falls away. The warhead's is lower and longer
    "neb_missile": dict(layers=[("whoomp", 0.17, 0.9, 1.0, (80, 1800), 0, 0), ("roar", 0.1, 1.7, (1.15, 0.7), (110, 2200), 2, 0.05)],
                        eq=[(1700, None, -5), (100, 300, 5)], max=1.0, fade=0.7, rate=48000, lufs=-19),
    "neb_remote": dict(layers=[("whoomp", 0.17, 1.0, 0.7, (60, 1500), 0, 0), ("roar", 0.1, 2.0, (0.85, 0.5), (70, 1600), 3, 0.06)],
                       eq=[(1400, None, -5), (180, 450, 3)], max=1.4, fade=0.9, rate=48000, lufs=-18),
    # their blasts: a quick crack of fire; and the warhead's, one deep round push with fire dying after it
    "neb_blast_missile": dict(layers=[("boom3", 0, 1.4, 0.95, (60, 3400), 0, 0), ("turret", 0, 0.5, 0.6, (70, 1500), -4, 0)],
                              eq=[(2000, None, -5), (180, 500, 3)], max=1.3, fade=0.7, rate=48000, lufs=-17),
    "neb_blast_remote": dict(layers=[("boom3", 0, 1.65, 0.6, (45, 2600), 0, 0), ("boom3", 0, 1.65, 0.85, (60, 1200), -4, 0.05), ("roar", 0.1, 2.4, 0.5, (55, 800), -7, 0.12)],
                             eq=[(1600, None, -6), (180, 450, 3)], max=2.4, fade=1.2, rate=48000, lufs=-15),
    # loops, the beams: a real welding arc over a flame's rumble. The focusing beam's is slower and thicker
    "neb_laser": dict(layers=[("weld", 40.0, 43.0, 1.0, (90, 2600), 0, 0), ("roar", 0.02, 2.5, 0.8, (90, 700), -5, 0)], eq=[(190, 370, -8), (1600, None, -4), (80, 170, 3)], max=9, fade=0, loop=0.5, rate=64000, lufs=-21),
    "neb_focus": dict(layers=[("weld", 52.0, 54.2, 0.66, (60, 2200), 0, 0), ("weld", 40.0, 43.0, 0.9, (100, 1800), -5, 0), ("roar", 0.02, 2.5, 0.55, (60, 600), -3, 0)], eq=[(125, 245, -8), (1500, None, -4), (60, 120, 3)], max=9, fade=0, loop=0.6, rate=64000, lufs=-20),
    # loops: the repair bot's arc, and the engine's rumble far below it
    "neb_weld": dict(layers=[("weld", 28.0, 32.0, 0.72, (45, 2000), 0, 0)], eq=[(190, 370, -13), (1400, None, -4), (40, 130, 5)], max=9, fade=0, loop=0.5, lufs=-24),
    "neb_engine": dict(layers=[("roar", 0.02, 2.5, 0.55, (60, 420), 0, 0)], eq=[(90, 260, 3)], max=9, fade=0, loop=0.6, lufs=-24),
}
BAR = dict(body=0.25, centroid=1000, hi3k=10.0, lo250=20.0, tone=30.0)


def np_():
    import numpy as np
    return np


def load(path):
    np = np_()
    with wave.open(path) as w:
        assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (1, SR, 2), f"{path}: need mono 44.1 kHz 16 bit"
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768


def spectral(x, gain):
    """Multiplies the spectrum by gain(f), padded so nothing wraps round."""
    np = np_()
    n = 1 << (len(x) + SR // 2).bit_length()
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, n) * gain(f), n)[: len(x)]


def band(x, hp, lp):
    """Zero-phase high-pass and low-pass, 24 dB/octave, magnitude of a Butterworth."""
    np = np_()
    return spectral(x, lambda f: 1 / np.sqrt(1 + (hp / np.maximum(f, 1e-3)) ** 8) / np.sqrt(1 + (f / lp) ** 8))


def equalise(x, bands):
    """Broad boosts and cuts with half-octave shoulders."""
    np = np_()

    def gain(f):
        g = np.zeros_like(f)
        lf = np.log2(np.maximum(f, 1.0))
        for a, b, db in bands:
            up = 1 / (1 + np.exp(-(lf - np.log2(a)) * 8))
            g += db * up * (1 - 1 / (1 + np.exp(-(lf - np.log2(b)) * 8)) if b else 1)
        return 10 ** (g / 20)
    return spectral(x, gain)


def loudness(x):
    """Loudest 400 ms, K-weighted (BS.1770 shape), LUFS."""
    np = np_()

    def k(f):
        s = 1j * np.maximum(f, 1e-3)
        w0, a = 1500.0, 10 ** (4 / 40)
        shelf = a * (a * s**2 + np.sqrt(2 * a) * w0 * s + w0**2) / (s**2 + np.sqrt(2 * a) * w0 * s + a * w0**2)
        return np.abs(shelf * s**2 / (s + 38.0) ** 2)
    y = spectral(np.concatenate([x, np.zeros(max(0, int(0.4 * SR) - len(x)))]), k)
    n = int(0.4 * SR)
    c = np.concatenate([[0], np.cumsum(y**2)])
    return -0.691 + 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-15)


def limit(x, peak_db=-3.0):
    """Turns down only what would pass the peak, smoothly (no clipping)."""
    np = np_()
    top = 10 ** (peak_db / 20)
    n = int(0.003 * SR)
    a = np.abs(np.concatenate([np.zeros(n), x, np.zeros(n)]))
    hold = np.lib.stride_tricks.sliding_window_view(a, 2 * n + 1).max(axis=1)
    g = np.minimum(1, top / np.maximum(hold, 1e-9))
    w = np.hanning(2 * n + 1)
    g = np.convolve(np.pad(g, n, mode="edge"), w / w.sum(), mode="valid")
    y = x * g
    return y * min(1, top / np.abs(y).max())


def build(spec, src):
    np = np_()
    parts = []
    for key, a, b, rate, (hp, lp), db, at in spec["layers"]:
        x = src(key)[int(a * SR): int(b * SR)].copy()
        n = len(x)
        fi, fo = (1, 1) if spec.get("loop") else (min(int(0.002 * SR), n), min(int(0.12 * SR), n // 2))
        x[:fi] *= np.linspace(0, 1, fi)
        x[-fo:] *= np.linspace(1, 0, fo) ** 2
        r0, r1 = rate if isinstance(rate, tuple) else (rate, rate)
        steps = np.linspace(r0, r1, int((n - 1) / ((r0 + r1) / 2)))
        t = np.minimum(np.cumsum(steps) - r0, n - 1)
        x = np.interp(t, np.arange(n), spectral(x, lambda f: (f < 0.45 * SR / max(1.0, r1)).astype(float)))
        parts.append((int(at * SR), band(x, hp, lp) * 10 ** (db / 20)))
    mix = np.zeros(max(at + len(x) for at, x in parts))
    for at, x in parts:
        mix[at: at + len(x)] += x
    mix = equalise(mix, spec["eq"])[: int(spec["max"] * SR)]
    if spec.get("swell"):
        mix *= np.linspace(0.02, 1, len(mix)) ** spec["swell"]
    if spec.get("loop"):  # its end is laid over its start, so it runs on without a seam
        n = int(spec["loop"] * SR)
        up = np.sin(np.linspace(0, np.pi / 2, n))
        head = mix[:n] * up + mix[-n:] * up[::-1]
        mix = np.concatenate([head, mix[n:-n]])
        for _ in range(4):
            mix = limit(mix * 10 ** ((spec["lufs"] - loudness(mix)) / 20))
        return mix
    n = min(int(spec["fade"] * SR), len(mix))
    mix[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    mix[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))
    for _ in range(4):  # the limiter turns loud clips down a little: level again
        mix = limit(mix * 10 ** ((spec["lufs"] - loudness(mix)) / 20))
    return mix


def measure(x):
    """The owner's bar: body s, centroid Hz, % above 3 kHz, % below 250 Hz, % in the strongest +-3 %; plus the level."""
    np = np_()
    x = x[: 4 * SR]
    n = SR // 100
    e = np.sqrt((x[: len(x) // n * n].reshape(-1, n) ** 2).mean(axis=1))
    p = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    t = p.sum()
    c = np.concatenate([[0], np.cumsum(p)])
    near = c[np.searchsorted(f, f * 1.03, "right")] - c[np.searchsorted(f, f * 0.97)]
    j = near.argmax()
    return dict(len=len(x) / SR, body=0.01 * (e > e.max() * 10 ** -1.5).sum(), centroid=(f * p).sum() / t,
                hi3k=100 * p[f > 3000].sum() / t, lo250=100 * p[f < 250].sum() / t, lo100=100 * p[f < 100].sum() / t,
                tone=100 * near[j] / t, tone_hz=f[j], lufs=loudness(x), peak=20 * np.log10(np.abs(x).max()))


def passes(m):
    return (m["body"] >= BAR["body"] and m["centroid"] <= BAR["centroid"] and m["hi3k"] <= BAR["hi3k"]
            and m["lo250"] >= BAR["lo250"] and m["tone"] <= BAR["tone"] and m["peak"] <= -2.9)


def main(args):
    import aud
    np = np_()
    raw, out, only = args[0], args[1], args[2:]
    os.makedirs(out, exist_ok=True)
    cache = {}

    def src(key):
        if key not in cache:
            cache[key] = load(os.path.join(raw, f"{key}.wav"))
        return cache[key]
    for name in only or CLIPS:
        x = build(CLIPS[name], src)
        path = os.path.join(out, f"{name}.mp3")
        aud.Sound.buffer(x.astype(np.float32).reshape(-1, 1), SR).write(
            path, aud.RATE_44100, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, CLIPS[name].get("rate", 96000))
        m = measure(x)
        print("PASS" if passes(m) else "FAIL", name, " ".join(f"{k}={float(v):.2f}" for k, v in m.items()), flush=True)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:])

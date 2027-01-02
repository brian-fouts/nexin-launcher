"""Builds everybody's steps in Nexin Siege (docs/arcade/nexin-siege.md "No eyes in the back", step 6c2) from CC0 recordings;
nothing is synthesized. Walking is ns_steel* and ns_dirt* (siege_set.py); here are sprinting, the heavy, the infiltrator and
the Bug Hunt's creatures that had none of their own (Scuttler and Plateback: siege_nest_set.py).

  blender -b --factory-startup -P tools/sfx/siege_steps_set.py -- RAW_DIR OUT_DIR [clip...]
RAW_DIR holds each source as <freesound id>.wav (b0085: BigSoundBank), mono 44.1 kHz 16 bit. Layers and the measured bar: nebula_set.py.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nebula_set  # noqa: E402

DOOR, FALL = "406197", "504626"  # a steel door's weight, a heavy body on dirt: only their low end


def steel(a, r, lp, weight, w_db, n, lufs, eq=()):  # a boot on a steel floor, and what stands on it
    return dict(layers=[("749711", a, a + 0.42, r, (70, lp), 0, 0), (DOOR, 0.3, 0.8, weight, (55, 330), w_db, 0)], eq=[(160, 700, 4), (1400, None, -5), *eq], max=n, fade=n * 0.5, lufs=lufs, rate=64000)


def dirt(a, g, r, lp, grit, weight, w_db, n, lufs, eq=()):  # a boot on hard ground, the grit it throws, and his weight
    return dict(layers=[("396424", a, a + 0.4, r, (60, lp), 0, 0), ("b0085", g, g + 0.35, 0.55, (90, 1100), grit, 0.01), (FALL, 0.34, 0.75, weight, (55, 380), w_db, 0)], eq=[(120, 420, 4), (1400, None, -5), *eq], max=n, fade=n * 0.5, lufs=lufs, rate=64000)


S, D, G = (4.669, 3.269, 8.58, 15.413, 5.228, 11.338), (8.293, 10.56, 12.998, 18.494, 5.691, 11.893), (0.05, 1.08, 1.65, 3.88)
CLIPS = {}
for i in range(4):  # sprinting: the same boots set down harder
    CLIPS[f"ns_runsteel{i + 1}"] = steel(S[i + 1], 0.9, 2200, 0.95, -5, 0.36, -21)
    CLIPS[f"ns_rundirt{i + 1}"] = dirt(D[i + 1], G[i], 0.88, 2200, 1, 1.0, -4, 0.38, -21)
for i in range(3):  # the heavy: slow, deep, the floor gives; the infiltrator: a soft sole, hardly more than the grit
    CLIPS[f"ns_heavysteel{i + 1}"] = steel(S[i], 0.72, 1500, 0.72, 0, 0.46, -22)
    CLIPS[f"ns_heavydirt{i + 1}"] = dirt(D[i], G[i], 0.72, 1500, -1, 0.72, 1, 0.46, -22)
    CLIPS[f"ns_heavyrunsteel{i + 1}"] = steel(S[i + 2], 0.66, 1600, 0.62, 2, 0.5, -18)
    CLIPS[f"ns_heavyrundirt{i + 1}"] = dirt(D[i + 2], G[i + 1], 0.66, 1600, 1, 0.62, 3, 0.5, -18)
    CLIPS[f"ns_softsteel{i + 1}"] = steel(S[i + 1], 0.8, 900, 0.9, -5, 0.36, -28)
    CLIPS[f"ns_softdirt{i + 1}"] = dirt(D[i + 3], G[i], 0.8, 900, 4, 0.9, -5, 0.38, -28)
    CLIPS[f"ns_softrunsteel{i + 1}"] = steel(S[i + 2], 0.84, 1200, 0.95, -5, 0.36, -24)
    CLIPS[f"ns_softrundirt{i + 1}"] = dirt(D[i + 1], G[i], 0.8, 1200, 4, 0.9, -5, 0.38, -24)

SOIL = (8.046, 9.435, 9.913)
for i, a in enumerate(SOIL):
    b = SOIL[(i + 1) % 3]
    # the Slinger trots on four legs: two soft pairs; the Moundjaw slaps its hands down and drags its rear; the Tender hurries
    # on small pads; under the Delver's foot the ground itself breaks
    CLIPS[f"nb_trot{i + 1}"] = dict(layers=[("208102", a, a + 0.3, 0.8, (80, 1500), 0, 0), ("208102", b, b + 0.3, 0.72, (80, 1300), -3, 0.13), ("567250", 1.0 + i * 0.44, 1.3 + i * 0.44, 0.7, (90, 1400), -7, 0.02)], eq=[(200, 800, 4)], max=0.4, fade=0.18, lufs=-25, rate=64000)
    CLIPS[f"nb_slap{i + 1}"] = dict(layers=[("847272", 0.09, 0.6, 0.72 - i * 0.05, (55, 900), 0, 0), ("208102", a, a + 0.4, 0.6, (60, 1100), 0, 0), ("278923", 24.16, 24.8, 0.66 + i * 0.05, (80, 1000), -2, 0.16)], eq=[(150, 600, 4)], max=0.62, fade=0.3, lufs=-22, rate=64000)
    CLIPS[f"nb_pad{i + 1}"] = dict(layers=[("208102", a, a + 0.25, 1.0, (90, 1100), 0, 0), ("208102", b, b + 0.3, 0.9, (90, 1100), 0, 0.11), ("278923", 24.16, 24.6, 0.9, (90, 1000), 4, 0.06), ("208102", a, a + 0.3, 0.86, (90, 1000), 2, 0.235)], eq=[(200, 700, 4)], max=0.46, fade=0.16, lufs=-28, rate=64000)
    CLIPS[f"nb_fall{i + 1}"] = dict(layers=[("691986", 1.38, 2.1, 0.5 - i * 0.03, (45, 700), 3, 0), ("847272", 0.09, 0.6, 0.5, (45, 600), 2, 0), ("489647", 2.45 + i * 0.6, 3.5 + i * 0.6, 0.66, (55, 1100), 0, 0.1), ("567250", 1.0 + i * 0.44, 1.9 + i * 0.44, 0.6, (80, 1300), -8, 0.2)], eq=[(150, 600, 5)], max=1.2, fade=0.7, lufs=-18, rate=64000)

if __name__ == "__main__":
    nebula_set.CLIPS = CLIPS
    nebula_set.main(sys.argv[sys.argv.index("--") + 1:])

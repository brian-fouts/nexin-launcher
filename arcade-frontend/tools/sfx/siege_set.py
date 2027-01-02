"""Builds Nexin Siege's first sounds (docs/art/nexin-siege.md "Sounds") from CC0 recordings; nothing is synthesized.

Run, as nebula_set.py (Blender's Python has numpy and an mp3 encoder; no Docker):
  blender -b --factory-startup -P tools/sfx/siege_set.py -- RAW_DIR OUT_DIR [clip...]
RAW_DIR holds each source as <id>.wav, mono 44.1 kHz 16 bit (afconvert -f WAVE -d LEI16@44100 -c 1 --mix): a number is
freesound.org/s/<id>/ (the HQ preview), b<number> is BigSoundBank's. Layers and the measured bar: see nebula_set.py.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nebula_set  # noqa: E402

SOURCES = {
    "b2853": "BigSoundBank #2853 Rifle: Shot #1, Joseph Sardin",
    "b2854": "BigSoundBank #2854 Rifle: Shot #2, Joseph Sardin",
    "b0085": "BigSoundBank #0085 Step on gravel, Joseph Sardin",
    "749711": "Steps boots on metal surface, RFCaldas",
    "396424": "Foot Steps.WAV, Joedozer",
    "586841": "Power Kick, Body Impact, 7x, Kinoton",
    "128227": "Injured Grunts, trettfilms",
    "643671": "Various Man Dying Grunts.mp3, SnowFightStudios",
    "504626": "BODY FALL - V HVY - DIRT, leonelmail",
    "725397": "An M16 Rifle being reloaded while empty; full sequence, seroutonin--deprived",
    "406197": "door metal big heavy close kinda slam thud echo offmic.wav, kyles",
    "218890": "Door Smash 1, qubodup",
    "675951": "S31-15 Shooting gallery; hitting metal targets.wav, craigsmith",
}


def shot(key, rate, hp=60):
    return dict(layers=[(key, 0.05, 0.75, rate, (hp, 5200), 0, 0)], eq=[(180, 500, 2), (3500, None, -4)], max=0.46, fade=0.24, lufs=-19)


def steel(a):  # a boot on a steel floor
    return dict(layers=[("749711", a, a + 0.42, 0.94, (70, 2600), 0, 0)], eq=[(250, 900, 5)], max=0.36, fade=0.16, lufs=-24, rate=64000)


def dirt(a, g, db=-1):  # a boot on hard ground, and the grit that shifts under it
    return dict(layers=[("396424", a, a + 0.4, 0.92, (60, 2600), 0, 0), ("b0085", g, g + 0.3, 0.55, (90, 1100), db, 0.01)], eq=[(60, 260, 4)], max=0.34, fade=0.16, lufs=-24, rate=64000)


def plate(a, k):  # a round on thick plate: the target's hit slowed until its ring is a thud, a steel door's weight under it
    return dict(layers=[("675951", a, a + 0.5, 0.3, (90, 900), 0, 0), ("406197", 0.3, 0.8, k, (60, 900), -2, 0)],
                eq=[(900, None, -8)], max=0.5, fade=0.28, lufs=-22, rate=64000)


def struck(k, g):  # a round in the body: a heavy blow, and the man's own voice
    return dict(layers=[("586841", k, k + 0.45, 1.0, (60, 2200), 0, 0), ("128227", g[0], g[1], 0.92, (110, 2200), g[2], 0.03)],
                eq=[(250, 800, 4)], max=0.5, fade=0.2, lufs=-20, rate=64000)


def dies(g, f):  # a short groan, then the body and its gear come down
    return dict(layers=[("643671", g[0], g[1], 0.9, (100, 2400), 6, 0), ("504626", 0.34, 1.35, 0.8, (60, 2200), 0, f), ("586841", 4.55, 5.0, 0.8, (50, 900), -3, f + 0.02)],
                eq=[(1800, None, -5)], max=1.9, fade=0.5, lufs=-19, rate=64000)


CLIPS = {
    "ns_shot1": shot("b2853", 0.96), "ns_shot2": shot("b2854", 0.94), "ns_shot3": shot("b2853", 0.88),
    "ns_plate1": plate(1.62, 0.95), "ns_plate2": plate(5.34, 1.1), "ns_plate3": plate(29.17, 0.85),
    "ns_hit1": struck(0.53, (1.2, 1.5, -4)), "ns_hit2": struck(8.53, (8.78, 9.08, -11)),
    "ns_die1": dies((0.24, 0.95), 0.5), "ns_die2": dies((6.77, 7.35), 0.48), "ns_die3": dies((11.57, 12.25), 0.55),
    "ns_steel1": steel(4.58), "ns_steel2": steel(3.26), "ns_steel3": steel(8.57), "ns_steel4": steel(15.4),
    "ns_dirt1": dirt(8.28, 0.05, 6), "ns_dirt2": dirt(10.55, 1.08, 4), "ns_dirt3": dirt(12.99, 1.65), "ns_dirt4": dirt(13.52, 3.88),
    # the magazine out, the new one home, the bolt; low-passed, with a heavy latch's weight under each
    "ns_reload": dict(layers=[("725397", 0.4, 0.75, 0.62, (90, 1500), 0, 0), ("749711", 8.57, 8.9, 0.9, (80, 900), -4, 0),
                              ("725397", 3.1, 3.5, 0.6, (90, 1500), -3, 0.95), ("749711", 11.33, 11.7, 0.8, (80, 900), 0, 0.97),
                              ("725397", 4.1, 4.5, 0.55, (90, 1300), 0, 1.65), ("749711", 5.22, 5.6, 1.0, (80, 900), -2, 1.67)],
                      eq=[(1200, None, -6)], max=2.2, fade=0.3, lufs=-23, rate=64000),
    # a team holds every flag: the base's great steel doors fall shut, twice, and the hall answers
    "ns_count": dict(layers=[("406197", 0.28, 1.6, 0.8, (50, 1600), 0, 0), ("218890", 1.95, 3.0, 0.8, (45, 1200), 0, 0),
                             ("406197", 0.28, 2.6, 0.62, (45, 1400), 2, 0.85), ("218890", 1.95, 3.6, 0.66, (40, 1000), 1, 0.85)],
                     eq=[(250, 700, 3)], max=2.8, fade=1.1, lufs=-18),
}

if __name__ == "__main__":
    nebula_set.CLIPS = CLIPS
    nebula_set.main(sys.argv[sys.argv.index("--") + 1:])

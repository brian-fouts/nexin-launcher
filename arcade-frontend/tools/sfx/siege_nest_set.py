"""Builds the sounds of Nexin Siege's second map, The Diggings (docs/art/nexin-siege.md "Bug Hunt", "Sounds"), from CC0
recordings; nothing is synthesized.

  blender -b --factory-startup -P tools/sfx/siege_nest_set.py -- RAW_DIR OUT_DIR [clip...]
RAW_DIR holds each source as <freesound id>.wav, mono 44.1 kHz 16 bit. Layers and the measured bar: see nebula_set.py.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nebula_set  # noqa: E402

SOURCES = {
    "567250": "Dropping Rocks, iwanPlays",
    "567251": "Stones Falling, iwanPlays",
    "381547": "Falling and rolling stones.wav, Tumbleweed3288",
    "691986": "Bag of rubble being tossed, Sadiquecat",
    "382258": "Cracks & Crunches -of Celery.wav, GJOS",
    "320353": "Metal Ammo Box, wchrapcynski",
    "749711": "Steps boots on metal surface, RFCaldas",
}


def earth(a, b):  # many small hard feet on dry ground: four or five stones dropped one after another, slowed
    return dict(layers=[("567251", a, a + 0.5, 1.0, (100, 3400), 2, 0), ("567250", b, b + 0.5, 0.85, (80, 2200), -4, 0.03)], eq=[(2200, None, -3), (1000, 2200, 4), (90, 260, 3)], max=0.5, fade=0.2, lufs=-25, rate=64000)


def steel(a, m, s):  # the same feet on a steel deck: the plate's dull knock under each
    return dict(layers=[("567251", a, a + 0.45, 1.0, (100, 2400), 0, 0), ("749711", s, s + 0.3, 1.25, (90, 900), 0, 0), ("749711", s, s + 0.3, 1.4, (110, 900), -3, 0.13), ("320353", m, m + 0.25, 1.0, (100, 900), -7, 0.24)],
                eq=[(1000, None, -2), (90, 260, 3)], max=0.48, fade=0.2, lufs=-25, rate=64000)


CLIPS = {
    "nb_patter1": earth(1.00, 1.38), "nb_patter2": earth(1.52, 1.88), "nb_patter3": earth(2.02, 1.52),
    "nb_steel1": steel(1.00, 5.88, 4.58), "nb_steel2": steel(1.52, 7.23, 8.57), "nb_steel3": steel(2.02, 8.26, 3.26),
    # the bite: something hard gives way between two stones
    "nb_bite1": dict(layers=[("382258", 0.40, 0.80, 0.42, (80, 2600), 0, 0), ("691986", 1.38, 1.75, 0.9, (60, 900), -4, 0)], eq=[(800, 2200, 4)], max=0.55, fade=0.25, lufs=-20, rate=64000),
    "nb_bite2": dict(layers=[("382258", 3.22, 3.60, 0.38, (80, 2600), 0, 0), ("691986", 1.38, 1.75, 0.8, (60, 900), -4, 0)], eq=[(800, 2200, 4)], max=0.55, fade=0.25, lufs=-20, rate=64000),
    # gnawing at a building: a shorter crunch on a full steel box
    "nb_gnaw1": dict(layers=[("382258", 0.40, 0.85, 0.5, (90, 2200), 0, 0), ("567250", 1.36, 1.8, 0.8, (80, 1400), -3, 0.04), ("320353", 7.23, 7.6, 0.85, (110, 900), -8, 0.02)], eq=[(800, 2000, 3)], max=0.5, fade=0.2, lufs=-23, rate=64000),
    "nb_gnaw2": dict(layers=[("382258", 3.20, 3.65, 0.48, (90, 2200), 0, 0), ("567251", 1.50, 1.95, 0.8, (80, 1400), -3, 0.04), ("320353", 8.26, 8.7, 0.85, (110, 900), -8, 0.02)], eq=[(800, 2000, 3)], max=0.5, fade=0.2, lufs=-23, rate=64000),
    # it dies: the shell cracks, then the slabs drop in a heap
    "nb_die1": dict(layers=[("382258", 3.22, 3.5, 0.55, (90, 3200), 3, 0), ("567251", 0.98, 1.5, 0.75, (70, 1500), 0, 0.02), ("691986", 1.38, 2.1, 0.8, (55, 1200), 2, 0.3), ("567250", 1.36, 2.1, 0.8, (80, 1100), -5, 0.34)], eq=[(800, 2200, 4)], max=1.1, fade=0.45, lufs=-20, rate=64000),
    "nb_die2": dict(layers=[("382258", 0.40, 0.7, 0.5, (90, 3200), 3, 0), ("567251", 1.50, 2.0, 0.7, (70, 1500), 0, 0.02), ("691986", 1.38, 2.1, 0.72, (55, 1200), 2, 0.3), ("567250", 1.88, 2.6, 0.75, (80, 1100), -5, 0.34)], eq=[(800, 2200, 4)], max=1.15, fade=0.45, lufs=-20, rate=64000),
    # it climbs out: stones roll off the rim and back into the hole
    "nb_stones1": dict(layers=[("567250", 1.00, 3.2, 0.72, (90, 2400), 0, 0), ("381547", 11.55, 12.5, 0.55, (70, 900), -6, 0.25)], eq=[(700, 1600, 4)], max=1.5, fade=0.8, lufs=-23, rate=64000),
    "nb_stones2": dict(layers=[("567251", 1.00, 3.0, 0.68, (90, 2400), 0, 0), ("381547", 18.3, 19.2, 0.5, (70, 900), -6, 0.3)], eq=[(700, 1600, 4)], max=1.6, fade=0.85, lufs=-23, rate=64000),
}

if __name__ == "__main__":
    nebula_set.CLIPS = CLIPS
    nebula_set.main(sys.argv[sys.argv.index("--") + 1:])

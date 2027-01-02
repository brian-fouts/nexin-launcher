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
    "208102": "Soil Steps, Phil25",
    "278923": "soil_17b_boots_shuffle_tap.wav, sturmankin",
    "489647": "RockSlide22, falcospizaetus",
    "488660": "Tumbling Rocks, Fission9",
    "811116": "log collapse 1, Logicogonist",
    "606933": "large diesel emergency generator is running, Garuda1982",
    "516759": "Small Diesel Generator, jameswrowles",
    "886830": "Machine Shutdown, Qvantor",
    "847272": "wet clay thud, HighWaistedPants",
    "546089": "wet splat squish 01.wav, 45t",
    "543775": "walking through thick wet mud.wav, walthamstow_walker",
}


def earth(a, b):  # many small hard feet on dry ground: four or five stones dropped one after another, slowed
    return dict(layers=[("567251", a, a + 0.5, 1.0, (100, 3400), 2, 0), ("567250", b, b + 0.5, 0.85, (80, 2200), -4, 0.03)], eq=[(2200, None, -3), (1000, 2200, 4), (90, 260, 3)], max=0.5, fade=0.2, lufs=-25, rate=64000)


def steel(a, m, s):  # the same feet on a steel deck: the plate's dull knock under each
    return dict(layers=[("567251", a, a + 0.45, 1.0, (100, 2400), 0, 0), ("749711", s, s + 0.3, 1.25, (90, 900), 0, 0), ("749711", s, s + 0.3, 1.4, (110, 900), -3, 0.13), ("320353", m, m + 0.25, 1.0, (100, 900), -7, 0.24)],
                eq=[(1000, None, -2), (90, 260, 3)], max=0.48, fade=0.2, lufs=-25, rate=64000)


def soil(a, r=1.0):  # a boot sinks in loose earth: duller and softer than on hard ground
    return dict(layers=[("208102", a - 0.06, a + 0.3, 0.8 * r, (90, 1800), 0, 0), ("208102", a - 0.03, a + 0.3, 0.7 * r, (90, 1800), -1, 0.07), ("278923", 24.16, 24.6, 0.8, (90, 1500), 2, 0.07), ("208102", a - 0.02, a + 0.3, 0.6 * r, (90, 1500), 4, 0.19)], eq=[(70, 130, -6), (280, 900, 6)], max=0.52, fade=0.18, lufs=-27, rate=64000)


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
    # boots in soft earth
    "nb_soft1": soil(8.08), "nb_soft2": soil(9.47, 0.95), "nb_soft3": soil(9.94), "nb_soft4": soil(10.40, 0.96),
    # the Slinger: its tail heaves a lump of wet clay out behind it; the lump lands: mud, a thud of clay, wet soil under it
    "nb_heave1": dict(layers=[("543775", 2.70, 3.3, 0.62, (70, 1500), 0, 0), ("278923", 24.16, 24.8, 0.7, (80, 1200), 2, 0.05)], eq=[(250, 900, 4)], max=0.75, fade=0.3, lufs=-25, rate=64000),
    "nb_heave2": dict(layers=[("543775", 2.72, 3.3, 0.56, (70, 1500), 0, 0), ("543775", 10.62, 11.2, 0.56, (70, 1100), -3, 0.09), ("278923", 24.16, 24.8, 0.6, (80, 1200), 1, 0.0)], eq=[(250, 900, 4)], max=0.75, fade=0.3, lufs=-25, rate=64000),
    "nb_splat1": dict(layers=[("847272", 0.10, 0.6, 0.9, (55, 1400), 1, 0), ("546089", 74.78, 75.4, 0.8, (80, 2200), -1, 0.01), ("208102", 8.02, 8.5, 0.7, (80, 1600), -2, 0.05)], eq=[(300, 1100, 5)], max=0.7, fade=0.3, lufs=-20, rate=64000),
    "nb_splat2": dict(layers=[("847272", 0.10, 0.6, 0.82, (55, 1400), 1, 0), ("543775", 10.62, 11.1, 0.7, (80, 2200), -1, 0), ("208102", 9.41, 9.9, 0.7, (80, 1600), -2, 0.05)], eq=[(300, 1100, 5)], max=0.7, fade=0.3, lufs=-20, rate=64000),
    "nb_splat3": dict(layers=[("847272", 0.10, 0.6, 0.97, (55, 1400), 1, 0), ("546089", 74.78, 75.4, 0.68, (80, 2200), -2, 0.01), ("543775", 11.84, 12.3, 0.66, (80, 1800), -3, 0.02), ("208102", 9.88, 10.3, 0.7, (80, 1600), -3, 0.05)], eq=[(300, 1100, 5)], max=0.7, fade=0.3, lufs=-20, rate=64000),
    # the Moundjaw: earth moves under the floor, each push louder than the last, all through its 0.9 s of warning; then one
    # thud as it breaks through; hands that throw soil aside
    "nb_bulge1": dict(layers=[("489647", 2.90, 3.72, 0.78, (50, 1000), 33, 0), ("489647", 5.10, 6.05, 0.70, (50, 1200), 33, 0.0), ("208102", 8.02, 8.5, 0.60, (70, 1000), -4, 0.06), ("208102", 9.41, 9.9, 0.60, (70, 1200), -3, 0.36), ("489647", 3.70, 4.5, 0.66, (50, 1200), 0, 0.45), ("278923", 24.16, 24.8, 0.7, (80, 1200), 3, 0.62), ("208102", 9.88, 10.3, 0.60, (70, 1200), 0, 0.74)], eq=[(200, 800, 4)], max=1.06, fade=0.08, swell=0.9, lufs=-20, rate=64000),
    "nb_bulge2": dict(layers=[("489647", 3.00, 3.80, 0.76, (50, 1000), 33, 0), ("489647", 5.20, 6.15, 0.66, (50, 1200), 33, 0.0), ("208102", 9.88, 10.3, 0.60, (70, 1000), -4, 0.05), ("208102", 10.34, 10.8, 0.60, (70, 1200), -3, 0.34), ("489647", 4.60, 5.4, 0.62, (50, 1200), 0, 0.46), ("278923", 24.16, 24.8, 0.66, (80, 1200), 3, 0.60), ("208102", 8.02, 8.5, 0.60, (70, 1200), 0, 0.75)], eq=[(200, 800, 4)], max=1.06, fade=0.08, swell=0.9, lufs=-20, rate=64000),
    "nb_breach1": dict(layers=[("691986", 1.38, 2.0, 0.62, (50, 900), 4, 0), ("847272", 0.10, 0.6, 0.70, (50, 900), 3, 0.005), ("208102", 8.02, 8.5, 0.6, (70, 1400), 0, 0.06), ("567250", 1.36, 2.1, 0.7, (80, 1500), -9, 0.18)], eq=[(200, 700, 4)], max=0.95, fade=0.45, lufs=-17, rate=64000),
    "nb_breach2": dict(layers=[("691986", 1.38, 2.0, 0.56, (50, 900), 4, 0), ("847272", 0.10, 0.6, 0.76, (50, 900), 3, 0.005), ("208102", 9.41, 9.9, 0.6, (70, 1400), 0, 0.06), ("567251", 1.50, 2.1, 0.7, (80, 1500), -9, 0.18)], eq=[(200, 700, 4)], max=0.95, fade=0.45, lufs=-17, rate=64000),
    "nb_scoop1": dict(layers=[("278923", 24.16, 24.8, 0.8, (70, 1500), 2, 0), ("208102", 8.02, 8.5, 0.66, (70, 1500), 0, 0.02), ("208102", 9.88, 10.3, 0.66, (70, 1500), 0, 0.22), ("278923", 24.16, 24.8, 0.74, (70, 1400), 1, 0.24), ("489647", 2.45, 3.2, 0.7, (55, 800), -5, 0.20)], eq=[(70, 130, -3), (280, 900, 5)], max=0.95, fade=0.35, lufs=-23, rate=64000),
    "nb_scoop2": dict(layers=[("278923", 24.16, 24.8, 0.75, (70, 1500), 2, 0), ("208102", 9.41, 9.9, 0.66, (70, 1500), 0, 0.02), ("208102", 10.34, 10.8, 0.66, (70, 1500), 0, 0.21), ("278923", 24.16, 24.8, 0.82, (70, 1400), 1, 0.23), ("489647", 3.7, 4.5, 0.7, (55, 800), -5, 0.20)], eq=[(70, 130, -3), (280, 900, 5)], max=0.95, fade=0.35, lufs=-23, rate=64000),
    # the generator: two diesels at work, one of them hunting, hardly turning over, and its end
    "nb_diesel": dict(layers=[("606933", 10.0, 14.5, 1.0, (55, 900), 0, 0), ("516759", 40.0, 44.5, 0.8, (90, 1400), -4, 0)], eq=[(200, 700, 5), (1200, None, -4)], max=9, fade=0, loop=0.6, rate=64000, lufs=-24),
    "nb_rough": dict(layers=[("516759", 2.45, 5.9, 0.72, (70, 1400), 0, 0), ("606933", 10.0, 14.5, 0.85, (55, 600), -5, 0)], eq=[(200, 700, 5), (1200, None, -4)], max=9, fade=0, loop=0.5, rate=64000, lufs=-24),
    "nb_stumble": dict(layers=[("516759", 2.45, 4.2, 0.42, (55, 1000), 0, 0), ("886830", 2.6, 4.6, 0.6, (55, 900), 0, 0), ("606933", 20.0, 24.0, 0.5, (50, 500), -4, 0)], eq=[(215, 245, -9), (300, 800, 5)], max=9, fade=0, loop=0.5, rate=64000, lufs=-25),
    "nb_gdown": dict(layers=[("811116", 0.5, 2.3, 0.62, (60, 1500), 0, 0), ("320353", 7.23, 7.9, 0.5, (70, 1000), -3, 0.25), ("886830", 1.2, 4.6, 0.8, (50, 900), -4, 0.3)], eq=[(200, 700, 3), (1400, None, -4)], max=3.2, fade=1.4, lufs=-18, rate=64000),
    # rock: a mouth or a dug hole falls shut, something cracks, the core bursts, the pillar is rammed, the digging
    "nb_slide1": dict(layers=[("489647", 2.45, 5.6, 0.85, (60, 1900), 0, 0), ("488660", 1.45, 3.6, 0.7, (80, 1500), -2, 0.1)], eq=[(250, 900, 4)], max=2.8, fade=1.5, lufs=-19, rate=64000),
    "nb_slide2": dict(layers=[("489647", 3.7, 6.9, 0.76, (55, 1900), 3, 0), ("488660", 2.6, 4.9, 0.62, (80, 1300), -5, 0.05)], eq=[(250, 900, 4)], max=2.8, fade=1.5, lufs=-19, rate=64000),
    "nb_crack1": dict(layers=[("382258", 3.22, 3.6, 0.36, (80, 2200), 2, 0), ("488660", 1.48, 2.3, 0.6, (80, 1200), -3, 0.06), ("691986", 1.38, 1.9, 0.8, (60, 900), 0, 0.03)], eq=[(500, 1400, 4)], max=0.95, fade=0.5, lufs=-20, rate=64000),
    "nb_crack2": dict(layers=[("382258", 0.40, 0.8, 0.36, (80, 2200), 2, 0), ("488660", 4.14, 5.0, 0.7, (80, 1400), 0, 0.06)], eq=[(500, 1400, 4)], max=0.95, fade=0.5, lufs=-20, rate=64000),
    "nb_burst": dict(layers=[("691986", 1.38, 2.3, 0.5, (50, 1200), 3, 0), ("489647", 2.45, 4.0, 0.5, (50, 420), 5, 0.1), ("489647", 2.45, 6.0, 0.72, (55, 1700), 4, 0.05), ("488660", 1.48, 4.6, 0.6, (70, 1300), -4, 0.2)], eq=[(90, 300, 5)], max=3.8, fade=2.0, lufs=-17, rate=64000),
    "nb_ram": dict(layers=[("691986", 1.38, 2.0, 0.6, (50, 1100), 3, 0), ("488660", 1.48, 3.4, 0.62, (70, 1400), 0, 0.05)], eq=[(200, 800, 4)], max=1.6, fade=0.9, lufs=-18, rate=64000),
    "nb_dig": dict(layers=[("489647", 0.1, 5.4, 0.62, (50, 900), 0, 0)], eq=[(150, 600, 6)], max=9, fade=0, loop=0.8, rate=64000, lufs=-21),
}

if __name__ == "__main__":
    nebula_set.CLIPS = CLIPS
    nebula_set.main(sys.argv[sys.argv.index("--") + 1:])

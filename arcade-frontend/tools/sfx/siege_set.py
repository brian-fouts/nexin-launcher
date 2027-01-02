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
    # plan step 4: the heavy, the medic and the shop
    "377786": "gun_.22mm_7.5mm_9mm_close_single_shots_m10.wav, johanwestling",
    "232954": "shotgun UTS-15 slugshot with pump action.wav, klangfabrik",
    "486060": "R11-58-Loud Shotgun Blasts.wav, craigsmith",
    "249298": "rpg launcher  three shots.wav, klangfabrik",
    "516914": "Explosion, Medium Blast, Kinoton",
    "320353": "Metal Ammo Box, wchrapcynski",
    "383800": "Metal Latch Sound Effect 2",
    "740045": "Syringe Pop, Chaos-Kid",
    "554445": "Bag Sounds, Movement, Searching, Zipper,.wav, The_Runner_01",
    # plan step 5: the engineer and what he builds
    "438496": "G32-12-Arc Welding.wav, craigsmith",
    "637811": "scissor lifts machines up down hydraulic movements2.flac, kyles",
    "675850": "S37-27 Various side swipes and metallic crashes; fire or steam.wav, craigsmith",
    "866648": "Hydraulic press working and shut down, Andriejus",
    # plan step 6: the infiltrator
    "415960": "high-voltage-discharge-1.wav, follytowers",
    "855840": "Whoosh - 60cm ish stick Best-of - Multitake Stereo, Sadiquecat",
    "701647": "Fabric Flapping, IENBA",
    # step 6b: the plasma rifle, the carbine and the energy core
    "256510": "Gas Start, HunteR4708",
    "197800": "Chalumeau.wav, rombart",
    "396240": "Welding_Electric Sparks.wav, weaveofkev",
    "262510": "Gym Lights Powering Up, OBXJohn",
    "688743": "Big switch, Video-Beb",
    # plan step 7: the workshop and the armoured car
    "616811": "121031 Truck engine start, pull away on urban residential street, Toronto.wav, TRP",
    "435656": "FORD LTL 9000_engine start and idle.wav, YellowJacketStudios",
    "187676": "Driving Tank Engine.flac, qubodup",
    "637161": "auto car or van stop brake skid gravel short.flac, kyles",
    "637162": "auto car driving on gravel ext deep bassy.flac, kyles",
    "397932": "Impact wrench in the open air, jacekksiazek",
    "273722": "Angle Grinder, lextrack",
    "496264": "Hammer, metal, 16GPanskaToman_Kristian",
    # step 6c: grenades, smoke and the pulse
    "428337": "Canvas Dropcloth Snap 1, zembacraftworks",
    "428336": "Canvas Dropcloth Snap 2, zembacraftworks",
    "438858": "G55-04-Cannon Wind.wav, craigsmith",
    "551429": "Gas Grenade.wav, Themiwa100",
    "642961": "Fire Extinguisher, tranzfusion",
    "383781": "Man Coughing Sick Cough",
    "336529": "Cough",
    "743360": "Strong Double Cough, qubodup",
    "51136": "Coughing Young Man (me).wav, RutgerMuller",
    "675728": "S09-15 Falling rock & dirt debris.wav, craigsmith",
    "703247": "Big falling debris (crash), xkeril",
    "530209": "Debris Falling on Tank 1.wav, Richard27",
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


def gun(key, a, rate, body, bdb, lp=3600, n=0.42, fade=0.2, kbps=96000, lufs=-19, eq=()):
    """Another gun: the crack of one recorded shot slowed by `rate`, and under it `body`, a deeper recorded report, for the weight"""
    b, b0, b1, br = body
    return dict(layers=[(key, a, a + n * rate + 0.1, rate, (70, lp), 0, 0), (b, b0, b1, br, (45, 420), bdb, 0)], eq=[(2600, None, -5), *eq], max=n, fade=fade, lufs=lufs, rate=kbps)


DEEP, BLAST = ("249298", 7.86, 8.6, 1.0), ("516914", 0.31, 1.0, 1.0)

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
# plan step 4. The battle rifle cracks deeper and longer than the rifle; the submachine gun is short and dry; the shotgun booms
# and its pump follows; the heavy's gun thumps; the pistol is the lightest.
THUMP = [(30, 105, -9), (140, 700, 4)]  # a small speaker has no 60 Hz: the thump sits above it
CLIPS.update({
    "ns_battle1": gun("b2853", 0.05, 0.74, DEEP, -4, 3200, 0.6, 0.3), "ns_battle2": gun("b2854", 0.05, 0.72, DEEP, -4, 3200, 0.6, 0.3),
    "ns_smg1": gun("377786", 16.68, 0.9, DEEP, -2, 3000, 0.3, 0.14, 64000, -21), "ns_smg2": gun("377786", 42.89, 0.84, DEEP, -1, 2600, 0.3, 0.14, 64000, -21),
    "ns_hmg1": gun("b2854", 0.05, 0.62, BLAST, -9, 2400, 0.42, 0.2, eq=THUMP), "ns_hmg2": gun("b2853", 0.05, 0.6, BLAST, -9, 2400, 0.42, 0.2, eq=THUMP),
    "ns_pistol1": gun("377786", 6.92, 0.95, DEEP, -4, 3000, 0.34, 0.18, 64000, -21), "ns_pistol2": gun("377786", 45.88, 0.86, DEEP, -4, 2600, 0.34, 0.18, 64000, -21),
    # the boom, then the pump: back and home, low-passed so it clacks and does not tick
    "ns_shotgun1": dict(layers=[("486060", 0.55, 1.5, 0.9, (60, 2600), 0, 0), BLAST[:3] + (1.0, (45, 380), -4, 0), ("383800", 1.0, 1.35, 0.8, (90, 1500), -9, 0.5), ("320353", 3.35, 3.5, 0.9, (80, 1100), -10, 0.68)], eq=THUMP, max=0.95, fade=0.22, lufs=-19),
    "ns_shotgun2": dict(layers=[("486060", 5.86, 6.8, 0.84, (60, 2600), 0, 0), BLAST[:3] + (0.9, (45, 380), -4, 0), ("383800", 1.0, 1.35, 0.74, (90, 1500), -9, 0.5), ("320353", 2.7, 2.85, 0.9, (80, 1100), -10, 0.68)], eq=THUMP, max=0.95, fade=0.22, lufs=-19),
    # the rocket leaves: a deep push and the roar going away
    "ns_launch1": dict(layers=[("249298", 7.86, 9.3, 0.9, (50, 2600), 0, 0)], eq=[(80, 260, 3)], max=1.3, fade=0.7, lufs=-18),
    "ns_launch2": dict(layers=[("249298", 3.95, 5.6, 0.82, (50, 2200), 0, 0), DEEP + ((45, 300), 0, 0)], eq=[(80, 260, 3)], max=1.3, fade=0.7, lufs=-18),
    # grenade and rocket going off: a blast with its tail; the crack of a shot in front so it starts at once
    "ns_boom1": dict(layers=[("516914", 0.31, 2.4, 1.0, (40, 2400), 0, 0), ("249298", 3.95, 5.5, 0.6, (90, 1500), -2, 0), ("b2853", 0.05, 0.5, 0.55, (90, 1800), -6, 0)], eq=[(40, 75, -6), (150, 600, 4)], max=1.7, fade=1.0, lufs=-16),
    "ns_boom2": dict(layers=[("516914", 0.31, 2.4, 0.86, (40, 2000), 0, 0), ("249298", 0.1, 1.6, 0.55, (90, 1500), -2, 0), ("b2854", 0.05, 0.5, 0.5, (90, 1800), -6, 0)], eq=[(40, 75, -6), (150, 600, 4)], max=1.7, fade=1.0, lufs=-16),
    "ns_throw1": dict(layers=[("396424", 10.55, 11.05, 0.8, (70, 1600), 0, 0), ("554445", 0.5, 1.0, 0.8, (90, 1400), 2, 0), ("b0085", 1.65, 2.1, 0.55, (90, 1100), 0, 0.05)], eq=[(70, 260, 6), (900, None, -6)], max=0.6, fade=0.3, lufs=-25, rate=64000),
    # the can on the ground: a full steel box struck, and grit
    "ns_bounce1": dict(layers=[("320353", 5.88, 6.2, 0.9, (80, 1000), 0, 0), ("b0085", 0.05, 0.4, 0.55, (90, 900), -8, 0)], eq=[], max=0.36, fade=0.18, lufs=-24, rate=64000),
    "ns_bounce2": dict(layers=[("320353", 7.23, 7.6, 0.9, (80, 1000), 0, 0), ("b0085", 1.08, 1.5, 0.55, (90, 900), -4, 0)], eq=[], max=0.45, fade=0.24, lufs=-24, rate=64000),
    # the injector: a dull press of its plunger and the cloth of a sleeve
    "ns_heal1": dict(layers=[("740045", 0.58, 0.72, 0.4, (80, 700), -3, 0.06), ("383800", 1.0, 1.3, 0.6, (80, 800), -4, 0), ("554445", 0.5, 1.1, 0.8, (90, 1200), 0, 0)], eq=[], max=0.6, fade=0.25, lufs=-25, rate=64000),
    # bought: a heavy case set down on the counter and its clasp
    # the short reload (pistol, 1.2 s) and the long one (belt box, rocket: 4 s): off, home, shut
    "ns_reload_short": dict(layers=[("725397", 0.4, 0.75, 0.7, (90, 1500), 0, 0), ("749711", 8.57, 8.9, 0.95, (80, 900), -4, 0), ("725397", 3.1, 3.5, 0.68, (90, 1500), -2, 0.62), ("749711", 11.33, 11.7, 0.85, (80, 900), 0, 0.64)], eq=[(1200, None, -6)], max=1.2, fade=0.25, lufs=-23, rate=64000),
    "ns_reload_long": dict(layers=[("383800", 1.0, 1.35, 0.62, (80, 1300), 0, 0), ("320353", 7.23, 7.6, 0.8, (80, 900), -3, 0.5), ("320353", 5.88, 6.3, 0.8, (70, 900), 0, 1.7), ("749711", 8.57, 8.95, 0.8, (80, 900), -2, 1.72), ("725397", 4.1, 4.5, 0.5, (90, 1300), 0, 2.7), ("383800", 1.0, 1.35, 0.58, (80, 1200), 1, 3.35), ("749711", 5.22, 5.6, 0.8, (80, 900), 0, 3.37)], eq=[(1200, None, -6)], max=3.95, fade=0.35, lufs=-23, rate=64000),
    "ns_buy": dict(layers=[("320353", 8.26, 8.7, 0.85, (70, 1000), 0, 0), ("749711", 8.57, 8.95, 0.9, (80, 1200), -4, 0.02), ("383800", 1.0, 1.35, 0.72, (90, 1300), -3, 0.2)], eq=[], max=0.65, fade=0.25, lufs=-22, rate=64000),
})

# plan step 5. Work on steel: an arc burning low with the knock of a tool on plate; a part locked home; a turret swinging
# round on its ring; its gun, drier and more iron than a soldier's; and a turret or a barricade going down.
def weld(a, b, k, kr):
    return dict(layers=[("438496", a, b, 0.8, (70, 1700), 0, 0), ("675951", k, k + 0.35, 0.34, (80, 800), -5, 0.12), ("675850", 37.0, 38.0, 0.6, (90, 1100), -10, 0)],
                eq=[(300, 420, -6), (100, 260, 7)], max=0.8, fade=0.3, lufs=-25, rate=64000)


def locks(box, d, k):  # a steel part set down, then its clamp thrown
    return dict(layers=[("320353", box, box + 0.42, 0.72, (70, 1000), 0, 0), ("866648", 7.01, 7.3, d, (60, 1000), -4, 0.02), ("383800", 1.0, 1.35, k, (80, 1100), -3, 0.26)],
                eq=[(120, 260, 3)], max=0.75, fade=0.28, lufs=-23, rate=64000)


def falls(a, b, r, blast):
    boom = [("516914", 0.31, 2.0, 0.95, (40, 1900), 0, 0), ("249298", 3.95, 5.2, 0.6, (90, 1300), -5, 0)] if blast else []
    return dict(layers=[*boom, ("675850", a, b, r, (60, 1700), -3 if blast else 0, 0.12 if blast else 0), ("406197", 0.28, 1.3, 0.75, (50, 900), -6, 0.45)],
                eq=[(40, 75, -5), (150, 500, 3), (1500, None, -5)], max=1.8, fade=0.9, lufs=-17 if blast else -21, rate=80000)


CLIPS.update({
    "ns_weld1": weld(1.28, 1.72, 1.62, 1), "ns_weld2": weld(0.58, 0.98, 29.17, 1),
    "ns_lock1": locks(5.88, 0.8, 0.66), "ns_lock2": locks(7.23, 0.72, 0.6), "ns_lock3": locks(8.26, 0.66, 0.7),
    "ns_turn1": dict(layers=[("637811", 4.2, 4.5, 0.42, (70, 700), 0, 0), ("749711", 8.57, 8.95, 0.7, (70, 800), -2, 0)], eq=[(430, 500, -6)], max=0.6, fade=0.3, lufs=-27, rate=64000),
    "ns_turn2": dict(layers=[("637811", 9.72, 10.0, 0.5, (70, 700), 0, 0), ("749711", 11.33, 11.7, 0.66, (70, 800), -2, 0)], eq=[], max=0.6, fade=0.3, lufs=-27, rate=64000),
    "ns_turret1": dict(layers=[("b2853", 0.05, 0.5, 0.8, (80, 2400), 0, 0), ("675951", 1.62, 2.0, 0.5, (90, 900), -5, 0.01), DEEP + ((45, 420), -3, 0)], eq=[(1800, None, -5)], max=0.32, fade=0.16, lufs=-20, rate=64000),
    "ns_turret2": dict(layers=[("b2854", 0.05, 0.5, 0.77, (80, 2400), 0, 0), ("675951", 5.34, 5.7, 0.5, (90, 900), -5, 0.01), DEEP + ((45, 420), -3, 0)], eq=[(1800, None, -5)], max=0.32, fade=0.16, lufs=-20, rate=64000),
    "ns_wreck1": falls(0.61, 2.4, 0.9, True), "ns_wreck2": falls(19.53, 20.6, 0.8, True), "ns_crash1": falls(17.85, 20.5, 1.0, False),
})

# plan step 6. Plasma: a great spark and an arc, slowed until they growl, on a deep push; where it lands, the same with a blast
# under it. The blade: the air it goes through and his sleeve. Going unseen and coming back: heavy cloth, for his own ears.


def plasma(a, w, r, body):
    return dict(layers=[("415960", a, a + 0.6, r, (80, 1500), 0, 0), ("438496", w, w + 0.42, 0.55, (90, 1300), -3, 0.02), body],
                eq=[(40, 80, -6), (150, 600, 4), (1600, None, -6)], max=0.75, fade=0.45, lufs=-18, rate=80000)


def blade(a, r, c):
    return dict(layers=[("855840", a, a + 0.3, r, (70, 1500), 0, 0), ("701647", c, c + 0.4, 0.8, (80, 1400), 1, 0.0)], eq=[(140, 190, -4), (350, 900, 4)], max=0.5, fade=0.2, lufs=-23, rate=64000)


def cloth(a, b, r):
    return dict(layers=[("701647", a, b, r, (70, 1300), 0, 0), ("554445", 0.5, 1.0, 0.6, (70, 900), -6, 0.05)], eq=[(100, 260, 4), (1500, None, -6)], max=0.9, fade=0.4, lufs=-27, rate=64000)


CLIPS.update({
    "ns_plasma1": plasma(9.56, 1.28, 0.6, ("249298", 7.86, 8.7, 0.8, (50, 600), 0, 0)), "ns_plasma2": plasma(13.1, 0.6, 0.55, ("249298", 3.95, 4.9, 0.75, (50, 600), 0, 0)),
    "ns_burst1": plasma(26.56, 1.28, 0.5, ("516914", 0.31, 1.2, 0.8, (50, 800), 0, 0)), "ns_burst2": plasma(9.56, 0.6, 0.48, ("516914", 0.31, 1.2, 0.7, (50, 800), 0, 0)),
    "ns_blade1": blade(18.85, 0.62, 1.25), "ns_blade2": blade(9.58, 0.68, 6.66),
    "ns_veil1": cloth(3.82, 4.57, 0.7), "ns_unveil1": cloth(5.6, 6.3, 0.78),
})

# step 6b. A gas ring catching is the plasma rifle's shot, a blowtorch's first puff and a soft push under it; the carbine's is
# shorter and lighter, not higher. It lands with the wet spit of a weld. Charging: a hall's big lamps humming up until their
# switch falls home, as long as the hands take. No charge left: the same kind of switch, dull.


def burner(r, puff, body, n=0.34, lufs=-19.5, bdb=-7):
    return dict(layers=[("256510", 2.8, 3.02, r, (90, 3000), 0, 0), ("197800", puff, puff + 0.3, 0.9, (350, 2600), 1, 0), body + (bdb, 0)],
                eq=[(40, 75, -6), (400, 1400, 6), (2000, None, -3)], max=n, fade=n * 0.55, lufs=lufs, rate=64000)


def sizzle(a, b, r):
    return dict(layers=[("396240", a, a + 0.24, r, (300, 2600), 4, 0), ("438496", b, b + 0.3, 0.7, (250, 2200), 0, 0), ("197800", 34.6, 34.8, 0.7, (70, 700), 3, 0)],
                eq=[(500, 1400, 2), (1900, None, -4)], max=0.34, fade=0.2, lufs=-23, rate=64000)


def hum(at, swell):  # swell: (rate, db, second it comes in); the switch falls `at`
    return dict(layers=[*(("262510", 0.05, 0.05 + min(3.6, (at - s) * r + 0.1), r, (170, 1300), db + 4, s) for r, db, s in swell),
                        ("262510", 7.1, 7.75, 0.8, (55, 1300), -9, at), ("749711", 8.57, 8.95, 0.75, (70, 800), -6, at)],
                eq=[(300, 900, 7), (1300, None, -6)], max=at + 0.42, fade=0.3, lufs=-23, rate=64000)


CLIPS.update({
    "ns_burner1": burner(0.8, 34.6, ("516914", 0.31, 0.8, 1.0, (50, 420))), "ns_burner2": burner(0.72, 35.75, ("516914", 0.31, 0.8, 0.9, (50, 420))), "ns_burner3": burner(0.86, 34.52, ("249298", 7.86, 8.4, 0.9, (50, 420))),
    "ns_torch1": burner(1.0, 34.6, ("249298", 7.86, 8.3, 1.0, (60, 420)), 0.3, -21.5, -11), "ns_torch2": burner(0.9, 34.64, ("249298", 3.95, 4.4, 1.0, (60, 420)), 0.3, -21.5, -11), "ns_torch3": burner(0.84, 34.56, ("249298", 7.86, 8.3, 0.9, (60, 420)), 0.3, -21.5, -11),
    "ns_sizzle1": sizzle(1.6, 1.28, 0.6), "ns_sizzle2": sizzle(1.95, 0.58, 0.58), "ns_sizzle3": sizzle(1.62, 1.42, 0.5),
    "ns_recharge": hum(2.08, ((1.0, 0, 0.0), (1.12, 1, 0.7), (1.25, 3, 1.25))), "ns_recharge_long": hum(3.58, ((0.85, 0, 0.0), (1.0, 1, 1.0), (1.12, 2, 1.9), (1.25, 4, 2.6))),
    "ns_empty1": dict(layers=[("688743", 0.235, 0.7, 0.6, (160, 1500), 2, 0), ("749711", 8.57, 8.95, 0.7, (70, 800), 0, 0)], eq=[(250, 700, 4), (1300, None, -6)], max=0.36, fade=0.2, lufs=-24, rate=64000),
    "ns_empty2": dict(layers=[("688743", 0.235, 0.7, 0.54, (160, 1500), 2, 0), ("749711", 11.33, 11.7, 0.7, (70, 800), 0, 0)], eq=[(250, 700, 4), (1300, None, -6)], max=0.36, fade=0.2, lufs=-24, rate=64000),
})

# plan step 7. The car: a big diesel starting, standing and pulling (the last two run on without a seam), its gun, tyres
# tearing at the gravel, its doors, and its end. The workshop is loud on purpose: it tells everybody a car is on its way.
def work(tool, k):  # a tool, and the plate it works on
    return dict(layers=[tool, ("675951", k, k + 0.4, 0.32, (80, 800), -4, 0.05), ("406197", 0.3, 0.9, 0.7, (60, 320), -4, 0.05)], eq=[(100, 260, 5), (900, None, -8)], max=0.95, fade=0.3, lufs=-21, rate=64000)


CLIPS.update({
    "ns_carstart1": dict(layers=[("616811", 0.1, 2.2, 0.9, (40, 1500), 0, 0), ("435656", 1.9, 3.6, 0.85, (60, 1200), -3, 0.2)], eq=[(130, 420, 4)], max=1.9, fade=0.7, lufs=-21, rate=64000),
    "ns_caridle": dict(layers=[("616811", 1.6, 5.2, 0.95, (40, 900), 0, 0), ("435656", 21.0, 25.0, 0.8, (60, 900), -2, 0)], eq=[(120, 360, 5)], max=9, fade=0, loop=0.6, lufs=-25, rate=64000),
    "ns_cardrive": dict(layers=[("187676", 0.2, 5.2, 0.8, (45, 620), 0, 0), ("637162", 9.0, 15.0, 0.9, (60, 900), -5, 0)], eq=[(100, 300, 3), (600, None, -8)], max=9, fade=0, loop=0.6, lufs=-22, rate=64000),
    "ns_cargun1": gun("b2853", 0.05, 0.52, BLAST, -6, 2200, 0.46, 0.22, lufs=-18, eq=THUMP), "ns_cargun2": gun("b2854", 0.05, 0.5, BLAST, -6, 2200, 0.46, 0.22, lufs=-18, eq=THUMP),
    "ns_skid1": dict(layers=[("637161", 0.02, 1.1, 0.62, (70, 1100), 0, 0), ("637162", 21.7, 23.4, 0.8, (60, 1200), 2, 0)], eq=[(520, 720, -6), (90, 260, 5)], max=1.3, fade=0.6, lufs=-23, rate=64000),
    "ns_hatch1": dict(layers=[("406197", 0.28, 1.0, 0.95, (60, 1300), 0, 0), ("749711", 8.57, 8.95, 0.8, (80, 1000), -3, 0.02)], eq=[], max=0.6, fade=0.25, lufs=-23, rate=64000),
    "ns_carwreck1": dict(layers=[("516914", 0.31, 2.6, 0.78, (40, 1800), 0, 0), ("249298", 0.1, 1.6, 0.5, (80, 1300), -2, 0), ("675850", 0.61, 2.6, 0.75, (60, 1500), -3, 0.25), ("406197", 0.28, 1.5, 0.6, (50, 900), -3, 0.8)],
                         eq=[(40, 75, -6), (150, 600, 4), (1500, None, -5)], max=2.3, fade=1.2, lufs=-15, rate=80000),
    "ns_work1": work(("397932", 3.36, 4.0, 0.62, (80, 1500), 0, 0), 1.62), "ns_work2": work(("273722", 5.7, 6.0, 0.16, (70, 900), 0, 0), 29.17),
    "ns_work3": dict(layers=[("496264", 4.22, 4.4, 0.75, (70, 1300), 0, 0), ("675951", 5.34, 5.8, 0.32, (80, 900), -4, 0), ("406197", 0.3, 0.7, 0.75, (60, 320), -4, 0), ("406197", 0.3, 0.8, 0.7, (60, 320), -4, 0.42), ("496264", 8.83, 9.0, 0.75, (70, 1300), 0, 0.42), ("675951", 1.62, 2.1, 0.32, (80, 900), -4, 0.42)], eq=[(100, 260, 6), (700, None, -8)], max=0.95, fade=0.3, lufs=-21, rate=64000),
})

# step 6c. The pulse is a heavy canvas snapped full over a deep push, then grit coming down. The smoke grenade: a dull pop and
# a slowed gas grenade's rush, then only a wind low over the ground. Men cough. A blast is followed by what it threw up, on
# earth or on steel; from far off only its weight is left. Grenades knock on steel and on earth, the ball duller than the can.
def pulse(c, r, g):
    return dict(layers=[(c, 0.1, 0.6, r, (70, 1700), 0, 0), ("516914", 0.31, 0.75, 0.9, (55, 420), -3, 0), ("b0085", g, g + 0.35, 0.6, (120, 1500), -9, 0.17)], eq=[(40, 75, -8), (150, 600, 6)], max=0.62, fade=0.3, lufs=-19, rate=64000)


def smokes(a, e, w):
    return dict(layers=[("516914", 0.31, 0.6, 1.2, (80, 700), -8, 0), ("551429", a, a + 0.9, 0.42, (70, 900), 0, 0.02), ("642961", e, e + 0.8, 0.4, (70, 800), -2, 0.06), ("438858", w, w + 3.2, 0.9, (50, 420), 2, 0.3)],
                eq=[(120, 500, 6), (900, None, -9)], max=3.0, fade=1.6, lufs=-23, rate=64000)


def cough(k, a, b, r, low=5):  # a man's own cough, his chest more than his throat
    return dict(layers=[(k, a, b, r, (90, 1800), 0, 0)], eq=[(100, 250, low), (120, 450, 4), (1400, None, -6)], max=0.95, fade=0.25, lufs=-24, rate=64000)


def knock(body, grit, db, low=0):  # a grenade strikes: the blow itself, and what it lies on
    return dict(layers=[body, ("b0085", grit, grit + 0.4, 0.55, (90, 900), db, 0.01), *([("406197", 0.3, 0.8, 0.8, (60, 400), low, 0)] if low else [])], eq=[(150, 500, 3), (1000, None, -8)], max=0.44, fade=0.24, lufs=-24, rate=64000)


CLIPS.update({
    "ns_pulse1": pulse("428337", 0.9, 1.08), "ns_pulse2": pulse("428336", 0.8, 3.88),
    "ns_smoke1": smokes(0.1, 0.0, 5.0), "ns_smoke2": smokes(0.75, 1.5, 21.5),
    "ns_cough1": cough("336529", 0.5, 1.3, 0.86, 8), "ns_cough2": cough("383781", 2.1, 2.9, 0.92), "ns_cough3": cough("743360", 0.2, 1.05, 0.9, 8), "ns_cough4": cough("51136", 1.3, 2.05, 0.68, 14),
    "ns_fuse1": dict(layers=[("383800", 1.0, 1.35, 0.62, (80, 1100), 0, 0), ("551429", 0.1, 0.45, 0.36, (80, 800), -5, 0.1)], eq=[(120, 420, 4), (900, None, -8)], max=0.6, fade=0.32, lufs=-27, rate=64000),
    "ns_dirtfall1": dict(layers=[("675728", 1.0, 2.0, 0.6, (70, 1500), 0, 0), ("b0085", 0.05, 0.7, 0.45, (70, 900), 2, 0.1), ("504626", 0.34, 0.8, 0.9, (60, 600), -6, 0.12)], eq=[(100, 400, 5), (1200, None, -7)], max=1.2, fade=0.6, lufs=-23, rate=64000),
    "ns_dirtfall2": dict(layers=[("675728", 6.4, 7.4, 0.55, (70, 1500), 0, 0), ("b0085", 1.65, 2.3, 0.45, (70, 900), 2, 0.05), ("504626", 0.34, 0.8, 0.8, (60, 600), -6, 0.2)], eq=[(100, 400, 5), (1200, None, -7)], max=1.2, fade=0.6, lufs=-23, rate=64000),
    "ns_metalfall1": dict(layers=[("703247", 0.0, 1.2, 0.8, (70, 1300), 0, 0), ("530209", 0.05, 0.9, 0.5, (80, 900), -5, 0.1)], eq=[(120, 420, 4), (1000, None, -8)], max=1.2, fade=0.6, lufs=-23, rate=64000),
    "ns_metalfall2": dict(layers=[("703247", 0.05, 1.2, 0.66, (70, 1200), 0, 0), ("530209", 0.45, 1.3, 0.45, (80, 900), -4, 0.15)], eq=[(120, 420, 4), (1000, None, -8)], max=1.2, fade=0.6, lufs=-23, rate=64000),
    "ns_boomfar1": dict(layers=[("516914", 0.31, 2.6, 0.72, (45, 420), 0, 0), ("249298", 3.95, 5.6, 0.5, (60, 380), 0, 0.03)], eq=[(40, 75, -6), (130, 350, 5)], max=1.9, fade=1.3, lufs=-20, rate=64000),
    "ns_boomfar2": dict(layers=[("516914", 0.31, 2.6, 0.64, (45, 380), 0, 0), ("249298", 0.1, 1.8, 0.5, (60, 360), 0, 0.03)], eq=[(40, 75, -6), (130, 350, 5)], max=1.9, fade=1.3, lufs=-20, rate=64000),
    "ns_ballsteel1": knock(("749711", 8.57, 8.95, 0.72, (80, 1000), 0, 0), 0.05, -16), "ns_ballsteel2": knock(("749711", 11.33, 11.7, 0.78, (80, 1000), 0, 0), 1.08, -16, -4),
    "ns_ballearth1": knock(("504626", 0.34, 0.7, 0.9, (70, 700), 0, 0), 0.05, -5, -3), "ns_ballearth2": knock(("504626", 0.34, 0.7, 1.0, (70, 700), 0, 0), 1.65, -5, -3),
    "ns_cansteel1": knock(("320353", 7.23, 7.6, 0.72, (110, 1100), 0, 0), 1.08, -18, -3), "ns_cansteel2": knock(("320353", 8.26, 8.7, 0.78, (110, 1100), 0, 0), 0.05, -18, -3),
    "ns_flung1": dict(layers=[("428336", 0.1, 0.5, 1.15, (90, 1400), 0, 0), ("749711", 8.57, 8.9, 0.8, (90, 800), -6, 0.01)], eq=[(40, 80, -8), (150, 600, 6)], max=0.38, fade=0.2, lufs=-23, rate=64000),
    "ns_flung2": dict(layers=[("428337", 0.1, 0.5, 1.25, (90, 1400), 0, 0), ("749711", 11.33, 11.7, 0.85, (90, 800), -6, 0.01)], eq=[(40, 80, -8), (150, 600, 6)], max=0.38, fade=0.2, lufs=-23, rate=64000),
})

# step 6d. Picking something up in a building: the thing itself knocks once against its tray, then a strap or a pouch over it.
def take(thing, tray):
    return dict(layers=[thing, ("406197", 0.3, 0.8, 0.85, (60, 420), tray, 0.0), ("428336", 0.15, 0.5, 0.8, (80, 900), -9, 0.16)], eq=[(150, 700, 4), (1600, None, -8)], max=0.55, fade=0.25, lufs=-24, rate=64000)


CLIPS.update({
    "ns_takeammo1": take(("320353", 7.23, 7.7, 0.9, (150, 1900), 0, 0), -15), "ns_takefrag1": take(("749711", 8.57, 8.95, 0.62, (80, 900), 0, 0), -12),
    "ns_takesmoke1": take(("320353", 8.26, 8.7, 0.6, (110, 900), 0, 0), -13), "ns_takepulse1": take(("383800", 1.0, 1.35, 0.8, (150, 1700), 0, 0), -14),
})

# step 6f. The energy cannon is the sniper's spark an octave down on a great blast's push: weight, not a crack. While it
# charges a hall's lamps swell up from below, and stop the moment it goes off or is let go. Its ball comes with a low rush of
# wind and hum (no seam); it lands in a deep roar that runs out. The knife is for everybody: a sleeve and the air it goes
# through, a dull blow into a vest, a dull knock on steel or stone.
def cannon(a, w, r, body, n):
    return dict(layers=[("415960", a, a + 0.9, r, (60, 900), 0, 0), ("438496", w, w + 0.5, 0.4, (70, 800), -4, 0.02), ("516914", 0.31, 1.9, 0.6, (45, 420), 3, 0), body],
                eq=[(40, 75, -6), (110, 420, 6), (900, None, -9)], max=n, fade=n * 0.65, lufs=-16, rate=80000)


def splash(a, w, r):
    return dict(layers=[("516914", 0.31, 2.2, r, (45, 600), 0, 0), ("551429", 0.1, 1.1, 0.34, (70, 700), -2, 0.03), ("438496", w, w + 0.7, 0.4, (90, 800), -5, 0.05), ("415960", a, a + 0.6, 0.42, (70, 800), -5, 0.0)],
                eq=[(40, 75, -6), (120, 420, 5), (800, None, -8)], max=1.5, fade=1.0, lufs=-18, rate=80000)


def stab(body, grit):  # into cloth and plates: no wet sound
    return dict(layers=[body, ("504626", 0.34, 0.7, 1.05, (70, 600), -5, 0), ("701647", grit, grit + 0.3, 0.8, (80, 1100), -8, 0.01)], eq=[(40, 75, -8), (130, 480, 5), (1100, None, -8)], max=0.4, fade=0.22, lufs=-21, rate=64000)


def cutting(a, r, c):
    return dict(layers=[("855840", a, a + 0.3, r, (60, 1000), 0, 0.03), ("701647", c, c + 0.4, 0.68, (80, 1000), 2, 0)], eq=[(160, 215, -9), (260, 700, 6), (1000, None, -6)], max=0.45, fade=0.2, lufs=-24, rate=64000)


CLIPS.update({
    "ns_recharge_full": hum(4.58, ((0.8, 0, 0.0), (0.95, 1, 1.5), (1.08, 2, 2.6), (1.2, 4, 3.4))),
    "ns_charge1": dict(layers=[("262510", 0.05, 0.75, 0.62, (70, 700), -12, 0), ("262510", 1.0, 1.7, 0.8, (80, 800), -7, 0.22), ("438496", 1.28, 1.7, 0.36, (100, 900), -6, 0.06), ("262510", 2.0, 2.7, 0.95, (80, 900), -2, 0.4), ("438496", 0.6, 0.9, 0.45, (100, 1000), 0, 0.3)], eq=[(95, 135, -6), (160, 480, 5), (900, None, -8)], max=0.68, fade=0.08, lufs=-22, rate=64000),
    "ns_cannon1": cannon(9.56, 1.28, 0.36, ("249298", 7.86, 8.8, 0.6, (50, 500), 0, 0), 1.25), "ns_cannon2": cannon(13.1, 0.6, 0.33, ("249298", 3.95, 5.0, 0.58, (50, 500), 0, 0), 1.25),
    "ns_ballair": dict(layers=[("438858", 5.0, 9.0, 1.1, (60, 620), 0, 0), ("262510", 1.0, 3.6, 0.6, (70, 600), -1, 0)], eq=[(110, 380, 5), (700, None, -8)], max=9, fade=0, loop=0.5, lufs=-24, rate=64000),
    "ns_splash1": splash(26.56, 1.28, 0.6), "ns_splash2": splash(9.56, 0.6, 0.54),
    "ns_cut1": cutting(18.85, 0.46, 1.25), "ns_cut2": cutting(9.58, 0.5, 6.66),
    "ns_stab1": stab(("586841", 0.55, 1.05, 0.72, (70, 900), 0, 0), 1.25), "ns_stab2": stab(("586841", 12.45, 12.95, 0.72, (70, 900), 0, 0), 6.66),
    "ns_knock1": knock(("749711", 8.57, 8.95, 0.66, (80, 900), 0, 0), 0.05, -14, -5), "ns_knock2": knock(("749711", 11.33, 11.7, 0.7, (80, 900), 0, 0), 1.08, -14, -5),
})

if __name__ == "__main__":
    nebula_set.CLIPS = CLIPS
    nebula_set.main(sys.argv[sys.argv.index("--") + 1:])

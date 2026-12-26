"""Cut and master the Of Fire and Fang (ff_*) sounds from real CC0 field/foley recordings (Freesound "Creative
Commons 0"; brief docs/art/of-fire-and-fang.md step 11 task 3). No synthesized sound: every clip is cut from the
recordings in SOURCES, then filtered, resampled (pitch), mixed and mastered.

Run (needs ffmpeg + numpy + scipy; tools/sfx/run.sh runs it in Docker through scripts/queue.sh):
  RAW_DIR=<dir with <freesound id>.mp3 HQ previews> tools/sfx/run.sh ff-build public/sfx [clip...]
  python3 ff_set.py --sources        -> the Freesound ids/URLs to download into RAW_DIR

Recipe per clip (CLIPS): (length s, loop?, layers, options). A layer is (source id, start s, duration s, at s,
gain dB, {pitch semitones, hp Hz, lp Hz, onset: trim to the first transient, fade: out over its last s}).
One-shots: onset-aligned, 12 ms of zeros, a 40 ms (impacts 70 ms) raised-sine fade-in, faded out, 12 ms of silence at the end.
Loops: rendered `length + XF` long, the last XF seconds cross-faded (equal power) into the start, so sample N wraps to
sample 0 without a seam; no fades.
Master: 60 Hz high-pass, low-pass (default 3.6 kHz, keeps power above 4 kHz under 5%), -20 LUFS momentary max,
soft-knee limit at -3.5 dBFS, mono 44.1 kHz mp3 (64 kbps one-shots, 48 kbps loops).
"""
import math
import os
import subprocess
import sys

import numpy as np
from scipy import signal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_soft import SR, decode, momentary_lufs  # noqa: E402

MASTER_LUFS = -20.0
PEAK_DB = -3.5
MASTER_LP = 3600.0
XF = 0.5  # loop cross-fade, s
ATK = 0.04
PAD_START = 0.012  # exact zeros before the fade-in, so the decoded mp3 also starts at 0
END_PAD = 0.012

# Freesound id: (author, title). All CC0 1.0, checked on each sound page 2026-12-19.
SOURCES = {
    554655: ("HMTSCCSound", "bec low bell solo.wav"),
    394180: ("saturdaysoundguy", "Arrow Loose and Flyby"),
    534956: ("JoeDinesSound", "ARROW_WOOD_IMPACT_SINGLE_ARCHERY_01"),
    276600: ("insanity54", "body_hit.wav"),
    319216: ("worthahep88", "Stick into soft dirt.wav"),
    422513: ("Nightflame", "Swinging staff whoosh (strong) 04.wav"),
    517744: ("danlucaz", "Punch"),
    591526: ("Rudmer_Rotteveel", "Cloth Rips Multiple Fast"),
    532225: ("patchytherat", "cat hiss.wav"),
    334219: ("WasabiWielder", "Clothes Rustling 1"),
    860331: ("artemditkovsky", "Dog drinking water"),  # this and the eight below: checked 2026-12-25 (repairs)
    535629: ("leo153", "Wooden mallet"),
    676730: ("obbus", "Wooden Impacts.aiff"),
    669719: ("vestibule-door", "heavy thumps on stone.wav"),
    706979: ("JesterWhoo", "Hitting a brick with a sledgehammer. OWI.wav"),
    109359: ("SoundCollectah", "wood breaking.aiff"),
    681416: ("ventousawins", "wooden log drop"),
    585575: ("BennettFilmTeacher", "Metal Thud"),  # this and the next: checked 2026-12-26 (skills)
    342888: ("oscaraudiogeek", "Metal Mallet hits cement ground, muffled ring"),
    640204: ("7of9Designs", "Heavy Metal Thud on Ground"),
    488660: ("Fission9", "Tumbling Rocks"),
    547209: ("MrFossy", "Voice_AdultMale_PainGrunts_09.wav"),
    853591: ("Wigglesworth", "A body falling to the ground, with leaf crush"),
    852985: ("Sadiquecat", "In woodfire stove - Sizzling wood 5"),
    249809: ("spookymodem", "Waving Torch.wav"),
    363092: ("TheWoodlandNomad", "Fire Crackle and Flames 002"),
    753925: ("xkeril", "Axe chopping wood"),
    233630: ("abstraktgeneriert", "Pickaxe #2.wav"),
    195955: ("minian89", "bucket_splash.mp3"),
    173941: ("JohnsonBrandEditing", "wood hammer, gavel, knock, pound, jury, court.mp3"),
    452609: ("kyles", "door wood old heavy kick open good impact 1 with rattle 1 without.wav"),
    506665: ("Rudmer_Rotteveel", "Wood Creak Single V10"),
    669457: ("EricsSoundschmiede", "SFX_wood_cracking.wav"),
    763026: ("celldroid", "Bear Angry Growl"),
    257858: ("tompallant", "Pig_Grunts_Snorts_Breathing_Hackney_City_Farm.wav"),
    122183: ("qubodup", "Dog Growling Snarling Grumbling"),
    569926: ("Spamanator", "Deer barking.m4a"),
    520537: ("szegvari", "Forest Wind Birds Tree Mastered"),
    719558: ("fribergmusic2024", "Forest At Night Ambience"),
    200339: ("jsbarrett", "Rooster crow"),
    500646: ("betchkal", "Cooper Creek 20160313_014852 solitary wolf howl very clear.wav"),
    650574: ("soundofsong", "fire crackling loop.wav"),
}


def lay(src, start, dur, at=0.0, gain=0.0, **o):
    return (src, start, dur, at, gain, o)


# name: (length s, loop, [layers], master options)
CLIPS = {
    # bronze bell: one strike of the low tower bell, struck 3 times (the one tonal clip; pitched to A minor pentatonic)
    "ff_bell": (3.4, False, [lay(554655, 0.0, 1.5, 0.0, 0, onset=True),
                             lay(554655, 0.0, 1.5, 0.85, -1, onset=True),
                             lay(554655, 0.0, 1.7, 1.7, -2, onset=True)], {"lp": 2400, "tune": True}),
    "ff_bow_loose": (0.55, False, [lay(394180, 0.0, 0.55, onset=True)], {"atk": 0.07}),
    "ff_arrow_wood": (0.45, False, [lay(534956, 0.05, 0.45, onset=True)], {"lp": 3000, "atk": 0.07}),
    "ff_arrow_body": (0.4, False, [lay(276600, 0.15, 0.4, onset=True)], {"lp": 1800, "atk": 0.07}),
    "ff_arrow_ground": (0.4, False, [lay(319216, 1.1, 0.4, onset=True)], {"lp": 2200, "atk": 0.07}),
    "ff_swing": (0.35, False, [lay(422513, 0.0, 0.35, onset=True)], {"lp": 3200}),
    "ff_hit_body": (0.4, False, [lay(517744, 0.38, 0.4, onset=True)], {"lp": 2000}),
    "ff_claw": (0.55, False, [lay(591526, 3.7, 0.55, onset=True),
                              lay(422513, 0.0, 0.3, 0.0, -6, onset=True)], {"lp": 3200}),
    "ff_hiss": (0.8, False, [lay(532225, 2.2, 1.0, pitch=-4, onset=True)], {"lp": 3000}),
    # cloth dragged and gripped, under it a big animal lapping, slowed (no voice, no breath: brief repairs 7)
    "ff_feed": (1.3, False, [lay(334219, 0.0, 0.6, 0.0, -3, lp=1600),
                             lay(334219, 1.15, 0.5, 0.62, 0, lp=1600),
                             lay(860331, 22.6, 1.25, 0.05, 9, pitch=-5, hp=250, lp=1500)], {"lp": 1900}),
    "ff_hurt": (0.35, False, [lay(547209, 0.0, 0.35, onset=True)], {"lp": 3200}),
    "ff_fall": (0.9, False, [lay(853591, 1.8, 0.9, onset=True)], {"lp": 2500}),
    "ff_burn": (8.0, True, [lay(852985, 0.5, 8.0 + XF)], {"lp": 2200}),
    "ff_fire_catch": (1.2, False, [lay(249809, 1.6, 1.2, onset=True)], {"lp": 2600}),
    "ff_fire_loop": (9.0, True, [lay(363092, 11.0, 9.0 + XF)], {"lp": 3000, "lufs": -19.0}),
    "ff_torch": (4.0, True, [lay(650574, 0.2, 4.0 + XF)], {"lp": 2500}),
    "ff_chop": (0.55, False, [lay(753925, 1.7, 0.55, onset=True)], {"lp": 3000}),
    "ff_stone": (0.45, False, [lay(233630, 0.2, 0.45, onset=True)], {"lp": 3400}),
    "ff_water": (0.6, False, [lay(195955, 0.0, 0.6, onset=True)], {"lp": 2800}),
    "ff_build": (0.75, False, [lay(173941, 0.1, 0.4, 0.0, 0, onset=True),
                               lay(173941, 1.0, 0.4, 0.33, -2, onset=True)], {"lp": 3000}),
    # repairs (docs/art/of-fire-and-fang-repairs.md 7): one blow each, played on the repair clip's contact frames
    "ff_repair": (0.42, False, [lay(676730, 0.6, 0.42, onset=True, hp=110),
                                lay(535629, 7.4, 0.3, 0.0, -3, onset=True, pitch=-6, lp=1800)], {"lp": 2400, "hp": 90, "atk": 0.07}),
    "ff_repair_stone": (0.4, False, [lay(669719, 5.7, 0.4, onset=True, hp=100, lp=1000),
                                     lay(706979, 4.9, 0.25, 0.0, 3, onset=True, hp=150, lp=2600)], {"lp": 2600, "hp": 90, "atk": 0.07}),
    # villager skills (docs/art/of-fire-and-fang-skills.md 12): one low dead blow on iron on wood. "hit": it is played on the
    # contact frame, so it starts at once (3 ms pad and fade-in; check_ff.py wants the hit inside 10 ms), and fades from 0.1 s
    # The body is a metal mallet's dead blow, over the stump (wood); "Metal Thud" rings, so only its first 50 ms, under 700 Hz, stay
    "ff_anvil": (0.36, False, [lay(342888, 16.7, 0.34, onset=True, pitch=-4, lp=2400),
                               lay(585575, 0.0, 0.05, 0.0, -3, onset=True, lp=700, fade=0.03),
                               lay(676730, 6.3, 0.34, 0.0, -9, onset=True, pitch=-4, lp=700)], {"lp": 2600, "hp": 80, "hit": True, "rel": 0.24, "lufs": -19.2}),
    # timed to the sabotage moments (fangBuildings sabotagePose): the bar cracks at once, its halves land at 0.30 s and
    # hop to 0.48; the bowl tips off the stones, lands at 0.45 s and the coals tumble out to 0.8
    "ff_bar_break": (1.1, False, [lay(109359, 0.9, 0.5, 0.0, 0, onset=True, lp=2600),
                                  lay(681416, 6.4, 0.6, 0.29, 8, onset=True),
                                  lay(681416, 3.1, 0.5, 0.47, 9, onset=True)], {"lp": 2600, "atk": 0.03}),
    "ff_brazier_fall": (1.2, False, [lay(488660, 3.22, 0.4, 0.02, 9, lp=1800),
                                     lay(640204, 0.1, 0.3, 0.44, -3, onset=True, lp=500),
                                     lay(488660, 3.1, 0.7, 0.44, 15, lp=2400)], {"lp": 2400}),
    "ff_batter": (1.3, False, [lay(452609, 0.0, 1.0, 0.0, 0, onset=True, pitch=-2),
                               lay(506665, 0.0, 1.0, 0.25, -5, onset=True)], {"lp": 2200}),
    "ff_wall_break": (2.4, False, [lay(669457, 0.6, 2.4, onset=True)], {"lp": 2800}),
    "ff_bear": (2.2, False, [lay(763026, 2.5, 2.2, pitch=-1)], {"lp": 2500}),
    "ff_boar": (1.4, False, [lay(257858, 3.1, 1.4, pitch=-1.5)], {"lp": 2600}),
    "ff_wolf": (1.2, False, [lay(122183, 6.6, 1.2, pitch=-2)], {"lp": 2600}),
    "ff_deer": (0.8, False, [lay(569926, 2.9, 0.8, onset=True)], {"lp": 2600}),
    "ff_amb_day": (14.0, True, [lay(520537, 0.3, 14.0 + XF)], {"lp": 3400}),
    "ff_amb_night": (14.0, True, [lay(719558, 2.0, 14.0 + XF, 0.0, -10),  # night forest (owls), + a wind bed with the birds cut
                                    lay(520537, 0.3, 14.0 + XF, 0.0, 6, lp=650)], {"lp": 2200, "lufs": -18.6}),
    "ff_dawn": (3.0, False, [lay(200339, 1.25, 3.0, onset=True)], {"lp": 2000, "hp": 250, "lufs": -18.6}),
    "ff_dusk": (6.0, False, [lay(500646, 0.8, 6.0, onset=True)], {"lp": 2000, "lufs": -18.3}),
}

A_MINOR_PENTA = {9, 0, 2, 4, 7}


def onset(x):
    env = np.abs(x)
    return max(0, int(np.argmax(env > 0.05 * env.max())) - int(0.002 * SR))


def strongest_partial(x, lo=50.0, hi=4000.0):
    n = 1 << 18
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)), n))
    f = np.fft.rfftfreq(n, 1 / SR)
    idx = np.where((f >= lo) & (f <= hi))[0]
    return float(f[idx[np.argmax(spec[idx])]])


def tune_semis(x, scale=A_MINOR_PENTA):
    """Semitones that move the strongest partial onto the nearest note of the scale."""
    m = 69 + 12 * math.log2(strongest_partial(x) / 440.0)
    best = min((k for k in range(int(m) - 3, int(m) + 4) if k % 12 in scale), key=lambda k: abs(k - m))
    return best - m


def filt(x, kind, hz, order=6):
    return signal.sosfilt(signal.butter(order, hz, kind, fs=SR, output="sos"), x)


def resample(x, semis):
    if not semis:
        return x
    rate = 2 ** (semis / 12)
    pos = np.arange(0, len(x) - 1, rate)
    return np.interp(pos, np.arange(len(x)), x)


def render_layer(raw_dir, layer, total_n, cache={}):
    src, start, dur, at, gain, o = layer
    if src not in cache:
        cache[src] = decode(os.path.join(raw_dir, f"{src}.mp3"))
    x = cache[src][int(start * SR):]
    if o.get("hp"):
        x = filt(x, "highpass", o["hp"], 4)
    if o.get("onset"):
        x = x[onset(x[: int((dur + 0.3) * SR)]):]
    semis = o.get("pitch", 0.0)
    x = resample(x, semis)[: int(dur * SR)]
    if o.get("fade"):  # out over the layer's last `fade` seconds, so a cut one doesn't click
        k = int(o["fade"] * SR)
        x = np.concatenate([x[:-k], x[-k:] * np.cos(0.5 * np.pi * np.arange(k) / k) ** 2])
    if o.get("lp"):
        x = filt(x, "lowpass", o["lp"])
    out = np.zeros(total_n)
    i = int(at * SR)
    n = min(len(x), total_n - i)
    out[i:i + n] = x[:n] * 10 ** (gain / 20)
    return out


def render(raw_dir, name):
    length, loop, layers, opts = CLIPS[name]
    n = int(((length + XF) if loop else length) * SR)
    mix = sum(render_layer(raw_dir, layer, n) for layer in layers)
    mix = filt(mix, "highpass", opts.get("hp", 60.0), 4)
    mix = filt(mix, "lowpass", opts.get("lp", MASTER_LP), 8)
    if opts.get("tune"):  # the bell: strongest partial of the finished mix onto A minor pentatonic
        mix = resample(np.concatenate([mix, np.zeros(int(0.2 * SR))]), tune_semis(mix))[:n]
        mix = np.concatenate([mix, np.zeros(n - len(mix))])
    if loop:
        body, k = int(length * SR), int(XF * SR)
        t = np.arange(k) / k
        head = mix[:k] * np.sin(0.5 * np.pi * t) + mix[body:body + k] * np.cos(0.5 * np.pi * t)
        mix = np.concatenate([head, mix[k:body]])
    else:
        t = np.arange(len(mix)) / SR
        pad, atk = (0.003, 0.003) if opts.get("hit") else (PAD_START, opts.get("atk", ATK))
        fade_in = np.sin(0.5 * np.pi * np.minimum(t / atk, 1)) ** 2
        rel = opts.get("rel", min(0.3 * length, 0.25))
        fade_out = np.sin(0.5 * np.pi * np.clip((length - END_PAD - pad - t) / rel, 0, 1)) ** 2
        mix = np.concatenate([np.zeros(int(pad * SR)), (mix * fade_in * fade_out)[: len(mix) - int(pad * SR)]])
    mix = mix * 10 ** ((opts.get("lufs", MASTER_LUFS) - momentary_lufs(np.concatenate([mix, mix]) if loop else mix)) / 20)
    lim = 10 ** (PEAK_DB / 20)
    if np.abs(mix).max() > 0.7 * lim:  # soft knee: tanh above 70% of the ceiling
        k = 0.7 * lim
        mag = np.abs(mix)
        over = mag > k
        mix[over] = np.sign(mix[over]) * (k + (lim - k) * np.tanh((mag[over] - k) / (lim - k)))
    return mix


def encode(x, path, kbps):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-ar", str(SR), "-ac", "1", "-map_metadata", "-1",
                    "-id3v2_version", "0", "-write_xing", "1", path], input=pcm, check=True)


def main(argv):
    if argv[:1] == ["--sources"]:
        for i, (who, title) in SOURCES.items():
            print(f"{i}\thttps://freesound.org/people/{who}/sounds/{i}/\t{title}")
        return 0
    raw_dir, out_dir, names = argv[0], argv[1], argv[2:] or list(CLIPS)
    for name in names:
        loop = CLIPS[name][1]
        encode(render(raw_dir, name), os.path.join(out_dir, name + ".mp3"), 48 if loop else 64)
        print("wrote", name)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

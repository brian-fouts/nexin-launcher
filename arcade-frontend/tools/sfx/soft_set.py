"""Cut the soft, harmonic Skimmer (sk2_*) and Ice (ice_*) clips out of CC0 instrument recordings.

Owner rule: real recordings, never synthesized. Every layer below is a recorded note or hit from the
Versilian Community Sample Library (VCSL, Versilian Studios, CC0 1.0, https://github.com/sgossner/VCSL).
Edits per layer: onset trim, optional skip into the note, resample to the exact scale note (+ optional pitch glide),
fade-in, exponential decay, optional high/low-pass, gain. Then the layers are mixed, low-passed again, faded out,
mastered to -20 LUFS momentary max (soft-knee limit at -3.5 dBFS) and encoded mono 44.1 kHz CBR 96 kbps.
Brief: docs/art/arcade-sounds.md. Check: check_soft.py.

Run (needs ffmpeg + numpy + scipy; tools/sfx/run.sh runs it in Docker through scripts/queue.sh):
  python3 soft_set.py --list                 -> the VCSL paths to download (raw.githubusercontent.com/sgossner/VCSL/master/...)
  python3 soft_set.py VCSL_DIR OUT_DIR [clip...]   -> OUT_DIR/<name>.mp3
"""
import math
import os
import subprocess
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_soft import SR, momentary_lufs, strongest_partial  # noqa: E402

I = "Idiophones/Struck Idiophones/"
SRC = {
    "HC": I + "Hand Chimes/sus_{}_r01_main.wav",
    "VS": I + "Vibraphone/Soft Mallets/Vibes_soft_{}_Main.wav",
    "VB": I + "Vibraphone/Bowed/Vibes_bowed_{}_rr1_Main.wav",
    "MA": I + "Marimba/Marimba_hit_Outrigger_{}_01.wav",
    "WG": "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/{}.wav",
    "KA": "Idiophones/Plucked Idiophones/Kalimba, Tanzania/MBira3_pluck_Main_{}_50_100_rr2.wav",
    "OR": "Aerophones/Edge-blown Aerophones/Pipe Organ/Quiet Pedal/NT5_PedalQuiet_{}_rr1.wav",
    "OD": "Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_{}_Mid.wav",
    "BD": "Membranophones/Struck Membranophones/Bass Drum 1/BDrumNew_hit_{}_Sum.wav",
    "FD": "Membranophones/Struck Membranophones/Frame Drum/HDrumL_HitMuted_{}_Sum.wav",
}
# key: (instrument, sounding note or None for unpitched, file name part). VCSL names notes an octave low (C3 = middle C):
# the note here is the one the recording sounds (measured), which the shift to the target note is taken from.
FILES = {
    "hcA#4": ("HC", "A#4", "A#3"), "hcC5": ("HC", "C5", "C4"), "hcD5": ("HC", "D5", "D4"), "hcF#5": ("HC", "F#5", "F#4"),
    "hcG#5": ("HC", "G#5", "G#4"), "hcA5": ("HC", "A5", "A4"),
    "vsA3": ("VS", "A3", "A2_v1_rr1"), "vsB4": ("VS", "B4", "B3_v1_rr1"), "vsC4": ("VS", "C4", "C3_v1_rr2"),
    "vsD5": ("VS", "D5", "D4_v1_rr1"), "vsE4": ("VS", "E4", "E3_v1_rr2"), "vsF3": ("VS", "F3", "F2_v1_rr1"),
    "vsF5": ("VS", "F5", "F4_v1_rr1"), "vsG4": ("VS", "G4", "G3_v1_rr1"),
    "vbD5": ("VB", "D5", "D4"), "vbE4": ("VB", "E4", "E3"), "vbG4": ("VB", "G4", "G3"),
    "maF2": ("MA", "F2", "F1_soft"), "maC3": ("MA", "C3", "C2_soft"), "maG3": ("MA", "G3", "G2_soft"),
    "maB3": ("MA", "B3", "B2_soft"), "maF4": ("MA", "F4", "F3_soft"), "maC5": ("MA", "C5", "C4_soft"),
    "wgB5": ("WG", "A#5", "glass3_A#4_Slow_1_Main"),  # labelled A#4, sounds about 40 cents under B5
    "kaF5": ("KA", "F5", "F4_k21"), "kaG5": ("KA", "G5", "G4_k22"),
    "orA2": ("OR", "A2", "A1"), "orD#3": ("OR", "D#3", "D#2"), "orA3": ("OR", "A3", "A2"),
    "od1": ("OD", None, "1"), "bd": ("BD", None, "v3_rr1"), "fd": ("FD", None, "v2_rr1"),
}
NAMES = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def vcsl_path(key):
    return SRC[FILES[key][0]].format(FILES[key][2])


def midi(n):
    return NAMES[n[:-1]] + 12 * (int(n[-1]) + 1)


def note_hz(n):
    return 440.0 * 2 ** ((midi(n) - 69) / 12)


# A layer: (source, target note or None, start s, gain dB, options)
#   glide: semitones the pitch starts away from the target, eased to 0 over glide_t s
#   skip: s into the source after the onset; atk: fade-in s; tau: exp decay s; lp / hp: low / high-pass Hz
def L(src, to, at=0.0, gain=0.0, **o):
    return (src, to, at, gain, o)


CLIPS = {
    # ---- Skimmer Skirmish: D minor pentatonic (D F G A C); hand chimes, vibraphone, bowed vibes, organ, glass ----
    "sk2_laser1": (0.24, [L("hcA#4", "A4", 0, 0, glide=5, glide_t=0.10, atk=0.05, tau=0.08),
                          L("hcA5", "A5", 0, -16, glide=5, glide_t=0.10, atk=0.05, tau=0.06)], {}),
    "sk2_laser2": (0.24, [L("hcC5", "C5", 0, 0, glide=5, glide_t=0.10, atk=0.05, tau=0.08),
                          L("hcG#5", "G5", 0, -16, glide=5, glide_t=0.10, atk=0.05, tau=0.06)], {}),
    "sk2_laser3": (0.24, [L("hcD5", "D5", 0, 0, glide=5, glide_t=0.10, atk=0.05, tau=0.08),
                          L("hcA5", "A5", 0, -16, glide=5, glide_t=0.10, atk=0.05, tau=0.06)], {}),
    "sk2_ric": (0.34, [L("hcD5", "D5", 0, 0, atk=0.04, tau=0.07),
                       L("hcA5", "A5", 0.09, 0, atk=0.03, tau=0.08)], {}),
    "sk2_seeker": (0.6, [L("orD#3", "D3", 0, 0, glide=-2, glide_t=0.2, skip=0.2, atk=0.15, tau=0.35),
                         L("orA3", "A3", 0, -4, glide=-2, glide_t=0.2, skip=0.2, atk=0.18, tau=0.35),
                         L("od1", None, 0, -16, skip=0.5, atk=0.15, tau=0.3, lp=1200)], {"lp": 2500}),
    "sk2_seeker_hit": (0.9, [L("bd", None, 0, 0, atk=0.03, tau=0.2, lp=2000),
                             L("maF2", "D2", 0, -2, atk=0.03, tau=0.35),
                             L("maC3", "A2", 0.02, -6, atk=0.03, tau=0.3)], {"lp": 2000}),
    "sk2_toss": (0.32, [L("maF4", "F4", 0, 0, glide=-2, glide_t=0.06, atk=0.04, tau=0.1)], {"lp": 2500}),
    "sk2_burst": (1.3, [L("bd", None, 0, 0, atk=0.035, tau=0.35, lp=2500),
                        L("maF2", "D2", 0, -1, atk=0.035, tau=0.5),
                        L("od1", None, 0, -14, skip=0.3, atk=0.05, tau=0.3, lp=1500),
                        L("hcA5", "A5", 0.06, -12, atk=0.03, tau=0.15),
                        L("hcG#5", "G5", 0.13, -12, atk=0.03, tau=0.15),
                        L("hcF#5", "F5", 0.20, -12, atk=0.03, tau=0.15),
                        L("hcD5", "D5", 0.27, -11, atk=0.03, tau=0.22)], {"lp": 2500}),
    "sk2_hit1": (0.24, [L("maG3", "G3", 0, 0, atk=0.035, tau=0.07), L("vsA3", "G3", 0, -6, atk=0.035, tau=0.08)],
                 {"lp": 2500}),
    "sk2_hit2": (0.24, [L("maG3", "A3", 0, 0, atk=0.035, tau=0.07), L("vsA3", "A3", 0, -6, atk=0.035, tau=0.08)],
                 {"lp": 2500}),
    "sk2_kill": (1.3, [L("vsC4", "D4", 0, 0, atk=0.04, tau=0.3),
                       L("vsA3", "A3", 0.22, -1, atk=0.035, tau=0.3),
                       L("maG3", "F3", 0.44, 0, atk=0.035, tau=0.4),
                       L("orD#3", "D3", 0, -12, skip=0.2, atk=0.3, tau=0.5)], {}),
    "sk2_capture": (1.6, [L("vsC4", "D4", 0, -1, atk=0.04, tau=0.4), L("vsE4", "F4", 0.14, -1, atk=0.035, tau=0.4),
                          L("vsB4", "A4", 0.28, -1, atk=0.035, tau=0.4), L("vsD5", "D5", 0.42, 0, atk=0.035, tau=0.5),
                          L("vbD5", "D5", 0.1, -12, skip=0.3, atk=0.3, tau=0.6)], {}),
    "sk2_taken": (0.7, [L("vsB4", "A4", 0, 0, atk=0.04, tau=0.2), L("vsD5", "D5", 0.16, 0, atk=0.035, tau=0.22)], {}),
    "sk2_return": (0.7, [L("vsD5", "D5", 0, 0, atk=0.04, tau=0.2), L("vsB4", "A4", 0.16, 0, atk=0.035, tau=0.22)], {}),
    "sk2_portal": (0.7, [L("vbE4", "A4", 0, 0, glide=-7, glide_t=0.35, skip=0.3, atk=0.2, tau=0.16),
                         L("od1", None, 0, -18, skip=1.0, atk=0.15, tau=0.25, lp=1500)], {}),
    "sk2_pen": (0.7, [L("hcD5", "D5", 0, 0, atk=0.045, tau=0.2)], {}),
    "sk2_belt": (0.45, [L("orD#3", "D3", 0, 0, skip=0.2, atk=0.05, tau=0.12)], {"lp": 2000}),
    "sk2_obelisk": (1.2, [L("orD#3", "D3", 0, 0, skip=0.2, atk=0.3, tau=0.35),
                          L("orA2", "A2", 0, -4, skip=0.2, atk=0.35, tau=0.35)], {"lp": 2000}),
    # ---- Ice Shenanigans: C major pentatonic (C D E G A); marimba, kalimba, felt-mallet vibes, hand chimes, glass ----
    "ice_die": (0.6, [L("od1", None, 0, 0, skip=0.2, atk=0.045, tau=0.1, lp=1200),
                      L("fd", None, 0, -3, atk=0.045, tau=0.1, lp=1200),
                      L("maF2", "G2", 0, -4, atk=0.045, tau=0.18)], {"lp": 1200}),
    "ice_revive": (0.7, [L("hcC5", "C5", 0, 0, atk=0.045, tau=0.2), L("hcG#5", "G5", 0.2, -3, atk=0.035, tau=0.2)], {}),
    "ice_checkpoint": (0.7, [L("kaF5", "E5", 0, 0, atk=0.04, tau=0.2, hp=400),
                             L("kaG5", "G5", 0.14, 0, atk=0.03, tau=0.22, hp=400)], {}),
    "ice_milestone": (1.0, [L("vsB4", "C5", 0, 0, atk=0.04, tau=0.3), L("vsF5", "E5", 0.14, 0, atk=0.035, tau=0.3),
                            L("vsF5", "G5", 0.28, 0, atk=0.035, tau=0.35)], {}),
    "ice_teleport": (0.6, [L("wgB5", "A5", 0, 0, glide=-5, glide_t=0.3, skip=0.5, atk=0.15, tau=0.16),
                           L("od1", None, 0, -20, skip=1.0, atk=0.12, tau=0.25, lp=1500)], {}),
    "ice_boost": (0.5, [L("od1", None, 0, 0, skip=0.6, atk=0.05, tau=0.15, lp=1800),
                        L("vbG4", "G4", 0, -6, glide=-2, glide_t=0.3, skip=0.3, atk=0.06, tau=0.2)], {}),
    "ice_pickup": (0.5, [L("maF4", "G4", 0, 0, atk=0.04, tau=0.12), L("maC5", "C5", 0.1, -1, atk=0.03, tau=0.15)], {}),
    "ice_finish": (1.6, [L("maB3", "C4", 0.00, 0, atk=0.035, tau=0.25), L("maF4", "D4", 0.12, 0, atk=0.03, tau=0.25),
                         L("maF4", "E4", 0.24, 0, atk=0.03, tau=0.25), L("maF4", "G4", 0.36, 0, atk=0.03, tau=0.25),
                         L("maC5", "A4", 0.48, 0, atk=0.03, tau=0.25), L("maC5", "C5", 0.60, 0, atk=0.03, tau=0.4)], {}),
    "ice_level": (2.2, [L("vsC4", "C4", 0.00, 0, atk=0.2, tau=0.6), L("vsE4", "E4", 0.04, -1, atk=0.2, tau=0.6),
                        L("vsG4", "G4", 0.08, -1, atk=0.2, tau=0.6), L("vsB4", "C5", 0.12, -2, atk=0.2, tau=0.6)], {}),
    "ice_out": (0.9, [L("vsB4", "A4", 0, 0, atk=0.04, tau=0.15), L("vsE4", "E4", 0.32, -2, atk=0.035, tau=0.2)], {}),
    "ice_gameover": (2.8, [L("vsB4", "A4", 0.00, 0, atk=0.04, tau=0.4), L("vsG4", "G4", 0.45, -1, atk=0.035, tau=0.4),
                           L("vsE4", "E4", 0.90, -2, atk=0.035, tau=0.45), L("vsC4", "C4", 1.35, -3, atk=0.035, tau=0.7)], {}),
}

PAD_START, PAD_END, MASTER_LUFS, PEAK_DB, MASTER_LP = 0.025, 0.03, -19.6, -3.5, 3500  # mp3 reads ~0.4 dB lower


def load(vcsl_dir, key, cache={}):
    if key not in cache:
        sr, x = wavfile.read(os.path.join(vcsl_dir, vcsl_path(key)))
        x = x.astype(np.float64)
        if x.ndim > 1:
            x = x.mean(axis=1)
        x /= np.abs(x).max()
        if sr != SR:
            x = signal.resample_poly(x, SR, sr)
        cache[key] = x
    return cache[key]


def onset(x):
    env = np.abs(x)
    return max(0, int(np.argmax(env > 0.05 * env.max())) - int(0.002 * SR))


def detune_semis(x, sounding):
    """How far (semitones) the recording's strongest partial sits from the nearest note of its pitch class.
    Fails if it is more than 80 cents off (a wrong label or a partial that is not the note)."""
    m = 69 + 12 * math.log2(strongest_partial(x[: int(0.6 * SR)]) / 440.0)
    pc = midi(sounding) % 12
    d = (m - pc) % 12
    d = d - 12 if d > 6 else d
    if abs(d) > 0.8:
        raise ValueError(f"{sounding}: strongest partial {m:.2f} is not the note")
    return d


def lowpass(x, hz, order=8):
    return signal.sosfilt(signal.butter(order, hz, fs=SR, output="sos"), x)


def render_layer(vcsl_dir, layer, total_n):
    key, to, at, gain, o = layer
    x = load(vcsl_dir, key)
    if o.get("hp"):
        x = signal.sosfilt(signal.butter(4, o["hp"], "highpass", fs=SR, output="sos"), x)
    x = x[onset(x) + int(o.get("skip", 0) * SR):]
    semis = 0.0
    if to is not None:
        semis = midi(to) - midi(FILES[key][1]) - detune_semis(x, FILES[key][1])
    n = total_n - int(at * SR)
    t = np.arange(n) / SR
    bend = np.zeros(n)
    if o.get("glide"):
        gt = o["glide_t"]
        bend = o["glide"] * np.where(t < gt, 0.5 * (1 + np.cos(np.pi * np.minimum(t / gt, 1))), 0.0)
    rate = 2 ** ((semis + bend) / 12)
    pos = np.concatenate([[0.0], np.cumsum(rate)[:-1]])
    y = np.interp(pos, np.arange(len(x)), x, right=0.0)
    if o.get("lp"):
        y = lowpass(y, o["lp"])
    atk = o.get("atk", 0.03)
    env = np.where(t < atk, np.sin(0.5 * np.pi * np.minimum(t / atk, 1)) ** 2, 1.0)
    if o.get("tau"):
        env *= np.exp(-np.maximum(t - atk, 0) / o["tau"])
    out = np.zeros(total_n)
    out[int(at * SR):] = y * env * 10 ** (gain / 20)
    return out


def render(vcsl_dir, name):
    length, layers, opts = CLIPS[name]
    body_n = int((length - PAD_START - PAD_END) * SR)
    mix = sum(render_layer(vcsl_dir, layer, body_n) for layer in layers)
    mix = lowpass(mix, opts.get("lp", MASTER_LP))
    rel = min(0.25 * length, 0.12) if length > 0.3 else 0.06
    t = np.arange(body_n) / SR
    tail = np.clip((length - PAD_START - PAD_END - t) / rel, 0, 1)
    mix *= np.sin(0.5 * np.pi * tail) ** 2
    mix = np.concatenate([np.zeros(int(PAD_START * SR)), mix, np.zeros(int(PAD_END * SR))])
    mix *= 10 ** ((MASTER_LUFS - momentary_lufs(mix)) / 20)
    lim = 10 ** (PEAK_DB / 20)
    if np.abs(mix).max() > lim:  # soft knee: tanh above 70% of the ceiling
        k = 0.7 * lim
        mag = np.abs(mix)
        over = mag > k
        mix[over] = np.sign(mix[over]) * (k + (lim - k) * np.tanh((mag[over] - k) / (lim - k)))
    return mix


def encode(x, path):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "96k", "-ar", str(SR), "-ac", "1", "-map_metadata", "-1",
                    "-id3v2_version", "0", "-write_xing", "1", path], input=pcm, check=True)


def main(argv):
    if argv[:1] == ["--list"]:
        print("\n".join(sorted({vcsl_path(k) for k in FILES})))
        return 0
    vcsl_dir, out_dir = argv[0], argv[1]
    os.makedirs(out_dir, exist_ok=True)
    for name in (argv[2:] or CLIPS):
        encode(render(vcsl_dir, name), os.path.join(out_dir, name + ".mp3"))
    print("wrote", len(argv[2:] or CLIPS), "clips to", out_dir)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

"""Measure the soft Skimmer (sk2_*) and Ice (ice_*) clips against docs/art/arcade-sounds.md "Targets per file".

Run (needs ffmpeg/ffprobe + numpy + scipy; tools/sfx/run.sh runs it in Docker through scripts/queue.sh):
  python3 check_soft.py SFX_DIR        -> one table row per clip, then RESULT: PASS / FAIL (exit code 1 on FAIL)

Measurements (all on the decoded mp3, mono float):
  LUFS   max K-weighted momentary loudness (ITU-R BS.1770, 400 ms window, 100 ms hop; clips < 400 ms padded)
  peak   sample peak, dBFS
  atk    attack: the 5 ms RMS envelope's time from 10% to 90% of its max, ms
  first  |first sample| (must be 0, i.e. < 1 LSB of 16 bit); tail: peak of the last 10 ms, dBFS
  HF     power above 4 kHz / total power, %
  flat   spectral flatness of the Welch PSD over 50 Hz-4 kHz (geometric / arithmetic mean)
  note   strongest partial (50 Hz-4 kHz) and its distance in cents from the nearest note of the game's scale
"""
import json
import math
import os
import subprocess
import sys

import numpy as np
from scipy import signal

SR = 44100
NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
SCALES = {"skimmer": {2, 5, 7, 9, 0}, "ice": {0, 2, 4, 7, 9}}  # D minor pentatonic, C major pentatonic

# name: (game, kind T=tonal / N=noise-based, max length s)  -- the brief's two tables
CLIPS = {
    "sk2_laser1": ("skimmer", "T", 0.25), "sk2_laser2": ("skimmer", "T", 0.25), "sk2_laser3": ("skimmer", "T", 0.25),
    "sk2_ric": ("skimmer", "T", 0.35), "sk2_seeker": ("skimmer", "T", 0.6), "sk2_seeker_hit": ("skimmer", "N", 0.9),
    "sk2_toss": ("skimmer", "T", 0.35), "sk2_burst": ("skimmer", "N", 1.3), "sk2_hit1": ("skimmer", "T", 0.25),
    "sk2_hit2": ("skimmer", "T", 0.25), "sk2_kill": ("skimmer", "T", 1.3), "sk2_capture": ("skimmer", "T", 1.6),
    "sk2_taken": ("skimmer", "T", 0.7), "sk2_return": ("skimmer", "T", 0.7), "sk2_portal": ("skimmer", "T", 0.7),
    "sk2_pen": ("skimmer", "T", 0.7), "sk2_belt": ("skimmer", "T", 0.5), "sk2_obelisk": ("skimmer", "T", 1.2),
    "ice_die": ("ice", "N", 0.6), "ice_revive": ("ice", "T", 0.7), "ice_checkpoint": ("ice", "T", 0.7),
    "ice_milestone": ("ice", "T", 1.0), "ice_teleport": ("ice", "T", 0.6), "ice_boost": ("ice", "N", 0.5),
    "ice_pickup": ("ice", "T", 0.5), "ice_finish": ("ice", "T", 1.6), "ice_level": ("ice", "T", 2.2),
    "ice_out": ("ice", "T", 0.9), "ice_gameover": ("ice", "T", 2.8),
}

LIMITS = {
    "lufs": (-22.0, -18.0), "peak_max": -3.0, "peak_min": -12.0, "attack_min_ms": 15.0, "tail_max": -60.0,
    "hf_max": 0.05, "flat_T": 0.15, "flat_N": 0.40, "cents": 25.0, "size_max": 40 * 1024, "total_max": 400 * 1024,
    "len_max": 3.0, "kbps_max": 96.0,
}


def db(x):
    return 20 * math.log10(max(float(x), 1e-12))


def _biquads(fs):
    """K-weighting (BS.1770): high shelf + RLB high-pass, as second-order sections for this sample rate."""
    g, q, fc = 4.0, 1 / math.sqrt(2), 1500.0  # pyloudnorm's RBJ fit of the BS.1770 filters
    a = 10 ** (g / 40)
    w0 = 2 * math.pi * fc / fs
    al = math.sin(w0) / (2 * q)
    c = math.cos(w0)
    shelf = [a * ((a + 1) + (a - 1) * c + 2 * math.sqrt(a) * al), -2 * a * ((a - 1) + (a + 1) * c),
             a * ((a + 1) + (a - 1) * c - 2 * math.sqrt(a) * al), (a + 1) - (a - 1) * c + 2 * math.sqrt(a) * al,
             2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - 2 * math.sqrt(a) * al]
    q, fc = 0.5, 38.0
    w0 = 2 * math.pi * fc / fs
    al = math.sin(w0) / (2 * q)
    c = math.cos(w0)
    hp = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al]
    return np.array([[s[0] / s[3], s[1] / s[3], s[2] / s[3], 1.0, s[4] / s[3], s[5] / s[3]] for s in (shelf, hp)])


def momentary_lufs(x, fs=SR):
    """Max momentary loudness (400 ms window, 100 ms hop), mono."""
    win = int(0.4 * fs)
    if len(x) < win:
        x = np.concatenate([x, np.zeros(win - len(x))])
    y = signal.sosfilt(_biquads(fs), x)
    hop = int(0.1 * fs)
    best = -math.inf
    for start in range(0, len(y) - win + 1, hop):
        ms = float(np.mean(y[start:start + win] ** 2))
        best = max(best, -0.691 + 10 * math.log10(max(ms, 1e-20)))
    return best


def attack_ms(x, fs=SR):
    n = int(0.005 * fs)
    env = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, mode="same"))
    m = env.max()
    if m <= 0:
        return 0.0
    t10 = int(np.argmax(env >= 0.1 * m))
    t90 = int(np.argmax(env >= 0.9 * m))
    return (t90 - t10) * 1000.0 / fs


def hf_ratio(x, fs=SR, cut=4000.0):
    p = np.abs(np.fft.rfft(x)) ** 2
    f = np.fft.rfftfreq(len(x), 1 / fs)
    tot = p.sum()
    return float(p[f > cut].sum() / tot) if tot > 0 else 0.0


def flatness(x, fs=SR, lo=50.0, hi=4000.0):
    f, p = signal.welch(x, fs, nperseg=min(4096, len(x)))
    band = p[(f >= lo) & (f <= hi)] + 1e-30
    return float(np.exp(np.mean(np.log(band))) / np.mean(band))


def strongest_partial(x, fs=SR, lo=50.0, hi=4000.0):
    n = 1 << 18
    spec = np.abs(np.fft.rfft(x * np.hanning(len(x)), n))
    f = np.fft.rfftfreq(n, 1 / fs)
    idx = np.where((f >= lo) & (f <= hi))[0]
    k = int(idx[np.argmax(spec[idx])])
    a, b, c = (math.log(spec[k + d] + 1e-30) for d in (-1, 0, 1))
    off = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0.0
    return (k + off) * fs / n


def scale_cents(freq, scale):
    """(nearest scale note name, signed cents from it) in any octave."""
    midi = 69 + 12 * math.log2(freq / 440.0)
    best = None
    for m in range(int(math.floor(midi)) - 3, int(math.ceil(midi)) + 4):
        if m % 12 in scale:
            c = (midi - m) * 100
            if best is None or abs(c) < abs(best[1]):
                best = (f"{NOTE_NAMES[m % 12]}{m // 12 - 1}", c)
    return best


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path],
                         check=True, capture_output=True).stdout
    d = json.loads(out)
    s = d["streams"][0]
    return {"codec": s["codec_name"], "channels": int(s["channels"]), "rate": int(s["sample_rate"]),
            "kbps": float(s.get("bit_rate") or d["format"].get("bit_rate", 0)) / 1000.0}  # the stream's (no tag overhead)


def measure(x, game, kind):
    tail = x[-int(0.01 * SR):]
    freq = strongest_partial(x)
    note, cents = scale_cents(freq, SCALES[game])
    return {"len": len(x) / SR, "lufs": momentary_lufs(x), "peak": db(np.abs(x).max()), "attack": attack_ms(x),
            "first": float(abs(x[0])), "tail": db(np.abs(tail).max()), "hf": hf_ratio(x), "flat": flatness(x),
            "freq": freq, "note": note, "cents": cents}


def problems(m, kind, max_len, fmt=None, size=None):
    """List of failed targets for one clip's measurements."""
    L = LIMITS
    bad = []
    if fmt is not None:
        if fmt["codec"] != "mp3" or fmt["channels"] != 1 or fmt["rate"] != SR:
            bad.append("format")
        if fmt["kbps"] > L["kbps_max"] + 1:
            bad.append("bitrate")
    if size is not None and size > L["size_max"]:
        bad.append("size")
    if m["len"] > min(L["len_max"], max_len + 0.05):  # + mp3 frame rounding
        bad.append("length")
    if not L["lufs"][0] <= m["lufs"] <= L["lufs"][1]:
        bad.append("lufs")
    if m["peak"] > L["peak_max"] or m["peak"] < L["peak_min"]:
        bad.append("peak")
    if m["attack"] < L["attack_min_ms"]:
        bad.append("attack")
    if m["first"] >= 1 / 32768:
        bad.append("first")
    if m["tail"] > L["tail_max"]:
        bad.append("tail")
    if m["hf"] > L["hf_max"]:
        bad.append("hf")
    if m["flat"] > (L["flat_T"] if kind == "T" else L["flat_N"]):
        bad.append("flat")
    if kind == "T" and abs(m["cents"]) > L["cents"]:
        bad.append("scale")
    return bad


def main(sfx_dir):
    cpath = os.path.join(sfx_dir, "CREDITS.txt")
    credits = open(cpath).read() if os.path.exists(cpath) else ""
    print(f"{'file':16} {'T/N':3} {'kB':>5} {'kbps':>4} {'len s':>5} {'LUFS':>6} {'peak':>6} {'atk ms':>6} "
          f"{'tail':>6} {'HF %':>5} {'flat':>5} {'partial':>14} {'cents':>6}  result")
    total, failed = 0, 0
    for name, (game, kind, max_len) in CLIPS.items():
        path = os.path.join(sfx_dir, name + ".mp3")
        if not os.path.exists(path):
            print(f"{name:16} MISSING")
            failed += 1
            continue
        size = os.path.getsize(path)
        total += size
        fmt = probe(path)
        m = measure(decode(path), game, kind)
        bad = problems(m, kind, max_len, fmt, size)
        if name + ".mp3" not in credits and name not in credits:
            bad.append("credits")
        failed += bool(bad)
        part = f"{m['freq']:.1f}Hz {m['note']}"
        print(f"{name:16} {kind:3} {size / 1024:5.1f} {fmt['kbps']:4.0f} {m['len']:5.2f} {m['lufs']:6.1f} "
              f"{m['peak']:6.1f} {m['attack']:6.1f} {m['tail']:6.0f} {m['hf'] * 100:5.2f} {m['flat']:5.3f} "
              f"{part:>14} {m['cents'] if kind == 'T' else float('nan'):6.1f}  {'PASS' if not bad else 'FAIL ' + ','.join(bad)}")
    ok_total = total <= LIMITS["total_max"]
    print(f"total {total / 1024:.1f} KB of {LIMITS['total_max'] // 1024} KB: {'PASS' if ok_total else 'FAIL'}")
    print("RESULT: " + ("PASS" if not failed and ok_total else f"FAIL ({failed} clips)"))
    return 0 if not failed and ok_total else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/sfx"))

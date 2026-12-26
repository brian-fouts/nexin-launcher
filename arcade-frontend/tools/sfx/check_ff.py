"""Measure the Of Fire and Fang (ff_*) clips against the step 11 sound targets (docs/art/of-fire-and-fang.md task 3,
arcade-sounds.md targets 1-5 and 7; the scale/flatness rule 6 only for the tonal ff_bell).

Run: tools/sfx/run.sh ff-check [DIR]   (python3 check_ff.py DIR; default public/sfx)
Prints one row per ff_* clip and the total size, then RESULT: PASS / FAIL (exit code 1 on FAIL).

Loops (ff_set.CLIPS loop flag) play end-to-start without a gap, so instead of attack / first sample / tail they must
wrap without a seam: the jump from the last sample to the first is no bigger than 1.25x the clip's 99.5th-percentile
sample-to-sample step.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_soft as cs  # noqa: E402
from ff_set import A_MINOR_PENTA, CLIPS  # noqa: E402

TONAL = {"ff_bell"}
LIMITS = {
    "lufs": (-22.0, -18.0), "peak_max": -3.0, "peak_min": -12.0, "attack_min_ms": 15.0, "tail_max": -60.0,
    "hf_max": 0.05, "flat_T": 0.15, "cents": 25.0, "size_max": 128 * 1024, "total_max": 700 * 1024,
    "hit_max_ms": 10.0, "hit_first_max": 0.01, "len_max": 6.5, "loop_len_max": 20.0, "kbps_max": 64.0, "ring_db": 15.0, "ring_share": 0.30, "loop_kbps_max": 48.0,
}


def seam_ok(x):
    step = np.abs(np.diff(x))
    return abs(x[-1] - x[0]) <= 1.25 * np.percentile(step, 99.5)


def a_weight(f):
    """IEC A-weighting, as a power gain."""
    f2 = np.maximum(f, 1.0) ** 2
    return (12194.0 ** 2 * f2 ** 2 / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194.0 ** 2))) ** 2


def ring(x, start=0.06, win=0.09, hop=0.03):
    """What rings on after a blow: over 90 ms windows from `start` s to the end, the tone above 400 Hz that stands highest
    over the median of its neighbours (within 250 Hz), in dB, and the largest share one such tone (+-25 Hz) has of the
    window's A-weighted energy. Tones 80 dB under the blow itself don't count."""
    n = 1 << 15
    f = np.fft.rfftfreq(n, 1 / cs.SR)
    wide, slim = int(250 / f[1]), int(25 / f[1])
    power = lambda y: np.abs(np.fft.rfft(y * np.hanning(len(y)), n)) ** 2  # noqa: E731
    floor, a = 1e-8 * power(x[:int(win * cs.SR)]).max(), a_weight(f)
    over, share, t = 0.0, 0.0, start
    while (t + win) * cs.SR <= len(x):
        p = power(x[int(t * cs.SR):int((t + win) * cs.SR)])
        total = (p * a).sum()
        idx = np.where((f > 400) & (f < 8000))[0]
        for i in idx[(p[idx] >= p[idx - 1]) & (p[idx] >= p[idx + 1]) & (p[idx] > floor)]:
            near = np.r_[p[i - wide:i - 2 * slim], p[i + 2 * slim:i + wide]]
            over = max(over, 10 * np.log10(p[i] / np.median(near)))
            share = max(share, (p[i - slim:i + slim + 1] * a[i - slim:i + slim + 1]).sum() / total)
        t += hop
    return over, share


def measure(x, name):
    m = cs.measure(x, "skimmer", "N")  # game/kind only pick the scale for the note column; re-done below for the bell
    m["note"], m["cents"] = cs.scale_cents(m["freq"], A_MINOR_PENTA)
    m["seam"] = seam_ok(x)
    m["hit_ms"] = float(np.argmax(np.abs(x) >= 0.5 * np.abs(x).max())) * 1000 / cs.SR  # when it reaches half its peak
    if CLIPS[name][3].get("hit"):
        m["ring_db"], m["ring_share"] = ring(x)
    return m


def problems(m, name, fmt=None, size=None):
    L = LIMITS
    length, loop = CLIPS[name][0], CLIPS[name][1]
    bad = []
    if fmt is not None:
        if fmt["codec"] != "mp3" or fmt["channels"] != 1 or fmt["rate"] != cs.SR:
            bad.append("format")
        if fmt["kbps"] > (L["loop_kbps_max"] if loop else L["kbps_max"]) + 1:
            bad.append("bitrate")
    if size is not None and size > L["size_max"]:
        bad.append("size")
    if m["len"] > min(L["loop_len_max"] if loop else L["len_max"], length + 0.05):
        bad.append("length")
    if not L["lufs"][0] <= m["lufs"] <= L["lufs"][1]:
        bad.append("lufs")
    if m["peak"] > L["peak_max"] or m["peak"] < L["peak_min"]:
        bad.append("peak")
    if loop:
        if not m["seam"]:
            bad.append("seam")
    else:
        hit = CLIPS[name][3].get("hit")  # a blow in step with a contact frame: it lands at once, so it may not start slowly
        if m["hit_ms"] > L["hit_max_ms"] if hit else m["attack"] < L["attack_min_ms"]:
            bad.append("attack")
        if m["first"] >= (L["hit_first_max"] if hit else 1 / 32768):
            bad.append("first")
        if m["tail"] > L["tail_max"]:
            bad.append("tail")
    if m["hf"] > L["hf_max"]:
        bad.append("hf")
    if m.get("ring_db", 0) > L["ring_db"] or m.get("ring_share", 0) > L["ring_share"]:
        bad.append("ring")
    if name in TONAL:
        if m["flat"] > L["flat_T"]:
            bad.append("flat")
        if abs(m["cents"]) > L["cents"]:
            bad.append("scale")
    return bad


def main(sfx_dir):
    cpath = os.path.join(sfx_dir, "CREDITS.txt")
    credits = open(cpath).read() if os.path.exists(cpath) else ""
    print(f"{'file':16} {'loop':4} {'kB':>5} {'kbps':>4} {'len s':>5} {'LUFS':>6} {'peak':>6} {'atk ms':>6} "
          f"{'tail':>6} {'HF %':>5} {'flat':>5} {'partial':>14} {'cents':>6}  result")
    total, failed = 0, 0
    for name in CLIPS:
        path = os.path.join(sfx_dir, name + ".mp3")
        if not os.path.exists(path):
            print(f"{name:16} MISSING")
            failed += 1
            continue
        size = os.path.getsize(path)
        total += size
        fmt = cs.probe(path)
        m = measure(cs.decode(path), name)
        bad = problems(m, name, fmt, size)
        if name + ".mp3" not in credits:
            bad.append("credits")
        failed += bool(bad)
        loop = CLIPS[name][1]
        tail = "seam" if loop and m["seam"] else f"{m['tail']:6.0f}"
        print(f"{name:16} {'loop' if loop else '':4} {size / 1024:5.1f} {fmt['kbps']:4.0f} {m['len']:5.2f} "
              f"{m['lufs']:6.1f} {m['peak']:6.1f} {m['attack']:6.1f} {tail:>6} {m['hf'] * 100:5.2f} {m['flat']:5.3f} "
              f"{m['freq']:9.1f}Hz {m['note']:>3} {m['cents'] if name in TONAL else float('nan'):6.1f}  "
              f"{'PASS' if not bad else 'FAIL ' + ','.join(bad)}")
    ok_total = total <= LIMITS["total_max"]
    print(f"total {total / 1024:.1f} KB of {LIMITS['total_max'] // 1024} KB: {'PASS' if ok_total else 'FAIL'}")
    print("RESULT: " + ("PASS" if not failed and ok_total else f"FAIL ({failed} clips)"))
    return 0 if not failed and ok_total else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "public/sfx"))

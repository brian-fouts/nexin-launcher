#!/usr/bin/env python3
"""Cut an mp3 on its own frame boundaries (26 ms at 44.1 kHz): no decode, no re-encode, so the recording keeps its
quality. Used for the owner's own recordings, whose takes start with a little silence. Stdlib only.
Usage: trim_mp3.py IN.mp3 OUT.mp3 START_S END_S"""
import sys

BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]  # MPEG-1 layer III, kbps
RATES = [44100, 48000, 32000]
SAMPLES = 1152


def frames(data: bytes):
    """(sample rate, [frame bytes]) without ID3 tags and the Xing/Info header frame."""
    i, out, rate = 0, [], 0
    if data[:3] == b"ID3":
        i = 10 + sum((data[6 + n] & 0x7F) << (21 - 7 * n) for n in range(4))
    while i + 4 <= len(data):
        b1, b2 = data[i + 1], data[i + 2]
        if data[i] != 0xFF or b1 & 0xFE != 0xFA or b2 >> 4 in (0, 15) or (b2 >> 2) & 3 == 3:
            if out:
                break  # a trailing tag
            i += 1
            continue
        rate = RATES[(b2 >> 2) & 3]
        size = 144 * BITRATES[b2 >> 4] * 1000 // rate + ((b2 >> 1) & 1)
        f = data[i:i + size]
        if len(f) == size and not (not out and (b"Info" in f[:64] or b"Xing" in f[:64])):
            out.append(f)
        i += size
    return rate, out


def trim(data: bytes, start: float, end: float) -> bytes:
    rate, fs = frames(data)
    per = SAMPLES / rate
    return b"".join(fs[int(start / per):round(end / per)])


if __name__ == "__main__":
    src, dst, a, b = sys.argv[1:]
    with open(src, "rb") as f:
        cut = trim(f.read(), float(a), float(b))
    with open(dst, "wb") as f:
        f.write(cut)

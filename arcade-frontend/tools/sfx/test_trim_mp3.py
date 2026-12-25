"""trim_mp3.py: cuts on frame boundaries, drops tags and the Info header, keeps the frames' bytes."""
from trim_mp3 import frames, trim

HEAD = bytes([0xFF, 0xFB, 0xB0, 0x00])  # MPEG-1 layer III, 192 kbps, 44.1 kHz, no padding
SIZE = 144 * 192000 // 44100


def frame(n):
    return HEAD + bytes([n]) * (SIZE - 4)


def test_trim():
    info = HEAD + bytes(32) + b"Info" + bytes(SIZE - 40)
    data = b"ID3\x04\x00\x00\x00\x00\x00\x05hello" + info + b"".join(frame(n) for n in range(1, 41)) + b"TAG" + bytes(125)
    rate, fs = frames(data)
    assert rate == 44100 and fs == [frame(n) for n in range(1, 41)]
    per = 1152 / 44100
    assert trim(data, 10.5 * per, 20 * per) == b"".join(frame(n) for n in range(11, 21))

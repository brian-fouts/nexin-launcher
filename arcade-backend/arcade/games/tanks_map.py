"""Nexin Tanks: the map (tanks_map.json, made by arcade/tools/tanks_map_make.py). No part of it repeats: every city site has its
own ground. Tiles: 0 ground, 1 lava, 2 rock. Neither can be driven over; shots cross lava and stop at rock."""
import base64
import functools
import json
from pathlib import Path

GROUND, LAVA, ROCK = 0, 1, 2
FILE = Path(__file__).with_name("tanks_map.json")


class TankMap:
    def __init__(self, size: int, sites, tiles: bytes):
        self.w = self.h = size
        self.tiles = tiles
        self.sites = [tuple(s) for s in sites]  # city centres, clockwise from the top left

    def at(self, x: float, y: float) -> int:
        """The tile there; outside the map is rock."""
        if x < 0 or y < 0 or x >= self.w or y >= self.h:
            return ROCK
        return self.tiles[int(y) * self.w + int(x)]


def unpack(text: str, n: int) -> bytes:
    raw = base64.b64decode(text)
    out = bytearray(n)
    for i in range(n):
        out[i] = (raw[i >> 2] >> ((i & 3) * 2)) & 3
    return bytes(out)


def pack(tiles: bytes) -> str:
    raw = bytearray((len(tiles) + 3) // 4)
    for i, v in enumerate(tiles):
        raw[i >> 2] |= v << ((i & 3) * 2)
    return base64.b64encode(bytes(raw)).decode()


@functools.lru_cache(maxsize=1)
def load() -> TankMap:
    d = json.loads(FILE.read_text())
    return TankMap(d["size"], d["sites"], unpack(d["tiles"], d["size"] ** 2))

"""Records drives for the page: `python -m arcade.tools.tanks_drive_record` writes tanksDrive.fixture.json. The page's own
driving code must reproduce them step for step (tanksDrive.test.ts), and test_tanks.py checks the file is up to date."""
import json
import random
from pathlib import Path

from arcade.games import tanks_data as D
from arcade.games import tanks_drive as drive
from arcade.games import tanks_map
from arcade.games.tanks_data import BAY, BUILD

FILE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/tanksDrive.fixture.json"


def record() -> dict:
    m = tanks_map.load()
    rng = random.Random(7)
    drives = []
    # past command centres, into lava and rock, through the country, and at the edge of the world
    for x, y in ((76, 82), (70, 80), (88, 66), (280, 96), (264, 284), (60, 268), (176, 170), (5, 200), (120, 90), (52, 66)):
        x, y = drive.push_out(m, float(x), float(y), D.TANK_R)
        walls = [w for s in m.sites for w in [(s[0] - 3, s[1] - 3, BUILD, BUILD - BAY)] if abs(w[0] - x) < 40 and abs(w[1] - y) < 40]
        s, keys, out, k = (x, y, rng.uniform(-3, 3), 0.0), [], [], 0
        start = s
        for i in range(300):
            if i % 15 == 0:
                k = rng.choice((1, 1, 1, 1, 2, 0)) | rng.choice((0, 0, 4, 8))
            keys.append(k)
            s = drive.drive(m, *s, k, walls)
            if i % 10 == 9:
                out.append([round(v, 6) for v in s])
        drives.append({"start": start, "walls": walls, "keys": keys, "at": out})
    s, keys, out = (76.0, 90.0, 0.0, 0.0), [], []  # with the orb, slower
    for i in range(120):
        keys.append(1 if i < 60 else 2 | 4)
        s = drive.drive(m, *s, keys[-1], (), D.ORB_SLOW)
        if i % 10 == 9:
            out.append([round(v, 6) for v in s])
    drives.append({"start": (76.0, 90.0, 0.0, 0.0), "walls": [], "pace": D.ORB_SLOW, "keys": keys, "at": out})
    walks = []
    for site in m.sites:
        bx, by, bw, bh = drive.cell_box(site)
        s, keys, out = (bx + bw / 2, by + bh / 2, 0.0, 0.0), [], []
        start = s
        for i in range(120):
            if i % 12 == 0:
                k = rng.randrange(16)
            keys.append(k)
            s = drive.walk(site, s[0], s[1], s[2], k)
            if i % 10 == 9:
                out.append([round(v, 6) for v in s])
        walks.append({"site": site, "start": start, "keys": keys, "at": out})
    rays = []
    import math
    for _ in range(200):
        x, y, a = rng.uniform(8, m.w - 8), rng.uniform(8, m.h - 8), rng.uniform(-math.pi, math.pi)
        rays.append([x, y, a, round(drive.rock_ahead(m, x, y, math.cos(a), math.sin(a), 13.5), 6)])
    return {"drives": drives, "walks": walks, "rays": rays}


if __name__ == "__main__":
    FILE.write_text(json.dumps(record(), separators=(",", ":")) + "\n")

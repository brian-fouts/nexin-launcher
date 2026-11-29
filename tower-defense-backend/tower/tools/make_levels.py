"""Rewrite the "levels" list in tower/data/game.json from the design's formulas (docs/tower-defense-design.md).

Run from tower-defense-backend/:  python -m tower.tools.make_levels
Each level is a list of monster entries: {"monster": id, "count": n, "mods": {...}}. Edit game.json by hand to
change any single level; re-running this overwrites all levels.
"""
from __future__ import annotations

import json
from pathlib import Path

GAME = Path(__file__).resolve().parent.parent / "data" / "game.json"
LEVELS = 60  # level 60 is the endless wave


def wave_size(n: int) -> int:
    return 10 * 2 ** ((n - 1) // 5)


def health_mult(n: int) -> float:
    return round(1.1 ** (n - 1), 4)


def gold(n: int) -> int:
    return 10 + 2 * (min(n, LEVELS) - 1)


def levels() -> list:
    return [{"level": n, "spawnInterval": 0.5,
             "monsters": [{"monster": "grunt", "count": wave_size(n),
                           "mods": {"health": health_mult(n), "speed": 1.0, "gold": gold(n)}}]}
            for n in range(1, LEVELS + 1)]


if __name__ == "__main__":
    data = json.loads(GAME.read_text())
    data["levels"] = levels()
    GAME.write_text(json.dumps(data, indent=1) + "\n")
    print(f"{GAME}: {LEVELS} levels")

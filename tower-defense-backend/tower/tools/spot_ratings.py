"""Per-spot placement ratings (owner, 2026-11-29): how good every buildable spot is for every damage tower, measured
once per tower config instead of re-simulated during the strategy search.

A rating = damage one tower alone does at that spot to a standard stream of monsters (20 grunts, 0.5 s apart, too
tough to die, so it measures the spot and not kills), at level 1 and at level 5 (upgraded range; two weapons). That
captures what pure geometry misses: laser heat on one target, target switching where the road passes twice, cannon
splash on bunched corners, flame cones, tesla chains, plague spread. Slows and overlap are added on top
(strategies.best_spot). Stored in tower/data/spot_ratings.json under a signature of the config without its levels
(level tuning doesn't change them; tower or map changes do). Recompute: python -m tower.tools.spot_ratings [workers]
"""
from __future__ import annotations

import copy
import hashlib
import json
import sys
from multiprocessing import Pool
from pathlib import Path

from .. import sim

FILE = Path(__file__).resolve().parents[1] / "data" / "spot_ratings.json"
LEVELS = (1, 5)
STREAM = {"level": 1, "spawnInterval": 0.5, "clearBonus": 0,
          "monsters": [{"monster": "grunt", "count": 20, "mods": {"health": 10 ** 9, "speed": 1.0, "gold": 0}}]}
DT = 0.05
_cache: dict = {}


def signature(cfg: dict, game_map: dict) -> str:
    from ..tuning import sim_hash
    keep = {k: v for k, v in cfg.items() if k != "levels"}
    return hashlib.sha256(json.dumps({"config": keep, "map": game_map, "sim": sim_hash()},
                                     sort_keys=True).encode()).hexdigest()[:16]


def rate(args) -> float:
    cfg, game_map, ttype, x, z, level = args
    cfg = copy.deepcopy(cfg)
    cfg["levels"] = [copy.deepcopy(STREAM)] + cfg["levels"][1:]
    g = sim.Game(copy.deepcopy(game_map), cfg, player_name="rating")
    g.lives, g.gold = 10 ** 6, 10 ** 9
    t = g._build(ttype, x, z)
    for _ in range(level - 1):
        g.upgrade(t.id)
    g.countdown = DT
    while g.level == 1 and g.phase != "over":
        g.step(DT)
    return round(g.stats["damage"], 1)


def compute(cfg: dict, game_map: dict, spots: list, damage: tuple, workers: int = 8) -> dict:
    jobs = [(cfg, game_map, t, x, z, lv) for t in damage for lv in LEVELS for x, z in spots]
    with Pool(workers) as pool:
        out = pool.map(rate, jobs, chunksize=16)
    it = iter(out)
    ratings = {t: {str(lv): [next(it) for _ in spots] for lv in LEVELS} for t in damage}
    return {"signature": signature(cfg, game_map), "levels": list(LEVELS), "spots": [list(s) for s in spots],
            "ratings": ratings}


def load(cfg: dict, game_map: dict) -> dict | None:
    """The stored table if it was made for this tower config + map, else None."""
    sig = signature(cfg, game_map)
    if sig not in _cache:
        data = json.loads(FILE.read_text()) if FILE.exists() else None
        _cache[sig] = data if data and data.get("signature") == sig else None
    return _cache[sig]


def score_table(data: dict) -> dict:
    """(type, x, z) -> rating normalized per tower type and level (best spot = 1), averaged over LEVELS."""
    out = {}
    for t, by_level in data["ratings"].items():
        tops = {lv: max(v) or 1.0 for lv, v in by_level.items()}
        for i, (x, z) in enumerate(data["spots"]):
            out[(t, x, z)] = sum(by_level[lv][i] / tops[lv] for lv in by_level) / len(by_level)
    return out


_tables: dict = {}


def score_table_cached(data: dict) -> dict:
    if data["signature"] not in _tables:
        _tables[data["signature"]] = score_table(data)
    return _tables[data["signature"]]


def ensure(workers: int = 8) -> dict:
    from . import strategies as st
    cfg, game_map = sim.load_config(), sim.load_map()
    data = load(cfg, game_map)
    if data is None:
        g = sim.Game(game_map, cfg, player_name="probe")
        data = compute(cfg, game_map, [(x, z) for x, z, _ in st.spots(g)], st.DAMAGE, workers)
        FILE.write_text(json.dumps(data, separators=(",", ":")) + "\n")
        _cache.clear()
    return data


if __name__ == "__main__":
    d = ensure(int(sys.argv[1]) if len(sys.argv) > 1 else 8)
    print(d["signature"], len(d["spots"]), "spots")

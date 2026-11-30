"""Per-spot placement ratings (owner, 2026-11-29; by math since 2026-11-30): how good every buildable spot is for
every damage tower.

A rating = the damage one tower alone does at that spot to a standard stream of monsters (20 grunts, 0.5 s apart,
too tough to die), at level 1 and at level 5 (upgraded range; two weapons), worked out by the dps formulas
(tower/dps.py) from the road stretches the spot covers: time in range on every pass, heat, splash, chains, poison.
No simulation (owner: math, not simulation). Slows and overlap are added on top (strategies.best_spot). Stored in
tower/data/spot_ratings.json under a signature of the config without its levels + map + rules code (level tuning
doesn't change them; tower, map or rules changes do). Recompute: python -m tower.tools.spot_ratings (a few seconds)
"""
from __future__ import annotations

import copy
import hashlib
import json
import sys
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
    dps_code = hashlib.sha256((Path(__file__).resolve().parents[1] / "dps.py").read_bytes()).hexdigest()[:16]
    return hashlib.sha256(json.dumps({"config": keep, "map": game_map, "sim": sim_hash(), "dps": dps_code},
                                     sort_keys=True).encode()).hexdigest()[:16]


def rate(args) -> float:
    cfg, game_map, ttype, x, z, level = args
    from .. import coach, dps, tuning
    sig = tuning.signature(cfg, game_map)
    spans, _ = coach._cover(sig, round(x, 2), round(z, 2), round(coach.tower_range(cfg, ttype, level), 3))
    if not spans:
        return 0.0
    g = STREAM["monsters"][0]
    hp = cfg["monsters"][g["monster"]]["health"] * g["mods"]["health"]
    return round(dps.wave_damage(cfg, ttype, level, g["monster"], g["count"], hp, list(spans),
                                 STREAM["spawnInterval"], road_end=coach._geometry(sig).path.length)["damage"], 1)


def compute(cfg: dict, game_map: dict, spots: list, damage: tuple) -> dict:
    out = [rate((cfg, game_map, t, x, z, lv)) for t in damage for lv in LEVELS for x, z in spots]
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


def ensure(workers: int = 0) -> dict:
    from . import strategies as st
    cfg, game_map = sim.load_config(), sim.load_map()
    data = load(cfg, game_map)
    if data is None:
        g = sim.Game(game_map, cfg, player_name="probe")
        data = compute(cfg, game_map, [(x, z) for x, z, _ in st.spots(g)], st.DAMAGE)
        FILE.write_text(json.dumps(data, separators=(",", ":")) + "\n")
        _cache.clear()
    return data


if __name__ == "__main__":
    d = ensure()
    print(d["signature"], len(d["spots"]), "spots")

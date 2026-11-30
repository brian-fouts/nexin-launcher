"""Damage factors (owner, 2026-11-30): how far the dps formulas are off, per tower, slow, monster and level.

The formulas (tower/dps.py) match the sim within a few % for one tower on one monster, but in a full stream they
miss interactions: shells and rockets do double damage to frozen monsters, Ice changes how Tesla chains land,
targets switch where the road passes twice. Rather than one global correction, this measures, once per tower config,
the sim's damage / the formula's damage for every damage tower (alone, or with Ice / Slime / Oil next to it,
placed as the tuner places them) on a stream of 80 monsters too tough to die (so it measures damage, not kills).
The level tuner multiplies the formulas by these factors.

Stored in tower/data/damage_factors.json under the spot-ratings signature (config without levels + map + sim).
Recompute: python -m tower.tools.damage_factors [workers]   (about 30 s on 8 workers)
"""
from __future__ import annotations

import copy
import json
import sys
from multiprocessing import Pool
from pathlib import Path

from .. import sim
from . import spot_ratings

FILE = Path(__file__).resolve().parents[1] / "data" / "damage_factors.json"
LEVELS = (3, 6, 10, 14, 20, 28)
SLOWS = (None, "ice", "slime", "oil")
KINDS = ("grunt", "runner", "swarm")  # Brutes use the grunt factor: armor makes unkillable Brutes unrepresentative
COUNT = 80
HP = 1e9
LIMITS = (0.2, 5.0)
SLOW_LEVEL_BEHIND = 4  # a style's slow gets 15% of the gold: about 4 levels behind its damage tower
_cache: dict = {}


def key(ttype: str, slow: str | None, kind: str, level: int) -> str:
    return f"{ttype}|{slow or '-'}|{kind}|{level}"


def _towers(places, ttype, level, slow):
    style = {"name": ttype, "parts": [(ttype, 1.0)], "slow": slow}
    spots = places.place(style)
    towers = [(ttype, level, *spots[ttype])]
    if slow:
        towers.append((slow, max(1, level - SLOW_LEVEL_BEHIND), *spots[slow]))
    return towers


def measure(args):
    ttype, slow, kind, level = args
    from . import tune_levels as T
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    model.factors = {}
    wave = {"level": 1, "spawnInterval": 0.5, "clearBonus": 0,
            "monsters": [{"monster": kind, "count": COUNT, "mods": {"health": HP / cfg["monsters"][kind]["health"],
                                                                    "speed": 1.0, "gold": 0}}]}
    towers = _towers(places, ttype, level, slow)
    formula = model.group_damage(towers, wave, 0, HP)
    c = copy.deepcopy(cfg)
    c["levels"] = [copy.deepcopy(wave)] + c["levels"][1:]
    g = sim.Game(copy.deepcopy(game_map), c, player_name="factors")
    g.gold, g.lives = 10 ** 9, 10 ** 6
    for t, lv, x, z in towers:
        tw = g._build(t, x, z)
        for _ in range(lv - 1):
            g.upgrade(tw.id)
    g.countdown = 0.05
    while g.level == 1 and g.phase != "over":
        g.step(0.05)
    real = g.stats["towers"].get(ttype, {}).get("damage", 0.0)
    f = real / formula if formula > 0 else 1.0
    return key(ttype, slow, kind, level), round(min(max(f, LIMITS[0]), LIMITS[1]), 3)


def load(cfg: dict, game_map: dict) -> dict | None:
    sig = spot_ratings.signature(cfg, game_map)
    if sig in _cache:
        return _cache[sig]
    if not FILE.exists():
        return None
    data = json.loads(FILE.read_text())
    if data.get("signature") != sig:
        return None
    _cache[sig] = data["factors"]
    return data["factors"]


def learn(workers: int = 8) -> dict:
    from . import strategies as st
    cfg, game_map = sim.load_config(), sim.load_map()
    jobs = [(t, s, k, lv) for t in st.DAMAGE for s in SLOWS for k in KINDS for lv in LEVELS]
    with Pool(workers) as pool:
        factors = dict(pool.map(measure, jobs))
    FILE.write_text(json.dumps({"signature": spot_ratings.signature(cfg, game_map), "levels": list(LEVELS),
                                "factors": factors}, indent=0, sort_keys=True) + "\n")
    _cache.clear()
    return factors


def ensure(workers: int = 8) -> dict:
    cfg, game_map = sim.load_config(), sim.load_map()
    return load(cfg, game_map) or learn(workers)


def factor(factors: dict, ttype: str, slow: str | None, monster: str, level: int) -> float:
    """Learned factor, linear in level between the measured levels (clamped at the ends)."""
    kind = monster if monster in KINDS else "grunt"
    lv = min(max(level, LEVELS[0]), LEVELS[-1])
    for a, b in zip(LEVELS, LEVELS[1:]):
        if a <= lv <= b:
            fa, fb = factors.get(key(ttype, slow, kind, a), 1.0), factors.get(key(ttype, slow, kind, b), 1.0)
            return fa + (fb - fa) * (lv - a) / (b - a)
    return factors.get(key(ttype, slow, kind, lv), 1.0)


if __name__ == "__main__":
    f = learn(int(sys.argv[1]) if len(sys.argv) > 1 else 8)
    print(len(f), "factors")

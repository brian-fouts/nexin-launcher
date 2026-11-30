"""Damage factors (owner, 2026-11-30): how far the dps formulas are off, per tower, slow, monster and level, learned
from fewer than 10 simulated matches.

The formulas (tower/dps.py) match the sim within a few % for one tower on one monster, but they miss how towers work
together: shells and rockets do double damage to frozen monsters, Ice changes how Tesla chains land, slowed monsters
bunch up for splash. Owner: interactions are worth simulating, from fewer than 10 matches; everything else is math.

MATCHES (8 = 4 slow setups x 2 tower levels): all 7 damage towers on the road at once, each on a top spot, each with
its own slow beside it (none / Ice / Slime / Oil). The monsters are too tough to die (so it measures damage, not
kills) and come one type at a time (spawn offsets): Grunts, then Runners once the last Grunt has left the road, then
Swarmlings, so each type is a plain stream of its own, as the formula assumes. The sim credits damage per tower type
and (hooked here, sim.py untouched) per monster type. The formula is worked out for the same towers on the same
slowed road, so overlapping ranges count the same on both sides. factor = sim damage / formula damage, per
(tower, slow, monster, level).
Brutes use the Grunt factor (armor makes unkillable Brutes unrepresentative); other levels interpolate linearly
between the two measured levels (clamped outside).

Stored in tower/data/damage_factors.json under the spot-ratings signature (config without levels + map + rules code).
Recompute: python -m tower.tools.damage_factors   (8 matches, about 15 s on 8 workers)
"""
from __future__ import annotations

import copy
import json
import sys
import time
from multiprocessing import Pool
from pathlib import Path

from .. import sim
from . import spot_ratings

FILE = Path(__file__).resolve().parents[1] / "data" / "damage_factors.json"
LEVELS = (4, 20)
SLOWS = (None, "ice", "slime", "oil")
KINDS = ("grunt", "runner", "swarm")  # Brutes use the grunt factor
STREAM = {"grunt": 40, "runner": 30, "swarm": 30}  # one type after another, unkillable
INTERVAL = 0.5
SLOWEST = 0.25  # the strongest slow on the road, for the gap between types (a slowed Grunt takes 4x as long)
HP = 1e9
LIMITS = (0.2, 5.0)
SLOW_LEVEL_BEHIND = 4  # a style's slow gets 15% of the gold: about 4 levels behind its damage tower
MIN_GAP = 9.0
_cache: dict = {}


def key(ttype: str, slow: str | None, kind: str, level: int) -> str:
    return f"{ttype}|{slow or '-'}|{kind}|{level}"


def match_towers(places, slow: str | None, level: int) -> list:
    """All damage towers on distinct top spots (the tuner's ranking), each with its slow where that slow's road
    overlaps its range most. [(type, level, x, z)]"""
    from . import tune_levels as T
    from .. import dps
    taken, out = [], []
    for t in T.DAMAGE:
        spot = next(s for s in places.ranked[t] if places.free(s, taken))
        taken.append(spot)
        out.append((t, level, *spot))
    if slow:
        slow_lv = max(1, level - SLOW_LEVEL_BEHIND)
        for t, lv, x, z in list(out):
            main_sp = places.spans(t, lv, x, z)[0]
            best, best_v = None, -1.0
            for spot in places.ranked["laser"]:
                if not places.free(spot, taken):
                    continue
                sp = places.spans(slow, slow_lv, *spot)[0]
                if not sp:
                    continue
                road = dps.slowed_road(places.cfg, slow, list(sp), "grunt", slow_lv)
                v = sum(b - a for a, b in dps._overlap(road, list(main_sp)))
                if v > best_v:
                    best, best_v = spot, v
            if best:
                taken.append(best)
                out.append((slow, slow_lv, *best))
    return out


def stream(cfg: dict, road: float) -> dict:
    """The match's wave: each monster type in turn, the next starting once the last of the previous is off the road."""
    groups, start = [], 0.0
    for k, c in STREAM.items():
        groups.append({"monster": k, "count": c, "offsets": [start + i * INTERVAL for i in range(c)],
                       "mods": {"health": HP / cfg["monsters"][k]["health"], "speed": 1.0, "gold": 0}})
        start += c * INTERVAL + road / (cfg["monsters"][k]["speed"] * SLOWEST) + 2.0
    return {"level": 1, "spawnInterval": INTERVAL, "clearBonus": 0, "monsters": groups}


def alone(wave: dict, gi: int) -> dict:
    """Group gi as a wave of its own (what the formula sees: one plain stream)."""
    g = {k: v for k, v in wave["monsters"][gi].items() if k != "offsets"}
    return dict(wave, monsters=[g])


def play(towers: list, cfg: dict, game_map: dict, wave: dict) -> dict:
    """Simulate one match; returns {(tower type, monster kind): damage dealt}."""
    c = copy.deepcopy(cfg)
    c["levels"] = [copy.deepcopy(wave)] + c["levels"][1:]
    g = sim.Game(copy.deepcopy(game_map), c, player_name="factors")
    g.gold, g.lives = 10 ** 12, 10 ** 6
    for t, lv, x, z in towers:
        tw = g._build(t, x, z)
        for _ in range(lv - 1):
            g.upgrade(tw.id)
    got: dict = {}
    hurt = g.hurt

    def counted(m, amount, kind, dot=None):  # credit each hit to the tower type that made it (oil/marker bonus too)
        before = g.stats["damage"]
        hurt(m, amount, kind, dot)
        k = (sim.DAMAGE_SOURCE.get(dot or kind, kind), m.kind)
        got[k] = got.get(k, 0.0) + g.stats["damage"] - before
    g.hurt = counted
    g.countdown = 0.05
    while g.level == 1 and g.phase != "over":
        g.step(0.05)
    return got


def measure(args):
    slow, level = args
    from . import tune_levels as T
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    model.factors = {}
    towers = match_towers(places, slow, level)
    wave = stream(cfg, model.road_end)
    so = model.tower_slow(towers)
    real = play(towers, cfg, game_map, wave)
    out = {}
    for gi, grp in enumerate(wave["monsters"]):
        for t, lv, x, z in towers:
            if t not in T.DAMAGE:
                continue
            formula = model.group_damage([(t, lv, x, z)] + [w for w in towers if w[0] not in T.DAMAGE],
                                         alone(wave, gi), 0, HP, so)
            f = real.get((t, grp["monster"]), 0.0) / formula if formula > 0 else 1.0
            out[key(t, slow, grp["monster"], level)] = round(min(max(f, LIMITS[0]), LIMITS[1]), 3)
    return out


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
    cfg, game_map = sim.load_config(), sim.load_map()
    spot_ratings.ensure()
    jobs = [(s, lv) for s in SLOWS for lv in LEVELS]
    assert len(jobs) < 10  # owner: interactions from fewer than 10 matches
    t0 = time.time()
    with Pool(min(workers, len(jobs))) as pool:
        factors = {}
        for part in pool.map(measure, jobs):
            factors.update(part)
    FILE.write_text(json.dumps({"signature": spot_ratings.signature(cfg, game_map), "levels": list(LEVELS),
                                "matches": len(jobs), "factors": factors}, indent=0, sort_keys=True) + "\n")
    print(f"damage factors: {len(jobs)} matches, {time.time() - t0:.0f} s", flush=True)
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

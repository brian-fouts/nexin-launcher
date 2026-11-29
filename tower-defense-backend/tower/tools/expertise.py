"""Learn the coach's expertise (tower/coach.py) for the current tuning, offline: python -m tower.tools.expertise [workers]

1. potential: each tower type at its best rated spot, levels 1-10, vs 20 unkillable grunts / runners / brutes
   (brutes keep the armor of a real level-10 brute: armor is a share of max health)
2. ice_gain: how much longer monsters stay in each damage tower's range with a level-1 Ice placed next to it
3. curve: for levels 1-15, random builds at about the gold a player has there (placed on rated spots), simulated;
   strength (coach.strength) -> lives lost, as monotone bins per level. Also prints how well it predicts held-out builds.
Writes tower/data/expertise.json under the tuning signature (a test fails when it's stale).
"""
from __future__ import annotations

import copy
import json
import random
import sys
import time
from multiprocessing import Pool

from .. import coach, sim, tuning
from . import spot_ratings, strategies as st

MEASURE = st.DAMAGE + ("ice", "slime")
LEVELS = range(1, 11)
CURVE_LEVELS = range(1, 16)
PER_LEVEL = 100
FOCUSED_PER_LEVEL = 40
DT = 0.05


def _best_spot(data, ttype):
    table = spot_ratings.score_table_cached(data)
    t = ttype if ttype in data["ratings"] else "laser"
    return max(((v, x, z) for (tt, x, z), v in table.items() if tt == t))[1:]


def measure(args):
    cfg, game_map, ttype, level, kind, x, z, brute_hp = args
    cfg = copy.deepcopy(cfg)
    mods = {"health": 10 ** 9, "speed": 1.0, "gold": 0}
    if kind == "brute":
        hp = brute_hp * 100
        mods = {"health": hp / cfg["monsters"]["brute"]["health"], "speed": 1.0, "gold": 0, "armor": 0.01}
    cfg["levels"] = [{"level": 1, "spawnInterval": 0.5 if kind != "brute" else 1.5, "clearBonus": 0,
                      "monsters": [{"monster": kind, "count": coach.STREAM, "mods": mods}]}] + cfg["levels"][1:]
    g = sim.Game(copy.deepcopy(game_map), cfg, player_name="expertise")
    g.lives, g.gold = 10 ** 6, 10 ** 9
    t = g._build(ttype, x, z)
    for _ in range(level - 1):
        g.upgrade(t.id)
    g.countdown = DT
    while g.level == 1 and g.phase != "over":
        g.step(DT)
    return (ttype, level, kind, round(g.stats["damage"], 1))


def expected_gold(n: int, cfg: dict) -> float:
    return cfg["rules"]["startingGold"] + sum(
        sum(m["count"] * m["mods"].get("gold", 0) for m in cfg["levels"][k - 1]["monsters"])
        + cfg["levels"][k - 1].get("clearBonus", 0) for k in range(1, n))


TYPES = list(st.DAMAGE) + ["ice", "ice", "slime", "oil", "marker"]


def random_build(cfg, budget, rand):
    out, money = [], budget
    for _ in range(rand.choice([1, 2, 2, 3, 3, 4, 5])):
        t = rand.choice(TYPES)
        lv = 1
        while rand.random() < 0.6 and coach.cost(cfg, t, lv + 1) <= money:
            lv += 1
        if coach.cost(cfg, t, lv) > money:
            continue
        out.append((t, lv))
        money -= coach.cost(cfg, t, lv)
    return out


def play(args):
    cfg, game_map, n, build, seed = args
    g = sim.Game(copy.deepcopy(game_map), copy.deepcopy(cfg), player_name="expertise")
    g.level, g.gold, g.lives = n, 10 ** 9, 1000
    placed = []
    for t, lv in sorted(build, key=lambda b: b[0] in st.SLOWS or b[0] in ("marker", "beacon", "oil")):
        s = st.best_spot(g, t)
        if s is None:
            continue
        tw = g._build(t, s[1], s[2])
        for _ in range(lv - 1):
            g.upgrade(tw.id)
        placed.append((t, lv, tw.x, tw.z))
    g.rng.seed(seed)
    g.phase, g.countdown = "countdown", DT
    lives = g.lives
    while g.level == n and g.phase != "over":
        g.step(DT)
    return (n, placed, lives - g.lives)


def fit(points: list, bins: int = 8) -> list:
    """[(strength, lost)] -> [[upper edge, lives lost]] monotone (more strength never loses more)."""
    points = sorted(points)
    size = max(1, len(points) // bins)
    out = []
    for i in range(0, len(points), size):
        chunk = points[i:i + size]
        lost = sorted(p[1] for p in chunk)[len(chunk) // 2]
        out.append([chunk[-1][0], lost])
    out[-1][0] = 1e9
    for i in range(1, len(out)):
        out[i][1] = min(out[i][1], out[i - 1][1])
    merged = []
    for edge, v in out:
        if merged and merged[-1][1] == v:
            merged[-1][0] = edge
        else:
            merged.append([edge, v])
    return merged


def learn(workers: int = 8) -> dict:
    cfg, game_map = sim.load_config(), sim.load_map()
    data = spot_ratings.ensure(workers)
    brute_hp = next(m for m in cfg["levels"][9]["monsters"] if m["monster"] == "brute")["mods"]["health"] \
        * cfg["monsters"]["brute"]["health"]
    t0 = time.time()
    jobs = [(cfg, game_map, t, lv, k, *_best_spot(data, t), brute_hp) for t in MEASURE for lv in LEVELS for k in coach.KINDS]
    with Pool(workers) as pool:
        pot: dict = {}
        for t, lv, k, v in pool.map(measure, jobs, chunksize=4):
            pot.setdefault(t, {}).setdefault(str(lv), {})[k] = v
        print(f"potential: {len(jobs)} runs, {time.time() - t0:.0f} s", flush=True)
        exp = {"signature": tuning.signature(cfg, game_map), "potential": pot, "ice_gain": {}, "curve": {}}
        g = sim.Game(copy.deepcopy(game_map), copy.deepcopy(cfg), player_name="expertise")
        g.gold = 10 ** 9
        for t in st.DAMAGE:
            h = copy.deepcopy(g)
            _, x, z = st.best_spot(h, t)
            h._build(t, x, z)
            ice = st.best_spot(h, "ice")
            wave = cfg["levels"][2]
            base = coach.strength(exp, cfg, game_map, [(t, 1, x, z)], wave, spots=False)["min"]
            with_ice = coach.strength(exp, cfg, game_map, [(t, 1, x, z), ("ice", 1, ice[1], ice[2])], wave,
                                      spots=False)["min"]
            exp["ice_gain"][t] = round(with_ice / base, 3) if base else 1.0
        rand = random.Random(11)
        jobs = []
        for n in CURVE_LEVELS:
            gold = expected_gold(n, cfg)
            for i in range(PER_LEVEL):
                b = random_build(cfg, gold * rand.uniform(0.5, 1.3), rand)
                if b:
                    jobs.append((cfg, game_map, n, b, i))
            # focused builds too (one main tower, maybe Ice): random builds rarely win hard or boss levels, and the
            # curve must see what winning looks like to say how much is enough
            for i in range(FOCUSED_PER_LEVEL):
                budget = gold * rand.uniform(0.6, 1.6)
                t = rand.choice(st.DAMAGE)
                ice = rand.random() < 0.5
                money = budget - (coach.cost(cfg, "ice", 1) if ice else 0)
                lv = 0
                while lv < 12 and coach.cost(cfg, t, lv + 1) <= money:
                    lv += 1
                if lv:
                    jobs.append((cfg, game_map, n, [(t, lv)] + ([("ice", 1)] if ice else []), 1000 + i))
        t0 = time.time()
        res = pool.map(play, jobs, chunksize=2)
        print(f"curve: {len(jobs)} simulated builds, {time.time() - t0:.0f} s", flush=True)
    by_level: dict = {}
    for n, placed, lost in res:
        s = coach.strength(exp, cfg, game_map, placed, cfg["levels"][n - 1])["min"]
        by_level.setdefault(n, []).append((s, lost))
    report = {}
    for n, pts in by_level.items():
        train, test = pts[::2] + pts[1::4], pts[3::4]
        exp["curve"][str(n)] = fit(train)
        err = [abs(coach.predicted_lost(exp, n, s, 1000) - lost) for s, lost in test]
        agree = sum((coach.predicted_lost(exp, n, s, 1000) == 0) == (lost == 0) for s, lost in test)
        report[n] = (round(sum(err) / len(err), 1), f"{agree}/{len(test)}")
        exp["curve"][str(n)] = fit(pts)  # final fit on everything
    print("held-out per level: (mean error in lives, survived-or-not right)", report)
    exp["validation"] = {str(k): v for k, v in report.items()}
    coach.FILE.write_text(json.dumps(exp, separators=(",", ":")) + "\n")
    return exp


if __name__ == "__main__":
    learn(int(sys.argv[1]) if len(sys.argv) > 1 else 8)

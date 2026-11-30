"""Learn the coach's expertise (tower/coach.py) for the current tuning, offline: python -m tower.tools.expertise [workers]

Damage comes from the rules (tower/dps.py); this only learns
curve: for every level 1-59, random builds at about the gold a player has there (placed on rated spots), simulated;
   strength (coach.strength) -> lives lost, as monotone bins per level. Also prints how well it predicts held-out builds.
   Half the random builds spend their whole budget (late budgets are millions: a few cheap towers says nothing), and
   long waves are cut to CUT_MONSTERS (same mix and spacing; lives lost scaled back up), as the level tuner verifies.
Writes tower/data/expertise.json under the tuning signature (a test fails when it's stale).
"""
from __future__ import annotations

import copy
import json
import random
import sys
import tempfile
import time
from multiprocessing import Pool
from pathlib import Path

from .. import coach, sim, tuning
from . import spot_ratings, strategies as st

CURVE_LEVELS = range(1, 60)
PER_LEVEL = 100
FOCUSED_PER_LEVEL = 40
CUT_MONSTERS = 240
STOP_LOST = 40  # a game has 20 lives: losing more than this changes no advice, so stop simulating
DT = 0.05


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


def spent_build(cfg, budget, rand):
    """1-4 random towers with random shares of the budget, upgraded until the budget is spent."""
    types = rand.sample(TYPES, rand.choice([1, 2, 2, 3, 4]))
    weights = {t: rand.uniform(0.2, 1.0) for t in types}
    levels, money = {}, budget
    while True:
        t = min(weights, key=lambda k: coach.cost(cfg, k, levels.get(k, 0)) / weights[k] if levels.get(k) else 0.0)
        lv = levels.get(t, 0)
        c = coach.cost(cfg, t, lv + 1) - (coach.cost(cfg, t, lv) if lv else 0)
        if c > money or lv >= coach.MAX_LEVEL:
            return list(levels.items())
        levels[t] = lv + 1
        money -= c


def cut_wave(cfg: dict, n: int) -> float:
    """Cut level n's wave in cfg (in place) to at most CUT_MONSTERS monsters. Returns the share kept."""
    wave = cfg["levels"][n - 1]
    total = sum(m["count"] for m in wave["monsters"])
    cut = min(1.0, CUT_MONSTERS / total)
    kept = 0
    for m in wave["monsters"]:
        m["count"] = max(1, round(m["count"] * cut))
        kept += m["count"]
    return kept / total


def play(args):
    cfg, game_map, n, build, seed = args
    cfg = copy.deepcopy(cfg)
    cut = cut_wave(cfg, n)
    g = sim.Game(copy.deepcopy(game_map), cfg, player_name="expertise")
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
    while g.level == n and g.phase != "over" and (lives - g.lives) / cut < STOP_LOST:
        g.step(DT)
    return (n, placed, round((lives - g.lives) / cut))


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
    spot_ratings.ensure(workers)  # play() places builds on rated spots
    exp = {"signature": tuning.signature(cfg, game_map), "model": "dps", "curve": {}}
    with Pool(workers) as pool:
        rand = random.Random(11)
        jobs = []
        for n in CURVE_LEVELS:
            gold = expected_gold(n, cfg)
            for i in range(PER_LEVEL):
                make = spent_build if i % 2 else random_build
                b = make(cfg, gold * rand.uniform(0.3 if i % 2 else 0.5, 1.3), rand)
                if b:
                    jobs.append((cfg, game_map, n, b, i))
            # focused builds too (one main tower, maybe Ice): random builds rarely win hard or boss levels, and the
            # curve must see what winning looks like to say how much is enough
            for i in range(FOCUSED_PER_LEVEL):
                budget = gold * rand.uniform(0.6, 1.6)
                t = rand.choice(st.DAMAGE)
                ice = rand.random() < 0.5
                lv = coach.affordable(cfg, t, budget - (coach.cost(cfg, "ice", 1) if ice else 0))
                if lv:
                    jobs.append((cfg, game_map, n, [(t, lv)] + ([("ice", 1)] if ice else []), 1000 + i))
        t0 = time.time()
        raw = Path(tempfile.gettempdir()) / f"expertise-{exp['signature']}-{len(jobs)}.json"
        if raw.exists():  # a finished simulation run for this tuning: refit without rerunning (~20 min)
            res = [(n, [tuple(p) for p in placed], lost) for n, placed, lost in json.loads(raw.read_text())]
        else:
            res = pool.map(play, jobs, chunksize=2)
            raw.write_text(json.dumps(res))
        print(f"curve: {len(jobs)} simulated builds, {time.time() - t0:.0f} s (raw results: {raw})", flush=True)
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
        report[n] = (round(sum(err) / max(1, len(err)), 1), f"{agree}/{len(test)}")
        exp["curve"][str(n)] = fit(pts)  # final fit on everything
    print("held-out per level: (mean error in lives, survived-or-not right)", report)
    exp["validation"] = {str(k): v for k, v in report.items()}
    coach.FILE.write_text(json.dumps(exp, separators=(",", ":")) + "\n")
    return exp


if __name__ == "__main__":
    learn(int(sys.argv[1]) if len(sys.argv) > 1 else 8)

"""Why did a recorded game fail? (owner, 2026-11-29) For each wave that cost lives, from the play analytics:

1. facts, no simulation: leaks per monster, damage share, unspent gold, each tower's spot vs the best rated spot
2. replay: the player's own wave (their towers, spots and mid-wave purchases) to check the simulator agrees
3. what if, same gold: their towers on rated spots; then a few focused ways to spend it (all gold into one main
   tower, with or without Ice; their main tower pumped). Placement comes from tower/tools/spot_ratings.py, so no
   nonsense positions get simulated: ~15 runs per wave.

python -m tower.tools.diagnose plays.jsonl [session-prefix] [workers]   (export: manage.py export_plays)
"""
from __future__ import annotations

import copy
import json
import sys
import time
from multiprocessing import Pool

from .. import sim
from . import spot_ratings, strategies as st

DT = 0.05
_COST: dict = {}


def cost(cfg: dict, ttype: str, level: int) -> int:
    key = (ttype, level)
    if key not in _COST:
        base = cfg["towers"][ttype]["cost"]
        g = sim.Game(sim.load_map(), copy.deepcopy(cfg), player_name="cost")
        t = sim.Tower(0, ttype, 0, 0, spent=base)
        total = base
        for _ in range(level - 1):
            total += g.upgrade_cost(t) if hasattr(g, "upgrade_cost") else 0
            t.level += 1
            t.spent = total
        _COST[key] = total
    return _COST[key]


def _game(level: int, cfg: dict) -> sim.Game:
    g = sim.Game(sim.load_map(), copy.deepcopy(cfg), player_name="diagnose")
    g.level, g.gold, g.lives = level, 10 ** 9, 1000
    return g


def _finish(g: sim.Game, actions=(), seed=1) -> dict:
    """Run the wave; actions = [(seconds after the start, fn(game))]. Returns lives lost and what leaked."""
    g.rng.seed(seed)
    g.phase, g.countdown = "countdown", DT
    lives, level, t0, pending = g.lives, g.level, None, sorted(actions, key=lambda a: a[0])
    while g.level == level and g.phase != "over":
        g.step(DT)
        if g.phase == "wave" and t0 is None:
            t0 = g.t
        while pending and t0 is not None and g.t - t0 >= pending[0][0]:
            try:
                pending.pop(0)[1](g)
            except sim.CommandError:
                pass
    return {"lost": lives - g.lives, "leaks": g.stats["waves"].get(str(level), {})}


def build(g: sim.Game, plan: list) -> None:
    """plan = [(type, level, x, z)]; x None = the rated best spot. Damage towers first so slows know their partners."""
    for ttype, lv, x, z in sorted(plan, key=lambda p: p[0] in st.SLOWS or p[0] in ("marker", "beacon")):
        if x is None:
            s = st.best_spot(g, ttype)
            if s is None:
                continue
            x, z = s[1], s[2]
        t = g._build(ttype, x, z)
        for _ in range(lv - 1):
            g.upgrade(t.id)


def run_plan(args) -> dict:
    cfg, level, plan, label = args
    g = _game(level, cfg)
    build(g, plan)
    return {"label": label, **_finish(g)}


def replay(args) -> dict:
    """The player's wave as they played it: towers at the start, then their purchases during the wave."""
    cfg, level, towers, mid = args
    g = _game(level, cfg)
    build(g, [(r[0], r[1], r[2], r[3]) for r in towers])
    by_pos = {(t.x, t.z): t.id for t in g.towers.values()}

    def act(e):
        def fn(game):
            if e["do"] == "build":
                t = game._build(e["tower"], e["x"], e["z"])
                by_pos[(t.x, t.z)] = t.id
            elif e["do"] == "upgrade" and e.get("pos") in by_pos:
                game.upgrade(by_pos[e["pos"]])
            elif e["do"] == "sell" and e.get("pos") in by_pos:
                game.sell(by_pos[e["pos"]])
        return fn
    return {"label": "yours, replayed", **_finish(g, [(e["dt"], act(e)) for e in mid])}


def spot_rank(cfg, game_map, ttype, x, z) -> str:
    data = spot_ratings.load(cfg, game_map)
    if not data or ttype not in data["ratings"]:
        return ""
    table = spot_ratings.score_table_cached(data)
    scores = sorted((v for (t, _, _), v in table.items() if t == ttype), reverse=True)
    near = min(((abs(sx - x) + abs(sz - z), (sx, sz)) for (t, sx, sz) in table if t == ttype))[1]
    mine = table[(ttype, *near)]
    rank = sum(1 for v in scores if v > mine) + 1
    return f"spot rated {mine:.2f} of best 1.00 (#{rank}/{len(scores)})"


def options(cfg: dict, budget: int, main: str | None) -> list:
    """A few focused ways to spend `budget` before the wave (placement: rated spots)."""
    out = []
    def most(ttype, money):
        lv = 0
        while cost(cfg, ttype, lv + 1) <= money and lv < 40:  # coach.MAX_LEVEL; 12 favored cheap towers
            lv += 1
        return lv
    for ttype in st.DAMAGE:
        for ice in (0, 1):
            money = budget - (cost(cfg, "ice", 1) if ice else 0)
            lv = most(ttype, money)
            if lv:
                plan = [(ttype, lv, None, None)] + ([("ice", 1, None, None)] if ice else [])
                out.append((plan, f"{ttype}@{lv}" + (" + ice@1" if ice else "")))
    return out


def diagnose(play: dict, cfg: dict, workers: int = 8, pool=None) -> str:
    game_map = sim.load_map()
    log = play["log"]
    ids: dict = {}  # tower id in the player's game -> its position
    lines = [f"Game {play['session'][:8]}: {play['outcome']} at level {play['level']} ({play['seconds']:.0f}s)"]
    jobs, meta = [], []
    waves = [e for e in log if e["do"] == "wave"]
    for e in log:
        if e["do"] == "build":
            ids[e["id"]] = (e["x"], e["z"])
    for w in waves:
        n = w["level"]
        end = next((e for e in log if e["do"] in ("cleared", "over") and e["level"] == n), None)
        if end is None:
            continue
        lost = w["lives"] - end["lives"]
        if lost <= 0:
            continue
        mid = []
        for e in log:
            if e.get("level") == n and e.get("phase") == "wave" and e["do"] in ("build", "upgrade", "sell"):
                mid.append({**e, "dt": e["t"] - w["t"], "pos": ids.get(e.get("id"))})
        spent_mid = sum(cost(cfg, e["tower"], 1) for e in mid if e["do"] == "build")
        towers = w["towers"]
        spent = sum(r[4] for r in towers)
        budget = spent + w["gold"]
        dmg = end.get("damage", {})
        total = sum(dmg.values()) or 1
        main = st_main(towers)
        lines.append(f"\n  Level {n}: lost {lost} of {w['lives']} lives; leaked {end.get('leaks') or {}}")
        lines.append(f"    towers: {', '.join(f'{r[0]}@{r[1]}' for r in towers) or 'none'}; {spent} gold in towers, "
                     f"{w['gold']} unspent at the start" + (f"; bought during the wave: "
                     f"{', '.join(e['do'] + ' ' + e['tower'] for e in mid)}" if mid else ""))
        lines.append("    damage: " + ", ".join(f"{k} {round(100 * v / total)}%" for k, v in
                                                sorted(dmg.items(), key=lambda kv: -kv[1])))
        for r in towers:
            rank = spot_rank(cfg, game_map, r[0], r[2], r[3])
            if rank:
                lines.append(f"    {r[0]}@{r[1]} at ({r[2]:.0f}, {r[3]:.0f}): {rank}")
        k0 = len(jobs)
        jobs.append(("replay", (cfg, n, towers, mid)))
        jobs.append(("plan", (cfg, n, [(r[0], r[1], None, None) for r in towers], "yours on rated spots")))
        for plan, label in options(cfg, budget, main):
            jobs.append(("plan", (cfg, n, plan, label + f" ({budget} gold, before the wave)")))
        meta.append((len(lines), k0, len(jobs), lost))
    fns = {"replay": replay, "plan": run_plan}
    results = (pool.map if pool else map)(_dispatch, [(fns[k], a) for k, a in jobs])
    results = list(results)
    out = list(lines)
    for at, k0, k1, lost in reversed(meta):
        res = results[k0:k1]
        rep, placed, alts = res[0], res[1], sorted(res[2:], key=lambda r: r["lost"])
        add = [f"    replay: yours loses {rep['lost']} (real game: {lost}); on rated spots: {placed['lost']}",
               "    same gold, focused: " + "; ".join(f"{r['label'].split(' (')[0]} loses {r['lost']}" for r in alts[:4]),
               f"    ways that lose nothing: {sum(1 for r in alts if r['lost'] == 0)} of {len(alts)}"]
        out[at:at] = add
    return "\n".join(out)


def _dispatch(a):
    fn, args = a
    return fn(args)


def st_main(towers: list) -> str | None:
    from ..playstats import main_tower
    return main_tower(towers)


if __name__ == "__main__":
    path = sys.argv[1]
    pick = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].isdigit() else ""
    workers = int(sys.argv[-1]) if sys.argv[-1].isdigit() else 8
    from .. import tuning
    plays = [json.loads(l) for l in open(path) if l.strip() and '"session"' in l]
    t0 = time.time()
    with Pool(workers) as pool:
        for p in plays:
            if p["session"].startswith(pick):
                rec = tuning.load(p["config"])  # judge each game on the exact config it was played with
                if rec is None:
                    print(f"Game {p['session'][:8]}: no record of tuning {p['config']}, skipped")
                    continue
                print(diagnose(p, rec["config"], workers, pool), flush=True)
    print(f"\n({time.time() - t0:.0f} s)")

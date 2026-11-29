"""Measure the difficulty curve by trying what players could actually have done (owner, 2026-11-29).

Run from tower-defense-backend/:  python -m tower.tools.strategies [coarse|fine] [levels=25] [workers=8]

Passes (owner: big moves first, then small ones, so a change doesn't mean a full re-run):
  coarse  one dice seed and a rough search over a wide range: cheap, sets the whole curve
  fine    starts from the strengths in curve.json and only searches FINE_WINDOW around each, with both seeds
          (the default once curve.json comes from this tool). Run it after tuning a tower or a wave.

Level by level, starting from the strategies that won the level before (level 1: only the 100 starting gold):
  1. Each surviving player state may spend its gold between waves on a *bundle*: nothing, or up to MAX_ITEMS new
     towers and/or upgrades it can afford right now (no selling). Level 1 can only buy a machine gun; level 2 can buy
     nothing, one or two machine guns, a laser, or upgrade the gun, and so on.
  2. For every resulting build the most health it survives without losing a life is found (bosses: the boss's size).
  3. The level's health is set so that about WIN_RATE of all the builds tried win it (owner: 5-10%, so what you
     buy and when matters, but there's more than one way), at least MIN_WINNERS. Builds that win go on to the next
     level (at most BEAM of them, kept varied by *main tower*: the damage tower holding most of the gold), with the
     gold they really earned in that wave. The first WIDE_UNTIL levels try more bundles and keep more builds; later
     levels follow the strategy lines that worked (the combinations explode).
  Support towers are only tried where they work with something (owner): oil only with a flamethrower to light it,
  beacon and marker only next to damage towers, and all of them placed where they overlap the damage towers' road.
  The report lists which main towers can still win each level: a damage tower that can't is a tower to buff
  (owner: no tower should be impossible to win with).
Writes curve.json + the levels (make_levels.py) and docs/tower-defense-strategies.md (what won each level).
"""
from __future__ import annotations

import copy
import json
import math
import random
import sys
from dataclasses import dataclass, field
from multiprocessing import Pool
from pathlib import Path

from .. import sim
from ..geometry import dist
from . import make_levels as ml

MAX_ITEMS = 3  # purchases per break between waves
MAX_BUNDLES = 14  # bundles tried per state (nothing, every single purchase, then a sample of the rest)
BEAM = 12  # winning states carried to the next level
WIDE_UNTIL = 15  # levels 1..15 search wider:
WIDE_BUNDLES = 24
WIDE_BEAM = 18
WIN_RATE = 0.075  # share of the builds tried that should win a level
MIN_WINNERS = 3
DAMAGE = ("machine_gun", "laser", "flamethrower", "cannon", "rocket", "plague", "tesla")
MARGIN = 1.0  # no extra slack: the win rate already counts the weaker ways to play (slack pushed it to ~15%)
BOSS_MARGIN = 1.0
MIN_LATE_GROWTH = 1.15  # past the measured waves difficulty must outgrow income so the game ends eventually
SEEDS = (1, 2)  # dodges are random: a build must hold with each of these dice
PASSES = {  # seeds, search steps
    "coarse": {"seeds": (1,), "steps": 5},
    "fine": {"seeds": SEEDS, "steps": 4},
}
FINE_WINDOW = 1.35  # a fine pass searches prior / 1.35 .. prior * 1.35
NEEDS = {  # support towers are only worth buying next to these (owner: an oil tower with no fire to light it is waste)
    "oil": {"flamethrower"},
    "beacon": set(DAMAGE),
    "marker": set(DAMAGE),
}
DT = 0.05
REPORT = Path(__file__).resolve().parents[3] / "docs" / "tower-defense-strategies.md"


@dataclass
class State:
    game: sim.Game
    history: list = field(default_factory=list)  # per level: the purchases made before it


# ------------------------------------------------------------------------------------------------- purchases
_SPOTS: list | None = None
_ROAD: list | None = None
ROAD_STEP = 0.5  # road samples this far apart (arc length), so every stretch of road counts by its length
PLAN_LEVELS = (1, 5)  # a spot is judged at the range a tower has now and once upgraded (range grows per level)
SLOWS = {"ice": "chillFactor", "slime": "slowFactor", "oil": "oilSlow"}


def road(g: sim.Game) -> list:
    """Points every ROAD_STEP along the road (map only: computed once)."""
    global _ROAD
    if _ROAD is None:
        pts, out = g.map["path"]["points"], []
        for a, b in zip(pts, pts[1:]):
            n = max(1, round(dist(a, b) / ROAD_STEP))
            out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
        _ROAD = out
    return _ROAD


def spots(g: sim.Game) -> list:
    """Buildable grid points with their distance to every road sample (map only: computed once)."""
    global _SPOTS
    if _SPOTS is None:
        probe = sim.Game(g.map, g.cfg, player_name="probe")
        rd = road(g)
        _SPOTS = [(x, z, [dist(p, (x, z)) for p in rd])
                  for x in range(-150, 151, 4) for z in range(-150, 151, 4)
                  if probe.placement_error("machine_gun", x, z, reach=False) is None]
    return _SPOTS


_COVER: dict = {}


def covered(g: sim.Game, x: float, z: float, r: float) -> frozenset:
    """Indices of the road samples within r of (x, z)."""
    key = (x, z, round(r, 2))
    if key not in _COVER:
        _COVER[key] = frozenset(i for i, p in enumerate(road(g)) if dist(p, (x, z)) < r)
    return _COVER[key]


def planned_ranges(g: sim.Game, ttype: str, level: int = 1) -> list[float]:
    base, per = g.tower_cfg(ttype)["range"], g.cfg["upgrade"]["rangePerLevel"]
    return [base * (1 + per * (max(level, lv) - 1)) for lv in PLAN_LEVELS]


LINGER = {"ice": "chillSeconds", "slime": "slowSeconds"}


def slow_map(g: sim.Game, skip: int | None = None) -> dict:
    """Road sample -> speed factor there from the slowing towers already built (the strongest slow counts). A chill
    or slime keeps working after the monster leaves the tower's range, so the road just past it counts too."""
    out: dict = {}
    n = len(road(g))
    speed = g.cfg["monsters"]["grunt"]["speed"]
    for t in g.towers.values():
        if t.type in SLOWS and t.id != skip:
            c = g.tower_cfg(t.type)
            f = c[SLOWS[t.type]]
            extra = int(c.get(LINGER.get(t.type, ""), 0) * speed * f / ROAD_STEP)
            for i in covered(g, t.x, t.z, g._stat(t, "range")):
                for j in range(i, min(n, i + extra + 1)):
                    out[j] = min(out.get(j, 1.0), f)
    return out


def slow_gain(g: sim.Game, x: float, z: float, ttype: str, slow: dict) -> float:
    """How much longer monsters stay in this spot's range because of the slows there (1 = no slow)."""
    cov = covered(g, x, z, g.tower_cfg(ttype)["range"])
    return sum(1 / slow.get(i, 1.0) for i in cov) / len(cov) if cov else 1.0


def overlap(g: sim.Game, x: float, z: float, ttype: str) -> float:
    """Share of this spot's road that other damage towers also reach (focus fire; where a slow will pay off most)."""
    cov = covered(g, x, z, g.tower_cfg(ttype)["range"])
    if not cov:
        return 0.0
    other = set()
    for t in g.towers.values():
        if t.type in DAMAGE:
            other |= covered(g, t.x, t.z, g._stat(t, "range"))
    return len(cov & other) / len(cov)


STACK = 0.3  # owner: overlap is the point. Road already covered by other towers is worth more: a slow there lengthens
#             every tower's time in range, and focused fire kills before the crowd moves on.


def stack_map(g: sim.Game) -> dict:
    """Road sample -> how many towers (damage or slowing) already reach it."""
    out: dict = {}
    for t in g.towers.values():
        if t.type in DAMAGE or t.type in SLOWS:
            for i in covered(g, t.x, t.z, g._stat(t, "range")):
                out[i] = out.get(i, 0) + 1
    return out


def exposure(g: sim.Game, x: float, z: float, ttype: str, slow: dict | None = None, level: int = 1,
             stack: dict | None = None, k: float = 0.0) -> float:
    """Seconds a monster at speed 1 spends in this tower's range (a slow there makes it spend longer), averaged over
    the ranges in PLAN_LEVELS; with k > 0, road other towers also cover counts (1 + k x towers there) times."""
    slow = slow_map(g) if slow is None else slow
    stack = stack or {}
    rs = planned_ranges(g, ttype, level)
    return sum(sum((1 + k * stack.get(i, 0)) / slow.get(i, 1.0) for i in covered(g, x, z, r))
               for r in rs) * ROAD_STEP / len(rs)


def best_spot(g: sim.Game, ttype: str):
    """Where a sensible player builds (no simulation, road geometry only):
    damage towers: the free spot where a monster spends the most time in range, slows already on that road included;
    ice/slime/oil/marker: where they add the most damage-tower time (time in range x gold of the damage towers
    covering that road: oil only counts flamethrowers); beacon: next to the most gold in damage towers.
    None when a support tower would help nothing there."""
    partners = NEEDS.get(ttype, set(DAMAGE))
    slow, stack = slow_map(g), stack_map(g)
    table = None
    if ttype in DAMAGE:
        from . import spot_ratings
        data = spot_ratings.load(g.cfg, g.map)
        table = spot_ratings.score_table_cached(data) if data else None
    best = None
    weight: dict = {}
    if ttype not in DAMAGE and ttype != "beacon":
        for t in g.towers.values():
            if t.type in partners:
                for i in covered(g, t.x, t.z, planned_ranges(g, t.type, t.level)[0]):
                    weight[i] = weight.get(i, 0) + t.spent
    for x, z, _ in spots(g):
        if g.placement_error(ttype, x, z, reach=False) is not None:
            continue
        if ttype in DAMAGE:
            if table is not None:  # measured per spot and weapon (tower/tools/spot_ratings.py), plus slows + overlap
                score = table.get((ttype, x, z), 0.0) * slow_gain(g, x, z, ttype, slow) \
                    * (1 + STACK * overlap(g, x, z, ttype))
            else:  # no table for this config (tests with edited configs): road geometry only
                score = exposure(g, x, z, ttype, slow, stack=stack, k=STACK)
        elif ttype == "beacon":
            score = sum(t.spent for t in g.towers.values()
                        if t.type in partners and dist((t.x, t.z), (x, z)) <= g.tower_cfg(ttype)["range"])
        else:
            f = g.tower_cfg(ttype).get(SLOWS.get(ttype, ""), 1.0)
            score = 0.0
            for r in planned_ranges(g, ttype):
                for i in covered(g, x, z, r):
                    w = weight.get(i, 0)
                    if ttype in SLOWS:  # extra seconds the damage towers get on this road sample
                        score += w * max(0.0, 1 / min(f, slow.get(i, 1.0)) - 1 / slow.get(i, 1.0))
                        if ttype == "oil":
                            score += w  # oil's real value is the fire bonus on the flamethrower's road
                    else:
                        score += w
                    if ttype not in NEEDS:
                        score += 0.25 * (1 / f - 1)  # a slow still helps a little on its own
        if best is None or score > best[0]:
            best = (score, x, z)
    if best and ttype in NEEDS and best[0] <= 0:
        return None
    return best


def bundles(g: sim.Game, rand: random.Random | None = None, cap: int | None = None) -> list[tuple]:
    """What the player can buy right now: tuples of ("build", type) / ("up", tower id), cheapest first.
    Always includes buying nothing and every single affordable purchase."""
    types = sorted(g.cfg["towers"], key=lambda t: g.tower_cfg(t)["cost"])
    ids = sorted(g.towers)
    owned = {t.type for t in g.towers.values()}
    out: list[tuple] = []

    def walk(start: int, gold: int, levels: dict, items: tuple):
        out.append(items)
        if len(items) == MAX_ITEMS:
            return
        options = [("build", t) for t in types] + [("up", i) for i in ids]
        for k in range(start, len(options)):
            kind, what = options[k]
            if kind == "build":
                if what in NEEDS and not NEEDS[what] & (owned | {w for c, w in items if c == "build"}):
                    continue  # nothing for it to work with (bundles list cheaper towers first)
                cost = g.tower_cfg(what)["cost"]
                lv = levels
            else:
                t = g.towers[what]
                probe = copy.copy(t)
                probe.level = levels.get(what, t.level)
                cost = g.upgrade_cost(probe)
                if cost is None:
                    continue
                lv = {**levels, what: probe.level + 1}
            if cost <= gold:
                walk(k, gold - cost, lv, items + (options[k],))

    walk(0, g.gold, {}, ())
    cap = cap or MAX_BUNDLES
    if len(out) <= cap:
        return out
    keep = [b for b in out if len(b) <= 1]
    rest = [b for b in out if len(b) > 1]
    (rand or random.Random(0)).shuffle(rest)
    return keep + rest[: max(0, cap - len(keep))]


def apply(g: sim.Game, bundle: tuple) -> bool:
    """Buy a bundle (without walking: the countdown is long enough). False if a tower had no room."""
    for kind, what in bundle:
        if kind == "build":
            s = best_spot(g, what)
            if not s:
                return False
            g._build(what, s[1], s[2])
        else:
            g.upgrade(what)
    return True


def describe(g: sim.Game, bundle: tuple) -> str:
    if not bundle:
        return "nothing"
    parts = []
    for kind, what in bundle:
        parts.append(f"+{what}" if kind == "build" else f"up {g.towers[what].type}")
    return ", ".join(parts)


def build_key(g: sim.Game) -> tuple:
    return tuple(sorted((t.type, t.level) for t in g.towers.values()))


SUPPORT = {"ice", "slime", "oil", "marker", "beacon"}  # slow, mark or boost: they don't make a strategy on their own


def core(g: sim.Game) -> str:
    """The build's main tower: the damage-dealing type with the most gold in it (cheapest first on a tie)."""
    spent: dict = {}
    for t in g.towers.values():
        if t.type not in SUPPORT:
            spent[t.type] = spent.get(t.type, 0) + t.spent
    if not spent:
        return "none"
    return max(sorted(spent, key=lambda k: g.tower_cfg(k)["cost"]), key=lambda k: spent[k])


def build_text(g: sim.Game) -> str:
    return " ".join(f"{t}{'' if lv == 1 else f'@{lv}'}" for t, lv in build_key(g)) or "(no towers)"


# --------------------------------------------------------------------------------------------- measuring
def play_wave(g: sim.Game) -> int:
    """Run the current level to its end; returns lives lost."""
    lives, n = g.lives, g.level
    g.countdown = min(g.countdown, DT)
    while g.level == n and g.phase != "over":
        g.step(DT)
    return lives - g.lives


def trial(g: sim.Game, n: int, curve: dict, x: float, seeds=SEEDS) -> int:
    """Lives lost on level n with grunt health x (normal levels) or boss factor x (boss levels), worst over seeds."""
    worst = 0
    for seed in seeds:
        h = copy.deepcopy(g)
        h.rng.seed(seed)
        if n in ml.BOSSES:
            h.cfg["levels"][n - 1] = ml.level(n, curve, health=curve["health"][n - 1], boss=x)
        else:
            h.cfg["levels"][n - 1] = ml.level(n, curve, health=x)
        worst = max(worst, play_wave(h))
        if worst:
            break
    return worst


def most_survived(args) -> float:
    """The largest x in [lo, hi] (log scale) this build survives without losing a life; lo if not even that."""
    g, n, curve, lo, hi, steps, seeds = args
    if trial(g, n, curve, lo, seeds) > 0:
        return lo
    if trial(g, n, curve, hi, seeds) == 0:
        return hi
    for _ in range(steps):
        mid = math.sqrt(lo * hi)
        if trial(g, n, curve, mid, seeds) == 0:
            lo = mid
        else:
            hi = mid
    return lo


def threshold(scores: list[float], lo: float, win_rate: float = WIN_RATE, min_winners: int = MIN_WINNERS,
              margin: float = MARGIN) -> float:
    """The level's strength: the best `win_rate` share of all builds tried (at least `min_winners`) win it, eased by
    `margin`. Builds that never survive (below `lo`) still count as tries: they're ways a player could spend gold."""
    ranked = sorted(scores, reverse=True)
    k = min(len(ranked), max(min_winners, round(win_rate * len(ranked))))
    return max(ranked[k - 1], lo) * margin if ranked else lo


def keep_varied(cands: list, beam: int = BEAM) -> list:
    """Up to `beam` of (score, main tower, ...) candidates, best first, but one per main tower before seconds of
    any (then one per tower mix within it), so other strategies survive next to the strongest."""
    by_mix: dict = {}
    for c in sorted(cands, key=lambda c: -c[0]):
        by_mix.setdefault(c[1], []).append(c)
    out = []
    while len(out) < beam and any(by_mix.values()):
        for k in list(by_mix):
            if by_mix[k] and len(out) < beam:
                out.append(by_mix[k].pop(0))
    return sorted(out, key=lambda c: -c[0])


# ------------------------------------------------------------------------------------------------- search
def prior(curve: dict, n: int) -> float | None:
    """The strength an earlier pass measured for level n (fine passes search around it)."""
    if not curve.get("pass"):
        return None  # not from this tool
    if n in ml.BOSSES:
        return curve.get("bossAt", {}).get(str(n))
    h = curve.get("health", [])
    return h[n - 1] if n <= len(h) else None


def calibrate(upto: int, workers: int = 8, log=print, mode: str | None = None) -> tuple[dict, list]:
    curve = json.loads(ml.CURVE.read_text()) if ml.CURVE.exists() else {}
    old = copy.deepcopy(curve)
    mode = mode or ("fine" if curve.get("pass") else "coarse")
    seeds, steps = PASSES[mode]["seeds"], PASSES[mode]["steps"]
    curve["pass"] = mode
    curve.setdefault("boss", {"runner": 3.0, "brute": 40.0})
    curve["mixHealth"] = {k: round(v * 0.5, 4) for k, v in curve["boss"].items()}
    curve["bossAt"], curve["health"], curve["growth"] = {}, [], 1.3
    cfg = sim.load_config()
    cfg["levels"] = ml.levels({**curve, "health": [1.0]})
    start = sim.Game(sim.load_map(), cfg, player_name="search")
    states = [State(start)]
    rand = random.Random(7)
    report = []
    pool = Pool(workers) if workers > 1 else None
    run = pool.map if pool else lambda f, xs: list(map(f, xs))
    try:
        for n in range(1, upto + 1):
            boss = n in ml.BOSSES
            prev = curve["health"][-1] if curve["health"] else 1.0
            normal = [x for i, x in enumerate(curve["health"], 1) if i not in ml.BOSSES]
            if len(normal) >= 5:
                curve["growth"] = round(max(MIN_LATE_GROWTH, (normal[-1] / normal[-5]) ** (1 / 4)), 4)
            if boss:
                curve["health"].append(round(prev * curve["growth"], 4))
            cands, seen = [], set()
            wide = n <= WIDE_UNTIL
            for st in states:
                for b in bundles(st.game, rand, WIDE_BUNDLES if wide else MAX_BUNDLES):
                    g = copy.deepcopy(st.game)
                    label = describe(g, b)
                    if not apply(g, b):
                        continue
                    key = (build_key(g), g.gold // 50)
                    if key in seen:
                        continue
                    seen.add(key)
                    cands.append((g, st.history + [label]))
            p = prior(old, n) if mode == "fine" else None
            if p:
                lo, hi = p / FINE_WINDOW, p * FINE_WINDOW
            else:
                lo, hi = ((0.05, 400) if boss else (max(0.3, prev * 0.5), max(4.0, prev * 16)))
            scores = run(most_survived, [(g, n, curve, lo, hi, steps if p or mode == "coarse" else 8, seeds) for g, _ in cands])
            x = 1.0 if n == 1 else threshold(scores, lo, margin=BOSS_MARGIN if boss else MARGIN)  # level 1: learn
            if boss:
                kind = ml.BOSSES[n][0]
                curve["boss"][kind] = curve["bossAt"][str(n)] = round(x, 3)
                curve["mixHealth"][kind] = round(x * 0.5, 4)
            else:
                curve["health"].append(round(x, 4))
            for g, _ in cands:
                g.cfg["levels"][n - 1] = ml.level(n, curve)
            # The winners play the real wave (their kill gold and the clear bonus carry on to the next level).
            winners = [(s, core(g), g, h) for s, (g, h) in zip(scores, cands) if s >= x]
            played = run(_play, [(g, 1) for _, _, g, _ in winners])
            alive = [(s, k, g2, h) for (s, k, _, h), (lost, g2) in zip(winners, played) if lost == 0]
            edge = sum(1 for sc in scores if sc >= hi)
            row = {"level": n, "boss": ml.BOSSES[n][0] if boss else None, "pass": mode,
                   "atTop": edge,  # builds that beat even the top of the search range (fine pass: widen it)
                   "strength": round(x, 3), "tried": len(cands), "won": len(alive),
                   "cores": sorted({c for _, c, _, _ in alive}),
                   "tried_cores": sorted({core(g) for g, _ in cands}),
                   "best": [{"build": build_text(g), "main": c, "bought": h[-1], "history": h, "score": round(s, 3)}
                            for s, c, g, h in keep_varied(alive, 8)]}
            report.append(row)
            log(json.dumps({k: row[k] for k in ("level", "boss", "strength", "tried", "won", "cores")}))
            if not alive and winners:
                log(f"level {n}: winners lost their real wave")
            if not alive:
                log(f"level {n}: no build survived its real wave; stopping")
                break
            states = [State(g, h) for _, _, g, h in keep_varied(alive, WIDE_BEAM if wide else BEAM)]
    finally:
        if pool:
            pool.close()
    return curve, report


def _play(args):
    g, seed = args
    g.rng.seed(seed)
    return play_wave(g), g


def write_report(report: list, path: Path = REPORT) -> None:
    lines = ["# Tower Defense: what beats each level", "",
             "Generated by `python -m tower.tools.strategies` (tower-defense-backend). Each level starts from the",
             "builds that won the level before; between waves a build may buy nothing or up to "
             f"{MAX_ITEMS} towers/upgrades it can afford (no selling). A level's strength is set so that about "
             f"{WIN_RATE:.1%} of the builds tried win it. Main tower = the damage tower with the most gold in it. `@n` = tower level. Strength = grunt health multiplier "
             "(boss levels: boss health relative to a grunt).", ""]
    alive_by_level = {r["level"]: set(r["cores"]) for r in report}
    dead = {}
    for c in DAMAGE:
        last = max((n for n, cs in alive_by_level.items() if c in cs), default=0)
        dead[c] = last
    lines += ["## Which main towers can win", "", "| Main tower | Last level it won |", "|---|---|"]
    lines += [f"| {c} | {n or 'never'} |" for c, n in dead.items()]
    lines.append("")
    for r in report:
        title = f"## Level {r['level']}" + (f" (boss: {r['boss']})" if r["boss"] else "")
        lines += [title, "", f"Strength {r['strength']}; {r['won']} of {r['tried']} builds won "
                  f"({r['won'] / max(1, r['tried']):.0%}) "
                  f"(main towers: {', '.join(r['cores'])}).", ""]
        for b in r["best"]:
            lines.append(f"- **{b['build']}** (main: {b['main']}): bought {b['bought']} (score {b['score']})")
        lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines))


if __name__ == "__main__":
    args = sys.argv[1:]
    mode = args.pop(0) if args and args[0] in PASSES else None
    upto = int(args[0]) if args else 25
    workers = int(args[1]) if len(args) > 1 else 8
    from . import spot_ratings  # placement ratings for this tower config (computed once, ~4 min on 8 workers)
    spot_ratings.ensure(workers)
    curve, report = calibrate(upto, workers, mode=mode)
    ml.CURVE.write_text(json.dumps(curve, indent=1) + "\n")
    ml.write(curve)
    write_report(report)
    from .. import tuning  # every pass leaves a signed record of exactly what it produced (tower/tuning.py)
    sig = tuning.record_current({"pass": mode or "full", "levels": upto,
                                 "report": "docs/tower-defense-strategies.md"})
    print(f"tuning signature {sig}")
    from . import expertise  # the game-over coach's expertise for this tuning (tower/coach.py), ~3 min
    expertise.learn(workers)
    print(json.dumps({k: curve[k] for k in ("pass", "growth", "boss", "mixHealth")}))

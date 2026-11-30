"""Tune every level's monster health from the rules, then verify by simulation (owner, 2026-11-30).

    python -m tower.tools.tune_levels [last_level=59] [workers=8] [report.json]

Owner's rules for the tuning:
  - Tune each level from the expertise (tower/dps.py), with no simulation; simulate only to verify a tuned level.
  - Each level must be winnable from what might have survived the previous one: the tree of builds still alive
    (their towers and lives) plus the gold earned since.
  - Simulations try different tower combinations, never different placements: towers sit on the best spots
    (picked analytically here, the same spots the model uses).
  - No tower is required to win, no tower guarantees a win, and every tower can win if you develop it.
  - About 90% of play styles don't win: winning is an achievement.

How:
  STYLES: a main tower; two or three tower types sharing the gold (70/30, 50/50, thirds); each with no slow or with
    Ice / Slime / Oil (15% of the gold). Each style spends at every countdown: it buys or upgrades whichever part is
    furthest below its share, and saves when that purchase isn't affordable yet. Every style opens with a Machine Gun
    when it can't afford its own first tower (starting gold 100 buys nothing else).
  MODEL: a style's strength on a level = per monster group, the expected damage of its towers (dps.wave_damage at
    their spots, slowed where its slow reaches, groups interleaved in the stream) / that group's total health.
    Monsters it doesn't kill leak (lives per kind); kills pay gold; surviving pays the clear bonus.
  TUNING (no simulation): level by level, a health multiplier (and on mixed waves, Runner/Brute health ratios) so
    that the share of all styles that clear the level cleanly (under half a life lost) follows alive_target(n),
    ending near 10% at the last level, while every damage tower keeps a main-tower style that clears it cleanly.
    Lives carry over: styles that leak die a few levels later.
  VERIFY: then simulate a sample of the surviving builds on that level, perfectly placed, and compare lives lost.
    Long waves are cut to at most VERIFY_MONSTERS monsters (same mix and spacing). If the model is off on a level, the
    model's damage is corrected by the factor that matches the sims, the level is re-tuned and verified once more.
Writes tower/data/curve.json "tuned" (per level, per monster: health) and the levels in game.json (make_levels).
"""
from __future__ import annotations

import copy
import json
import math
import sys
import time
from functools import lru_cache
from multiprocessing import Pool

from .. import coach, dps, sim, tuning
from . import damage_factors, make_levels, spot_ratings, strategies as st

DAMAGE = st.DAMAGE
SLOW_TYPES = ("ice", "slime", "oil")
SLOW_SHARE = 0.15
COUNT_CAP = 80  # monsters modelled per wave; longer waves scale linearly (a steady stream)
MIN_GAP = 9.0  # towers stand at least this far apart
WIN_SHARE = 0.10  # share of styles that should survive the last level
SHAPE = 1.3  # >1: gentle early levels (99% clear level 1, 80% level 10, 38% level 30)
VERIFY_SAMPLE = 16
VERIFY_MONSTERS = 240
RATIOS = (0.25, 0.35, 0.5, 0.7, 1.0, 1.4, 2.0, 2.8, 4.0)
BRUTE_GRID = tuple(2.0 ** k for k in range(-10, 11))  # x the base Brute health
BRUTE_LOG = tuple(range(-10, 11))
MAX_LEVEL = 40  # the game has no cap; this only bounds the tables (upgrades beat new towers, so styles upgrade)
STEADY = 1.0  # score per log-unit of Runner/Brute ratio change from the last mixed level
DROP = 3.0  # score per log-unit a monster loses vs the last level of the same wave size
MIN_GROWTH = 1.05  # a normal level has at least this x the total health of the previous normal level
EASE_LIMIT = 1.5  # a level may be eased for a struggling tower only up to this x the target share


def alive_target(n: int, last: int) -> float:
    """Share of all styles still alive after level n: smooth, from everyone down to WIN_SHARE at the last level."""
    return WIN_SHARE ** ((n / last) ** SHAPE)


# ------------------------------------------------------------------------------------------------ styles
def styles() -> list:
    out = []
    combos = [[(a, 1.0)] for a in DAMAGE]
    for i, a in enumerate(DAMAGE):
        for b in DAMAGE[i + 1:]:
            combos += [[(a, 0.7), (b, 0.3)], [(b, 0.7), (a, 0.3)], [(a, 0.5), (b, 0.5)]]
            for c in DAMAGE[DAMAGE.index(b) + 1:]:
                combos.append([(a, 1 / 3), (b, 1 / 3), (c, 1 / 3)])
    for parts in combos:
        for slow in (None,) + SLOW_TYPES:
            name = "+".join(f"{t}{'' if w == 1 else f' {w:.0%}'}" for t, w in parts) + (f" +{slow}" if slow else "")
            out.append({"name": name, "parts": parts, "slow": slow})
    return out


def mains(style: dict) -> list:
    """Tower types this style counts as a main tower for (half its damage gold or more)."""
    return [t for t, w in style["parts"] if w >= 0.5]


# ------------------------------------------------------------------------------------------------ placement
class Places:
    """Best spots, analytically: damage towers on their highest-rated free spot, the slow where its slowed road
    overlaps the main tower's range most."""

    def __init__(self, cfg, game_map):
        self.cfg, self.map = cfg, game_map
        self.sig = tuning.signature(cfg, game_map)
        data = spot_ratings.load(cfg, game_map)
        table = spot_ratings.score_table_cached(data)
        self.ranked = {t: [(x, z) for v, x, z in sorted(((v, x, z) for (tt, x, z), v in table.items() if tt == t),
                                                         reverse=True)] for t in DAMAGE}
        self.cache: dict = {}

    def free(self, spot, taken):
        return all(math.dist(spot, s) >= MIN_GAP for s in taken)

    def spans(self, t, lv, x, z):
        return coach._cover(self.sig, round(x, 2), round(z, 2), round(coach.tower_range(self.cfg, t, lv), 3))

    def place(self, style) -> dict:
        key = (tuple(t for t, _ in style["parts"]), style["slow"])
        if key in self.cache:
            return self.cache[key]
        taken, out = [], {}
        for t, _ in sorted(style["parts"], key=lambda p: -p[1]):
            spot = next(s for s in self.ranked[t] if self.free(s, taken))
            out[t] = spot
            taken.append(spot)
        if style["slow"]:
            main = max(style["parts"], key=lambda p: p[1])[0]
            main_sp = self.spans(main, 3, *out[main])[0]
            best, best_v = None, -1.0
            for spot in self.ranked["laser"]:
                if not self.free(spot, taken):
                    continue
                sp = self.spans(style["slow"], 1, *spot)[0]
                if not sp:
                    continue
                road = dps.slowed_road(self.cfg, style["slow"], list(sp), "grunt", 1)
                v = sum(b - a for a, b in dps._overlap(road, list(main_sp)))
                if v > best_v:
                    best, best_v = spot, v
            out[style["slow"]] = best
        self.cache[key] = out
        return out


# ------------------------------------------------------------------------------------------------ spending
def next_cost(cfg, t, lv) -> int:
    return coach.cost(cfg, t, lv + 1) - (coach.cost(cfg, t, lv) if lv else 0)


def spend(cfg, style, levels: dict, gold: float) -> float:
    """Spend `gold` per the style's shares (levels: type -> tower level, 0 = not built). Returns gold left."""
    parts = [(t, w * (1 - SLOW_SHARE) if style["slow"] else w) for t, w in style["parts"]]
    if style["slow"]:
        parts.append((style["slow"], SLOW_SHARE))
    if not any(levels.get(t) for t, _ in style["parts"]) and not levels.get("opener"):
        if all(next_cost(cfg, t, 0) > gold for t, _ in style["parts"]):  # can't afford its own first tower yet
            levels["opener"] = 1
            gold -= cfg["towers"]["machine_gun"]["cost"]
    while True:
        spent = {t: coach.cost(cfg, t, levels[t]) if levels.get(t) else 0 for t, _ in parts}
        t = min(parts, key=lambda p: (spent[p[0]] / p[1], next_cost(cfg, p[0], levels.get(p[0], 0))))[0]
        c = next_cost(cfg, t, levels.get(t, 0))
        if c > gold or levels.get(t, 0) >= MAX_LEVEL:
            return gold
        levels[t] = levels.get(t, 0) + 1
        gold -= c


def build(style, levels, places) -> list:
    spots = places.place(style)
    out = [(t, lv, *spots[t]) for t, lv in levels.items() if lv and t != "opener"]
    if levels.get("opener"):
        opener = next((s for s in places.ranked["machine_gun"] if places.free(s, list(spots.values()))), None)
        if "machine_gun" in spots:  # an MG style's opener is its own MG
            pass
        elif opener:
            out.append(("machine_gun", 1, *opener))
    return out


# ------------------------------------------------------------------------------------------------ the model
class Model:
    def __init__(self, cfg, game_map, places):
        self.cfg, self.places = cfg, places
        self.road_end = coach._geometry(places.sig).path.length
        self.correction = 1.0
        self.factors = damage_factors.load(cfg, game_map) or {}  # learned sim/formula ratios (damage_factors.py)

    @lru_cache(maxsize=200000)
    def _damage(self, t, lv, x, z, monster, n_model, hp, interval, slow, oiled):
        spans, _ = self.places.spans(t, lv, x, z)
        if not spans:
            return 0.0
        # potential damage (no kill cap: corrections scale it first, settle() caps); hp only sets Brute armor
        return dps.wave_damage(self.cfg, t, lv, monster, n_model, 1e12, list(spans), interval, slow, oiled,
                               armor_hp=hp, road_end=self.road_end)["damage"]

    def tower_slow(self, towers):
        slow, oil = {}, set()
        for t, lv, x, z in towers:
            if t in SLOW_TYPES:
                sp, idx = self.places.spans(t, lv, x, z)
                f = self.cfg["towers"][t][dps.SLOW_KEYS[t][0]]
                for a, b in dps.slowed_road(self.cfg, t, list(sp), "grunt", lv):
                    for i in range(int(a / st.ROAD_STEP), int(b / st.ROAD_STEP) + 1):
                        slow[i] = min(slow.get(i, 1.0), f)
                if t == "oil":
                    oil |= set(idx)
        return slow, oil

    def group_damage(self, towers, wave, gi, hp, slow_oil=None) -> float:
        """Expected damage of `towers` to group gi of `wave` at health hp (only Brute damage depends on hp:
        armor is a share of max health)."""
        groups = wave["monsters"]
        total = sum(g["count"] for g in groups)
        n_model = min(total, COUNT_CAP)
        slow, oil = slow_oil if slow_oil is not None else self.tower_slow(towers)
        g = groups[gi]
        slow_type = next((t for t, *_ in towers if t in SLOW_TYPES), None)
        have = 0.0
        for t, lv, x, z in towers:
            if t not in DAMAGE:
                continue
            _, idx = self.places.spans(t, lv, x, z)
            if not idx:
                continue
            f = sum(slow.get(i, 1.0) for i in idx) / len(idx) if slow else 1.0
            oiled = t == "flamethrower" and bool(oil & set(idx))
            # the stream interleaves the groups: this group gets its share of the tower's time
            hp_key = hp if g["monster"] == "brute" else 1e12
            d = self._damage(t, lv, x, z, g["monster"], n_model, float(f"{hp_key:.3g}"),
                             wave.get("spawnInterval", 0.5), round(f, 3), oiled)
            if self.factors:
                d *= damage_factors.factor(self.factors, t, slow_type, g["monster"], lv)
            have += d * total / n_model * g["count"] / total
        return have

    def outcome(self, towers, wave, health: dict, lives: int) -> dict:
        """Expected result of `towers` on `wave` with per-group health {index: hp}: lives lost, kills, gold."""
        so = self.tower_slow(towers)
        haves = [self.group_damage(towers, wave, gi, health[gi], so) for gi in range(len(wave["monsters"]))]
        return settle(self.cfg, wave, haves, health, lives, self.correction)


def settle(cfg, wave, haves, health, lives, correction) -> dict:
    lost = gold = 0.0
    for gi, g in enumerate(wave["monsters"]):
        s = min(1.0, haves[gi] * correction / (g["count"] * health[gi]))
        killed = g["count"] * s
        lost += (g["count"] - killed) * cfg["monsters"][g["monster"]].get("lives", 1)
        gold += killed * g["mods"].get("gold", 0)
    survived = lost < lives
    return {"lost": lost, "survived": survived, "clean": lost < 0.5,
            "gold": gold + (wave.get("clearBonus", 0) if survived else 0)}


class Profile:
    """One style's damage on one level, computed once: a number per group, and for Brutes (armor grows with
    health) a table over BRUTE_GRID multiples of the base health, interpolated in log space. Every health the
    tuner tries is then arithmetic, no formula calls."""

    def __init__(self, model, towers, wave, base):
        self.model, self.wave, self.base = model, wave, base
        so = model.tower_slow(towers)
        self.have = []
        for gi, g in enumerate(wave["monsters"]):
            if g["monster"] == "brute":
                self.have.append([model.group_damage(towers, wave, gi, base[gi] * m, so) for m in BRUTE_GRID])
            else:
                self.have.append(model.group_damage(towers, wave, gi, base[gi], so))

    def haves(self, mult: dict) -> list:
        out = []
        for gi, h in enumerate(self.have):
            if not isinstance(h, list):
                out.append(h)
                continue
            x = min(max(math.log2(mult[gi]), BRUTE_LOG[0]), BRUTE_LOG[-1])
            i = min(int(x - BRUTE_LOG[0]), len(h) - 2)
            w = x - BRUTE_LOG[i]
            out.append(h[i] * (1 - w) + h[i + 1] * w)
        return out

    def outcome(self, h, ratios, lives, correction):
        mult = {gi: h * ratios.get(g["monster"], 1.0) for gi, g in enumerate(self.wave["monsters"])}
        health = {gi: self.base[gi] * mult[gi] for gi in mult}
        return settle(self.model.cfg, self.wave, self.haves(mult), health, lives, correction)

    def threshold(self, ratios, correction, lose: float) -> float:
        """Largest health multiplier at which this style loses less than `lose` lives (0.5 = clean)."""
        lo, hi = -14.0, 14.0
        if self.outcome(math.exp(lo), ratios, 1e9, correction)["lost"] >= lose:
            return 0.0
        for _ in range(40):
            mid = (lo + hi) / 2
            if self.outcome(math.exp(mid), ratios, 1e9, correction)["lost"] < lose:
                lo = mid
            else:
                hi = mid
        return math.exp(lo)


# ------------------------------------------------------------------------------------------------ tuning
def base_health(cfg, wave) -> list:
    return [cfg["monsters"][g["monster"]]["health"] * g["mods"]["health"] for g in wave["monsters"]]


def scaled(cfg, wave, h, ratios) -> dict:
    return {i: hp * h * ratios.get(g["monster"], 1.0) for i, (hp, g) in enumerate(zip(base_health(cfg, wave),
                                                                                      wave["monsters"]))}


def evaluate(model, pop, wave, health):
    """pop: [{style, levels, gold, lives, alive}] already spent for this level -> per member outcome."""
    return [model.outcome(m["towers"], wave, health, m["lives"]) if m["alive"] else None for m in pop]


def score(pop, outs, target):
    share = sum(1 for o in outs if o and o["clean"]) / len(pop)
    penalty = 0.0
    for t in DAMAGE:
        living = any(o and t in mains(m["style"]) for m, o in zip(pop, outs))
        a = sum(1 for m, o in zip(pop, outs) if o and o["clean"] and t in mains(m["style"]))
        if living and a == 0:
            penalty += 100
    return penalty + abs(math.log(max(share, 1e-6) / target)) * 10, share


def _kth(values, k):
    """The k-th largest (1-based) of values; 0 when there are fewer."""
    v = sorted(values, reverse=True)
    return v[k - 1] if 0 < k <= len(v) else 0.0


def tune_level(model, pop, wave, n, last, cfg, profiles=None, prev=None):
    """Health for level n without searching: every alive style has a health multiplier it can just clear
    (Profile.threshold); the target share is a quantile of those, the per-tower rule a max per tower.
    The Runner/Brute ratios balance the towers, but stay steady: `prev` = {"ratios": last mixed level's ratios,
    "hp": {monster: health on the last normal level of this wave size}}; changing a ratio or lowering a monster's
    health within a wave size costs score (players notice a Grunt that suddenly has a quarter of its health)."""
    prev = prev or {"ratios": {}, "hp": {}}
    target = alive_target(n, last)
    base = base_health(cfg, wave)
    if profiles is None:
        profiles = [Profile(model, m["towers"], wave, base) if m["alive"] else None for m in pop]
    kinds = sorted({g["monster"] for g in wave["monsters"]} - {"grunt"}) if len(wave["monsters"]) > 1 else []
    grids = [{}]
    for k in kinds:
        grids = [dict(r, **{k: v}) for r in grids for v in RATIOS]
    N = len(pop)
    best = None
    for ratios in grids:
        th = [p.threshold(ratios, model.correction, 0.5) if p else 0.0 for p in profiles]
        h_target = _kth(th, math.ceil(target * N))
        h_floor = _kth(th, math.floor(EASE_LIMIT * target * N))  # easing below this clears too many
        keep = [max(th[i] for i, m in enumerate(pop) if m["alive"] and t in mains(m["style"]))
                for t in DAMAGE if any(m["alive"] and t in mains(m["style"]) for m in pop)]
        h = min(h_target, max(min(keep, default=h_target), h_floor)) * (1 - 1e-6)
        clean = [x > h for x in th]
        share = sum(clean) / N
        lost_types = sum(1 for t in DAMAGE if any(m["alive"] and t in mains(m["style"]) for m in pop)
                         and not any(c and t in mains(m["style"]) for c, m in zip(clean, pop)))
        per = [sum(1 for c, m in zip(clean, pop) if c and t in mains(m["style"])) for t in DAMAGE
               if any(m["alive"] and t in mains(m["style"]) for m in pop)]
        balance = 1 - min(per) / max(per) if per and max(per) else 0.0  # 0 = every tower equally alive
        steady = sum(abs(math.log(r / prev["ratios"].get(k, 1.0))) for k, r in ratios.items())
        drop = sum(max(0.0, math.log(prev["hp"][g["monster"]] / (base[gi] * h * ratios.get(g["monster"], 1.0))))
                   for gi, g in enumerate(wave["monsters"]) if g["monster"] in prev["hp"] and h > 0)
        sc = 100 * lost_types + abs(math.log(max(share, 1e-6) / target)) * 10 + 2 * balance \
            + STEADY * steady + DROP * drop
        if best is None or sc < best[0]:
            best = (sc, h, ratios, share)
    sc, h, ratios, share = best
    outs = [p.outcome(h, ratios, m["lives"], model.correction) if p else None for p, m in zip(profiles, pop)]
    return sc, math.log(h) if h > 0 else -30.0, ratios, share, outs


# ------------------------------------------------------------------------------------------------ verification
def _verify_one(args):
    cfg, game_map, wave, health, towers, lives = args
    cfg = copy.deepcopy(cfg)
    wave = copy.deepcopy(wave)
    total = sum(g["count"] for g in wave["monsters"])
    cut = min(1.0, VERIFY_MONSTERS / total)
    for i, g in enumerate(wave["monsters"]):
        g["count"] = max(1, round(g["count"] * cut))
        g["mods"]["health"] = health[i] / cfg["monsters"][g["monster"]]["health"]
    wave["level"] = 1
    cfg["levels"] = [wave] + cfg["levels"][1:]
    g = sim.Game(copy.deepcopy(game_map), cfg, player_name="verify")
    g.gold, g.lives = 10 ** 9, 10 ** 6
    for t, lv, x, z in towers:
        tw = g._build(t, x, z)
        if tw is None:
            continue
        for _ in range(lv - 1):
            g.upgrade(tw.id)
    g.countdown = 0.05
    start = g.lives
    while g.level == 1 and g.phase != "over":
        g.step(0.05)
    lost = start - g.lives
    return lost / cut, cut


def verify(pool, cfg, game_map, model, pop, wave, health, outs):
    alive = [(m, o) for m, o in zip(pop, outs) if o]
    alive.sort(key=lambda mo: mo[1]["lost"] - mo[0]["lives"])  # from safest to most dead
    k = max(1, len(alive) // VERIFY_SAMPLE)
    sample = alive[::k][:VERIFY_SAMPLE]
    jobs = [(cfg, game_map, wave, health, m["towers"], m["lives"]) for m, _ in sample]
    res = pool.map(_verify_one, jobs)
    rows = []
    for (m, o), (lost, cut) in zip(sample, res):
        rows.append({"style": m["style"]["name"], "lives": m["lives"], "model_lost": round(o["lost"], 1),
                     "sim_lost": round(lost, 1), "model_survives": o["survived"], "sim_survives": lost < m["lives"]})
    agree = sum(r["model_survives"] == r["sim_survives"] for r in rows) / len(rows)
    return agree, rows


def correction_from(rows, model, pop, wave, health, outs):
    """Damage factor that makes the model's survive/die calls match the sims best (bounded)."""
    best, best_ok = model.correction, -1
    names = {r["style"]: r for r in rows}
    sample = [(m, names[m["style"]["name"]]) for m in pop if m["alive"] and m["style"]["name"] in names]
    base = model.correction
    for f in (0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.4, 1.6, 2.0):
        model.correction = base * f
        ok = sum(model.outcome(m["towers"], wave, health, m["lives"])["survived"] == r["sim_survives"]
                 for m, r in sample)
        if ok > best_ok or (ok == best_ok and abs(math.log(f)) < abs(math.log(best / base))):
            best, best_ok = base * f, ok
    model.correction = base
    return best


# ------------------------------------------------------------------------------------------------ main
def run(last: int = 59, workers: int = 8) -> dict:
    cfg, game_map = sim.load_config(), sim.load_map()
    damage_factors.ensure(workers)
    places = Places(cfg, game_map)
    model = Model(cfg, game_map, places)
    curve = make_levels.load_curve()
    curve.pop("tuned", None)
    waves = make_levels.levels(curve)  # counts, gold and bosses from the owner's rules; health is tuned here
    lives0, gold0 = cfg["rules"]["startingLives"], cfg["rules"]["startingGold"]
    pop = [{"style": s, "levels": {}, "gold": gold0, "lives": lives0, "alive": True} for s in styles()]
    tuned, report = {}, []
    prev = {"ratios": {}, "hp": {}, "size": None}
    last_total = 0.0
    with Pool(workers) as pool:
        for n in range(1, last + 1):
            t0 = time.time()
            wave = waves[n - 1]
            for m in pop:
                if m["alive"]:
                    m["gold"] = spend(cfg, m["style"], m["levels"], m["gold"])
                    m["towers"] = build(m["style"], m["levels"], places)
            t1 = time.time()
            profiles = [Profile(model, m["towers"], wave, base_health(cfg, wave)) if m["alive"] else None
                        for m in pop]
            tune_s = time.time() - t1
            for attempt in range(2):
                t1 = time.time()
                sc, h, ratios, share, outs = tune_level(model, pop, wave, n, last, cfg, profiles, prev)
                tune_s += time.time() - t1
                if "title" not in wave and n < last:  # leave room: the next level must be MIN_GROWTH harder and
                    # still leave its target share alive (on level 1 every style is the same Machine Gun: a cliff)
                    th = [p.threshold(ratios, model.correction, 0.5) if p else 0.0 for p in profiles]
                    cap = _kth(th, math.ceil(alive_target(n + 1, last) * len(pop))) / MIN_GROWTH
                    if 0 < cap < math.exp(h):
                        h = math.log(cap)
                        outs = [p.outcome(cap, ratios, m["lives"], model.correction) if p else None
                                for p, m in zip(profiles, pop)]
                        share = sum(1 for o in outs if o and o["clean"]) / len(pop)
                if "title" not in wave and last_total:  # owner's rule: every normal level is harder than the last
                    total = sum(g["count"] * hp for g, hp in zip(wave["monsters"],
                                                                 scaled(cfg, wave, math.exp(h), ratios).values()))
                    if total < MIN_GROWTH * last_total:
                        h += math.log(MIN_GROWTH * last_total / total)
                        outs = [p.outcome(math.exp(h), ratios, m["lives"], model.correction) if p else None
                                for p, m in zip(profiles, pop)]
                        share = sum(1 for o in outs if o and o["clean"]) / len(pop)
                health = scaled(cfg, wave, math.exp(h), ratios)
                agree, rows = verify(pool, cfg, game_map, model, pop, wave, health, outs)
                if agree >= 0.75 or attempt:
                    break
                model.correction = correction_from(rows, model, pop, wave, health, outs)
            for m, o in zip(pop, outs):
                if o:
                    m["lives"] -= math.ceil(o["lost"] - 1e-9) if not o["survived"] else round(o["lost"])
                    m["gold"] += o["gold"]
                    m["alive"] = o["survived"] and m["lives"] > 0
            if "title" not in wave:  # a normal level: remember its ratios and health for the next ones
                last_total = sum(g["count"] * health[i] for i, g in enumerate(wave["monsters"]))
                size = wave["monsters"][0]["count"]
                if prev.get("size") != size:
                    prev = {"ratios": prev["ratios"], "hp": {}, "size": size}
                if ratios:
                    prev["ratios"] = ratios
                prev["hp"] = {g["monster"]: health[i] for i, g in enumerate(wave["monsters"])}
            per_type = {t: sum(1 for m in pop if m["alive"] and t in mains(m["style"])) for t in DAMAGE}
            tuned[str(n)] = {g["monster"]: round(health[i] / cfg["monsters"][g["monster"]]["health"], 4)
                             for i, g in enumerate(wave["monsters"])}
            row = {"level": n, "alive": round(share, 3), "target": round(alive_target(n, last), 3),
                   "health_x": round(math.exp(h), 4), "ratios": ratios, "verify_agree": round(agree, 2),
                   "correction": round(model.correction, 3), "alive_main": per_type, "seconds": round(time.time() - t0),
                   "tune_seconds": round(tune_s, 1),
                   "verify": rows}
            report.append(row)
            print(json.dumps({k: v for k, v in row.items() if k != "verify"}), flush=True)
            curve["tuned"] = tuned
            make_levels.CURVE.write_text(json.dumps(curve, indent=1) + "\n")
    winners = [m["style"]["name"] for m in pop if m["alive"]]
    final = {"winners": winners, "share": len(winners) / len(pop),
             "by_main": {t: [sum(1 for m in pop if m["alive"] and t in mains(m["style"])),
                             sum(1 for m in pop if t in mains(m["style"]))] for t in DAMAGE},
             "without": {t: sum(1 for m in pop if m["alive"] and t not in {p for p, _ in m["style"]["parts"]})
                         for t in DAMAGE}}
    print(json.dumps(final), flush=True)
    return {"levels": report, "final": final}


if __name__ == "__main__":
    last = int(sys.argv[1]) if len(sys.argv) > 1 else 59
    out = run(last, int(sys.argv[2]) if len(sys.argv) > 2 else 8)
    if len(sys.argv) > 3:  # full report incl. the verification rows
        open(sys.argv[3], "w").write(json.dumps(out, indent=1))
    (make_levels.DATA / "tunings").mkdir(exist_ok=True)
    print(json.dumps(out["final"]))

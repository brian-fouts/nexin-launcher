"""Measure the difficulty curve with a bot, then write curve.json and the levels (see make_levels.py).

Run from tower-defense-backend/:  python -m tower.tools.calibrate [levels=14]

The bot buys PLAN in order whenever it can afford the next item, and puts each tower where it covers the most road.
For each normal level the grunt health is the most the bot survives without losing a life, times MARGIN (people
place worse than the bot). Boss health is the most the bot's build survives; the report also shows what happens
without the counter (no slow for Runners, bullets only for the Brute) and when the player skips a purchase.
"""
from __future__ import annotations

import copy
import json
import math
import sys

from .. import sim
from ..geometry import dist
from . import make_levels as ml

PLAN = ["machine_gun", "laser", "cannon", "ice", "machine_gun", "flamethrower", "rocket", "slime", "laser",
        "marker", "cannon", "tesla", "rocket", "laser", "flamethrower", "beacon", "rocket", "laser", "cannon"]
MARGIN = 0.8
MIX_SHARE = 0.5
# Past the measured waves difficulty must outgrow income (+12%/wave) so it ends eventually; the bot alone
# under-measures this (it runs out of plan and space and sits on gold).
MIN_LATE_GROWTH = 1.15  # a Runner or Brute inside a normal wave has this share of its boss-wave health
BOSS_MARGIN = 0.9  # bosses: just enough slack that the right counter is still required
DT = 0.05


class Bot:
    def __init__(self, game: sim.Game, plan=PLAN):
        self.g = game
        self.plan = list(plan)
        self.next = 0
        self.must: list[str] = []  # towers to buy before anything else (a boss's counter)
        pts = game.map["path"]["points"]
        self.cands = []
        for x in range(-150, 151, 4):
            for z in range(-150, 151, 4):
                if game.placement_error("machine_gun", x, z, reach=False) is None:
                    self.cands.append((x, z, [dist(p, (x, z)) for p in pts]))

    def spot(self, ttype):
        r = self.g.tower_cfg(ttype)["range"]
        best = None
        for x, z, ds in self.cands:
            if self.g.placement_error(ttype, x, z, reach=False) is not None:
                continue
            score = sum(1 for d in ds if d < r)
            if best is None or score > best[0]:
                best = (score, x, z)
        return best

    def shop(self):
        """Few towers, upgraded (owner), like a real player: it pours gold into its most upgraded tower, and buys
        the next planned tower only when that costs less than half that upgrade; stops when it can't afford it."""
        while self.must:
            t = self.must[0]
            if self.g.gold < self.g.tower_cfg(t)["cost"]:
                return  # save up for it
            s = self.spot(t)
            self.must.pop(0)
            if s:
                self.g.player = [s[1], s[2]]
                self.g.place(t, s[1], s[2])
        while True:
            ups = [(-t.level, c, t.id) for t in self.g.towers.values()
                   if (c := self.g.upgrade_cost(t)) is not None and t.type != "beacon"]
            best = min(ups) if ups else None
            up = (best[1], best[2]) if best else None
            nxt = self.plan[self.next] if self.next < len(self.plan) else None
            cost = self.g.tower_cfg(nxt)["cost"] if nxt else None
            if up and (cost is None or cost * 2 > up[0]):
                if self.g.gold < up[0]:
                    return
                t = self.g.towers[up[1]]
                self.g.player = [t.x, t.z]
                self.g.upgrade(up[1])
            elif nxt:
                if self.g.gold < cost:
                    return
                s = self.spot(nxt)
                self.next += 1
                if s:
                    self.g.player = [s[1], s[2]]
                    self.g.place(nxt, s[1], s[2])
            else:
                return

def play_wave(g: sim.Game) -> int:
    """Run the current level to its end; returns lives lost."""
    lives, n = g.lives, g.level
    g.countdown = min(g.countdown, DT)
    while g.level == n and g.phase != "over":
        g.step(DT)
    return lives - g.lives


SEEDS = (1, 2)  # dodges are random: a wave must be held with each of these dice


def trial(state: tuple, n: int, curve: dict, health=None, boss=None, prep=None) -> int:
    worst = 0
    for seed in SEEDS:
        g, bot = copy.deepcopy(state)
        g.rng.seed(seed)
        g.cfg["levels"][n - 1] = ml.level(n, curve, health=health, boss=boss)
        if prep:
            prep(g, bot)
        worst = max(worst, play_wave(g))
    return worst


def search(fn, lo, hi, steps=9):
    """Largest x in [lo, hi] (log scale) with fn(x) == 0 lives lost."""
    if fn(lo) > 0:
        return lo
    for _ in range(steps):
        mid = math.sqrt(lo * hi)
        if fn(mid) == 0:
            lo = mid
        else:
            hi = mid
    return lo


def no_counter(kind):
    """Swap the bot's counter towers for machine guns worth the same gold (refund at full price)."""
    counters = {"runner": {"ice", "slime"}, "brute": {"laser", "cannon", "rocket", "flamethrower", "marker"}}[kind]

    def prep(g, bot):
        for t in [t for t in g.towers.values() if t.type in counters]:
            g.gold += t.spent
            del g.towers[t.id]
        while g.gold >= 100:
            s = bot.spot("machine_gun")
            if not s:
                break
            g.player = [s[1], s[2]]
            g.place("machine_gun", s[1], s[2])
    return prep


def skip(g, bot):
    """Undo this level's purchases."""
    pass


def calibrate(upto: int) -> dict:
    curve = json.loads(ml.CURVE.read_text()) if ml.CURVE.exists() else {}
    curve.setdefault("boss", {"runner": 3.0, "brute": 40.0})
    curve["mixHealth"] = {k: round(v * MIX_SHARE, 4) for k, v in curve["boss"].items()}
    curve["bossAt"] = {}
    curve["health"], curve["growth"] = [1.0], 1.3
    cfg = sim.load_config()
    cfg["levels"] = ml.levels(curve)
    g = sim.Game(sim.load_map(), cfg, player_name="bot")
    bot = Bot(g)
    report = []
    for n in range(1, upto + 1):
        nxt = ml.BOSSES.get(n + 1, ("",))[0] if n + 1 < ml.LEVELS else ""
        owned = {t.type for t in g.towers.values()}
        if nxt == "runner" and not owned & {"ice", "slime"}:
            bot.must.append("ice")  # a player has to have a slow by the Runner wave: so does the bot
        if nxt == "brute" and not owned & {"cannon", "rocket"}:
            bot.must.append("rocket")  # ...and big hits by the Brute
        before = copy.deepcopy((g, bot))  # before shopping: the "skipped a purchase" case
        bot.shop()
        state = copy.deepcopy((g, bot))
        prev = curve["health"][n - 2] if n > 1 else 1.0
        row = {"level": n, "towers": len(g.towers), "goldLeft": g.gold}
        if n in ml.BOSSES:
            kind = ml.BOSSES[n][0]
            h = prev * curve["growth"]
            f = search(lambda f: trial(state, n, curve, health=h, boss=f), 0.1, 400) * BOSS_MARGIN
            curve["boss"][kind] = round(f, 3)
            curve.setdefault("bossAt", {})[str(n)] = round(f, 3)
            curve["mixHealth"][kind] = round(f * MIX_SHARE, 4)  # mixed into later normal waves
            row.update(boss=kind, factor=round(f, 2),
                       withoutCounter=trial(state, n, curve, health=h, boss=f, prep=no_counter(kind)),
                       skipped=trial(before, n, curve, health=h, boss=f))
        else:
            if n == 1:
                h = 1.0
            else:
                h = search(lambda x: trial(state, n, curve, health=x), prev, prev * 16) * MARGIN
                h = max(h, prev * 1.05)
            row.update(health=round(h, 3), skipped=trial(before, n, curve, health=h) if n > 1 else None)
        if n not in ml.BOSSES:
            if n > 1:
                curve["health"].append(round(h, 4))
        else:
            curve["health"].append(round(prev * curve["growth"], 4))
        normal = [x for i, x in enumerate(curve["health"], 1) if i not in ml.BOSSES]
        if len(normal) >= 5:
            curve["growth"] = round(max(MIN_LATE_GROWTH, (normal[-1] / normal[-5]) ** (1 / 4)), 4)
        # The real playthrough must hold too (dodges and spawn timing differ from the trials): ease off until it does.
        for _ in range(6):
            g.cfg["levels"][n - 1] = ml.level(n, curve)
            probe = copy.deepcopy(g)
            if play_wave(probe) == 0:
                break
            if n in ml.BOSSES:
                kind = ml.BOSSES[n][0]
                curve["boss"][kind] = round(curve["boss"][kind] * 0.85, 3)
                curve["bossAt"][str(n)] = curve["boss"][kind]
                curve["mixHealth"][kind] = round(curve["boss"][kind] * MIX_SHARE, 4)
                row["factor"] = curve["boss"][kind]
            else:
                prev_normal = max([curve["health"][i - 1] for i in range(1, n) if i not in ml.BOSSES] or [1.0])
                curve["health"][n - 1] = round(max(curve["health"][n - 1] * 0.85, prev_normal * 1.02), 4)
                row["health"] = curve["health"][n - 1]
        row["lost"] = play_wave(g)
        g.lives = g.rules["startingLives"]  # measuring, not playing: a bad wave doesn't end the run
        report.append(row)
        print(json.dumps(row), flush=True)
    return curve


if __name__ == "__main__":
    upto = int(sys.argv[1]) if len(sys.argv) > 1 else 14
    curve = calibrate(upto)
    ml.CURVE.write_text(json.dumps(curve, indent=1) + "\n")
    ml.write(curve)
    print(json.dumps({k: curve[k] for k in ("growth", "boss", "mixHealth")}))

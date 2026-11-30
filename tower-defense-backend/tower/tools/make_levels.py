"""Rewrite the "levels" list in tower/data/game.json (docs/tower-defense-design.md, "Difficulty").

Run from tower-defense-backend/:  python -m tower.tools.make_levels   (uses the calibrated curve in curve.json)
                                  python -m tower.tools.calibrate     (re-measures the curve with a bot, then writes)
Each level: {"level", "spawnInterval", "title"?, "hint"?, "monsters": [{"monster", "count", "mods": {health, speed, gold}}]}.
The first monster entry is the main body; the others are spread evenly through it. Edit game.json by hand to change
any single level; re-running this overwrites all levels.

The idea: each wave pays about one new tower (INCOME), and each wave's health is set so that a bot that buys one
sensible tower per wave only just survives (calibrate.py). Skip a purchase, or buy the wrong kind, and you leak.
Every 5th level is a boss wave that needs a specific answer: Runners (slow them) or a Brute (big hits, not bullets).
"""
from __future__ import annotations

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
GAME = DATA / "game.json"
CURVE = DATA / "curve.json"
LEVELS = 60  # level 60 is the endless wave

# Gold paid per wave (all its monsters together): about the next tower on the price list, then +12% a wave.
INCOME_LINEAR_UNTIL = 12


def income(n: int) -> float:
    n = min(n, LEVELS)
    if n <= INCOME_LINEAR_UNTIL:
        return 100.0 * n
    return 100.0 * INCOME_LINEAR_UNTIL * 1.12 ** (n - INCOME_LINEAR_UNTIL)


def wave_size(n: int) -> int:
    """Grunts in a normal wave (owner's rule): 10 for waves 1-5, then doubling every 5 waves."""
    return 10 * 2 ** ((n - 1) // 5)


# How much gold each kind is worth relative to a grunt (gold is split by these weights).
GOLD_WEIGHT = {"grunt": 1, "runner": 2, "brute": 12, "swarm": 0.5}

# Boss waves: level -> (monster, count, health relative to that level's grunt, title, hint).
# Health factors for levels 5 and 10 are measured by calibrate.py (stored in curve.json, "boss").
BOSSES = {
    5: ("runner", 3, "Runners", "Three very fast monsters. Slow them down or they get through."),
    10: ("brute", 1, "The Brute", "One huge armored monster. Bullets barely scratch it."),
    15: ("runner", 5, "Runners", "A pack of five runners."),
    20: ("brute", 2, "Two Brutes", "Armored and stubborn."),
    25: ("runner", 8, "Runners", "Eight of them."),
    30: ("brute", 3, "Three Brutes", "Big hits, not bullets."),
    35: ("runner", 12, "Runners", "A stampede."),
    40: ("swarm", 150, "The Swarm", "Too many and too fast to shoot. Burn them, blast them, slow them."),
    45: ("runner", 16, "Runners", "Everything is fast now."),
    50: ("brute", 6, "Six Brutes", "Brutes are ordinary from here on."),
    55: ("runner", 24, "Runners", "The last stampede."),
}
BOSS_SPAWN_INTERVAL = {"swarm": 0.1}  # seconds between spawns (default 1.5 for bosses): 10 a second
# The swarm isn't measured by the bot: its total health is this share of a normal wave's at that level.
SWARM_SHARE = 0.6


def mix(n: int) -> dict:
    """Runners and brutes inside normal waves: none until level 10, then growing until level 50 ("sometimes")."""
    if n <= 10:
        return {}
    k = min(1.0, (n - 10) / 40)
    size = wave_size(n)
    out = {"runner": max(1, round(size * 0.15 * k))}
    brutes = round(size * 0.02 * k)
    if n >= 20 and brutes:
        out["brute"] = brutes
    return out


def load_curve() -> dict:
    return json.loads(CURVE.read_text())


def grunt_health(n: int, curve: dict) -> float:
    """Health multiplier for a level-n grunt: measured up to len(curve), then the last measured growth rate."""
    h = curve["health"]
    if n <= len(h):
        return h[n - 1]
    # Past the measured levels the whole wave grows by `growth` a level, so when the owner's wave-size rule doubles
    # the count, each grunt gets half the health (a bigger swarm, not a sudden wall).
    last = len(h)
    return h[-1] * curve["growth"] ** (n - last) * wave_size(last) / wave_size(n)


def boss_factor(monster: str, n: int, curve: dict) -> float:
    if monster == "swarm":
        return SWARM_SHARE * wave_size(n) / BOSSES[n][1]
    return curve.get("bossAt", {}).get(str(n), curve["boss"][monster])


def clear_bonus(n: int) -> int:
    """Gold for surviving level n (owner, 2026-11-29: 100 x the level). On top of the kill gold (income)."""
    return 100 * n


def level(n: int, curve: dict, health: float | None = None, boss: float | None = None) -> dict:
    """One level. `health` / `boss` override the curve (calibrate.py uses that while searching)."""
    h = grunt_health(n, curve) if health is None else health
    if n in BOSSES and n < LEVELS:
        monster, count, title, hint = BOSSES[n]
        f = boss_factor(monster, n, curve) if boss is None else boss
        # Owner (2026-11-30): a boss is worth what that monster is worth in a normal wave of this level; little
        # monsters at the normal pace make up the rest, so the level still pays the same gold.
        units = sum(c * GOLD_WEIGHT[m] for m, c in [("grunt", wave_size(n))] + list(mix(n).items()))
        per_unit = income(n) / units
        gold = round(per_unit * GOLD_WEIGHT[monster])
        grunt_gold = max(1, round(per_unit))
        grunts = max(0, round((income(n) - gold * count) / grunt_gold))
        measured = curve.get("bossAt", {})
        if boss is not None or str(n) in measured or monster == "swarm":
            per = f * h  # measured here (times a grunt of this level)
        else:
            # Not measured: scale from the latest measured boss of this kind, keeping the bosses' total health in
            # step with the whole wave's strength (a doubled wave size halves each grunt, not the bosses).
            m = max((int(k) for k in measured if BOSSES.get(int(k), ("",))[0] == monster and int(k) < n), default=None)
            if m is None:
                per = f * h
            else:
                fm = measured[str(m)]
                per = fm * grunt_health(m, curve) * (h * wave_size(n)) / (grunt_health(m, curve) * wave_size(m)) \
                    * BOSSES[m][1] / count
        gap = BOSS_SPAWN_INTERVAL.get(monster, 1.5)
        bosses = {"monster": monster, "count": count, "offsets": [round(i * gap, 3) for i in range(count)],
                  "mods": {"health": round(per, 4), "speed": 1.0, "gold": max(1, gold)}}
        small = [{"monster": "grunt", "count": grunts, "mods": {"health": round(h, 4), "speed": 1.0, "gold": grunt_gold}}]
        return {"level": n, "spawnInterval": 0.5, "title": title, "hint": hint, "clearBonus": clear_bonus(n),
                "monsters": (small if grunts else []) + [bosses]}
    entries = [("grunt", wave_size(n))] + list(mix(n).items())
    units = sum(c * GOLD_WEIGHT[m] for m, c in entries)
    per = income(n) / units
    monsters = []
    for m, c in entries:
        hf = 1.0 if m == "grunt" else curve["mixHealth"][m]
        monsters.append({"monster": m, "count": c,
                         "mods": {"health": round(h * hf, 4), "speed": 1.0, "gold": max(1, round(per * GOLD_WEIGHT[m]))}})
    out = {"level": n, "spawnInterval": 0.5, "clearBonus": clear_bonus(n), "monsters": monsters}
    if n == LEVELS:
        out["title"] = "The endless wave"
        out["hint"] = "It never stops. Every monster that dies comes back twice as strong."
    return out


def tuned(n: int, curve: dict, out: dict) -> dict:
    """Health per monster from tower/tools/tune_levels.py (curve.json "tuned"), when that level was tuned."""
    t = curve.get("tuned", {}).get(str(n))
    last = curve.get("tuned", {}).get(str(n - 1))
    if not t and n == LEVELS and last:  # the endless wave starts from the last tuned level, grown like the curve
        g = grunt_health(n, curve) / grunt_health(n - 1, curve)
        t = {m: round(h * g, 4) for m, h in last.items()}
    if t:
        for m in out["monsters"]:
            if m["monster"] in t:
                m["mods"]["health"] = t[m["monster"]]
    return out


def spaced(n: int, curve: dict, out: dict) -> dict:
    """Owner's spacing (curve.json "spacing": {level: {monster: seconds}}): that monster's group spawns that many
    seconds apart from the wave start (spawn offsets) instead of on the shared schedule."""
    for m in out["monsters"]:
        gap = curve.get("spacing", {}).get(str(n), {}).get(m["monster"])
        if gap is not None:
            m["offsets"] = [round(i * gap, 3) for i in range(m["count"])]
    return out


def levels(curve: dict) -> list:
    return [spaced(n, curve, tuned(n, curve, level(n, curve))) for n in range(1, LEVELS + 1)]


def write(curve: dict) -> None:
    data = json.loads(GAME.read_text())
    data["levels"] = levels(curve)
    GAME.write_text(json.dumps(data, indent=1) + "\n")


if __name__ == "__main__":
    write(load_curve())
    print(f"{GAME}: {LEVELS} levels")

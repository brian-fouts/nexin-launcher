"""What real players build and how well it works, from the play analytics (tower/models.py Play rows).

Per level: how many games played that wave, how many survived it (cleared, no game over), lives lost, which main tower
(the damage tower with the most gold in it) people relied on and how each main tower fared, and which tower types did
the damage. Plus how games end and the most common openings. Used by `manage.py play_report`.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import timedelta

from .tools.strategies import SUPPORT  # slow/mark/boost towers never count as the main tower

LEFT_AFTER = timedelta(hours=1)  # a game still "playing" with no save for this long was walked away from


def main_tower(towers: list) -> str | None:
    """towers = the wave note's [type, level, x, z, spent] rows."""
    gold = Counter()
    for row in towers:
        if row[0] not in SUPPORT:
            gold[row[0]] += row[4] if len(row) > 4 else 0
    return max(gold, key=lambda k: (gold[k], k)) if gold else None


def waves(log: list) -> list[dict]:
    """One entry per wave the game started: level, main tower, towers, survived, lives lost, damage per tower type."""
    out, current = [], None
    for e in log:
        if e["do"] == "wave":
            current = {"level": e["level"], "main": main_tower(e.get("towers", [])), "lives0": e.get("lives", 0),
                       "towers": Counter(r[0] for r in e.get("towers", [])), "survived": None, "lost": 0, "damage": {}}
            out.append(current)
        elif e["do"] in ("cleared", "over") and current and e["level"] == current["level"]:
            current["survived"] = e["do"] == "cleared"
            current["lost"] = max(0, current["lives0"] - e.get("lives", 0))
            current["damage"] = e.get("damage", {})
            current = None
    return [w for w in out if w["survived"] is not None]  # a wave the player walked away from tells us nothing


def outcome(play, now) -> str:
    if play["outcome"] == "playing" and now - play["updated"] > LEFT_AFTER:
        return "left"
    return play["outcome"]


def report(plays: list[dict], now) -> str:
    """plays: dicts with outcome, updated, level_reached, player_key, config_hash, log."""
    if not plays:
        return "No games recorded yet."
    lines = []
    ends = Counter(outcome(p, now) for p in plays)
    reached = sorted(p["level_reached"] for p in plays)
    lines.append(f"{len(plays)} games by {len({p['player_key'] for p in plays})} players, "
                 f"tuning: {', '.join(sorted({p['config_hash'] for p in plays}))}")
    lines.append("Endings: " + ", ".join(f"{k} {v}" for k, v in ends.most_common()))
    lines.append(f"Level reached: median {reached[len(reached) // 2]}, best {reached[-1]}")
    openings = Counter(" ".join([e["tower"] for e in p["log"] if e["do"] == "build"][:3]) or "nothing" for p in plays)
    lines.append("Openings (first 3 builds): " + "; ".join(f"{k} x{v}" for k, v in openings.most_common(5)))
    by_level: dict[int, list] = defaultdict(list)
    for p in plays:
        for w in waves(p["log"]):
            by_level[w["level"]].append(w)
    lines.append("")
    lines.append("| Level | Games | Survived | Lives lost (avg) | Main tower: survived/played | Damage share |")
    lines.append("|---|---|---|---|---|---|")
    for level in sorted(by_level):
        ws = by_level[level]
        won = sum(w["survived"] for w in ws)
        mains = defaultdict(lambda: [0, 0])
        for w in ws:
            mains[w["main"] or "none"][1] += 1
            mains[w["main"] or "none"][0] += w["survived"]
        dmg = Counter()
        for w in ws:
            dmg.update(w["damage"])
        total = sum(dmg.values()) or 1
        lines.append(f"| {level} | {len(ws)} | {round(100 * won / len(ws))}% | "
                     f"{sum(w['lost'] for w in ws) / len(ws):.1f} | "
                     + ", ".join(f"{k} {a}/{b}" for k, (a, b) in sorted(mains.items(), key=lambda kv: -kv[1][1]))
                     + " | " + ", ".join(f"{k} {round(100 * v / total)}%" for k, v in dmg.most_common(4)) + " |")
    return "\n".join(lines)

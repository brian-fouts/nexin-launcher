"""Instant match analysis (owner, 2026-11-29: "analyze a match within 1 second ... learn *why* strategies work").

No simulation here. tower/tools/expertise.py learns offline, once per tuning, and stores tower/data/expertise.json:
  potential[type][level][monster]  damage one tower at its best spot does to 20 monsters walking past (measured)
  curve[level]                     how a build's strength maps to lives lost on that wave (fit on simulated builds)
  ice_gain[type]                   how much a level-1 Ice next to that tower adds (slowed monsters stay longer)

Strength of a build against a wave = sum over towers of potential x spot score (spot_ratings.json) x slow gain
(ice/slime on that road, incl. their linger) x synergy (oil on fire, marker, beacon), divided by the health of the
monsters it must kill, per monster type; the weakest type decides. From that the coach works out, per losing wave:
what the placement cost, what spreading the gold cost (vs the same gold in one focused tower), what unspent gold
and mid-wave buying cost, and which monster type the build was weak against; then says the biggest few things.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from . import sim
from .tools import spot_ratings, strategies as st

FILE = Path(__file__).resolve().parent / "data" / "expertise.json"
KINDS = ("grunt", "runner", "brute")
STREAM = 20  # monsters in the potential measurement


@lru_cache(maxsize=4)
def _geometry(sig: str):
    return sim.Game(sim.load_map(), sim.load_config(), player_name="coach")


def load(cfg: dict, game_map: dict) -> dict | None:
    from . import tuning
    if not FILE.exists():
        return None
    data = json.loads(FILE.read_text())
    return data if data.get("signature") == tuning.signature(cfg, game_map) else None


def tower_range(cfg: dict, ttype: str, level: int) -> float:
    return cfg["towers"][ttype]["range"] * (1 + cfg["upgrade"]["rangePerLevel"] * (level - 1))


def cost(cfg: dict, ttype: str, level: int) -> int:
    u, base, total = cfg["upgrade"], cfg["towers"][ttype]["cost"], 0
    total = base
    for lv in range(1, level):
        raw = base * u["costGrowth"] ** (lv - 1)
        total += int(round(raw / u["roundTo"]) * u["roundTo"])
    return total


def spot_score(cfg, game_map, ttype, x, z) -> float:
    data = spot_ratings.load(cfg, game_map)
    if not data or ttype not in data["ratings"]:
        return 1.0
    table = spot_ratings.score_table_cached(data)
    best = min(((abs(sx - x) + abs(sz - z), v) for (t, sx, sz), v in table.items() if t == ttype))
    return best[1]


def _potential(exp: dict, ttype: str, level: int, kind: str) -> float:
    p = exp["potential"].get(ttype)
    if not p:
        return 0.0
    levels = sorted(int(k) for k in p)
    lv = min(level, levels[-1])
    v = p[str(lv)][kind]
    if level > lv:  # past the measured levels: the last measured growth per level
        prev = p[str(lv - 1)][kind] or v
        v *= (v / prev if prev else 1.0) ** (level - lv)
    return v


def strength(exp: dict, cfg: dict, game_map: dict, towers: list, wave: dict, spots: bool = True) -> dict:
    """towers = [(type, level, x, z)], x None = best spot. Returns {kind: strength} for the kinds in the wave
    (1.0 = enough measured damage to kill every monster of that kind once), plus 'min'."""
    g = _geometry(exp["signature"])
    slow: dict = {}
    n = len(st.road(g))
    speed = cfg["monsters"]["grunt"]["speed"]
    for t, lv, x, z in towers:
        if t in st.SLOWS and x is not None:
            c = cfg["towers"][t]
            f = c[st.SLOWS[t]]
            extra = int(c.get(st.LINGER.get(t, ""), 0) * speed * f / st.ROAD_STEP)
            for i in st.covered(g, x, z, tower_range(cfg, t, lv)):
                for j in range(i, min(n, i + extra + 1)):
                    slow[j] = min(slow.get(j, 1.0), f)
    kinds = {}
    for m in wave["monsters"]:
        k = m["monster"] if m["monster"] in KINDS else "runner"
        hp = cfg["monsters"][m["monster"]]["health"] * m["mods"].get("health", 1.0)
        kinds[k] = kinds.get(k, 0.0) + hp * m["count"]
    out = {}
    for k, need in kinds.items():
        have = 0.0
        for t, lv, x, z in towers:
            p = _potential(exp, t, lv, "brute" if k == "brute" else k)
            if not p:
                continue
            factor = 1.0
            if x is not None:
                if spots:
                    factor *= spot_score(cfg, game_map, t, x, z)
                if t not in st.SLOWS and slow:
                    cov = st.covered(g, x, z, tower_range(cfg, t, lv))
                    factor *= sum(1 / slow.get(i, 1.0) for i in cov) / len(cov) if cov else 1.0
            elif any(s in st.SLOWS for s, _, _, _ in towers) and t not in st.SLOWS:
                factor *= exp["ice_gain"].get(t, 1.0)
            have += p * factor
        count = sum(m["count"] for m in wave["monsters"] if (m["monster"] if m["monster"] in KINDS else "runner") == k)
        out[k] = have * count / STREAM / need if need else 99.0
    out["min"] = min(out.values()) if out else 99.0
    return out


def predicted_lost(exp: dict, level: int, s: float, lives: int) -> int:
    """Lives a build of strength s loses on this level (learned bins: strength -> lives lost)."""
    bins = exp["curve"].get(str(level)) or exp["curve"][str(max(int(k) for k in exp["curve"]))]
    lost = bins[-1][1]
    for edge, value in bins:
        if s < edge:
            lost = value
            break
    return min(lives, round(lost))


def focused(exp, cfg, game_map, budget: int, wave: dict) -> tuple:
    """The best way to put `budget` into one main tower (with or without a level-1 Ice): (strength, label)."""
    best = (0.0, "")
    for t in st.DAMAGE:
        for ice in (0, 1):
            money = budget - (cost(cfg, "ice", 1) if ice else 0)
            lv = 0
            while lv < 12 and cost(cfg, t, lv + 1) <= money:
                lv += 1
            if not lv:
                continue
            towers = [(t, lv, None, None)] + ([("ice", 1, None, None)] if ice else [])
            s = strength(exp, cfg, game_map, towers, wave)["min"]
            if s > best[0]:
                best = (s, f"one {_name(t)} at level {lv}" + (" next to a level-1 Ice" if ice else ""))
    return best


def needed(exp: dict, level: int) -> float | None:
    """The strength where this level's builds stop losing lives (start of the first zero-loss bin)."""
    bins = exp["curve"].get(str(level)) or []
    for i, (edge, v) in enumerate(bins):
        if v <= 0:
            return bins[i - 1][0] if i else None
    return None


_LABELS: dict = {}


def _name(t: str) -> str:
    return _LABELS.get(t, t.replace("_", " ").title())


def _a(t: str) -> str:
    n = _name(t)
    return ("an " if n[0].lower() in "aeiou" else "a ") + n


def analyze(play: dict, cfg: dict, game_map: dict, exp: dict) -> dict:
    """Per losing wave: the numbers and the reasons, biggest first. Pure arithmetic over the play log."""
    _LABELS.update({k: v.get("label", k) for k, v in cfg["towers"].items()})
    log = play["log"]
    pos = {e["id"]: (e["tower"], e["x"], e["z"]) for e in log if e["do"] == "build"}
    waves_out = []
    for w in (e for e in log if e["do"] == "wave"):
        n = w["level"]
        end = next((e for e in log if e["do"] in ("cleared", "over") and e["level"] == n), None)
        if not end or w["lives"] - end["lives"] <= 0 or n > len(cfg["levels"]):
            continue
        lost = w["lives"] - end["lives"]
        lives = w["lives"]
        wave = cfg["levels"][n - 1]
        towers = [(r[0], r[1], r[2], r[3]) for r in w["towers"]]
        spent = sum(r[4] for r in w["towers"])
        mid = [e for e in log if e.get("level") == n and e.get("phase") == "wave" and e["do"] in ("build", "upgrade")]
        mine = strength(exp, cfg, game_map, towers, wave)
        s0 = mine["min"]
        model = predicted_lost(exp, n, s0, lives)

        def would(s):
            return predicted_lost(exp, n, s, lives)

        def better(s):  # only claim a change helps when the model says so against both its own and the real count
            return would(s) < min(lost, max(model, 1))
        base = max(model, 1)
        reasons = []
        early = list(towers)
        for e in mid:
            if e["do"] == "build":
                early.append((e["tower"], 1, e["x"], e["z"]))
            else:
                at = pos.get(e["id"])
                for i, (t, lv, x, z) in enumerate(early):
                    if at and (t, x, z) == at:
                        early[i] = (t, lv + 1, x, z)
                        break
        budget = spent + w["gold"] + sum(cost(cfg, e["tower"], 1) for e in mid if e["do"] == "build")
        focus_s, focus_label = focused(exp, cfg, game_map, budget, wave)
        if focus_s > s0 * 1.15 and better(focus_s):
            if len(towers) > 1:
                text = (f"Wave {n}: your {budget} gold was split over {len(towers)} towers. All of it in "
                        f"{focus_label} would likely have lost {would(focus_s)} instead of {lost} lives.")
            else:
                text = (f"Wave {n}: {focus_label} would likely have lost {would(focus_s)} instead of {lost} lives "
                        f"with the same {budget} gold.")
            reasons.append(("focus", base - would(focus_s), text))
        early_s = strength(exp, cfg, game_map, early, wave)["min"]
        if mid and early_s > s0 * 1.05 and better(early_s):
            what = " and ".join(sorted({_a(e["tower"]) if e["do"] == "build" else
                                        f"{_name(e['tower'])} upgrades" for e in mid}))
            reasons.append(("timing", base - would(early_s),
                            f"Wave {n}: you bought {what} after the wave had started. Bought before it, you'd likely "
                            f"have lost {would(early_s)} instead of {lost}."))
        elif w["gold"] >= 150:
            reasons.append(("unspent", 0.5, f"Wave {n} started with {w['gold']} gold unspent: gold in the bank "
                                            f"doesn't stop monsters."))
        placed = strength(exp, cfg, game_map, [(t, lv, None, None) for t, lv, _, _ in towers], wave)["min"]
        if placed > s0 * 1.1 and better(placed):
            worst = min((t for t in towers if t[0] in st.DAMAGE), default=None,
                        key=lambda t: spot_score(cfg, game_map, t[0], t[2], t[3]))
            if worst:
                reasons.append(("placement", base - would(placed),
                                f"Wave {n}: your {_name(worst[0])} sits where it reaches little of the road "
                                f"({spot_score(cfg, game_map, worst[0], worst[2], worst[3]):.0%} of the best spot for "
                                f"it). Best spots for all your towers: likely {would(placed)} lost instead of {lost}."))
        kinds = {k: v for k, v in mine.items() if k != "min"}
        if len(kinds) > 1:
            weakest = min(kinds, key=kinds.get)
            if kinds[weakest] < 0.6 * max(kinds.values()):
                reasons.append(("weak_vs", 0.4, f"Wave {n}: your build was weakest against {weakest}s."))
        reasons.sort(key=lambda r: -r[1])
        waves_out.append({"level": n, "lost": lost, "leaks": end.get("leaks", {}), "strength": round(s0, 3),
                          "needed": needed(exp, n), "predicted_lost": model,
                          "reasons": [{"kind": k, "lives": round(g, 1), "text": t} for k, g, t in reasons]})
    return {"session": play.get("session"), "waves": waves_out}


WHY = {
    "focus": "Each upgrade costs 1.5x the last but adds more damage than that, so one strong tower beats several "
             "weak ones.",
    "timing": "Spend in the countdown: towers bought mid-wave miss the monsters already past them.",
    "placement": "A good spot keeps monsters in range longest: where the road bends or passes twice, and where your "
                 "other towers and Ice already reach.",
}


def lessons(result: dict, top: int = 3) -> list[str]:
    """The game-over advice: the few changes that would have saved the most lives over the whole game, each with
    its clearest example and why it works."""
    by_kind: dict = {}
    for w in result["waves"]:
        for r in w["reasons"]:
            k = by_kind.setdefault(r["kind"], {"lives": 0.0, "best": r})
            k["lives"] += r["lives"]
            if r["lives"] > k["best"]["lives"]:
                k["best"] = r
    ranked = sorted(by_kind.items(), key=lambda kv: -kv[1]["lives"])
    out = []
    for kind, k in ranked[:top]:
        out.append(k["best"]["text"] + (" " + WHY[kind] if kind in WHY else ""))
    return out


def for_game(game, session_id: str = "") -> list[str]:
    """Lessons for a finished sim.Game, or [] when there's no expertise for its tuning (the screen then falls back)."""
    exp = _cached_load(game.cfg, game.map)
    if not exp:
        return []
    play = {"session": session_id, "log": game.playlog}
    return lessons(analyze(play, game.cfg, game.map, exp))


_EXP: dict = {}


def _cached_load(cfg, game_map):
    from . import tuning
    sig = tuning.signature(cfg, game_map)
    if sig not in _EXP:
        _EXP[sig] = load(cfg, game_map)
    return _EXP[sig]

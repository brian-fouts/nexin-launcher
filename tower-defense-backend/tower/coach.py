"""Instant match analysis (owner, 2026-11-29: "analyze a match within 1 second ... learn *why* strategies work").

No simulation here. Strength of a build against a wave comes from the rules (tower/dps.py, owner 2026-11-30): per
tower, its damage per second against each monster (dodges, armor, heat, burns, poison...) x the time the stream
spends in its range at its actual spot (slowed where Ice/Slime/Oil reach) x how many monsters one attack reaches,
divided by the health of the monsters it must kill, per monster type; the weakest type decides.
Lives lost follow by arithmetic, as in the level tuner (tune_levels.settle): what a build's damage doesn't kill leaks,
at each monster's lives. Tower interactions (Ice + Rocket, Oil + Flamethrower...) use the factors learned from 8
simulated matches (tools/damage_factors.py), the only simulated input. From that the coach works out, per losing wave: what the placement cost, what
spreading the gold cost (vs the same gold in one focused tower), what unspent gold and mid-wave buying cost, which
monster type the build was weak against and why, and how well the slows were used; then says the biggest few things.
"""
from __future__ import annotations

import copy
from functools import lru_cache

from . import sim
from .tools import spot_ratings, strategies as st

KINDS = ("grunt", "runner", "brute")
MAX_LEVEL = 40  # upgrades the advice considers; the game has no cap, and a cap low enough to bind favors cheap towers
COUNT_CAP = 80  # monsters modelled per group (as the level tuner does); longer waves scale linearly: a steady stream


@lru_cache(maxsize=4)
def _geometry(sig: str):
    return sim.Game(sim.load_map(), sim.load_config(), player_name="coach")


def load(cfg: dict, game_map: dict) -> dict:
    """What the coach knows about this tuning: its signature (geometry cache key) and the interaction factors.
    Nothing here is learned per level, so a level change never makes it stale."""
    from . import tuning
    from .tools import damage_factors
    return {"signature": tuning.signature(cfg, game_map), "factors": damage_factors.load(cfg, game_map) or {}}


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


@lru_cache(maxsize=8192)
def _cover(sig: str, x: float, z: float, rng: float) -> tuple:
    """(road stretches in range, road sample indices in range) for a tower at (x, z)."""
    from . import dps
    idx = st.covered(_geometry(sig), x, z, rng)
    return tuple(dps.stretches(idx, st.ROAD_STEP)), tuple(idx)


_BEST: dict = {}


def best_xy(cfg: dict, game_map: dict, sig: str, ttype: str) -> tuple:
    """The highest-rated spot for a tower type (spot_ratings.json; unrated types use the laser's)."""
    key = (sig, ttype)
    if key not in _BEST:
        data = spot_ratings.load(cfg, game_map)
        if data:
            table = spot_ratings.score_table_cached(data)
            t = ttype if ttype in data["ratings"] else "laser"
            _BEST[key] = max(((v, x, z) for (tt, x, z), v in table.items() if tt == t))[1:]
        else:
            g = copy.deepcopy(_geometry(sig))
            g.gold = 10 ** 9
            _BEST[key] = st.best_spot(g, ttype if ttype in st.DAMAGE else "laser")[1:]
    return _BEST[key]


def kind_of(monster: str) -> str:
    return monster if monster in KINDS else "runner"


@lru_cache(maxsize=65536)
def _wave_damage(cfg_key: str, ttype: str, level: int, monster: str, count: int, hp: float, spans: tuple,
                 interval: float, slow: float, oiled: bool, road_end: float) -> float:
    from . import dps
    return dps.wave_damage(_CFGS[cfg_key], ttype, level, monster, count, hp, list(spans), interval, slow, oiled,
                           armor_hp=hp, road_end=road_end)["damage"]


_CFGS: dict = {}


def _cfg_key(cfg: dict) -> str:
    key = str(id(cfg))  # _CFGS keeps the dict alive, so its id isn't reused
    _CFGS[key] = cfg
    return key


def strength(exp: dict, cfg: dict, game_map: dict, towers: list, wave: dict, spots: bool = True,
             detail: bool = False) -> dict:
    """towers = [(type, level, x, z)], x None = its best rated spot. Returns {kind: strength} for the kinds in the
    wave (1.0 = expected damage enough to kill every monster of that kind once), plus 'min'.
    Expected damage comes from the rules (tower/dps.py): each tower's dps against that monster x the time the
    stream spends in its range at its spot (slowed by the Ice/Slime/Oil whose road it shares) x how many one
    attack reaches. With detail=True also 'towers': [(type, level, kind, damage)]."""
    from . import dps
    sig = exp["signature"]
    g = _geometry(sig)
    road_end = g.path.length
    placed = []
    for t, lv, x, z in towers:
        if x is None:
            x, z = best_xy(cfg, game_map, sig, t)
        spans, idx = _cover(sig, round(x, 2), round(z, 2), round(tower_range(cfg, t, lv), 3))
        placed.append((t, lv, spans, idx))
    slow: dict = {}  # road sample -> slowest factor there (with the linger after each slow tower)
    oil: set = set()
    for t, lv, spans, idx in placed:
        if t in dps.SLOW_KEYS and spans:
            f = cfg["towers"][t][dps.SLOW_KEYS[t][0]]
            for a, b in dps.slowed_road(cfg, t, list(spans), "grunt", lv):
                for i in range(int(a / st.ROAD_STEP), int(b / st.ROAD_STEP) + 1):
                    slow[i] = min(slow.get(i, 1.0), f)
            if t == "oil":
                oil |= set(idx)
    key = _cfg_key(cfg)
    from .tools import damage_factors
    factors = exp.get("factors") or {}
    slow_type = next((t for t, *_ in placed if t in ("ice", "slime", "oil")), None)
    kinds: dict = {}
    for m in wave["monsters"]:
        k = kind_of(m["monster"])
        hp = cfg["monsters"][m["monster"]]["health"] * m["mods"].get("health", 1.0)
        kinds.setdefault(k, []).append((m["monster"], m["count"], hp, m["mods"].get("speed", 1.0),
                                        dps.group_interval(wave, m)))
    out, per = {}, []
    for k, groups in kinds.items():
        need = sum(c * hp for _, c, hp, _, _ in groups)
        have = 0.0
        for t, lv, spans, idx in placed:
            if t not in st.DAMAGE or not spans:
                continue
            f = sum(slow.get(i, 1.0) for i in idx) / len(idx) if slow else 1.0
            oiled = t == "flamethrower" and bool(oil & set(idx))
            d = 0.0
            for monster, count, hp, spd, interval in groups:
                n = min(count, COUNT_CAP)
                d += _wave_damage(key, t, lv, monster, n, hp, spans, interval, round(f * spd, 3), oiled,
                                  road_end) * count / n * (damage_factors.factor(factors, t, slow_type, monster, lv)
                                                           if factors else 1.0)
            have += d
            per.append((t, lv, k, d))
        out[k] = have / need if need else 99.0
    out["min"] = min(out.values()) if out else 99.0
    if detail:
        out["towers"] = per
    return out


def lives_lost(cfg: dict, wave: dict, s: dict, lives: int) -> int:
    """Lives a build with strengths s ({kind: strength}, from strength()) loses on this wave: of each group it kills
    its strength's share (at most all), the rest reach the castle at that monster's lives (tune_levels.settle)."""
    lost = 0.0
    for m in wave["monsters"]:
        killed = min(1.0, s.get(kind_of(m["monster"]), s.get("min", 0.0)))
        lost += m["count"] * (1.0 - killed) * cfg["monsters"][m["monster"]].get("lives", 1)
    return min(lives, round(lost))


def affordable(cfg: dict, ttype: str, money: float) -> int:
    """The highest level of one tower that `money` buys (0 = not even the tower)."""
    lv = 0
    while lv < MAX_LEVEL and cost(cfg, ttype, lv + 1) <= money:
        lv += 1
    return lv


def focused(exp, cfg, game_map, budget: int, wave: dict) -> tuple:
    """The best way to put `budget` into one main tower (with or without a level-1 Ice): (strengths, label, type)."""
    best = ({"min": 0.0}, "", None)
    for t in st.DAMAGE:
        for ice in (0, 1):
            lv = affordable(cfg, t, budget - (cost(cfg, "ice", 1) if ice else 0))
            if not lv:
                continue
            towers = [(t, lv, None, None)] + ([("ice", 1, None, None)] if ice else [])
            s = strength(exp, cfg, game_map, towers, wave)
            if s["min"] > best[0]["min"]:
                best = (s, f"one {_name(t)} at level {lv}" + (" next to a level-1 Ice" if ice else ""), t)
    return best


_LABELS: dict = {}


def slow_uses(cfg: dict, game_map: dict, exp: dict, towers: list) -> list:
    from . import dps
    g = _geometry(exp["signature"])
    span = lambda t, lv, x, z: dps.stretches(st.covered(g, x, z, tower_range(cfg, t, lv)), st.ROAD_STEP)
    dmg = [(t, lv, span(t, lv, x, z)) for t, lv, x, z in towers if t in st.DAMAGE and x is not None]
    return [dps.slow_use(cfg, (t, lv, span(t, lv, x, z)), dmg) for t, lv, x, z in towers
            if t in dps.SLOW_KEYS and x is not None and dmg]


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
        mid_all = [e for e in log if e.get("level") == n and e.get("phase") == "wave" and e["do"] in ("build", "upgrade")]
        arrive = w["t"] + arrival(cfg, game_map, exp, towers, wave)  # when the first monster reaches a tower
        in_time = [e for e in mid_all if e["t"] <= arrive]  # bought during the wave, but before anything arrived
        mid = [e for e in mid_all if e["t"] > arrive]
        towers = _apply(towers, in_time, pos)
        gold_left = w["gold"] - sum(_price(cfg, e) for e in in_time)
        mine = strength(exp, cfg, game_map, towers, wave)
        s0 = mine["min"]
        model = lives_lost(cfg, wave, mine, lives)

        def would(s):  # s: strengths from strength()
            return lives_lost(cfg, wave, s, lives)

        def better(s):  # only claim a change helps when the model says so against both its own and the real count
            return would(s) < min(lost, max(model, 1))
        base = max(model, 1)
        reasons = []
        early = _apply(towers, mid, pos)
        budget = spent + w["gold"] + sum(cost(cfg, e["tower"], 1) for e in mid_all if e["do"] == "build")
        focus_s, focus_label, focus_type = focused(exp, cfg, game_map, budget, wave)
        told_focus = None
        if focus_s["min"] > s0 * 1.15 and better(focus_s):
            told_focus = focus_type
            if len(towers) > 1:
                text = (f"Wave {n}: your {budget} gold was split over {len(towers)} towers. All of it in "
                        f"{focus_label} would likely have lost {would(focus_s)} instead of {lost} lives.")
            else:
                text = (f"Wave {n}: {focus_label} would likely have lost {would(focus_s)} instead of {lost} lives "
                        f"with the same {budget} gold.")
            reasons.append(("focus", base - would(focus_s), text))
        early_s = strength(exp, cfg, game_map, early, wave)
        if mid and early_s["min"] > s0 * 1.05 and better(early_s):
            what = " and ".join(sorted({_a(e["tower"]) if e["do"] == "build" else
                                        f"{_name(e['tower'])} upgrades" for e in mid}))
            reasons.append(("timing", base - would(early_s),
                            f"Wave {n}: you bought {what} after the monsters had reached your towers. Bought before "
                            f"that, you'd likely have lost {would(early_s)} instead of {lost}."))
        elif gold_left >= 150 and not mid:
            reasons.append(("unspent", 0.5, f"Wave {n}: {gold_left} gold was still unspent when the monsters "
                                            f"reached your towers."))
        placed = strength(exp, cfg, game_map, [(t, lv, None, None) for t, lv, _, _ in towers], wave)
        if placed["min"] > s0 * 1.1 and better(placed):
            worst = min((t for t in towers if t[0] in st.DAMAGE), default=None,
                        key=lambda t: spot_score(cfg, game_map, t[0], t[2], t[3]))
            if worst:
                reasons.append(("placement", base - would(placed),
                                f"Wave {n}: your {_name(worst[0])} sits where it reaches little of the road "
                                f"({spot_score(cfg, game_map, worst[0], worst[2], worst[3]):.0%} of the best spot for "
                                f"it). Best spots for all your towers: likely {would(placed)} lost instead of {lost}."))
        wrong = wrong_tool(exp, cfg, game_map, towers, wave)
        if wrong and told_focus in wrong[1]:
            wrong = None  # don't call the tower we just told them to focus on the wrong tool
        if wrong:
            weak_gold, weak_types, kind, alt_s, alt_label = wrong
            have = mine.get(kind, 0.0)
            alt_k = alt_s.get(kind, alt_s["min"])
            if alt_k > 1.15 * have:  # only advice that beats what the player had against them
                g_ = base - would(alt_s) if better(alt_s) else 0.6  # even unquantified it's the clearest reason
                reasons.append(("wrong_tool", g_,
                                f"Wave {n}: {weak_gold} of your gold was in "
                                f"{' and '.join(_name(t) for t in weak_types)}, which barely hurt {kind.title()}s: "
                                f"{why_weak(cfg, towers, wave, kind, weak_types)}. The same gold in {alt_label} would "
                                f"have made your build {alt_k / max(have, 1e-9):.1f}x as strong against them."))
        for use in slow_uses(cfg, game_map, exp, towers):  # owner: how well the slowed time is used (tower/dps.py)
            if use["used_share"] < 0.6:
                reasons.append(("slow_waste", 0.45,
                                f"Wave {n}: your {_name(use['slow'])} slows monsters for {use['slowed_seconds']:.0f} s, "
                                f"but your damage towers reach them for only {use['used_share']:.0%} of that; "
                                f"{use['wasted_seconds']:.0f} s of slow is wasted. Put it where your strongest tower's "
                                f"range is, just before the monsters get there."))
        kinds = {k: v for k, v in mine.items() if k != "min"}
        if len(kinds) > 1:
            weakest = min(kinds, key=kinds.get)
            if kinds[weakest] < 0.6 * max(kinds.values()):
                reasons.append(("weak_vs", 0.4, f"Wave {n}: your build was weakest against {weakest}s."))
        reasons.sort(key=lambda r: -r[1])
        waves_out.append({"level": n, "lost": lost, "leaks": end.get("leaks", {}), "strength": round(s0, 3),
                          "predicted_lost": model,
                          "reasons": [{"kind": k, "lives": round(g, 1), "text": t} for k, g, t in reasons]})
    return {"session": play.get("session"), "waves": waves_out}


def why_weak(cfg: dict, towers: list, wave: dict, kind: str, types: list) -> str:
    """The rules' reason each weak tower does little to this monster, with the numbers (tower/dps.py)."""
    from . import dps
    group = next(m for m in wave["monsters"] if kind_of(m["monster"]) == kind)
    hp = cfg["monsters"][group["monster"]]["health"] * group["mods"].get("health", 1.0)
    out = []
    for t in types:
        lv = max(l for tt, l, _, _ in towers if tt == t)
        r, g_ = dps.dps(cfg, t, lv, group["monster"], hp), dps.dps(cfg, t, lv, "grunt", hp)
        reason = next((w for w in r.why if "heats" not in w and "flames" not in w), "")
        out.append(f"your {_name(t)} does {r.single:,.0f} damage a second to a {kind.title()} vs {g_.single:,.0f} "
                   f"to a Grunt ({reason})")
    return "; ".join(out)


def armor_per_hit(cfg: dict, wave: dict) -> int:
    hp = max((cfg["monsters"]["brute"]["health"] * m["mods"].get("health", 1.0) for m in wave["monsters"]
              if m["monster"] == "brute"), default=0)
    return round(hp * cfg["monsters"]["brute"].get("armorShare", 0))


def _price(cfg: dict, e: dict) -> int:
    if e["do"] == "build":
        return cost(cfg, e["tower"], 1)
    return cost(cfg, e["tower"], e["to"]) - cost(cfg, e["tower"], e["to"] - 1)


def _apply(towers: list, purchases: list, pos: dict) -> list:
    out = list(towers)
    for e in purchases:
        if e["do"] == "build":
            out.append((e["tower"], 1, e["x"], e["z"]))
        else:
            at = pos.get(e["id"])
            for i, (t, lv, x, z) in enumerate(out):
                if at and (t, x, z) == at:
                    out[i] = (t, lv + 1, x, z)
                    break
    return out


def arrival(cfg: dict, game_map: dict, exp: dict, towers: list, wave: dict) -> float:
    """Seconds from the wave's start until its fastest monster first comes in range of any tower."""
    g = _geometry(exp["signature"])
    first = min((min(st.covered(g, x, z, tower_range(cfg, t, lv)), default=10 ** 9)
                 for t, lv, x, z in towers if x is not None), default=10 ** 9)
    speed = max(cfg["monsters"][m["monster"]]["speed"] * m["mods"].get("speed", 1.0) for m in wave["monsters"])
    return 0.0 if first >= 10 ** 9 else first * st.ROAD_STEP / speed


def wrong_tool(exp, cfg, game_map, towers, wave):
    """Gold in towers that do little against this wave's main monster (damage per second against it vs against
    grunts, from the rules: dodges and armor). Returns (gold, types, kind, strength if that gold went into the best tower against it
    that the player owns or could buy, label) or None."""
    counts: dict = {}
    for m in wave["monsters"]:
        k = m["monster"] if m["monster"] in KINDS else "runner"
        counts[k] = counts.get(k, 0) + m["count"] * (GOLD_W.get(k, 1))
    kind = max(counts, key=counts.get)
    if kind == "grunt":
        return None

    from . import dps
    hp = max(cfg["monsters"][m["monster"]]["health"] * m["mods"].get("health", 1.0) for m in wave["monsters"]
             if kind_of(m["monster"]) == kind)
    rep = next(m["monster"] for m in wave["monsters"] if kind_of(m["monster"]) == kind)

    def ratio(t, lv):  # dps against this monster vs against a grunt (dodges, armor), from the rules
        g_ = dps.dps(cfg, t, lv, "grunt", hp).single
        return dps.dps(cfg, t, lv, rep, hp).single / g_ if g_ else 0.0
    weak = [(t, lv) for t, lv, _, _ in towers if t in st.DAMAGE and ratio(t, lv) < 0.6]
    spent = sum(cost(cfg, t, lv) for t, lv, _, _ in towers)
    weak_gold = sum(cost(cfg, t, lv) for t, lv in weak)
    if not spent or weak_gold < 0.3 * spent:
        return None
    keep = [x for x in towers if (x[0], x[1]) not in weak]
    best = ({"min": 0.0}, "")
    for t in st.DAMAGE:
        if ratio(t, 1) < 1.0:
            continue
        own = next((x for x in keep if x[0] == t), None)
        money = weak_gold + (cost(cfg, t, own[1]) if own else 0)
        lv = affordable(cfg, t, money)
        if not lv:
            continue
        trial = [x for x in keep if x is not own] + [(t, lv, own[2], own[3]) if own else (t, lv, None, None)]
        s_ = strength(exp, cfg, game_map, trial, wave)
        if s_["min"] > best[0]["min"]:
            best = (s_, f"your {_name(t)} (level {lv})" if own else f"a {_name(t)} (level {lv})")
    if not best[1]:
        return None
    return weak_gold, sorted({t for t, _ in weak}), kind, best[0], best[1]


GOLD_W = {"grunt": 1, "runner": 2, "brute": 12}


WHY = {
    "focus": "Each upgrade costs 1.5x the last but adds more damage than that, so one strong tower beats several "
             "weak ones.",
    "timing": "Spend in the countdown: towers bought mid-wave miss the monsters already past them.",
    "wrong_tool": "",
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
        out.append(k["best"]["text"] + (" " + WHY[kind] if WHY.get(kind) else ""))
    return out


# Owner: a debug start (launcher's starting wave/gold) makes the normal lessons nonsense; be sassy instead.
CHEAT_LINES = (
    "Guess you can't cheat your way to victory.",
    "Gold is just a number, but apparently not even {extra} extra gold was enough to secure a win.",
    "Skipping to wave {wave} was bold. Surviving it would have been bolder.",
    "{gold} gold and the castle still fell. The monsters would like to thank your sponsor.",
    "Debug mode: all of the shortcuts, none of the victory.",
    "You started at wave {wave} with {gold} gold. The monsters started with nothing and won anyway.",
)


def cheat_lesson(game, session_id: str = "") -> str:
    """One rotating sassy line for a debug-start game (same line for the same session)."""
    import zlib
    dbg = game.debug or {}
    gold = int(dbg.get("gold", game.rules["startingGold"]))
    extra = max(0, gold - int(game.rules["startingGold"]))
    lines = [ln for ln in CHEAT_LINES if extra > 0 or "{extra}" not in ln]
    line = lines[zlib.crc32(session_id.encode()) % len(lines)]
    return line.format(extra=f"{extra:,}", gold=f"{gold:,}", wave=dbg.get("level", 1))


def for_game(game, session_id: str = "") -> list[str]:
    """Lessons for a finished sim.Game ([] when there's nothing to say: the screen then falls back)."""
    if game.debug:
        return [cheat_lesson(game, session_id)]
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

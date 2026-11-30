"""Expected damage per second, worked out from the game rules (owner, 2026-11-30): for every tower, every level and
every monster, mathematically, no simulation. tower/tests/test_dps.py checks each formula against tower/sim.py.

dps(cfg, tower, level, monster) -> Rate: what one tower does to ONE monster standing in its range, and why:
  per_hit x hits/s x chance a hit lands (dodges) x share that gets through armor x heat/duty cycle x oil/frozen
  bonuses, plus damage over time (burn, poison, corrosion) and what keeps ticking after the monster leaves range.
wave_damage(...) turns that into a wave: time in range (road covered by the tower / monster speed, slows included),
how many monsters one attack reaches (splash, chain, cone, pierce, spread) and how many are in range together.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

HIT_KINDS = {"machine_gun": "bullet", "cannon": "shell", "rocket": "rocket", "tesla": "tesla", "ice": "ice",
             "slime": "slime"}  # attacks armor applies to (sim.HIT_KINDS)
ARMOR_MIN_THROUGH = 0.15  # sim.ARMOR_MIN_THROUGH
TICK = 0.05  # the game runs at 20 ticks a second: a reload ends on the first tick after it's done


def reload(cfg: dict, seconds: float) -> float:
    """Seconds between shots as the game counts them: it takes tick-length bites off the cooldown and fires on the
    tick it reaches zero (floating point included: 0.6 s takes 13 ticks, not 12)."""
    tick = 1.0 / cfg["rules"].get("tickRate", 20)
    cd, k = seconds, 0
    while cd > 0 and k < 10 ** 5:
        cd = max(0.0, cd - tick)
        k += 1
    return k * tick


@dataclass
class Rate:
    tower: str
    level: int
    monster: str
    direct: float  # damage per second to one monster in range, from the attack itself
    dot: float = 0.0  # damage over time per second while in range (burn, poison, corrosion)
    after: float = 0.0  # damage that keeps ticking after it leaves range (DoT seconds x DoT dps)
    per_hit: float = 0.0
    hits_per_second: float = 0.0
    lands: float = 1.0  # share of hits that land (dodges)
    through: float = 1.0  # share of each hit that gets through armor
    why: list = field(default_factory=list)

    @property
    def single(self) -> float:
        return self.direct + self.dot


def level_power(cfg: dict, level: int) -> float:
    u = cfg["upgrade"]
    return (1 + sum(u["costGrowth"] ** k for k in range(level - 1))) * (1 + u["valuePerLevel"] * (level - 1))


def twins(cfg: dict, level: int) -> int:
    return 2 ** sum(1 for at in cfg["upgrade"].get("doubleAt", [5, 10]) if level >= at)


def monster_hp(cfg: dict, monster: str, health_mod: float = 1.0) -> float:
    return cfg["monsters"][monster]["health"] * health_mod


def armor(cfg: dict, monster: str, hp: float) -> float:
    mc = cfg["monsters"][monster]
    return mc.get("armor", 0.0) + mc.get("armorShare", 0.0) * hp


def ice_progress(cfg: dict, level: int) -> float:
    c = cfg["towers"]["ice"]
    top = c.get("growthLevel") or cfg["upgrade"].get("maxLevel") or 1
    return 0.0 if top <= 1 else min(1.0, (level - 1) / (top - 1))


def ice_splash(cfg: dict, level: int) -> float:
    c = cfg["towers"]["ice"]
    return c["splash"] + (c.get("splashMax", c["splash"]) - c["splash"]) * ice_progress(cfg, level)


def chill_seconds(cfg: dict, level: int) -> float:
    c = cfg["towers"]["ice"]
    return c["chillSeconds"] + (c.get("chillSecondsMax", c["chillSeconds"]) - c["chillSeconds"]) * ice_progress(cfg, level)


def dps(cfg: dict, ttype: str, level: int, monster: str, hp: float | None = None, slow: float = 1.0,
        oiled: bool = False, oil_level: int = 1, in_range: float = 4.0, armor_hp: float | None = None) -> Rate:
    """One tower at `level` against one `monster` (max health `hp`, moving at `slow` x its speed) that spends
    `in_range` seconds in range (the laser heats up over time)."""
    c, mc = cfg["towers"][ttype], cfg["monsters"][monster]
    p, n = level_power(cfg, level), twins(cfg, level)
    hp = hp if hp is not None else mc["health"]
    a = armor(cfg, monster, armor_hp if armor_hp is not None else hp)
    ev = mc.get("evasion", 0.0) * min(1.0, slow)
    dodges = set(mc.get("dodges", ["bullet"]))
    attack = c["attack"]
    why = []

    def hit_through(hit):
        if HIT_KINDS.get(ttype) and a:
            t = max(hit * ARMOR_MIN_THROUGH, hit - a)
            if t < hit:
                why.append(f"armor {a:,.0f} per hit lets {t / hit:.0%} of a {hit:,.0f} hit through")
            return t / hit
        return 1.0

    fire_bonus = 1 + cfg["towers"]["oil"]["fireBonus"] if oiled else 1.0
    if attack in ("hitscan", "shell", "rocket", "tesla", "ice", "slime"):
        hit = c["damage"] * p
        rate = n / reload(cfg, c["interval"])  # each of the n weapons reloads at the base rate
        lands = 1 - ev if HIT_KINDS.get(ttype) in dodges else 1.0
        if lands < 1:
            why.append(f"{monster}s dodge {ev:.0%} of {HIT_KINDS[ttype]}s")
        through = hit_through(hit)
        r = Rate(ttype, level, monster, hit * rate * lands * through, per_hit=hit, hits_per_second=rate,
                 lands=lands, through=through, why=why)
        if attack == "slime":
            corrode = c["dotDps"] * p  # ticks for dotSeconds after every hit, refreshed while in range
            r.dot, r.after = corrode, corrode * c["dotSeconds"]
        return r
    if attack == "beam":
        heat_max, ramp = c["rampMax"], c["rampSeconds"]
        t = max(in_range, 1e-6)
        heat = heat_max - (heat_max - 1) * ramp / (2 * t) if t >= ramp else 1 + (heat_max - 1) * t / (2 * ramp)
        lost = mc.get("beamEvasion", 0.0) * min(1.0, slow)
        if lost:
            why.append(f"{monster}s slip out of the beam ({lost:.0%} of it lost)")
        why.append(f"heats up to {heat_max}x over {ramp} s: {heat:.2f}x on average over {in_range:.1f} s")
        return Rate(ttype, level, monster, c["dps"] * p * heat * (1 - lost), why=why)
    if attack == "flame":
        duty = c["onSeconds"] / (c["onSeconds"] + c["offSeconds"])
        direct = c["dps"] * p * n * duty * fire_bonus
        burn = c["burnDps"] * p * fire_bonus  # several jets on one monster don't stack their burns
        secs = c["burnSeconds"]
        if oiled:
            mult = cfg["towers"]["oil"]["igniteMultiplier"] + cfg["towers"]["oil"]["igniteMultiplierPerLevel"] * (oil_level - 1)
            burn *= mult
            secs = cfg["towers"]["oil"]["igniteSeconds"] + cfg["towers"]["oil"]["igniteSecondsPerLevel"] * (oil_level - 1)
            why.append(f"oil: fire x{fire_bonus:g}, burn x{mult:g} for {secs:g} s")
        why.append(f"flames {duty:.0%} of the time; the burn covers the gaps")
        return Rate(ttype, level, monster, direct, dot=burn, after=burn * secs, why=why)
    if attack == "plague":
        poison = c["dps"] * p  # the projectile's "damage" is the poison's dps
        why.append(f"poison {poison:,.0f}/s for {c['seconds']} s, refreshed every {c['interval'] / n:.2f} s; armor "
                   f"and dodges don't stop it")
        return Rate(ttype, level, monster, 0.0, dot=poison, after=poison * c["seconds"], why=why)
    return Rate(ttype, level, monster, 0.0, why=["support tower: no damage of its own"])


def stretches(indices, step: float) -> list:
    """Road sample indices in range -> [(start, end)] road distances of each continuous stretch (one per pass)."""
    out = []
    for i in sorted(indices):
        if out and i == out[-1][1] + 1:
            out[-1][1] = i
        else:
            out.append([i, i])
    return [(a * step, (b + 1) * step) for a, b in out]


def engaged(spans: list, speed: float, count: int, interval: float) -> float:
    """Seconds at least one monster of the stream is in range: the union over the stream of every monster's
    in-range intervals (monster i is i x interval behind the first)."""
    times = sorted((a / speed + i * interval, b / speed + i * interval) for a, b in spans for i in range(count))
    total, cur = 0.0, None
    for a, b in times:
        if cur is None or a > cur[1]:
            if cur:
                total += cur[1] - cur[0]
            cur = [a, b]
        else:
            cur[1] = max(cur[1], b)
    return total + (cur[1] - cur[0] if cur else 0.0)


def reach(cfg: dict, ttype: str, level: int, spacing: float, crowd: float) -> float:
    """How many monsters one attack hits on average: monsters walk `spacing` apart along the road and `crowd` are in
    range at once (support for a continuous expectation: 2r/spacing neighbours within r, capped by the crowd)."""
    c = cfg["towers"][ttype]
    attack = c["attack"]
    others = max(0.0, crowd - 1)
    near = lambda r: min(others, 2 * math.floor(r / max(spacing, 0.1)))  # whole neighbours within r, both sides
    if attack in ("shell", "rocket"):
        return 1 + near(c["splash"])
    if attack == "ice":
        return 1 + near(ice_splash(cfg, level))
    if attack == "tesla":
        if spacing > c["jumpRange"]:  # the next monster is out of jumping reach
            return 1.0
        k = int(min(others, c["jumps"]))
        return sum((1 - c["falloff"]) ** j for j in range(k + 1))
    if attack == "flame":  # the cone covers about range x angle of road
        rng = c["range"] * (1 + cfg["upgrade"]["rangePerLevel"] * (level - 1))
        return 1 + min(others, math.floor(rng * math.radians(c["coneDegrees"]) / max(spacing, 0.1)))
    if attack == "plague":  # passed on to the nearest monster within spreadRadius, potency x0.7 each step
        if spacing > c["spreadRadius"]:
            return 1.0
        total, pot, k = 1.0, 1.0, 0
        while pot * c["spreadPotency"] >= c["minPotency"] and k < others:
            pot *= c["spreadPotency"]
            total += pot
            k += 1
        return total
    if attack == "beam":
        k = twins(cfg, level)
        extra = 0 if k == 1 else 1 if k == 2 else 10 ** 6
        f = c.get("pierceFalloff", 0.75)
        # monsters right behind the target on its line: only when they walk closer together than they're wide
        behind = min(others, extra) if spacing <= 2 * 2.4 + 2 else 0
        return sum(f ** i for i in range(int(behind) + 1))
    return 1.0


def _in_spans(x: float, spans: list) -> bool:
    return any(a <= x <= b for a, b in spans)


def _stream_in_spans(t: float, speed: float, interval: float, count: int, spans: list, ok, limit: int) -> list:
    """Monsters of the stream (monster i at road distance speed x (t - i x interval)) inside any span at time t,
    furthest along first, keeping those ok(i) is true for, at most `limit`. Each span holds a consecutive run of
    the stream, so this is arithmetic per span, not a scan over every monster."""
    found = set()
    for a, b in spans:
        lo = max(0, math.ceil((t - b / speed) / interval - 1e-9))
        hi = min(count - 1, math.floor((t - max(a, 0.0) / speed) / interval + 1e-9))
        for i in range(lo, hi + 1):
            x = speed * (t - i * interval)
            if x >= 0 and a <= x <= b:
                found.add(i)
    out = []
    for i in sorted(found):
        if ok(i):
            out.append(i)
            if len(out) >= limit:
                break
    return out


def poison_timeline(spans: list, speed: float, count: int, interval: float, reload_s: float, weapons: int,
                    dot: float, seconds: float, hp: float, travel: float = 0.0, road_end: float | None = None) -> dict:
    """Plague/Slime against a stream, worked out shot by shot (owner: fix the poison formulas). Monster i is at road
    distance speed x (t - i x interval). Every reload the tower shoots the monster furthest along in range (extra
    weapons take the next ones); the hit lands `travel` s later and poisons it for `seconds` (a hit on a poisoned
    monster restarts the clock, it doesn't stack); poison does `dot` per second until the monster's `hp` is gone or it
    reaches the castle at `road_end` (poison on a monster that got through does nothing)."""
    gone = [(road_end / speed + i * interval) if road_end else float("inf") for i in range(count)]
    done = [0.0] * count  # poison damage from finished poisonings
    cur = [None] * count  # current poisoning [start, end]
    first_out = max(b for _, b in spans) / speed + (count - 1) * interval
    hits, t, guard = 0, 0.0, 0
    entries = sorted(a / speed + i * interval for a, _ in spans for i in range(count))

    def alive(i, now):
        c = cur[i]
        so_far = done[i] + (dot * (min(now, c[1]) - c[0]) if c and now > c[0] else 0.0)
        return so_far < hp

    while t <= first_out and guard < 50000:
        guard += 1
        targets = _stream_in_spans(t, speed, interval, count, spans, lambda i: alive(i, t), weapons)
        if not targets:  # idle until the next monster walks in (the tower is loaded by then)
            later = [e for e in entries if e > t + 1e-9]
            if not later:
                break
            t = later[0]
            continue
        for i in targets[:weapons]:  # furthest along = lowest index among those in range
            h = t + travel
            c = cur[i]
            if c and h <= c[1]:
                done[i] += dot * (h - c[0])
            elif c:
                done[i] += dot * (c[1] - c[0])
            cur[i] = [h, h + seconds]
            hits += 1
        t += reload_s
    total = poisoned = 0
    for i in range(count):
        d = done[i] + (dot * max(0.0, min(cur[i][1], gone[i]) - cur[i][0]) if cur[i] else 0.0)
        poisoned += 1 if cur[i] else 0
        total += min(d, hp)
    return {"damage": total, "hits": hits, "poisoned": poisoned}


SELF_SLOW = {"ice": "chillFactor", "slime": "slowFactor"}


def group_interval(wave: dict, group: dict) -> float:
    """Seconds between the monsters of one group: its own spacing when it has spawn offsets, else the wave's."""
    offs = group.get("offsets")
    if offs and len(offs) > 1:
        return (max(offs) - min(offs)) / (len(offs) - 1)
    return float(wave.get("spawnInterval", 0.5))


def wave_damage(cfg: dict, ttype: str, level: int, monster: str, count: int, hp: float, spans: list,
                spawn_interval: float, slow: float = 1.0, oiled: bool = False, armor_hp: float | None = None,
                road_end: float | None = None) -> dict:
    """Expected damage one tower does to a wave of `count` monsters (max health `hp` each) walking past it, from the
    road stretches it covers (`spans`, road distances; one per pass) and the spawn interval."""
    mc = cfg["monsters"][monster]
    own = SELF_SLOW.get(ttype)
    if own:  # Ice and Slime slow what they hit: it stays in their range longer
        slow = min(slow, cfg["towers"][ttype][own])
    speed = mc["speed"] * slow
    per_monster = sum(b - a for a, b in spans) / speed  # seconds each monster spends in range
    busy = engaged(spans, speed, count, spawn_interval)  # seconds with something to shoot at
    crowd = max(1.0, min(count, count * per_monster / max(busy, 1e-6)))  # in range at once, on average
    spacing = speed * spawn_interval
    lead = per_monster if crowd <= 1.05 else max(spawn_interval, min(per_monster, busy / count))  # time on one target
    r = dps(cfg, ttype, level, monster, hp, slow, oiled, in_range=lead, armor_hp=armor_hp)
    targets = reach(cfg, ttype, level, spacing, crowd)
    c = cfg["towers"][ttype]
    if c["attack"] in ("plague", "slime"):
        rng = c["range"] * (1 + cfg["upgrade"]["rangePerLevel"] * (level - 1))
        shot_speed = max(c.get("projectileSpeed", 1e9), 1.5 * speed)  # homing shots outrun their target
        secs = c["seconds"] if c["attack"] == "plague" else c["dotSeconds"]
        pt = poison_timeline(spans, speed, count, spawn_interval, reload(cfg, c["interval"]), twins(cfg, level),
                             r.dot, secs, hp, travel=0.5 * rng / shot_speed, road_end=road_end)
        damage = pt["damage"]
        if c["attack"] == "slime":
            damage += r.per_hit * r.lands * r.through * pt["hits"]
        else:
            damage *= targets  # spread to monsters walking within spreadRadius
    elif c["attack"] == "flame":
        damage = (r.direct + r.dot) * busy * targets + r.dot * c["burnSeconds"] * count
    else:
        damage = r.direct * busy * targets
    damage = min(damage, count * hp)
    return {"rate": r, "targets": targets, "crowd": crowd, "engaged": busy, "per_monster": per_monster,
            "damage": damage, "share_of_health": damage / (count * hp) if hp else 0.0}


# ------------------------------------------------------------------------------ slows and the towers that use them
SLOW_KEYS = {"ice": ("chillFactor", "chillSeconds"), "slime": ("slowFactor", "slowSeconds"), "oil": ("oilSlow", "oiledSeconds")}


def _merge(spans):
    out = []
    for a, b in sorted(spans):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [tuple(x) for x in out]


def _overlap(a: list, b: list) -> list:
    out = []
    for a0, a1 in a:
        for b0, b1 in b:
            lo, hi = max(a0, b0), min(a1, b1)
            if hi > lo:
                out.append((lo, hi))
    return _merge(out)


def slowed_road(cfg: dict, slow_type: str, spans: list, monster: str = "grunt", level: int = 1) -> list:
    """Road a monster walks slowed because of this tower: its range, plus the stretch after it while the chill or
    slime wears off (linger seconds at the slowed speed)."""
    fk, sk = SLOW_KEYS[slow_type]
    c = cfg["towers"][slow_type]
    secs = chill_seconds(cfg, level) if slow_type == "ice" else c.get(sk, 0)
    linger = cfg["monsters"][monster]["speed"] * c[fk] * secs
    if slow_type == "oil":
        linger = 0.0  # oil slows while standing in the slick (the slicks sit inside its range)
    return _merge([(a, b + linger) for a, b in spans])


def slow_use(cfg: dict, slow: tuple, damage_towers: list, monster: str = "grunt", hp: float | None = None) -> dict:
    """How well a slow is used (owner, 2026-11-30). slow = (type, level, spans); damage_towers = [(type, level, spans)].
    For one monster walking past: seconds it spends slowed, the share of that time some damage tower can reach it,
    and the extra damage the slow buys (each tower's dps x the extra seconds it gets on that monster)."""
    st_, lv, spans = slow
    fk, _ = SLOW_KEYS[st_]
    f = cfg["towers"][st_][fk]
    speed = cfg["monsters"][monster]["speed"]
    road = slowed_road(cfg, st_, spans, monster, lv)
    slowed_len = sum(b - a for a, b in road)
    slowed_secs = slowed_len / (speed * f)
    extra_per_unit = 1 / (speed * f) - 1 / speed  # extra seconds per unit of slowed road
    covered = _merge([x for _, _, sp in damage_towers for x in _overlap(road, sp)])
    used_len = sum(b - a for a, b in covered)
    per_tower = []
    gained = 0.0
    for t, tl, sp in damage_towers:
        ov = sum(b - a for a, b in _overlap(road, sp))
        extra = ov * extra_per_unit
        r = dps(cfg, t, tl, monster, hp, slow=f)
        per_tower.append({"tower": t, "level": tl, "extra_seconds": round(extra, 2),
                          "extra_damage": round(extra * r.single), "share_of_its_range": round(
                              ov / max(sum(b - a for a, b in sp), 1e-9), 2)})
        gained += extra * r.single
    return {"slow": st_, "level": lv, "factor": f, "slowed_seconds": round(slowed_secs, 2),
            "used_share": round(used_len / slowed_len, 2) if slowed_len else 0.0,
            "wasted_seconds": round((slowed_len - used_len) / (speed * f), 2),
            "extra_damage_per_monster": round(gained), "towers": per_tower}

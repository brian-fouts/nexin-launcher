"""The formulas of Nexin Nebula, over the numbers in nebula_data.py. The first half is what the game runs (flight,
damage, gold); the second half is Balance v1's model (docs/arcade/nexin-nebula.md): hit chance, time to kill, duels,
breaking the station and the economy, all closed form, evaluated by quadrature. Nothing here is simulated."""
import functools
import math

from . import nebula_data as D
from .nebula_wrap import hit


# ================================================================================================ the game's formulas
def fly(vx: float, vy: float, mx: float, my: float, thrust: float, top: float, dt: float) -> tuple:
    """One tick of flight: the new velocity (the position then moves by it). (mx, my): thrust, a unit vector or shorter,
    0 = drifting. You keep your speed but for a slight friction; thrust can't push past the top speed, and a ship
    thrown faster than that (a Shockwave) only slows by friction or by thrusting back. `nebulaFlight` in the browser
    replays exactly this (P1, P3)."""
    keep = math.exp(-D.FRICTION * dt)
    if mx == 0 and my == 0:
        return vx * keep, vy * keep
    nx, ny = vx + mx * thrust * dt, vy + my * thrust * dt
    was, now = math.hypot(vx, vy), math.hypot(nx, ny)
    most = max(top, was * keep)
    if now > most:
        nx, ny = nx * most / now, ny * most / now
    return nx, ny


def thrust_of(cls: str, engine: int) -> float:
    return D.CLASSES[cls]["thrust"] * (1 + D.ENGINE_THRUST[engine])


def top_of(cls: str, engine: int) -> float:
    return D.CLASSES[cls]["top"] * (1 + D.ENGINE_TOP[engine])


def shield_of(cls: str, step: int) -> float:
    return D.CLASSES[cls]["hull"] * D.SHIELD[step]


def armored(dmg: float, cls: str, pierce: bool) -> float:
    return dmg if pierce else dmg * (1 - D.CLASSES[cls]["armor"])


def shot_at(weapon: str, charge: float = 1.0) -> dict:
    """The shot a gun fires at this charge (0..1): grows evenly from the gun named in `from` to its own numbers."""
    w = D.WEAPONS[weapon]
    if "from" not in w or charge >= 1:
        return w
    a = D.WEAPONS[w["from"]]
    return {**w, **{k: a[k] + (w[k] - a[k]) * charge for k in ("dmg", "speed", "range", "r", "blast")}}


def reload_of(weapon: str) -> float:
    """Seconds from a shot until the next one may start (to charge)."""
    w = D.WEAPONS[weapon]
    return 1 / w["rate"] - w.get("charge", 0.0)


def streak_bonus(weapon: str, hits: int) -> float:
    """The needle gun: `hits` = hits in a row on this ship before this one."""
    w = D.WEAPONS[weapon]
    return min(w["streak_max"], 1 + w["streak"] * hits) if "streak" in w else 1.0


def heat_bonus(weapon: str, seconds: float) -> float:
    w = D.WEAPONS[weapon]
    return min(w["heat_max"], 1 + w["heat"] * seconds) if "heat" in w else 1.0


def blast_share(gap: float, r: float, blast: float) -> float:
    """The share of the damage a blast does. `gap`: from the shot's center to the hull. 50% when the shot touches it
    (gap = r), evenly down to 15% at gap = blast, nothing past it."""
    if gap > blast:
        return 0.0
    k = max(0.0, gap - r) / (blast - r)
    return D.BLAST_NEAR - (D.BLAST_NEAR - D.BLAST_FAR) * k


def shove_speed(weapon: str, gap: float, blast: float) -> float:
    near, far = D.WEAPONS[weapon]["shove"]
    return near - (near - far) * min(1.0, max(0.0, gap) / blast)


def shove_distance(cls: str, speed: float, engine: int = 0) -> float:
    return speed ** 2 / (2 * thrust_of(cls, engine))


def capsule_hit(u: float, v: float, du: float, dv: float, a: float, b: float, r: float) -> float | None:
    """How far along (0..1) a point moving from (u, v) by (du, dv) first touches the capsule of radius r around the
    line from (a, 0) to (b, 0). None = never. (An arm of the station, seen along its own axis.)"""
    n = min(max(u, a), b)
    if (u - n) ** 2 + v * v <= r * r:
        return 0.0
    best = None
    for t in (hit(u - a, v, du, dv, r), hit(u - b, v, du, dv, r)):
        if t is not None and (best is None or t < best):
            best = t
    if dv:
        t = ((-r if v < 0 else r) - v) / dv  # the straight side facing the point
        if 0 <= t <= 1 and a <= u + du * t <= b and (best is None or t < best):
            best = t
    return best


def capsule_gap(u: float, v: float, a: float, b: float, r: float) -> float:
    return math.hypot(u - min(max(u, a), b), v) - r


def station_growth(seconds: float) -> float:
    return min(D.STATION_GROWTH_MAX, 1 + D.STATION_GROWTH * seconds / 60)


def station_parts(teams: int, seconds: float = 0.0) -> tuple:
    """(health of one arm, of the orb) when whole."""
    total = D.STATION_HP * D.SHIPS / teams * station_growth(seconds)
    return total / 2 / len(D.ARM_ANGLES), total / 2


def kill_gold(streak: int, survived: float, repeats: int = 0) -> int:
    """What a kill pays: base + streak part + survival part. `repeats`: this killer's kills of this victim in the last
    3 minutes; from the third kill the base is small."""
    base = D.KILL_BASE_REPEAT if repeats >= D.REPEAT_AFTER else D.KILL_BASE
    return base + bounty_extra(streak, survived)


def bounty_extra(streak: int, survived: float) -> int:
    return min(D.KILL_STREAK_MAX, D.KILL_STREAK * streak) + \
        min(D.KILL_SURVIVED_MAX, max(0, int(survived) - D.KILL_SURVIVED_FREE))


def capture_gold(held: float) -> int:
    """To everyone who sat on it; `held`: seconds its last owner held it."""
    return min(D.CAPTURE_MAX, int(D.CAPTURE_GOLD + D.CAPTURE_PER_MIN * held / 60))


def behind_gold(score: list, team: int, hulls: bool = False) -> int:
    """Gold a second more for everyone on a team that is behind on kills; sooner, and more of it, with all hulls on."""
    per, most = (D.BEHIND_KILLS_HULLS, D.BEHIND_MAX_HULLS) if hulls else (D.BEHIND_KILLS, D.BEHIND_MAX)
    return min(most, (max(score) - score[team]) // per)


def catch_up(seconds: float) -> float:
    return D.GOLD_START + D.INCOME * seconds


# ================================================================================================ Balance v1's model
WORKING = 0.6  # of the range
ERR = math.tan(math.radians(D.AIM_SPREAD))
RESPAWN_PLUS_LIFE = 129.0  # s, section 5


def _phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def dodge(a: float, v: float, t: float) -> float:
    return 0.5 * a * t * t if a * t <= v else v * t - v * v / (2 * a)


def flight_time(weapon: str, d: float) -> float:
    w = D.WEAPONS[weapon]
    if not w["speed"]:
        return 0.0
    if "accel" not in w:
        return d / w["speed"]
    v0, a, vm = w["speed"], w["accel"], w["top"]
    ta = (vm - v0) / a
    da = v0 * ta + a * ta * ta / 2
    return (math.sqrt(v0 * v0 + 2 * a * d) - v0) / a if d <= da else ta + (d - da) / vm


@functools.lru_cache(None)
def hit_chance(weapon: str, cls: str, engine: int = 0, n: int = 80) -> tuple:
    """(chance of a direct hit, expected share of the damage done by near misses) at the gun's working range."""
    w = D.WEAPONS[weapon]
    d = w["range"] * WORKING
    m, s = dodge(thrust_of(cls, engine), top_of(cls, engine), flight_time(weapon, d)), d * ERR
    big = D.CLASSES[cls]["r"] + w["r"]
    # a missile only bursts on what it hits; the Remote warhead is set off next to a dodging ship
    reach = 0 if w["kind"] == "missile" and not w.get("remote") else max(0, w.get("blast", 0) - w["r"])
    p = blast = 0.0
    for i in range(n):
        u = (-1 + (2 * i + 1) / n) * m
        p += (_phi((big - u) / s) - _phi((-big - u) / s)) / n
        for k in range(10 if reach else 0):
            g0, g1 = reach * k / 10, reach * (k + 1) / 10
            share = D.BLAST_NEAR - (D.BLAST_NEAR - D.BLAST_FAR) * (k + 0.5) / 10
            blast += share * (_phi((big + g1 - u) / s) - _phi((big + g0 - u) / s)
                              + _phi((-big - g0 - u) / s) - _phi((-big - g1 - u) / s)) / n
    return p, blast


@functools.lru_cache(None)
def time_to_kill(weapon: str, cls: str, engine: int = 0, shield: int = 0) -> float:
    w, c = D.WEAPONS[weapon], D.CLASSES[cls]
    hull = c["hull"] * (1 + D.SHIELD[shield]) / (1 if w.get("pierce") else 1 - c["armor"])
    p, blast = hit_chance(weapon, cls, engine)
    base = w["dmg"] * w["rate"] * (p + blast)
    if "streak" in w:  # the k-th hit in a row happens p^k of the time
        steps = round((w["streak_max"] - 1) / w["streak"])
        return hull / base / (1 + w["streak"] * sum(p ** i for i in range(1, steps + 1)))
    if "heat" in w:  # heats while on the ship, cools while off it
        g, t = w["heat"] * max(0.0, 2 * p - 1), 5.0
        full = (w["heat_max"] - 1) / g if g else math.inf
        for _ in range(50):
            mean = 1 + g * t / 2 if t < full else (full * (1 + w["heat_max"]) / 2 + (t - full) * w["heat_max"]) / t
            t = hull / base / mean
        return t
    return hull / base


def gun(cls: str, upgraded: int) -> str:
    return D.CLASSES[cls]["guns"][upgraded]


# a build = (class, upgraded gun 0/1, engine step, shield step)
def build_price(b: tuple) -> int:
    cls, up, engine, shield = b
    return D.CLASSES[cls]["price"] + up * D.WEAPONS[gun(cls, 1)]["price"] + sum(D.PART_PRICES[:engine]) + \
        sum(D.PART_PRICES[:shield])


def duel(x: tuple, y: tuple) -> float:
    """Above 1: x kills y sooner than y kills x."""
    return time_to_kill(gun(y[0], y[1]), x[0], x[2], x[3]) / time_to_kill(gun(x[0], x[1]), y[0], y[2], y[3])


def builds(gold: float) -> list:
    steps = range(D.PART_STEPS + 1)
    return [b for c in D.CLASSES for up in (0, 1) for e in steps for s in steps if build_price(b := (c, up, e, s)) <= gold]


def _score(b: tuple, field: list) -> float:
    return sum(math.log(duel(b, y)) for y in field) / len(field)


@functools.lru_cache(None)
def duel_table(gold: int) -> dict:
    """Class -> average duel ratio of its best build against every class's best build for this gold."""
    field, best = [(D.START_CLASS, 0, 0, 0)], {}
    for _ in range(4):
        best = {}
        for b in builds(gold):
            s = _score(b, field)
            if b[0] not in best or s > best[b[0]][0]:
                best[b[0]] = (s, b)
        field = [b for _, b in best.values()]
    return {c: math.exp(s) for c, (s, _) in best.items()}


def station_dps(weapon: str) -> float:
    w = D.WEAPONS[weapon]
    return w["dmg"] * w["rate"] * w.get("station", 1.0)


def break_time(cls: str, attackers: int, teams: int, minutes: float = 0.0, upgraded: int = 0) -> float:
    """Nobody home."""
    arm, orb = station_parts(teams, minutes * 60)
    return (arm * len(D.ARM_ANGLES) + orb) / (attackers * station_dps(gun(cls, upgraded)))


def assaults(cls: str, attackers: int, defenders: int, teams: int, *, upgraded: int = 0, parts: int = 0,
             minutes: float = 0.0, shelter: bool = True) -> float:
    """Full assaults needed against this many sheltering defenders flying the same ship: station health / S (1 + p) A^2 E /
    (2 (N d + 6))."""
    w = gun(cls, upgraded)
    c = D.CLASSES[cls]
    e = c["hull"] * (1 + D.SHIELD[parts]) / (1 - c["armor"])
    d = e / time_to_kill(w, cls, parts, parts)
    p = hit_chance(w, cls, parts)[0] if shelter else 0.0
    arm, orb = station_parts(teams, minutes * 60)
    guns = D.ARM_GUN["dmg"] * D.ARM_GUN["rate"] / 2
    one = station_dps(w) * (1 + p) * attackers ** 2 * e / (2 * (defenders * d + guns))
    return (arm * len(D.ARM_ANGLES) + orb) / one


# the income table's rows, 2 x 6 (section 4): share of the match the station is held, kills and deaths against an even
# match, and gold a second from captures and from breaking the station
INCOME_ROWS = {"even": (0.40, 1.0, 1.0, 0.45), "leading": (0.60, 1.2, 0.8, 0.40), "trailing": (0.20, 0.8, 1.2, 0.45),
               "lopsided, leading": (0.80, 1.3, 0.7, 0.25), "lopsided, trailing": (0.05, 0.7, 1.3, 0.30)}
LIFE_MEDIAN, LIFE_SIGMA = 90.0, 0.8


def average_survival(median: float) -> float:
    n, out = 2000, 0.0
    for i in range(n):
        z = -5 + 10 * (i + 0.5) / n
        out += math.exp(-z * z / 2) / math.sqrt(2 * math.pi) * 10 / n * \
            min(D.KILL_SURVIVED_MAX, max(0.0, median * math.exp(LIFE_SIGMA * z) - D.KILL_SURVIVED_FREE))
    return out


@functools.lru_cache(None)
def net_income(row: str) -> float:
    hold, kills, deaths, captures = INCOME_ROWS[row]
    even = 60 / RESPAWN_PLUS_LIFE
    kills, deaths = kills * even, deaths * even
    victim = (60 / kills - D.RESPAWN) / math.exp(LIFE_SIGMA ** 2 / 2)  # the victims' median life
    pay = D.KILL_BASE + D.KILL_STREAK * deaths / kills + average_survival(victim)
    gross = D.INCOME + D.HOLD_INCOME * hold + kills / 60 * (pay + D.ASSIST) + captures
    return gross * (1 - deaths / 60 * (1 - D.DEATH_KEEP) * 70)  # 70 s of income unspent at death


def gold_at(row: str, minutes: float) -> float:
    return D.GOLD_START + net_income(row) * 60 * minutes


def power_gap(ahead: str, behind: str, minutes: float) -> float:
    field = [(c, 1 if minutes > 5 else 0, 1, 1) for c in D.CLASSES]
    x, y = (max(builds(gold_at(r, minutes)), key=lambda b: _score(b, field)) for r in (ahead, behind))
    return math.exp(_score(x, field) - _score(y, field))


def peak_shots() -> int:
    """The most shots that can be in the air at once: every ship on the busiest gun, plus the arm guns (T7)."""
    def alive(rate, speed, reach):
        return math.ceil(rate * reach / speed) + 1
    ship = max(alive(w["rate"] if "from" not in w else D.WEAPONS[w["from"]]["rate"], w["speed"], w["range"])
               for w in D.WEAPONS.values() if w["speed"])
    g = D.ARM_GUN
    return D.SHIPS * ship + len(D.ARM_ANGLES) * alive(g["rate"], g["speed"], g["range"])

"""Blind levels: a "nice number" series, a schedule from the starting big blind, and the level for elapsed time."""
import math

_BASE = (1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80)
GROWTH = 1.5
LEVELS = 40
ANTE_FROM_LEVEL = 4  # big-blind ante from this level (1-based) when antes are on


def series(limit: int = 10 ** 12) -> list:
    out = list(_BASE)
    scale = 100
    while out[-1] < limit:
        out += [b * scale // 10 for b in _BASE if b >= 10]
        scale *= 10
    return sorted(set(out))


_SERIES = series()


def nice(x: float) -> int:
    """Nearest nice number (ties go up)."""
    best = _SERIES[0]
    for v in _SERIES:
        if abs(v - x) < abs(best - x) or (abs(v - x) == abs(best - x) and v > best):
            best = v
        if v > x * 2:
            break
    return best


def nice_floor(x: float) -> int:
    return max([v for v in _SERIES if v <= x] or [1])


def starting_big_blind(starting_chips: int, choice: str = "auto") -> int:
    pct = {"1%": 0.01, "2%": 0.02, "5%": 0.05}.get(choice)
    bb = nice(starting_chips * pct) if pct else nice(starting_chips / 75)
    return max(2, bb)


def schedule(starting_bb: int, antes: bool = False, levels: int = LEVELS) -> list:
    """[{level, sb, bb, ante}], level 1 first."""
    out, bb = [], starting_bb
    for i in range(1, levels + 1):
        out.append({"level": i, "sb": max(1, nice_floor(bb / 2)), "bb": bb,
                    "ante": bb if antes and i >= ANTE_FROM_LEVEL else 0})
        nxt = nice(bb * GROWTH)
        bb = nxt if nxt > bb else bb + 1
    return out


def level_for(elapsed_seconds: float, blind_minutes: float, levels: int = LEVELS) -> int:
    """1-based level for the time since the start (blind_minutes 0 = never rises)."""
    if not blind_minutes or blind_minutes <= 0:
        return 1
    return min(levels, 1 + int(math.floor(max(0.0, elapsed_seconds) / (blind_minutes * 60))))

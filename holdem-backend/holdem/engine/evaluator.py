"""Best five of seven. A HandValue is a tuple that compares correctly: (category, tiebreak ranks...)."""
from itertools import combinations

from .cards import rank, rank_name, suit

HIGH, PAIR, TWO_PAIR, TRIPS, STRAIGHT, FLUSH, FULL_HOUSE, QUADS, STRAIGHT_FLUSH = range(9)


def _straight_high(ranks: set) -> int | None:
    rs = set(ranks)
    if 14 in rs:
        rs.add(1)  # the wheel: A-2-3-4-5
    for hi in range(14, 4, -1):
        if all(r in rs for r in range(hi - 4, hi + 1)):
            return hi
    return None


def eval5(cards) -> tuple:
    rs = sorted((rank(c) for c in cards), reverse=True)
    flush = len({suit(c) for c in cards}) == 1
    straight = _straight_high(set(rs)) if len(set(rs)) == 5 else None
    if flush and straight:
        return (STRAIGHT_FLUSH, straight)
    counts: dict[int, int] = {}
    for r in rs:
        counts[r] = counts.get(r, 0) + 1
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    shape = [n for _, n in groups]
    order = [r for r, _ in groups]
    if shape == [4, 1]:
        return (QUADS, *order)
    if shape == [3, 2]:
        return (FULL_HOUSE, *order)
    if flush:
        return (FLUSH, *rs)
    if straight:
        return (STRAIGHT, straight)
    if shape == [3, 1, 1]:
        return (TRIPS, *order)
    if shape == [2, 2, 1]:
        return (TWO_PAIR, *order)
    if shape == [2, 1, 1, 1]:
        return (PAIR, *order)
    return (HIGH, *rs)


def best(cards) -> tuple:
    """Best value of 5–7 cards."""
    return max(eval5(c) for c in combinations(cards, 5))


def best_five(cards) -> list:
    return list(max(combinations(cards, 5), key=eval5))


def name(value: tuple) -> str:
    cat, *t = value
    n = rank_name
    if cat == STRAIGHT_FLUSH:
        return "Royal flush" if t[0] == 14 else f"Straight flush, {n(t[0])} high"
    if cat == QUADS:
        return f"Four of a kind, {n(t[0], True)}"
    if cat == FULL_HOUSE:
        return f"Full house, {n(t[0], True)} full of {n(t[1], True)}"
    if cat == FLUSH:
        return f"Flush, {n(t[0])} high"
    if cat == STRAIGHT:
        return f"Straight, {n(t[0])} high"
    if cat == TRIPS:
        return f"Three of a kind, {n(t[0], True)}"
    if cat == TWO_PAIR:
        return f"Two pair, {n(t[0], True)} and {n(t[1], True)}"
    if cat == PAIR:
        return f"Pair of {n(t[0], True)}"
    return f"High card, {n(t[0])}"

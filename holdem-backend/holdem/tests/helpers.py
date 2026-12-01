import random

from holdem.engine.cards import DECK
from holdem.engine.table import Seat, Table


def deck_for(order: list, holes: dict, board: list) -> list:
    """A deck that deals `holes` (seat -> 2 cards) and `board` (5 cards) to a hand whose order is `order`."""
    used = set(board) | {c for cs in holes.values() for c in cs}
    rest = [c for c in DECK if c not in used]
    deck = []
    for i in range(2):
        for s in order:
            deck.append(holes[s][i] if s in holes else rest.pop())
    b = list(board) + [rest.pop() for _ in range(5 - len(board))]
    deck += [rest.pop(), *b[:3], rest.pop(), b[3], rest.pop(), b[4]]
    return deck + rest


def table(stacks: list, sb=10, bb=20, ante=0, button=0) -> Table:
    seats = [Seat(i, f"id{i}", f"P{i}", st) for i, st in enumerate(stacks)]
    return Table(seats, sb=sb, bb=bb, ante=ante, button=button)


def run_out(t: Table) -> list:
    ev = []
    while t.hand.phase in ("deal", "showdown"):
        ev += t.step()
    return ev


def shuffled(seed) -> list:
    d = list(DECK)
    random.Random(seed).shuffle(d)
    return d

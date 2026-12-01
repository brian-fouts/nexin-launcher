"""Cards are two-character strings: rank (23456789TJQKA) + suit (c d h s), e.g. "Ah", "Tc"."""
RANKS = "23456789TJQKA"
SUITS = "cdhs"
SUIT_SYMBOLS = {"c": "♣", "d": "♦", "h": "♥", "s": "♠"}
RANK_NAMES = {"2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight",
              "9": "nine", "T": "ten", "J": "jack", "Q": "queen", "K": "king", "A": "ace"}
PLURAL = {"six": "sixes"}

DECK = [r + s for s in SUITS for r in RANKS]


def rank(card: str) -> int:
    """2..14"""
    return RANKS.index(card[0]) + 2


def suit(card: str) -> str:
    return card[1]


def valid(card) -> bool:
    return isinstance(card, str) and len(card) == 2 and card[0] in RANKS and card[1] in SUITS


def pretty(card: str) -> str:
    """"Ah" -> "A♥" (log lines)."""
    return ("10" if card[0] == "T" else card[0]) + SUIT_SYMBOLS[card[1]]


def rank_name(r: int, plural: bool = False) -> str:
    n = RANK_NAMES[RANKS[r - 2]]
    return PLURAL.get(n, n + "s") if plural else n

"""Main and side pots from what everyone put in, and splitting a pot between winners."""


def build(contributions: dict, live: set) -> list:
    """contributions: seat -> chips put in this hand (folded seats too); live: seats that can still win.
    Returns [{"amount", "eligible": [seats]}], main pot first. Adjacent pots with the same eligible seats merge."""
    levels = sorted({c for c in contributions.values() if c > 0})
    pots, prev = [], 0
    for lvl in levels:
        amount = sum(min(c, lvl) - min(c, prev) for c in contributions.values())
        eligible = sorted(s for s in live if contributions.get(s, 0) >= lvl)
        prev = lvl
        if amount <= 0:
            continue
        if not eligible:  # only folded chips at this level: they go to the pot below
            if pots:
                pots[-1]["amount"] += amount
                continue
            eligible = sorted(live)
        if pots and pots[-1]["eligible"] == eligible:
            pots[-1]["amount"] += amount
        else:
            pots.append({"amount": amount, "eligible": eligible})
    return pots


def split(amount: int, winners_in_order: list) -> dict:
    """Equal shares; odd chips go one each to the first winners (in order left of the button)."""
    n = len(winners_in_order)
    share, odd = divmod(amount, n)
    return {s: share + (1 if i < odd else 0) for i, s in enumerate(winners_in_order)}

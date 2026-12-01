"""Player colours. Pink is reserved (owner, R12): one friend, recognised by his names (aadam, madam, FDBelly, fat dad
belly, belly, fat dad) or anything close, always gets pink, and nobody else ever does. Keys live in data/colors.json."""
import json
import re
from pathlib import Path

CONFIG = json.loads((Path(__file__).parent / "data" / "colors.json").read_text())
PALETTE = CONFIG["palette"]
PINK = CONFIG["pink"]
WATCHER = CONFIG["watcher"]


def normalise(name: str) -> str:
    """Lowercase, letters only, repeated letters collapsed: "Fat-Dad Belly!!" -> "fatdadbely"."""
    s = re.sub(r"[^a-z]", "", (name or "").lower())
    return re.sub(r"(.)\1+", r"\1", s)


def _edits(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def pink_score(name: str) -> int | None:
    """0 = a key appears in the name; 1-2 = that many typos from a long key; None = not pink."""
    n = normalise(name)
    if not n:
        return None
    keys = [normalise(k) for k in CONFIG["pink_keys"]]
    if any(k in n for k in keys):
        return 0
    best = min((_edits(n, k) for k in keys if len(k) >= CONFIG["fuzzy_min_key_length"]), default=99)
    return best if best <= CONFIG["fuzzy_max_edits"] else None


def is_pink(name: str) -> bool:
    return pink_score(name) is not None


def assign(players: list) -> dict:
    """players: [(identity_id, name)] in seating order -> {identity_id: colour}. Deterministic: the same seating
    always gives the same colours. At most one pink: the closest match (then who sat first)."""
    scored = [(pink_score(name), i, ident) for i, (ident, name) in enumerate(players)]
    pink = min(((s, i, ident) for s, i, ident in scored if s is not None), default=None)
    out, free = {}, list(PALETTE)
    for ident, _ in players:
        if pink and ident == pink[2]:
            out[ident] = PINK
        else:
            out[ident] = free.pop(0) if free else PALETTE[len(out) % len(PALETTE)]
    return out

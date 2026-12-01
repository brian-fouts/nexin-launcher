"""Game settings on the launcher's create form (owner, R3: starting chips, how often the blinds go up, time to act;
R10: when teasing is allowed)."""
from dataclasses import dataclass

from .engine import blinds

SCHEMA = [
    {"key": "starting_chips", "type": "number", "label": "Starting chips", "min": 100, "max": 1_000_000,
     "default": 1500},
    {"key": "blind_minutes", "type": "number", "label": "Blinds go up every (minutes, 0 = never)", "min": 0,
     "max": 60, "default": 10},
    {"key": "action_seconds", "type": "number", "label": "Time to act (seconds)", "min": 5, "max": 300,
     "default": 30},
    {"key": "starting_blinds", "type": "choice", "label": "Starting big blind", "choices": ["auto", "1%", "2%", "5%"],
     "default": "auto"},
    {"key": "max_players", "type": "choice", "label": "Seats", "choices": [str(n) for n in range(2, 10)],
     "default": "9"},
    {"key": "antes", "type": "boolean", "label": "Antes (big blind ante from level 4)", "default": False},
    {"key": "tease_after_seconds", "type": "number", "label": "Tease after (seconds, 0 = no teasing)", "min": 0,
     "max": 60, "default": 5},
]
_BY_KEY = {f["key"]: f for f in SCHEMA}


@dataclass(frozen=True)
class Options:
    starting_chips: int = 1500
    blind_minutes: float = 10
    action_seconds: float = 30
    starting_blinds: str = "auto"
    max_players: int = 9
    antes: bool = False
    tease_after_seconds: float = 5

    @property
    def starting_bb(self) -> int:
        return blinds.starting_big_blind(self.starting_chips, self.starting_blinds)

    def schedule(self) -> list:
        return blinds.schedule(self.starting_bb, self.antes)

    def public(self) -> dict:
        return {"starting_chips": self.starting_chips, "blind_minutes": self.blind_minutes,
                "action_seconds": self.action_seconds, "starting_blinds": self.starting_blinds,
                "max_players": self.max_players, "antes": self.antes,
                "tease_after_seconds": self.tease_after_seconds}


def _num(key, value):
    f = _BY_KEY[key]
    try:
        v = float(value)
    except (TypeError, ValueError):
        v = f["default"]
    return min(f["max"], max(f["min"], v))


def resolve(chosen: dict | None) -> Options:
    """The matchmaker already validated the values; clamp anyway (tests, old sessions)."""
    c = chosen or {}
    sb = c.get("starting_blinds", "auto")
    mp = str(c.get("max_players", "9"))
    return Options(
        starting_chips=int(_num("starting_chips", c.get("starting_chips", 1500))),
        blind_minutes=_num("blind_minutes", c.get("blind_minutes", 10)),
        action_seconds=_num("action_seconds", c.get("action_seconds", 30)),
        starting_blinds=sb if sb in _BY_KEY["starting_blinds"]["choices"] else "auto",
        max_players=int(mp) if mp in _BY_KEY["max_players"]["choices"] else 9,
        antes=bool(c.get("antes", False)),
        tease_after_seconds=_num("tease_after_seconds", c.get("tease_after_seconds", 5)),
    )

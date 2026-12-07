"""What a game backend tells gamekit about its game: slug, launcher name, Game class, player counts and the
launcher's create-form settings. Each backend defines one SPEC (<pkg>/spec.py) and names it in settings.GAME_SPEC."""
import importlib
from dataclasses import dataclass, field


@dataclass(frozen=True)
class GameSpec:
    slug: str  # also the host: <slug>.loki-console.com, and the namespace
    name: str
    module: str  # dotted module that defines Game, e.g. "bounty.game"
    players: tuple  # (min, max) humans
    schema: list = field(default_factory=list)  # launcher create-form settings (all have defaults)

    def game_class(self):
        return importlib.import_module(self.module).Game

    def defaults(self) -> dict:
        return {f["key"]: f["default"] for f in self.schema}


def bots_field(default: int, mx: int = 7) -> dict:
    return {"key": "bots", "type": "number", "label": "Bots at the start (the host can change this in the lobby)",
            "min": 0, "max": mx, "default": default}

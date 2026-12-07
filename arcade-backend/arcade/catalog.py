"""Every game the arcade serves. Slug = URL path (arcade.loki-console.com/<slug>) and credential prefix."""
import importlib
from dataclasses import dataclass, field


@dataclass(frozen=True)
class GameSpec:
    slug: str
    name: str
    module: str  # arcade.games.<module>, which defines Game
    players: tuple  # (min, max) humans
    schema: list = field(default_factory=list)  # launcher create-form settings (all have defaults)

    def game_class(self):
        return importlib.import_module(f"arcade.games.{self.module}").Game

    @property
    def env_prefix(self) -> str:
        return self.slug.upper().replace("-", "_")


def _bots(default: int, mx: int = 7) -> dict:
    return {"key": "bots", "type": "number", "label": "Bots at the start (the host can change this in the lobby)",
            "min": 0, "max": mx, "default": default}


_ESCAPE = [
    {"key": "difficulty", "type": "choice", "label": "Difficulty", "choices": ["easy", "normal", "hard"],
     "default": "normal"},
    {"key": "start_level", "type": "number", "label": "Starting level", "min": 1, "max": 6, "default": 1},
]

_ICE = _ESCAPE + [
    {"key": "mode", "type": "choice", "label": "Mode", "default": "co-op",
     "choices": ["co-op", "2 teams", "3 teams", "4 teams", "free for all"]},
    # owner: a race is won by finishing order (first player per team ranks the team) or by being the last one standing
    {"key": "race_win", "type": "choice", "label": "Race won by", "default": "finish order",
     "choices": ["finish order", "last standing"]},
]

GAMES = {g.slug: g for g in [
    GameSpec("bounty-hunters", "Bounty Hunters", "bounty", (1, 8), [
        _bots(3),
        {"key": "kill_limit", "type": "number", "label": "Points to win", "min": 5, "max": 50, "default": 15},
    ]),
    GameSpec("chonk-sticks", "Chonk Sticks", "chonk", (1, 10), [
        _bots(3, 9),
        {"key": "kill_limit", "type": "number", "label": "Team kills to win", "min": 5, "max": 50, "default": 15},
        {"key": "bounce", "type": "boolean", "label": "Hooks bounce off walls", "default": True},
    ]),
    GameSpec("castle-squabble", "Castle Squabble", "castle", (1, 8), [
        _bots(1),
        {"key": "starting_gold", "type": "number", "label": "Starting gold", "min": 100, "max": 2000,
         "default": 300},
    ]),
    GameSpec("bling-my-grunt", "Bling My Grunt", "bling", (1, 8), [
        _bots(3),
        {"key": "time_limit", "type": "number", "label": "Time limit (minutes; then most kills wins)", "min": 5,
         "max": 60, "default": 20},
    ]),
    GameSpec("ice-shenanigans", "Ice Shenanigans", "ice", (1, 8), _ICE),
    GameSpec("polar-pickup", "Polar Pickup", "polar", (1, 8), _ESCAPE),
    GameSpec("sugar-rush", "Sugar Rush Funhouse", "sugar", (1, 8), _ESCAPE),
]}

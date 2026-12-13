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
    env: str = ""  # credential prefix when it differs from the slug's (a renamed game keeps its matchmaker App)

    def game_class(self):
        return importlib.import_module(f"arcade.games.{self.module}").Game

    @property
    def env_prefix(self) -> str:
        return self.env or self.slug.upper().replace("-", "_")


def _bots(default: int, mx: int = 7) -> dict:
    return {"key": "bots", "type": "number", "label": "Bots at the start (the host can change this in the lobby)",
            "min": 0, "max": mx, "default": default}


# owner: the maze games "dont seem to have a ... max player selector": the session takes at most this many players
# (the matchmaker and the SDK read `seats`); anyone may still drop in mid-game up to that
_SEATS = {"key": "seats", "type": "number", "label": "Max players", "min": 1, "max": 8, "default": 8}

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
    # owner 2026-12-12: 2 teams of seats; players sit on either bank, the host puts bots in empty seats, Start needs
    # even teams (room.py seat grid + EVEN_TEAMS), so no bot count setting
    GameSpec("chonk-sticks", "Chonk Sticks", "chonk", (1, 10), [
        {"key": "kill_limit", "type": "number", "label": "Team kills to win", "min": 5, "max": 50, "default": 15},
        {"key": "bounce", "type": "boolean", "label": "Hooks bounce off walls", "default": True},
    ]),
    # owner: "castle fight has 2 teams, but should support up to 10 players (5 per team). it should also be possible for it
    # to be a team of players vs a team of bots the same size"
    # ... and (owner): "a 4 player game will have either 1 player and 3 bots, 2 players and 2 bots, 3 players and 1 bot, or 4
    # players and 0 bots. players may choose what side they are on ... just ask the number of players at the beginning,
    # and if the host starts before the seats are full, just fill in the unfilled seats with bots": `seats` caps the
    # session (matchmaker + SDK), players pick a side in the lobby, the game fills empty seats with bots
    GameSpec("castle-squabble", "Castle Squabble", "castle", (1, 10), [
        {"key": "seats", "type": "number", "label": "Seats (players pick a side; seats nobody takes are bots)", "min": 2, "max": 10, "default": 4},
        {"key": "starting_gold", "type": "number", "label": "Starting gold", "min": 100, "max": 2000,
         "default": 300},
        # owner 2026-12-10: "a max play time (configurable in the launch screen). probably like 20 minutes, and after
        # that the game ends in a draw"
        {"key": "time_limit", "type": "number", "label": "Time limit (minutes; then the game is a draw)", "min": 5,
         "max": 60, "default": 20},
    ]),
    GameSpec("bling-my-grunt", "Bling My Grunt", "bling", (1, 8), [
        _bots(3),
        {"key": "time_limit", "type": "number", "label": "Time limit (minutes; then most kills wins)", "min": 5,
         "max": 60, "default": 20},
    ]),
    # 2026-12-11 (owner's brief): team capture-the-flag shooter with real heights, played by the Gunner; 2-12 players
    # in two teams, the host fills seats with bots; timed (5-25 min, default 10), mercy at 3 captures ahead. The lobby is
    # a seat grid (room.py TEAM_SEATS): players sit where they like, the host puts bots in specific seats, so no bot count
    GameSpec("capture-the-flag", "Capture the Flag", "flintlock", (1, 12), [
        {"key": "arena", "type": "choice", "label": "Arena", "choices": ["Quarry", "Old Fort", "random"],
         "default": "Quarry"},
        {"key": "time_limit", "type": "number", "label": "Time limit (minutes; most captures wins, a tie goes to sudden death)",
         "min": 5, "max": 25, "default": 10},
    ], env="FLINTLOCK_FLAGS"),  # renamed from Flintlock Flags (owner 2026-12-11): same matchmaker App
    # 2026-12-12 (docs/arcade/skimmer-skirmish.md): team skiff capture the flag in the ARC genre, 2 teams of 6 seats
    # (the Flintlock seat grid: players sit, the host seats bots). The mode setting arrives with Switches (step 12);
    # bad values fall back to these defaults server side (skimmer.settings_ok, S3). No time limit setting: every match is
    # 10 minutes, most captures wins (owner rule 26)
    GameSpec("skimmer-skirmish", "Skimmer Skirmish", "skimmer", (1, 12), [
        {"key": "mode", "type": "choice", "label": "Mode (deathmatch: every ship for itself, first to the kill limit)",
         "choices": ["capture the flag", "deathmatch"], "default": "capture the flag"},
        {"key": "arena", "type": "choice", "label": "Arena", "choices": ["Orbital Yards", "Relay Station", "random"],
         "default": "Orbital Yards"},
        {"key": "neutral", "type": "boolean", "label": "Neutral flag (on arenas with a neutral flag stand: scores 1 at your stand)",
         "default": False},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
        {"key": "respawn_wait", "type": "number", "label": "Respawn wait (seconds in the holding pen)",
         "min": 0, "max": 30, "default": 5},
    ]),
    GameSpec("ice-shenanigans", "Ice Shenanigans", "ice", (1, 8), _ICE + [_SEATS]),
    GameSpec("polar-pickup", "Polar Pickup", "polar", (1, 8), _ESCAPE + [_SEATS]),
    GameSpec("sugar-rush", "Shroom World", "sugar", (1, 8), _ESCAPE + [_SEATS]),
]}

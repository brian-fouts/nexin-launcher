"""Every game the arcade serves. Slug = URL path (arcade.loki-console.com/<slug>) and credential prefix."""
import importlib
from dataclasses import dataclass, field

from .games import siege_map


@dataclass(frozen=True)
class GameSpec:
    slug: str
    name: str
    module: str  # arcade.games.<module>, which defines Game
    players: tuple  # (min, max) humans
    # launcher create-form settings (all have defaults). The form is a table, label left and value right (feedback
    # d22db96f): `label` is a short name with no parenthesis, `unit` stands after a number, `help` is the tooltip,
    # `zero` says in a word or two what 0 means
    schema: list = field(default_factory=list)
    env: str = ""  # credential prefix when it differs from the slug's (a renamed game keeps its matchmaker App)
    # launcher lobby (docs/matchmaker-spec.md §13): the seats the matchmaker's lobby fills before the game is launched
    # with that lineup (keys: matchmaker api/v2/layouts.py). `layout_by_setting` picks a layout per value of one choice
    # setting (Skimmer mode). roster_locked=False (owner Q1: the co-op mazes and Bounty Hunters): they open the same
    # lobby (feedback 2026-12-17 step 3, owner: every multiplayer game but Tower Defense) and players still drop in
    # mid-game after Start; every other game plays only its lobby roster.
    lobby: dict | None = None
    layout_by_setting: dict | None = None
    roster_locked: bool = True
    # "unlocked" (Nexin Nebula only): a leaver's seat frees up, for the whole match (SDK, matchmaker registry.py and
    # room.py `order`). "locked": whoever joined keeps their seat until the end, as every other game does.
    roster: str = "locked"

    def game_class(self):
        return importlib.import_module(f"arcade.games.{self.module}").Game

    @property
    def env_prefix(self) -> str:
        return self.env or self.slug.upper().replace("-", "_")


# Nexin Siege's co-op map: only with SIEGE_HUNT=1 in the environment until its page is there (docs/tech/nexin-siege.md, "Bug Hunt H1 as built")
SIEGE_PEOPLE = (1, 12)  # what the lobby lets in, on either map
HUNT_MAP = f"The Diggings (co-op, {SIEGE_PEOPLE[0]} to {SIEGE_PEOPLE[1]})"
_HUNT_MAPS = [HUNT_MAP] if siege_map.HUNT else []
_MAP_HELP = {"help": "Cinder Basin: teams fight each other over flags.\nThe Diggings: everybody is on one side against creatures. Destroy their nest, then keep them off your generator."} if _HUNT_MAPS else {}
_FLAGS_ONLY = " Not for The Diggings." if _HUNT_MAPS else ""
_HUNT_BOTS = [{"key": "bots", "type": "choice", "label": "Bots in The Diggings", "choices": ["auto", *map(str, range(13))], "default": "auto",
               "help": "Bots fight on your side. Auto: they fill it up to 4 soldiers."}] if _HUNT_MAPS else []


def _bots(default: int, mx: int = 7) -> dict:
    return {"key": "bots", "type": "number", "label": "Bots", "min": 0, "max": mx, "default": default,
            "help": "Bots in the game at the start. The host can change this in the lobby."}


def _grid(teams, per_team: int, **rules) -> dict:
    """A seat grid: players sit on a team, the host puts bots in specific seats."""
    return {"teams": list(teams), "seats": len(teams) * per_team, "bots": "seat",
            "bots_max": len(teams) * per_team - 1, **rules}


# squads of people who came together, no bots to seat
def _squads(n: int, size: int) -> dict:
    return {"teams": [f"Squad {i + 1}" for i in range(n)], "seats": n * size, "bots": "none"}


# one list of seats and a bots count (bots take the open seats at Start, at most seats - 1: someone has to play)
def _list(seats: int, name: str = "Players") -> dict:
    return {"teams": [name], "seats": seats, "bots": "count", "bots_max": seats - 1}


# the co-op mazes: a list of "Max players" seats, no bots, Start with 1+ human (a solo maze, seats 1, skips the lobby);
# non-roster-locked: drop-ins fill the rest mid-game
_MAZE = {"teams": ["Players"], "seats_setting": "seats", "bots": "none"}


# owner: the maze games "dont seem to have a ... max player selector": the session takes at most this many players
# (the matchmaker and the SDK read `seats`); anyone may still drop in mid-game up to that
_SEATS = {"key": "seats", "type": "number", "label": "Max players", "min": 1, "max": 8, "default": 8}

_ESCAPE = [
    {"key": "difficulty", "type": "choice", "label": "Difficulty", "choices": ["easy", "normal", "hard"],
     "default": "normal"},
    {"key": "start_level", "type": "number", "label": "Starting level", "min": 1, "max": 6, "default": 1},
]

# brief 2026-12-17 (docs/arcade/ice-shenanigans.md): Ice has 9 levels, one new thing each (levels.ICE_LEVELS)
ICE_LEVEL_COUNT = 9
_ICE = [_ESCAPE[0], {**_ESCAPE[1], "max": ICE_LEVEL_COUNT}] + [
    {"key": "mode", "type": "choice", "label": "Mode", "default": "co-op",
     "choices": ["co-op", "2 teams", "3 teams", "4 teams", "free for all"]},
    # owner: a race is won by finishing order (first player per team ranks the team) or by being the last one standing
    {"key": "race_win", "type": "choice", "label": "Race won by", "default": "finish order",
     "choices": ["finish order", "last standing"]},
]

GAMES = {g.slug: g for g in [
    # a list of 8 Hunters and the host's bots count (at most 8 - seated humans, the matchmaker enforces it); the form's
    # Bots is the lobby default. Non-roster-locked (owner Q1): a human dropping in at 8 sends a bot home
    GameSpec("bounty-hunters", "Bounty Hunters", "bounty", (1, 8), [
        _bots(3),
        {"key": "kill_limit", "type": "number", "label": "Points to win", "min": 5, "max": 50, "default": 15},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
    ], lobby=_list(8, "Hunters"), roster_locked=False),
    # owner 2026-12-12: 2 teams of seats; players sit on either bank, the host puts bots in empty seats, Start needs
    # even teams (room.py seat grid + EVEN_TEAMS), so no bot count setting
    GameSpec("chonk-sticks", "Chonk Sticks", "chonk", (1, 10), [
        # owner 2026-12-13: 0 = the default, 10 + 10 x team size (1v1 20 ... 5v5 60; chonk.py Game.limit)
        {"key": "kill_limit", "type": "number", "label": "Team kills to win", "min": 0, "max": 100, "default": 0,
         "zero": "auto", "help": "0 picks it by team size: 10, plus 10 for each seat on a side."},
    ], lobby=_grid(("Left bank", "Right bank"), 5, even_teams=True)),
    # owner: "castle fight has 2 teams, but should support up to 10 players (5 per team). it should also be possible for it
    # to be a team of players vs a team of bots the same size"
    # ... and (owner): "a 4 player game will have either 1 player and 3 bots, 2 players and 2 bots, 3 players and 1 bot, or 4
    # players and 0 bots. players may choose what side they are on ... just ask the number of players at the beginning,
    # and if the host starts before the seats are full, just fill in the unfilled seats with bots"
    # owner 2026-12-19 (0a5e6e7b): "filling with bots doesn't match other games. i need to assign bots to seats / we are
    # limited to 2 people per game for some reason": the Capture the Flag seat grid, 5 a side, the host seats bots by
    # hand; no `seats` setting and no auto-fill (uneven sides are the host's choice, no compensation); Start needs a
    # player or a bot on each side (every_team); the creator may still stand up and watch the bots they seated
    GameSpec("castle-squabble", "Castle Squabble", "castle", (1, 10), [
        {"key": "starting_gold", "type": "number", "label": "Starting gold", "min": 100, "max": 2000,
         "default": 300},
        # owner 2026-12-10: "a max play time (configurable in the launch screen). probably like 20 minutes, and after
        # that the game ends in a draw"
        {"key": "time_limit", "type": "number", "label": "Time limit", "unit": "minutes", "min": 5,
         "max": 60, "default": 20, "help": "When time runs out, the game is a draw."},
    ], lobby=_grid(("West", "East"), 5, every_team=True, watch_bots=True)),
    GameSpec("bling-my-grunt", "Bling My Grunt", "bling", (1, 8), [
        _bots(3),
        {"key": "time_limit", "type": "number", "label": "Time limit", "unit": "minutes", "min": 5,
         "max": 60, "default": 20, "help": "When time runs out, most kills wins."},
    ], lobby=_list(8)),
    # 2026-12-11 (owner's brief): team capture-the-flag shooter with real heights, played by the Gunner; 2-12 players
    # in two teams, the host fills seats with bots; timed (5-25 min, default 10), always to the clock. The lobby is
    # a seat grid (room.py TEAM_SEATS): players sit where they like, the host puts bots in specific seats, so no bot count
    GameSpec("capture-the-flag", "Capture the Flag", "flintlock", (1, 12), [
        {"key": "arena", "type": "choice", "label": "Arena", "choices": ["Quarry", "Old Fort", "random"],
         "default": "Quarry"},
        {"key": "time_limit", "type": "number", "label": "Time limit", "unit": "minutes",
         "min": 5, "max": 25, "default": 10, "help": "Most captures wins. A tie goes to sudden death."},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
    # renamed from Flintlock Flags (owner 2026-12-11): same matchmaker App
    ], env="FLINTLOCK_FLAGS", lobby=_grid(("Red", "Green"), 6, fill_button=True)),
    # 2026-12-12 (docs/arcade/skimmer-skirmish.md): team skiff capture the flag in the ARC genre, 2 teams of 6 seats
    # (the Flintlock seat grid: players sit, the host seats bots). Modes: capture the flag, switches, deathmatch;
    # bad values fall back to these defaults server side (skimmer.settings_ok, S3). No time limit setting: every match is
    # 10 minutes, most captures wins (owner rule 26)
    # Open work 2026-12-14 step 9: a Teams setting (2-4); 3-4 teams play the 4-way arena Spoke Station with 24 seats
    # (3 x 8, 4 x 6; Deathmatch a list of 24); Switches stays 2 teams. The lobby picks the layout by mode, then teams.
    GameSpec("skimmer-skirmish", "Skimmer Skirmish", "skimmer", (1, 24), [
        {"key": "mode", "type": "choice", "label": "Mode",
         "choices": ["capture the flag", "switches", "deathmatch"], "default": "capture the flag",
         "help": "Capture the flag: most captures wins.\nSwitches: hold all 3 switches to win.\n"
                 "Deathmatch: every ship for itself, first to the kill limit."},
        {"key": "teams", "type": "choice", "label": "Teams", "choices": ["2", "3", "4"], "default": "2",
         "help": "3 or 4 teams play on Spoke Station, with up to 24 ships. Switches always has 2 teams."},
        {"key": "arena", "type": "choice", "label": "Arena", "choices": ["Orbital Yards", "Relay Station", "random"],
         "default": "Orbital Yards", "help": "The arena for 2 teams."},
        {"key": "neutral", "type": "boolean", "label": "Neutral flag", "default": False,
         "help": "An extra flag that scores 1 at your stand. Only on arenas with a neutral flag stand."},
        {"key": "powerups", "type": "boolean", "label": "Power-ups", "default": False,
         "help": "Boosts and one-shot weapons appear near the middle of the arena. Taking the enemy flag loses yours."},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
        {"key": "respawn_wait", "type": "number", "label": "Respawn wait", "unit": "seconds",
         "min": 0, "max": 30, "default": 5, "help": "Time in the holding pen after your ship is destroyed."},
    ], lobby=_grid(("Red", "Green"), 6),
        # deathmatch: every ship for itself, so one list of 12 (24 at 3-4 teams) and a bots count (game-designer 1)
        layout_by_setting={"key": "mode", "layouts": {
            "capture the flag": {"key": "teams", "layouts": {"2": _grid(("Red", "Green"), 6),
                                                             "3": _grid(("Red", "Green", "Blue"), 8),
                                                             "4": _grid(("Red", "Green", "Blue", "Yellow"), 6)}},
            "switches": _grid(("Red", "Green"), 6),  # always 2 teams
            "deathmatch": {"key": "teams", "layouts": {"2": _list(12, "Ships"), "3": _list(24, "Ships"),
                                                       "4": _list(24, "Ships")}}}}),
    # 2026-12-16 (docs/arcade/of-fire-and-fang.md, Plan v1 step 4b): humans build by day, vampires hunt by night.
    # Seat grid Humans / Vampires, 6 seats each; bad setting values fall back to these defaults in fang.py (cto S2)
    GameSpec("of-fire-and-fang", "Of Fire and Fang", "fang", (1, 12), [
        {"key": "speed", "type": "choice", "label": "Speed", "choices": ["slow", "normal", "fast"],
         "default": "normal", "help": "How long each day and night lasts."},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
    ], lobby=_grid(("Humans", "Vampires"), 6)),
    # 2026-12-19 (docs/een-design.md, Plan v1 step 4): a colour-and-number shedding card game for 2-4 seats; bots take
    # the empty seats (the lobby's bots count, default 3); roster locked, late arrivals watch
    GameSpec("een", "Een", "een", (1, 4), [_bots(3, 3)], lobby=_list(4)),
    # 2026-12-25 (docs/arcade/nexin-nebula.md): 2-4 teams, always 12 ships over one station on a wrapping map. The lobby is
    # one list of people: the game itself puts each on the team with the fewest people and bots fly the other ships.
    # People come and go all match, so its roster is unlocked. Bad values fall back to these defaults (nebula.py, S8)
    GameSpec("nexin-nebula", "Nexin Nebula", "nebula", (1, 12), [
        {"key": "teams", "type": "choice", "label": "Teams", "choices": ["2", "3", "4"], "default": "2",
         "help": "Always 12 ships, split evenly: 2 teams of 6, 3 of 4 or 4 of 3."},
        {"key": "kill_limit", "type": "number", "label": "Team kills to win", "min": 20, "max": 300, "default": 100},
        {"key": "time_limit", "type": "number", "label": "Time limit", "unit": "minutes", "min": 5,
         "max": 60, "default": 30, "help": "When time runs out, most kills wins."},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
    ], lobby={"teams": ["Players"], "seats": 12, "bots": "none"}, roster_locked=False, roster="unlocked"),
    # 2026-12-31 (docs/arcade/nexin-tanks.md): cities of up to 4 people on one large map, no end. Bots
    # come by themselves (games/tanks_bots.py), so the lobby has none
    GameSpec("nexin-tanks", "Nexin Tanks", "tanks", (1, 16), [],
             lobby={"teams": ["Players"], "seats": 16, "bots": "none"}, roster_locked=False, roster="unlocked"),
    # 2027-01-02 (docs/arcade/nexin-siege.md, plan step 3): any number of teams fight over the flag. A squad of the lobby is a team; who
    # comes during the match plays alone; bots come by themselves, in teams of their own (games/siege.py _fill)
    GameSpec("nexin-siege", "Nexin Siege", "siege", SIEGE_PEOPLE, [
        {"key": "map", "type": "choice", "label": "Map", "choices": ["Cinder Basin", *_HUNT_MAPS], "default": "Cinder Basin", **_MAP_HELP},
        {"key": "flags", "type": "number", "label": "Flags", "min": 1, "max": 5, "default": 1,
         "help": "Hold every flag at once to win. More flags are harder to hold." + _FLAGS_ONLY},
        {"key": "soldiers", "type": "number", "label": "Soldiers", "min": 0, "max": 24, "default": 12, "zero": "no bots",
         "help": "Bots fill the match up to this many soldiers and make room when people join." + _FLAGS_ONLY},
        {"key": "bot_skill", "type": "choice", "label": "Bot skill", "choices": ["easy", "normal", "hard"],
         "default": "normal"},
        *_HUNT_BOTS,
    ], lobby=_squads(4, 3), roster_locked=False, roster="unlocked"),
    GameSpec("ice-shenanigans", "Ice Shenanigans", "ice", (1, 8), _ICE + [_SEATS], lobby=_MAZE, roster_locked=False),
    GameSpec("polar-pickup", "Polar Pickup", "polar", (1, 8), _ESCAPE + [_SEATS], lobby=_MAZE, roster_locked=False),
    GameSpec("sugar-rush", "Shroom World", "sugar", (1, 8), _ESCAPE + [_SEATS], lobby=_MAZE, roster_locked=False),
]}

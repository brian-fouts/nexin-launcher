"""Launcher lobby layouts (docs/matchmaker-spec.md §13, docs/tech/launcher-lobby.md D4).

A game declares its lobby at registration: `lobby` (the layout), optionally `layout_by_setting` (a layout per value of
one choice setting, e.g. Skimmer `mode`; a value may instead hold one more `{key, layouts}` on a second choice setting,
e.g. Skimmer's `teams` under capture the flag) and `roster_locked` (false = Create launches at once, players drop in).
Validated here (bad -> 400) and resolved per lobby from the chosen settings into concrete seats per team.
"""
from __future__ import annotations

BOT_MODES = ("none", "count", "seat", "fill_on_start")
MAX_TEAMS = 4
MAX_SEATS = 24  # Skimmer Skirmish 3 x 8 / 4 x 6 (open-work 2026-12-14 step 9)
TEAM_NAME_MAX = 16
LAYOUT_KEYS = {"teams", "seats", "seats_setting", "bots", "bots_max", "even_teams", "fill_button", "min_humans",
               "auto_start_when_full", "rematch", "watch_bots", "every_team"}
REMATCH_MODES = ("keep", "swap_teams")  # rematch seats: as they were (seat grids), or sides swapped (Checkers)


class LayoutError(ValueError):
    pass


def _bool(d, key):
    v = d.get(key, False)
    if not isinstance(v, bool):
        raise LayoutError(f"lobby.{key} must be true or false.")
    return v


def _int(d, key, lo, hi, default):
    v = d.get(key, default)
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        raise LayoutError(f"lobby.{key} must be an integer between {lo} and {hi}.")
    return v


def _seat_values(field) -> list:
    """The seat counts a `seats_setting` field can take (number: its range; choice: its choices)."""
    if field["type"] == "number":
        lo, hi = field.get("min"), field.get("max")
        if not all(isinstance(x, int) and not isinstance(x, bool) for x in (lo, hi)):
            raise LayoutError("lobby.seats_setting: a number setting needs integer min and max.")
        return [lo, hi]
    if field["type"] == "choice":
        try:
            return [int(c) for c in field["choices"]]
        except (TypeError, ValueError):
            raise LayoutError("lobby.seats_setting: every choice must be a whole number.") from None
    raise LayoutError("lobby.seats_setting must name a number or choice setting.")


def validate_layout(raw, *, schema: list, players_max: int) -> dict:
    if not isinstance(raw, dict):
        raise LayoutError("lobby must be an object.")
    unknown = set(raw) - LAYOUT_KEYS
    if unknown:
        raise LayoutError(f"lobby: unknown key(s) {sorted(unknown)}.")
    teams = raw.get("teams", ["Players"])
    if (not isinstance(teams, list) or not 1 <= len(teams) <= MAX_TEAMS
            or not all(isinstance(t, str) and 0 < len(t.strip()) <= TEAM_NAME_MAX for t in teams)):
        raise LayoutError(f"lobby.teams must be 1-{MAX_TEAMS} names of 1-{TEAM_NAME_MAX} characters.")
    cap = min(MAX_SEATS, players_max)
    out = {"teams": [t.strip() for t in teams]}
    if ("seats" in raw) == ("seats_setting" in raw):
        raise LayoutError("lobby needs exactly one of seats or seats_setting.")
    if "seats" in raw:
        out["seats"] = _int(raw, "seats", len(teams), cap, None)
    else:
        key = raw["seats_setting"]
        field = next((f for f in schema if f["key"] == key), None) if isinstance(key, str) else None
        if field is None:
            raise LayoutError("lobby.seats_setting must name a setting in settings_schema.")
        if not all(1 <= v <= MAX_SEATS for v in _seat_values(field)):
            raise LayoutError(f"lobby.seats_setting values must be between 1 and {MAX_SEATS}.")
        out["seats_setting"] = key
    bots = raw.get("bots", "none")
    if bots not in BOT_MODES:
        raise LayoutError(f"lobby.bots must be one of {list(BOT_MODES)}.")
    out["bots"] = bots
    out["bots_max"] = 0 if bots == "none" else _int(raw, "bots_max", 0, MAX_SEATS, MAX_SEATS)
    out["min_humans"] = _int(raw, "min_humans", 1, MAX_SEATS, 1)
    # every_team (Castle, feedback 2026-12-19 step 3): Start needs a player or a bot on every team
    for key in ("even_teams", "fill_button", "auto_start_when_full", "watch_bots", "every_team"):
        out[key] = _bool(raw, key)
    if out["fill_button"] and bots != "seat":
        raise LayoutError("lobby.fill_button needs bots: seat.")
    if (out["even_teams"] or out["fill_button"]) and len(teams) < 2:
        raise LayoutError("lobby.even_teams and fill_button need at least 2 teams.")
    if out["watch_bots"] and bots not in ("fill_on_start", "seat"):
        raise LayoutError("lobby.watch_bots needs bots: fill_on_start or seat (the bots play and the host watches).")
    if out["every_team"] and len(teams) < 2:
        raise LayoutError("lobby.every_team needs at least 2 teams.")
    if bots == "count" and len(teams) != 1:
        raise LayoutError("lobby.bots: count needs a single team (one list).")
    out["rematch"] = raw.get("rematch", "keep")
    if out["rematch"] not in REMATCH_MODES:
        raise LayoutError(f"lobby.rematch must be one of {list(REMATCH_MODES)}.")
    if out["rematch"] == "swap_teams" and len(teams) != 2:
        raise LayoutError("lobby.rematch: swap_teams needs exactly 2 teams.")
    return out


def _nested(v) -> bool:
    """A `layouts` value that is itself a {key, layouts} (a second setting), not a layout."""
    return isinstance(v, dict) and "layouts" in v


def validate_by_setting(raw, *, schema: list, players_max: int, depth: int = 0) -> dict | None:
    if raw is None:
        return None
    if not isinstance(raw, dict) or set(raw) != {"key", "layouts"} or not isinstance(raw["layouts"], dict):
        raise LayoutError("layout_by_setting must be {key, layouts}.")
    field = next((f for f in schema if f["key"] == raw["key"]), None)
    if field is None or field["type"] != "choice":
        raise LayoutError("layout_by_setting.key must name a choice setting.")
    choices = {str(c) for c in field["choices"]}
    if not raw["layouts"] or not set(raw["layouts"]) <= choices:
        raise LayoutError("layout_by_setting.layouts must be keyed by that setting's choices.")
    out = {}
    for k, v in raw["layouts"].items():
        if _nested(v):  # one level down only, on another setting
            if depth >= 1:
                raise LayoutError("layout_by_setting nests at most two settings deep.")
            if v.get("key") == raw["key"]:
                raise LayoutError("layout_by_setting: a nested layout must use another setting.")
            out[k] = validate_by_setting(v, schema=schema, players_max=players_max, depth=depth + 1)
        else:
            out[k] = validate_layout(v, schema=schema, players_max=players_max)
    return {"key": raw["key"], "layouts": out}


def covers_every_choice(by_setting: dict, schema: list) -> bool:
    """Every value of the setting (and of a nested setting) has a layout: needed when the game declares no lobby."""
    field = next(f for f in schema if f["key"] == by_setting["key"])
    if {str(c) for c in field["choices"]} - set(by_setting["layouts"]):
        return False
    return all(covers_every_choice(v, schema) for v in by_setting["layouts"].values() if _nested(v))


def split(total: int, teams: int) -> list[int]:
    """Seats per team: as even as possible, earlier teams take the odd seat (Castle's side_seats)."""
    return [total // teams + (1 if t < total % teams else 0) for t in range(teams)]


def resolve(lobby: dict | None, by_setting: dict | None, settings: dict, players_max: int) -> dict | None:
    """The concrete layout for these settings: the setting's own layout if declared, else `lobby`. Adds `per_team`
    (seats per team) and `seats` (total). None if the game declared no lobby."""
    layout, by, depth = lobby, by_setting, 0
    while by:  # a value's entry is a layout, or one more {key, layouts} on a second setting
        v = by["layouts"].get(str(settings.get(by["key"])))
        if v is None and depth:  # a missing or unknown second value: that setting's first layout (list the default first)
            v = next(iter(by["layouts"].values()))
        by, depth = (v if _nested(v) else None), depth + 1
        if v is None:
            layout = lobby
        elif by is None:
            layout = v
    if layout is None:
        return None
    layout = dict(layout)
    if "seats_setting" in layout:
        try:
            total = int(settings.get(layout["seats_setting"]))
        except (TypeError, ValueError):
            total = players_max
    else:
        total = layout["seats"]
    total = max(1, min(total, players_max, MAX_SEATS))
    layout["per_team"] = split(total, len(layout["teams"]))
    layout["seats"] = total
    return layout


def rematch_seats(old_lineup: list, layout: dict) -> list:
    """The old lineup's entries placed for the rematch: same seats (seat grids keep every seat), or the two sides
    swapped for `rematch: swap_teams` (Checkers colours). Entries that no longer fit the layout (settings changed)
    are dropped, as is a second entry for one seat."""
    swap = layout.get("rematch") == "swap_teams"
    out, taken = [], set()
    for e in old_lineup or []:
        t, s = e.get("team"), e.get("seat")
        if any(isinstance(v, bool) or not isinstance(v, int) for v in (t, s)):
            continue
        if swap:
            t = 1 - t
        if not (0 <= t < len(layout["per_team"]) and 0 <= s < layout["per_team"][t]) or (t, s) in taken:
            continue
        taken.add((t, s))
        out.append({**e, "team": t, "seat": s})
    return out

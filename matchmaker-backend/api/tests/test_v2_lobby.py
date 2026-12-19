"""Launcher lobby, step 1 (docs/matchmaker-spec.md §13, docs/tech/launcher-lobby.md): model, layouts, rules, limits,
throttles and API. Fake clock; the game's control API is faked."""
import json
import uuid

import pytest
from rest_framework.test import APIClient

from api.tests.test_v2 import app_client, make_app, register
from api.v2 import control, identity as ident, layouts, lobby as lobby_views, registry as reg, tickets, views
from api.v2.registry import REGISTRY

ORIGIN = "https://matchmaker.loki-console.com"
HOP = "10.42.1.1"
SEAT_KEYS = {"team", "seat", "name", "host", "bot", "you"}
TOP_KEYS = {"lobby_id", "game_id", "game_name", "state", "settings", "watchers_allowed", "layout", "seats", "standing",
            "bots", "bots_limit", "host", "you", "start_in", "refusal", "fill", "full", "message", "session_id", "watch",
            "go", "watch_bots", "drop_in"}

# Layouts as the games will declare them (spec §13 survey table)
CHECKERS = {"teams": ["Black", "Red"], "seats": 2, "bots": "fill_on_start"}
HOLDEM_SCHEMA = [{"key": "max_players", "type": "choice", "choices": [str(n) for n in range(2, 10)], "default": "3"}]
HOLDEM = {"teams": ["Players"], "seats_setting": "max_players", "bots": "none", "min_humans": 2,
          "auto_start_when_full": True}
CASTLE_SCHEMA = [{"key": "seats", "type": "number", "min": 2, "max": 10, "default": 4}]
CASTLE = {"teams": ["West", "East"], "seats_setting": "seats", "bots": "fill_on_start"}
CHONK = {"teams": ["Reds", "Blues"], "seats": 10, "bots": "seat", "even_teams": True}
CTF = {"teams": ["Left bank", "Right bank"], "seats": 12, "bots": "seat", "fill_button": True}
SKIMMER_SCHEMA = [{"key": "mode", "type": "choice", "choices": ["capture the flag", "deathmatch"],
                   "default": "capture the flag"}]
SKIMMER_BY = {"key": "mode", "layouts": {"deathmatch": {"teams": ["Players"], "seats": 12, "bots": "count",
                                                        "bots_max": 11}}}
BLING_SCHEMA = [{"key": "bots", "type": "number", "min": 0, "max": 7, "default": 3}]
BLING = {"teams": ["Players"], "seats": 8, "bots": "count", "bots_max": 8}


CLOCK = [None]


class Clock:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    REGISTRY.__init__()
    tickets._used.clear()
    c = Clock()
    CLOCK[0] = c
    for mod in (views, lobby_views):
        monkeypatch.setattr(mod, "_now", c)
    monkeypatch.setattr(tickets.time, "time", c)
    return c


@pytest.fixture
def game_api(monkeypatch):
    """Fake control API: records calls (with the lineup), or raises what's set."""
    state = {"calls": [], "n": 0, "error": None}

    def create_session(server, *, settings, watchers_allowed, creator, lineup=None):
        if state["error"]:
            raise state["error"]
        state["n"] += 1
        state["calls"].append({"settings": settings, "creator": creator, "lineup": lineup})
        return {"session_id": str(uuid.uuid4()), "connect": {"path": "/", "params": {}}}

    monkeypatch.setattr(control, "create_session", create_session)
    return state


def game(players_max=2, schema=(), **over):
    app = make_app(over.pop("app_name", "Game"))
    c = app_client(app)
    r = register(c, players={"min": 1, "max": players_max}, settings_schema=list(schema), **over)
    assert r.status_code == 201, r.content
    return {"app": app, "c": c, "server_id": r.json()["server_id"], "game_id": str(app.app_id)}


def person(name="Ann", ip="203.0.113.5"):
    c = APIClient()
    who = {"identity_id": f"alias-{uuid.uuid4()}", "name": name, "kind": "alias"}
    c.cookies[ident.COOKIE] = ident.dumps(who)
    c.me = who
    c.ip = ip
    return c


def create(c, g, settings=None):
    return c.post(f"/api/v2/games/{g['game_id']}/sessions", {"settings": settings or {}}, format="json",
                  HTTP_X_FORWARDED_FOR=f"{c.ip}, {HOP}")


def open_lobby(c, g, settings=None):
    r = create(c, g, settings)
    assert r.status_code == 201, r.content
    assert set(r.json()) == {"lobby_id"}
    CLOCK[0].t += 3  # past the host's start grace (the creator just became host)
    return r.json()["lobby_id"]


def poll(c, lid):
    return c.get(f"/api/v2/lobbies/{lid}", HTTP_X_FORWARDED_FOR=f"{getattr(c, 'ip', '203.0.113.5')}, {HOP}")


def post(c, lid, action, body=None, origin=ORIGIN, **kw):
    extra = {"HTTP_ORIGIN": origin} if origin else {}
    return c.post(f"/api/v2/lobbies/{lid}/{action}", body if body is not None else {}, format="json",
                  HTTP_X_FORWARDED_FOR=f"{getattr(c, 'ip', '203.0.113.5')}, {HOP}", **extra, **kw)


def ok(r, code=200):
    assert r.status_code == code, (r.status_code, r.content)
    return r.json()


def cells(data):
    return [[(s["name"], s["bot"]) for s in team] for team in data["seats"]]


# ------------------------------------------------------------------------------------------- registration
@pytest.mark.django_db
@pytest.mark.parametrize("lobby", [
    {"teams": [], "seats": 2},
    {"teams": ["A"] * 5, "seats": 5},
    {"teams": ["x" * 17], "seats": 2},
    {"teams": ["A"], "seats": 17},
    {"teams": ["A"], "seats": 25},  # past MAX_SEATS (24)
    {"teams": ["A"], "seats": 3},  # more than players.max (2)
    {"teams": ["A"]},  # no seats
    {"teams": ["A"], "seats": 2, "seats_setting": "seats"},
    {"teams": ["A"], "seats": 2, "bots": "lots"},
    {"teams": ["A"], "seats": 2, "colour": "red"},  # unknown key
    {"teams": ["A"], "seats": 2, "even_teams": "yes"},
    {"teams": ["A", "B"], "seats": 2, "bots": "count"},
    {"teams": ["A", "B"], "seats": 2, "bots": "none", "fill_button": True},
    {"teams": ["A"], "seats_setting": "nope"},
    {"teams": ["A"], "seats": 2, "bots": "count", "watch_bots": True},  # watch_bots needs fill_on_start or seat
    {"teams": ["A"], "seats": 2, "bots": "seat", "every_team": True},  # every_team needs 2+ teams
    {"teams": ["A", "B"], "seats": 2, "bots": "seat", "every_team": "yes"},
    {"teams": ["A", "B"], "seats": 2, "bots": "fill_on_start", "watch_bots": "yes"},
    "grid",
])
def test_bad_lobby_layout_is_refused_400(lobby):
    app = make_app()
    assert register(app_client(app), lobby=lobby).status_code == 400


@pytest.mark.django_db
def test_bad_layout_by_setting_and_roster_locked_are_refused():
    c = app_client(make_app())
    base = {"players": {"min": 1, "max": 12}, "settings_schema": SKIMMER_SCHEMA, "lobby": CHONK}
    assert register(c, **base, layout_by_setting={"key": "nope", "layouts": {}}).status_code == 400
    assert register(c, **base, layout_by_setting={"key": "mode", "layouts": {"other": CHONK}}).status_code == 400
    assert register(c, **base, roster_locked="no").status_code == 400
    # by setting alone must cover every choice
    no_lobby = {k: v for k, v in base.items() if k != "lobby"}
    assert register(c, **no_lobby, layout_by_setting=SKIMMER_BY).status_code == 400
    assert register(c, **base, layout_by_setting=SKIMMER_BY).status_code == 201


# ------------------------------------------------------------------------------- flow chosen by capability
@pytest.mark.django_db
def test_server_without_lobby_keeps_todays_create(game_api, settings):
    settings.NEXIN_REQUIRE_LOBBY = False  # pre-lobby servers are refused since step 8 unless this kill switch is off
    g = game()
    data = ok(create(person(), g), 201)
    assert set(data) == {"session_id", "url"}


@pytest.mark.django_db
@pytest.mark.parametrize("over", [
    {"lobby": {"teams": ["Player"], "seats": 1}, "players_max": 1},  # Tower Defense: 1 seat
    # Ice / Bounty on an older SDK (no lineup_drop_in: it would lock the roster to a lineup, CTO R3)
    {"lobby": {"teams": ["Players"], "seats": 8}, "players_max": 8, "roster_locked": False},
])
def test_one_seat_and_non_roster_locked_games_launch_at_create(game_api, over):
    data = ok(create(person(), game(**over)), 201)
    assert set(data) == {"session_id", "url"}


@pytest.mark.django_db
def test_lobby_only_when_every_serving_server_has_one(game_api, settings):
    settings.NEXIN_REQUIRE_LOBBY = False  # step 8 kill switch off: a non-draining pre-lobby server can register
    g = game(lobby=CHECKERS)
    assert set(ok(create(person(), g), 201)) == {"lobby_id"}
    register(g["c"])  # a second live server without a lobby (old release, not draining)
    assert set(ok(create(person(), g), 201)) == {"session_id", "url"}


@pytest.mark.django_db
def test_draining_old_release_does_not_block_the_lobby(game_api):
    g = game(lobby=CHECKERS)
    assert register(g["c"], draining=True).status_code == 201  # old release, no lobby, draining (step 8 lets it in)
    assert set(ok(create(person(), g), 201)) == {"lobby_id"}


# ----------------------------------------------------------------------------------------------- layouts
@pytest.mark.django_db
def test_checkers_two_sides_creator_is_black_host(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    data = ok(poll(a, lid))
    assert data["layout"]["teams"] == ["Black", "Red"] and data["layout"]["per_team"] == [1, 1]
    assert cells(data) == [[("Ann", False)], [(None, False)]]
    assert data["seats"][0][0]["host"] and data["seats"][0][0]["you"]
    assert data["you"] == {"host": True, "seated": True} and data["host"] == "Ann"
    assert data["refusal"] is None and not data["full"]


@pytest.mark.django_db
def test_castle_splits_seats_setting_west_takes_the_odd_seat(game_api):
    lid = open_lobby(a := person(), game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE), {"seats": 5})
    assert ok(poll(a, lid))["layout"]["per_team"] == [3, 2]


@pytest.mark.django_db
def test_holdem_list_from_max_players(game_api):
    lid = open_lobby(a := person(), game(players_max=9, schema=HOLDEM_SCHEMA, lobby=HOLDEM), {"max_players": "4"})
    data = ok(poll(a, lid))
    assert data["layout"]["per_team"] == [4] and data["layout"]["bots"] == "none" and data["bots_limit"] == 0


@pytest.mark.django_db
def test_chonk_grid_two_by_five(game_api):
    lid = open_lobby(a := person(), game(players_max=10, lobby=CHONK))
    assert ok(poll(a, lid))["layout"]["per_team"] == [5, 5]


@pytest.mark.django_db
def test_skimmer_layout_follows_mode(game_api):
    g = game(players_max=12, schema=SKIMMER_SCHEMA, lobby=CTF, layout_by_setting=SKIMMER_BY)
    a = person()
    ctf = ok(poll(a, open_lobby(a, g, {"mode": "capture the flag"})))
    assert ctf["layout"]["per_team"] == [6, 6] and ctf["layout"]["bots"] == "seat"
    dm = ok(poll(a, open_lobby(a, g, {"mode": "deathmatch"})))
    assert dm["layout"]["per_team"] == [12] and dm["layout"]["bots"] == "count"


SKIMMER4_SCHEMA = SKIMMER_SCHEMA + [{"key": "teams", "type": "choice", "choices": ["2", "3", "4"], "default": "2"}]
SKIMMER4_BY = {"key": "mode", "layouts": {
    "capture the flag": {"key": "teams", "layouts": {
        "2": CTF, "3": {"teams": ["Red", "Green", "Blue"], "seats": 24, "bots": "seat", "bots_max": 23},
        "4": {"teams": ["Red", "Green", "Blue", "Yellow"], "seats": 24, "bots": "seat", "bots_max": 23}}},
    "deathmatch": {"key": "teams", "layouts": {
        "2": SKIMMER_BY["layouts"]["deathmatch"],
        "4": {"teams": ["Ships"], "seats": 24, "bots": "count", "bots_max": 23}}}}}


@pytest.mark.django_db
def test_skimmer_layout_follows_mode_then_teams(game_api):
    """Open work 2026-12-14 step 9: a mode's entry may hold a second setting (teams): 3 x 8 and 4 x 6 seats (24, the
    new MAX_SEATS); a missing or unknown second value takes that setting's first layout."""
    assert layouts.MAX_SEATS == 24
    for i, (settings, per_team) in enumerate([({"mode": "capture the flag", "teams": "3"}, [8, 8, 8]),
                               ({"mode": "capture the flag", "teams": "4"}, [6, 6, 6, 6]),
                               ({"mode": "capture the flag", "teams": "2"}, [6, 6]),
                               ({"mode": "capture the flag"}, [6, 6]),
                               ({"mode": "deathmatch", "teams": "4"}, [24]),
                               ({"mode": "deathmatch"}, [12]),  # no teams: its first layout (the default)
                               ({"mode": "deathmatch", "teams": "3"}, [12])]):  # no layout for it: the first
        g = game(players_max=24, schema=SKIMMER4_SCHEMA, lobby=CTF, layout_by_setting=SKIMMER4_BY)  # fresh: open_lobby's clock
        a = person(ip=f"203.0.113.{20 + i}")  # a host has at most 3 waiting games
        lay = ok(poll(a, open_lobby(a, g, settings)))["layout"]
        assert lay["per_team"] == per_team, settings
    assert layouts.resolve(CTF, layouts.validate_by_setting(SKIMMER4_BY, schema=SKIMMER4_SCHEMA, players_max=24),
                           {"mode": "capture the flag", "teams": "4"}, 24)["teams"] == ["Red", "Green", "Blue", "Yellow"]


@pytest.mark.django_db
def test_bad_nested_layout_by_setting_is_refused():
    c = app_client(make_app())
    base = {"players": {"min": 1, "max": 24}, "settings_schema": SKIMMER4_SCHEMA, "lobby": CTF}
    deep = {"key": "mode", "layouts": {"deathmatch": {"key": "teams", "layouts": {"2": {"key": "mode", "layouts": {}}}}}}
    same = {"key": "mode", "layouts": {"deathmatch": {"key": "mode", "layouts": {"deathmatch": CTF}}}}
    bad_choice = {"key": "mode", "layouts": {"deathmatch": {"key": "teams", "layouts": {"5": CTF}}}}
    too_big = {"key": "mode", "layouts": {"deathmatch": {"key": "teams", "layouts": {
        "4": {"teams": ["Ships"], "seats": 25, "bots": "count"}}}}}
    for by in (deep, same, bad_choice, too_big):
        assert register(c, **base, layout_by_setting=by).status_code == 400, by
    # by setting alone must cover every choice, nested ones too
    no_lobby = {k: v for k, v in base.items() if k != "lobby"}
    assert register(c, **no_lobby, layout_by_setting=SKIMMER4_BY).status_code == 400  # deathmatch lacks teams 3
    full = {"key": "mode", "layouts": {**SKIMMER4_BY["layouts"], "deathmatch": CTF}}
    assert register(c, **no_lobby, layout_by_setting=full).status_code == 201
    assert register(c, **base, layout_by_setting=SKIMMER4_BY).status_code == 201


# ---------------------------------------------------------------------------------------- seats and host
@pytest.mark.django_db
def test_sit_stand_and_move(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    ok(poll(b, lid))
    assert ok(poll(b, lid))["standing"] == ["Bob"]
    data = ok(post(b, lid, "sit", {"team": 1, "seat": 2}))
    assert data["seats"][1][2]["you"] and data["seats"][1][2]["name"] == "Bob" and data["you"]["seated"]
    assert ok(post(b, lid, "sit", {"team": 1, "seat": 0}))["seats"][1][2]["name"] is None  # moved
    assert post(b, lid, "sit", {"team": 0, "seat": 0}).status_code == 409  # Ann's seat
    assert post(b, lid, "sit", {"team": 2, "seat": 0}).status_code == 400
    assert post(b, lid, "sit", {"team": "1", "seat": 0}).status_code == 400
    data = ok(post(b, lid, "stand"))
    assert not data["you"]["seated"] and data["standing"] == ["Bob"]


@pytest.mark.django_db
def test_identity_only_from_the_cookie(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    # Bob names Ann in the body: ignored, Bob sits; Ann's seat is untouched
    data = ok(post(b, lid, "sit", {"team": 1, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"}))
    assert data["seats"][1][0]["name"] == "Bob" and data["seats"][0][0]["name"] == "Ann"
    assert post(b, lid, "start").status_code == 403  # not host, whatever the body says
    assert post(APIClient(), lid, "sit", {"team": 1, "seat": 1}).status_code == 401


@pytest.mark.django_db
def test_payload_never_carries_ids_or_server_details(game_api):
    a, b = person("Ann"), person("<img src=x onerror=alert(1)>")
    g = game(players_max=10, lobby=CHONK)
    lid = open_lobby(a, g)
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    ok(post(a, lid, "bot", {"team": 1, "seat": 1, "on": True}))
    for viewer in (a, b, APIClient()):
        r = poll(viewer, lid)
        data = ok(r)
        assert r["Cache-Control"] == "no-store"
        assert set(data) == TOP_KEYS
        assert all(set(s) == SEAT_KEYS for team in data["seats"] for s in team)
        text = json.dumps(data)
        for secret in (a.me["identity_id"], b.me["identity_id"], g["server_id"], "loki-console", "internal",
                       "token", "game-backend"):
            assert secret not in text
    assert ok(poll(APIClient(), lid))["you"] is None


@pytest.mark.django_db
def test_presence_polls_keep_the_seat_and_30s_silence_frees_it(game_api, clock):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(lobby=CHECKERS))
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    # Ann's tab visible (1.5 s polls), Bob's hidden (5 s polls), for 2 minutes: both keep their seats
    start = clock.t
    nxt_b = start
    while clock.t < start + 120:
        clock.t += 1.5
        ok(poll(a, lid))
        if clock.t >= nxt_b + 5:
            nxt_b = clock.t
            ok(poll(b, lid))
    assert cells(ok(poll(a, lid))) == [[("Ann", False)], [("Bob", False)]]
    # Bob closes the tab: still seated at 30 s, gone after
    last_b = nxt_b
    while clock.t < last_b + 30:
        clock.t += 1.5
        data = ok(poll(a, lid))
        if clock.t - last_b <= 30:
            assert data["seats"][1][0]["name"] == "Bob"
    clock.t = last_b + 31
    assert ok(poll(a, lid))["seats"][1][0]["name"] is None


@pytest.mark.django_db
def test_host_hands_over_after_30s_then_start_grace(game_api, clock):
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS)
    lid = open_lobby(a, g)
    ok(poll(a, lid))
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    t0 = clock.t
    for _ in range(20):  # Ann closes her tab; Bob polls every 1.5 s
        clock.t += 1.5
        assert ok(poll(b, lid))["host"] == "Ann"
    clock.t = t0 + 31
    data = ok(poll(b, lid))
    g["c"].post("/api/v2/server/heartbeat", {"server_id": g["server_id"], "sessions": []}, format="json")
    assert data["host"] == "Bob" and data["you"]["host"] and data["start_in"] == 3.0
    assert data["seats"][0][0]["name"] is None  # Ann's seat freed
    r = post(b, lid, "start")
    assert r.status_code == 409 and "just became host" in r.json()["detail"]
    clock.t += 3
    assert ok(post(b, lid, "start"))["state"] == "launched"
    assert len(game_api["calls"]) == 1


@pytest.mark.django_db
def test_seated_player_beats_standing_one_for_host(game_api, clock):
    a, b, c = person("Ann"), person("Bob"), person("Cy")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    ok(poll(a, lid))
    ok(poll(b, lid))  # Bob came first, stays standing
    ok(post(c, lid, "sit", {"team": 1, "seat": 0}))
    for _ in range(21):  # Ann closes her tab; Bob and Cy keep polling
        clock.t += 1.5
        ok(poll(b, lid))
        ok(poll(c, lid))
    assert ok(poll(c, lid))["host"] == "Cy"


# -------------------------------------------------------------------------------------------- start rules
@pytest.mark.django_db
def test_checkers_start_with_open_seat_fills_a_bot(game_api):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    lid = open_lobby(a, g)
    data = ok(post(a, lid, "start"))
    assert data["state"] == "launched"
    call = game_api["calls"][0]
    assert call["lineup"] == [{"team": 0, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"},
                              {"team": 1, "seat": 0, "bot": True}]
    assert call["creator"] == {"identity_id": a.me["identity_id"], "name": "Ann"}
    assert post(a, lid, "start").status_code == 409  # launched: no second session
    assert len(game_api["calls"]) == 1


# Castle balance round 2 "Watch bots": the creator stands up (a watcher) and may Start; every seat becomes a bot.
CASTLE_WATCH = {**CASTLE, "watch_bots": True}


@pytest.mark.django_db
def test_watch_bots_creator_stands_and_starts_every_seat_a_bot(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE_WATCH), {"seats": 2})
    data = ok(poll(a, lid))
    assert data["refusal"] is None and data["watch_bots"] is False  # seated: an ordinary start
    data = ok(post(a, lid, "stand"))
    assert data["refusal"] is None and data["watch_bots"] is True and data["layout"]["watch_bots"] is True
    data = ok(post(a, lid, "start"))
    assert data["state"] == "launched" and data["watch_bots"] is True
    call = game_api["calls"][0]
    assert call["lineup"] == [{"team": 0, "seat": 0, "bot": True}, {"team": 1, "seat": 0, "bot": True}]
    assert call["creator"] == {"identity_id": a.me["identity_id"], "name": "Ann"}
    data = ok(poll(a, lid))
    assert data["go"] is None and data["watch"] is True  # Ann watches (no player URL: she isn't in the lineup)


@pytest.mark.django_db
def test_no_human_start_still_refused_without_watch_bots(game_api):
    """The rule is unchanged elsewhere: an empty lobby can't start (no watch_bots layout, or not the creator)."""
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE), {"seats": 2})
    data = ok(post(a, lid, "stand"))
    assert data["refusal"] == "Every seat is empty: sit down first." and data["watch_bots"] is False
    assert post(a, lid, "start").status_code == 409
    assert game_api["calls"] == []


@pytest.mark.django_db
def test_watch_bots_only_for_the_creator_and_only_with_watchers_allowed(game_api, clock):
    a, b = person("Ann"), person("Bob")
    g = game(players_max=10, schema=CASTLE_SCHEMA, lobby=CASTLE_WATCH)
    lid = open_lobby(a, g, {"seats": 2})
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    ok(post(a, lid, "stand"))
    ok(post(b, lid, "stand"))
    for _ in range(21):  # Ann leaves; Bob (not the creator) becomes host
        clock.t += 1.5
        ok(poll(b, lid))
    clock.t += 3
    data = ok(poll(b, lid))
    assert data["host"] == "Bob" and data["refusal"] == "Every seat is empty: sit down first."
    assert post(b, lid, "start").status_code == 409
    g["c"].post("/api/v2/server/heartbeat", {"server_id": g["server_id"], "sessions": []}, format="json")
    c = person("Cy")  # a creator whose lobby doesn't allow watchers can't watch bots either
    lid2 = open_lobby(c, g, {"seats": 2})
    REGISTRY.lobbies[lid2].watchers_allowed = False
    assert ok(post(c, lid2, "stand"))["refusal"] == "Every seat is empty: sit down first."
    assert post(c, lid2, "start").status_code == 409
    assert game_api["calls"] == []


@pytest.mark.django_db
def test_only_host_starts_and_bots(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    assert post(b, lid, "bot", {"team": 0, "seat": 1, "on": True}).status_code == 403
    assert post(b, lid, "start").status_code == 403


@pytest.mark.django_db
def test_even_teams_refuse_start_with_the_team_name(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))  # Reds 2, Blues 0
    data = ok(poll(a, lid))
    assert data["refusal"] == "Teams must be even: add a bot to Blues."
    r = post(a, lid, "start")
    assert r.status_code == 409 and r.json()["detail"] == "Teams must be even: add a bot to Blues."
    ok(post(a, lid, "bot", {"team": 1, "seat": 0, "on": True}))
    assert ok(poll(a, lid))["refusal"] == "Teams must be even: add a bot to Blues."
    ok(post(a, lid, "bot", {"team": 1, "seat": 3, "on": True}))
    assert ok(poll(a, lid))["refusal"] is None
    assert ok(post(a, lid, "start"))["state"] == "launched"
    assert len(game_api["calls"][0]["lineup"]) == 4


@pytest.mark.django_db
def test_fill_tops_3v1_up_to_3v3_then_starts(game_api):
    a, b, c, d = (person(n) for n in ("Ann", "Bob", "Cy", "Di"))
    lid = open_lobby(a, game(players_max=12, lobby=CTF))
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))
    ok(post(c, lid, "sit", {"team": 0, "seat": 2}))
    ok(post(d, lid, "sit", {"team": 1, "seat": 0}))
    data = ok(poll(a, lid))
    assert data["fill"] is True and data["refusal"] is None
    assert ok(post(a, lid, "start"))["state"] == "launched"
    lineup = game_api["calls"][0]["lineup"]
    per_team = [[e for e in lineup if e["team"] == t] for t in (0, 1)]
    assert len(per_team[0]) == 3 and len(per_team[1]) == 3
    assert sum(1 for e in per_team[1] if e.get("bot")) == 2 and not any(e.get("bot") for e in per_team[0])


@pytest.mark.django_db
def test_seat_bots_capped_and_human_seat_protected(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=10, lobby={**CHONK, "bots_max": 1}))
    ok(post(b, lid, "sit", {"team": 1, "seat": 0}))
    assert post(a, lid, "bot", {"team": 1, "seat": 0, "on": True}).status_code == 409
    ok(post(a, lid, "bot", {"team": 1, "seat": 1, "on": True}))
    assert post(a, lid, "bot", {"team": 1, "seat": 2, "on": True}).status_code == 409  # bots_max 1
    assert post(b, lid, "sit", {"team": 1, "seat": 1}).status_code == 409  # a bot is there
    assert ok(post(a, lid, "bot", {"team": 1, "seat": 1, "on": False}))["bots"] == 0


@pytest.mark.django_db
def test_bling_bots_capped_at_8_minus_humans_and_8th_human_drops_a_bot(game_api):
    a = person("P0")
    lid = open_lobby(a, game(players_max=8, schema=BLING_SCHEMA, lobby=BLING), {"bots": 3})
    data = ok(poll(a, lid))
    assert data["bots"] == 3 and data["bots_limit"] == 7
    assert post(a, lid, "bots", {"count": 8}).status_code == 409
    others = [person(f"P{i}") for i in range(1, 8)]
    for i, p in enumerate(others[:4], start=1):
        ok(post(p, lid, "sit", {"team": 0, "seat": i}))
    data = ok(poll(a, lid))  # 5 humans + 3 bots = 8: full
    assert data["full"] and data["bots"] == 3 and data["bots_limit"] == 3
    ok(post(others[4], lid, "sit", {"team": 0, "seat": 5}))
    ok(post(others[5], lid, "sit", {"team": 0, "seat": 6}))
    data = ok(poll(a, lid))
    assert data["bots"] == 1 and data["bots_limit"] == 1  # 7 humans, 3 set -> 1 left
    ok(post(others[6], lid, "sit", {"team": 0, "seat": 7}))  # the 8th human sits, the last bot leaves
    data = ok(poll(a, lid))
    assert data["bots"] == 0 and data["bots_limit"] == 0
    assert post(a, lid, "bots", {"count": 1}).status_code == 409


@pytest.mark.django_db
def test_count_lineup_puts_bots_in_open_seats(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=8, schema=BLING_SCHEMA, lobby=BLING), {"bots": 2})
    ok(post(a, lid, "start"))
    lineup = game_api["calls"][0]["lineup"]
    assert lineup == [{"team": 0, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"},
                      {"team": 0, "seat": 1, "bot": True}, {"team": 0, "seat": 2, "bot": True}]


@pytest.mark.django_db
def test_min_humans(game_api):
    a, b = person("Ann"), person("Bob")
    lid = open_lobby(a, game(players_max=9, schema=HOLDEM_SCHEMA, lobby=HOLDEM), {"max_players": "4"})
    assert ok(poll(a, lid))["refusal"] == "Needs at least 2 players."
    assert post(a, lid, "start").status_code == 409
    assert post(a, lid, "bots", {"count": 1}).status_code == 400  # no bots in Hold'em
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))
    assert ok(post(a, lid, "start"))["state"] == "launched"
    assert [e.get("name") for e in game_api["calls"][0]["lineup"]] == ["Ann", "Bob"]


@pytest.mark.django_db
def test_auto_start_when_full(game_api):
    a, b, c = person("Ann"), person("Bob"), person("Cy")
    lid = open_lobby(a, game(players_max=9, schema=HOLDEM_SCHEMA, lobby=HOLDEM), {"max_players": "3"})
    assert ok(post(b, lid, "sit", {"team": 0, "seat": 1}))["state"] == "open"
    assert ok(post(c, lid, "sit", {"team": 0, "seat": 2}))["state"] == "launched"
    assert len(game_api["calls"]) == 1 and len(game_api["calls"][0]["lineup"]) == 3
    assert post(c, lid, "stand").status_code == 409


@pytest.mark.django_db
def test_failed_start_reopens_with_a_generic_message(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    game_api["error"] = control.ControlError("upstream 10.0.0.5:8001 said 500")
    r = post(a, lid, "start")
    assert r.status_code == 503 and r.json()["detail"] == "Couldn't start, try again."
    data = ok(poll(a, lid))
    assert data["state"] == "open" and data["message"] == "Couldn't start, try again."
    game_api["error"] = None
    assert ok(post(a, lid, "start"))["state"] == "launched"


@pytest.mark.django_db
def test_no_lobby_server_left_gives_503_and_keeps_the_lobby(game_api, clock):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    lid = open_lobby(a, g)
    g["c"].post("/api/v2/server/heartbeat", {"server_id": g["server_id"], "sessions": [], "draining": True},
                format="json")
    r = post(a, lid, "start")
    assert r.status_code == 503 and r.json()["detail"] == "No game server available, try again."
    assert ok(poll(a, lid))["state"] == "open"


def test_start_token_only_once_and_stale_token_ignored():
    """L1 at the model level: a second Start while starting is refused; a stale token can't finish."""
    from api.v2.registry import GameServer
    from api.v2 import layouts
    srv = GameServer(server_id="s", game_id="g", name="G", frontend_url="", control_url="", control_token="",
                     mode="creatable", roster="locked", players_min=1, players_max=9, watchers_max=0,
                     settings_schema=[], last_heartbeat=0.0,
                     lobby=layouts.validate_layout({"teams": ["P"], "seats": 3}, schema=[], players_max=9))
    REGISTRY.servers["s"] = srv
    ann = {"identity_id": "alias-a", "name": "Ann"}
    lb = REGISTRY.create_lobby(server=srv, layout=srv.layout_for({}), settings={}, watchers_allowed=True,
                               creator=ann, now=10.0)
    token = REGISTRY.lobby_start(lb.lobby_id, ann, 20.0)
    with pytest.raises(reg.RuleError) as e:
        REGISTRY.lobby_start(lb.lobby_id, ann, 20.0)
    assert e.value.status == 409
    with pytest.raises(reg.RuleError):  # no sitting while starting
        REGISTRY.lobby_sit(lb.lobby_id, {"identity_id": "alias-b", "name": "Bob"}, 0, 1, 20.0)
    assert not REGISTRY.finish_lobby_start(lb.lobby_id, "stale", 21.0, session_id="x")
    assert REGISTRY.finish_lobby_start(lb.lobby_id, token, 21.0, session_id="x")
    assert REGISTRY.lobbies[lb.lobby_id].state == "launched"


# ------------------------------------------------------------------------------------------- closing
@pytest.mark.django_db
def test_creator_who_never_shows_closes_the_lobby_at_60s(game_api, clock):
    a, b = person("Ann"), person("Bob")
    t0 = clock.t
    lid = open_lobby(a, game(lobby=CHECKERS))
    while clock.t + 1.5 < t0 + 60:
        clock.t += 1.5
        ok(poll(b, lid))  # Bob waits; Ann never opened the lobby page
    clock.t = t0 + 60
    r = poll(b, lid)
    assert r.status_code == 404 and r.json() == {"error": "This lobby closed."}


@pytest.mark.django_db
def test_empty_lobby_closes_after_120s(game_api, clock):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    ok(poll(a, lid))
    t0 = clock.t
    clock.t = t0 + 30 + 119.9  # Ann counts as gone at +30 s; empty since then (noticed late: still counted from +30)
    REGISTRY.prune(clock.t)
    assert lid in REGISTRY.lobbies
    clock.t = t0 + 30 + 120
    REGISTRY.prune(clock.t)
    assert poll(APIClient(), lid).status_code == 404


@pytest.mark.django_db
def test_lobby_expires_after_30_minutes_in_the_prune_path(game_api, clock):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    lid = open_lobby(a, g)
    t0 = clock.t
    while clock.t < t0 + 30 * 60 - 20:
        clock.t += 20
        ok(poll(a, lid))
    clock.t = t0 + 30 * 60
    ok(APIClient().get("/api/v2/games"))  # the existing prune path
    assert lid not in REGISTRY.lobbies
    assert poll(a, lid).json() == {"error": "This lobby closed."}


@pytest.mark.django_db
def test_unknown_malformed_and_closed_ids_get_the_same_404(game_api):
    bodies = set()
    a = person("Ann")
    closed = open_lobby(a, game(lobby=CHECKERS))
    REGISTRY.lobbies.pop(closed)
    for lid in (str(uuid.uuid4()), "nope", uuid.uuid4().hex, str(uuid.uuid4()) + "0", closed, closed.upper()):
        r = poll(APIClient(), lid)
        assert r.status_code == 404 and r["Cache-Control"] == "no-store"
        bodies.add(r.content)
        assert post(a, lid, "sit", {"team": 0, "seat": 0}).content == r.content
    assert bodies == {b'{"error":"This lobby closed."}'}


@pytest.mark.django_db
def test_match_ids_are_not_lobbies_no_404(game_api, clock):
    """`/join/<session_id>` invite links poll the lobby first: a live or recently ended match answers 200
    `{"not_lobby": true}` (no failing request, path id not echoed); a forgotten one is the usual 404."""
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS, roster_locked=False)  # not roster-locked: Create makes the match at once
    sid = ok(create(a, g), 201)["session_id"]
    for viewer in (b, APIClient()):
        r = poll(viewer, sid)
        assert r.status_code == 200 and r.json() == {"not_lobby": True} and r["Cache-Control"] == "no-store"
    assert ok(poll(b, sid.upper())) == {"not_lobby": True}
    assert g["c"].post(f"/api/v2/server/sessions/{sid}/complete", {"reason": "Ann won"}, format="json").status_code == 204
    assert ok(poll(b, sid)) == {"not_lobby": True}
    clock.t += reg.CLOSED_MEMORY_SECONDS
    assert poll(b, sid).json() == {"error": "This lobby closed."}
    assert post(a, sid, "sit", {"team": 0, "seat": 0}).status_code == 404  # writes never treat a match as a lobby


# ------------------------------------------------------------------------------------------------ limits
@pytest.mark.django_db
def test_three_open_lobbies_per_creator(game_api):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    for _ in range(3):
        open_lobby(a, g)
    r = create(a, g)
    assert r.status_code == 409 and "3 games waiting" in r.json()["detail"]
    open_lobby(person("Bob"), g)


@pytest.mark.django_db
def test_500_open_lobbies_in_total(game_api, monkeypatch):
    monkeypatch.setattr(reg, "LOBBIES_MAX", 4)  # the same check as 500, without 500 creates
    g = game(lobby=CHECKERS)
    for i in range(4):
        open_lobby(person(ip=f"203.0.113.{i}"), g)
    assert create(person(ip="203.0.113.99"), g).status_code == 429


@pytest.mark.django_db
def test_a_third_live_launch_per_host_is_refused_until_one_ends(game_api, clock):
    """CTO advisory: at most LAUNCHED_PER_HOST (2) live launched games per account; ended/abandoned don't count."""
    assert reg.LAUNCHED_PER_HOST == 2
    a, b = person("Ann"), person("Bob", ip="203.0.113.6")
    g = game(lobby=CHECKERS)
    first, second = open_lobby(a, g), open_lobby(a, g)
    ok(post(a, first, "start"))
    ok(post(a, second, "start"))
    third = open_lobby(a, g)
    r = post(a, third, "start")
    assert r.status_code == 409 and r.json()["detail"] == reg.LAUNCHED_CAP_MESSAGE
    assert "2 games running" in reg.LAUNCHED_CAP_MESSAGE
    assert len(game_api["calls"]) == 2 and ok(poll(a, third))["state"] == "open"
    ok(post(b, open_lobby(b, g), "start"))  # another account isn't affected
    # one game ends, the other is abandoned: both free a slot
    mine = [s for s in REGISTRY.sessions.values() if s.created_by == a.me["identity_id"]]
    assert len(mine) == 2
    REGISTRY.complete(session_id=mine[0].session_id, game_id=g["game_id"], reason="Black won", now=clock.t)
    assert ok(post(a, third, "start"))["state"] == "launched"
    fourth = open_lobby(a, g)
    assert post(a, fourth, "start").status_code == 409
    mine = [s for s in REGISTRY.sessions.values() if s.created_by == a.me["identity_id"]]
    REGISTRY.complete(session_id=mine[0].session_id, game_id=g["game_id"], reason=reg.ABANDONED, now=clock.t)
    assert ok(post(a, fourth, "start"))["state"] == "launched"


@pytest.mark.django_db
def test_launched_games_on_a_dead_server_do_not_count(game_api, clock):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    for _ in range(2):
        ok(post(a, open_lobby(a, g), "start"))
    clock.t += reg.SERVER_TTL_SECONDS + 1  # the game server stopped heartbeating
    g2 = game(lobby=CHECKERS, app_name="Game 2")
    assert ok(post(a, open_lobby(a, g2), "start"))["state"] == "launched"


def test_lobbies_max_is_500():
    assert reg.LOBBIES_MAX == 500 and reg.LOBBIES_PER_CREATOR == 3 and reg.LOBBY_LIFETIME_SECONDS == 1800


@pytest.mark.django_db
def test_game_page_lists_waiting_lobbies(game_api):
    a = person("Ann")
    g = game(lobby=CHECKERS)
    lid = open_lobby(a, g)
    data = ok(APIClient().get(f"/api/v2/games/{g['game_id']}"))
    assert data["lobbies"] == [{"lobby_id": lid, "state": "open", "settings": {},
                                "players": {"count": 1, "max": 2}, "host": "Ann"}]


# ------------------------------------------------------------------------------------------------- abuse
@pytest.mark.django_db
@pytest.mark.parametrize("origin", [None, "https://game.loki-console.com", "https://evil.example.com"])
def test_post_needs_the_launcher_origin(game_api, origin):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    assert post(a, lid, "start", origin=origin).status_code == 403
    assert not game_api["calls"]


@pytest.mark.django_db
def test_post_needs_a_json_body(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    url = f"/api/v2/lobbies/{lid}/start"
    assert a.post(url, {"x": "1"}, HTTP_ORIGIN=ORIGIN).status_code == 403  # form post
    assert a.post(url, "[]", content_type="application/json", HTTP_ORIGIN=ORIGIN).status_code == 403
    assert a.post(url, "{", content_type="application/json", HTTP_ORIGIN=ORIGIN).status_code == 403
    assert a.post(url, "{}", content_type="text/plain", HTTP_ORIGIN=ORIGIN).status_code == 403
    assert not game_api["calls"]


@pytest.mark.django_db
def test_three_tabs_behind_one_nat_are_not_throttled(game_api, clock):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    tabs = [a, person("Bob"), person("Cy")]  # same IP (one home NAT)
    for _ in range(40):  # one minute of 1.5 s polls each = 120 requests from one IP
        clock.t += 1.5
        for t in tabs:
            assert poll(t, lid).status_code == 200


@pytest.mark.django_db
def test_lobby_poll_throttles_per_identity_and_per_ip(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    for _ in range(120):
        assert poll(a, lid).status_code == 200
    r = poll(a, lid)
    assert r.status_code == 429 and 0 < int(r["Retry-After"]) <= 60
    assert poll(person("Bob"), lid).status_code == 200  # Bob on the same IP has his own identity bucket
    for i in range(478):  # IP total so far 122 -> 600
        assert poll(person(f"N{i}"), lid).status_code == 200
    assert poll(person("Late"), lid).status_code == 429
    assert poll(person("Away", ip="198.51.100.7"), lid).status_code == 200


@pytest.mark.django_db
def test_lobby_poll_bucket_is_not_the_sessions_bucket(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(lobby=CHECKERS))
    for _ in range(120):
        a.get(f"/api/v2/sessions/{uuid.uuid4()}", HTTP_X_FORWARDED_FOR=f"{a.ip}, {HOP}")
    assert a.get(f"/api/v2/sessions/{uuid.uuid4()}", HTTP_X_FORWARDED_FOR=f"{a.ip}, {HOP}").status_code == 429
    assert poll(person("Bob"), lid).status_code == 200


@pytest.mark.django_db
def test_lobby_writes_throttled_60_per_minute(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, lobby=CHONK))
    for _ in range(60):
        assert post(a, lid, "sit", {"team": 0, "seat": 0}).status_code == 200
    assert post(a, lid, "sit", {"team": 0, "seat": 0}).status_code == 429


# ------------------------------------------------------------------- Castle seat grid (feedback 2026-12-19 step 3)
# owner 0a5e6e7b: "i need to assign bots to seats / we are limited to 2 people per game": the host seats bots by hand,
# any split (uneven is the host's choice, nothing fills it), Start needs someone on each side, Watch bots stays
CASTLE_GRID = {"teams": ["West", "East"], "seats": 10, "bots": "seat", "bots_max": 9, "every_team": True,
               "watch_bots": True}


@pytest.mark.django_db
def test_castle_grid_start_needs_someone_on_each_side(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, lobby=CASTLE_GRID))
    data = ok(poll(a, lid))
    assert data["layout"]["per_team"] == [5, 5] and data["refusal"] == "Put a player or a bot on East."
    r = post(a, lid, "start")
    assert r.status_code == 409 and r.json()["detail"] == "Put a player or a bot on East."
    ok(post(a, lid, "bot", {"team": 1, "seat": 3, "on": True}))
    assert ok(poll(a, lid))["refusal"] is None
    assert ok(post(a, lid, "start"))["state"] == "launched"
    assert game_api["calls"][0]["lineup"] == [{"team": 0, "seat": 0, "identity_id": a.me["identity_id"], "name": "Ann"},
                                              {"team": 1, "seat": 3, "bot": True}]  # no bot anywhere else


@pytest.mark.django_db
def test_castle_grid_uneven_sides_start_as_seated(game_api):
    a, b, c = person("Ann"), person("Bob"), person("Cy")
    lid = open_lobby(a, game(players_max=10, lobby=CASTLE_GRID))
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))
    ok(post(c, lid, "sit", {"team": 0, "seat": 2}))
    ok(post(a, lid, "bot", {"team": 1, "seat": 0, "on": True}))
    ok(post(a, lid, "bot", {"team": 1, "seat": 4, "on": True}))
    assert ok(post(a, lid, "start"))["state"] == "launched"
    line = game_api["calls"][0]["lineup"]
    assert [(e["team"], e["seat"], e.get("bot", False)) for e in line] == [
        (0, 0, False), (0, 1, False), (0, 2, False), (1, 0, True), (1, 4, True)]  # 3 v 2, no fill


@pytest.mark.django_db
def test_castle_grid_watch_bots_plays_the_seated_bots(game_api):
    a = person("Ann")
    lid = open_lobby(a, game(players_max=10, lobby=CASTLE_GRID))
    data = ok(post(a, lid, "stand"))
    assert data["watch_bots"] is True and data["refusal"] == "Put a player or a bot on West."
    ok(post(a, lid, "bot", {"team": 0, "seat": 0, "on": True}))
    ok(post(a, lid, "bot", {"team": 0, "seat": 1, "on": True}))
    ok(post(a, lid, "bot", {"team": 1, "seat": 0, "on": True}))
    assert ok(poll(a, lid))["refusal"] is None
    data = ok(post(a, lid, "start"))
    assert data["state"] == "launched" and data["watch_bots"] is True
    assert game_api["calls"][0]["lineup"] == [{"team": 0, "seat": 0, "bot": True}, {"team": 0, "seat": 1, "bot": True},
                                              {"team": 1, "seat": 0, "bot": True}]

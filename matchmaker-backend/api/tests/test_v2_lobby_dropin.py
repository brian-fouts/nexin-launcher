"""Launcher lobby for non-roster-locked games (feedback 2026-12-17 step 3, owner 6f35b413: "every multiplayer game
except tower defense needs the same lobby"; CTO L1-L5, R3). Bounty Hunters (a list of 8 + a bots count) and the
co-op mazes (a list of `seats`, no bots) open the lobby at Create, the host starts, and players still drop in after
Start. Fake clock; the game's control API is faked."""
import json

import pytest

from api.tests.test_v2_lobby import (TOP_KEYS, clock, create, game, game_api, ok, open_lobby, person,  # noqa: F401
                                     poll, post)
from api.tests.test_v2_lobby_launch import _accept, _finish, _grid, _propose, beat, ticket_url
from api.v2.registry import REGISTRY

BOUNTY_SCHEMA = [{"key": "bots", "type": "number", "min": 0, "max": 7, "default": 3},
                 {"key": "kill_limit", "type": "number", "min": 5, "max": 50, "default": 15}]
BOUNTY = {"teams": ["Hunters"], "seats": 8, "bots": "count", "bots_max": 7}
MAZE_SCHEMA = [{"key": "seats", "type": "number", "min": 1, "max": 8, "default": 8}]
MAZE = {"teams": ["Players"], "seats_setting": "seats", "bots": "none"}
FORBIDDEN = ("server_id", "control_url", "control_token", "ip", "ip_address", "frontend_url")


def bounty(**over):
    return game(players_max=8, schema=BOUNTY_SCHEMA, lobby=BOUNTY, roster_locked=False, lineup_drop_in=True, **over)


def maze(**over):
    return game(players_max=8, schema=MAZE_SCHEMA, lobby=MAZE, roster_locked=False, lineup_drop_in=True, **over)


def no_secrets(data):
    text = json.dumps(data)
    for key in FORBIDDEN:
        assert f'"{key}"' not in text, key


def start(host, lid):
    data = ok(post(host, lid, "start"))
    assert data["state"] == "launched"
    return data["session_id"]


# ------------------------------------------------------------------------------------------- create
@pytest.mark.django_db
@pytest.mark.parametrize("make", [bounty, maze])
def test_create_opens_a_lobby_for_a_non_roster_locked_game(game_api, make):
    a = person("Ann")
    g = make()
    r = create(a, g)
    assert r.status_code == 201 and set(r.json()) == {"lobby_id"}  # invite link = lobby id only (L1)
    data = ok(poll(a, r.json()["lobby_id"]))
    assert set(data) == TOP_KEYS and data["session_id"] is None and data["drop_in"] is False
    no_secrets(data)
    assert game_api["calls"] == []  # nothing launched yet


@pytest.mark.django_db
def test_old_sdk_without_lineup_drop_in_still_launches_at_create(game_api):
    """New matchmaker, old arcade-backend (R3): its SDK would lock the roster to a lineup, so no lobby for it."""
    g = game(players_max=8, schema=BOUNTY_SCHEMA, lobby=BOUNTY, roster_locked=False)
    data = ok(create(person(), g), 201)
    assert set(data) == {"session_id", "url"} and game_api["calls"][0]["lineup"] is None


@pytest.mark.django_db
def test_mixed_release_old_sdk_server_blocks_the_lobby(game_api):
    g = bounty()
    from api.tests.test_v2 import register
    assert register(g["c"], players={"min": 1, "max": 8}, settings_schema=BOUNTY_SCHEMA, lobby=BOUNTY,
                    roster_locked=False).status_code == 201  # an old release, still serving
    assert set(ok(create(person(), g), 201)) == {"session_id", "url"}


@pytest.mark.django_db
def test_one_seat_maze_still_launches_at_once(game_api):
    """L5: a single-seat layout (a solo maze, like Tower Defense) skips the lobby."""
    data = ok(create(person(), maze(), {"seats": 1}), 201)
    assert set(data) == {"session_id", "url"}


# ------------------------------------------------------------------------------------------- host only
@pytest.mark.django_db
def test_start_and_bots_are_host_only(game_api):
    a, b = person("Ann"), person("Bob")
    g = bounty()
    lid = open_lobby(a, g)
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))
    assert post(b, lid, "bots", {"count": 2}).status_code == 403
    assert post(b, lid, "start").status_code == 403
    assert ok(poll(a, lid))["state"] == "open"


# ------------------------------------------------------------------------------------------- bounty bots
@pytest.mark.django_db
def test_bounty_bots_never_exceed_eight_minus_seated_humans(game_api):
    a = person("Ann")
    g = bounty()
    lid = open_lobby(a, g, {"bots": 3})
    assert ok(poll(a, lid))["bots"] == 3  # the create form's Bots is the lobby default
    people = [person(f"P{i}") for i in range(2)]
    for i, p in enumerate(people, start=1):
        ok(post(p, lid, "sit", {"team": 0, "seat": i}))
    data = ok(poll(a, lid))
    assert data["bots_limit"] == 5  # 8 seats - 3 humans
    assert post(a, lid, "bots", {"count": 6}).status_code == 409  # the server enforces it, not only the form
    assert ok(post(a, lid, "bots", {"count": 5}))["bots"] == 5
    late = person("Late")
    assert ok(post(late, lid, "sit", {"team": 0, "seat": 3}))["bots"] == 4  # a human sitting sends a bot home
    start(a, lid)
    lineup = game_api["calls"][0]["lineup"]
    humans = [e for e in lineup if not e.get("bot")]
    assert len(humans) == 4 and len(lineup) - len(humans) == 4 and len(lineup) <= 8


@pytest.mark.django_db
def test_maze_takes_no_bots_and_starts_with_one_human(game_api):
    a = person("Ann")
    g = maze()
    lid = open_lobby(a, g, {"seats": 4})
    assert post(a, lid, "bots", {"count": 1}).status_code == 400
    sid = start(a, lid)
    assert game_api["calls"][0]["lineup"] == [{"team": 0, "seat": 0, "identity_id": a.me["identity_id"],
                                               "name": "Ann"}]
    assert sid


# ------------------------------------------------------------------------------------------- drop-ins
@pytest.mark.django_db
def test_launched_bounty_stays_open_for_drop_ins(game_api):
    a, cy = person("Ann"), person("Cy")
    g = bounty()
    lid = open_lobby(a, g, {"bots": 7})
    sid = start(a, lid)
    session = REGISTRY.sessions[sid]
    assert session.state == "in_progress" and not session.roster_locked
    mine, theirs = ok(poll(a, lid)), ok(poll(cy, lid))
    assert set(theirs) == TOP_KEYS and theirs["drop_in"] is True and mine["drop_in"] is False
    no_secrets(theirs)
    row = ok(cy.get(f"/api/v2/games/{g['game_id']}"))["sessions"][0]
    assert row["actions"]["join"] is True and row["actions"]["full"] is False
    r = ticket_url(cy, sid)
    assert r.status_code == 200 and set(r.json()) == {"url"}  # the game's join URL only (L1)
    assert g["server_id"] not in r.json()["url"]


@pytest.mark.django_db
def test_ninth_bounty_player_gets_full_not_a_500(game_api):
    a = person("Ann")
    g = bounty()
    sid = start(a, open_lobby(a, g, {"bots": 7}))
    for i in range(7):  # 7 drop-ins: 8 humans with Ann (the game sends a bot home for each)
        assert ticket_url(person(f"D{i}", ip=f"203.0.113.{10 + i}"), sid).status_code == 200
    r = ticket_url(person("Ninth", ip="203.0.113.99"), sid)
    assert r.status_code == 409 and "full" in r.json()["detail"]


@pytest.mark.django_db
def test_lineup_player_keeps_their_seat_against_drop_ins(game_api):
    """L3: a drop-in can't take a lineup seat: Ann (lineup) counts as seated before she connects."""
    a = person("Ann")
    g = game(players_max=2, schema=[{**MAZE_SCHEMA[0], "max": 2, "default": 2}], lobby=MAZE, roster_locked=False,
             lineup_drop_in=True)
    b = person("Bob")
    lid = open_lobby(a, g, {"seats": 2})
    ok(post(b, lid, "sit", {"team": 0, "seat": 1}))
    sid = start(a, lid)
    r = ticket_url(person("Cy", ip="203.0.113.77"), sid)
    assert r.status_code == 409 and "full" in r.json()["detail"]


@pytest.mark.django_db
def test_heartbeat_with_a_lineup_keeps_a_non_roster_locked_session_open(game_api):
    """After a matchmaker restart the heartbeat rebuilds the session: a lineup no longer forces the roster locked when
    the game isn't roster-locked (drop-ins keep working)."""
    a, cy = person("Ann"), person("Cy")
    g = bounty()
    sid = start(a, open_lobby(a, g))
    lineup = game_api["calls"][0]["lineup"]
    REGISTRY.sessions.clear()
    beat(g, {"session_id": sid, "state": "in_progress", "roster": [a.me["identity_id"]], "roster_locked": False,
             "connected_players": [a.me["identity_id"]], "active_players": [], "watchers": 0, "lineup": lineup})
    assert not REGISTRY.sessions[sid].roster_locked
    assert ticket_url(cy, sid).status_code == 200


# ------------------------------------------------------------------------------------------- rematch
@pytest.mark.django_db
def test_non_roster_locked_rematch_goes_back_to_the_lobby_with_the_drop_ins(game_api):
    """L4: _rematch_layout says "lobby" for a non-roster-locked game too; who dropped in keeps a seat."""
    a, cy = person("Ann"), person("Cy")
    g = bounty()
    sid = start(a, open_lobby(a, g, {"bots": 2}))
    ids = [a.me["identity_id"], cy.me["identity_id"]]
    beat(g, {"session_id": sid, "state": "in_progress", "roster": ids, "roster_locked": False,
             "connected_players": ids, "active_players": ids, "watchers": 0,
             "lineup": game_api["calls"][0]["lineup"]})
    _finish(g, sid)
    offer = ok(_propose(g, sid, a), 201)
    assert set(offer) == {"offer_id", "expires_at", "lobby_id", "lobby_url"}
    data = ok(poll(a, offer["lobby_id"]))
    seats = _grid(data)[0]
    assert seats[0] == ("Ann", False) and seats[1][0] is not None and data["bots"] == 2  # Cy's seat held, bots kept
    late = ok(_accept(g, offer, cy), 201)  # everyone accepted: it launches with the kept seats, Cy included
    assert cy.me["identity_id"] in late["tickets"]
    lineup = game_api["calls"][-1]["lineup"]
    assert {e.get("identity_id") for e in lineup if not e.get("bot")} == set(ids)


@pytest.mark.django_db
@pytest.mark.parametrize("roster,cys", [("unlocked", "Cy"), ("locked", "Player")])
def test_a_drop_in_keeps_their_name_in_the_rematch_of_an_unlocked_game(game_api, roster, cys):
    """Nexin Nebula: whoever joined a running match was "Player" on everybody's scoreboard in the rematch. The other
    games stay as they were."""
    a, cy = person("Ann"), person("Cy")
    g = bounty(roster=roster)
    sid = start(a, open_lobby(a, g))
    ids = [a.me["identity_id"], cy.me["identity_id"]]
    beat(g, {"session_id": sid, "state": "in_progress", "roster": ids, "roster_locked": False,
             "connected_players": ids, "active_players": ids, "watchers": 0,
             "lineup": game_api["calls"][0]["lineup"]})
    _finish(g, sid)
    ok(_accept(g, ok(_propose(g, sid, a), 201), cy), 201)
    names = {e["identity_id"]: e["name"] for e in game_api["calls"][-1]["lineup"] if not e.get("bot")}
    assert names == {ids[0]: "Ann", ids[1]: cys}


@pytest.mark.django_db
def test_roster_locked_rematch_still_goes_to_the_lobby(game_api):
    from api.tests.test_v2_lobby_launch import CHECKERS_SWAP, launched
    a, b = person("Ann"), person("Bob")
    g = game(lobby=CHECKERS_SWAP)
    _, sid = launched(a, b, g)
    _finish(g, sid)
    assert "lobby_id" in ok(_propose(g, sid, a), 201)

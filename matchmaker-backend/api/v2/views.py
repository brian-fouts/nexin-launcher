"""Matchmaker API v2 views (docs/matchmaker-spec.md §4 game servers, §5 launcher)."""
import re
import secrets
import time
from urllib.parse import urlencode

from django.conf import settings
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from ..permissions import IsAppAuthenticated
from ..playstats import PLAYSTATS
from .guards import foreign_origin
from . import control, identity as ident, layouts, tickets, titles
from .game_settings import SettingsError, resolve, validate_schema
from .placement import place
from .registry import (GRACE_SECONDS, HEARTBEAT_SECONDS, REMATCH_RESERVE_SECONDS, REGISTRY, RuleError)
from .throttles import (AliasThrottle, CreateSessionThrottle, MySessionsThrottle, SessionInfoThrottle,
                        SessionsOpenThrottle, TicketIdentityThrottle, TicketThrottle)

DEFAULT_FRONTEND_URL_PATTERN = r"^https://[a-z0-9-]+\.loki-console\.com(/[^\s?#]*)?$"


def _now():
    return time.time()


def _err(message, code):
    return Response({"detail": str(message)}, status=code)


_foreign_origin = foreign_origin


LAUNCHER_ONLY = "This can only come from the launcher."


def _int(v, name, lo=0, hi=1000):
    if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
        raise ValueError(f"{name} must be an integer between {lo} and {hi}.")
    return v


# ----------------------------------------------------------------------------------------------- game servers
def _needs_lobby(declared) -> bool:
    return (declared["lobby"] is None and declared["layout_by_setting"] is None and declared["mode"] == "creatable"
            and getattr(settings, "NEXIN_REQUIRE_LOBBY", True))


def _declared(d) -> dict:
    """What a game says about itself, checked: registering and announcing share it. Raises ValueError/SettingsError."""
    name = str(d.get("name") or "").strip()[:100]
    if not name:
        raise ValueError("name is required.")
    frontend_url = str(d.get("frontend_url") or "")
    pattern = getattr(settings, "NEXIN_FRONTEND_URL_PATTERN", DEFAULT_FRONTEND_URL_PATTERN)
    if not re.match(pattern, frontend_url):
        raise ValueError("frontend_url must be a public https URL on the game's own host.")
    mode = d.get("mode")
    if mode not in ("creatable", "singleton"):
        raise ValueError("mode must be creatable or singleton.")
    roster = d.get("roster", "locked")
    if roster not in ("locked", "unlocked"):
        raise ValueError("roster must be locked or unlocked.")
    players = d.get("players") or {}
    pmin = _int(players.get("min"), "players.min", 1)
    pmax = _int(players.get("max"), "players.max", 1)
    if pmin > pmax:
        raise ValueError("players.min can't exceed players.max.")
    wmax = _int((d.get("watchers") or {}).get("max", 0), "watchers.max", 0)
    schema = validate_schema(d.get("settings_schema"))
    # launcher lobby (spec §13, launcher-lobby.md D4): optional until step 8; bad -> 400
    lobby = None if d.get("lobby") is None else layouts.validate_layout(
        d["lobby"], schema=schema, players_max=pmax)
    by_setting = layouts.validate_by_setting(d.get("layout_by_setting"), schema=schema, players_max=pmax)
    if by_setting and lobby is None:
        if not layouts.covers_every_choice(by_setting, schema):
            raise ValueError("layout_by_setting needs a layout for every choice, or a lobby for the rest.")
    roster_locked = d.get("roster_locked", True)
    if not isinstance(roster_locked, bool):
        raise ValueError("roster_locked must be true or false.")
    lineup_drop_in = d.get("lineup_drop_in") is True  # newer SDKs (R3): a lobby for non-roster-locked games
    empty_seconds = _int(d.get("empty_seconds", GRACE_SECONDS), "empty_seconds", 0)  # 0: an empty match stays
    return {"name": name, "frontend_url": frontend_url, "mode": mode, "roster": roster, "players_min": pmin,
            "players_max": pmax, "watchers_max": wmax, "settings_schema": schema, "lobby": lobby,
            "layout_by_setting": by_setting, "roster_locked": roster_locked, "lineup_drop_in": lineup_drop_in,
            "empty_seconds": empty_seconds}


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def register(request):
    d = request.data or {}
    try:
        declared = _declared(d)
        control_url = str(d.get("control_url") or "")
        if not re.match(r"^https?://[^\s/]+(/\S*)?$", control_url):
            raise ValueError("control_url must be an http(s) URL.")
        control_token = str(d.get("control_token") or "")
        if len(control_token) < 32:
            raise ValueError("control_token must be at least 32 characters.")
        release = str(d.get("release") or "")
        if not re.match(r"^[0-9a-f]{0,40}$", release):
            raise ValueError("release must be a git SHA (image tag).")
        draining = d.get("draining") is True
        capacity = _int(d.get("capacity", 0), "capacity", 0, 1000)
        pre_lobby = _needs_lobby(declared)
        if pre_lobby and not draining:
            # spec §13 step 8: every game resolves its roster in the launcher lobby. A draining release (an old,
            # pre-lobby one finishing its matches) is exempt: it gets no new sessions anyway (launcher-lobby.md D3).
            raise ValueError("lobby is required: update the game server SDK (spec §13).")
    except (ValueError, SettingsError) as e:
        return _err(e, status.HTTP_400_BAD_REQUEST)
    server = REGISTRY.register(
        game_id=str(request.app.app_id), control_url=control_url, control_token=control_token, now=_now(),
        release=release, draining=draining, drain_only=pre_lobby, capacity=capacity,
        start_id=str(d.get("start_id") or "")[:100], **declared,
    )
    return Response({"server_id": server.server_id, "heartbeat_seconds": HEARTBEAT_SECONDS},
                    status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def announce(request):
    """A game's deploy: "I'm a game, these are my modes, my servers are made from this template" (docs/game-servers.md).
    Kept in the database, so the game is offered with none of its servers running."""
    d = request.data or {}
    try:
        declared = _declared(d)
        title = str(d.get("title") or "")
        if not titles.NAME.fullmatch(title):
            raise ValueError("title must be <namespace>/<name> or <namespace>/<name>/<game>.")
        if declared["mode"] != "creatable":
            raise ValueError("only creatable games start on demand.")
        if _needs_lobby(declared):
            raise ValueError("lobby is required: update the game server SDK (spec §13).")
    except (ValueError, SettingsError) as e:
        return _err(e, status.HTTP_400_BAD_REQUEST)
    titles.announce(request.app, title, declared, _now())
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def heartbeat(request):
    d = request.data or {}
    sessions = d.get("sessions") or []
    if not isinstance(sessions, list):
        return _err("sessions must be a list.", 400)
    snapshots, now = [s for s in sessions if isinstance(s, dict)], _now()
    try:
        close = REGISTRY.heartbeat(server_id=d.get("server_id"), game_id=str(request.app.app_id),
                                   snapshots=snapshots, now=now,
                                   draining=d["draining"] if isinstance(d.get("draining"), bool) else None)
        game_name = REGISTRY.server(d.get("server_id")).name
    except RuleError as e:
        return _err(e, e.status)
    PLAYSTATS.heartbeat(server_id=str(d.get("server_id")), game_name=game_name, snapshots=snapshots, now=now)
    return Response({"close": close})


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def complete(request, session_id):
    d = request.data or {}
    try:
        roster = d.get("roster")
        watchers = d.get("watchers")
        REGISTRY.complete(session_id=str(session_id), game_id=str(request.app.app_id),
                          reason=str(d.get("reason") or ""), now=_now(),
                          roster=roster if isinstance(roster, list) else None,
                          watchers=watchers if isinstance(watchers, int) and not isinstance(watchers, bool) else None)
    except RuleError as e:
        return _err(e, e.status)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def validate_ticket(request):
    try:
        data = tickets.redeem(str((request.data or {}).get("ticket") or ""), game_id=str(request.app.app_id))
    except tickets.TicketError as e:
        return _err(e, status.HTTP_401_UNAUTHORIZED)
    return Response(data)


def _connect_url(server, session, ticket):
    connect = session.connect or {}
    params = dict(connect.get("params") or {})
    params.update({"ticket": ticket, "session_id": session.session_id})
    base = server.frontend_url.rstrip("/") + (("/" + connect["path"].lstrip("/")) if connect.get("path") else "")
    return f"{base}?{urlencode(params)}"


def _create(server, *, creator, settings_, watchers_allowed, now, reserved_for=None, reserve_seconds=0.0,
            lineup=None):
    extra = {"lineup": lineup} if lineup is not None else {}
    server, created = place(server, now, settings=settings_, watchers_allowed=watchers_allowed, creator=creator, **extra)
    return REGISTRY.add_created_session(
        server=server, session_id=created["session_id"], settings=settings_, watchers_allowed=watchers_allowed,
        creator=creator["identity_id"], now=now, connect=created["connect"], reserved_for=reserved_for,
        reserve_seconds=reserve_seconds, lineup=lineup,
    )


def _player_url(server, session, who, now):
    REGISTRY.check_player_ticket(session, who["identity_id"], now)
    session.played.add(who["identity_id"])
    session.names[who["identity_id"]] = (str(who.get("name") or "Player").strip() or "Player")[:40]
    t = tickets.issue(identity=who, game_id=server.game_id, session_id=session.session_id, role="player",
                      settings_=session.settings, watchers_allowed=session.watchers_allowed, now=now)
    return _connect_url(server, session, t)


WATCHER_KINDS = {"alias", "discord", "anonymous"}


def _watcher_identities(raw, limit):
    """The watchers a game named for its rematch (so they keep their names), or None if it sent none."""
    if not isinstance(raw, list):
        return None
    out = []
    for w in raw[:max(0, limit)]:
        if not isinstance(w, dict) or not str(w.get("identity_id") or ""):
            raise RuleError("watchers: each needs an identity_id.", 400)
        kind = str(w.get("kind") or "alias")
        out.append({"identity_id": str(w["identity_id"])[:100], "name": (str(w.get("name") or "Watcher").strip() or "Watcher")[:40],
                    "kind": kind if kind in WATCHER_KINDS else "alias"})
    return out


def _watcher_urls(server, session, count, now, identities=None):
    urls = []
    for i in range(len(identities) if identities is not None else count):
        who = identities[i] if identities is not None else ident.anonymous_watcher()
        t = tickets.issue(identity=who, game_id=server.game_id, session_id=session.session_id,
                          role="watcher", settings_=session.settings, watchers_allowed=session.watchers_allowed,
                          now=now)
        urls.append(_connect_url(server, session, t))
    return urls


def _rematch_create(offer, server, names, now, lineup=None):
    """Create the rematch session and hand out tickets: accepted players + the old session's watchers.

    The creator (the game's host) is the old session's host if they already accepted, else the proposer (who always
    has). A creator who never accepted would never connect, and the SDK closes a session whose creator doesn't come
    within CREATOR_TIMEOUT (60 s). An old host who accepts after the session exists does not become the creator
    (late acceptance, rematch_accept). Bling My Grunt 2026-12-11 step 1, B1/B4."""
    lead = offer.old_host if offer.old_host and offer.old_host in offer.accepted else offer.proposer
    creator = {"identity_id": lead, "name": names.get(lead, "Player")}
    reserve = REMATCH_RESERVE_SECONDS if server.players_max > 2 and lineup is None else 0.0
    session = _create(server, creator=creator, settings_=offer.settings, watchers_allowed=offer.watchers_allowed,
                      now=now, reserved_for=offer.eligible if reserve else None, reserve_seconds=reserve, lineup=lineup)
    offer.new_session_id = session.session_id
    urls = {i: _player_url(server, session, {"identity_id": i, "name": names.get(i, "Player"), "kind": "player"}, now)
            for i in offer.accepted}
    named = getattr(offer, "watcher_identities", None)
    if not offer.watchers_allowed:
        named = []
    return session, urls, _watcher_urls(server, session, offer.watchers if offer.watchers_allowed else 0, now, named)


def _lobby_url(lobby_id: str) -> str:
    return f"{settings.NEXIN_WRITE_ORIGINS[0].rstrip('/')}/join/{lobby_id}"


def _rematch_layout(servers, server, chosen):
    """How a rematch starts (spec §13 Rematch): ("lobby", layout) for every game whose Create opens a lobby, roster-
    locked or not (feedback 2026-12-17 step 3, CTO L4: the rematch goes back to the lobby, old seats kept, drop-ins
    too); ("now", None) for a non-roster-locked lobby game on an older SDK that would lock a lineup (R3: the new
    session starts at once, the others follow as they accept); (None, None) for servers without a lobby (today's
    offer flow)."""
    layout = _lobby_layout(servers, server, chosen)
    if layout is not None:
        return "lobby", layout
    if server.lobby_capable and not server.draining and not server.roster_locked:
        return "now", None
    return None, None


def _rematch_launch(offer, server, layout, names, now):
    """Everyone accepted (or only one human played): launch with the old lineup, Checkers sides swapped."""
    lineup = REGISTRY.lineup(REGISTRY.rematch_lobby(server=server, layout=layout, offer=offer, names=names, now=now,
                                                    store=False))
    return _rematch_create(offer, server, names, now, lineup=lineup)


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def rematch(request, session_id):
    d = request.data or {}
    now = _now()
    proposer = d.get("proposer") or {}
    pid = str(proposer.get("identity_id") or "")
    names = {pid: str(proposer.get("name") or "Player")}
    game_id = str(request.app.app_id)
    try:
        servers = REGISTRY.serving_servers(game_id, now)  # a rematch goes to the newest release
        if not servers:
            raise RuleError("Register first.", 404)
        server = servers[0]
        schema_settings = resolve(server.settings_schema, d.get("settings"))
        offer = REGISTRY.propose_rematch(old_session_id=str(session_id), game_id=game_id, proposer=pid,
                                         settings=schema_settings,
                                         watchers_allowed=bool(d.get("watchers_allowed", True)), now=now)
        offer.watcher_identities = _watcher_identities(d.get("watchers"), server.watchers_max)
        how, layout = _rematch_layout(servers, server, schema_settings)
        # nobody else to accept: Play again, immediately. Single-player games, and a multiplayer game one human played
        # (Castle Squabble vs bots; owner 2026-12-10: "the rematch button doesn't seem to work" - it waited for a
        # second human forever). Non-roster-locked games start at once too; the others drop in as they accept.
        if server.players_max == 1 or len(offer.eligible) <= 1 or how == "now":
            if how == "lobby":
                session, urls, watcher_urls = _rematch_launch(offer, server, layout, names, now)
            else:
                session, urls, watcher_urls = _rematch_create(offer, server, names, now)
            return Response({"session_id": session.session_id, "tickets": urls, "watcher_urls": watcher_urls},
                            status=status.HTTP_201_CREATED)
        if how == "lobby":  # others still to accept: the rematch fills in its launcher lobby, old seats kept
            lobby = REGISTRY.rematch_lobby(server=server, layout=layout, offer=offer, names=names, now=now, store=True)
            offer.lobby_id = lobby.lobby_id
            offer.names = names
            return Response({"offer_id": offer.offer_id, "expires_at": offer.expires_at, "lobby_id": lobby.lobby_id,
                             "lobby_url": _lobby_url(lobby.lobby_id)}, status=status.HTTP_201_CREATED)
    except SettingsError as e:
        return _err(e, 400)
    except RuleError as e:
        return _err(e, e.status)
    except control.ControlError as e:
        return _err(e, e.status)
    offer.names = names
    return Response({"offer_id": offer.offer_id, "expires_at": offer.expires_at}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAppAuthenticated])
def rematch_accept(request, offer_id):
    d = request.data or {}
    now = _now()
    who = d.get("identity") or {}
    wid = str(who.get("identity_id") or "")
    game_id = str(request.app.app_id)
    try:
        offer = REGISTRY.accept_rematch(offer_id=str(offer_id), game_id=game_id, identity_id=wid, now=now)
        names = getattr(offer, "names", {})
        names[wid] = str(who.get("name") or "Player")
        offer.names = names
        if offer.lobby_id:
            return _rematch_accept_lobby(offer, who, wid, names, now)
        servers = REGISTRY.serving_servers(game_id, now)  # a rematch goes to the newest release
        if not servers:
            raise RuleError("Register first.", 404)
        server = servers[0]
        if offer.new_session_id is None:
            if len(offer.accepted) < 2:
                return Response({"waiting": True, "expires_at": offer.expires_at})
            session, urls, watcher_urls = _rematch_create(offer, server, names, now)
            return Response({"session_id": session.session_id, "tickets": urls, "watcher_urls": watcher_urls},
                            status=status.HTTP_201_CREATED)
        # Late acceptance: the rematch already exists; hand this player a ticket if a seat is free.
        session = REGISTRY.session(offer.new_session_id)
        server = REGISTRY.server(session.server_id)  # the server that holds the rematch, not merely the newest
        url = _player_url(server, session, {"identity_id": wid, "name": names[wid], "kind": "player"}, now)
        return Response({"session_id": session.session_id, "tickets": {wid: url}, "watcher_urls": []})
    except RuleError as e:
        return _err(e, e.status)
    except control.ControlError as e:
        return _err(e, e.status)


def _rematch_accept_lobby(offer, who, wid, names, now):
    """A rematch that fills in a launcher lobby. When the last previous player accepts, the roster is already full and
    it launches at once (the accepter gets their ticket here; the others' polls carry theirs). Otherwise the accepter
    goes to the lobby, their old seat kept for them."""
    from . import lobby as lobby_api  # lobby imports views
    lid = offer.lobby_id
    REGISTRY.rematch_lobby_name(lid, wid, names[wid], now)
    if set(offer.eligible) <= set(offer.accepted):
        token = REGISTRY.rematch_lobby_start(lid, now)
        if token and lobby_api._launch(lid, token, now) is None:
            url = REGISTRY.lobby_go(lid, {"identity_id": wid, "name": names[wid], "kind": "player"}, _now(),
                                    lobby_api.mint_player_url, lobby_api.go_used)
            launched = REGISTRY.lobbies.get(lid)
            session = REGISTRY.sessions.get(launched.session_id or "") if launched else None
            if session is not None:
                offer.new_session_id = session.session_id
                named = getattr(offer, "watcher_identities", None) if offer.watchers_allowed else []
                watcher_urls = _watcher_urls(REGISTRY.server(session.server_id), session,
                                             offer.watchers if offer.watchers_allowed else 0, now, named)
                return Response({"session_id": session.session_id, "tickets": {wid: url} if url else {},
                                 "watcher_urls": watcher_urls}, status=status.HTTP_201_CREATED)
    if lid not in REGISTRY.lobbies:
        raise RuleError("The rematch lobby closed.", 410)
    return Response({"waiting": True, "expires_at": offer.expires_at, "lobby_id": lid, "lobby_url": _lobby_url(lid)})


# ----------------------------------------------------------------------------------------------------- launcher
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AliasThrottle])
def identity_alias(request):
    if _foreign_origin(request):
        return _err(LAUNCHER_ONLY, 403)
    try:
        who = ident.new_alias((request.data or {}).get("name"), test=ident.is_test_browser(request))
    except ident.IdentityError as e:
        return _err(e, 400)
    resp = Response({"identity_id": who["identity_id"], "name": who["name"], "kind": who["kind"]}, status=201)
    ident.set_cookie(resp, who)
    return resp


@api_view(["GET"])
@permission_classes([AllowAny])
def identity_me(request):
    who = ident.from_request(request)
    if not who:
        return Response(status=status.HTTP_204_NO_CONTENT)
    # an automated browser still holding a name it picked before test players were marked: the same name, now marked
    renew = who["kind"] == "alias" and ident.is_test_browser(request) and not ident.is_test_id(who["identity_id"])
    if renew:
        who = ident.new_alias(who["name"], test=True)
    resp = Response({"identity_id": who["identity_id"], "name": who["name"], "kind": who["kind"]})
    if renew:
        ident.set_cookie(resp, who)
    return resp


@api_view(["POST"])
@permission_classes([AllowAny])
def identity_logout(request):
    if _foreign_origin(request):
        return _err(LAUNCHER_ONLY, 403)
    resp = Response(status=status.HTTP_204_NO_CONTENT)
    resp.delete_cookie(ident.COOKIE)
    return resp


def _game_summary(game_id, servers, sessions, slug):
    s = servers[-1]
    active_users = {p for x in sessions for p in x.active_players}
    # a non-roster-locked game (Bounty Hunters: players drop in, a leaver's seat isn't kept for a Rejoin) reports
    # "unlocked" whatever its SDK roster mode
    roster = s.roster if s.roster_locked else "unlocked"
    return {"game_id": game_id, "slug": slug, "name": s.name, "mode": s.mode, "roster": roster,
            "players": {"min": s.players_min, "max": s.players_max}, "watchers": {"max": s.watchers_max},
            "active_sessions": len(sessions), "active_users": len(active_users)}


@api_view(["GET"])
@permission_classes([AllowAny])
def games(request):
    now = _now()
    REGISTRY.prune(now)
    by_game = {}
    for server in sorted(list(REGISTRY.servers.values()), key=lambda s: bool(s.title)):  # a title describes its game
        by_game.setdefault(server.game_id, []).append(server)
    slugs = REGISTRY.game_slugs(now)
    out = [_game_summary(g, srv, REGISTRY.sessions_for_game(g, now), slugs[g]) for g, srv in by_game.items()]
    return Response(sorted(out, key=lambda g: g["name"].lower()))


@api_view(["GET"])
@permission_classes([AllowAny])
def game_detail(request, game):
    """One game by its friendly name (`/games/checkers`); an old link's game id still resolves."""
    now = _now()
    game_id = REGISTRY.resolve_game(game, now)
    servers = REGISTRY.live_servers(game_id, now) if game_id else []
    if not servers:
        return _err("This game isn't running right now.", 404)
    who = ident.from_request(request)
    me = who["identity_id"] if who else None
    sessions = REGISTRY.sessions_for_game(str(game_id), now)
    data = _game_summary(game_id, servers, sessions, REGISTRY.game_slugs(now)[game_id])
    data["settings_schema"] = servers[-1].settings_schema
    data["sessions"] = []
    for x in sorted(sessions, key=lambda x: x.created_at):
        data["sessions"].append(_session_row(x, REGISTRY.servers[x.server_id], me, now))
    # launcher lobbies waiting for players ("Lobby n/m" rows, spec §13 step 3)
    data["lobbies"] = [REGISTRY.lobby_row(lb) for lb in
                       sorted(REGISTRY.lobbies_for_game(str(game_id), now), key=lambda lb: lb.created_at)]
    return Response(data)


def _session_row(x, server, me, now):
    """One match as the launcher shows it (game page and invite page: same keys, docs/tech/sharing-links.md S2)."""
    taken = REGISTRY.seats_taken(x, server, now)
    return {
        "session_id": x.session_id, "state": x.state, "settings": x.settings,
        "players": {"count": len(taken), "max": REGISTRY.seat_cap(x, server)},
        # owner: "the matchmaker needs to show the roster for who is in the game": names, the host first
        "roster": [{"name": x.names.get(i, "Player"), "host": i == x.created_by}
                   for i in sorted(taken, key=lambda i: (i != x.created_by, x.names.get(i, "")))],
        "watchers": {"count": x.watchers, "max": server.watchers_max if x.watchers_allowed else 0},
        "watchers_allowed": x.watchers_allowed, "actions": REGISTRY.actions_for(x, me, now),
        "you_are_in": REGISTRY.is_rostered_live(x, me, now),
        # you have the game open (last heartbeat): the chip without Rejoin
        "connected": REGISTRY.is_connected(x, me),
    }


UUID_RE = re.compile(r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$", re.IGNORECASE)
ENDED = "This game has ended."


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([SessionInfoThrottle])
def session_info(request, session_id):
    """Invite page (spec §10 step 1): one match by its id. Only canonical UUIDs; anything else, finished or unknown
    gets the same 404 and the path id is never echoed (S1, S3). Per-viewer `actions`: never cached (S5). O(1) (P1)."""
    now = _now()
    sid = str(session_id)
    found = REGISTRY.live_session(sid.lower(), now) if UUID_RE.fullmatch(sid) else None
    if found is None:
        body = {"error": ENDED}
        game_id = REGISTRY.ended_game_id(sid.lower(), now) if UUID_RE.fullmatch(sid) else None
        slug = REGISTRY.game_slugs(now).get(game_id) if game_id else None
        if slug:
            body["game_id"] = game_id
            body["game_slug"] = slug
        resp = Response(body, status=status.HTTP_404_NOT_FOUND)
    else:
        session, server = found
        who = ident.from_request(request)
        me = who["identity_id"] if who else None
        resp = Response({"game_id": server.game_id, "game_slug": REGISTRY.game_slugs(now).get(server.game_id),
                         "game_name": server.name, "mode": server.mode,
                         "session": {**_session_row(session, server, me, now),
                                     # /rejoin/<id> may bring you straight back (a reload; unlocked rosters only)
                                     "may_return": REGISTRY.may_return(session, me, now)}})
    resp["Cache-Control"] = "no-store"
    return resp


OPEN_SESSIONS_MAX = 20


def _joinable_session(x, server, now) -> bool:
    """A live match someone new may still join: not complete, on a heartbeating server that isn't draining, a free
    seat, no rematch reservation, and either a drop-in game (not roster-locked) or a fixed-roster game still waiting
    for players (no lobby lineup: the lobby filled those)."""
    if x.state == "complete" or server.draining or not REGISTRY._alive(server, now):
        return False
    if x.reserved_for and now < x.reserved_until:
        return False
    if len(REGISTRY.seats_taken(x, server, now)) >= REGISTRY.seat_cap(x, server):
        return False
    if server.roster_locked:
        return x.state == "waiting" and not x.lineup and not x.roster_locked
    return True


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([SessionsOpenThrottle])
def open_sessions(request):
    """The games page's "Join a game" strip (feedback 2fc052ee, docs/tech/feedback-2026-12-19-b.md L4): every game's
    open lobbies with a free seat and live matches that still take joiners, newest first, at most 20 (no ?limit).
    Rows are the game page's own (`_session_row` / `lobby_row`, S2) plus game_id, game_name, slug and kind; never
    servers, URLs, hosts or identity ids. One pass over the in-memory registry. Per-viewer `actions`: never cached."""
    now = _now()
    REGISTRY.prune(now)
    slugs = REGISTRY.game_slugs(now)
    found = []  # (created_at, kind, object, server)
    for lb in list(REGISTRY.lobbies.values()):
        if lb.state == "open" and not lb.full() and lb.game_id in slugs:
            found.append((lb.created_at, "lobby", lb, None))
    for x in list(REGISTRY.sessions.values()):
        server = REGISTRY.servers.get(x.server_id)
        if server is not None and x.game_id in slugs and _joinable_session(x, server, now):
            found.append((x.created_at, "live", x, server))
    found.sort(key=lambda f: -f[0])
    who = ident.from_request(request)
    me = who["identity_id"] if who else None
    rows = []
    for _, kind, obj, server in found[:OPEN_SESSIONS_MAX]:
        row = REGISTRY.lobby_row(obj) if kind == "lobby" else _session_row(obj, server, me, now)
        row.update({"game_id": obj.game_id, "game_name": obj.game_name if kind == "lobby" else server.name,
                    "slug": slugs[obj.game_id], "kind": kind})
        rows.append(row)
    resp = Response({"sessions": rows})
    resp["Cache-Control"] = "no-store"
    return resp


def _lobby_layout(servers, server, chosen) -> dict | None:
    """The launcher lobby layout if Create opens a lobby, else None (today's flow: a session at once). A lobby only
    when every serving server registered one and none is draining (capability, not game id: D1/D2) and the layout
    has more than one seat (spec §13, CTO L5). Non-roster-locked games (Bounty Hunters, the mazes) open one too
    (feedback 2026-12-17 step 3, owner: "every multiplayer game ... the same lobby"), but only when every serving
    server's SDK says it plays a lineup and still takes drop-ins (`lineup_drop_in`, R3)."""
    if not all(s.lobby_capable and not s.draining for s in servers):
        return None
    if not server.roster_locked and not all(s.lineup_drop_in for s in servers):
        return None
    layout = server.layout_for(chosen)
    return layout if layout is not None and layout["seats"] > 1 else None


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([CreateSessionThrottle])
def create_session(request, game):
    if _foreign_origin(request):
        return _err(LAUNCHER_ONLY, 403)
    who = ident.from_request(request)
    if not who:
        return _err("Pick a name first.", 401)
    now = _now()
    game_id = REGISTRY.resolve_game(game, now) or ""
    # Draining servers (an older release finishing its matches) get no new sessions: newest release first.
    servers = REGISTRY.serving_servers(str(game_id), now)
    if not servers:
        return _err("This game isn't running right now.", 404)
    if servers[0].mode != "creatable":
        return _err("This game doesn't take new sessions; join the running one.", 409)
    d = request.data or {}
    counts = {s.server_id: 0 for s in servers}
    for x in REGISTRY.sessions_for_game(str(game_id), now):
        counts[x.server_id] = counts.get(x.server_id, 0) + 1
    server = min(servers, key=lambda s: counts.get(s.server_id, 0))  # ties: the newest (list order)
    try:
        chosen = resolve(server.settings_schema, d.get("settings"))
        watchers_allowed = bool(d.get("watchers_allowed", True)) and server.watchers_max > 0
        layout = _lobby_layout(servers, server, chosen)
        if layout is not None:
            lobby = REGISTRY.create_lobby(server=server, layout=layout, settings=chosen,
                                          watchers_allowed=watchers_allowed, creator=who, now=now)
            return Response({"lobby_id": lobby.lobby_id}, status=status.HTTP_201_CREATED)
        session = _create(server, creator=who, settings_=chosen, watchers_allowed=watchers_allowed, now=now)
        url = _player_url(server, session, who, now)
    except SettingsError as e:
        return _err(e, 400)
    except control.ControlError as e:
        return _err(e, e.status)
    except RuleError as e:
        return _err(e, e.status)
    return Response({"session_id": session.session_id, "url": url}, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([TicketThrottle, TicketIdentityThrottle])
def session_ticket(request, session_id):
    if _foreign_origin(request):
        return _err(LAUNCHER_ONLY, 403)
    now = _now()
    d = request.data or {}
    role = d.get("role")
    if role not in ("player", "watcher"):
        return _err("role must be player or watcher.", 400)
    intent = d.get("intent", "join")
    if intent not in ("join", "rejoin") or (intent == "rejoin" and role != "player"):
        return _err("intent must be join or rejoin (players only).", 400)
    who = ident.from_request(request)
    if intent == "rejoin":
        return _rejoin_ticket(str(session_id), who, now)
    try:
        REGISTRY.prune(now)
        session = REGISTRY.session(str(session_id))
        server = REGISTRY.server(session.server_id)
        if role == "player":
            if not who:
                return _err("Pick a name first.", 401)
            url = _player_url(server, session, who, now)
        else:
            REGISTRY.check_watcher_ticket(session)
            if who:
                session.played.discard(who["identity_id"])  # a watcher's reload never becomes a seat
            t = tickets.issue(identity=who or ident.anonymous_watcher(), game_id=server.game_id,
                              session_id=session.session_id, role="watcher", settings_=session.settings,
                              watchers_allowed=session.watchers_allowed, now=now)
            url = _connect_url(server, session, t)
    except RuleError as e:
        return _err(e, e.status)
    return Response({"url": url})


NOT_IN_GAME = "You're not in this game."


def _rejoin_ticket(sid, who, now):
    """`intent=rejoin` (docs/tech/rejoin.md R1, R7): a ticket only for a rostered identity of a live session, else no
    ticket. Never falls back to a join, even with free seats: `/rejoin/<id>` can't put a stranger into a game."""
    if not who:
        return _err("Pick a name first.", 401)
    found = REGISTRY.live_session(sid.lower(), now) if UUID_RE.fullmatch(sid) else None
    if found is None:
        return Response({"error": ENDED}, status=status.HTTP_404_NOT_FOUND)
    session, server = found
    if not REGISTRY.is_rostered_live(session, who["identity_id"], now) \
            and not REGISTRY.may_return(session, who["identity_id"], now):
        return Response({"error": NOT_IN_GAME}, status=status.HTTP_409_CONFLICT)
    try:
        url = _player_url(server, session, who, now)
    except RuleError as e:
        return _err(e, e.status)
    return Response({"url": url})


@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([MySessionsThrottle])
def my_sessions(request):
    """"Your games" on the landing page (rejoin.md R2, P2): the live matches the caller holds a seat in. Only these
    keys; never identities, servers, URLs or tickets. Never cached."""
    who = ident.from_request(request)
    if not who:
        resp = _err("Pick a name first.", 401)
    else:
        now = _now()
        resp = Response({"sessions": [
            {"game_id": server.game_id, "game_name": server.name, "session_id": session.session_id,
             "state": session.state, "you_are_in": True,
             "connected": REGISTRY.is_connected(session, who["identity_id"])}
            for session, server in REGISTRY.my_sessions(who["identity_id"], now)]})
    resp["Cache-Control"] = "no-store"
    return resp


def new_control_token() -> str:
    """For game servers/tests: a fresh control token."""
    return secrets.token_urlsafe(32)

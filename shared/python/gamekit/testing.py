"""Test helpers every gamekit backend's tests use (run a game, check views and levels, the standard HTTP checks)."""
import collections
import json
import random

from .escape import T


def run(game, seconds, every=None):
    dt = 1.0 / game.TICK
    for i in range(int(seconds * game.TICK)):
        game.step(dt)
        if every:
            every(game, i)
        if game.result:
            break
    return game


def views_ok(game, ids):
    for pid in list(ids) + [None]:
        json.dumps(game.view(pid))
    if hasattr(game, "static"):
        json.dumps(game.static())


def smoke(spec, seconds=3):
    """The spec's Game starts with the launcher's default settings, runs, and its views are JSON-safe."""
    g = spec.game_class()(spec.defaults(), random.Random(1))
    assert g.add_player("h1", "Human")
    g.begin()
    run(g, seconds)
    views_ok(g, ["h1"])
    return g


def schema_ok(spec):
    for f in spec.schema:
        assert "default" in f and f["key"]


# ---------------------------------------------------------------------------------------- maze (escape) games
def level_well_formed(L):
    """One start, one exit, known tiles, and every exit/penguin/boots/golden thing/checkpoint can be reached."""
    m = L["map"]
    assert sum(row.count("S") for row in m) == 1, L["name"]
    assert sum(row.count("E") for row in m) == 1, L["name"]
    assert set("".join(m)) <= set("#.mfu_SCEMTBKpo*bgj"), L["name"]
    start = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "S")
    seen, q = {start}, collections.deque([start])
    tp = {tuple(a): tuple(b) for a, b in L.get("teleports", [])}
    while q:
        c, r = q.popleft()
        for n in [(c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)] + ([tp[(c, r)]] if (c, r) in tp else []):
            if 0 <= n[1] < len(m) and 0 <= n[0] < len(m[n[1]]) and m[n[1]][n[0]] != "#" and n not in seen:
                seen.add(n)
                q.append(n)
    for r, row in enumerate(m):
        for c, ch in enumerate(row):
            if ch in "EpB*C":
                assert (c, r) in seen, (L["name"], ch, c, r)


def two_players(game_cls, **settings):
    """A maze game with players a and b, started."""
    g = game_cls(settings, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    return g


def put(g, p, ch):
    """Move player p onto the first tile `ch` of the current level; returns its (col, row)."""
    c, r = next((c, r) for r, row in enumerate(g.grid) for c, ch2 in enumerate(row) if ch2 == ch)
    p.x, p.y = (c + .5) * T, (r + .5) * T
    return c, r


def every_enemy_is_shown(game_cls, levels):
    """Owner: "you have an invisible troll ... nothing invisible should kill a person"."""
    for i, lv in enumerate(levels):
        g = game_cls({"start_level": i + 1}, random.Random(1))
        g.add_player("a", "A")
        g.begin()
        for _ in range(5):
            g.step(1 / g.TICK)
        en = g.view("a")["en"]
        assert len(en) == len(g.enemies)
        for e, row in zip(g.enemies, en):
            assert row["p"], (lv["name"], e["type"])  # every enemy has a position on screen
            if e["type"] == "guard":
                assert row["r"] > 0 and len(row["h"]) == 2


# ---------------------------------------------------------------------------------------- HTTP (needs Django)
def http_checks(monkeypatch):
    """Health names this game; control 404s without credentials, 401s without the token, creates a session with it."""
    from django.conf import settings
    from django.test import Client

    from . import nexin

    s = nexin.spec()
    c = Client()
    r = c.get("/api/health/")
    assert r.status_code == 200 and r.json() == {"status": "ok", "service": f"{s.slug}-backend", "game": s.slug}

    monkeypatch.delenv("MATCHMAKING_APP_ID", raising=False)
    nexin.set_for_tests(...)
    assert c.post("/internal/sessions", "{}", content_type="application/json").status_code == 404

    monkeypatch.setenv("MATCHMAKING_APP_ID", "id")
    monkeypatch.setenv("MATCHMAKING_SECRET", "s" * 40)
    nexin.set_for_tests(...)
    srv = nexin.server()
    assert srv.frontend_url == settings.FRONTEND_URL and srv.control_url == f"{settings.CONTROL_URL}/"
    assert c.post("/internal/sessions", "{}", content_type="application/json").status_code == 401
    ok = c.post("/internal/sessions", json.dumps({"settings": s.defaults(), "creator": {"identity_id": "x"}}),
                content_type="application/json", HTTP_AUTHORIZATION=f"Bearer {srv.control_token}")
    assert ok.status_code == 201 and ok.json()["session_id"]
    nexin.set_for_tests(...)

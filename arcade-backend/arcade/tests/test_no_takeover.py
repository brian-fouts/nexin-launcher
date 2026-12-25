"""Owner's hard rule (2026-12-25): "under no circumstances, in any game, should a bot ever automatically take control of
a human's decisions." One guard over every game in the catalog: people who idle, drop out or never come keep their seat,
no bot code runs it, and not one of their choices changes. Bots play only as players of their own."""
import copy
import re

import pytest

from arcade import catalog, room as room_mod

from .conftest import BOT, Clock, Sock, lineup, make_room, seat

# Nexin Nebula: its own branch removes its takeover and tests this rule there
SLUGS = [s for s in sorted(catalog.GAMES) if s != "nexin-nebula"]
SECONDS = 40
CONTAINERS = ("players", "chonks", "gunners", "skiffs", "hunters", "p", "seats")  # pid -> that player's record
# what a person decides: held keys, aim, orders, triggers, picks, spending (present keys only)
CHOICES = ("mx", "my", "ax", "ay", "tx", "ty", "goal", "route", "fire", "fire2", "tap", "drop", "want", "want_hook",
           "special", "gun", "spent", "built", "acts", "bought", "items_bought", "up", "inv", "lv", "upgrades",
           "sw", "strike", "target", "prey", "retreat", "act", "nest", "called")
BOT_CODE = re.compile(r"^_?bot(_|$)|^_brain$")
HELD = {  # what the one who drops out was holding or had ordered when the line went dead
    "bounty-hunters": [{"mx": 0, "my": 0, "gx": 800, "gy": 60, "ax": 800, "ay": 500}],
    "chonk-sticks": [{"mx": 0, "my": 0, "gx": 300, "gy": 80, "ax": 800, "ay": 300}],
    "capture-the-flag": [{"mx": 0, "my": 0, "go": [900, 500], "ax": 900, "ay": 500, "fire": True}],
    "skimmer-skirmish": [{"mx": 1, "my": 0, "ax": 900, "ay": 500, "fire": True, "fire2": True}],
    "of-fire-and-fang": [{"t": "move", "dx": 1, "dy": 0}],
    "ice-shenanigans": [{"kx": 1, "ky": 0}],
    "polar-pickup": [{"kx": 1, "ky": 0}],
    "sugar-rush": [{"kx": 1, "ky": 0}],
}
MOVING = ("mx", "my", "kx", "ky", "tx", "ty", "goal", "route", "fire", "fire2", "tap", "drop", "want", "want_hook", "target")


def table(slug):
    """A idles, B never comes, C drops out; bots beside them wherever the game has bots."""
    lobby = catalog.GAMES[slug].lobby
    if slug == "skimmer-skirmish" or len(lobby["teams"]) == 2:
        return lineup(["a", "c", BOT], ["b", BOT, BOT])
    return lineup(["a", "b", "c"] + ([] if lobby["bots"] == "none" else [BOT]))


def record(g, pid):
    if hasattr(g, "by_pid"):  # Of Fire and Fang: the hero or vampire itself
        return vars(g.units[g.by_pid[pid]])
    r = next(getattr(g, c) for c in CONTAINERS if isinstance(getattr(g, c, None), dict))[pid]
    return r if isinstance(r, dict) else vars(r)


def choices(g, pid):
    r = record(g, pid)
    return copy.deepcopy({k: r[k] for k in CHOICES if k in r})


def spy_on_bots(g, people):
    """Every bot method of the game: (name, pid) for each call made for a person's seat."""
    caught = []

    def wrap(name, fn):
        def call(*args, **kw):
            who = args[0] if args else None
            pid = who if isinstance(who, str) else getattr(who, "pid", None)
            if pid in people:
                caught.append((name, pid))
            return fn(*args, **kw)
        return call
    for name in dir(type(g)):
        if BOT_CODE.match(name) and callable(getattr(g, name)):
            setattr(g, name, wrap(name, getattr(g, name)))
    return caught


@pytest.mark.asyncio
@pytest.mark.parametrize("slug", SLUGS)
async def test_nobody_ever_plays_for_a_person(slug):
    clock = Clock()
    r = make_room(slug, {}, table(slug), clock=clock, seed=5)
    await r.connect(Sock(), seat("a"))
    c = Sock()
    await r.connect(c, seat("c"))
    clock.t += room_mod.STARTING_SECONDS
    r.housekeep()
    g = r.game
    assert r.phase == "playing"
    people = {r.ords[w]: w for w in "abc"}
    n_bots = len(g.bots)
    assert people.keys() <= g.names.keys() and not people.keys() & g.bots
    assert n_bots or catalog.GAMES[slug].lobby["bots"] == "none"
    caught = spy_on_bots(g, people)
    dt = 1 / g.TICK
    for _ in range(g.TICK // 2):
        r.tick(dt)
        for m in HELD.get(slug, []):
            await r.command(c, {"type": "input", **m})
    gone = r.ords["c"]
    caught.clear()  # (a right-click walk of their own uses the shared path steering while they are here)
    await r.disconnect(c)
    left = record(g, gone)
    held = {k: left[k] for k in MOVING if left.get(k) and not (slug == "capture-the-flag" and k in ("kx", "ky"))}
    assert held == {}  # let go of everything (Capture the Flag's kx, ky are a knockback, not keys)
    before = {p: choices(g, p) for p in people}
    fx = []
    for _ in range(SECONDS * g.TICK):
        r.tick(dt)
        fx += g.fx
        g.fx = []
        assert not people.keys() & g.bots
        for p in people:
            now = choices(g, p)
            assert now == before[p], (slug, people[p], {k: (before[p][k], now[k]) for k in now if now[k] != before[p][k]})
        if r.phase == "ended":
            break
    assert caught == []
    assert len(g.bots) == n_bots  # no substitute was invented either
    if slug == "een":  # no card, colour, call or catch in a person's name
        assert not [e for e in fx if e["k"] in ("play", "color", "een") and e["who"] in people]
        assert not [e for e in fx if e["k"] == "caught" and e["by"] in people]
    # ... and it is theirs again at once, with nothing left over to undo
    kept = choices(g, gone)
    assert await r.connect(Sock(), seat("c")) == "player"
    assert g.connected[gone] is True and choices(g, gone) == kept


def test_the_guard_covers_every_game():
    assert set(SLUGS) == set(catalog.GAMES) - {"nexin-nebula"}

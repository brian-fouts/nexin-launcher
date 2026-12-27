"""Of Fire and Fang step 32a (cto N1d): a connection's first static is complete; later ones leave out what it already has."""
import json

import pytest

from arcade.games import fang
from arcade.tests.conftest import Clock, Sock, lineup, make_room, seat
from arcade.tests.test_fang_town import decide
from arcade.tests.test_fang_village import game, unit

FIXED = ("kinds", "cost", "nodes", "players", "map_hash", "upgrade", "arms", "quarry", "torch_shadows")
TOWN = ("plan", "offer", "ring_n")


def merged(was, got):
    """As the client does (fangWire.ts `mergeStatic`)."""
    return got if was is None or "kinds" in got else {**was, **got}


def changes(g):
    """What makes a static go out again, one after another."""
    h = unit(g, "h0")
    yield lambda: decide(g, 1)
    yield lambda: g.place_building("wall", h.x + 10, h.y, done=True)
    yield lambda: g.place_building("torch", h.x - 10, h.y, done=True)
    yield lambda: g.add_light(h.x, h.y + 12)
    yield lambda: g.switch_plan(2)
    yield lambda: g.destroy_building(max(g.buildings))


@pytest.mark.parametrize("pid", ["h0", "h1", "v0", "nobody"])
def test_full_plus_partials_is_the_full_static(pid):
    g = game(humans=2)
    page, had = g.static_since(pid)
    assert page == g.static(pid)
    for change in changes(g):
        change()
        g._side_sees_buildings(fang.HUMANS, force=True)
        g._side_sees_buildings(fang.VAMPIRES, force=True)
        got, had = g.static_since(pid, had)
        page = merged(page, got)
        assert json.dumps(page, sort_keys=True) == json.dumps(g.static(pid), sort_keys=True)
        assert not set(FIXED) & set(got) and {"lights", "buildings"} <= set(got)


def test_the_plan_goes_out_again_only_when_it_changed():
    g = game(humans=1)
    decide(g, 1)
    _, had = g.static_since("h0")
    g.add_light(g.play[0] + 5, g.play[1] + 5)
    got, had = g.static_since("h0", had)
    assert set(got) == {"lights", "buildings"}
    g.switch_plan(2)
    got, had = g.static_since("h0", had)
    assert "plan" in got and got["plan"] == g.static("h0")["plan"]


@pytest.mark.parametrize("pid", ["v0", "nobody"])
def test_nothing_of_the_humans_plan_in_anybody_elses_partial(pid):
    g = game(humans=1)
    _, had = g.static_since(pid)
    for change in changes(g):
        change()
        got, had = g.static_since(pid, had)
        assert not set(TOWN) & set(got) and not set(TOWN) & set(had[1])


def test_what_one_viewer_had_is_never_left_out_for_another():
    g = game(humans=1)
    _, had = g.static_since("nobody")
    got, _ = g.static_since("h0", had)
    assert got == g.static("h0")


@pytest.mark.asyncio
async def test_each_connection_starts_with_a_complete_one():
    clock = Clock()
    r = make_room("of-fire-and-fang", line=lineup(["a"], ["b"]), clock=clock)
    a, b = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.broadcast()
    r.game.add_light(10, 10)
    clock.t += 5
    await r.broadcast()
    tab = Sock()
    await r.connect(tab, seat("a"))
    for s in (a, b):
        got = [m["static"] for m in s.states() if "static" in m]
        assert len(got) == 2 and "kinds" in got[0] and "kinds" not in got[1] and "lights" in got[1]
    first = next(m["static"] for m in tab.states() if "static" in m)
    assert "kinds" in first and first["lights"] == r.game.static(r.ords["a"])["lights"]
    await r.disconnect(a)
    assert a not in r.static_has
    back = Sock()
    await r.connect(back, seat("a"))
    assert "kinds" in next(m["static"] for m in back.states() if "static" in m)

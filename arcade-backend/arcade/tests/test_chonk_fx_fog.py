"""CTO C47 + C37 on Chonk Sticks step 8 (docs/tech/chonk-sticks.md 3d575df6): per-tick events obey the fog like the
view (room.py asks the game per socket: BaseGame.fx_visible / fx_strip), and a bot's Wall goes up toward where the
hook came from, never toward a hidden attacker's live position."""
import random

import pytest

from arcade.games import chonk as ch
from .conftest import Sock, lineup, make_room, seat

DT = 1 / 30


def game(n=2):
    g = ch.Game({"kill_limit": 99}, random.Random(3))
    for i in range(n):
        g.add_player("abcd"[i], "ABCD"[i])
    g.begin()
    g.snack, g.snack_timer = None, 1e9
    for c in g.chonks.values():
        c.shield = 0
    return g


def hide(g, a, b):
    """a (left) deep on its own bank, b (right) deep on its own bank: each is in the other's fog."""
    a.x, a.y = 200, 300
    b.x, b.y = ch.W - 200, 300
    g.step(DT)
    assert not g.sees(a, b.x, b.y) and not g.sees(b, a.x, a.y)


def test_hidden_throw_is_not_sent_to_the_enemy_a_seen_one_is():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    hide(g, a, b)
    e = {"k": "throw", "x": b.x, "y": b.y}
    assert not g.fx_visible("a", e)  # b's hidden throw: a gets nothing
    assert g.fx_visible("b", e)  # b's own team always
    assert g.fx_visible(None, e)  # a watcher sees everything
    a.x = ch.RIVER_R + 60  # a walks onto b's bank next to b: b's throws are in sight now
    b.x, b.y = a.x + 80, a.y
    g.step(DT)
    assert g.fx_visible("a", {"k": "throw", "x": b.x, "y": b.y})
    assert g.fx_visible("a", {"k": "spark", "x": ch.MID, "y": 300})  # the river is never fogged


def test_enemy_buys_and_items_go_to_the_buyers_team_only():
    g = game(3)  # a, c left; b right
    a, b = g.chonks["a"], g.chonks["b"]
    b.gold = 1000
    sx, sy, sw, sh = ch.SHOPS[b.team]
    b.x, b.y = sx - b.r - 2, sy + sh / 2
    g.fx.clear()
    assert g.buy_item("b", "wall") and g.buy("b", "damage")
    for e in g.fx:
        assert e["tm"] == b.team
        assert not g.fx_visible("a", e) and not g.fx_visible("c", e) and g.fx_visible("b", e) and g.fx_visible(None, e)


def test_kill_feed_stays_public_without_a_hidden_spot():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    hide(g, a, b)
    e = {"k": "kill", "x": b.x, "y": b.y, "by": "C", "v": "B", "kid": "c", "vid": "b"}
    assert g.fx_visible("a", e)
    assert g.fx_strip("a", e) == {"k": "kill", "by": "C", "v": "B", "kid": "c", "vid": "b"}
    assert g.fx_strip("b", e) is e and g.fx_strip(None, e) is e
    flare = {"k": "flare", "x": b.x, "y": b.y, "tm": 1, "n": 1}
    assert g.fx_visible("a", flare)  # both teams see a Flare's flame (enemy_sees)


def test_fogged_headshot_sends_no_position_at_all():
    """CTO re-review 8562620a: a headshot also carries the two hook tips (x1, y1, x2, y2): none reach the enemy."""
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    hide(g, a, b)
    e = {"k": "headshot", "x": b.x, "y": b.y, "by": "C", "v": "B", "with": "D",
         "x1": b.x - 20, "y1": b.y, "x2": b.x + 20, "y2": b.y, "dx": 1, "dy": 0}
    assert g.fx_visible("a", e)
    out = g.fx_strip("a", e)
    assert out == {"k": "headshot", "by": "C", "v": "B", "with": "D"}
    assert g.fx_strip("b", e) == e


def test_no_public_feed_line_carries_an_unknown_position_key():
    """Every key of every public feed event chonk.py emits is either known safe or in FX_POS_KEYS (a new
    position-like key must be added there, or the fog leaks it)."""
    import inspect
    import re
    src = inspect.getsource(ch)
    keys = set()
    for k in ch.Game.FX_PUBLIC_FEED:
        for m in re.finditer(r'self\.emit\("%s",([^\n]*)' % k, src):
            keys |= set(re.findall(r"(\w+)=", m.group(1)))
    keys |= set(re.findall(r'fx\["(\w+)"\]', src)) | {"x", "y", "by", "v"}  # the headshot dict built in _second_hook
    pos = {k for k in keys if re.fullmatch(r"[xy]\d*|d[xy]", k)}
    assert pos <= ch.Game.FX_POS_KEYS, pos - ch.Game.FX_POS_KEYS


@pytest.mark.asyncio
async def test_room_sends_each_socket_only_what_it_may_see():
    r = make_room("chonk-sticks", {}, lineup(["a"], ["b"]))
    a, b, w = Sock(), Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(b, seat("b"))
    await r.connect(w, seat("w", "watcher"))
    g = r.game
    pa = next(c for c in g.chonks.values() if c.team == 0)
    pb = next(c for c in g.chonks.values() if c.team == 1)
    hide(g, pa, pb)
    g.fx.clear()
    g.emit("throw", x=pb.x, y=pb.y)
    g.emit("item", pid=pb.pid, item="wall", who=pb.name, tm=pb.team)
    g.emit("kill", x=pb.x, y=pb.y, by="X", v=pb.name, kid="", vid=pb.pid)
    await r.broadcast()
    fx = {n: s.states()[-1]["fx"] for n, s in (("a", a), ("b", b), ("w", w))}
    mine = "a" if pa.pid == r.ords.get("a") else "b"  # (which socket plays the left bank)
    other = "b" if mine == "a" else "a"
    assert [e["k"] for e in fx[mine]] == ["kill"] and "x" not in fx[mine][0]
    assert [e["k"] for e in fx[other]] == ["throw", "item", "kill"] and "x" in fx[other][2]
    assert [e["k"] for e in fx["w"]] == ["throw", "item", "kill"]


def test_bot_wall_aims_where_the_hook_came_from_not_at_the_hidden_attacker(monkeypatch):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    hide(g, a, b)
    h = {"o": "b", "x": a.x + 30, "y": a.y, "vx": -900.0, "vy": 0.0}  # came in from the right (+x)
    assert g._came_from(h) == (1.0, 0.0)
    a.hit_t, a.hit_by, a.hit_dir = g.t, "b", g._came_from(h)
    b.y = a.y + 250  # the attacker walked off in its fog: the bot must not follow it
    placed = []
    monkeypatch.setattr(g, "use_item", lambda pid, slot, msg=None: placed.append((msg["tx"], msg["ty"])) or True)
    a.inv[0] = {"item": "wall", "n": 1, "cd": 0.0}
    g.bots.add("a")
    from arcade.games.base import Sightings
    a.ai["it"] = 0.0
    g._bot_items(a, DT, [], Sightings())
    assert placed and placed[0][1] == pytest.approx(a.y) and placed[0][0] > a.x  # along +x, not toward b's new y

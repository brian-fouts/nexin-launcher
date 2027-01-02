"""Nexin Siege: what the independent test and the technical review found before the release (docs/arcade/nexin-siege.md, step 3)."""
import functools
import json
import math
import random

import pytest

from arcade import catalog, warm
from arcade.games import siege_data as D, siege_map, siege_modes
from arcade.games.siege import Game
from arcade.games.siege_field import Shot
from arcade.games.siege_move import push_out
from arcade.games.siege_view import UNCONFIRMED_MAX, Viewer

from .conftest import Clock, Sock, make_room, seat
from .test_siege_play import game, put, until


class Page(Sock):
    async def close(self, code=None):
        self.closed = True


async def room(**settings):
    r = make_room("nexin-siege", {"soldiers": 0, **settings}, [{"team": i, "seat": 0, "identity_id": n, "name": n.upper()} for i, n in enumerate("ab")],
                  clock=Clock())
    pages = Page(), Page()
    for p, n in zip(pages, "ab"):
        await r.connect(p, seat(n))
    assert r.phase == "playing"
    return r, *pages


async def steps(r, n, answers=()):
    for i in range(1, n + 1):
        r.tick(D.DT)
        if r.phase == "playing":
            await r._broadcast_share(i)
        elif r.dirty:
            await r.broadcast()
        for p in answers:
            await r.command(p, {"type": "input", "c": p.states()[-1]["g"]["u"]})


# ------------------------------------------------------------------ a page that was away
@pytest.mark.asyncio
async def test_a_page_that_is_away_learns_that_the_match_ended():
    r, a, b = await room()
    await steps(r, 90, [a])
    assert len(b.sent) < 2 * UNCONFIRMED_MAX  # the server left off
    r.game.mode.over = 0
    await steps(r, 2, [a])
    for p in (a, b):
        end = p.states()[-1]
        assert end["phase"] == "ended" and end["room"]["result"] and end["room"]["summary"]["teams"]
    r.rematch = {"offer_id": 1, "from": "A", "accepted": ["a"], "names": ["A"]}  # and what comes after the end
    await r.broadcast()
    assert b.states()[-1]["room"]["rematch"]["from"] == "A"


@pytest.mark.asyncio
async def test_a_page_that_comes_back_is_up_to_date_with_its_next_update():
    r, a, b = await room()
    await steps(r, 60, [a])
    me = put(r.game, "p2", 50, 41)
    r.game.mode.flags[0].x = 47.0
    r.game.mode.news = True
    r.names["p1"], r.dirty = "New name", True
    for _ in range(3):  # three die, one after the other, while the page is away
        r.game.soldiers["p1"].hp = 0.1
        put(r.game, "p1", 50, 44)
        r.game.field.shots.append(Shot(r.game.field.next_id(), 50, 43, math.pi / 2, D.WEAPONS["rifle"], 1, me))
        await steps(r, 40, [a])
        r.game.field.place(r.game.soldiers["p1"])
    was = len(b.sent)
    await r.command(b, {"type": "input", "c": b.states()[-1]["g"]["u"]})
    await steps(r, 2, [a])
    got = b.states()[-1]
    assert len(b.sent) == was + 1 and got["g"]["me"][2:4] == [round(me.x * 1000), round(me.y * 1000)] and got["g"]["m"][0][0][0] == 47.0
    assert [e for e in got["g"]["f"] if e[0] == "kill"] == [["kill", 2, 1, 1]] * 3
    assert got["room"]["players"][0]["name"] == "New name"


@pytest.mark.asyncio
async def test_a_second_page_of_the_same_player_takes_over_at_once():
    r, a, b = await room()
    for n in range(0, 200, 2):
        await r.command(a, {"type": "input", "n": n, "k": [D.FWD] * 2, "a": [0.0] * 2})
    new = Page()
    await r.connect(new, seat("a"))
    assert a.sent[-1] == {"type": "replaced"} and a.closed and a not in r.sockets and b in r.sockets
    assert "p1" in r.game.soldiers and not r.game.away
    s = r.game.soldiers["p1"]
    x, was = s.x, len(a.sent)
    for n in range(0, 30, 2):
        await r.command(a, {"type": "input", "n": 500 + n, "k": [0] * 2, "a": [0.0] * 2})  # what is still on its way
        await r.command(new, {"type": "input", "n": n, "k": [D.FWD] * 2, "a": [0.0] * 2})
        await steps(r, 2, [new, b])
    assert abs(s.x - x) > 1 and len(a.sent) == was
    await r.disconnect(a)
    assert not r.game.away


# ------------------------------------------------------------------ several flags
def many(n, **more):
    g = game(2, flags=3, **more)
    until(g, lambda: g.t > 20, 21)
    s = put(g, "p1", 50, 32)
    for f in g.mode.flags[:n]:
        f.x, f.y = s.x, s.y
        g.step(D.DT)
    return g, s


def test_one_soldier_can_carry_every_flag_and_win():
    g, s = many(3)
    assert [f.by for f in g.mode.flags] == [s] * 3 and s.cap == g.mode.top
    assert until(g, lambda: g.result, 34) and g.result == "Ann 1 won"


@pytest.mark.parametrize("how", ["dies", "goes", "safe"])
def test_he_loses_them_all_and_they_lie_apart(how):
    g, s = many(3)
    other = g.soldiers["p2"]
    put(g, "p2", 2, 50)
    if how == "dies":
        s.hp, x, y = 0.1, s.x, s.y
        g.field.shots.append(Shot(g.field.next_id(), s.x - 1, s.y, 0.0, D.WEAPONS["rifle"], 1, other))
        until(g, lambda: not s.alive, 1)
    elif how == "goes":
        x, y = s.x, s.y
        g._leave("p1")
    else:
        x, y = g.map.starts[0]
        put(g, "p1", x, y)
    g.step(D.DT)
    f = g.mode.flags
    assert all(q.by is None for q in f) and s.cap == math.inf and not s.tags
    assert min(math.dist((a.x, a.y), (b.x, b.y)) for a in f for b in f if a is not b) >= siege_modes.APART - 1e-9
    assert all(math.dist((q.x, q.y), (x, y)) < (8 if how == "safe" else 3) for q in f)


def test_no_flag_ever_lands_outside_the_map_or_out_of_reach():
    """Dropped beside the map's edge, flags spread over its outside too: one was lost for the rest of the match."""
    g = game(2, flags=5)
    m, a, fl, seen = g.map, g.soldiers["p1"], g.mode.flags, 0
    for i in range(m.size * 2):
        for j in range(m.size * 2):
            x, y = i / 2, j / 2
            if 2 < x < m.size - 2 and 2 < y < m.size - 2 or push_out(m, x, y, 0.4) != (x, y) or m.is_haven(x, y):
                continue
            put(g, "p1", x, y)
            for f in fl:
                f.by, f.team = a, a.team
            g.mode._drop(a)
            seen += 1
            for f in fl:
                assert 0 <= f.x < m.size and 0 <= f.y < m.size, (x, y, f.x, f.y)
                assert math.dist(push_out(m, f.x, f.y, 0.4), (f.x, f.y)) < 0.9, (x, y, f.x, f.y)  # where it can be taken from
    assert seen > 500


def test_a_flag_rests_out_of_reach_from_any_safe_area():
    g = game(2, flags=5)
    m, seen = g.map, 0
    for x, y, w, h in m.safe:
        for i in range(x, x + w):
            for j in range(y, y + h):
                out = [(i + a, j + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if not m.is_haven(i + a, j + b) and m.at(i + a, j + b) in (0, 3)]
                if m.at(i, j) not in (0, 3) or not out:
                    continue  # not a cell of a doorway
                seen += 1
                lie = []
                for f in g.mode.flags:
                    lie.append(g.mode._rest(i + 0.5, j + 0.5, lie, f))
                    a, b = lie[-1]
                    assert lie[-1] != f.home and m.at(int(a), int(b)) in (0, 3) and not m.is_haven(a, b)
                    assert all(not (sx - 1.9 < a < sx + sw + 1.9 and sy - 1.9 < b < sy + sh + 1.9) for sx, sy, sw, sh in m.safe)
    assert seen >= 12 * len(m.safe) / 4


def test_who_stands_in_a_safe_area_neither_takes_a_flag_nor_keeps_others_from_it():
    g, s = many(0)
    f = g.mode.flags[0]
    x, y, w, h = g.map.safe[0]
    door = next((i + 0.9, j + 0.5) for i in range(x, x + w) for j in range(y, y + h) if g.map.at(i, j) == 0 and not g.map.is_haven(i + 1, j) and g.map.at(i + 1, j) == 0)
    f.x, f.y = door[0] + 0.5, door[1]
    put(g, "p1", *door)
    g.step(D.DT)
    assert f.by is None
    enemy = put(g, "p2", door[0] + 0.6, door[1])
    g.step(D.DT)
    assert f.by is enemy


@pytest.mark.parametrize("flags", [3, 5])
def test_bots_win_matches_with_several_flags_by_holding_them(flags):
    for seed in range(8):  # most matches, not all: 14 of 18 with 3 flags and 12 of 18 with 5
        g = Game({"flags": flags, "soldiers": 12}, random.Random(seed))
        g.begin()
        if until(g, lambda: g.result, 1199):
            assert g.mode.count >= g.mode.need(g.mode.over) - 1e-6 and all(f.by.team == g.mode.over for f in g.mode.flags)
            return
    raise AssertionError("no win in 8 matches")


# ------------------------------------------------------------------ teams and names
def test_no_bot_gets_into_a_persons_team_while_they_are_away_nor_does_a_newcomer():
    g = game(2, soldiers=12)
    mine = g.soldiers["p1"].team
    g.set_connected("p1", False)
    until(g, lambda: False, 15)
    g.add_player("p9", "Zed")
    until(g, lambda: False, 5)
    assert mine not in {s.team for s in g.soldiers.values()}
    g.set_connected("p1", True)
    until(g, lambda: False, 5)
    assert [p for p, s in g.soldiers.items() if s.team == mine] == ["p1"]
    b = g.add_bot(mine)
    assert g.soldiers[b].team != mine


@pytest.mark.parametrize("people", range(1, 13))
def test_people_with_bots_names_stop_no_match(people):
    g = Game({"soldiers": 24}, random.Random(1))
    for i in range(people):
        g.seat(f"p{i}", f"{Game.BOT_NAMES[i]} (bot)", i // 3)
        g.set_connected(f"p{i}", True)
    g.begin()
    assert len(g.bots) == min(D.BOTS_MAX, 24 - people) and len({s.name for s in g.soldiers.values()}) == len(g.soldiers)


# ------------------------------------------------------------------ hits
def test_a_hit_does_not_name_somebody_you_cannot_see():
    def sees(x, y):
        g = game(3)
        put(g, "p1", 50, 32)
        for p in ("p2", "p3"):
            put(g, p, 2, 50)
        v = Viewer("p1")
        g.step(D.DT)
        g.view_text(v)
        g._tell("hit", 52.0, 32.0, hit=put(g, "p2", x, y), n=g.soldiers["p2"].n, a=10)
        out = json.loads(g.view_text(v))
        return [e[3] for e in out["f"]], [e[0] for e in out.get("e", [])]
    g = game(1)
    n = 2
    far = 50 + D.VIEW_W + D.VIEW_MARGIN + 1
    assert sees(52.0, 32.0) == ([n], []) or sees(52.0, 32.0)[0] == [n]
    assert sees(far, 32.0) == ([0], [])
    assert g.map.is_haven(50, 32) is False


# ------------------------------------------------------------------ the first match of a server
def test_after_the_warm_up_a_first_match_works_no_way_out(monkeypatch):
    monkeypatch.setattr(siege_map, "_load", functools.lru_cache(siege_map._load.__wrapped__))  # as in a new process
    assert "nexin-siege" in warm.FIRST_MATCH
    warm._match(catalog.GAMES["nexin-siege"])

    def no(*a, **k):
        raise AssertionError("a way worked out in the middle of a match")
    monkeypatch.setattr(siege_map.SiegeMap, "_flood", no)
    monkeypatch.setattr(siege_map.json, "loads", no)
    g = Game({"soldiers": 12, "flags": 5}, random.Random(2))
    g.begin()
    for _ in range(300):
        g.step(D.DT)

"""Bling My Grunt: the game-over table shows every player's level in each upgrade track (feedback 0323910d, plan
docs/arcade/bling-my-grunt.md "Player feedback 0323910d" step 1, tech BL1): `lv` only in the end summary, keys only
from TRACKS, ints 0..MAX_LEVEL, summary <= 4 KB with 8 players, the live `bases[]` snapshot byte-identical."""
import json
import random

from arcade.games import bling
from arcade.tests.conftest import make_room


def game(n=2, seed=1, bots=0, **settings):
    g = bling.Game(settings, random.Random(seed))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    for _ in range(bots):
        g.add_bot()
    g.begin()
    return g


def buy(g, pid, slot, times):
    for _ in range(times):
        g.p[pid]["gold"] = 10 ** 6
        g.command(pid, {"act": "buy", "slot": slot})


def end(g, winner="p0"):
    for q in list(g.p):
        if q != winner:
            g._damage(("g", q), 10 ** 6, winner)
    g.step(1 / bling.TICK)
    assert g.result


def rows(s):
    return [r for t in s["teams"] for r in t["players"]]


def test_summary_rows_carry_all_eight_tracks_with_the_real_levels_after_buys():
    g = game(3)
    buy(g, "p0", "damage", 4)
    buy(g, "p0", "count", 2)
    buy(g, "p1", "armor", 20)
    buy(g, "p1", "armor", 3)  # past the cap: refused, stays 20
    buy(g, "p2", "splash", 1)
    end(g, "p0")
    by = {r["id"]: r["lv"] for r in rows(g.summary())}
    assert set(by) == {"p0", "p1", "p2"}
    for lv in by.values():
        assert list(lv) == list(bling.TRACKS) and len(lv) == 8
        assert all(type(v) is int and 0 <= v <= bling.MAX_LEVEL for v in lv.values())
    assert by["p0"] == {**{k: 0 for k in bling.TRACKS}, "damage": 4, "count": 2}
    assert by["p1"]["armor"] == 20 and sum(by["p1"].values()) == 20
    assert by["p2"]["splash"] == 1 and sum(by["p2"].values()) == 1
    for r in rows(g.summary()):
        assert r["bling"] == sum(r["lv"].values())  # the total column agrees with the tracks


def test_track_cols_match_tracks():
    g = game(2)
    end(g)
    assert g.summary()["track_cols"] == [[k, v[0]] for k, v in bling.TRACKS.items()]


def test_draw_summary_carries_levels_too():
    g = game(2)
    buy(g, "p1", "regen", 3)
    g._damage(("g", "p0"), 10 ** 6, "p1")
    g._damage(("g", "p1"), 10 ** 6, "p0")
    g.step(1 / bling.TICK)
    s = g.summary()
    assert s["teams"][0]["draw"] and next(r for r in rows(s) if r["id"] == "p1")["lv"]["regen"] == 3


def test_no_levels_in_the_summary_or_room_view_before_the_end():
    room = make_room("bling-my-grunt")
    g = game(2)
    room.game, room.phase = g, "playing"
    assert g.summary() is None
    assert room.room_view()["summary"] is None
    assert "track_cols" not in json.dumps(room.room_view())
    buy(g, "p0", "damage", 2)
    assert room.room_view()["summary"] is None
    end(g)
    room.phase, room.result = "ended", g.result
    assert all("lv" in r for t in room.room_view()["summary"]["teams"] for r in t["players"])


def test_summary_under_4kb_with_8_players_at_max_levels():
    g = game(1, bots=7)
    for p in g.p.values():
        p["lv"] = {k: bling.MAX_LEVEL for k in bling.TRACKS}
        p["kills"], p["lost"], p["gk"], p["n_units"] = 9999, 9999, 7, 26
        p["name"] = "N" * 20
    end(g)
    s = g.summary()
    assert len(rows(s)) == 8
    assert len(json.dumps(s)) <= 4096


def test_live_snapshot_is_byte_identical():
    """The summary's `lv` copy must never touch the live `bases[]` (same bytes for the same state, before and after
    the summary is built, and no new keys)."""
    g = game(1, bots=7)
    buy(g, "p0", "damage", 3)
    end(g)
    before = json.dumps(g.view("p0")["bases"])
    g.summary()
    assert json.dumps(g.view("p0")["bases"]) == before
    for b in g.view("p0")["bases"]:
        assert set(b) == {"id", "n", "c", "x", "y", "home", "hp", "out", "k", "lv", "lost", "gk", "n_units"}
    # the summary's lv is a copy: changing it changes no player
    s = g.summary()
    rows(s)[0]["lv"]["damage"] = 99
    assert json.dumps(g.view("p0")["bases"]) == before

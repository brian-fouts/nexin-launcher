"""Bling My Grunt scoreboard (plan docs/arcade/bling-my-grunt.md 2026-12-11 step 3, tech B6): `bases[]` adds only
`lost`, `gk` and `n_units`, counted where kills and Garage losses already happen; the game-over table has the same
columns and rows (sorted by the win rule)."""
import json
import random

from arcade.games import bling


def game(n=2, seed=1, **settings):
    g = bling.Game(settings, random.Random(seed))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    return g


def base(g, pid, me="p0"):
    return next(b for b in g.view(me)["bases"] if b["id"] == pid)


def test_bases_add_only_lost_gk_and_n_units():
    g = game()
    b = base(g, "p1")
    assert {"lost", "gk", "n_units"} <= set(b)
    # nothing private about other players: no gold, income or orders in anyone's base row
    for row in g.view("p0")["bases"]:
        assert not {"gold", "income", "rally", "costs", "route", "paths", "orders"} & set(row)
    assert set(b) == {"id", "n", "c", "x", "y", "home", "hp", "out", "k", "lv", "lost", "gk", "n_units"}


def test_counters_follow_spawns_kills_and_garage_losses():
    g = game(3)
    g.units.clear()
    for p in g.p.values():
        p["n_units"] = 0
    g._spawn("p1")
    g._spawn("p1")
    assert base(g, "p1")["n_units"] == 2 and base(g, "p1")["lost"] == 0
    uid = next(iter(g.units))
    g._damage(("u", uid), 10 ** 6, "p0")
    assert base(g, "p1")["n_units"] == 1 and base(g, "p1")["lost"] == 1 and base(g, "p0")["k"] == 1
    # a Garage down: the killer gets a Garage kill, the loser's grunts are gone (not counted as lost in battle)
    g._damage(("g", "p1"), 10 ** 6, "p0")
    b1 = base(g, "p1")
    assert b1["out"] and b1["n_units"] == 0 and b1["lost"] == 1
    assert base(g, "p0")["gk"] == 1 and base(g, "p2")["gk"] == 0


def test_n_units_matches_the_real_count_through_a_bot_game():
    g = game(1, seed=3, time_limit=3)
    g.started = False
    for _ in range(3):
        g.add_bot()
    g.begin()
    for _ in range(int(90 * bling.TICK)):
        g.step(1 / bling.TICK)
        if g.result:
            break
    for q, p in g.p.items():
        assert p["n_units"] == sum(1 for u in g.units.values() if u["owner"] == q)
    assert sum(p["lost"] for p in g.p.values()) == sum(p["kills"] for p in g.p.values())


def test_snapshot_grows_at_most_300_bytes_with_8_players():
    g = game(1)
    g.started = False
    for _ in range(7):
        g.add_bot()
    g.begin()
    for p in g.p.values():
        p["lost"], p["gk"], p["n_units"] = 999, 7, 26  # 3-digit losses, every Garage, a full army
    full = json.dumps(g.view("p0")["bases"])
    trimmed = json.dumps([{k: v for k, v in b.items() if k not in ("lost", "gk", "n_units")} for b in g.view("p0")["bases"]])
    assert len(g.view("p0")["bases"]) == 8
    assert len(full) - len(trimmed) <= 300


def test_static_and_summary_share_the_columns_and_rows_follow_the_win_rule():
    g = game(3)
    assert g.static()["score_cols"] == bling.SCORE_COLS
    assert [k for k, _ in bling.SCORE_COLS] == ["st", "hp", "n_units", "k", "lost", "gk", "bling"]
    assert g.summary() is None  # only at game over
    g.p["p2"]["kills"] = 5
    g.p["p0"]["kills"] = 9
    g.p["p0"]["lv"]["armor"] = 3
    g.p["p0"]["lv"]["count"] = 2
    g._damage(("g", "p0"), 10 ** 6, "p1")  # most kills, but out: sorts after every standing Garage
    rows = g.score_rows()
    assert [r["id"] for r in rows] == ["p2", "p1", "p0"]
    assert rows[2]["st"] == "Out" and rows[2]["hp"] == 0 and rows[2]["bling"] == 5 and rows[0]["st"] == "Alive"
    assert rows[0]["hp"] == 100 and rows[1]["gk"] == 1 and isinstance(rows[0]["sw"], int)
    g._damage(("g", "p2"), 10 ** 6, "p1")
    g.step(1 / bling.TICK)
    s = g.summary()
    assert s["cols"] == bling.SCORE_COLS
    assert s["teams"][0]["won"] and s["teams"][0]["name"] == "P1" and [r["id"] for r in s["teams"][0]["players"]] == ["p1"]
    assert [r["id"] for r in s["teams"][1]["players"]] == ["p0", "p2"] and not s["teams"][1]["won"]
    for t in s["teams"]:
        for r in t["players"]:
            assert all(k in r for k, _ in bling.SCORE_COLS)


def test_summary_of_a_draw_is_one_table():
    g = game(2)
    g._damage(("g", "p0"), 10 ** 6, "p1")
    g._damage(("g", "p1"), 10 ** 6, "p0")
    g.step(1 / bling.TICK)
    s = g.summary()
    assert len(s["teams"]) == 1 and s["teams"][0]["draw"] and len(s["teams"][0]["players"]) == 2

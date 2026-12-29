"""Castle Squabble always ends (owner 2026-12-10: "we should not have never ending games ... having ranges for attack
damage instead of fixed values will help randomness encourage a swing one way or another. castle fight should also
have a max play time (configurable in the launch screen). probably like 20 minutes, and after that the game ends in a
draw"). docs/arcade/castle-squabble.md "Every match ends"."""
import random
import statistics

import pytest

from arcade import catalog
from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C

from .test_castle_roster import game, tick, unit


def bot_game(seed, minutes=None):
    """The 4-seat bot game of test_games.py (1 idle human + 3 bots, 600 gold)."""
    settings = {"starting_gold": 600}
    if minutes is not None:
        settings["time_limit"] = minutes
    g = C.Game(settings, random.Random(seed))
    g.add_player("h", "H")  # West
    return seat_bots(g, 1, 2)


def play(g, seconds):
    for _ in range(int(seconds * C.TICK) + 1):
        g.step(1 / C.TICK)
        if g.result:
            break
    return g


# ---------------------------------------------------------------- damage ranges
def test_every_hit_rolls_within_the_spread_and_averages_to_the_table_value():
    g = game()
    rolls = [g.roll(100) for _ in range(4000)]
    assert C.DMG_SPREAD == 0.2
    assert min(rolls) >= 80 and max(rolls) <= 120
    assert min(rolls) < 82 and max(rolls) > 118  # the whole range is used
    assert statistics.mean(rolls) == pytest.approx(100, abs=1.0)  # mean unchanged: the brief's per-gold math holds


def test_unit_tower_and_castle_gun_hits_use_the_roll():
    # a unit hit: a Grunt on a Goblin, many times, from the seeded rng
    seen = []
    for seed in range(40):
        g = game()
        g.rng = random.Random(seed)
        g.units = {1: unit(1, "footman", 0, 2000, C.CASTLE_Y), 2: unit(2, "raider", 1, 2010, C.CASTLE_Y)}
        tick(g, buildings=False)
        if 2 in g.units:
            seen.append(C.UNITS["raider"]["hp"] - g.units[2]["hp"])
    base = C.UNITS["footman"]["dmg"] * C.MATRIX["normal"]["light"]
    assert len(set(round(s, 6) for s in seen)) > 30  # not a fixed value any more
    assert all(base * 0.8 - 1e-9 <= s <= base * 1.2 + 1e-9 for s in seen)
    # the castle gun
    g = game()
    g.units = {1: unit(1, "footman", 1, C.CASTLE_X[0] + 200, C.CASTLE_Y)}
    g._index()
    g._castles(1 / C.TICK)
    hit = C.UNITS["footman"]["hp"] - g.units[1]["hp"]
    base = C.CASTLE_GUN["dmg"] * C.MATRIX["normal"]["heavy"]
    assert base * 0.8 <= hit <= base * 1.2 and hit != base
    # an Arrow Tower
    g = game()
    g.buildings = {}
    bid = g._id()
    g.buildings[bid] = {"id": bid, "kind": "tower", "team": 0, "owner": "a", "x": 2000.0, "y": C.CASTLE_Y,
                        "hp": 800, "max": 800, "spawn": 0, "cd": 0.0, "paid": 150}
    g.units = {9: unit(9, "footman", 1, 2100, C.CASTLE_Y)}
    g._index()
    g._buildings(1 / C.TICK)
    hit = C.UNITS["footman"]["hp"] - g.units[9]["hp"]
    base = C.TOWER["dmg"] * C.MATRIX["pierce"]["heavy"]
    assert base * 0.8 <= hit <= base * 1.2 and hit != base


# ---------------------------------------------------------------- time limit: a draw
def test_time_limit_setting_is_on_the_launch_screen_and_reaches_the_game():
    spec = catalog.GAMES["castle-squabble"]
    f = next(f for f in spec.schema if f["key"] == "time_limit")
    assert (f["type"], f["default"], f["min"], f["max"]) == ("number", 20, 5, 60)
    assert f["unit"] == "minutes" and "draw" in f["help"]
    assert C.TIME_LIMIT == 20 * 60
    g = spec.game_class()({"time_limit": 15}, random.Random(1))
    assert g.time_limit == 15 * 60 and g.view(None)["tl"] == 15 * 60
    assert C.Game({}, random.Random(1)).time_limit == 20 * 60  # default
    assert C.Game({"time_limit": 1}, random.Random(1)).time_limit == 5 * 60  # clamped to the schema
    assert C.Game({"time_limit": 999}, random.Random(1)).time_limit == 60 * 60


def test_the_game_ends_in_a_draw_at_the_configured_limit():
    g = C.Game({"time_limit": 5}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.castle[1] = 1000  # even a castle ahead doesn't win on time: it's a draw
    for _ in range(5 * 60 * C.TICK - 1):
        g.step(1 / C.TICK)
    assert g.result is None  # not before the limit
    g.step(1 / C.TICK)  # (t is a float sum: the limit can't slip past by rounding)
    assert g.result == C.DRAW and "Draw" in g.result
    assert {"k": "draw"}.items() <= g.fx[-1].items()
    s = g.summary()
    assert [t["name"] for t in s["teams"]] == ["West", "East"]
    assert all(t["draw"] and not t["won"] for t in s["teams"])
    rec = g.match_log()
    assert rec["win"] == "draw" and rec["limit"] == 300 and rec["duration"] == pytest.approx(300)
    g.step(1 / C.TICK)  # over: nothing moves
    assert g.t == pytest.approx(300)


def test_a_castle_win_is_not_a_draw():
    g = game()
    g.castle[1] = 0
    g.step(1 / C.TICK)
    assert g.result.startswith("West") and g.match_log()["win"] == "castle"
    s = g.summary()
    assert s["teams"][0]["won"] and not s["teams"][0]["draw"] and not s["teams"][1]["won"]


# ---------------------------------------------------------------- reproducible from the seed
def test_bots_act_in_seat_order_not_set_order(monkeypatch):
    """The bots used to run in `set` order, which changes with Python's per-process string hashing: the same seed
    played a different game in every process (the flaky test_castle_bots_destroy_a_castle)."""
    g = bot_game(4)
    order = []
    monkeypatch.setattr(g, "_bot", lambda pid, dt: order.append(pid))
    g.step(1 / C.TICK)
    assert order == [q for q in g.players if q in g.bots] == ["bot-1", "bot-2", "bot-3"]


def test_seeded_four_player_games_always_end_with_a_result():
    """Several seeds, each to its result (a castle falls or the 5-minute limit draws it), ~3 s each."""
    ends = {}
    for seed in (1, 2, 3, 4):
        g = play(bot_game(seed, minutes=5), 5 * 60)
        assert g.result, (seed, g.t, g.castle)
        assert g.t <= 5 * 60 + 1e-6
        ends[seed] = (g.result, round(g.t, 6), [round(c, 6) for c in g.castle])
    again = play(bot_game(1, minutes=5), 5 * 60)  # the same seed plays the same game
    assert (again.result, round(again.t, 6), [round(c, 6) for c in again.castle]) == ends[1]


# ---------------------------------------------------------------- the stalemate bug
def test_a_lone_melee_unit_at_home_doesnt_pull_the_archers_back():
    """HOLD_BACK holds archers behind a front line that is *with* them (HOLD_REACH): a 150-archer army in the middle
    used to walk back to the castle each time a single Goblin spawned at home, and the match never ended."""
    for team, ahead in ((0, 1), (1, -1)):
        g = game()
        home = C.CASTLE_X[team] + ahead * 100
        mid = C.W / 2
        g.units = {1: unit(1, "raider", team, home, C.CASTLE_Y), 2: unit(2, "bowman", team, mid, C.CASTLE_Y)}
        for _ in range(2 * C.TICK):
            tick(g, buildings=False)
        assert (g.units[2]["x"] - mid) * ahead > 100, team  # it marched on (60 u/s), it didn't turn back
        assert (g.units[2]["x"] - g.units[1]["x"]) * ahead > C.HOLD_REACH
    assert C.HOLD_BACK < C.HOLD_REACH < 1000

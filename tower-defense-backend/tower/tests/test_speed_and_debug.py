"""Fast forward and the debug start (owner, 2026-11-30)."""
import copy
import json

import pytest

from tower import sim
from tower.consumers import advance
from tower.sim import CommandError
from tower.tools import strategies as st

MAP = sim.load_map()
CFG = sim.load_config()
DT = 1.0 / CFG["rules"]["tickRate"]


def new_game():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 5000
    for t in ("machine_gun", "cannon", "ice"):
        _, x, z = st.best_spot(g, t)
        g._build(t, x, z)
    return g


def state(g):
    """Everything that makes up the game (the events a snapshot carries are only grouped differently per tick)."""
    snap = g.snapshot()
    snap.pop("events")
    snap.pop("speed")
    return json.loads(json.dumps({"snap": snap, "playlog": [e for e in g.playlog if e["do"] != "speed"],
                                  "stats": g.stats, "rng": g.rng.random()}))


def play(speed, seconds=150.0):
    """Play `seconds` of game time at `speed`, upgrading the first tower 40 s in (as a player's click would)."""
    g = new_game()
    g.set_speed(speed)
    ticks = round(seconds / DT / speed)
    upgrade_at = round(40.0 / DT / speed)
    for i in range(ticks):
        if i == upgrade_at:
            g.upgrade(next(iter(g.towers)))
        advance(g, DT)
    return g


def test_fast_forward_plays_exactly_the_same_game():
    """A little simulation (2 x 150 s of game time, about a second): 4x ends in exactly the state 1x does."""
    slow, fast = play(1), play(4)
    assert slow.t == pytest.approx(fast.t)
    assert slow.level >= 2 and slow.stats["damage"] > 0  # waves were fought, monsters died
    assert state(slow) == state(fast)


def test_speed_is_1_2_or_4():
    g = new_game()
    for s in (1, 2, 4):
        g.set_speed(s)
        assert g.snapshot()["speed"] == s
    with pytest.raises(CommandError):
        g.set_speed(3)


def test_debug_start_sets_level_and_gold_before_the_first_wave():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    assert g.gold == CFG["rules"]["startingGold"]  # the menu's default is the normal value
    assert g.snapshot()["canDebug"]
    g.debug_start(30, 250000)
    snap = g.snapshot()
    assert (snap["level"], snap["gold"], snap["debug"]) == (30, 250000, {"level": 30, "gold": 250000})
    g.start_now()
    advance(g, DT)
    assert g.phase == "wave" and g.playlog[-1]["level"] == 30  # the wave that comes is level 30's
    assert not g.snapshot()["canDebug"]
    with pytest.raises(CommandError):
        g.debug_start(5, 100)  # not once the game is on


@pytest.mark.parametrize("level,gold", [(0, 100), (CFG["rules"]["endlessLevel"] + 1, 100), (5, -1)])
def test_debug_start_refuses_bad_values(level, gold):
    with pytest.raises(CommandError):
        sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG)).debug_start(level, gold)


def test_debug_games_are_not_saved_for_analytics():
    from tower import consumers

    class S:
        roster = ["someone"]
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.debug_start(10, 1000)
    assert g.playlog and consumers._save_play(g, "sid", S()) is None

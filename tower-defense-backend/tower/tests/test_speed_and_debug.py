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
    assert g.can_debug
    g.debug_start(30, 250000)
    snap = g.snapshot()
    assert (snap["level"], snap["gold"], snap["debug"]) == (30, 250000, {"level": 30, "gold": 250000})
    g.start_now()
    advance(g, DT)
    assert g.phase == "wave" and g.playlog[-1]["level"] == 30  # the wave that comes is level 30's
    assert not g.can_debug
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


def test_the_debug_start_is_an_option_on_the_launchers_create_form():
    """Owner: starting wave and gold are parameters for starting the game, not a menu in it."""
    from tower import nexin
    schema = {f["key"]: f for f in nexin.settings_schema()}
    assert schema["start_wave"]["label"] == "Starting wave" and schema["start_wave"]["default"] == 1
    assert schema["start_gold"]["label"] == "Starting gold"
    assert schema["start_gold"]["default"] == CFG["rules"]["startingGold"]  # the normal value
    normal = nexin.new_game({"start_wave": 1, "start_gold": CFG["rules"]["startingGold"]})
    assert normal.debug is None and normal.level == 1
    late = nexin.new_game({"start_wave": 30, "start_gold": 250000})
    assert (late.level, late.gold, late.debug) == (30, 250000, {"level": 30, "gold": 250000})
    assert nexin.new_game({}).debug is None  # sessions made before the options existed


def test_play_again_starts_the_same_way():
    src = open(__import__("tower.consumers", fromlist=["x"]).__file__).read()
    assert "propose_rematch, session.session_id, self.seat, settings=session.settings" in src


def test_the_coach_is_sassy_after_a_debug_start():
    """Owner: normal lessons make no sense after a debug start; rotate a few sassy lines instead."""
    from tower import coach, nexin
    g = nexin.new_game({"start_wave": 30, "start_gold": CFG["rules"]["startingGold"] + 123456})
    seen = set()
    for i in range(40):
        lines = coach.for_game(g, f"s{i}")
        assert len(lines) == 1 and "{" not in lines[0]
        seen.add(lines[0])
    assert len(seen) >= 4  # it rotates
    assert any("123,456 extra gold" in ln for ln in seen)
    assert coach.for_game(g, "same") == coach.for_game(g, "same")
    no_extra = nexin.new_game({"start_wave": 30})
    assert all("extra gold" not in coach.for_game(no_extra, f"s{i}")[0] for i in range(40))

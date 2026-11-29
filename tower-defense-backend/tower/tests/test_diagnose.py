"""diagnose: why a recorded game failed (tower/tools/diagnose.py)."""
import copy

from tower import sim
from tower.tools import diagnose as dg

CFG = sim.load_config()


def test_focused_options_fit_the_budget():
    for plan, label in dg.options(CFG, 1500, "laser"):
        assert sum(dg.cost(CFG, t, lv) for t, lv, _, _ in plan) <= 1500, label


def test_costs_follow_the_upgrade_rule():
    g = sim.Game(sim.load_map(), copy.deepcopy(CFG))
    t = g._build("laser", 0, 0) if False else sim.Tower(0, "laser", 0, 0, spent=CFG["towers"]["laser"]["cost"])
    assert dg.cost(CFG, "laser", 2) == CFG["towers"]["laser"]["cost"] + g.upgrade_cost(t)


def test_a_lost_wave_gets_facts_replay_and_alternatives():
    play = {"session": "abcdef123", "outcome": "lost", "level": 2, "seconds": 60, "log": [
        {"do": "wave", "level": 2, "t": 1.0, "gold": 300, "lives": 3, "towers": []},
        {"do": "over", "level": 2, "t": 30.0, "lives": 0, "leaks": {"grunt": 3}, "damage": {}}]}
    text = dg.diagnose(play, CFG)
    assert "Level 2: lost 3 of 3 lives" in text and "300 unspent" in text
    assert "replay: yours loses" in text and "same gold, focused:" in text

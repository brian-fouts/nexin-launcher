"""Instant game-over advice from learned expertise (tower/coach.py, tower/tools/expertise.py)."""
import copy
import time

from tower import coach, sim
from tower.tools import strategies as st

MAP = sim.load_map()
CFG = sim.load_config()


def test_the_expertise_matches_the_live_tuning():
    """After a tuning change run `python -m tower.tools.expertise` (about 3 minutes on 8 workers)."""
    exp = coach.load(CFG, MAP)
    assert exp, "tower/data/expertise.json is stale for this game.json/map.json"
    assert exp.get("model") == "dps" and exp["curve"]["3"]
    assert all(exp["curve"].get(str(n)) for n in range(1, len(CFG["levels"])))  # every level 1-59 has its own curve


def spread_play():
    """Level 6 with 500 gold in three cheap towers, which leaks badly (levels 1-4 are easy since the 2026-11-30 tuning)."""
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 10 ** 6
    towers = []
    for t in ("machine_gun", "machine_gun", "cannon"):
        _, x, z = st.best_spot(g, t)
        tw = g._build(t, x, z)
        towers.append([t, 1, tw.x, tw.z, tw.spent])
    return {"session": "s", "log": [
        {"do": "wave", "level": 6, "t": 60.0, "gold": 0, "lives": 20, "towers": towers},
        {"do": "over", "level": 6, "t": 90.0, "lives": 0, "leaks": {"grunt": 20}, "damage": {}}]}


def test_a_spread_build_is_told_to_focus_in_well_under_a_second():
    exp = coach.load(CFG, MAP)
    play = spread_play()  # setting up the game places towers with the search: not part of the analysis
    t0 = time.time()
    result = coach.analyze(play, CFG, MAP, exp)
    advice = coach.lessons(result)
    assert time.time() - t0 < 1.0
    w = result["waves"][0]
    assert w["level"] == 6 and w["predicted_lost"] > 0
    assert any(r["kind"] == "focus" for r in w["reasons"])
    assert advice and "split over 3 towers" in advice[0] and "one strong tower beats several weak ones" in advice[0]


def test_advice_never_claims_a_change_that_doesnt_beat_what_happened():
    exp = coach.load(CFG, MAP)
    result = coach.analyze(spread_play(), CFG, MAP, exp)
    for w in result["waves"]:
        for r in w["reasons"]:
            assert r["lives"] >= 0


def test_lessons_rank_by_lives_over_the_game():
    result = {"waves": [
        {"reasons": [{"kind": "placement", "lives": 1, "text": "p1"}, {"kind": "focus", "lives": 2, "text": "f1"}]},
        {"reasons": [{"kind": "placement", "lives": 3, "text": "p2"}]}]}
    out = coach.lessons(result)
    assert out[0].startswith("p2") and out[1].startswith("f1")


def test_no_expertise_means_no_coach_and_the_screen_falls_back(monkeypatch):
    monkeypatch.setattr(coach, "load", lambda cfg, m: None)
    coach._EXP.clear()
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    assert coach.for_game(g) == []
    coach._EXP.clear()


def test_the_game_over_summary_carries_the_advice():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.coach = ["Focus your gold."]
    assert g.summary()["coach"] == ["Focus your gold."]


# The owner's game was on the level-10 Brute of that tuning (536,800 health, armor 5,368 per hit). Levels get
# retuned; these tests keep that Brute so the advice they check doesn't move with the tuning.
OWNERS_BRUTE = 536800
BRUTE_CFG = copy.deepcopy(CFG)
BRUTE_CFG["levels"][9]["monsters"][0]["mods"]["health"] = OWNERS_BRUTE / CFG["monsters"]["brute"]["health"]


def brute_play(towers_spec):
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 10 ** 7
    towers = []
    for t, lv in towers_spec:
        _, x, z = st.best_spot(g, t)
        tw = g._build(t, x, z)
        for _ in range(lv - 1):
            g.upgrade(tw.id)
        towers.append([t, lv, tw.x, tw.z, tw.spent])
    return {"session": "s", "log": [
        {"do": "wave", "level": 10, "t": 10.0, "gold": 0, "lives": 11, "towers": towers},
        {"do": "cleared", "level": 10, "t": 140.0, "lives": 6, "leaks": {"brute": 5}, "damage": {}}]}


def test_gold_in_towers_armor_stops_is_called_out_against_a_brute():
    """Owner's game: Cannon and Tesla gold did nearly nothing to the level-10 Brute (its armor eats their hits)."""
    exp = coach.load(CFG, MAP)
    result = coach.analyze(brute_play([("cannon", 5), ("tesla", 3), ("plague", 2), ("laser", 3)]), BRUTE_CFG, MAP, exp)
    reasons = result["waves"][0]["reasons"]
    wrong = next(r for r in reasons if r["kind"] == "wrong_tool")
    assert "Cannon and Tesla" in wrong["text"] and "armor 5,368 per hit lets 15%" in wrong["text"]
    assert "Plague" in wrong["text"] or "Laser" in wrong["text"] or "Flamethrower" in wrong["text"]


def test_buying_before_the_monsters_arrive_counts_as_spent_in_time():
    """Owner: gold spent during a wave but before the boss reached the towers wasn't 'unspent'."""
    exp = coach.load(CFG, MAP)
    play = brute_play([("plague", 2)])
    play["log"][0]["gold"] = 2000
    wave_t = play["log"][0]["t"]
    tid = 999
    play["log"].insert(0, {"do": "build", "tower": "laser", "id": tid, "x": play["log"][0]["towers"][0][2] + 4,
                           "z": play["log"][0]["towers"][0][3], "level": 10, "phase": "countdown", "t": 1.0})
    play["log"].insert(2, {"do": "upgrade", "tower": "plague", "id": -1, "to": 3, "level": 10, "phase": "wave",
                           "t": wave_t + 1.0, "gold": 0})  # one second in: the Brute is nowhere near
    result = coach.analyze(play, CFG, MAP, exp)
    kinds = [r["kind"] for r in result["waves"][0]["reasons"]]
    assert "timing" not in kinds  # bought in time
    assert coach.arrival(CFG, MAP, exp, [("plague", 2, play["log"][1]["towers"][0][2], play["log"][1]["towers"][0][3])],
                         CFG["levels"][9]) > 5  # a Brute walks slowly


def test_wrong_tool_says_why_with_the_rules_numbers():
    wave = BRUTE_CFG["levels"][9]
    text = coach.why_weak(BRUTE_CFG, [("cannon", 5, 0, 0)], wave, "brute", ["cannon"])
    assert "damage a second to a Brute" in text and "armor" in text and "15%" in text


def test_strength_comes_from_the_rules_at_the_real_spot():
    exp = coach.load(CFG, MAP)
    wave = CFG["levels"][9]  # strong enough that nothing here overkills it (strength tops out at 1.0)
    best = coach.strength(exp, CFG, MAP, [("laser", 3, None, None)], wave)["min"]
    x, z = coach.best_xy(CFG, MAP, exp["signature"], "laser")
    assert coach.strength(exp, CFG, MAP, [("laser", 3, x, z)], wave)["min"] == best
    assert coach.strength(exp, CFG, MAP, [("laser", 3, -10 ** 4, -10 ** 4)], wave)["min"] == 0  # reaches no road
    assert coach.strength(exp, CFG, MAP, [("laser", 5, None, None)], wave)["min"] > best


def late_play(level, spec, gold=0):
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 10 ** 12
    towers = []
    for t, lv in spec:
        _, x, z = st.best_spot(g, t)
        tw = g._build(t, x, z)
        for _ in range(lv - 1):
            g.upgrade(tw.id)
        towers.append([t, lv, tw.x, tw.z, tw.spent])
    return {"session": "s", "log": [
        {"do": "wave", "level": level, "t": 10.0, "gold": gold, "lives": 20, "towers": towers},
        {"do": "over", "level": level, "t": 400.0, "lives": 0, "leaks": {"brute": 4}, "damage": {}}]}


def test_a_late_game_is_analyzed_in_well_under_a_second():
    """Waves of hundreds of monsters: the poison model follows at most COUNT_CAP of them (it took ~25 s before)."""
    exp = coach.load(CFG, MAP)
    play = late_play(53, [("cannon", 20), ("ice", 12), ("machine_gun", 15)], gold=10 ** 6)
    t0 = time.time()
    coach.lessons(coach.analyze(play, CFG, MAP, exp))
    assert time.time() - t0 < 1.0


def test_focus_advice_considers_upgrades_past_level_12():
    """A cap at 12 made cheap towers look best late (the most levels for the money) and hid every late lesson."""
    assert coach.affordable(CFG, "laser", 10 ** 9) > 12
    assert coach.affordable(CFG, "laser", CFG["towers"]["laser"]["cost"] - 1) == 0


def test_the_tower_to_focus_on_is_never_called_the_wrong_tool():
    exp = coach.load(CFG, MAP)
    play = late_play(15, [("machine_gun", 9), ("machine_gun", 9), ("machine_gun", 8), ("cannon", 3)])
    waves = coach.analyze(play, CFG, MAP, exp)["waves"]
    focus = [r["text"] for w in waves for r in w["reasons"] if r["kind"] == "focus"]
    assert focus  # the spread Machine Guns are told to focus
    for w in waves:
        wrong = [r["text"] for r in w["reasons"] if r["kind"] == "wrong_tool"]
        for f in (r["text"] for r in w["reasons"] if r["kind"] == "focus"):
            named = f.split("one ", 1)[1].split(" at level")[0]
            assert not any(f"was in {named}" in x for x in wrong)


def test_expertise_builds_spend_late_budgets():
    import random
    from tower.tools import expertise as E
    budget = E.expected_gold(50, CFG)
    for seed in range(5):
        b = E.spent_build(CFG, budget, random.Random(seed))
        spent = sum(coach.cost(CFG, t, lv) for t, lv in b)
        assert 0.5 * budget < spent <= budget


def test_expertise_cuts_long_waves_and_keeps_the_mix():
    from tower.tools import expertise as E
    cfg = copy.deepcopy(CFG)
    n = 50
    before = [m["count"] for m in cfg["levels"][n - 1]["monsters"]]
    kept = E.cut_wave(cfg, n)
    after = [m["count"] for m in cfg["levels"][n - 1]["monsters"]]
    assert sum(after) <= E.CUT_MONSTERS + len(after) and kept == sum(after) / sum(before)
    assert all(a >= 1 for a in after) and len(after) == len(before)

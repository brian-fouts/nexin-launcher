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
    assert set(exp["potential"]) >= set(st.DAMAGE) and exp["curve"]["3"]


def spread_play():
    """Level 3 with 700 gold in three cheap towers, which leaks badly."""
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 10 ** 6
    towers = []
    for t in ("machine_gun", "machine_gun", "cannon"):
        _, x, z = st.best_spot(g, t)
        tw = g._build(t, x, z)
        towers.append([t, 1, tw.x, tw.z, tw.spent])
    return {"session": "s", "log": [
        {"do": "wave", "level": 3, "t": 60.0, "gold": 0, "lives": 20, "towers": towers},
        {"do": "over", "level": 3, "t": 90.0, "lives": 0, "leaks": {"grunt": 20}, "damage": {}}]}


def test_a_spread_build_is_told_to_focus_in_well_under_a_second():
    exp = coach.load(CFG, MAP)
    t0 = time.time()
    result = coach.analyze(spread_play(), CFG, MAP, exp)
    advice = coach.lessons(result)
    assert time.time() - t0 < 1.0
    w = result["waves"][0]
    assert w["level"] == 3 and w["predicted_lost"] > 0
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

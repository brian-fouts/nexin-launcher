"""Per-spot placement ratings (owner, 2026-11-29): measured once per tower config, used by strategies.best_spot."""
import copy

from tower import sim
from tower.tools import spot_ratings as sr
from tower.tools import strategies as st

MAP = sim.load_map()
CFG = sim.load_config()


def test_the_stored_table_matches_the_current_towers_and_map():
    """After changing towers or the map run `python -m tower.tools.spot_ratings` (the strategy search does it)."""
    data = sr.load(CFG, MAP)
    assert data, "tower/data/spot_ratings.json is stale: run python -m tower.tools.spot_ratings"
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    assert [tuple(s) for s in data["spots"]] == [(x, z) for x, z, _ in st.spots(g)]
    assert set(data["ratings"]) == set(st.DAMAGE)


def test_level_tuning_keeps_the_ratings_tower_changes_drop_them():
    levels = copy.deepcopy(CFG)
    levels["levels"][3]["monsters"][0]["mods"]["health"] *= 2
    towers = copy.deepcopy(CFG)
    towers["towers"]["laser"]["range"] += 1
    assert sr.signature(levels, MAP) == sr.signature(CFG, MAP) != sr.signature(towers, MAP)


def test_a_spot_by_the_road_rates_above_one_far_from_it():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    near = max(st.spots(g), key=lambda s: len(st.covered(g, s[0], s[1], 45)))
    far = min(st.spots(g), key=lambda s: len(st.covered(g, s[0], s[1], 45)))
    assert sr.rate((CFG, MAP, "laser", near[0], near[1], 1)) > sr.rate((CFG, MAP, "laser", far[0], far[1], 1)) >= 0


def test_scores_are_normalized_per_tower_and_level():
    data = {"signature": "x", "spots": [[0, 0], [4, 0]], "levels": [1, 5],
            "ratings": {"laser": {"1": [10.0, 5.0], "5": [20.0, 40.0]}}}
    t = sr.score_table(data)
    assert t[("laser", 0, 0)] == (1.0 + 0.5) / 2 and t[("laser", 4, 0)] == (0.5 + 1.0) / 2


def test_best_spot_follows_the_ratings(monkeypatch):
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    spots = [(x, z) for x, z, _ in st.spots(g)]
    g.gold = 10 ** 6  # placement checks the price
    pick = spots[len(spots) // 3]
    fake = {"signature": "fake", "spots": [list(s) for s in spots], "levels": [1, 5],
            "ratings": {t: {lv: [100.0 if s == pick else 1.0 for s in spots] for lv in ("1", "5")} for t in st.DAMAGE}}
    monkeypatch.setattr(sr, "load", lambda cfg, m: fake)
    assert st.best_spot(g, "cannon")[1:] == pick


def test_a_chill_keeps_slowing_past_the_ice_range():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.gold = 10 ** 6
    _, x, z = st.best_spot(g, "machine_gun")
    g._build("machine_gun", x, z)
    _, ix, iz = st.best_spot(g, "ice")
    ice = g._build("ice", ix, iz)
    slow = st.slow_map(g)
    cov = st.covered(g, ice.x, ice.z, g._stat(ice, "range"))
    assert set(cov) < set(slow) and max(slow) > max(cov)  # the road just past the ice is still slowed

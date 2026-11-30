"""Level tuner (tower/tools/tune_levels.py) and the tuned health in make_levels."""
import json
import math

import pytest

from tower import sim
from tower.tools import make_levels
from tower.tools import tune_levels as T

CFG = sim.load_config()


def test_alive_target_runs_from_everyone_down_to_the_win_share():
    shares = [T.alive_target(n, 59) for n in range(1, 60)]
    assert shares[0] > 0.98
    assert shares[-1] == pytest.approx(T.WIN_SHARE)
    assert all(a > b for a, b in zip(shares, shares[1:]))


def test_every_damage_tower_is_the_main_tower_of_the_same_number_of_styles():
    styles = T.styles()
    counts = {t: sum(1 for s in styles if t in T.mains(s)) for t in T.DAMAGE}
    assert len(set(counts.values())) == 1 and min(counts.values()) > 0
    assert all(t in {p for s in styles for p, _ in s["parts"]} for t in T.DAMAGE)


def test_spend_follows_the_shares_and_never_overspends():
    style = {"name": "x", "parts": [("laser", 0.7), ("cannon", 0.3)], "slow": "ice"}
    levels = {}
    left = T.spend(CFG, style, levels, 5000)
    spent = {t: make_levels_cost(t, lv) for t, lv in levels.items() if t != "opener"}
    assert left >= 0 and sum(spent.values()) + left == 5000
    assert spent["laser"] > spent["cannon"] > spent["ice"] > 0
    assert left < min(T.next_cost(CFG, t, levels.get(t, 0)) for t in ("laser", "cannon", "ice"))


def make_levels_cost(t, lv):
    return sum(T.next_cost(CFG, t, k) for k in range(lv))


def test_a_style_that_cannot_afford_its_tower_opens_with_a_machine_gun():
    style = {"name": "plague", "parts": [("plague", 1.0)], "slow": None}
    levels = {}
    left = T.spend(CFG, style, levels, CFG["rules"]["startingGold"])
    assert levels == {"opener": 1} and left == CFG["rules"]["startingGold"] - CFG["towers"]["machine_gun"]["cost"]


class StubModel:
    """A style's damage = its strength x the monster's base health: it clears up to about 2x strength (half a life
    lost on a one-monster wave). Laser styles are weak."""
    cfg, correction = CFG, 1.0

    def tower_slow(self, towers):
        return {}, set()

    def group_damage(self, towers, wave, gi, hp, slow_oil=None):
        return towers * T.base_health(CFG, wave)[gi]


def stub_pop(weak="laser"):
    pop = []
    for i, s in enumerate(T.styles()):
        strength = 0.5 if weak in T.mains(s) else 1.0 + i % 50
        pop.append({"style": s, "towers": strength, "lives": 20, "alive": True})
    return pop


WAVE = {"monsters": [{"monster": "grunt", "count": 1, "mods": {"health": 1.0}}]}


def test_tuning_hits_the_target_share():
    pop = stub_pop(weak=None)
    sc, h, ratios, share, outs = T.tune_level(StubModel(), pop, WAVE, 30, 59, CFG)
    assert share == pytest.approx(T.alive_target(30, 59), abs=1 / 50 + 1e-9)  # stub strengths come in steps of 1/50
    assert sum(o["clean"] for o in outs) / len(pop) == pytest.approx(share)


def test_a_weak_tower_may_ease_a_level_only_up_to_the_limit():
    target = T.alive_target(30, 59)
    sc, h, ratios, share, outs = T.tune_level(StubModel(), stub_pop(), WAVE, 30, 59, CFG)
    laser_clean = sum(1 for m, o in zip(stub_pop(), outs) if o["clean"] and "laser" in T.mains(m["style"]))
    assert laser_clean == 0  # saving the laser would need nearly every style to clear: not allowed
    assert target <= share <= T.EASE_LIMIT * target


def test_a_weak_tower_within_the_limit_keeps_a_winning_style():
    pop = stub_pop(weak=None)
    for m in pop:
        if "laser" in T.mains(m["style"]):
            m["towers"] = 0.4 if m["style"]["name"] != "laser" else 30.0  # mono laser is good, the mixes aren't
    sc, h, ratios, share, outs = T.tune_level(StubModel(), pop, WAVE, 30, 59, CFG)
    assert any(o["clean"] and "laser" in T.mains(m["style"]) for m, o in zip(pop, outs))


def test_ratios_stay_steady_between_levels():
    wave = {"monsters": [{"monster": "grunt", "count": 1, "mods": {"health": 1.0}},
                         {"monster": "runner", "count": 1, "mods": {"health": 1.0}}]}
    prev = {"ratios": {"runner": 2.0}, "hp": {}}
    _, _, ratios, _, _ = T.tune_level(StubModel(), stub_pop(weak=None), wave, 30, 59, CFG, prev=prev)
    assert ratios == {"runner": 2.0}  # nothing to balance: keep last level's ratio


def test_a_profile_gives_the_models_outcome_without_formula_calls():
    from tower.tools import make_levels as ml
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    wave = ml.levels(ml.load_curve())[20]  # grunts, runners and a Brute
    style = {"name": "x", "parts": [("cannon", 0.5), ("laser", 0.5)], "slow": "ice"}
    levels = {}
    T.spend(cfg, style, levels, 20000)
    towers = T.build(style, levels, places)
    base = T.base_health(cfg, wave)
    prof = T.Profile(model, towers, wave, base)
    for h in (0.25, 1.0, 3.0):  # Brute health on the profile's grid: exact
        health = T.scaled(cfg, wave, h, {})
        assert prof.outcome(h, {}, 20, 1.0)["lost"] == pytest.approx(model.outcome(towers, wave, health, 20)["lost"],
                                                                      rel=0.02, abs=0.05)


def test_tuned_health_overrides_the_curve_only_for_tuned_levels():
    curve = make_levels.load_curve()
    curve = dict(curve, tuned={"3": {"grunt": 42.0}})
    plain = make_levels.levels(dict(curve, tuned={}))
    out = make_levels.levels(curve)
    assert [m["mods"]["health"] for m in out[2]["monsters"]] == [42.0] * len(out[2]["monsters"])
    assert json.dumps(out[3]) == json.dumps(plain[3])
    assert [m["count"] for m in out[2]["monsters"]] == [m["count"] for m in plain[2]["monsters"]]


def test_the_endless_wave_starts_from_the_last_tuned_level():
    curve = make_levels.load_curve()
    n = make_levels.LEVELS
    curve = dict(curve, tuned={str(n - 1): {"grunt": 100.0, "runner": 50.0, "brute": 1000.0}})
    out = make_levels.levels(curve)[n - 1]
    grow = make_levels.grunt_health(n, curve) / make_levels.grunt_health(n - 1, curve)
    assert {m["monster"]: m["mods"]["health"] for m in out["monsters"]}["grunt"] == pytest.approx(100.0 * grow, rel=1e-3)


def test_damage_factors_interpolate_by_level_and_fall_back_to_grunts():
    from tower.tools import damage_factors as D
    f = {D.key("cannon", "ice", "grunt", a): v for a, v in zip(D.LEVELS, (1.0, 2.0) + (2.0,) * (len(D.LEVELS) - 2))}
    mid = (D.LEVELS[0] + D.LEVELS[1]) / 2
    assert D.factor(f, "cannon", "ice", "grunt", mid) == pytest.approx(1.5)
    assert D.factor(f, "cannon", "ice", "brute", D.LEVELS[0]) == 1.0  # brutes use the grunt factor
    assert D.factor(f, "cannon", "ice", "grunt", 1) == 1.0  # clamped below the first measured level
    assert D.factor(f, "laser", None, "grunt", 5) == 1.0  # unmeasured: no correction


def test_damage_factors_are_learned_for_this_config():
    from tower.tools import damage_factors as D
    f = D.load(sim.load_config(), sim.load_map())
    assert f is not None, "run: python -m tower.tools.damage_factors"
    assert len(f) == len(T.DAMAGE) * len(D.SLOWS) * len(D.KINDS) * len(D.LEVELS)


def test_brute_damage_is_potential_not_capped_at_their_health():
    """Corrections scale the formulas' damage before kills are counted; a cap at the Brutes' health first would
    make weak Brutes unkillable whenever the correction is below 1."""
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    wave = {"monsters": [{"monster": "brute", "count": 2, "mods": {"health": 1.0, "gold": 1}}], "spawnInterval": 1.5}
    style = {"name": "laser", "parts": [("laser", 1.0)], "slow": None}
    levels = {"laser": 8}
    towers = T.build(style, levels, places)
    hp = 50.0
    assert model.group_damage(towers, wave, 0, hp) > 10 * 2 * hp


def test_level_one_leaves_room_for_a_first_machine_gun_on_a_typical_spot():
    """Owner's level-1 leak (2026-11-30): a lone level-1 Machine Gun, not perfectly placed, must clear level 1."""
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    wave = cfg["levels"][0]
    ranked = places.ranked["machine_gun"]
    x, z = ranked[int(T.OPENER_SPOT * (len(ranked) - 1))]
    health = {gi: cfg["monsters"][g["monster"]]["health"] * g["mods"]["health"] * T.OPENER_MARGIN
              for gi, g in enumerate(wave["monsters"])}
    assert model.outcome([("machine_gun", 1, x, z)], wave, health, 20)["lost"] < 0.5


def test_a_profiles_threshold_matches_a_plain_search():
    from tower.tools import make_levels as ml
    cfg, game_map = sim.load_config(), sim.load_map()
    places = T.Places(cfg, game_map)
    model = T.Model(cfg, game_map, places)
    wave = ml.levels(ml.load_curve())[22]  # grunts, runners and Brutes
    style = {"name": "x", "parts": [("cannon", 0.5), ("plague", 0.5)], "slow": "slime"}
    levels = {}
    T.spend(cfg, style, levels, 200000)
    prof = T.Profile(model, T.build(style, levels, places), wave, T.base_health(cfg, wave))
    for ratios in ({}, {"runner": 0.5, "brute": 2.0}):
        lo, hi = -14.0, 14.0
        for _ in range(50):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if prof.outcome(math.exp(mid), ratios, 1e9, 1.0)["lost"] < 0.5 else (lo, mid)
        assert prof.threshold(ratios, 1.0, 0.5) == pytest.approx(math.exp(lo), rel=1e-4)


def test_damage_factors_come_from_fewer_than_ten_matches():
    """Owner: interactions are worth simulating, from fewer than 10 matches."""
    from tower.tools import damage_factors as D
    assert len(D.SLOWS) * len(D.LEVELS) < 10
    data = json.loads(D.FILE.read_text())
    assert data["matches"] < 10


def test_owner_spacing_spreads_a_group_out():
    curve = dict(make_levels.load_curve(), spacing={"30": {"brute": 5.0}})
    out = make_levels.levels(curve)[29]
    brute = next(m for m in out["monsters"] if m["monster"] == "brute")
    assert brute["offsets"] == [5.0 * i for i in range(brute["count"])]
    from tower import dps
    assert dps.group_interval(out, brute) == 5.0
    assert dps.group_interval(out, {"monster": "grunt", "count": 3}) == out["spawnInterval"]

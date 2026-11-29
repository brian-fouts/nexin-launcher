"""The difficulty search tries what a player could really have bought (tower/tools/strategies.py)."""
import copy

from tower import sim
from tower.tools import strategies as st

MAP = sim.load_map()
CFG = sim.load_config()


def game():
    return sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG), player_name="Ann")


def test_level_one_can_only_buy_a_machine_gun():
    g = game()
    assert g.gold == 100
    assert st.bundles(g) == [(), (("build", "machine_gun"),)]


def test_level_two_options_follow_the_gold_and_the_owned_tower():
    g = game()
    assert st.apply(g, (("build", "machine_gun"),))
    g.gold = 200  # what a player has after wave 1
    tid = next(iter(g.towers))
    got = set(st.bundles(g))
    assert () in got  # saving is a strategy
    assert (("build", "machine_gun"),) in got
    assert (("build", "machine_gun"), ("build", "machine_gun")) in got
    assert (("build", "laser"),) in got
    assert (("up", tid),) in got
    for b in got:  # never more than the gold
        h = copy.deepcopy(g)
        assert st.apply(h, b)
        assert h.gold >= 0
    assert all(kind != "sell" for b in got for kind, _ in b)  # no selling everything for one big tower


def test_upgrading_twice_costs_each_level():
    g = game()
    st.apply(g, (("build", "machine_gun"),))
    t = next(iter(g.towers.values()))
    two = g.upgrade_cost(t) + g.upgrade_cost(_lv(t, 2))
    g.gold = two - 1
    assert (("up", t.id), ("up", t.id)) not in st.bundles(g)
    g.gold = two
    assert (("up", t.id), ("up", t.id)) in st.bundles(g)


def _lv(t, level):
    c = copy.copy(t)
    c.level = level
    return c


def test_bundles_are_capped_but_keep_nothing_and_every_single_purchase():
    g = game()
    g.gold = 5000
    got = st.bundles(g)
    assert len(got) <= max(st.MAX_BUNDLES, 1 + len(CFG["towers"]))
    assert () in got
    for t in CFG["towers"]:
        if t not in st.NEEDS:  # support towers that need a partner come in bundles with one
            assert (("build", t),) in got


def test_strength_lets_about_the_target_share_of_builds_win():
    scores = [float(x) for x in range(1, 101)]  # 100 ways to spend the gold
    x = st.threshold(scores, lo=0.5, win_rate=0.075, min_winners=3, margin=1)
    assert sum(s >= x for s in scores) == 8  # 7.5% of 100, rounded
    assert 0.05 <= sum(s >= x for s in scores) / len(scores) <= 0.10  # owner: 5-10%


def test_small_levels_still_let_a_few_builds_win():
    x = st.threshold([5.0, 4.0, 3.0, 0.5, 0.5, 0.5], lo=0.5, win_rate=0.075, min_winners=3, margin=1)
    assert x == 3.0


def test_main_tower_is_where_the_gold_is():
    g = game()
    g.gold = 10_000
    st.apply(g, (("build", "machine_gun"), ("build", "laser")))
    assert st.core(g) == "laser"
    gun = next(t for t in g.towers.values() if t.type == "machine_gun")
    st.apply(g, (("up", gun.id), ("up", gun.id), ("up", gun.id)))
    assert st.core(g) == "machine_gun"
    st.apply(g, (("build", "beacon"),))  # a pricey support tower doesn't make a beacon strategy
    assert st.core(g) == "machine_gun"


def test_survivors_are_varied_by_main_tower():
    cands = [(10, "laser"), (9, "laser"), (8, "laser"), (5, "machine_gun")]
    kept = st.keep_varied(cands, beam=2)
    assert [c[0] for c in kept] == [10, 5]  # the machine-gun build beats a second laser build


def test_support_towers_need_something_to_work_with():
    g = game()
    g.gold = 1300
    got = st.bundles(g, cap=10_000)
    for t in ("oil", "beacon", "marker"):  # oil: no fire to light it; beacon, marker: nothing to help
        assert (("build", t),) not in got
    assert not any(b[0] == ("build", "oil") for b in got if b)
    assert (("build", "flamethrower"), ("build", "oil")) in got  # oil bought together with its fire is fine
    assert st.best_spot(g, "oil") is None and st.best_spot(g, "beacon") is None


def test_support_towers_go_where_they_help():
    g = game()
    g.gold = 10_000
    st.apply(g, (("build", "flamethrower"),))
    flame = next(iter(g.towers.values()))
    oil = st.best_spot(g, "oil")
    assert oil is not None
    fire_road = st.covered(g, flame.x, flame.z, g.tower_cfg("flamethrower")["range"])
    oil_road = st.covered(g, oil[1], oil[2], g.tower_cfg("oil")["range"])
    assert fire_road & oil_road  # the oil lands where the fire is
    b = st.best_spot(g, "beacon")
    assert b is not None
    assert st.dist((flame.x, flame.z), (b[1], b[2])) <= g.tower_cfg("beacon")["range"]


def test_fine_pass_searches_around_the_last_pass():
    curve = {"pass": "coarse", "health": [1.0, 9.0, 30.0], "bossAt": {"5": 1.2}}
    assert st.prior(curve, 3) == 30.0
    assert st.prior(curve, 5) == 1.2
    assert st.prior(curve, 4) is None  # not measured yet: a wide search
    assert st.prior({"health": [1.0, 9.0]}, 2) is None  # a curve from the old bot doesn't count
    assert set(st.PASSES) == {"coarse", "fine"}
    assert len(st.PASSES["coarse"]["seeds"]) < len(st.PASSES["fine"]["seeds"])  # coarse is cheap

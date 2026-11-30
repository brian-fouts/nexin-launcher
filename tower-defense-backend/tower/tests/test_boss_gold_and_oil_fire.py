"""Owner, 2026-11-30: a boss is worth what that monster is worth in a normal wave (little monsters make up the
level's gold), and lit oil no longer spreads its boosted burn over the whole slick."""
import copy

from tower import sim
from tower.tools import make_levels as ML

CFG = sim.load_config()
MAP = sim.load_map()


def gold(level: dict) -> int:
    return sum(g["count"] * g["mods"]["gold"] for g in level["monsters"])


def test_boss_levels_pay_the_same_gold_with_little_monsters_at_the_normal_pace():
    curve = ML.load_curve()
    for n, (monster, count, *_) in ML.BOSSES.items():
        lv = ML.level(n, curve)
        assert abs(gold(lv) - ML.income(n)) <= 0.01 * ML.income(n) + 50, n
        assert lv["spawnInterval"] == 0.5
        boss = next(g for g in lv["monsters"] if g["monster"] == monster and "offsets" in g)
        assert boss["count"] == count


def test_a_brute_is_worth_the_same_in_a_boss_wave_as_in_a_normal_wave_of_that_level():
    curve = ML.load_curve()
    lv = ML.level(10, curve)
    brute = next(g for g in lv["monsters"] if g["monster"] == "brute")
    grunt = next(g for g in lv["monsters"] if g["monster"] == "grunt")
    assert brute["mods"]["gold"] == ML.GOLD_WEIGHT["brute"] * grunt["mods"]["gold"]  # 12 grunts' worth
    assert gold(lv) == 1000  # what "The Brute" always paid


def test_a_burning_slick_lights_monsters_with_the_normal_burn_not_the_oil_boosted_one():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG))
    g.phase = "wave"
    m = g._spawn_monster("grunt", {"health": 10 ** 6})
    pd = sim.Puddle(g._id(), m.x, m.z, 10.0, g.t + 10, tower=0, level=10)
    flame = CFG["towers"]["flamethrower"]
    pd.fire = [flame["burnDps"], flame["burnSeconds"], 1.0]
    g.puddles[pd.id] = pd
    g._puddles()
    dps, until = m.dots["burn"]
    assert dps == flame["burnDps"] and until - g.t == flame["burnSeconds"]
    src = open(sim.__file__).read()
    assert 'pd.fire = [burn, c["burnSeconds"], 1.0]' in src

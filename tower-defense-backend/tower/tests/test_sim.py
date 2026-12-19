"""Simulation rules from docs/tower-defense-design.md."""
import copy
import math

import pytest

from tower import sim
from tower.geometry import Path, dist, dist_to_polyline
from tower.tools import make_levels as ml

MAP = sim.load_map()
CFG = sim.load_config()


def game(**rules):
    cfg = copy.deepcopy(CFG)
    cfg["rules"].update(rules)
    return sim.Game(copy.deepcopy(MAP), cfg, player_name="Ann")


def run(g, seconds, dt=0.05):
    for _ in range(int(round(seconds / dt))):
        g.step(dt)


def spot_near(g, ttype, x, z, max_r=40):
    """A buildable spot near (x, z); walks the player there."""
    for r in range(0, max_r, 2):
        for k in range(24):
            a = k * math.tau / 24
            px, pz = x + math.cos(a) * r, z + math.sin(a) * r
            g.player = [px, pz]
            if g.placement_error(ttype, px, pz) is None:
                return px, pz
    raise AssertionError("no spot")


def spawn_at(g, s, lat=0.0, hp=None):
    m = g._spawn_monster("grunt", {})
    m.s, m.lat, m.lane = s, lat, lat
    if hp is not None:
        m.hp = m.max_hp = hp
    m.x, m.z = g.path.at(s, lat)
    return m


# ----------------------------------------------------------------------------------------- map
def test_monsters_take_about_45_seconds_to_reach_the_castle():
    secs = Path(MAP["path"]["points"]).length / CFG["monsters"]["grunt"]["speed"]
    assert 43 <= secs <= 47


def test_path_ends_at_the_castle_and_starts_at_the_spawn():
    pts, castle, spawn = MAP["path"]["points"], MAP["castle"], MAP["spawn"]
    assert dist(tuple(pts[-1]), (castle["x"], castle["z"])) < castle["r"] + 5
    assert dist(tuple(pts[0]), (spawn["x"], spawn["z"])) < 1


def test_every_river_crossing_has_a_bridge():
    river = MAP["river"]["points"]
    crossings = [p for p in MAP["path"]["points"] if dist_to_polyline(tuple(p), river) < 1.5]
    assert len(MAP["bridges"]) >= 3
    for p in crossings:
        assert any(dist(tuple(p), (b["x"], b["z"])) < b["length"] / 2 + 2 for b in MAP["bridges"])


def test_trees_and_rocks_are_off_the_path_and_out_of_the_water():
    half, river = MAP["path"]["halfWidth"], MAP["river"]
    for x, z, r, *_ in MAP["trees"] + MAP["rocks"]:
        assert dist_to_polyline((x, z), MAP["path"]["points"]) > half + r
        assert dist_to_polyline((x, z), river["points"]) > river["halfWidth"] + r
        for lx, lz, lr in MAP["lakes"]:
            assert dist((x, z), (lx, lz)) > lr + r


# --------------------------------------------------------------------------------------- start
def test_player_starts_near_the_castle_where_a_tower_fits():
    g = game()
    c = MAP["castle"]
    assert dist(tuple(g.player), (c["x"], c["z"])) < 60
    assert g.placement_error("machine_gun", *g.player) is None


def test_start_state():
    g = game()
    assert (g.lives, g.gold, g.level, g.phase) == (20, 100, 1, "countdown")
    assert g.countdown == 30


def test_first_wave_after_30_seconds_next_after_10():
    g = game()
    run(g, 29.9)
    assert g.phase == "countdown"
    run(g, 0.2)
    assert g.phase == "wave"
    g.queue.clear()
    g.monsters.clear()
    run(g, 0.1)
    assert (g.phase, g.level, g.countdown) == ("countdown", 2, pytest.approx(10, abs=0.1))


# --------------------------------------------------------------------------------------- waves
@pytest.mark.parametrize("n,size", [(1, 10), (4, 10), (6, 20), (9, 20), (11, 40), (16, 80)])
def test_grunts_per_normal_wave(n, size):
    assert ml.wave_size(n) == size
    first = CFG["levels"][n - 1]["monsters"][0]
    assert (first["monster"], first["count"]) == ("grunt", size)


def test_boss_waves_break_the_pattern():
    l5, l10 = CFG["levels"][4], CFG["levels"][9]
    boss = lambda lv, kind: next(e for e in lv["monsters"] if e["monster"] == kind and "offsets" in e)
    assert boss(l5, "runner")["count"] == 3 and boss(l10, "brute")["count"] == 1
    assert {e["monster"] for e in l10["monsters"]} == {"brute", "grunt"}  # little monsters make up the level's gold
    assert l5["title"] and l5["hint"] and l10["title"]
    grunt4 = CFG["levels"][3]["monsters"][0]["mods"]["health"]
    assert boss(l10, "brute")["mods"]["health"] > 5 * grunt4  # a ton of hit points
    m = CFG["monsters"]
    assert m["runner"]["speed"] > 2.5 * m["grunt"]["speed"]  # very fast
    assert m["grunt"]["speed"] > 2 * m["brute"]["speed"]  # very slow


def test_runners_and_brutes_become_ordinary_by_level_50():
    kinds = lambda n: {e["monster"] for e in CFG["levels"][n - 1]["monsters"]}
    assert kinds(4) == {"grunt"} and kinds(9) == {"grunt"}
    assert {"grunt", "runner", "brute"} <= kinds(49)
    l49 = CFG["levels"][48]["monsters"]
    assert sum(e["count"] for e in l49 if e["monster"] != "grunt") < 0.3 * l49[0]["count"]  # "sometimes"


@pytest.mark.parametrize("n", [1, 2, 3, 7, 12])
def test_each_wave_pays_about_one_more_tower(n):
    paid = sum(e["count"] * e["mods"]["gold"] for e in CFG["levels"][n - 1]["monsters"])
    assert paid == pytest.approx(100 * n, rel=0.12)


def test_difficulty_rises_every_normal_wave():
    hp = [sum(e["count"] * e["mods"]["health"] * CFG["monsters"][e["monster"]]["health"] for e in L["monsters"])
          for L in CFG["levels"]]
    normal = [h for i, h in enumerate(hp, 1) if i not in ml.BOSSES]
    assert all(b > a for a, b in zip(normal, normal[1:]))


def test_mixed_waves_spread_the_specials_out():
    q = sim.Game.wave_queue({"monsters": [{"monster": "grunt", "count": 8}, {"monster": "runner", "count": 2}]})
    kinds = [k for _, _, k, _ in q]
    assert kinds.count("runner") == 2 and kinds[0] == "grunt" and kinds[-1] == "grunt"
    assert abs(kinds.index("runner") - (len(kinds) - 1 - kinds[::-1].index("runner"))) >= 4


def spawn_ticks(g, dt=0.05, limit=400):
    """[(tick, kind)] for each monster the current wave spawns (only the spawner runs)."""
    g._start_wave()
    out, tick = [], 0
    while g.queue and len(out) < limit:
        tick += 1
        before = set(g.monsters)
        g._spawn(dt)
        out += [(tick, g.monsters[i].kind) for i in sorted(set(g.monsters) - before)]
    return out


def old_schedule(conf, dt=0.05, limit=400):
    """The spawner before offsets: one monster every spawnInterval, counted down tick by tick."""
    kinds = [k for _, _, k, _ in sim.Game.wave_queue(conf)][:limit]
    interval, timer, out, tick = float(conf.get("spawnInterval", 0.5)), 0.0, [], 0
    while kinds:
        tick += 1
        timer -= dt
        while kinds and timer <= 0:
            out.append((tick, kinds.pop(0)))
            timer += interval
    return out


@pytest.mark.parametrize("n", [1, 11, 23, 44, 59])
def test_spawn_offsets_keep_every_level_on_its_old_ticks(n):
    """Owner (2026-11-30): offsets per monster, but no timing change for levels that don't set their own (boss levels
    do since the same day: the bosses keep their own pace among little monsters at the normal pace)."""
    assert not any("offsets" in grp for grp in CFG["levels"][n - 1]["monsters"])
    g = game()
    g.level = n
    assert spawn_ticks(g) == old_schedule(CFG["levels"][n - 1])


def test_every_monster_has_its_offset_from_the_wave_start():
    q = sim.Game.wave_queue({"spawnInterval": 1.5, "monsters": [{"monster": "grunt", "count": 4},
                                                              {"monster": "runner", "count": 2}]})
    assert [o for o, _, _, _ in q] == [i * 1.5 for i in range(6)]
    assert [w for _, w, _, _ in q] == [0.0] + [1.5] * 5


def test_a_group_can_spread_its_monsters_out_with_its_own_offsets():
    """E.g. bosses that shouldn't all come at once: they spawn at their offsets, the rest keep the default pace."""
    g = game()
    g.cfg["levels"][9] = {"level": 10, "spawnInterval": 0.5, "monsters": [
        {"monster": "grunt", "count": 4},
        {"monster": "brute", "count": 3, "offsets": [0.0, 10.0, 25.0]}]}
    g.level = 10
    ticks = spawn_ticks(g)
    brutes = [t for t, k in ticks if k == "brute"]  # 0, 10 and 25 s at 20 ticks a second (tick 1 = 0 s)
    assert all(abs(t - want) <= 1 for t, want in zip(brutes, [1, 201, 501])) and len(brutes) == 3  # float rounding
    assert [t for t, k in ticks if k == "grunt"] == [1, 11, 21, 31]  # unchanged: one every 0.5 s


def test_offsets_must_be_one_per_monster_and_not_negative():
    with pytest.raises(ValueError):
        sim.Game.wave_queue({"monsters": [{"monster": "brute", "count": 2, "offsets": [0.0]}]})
    with pytest.raises(ValueError):
        sim.Game.wave_queue({"monsters": [{"monster": "brute", "count": 1, "offsets": [-1.0]}]})


def test_level_one_monster_survives_two_machine_gun_hits():
    hp, hit = CFG["monsters"]["grunt"]["health"], CFG["towers"]["machine_gun"]["damage"]
    assert hp > 2 * hit and hp <= 3 * hit


def test_spawn_pace_two_per_second():
    g = game(firstCountdown=0.05)
    run(g, 0.1)
    run(g, 2.0)
    assert len(g.monsters) in (4, 5)


def test_monster_at_castle_costs_one_life_and_disappears():
    g = game()
    m = spawn_at(g, g.path.length - 0.1)
    run(g, 0.1)
    assert g.lives == 19 and m.id not in g.monsters


def test_zero_lives_ends_the_game():
    g = game()
    g.lives = 1
    spawn_at(g, g.path.length - 0.1)
    run(g, 0.1)
    assert g.phase == "over" and g.result == "Ann reached wave 1"
    with pytest.raises(sim.CommandError):
        g.set_paused(False) or g.place("machine_gun", 0, 0)


def test_endless_wave_respawns_twice_the_health():
    g = game()
    g.level = 60
    g._start_wave()
    assert len(g.queue) == g.wave_size(60) >= 20480
    m = spawn_at(g, 100, hp=50)
    g.hurt(m, 60, "bullet")
    newest = max(g.monsters.values(), key=lambda x: x.id)
    assert newest.max_hp == 100 and newest.s == 0 and newest.gold == m.gold
    g.queue.clear()
    for x in list(g.monsters.values()):
        x.s = 50
    run(g, 0.1)
    assert g.phase == "wave"  # the endless wave never clears


# -------------------------------------------------------------------------------------- placing
def test_place_needs_touching_player():
    g = game()
    x, z = spot_near(g, "machine_gun", 60, 80)
    g.player = [x + 5 + 2.5 + 0.5, z]
    assert g.placement_error("machine_gun", x, z) == "Walk closer to build there."
    g.player = [x + 7.4, z]
    assert g.placement_error("machine_gun", x, z) is None


def test_place_far_away_walks_there_then_builds():
    g = game()
    x, z = spot_near(g, "machine_gun", 60, 80)
    g.player = [x + 40, z]
    assert g.place("machine_gun", x, z) is None
    assert g.snapshot()["buildOrder"] == ["machine_gun", round(x, 2), round(z, 2)]
    assert g.gold == 100 and not g.towers
    run(g, 40 / g.player_speed + 0.2)
    assert len(g.towers) == 1 and g.gold == 0 and g.build_order is None
    assert dist(tuple(g.player), (x, z)) <= 5 + 2.5


def test_steering_cancels_a_walk_to_build():
    g = game()
    x, z = spot_near(g, "machine_gun", 60, 80)
    g.player = [x + 40, z]
    g.place("machine_gun", x, z)
    run(g, 0.2)
    g.set_input(0, 1)
    run(g, 2)
    assert g.build_order is None and not g.towers


def test_walk_to_build_refused_when_gold_is_gone_on_arrival():
    g = game()
    x, z = spot_near(g, "machine_gun", 60, 80)
    g.player = [x + 40, z]
    g.place("machine_gun", x, z)
    g.gold = 50
    run(g, 2)
    assert not g.towers
    assert ["refused", "Not enough gold."] in g.snapshot()["events"]


def test_far_bad_spot_is_refused_without_walking():
    g = game()
    px, pz = g.player
    x, z = MAP["path"]["points"][100]
    with pytest.raises(sim.CommandError, match="path"):
        g.place("machine_gun", x, z)
    assert g.build_order is None and g.player == [px, pz]


@pytest.mark.parametrize("where,msg", [
    (lambda m: tuple(m["path"]["points"][100]), "Towers can't go on the path."),
    (lambda m: tuple(max(m["river"]["points"][5:-5], key=lambda p: dist_to_polyline(p, m["path"]["points"]))),
     "Towers can't go in the water."),
    (lambda m: (m["castle"]["x"], m["castle"]["z"]), "Towers can't go on the castle."),
    (lambda m: next((t[0], t[1]) for t in m["trees"] if abs(t[0]) < 140 and abs(t[1]) < 140), "A tree is in the way."),
    (lambda m: next((r[0], r[1]) for r in m["rocks"] if abs(r[0]) < 140 and abs(r[1]) < 140), "A rock is in the way."),
])
def test_cannot_place_on_fixtures(where, msg):
    g = game()
    x, z = where(MAP)
    g.player = [x, z]
    err = g.placement_error("machine_gun", x, z)
    assert err == msg or (msg == "A rock is in the way." and err in ("A rock is in the way.", "Towers can't go in the water."))


def test_towers_cannot_overlap_and_cost_gold():
    g = game()
    for cx in range(-120, 120, 7):
        x, z = spot_near(g, "machine_gun", cx, 80)
        g.player = [x + 6, z]
        if g.placement_error("machine_gun", x + 6, z) is None:
            break
    g.player = [x, z]
    g.place("machine_gun", x, z)
    assert g.gold == 0
    g.gold = 1000
    g.player = [x + 6, z]
    assert g.placement_error("machine_gun", x + 6, z) == "Towers can't overlap."


def test_not_enough_gold():
    g = game()
    g.gold = 1000
    x, z = spot_near(g, "laser", 60, 80)
    g.gold = 100
    assert g.placement_error("laser", x, z) == "Not enough gold."


def test_upgrade_costs_and_sell_refund():
    g = game(startingGold=100000)
    x, z = spot_near(g, "machine_gun", 60, 80)
    t = g.place("machine_gun", x, z)
    costs = []
    for _ in range(4):
        costs.append(g.upgrade_cost(t))
        g.upgrade(t.id)
    assert costs == [100, 150, 225, 340]  # level 1 -> 2 costs one more tower
    assert t.level == 5 and t.spent == 100 + sum(costs)
    before = g.gold
    assert g.sell(t.id) == (100 + sum(costs)) // 2
    assert g.gold == before + (100 + sum(costs)) // 2 and t.id not in g.towers


def test_no_max_level_by_default():
    g = game(startingGold=10 ** 9)
    x, z = spot_near(g, "machine_gun", 60, 80)
    t = g.place("machine_gun", x, z)
    for _ in range(12):
        g.upgrade(t.id)
    assert t.level == 13 and g.upgrade_cost(t) > 0


def test_upgrade_raises_damage_and_range():
    g = game()
    t = sim.Tower(1, "machine_gun", 0, 0, level=3)
    assert g._stat(t, "damage") == pytest.approx(4 * 3.5 * 1.3)  # 3.5 towers' worth of gold, +15% per level
    assert g._stat(t, "range") == pytest.approx(55 * 1.12)


def test_one_upgraded_tower_beats_the_same_gold_in_basic_towers():
    """Owner: optimise for a few upgraded towers, not many basic ones; the edge grows with level."""
    g = game(startingGold=10 ** 9)
    x, z = spot_near(g, "cannon", 60, 80)
    t = g.place("cannon", x, z)
    price = CFG["towers"]["cannon"]["cost"]
    edge = []
    for _ in range(9):
        g.upgrade(t.id)
        same_gold_in_basic = t.spent / price  # damage of that many level-1 cannons
        edge.append(g._stat(t, "damage") / CFG["towers"]["cannon"]["damage"] / same_gold_in_basic)
    assert all(e > 1.1 for e in edge)
    assert all(b > a for a, b in zip(edge, edge[1:]))


def test_pause_freezes_time_and_blocks_commands():
    g = game()
    g.set_paused(True)
    run(g, 5)
    assert g.t == 0 and g.countdown == 30
    with pytest.raises(sim.CommandError, match="paused"):
        g.place("machine_gun", 0, 0)
    g.set_paused(False)
    g.paused_by_disconnect = True
    run(g, 1)
    assert g.t == 0


def test_player_walks_anywhere_at_its_speed():
    g = game()
    g.player = [0.0, 0.0]
    g.set_input(1, 0)
    run(g, 1.0)
    assert g.player[0] == pytest.approx(CFG["character"]["speed"], rel=0.01)
    g.set_input(0, 0)
    edge = MAP["bounds"]["maxX"]
    g.player = [edge - 2.0, 0.0]
    g.set_input(1, 0)
    run(g, 1)
    assert g.player[0] <= edge - CFG["character"]["radius"]


# ---------------------------------------------------------------------------------------- monsters
def test_monsters_overtake_instead_of_blocking():
    g = game()
    slow = spawn_at(g, 300)
    slow.slow_until, slow.slow_factor = 100, 0.2
    fast = spawn_at(g, 296)
    run(g, 1.0)
    assert fast.s > slow.s
    for _ in range(10):
        run(g, 0.05)
        d = math.hypot(fast.s - slow.s, fast.lat - slow.lat)
        assert d > fast.radius  # they slide around rather than sit inside each other
    room = g.path_half - fast.radius
    assert abs(fast.lat) <= room + 1e-6 and abs(slow.lat) <= room + 1e-6


def test_kill_gives_gold():
    g = game()
    m = spawn_at(g, 50)
    m.gold = 14
    g.hurt(m, 999, "bullet")
    assert g.gold == 114 and m.id not in g.monsters


# ------------------------------------------------------------------------------------------ towers
def tower_next_to_path(g, ttype, s=400):
    g.gold = 10 ** 6
    px, pz = g.path.point(s)
    x, z = spot_near(g, ttype, px, pz)
    return g.place(ttype, x, z)


def test_machine_gun_kills_a_level_one_monster_in_three_hits():
    g = game()
    t = tower_next_to_path(g, "machine_gun")
    m = spawn_at(g, 400)
    m.speed = 0
    run(g, 0.05)
    assert m.hp == pytest.approx(8)
    run(g, 0.3)
    assert m.id not in g.monsters


def test_flamethrower_three_on_two_off():
    g = game()
    t = tower_next_to_path(g, "flamethrower")
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed = 0
    on = []
    for _ in range(100):
        g.step(0.05)
        on.append(t.firing)
    assert 55 <= sum(on) <= 62  # 3 s of every 5


def test_oil_makes_fire_ignite():
    g = game()
    tower_next_to_path(g, "flamethrower")
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed, m.oiled_until = 0, 100
    run(g, 0.2)
    dps, until = m.dots["burn"]
    oil = CFG["towers"]["oil"]
    assert dps == pytest.approx(CFG["towers"]["flamethrower"]["burnDps"] * oil["igniteMultiplier"])
    assert until == pytest.approx(g.t + oil["igniteSeconds"], abs=0.1)


def test_oil_levels_grow_burn_duration_and_puddles():
    g = game()
    oil = CFG["towers"]["oil"]
    m1, s1 = oil["igniteMultiplier"], oil["igniteSeconds"]
    m3, s3 = m1 + 2 * oil["igniteMultiplierPerLevel"], s1 + 2 * oil["igniteSecondsPerLevel"]
    assert g.oil_ignite(1) == pytest.approx((m1, s1)) and g.oil_ignite(3) == pytest.approx((m3, s3))
    assert m3 > m1 and s3 > s1
    assert g.oil_puddle_radius(1) == 14 and g.oil_puddle_radius(3) == 18
    tower_next_to_path(g, "flamethrower")
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed, m.oiled_until, m.oil_level = 0, 100, 3
    run(g, 0.2)
    dps, until = m.dots["burn"]
    assert dps == pytest.approx(CFG["towers"]["flamethrower"]["burnDps"] * m3)
    assert until == pytest.approx(g.t + s3, abs=0.1)


def test_oil_slows_by_ten_percent():
    g = game()
    m = spawn_at(g, 400)
    m.oiled_until, m.oil_slow = 100, CFG["towers"]["oil"]["oilSlow"]
    assert m.speed_factor(g.t) == pytest.approx(0.9)


def test_slime_slows_half_and_corrodes():
    g = game()
    tower_next_to_path(g, "slime")
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed = 0
    run(g, 1.0)
    assert m.slow_factor == 0.5 and m.dots["corrode"][1] > g.t
    assert m.status(g.t) & sim.SLOWED and m.status(g.t) & sim.CORRODED


def test_ice_freezes_after_repeated_hits_and_shatter_doubles_cannon():
    g = game()
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed = 0
    c = CFG["towers"]["ice"]
    for _ in range(c["freezeHits"]):
        g._impact(sim.Projectile(1, "ice", 0, m.x, m.z, m.x, m.z, m.id, 1, 0, 1), m)
    assert m.frozen(g.t) and m.speed_factor(g.t) == 0
    hp = m.hp
    g.hurt(m, 10, "shell")
    assert hp - m.hp == pytest.approx(20) and not m.frozen(g.t)


def test_plague_spreads_weaker():
    g = game()
    a = spawn_at(g, 400, 0)
    b = spawn_at(g, 405, 0)
    for m in (a, b):
        m.hp = m.max_hp = 10 ** 6
        m.speed = 0
    a.plague = [10.0, 100, 1.0, 0.0]
    run(g, 0.1)
    k = CFG["towers"]["plague"]["spreadPotency"]
    assert 0 < k < 1  # weaker each jump
    assert b.plague and b.plague[2] == pytest.approx(k) and b.plague[0] == pytest.approx(10.0 * k)


def test_tesla_chains_with_falloff_and_oil_conducts():
    g = game()
    t = tower_next_to_path(g, "tesla")
    ms = [spawn_at(g, 400 + i * 6, 0, hp=10 ** 6) for i in range(8)]
    for m in ms:
        m.speed = 0
    g._tesla(t, ms[0], CFG["towers"]["tesla"], (0, 0))
    hit = [m for m in ms if m.hp < 10 ** 6]
    c = CFG["towers"]["tesla"]
    assert len(hit) == 1 + c["jumps"]
    dmg = sorted((10 ** 6 - m.hp for m in hit), reverse=True)
    assert dmg[0] == pytest.approx(c["damage"]) and dmg[1] == pytest.approx(c["damage"] * (1 - c["falloff"]))
    for m in ms:
        m.hp = 10 ** 6
    ms[0].oiled_until = 100
    g._tesla(t, ms[0], CFG["towers"]["tesla"], (0, 0))
    assert len([m for m in ms if m.hp < 10 ** 6]) == min(8, 1 + c["jumps"] + c["oilJumps"])


def test_marker_adds_damage_taken():
    g = game()
    m = spawn_at(g, 400, hp=1000)
    m.marked_until, m.marked_bonus = 100, 0.25
    g.hurt(m, 100, "bullet")
    assert m.hp == pytest.approx(875)


def test_beacon_buffs_nearby_towers():
    g = game()
    t = tower_next_to_path(g, "machine_gun")
    x, z = spot_near(g, "beacon", t.x + 15, t.z)
    g.place("beacon", x, z)
    buff = g._buffs()[t.id]
    assert buff == (pytest.approx(0.2), pytest.approx(0.1))
    assert g._stat(t, "damage", buff) == pytest.approx(4.8)


def test_cannon_and_rocket_splash():
    g = game()
    a, b = spawn_at(g, 400, 0, hp=1000), spawn_at(g, 404, 0, hp=1000)
    g._impact(sim.Projectile(1, "shell", 0, a.x, a.z, a.x, a.z, None, 1, 60, 1), None)
    assert a.hp == 940 and b.hp == 940


def test_cannon_shells_land_on_a_running_runner():
    # owner, 2026-11-29: cannon builds lost every wave with a Runner in it; the shells landed behind it
    g = game()
    tower_next_to_path(g, "cannon", s=420)
    r = g._spawn_monster("runner", {})
    r.hp = r.max_hp = 10 ** 6
    r.s, r.lat, r.lane = 340, 0.0, 0.0
    r.x, r.z = g.path.at(340, 0.0)
    run(g, 2.5)
    assert r.hp < r.max_hp  # at least one of the first shells hit it at full speed


def test_oil_tower_drops_puddles_that_oil_monsters():
    g = game()
    tower_next_to_path(g, "oil")
    m = spawn_at(g, 400, hp=10 ** 6)
    run(g, 1.5)
    assert g.puddles and m.oiled(g.t)
    t = next(iter(g.towers.values()))
    t.level = 3
    g.puddles.clear()
    t.cooldown = 0
    run(g, 0.1)
    assert next(iter(g.puddles.values())).r == 18 and next(iter(g.puddles.values())).level == 3


def test_fire_sets_the_oil_slick_alight():
    g = game()
    tower_next_to_path(g, "flamethrower")
    m = spawn_at(g, 400, hp=10 ** 6)
    m.speed = 0
    pid = g._id()
    g.puddles[pid] = sim.Puddle(pid, m.x, m.z, 14, g.t + 10, 0, 1)
    run(g, 0.3)  # the flame hits the oily monster: the slick catches fire
    assert g.puddles[pid].fire
    other = spawn_at(g, 400, hp=10 ** 6)  # something else walks into the burning slick, out of the flame's reach
    other.x, other.z = m.x, m.z
    g.towers.clear()
    run(g, 0.1)
    # the flame's normal burn: the oil-boosted one is only for monsters the flame hits (owner: lit oil was "OP")
    assert other.dots["burn"][0] == pytest.approx(CFG["towers"]["flamethrower"]["burnDps"])
    assert g.snapshot()["puddles"][0][5] == 1


def test_oil_with_fire_is_a_huge_deal():
    """Same flamethrower, same monster: on oil it takes clearly more damage. (2026-11-29: was >4x; the strategy search
    found fire + oil beat every other tower 5-9x at equal gold, so the burn bonus came down to about 2x.)"""
    def damage(oiled):
        g = game()
        tower_next_to_path(g, "flamethrower")
        m = spawn_at(g, 400, hp=10 ** 6)
        m.speed = 0
        if oiled:
            m.oiled_until = 1000
        run(g, 5)
        return 10 ** 6 - m.hp
    assert 1.5 * damage(False) < damage(True) < 3 * damage(False)


def test_snapshot_has_everything_watchers_need():
    g = game()
    tower_next_to_path(g, "machine_gun")
    spawn_at(g, 400)
    run(g, 0.2)
    snap = g.snapshot(spectators=["Bo"])
    for key in ("phase", "paused", "level", "countdown", "nextWaveSize", "lives", "gold", "player", "towers",
                "monsters", "projectiles", "puddles", "beams", "events", "spectators", "t"):
        assert key in snap
    assert snap["towers"][0][1] == "machine_gun" and snap["spectators"] == ["Bo"]
    assert any(e[0] == "shot" for e in snap["events"])
    assert g.snapshot()["events"] == []  # events are delivered once


# ---------------------------------------------------------------------------------- monster kinds
def test_armor_blunts_each_hit_but_not_beams():
    g = game()
    m = spawn_at(g, 400, hp=1000)
    m.armor = 8
    g.hurt(m, 4, "bullet")
    assert m.hp == pytest.approx(1000 - 4 * sim.ARMOR_MIN_THROUGH)
    g.hurt(m, 60, "shell")
    assert m.hp == pytest.approx(1000 - 0.6 - 52)
    before = m.hp
    g.hurt(m, 10, "beam")
    assert m.hp == pytest.approx(before - 10)


def test_fast_runner_dodges_most_bullets_unless_slowed():
    g = game()
    m = spawn_at(g, 400, hp=10 ** 6)
    m.evasion = m.evasion_beam = 0.7
    for _ in range(1000):
        g.hurt(m, 1, "bullet")
    landed = 10 ** 6 - m.hp
    assert 220 < landed < 380  # noticeably less often, not never
    assert any(e[0] == "miss" for e in g.events)
    for kind in ("shell", "rocket", "tesla", "fire", "dot", "plague"):  # area effects never miss
        g.hurt(m, 10, kind)
        landed += 10
    g.hurt(m, 10, "beam")  # beams can't miss: they land 30%
    assert 10 ** 6 - m.hp == pytest.approx(landed + 3)
    hp = m.hp
    for _ in range(50):
        g.hurt(m, 1, "ice")  # the slowing towers always land
    assert m.hp == pytest.approx(hp - 50)
    m.slow_until, m.slow_factor = g.t + 10, 0.5  # half speed: dodges half as often (35%)
    hp = m.hp
    for _ in range(1000):
        g.hurt(m, 1, "bullet")
    assert 560 < hp - m.hp < 740
    m.frozen_until = g.t + 10  # frozen: never dodges
    hp = m.hp
    for _ in range(50):
        g.hurt(m, 1, "bullet")
    assert m.hp == pytest.approx(hp - 50)


def test_spawned_kinds_get_their_config():
    g = game()
    r = g._spawn_monster("runner", {"health": 2})
    b = g._spawn_monster("brute", {})
    assert r.evasion == CFG["monsters"]["runner"]["evasion"] and r.max_hp == 2 * CFG["monsters"]["runner"]["health"]
    assert b.armor == pytest.approx(CFG["monsters"]["brute"]["armorShare"] * b.max_hp) and b.speed == CFG["monsters"]["brute"]["speed"]
    row = next(r for r in g.snapshot()["monsters"] if r[0] == b.id)
    assert row[7] == "brute"


def test_brute_at_the_castle_costs_five_lives():
    g = game()
    b = g._spawn_monster("brute", {})
    b.s = g.path.length - 0.01
    g.phase = "wave"
    run(g, 0.1)
    assert g.lives == 15


def test_boss_wave_announces_itself():
    g = game(firstCountdown=0.05)
    g.level = 5
    run(g, 0.1)
    ev = next(e for e in g.snapshot()["events"] if e[0] == "wave")
    assert ev[1] == 5 and ev[2] == CFG["levels"][4]["title"] and ev[3]


def test_level_40_is_a_fast_swarm_that_bullets_struggle_with():
    l40 = CFG["levels"][39]
    e = next(g for g in l40["monsters"] if g["monster"] == "swarm")
    assert e["count"] == 150 and e["offsets"][1] - e["offsets"][0] == pytest.approx(0.1)  # ten a second
    assert l40["spawnInterval"] == 0.5  # the little monsters that make up the level's gold come at the normal pace
    sw = CFG["monsters"]["swarm"]
    assert 0.4 <= sw["evasion"] <= 0.5 and sw["speed"] > 2.5 * CFG["monsters"]["grunt"]["speed"]
    assert sw["radius"] < CFG["monsters"]["grunt"]["radius"]
    g = game()
    m = g._spawn_monster("swarm", {"health": 1000})
    for kind in ("shell", "rocket", "tesla", "fire", "ice", "slime", "dot"):
        hp = m.hp
        g.hurt(m, 1, kind)
        assert m.hp == pytest.approx(hp - 1), kind  # area damage, fire and slows always land


def test_ice_is_a_splash_and_its_slow_lasts_longer_with_level():
    g = game()
    assert g.chill_seconds(1) == pytest.approx(2.0)
    top = CFG["towers"]["ice"]["growthLevel"]
    assert g.chill_seconds(top) == pytest.approx(5.0) and g.chill_seconds(top + 3) == pytest.approx(5.0)
    assert g.ice_splash(1) == 20 and g.ice_splash(top) == 45  # reaches the next monster; huge at max level
    gap = CFG["monsters"]["grunt"]["speed"] * CFG["levels"][0]["spawnInterval"]
    assert g.ice_splash(1) > gap
    assert 2.0 < g.chill_seconds(3) < 5.0
    a = spawn_at(g, 400, hp=1000)
    b = spawn_at(g, 403, lat=2.0, hp=1000)
    far = spawn_at(g, 470, hp=1000)  # 70 along the road: beyond a level-1 burst
    p = sim.Projectile(999, "ice", 0, a.x, a.z, a.x, a.z, a.id, 100, 5, 1)
    g._impact(p, a)
    assert a.chill_until == pytest.approx(g.t + 2.0) and b.chill_until == pytest.approx(g.t + 2.0)
    assert far.chill_until == 0 and a.hp < 1000 and b.hp < 1000
    assert any(e[0] == "frost" for e in g.events)


def test_boss_waves_keep_up_with_the_game():
    total = lambda n: sum(e["count"] * e["mods"]["health"] * CFG["monsters"][e["monster"]]["health"]
                          for e in CFG["levels"][n - 1]["monsters"])
    for kind_levels in ([5, 15, 25, 35, 45, 55], [10, 20, 30, 50]):
        hp = [total(n) for n in kind_levels]
        assert all(b > a for a, b in zip(hp, hp[1:])), kind_levels


def test_clearing_a_level_pays_its_bonus():
    assert [CFG["levels"][n - 1]["clearBonus"] for n in (1, 2, 10)] == [100, 200, 1000]
    g = game()
    g._start_wave()
    g.queue.clear()
    g.monsters.clear()
    gold = g.gold
    g.step(0.05)
    assert g.gold == gold + 100 and ["cleared", 1, 100] in g.events



def test_oil_slicks_land_inside_the_towers_range():
    """Owner saw a slick far outside the range circle: fast monsters on a winding road led it ~120 away."""
    g = game()
    g.gold = 10 ** 6
    for lvl, s in ((1, 400), (3, 900)):
        tower = tower_next_to_path(g, "oil", s)
        tower.level = lvl
    rng = {t.id: g._stat(t, "range", (0.0, 0.0)) for t in g.towers.values()}
    g.level, g.lives = 40, 10 ** 6  # the swarm: very fast
    g._start_wave()
    seen = 0
    for _ in range(int(20 / 0.05)):
        g.step(0.05)
        for pd in g.puddles.values():
            t = g.towers[pd.tower]
            assert dist((t.x, t.z), (pd.x, pd.z)) <= rng[t.id] + 0.01
            seen += 1
    assert seen


def test_game_over_summary_says_what_happened():
    g = game()
    gun = tower_next_to_path(g, "machine_gun")
    g.upgrade(gun.id)
    m = spawn_at(g, 400, hp=10)
    m.speed = 0
    run(g, 2)
    r = g._spawn_monster("runner", {})
    r.s = g.path.length - 0.01
    run(g, 0.1)
    b = g._spawn_monster("brute", {"health": 100})
    g.hurt(b, 4, "bullet")  # armor eats most of it
    g.lives = 1
    leak = g._spawn_monster("grunt", {})
    leak.s = g.path.length - 0.01
    run(g, 0.1)
    s = g.snapshot()["summary"]
    assert s["monsters"]["grunt"]["killed"] == 1 and s["monsters"]["grunt"]["through"] == 1
    assert s["monsters"]["runner"] == {"killed": 0, "through": 1, "lives": 1}
    mg = s["towers"]["machine_gun"]
    assert mg["built"] == 1 and mg["bestLevel"] == 2 and mg["gold"] == 200 and mg["damage"] >= 10
    assert mg["armorBlocked"] > 0 and abs(mg["per100Gold"] - mg["damage"] / 2) <= 1
    assert s["waves"]["1"]["runner"] == 1 and s["damage"] >= 10


def test_oil_and_marker_get_credit_for_the_damage_they_add():
    g = game()
    m = spawn_at(g, 400, hp=1000)
    m.oiled_until = 100
    g.hurt(m, 10, "fire")  # fireBonus 1.0: 20 dealt, half of it thanks to oil
    t = g.stats["towers"]
    assert t["flamethrower"]["damage"] == pytest.approx(10) and t["oil"]["damage"] == pytest.approx(10)


def test_snapshot_says_how_towers_are_boosted_and_what_monsters_are_doing():
    g = game()
    gun = tower_next_to_path(g, "machine_gun")
    x, z = spot_near(g, "beacon", gun.x, gun.z)
    g.place("beacon", x, z)
    m = spawn_at(g, 400)
    m.slow_until, m.slow_factor = g.t + 5, 0.5
    m.dots["burn"] = [12.0, g.t + 3]
    s = g.snapshot()
    row = next(r for r in s["towers"] if r[0] == gun.id)
    assert row[9] == [CFG["towers"]["beacon"]["damageBonus"], CFG["towers"]["beacon"]["rangeBonus"]]
    mon = next(r for r in s["monsters"] if r[0] == m.id)
    assert mon[8] == 0.5 and mon[9] == pytest.approx(400 / g.path.length, abs=0.001) and mon[10] == 12


def test_start_now_skips_the_countdown():
    g = game()
    assert g.phase == "countdown" and g.countdown == 30
    g.start_now()
    run(g, 0.1)
    assert g.phase == "wave"
    with pytest.raises(sim.CommandError, match="already"):
        g.start_now()
    g2 = game()
    g2.set_paused(True)
    with pytest.raises(sim.CommandError, match="paused"):
        g2.start_now()


def test_level_5_doubles_a_tower_and_level_10_doubles_it_again():
    """Owner: two barrels/flames at level 5 (twice as effective as level 4 would be), four at level 10."""
    g = game()
    assert [g.twins("machine_gun", l) for l in (1, 4, 5, 9, 10, 14)] == [1, 1, 2, 2, 4, 4]
    gun = tower_next_to_path(g, "machine_gun")
    base = CFG["towers"]["machine_gun"]["interval"]
    gun.level = 4
    assert g._stat(gun, "interval") == base
    gun.level = 5
    assert g._stat(gun, "interval") == base / 2
    gun.level = 10
    assert g._stat(gun, "interval") == base / 4
    flame = g.place("flamethrower", *spot_near(g, "flamethrower", gun.x, gun.z))
    flame.level = 4
    d4 = g._stat(flame, "dps")
    flame.level = 5
    assert g._stat(flame, "dps") / d4 == pytest.approx(2 * g.level_power("flamethrower", 5) / g.level_power("flamethrower", 4))


def test_laser_pierces_one_enemy_at_level_5_and_all_at_level_10():
    g = game()
    las = tower_next_to_path(g, "laser")
    rng = g._stat(las, "range")
    ms = []
    for k in range(4):  # a line of monsters straight out from the laser
        m = spawn_at(g, 10)
        m.x, m.z = las.x + 8 + 6 * k, las.z
        m.s = 100 - k  # the nearest one is furthest along the road, so it's the target
        m.max_hp = m.hp = 1e9
        ms.append(m)
    for level, n in ((4, 1), (5, 2), (10, 4)):
        las.level = level
        las.cooldown = 0
        for m in ms:
            m.hp = m.max_hp
        g.beams = []
        g._tower(las, 0.05, (0.0, 0.0))
        hurt = [m for m in ms if m.hp < m.max_hp]
        assert len(hurt) == n, level
    assert rng > 26


def test_level_10_ice_makes_frozen_monsters_explode_when_they_die():
    g = game()
    assert g.shatter_share(9) == 0 and g.shatter_share(10) == 0.25 and g.shatter_share(12) == pytest.approx(0.35)
    a, b, far = spawn_at(g, 300), spawn_at(g, 300), spawn_at(g, 300)
    a.max_hp, a.hp = 1000.0, 1.0
    b.max_hp = b.hp = 1000.0
    far.max_hp = far.hp = 1000.0
    far.x += 100
    a.frozen_until, a.frozen_level = g.t + 1, 10
    g.hurt(a, 5, "bullet")
    assert not a.alive and b.hp == pytest.approx(750) and far.hp == 1000
    assert any(e[0] == "shatter" for e in g.events)
    assert g.stats["towers"]["ice"]["damage"] >= 250
    c = spawn_at(g, 300)  # frozen by a level 9 ice tower: no explosion
    c.max_hp, c.hp, c.frozen_until, c.frozen_level = 1000.0, 1.0, g.t + 1, 9
    before = b.hp
    g.hurt(c, 5, "bullet")
    assert b.hp == before


def _damage_per_gold(tt):
    g = game()
    g.gold = 10 ** 9
    s0 = g.path.length * 0.5
    px, pz = g.path.point(s0)
    x, z = spot_near(g, tt, px, pz, 60)
    g.player = [x, z]
    g.place(tt, x, z)
    for k in range(400):
        if k % 10 == 0:
            m = spawn_at(g, s0 - 60, lat=((k // 10) % 3 - 1) * 3.0)
            m.max_hp = m.hp = 1e7
            m.gold = 0
        g.step(0.05)
    return g.stats["damage"] / CFG["towers"][tt]["cost"]


def test_tesla_is_worth_its_price():
    """Owner: the tesla didn't feel strong enough for its cost (it did ~1/4 of a cannon's damage per gold)."""
    assert _damage_per_gold("tesla") >= 0.85 * _damage_per_gold("cannon")


def test_multi_weapon_towers_aim_and_fire_on_their_own_with_different_priorities():
    """Owner: a level 5 cannon fires 2 balls that move independently; each weapon has its own priority."""
    g = game()
    can = tower_next_to_path(g, "cannon")
    rng = g._stat(can, "range")
    near_path = sorted((s for s in range(0, int(g.path.length), 4)
                        if dist(g.path.point(s), (can.x, can.z)) < rng * 0.9), key=lambda s: s)
    ahead = spawn_at(g, near_path[-1], hp=10 ** 6)  # furthest along: the "first" weapon's pick
    close = min((s for s in near_path), key=lambda s: dist(g.path.point(s), (can.x, can.z)))
    nearest = spawn_at(g, close, hp=10 ** 6)
    for m in (ahead, nearest):
        m.speed = 0
    can.level = 5
    for _ in range(20):  # weapons start a little out of step
        g._tower(can, 0.05, (0.0, 0.0))
    assert len(can.weapons) == 2
    assert can.weapons[0]["target"] == ahead.id and can.weapons[1]["target"] == nearest.id
    assert len(g.projectiles) == 2  # both fired
    assert abs(can.weapons[0]["aim"] - can.weapons[1]["aim"]) > 1e-3
    can.level = 10
    g._tower(can, 0.05, (0.0, 0.0))
    assert len(can.weapons) == 4
    row = next(r for r in g.snapshot()["towers"] if r[0] == can.id)
    assert len(row[10]) == 4


def test_machine_gun_barrels_share_one_target():
    """Owner (2026-12-01): the twin and quad mounts fire every barrel at the same target; others keep priorities."""
    assert CFG["towers"]["machine_gun"].get("sharedTarget") is True
    assert not any(t.get("sharedTarget") for k, t in CFG["towers"].items() if k != "machine_gun")
    g = game()
    mg = tower_next_to_path(g, "machine_gun")
    rng = g._stat(mg, "range")
    near_path = sorted(s for s in range(0, int(g.path.length), 4) if dist(g.path.point(s), (mg.x, mg.z)) < rng * 0.9)
    ahead = spawn_at(g, near_path[-1], hp=10 ** 6)
    close = min(near_path, key=lambda s: dist(g.path.point(s), (mg.x, mg.z)))
    nearest = spawn_at(g, close, hp=10 ** 6)
    weak = spawn_at(g, near_path[len(near_path) // 2], hp=5)
    for m in (ahead, nearest, weak):
        m.speed = 0
    mg.level = 10
    for _ in range(20):
        g._tower(mg, 0.05, (0.0, 0.0))
    assert len(mg.weapons) == 4
    assert {w["target"] for w in mg.weapons} == {ahead.id}  # all on the first weapon's ("first") target


def test_priorities_pick_first_closest_strongest_weakest():
    g = game()
    t = tower_next_to_path(g, "cannon")
    a, b, c = spawn_at(g, 100, hp=50), spawn_at(g, 300, hp=500), spawn_at(g, 200, hp=5)
    ms = [a, b, c]
    assert g.pick(t, ms, "first") is b
    assert g.pick(t, ms, "strongest") is b
    assert g.pick(t, ms, "weakest") is c
    assert g.pick(t, ms, "closest") is min(ms, key=lambda m: dist((m.x, m.z), (t.x, t.z)))


def test_oil_lays_2_puddles_at_level_5_and_4_at_level_10():
    for level, want in ((4, 1), (5, 2), (10, 4)):
        g = game()
        oil = tower_next_to_path(g, "oil")
        oil.level = level
        for s in (200, 260, 320, 380, 440):
            spawn_at(g, s, hp=10 ** 6).speed = 0
        in_range = g._in_range(oil, g._stat(oil, "range"))
        if not in_range:
            continue
        for _ in range(50):
            g._tower(oil, 0.05, (0.0, 0.0))
        assert len(g.puddles) == want, level


def test_laser_pierce_loses_strength_down_the_line():
    """Owner: a level 10 laser was killing everything at level 26 on its own."""
    g = game()
    las = tower_next_to_path(g, "laser")
    ms = []
    for k in range(4):
        m = spawn_at(g, 10)
        m.x, m.z, m.s = las.x + 8 + 6 * k, las.z, 100 - k
        m.max_hp = m.hp = 1e9
        ms.append(m)
    las.level = 10
    g._tower(las, 0.05, (0.0, 0.0))
    dmg = [m.max_hp - m.hp for m in ms]
    f = CFG["towers"]["laser"]["pierceFalloff"]
    for k in range(1, 4):
        assert dmg[k] == pytest.approx(dmg[0] * f ** k, rel=1e-6)


def test_concede_ends_the_game_at_once_even_paused():
    g = game()
    g.start_now()
    run(g, 1)
    g.set_paused(True)
    g.concede()
    assert g.phase == "over" and "gave up at wave 1" in g.result
    assert g.snapshot()["summary"]  # the summary screen still shows
    g.concede()  # twice is harmless
    assert g.phase == "over"


@pytest.mark.parametrize("kind", ["plague", "rocket"])
def test_homing_shots_catch_a_fleeing_runner(kind):
    """Owner: plague balls couldn't catch Runners (shot 70 vs Runner 110). Homing shots now outrun their target."""
    g = game()
    pid = g._id()
    m = g._spawn_monster("runner", {})
    m.s, m.lat, m.lane = 300, 0.0, 0.0
    m.hp = m.max_hp = 10 ** 6
    m.x, m.z = g.path.at(300, 0.0)
    bx, bz = g.path.at(250, 0.0)  # fired from behind it: the worst case
    g.projectiles[pid] = sim.Projectile(pid, kind, 0, bx, bz, m.x, m.z, m.id, CFG["towers"][kind]["projectileSpeed"], 1.0, 1)
    run(g, 3.0)
    assert pid not in g.projectiles  # it landed
    assert m.id in g.monsters and g.monsters[m.id].s < 300 + 110 * 3.2


def test_the_marker_reports_each_mark_for_the_radar_ping():
    """Owner: the marker needs a visible sign when it did something; the sim says which monsters it marked."""
    g = game()
    mk = tower_next_to_path(g, "marker")
    rng = g._stat(mk, "range")
    s = next(s for s in range(0, int(g.path.length), 4) if dist(g.path.point(s), (mk.x, mk.z)) < rng * 0.8)
    m = spawn_at(g, s, hp=10 ** 6)
    m.speed = 0
    g.events = []
    g._tower(mk, 0.05, (0.0, 0.0))
    ev = [e for e in g.events if e[0] == "mark"]
    assert ev and ev[0][1] == mk.id and m.id in ev[0][2] and ev[0][3] == pytest.approx(rng, abs=0.1)


def test_the_player_sets_a_towers_target_priority():
    """Owner: pick first/last/closest/furthest/strongest/weakest per tower; the default stays as it was."""
    g = game()
    t = tower_next_to_path(g, "cannon")
    rng = g._stat(t, "range")
    near = sorted(s for s in range(0, int(g.path.length), 4) if dist(g.path.point(s), (t.x, t.z)) < rng * 0.9)
    ahead = spawn_at(g, near[-1], hp=500)
    behind = spawn_at(g, near[0], hp=5)
    for m in (ahead, behind):
        m.speed = 0
    g._tower(t, 0.05, (0.0, 0.0))
    assert t.target == ahead.id  # default: first along the road
    g.set_priority(t.id, "last")
    t.cooldown = 0
    g._tower(t, 0.05, (0.0, 0.0))
    assert t.target == behind.id
    g.set_priority(t.id, "strongest")
    g._tower(t, 0.05, (0.0, 0.0))
    assert t.target == ahead.id
    ms = [ahead, behind]
    far = max(ms, key=lambda m: dist((m.x, m.z), (t.x, t.z)))
    assert g.pick(t, ms, "furthest") is far
    row = next(r for r in g.snapshot()["towers"] if r[0] == t.id)
    assert row[11] == "strongest"
    g.set_priority(t.id, "default")
    assert t.priority is None
    with pytest.raises(sim.CommandError):
        g.set_priority(t.id, "random")
    t.level = 10  # all weapons follow the player's choice
    g.set_priority(t.id, "weakest")
    for _ in range(3):
        g._tower(t, 0.05, (0.0, 0.0))
    assert {w["target"] for w in t.weapons} == {behind.id}
    assert any(e.get("do") == "priority" for e in g.playlog)



def test_a_new_game_holds_until_loaded_or_a_minute_passes():
    """Owner 2026-12-20: "no one starts until everyone has finished loading" (consumers.py sends `loaded`)."""
    g = game()
    g.hold_for_loading(100.0)
    run(g, 5)
    assert g.t == 0 and g.paused and g.snapshot([])["pausedBy"] == "loading"
    assert not g.loading_timed_out(100.0 + g.LOADING_SECONDS - 0.1)
    assert g.loading_timed_out(100.0 + g.LOADING_SECONDS)
    g.loaded()
    run(g, 1)
    assert g.t > 0 and not g.paused


def test_a_started_game_is_never_held_for_loading():
    g = game()
    g.start_now()
    run(g, 1)
    g.hold_for_loading(0.0)
    assert not g.paused

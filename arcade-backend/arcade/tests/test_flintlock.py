"""Flintlock Flags (docs/arcade/flintlock-flags.md): arenas, 3D shots and heights, flags, the bounty economy,
the armory and shop, sight, and bots finishing matches."""
import json
import random

import pytest

from arcade.games import flintlock as F
from arcade.games.flintlock_maps import ARENAS, TILE

T = TILE


def game(arena="Quarry", **settings):
    g = F.Game({"arena": arena, **settings}, random.Random(1))
    g.begin()
    return g


def two(g):
    """Human a (Red, team 0) and b (Green, team 1), both alive with no spawn shield."""
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.gunners["a"], g.gunners["b"]
    for p in (a, b):
        p.shield = 0.0
        p.lock = 0.0
    return a, b


def put(p, tx, ty):
    p.x, p.y = tx * T, ty * T


def run(g, seconds, connected=True):
    """`connected`: the humans' clients keep sending inputs (every 50 ms in the real client), so held keys and the
    trigger stay held; False = their inputs stopped coming (lag)."""
    for _ in range(int(seconds * g.TICK)):
        if connected:
            for p in g.gunners.values():
                p.seen = g.t
        g.step(1.0 / g.TICK)
        if g.result:
            break


def fire_once(g, shooter, target_xy, gun="musket", seconds=1.0):
    shooter.gun, shooter.cd, shooter.lock = gun, 0.0, 0.0
    shooter.ax, shooter.ay = target_xy
    shooter.fire = True
    g.fx.clear()
    run(g, seconds)
    shooter.fire = False
    return [e["k"] for e in g.fx]


# ------------------------------------------------------------------------------------------------ arenas
@pytest.mark.parametrize("name", list(ARENAS))
def test_arenas_are_well_formed_and_every_spawn_reaches_both_flags(name):
    ar = F.Arena(name)
    assert all(len(r) == ar.cols for r in ar.grid) and ar.rows == 24 and ar.cols == 40
    assert all(c == "#" for c in ar.grid[0] + ar.grid[-1]) and all(r[0] == r[-1] == "#" for r in ar.grid)
    assert all(r == r[::-1] for r in ar.grid), "mirrored: both teams get the same ground"
    for y, row in enumerate(ar.grid):  # a ramp joins the two levels it sits between
        for x, c in enumerate(row):
            if c in "ab":
                lo, hi = (0.0, 1.0) if c == "a" else (1.0, 2.0)
                near = {ar.hgt[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))}
                assert lo in near and hi in near, (name, x, y)
    for t in (0, 1):
        for fx, fy in ar.flag:
            f = ar.field(ar.tile(fx, fy))
            for sx, sy in ar.spawns[t]:
                cx, cy = ar.tile(sx, sy)
                assert f[cy][cx] < 10 ** 6, (name, t, (sx, sy))
    for x, y in ar.powerups + ar.barrels:
        assert ar.level(x, y) is not None


def test_walking_never_climbs_a_cliff_and_a_jump_drops_down_one():
    g = game()
    a, _ = two(g)
    put(a, 9.6, 17.5)  # Quarry: the plateau's edge (level 1); level 0 starts at column 10
    a.mx = 1.0
    run(g, 1.0)
    assert g.arena.level(a.x, a.y) == 1.0 and a.x < 10 * T
    a.jump_cd = 0.0
    g._jump(a)
    run(g, 1.0)
    assert g.arena.level(a.x, a.y) == 0.0
    a.mx = -1.0  # and back up: no
    run(g, 1.0)
    assert g.arena.level(a.x, a.y) == 0.0


# ------------------------------------------------------------------------------------------------ shots
def test_a_ball_hits_an_enemy_on_level_ground():
    g = game()
    a, b = two(g)
    put(a, 11.5, 12.5)
    put(b, 14.5, 12.5)
    fire_once(g, a, (b.x, b.y))
    assert b.hp == 50 and a.shots == 1 and a.hits == 1


def test_shooting_up_at_a_cliff_without_a_clear_line_hits_the_cliff():
    g = game()
    a, b = two(g)
    put(a, 11.5, 12.5)  # quarry floor (level 0)
    put(b, 3.5, 12.5)  # far back on the plateau (level 1); the cliff face is close to the shooter
    kinds = fire_once(g, a, (b.x, b.y))
    assert b.hp == 100 and "puff" in kinds


def test_high_ground_shoots_down_over_the_edge():
    g = game()
    a, b = two(g)
    put(a, 7.5, 17.5)  # plateau
    put(b, 13.5, 17.5)  # floor below
    fire_once(g, a, (b.x, b.y))
    assert b.hp == 50


def test_allies_block_shots_but_take_no_damage():
    g = game()
    a, b = two(g)
    g.add_player("c", "C")
    c = g.gunners["c"]
    assert c.team == a.team
    c.shield = 0.0
    put(a, 11.5, 17.5)
    put(c, 13.5, 17.5)
    put(b, 15.5, 17.5)
    kinds = fire_once(g, a, (b.x, b.y))
    assert c.hp == 100 and b.hp == 100 and "block" in kinds


def test_blunderbuss_pellets_count_as_one_hit_and_knock_back():
    g = game()
    a, b = two(g)
    put(a, 11.5, 12.5)
    put(b, 13.5, 12.5)
    x0 = b.x
    fire_once(g, a, (b.x, b.y), gun="blunderbuss", seconds=0.5)
    assert b.hp < 100 and a.shots == 1 and a.hits == 1 and b.x > x0


def test_mortar_lobs_over_a_mantlet_and_bursts():
    g = game("Quarry")
    a, b = two(g)
    put(a, 11.5, 1.5)
    put(b, 16.5, 1.5)
    b.a = 3.14159  # facing a: the mantlet goes up between them
    b.inv["mantlet"] = 1
    assert g.use(b, "mantlet")
    assert "puff" not in fire_once(g, a, (b.x, b.y), seconds=0.6) and b.hp == 100, "a ball stops at the mantlet"
    kinds = fire_once(g, a, (b.x, b.y), gun="mortar", seconds=2.5)
    assert "boom" in kinds and b.hp <= F.HP - F.GUNS["mortar"]["dmg"], "a shell arcs over it"


def test_the_volley_gun_fires_while_held_then_cranks_back():
    g = game()
    a, b = two(g)
    put(a, 11.5, 1.5)
    a.gun = "volley"
    a.ax, a.ay = 18 * T, 1.5 * T
    a.fire = True
    run(g, 1.0)
    assert a.shots == 5
    a.fire = False
    run(g, 0.1)
    assert 0 < a.cd <= F.reload_time(F.GUNS["volley"], 5) and a.burst == 0


@pytest.mark.parametrize("balls,want", [(1, 0.2 + 2.0 / 15), (7, 0.2 + 14.0 / 15), (15, 2.0)])
def test_the_volley_reload_depends_on_the_balls_fired(balls, want):
    """Owner 3e65ed4f: a short burst isn't punished with the full 2 s; the view sends the reload now running."""
    g = game()
    a, _ = two(g)
    put(a, 11.5, 1.5)
    a.ax, a.ay = 18 * T, 1.5 * T
    assert a.gun == "volley" and F.reload_time(F.GUNS["volley"], balls) == pytest.approx(want)
    a.fire = True
    while a.shots < balls:
        run(g, 1 / 30)
    a.fire = False
    run(g, 1 / 30)
    me = g.view("a")["me"]
    assert me["rl"] == round(want, 2) and a.cd == pytest.approx(want - 1 / 30)
    a.fire = True
    n = 0
    while a.shots == balls:
        run(g, 1 / 30)
        n += 1
    assert abs(n / 30 - want) <= 2 / 30
    g._set_gun(a, "musket")
    assert g.view("a")["me"]["rl"] == 2.0


def test_spawn_shield_blocks_damage_and_ends_when_you_fire():
    g = game()
    a, b = two(g)
    b.shield = 4.0
    g.damage(b, 50, a, "musket")
    assert b.hp == 100
    b.x, b.y = g.arena.spawns[1][0]
    fire_once(g, b, (b.x - 4 * T, b.y), seconds=0.1)
    assert b.shield == 0.0


# ------------------------------------------------------------------------------------------------ spawn grace (step 5)
@pytest.fixture
def wide_zone(monkeypatch):
    """Grace tests that play away from the bases: the spawn zone covers the whole arena."""
    monkeypatch.setattr(F, "GRACE_R", 10 ** 6)


def test_the_grace_lasts_five_seconds_idle_and_shows_as_tenths():
    g = game("Old Fort")
    g.add_player("a", "A")
    a = g.gunners["a"]
    assert a.alive and a.shield == F.SHIELD == 5.0
    run(g, 4.9)
    assert a.shield > 0
    sh = next(p["sh"] for p in g.view("a")["p"] if p["id"] == "a")
    assert isinstance(sh, int) and 1 <= sh <= 2
    run(g, 0.2)
    assert a.shield == 0 and next(p["sh"] for p in g.view("a")["p"] if p["id"] == "a") == 0


@pytest.mark.parametrize("name", list(ARENAS))
def test_every_spawn_is_inside_the_spawn_zone(name):
    ar = F.Arena(name)
    for t in (0, 1):
        for sx, sy in ar.spawns[t]:
            assert F.dist(sx, sy, *ar.flag[t]) < F.GRACE_R - 2 * F.R, (name, t)


def test_moving_jumping_buying_swapping_and_aiming_keep_the_grace(wide_zone):
    g = game()
    a, _ = two(g)
    a.x, a.y = g.arena.flag[0]
    a.x += 3 * T
    a.shield = F.SHIELD
    for msg in ({"mx": 1, "my": 0}, {"mx": 0, "my": 0, "go": [a.x - 2 * T, a.y]}, {"act": "jump"},
                {"act": "buy", "item": "bomb"}, {"act": "gun", "gun": "mortar"}, {"ax": 0, "ay": 0},
                {"act": "stop"}):
        g.command("a", msg)
        run(g, 0.1)
        assert a.shield > 0, msg


def test_fire_use_flags_power_ups_and_leaving_the_zone_end_the_grace(wide_zone, monkeypatch):
    def fresh(arena="Quarry"):
        g = game(arena)
        a, b = two(g)
        a.shield = F.SHIELD
        return g, a, b

    g, a, _ = fresh()  # firing
    put(a, 11.5, 12.5)
    g.command("a", {"fire": True, "ax": 15 * T, "ay": 12.5 * T})
    run(g, 0.1)
    assert a.shield == 0
    g, a, _ = fresh()  # a gadget
    a.inv["tonic"] = 1
    assert g.use(a, "tonic") and a.shield == 0
    g, a, _ = fresh()  # the enemy flag
    a.x, a.y = g.arena.flag[1]
    run(g, 0.1)
    assert a.carry == 1 and a.shield == 0
    g, a, b = fresh()  # returning your own dropped flag
    put(b, 11.5, 12.5)
    g.flags[0].update(state="dropped", x=b.x, y=b.y, timer=F.FLAG_RETURN)
    a.x, a.y = b.x, b.y
    run(g, 0.1)
    assert g.flags[0]["state"] == "home" and a.shield == 0
    g, a, _ = fresh()  # a power-up
    p = g.power[0]
    assert p["k"]
    a.x, a.y = p["x"], p["y"]
    run(g, 0.1)
    assert p["k"] is None and a.shield == 0
    monkeypatch.setattr(F, "GRACE_R", 2 * F.BASE_R)  # leaving the spawn zone, checked every tick
    g, a, _ = fresh("Old Fort")
    a.x, a.y = g.arena.spawns[0][0]
    run(g, 0.1)
    assert a.shield > 0
    fx, fy = g.arena.flag[0]
    far = next((x, y) for x, y in g.arena.powerups + g.arena.spawns[1] if F.dist(x, y, fx, fy) > F.GRACE_R)
    a.x, a.y = far
    for p in g.power:
        p["k"] = None
    run(g, 0.1)
    assert a.shield == 0


def test_a_ball_passes_through_a_protected_enemy_and_hits_the_carrier_behind(wide_zone):
    g = game()
    a, b = two(g)
    g.seat("d", "D", 1)
    d = g.gunners["d"]
    assert d.team == b.team
    d.shield, d.carry = 0.0, 0
    put(a, 11.5, 17.5)
    put(b, 13.5, 17.5)
    put(d, 15.5, 17.5)
    b.shield = F.SHIELD
    g.fx.clear()
    kinds = fire_once(g, a, (d.x, d.y))
    assert b.hp == 100 and d.hp == 50
    assert kinds.count("blocked") == 1 and "hit" in kinds
    blocked = next(e for e in g.fx if e["k"] == "blocked")
    assert blocked["pid"] == "b"


def test_a_protected_ally_does_not_block_either(wide_zone):
    g = game()
    a, b = two(g)
    g.add_player("c", "C")
    c = g.gunners["c"]
    assert c.team == a.team
    c.shield = F.SHIELD
    put(a, 11.5, 17.5)
    put(c, 13.5, 17.5)
    put(b, 15.5, 17.5)
    kinds = fire_once(g, a, (b.x, b.y))
    assert c.hp == 100 and b.hp == 50 and "block" not in kinds and "blocked" in kinds


def test_point_blank_blunderbuss_on_a_protected_enemy_does_nothing(wide_zone):
    g = game()
    a, b = two(g)
    put(a, 11.5, 12.5)
    put(b, 12.8, 12.5)
    b.shield = F.SHIELD
    kinds = fire_once(g, a, (b.x, b.y), gun="blunderbuss", seconds=0.1)
    assert b.hp == 100 and b.kx == 0 and b.ky == 0
    assert kinds.count("blocked") == 1, "one marker per trigger pull, not one per pellet"
    g._knock(b, 900, 0)  # every knockback goes through the one guard
    assert b.kx == 0
    b.shield = 0.0
    g._knock(b, 5 * F.KNOCK_MAX, 0)
    assert b.kx == pytest.approx(F.KNOCK_MAX)


def test_a_protected_gunner_takes_no_blast_or_tar(wide_zone):
    g = game()
    a, b = two(g)
    put(a, 11.5, 12.5)
    put(b, 16.5, 12.5)
    b.shield = F.SHIELD
    g.explode(b.x, b.y, g.arena.ground(b.x, b.y) + 20, 200, 80, 40, a, a.team, "gadgets")
    assert b.hp == 100
    a.inv["tar"] = 1
    a.ax, a.ay = b.x, b.y
    assert g.use(a, "tar")
    run(g, 2.0)
    assert b.stuck == 0 and b.slow == 0


def _bot_facing(g, foe_shield):
    pid = g.add_bot(team=0)
    bot = g.gunners[pid]
    g.seat("e", "E", 1)
    e = g.gunners["e"]
    assert e.team == 1
    bot.shield = 0.0
    bot.ai["throw"] = 99.0
    put(bot, 11.5, 17.5)
    put(e, 14.5, 17.5)
    e.shield = foe_shield
    g._bot(bot, 0.05)
    g.t += F.BOT_SKILL[g.skill]["react"]  # past its reaction time
    g._bot(bot, 0.05)
    return bot, e


def test_bots_never_target_a_protected_enemy(wide_zone):
    bot, _ = _bot_facing(game(), F.SHIELD)
    assert not bot.fire
    bot, e = _bot_facing(game(), 0.0)
    assert bot.fire and F.dist(bot.ax, bot.ay, e.x, e.y) < 120


def test_a_bot_follows_the_same_grace_rules(wide_zone):
    g = game()
    pid = g.add_bot(team=0)
    bot = g.gunners[pid]
    put(bot, 11.5, 17.5)
    bot.shield = F.SHIELD
    g.damage(bot, 50, None, "musket")
    assert bot.hp == 100
    bot.fire, bot.cd, bot.lock = True, 0.0, 0.0
    bot.ax, bot.ay = 15 * T, 17.5 * T
    g._gun(bot, 0.05)
    assert bot.shield == 0


@pytest.mark.parametrize("gun", list(F.GUNS))
def test_six_hundred_ticks_of_twelve_bots_stay_fast(gun, monkeypatch):
    """F9 + FR2: 600 ticks (30 s) of a full 12-bot match, all 12 holding `gun`, stay well inside real time (< 6 s of
    this process's CPU: wall time on a shared, loaded test host measures the neighbours); the shot list stays capped
    at MAX_SHOTS 400; with the volley gun the per-client snapshot p95 is <= 30 KB."""
    import time
    assert F.MAX_SHOTS == 400
    monkeypatch.setattr(F, "BOT_GUN", {role: gun for role in F.BOT_ROLES})
    g = F.Game({"arena": "Old Fort"}, random.Random(3))
    for _ in range(12):
        g.add_bot()
    g.begin()
    assert all(p.gun == gun for p in g.gunners.values())
    sizes, most = [], 0
    took, wall = 0.0, time.perf_counter()
    for i in range(600):
        t0 = time.process_time()
        g.step(1.0 / g.TICK)
        took += time.process_time() - t0
        most = max(most, len(g.shots))
        if gun == "volley" and i % 10 == 0:
            sizes += [len(json.dumps(g.view(pid), separators=(",", ":"))) for pid in g.gunners]
    print(f"{gun}: 600 ticks x 12 bots in {took:.2f} s CPU ({time.perf_counter() - wall:.2f} s wall), most shots {most}")
    assert most <= F.MAX_SHOTS
    if took > 6.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: flintlock 600 ticks CPU s {took} over its 6.0 budget (cto I2b)")
    assert took < 12.0
    if sizes:
        sizes.sort()
        p95 = sizes[int(len(sizes) * 0.95)]
        print(f"volley snapshot p95 {p95} bytes")
        assert p95 <= 30_000


# ------------------------------------------------------------------------------------------------ economy
def test_a_kill_pays_the_victims_streak_plus_one_times_five():
    g = game()
    a, b = two(g)
    b.streak = 2
    coins = a.coins
    g.damage(b, 200, a, "musket")
    assert not b.alive and a.coins - coins == 15 and b.streak == 0 and a.streak == 1 and a.kills == 1
    assert a.gun_kills["musket"] == 1


def test_coins_trickle_in_one_every_two_and_a_half_seconds():
    g = game()
    a, _ = two(g)
    put(a, 11.5, 3.0)
    run(g, 10.0)
    assert a.coins == F.START_COINS + 4


def test_guns_swap_and_gadgets_sell_only_at_your_base():
    g = game()
    a, _ = two(g)
    put(a, 18.5, 3.0)  # mid map
    assert not g.swap("a", "blunderbuss") and not g.buy("a", "bomb")
    a.x, a.y = g.arena.flag[0]
    a.x += 60
    assert g.swap("a", "blunderbuss") and a.lock == 0 and a.cd == 0
    assert g.buy("a", "bomb") and a.coins == F.START_COINS - 15 and a.inv["bomb"] == 1
    a.coins = 5
    assert not g.buy("a", "bomb")
    a.ax, a.ay = a.x + 100, a.y
    a.fire = True
    run(g, 0.1)
    assert a.shots == 1, "a swapped gun fires at once (owner 2026-12-14: no swap cooldown)"


def test_every_swap_at_base_fires_at_once():
    """Owner 2026-12-14: swapping guns (at match start or later) must not start a cooldown; try each gun in turn."""
    g = game()
    a, _ = two(g)
    a.shield = 0.0
    a.x, a.y = g.arena.flag[0]
    a.x += 60
    a.ax, a.ay = a.x + 100, a.y
    for gun in [k for k in F.GUNS if k != a.gun] + [a.gun]:
        before = a.shots
        assert g.swap("a", gun) and a.lock == 0 and a.cd == 0
        a.fire = True
        run(g, 0.1)
        a.fire = False
        assert a.shots > before, f"{gun} fired right after the swap"


def test_shop_and_armory_open_at_base_or_while_dead():
    """can_shop = dead or in your base; buy, swap and me.shop all follow it (step 3, F3)."""
    g = game()
    a, _ = two(g)
    put(a, 18.5, 3.0)  # mid map, alive: refused
    assert not g.can_shop(a) and not g.view("a")["me"]["shop"]
    assert not g.swap("a", "musket") and not g.buy("a", "bomb")
    g._kill(a, None, None)
    assert g.can_shop(a) and g.view("a")["me"]["shop"]
    assert g.buy("a", "bomb") and a.inv["bomb"] == 1
    other = next(k for k in F.GUNS if k != a.gun)
    g.fx.clear()
    assert g.swap("a", other) and a.gun == other and a.lock == 0
    assert not any(e["k"] == "swap" for e in g.fx), "no swap effect at the corpse"
    run(g, F.RESPAWN + 0.5)
    assert a.alive and a.gun == other and a.lock == 0, "a gun picked while dead has no unpack wait"
    assert g.view("a")["me"]["gun"] == other


CORNERS = [(dx, dy) for dx in (-F.SPAWN_JITTER, F.SPAWN_JITTER) for dy in (-F.SPAWN_JITTER, F.SPAWN_JITTER)]


@pytest.mark.parametrize("name", list(ARENAS))
def test_supplies_open_at_every_spawn_spot_and_jitter_corner(name):
    """OW3-4: shop_r covers every spawn spot x the 4 jitter corners, both teams; deterministic (no sampling)."""
    g = game(name)
    a, b = two(g)
    for p in (a, b):
        for sx, sy in g.arena.spawns[p.team]:
            for dx, dy in CORNERS:
                p.x, p.y = sx + dx, sy + dy
                assert g.can_shop(p), (name, p.team, (sx, sy), (dx, dy))
                assert g.view(p.pid)["me"]["shop"]


@pytest.mark.parametrize("name", list(ARENAS))
def test_shop_r_is_computed_once_and_stays_well_short_of_the_enemy(name):
    """shop_r = max(BASE_R, farthest spawn + 14*sqrt(2) + 24), once per arena; <= 0.3 x flag-to-flag distance
    (game-designer), so the shop never reaches the middle of the map."""
    ar = F.Arena(name)
    far = max(F.dist(sx, sy, *ar.flag[t]) for t in (0, 1) for sx, sy in ar.spawns[t])
    assert ar.shop_r == pytest.approx(max(F.BASE_R, far + 14 * 2 ** 0.5 + 24))
    assert ar.shop_r <= 0.3 * F.dist(*ar.flag[0], *ar.flag[1]), name
    assert ar.shop_r == pytest.approx({"Quarry": 401.6, "Old Fort": 464.7}.get(name, ar.shop_r), abs=0.1)


@pytest.mark.parametrize("name", list(ARENAS))
def test_in_base_grace_and_shield_keep_base_r(name):
    """Only can_shop uses shop_r: in_base (bots' kit-up, me.base) stays BASE_R and the grace still ends at GRACE_R."""
    assert F.GRACE_R == 2 * F.BASE_R == 640
    g = game(name)
    a, _ = two(g)
    fx, fy = g.arena.flag[0]
    a.x, a.y = fx + F.BASE_R + 10, fy  # past BASE_R, inside shop_r
    if g.arena.shop_r > F.BASE_R + 10:
        assert g.can_shop(a) and not g.in_base(a) and not g.view("a")["me"]["base"]
    a.x, a.y = fx + g.arena.shop_r + 1, fy
    assert not g.can_shop(a) and not g.swap("a", "musket") and not g.buy("a", "bomb")
    for d, kept in ((F.GRACE_R - 5, True), (F.GRACE_R + 5, False)):  # grace end distance unchanged
        a.shield, a.mx, a.my = F.SHIELD, 0, 0
        a.x, a.y = fx + d * (1 if fx < g.arena.w / 2 else -1), fy
        g._tick_gunner(a, 1.0 / g.TICK)
        assert (a.shield > 0) == kept, (name, d)


def test_buy_and_swap_refuse_after_the_result_for_spectators_and_bad_items():
    g = game()
    a, _ = two(g)
    a.x, a.y = g.arena.flag[0]
    assert not g.swap("a", a.gun), "same gun"
    assert not g.swap("a", "cannon") and not g.buy("a", "cannon") and not g.swap("a", None)
    assert not g.swap("watcher", "musket") and not g.buy("watcher", "bomb")
    assert "shop" not in g.view("watcher").get("me", {})
    g.result = "Red won 3-0"
    other = next(k for k in F.GUNS if k != a.gun)
    assert not g.swap("a", other) and not g.buy("a", "bomb")


def test_stacking_a_held_gadget_always_works_and_static_sends_the_slots():
    g = game()
    a, _ = two(g)
    a.x, a.y = g.arena.flag[0]
    a.coins = 1000
    for k in F.GADGET_IDS:  # all 5 kinds held (6 slots: da285863)
        assert g.buy("a", k)
    assert sum(1 for n in a.inv.values() if n) == 5 and F.SLOTS == g.static()["slots"] == 6
    assert g.buy("a", "bomb") and a.inv["bomb"] == 2, "a held gadget stacks in its slot"


@pytest.fixture
def sixth_gadget(monkeypatch):
    monkeypatch.setitem(F.GADGETS, "flare", {"name": "Flare", "cost": 5, "desc": "test"})
    monkeypatch.setitem(F.GADGETS, "horn", {"name": "Horn", "cost": 5, "desc": "test"})
    monkeypatch.setattr(F, "GADGET_IDS", list(F.GADGETS))


def test_a_seventh_distinct_gadget_is_refused_to_the_buyer_only_and_a_used_up_one_frees_its_slot(sixth_gadget):
    g = game()
    a, _ = two(g)
    a.x, a.y = g.arena.flag[0]
    a.coins = 1000
    for k in ["bomb", "tar", "keg", "mantlet", "tonic", "horn"]:
        assert g.buy("a", k)
    g.fx.clear()
    coins = a.coins
    assert not g.buy("a", "flare") and a.coins == coins and a.inv["flare"] == 0
    assert g.fx == [{"k": "full", "to": "a"}], "FS1: a fixed code addressed to the buyer, no free text"
    a.inv["tonic"] = 1
    assert g.use(a, "tonic") and a.inv["tonic"] == 0
    assert g.buy("a", "flare") and a.inv["flare"] == 1, "the used-up tonic freed its slot"
    assert not g.buy("a", "tonic"), "now the tonic is the 7th kind"


def test_bots_buy_through_the_same_slot_limit(sixth_gadget):
    g = game()
    bot = g.gunners[g.add_bot(team=0)]
    bot.x, bot.y = g.arena.flag[0]
    bot.coins = 1000
    for k in ["flare", "horn", "tar", "keg", "mantlet", "tonic"]:
        bot.inv[k] = 1
    bot.hp = 100
    g._bot(bot, 1.0 / g.TICK)  # in base: its shop wants bombs
    assert bot.inv["bomb"] == 0 and bot.coins == 1000, "a bot's 7th kind is refused like anyone's"
    bot.inv["flare"] = 0
    g._bot(bot, 1.0 / g.TICK)
    assert bot.inv["bomb"] == 1


def test_a_mantlet_stops_shots_and_breaks():
    g = game()
    a, b = two(g)
    put(a, 11.5, 1.5)
    put(b, 16.5, 1.5)
    b.a = 3.14159  # facing a
    b.inv["mantlet"] = 1
    assert g.use(b, "mantlet") and len(g.mantlets) == 1
    hits = -(-F.MANTLET_HP // F.GUNS["musket"]["dmg"])  # 200 HP: four musket balls
    for i in range(hits):
        assert g.mantlets, f"the mantlet broke after {i} balls"
        fire_once(g, a, (b.x, b.y), seconds=F.GUNS["musket"]["reload"] - 0.1)  # one ball each
    assert b.hp == 100 and not g.mantlets


def test_a_keg_blows_on_its_fuse_and_spares_allies():
    g = game()
    a, b = two(g)
    put(a, 14.0, 1.5)
    put(b, 14.5, 2.0)
    a.inv["keg"] = 1
    g.use(a, "keg")
    a.x += 400
    g.add_player("c", "C")
    c = g.gunners["c"]
    c.shield = 0.0
    c.x, c.y = b.x + 10, b.y + 30
    run(g, F.KEG_FUSE + 0.2)
    assert not b.alive and c.alive and c.hp == 100


# ------------------------------------------------------------------------------------------------ flags
def both_stolen(g, a, b, at_stand=True):
    """Each holds the other's flag; Red's carrier `a` stands at its own stand (or far off), Green's `b` far off."""
    a.x, a.y = g.arena.flag[1]
    b.x, b.y = g.arena.flag[0]
    run(g, 1 / 30)
    assert a.carry == 1 and b.carry == 0
    put(b, 21, 20)
    a.x, a.y = g.arena.flag[0] if at_stand else (18 * T, 3 * T)


def order(g, first):
    """Seat `first` at the head of `gunners`."""
    g.gunners = {first: g.gunners.pop(first), **g.gunners}


def test_no_capture_while_your_own_flag_is_carried_or_dropped():
    """Owner 3e65ed4f: you score only with your own flag home."""
    g = game()
    a, b = two(g)
    both_stolen(g, a, b)
    run(g, 2.0)
    assert g.score == [0, 0] and a.carry == 1, "own flag carried"
    g.damage(b, 200, None, "musket")
    run(g, 2.0)
    assert g.flags[0]["state"] == "dropped" and g.score == [0, 0] and a.carry == 1, "own flag dropped"


@pytest.mark.parametrize("first", ["a", "c"])
@pytest.mark.parametrize("how", ["touch", "timer"])
def test_a_waiting_carrier_scores_once_in_the_tick_its_flag_comes_home_CF4(first, how):
    g = game()
    a, b = two(g)
    g.seat("c", "C", 0)
    c = g.gunners["c"]
    c.shield = 0.0
    put(c, 18, 3)
    order(g, first)
    both_stolen(g, a, b)
    g.damage(b, 200, None, "musket")
    run(g, 1 / 30)
    f = g.flags[0]
    if how == "touch":
        c.x, c.y = f["x"], f["y"]
    else:
        f["timer"] = 0.01
    assert g.score == [0, 0]
    run(g, 1 / 30)
    assert f["state"] == "home" and g.score == [1, 0] and a.caps == 1 and a.carry is None
    run(g, 1.0)
    assert g.score == [1, 0] and a.caps == 1
    assert c.returns == (how == "touch")


def test_a_captured_flag_is_home_at_once_but_locked_for_ten_seconds():
    g = game()
    a, b = two(g)
    a.x, a.y = g.arena.flag[1]
    run(g, 0.1)
    a.x, a.y = g.arena.flag[0]
    run(g, 1 / 30)
    f = g.flags[1]
    assert g.score == [1, 0] and f["state"] == "home" and (f["x"], f["y"]) == g.arena.flag[1]
    fl = {x["tm"]: x for x in g.view("a")["fl"]}
    assert fl[1]["st"] == "home" and fl[1]["lk"] == F.NEW_FLAG and "lk" not in fl[0]
    # it counts as home: Green scores with it
    b.x, b.y = g.arena.flag[0]
    put(a, 18, 3)
    run(g, 1 / 30)
    assert b.carry == 0
    b.x, b.y = g.arena.flag[1]
    run(g, 1 / 30)
    assert g.score == [1, 1]
    # and can't be taken until the lock ends
    put(b, 21, 20)
    a.x, a.y = g.arena.flag[1]
    a.shield = 2.0
    g.fx.clear()
    while f["lock"] > 1 / 30 + 1e-6:
        assert a.carry is None
        run(g, 1 / 30)
    assert g.t < 11 and not [e for e in g.fx if e["k"] == "flag" and e["tm"] == 1]
    run(g, 2 / 30)
    assert [e["e"] for e in g.fx if e["k"] == "flag" and e["tm"] == 1] == ["new", "taken"] and a.carry == 1
    assert "lk" not in next(x for x in g.view("a")["fl"] if x["tm"] == 1)


def test_take_drop_and_return_by_a_touch():
    g = game()
    a, b = two(g)
    b.x, b.y = g.arena.flag[0]
    run(g, 0.1)
    assert b.carry == 0 and g.flags[0]["state"] == "carried"
    put(b, 18, 3)
    bx, by = b.x, b.y
    g.damage(b, 200, a, "musket")  # the carrier dies: Red's flag drops where Green fell
    assert g.flags[0]["state"] == "dropped" and (g.flags[0]["x"], g.flags[0]["y"]) == (bx, by)
    a.x, a.y = bx, by  # a teammate's touch returns it
    run(g, 0.1)
    assert g.flags[0]["state"] == "home" and a.returns == 1


def test_a_dropped_flag_returns_by_itself_after_ten_seconds():
    g = game()
    a, b = two(g)
    a.x, a.y = g.arena.flag[1]
    run(g, 0.1)
    put(a, 18, 3)
    g.damage(a, 200, b, "musket")
    assert g.flags[1]["state"] == "dropped"
    run(g, F.FLAG_RETURN + 0.2)
    assert g.flags[1]["state"] == "home"


def test_a_big_lead_plays_on_to_the_clock_and_the_leader_wins():
    """Owner 1b5f4101: a match ended with 7.5 minutes left at 4:1. There is no mercy ending any more."""
    g = game()
    a, _ = two(g)
    g.score = [3, 1]
    a.x, a.y = g.arena.flag[1]
    run(g, 0.1)
    a.x, a.y = g.arena.flag[0]
    run(g, 1.0)
    assert g.score == [4, 1] and not g.result and "mercy" not in g.view("a")
    g.time_left = 0.05
    run(g, 0.2)
    assert g.result == "Red won 4-1"
    assert json.dumps(g.summary()) and g.summary()["teams"][0]["won"]


def test_a_tie_at_the_time_limit_goes_to_sudden_death():
    g = game(time_limit=5)
    a, b = two(g)
    put(a, 18, 3)
    put(b, 21, 20)
    g.time_left = 0.05
    run(g, 0.2)
    assert g.sudden and not g.result
    b.x, b.y = g.arena.flag[0]
    run(g, 0.1)
    b.x, b.y = g.arena.flag[1]
    run(g, 0.1)
    assert g.result == "Green won 1-0"


def test_time_limit_with_a_lead_ends_the_game():
    g = game()
    two(g)
    g.score = [1, 2]
    g.time_left = 0.05
    run(g, 0.2)
    assert g.result == "Green won 2-1"


# ------------------------------------------------------------------------------------------------ sight and views
def test_you_cannot_see_up_a_cliff_unless_close_or_they_fire():
    g = game()
    a, b = two(g)
    put(a, 11.5, 17.5)  # floor
    put(b, 7.5, 17.5)  # plateau, 256 away
    assert not g._sees(a, b)
    assert g._sees(b, a), "high ground sees down"
    b.firing = 0.2
    assert g._sees(a, b)
    b.firing = 5.0
    put(b, 9.5, 17.5)  # right at the edge, 128 away
    assert g._sees(a, b)


def test_walls_block_sight_and_the_view_hides_what_you_cannot_see():
    g = game()
    a, b = two(g)
    put(a, 11.5, 7.5)
    put(b, 15.5, 7.5)  # Quarry's rock at columns 12-13, rows 7-8 stands between
    assert not g._sees(a, b)
    ids = [p["id"] for p in g.view("a")["p"]]
    assert "a" in ids and "b" not in ids
    assert "b" in [p["id"] for p in g.view(None)["p"]], "watchers see everyone"
    a.x, a.y = g.arena.flag[1]  # a flag carrier shows to everyone
    run(g, 0.1)
    put(a, 11.5, 7.5)
    put(b, 15.5, 7.5)
    assert "a" in [p["id"] for p in g.view("b")["p"]]


# ------------------------------------------------------------------------------------------------ dead view and bodies
# 88f19bce (see around your body when dead), d09785f7 (bodies stay down until respawn); CTO FD1-FD3

BODY_KEYS = {"id", "n", "tm", "x", "y", "a", "dead"}


def _entry(view, pid):
    return next((p for p in view["p"] if p["id"] == pid), None)


def test_a_dead_player_sees_from_their_body_by_the_living_rules():
    g = game()
    a, b = two(g)
    put(a, 11.5, 17.5)
    put(b, 14.5, 17.5)
    b.firing = 5.0
    assert _entry(g.view("a"), "b") is not None
    g._kill(a, b, "musket")
    v = g.view("a")
    assert not v["me"]["alive"]
    e = _entry(v, "b")
    assert e is not None and "dead" not in e and e["hp"] == 100, "the killer stays in sight of the body"
    put(b, 15.5, 7.5)  # behind Quarry's rock at columns 12-13, rows 7-8
    put(a, 11.5, 7.5)
    assert _entry(g.view("a"), "b") is None, "walls still hide enemies from a body"
    put(b, 11.5 + F.VIEW / T + 1, 17.5)
    put(a, 11.5, 17.5)
    assert not g._sees(a, b) and _entry(g.view("a"), "b") is None, "beyond VIEW of the body: hidden"


def test_a_death_mid_jump_leaves_the_body_on_the_ground():
    g = game()
    a, _ = two(g)
    put(a, 11.5, 17.5)
    a.air, a.z, a.jlv = True, g.arena.ground(a.x, a.y) + 40, 3.0
    g._kill(a, None, None)
    assert not a.air and g.jz(a) == 0 and g.sight_lv(a) == g.lv(a)
    body = _entry(g.view("a"), "a")
    assert set(body) == BODY_KEYS and "jz" not in body


def test_a_body_stays_in_view_with_only_its_minimal_keys_until_respawn():
    g = game()
    a, b = two(g)
    put(a, 11.5, 17.5)
    put(b, 14.5, 17.5)
    b.carry, b.buffs["speed"], b.ward = None, 5.0, 10.0
    g._kill(b, a, "musket")
    for pid in ("a", "b", None):
        body = _entry(g.view(pid), "b")
        assert body is not None and set(body) == BODY_KEYS and body["dead"] == 1
        assert (body["x"], body["y"]) == (F.r1(b.x), F.r1(b.y)) and body["tm"] == b.team and body["n"] == "B"
    json.dumps(g.view("a"))
    put(a, 11.5, 7.5)
    b.x, b.y = 15.5 * T, 7.5 * T  # the body behind the rock: same fog as the living
    assert _entry(g.view("a"), "b") is None
    put(a, 11.5, 17.5)
    put(b, 14.5, 17.5)
    run(g, 1.0)
    assert (b.x, b.y) == (14.5 * T, 17.5 * T), "a body never moves"
    run(g, F.RESPAWN)
    assert b.alive
    e = _entry(g.view("b"), "b")
    assert "dead" not in e and "hp" in e and (e["x"], e["y"]) == (F.r1(b.x), F.r1(b.y))
    assert (b.x, b.y) != (14.5 * T, 17.5 * T), "respawned at a spawn, not where it fell"


def test_a_body_takes_no_hits_and_blocks_no_shots():
    g = game()
    a, b = two(g)
    g.seat("c", "C", 1)
    g.seat("d", "D", 0)
    c, d = g.gunners["c"], g.gunners["d"]
    c.shield = d.shield = 0.0
    put(a, 11.5, 17.5)
    put(d, 12.5, 17.5)  # an ally's body (a living ally would block)
    put(b, 13.5, 17.5)  # an enemy's body
    put(c, 15.5, 17.5)
    g._kill(b, None, None)
    g._kill(d, None, None)
    kinds = fire_once(g, a, (c.x, c.y))
    assert c.hp == 50 and "block" not in kinds and b.hp == 0 and d.hp == 0
    g.damage(b, 50, a, "musket")
    put(c, 25.5, 17.5)  # out of the blast
    g.explode(b.x, b.y, 0.0, 200, 80, 80, a, a.team, "mortar", everyone=True)
    assert not b.alive and b.hp == 0 and b.deaths == 1 and a.kills == 0


def test_walking_passes_over_a_body():
    g = game()
    a, b = two(g)
    put(a, 11.5, 17.5)
    put(b, 12.5, 17.5)
    g._kill(b, None, None)
    a.goal = None
    g.command("a", {"mx": 1, "my": 0})
    run(g, 0.6)
    assert a.x > b.x + T / 2


def test_a_body_on_a_power_up_picks_up_nothing():
    g = game()
    a, b = two(g)
    p = g.power[0]
    assert p["k"]
    k = p["k"]
    b.x, b.y = p["x"], p["y"]
    g._kill(b, None, None)
    run(g, 1.0)
    assert p["k"] == k and not b.buffs and b.ward == 0


def test_a_body_on_the_enemy_flag_picks_up_nothing():
    g = game()
    a, b = two(g)
    b.x, b.y = g.arena.flag[a.team]  # Green's body on Red's flag
    g._kill(b, None, None)
    run(g, 1.0)
    assert g.flags[a.team]["state"] == "home" and b.carry is None


def test_the_dead_cannot_move_aim_fire_jump_or_use_but_can_shop_and_pick_a_gun():
    g = game()
    a, _ = two(g)
    put(a, 11.5, 17.5)
    a.inv["bomb"] = 1
    a.coins = 500
    a.mx, a.fire = 1.0, True
    g._kill(a, None, None)
    x, y, aim, ang = a.x, a.y, (a.ax, a.ay), a.a
    g.command("a", {"mx": 1, "my": -1, "ax": 0, "ay": 0, "fire": True, "go": [100, 100]})
    assert a.mx == 0 and a.my == 0 and not a.fire and a.goal is None and (a.ax, a.ay) == aim
    g.command("a", {"act": "jump"})
    assert not a.air
    g.command("a", {"act": "use", "item": "bomb"})
    assert a.inv["bomb"] == 1 and not g.shots
    run(g, 0.5)
    assert (a.x, a.y) == (x, y) and a.a == ang and not g.shots
    g.command("a", {"act": "buy", "item": "tonic"})
    assert a.inv["tonic"] == 1
    other = next(k for k in F.GUNS if k != a.gun)
    g.command("a", {"act": "gun", "gun": other})
    assert a.gun == other


def test_bots_ignore_bodies(wide_zone):
    g = game()
    bot, e = _bot_facing(g, 0.0)
    assert bot.fire
    g._kill(e, bot, "musket")
    bot.ai["goal"] = None
    g._bot(bot, 0.05)
    assert not bot.fire and g._bot_look(bot) == []
    assert "e" not in dict(bot.ai["mem"].fresh(g.t)), "a body is forgotten, not hunted"


def test_static_and_views_are_json():
    g = game("Old Fort")
    a, b = two(g)
    s = g.static()
    assert s["arena"] == "Old Fort" and len(s["grid"]) == 24 and set(s["guns"]) == set(F.GUNS)
    for pid in ("a", "b", None):
        json.dumps(g.view(pid))


def test_rejects_garbage_input():
    g = game()
    a, _ = two(g)
    for msg in [{"mx": "x", "ay": float("nan")}, {"act": "buy", "item": ["bomb"]}, {"act": "gun", "gun": 3},
                {"act": "use", "item": "nuke"}, {"act": "roll"}, "nope", None, {"fire": {"a": 1}}]:
        g.command("a", msg)
    run(g, 0.5)
    assert a.alive and abs(a.mx) <= 1


# ------------------------------------------------------------------------------------------------ bots
@pytest.mark.parametrize("arena", list(ARENAS))
def test_bots_finish_a_match(arena):
    g = F.Game({"arena": arena, "time_limit": 5}, random.Random(7))
    g.add_player("h1", "Human")
    for _ in range(9):
        g.add_bot()
    g.begin()
    run(g, 5 * 60 + F.SUDDEN_MAX + 5)
    assert g.result
    assert sum(p.kills for p in g.gunners.values()) > 10
    assert sum(g.score) >= 1 or g.result.startswith("Draw")
    roles = sorted(p.ai["role"] for p in g.gunners.values() if p.pid in g.bots)
    assert {"runner", "hunter", "defender"} <= set(roles)
    json.dumps(g.summary())


def test_every_gun_reload_at_most_2s():
    """Feedback 89006b01 (brief GD1, FR1): every reload <= 2 s, read from GUNS (the server enforces it via g.cd);
    the exact brief values; the desc (the Armory line) is built from GUNS, so its reload and best range can't drift."""
    assert {k: g["reload"] for k, g in F.GUNS.items()} == {"musket": 2.0, "blunderbuss": 1.2, "volley": 2.0, "mortar": 2.0}
    for k, g in F.GUNS.items():
        assert 0 < g["reload"] <= 2.0, k
        assert g["desc"] == F.gun_desc(g) and f"{g['reload']:g} s" in g["desc"], k
    assert "best past 450" in F.GUNS["musket"]["desc"] and "best up to 250" in F.GUNS["blunderbuss"]["desc"]
    assert "best 250-450" in F.GUNS["volley"]["desc"] and "over walls" in F.GUNS["mortar"]["desc"]
    assert "0.3 to 2 s to reload, by balls fired" in F.GUNS["volley"]["desc"]
    assert all(len(g["desc"]) <= 125 for g in F.GUNS.values())  # the Armory's strip shows two lines of about 68
    g = game()
    assert {k: v["role"] for k, v in g.static()["guns"].items()} == {
        "musket": "Sniper: far", "blunderbuss": "Shotgun: close", "volley": "Rapid fire: mid", "mortar": "Lobs over walls"}
    assert all(v["desc"] == F.GUNS[k]["desc"] and v["reload"] == F.GUNS[k]["reload"] for k, v in g.static()["guns"].items())
    # changing GUNS changes the text
    assert "1.5 s to reload" in F.gun_desc({**F.GUNS["musket"], "reload": 1.5})


@pytest.mark.parametrize("gun", ["musket", "blunderbuss", "mortar"])
def test_the_next_shot_comes_one_reload_later(gun):
    """Server-enforced from GUNS: holding the trigger fires again exactly one reload after the last shot."""
    g = game()
    g.add_player("a", "A")
    a = g.gunners["a"]
    a.shield = a.lock = 0.0
    put(a, 11.5, 1.5)
    a.gun, a.cd = gun, 0.0
    a.ax, a.ay = 18 * T, 1.5 * T
    a.fire = True
    run(g, F.GUNS[gun]["reload"] - 0.1)
    assert a.shots == 1
    run(g, 0.2)
    assert a.shots == 2


def test_the_brief_numbers_for_guns_and_gadgets():
    """Gun cooldown brief Done means 2: GUNS exactly as the table; MANTLET_HP 200, RESPAWN 6, SHIELD 5; gadgets unchanged."""
    G = F.GUNS
    assert (G["musket"]["dmg"], G["musket"]["range"], G["musket"]["speed"]) == (50, 3400, 2600)
    assert (G["blunderbuss"]["pellets"], G["blunderbuss"]["dmg"], G["blunderbuss"]["spread"], G["blunderbuss"]["knock"],
            G["blunderbuss"]["range"]) == (8, 12, 7, 110, 390)
    assert (G["volley"]["balls"], G["volley"]["dmg"], G["volley"]["spread"], G["volley"]["every"], G["volley"]["range"],
            G["volley"]["slow"]) == (15, 11, 2.5, 0.2, 1000, 0.5)
    assert (G["mortar"]["dmg"], G["mortar"]["frag"], G["mortar"]["r"], G["mortar"]["frag_r"], G["mortar"]["range"]) == (35, 8, 90, 190, 650)
    assert (F.MANTLET_HP, F.RESPAWN, F.SHIELD, F.SWAP_LOCK) == (200, 6.0, 5.0, 0.0)
    assert "200 HP" in F.GADGETS["mantlet"]["desc"]
    assert all(len(g["desc"]) <= 75 for g in F.GADGETS.values())  # Supplies shows one line, "Use with G." included
    assert (F.BOMB, F.KEG, F.TONIC) == ((120, 20, 220), (200, 40, 260), (50, 7.0))
    assert {k: v["cost"] for k, v in F.GADGETS.items()} == {"bomb": 15, "tar": 10, "keg": 30, "mantlet": 10, "tonic": 15}


@pytest.mark.parametrize("gun", list(F.GUNS))
def test_every_gun_has_infinite_ammo(gun):
    """Owner rule (2026-12-11): the primary weapon never runs out. Only the reload limits it."""
    g = game()
    g.add_player("a", "A")
    a = g.gunners["a"]
    a.shield = a.lock = 0.0
    put(a, 11.5, 1.5)
    a.gun = gun
    a.ax, a.ay = 18 * T, 1.5 * T
    a.fire = True
    counts = []
    for _ in range(6):  # 6 x 15 s of holding the trigger
        run(g, 15)
        counts.append(a.shots)
    assert all(later > earlier for earlier, later in zip(counts, counts[1:])), counts


def test_a_human_whose_inputs_stop_coming_stops_and_holds_fire():
    """Owner 2026-12-11: lag must not move you blind. A human with no input for INPUT_STALE stops and lets go of the
    trigger; the next input moves them again. Bots are never stopped."""
    g = game()
    a, _ = two(g)
    a.gun = "musket"  # (the volley gun walks slower while it fires)
    g.command("a", {"mx": 1, "my": 0, "fire": 1})
    x0 = a.x
    run(g, 0.2, connected=False)
    assert a.x > x0 + 30 and a.fire  # still within INPUT_STALE: keeps going
    run(g, 1.0, connected=False)
    x1 = a.x
    assert not a.fire and a.mx == 0 and a.my == 0
    run(g, 0.5, connected=False)
    assert abs(a.x - x1) < 1e-6  # stopped: not running blind
    g.command("a", {"mx": -1, "my": 0})
    run(g, 0.2, connected=False)
    assert a.x < x1 - 30  # an input again: moves again


def test_bots_are_never_stopped_for_missing_inputs():
    g = game()
    g.add_player("a", "A")
    pid = g.add_bot()
    bot = g.gunners[pid]
    start = (bot.x, bot.y)
    run(g, 5, connected=False)
    assert (bot.x, bot.y) != start


def test_right_click_walks_to_the_spot_around_walls_and_keys_take_over():
    """Owner 2026-12-11: move with right click. `go` walks there by the bots' path steering and stops; WASD cancels."""
    g = game()
    a, _ = two(g)
    sx, sy = a.x, a.y
    tx, ty = g.arena.flag[1 - a.team]  # across the map: ramps, walls and all
    g.gunners["b"].alive = False  # nobody shoots on the way
    g.command("a", {"mx": 0, "my": 0, "go": [tx, ty]})
    assert a.goal is not None
    for _ in range(30 * 40):
        g.command("a", {"mx": 0, "my": 0})  # the client's steady inputs don't cancel the walk
        run(g, 1 / 30)
        if a.goal is None:
            break
    assert a.goal is None and F.dist(a.x, a.y, tx, ty) < 40, (sx, sy, a.x, a.y, tx, ty)
    g.command("a", {"mx": 0, "my": 0, "go": [sx, sy]})
    run(g, 0.2)
    g.command("a", {"mx": 1, "my": 0})
    assert a.goal is None
    g.command("a", {"mx": 0, "my": 0, "go": ["x", None]})  # junk: ignored, falls back to standing spot
    assert a.goal is None or all(isinstance(v, float) for v in a.goal)


def _find(ar, want):
    """The first row-run of tiles left to right whose heights match `want` (None = wall), as (cx, cy) of its first."""
    for cy in range(1, ar.rows - 1):
        for cx in range(1, ar.cols - len(want)):
            if all(ar.hgt[cy][cx + i] == w for i, w in enumerate(want)):
                # and the rows above and below match too, so a body (radius R) fits the run
                if all(ar.hgt[cy + dy][cx + i] == w for dy in (-1, 1) for i, w in enumerate(want)):
                    return cx, cy
    return None


def _blast_at_point_blank(name, want):
    for arena in ARENAS:
        g = game(arena)
        spot = _find(g.arena, want)
        if spot:
            return g, spot
    pytest.skip(f"no arena has {name}")


def test_a_close_blunderbuss_blast_knocks_the_target_off_a_ledge():
    """Owner 2026-12-11: a close shotgun blast knocks the target back, over ledges (down a level)."""
    g, (cx, cy) = _blast_at_point_blank("a ledge", [1, 1, 1, 0, 0, 0])
    a, b = two(g)
    put(a, cx + 0.5, cy + 0.5)
    put(b, cx + 2.6, cy + 0.5)  # at the lip of the drop
    fire_once(g, a, (b.x, b.y), gun="blunderbuss", seconds=0.8)
    assert g.lv(b) == 0 and b.x > (cx + 3) * T, (b.x / T, g.lv(b))


def test_a_knockback_never_goes_through_a_wall_or_up_a_cliff():
    g, (cx, cy) = _blast_at_point_blank("a thin wall", [0, 0, None, 0])
    a, b = two(g)
    put(a, cx + 0.5, cy + 0.5)
    put(b, cx + 1.6, cy + 0.5)  # against the wall
    b.kx = F.KNOCK_MAX  # the hardest shove there is
    run(g, 1.0)
    assert b.x < (cx + 2) * T - F.R + 1, b.x / T
    g2, (cx, cy) = _blast_at_point_blank("a cliff up", [0, 0, 1, 1])
    a, b = two(g2)
    put(b, cx + 1.6, cy + 0.5)
    b.kx = F.KNOCK_MAX
    run(g2, 1.0)
    assert g2.lv(b) == 0


def test_knockback_is_harder_point_blank_than_far_and_capped():
    def shove(dist_tiles):
        g = game()
        a, b = two(g)
        put(a, 11.5, 12.5)
        put(b, 11.5 + dist_tiles, 12.5)
        x0 = b.x
        fire_once(g, a, (b.x, b.y), gun="blunderbuss", seconds=0.1)
        return b.kx, b.x - x0
    (k_near, _), (k_far, _) = shove(1.0), shove(5.0)
    assert k_near > k_far > 0 or k_far == 0
    assert k_near <= F.KNOCK_MAX + 1e-6


def test_renamed_to_capture_the_flag_keeping_its_app():
    """Owner 2026-12-11: the game is "Capture the Flag" at /capture-the-flag; it keeps the FLINTLOCK_FLAGS credentials,
    so the matchmaker App is renamed in place (ensure_game_app), not duplicated."""
    from arcade.catalog import GAMES
    spec = GAMES["capture-the-flag"]
    assert spec.name == "Capture the Flag" and spec.env_prefix == "FLINTLOCK_FLAGS"
    assert "flintlock-flags" not in GAMES


# ------------------------------------------------------------------------------------------------ fire latch
def _shots_by(g, who):
    """Count `who`'s shots (wraps Game._fire)."""
    n = {"k": 0}
    real = g._fire

    def counted(gg, gun):
        if gg is who:
            n["k"] += 1
        return real(gg, gun)
    g._fire = counted
    return n


def _ready(g, a, b, gun="musket"):
    put(a, 3, 3)
    put(b, 6, 3)
    a.gun, a.cd, a.lock = gun, 0.0, 0.0
    return {"ax": b.x, "ay": b.y}


def test_a_tap_released_before_the_tick_fires_exactly_once():
    """CTO 2026-12-14: 15 ms taps fired only 2 in 3, the release landing before the tick. fire:1 is latched until
    the next tick: press and release between two ticks fires once, never twice, and never again on later ticks."""
    g = game()
    a, b = two(g)
    aim = _ready(g, a, b)
    n = _shots_by(g, a)
    g.command("a", {**aim, "fire": 1})
    g.command("a", {**aim, "fire": 0})
    assert not a.fire
    run(g, 3.0)  # past the musket's reload: a latched tap would show as a second shot
    assert n["k"] == 1


def test_a_tap_during_reload_is_not_saved_for_later():
    g = game()
    a, b = two(g)
    aim = _ready(g, a, b)
    a.cd = 1.0
    n = _shots_by(g, a)
    g.command("a", {**aim, "fire": 1})
    g.command("a", {**aim, "fire": 0})
    run(g, 2.0)
    assert n["k"] == 0


def test_holding_fire_still_fires_on_the_normal_cadence():
    g = game()
    a, b = two(g)
    aim = _ready(g, a, b)
    b.shield = 1e9  # keep the target standing (a kill would change nothing here, but keep it simple)
    n = _shots_by(g, a)
    for _ in range(int(5.0 * g.TICK)):  # the client re-sends the held trigger every tick
        g.command("a", {**aim, "fire": 1})
        g.step(1.0 / g.TICK)
    reload = F.GUNS["musket"]["reload"]
    assert n["k"] == int(5.0 / reload) + 1  # one at once, then one per reload: no extra from the latch


def test_stop_and_stale_input_drop_the_latch():
    g = game()
    a, b = two(g)
    aim = _ready(g, a, b)
    n = _shots_by(g, a)
    g.command("a", {**aim, "fire": 1})
    g.command("a", {**aim, "fire": 0, "act": "stop"})
    run(g, 0.5)
    assert n["k"] == 0
    g.command("a", {**aim, "fire": 1})
    g.command("a", {**aim, "fire": 0})
    g.t += F.INPUT_STALE + 0.1  # inputs stopped coming: the human holds fire
    run(g, 0.5, connected=False)
    assert n["k"] == 0


def test_blast_kills_name_what_blew_and_the_board_says_who_is_alive_and_carries():
    """da285863 (plan D9): the log's kill line names the gadget ("with powder bomb"); the team board dims the dead and
    marks the flag carrier."""
    g = game()
    a, b = two(g)
    b.hp = 1
    g.explode(b.x, b.y, g.arena.ground(b.x, b.y) + 20, 200, 80, 40, a, a.team, "bomb")
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["gun"] == "bomb" and kill["by"] == a.name
    assert a.gun_kills["gadgets"] == 1, "gadget kills still count together on the end screen"
    a.carry = 1
    rows = {r["id"]: r for r in g.view(a.pid)["board"]}
    assert rows[b.pid]["a"] == 0 and rows[a.pid]["a"] == 1
    assert rows[a.pid]["f"] == 1 and rows[b.pid]["f"] == 0

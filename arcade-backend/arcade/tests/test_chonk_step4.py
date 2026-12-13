"""Chonk Sticks inventory step 4 (docs/arcade/chonk-sticks.md "Rocks out, fountain in, river surfaces, new fog"): the
fountain (hook reflection, a bounce, no walking in, grapples bite it), surfaces (walking never crosses a waterline; only
drags, throws, grapples and respawns change it), the owner fog (shared by view() and bots) and the bots' river habits."""
import math

import pytest

from arcade.games import chonk as ch
from arcade.tests.test_chonk_inventory import DT, fx, game, give, park, steps, use

FX, FY, FR = ch.FOUNTAIN


def emitted(g, k):
    return [f for f in g.fx if f["k"] == k]


def hook(g, c, ax, ay):
    c.cd = 0
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    return next(h for h in g.hooks if h["o"] == c.pid)


def until(g, cond, secs=6.0):
    for _ in range(round(secs / DT)):
        if cond():
            return True
        g.step(DT)
    return cond()


# ================================================================== the fountain
def test_reflect_mirrors_off_the_normal():
    assert ch.reflect(1.0, 0.0, -1.0, 0.0) == (-1.0, 0.0)  # head-on: straight back
    s = math.sqrt(0.5)
    vx, vy = ch.reflect(s, s, -1.0, 0.0)  # 45 deg: the normal part flips, the tangent part stays
    assert vx == pytest.approx(-s) and vy == pytest.approx(s)
    vx, vy = ch.reflect(math.cos(0.1), math.sin(0.1), 0.0, -1.0)  # glancing (about 6 deg): barely deflected
    assert vx == pytest.approx(math.cos(0.1)) and vy == pytest.approx(-math.sin(0.1))


@pytest.mark.parametrize("off", [-40, -20, 0, 20, 40])
def test_a_hook_reflects_off_the_circle_normal_and_counts_as_a_bounce(off):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = ch.RIVER_L - a.r, FY + off
    h = hook(g, a, ch.W, FY + off)
    v0 = (h["vx"], h["vy"])
    assert until(g, lambda: h["bounced"], 2)
    s = emitted(g, "spark")  # where it left the stone and which way (the hook flies on in the same tick)
    assert len(s) == 1 and {"x", "y", "dx", "dy"} <= set(s[0])
    nx, ny = s[0]["x"] - FX, s[0]["y"] - FY
    n = math.hypot(nx, ny)
    assert n == pytest.approx(FR + h["r"] + 0.5, abs=0.2)
    want = ch.reflect(*v0, nx / n, ny / n)
    assert s[0]["dx"] == pytest.approx(want[0], abs=0.08) and s[0]["dy"] == pytest.approx(want[1], abs=0.08)
    assert not h["back"] and h["nb"] >= 1
    if off == 0:
        assert want[0] < -0.99  # straight hit: straight back along the line
    else:
        assert (want[1] > 0) == (off > 0)


def test_bouncy_grows_the_range_off_the_fountain():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    give(g, a, "bouncy")
    a.x, a.y = ch.RIVER_L - a.r, FY
    h = hook(g, a, ch.W, FY)
    r0 = h["range"]
    assert until(g, lambda: h["nb"] >= 1, 2)
    assert h["range"] == pytest.approx(min(h["cap"], r0 * ch.ITEMS["bouncy"]["params"]["grow"])) and h["range"] > r0


def test_no_chonk_walks_into_the_fountain():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    for ang in range(0, 360, 30):
        t = math.radians(ang)
        a.x, a.y = FX + math.cos(t) * (FR + a.r + 40), FY + math.sin(t) * (FR + a.r + 40)
        if a.surface != ch.RIVER:
            continue
        g.command(a.pid, {"gx": FX, "gy": FY})
        steps(g, 1.5)
        assert math.hypot(a.x - FX, a.y - FY) >= FR + a.r - 1e-6, ang
        assert a.surface == ch.RIVER


def test_a_grapple_bites_the_fountain_and_ends_in_the_water():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    give(g, a, "grapple")
    a.x, a.y = ch.RIVER_L - a.r - 60, FY
    assert a.surface == 0
    assert use(g, a, "grapple", FX, FY)
    assert until(g, lambda: a.grapple is None, 3)
    bite = emitted(g, "bite")
    assert bite and set(bite[0]) >= {"x", "y", "r", "s", "o"} and bite[0]["o"] == a.pid and bite[0]["s"] > 0
    assert a.surface == ch.RIVER and math.hypot(a.x - FX, a.y - FY) >= FR + a.r - 1e-6
    assert not emitted(g, "grapple")  # that one is the Wall's


def test_a_grapple_to_a_bank_wall_takes_a_water_chonk_out():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    give(g, a, "wall", "grapple")
    a.x, a.y = ch.RIVER_L - 150, 400
    assert use(g, a, "wall", ch.RIVER_L - 150, 150)
    a.x, a.y = ch.RIVER_L + 120, 150
    assert a.surface == ch.RIVER
    assert use(g, a, "grapple", ch.RIVER_L - 150, 150)
    assert until(g, lambda: a.grapple is None, 3)
    assert a.surface == 0 and a.x < ch.RIVER_L - 100


# ================================================================== surfaces
@pytest.mark.parametrize("speed", [1, 30, 200])
def test_walking_never_crosses_a_waterline(speed):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    for start, s in (((ch.RIVER_L + 60, 150), ch.RIVER), ((ch.RIVER_R - 60, 600), ch.RIVER),
                     ((ch.RIVER_L - 60, 150), 0), ((ch.RIVER_R + 60, 600), 1)):
        for ang in range(0, 360, 15):
            a.x, a.y = start
            dx, dy = math.cos(math.radians(ang)) * speed, math.sin(math.radians(ang)) * speed
            for _ in range(20):
                g._walk(a, a.x + dx, a.y + dy)
                assert a.surface == s, (start, ang, speed)


def test_a_right_click_onto_the_other_surface_stops_at_the_edge():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 300, 300
    g.command(a.pid, {"gx": ch.W - 100, "gy": 300})
    steps(g, 4)
    assert a.surface == 0 and a.x == pytest.approx(ch.RIVER_L - a.r, abs=8)
    a.x, a.y = ch.RIVER_L + 100, 150
    g.command(a.pid, {"gx": 100, "gy": 150})
    steps(g, 3)
    assert a.surface == ch.RIVER and a.x == pytest.approx(ch.RIVER_L + a.r, abs=8)


def test_a_drag_by_a_river_hooker_leaves_the_victim_in_the_river():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = ch.RIVER_R - 80, 150  # a wades on the far side of the river
    b.x, b.y = ch.RIVER_R + 200, 150
    b.up["health"] = 99  # (survives the chomp)
    b.hp = b.max_hp
    hook(g, a, b.x, b.y + 15)  # off-centre: a drag, not a bullseye
    assert until(g, lambda: b.dragged_by is not None, 2)
    assert until(g, lambda: b.dragged_by is None, 4)
    assert b.surface == ch.RIVER


def test_a_dropped_drag_mid_river_stays_in_the_water():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = ch.RIVER_L - 60, 150
    b.x, b.y = ch.RIVER_R + 100, 150
    b.up["health"] = 99  # (survives the chomp)
    b.hp = b.max_hp
    h = hook(g, a, b.x, b.y + 15)  # off-centre: a drag, not a bullseye
    assert until(g, lambda: b.dragged_by is not None and ch.RIVER_L + 100 < b.x < ch.RIVER_R - 100, 3)
    x = b.x
    del g.chonks["a"]  # the hooker leaves mid-drag: the hook lets go
    g.step(DT)
    assert h not in g.hooks and b.dragged_by is None
    assert b.surface == ch.RIVER and abs(b.x - x) < 60


def test_a_throw_landing_in_the_river_puts_it_in_the_water():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = ch.RIVER_L + 200, 150
    a.thrown = {"t": 0.0, "T": 0.5, "fx": 100, "fy": 150, "tx": ch.RIVER_L + 200, "ty": 150, "onto": None, "by": "b"}
    g._throws(DT)
    assert a.thrown is None and a.surface == ch.RIVER


def test_respawn_resets_the_surface_to_the_home_bank():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, b.x = ch.MID - 150, ch.MID + 150
    assert a.surface == b.surface == ch.RIVER
    g._spawn(a), g._spawn(b)
    assert (a.surface, b.surface) == (0, 1)


@pytest.mark.parametrize("side", [-1, 1])
def test_a_radius_40_chonk_passes_either_side_and_bots_path_round(side):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.level = math.ceil((40 - ch.BASE_R) / ch.LEVEL_R)
    assert a.r >= 40
    a.x, a.y = FX + side * 30, 40
    gx, gy = FX + side * 30, ch.H - 40
    for _ in range(round(20 / DT)):
        wx, wy = ch.Game.bot_via(a, gx, gy)
        d = math.hypot(wx - a.x, wy - a.y)
        if d < 2:
            break
        k = min(1.0, a.speed * DT / d)
        g._walk(a, a.x + (wx - a.x) * k, a.y + (wy - a.y) * k)
        assert math.hypot(a.x - FX, a.y - FY) >= FR + a.r - 1e-6
    assert math.hypot(a.x - gx, a.y - gy) < 5 and (a.x - FX) * side >= 0


# ================================================================== fog
def fog_game():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    assert (a.team, b.team, c.team) == (0, 1, 0)
    a.x, a.y = 200, 300
    c.x, c.y = 200, 500
    g._fog_v += 1
    return g, a, b, c


def test_fog_hides_the_enemy_bank_with_no_source():
    g, a, b, c = fog_game()
    for x in (ch.RIVER_R + 1, ch.MID + 600, ch.W - 10):
        assert not g.sees(a, x, 300) and not g.sees(c, x, 300)
    assert g.sees(None, ch.W - 10, 300)  # watchers see all
    for x in (10, ch.RIVER_L, ch.MID, ch.RIVER_R):  # own bank and the river: always
        assert g.sees(a, x, 300)


def test_an_ally_on_the_enemy_bank_reveals_round_it_and_a_water_chonk_nothing():
    g, a, b, c = fog_game()
    c.x, c.y = ch.RIVER_R - 1, 300  # in the water at the waterline: reveals nothing
    g._fog_v += 1
    assert not g.sees(a, ch.RIVER_R + 40, 300)
    c.x = ch.RIVER_R + 50  # stepped (was dragged) onto the enemy bank
    g._fog_v += 1
    assert g.sees(a, c.x + ch.FOG_ALLY_R - 1, 300) and not g.sees(a, c.x + ch.FOG_ALLY_R + 30, 300)
    a.alive = False
    assert g.sees(a, c.x + 50, 300)  # team-shared: the dead still see it
    c.alive = False
    g._fog_v += 1
    assert not g.sees(a, c.x + 50, 300)


def test_a_hook_tip_and_a_grapple_tip_reveal():
    g, a, b, c = fog_game()
    g.hooks = [{"o": "a", "x": ch.MID + 500, "y": 200}]
    g._fog_v += 1
    assert g.sees(a, ch.MID + 500 + ch.FOG_TIP_R - 1, 200) and not g.sees(b, 100, 200)
    g.hooks = []
    c.grapple = {"x": ch.W - 100, "y": 600, "st": "fly"}
    g._fog_v += 1
    assert g.sees(a, ch.W - 100, 600 - ch.FOG_TIP_R + 1)


def test_a_flare_reveals():
    g, a, b, c = fog_game()
    give(g, a, "flare")
    a.x = ch.RIVER_L - 30
    assert not g.sees(a, ch.RIVER_R + 150, 300)
    assert use(g, a, "flare", ch.RIVER_R + 150, 300)
    steps(g, 1)
    assert g.sees(a, ch.RIVER_R + 150, 300) and g.sees(b, ch.RIVER_R + 150, 300)  # both teams see the flame


def test_view_and_bots_share_one_fog():
    """C37: view() filters through the same sees() the bots call."""
    g, a, b, c = fog_game()
    for x, want in ((ch.RIVER_R + 60, False), (ch.W - 60, False), (ch.MID, True)):
        b.x, b.y = x, 300
        g._fog_v += 1
        seen = "b" in {r["id"] for r in g.view("a")["chonks"]}
        assert seen == g.sees(a, b.x, b.y, b.r) == want, x
    c.x, c.y = ch.W - 160, 300  # a teammate over there lifts it for both
    g._fog_v += 1
    assert "b" in {r["id"] for r in g.view("a")["chonks"]} and g.sees(a, b.x, b.y, b.r)


# ================================================================== bots on the river
def test_a_bot_rescue_hooks_an_ally_stuck_in_the_water(monkeypatch):
    g = game(1)
    a = g.chonks["a"]
    pid = g.add_bot()
    bot = g.chonks[pid]
    if bot.team != a.team:
        pid = g.add_bot()
        bot = g.chonks[pid]
    assert bot.team == a.team == 0
    for c in g.chonks.values():
        if c.team == 1:
            park(c)
    bot.shield = 0
    bot.x, bot.y = ch.RIVER_L - 60, 300
    a.x, a.y = ch.RIVER_L + 200, 300
    monkeypatch.setattr(g.rng, "random", lambda: 0.0)
    assert g._bot_rescue(bot) and bot.want_hook and (bot.ax, bot.ay) == (a.x, a.y)
    a.x = ch.RIVER_L - 200  # back on land: nothing to rescue
    bot.want_hook = False
    assert not g._bot_rescue(bot)


def test_a_bot_with_nothing_seen_scouts_with_a_hook_into_the_fog(monkeypatch):
    """With nobody seen or remembered, a bot now and then throws toward the enemy bank: the tip lifts the fog."""
    g = game(1)
    pid = g.add_bot()
    bot = g.chonks[pid]
    a = g.chonks["a"]
    bot.shield, bot.cd = 0, 0
    bot.x, bot.y = (ch.RIVER_R + 60, 300) if bot.team == 1 else (ch.RIVER_L - 60, 300)
    a.x, a.y = (ch.RIVER_L - 300, 300) if bot.team == 1 else (ch.RIVER_R + 300, 300)  # deep in the bot's fog
    g._fog_v += 1
    assert not g.sees(bot, a.x, a.y, a.r)
    monkeypatch.setattr(g.rng, "random", lambda: 0.0)
    g._bot(bot, DT)
    toward = (bot.ax - bot.x) * (1 if bot.team == 0 else -1)
    assert bot.want_hook and toward > 0 and "a" not in bot.ai["mem"].seen
    bot.want_hook = False
    g.hooks.append({"o": pid, "x": 0, "y": 0})  # one hook out at a time
    g._bot(bot, DT)
    assert not bot.want_hook


def test_a_hurt_water_bot_grapples_out(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", True)
    g = game(1)
    pid = g.add_bot()
    bot = g.chonks[pid]
    give(g, bot, "grapple")
    wx = ch.RIVER_R + 150 if bot.team == 1 else ch.RIVER_L - 150
    g.effects.append({"k": "wall", "tm": bot.team, "o": pid, "x": wx, "y": 300, "rect": (wx - 12, 240, 24, 120),
                      "hits": 9, "t": 99})
    g._walls_changed()
    bot.x, bot.y = ch.MID + (200 if bot.team == 1 else -200), 300
    bot.hp = 0.4 * bot.max_hp
    bot.ai["it"] = 0
    g._bot_items(bot, DT, [], bot.ai.get("mem"))
    assert bot.grapple is not None


# ================================================================== the snack
def test_the_snack_never_enters_the_fountain():
    g = game()
    g.snack, g.snack_timer = None, 0.0
    for _ in range(round(120 / DT)):
        g._snack(DT)
        if g.snack:
            assert abs(g.snack["y"] - FY) >= FR + ch.SNACK_R - 1e-6


# ================================================================== owner Q4: a thrower shows when its hook leaves the fog
def q4_game():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = ch.RIVER_L - 200, 150  # deep in b's fog
    b.x, b.y = ch.RIVER_R + 60, 500
    g._fog_v += 1
    return g, a, b


def test_the_reveal_length_follows_the_larger_bank():
    """Q4 reveal review: 1.0 / 0.75 / 0.5 / 0.25 / 0 s by the larger bank's seat count."""
    assert ch.FOG_THROW_REVEAL_BY_N == {1: 1.0, 2: 0.75, 3: 0.5, 4: 0.25, 5: 0.0}
    for n, want in ch.FOG_THROW_REVEAL_BY_N.items():
        assert game(2 * n).throw_reveal_s() == want
    assert game(3).throw_reveal_s() == 0.75  # 2v1: the larger bank counts
    g = game(1)
    assert g.throw_reveal_s() == 1.0
    for _ in range(5):
        g.add_bot()
    assert g.throw_reveal_s() == 0.5  # bots fill seats too


def test_at_5v5_a_throw_shows_nobody():
    g = game(10)
    a, b = g.chonks["a"], g.chonks["b"]
    for c in g.chonks.values():
        if c not in (a, b):
            park(c)
    a.x, a.y = ch.RIVER_L - 200, 150
    b.x, b.y = ch.RIVER_R + 60, 500
    h = hook(g, a, ch.W, 150)
    assert until(g, lambda: h.get("lf"), 1)
    assert a.shown_until < 0 and not g.sees(b, a.x, a.y, a.r)


def test_a_thrower_shows_for_one_second_once_its_hook_leaves_the_fog():
    g, a, b = q4_game()
    assert g.throw_reveal_s() == 1.0  # 1v1
    assert not g.sees(b, a.x, a.y, a.r)
    h = hook(g, a, ch.W, 150)
    t_out = None
    for _ in range(round(1 / DT)):
        if h.get("lf"):
            t_out = g.t
            break
        assert not g.sees(b, a.x, a.y, a.r)  # still inside its own bank: nothing shows
        g.step(DT)
    assert t_out is not None and a.shown_until == pytest.approx(t_out + 1.0)
    shown = []
    while g.t < t_out + 1.5:
        shown.append((round(g.t - t_out, 3), g.sees(b, a.x, a.y, 0.0)))
        g.step(DT)
    assert all(s for t, s in shown if t < 1.0 - 1e-6) and not any(s for t, s in shown if t >= 1.0 + 1e-6)
    # the radius: FOG_ALLY_R round the thrower, to the enemy team only (a's team sees its own bank anyway)
    a.shown_until = g.t + 1.0
    g._fog_v += 1
    assert g.sees(b, a.x, a.y - ch.FOG_ALLY_R + 1) and not g.sees(b, a.x, a.y - ch.FOG_ALLY_R - 25)
    assert ch.FOG_ALLY_R == 160


def test_a_hook_thrown_back_into_its_own_bank_shows_nobody():
    g, a, b = q4_game()
    hook(g, a, a.x, 0)  # straight up: every hook bounces (owner 2026-12-13), this one only off the top and bottom
    steps(g, 1.5)
    assert a.shown_until < 0 and not g.sees(b, a.x, a.y, a.r)


def test_view_and_bots_agree_on_the_throw_reveal():
    g, a, b = q4_game()
    hook(g, a, ch.W, 150)
    assert until(g, lambda: a.shown_until > 0, 1)
    assert g.sees(b, a.x, a.y, a.r) and "a" in {r["id"] for r in g.view("b")["chonks"]}
    g.t = a.shown_until + 0.01
    g._fog_v += 1
    assert not g.sees(b, a.x, a.y, a.r) and "a" not in {r["id"] for r in g.view("b")["chonks"]}


def test_a_bot_sees_and_remembers_a_revealed_thrower():
    g = game(1)
    pid = g.add_bot()
    bot, a = g.chonks[pid], g.chonks["a"]
    bot.shield = 0
    bot.x, bot.y = (ch.RIVER_R + 60, 300) if bot.team == 1 else (ch.RIVER_L - 60, 300)
    a.x, a.y = (ch.RIVER_L - 150, 300) if bot.team == 1 else (ch.RIVER_R + 150, 300)
    g._fog_v += 1
    g._bot(bot, DT)
    assert "a" not in bot.ai["mem"].seen
    a.shown_until = g.t + g.throw_reveal_s()
    g._fog_v += 1
    g._bot(bot, DT)
    assert "a" in bot.ai["mem"].seen


# ================================================================== Q4 reveal review: a bot closes on a seen enemy out of reach
def approach_game():
    g = game(1)
    pid = g.add_bot()
    bot, a = g.chonks[pid], g.chonks["a"]
    bot.shield, bot.cd, bot.gold = 0, 1.0, 0  # (no throw this tick, no shopping trip)
    g.snack = None
    side = 1 if bot.team == 1 else -1
    bot.x, bot.y = ch.MID + side * (ch.RIVER_W / 2 + 80), 60  # its own bank, top of its strip
    a.x, a.y = ch.MID - side * (ch.RIVER_W / 2 + 340), ch.H - 60  # deep in the far bank's bottom: beyond its reach
    a.mx = a.my = 0.0
    return g, bot, a, side


def test_a_bot_walks_at_a_seen_enemy_out_of_reach_and_stops_at_its_waterline():
    g, bot, a, side = approach_game()
    a.shown_until = g.t + 10  # in sight
    g._fog_v += 1
    assert g.sees(bot, a.x, a.y, a.r) and ch.dist(bot.x, bot.y, a.x, a.y) > bot.hook_range
    g._bot(bot, DT)
    gx, gy = bot.ai["goal"]
    assert bot.ai["t"] == pytest.approx(0.6) and gy == pytest.approx(a.y)
    assert gx == pytest.approx(ch.RIVER_R + bot.r if side == 1 else ch.RIVER_L - bot.r)  # the waterline stops it
    assert bot.my > 0 and bot.mx * side < 0  # straight at it
    for _ in range(round(4 / DT)):
        bot.cd = 1.0
        g._fog_v += 1
        g._bot(bot, DT)
        g._walk(bot, bot.x + bot.mx * bot.speed * DT, bot.y + bot.my * bot.speed * DT)
    assert bot.surface == bot.team and ch.dist(bot.x, bot.y, a.x, a.y) <= bot.hook_range + 5


def test_a_bot_does_not_close_on_an_enemy_it_cannot_see():
    """Fair perception: the same spot, hidden in the fog, never pulls the bot."""
    g, bot, a, side = approach_game()
    g._fog_v += 1
    assert not g.sees(bot, a.x, a.y, a.r)
    g._bot(bot, DT)
    assert bot.ai["goal"] is None or bot.ai["goal"][1] != pytest.approx(a.y)


# ================================================================== owner 2026-12-13: kill limit 10 + 10 x team size
@pytest.mark.parametrize("n,want", [(1, 20), (2, 30), (3, 40), (4, 50), (5, 60)])
def test_the_default_kill_limit_is_ten_plus_ten_per_seat(n, want):
    g = ch.Game({}, ch_random(1))
    for i in range(2 * n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    assert g.limit == want and g.view("a")["limit"] == want
    assert ch.Game({"kill_limit": 0}, ch_random(1)).limit == 20  # 0 = the default (the lobby form's default)


def test_uneven_banks_and_bot_seats_count_the_larger_bank():
    g = ch.Game({}, ch_random(1))
    g.add_player("a", "A")
    assert g.limit == 20
    for _ in range(3):
        g.add_bot()  # 2 v 2
    assert g.limit == 30
    g.add_bot()  # 3 v 2
    assert g.limit == 40


@pytest.mark.parametrize("n", [1, 5])
def test_a_host_set_kill_limit_still_wins(n):
    g = ch.Game({"kill_limit": 7}, ch_random(1))
    for i in range(2 * n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    assert g.limit == 7
    g.begin()
    g.score[1] = 7
    g.step(DT)
    assert g.result


def test_the_lobby_form_defaults_to_the_formula():
    from arcade.catalog import GAMES
    f = next(f for f in GAMES["chonk-sticks"].schema if f["key"] == "kill_limit")
    assert f["default"] == 0 and f["min"] == 0 and f["max"] >= 60


def ch_random(seed):
    import random
    return random.Random(seed)


def test_a_revealed_thrower_row_says_so_for_the_client_fog():
    """The client cuts its fog hole round a thrower the server shows (row flag rv), only while it shows."""
    g, a, b = q4_game()
    row = lambda: next(r for r in g.view("b")["chonks"] if r["id"] == "a")
    a.shown_until = g.t + 1.0
    g._fog_v += 1
    assert row()["rv"] == 1
    g.t = a.shown_until
    g._fog_v += 1
    assert all(r["id"] != "a" for r in g.view("b")["chonks"])
    a.x = ch.RIVER_L + 100  # wading: in view, no flag
    g._fog_v += 1
    assert "rv" not in row()

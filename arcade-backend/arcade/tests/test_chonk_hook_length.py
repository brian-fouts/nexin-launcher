"""Chonk Sticks round 2 step 6 (docs/arcade/chonk-sticks.md "Hook length brief"): hook length is the 7th shop stat,
+HOOK_LENGTH_GAIN u of range per level, kill levels add none; bots buy it in the even spread; the tooltip text, the
"Out-ranged" death tip, and the tick budget with every hook at level 20 (tech C26)."""
import random
import time

import pytest

from arcade.games import chonk as ch

TOP = ch.HOOK_RANGE + ch.HOOK_LENGTH_GAIN * ch.SHOP_MAX_LEVEL  # level-20 range (3918)

DT = 1 / 30


def game(n=2):
    g = ch.Game({}, random.Random(3))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    return g


def HOOK_RANGE_AT(lv):
    return ch.HOOK_RANGE + ch.HOOK_LENGTH_GAIN * lv


def left_right(g):
    a, b = g.chonks["a"], g.chonks["b"]
    return (a, b) if a.team == 0 else (b, a)


def at_shop(c):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    c.x = sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2
    c.y = sy + sh / 2


def test_seventh_stat_whitelisted_capped_at_20():
    assert ch.HOOK_LENGTH_GAIN == 155 and len(ch.SHOP_STATS) == 7 and ch.SHOP_STATS[-1] == "hook_length"
    assert ch.STAT_LABELS["hook_length"] == "Hook length"
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    a.gold = 10_000
    g.command(a.pid, {"act": "buy", "slot": "hook_length"})
    assert a.up["hook_length"] == 1 and a.hook_range == ch.HOOK_RANGE + ch.HOOK_LENGTH_GAIN
    for _ in range(30):
        g.buy(a.pid, "hook_length")
    assert a.up["hook_length"] == ch.SHOP_MAX_LEVEL == 20 and a.hook_range == TOP == 3918


def test_level_5_touches_the_far_wall_level_10_bounces_back_into_the_river():
    # owner 2026-12-12: "by level 5 i should be able to touch the far side from my far side. by level 10 i should be
    # able to bounce my hook off of their back wall and into the river". Worst case: the smallest chonk (its hook leaves
    # from its body edge, so the furthest back) with the base hook radius, standing against its own back wall.
    r, hr = ch.BASE_R, ch.HOOK_R
    start = 2 * r  # left team: centre r off the wall, the hook leaves r further on
    to_far_wall = (ch.W - hr) - start  # the hook's edge touches the right edge
    assert HOOK_RANGE_AT(4) < to_far_wall <= HOOK_RANGE_AT(5)  # level 5 is the first that does it
    back = HOOK_RANGE_AT(10) - to_far_wall  # flown back from their back wall after the bounce
    x = ch.W - hr - back
    assert ch.RIVER_L < x < ch.RIVER_R  # lands in the river


def test_level_10_hook_bounces_off_their_back_wall_and_ends_in_the_river():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.W - 60, 60  # out of the hook's line (the middle lane between the rocks)
    a.up["hook_length"] = 10
    a.x, a.y = a.r + 1, ch.H / 2
    g.command(a.pid, {"ax": ch.W, "ay": ch.H / 2, "act": "hook"})
    least, h = ch.W, None
    for _ in range(600):
        g.snack = None  # nothing to catch on the way
        g.step(DT)
        h = h or next((k for k in g.hooks if k["o"] == a.pid), None)
        if h is None or h["back"] or h not in g.hooks:
            break
        if h["bounced"]:
            least = min(least, h["x"])
    assert h is not None and h["bounced"] and ch.RIVER_L < least < ch.RIVER_R, least


def test_range_has_no_kill_level_term():
    g = game()
    a, _ = left_right(g)
    a.up["hook_length"] = 4
    for lv in range(ch.MAX_CHONK + 1):
        a.level = lv
        assert a.hook_range == ch.HOOK_RANGE + 4 * ch.HOOK_LENGTH_GAIN


def test_thrown_hook_flies_the_bought_range():
    g = game()
    a, _ = left_right(g)
    a.up["hook_length"] = 20
    a.x, a.y = 120, 300
    g.command(a.pid, {"ax": 1500, "ay": 300, "act": "hook"})
    g.step(DT)
    assert g.hooks[0]["range"] == TOP


def test_tooltip_text_818_to_973():
    st = ch.Game({}, random.Random(1)).static()["stats"]["hook_length"]
    assert st["label"] == "Hook length"
    assert st["levels"][0] == "818" and st["levels"][1] == "973" and st["levels"][20] == "3918"


def test_bots_buy_the_seven_stat_even_spread():
    g = ch.Game({}, random.Random(4))
    g.add_bot()
    g.begin()
    c = next(iter(g.chonks.values()))
    c.alive = False  # dead: can shop anywhere
    c.gold = 7 * ch.SHOP_PRICE
    g._bot_buy(c)
    assert all(c.up[s] == 1 for s in ch.SHOP_STATS)
    c.gold = 3 * ch.SHOP_PRICE
    g._bot_buy(c)
    lv = sorted(c.up.values())
    assert lv[-1] - lv[0] <= 1 and c.bought == 10


def outranged(g, a, b, gap, dist):
    a.up = {s: 0 for s in ch.SHOP_STATS}
    b.up = {s: 0 for s in ch.SHOP_STATS}
    a.up["hook_length"] = gap
    b.life_hits, b.last_hook, b.last_out = 1, "far", dist
    return g.death_tip(a, b, "far")


def test_death_tip_out_ranged():
    g = game()
    a, b = left_right(g)
    tip = "Out-ranged: Hook length reaches them, Run speed closes the gap"
    assert outranged(g, a, b, 1, ch.HOOK_RANGE + 20) == f"A: Hook length 1. {tip}"
    assert outranged(g, a, b, 20, ch.HOOK_RANGE + 100).endswith(tip)
    assert not outranged(g, a, b, 0, ch.HOOK_RANGE + 20).endswith(tip)  # not above me
    assert not outranged(g, a, b, 20, ch.HOOK_RANGE - 1).endswith(tip)  # from inside my own range
    b.up["hook_length"] = 3  # 8 above me, but my range covers a hit from just inside it
    a.up["hook_length"] = 11
    b.last_out = HOOK_RANGE_AT(3) - 1
    assert not g.death_tip(a, b, "far").endswith(tip)
    b.last_out = HOOK_RANGE_AT(3) + 1
    assert g.death_tip(a, b, "far").endswith(tip)


def test_hit_records_how_far_the_hook_flew():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.RIVER_R + 60, 620  # as test_flying_out_still_hits_and_drags: 20 off the line, no bullseye
    a.x, a.y = ch.RIVER_L - 30, 600
    g.command(a.pid, {"ax": b.x, "ay": 600, "act": "hook"})
    for _ in range(40):
        g.step(DT)
    assert b.life_hits == 1 and 500 < b.last_out < ch.HOOK_RANGE


def test_tick_budget_every_hook_at_length_20():
    """C26: tech S1 re-run with 10 chonks at hook length 20 and 10 hooks in flight (<= 2 ms, asserted with 2x slack)."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for c in g.chonks.values():
        c.up["hook_length"] = ch.SHOP_MAX_LEVEL
    for _ in range(90):
        g.step(DT)
    worst_avg, most = 0.0, 0
    for _ in range(3):
        t0 = time.perf_counter()
        for _ in range(60):
            for c in g.chonks.values():
                c.cd = 0
                c.want_hook = True
            g.step(DT)
            most = max(most, len(g.hooks))
        worst_avg = max(worst_avg, (time.perf_counter() - t0) / 60)
    assert all(h["range"] == TOP for h in g.hooks)
    assert most >= 8  # full-map hooks kill and drag some throwers (they can't throw then)
    assert worst_avg <= 0.004, f"{worst_avg * 1000:.2f} ms per tick"


@pytest.mark.parametrize("team", (0, 1))
@pytest.mark.parametrize("r", ch.SPAWN_RADII)
def test_spawn_points_stay_out_of_the_old_reach(team, r):
    """Done means 4 + C26 review, on the live tables: no body of any chonk size on a spawn slot or fallback point lies
    within MAX_REACH_DEPTH of its river edge. Since owner 2026-12-12 a level-5 hook crosses the whole map, so this only
    keeps the spawns where they were (the old level-20 reach); the spawn shield guards them."""
    assert ch.spawn_slots(team, r)
    edge = ch.RIVER_L if team == 0 else ch.RIVER_R  # the spawn's own river edge
    for x, y in ch.spawn_slots(team, r) + ch.spawn_fallback(team, r):
        assert abs(x - edge) - r > ch.MAX_REACH_DEPTH  # 406

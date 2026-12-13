"""Chonk Sticks hook length (docs/arcade/chonk-sticks.md "Hook length curve brief", step 2 of feedback 0d802254, and
CTO HL1-HL7 in docs/tech/feedback-2026-12-13.md): the 21-entry range table, its geometry points, the ~8 s round trip
fully levelled, Bouncy's cap, the bounce limit and the trapped-hook guard, the chain's bounce points in the snapshot,
the "Out-ranged" tip, bots' guess throws, the tooltip text, and the tick budget with every hook at level 20."""
import json
import math
import random
import time

import pytest

from arcade.games import chonk as ch

DT = 1 / 30
TOP = ch.HOOK_LENGTH[ch.SHOP_MAX_LEVEL]
# the brief's table: range per level, and the round trip at speed 0 / 20 on the reference throw
BRIEF = [980, 1150, 1340, 1560, 1810, 2100, 2440, 2840, 3310, 3860, 4520,
         5300, 6220, 7310, 8600, 10120, 11910, 14040, 16550, 19510, 23020]
TRIP_0 = [1.6, 1.9, 2.2, 2.2, 2.2, 2.2, 2.2, 2.4, 2.8, 3.7, 4.7, 4.8, 5.2, 6.7, 7.4, 8.6, 10.0, 12.4, 13.9, 16.1, 19.2]
TRIP_20 = [0.66, 0.78, 0.90, 0.90, 0.90, 0.90, 0.90, 1.01, 1.16, 1.53, 1.98, 1.98, 2.16, 2.78, 3.07, 3.60, 4.15,
           5.17, 5.79, 6.71, 8.00]
BOUNCY = ch.ITEMS["bouncy"]["params"]


def game(n=2, seed=3):
    g = ch.Game({"kill_limit": 999}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    g.snack = None
    return g


def left_right(g):
    a, b = g.chonks["a"], g.chonks["b"]
    return (a, b) if a.team == 0 else (b, a)


def park(c):
    c.x, c.y = (30, 40) if c.team == 0 else (ch.W - 30, 40)


def at_shop(c):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    c.x = sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2
    c.y = sy + sh / 2


def give_bouncy(g, c):
    x, y = c.x, c.y
    at_shop(c)
    c.gold += ch.ITEMS["bouncy"]["price"]
    assert g.buy_item(c.pid, "bouncy")
    c.x, c.y = x, y


def throw(g, c, ax, ay):
    c.cd = 0
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    return next(h for h in g.hooks if h["o"] == c.pid)


def fly(g, h, seconds, each=None):
    """Steps until the hook is home (gone): the seconds that took after the throw's tick (None if still out)."""
    for i in range(int(seconds / DT)):
        g.snack = None
        if h not in g.hooks:
            return i * DT
        g.step(DT)
        if each:
            each(h)
    return None


# ---- Done means 1-2: the table ----
def test_the_table_is_the_brief():
    assert ch.HOOK_LENGTH == BRIEF and len(ch.HOOK_LENGTH) == ch.SHOP_MAX_LEVEL + 1 and ch.HOOK_RANGE == 980
    assert [ch.hook_range_at(lv) for lv in range(21)] == BRIEF and ch.hook_range_at(99) == TOP


def test_every_level_adds_more_than_the_last_and_at_least_170():
    gains = [b - a for a, b in zip(ch.HOOK_LENGTH, ch.HOOK_LENGTH[1:])]
    assert all(gn >= 170 and gn > 0.1 * ch.W for gn in gains), gains
    assert all(b > a for a, b in zip(gains, gains[1:])), gains


def test_buying_sets_the_range_with_no_kill_level_term():
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    a.gold = 10_000
    g.command(a.pid, {"act": "buy", "slot": "hook_length"})
    assert a.up["hook_length"] == 1 and a.hook_range == BRIEF[1]
    for _ in range(30):
        g.buy(a.pid, "hook_length")
    assert a.up["hook_length"] == 20 and a.hook_range == TOP
    for lv in range(ch.MAX_CHONK + 1):
        a.level = lv
        assert a.hook_range == TOP


# ---- Done means 3: geometry points (ray trace + one live throw each) ----
def test_level_1_reaches_the_back_line_from_the_river_edge_half_a_screen_up():
    need = math.hypot(ch.W - ch.HOOK_R - ch.RIVER_L, ch.H / 2)  # river edge -> enemy back line, 306 up
    assert ch.hook_range_at(0) < need <= ch.hook_range_at(1)
    for lv, reaches in ((0, False), (1, True)):
        g = game()
        a, b = left_right(g)
        park(b)
        b.y = ch.H - 40
        a.up["hook_length"] = lv
        a.x, a.y = ch.RIVER_L - a.r, ch.H / 2
        h = throw(g, a, ch.W - ch.HOOK_R, 0)
        fly(g, h, 3)
        assert any(x >= ch.W - 1 for x, _ in h["pts"]) == reaches, (lv, h["pts"])  # a bounce off their back wall


def test_level_5_bounces_off_their_back_wall_from_your_bank_middle():
    a_ = math.radians(50)
    need = (ch.W - ch.HOOK_R - (ch.REF_X + ch.BASE_R)) / math.cos(a_)  # path to the back line (top/bottom unfold)
    assert ch.hook_range_at(4) < need <= ch.hook_range_at(5)
    own = (ch.W - ch.HOOK_R - 2 * ch.BASE_R) / math.cos(math.radians(40))  # from your own back wall at 40 degrees
    assert own <= ch.hook_range_at(5)
    for lv, reaches in ((4, False), (5, True)):
        g = game()
        a, b = left_right(g)
        park(b)
        b.y = ch.H - 40
        a.up["hook_length"] = lv
        a.x, a.y = ch.REF_X, 120
        h = throw(g, a, a.x + math.cos(a_) * 100, a.y + math.sin(a_) * 100)
        fly(g, h, 4)
        assert any(x >= ch.W - 1 for x, _ in h["pts"]) == reaches, (lv, h["pts"])


# ---- Done means 4 / HL7: the round trip ----
def test_round_trip_column_matches_the_brief():
    for lv in range(21):
        assert ch.round_trip(BRIEF[lv], ch.hook_speed_at(0)) == pytest.approx(TRIP_0[lv], abs=0.1), lv
        assert ch.round_trip(BRIEF[lv], ch.hook_speed_at(20)) == pytest.approx(TRIP_20[lv], abs=0.1), lv
    assert 7.5 <= ch.round_trip(TOP, ch.hook_speed_at(20)) <= 8.5
    assert ch.trips()[20][20] == pytest.approx(8.0, abs=0.05) and ch.trips()[0][0] == pytest.approx(1.6, abs=0.05)


def test_live_empty_throw_fully_levelled_is_home_in_8_s():
    """The reference throw, live: length 20 + speed 20, straight right, empty (a lane clear of the fountain)."""
    g = game()
    a, b = left_right(g)
    park(b)
    b.y = ch.H - 40
    a.up["hook_length"] = a.up["hook_speed"] = 20
    a.x, a.y = ch.REF_X, 150
    h = throw(g, a, ch.W, 150)
    took = fly(g, h, 12)
    assert took is not None, "still out after 12 s"
    took += DT  # the throw's own tick
    print(f"L20/S20 live round trip {took:.2f} s, {h['nb']} bounces (formula {ch.round_trip(TOP, a.hook_speed):.2f})")
    assert 7.5 <= took <= 8.5 and h["nb"] >= 13 and not h.get("cargo")


# ---- Done means 5 / HL1: Bouncy, the limit, the trapped guard ----
def test_bouncy_cap_scales_with_the_range_and_adds_reach_at_l20():
    for lv in range(21):
        r = ch.hook_range_at(lv)
        assert ch.bouncy_cap(BOUNCY, r) == max(2800, 1.5 * r) > r
    outs = {}
    for bouncy in (False, True):
        g = game()
        a, b = left_right(g)
        park(b)
        b.y = ch.H - 40
        a.up["hook_length"] = a.up["hook_speed"] = 20
        if bouncy:
            give_bouncy(g, a)
        a.x, a.y = ch.REF_X, 150
        h = throw(g, a, ch.W, 150)
        most = [0.0]
        fly(g, h, 20, lambda h: most.__setitem__(0, max(most[0], h["out"])))
        outs[bouncy] = most[0]
    assert outs[True] >= ch.bouncy_cap(BOUNCY, TOP) - 120 and outs[True] > outs[False] + 10000, outs


@pytest.mark.parametrize("deg", (80, 89))
def test_l20_bouncy_near_vertical_flies_its_full_range_under_the_limit(deg):
    g = game()
    a, b = left_right(g)
    b.alive, b.respawn = False, 99.0  # nobody to catch: the hook flies its whole path
    a.up["hook_length"] = a.up["hook_speed"] = 20
    give_bouncy(g, a)
    a.x, a.y = 400, ch.H / 2 - 100
    h = throw(g, a, a.x + math.cos(math.radians(deg)) * 100, a.y - math.sin(math.radians(deg)) * 100)
    st = {"out": 0.0, "nb": 0}

    def each(h):
        if not h["back"]:
            st["out"], st["nb"] = h["out"], h["nb"]
    took = fly(g, h, 30, each)
    assert ch.BOUNCE_LIMIT == 64 and ch.BOUNCE_STEPS == 4
    assert took is not None, "came home"
    assert h["range"] == pytest.approx(ch.bouncy_cap(BOUNCY, TOP)) and st["out"] >= h["range"] - 100, st
    assert st["nb"] < ch.BOUNCE_LIMIT, st
    print(f"{deg} deg: {st['nb']} bounces, out {st['out']:.0f} of {h['range']:.0f}, home in {took:.1f} s")


def test_a_hook_trapped_between_two_walls_is_home_within_a_second():
    g = game()
    a, b = left_right(g)
    park(b)
    a.x, a.y = 700, 300
    for x in (1000, 1051):  # a 1 u slot between two of its own Walls (own Walls don't wear down)
        g._add_fx({"k": "wall", "tm": a.team, "o": a.pid, "x": x + 25, "y": 300, "rect": (x, 250, 50, 100),
                   "hits": 10, "t": 60.0})
    h = throw(g, a, 900, 300)
    h["x"], h["y"], h["vx"], h["vy"] = 1050.5, 300.0, 1.0, 0.0
    took = fly(g, h, 1.0)
    assert took is not None and took <= 1.0
    assert h["nb"] < 10


# ---- HL4: the chain follows the bounces ----
def test_the_view_carries_the_last_32_bounce_points_of_an_outgoing_hook():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.W - 30, 40
    a.up["hook_length"] = a.up["hook_speed"] = 20
    give_bouncy(g, a)
    a.x, a.y = 400, ch.H / 2
    h = throw(g, a, 405, 0)  # near vertical: a bounce every ~612 u
    rows = []
    for _ in range(900):
        if h["back"]:
            break
        g.step(DT)
        row = next((k for k in g.view(a.pid)["hooks"] if k["o"] == a.pid), None)
        if row and not h["back"]:
            rows.append(row)
    pts = rows[-1]["b"]
    assert h["nb"] > ch.CHAIN_POINTS and len(pts) == 2 * ch.CHAIN_POINTS
    assert all(v == round(v, 1) for v in pts)
    fx, fy, fr = ch.FOUNTAIN
    assert all(y < 1 or y > ch.H - 1 or math.hypot(x - fx, y - fy) <= fr + h["r"] + 1 or x < 1 or x > ch.W - 1
               for x, y in zip(pts[::2], pts[1::2])), pts  # each point on the top or bottom edge, or the fountain
    assert "b" not in rows[0] or len(rows[0]["b"]) <= 2
    assert len(json.dumps(rows[-1], separators=(",", ":"))) <= 32 * 2 * 7 + 60
    g.step(DT)
    row = next((k for k in g.view(a.pid)["hooks"] if k["o"] == a.pid), None)
    assert row is None or "b" not in row  # a returning hook flies straight home: no points


# ---- Done means 6: the death tip and bots ----
def test_out_ranged_only_when_the_killer_stood_beyond_my_range():
    g = game()
    a, b = left_right(g)
    tip = "Out-ranged: Hook length reaches them, Run speed closes the gap"
    a.up["hook_length"] = 20
    b.life_hits, b.last_hook = 1, "far"
    for lv in (0, 3):
        b.up["hook_length"] = lv
        b.last_d = ch.hook_range_at(lv) + 1
        assert g.death_tip(a, b, "far").endswith(tip)
        b.last_d = ch.hook_range_at(lv) - 1
        assert not g.death_tip(a, b, "far").endswith(tip)
    a.up["hook_length"] = 0  # no level rule: an equal hook out-ranges you too when its thrower stood beyond your reach
    b.up["hook_length"] = 0
    b.last_d = ch.HOOK_RANGE + 50
    assert g.death_tip(a, b, "far").endswith(tip)
    assert not hasattr(ch, "OUTRANGED_BY")


def test_a_hit_records_the_throwers_distance():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.RIVER_R + 60, 120  # clear of the fountain, 20 off the line (no bullseye)
    a.x, a.y = ch.RIVER_L - 30, 100
    g.command(a.pid, {"ax": b.x, "ay": 100, "act": "hook"})
    want = math.hypot(b.x - a.x, b.y - a.y)
    for _ in range(40):
        g.step(DT)
    assert b.life_hits == 1 and b.last_d == pytest.approx(want, abs=1)


@pytest.mark.parametrize("length,speed", [(0, 0), (8, 0), (9, 0), (13, 20), (14, 20), (20, 0), (20, 20)])
def test_bots_guess_only_while_the_round_trip_is_short(length, speed):
    g = game()
    a, _ = left_right(g)
    a.up["hook_length"], a.up["hook_speed"] = length, speed
    want = ch.trips()[length][speed] <= ch.BOT_GUESS_TRIP
    assert g.bot_may_guess(a) == want
    assert want == ((length, speed) in ((0, 0), (8, 0), (13, 20)))


@pytest.mark.parametrize("length,throws", [(0, True), (20, False)])
def test_a_lone_bot_scouts_the_fog_only_with_a_short_round_trip(monkeypatch, length, throws):
    monkeypatch.setattr(ch, "BOT_SCOUT_HOOK", 1.0)
    g = ch.Game({"kill_limit": 999}, random.Random(5))
    g.add_bot()
    g.begin()
    c = next(iter(g.chonks.values()))
    c.up["hook_length"] = length
    seen = False
    for _ in range(150):
        g.step(DT)
        seen = seen or any(h["o"] == c.pid for h in g.hooks)
    assert seen == throws


def test_a_shielded_chonk_is_not_caught_by_an_l20_hook():
    g = game()
    a, b = left_right(g)
    a.up["hook_length"] = a.up["hook_speed"] = 20
    a.x, a.y = ch.REF_X, 150
    b.x, b.y = ch.W - 200, 150
    b.shield = ch.SHIELD
    h = throw(g, a, ch.W, 150)
    fly(g, h, 12)
    assert b.dragged_by is None and b.hp == b.max_hp and b.alive


# ---- Done means 8: the tooltip ----
def test_tooltip_shows_range_and_map_widths_and_static_has_the_round_trips():
    st = ch.Game({}, random.Random(1)).static()
    lv = st["stats"]["hook_length"]["levels"]
    assert lv[0] == "980 (0.6 map widths)" and lv[5] == "2100 (1.3 map widths)" and lv[20] == "23020 (14 map widths)"
    hk = st["hook"]
    assert hk["len"] == BRIEF and hk["sp"] == ch.HOOK_SPEED and hk["spg"] == ch.HOOK_SPEED_GAIN and hk["w"] == ch.W
    assert hk["ref"] == [ch.REF_X, ch.BASE_R, ch.HOOK_R]
    assert ch.trips()[20][20] == 8.0 and ch.trips()[20][0] == 19.2  # chonkShopLogic.test.ts checks the same cells
    assert len(json.dumps(st)) <= 8000


# ---- HL2: the tick budget at level 20 + speed 20 + Bouncy, steep angles ----
def test_tick_budget_10_l20_bouncy_hooks_at_steep_angles():
    """HL2: 10 chonks at length 20 / speed 20 / Bouncy, every hook kept out at steep angles (most bounces), 600 ticks:
    mean <= 2 ms target, <= 4 ms asserted on process_time; <= 1 hook per chonk; snapshot p95 <= 30 KB (HL4)."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for i in range(10):
        g.add_player("p%d" % i, "P%d" % i)
    g.begin()
    g.snack = None
    cs = list(g.chonks.values())
    for i, c in enumerate(cs):
        c.up["hook_length"] = c.up["hook_speed"] = 20
        give_bouncy(g, c)
        c.x = 120 + 30 * i if c.team == 0 else ch.W - 120 - 30 * i
        c.y = 100 + 40 * i
    took, sizes, most = 0.0, [], 0
    for t in range(600):
        for i, c in enumerate(cs):
            c.shield = 10.0  # nobody is caught: every hook stays out, bouncing (the worst case)
            if c.alive and not any(h["o"] == c.pid for h in g.hooks):
                c.cd = 0
                ang = math.radians(80 + i)
                g.command(c.pid, {"ax": c.x + math.cos(ang) * 50 * (1 if c.team == 0 else -1),
                                  "ay": c.y - math.sin(ang) * 50, "act": "hook"})
        t0 = time.process_time()
        g.step(DT)
        took += time.process_time() - t0
        per = {}
        for h in g.hooks:
            per[h["o"]] = per.get(h["o"], 0) + 1
        assert all(n <= 1 for n in per.values())
        most = max(most, len(g.hooks))
        if t % 10 == 0:
            sizes += [len(json.dumps(g.view(c.pid), separators=(",", ":"))) for c in cs]
    sizes.sort()
    p95 = sizes[int(0.95 * len(sizes))]
    mean = took / 600
    print(f"HL2: mean {mean * 1000:.2f} ms/tick CPU, most hooks {most}; snapshot p95 {p95} B")
    assert most >= 8 and mean <= 0.004
    assert p95 <= 30_000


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

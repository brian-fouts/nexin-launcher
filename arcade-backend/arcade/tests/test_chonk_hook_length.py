"""Chonk Sticks hook length and speed (docs/arcade/chonk-sticks.md "Speed and length brief (step 3b)", feedback
a3cf3d67 + 2da98ab9, which replaces the step 2 curve; CTO HL1-HL7): the speed curve and the 21-entry range table, their
geometry points, the chain-model round trip (2 x range / speed), Bouncy's cap, the bounce limit and the trapped-hook
guard, the drag speed and the bots' per-drag headshot chance, the chain's bounce points in the snapshot, the "Out-ranged"
tip, bots' guess throws, the tooltip text, and the tick budget with every hook at level 20. The retraced return itself
(the tip comes home along its path) is step 3d: the round trip is tested by formula here, the live throw by its
outgoing leg (range / speed)."""
import json
import math
import random
import time

import pytest

from arcade.games import chonk as ch

DT = 1 / 30
TOP = ch.HOOK_LENGTH[ch.SHOP_MAX_LEVEL]
# the brief's tables: range and speed per level; round trip at speed 0, speed 10, the same speed level, speed 20
# (feedback 69ff784b: length x 0.9 at every level, top speed x 0.9)
BRIEF = [882, 1035, 1206, 1386, 1584, 1809, 2043, 2304, 2592, 2907, 3249,
         3627, 4041, 4491, 4986, 5517, 6111, 6759, 7461, 8235, 9081]
SPEED = [600, 641, 685, 732, 783, 837, 894, 956, 1021, 1092, 1167,
         1247, 1333, 1424, 1522, 1627, 1739, 1858, 1986, 2123, 2269]
TRIP_0 = [2.9, 3.5, 4.0, 4.6, 5.3, 6.0, 6.8, 7.7, 8.6, 9.7, 10.8,
          12.1, 13.5, 15.0, 16.6, 18.4, 20.4, 22.5, 24.9, 27.4, 30.3]
TRIP_10 = [1.5, 1.8, 2.1, 2.4, 2.7, 3.1, 3.5, 3.9, 4.4, 5.0, 5.6,
           6.2, 6.9, 7.7, 8.5, 9.5, 10.5, 11.6, 12.8, 14.1, 15.6]
TRIP_SAME = [2.9, 3.2, 3.5, 3.8, 4.0, 4.3, 4.6, 4.8, 5.1, 5.3, 5.6,
             5.8, 6.1, 6.3, 6.6, 6.8, 7.0, 7.3, 7.5, 7.8, 8.0]
TRIP_20 = [0.78, 0.91, 1.06, 1.22, 1.4, 1.59, 1.8, 2.03, 2.29, 2.56, 2.86,
           3.2, 3.56, 3.96, 4.4, 4.86, 5.39, 5.96, 6.58, 7.26, 8.01]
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
    assert ch.HOOK_LENGTH == BRIEF and len(ch.HOOK_LENGTH) == ch.SHOP_MAX_LEVEL + 1 and ch.HOOK_RANGE == 882
    assert [ch.hook_range_at(lv) for lv in range(21)] == BRIEF and ch.hook_range_at(99) == TOP


def test_every_level_adds_more_than_the_last_and_at_least_153():
    gains = [b - a for a, b in zip(ch.HOOK_LENGTH, ch.HOOK_LENGTH[1:])]
    assert all(gn >= 153 for gn in gains), gains
    assert all(b > a for a, b in zip(gains, gains[1:])), gains


def test_speed_is_600_x_1_06876_to_the_level_and_every_gain_grows():
    sp = [ch.hook_speed_at(lv) for lv in range(21)]
    assert all(abs(v - w) <= 1.5 for v, w in zip(sp, SPEED)), sp
    assert sp == pytest.approx(ch.HOOK_SPEEDS) and ch.HOOK_SPEED == 600 and ch.hook_speed_at(99) == sp[20]
    gains = [b - a for a, b in zip(sp, sp[1:])]
    assert all(b > a for a, b in zip(gains, gains[1:])), gains
    assert not hasattr(ch, "HOOK_SPEED_GAIN")
    g = game()
    a, _ = left_right(g)
    for lv in (0, 10, 20):
        a.up["hook_speed"] = lv
        assert a.hook_speed == pytest.approx(SPEED[lv], abs=1)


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
def test_level_2_reaches_the_back_line_from_the_river_edge_half_a_screen_up():
    need = math.hypot(ch.W - ch.HOOK_R - ch.RIVER_L, ch.H / 2)  # river edge -> enemy back line, 306 up
    assert ch.hook_range_at(1) < need <= ch.hook_range_at(2)  # (L1 until feedback 69ff784b: length x 0.9)
    for lv, reaches in ((1, False), (2, True)):
        g = game()
        a, b = left_right(g)
        park(b)
        b.y = ch.H - 40
        a.up["hook_length"] = lv
        a.x, a.y = ch.RIVER_L - a.r, ch.H / 2
        h = throw(g, a, ch.W - ch.HOOK_R, 0)
        fly(g, h, 3)
        assert any(x >= ch.W - 1 for x, _ in h["path"][1:]) == reaches, (lv, h["path"])  # a bounce off their back wall


def test_level_6_bounces_off_their_back_wall_from_your_bank_middle():
    a_ = math.radians(48)  # brief: "up to ~49 degrees"
    need = (ch.W - ch.HOOK_R - (ch.REF_X + ch.BASE_R)) / math.cos(a_)  # path to the back line (top/bottom unfold)
    assert ch.hook_range_at(5) < need <= ch.hook_range_at(6)  # (L5 until feedback 69ff784b)
    own = (ch.W - ch.HOOK_R - 2 * ch.BASE_R) / math.cos(math.radians(38))  # from your own back wall at 38 degrees
    assert own <= ch.hook_range_at(6)
    for lv, reaches in ((5, False), (6, True)):
        g = game()
        a, b = left_right(g)
        park(b)
        b.y = ch.H - 40
        a.up["hook_length"] = lv
        a.x, a.y = ch.REF_X, 120
        h = throw(g, a, a.x + math.cos(a_) * 100, a.y + math.sin(a_) * 100)
        fly(g, h, 4)
        assert any(x >= ch.W - 1 for x, _ in h["path"][1:]) == reaches, (lv, h["path"])


# ---- Done means 2-3: the round trip (chain model) ----
def test_round_trip_columns_match_the_brief():
    for lv in range(21):
        for col, sp_lv in ((TRIP_0, 0), (TRIP_10, 10), (TRIP_SAME, lv), (TRIP_20, 20)):
            assert ch.round_trip(BRIEF[lv], ch.hook_speed_at(sp_lv)) == pytest.approx(col[lv], abs=0.1), (lv, sp_lv)
    assert 7.5 <= ch.round_trip(BRIEF[20], ch.hook_speed_at(20)) <= 8.5
    assert ch.round_trip(1000, 500, paid=250) == pytest.approx(4.5)  # chain paid out by walking adds paid / speed
    assert ch.trips()[20][20] == pytest.approx(8.0, abs=0.05) and ch.trips()[0][0] == pytest.approx(2.9, abs=0.05)


def test_live_fully_levelled_throw_flies_out_for_half_the_round_trip():
    """The reference throw, live, length 20 + speed 20, empty (a lane clear of the fountain): the tip turns home after
    range / speed = 4.0 s, half the 8 s chain-model round trip (the retraced way home is step 3d)."""
    g = game()
    a, b = left_right(g)
    park(b)
    b.y = ch.H - 40
    a.up["hook_length"] = a.up["hook_speed"] = 20
    a.x, a.y = ch.REF_X, 150
    h = throw(g, a, ch.W, 150)
    t = DT  # the throw's own tick
    while not h["back"] and t < 10:
        g.step(DT)
        t += DT
    half = ch.round_trip(TOP, a.hook_speed) / 2
    print(f"L20/S20 live outgoing leg {t:.2f} s, {h['nb']} bounces (round trip by formula {2 * half:.2f} s)")
    assert abs(t - half) <= 0.1 and 3.75 <= t <= 4.25 and h["nb"] >= 5 and not h.get("cargo")


# ---- Done means 5 / HL1: Bouncy, the limit, the trapped guard ----
def test_bouncy_cap_scales_with_the_range_and_adds_reach_at_l20():
    for lv in range(21):
        r = ch.hook_range_at(lv)
        assert ch.bouncy_cap(BOUNCY, r) == pytest.approx(1.6 * r) and ch.bouncy_cap(BOUNCY, r) > r  # (no 2800 floor)
    assert ch.bouncy_cap(BOUNCY, ch.hook_range_at(0)) == pytest.approx(1411, abs=1)
    assert ch.bouncy_cap(BOUNCY, TOP) == pytest.approx(14530, abs=1) and ch.bouncy_cap(BOUNCY, TOP) >= TOP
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
    # across the map: 7 legs of ~W (at most 6 bounces, the 7th wall sends it home) beat the plain 9081
    assert ch.bouncy_cap(BOUNCY, TOP) >= outs[True] > outs[False] + 500, outs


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
    # balance brief 2026-12-17: 6 bounces at most, then home (here long before the 1.6 x range cap)
    assert h["range"] == pytest.approx(ch.bouncy_cap(BOUNCY, TOP)) and st["out"] <= h["range"], st
    assert st["nb"] == BOUNCY["max_bounces"], st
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


# ---- HL4 -> HC6/HC8 (step 3d): the chain follows every bounce ----
def test_the_view_carries_every_bounce_point_of_the_chain_as_ints():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.W - 30, 40
    a.up["hook_length"] = a.up["hook_speed"] = 20
    a.x, a.y = 400, ch.H / 2  # (no Bouncy: it stops at 6 bounces now; a plain hook bounces up to BOUNCE_LIMIT)
    h = throw(g, a, 405, 0)  # near vertical: a bounce every ~612 u
    h["range"] = 40000  # more bounces than the old 32-point payload, up to BOUNCE_LIMIT
    row = None
    for _ in range(900):
        if h["back"]:
            break
        g.step(DT)
        if not h["back"]:
            row = next((k for k in g.view(a.pid)["hooks"] if k["o"] == a.pid), None)
    pts = row["b"]
    # every bounce; the throw point is where a still stands (a never walked), so it is a's own row
    assert h["nb"] > 32 and len(pts) == 2 * (len(h["path"]) - 1)
    assert all(isinstance(v, int) for v in pts)
    assert list(zip(pts[::2], pts[1::2])) == [(round(x), round(y)) for x, y in h["path"][1:]]
    assert len(json.dumps(row, separators=(",", ":"))) <= len(h["path"]) * 2 * 5 + 60
    for _ in range(3):
        g.step(DT)
    row = next((k for k in g.view(a.pid)["hooks"] if k["o"] == a.pid), None)
    assert h["back"] and row is not None and len(row["b"]) == 2 * (len(h["path"]) - 1 - h["ri"])  # it retraces: the
    # bounces it came back past are gone from the chain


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
    b.x, b.y = ch.RIVER_R + 60, 120  # clear of the fountain
    a.x, a.y = ch.RIVER_L - 30, 100
    g.command(a.pid, {"ax": b.x, "ay": 100, "act": "hook"})
    want = math.hypot(b.x - a.x, b.y - a.y)
    for _ in range(40):
        g.step(DT)
    assert b.life_hits == 1 and b.last_d == pytest.approx(want, abs=1)


@pytest.mark.parametrize("length,speed", [(0, 0), (1, 0), (2, 0), (4, 0), (2, 2), (3, 3), (20, 20)])
def test_bots_guess_only_while_the_round_trip_is_short(length, speed):
    g = game()
    a, _ = left_right(g)
    a.up["hook_length"], a.up["hook_speed"] = length, speed
    want = ch.round_trip(a.hook_range, a.hook_speed) <= ch.BOT_GUESS_TRIP
    assert ch.BOT_GUESS_TRIP == 4.0 and g.bot_may_guess(a) == want
    assert want == ((length, speed) in ((0, 0), (1, 0), (2, 2), (3, 3)))  # L0/S0 guesses, L4/S0 doesn't (brief)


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
    assert lv[0] == "882 (0.5 map widths)" and lv[5] == "1809 (1.1 map widths)" and lv[20] == "9081 (5.6 map widths)"
    hk = st["hook"]
    assert hk["len"] == BRIEF and hk["w"] == ch.W and set(hk) == {"len", "sp", "w"}
    assert hk["sp"] == [round(v, 1) for v in ch.HOOK_SPEEDS] and all(abs(v - w) <= 1.5 for v, w in zip(hk["sp"], SPEED))
    assert ch.trips()[20][20] == 8.0 and ch.trips()[20][0] == 30.3  # chonkShopLogic.test.ts checks the same cells
    assert st["stats"]["hook_speed"]["levels"][0] == "hook flies 600/s"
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


def test_bots_buy_the_seven_stat_even_spread(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", False)  # the stat spread alone (items would take the gold first)
    g = ch.Game({}, random.Random(4))
    g.add_bot()
    g.begin()
    c = next(iter(g.chonks.values()))
    c.alive = False  # dead: can shop anywhere
    c.gold = 7 * ch.SHOP_PRICE
    g._bot_buy(c)
    assert all(c.up[s] == 1 for s in ch.SHOP_STATS)
    c.gold = 3 * ch.shop_price(1)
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


# ---- Done means 4-5 (G2): the drag speed and the bots' per-drag chance ----
def test_hook_radius_and_drag_cap_constants():
    assert ch.HOOK_R == 18 and ch.HOOK_R_CAP == 43 and not hasattr(ch, "DRAG_MAX_S")  # step 17: no drag cap
    assert ch.HOOK_R + ch.HITBOX_GAIN * ch.SHOP_MAX_LEVEL == ch.HOOK_R_CAP
    for sp in (SPEED[0], SPEED[10], SPEED[20]):
        for left in (100, 818, 1700, TOP, ch.bouncy_cap(BOUNCY, TOP)):
            assert ch.drag_speed(sp, left) == ch.DRAG_SPEED * sp


def test_a_catch_across_the_map_at_speed_0_drags_home_at_drag_speed():
    """Step 17 (owner 9f9e2e5c "the return hook was too fast"): a slow hook's drag across the map takes its ~4 s at
    0.7 x the hook speed; no whip."""
    g = game()
    a, b = left_right(g)
    a.up["hook_length"] = 20
    a.x, a.y = 60, 150
    b.x, b.y, b.shield = ch.W - 60, 160, 0.0
    h = throw(g, a, b.x, 150)
    caught = None
    t = 0.0
    while t < 20 and (caught is None or b.dragged_by is not None):
        g.step(DT)
        t += DT
        if caught is None and b.dragged_by == a.pid:
            caught = t
            left = math.hypot(h["x"] - a.x, h["y"] - a.y) - a.r
            planned = left / (ch.DRAG_SPEED * a.hook_speed)
            assert planned > 3.3 and h["tdrag"] == pytest.approx(planned, abs=0.01)
    assert caught is not None and b.dragged_by is None
    print(f"S0 cross-map drag {t - caught:.2f} s")
    assert t - caught == pytest.approx(planned, abs=3 * DT)


@pytest.mark.parametrize("sp_lv", (0, 10, 20))
def test_expected_bot_tries_per_drag_stay_0_35(sp_lv):
    """Brief G2: per-tick chance x ticks of the drag = 30 x 0.013 x 0.9 = 0.35 whatever the speed and the drag."""
    sp = ch.hook_speed_at(sp_lv)
    for d in (ch.D_TYP, 900, 1700, TOP):
        t_drag = d / ch.drag_speed(sp, d)
        tries = 30 * ch.bot_drag_chance(ch.BOT_HEADSHOT, t_drag) * t_drag
        assert tries == pytest.approx(0.35, abs=0.02), (sp_lv, d, t_drag, tries)
        assert 30 * ch.bot_drag_chance(ch.BOT_SAVE, t_drag) * t_drag == pytest.approx(30 * ch.BOT_SAVE * 0.9)


def test_bot_second_targets_use_the_drag_scaled_chance():
    g = game(3)
    a, b = left_right(g)
    c = next(x for x in g.chonks.values() if x.team == b.team and x is not b) if any(
        x.team == b.team and x is not b for x in g.chonks.values()) else None
    h = {"o": a.pid, "cargo": b.pid, "x": b.x, "y": b.y, "tdrag": 1.8, "sp": 600}
    g.hooks.append(h)
    b.dragged_by = a.pid
    if c is not None:  # an ally of the victim: a save chance
        c.x, c.y, c.cd = b.x + 40, b.y, 0.0
        out = g.bot_second_targets(c, lambda *_: True)
        assert out and out[0][2] == pytest.approx(ch.BOT_SAVE * 0.9 / 1.8)
    e = next(x for x in g.chonks.values() if x.team == a.team and x is not a) if any(
        x.team == a.team and x is not a for x in g.chonks.values()) else a
    e.x, e.y, e.cd = b.x - 40, b.y, 0.0
    b.shield = 0.0
    out = [x for x in g.bot_second_targets(e, lambda *_: True) if x[0] is b]
    assert out and out[0][2] == pytest.approx(ch.BOT_HEADSHOT * 0.9 / 1.8)

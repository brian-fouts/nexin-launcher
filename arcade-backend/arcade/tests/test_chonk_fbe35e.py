"""Chonk Sticks feedback e35ee13e step 1 (docs/arcade/chonk-sticks.md "Feedback e35ee13e"; CTO
docs/tech/chonk-fb-e35ee13e.md M1-M7). Owner: "if you get hit by a hook, then you are hooked. period. if you manage to
hook the person that hooked you, you are both hooked, and physics will cause you to be drawn to the middle".
A hooks B; B's hook catches A back: a mutual pair on one shared path P (A's spot, A's chain, B's spot). Each tick A
moves dsp2 x dt toward B and B dsp1 x dt toward A; they stop where their bodies touch, both put down, both hooks gone.
Every way a pair can end early is tested with carriers_ok (the shared M2 check) the tick after."""
import math
import random

import pytest

from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok

DT = 1 / 30
LANE = ch.MID + 150  # a vertical lane in the river clear of the fountain


def game(seed=3, n=4):
    g = ch.Game({"kill_limit": 99}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0.0
    g.snack, g.snack_timer = None, 1e9
    return g


def teams(g):
    return ([c for c in g.chonks.values() if c.team == 0], [c for c in g.chonks.values() if c.team == 1])


def hook(o, x, y, vx=0.0, vy=1.0, back=False, cargo=None, hid=1):
    return {"id": hid, "o": o.pid, "x": x, "y": y, "vx": vx, "vy": vy, "out": 0.0, "range": o.hook_range,
            "sp": o.hook_speed, "r": o.hook_r, "back": back, "cargo": cargo, "bounced": False, "dbl": False}


def give(g, c, item):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    x, y = c.x, c.y
    c.x, c.y = sx + sw + c.r + 2, sy + sh / 2
    c.gold += ch.ITEMS[item]["price"]
    assert g.buy_item(c.pid, item)
    c.x, c.y = x, y


def kinds(g):
    return [e["k"] for e in g.fx]


def park(g, keep):
    for i, c in enumerate(x for x in g.chonks.values() if x not in keep):
        c.x, c.y = (40.0 if c.team == 0 else ch.W - 40.0), 40.0 + 60 * i


def setup_pair(g, a, b, ay=590.0, by=300.0, path=None):
    """A (at the bottom of the lane) drags B (up the lane, the tip of A's hook H1); B's hook H2 flies straight down at
    A from just above it: the first _hooks makes the pair."""
    park(g, (a, b))
    a.x, a.y = LANE, ay
    b.x, b.y = LANE, by
    h1 = hook(a, b.x, b.y, back=True, cargo=b.pid, hid=1)
    if path is not None:  # A's chain: thrown from A's spot through `path` (bounces) to B
        pts = [(a.x, a.y)] + path
        lp = [0.0]
        for (px, py), (qx, qy) in zip(pts, pts[1:]):
            lp.append(lp[-1] + math.dist((px, py), (qx, qy)))
        h1.update({"path": pts, "lp": lp, "walk": [(a.x, a.y)], "lw": [0.0], "ri": 0})
    b.dragged_by = a.pid
    h2 = hook(b, LANE + 10, a.y - a.r - b.hook_r - 8, vy=1.0, hid=2)
    g.hooks = [h1, h2]
    g.fx.clear()
    return h1, h2


def paired(g):
    g._hooks(DT)
    h1, h2 = g.hooks
    assert h1.get("pair") is not None and h1["pair"] is h2["pair"]
    return h1["pair"]


def run_to_meet(g, a, b, use_step=False, max_ticks=600):
    """Ticks until no hook is left; checks every tick: carriers_ok, the pair rides P (A's x stays on the lane for a
    straight P), and the meet ends both hooks in the same tick."""
    for t in range(max_ticks):
        g.step(DT) if use_step else g._hooks(DT)
        carriers_ok(g)
        if not g.hooks:
            return t
        assert len(g.hooks) == 2  # both halves live together: never one without the other
    raise AssertionError("no meet")


# ================================================================== the pair forms and meets
def test_tip_text_says_hook_them_back():
    assert ch.HOOK_TIP_TEXT == "Hooked? Hook them back: you'll both be pulled to the middle."


def test_k1_hit_on_my_dragger_hooks_both_and_they_meet_in_the_middle():
    g = game()
    (a, _), (b, _) = teams(g)
    h1, h2 = setup_pair(g, a, b)
    hp = a.hp
    g._hooks(DT)
    a0, b0 = (a.x, a.y), (b.x, b.y)  # where the pair starts (H1 moved B this pass before H2 caught A)
    assert "chomp" in kinds(g) and a.hp < hp  # B's catch: hook and chomp as for any catch
    assert h1["mate"] == h2["id"] and h2["mate"] == h1["id"]
    assert a.dragged_by == b.pid and b.dragged_by == a.pid
    assert g.draggers(a) == {b.pid} and g.draggers(b) == {a.pid}  # M2: draggers() stops at the mate
    carriers_ok(g)
    run_to_meet(g, a, b)
    assert a.dragged_by is None and b.dragged_by is None
    assert math.dist((a.x, a.y), (b.x, b.y)) == pytest.approx(a.r + b.r, abs=1.5)
    mid = ((a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2)  # equal hooks: the middle (+-1 u)
    assert math.dist(((a.x + b.x) / 2, (a.y + b.y) / 2), mid) <= 1.0
    assert g.pair_guard == 0


def test_done_means_1v1_throw_back_pulls_both_to_the_middle():
    """Plan "Done means": a 1v1 match through commands: A hooks B, B throws back at A the tick after the catch; the
    pair forms and they meet in the middle of where the pair started (the chain-review "pair" recording)."""
    g = game(n=2)
    a, b = g.chonks["a"], g.chonks["b"]
    a.up["hook_length"] = b.up["hook_length"] = 6
    a.x, a.y, b.x, b.y = 100.0, 200.0, ch.W - 100.0, 200.0
    a.cd = 0
    g.command(a.pid, {"ax": b.x, "ay": b.y, "act": "hook"})
    caught = start = None
    for t in range(900):
        if caught is not None and t == caught + 1:
            b.cd = 0
            g.command(b.pid, {"ax": a.x, "ay": a.y, "act": "hook"})
        g.step(DT)
        carriers_ok(g)
        if caught is None and any(h["cargo"] == b.pid for h in g.hooks):
            caught = t
        if start is None and any(h.get("pair") for h in g.hooks):
            start = (a.x + b.x) / 2
        if caught is not None and not g.hooks:
            break
    assert start is not None and not g.hooks
    assert (a.x + b.x) / 2 == pytest.approx(start, abs=1.0)
    assert b.x - a.x == pytest.approx(a.r + b.r, abs=1.5)


def test_twice_the_drag_speed_pulls_the_other_two_thirds():
    g = game()
    (a, _), (b, _) = teams(g)
    h1, h2 = setup_pair(g, a, b)
    h1["sp"] = 2 * h2["sp"]  # A's hook twice as fast: A pulls B twice as far as B pulls A
    paired(g)
    a0, b0 = a.y, b.y
    run_to_meet(g, a, b)
    way = (a0 - b0) - a.r - b.r
    assert (b.y - b0) == pytest.approx(way * 2 / 3, abs=1.0)
    assert (a0 - a.y) == pytest.approx(way / 3, abs=1.0)


def test_no_walking_or_throwing_while_paired():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    for c in (a, b):
        c.kx, c.mx, c.ky, c.my = 1, 1.0, 0, 0.0  # holding "right"
        c.cd, c.want_hook = 0.0, True
    for _ in range(5):
        a.want_hook = b.want_hook = True
        g.step(DT)
        assert a.x == pytest.approx(LANE) and b.x == pytest.approx(LANE)  # still on the lane: no walk
        assert len(g.hooks) == 2  # nobody threw
        carriers_ok(g)


def test_the_pair_rides_round_a_wall_never_through_it():
    g = game()
    (a, _), (b, _) = teams(g)
    rect = (LANE - 20, 410.0, 40.0, 40.0)  # straight across the lane between them
    assert g._add_fx({"k": "wall", "tm": 1, "o": None, "x": LANE, "y": 430.0, "rect": rect, "hits": 99, "t": 60.0})
    setup_pair(g, a, b, path=[(LANE + 80, 430.0)])  # A's chain went round its right side
    pr = paired(g)
    assert (LANE + 80, 430.0) in pr["P"]
    rx, ry, rw, rh = rect
    for _ in range(600):
        g._hooks(DT)
        carriers_ok(g)
        for c in (a, b):
            assert not (rx <= c.x <= rx + rw and ry <= c.y <= ry + rh)
        if not g.hooks:
            break
    assert not g.hooks


def test_both_chains_lie_on_the_shared_path():
    """M6: each half's `b` is P between the two chonks, from its own thrower: one exactly the other reversed."""
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b, path=[(LANE + 80, 430.0)])
    paired(g)
    for _ in range(3):
        g._hooks(DT)
    h1, h2 = g.hooks
    r1, r2 = g._hook_row(h1), g._hook_row(h2)
    p1 = list(zip(r1["b"][::2], r1["b"][1::2]))
    p2 = list(zip(r2["b"][::2], r2["b"][1::2]))
    assert p1 and p1 == p2[::-1]
    assert (r1["x"], r1["y"]) == (ch.r1(b.x), ch.r1(b.y)) and (r2["x"], r2["y"]) == (ch.r1(a.x), ch.r1(a.y))


def test_a_pair_already_touching_meets_at_once():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b, ay=590.0, by=590.0 - a.r - b.r - 0.5)
    g.hooks[1]["y"] = a.y - 2.0  # (B's tip already at A)
    g._hooks(DT)
    assert not g.hooks and a.dragged_by is None and b.dragged_by is None
    carriers_ok(g)


def test_backhook_on_my_own_dragger_pairs():
    g = game()
    (a, _), (b, _) = teams(g)
    give(g, b, "backhook")
    park(g, (a, b))
    a.x, a.y, b.x, b.y = LANE, 590.0, LANE, 300.0
    h1 = hook(a, b.x, b.y, back=True, cargo=b.pid, hid=1)
    b.dragged_by = a.pid
    h2 = hook(b, LANE, 300.0, back=True, hid=2)  # B's empty hook comes home from below A: through A
    h2.update({"path": [(LANE, 300.0), (LANE, 610.0)], "lp": [0.0, 310.0], "walk": [(LANE, 300.0)], "lw": [0.0],
               "ri": 0, "x": LANE, "y": 610.0})
    g.hooks = [h1, h2]
    g.fx.clear()
    for _ in range(10):
        g._hooks(DT)
        carriers_ok(g)
        if h2.get("pair"):
            break
    assert "backhook" in kinds(g) and h2.get("pair") is not None and h2["cargo"] == a.pid
    run_to_meet(g, a, b)


def test_deeper_loop_releases_the_drag_that_would_close_it():
    """M5: A drags B, C (A's teammate) drags A; B's hook catches C: C is dragged toward B and C's drag of A is released
    in the same call (A put down where it is), so no tick holds a cycle."""
    g = game(n=6)
    (b, _, _), (a, c, _) = teams(g)
    park(g, (a, b, c))
    b.x, b.y = LANE, 300.0
    a.x, a.y = LANE, 590.0
    c.x, c.y = LANE - 300, 300.0
    ha = hook(a, b.x, b.y, back=True, cargo=b.pid, hid=1)
    hc = hook(c, a.x, a.y, back=True, cargo=a.pid, hid=2)
    b.dragged_by, a.dragged_by = a.pid, c.pid
    hb = hook(b, c.x + c.r + b.hook_r + 6, c.y + 10, vx=-1.0, vy=0.0, hid=3)
    g.hooks = [hb, ha, hc]
    carriers_ok(g)
    g._hooks(DT)
    carriers_ok(g)
    assert c.dragged_by == b.pid and hb["cargo"] == c.pid
    assert a.dragged_by is None and hc["cargo"] is None
    assert b.dragged_by == a.pid and ha["cargo"] == b.pid
    for _ in range(600):
        g._hooks(DT)
        carriers_ok(g)
        if not g.hooks:
            break
    assert not g.hooks


# ================================================================== M4: every early end
def test_thrower_bled_out_mid_pair_ends_the_pair():
    """e35ee13e step 5: B (Bloodletter) and A hook each other; A, nearly dead, bleeds out a few ticks into the pair:
    one bleed kill, the pair ends, B's hook lets go of nobody and nothing is carried twice."""
    g = game()
    (a, _), (b, _) = teams(g)
    give(g, b, "bloodletter")
    setup_pair(g, a, b)
    a.hp = 1.0 + g.hit_damage(ch.HOOK_DMG, b, a) + g.hit_damage(ch.CHOMP_DMG, b, a)  # 1 HP left after the catch
    g._hooks(DT)
    assert a.alive and any(h.get("pair") for h in g.hooks)
    for _ in range(30):
        g._hooks(DT)
        carriers_ok(g)
        if not a.alive:
            break
    assert not a.alive and [e["how"] for e in g.fx if e["k"] == "kill"] == ["bleed"]
    assert not any(h.get("pair") for h in g.hooks)
    g._hooks(DT)
    carriers_ok(g)
    assert b.dragged_by is None


@pytest.mark.parametrize("who", ["a", "b"])
def test_a_half_dying_mid_pair_drops_the_other(who):
    """A death on either side (the bleed's _credit path: step 5 calls it per tick) ends the pair; the dead chonk's
    hook lets go, the survivor's hook flies home empty along the re-laid chain."""
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    for _ in range(5):
        g._hooks(DT)
    dead, other = (a, b) if who == "a" else (b, a)
    g._credit(other, dead, "bleed")
    carriers_ok(g)
    assert not any(h.get("pair") or h.get("mate") for h in g.hooks)
    mine = next(h for h in g.hooks if h["o"] == other.pid)
    assert mine["cargo"] is None and mine["path"][0] == (other.x, other.y)  # re-laid from P: starts at its thrower
    g._hooks(DT)
    carriers_ok(g)
    assert other.dragged_by is None
    for _ in range(600):
        g._hooks(DT)
        carriers_ok(g)
        if not g.hooks:
            break
    assert not g.hooks


def test_headshot_by_a_third_chonk_ends_the_pair():
    g = game()
    (a, d), (b, e) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    for _ in range(3):
        g._hooks(DT)
    park(g, (a, b, e))
    e.x, e.y = a.x + 300, a.y  # B's teammate throws at A (dragged by B): a headshot
    he = hook(e, a.x + a.r + e.hook_r + 6, a.y, vx=-1.0, vy=0.0, hid=3)
    g.hooks.append(he)
    g.fx.clear()
    g._hooks(DT)
    assert "headshot" in kinds(g) and not a.alive
    carriers_ok(g)
    g._hooks(DT)
    carriers_ok(g)
    assert b.dragged_by is None and not any(h.get("pair") for h in g.hooks)


def test_a_mine_kill_ends_the_pair():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    a.hp = 1.0
    g.effects.append({"k": "mine", "tm": b.team, "o": b.pid, "x": LANE, "y": a.y - 20, "r": 14, "arm": 0.0})
    g.step(DT)
    assert not a.alive and any(e["k"] == "kill" and e["how"] == "mine" for e in g.fx)
    carriers_ok(g)
    g.step(DT)
    carriers_ok(g)
    assert b.dragged_by is None


@pytest.mark.parametrize("side", ["a", "b"])
def test_an_ally_second_hook_on_a_paired_chonk_denies_them_and_ends_the_pair(side):
    """Feedback c895240d (was: an ally's hook saved one half): an ally's hook on a chonk an enemy drags denies them,
    paired or not: the pair ends, the victim dies (a team-kill: no kill for anyone), the rest flies home."""
    g = game()
    (a, d), (b, e) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    for _ in range(3):
        g._hooks(DT)
    v, saver, other = (a, d, b) if side == "a" else (b, e, a)
    park(g, (a, b, saver))
    saver.x, saver.y = v.x + 300, v.y
    hs = hook(saver, v.x + v.r + saver.hook_r + 6, v.y, vx=-1.0, vy=0.0, hid=3)
    g.hooks.append(hs)
    g.fx.clear()
    kills = (saver.kills, other.kills)
    g._hooks(DT)
    deny = [x for x in g.fx if x["k"] == "kill"]
    assert [(x["how"], x["tk"], x["vid"]) for x in deny] == [("deny", 1, v.pid)] and not v.alive
    assert (saver.kills, other.kills) == kills and "save" not in kinds(g) and hs["cargo"] is None
    carriers_ok(g)
    assert not any(h.get("pair") or h.get("mate") for h in g.hooks)
    for _ in range(900):
        g._hooks(DT)
        carriers_ok(g)
        if not g.hooks:
            break
    assert not g.hooks and other.dragged_by is None and v.dragged_by is None


def test_an_enemy_wall_across_the_path_ends_both():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    for _ in range(2):
        g._hooks(DT)
    my = (a.y + b.y) / 2
    g.fx.clear()
    assert g._add_fx({"k": "wall", "tm": a.team, "o": None, "x": LANE, "y": my, "rect": (LANE - 60, my - 20, 120, 40),
                      "hits": 99, "t": 60.0})
    carriers_ok(g)
    assert a.dragged_by is None and b.dragged_by is None
    assert all(h["cargo"] is None and h.get("st") and not h.get("pair") for h in g.hooks)
    # A's team's Wall cuts B's hook, which dragged A: A (the placer's teammate) is the one saved; B is put down too
    assert [e["v"] for e in g.fx if e["k"] == "save" and e.get("cut") == 1] == [a.name]
    for _ in range(600):
        g._hooks(DT)
        carriers_ok(g)
        if not g.hooks:
            break
    assert not g.hooks


def test_disconnect_keeps_the_pair():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    g.set_connected(a.pid, False)  # the bot takes over A's seat
    assert a in g.driven()
    run_to_meet(g, a, b, use_step=True)
    g.set_connected(a.pid, True)


def test_match_end_mid_pair_keeps_the_invariant():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    g.score[0] = g.limit
    g.step(DT)
    assert g.result
    carriers_ok(g)
    g.step(DT)
    carriers_ok(g)


def test_arm_and_grapple_cannot_start_on_a_paired_chonk():
    g = game()
    (a, d), (b, e) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    park(g, (a, b, d))
    d.x, d.y = a.x + a.r + d.r + 20, a.y  # A's teammate, A within grab range; B and D's own spot to lob onto
    p = ch.ITEMS["arm"]["params"]
    assert not g._use_arm(d, p, {"tx": b.x, "ty": b.y, "px": a.x, "py": a.y})  # nobody to grab but the pair
    assert a.thrown is None and a.dragged_by == b.pid
    give(g, a, "grapple")
    slot = next(i for i, s in enumerate(a.inv) if s and s["item"] == "grapple")
    assert not g.use_item(a.pid, slot, {"tx": a.x - 300, "ty": a.y})
    assert a.grapple is None
    carriers_ok(g)


def test_bot_intercept_reads_the_pair_path():
    g = game()
    (a, d), (b, e) = teams(g)
    setup_pair(g, a, b)
    paired(g)
    park(g, (a, b, e))
    e.x, e.y = a.x + 80, a.y - 20  # close: a pair's pull is short
    h2 = next(h for h in g.hooks if h["cargo"] == a.pid)
    hit = g.drag_intercept(e, h2)
    assert hit is not None and math.isfinite(hit[0]) and hit[2] > 0


# ================================================================== M7 soak
@pytest.mark.parametrize("seed", [1, 2, 3])
def test_5v5_bot_soak_pairs_keep_the_invariant(seed):
    g = ch.Game({"kill_limit": 999}, random.Random(seed))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for c in g.chonks.values():  # hooks good enough to meet mid-drag (levels got dearer on 2026-12-25)
        c.gold = 3000.0
    bot = g._bot

    def hooks_back(c, dt):  # a dragged bot aims at its dragger and throws (players do: the tip says so)
        bot(c, dt)
        dr = g.chonks.get(c.dragged_by) if c.dragged_by is not None else None
        if dr is not None and dr.team != c.team and g.bot_reaches(c, dr):
            (c.ax, c.ay), c.want_hook = g.bot_lead(c, dr), True
            if c.team == 1:  # stress: the right bank's hook is always ready for the hook-back (pairs are the point)
                c.cd = 0.0
        elif c.team == 1:  # step 3 (countdown from the return): right bank holds its hook for the hook-back
            c.want_hook = False
    g._bot = hooks_back
    born, pairs = {}, set()
    for tick in range(2000):
        g.step(DT)
        g.fx.clear()
        carriers_ok(g)
        top = max(c.hook_range for c in g.chonks.values()) * ch.ITEMS["bouncy"]["params"]["cap_x"]
        slow = min(c.hook_speed for c in g.chonks.values()) * ch.DRAG_SPEED
        bound = ch.round_trip(top, slow) + 2.0
        for h in g.hooks:
            born.setdefault(h["id"], tick)
            assert (tick - born[h["id"]]) * DT <= bound, ("hook alive too long", h["id"])
            if h.get("pair"):
                pairs.add(h["id"])
        for c in g.chonks.values():
            assert math.isfinite(c.x) and math.isfinite(c.y)
    assert g.pair_guard == 0
    assert len(pairs) >= 2, len(pairs)  # the soak really pairs
    print(f"seed {seed}: {len(pairs) // 2} mutual pairs")

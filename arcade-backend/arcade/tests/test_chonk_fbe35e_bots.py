"""Feedback e35ee13e step 7 (docs/arcade/chonk-sticks.md; CTO A1, T1): a bot whose hook drags an enemy makes room
for its allies' headshot (back to its strip's back edge, sideways out of every seen ally's line to the victim); a
dragged bot whose hook is ready hooks its dragger back when it sees it; the headshot / save shares re-checked by
formula (no simulation) with the longer drags and mutual pairs; the T1 tick budget."""
import math
import random
import time

import pytest

from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok
from arcade.tests.test_chonk_fbe35e import DT, LANE, game, give, hook, park, setup_pair, teams
from arcade.tests.test_chonk_smooth import machine_scale


class Fixed:
    """An rng whose random() is fixed and uniform() the middle: the bot's rolls without chance."""

    def __init__(self, v):
        self.v = v

    def random(self):
        return self.v

    def uniform(self, a, b):
        return (a + b) / 2


def seen(x, y, r=0.0):
    return True


def blind(x, y, r=0.0):
    return False


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    ll = dx * dx + dy * dy
    u = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / ll)) if ll else 0.0
    return math.hypot(ax + dx * u - px, ay + dy * u - py)


def catch(g, a, v, ax=480.0, ay=200.0, vx=1300.0):
    """A (team 0, on its bank at ax) drags enemy V from far over the river along a straight chain (a long drag)."""
    a.x, a.y, v.x, v.y = ax, ay, vx, ay
    h = hook(a, v.x, v.y, back=True, cargo=v.pid, hid=9001)
    h["vx"], h["vy"] = -1.0, 0.0
    v.dragged_by = a.pid
    g.hooks = [h]
    a.cd = ch.HOOK_CD_MAX
    return h


def clear(c):
    return c.r + ch.HOOK_R + ch.BOT_ROOM_CLEAR


# ---------------------------------------------------------------- A1: make room
def test_room_goal_backs_off_and_steps_out_of_a_seen_allys_line():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    catch(g, a, c)
    b.x, b.y = 380.0, 200.0  # B stands behind A: A is right on B's line to C
    gx, gy = g.bot_room_goal(a, c, seen)
    assert gx == pytest.approx(ch.strip(0)[0])  # the back edge of its fight strip
    assert abs(gy - a.y) >= clear(a)
    assert seg_dist(gx, gy, b.x, b.y, c.x, c.y) >= clear(a)


def test_an_unseen_ally_is_not_used():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    catch(g, a, c)
    b.x, b.y = 380.0, 200.0
    only_c = lambda x, y, r=0.0: (x, y) == (c.x, c.y)  # noqa: E731
    gx, gy = g.bot_room_goal(a, c, only_c)
    assert gy == a.y  # nothing but the back-off


def test_an_ally_whose_line_misses_me_moves_nothing_sideways():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    catch(g, a, c)
    b.x, b.y = 380.0, 500.0  # B's line to C passes far below A
    assert g.bot_room_goal(a, c, seen)[1] == a.y


def test_room_goal_is_recomputed_at_most_5_hz():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    catch(g, a, c)
    calls = []
    real = g.bot_room_goal
    g.bot_room_goal = lambda *args: calls.append(g.t) or real(*args)
    for _ in range(30):
        g.t += DT
        assert g._bot_make_room(a, DT, seen)
    assert 1 <= len(calls) <= 30 * DT * 5 + 1


def drive(g, c):
    """c is steered by the bot code from now on (a disconnected seat: C22)."""
    g.connected[c.pid] = False


def test_one_second_of_drag_walks_back_from_the_river_and_out_of_the_line():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    a.shield = b.shield = 0.0
    a.gold = 0  # no shop trip
    h = catch(g, a, c)
    b.x, b.y = 380.0, 200.0
    drive(g, a)
    x0 = a.x
    for _ in range(30):
        g.step(DT)
        carriers_ok(g)
    assert h in g.hooks and h["cargo"] == c.pid  # still dragging
    assert ch.RIVER_L - a.x >= ch.RIVER_L - x0 + 0.6 * a.speed  # it walked back most of a second
    assert seg_dist(a.x, a.y, b.x, b.y, c.x, c.y) > a.r + ch.HOOK_R


def test_it_stops_at_its_back_strip():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    a.gold = 0
    catch(g, a, c, ax=ch.strip(0)[0] + 10)
    drive(g, a)
    for _ in range(30):
        g.step(DT)
        assert a.x >= ch.strip(0)[0] - 5
    assert a.mx == 0.0 and a.my == 0.0


def test_it_still_dodges_a_hook_it_sees():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, b, c))
    a.gold = 0
    h = catch(g, a, c)
    hd = hook(d, a.x + 60, a.y, vx=-1.0, vy=0.0, hid=2)
    g.hooks = [h, hd]
    g.rng = Fixed(0.99)
    g._bot_act(a, DT)
    assert (a.mx, a.my) == (-hd["vy"], hd["vx"])


def test_no_room_making_for_a_paired_or_allied_cargo():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = setup_pair(g, a, c)
    g._hooks(DT)
    assert h1.get("pair") is not None
    assert not g._bot_make_room(a, DT, seen)
    catch(g, a, b)  # an ally on my hook (a save): nothing to make room for
    b.dragged_by = a.pid
    assert not g._bot_make_room(a, DT, seen)


# ---------------------------------------------------------------- hook back
def test_a_dragged_bot_with_its_hook_ready_hooks_its_dragger_back():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, c))
    catch(g, a, c)
    c.cd = 0.0
    g.rng = Fixed(ch.BOT_HOOK_BACK - 1e-6)
    assert g._bot_hook_back(c, seen) and c.want_hook
    assert (c.ax, c.ay) == (a.x, a.y)  # Fixed: no wobble
    c.want_hook = False
    g.rng = Fixed(ch.BOT_HOOK_BACK + 1e-6)
    assert not g._bot_hook_back(c, seen) and not c.want_hook


@pytest.mark.parametrize("why", ["unseen", "cooldown", "hook_out", "ally_dragger", "not_dragged"])
def test_no_hook_back_when(why):
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, c))
    catch(g, a, c)
    c.cd = 0.0
    sees = seen
    if why == "unseen":
        sees = blind
    elif why == "cooldown":
        c.cd = 0.5
    elif why == "hook_out":
        g.hooks.append(hook(c, c.x - 100, c.y, vx=-1.0, vy=0.0, hid=2))
    elif why == "ally_dragger":
        g.hooks[0]["o"] = d.pid
        c.dragged_by = d.pid
    else:
        c.dragged_by = None
    g.rng = Fixed(0.0)
    assert not g._bot_hook_back(c, sees) and not c.want_hook


def test_hook_back_sight_is_the_players_fog():
    """Fair perception: through the real `sees`, a dragged bot sees its dragger only inside a reveal (here: the
    dragger's throw reveal, Q4), never through the fog."""
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, c))
    catch(g, a, c, ax=300.0, vx=1300.0)
    c.x = ch.RIVER_R + 40  # on its own bank, in reach of A, which is in the fog for C
    c.cd = 0.0
    a.shown_until = 0.0
    g._fog_v += 1
    g.rng = Fixed(0.0)
    sees = lambda x, y, r=0.0: g.sees(c, x, y, r)  # noqa: E731
    assert not sees(a.x, a.y, a.r)
    assert not g._bot_hook_back(c, sees)
    a.shown_until = g.t + 1.0  # A's hook just left its bank: A shows to the enemy
    g._fog_v += 1
    assert sees(a.x, a.y, a.r)
    assert g._bot_hook_back(c, sees) and c.want_hook


def test_hook_back_through_step_makes_a_mutual_pair():
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, c))
    a.gold = c.gold = 0
    catch(g, a, c, ax=480.0, vx=1000.0)
    c.cd = 0.0
    a.shown_until = g.t + 5.0
    g._fog_v += 1
    drive(g, c)
    g.rng = random.Random(1)
    ch_back = ch.BOT_HOOK_BACK
    try:
        ch.BOT_HOOK_BACK = 1.0  # throws on its first tick
        paired = False
        for _ in range(60):
            g.step(DT)
            carriers_ok(g)
            paired = paired or any(h.get("pair") for h in g.hooks)
            if paired:
                break
    finally:
        ch.BOT_HOOK_BACK = ch_back
    assert paired


# ---------------------------------------------------------------- formula re-check (no simulation)
WAIT = 1 / (30 * 0.06)  # s a ready bot waits before it throws at an enemy in range (0.06 a tick)
K_HEADSHOT = 17.29 / 11  # the one calibration pass: measured share / the formula's share (test_chonk_headshot.py)


def back_off_factor():
    """A bot backing off at base run speed while the chain reels the victim at the S0 drag speed: the drag closes at
    dsp - run, so it lasts dsp / (dsp - run) x as long."""
    dsp = ch.drag_speed(ch.HOOK_SPEED)
    return dsp / (dsp - ch.BASE_SPEED)


def ready_factor(e, lv):
    """How often a teammate's hook is ready (off cooldown, home) after e35ee13e vs before: (old cycle + wait) /
    (new cycle + wait), the cycles from the economy model (test_chonk_economy.throw_cycle)."""
    from arcade.tests import test_chonk_economy as m
    b = m.even(lv) if lv else m.BASE
    return (m.throw_cycle(b, b, e, today=True) + WAIT) / (m.throw_cycle(b, b, e) + WAIT)


def shares(e, lv, pairs):
    """(headshot share of kills, saves per enemy drag) from test_chonk_headshot's formula: 13 usable ticks a drag
    (half its ticks pass the intercept test), 0.6 hit, 0.42 teammate ready, 0.47 other kills a drag. e35ee13e: a
    backed-off drag has back_off_factor() x the ticks (the per-tick chance is set from the planned drag, so the tries
    grow with it); a share `pairs` of drags turn into mutual pairs, which don't back off (two victims for half the time
    each: the same usable ticks); teammates are ready ready_factor x as often."""
    usable = 13 * (back_off_factor() * (1 - pairs) + pairs)
    eligible = 0.42 * ready_factor(e, lv)
    h = (1 - (1 - ch.BOT_HEADSHOT) ** usable) * 0.6 * eligible
    share = K_HEADSHOT * h / (h + 0.47)
    saved = (1 - (1 - ch.BOT_SAVE) ** usable) * 0.6 * eligible * 0.5
    return share, saved


def test_back_off_makes_drags_about_42_percent_longer():
    assert back_off_factor() == pytest.approx(1.42, abs=0.01)


@pytest.mark.parametrize("e", (35, 70))
@pytest.mark.parametrize("lv", (0, 10, 20))
@pytest.mark.parametrize("pairs", (0.0, 0.5, 1.0))
def test_headshot_and_save_shares_stay_in_band(e, lv, pairs):
    """Headshot share 8-15 % of kills, saves 3-8 % of enemy drags, from no pairs to every drag a pair: no retune of
    BOT_HEADSHOT / BOT_SAVE needed (without the ready factor, all back-off would give ~16 %: the longer cycle is what
    keeps it in band)."""
    share, saved = shares(e, lv, pairs)
    print(f"e {e} L{lv} pairs {pairs:.1f}: headshot share {share:.3f}, saves {saved:.3f}")
    assert 0.08 <= share <= 0.15
    assert 0.03 <= saved <= 0.08


def test_today_calibration_point_is_unchanged():
    """No back-off, no pairs, today's readiness: the calibrated ~12 % the constants were set for."""
    usable, eligible = 13, 0.42
    h = (1 - (1 - ch.BOT_HEADSHOT) ** usable) * 0.6 * eligible
    assert K_HEADSHOT * h / (h + 0.47) == pytest.approx(0.121, abs=0.005)


# ---------------------------------------------------------------- T1 tick budget
def t1_scene(g, cs):
    """T1: 2 mutual pairs, 4 Bloodletter drags (one of them reeling a chonk that drags another), 2 plain hooks out,
    on 10 chonks; re-laid whenever it has played out."""
    t0 = [c for c in cs if c.team == 0]
    t1 = [c for c in cs if c.team == 1]
    for c in cs:
        c.alive, c.hp, c.shield, c.cd, c.dragged_by = True, c.max_hp, 0.0, 9.0, None
        c.thrown = c.grapple = None
        c.mx = c.my = 0.0
    hooks, hid = [], 10000
    rows = (60.0, 140.0, 220.0, 400.0, 480.0)
    # two mutual pairs: A drags B, B's hook flies at A
    for i in range(2):
        a, b, y = t0[i], t1[i], rows[i]
        a.x, a.y, b.x, b.y = 450.0, y, 1250.0, y
        h1 = hook(a, b.x, b.y, back=True, cargo=b.pid, hid=hid)
        h1["vx"], h1["vy"] = -1.0, 0.0
        h2 = hook(b, a.x + a.r + b.hook_r + 8, y, vx=-1.0, vy=0.0, hid=hid + 1)
        b.dragged_by = a.pid
        hooks += [h1, h2]
        hid += 2
    # four Bloodletter drags: A2 drags B2, B3 drags A3, A4 drags B4, and B2 (itself reeled by A2) drags A4: a chain
    # A2 <- B2 <- A4 <- B4 with no loop
    for o, v, y in ((t0[2], t1[2], rows[2]), (t1[3], t0[3], rows[3]), (t0[4], t1[4], rows[4])):
        o.x, o.y = (450.0 if o.team == 0 else ch.W - 450.0), y
        v.x, v.y = (ch.W - 400.0 if v.team == 1 else 400.0), y
        h = hook(o, v.x, v.y, back=True, cargo=v.pid, hid=hid)
        h["vx"], h["vy"] = (-1.0 if o.team == 0 else 1.0), 0.0
        v.dragged_by = o.pid
        hooks.append(h)
        hid += 1
    o, v = t1[2], t0[4]
    h = hook(o, v.x, v.y, back=True, cargo=v.pid, hid=hid)
    h["vx"], h["vy"] = 1.0, 0.0
    v.dragged_by = o.pid
    hooks.append(h)
    hid += 1
    # two plain hooks out over open water, from the two chonks with no hook yet (A3, B4)
    for o, y in ((t0[3], 590.0), (t1[4], 20.0)):
        hooks.append(hook(o, ch.MID + (-120 if o.team == 0 else 120), y, vx=(1.0 if o.team == 0 else -1.0), vy=0.0,
                          hid=hid))
        hid += 1
    g.hooks = hooks
    g._fog_v += 1
    return hooks


def test_t1_tick_budget_pairs_bloodletter_drags_and_hooks():
    """CTO T1: 10 chonks with 2 mutual pairs, 4 Bloodletter drags and 2 plain hooks, 600 ticks: mean <= 2 ms on the
    Mac, 4 ms asserted, both scaled by machine_scale (the CI yardstick). The chonks are bots (driven seats), so the
    make-room and hook-back code runs every tick; the scene is re-laid (untimed) when it has played out."""
    g = ch.Game({"kill_limit": 999}, random.Random(5))
    for i in range(10):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    g.snack, g.snack_timer = None, 1e9
    cs = list(g.chonks.values())
    for c in cs:
        give(g, c, "bloodletter")
        c.gold = 0
        g.connected[c.pid] = False  # bot-driven
    t1_scene(g, cs)
    g._hooks(DT)
    assert sum(1 for h in g.hooks if h.get("pair")) == 4  # both pairs formed
    times, pairs_seen, bled = [], 0, 0
    for _ in range(600):
        if len(g.hooks) < 6 or any(not c.alive for c in cs):
            t1_scene(g, cs)
        hp = sum(c.hp for c in cs)
        t0 = time.process_time()
        g.step(DT)
        times.append(time.process_time() - t0)
        pairs_seen += any(h.get("pair") for h in g.hooks)
        bled += sum(c.hp for c in cs) < hp
        carriers_ok(g)
    mean = sum(times) / len(times)
    scale = machine_scale()
    print(f"T1: {mean * 1000:.3f} ms a tick (x{scale:.2f} the Mac: {mean * 1000 / scale:.3f} Mac ms; "
          f"pairs on {pairs_seen} ticks, bleeding on {bled})")
    assert pairs_seen >= 60 and bled >= 300
    assert mean <= 0.004 * scale, f"{mean * 1000:.2f} ms per tick"


def test_hook_back_waits_until_a_backing_off_dragger_is_in_reach():
    """A dragger walking away outruns a throw made too early: the bot throws once d / (1 - v / u) fits its range."""
    g = game()
    (a, b), (c, d) = teams(g)
    park(g, (a, c))
    catch(g, a, c, ax=480.0, vx=480.0 + 0.9 * c.hook_range)
    c.cd = 0.0
    g.rng = Fixed(0.0)
    assert g._bot_hook_back(c, seen)  # A stands still: 0.9 x range is in reach
    c.want_hook = False
    a.mx = -1.0  # A backs off at its run speed
    assert not g.bot_reaches(c, a) and not g._bot_hook_back(c, seen)
    c.x = a.x + 0.9 * c.hook_range * (1 - a.speed / c.hook_speed)
    assert g._bot_hook_back(c, seen)

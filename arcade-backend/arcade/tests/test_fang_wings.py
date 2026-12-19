"""Of Fire and Fang W4, the wings in the game (docs/arcade/of-fire-and-fang.md N15 "Single wing stage", plan W4): the
look stage, the wing strike (Q) and sweep (G), the wing guard in hurt(), the `wings` dev scenario, the summary lines and
the flag that keeps the wings out of real matches until the W3b clips land. Done means 1-4, 10-12 and the S2 bad
cases; the balance rows (5-7, 13) are in test_fang_balance.py. Short, deterministic runs only (no simulation loops)."""
import math
import random

import pytest

from arcade.games import fang, fang_dev
from arcade.games import fang_vampire as fvp

FAR = (150.0, 500.0)  # open meadow far from the village


def night(g):
    g.t = g.static()["day_s"] + 10
    g.step(0.0)


def place(u, x, y):
    u.x, u.y, u.mx, u.my, u.path = float(x), float(y), 0.0, 0.0, []
    u.job = ("hold", float(x), float(y))


def setup(level=7, n=1, wings=True, speed="normal", seed=1):
    """A player vampire at FAR facing east (no target, no act) at `level`, `n` workers kept (the rest of the village
    gone), the hero 60 m off. Night. Wings on unless `wings` is False (a real match)."""
    g = fang.Game({"speed": speed}, random.Random(seed))
    assert g.seat("h0", "Hero", fang.HUMANS)
    assert g.seat("v0", "Vamp", fang.VAMPIRES)
    g.begin()
    assert g.wings is False  # a real match: off until W3b (WINGS_LIVE)
    g.wings = wings
    night(g)
    v = g.units[g.by_pid["v0"]]
    v.level, v.max = level, g.vampire_max(level)
    v.hp = v.max
    v.a = 0.0
    ws = [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]
    keep = [u for u in ws if u.kind == fang.VILLAGER][:n]
    for u in ws:
        if u not in keep:
            g.units.pop(u.uid)
    h = g.units[g.by_pid["h0"]]
    place(h, FAR[0] + 60, FAR[1])
    place(v, *FAR)
    for i, u in enumerate(keep):
        place(u, FAR[0] + 1.5, FAR[1] + 30 + 3 * i)  # out of reach until a test puts them
    g.step(0.0)
    return g, v, keep


def settle(g, v, units):
    """Positions held (nobody walks off), then one sight pass (the grid and `seen`)."""
    pos = [(u, u.x, u.y) for u in units + [v]]
    g.step(0.0)
    for u, x, y in pos:
        place(u, x, y)


def hold_step(g, v, units, dt):
    pos = [(u, u.x, u.y) for u in units + [v]]
    g.step(dt)
    for u, x, y in pos:
        u.x, u.y, u.mx, u.my = x, y, 0.0, 0.0


def fx(g, k):
    return [e for e in g.fx if e.get("k") == k]


def D(level=7):
    return fvp.vampire_damage(level)


# ------------------------------------------------------------------------------------------------ 1: stage, scenario
def test_stage_is_s1_at_l1_to_6_and_s3_at_l7_8_no_s2():
    assert [fvp.wing_stage(L) for L in range(1, 9)] == [1, 1, 1, 1, 1, 1, 3, 3]
    assert [fvp.wing_stage(L, on=False) for L in range(1, 9)] == [1] * 8  # wings off: S1 everywhere
    g, v, _ = setup(level=6)
    g.step(0.05)
    assert v.stage == 1 and v.row()[1] == fang.VAMPIRE
    v.level = 7
    g.step(0.05)
    assert v.stage == 3 and v.row()[1] == fvp.VAMPIRE_S3_CODE == 13 and len(v.row()) == 7  # row length unchanged
    g2, v2, _ = setup(level=7, wings=False)
    g2.step(0.05)
    assert v2.stage == 1 and v2.row()[1] == fang.VAMPIRE  # a real match never shows the wings


def test_the_wings_scenario_starts_every_vampire_at_l7_at_dusk_and_is_local_only(monkeypatch):
    def make():
        g = fang.Game({"scenario": "wings"}, random.Random(1))
        g.add_bot(fang.HUMANS)
        assert g.seat("v0", "Vamp", fang.VAMPIRES)
        g.begin()
        g.step(0.05)
        return g

    monkeypatch.delenv("FANG_DEV_SCENARIOS", raising=False)
    monkeypatch.setattr(fang_dev, "allowed", lambda: False)  # production
    g = make()
    v = g.units[g.by_pid["v0"]]
    assert g.scenario is None and not g.wings and v.level == fang.START_LEVEL and "wings" not in g.static()
    monkeypatch.undo()
    monkeypatch.setenv("FANG_DEV_SCENARIOS", "1")
    g = make()
    v = g.units[g.by_pid["v0"]]
    assert g.scenario == "wings" and g.wings and g.phase == "dusk"
    assert v.level == 7 and v.xp == fvp.XP_FOR[7] and v.max == g.vampire_max(7) and v.hp == pytest.approx(v.max, abs=0.1)
    assert v.stage == 3 and g.static()["wings"] == 1
    assert v.state == fvp.SLEEPING and g.view("v0")["me"]["wings"] == [0.0, 0.0, 0]  # asleep in its nest: no guard
    v.state = 0
    assert g.view("v0")["me"]["wings"] == [0.0, 0.0, 1]


# ------------------------------------------------------------------------------------------------ 2: strike and sweep
@pytest.mark.parametrize("speed", ["normal", "fast"])
def test_wing_strike_is_half_d_lands_at_half_a_second_and_cools_4_s(speed):
    g, v, (w,) = setup(speed=speed)
    f = g._f()
    place(w, FAR[0] + 2.1, FAR[1])
    settle(g, v, [w])
    hp = w.hp
    t0 = g.t
    g.command("v0", {"t": "wing"})
    assert v.wing_next == pytest.approx(t0 + 4.0 * f) and v.wing_due
    assert v.state == fvp.WING_STRIKE or g.t < v.wing_end
    while g.t < t0 + 0.5 * f - 0.051:
        hold_step(g, v, [w], 0.05)
        assert w.hp == hp  # not before the flare lands
    hold_step(g, v, [w], 0.1)
    assert hp - w.hp == pytest.approx(0.5 * D())  # 15.5 at L7
    while g.t < t0 + 4.0 * f - 0.06:
        g.command("v0", {"t": "wing"})  # cooling: nothing, the cooldown stays from the first press
        assert v.wing_next == pytest.approx(t0 + 4.0 * f) and not v.wing_due
        hold_step(g, v, [w], 0.1)
    hold_step(g, v, [w], 0.1)
    g.command("v0", {"t": "wing"})
    assert v.wing_due and v.wing_next > t0 + 4.0 * f


def test_wing_strike_halves_when_starving_and_a_sword_guards_x085():
    g, v, (w,) = setup()
    v.hp = 0.0
    place(w, FAR[0] + 2.0, FAR[1])
    settle(g, v, [w])
    hp = w.hp
    assert g.wing_press(v, "wing")
    for _ in range(12):
        hold_step(g, v, [w], 0.05)
    assert hp - w.hp == pytest.approx(0.5 * 0.5 * D())
    g, v, (w,) = setup()
    w.kind, w.w = fang.SOLDIER, "sword"
    w.hp = w.max = 50
    place(w, FAR[0] + 2.0, FAR[1])
    settle(g, v, [w])
    assert g.wing_press(v, "wing")
    for _ in range(12):
        hold_step(g, v, [w], 0.05)
    assert 50 - w.hp == pytest.approx(0.5 * D() * 0.85)


def test_wing_sweep_hits_every_foe_in_the_front_arc_within_2_2_m_and_cools_10_s():
    g, v, ws = setup(n=5)
    a, b, behind, far, edge = ws
    place(a, FAR[0] + 2.0, FAR[1])  # straight ahead
    place(b, FAR[0] + 0.3, FAR[1] + 2.1)  # 82 degrees left: in the arc
    place(behind, FAR[0] - 1.5, FAR[1])  # behind
    place(far, FAR[0], FAR[1] - 2.3)  # 2.3 m: no hit
    place(edge, FAR[0] + 1.2, FAR[1] - 1.8)  # 2.16 m ahead-right: in
    settle(g, v, ws)
    hp = {u.uid: u.hp for u in ws}
    t0 = g.t
    assert g.wing_press(v, "sweep")
    assert v.sweep_next == pytest.approx(t0 + 10.0) and v.wing_next == 0.0  # separate cooldowns
    assert v.wing_state == fvp.WING_SWEEP
    for _ in range(12):
        hold_step(g, v, ws, 0.05)
    lost = {u.uid: hp[u.uid] - u.hp for u in ws}
    assert lost[a.uid] == lost[b.uid] == lost[edge.uid] == pytest.approx(0.5 * D())
    assert lost[behind.uid] == 0 and lost[far.uid] == 0
    assert g.wing_press(v, "wing")  # strike and sweep may land in the same second
    assert not g.wing_press(v, "sweep")
    g.t = t0 + 10.0
    assert g.wing_press(v, "sweep")


def test_a_foe_at_2_3_m_takes_no_wing_hit_and_one_at_2_2_m_does():
    g, v, (w,) = setup()
    place(w, FAR[0] + 2.3, FAR[1])
    settle(g, v, [w])
    assert not g.wing_press(v, "wing") and not g.wing_press(v, "sweep") and v.wing_next == v.sweep_next == 0.0
    place(w, FAR[0] + 2.2, FAR[1])
    settle(g, v, [w])
    assert g.wing_press(v, "wing")


def test_a_wing_hit_reveals_the_vampire_to_the_one_it_hits_and_counts_a_kill():
    g, v, (w,) = setup()
    place(w, FAR[0] + 2.0, FAR[1])
    settle(g, v, [w])
    assert not g.revealed(w, v)
    w.hp = 10.0
    assert g.wing_press(v, "wing")
    for _ in range(12):
        hold_step(g, v, [w], 0.05)
    assert not w.alive and v.wing_kills == 1
    assert "1 taken with your wings" in g.wing_note()


# ------------------------------------------------------------------------------------------------ 3: what a wing may hit
def test_no_wing_damage_to_buildings_posted_archers_own_creatures_or_through_a_wall():
    g, v, (w,) = setup()
    cx, cy = FAR
    # a posted archer against the tower: never a wing foe
    s = w
    s.kind, s.w = fang.SOLDIER, "bow"
    bid = g.add_building(cx + 0.6, cy - 1.5, cx + 3.6, cy + 1.5, 8.2, kind="tower")
    g.buildings[bid].post, s.post = s.uid, bid
    place(s, cx + 2.1, cy)
    settle(g, v, [s])
    bhp = g.buildings[bid].hp
    assert not g.wing_press(v, "wing") and not g.wing_press(v, "sweep")
    assert v.wing_next == v.sweep_next == 0.0 and g.buildings[bid].hp == bhp and s.hp == s.max
    # an own (enchanted) creature in reach: never hit
    c = g.spawn(g.CREATURE, g.VAMPIRES_SIDE, cx - 0.5, cy + 2.0, sub="wolf")
    settle(g, v, [s])
    assert c not in g.wing_foes(v) and not g.wing_press(v, "sweep")
    # a human across one wall cell, 1.9 m away: blocked
    g2, v2, (t,) = setup()
    place(t, cx + 1.0, cy)
    place(v2, cx - 0.9, cy)
    g2.add_building(cx - 0.8, cy - 1.0, cx + 0.9, cy + 1.0, 2.5, kind="wall")
    settle(g2, v2, [t])
    assert t not in g2.wing_foes(v2) and not g2.wing_press(v2, "wing") and not g2.wing_press(v2, "sweep")
    assert v2.wing_next == v2.sweep_next == 0.0


# ------------------------------------------------------------------------------------------------ 4, 11: presses that do nothing
def _no_op(g, v, t, msg=None):
    before = (v.wing_next, v.sweep_next, list(v.wing_due), v.act)
    g.fx.clear()
    g.command("v0", msg or {"t": t})
    assert (v.wing_next, v.sweep_next, v.wing_due, v.act) == before
    return [e.get("why") for e in fx(g, "wingno")]


@pytest.mark.parametrize("t", ["wing", "sweep"])
def test_presses_that_do_nothing_start_no_cooldown(t):
    g, v, (w,) = setup()
    assert _no_op(g, v, t) == ["Nothing in wing reach (2.2 m)"]
    place(w, FAR[0] + 2.0, FAR[1])
    settle(g, v, [w])
    v.level = 6
    assert _no_op(g, v, t) == ["Your wings grow at level 7"]
    v.level = 7
    v.state = fvp.SLEEPING
    assert _no_op(g, v, t) == []
    v.state = 0
    g.wings = False  # a real match: the wings are off
    assert _no_op(g, v, t) == []
    g.wings = True
    if t == "wing":  # a spoofed target: silent (the sweep takes none)
        for bad in ("x", True, 999999, w.uid + 0.5, [w.uid], v.uid):
            assert _no_op(g, v, t, {"t": t, "tg": bad}) == []
    v.alive = False
    assert _no_op(g, v, t) == []


def test_a_spoofed_or_unseen_strike_target_does_nothing():
    g, v, (w, far) = setup(n=2)
    place(w, FAR[0] + 2.0, FAR[1])
    place(far, FAR[0] + 6.0, FAR[1])
    settle(g, v, [w, far])
    for tg in (far.uid, g.units[g.by_pid["h0"]].uid, "1", True):
        assert not g.wing_press(v, "wing", tg)
    assert v.wing_next == 0.0
    assert g.wing_press(v, "wing", w.uid)


def test_a_human_cannot_use_wings():
    g, v, (w,) = setup()
    h = g.units[g.by_pid["h0"]]
    place(h, FAR[0] + 2.0, FAR[1])
    settle(g, v, [w])
    g.command("h0", {"t": "wing"})
    g.command("h0", {"t": "sweep"})
    assert h.wing_next == h.sweep_next == 0.0 and not h.wing_due


# ------------------------------------------------------------------------------------------------ 10: channelling, busy hands
def _body(g, b, x, y):
    place(b, x, y)
    g.kill(b.uid)
    return b


@pytest.mark.parametrize("ch", ["feed", "ritual", "cover"])
def test_q_g_while_channelling_do_nothing_and_never_cut_the_ritual(ch):
    g, v, (w, b0) = setup(n=2)
    b = _body(g, b0, FAR[0] + 0.9, FAR[1])
    place(w, FAR[0] + 1.5, FAR[1] + 1.0)
    settle(g, v, [w])
    v.act = (ch, b.uid, g.t + 100.0, g.t) if ch == "ritual" else (ch, b.uid, g.t + 100.0)
    for t in ("wing", "sweep"):
        assert _no_op(g, v, t) == ["Channelling: no wings (a move stops it)"]
    assert v.act[0] == ch  # the press never breaks the channel (the ritual share is not cut)


def test_q_g_while_dragging_do_nothing_say_so_and_keep_the_body():
    g, v, (w, b0) = setup(n=2)
    b = _body(g, b0, FAR[0] + 0.9, FAR[1])
    place(w, FAR[0] - 1.0, FAR[1] + 1.0)
    settle(g, v, [w])
    v.act = ("drag", b.uid, g.t)
    for t in ("wing", "sweep"):
        assert _no_op(g, v, t) == ["Drop the body to use your wings (coming)"]
    assert v.act[0] == "drag" and v.act[1] == b.uid


# ------------------------------------------------------------------------------------------------ 12: the wing guard
def guard_setup(level=7, seed=1):
    """An L7 vampire facing east, a sword soldier 1.5 m behind it (180 degrees), the dmg log on."""
    g, v, (s, spare) = setup(level=level, n=2, seed=seed)
    g.spare = spare
    s.kind, s.w = fang.SOLDIER, "sword"
    s.hp = s.max = 50
    place(s, FAR[0] - 1.5, FAR[1])
    settle(g, v, [s])
    g.dmg_log = []
    g.fx.clear()
    return g, v, s


class Roll:
    def __init__(self, x):
        self.x, self.n = x, 0

    def __call__(self):
        self.n += 1
        return self.x


def test_a_rear_blow_on_a_passing_roll_does_0_rests_the_guard_and_a_second_lands():
    g, v, s = guard_setup()
    g.rng.random = roll = Roll(0.74)
    hp = v.hp
    seen = dict(g.reveals.get(s.uid, {}))
    g.hurt(v, 6.0, s)
    assert roll.n == 1 and v.hp == hp and v.parried == 1 and v.hits_taken == 0  # no count_hit
    assert v.guard_t == pytest.approx(g.t + 6.0) and g.dmg_log[-1][5] == 0 and g.dmg_log[-1][1] == s.uid
    assert g.reveals.get(s.uid, {}) == seen and s.hp == s.max  # block only: no reveal, no counter-blow
    assert [e["n"] for e in fx(g, "parry")] == [g.name_of(s.uid)]
    assert v.wing_state in (fvp.WING_GUARD_L, fvp.WING_GUARD_R)
    g.hurt(v, 6.0, s)  # within 6 s: the guard rests, no roll
    assert roll.n == 1 and v.hp == pytest.approx(hp - 6.0) and v.hits_taken == 1
    g.t = v.guard_t
    g.hurt(v, 6.0, s)
    assert roll.n == 2 and v.hp == pytest.approx(hp - 6.0)


def test_a_rear_blow_on_a_failing_roll_lands_and_the_guard_stays_ready():
    g, v, s = guard_setup()
    g.rng.random = roll = Roll(0.76)
    hp = v.hp
    g.hurt(v, 6.0, s)
    assert roll.n == 1 and v.hp == pytest.approx(hp - 6.0) and v.parried == 0 and v.guard_t == 0.0
    g.hurt(v, 6.0, s)
    assert roll.n == 2  # still ready: the next rear blow rolls again


def test_the_guard_turns_about_three_in_four_on_a_seeded_rng():
    g, v, s = guard_setup()
    g.rng = random.Random(7)
    turned = 0
    for _ in range(1000):
        v.guard_t = 0.0
        hp = v.hp
        g.hurt(v, 0.001, s)
        turned += v.hp == hp
    assert 0.70 <= turned / 1000 <= 0.80


def _lands_without_a_draw(g, v, s, dmg=6.0, ranged=False):
    state = g.rng.getstate()
    hp = v.hp
    g.hurt(v, dmg, s, ranged=ranged)
    assert g.rng.getstate() == state  # no draw when any other condition fails
    assert v.hp == pytest.approx(hp - dmg) and v.parried == 0


def test_no_roll_and_a_full_blow_when_any_other_guard_condition_fails():
    g, v, s = guard_setup()
    place(s, FAR[0] - 0.5, FAR[1] + 1.4)  # 109 degrees off the facing: not the rear arc
    _lands_without_a_draw(g, v, s)
    place(s, FAR[0] - 1.5, FAR[1])
    _lands_without_a_draw(g, v, s, ranged=True)  # an arrow from behind
    w = next(u for u in g.units.values() if u.kind == fang.HERO)
    place(w, FAR[0] + 1.5, FAR[1] + 30)
    v.target = w.uid  # a living claw target (the facing turns to it, s still well behind)
    v.a = 0.0
    w.y = FAR[1]
    _lands_without_a_draw(g, v, s)
    v.target = None
    b = _body(g, g.spare, FAR[0] + 0.9, FAR[1])
    for ch in ("feed", "ritual", "cover"):
        v.act = (ch, b.uid, g.t + 10.0, g.t)
        _lands_without_a_draw(g, v, s)  # channelling (a rear blow during a feed lands)
    v.act = None
    v.state = fvp.SLEEPING
    _lands_without_a_draw(g, v, s)
    v.state = 0
    v.level = 6
    _lands_without_a_draw(g, v, s)
    v.level = 7
    g.wings = False
    _lands_without_a_draw(g, v, s)
    g.wings = True
    v.guard_t = g.t + 1.0
    _lands_without_a_draw(g, v, s)


def test_the_guard_works_while_dragging_facing_the_body():
    g, v, s = guard_setup()
    b = _body(g, g.spare, FAR[0] + 0.9, FAR[1])
    v.act = ("drag", b.uid, g.t)
    g.rng.random = roll = Roll(0.0)
    hp = v.hp
    g.hurt(v, 6.0, s)  # s behind, the body ahead: turned
    assert roll.n == 1 and v.hp == hp and v.parried == 1


def test_facing_rule_per_state():
    g, v, s = guard_setup()
    v.a = 33.0
    assert g.facing(v) == 33.0  # nothing held, no target: the last move direction
    b = _body(g, g.spare, FAR[0], FAR[1] + 0.9)
    for ch in ("feed", "drag", "cover"):
        v.act = (ch, b.uid, g.t + 5.0)
        assert g.facing(v) == pytest.approx(90.0)  # toward the held body
    v.act = None
    v.target = s.uid
    assert abs(fvp._ang(g.facing(v) - 180.0)) < 1e-6  # toward the claw target
    v.target = None
    assert g.facing(v) == 33.0


def test_a_rear_blow_through_the_real_strike_path_is_turned_and_the_parry_tells_the_vampire():
    g, v, s = guard_setup()
    g.rng.random = Roll(0.5)
    s.target, s.next_strike = v.uid, g.t
    hp = v.hp
    hold_step(g, v, [s], 0.05)
    assert v.hp == pytest.approx(hp, abs=0.01) and v.parried == 1  # only blood drain
    (e,) = fx(g, "parry")
    assert e["to"] == "v0" and e["side"] == fang.VAMPIRES and e["n"]


def test_the_attacker_hears_of_the_parry_only_if_his_side_sees_the_vampire():
    g, v, s = guard_setup()
    h = g.units[g.by_pid["h0"]]
    place(h, FAR[0] - 1.5, FAR[1])
    g.rng.random = Roll(0.0)
    g.seen[fang.HUMANS].discard(v.uid)
    g.hurt(v, 8.0, h)
    assert not fx(g, "parried")
    v.guard_t = 0.0
    g.seen[fang.HUMANS].add(v.uid)
    g.hurt(v, 8.0, h)
    assert [e["to"] for e in fx(g, "parried")] == ["h0"]


def test_wing_lines_in_the_summary():
    g, v, s = guard_setup()
    assert g.wing_note() == "" and g.wing_coach() == []
    v.parried, v.wing_kills = 1, 3
    assert g.wing_note() == " · 3 taken with your wings · 1 blow turned by your wings" and g.wing_coach() == []
    v.parried = 2
    assert g.wing_coach() == ["2 blows from behind were turned by its wings"]


def test_the_view_carries_the_wing_tiles_only_with_the_wings_on():
    g, v, s = guard_setup()
    me = g.view("v0")["me"]
    assert me["wings"] == [0.0, 0.0, 1] and g.static("v0")["wings"] == 1
    v.target = s.uid
    assert g.view("v0")["me"]["wings"][2] == 0  # claws busy: the guard tile greys
    g.wings = False
    assert "wings" not in g.view("v0")["me"] and "wings" not in g.static("v0")


def test_max_load_tick_with_3_l7_vampires_pressing_the_wings_on_every_cooldown():
    """cto W4 WC2: the T1 max load (12 bots thinking, night) with the wings on and 3 L7 vampires each kept 1.2 m west of
    a villager, facing it, pressing strike and sweep every tick (a press lands whenever its cooldown is up). The timed
    work is the presses + step(). Budget (T1): median <= 10 ms on a Pi 5, asserted at 2x. On the Mac (often loaded by
    other sessions) the wings' own cost is checked against the same match with the wings off, runs interleaved."""
    from arcade.tests.test_fang import max_load
    from arcade.tests.timing import cpu_ms
    import statistics

    def run(wings):
        g = max_load()
        g.wings = wings
        vs = [u for u in g._players() if u.kind == fang.VAMPIRE][:3]
        for v in vs:
            v.level, v.max = fvp.WING_LEVEL, g.vampire_max(fvp.WING_LEVEL)
            v.hp = v.max
        hits = [0]

        def tick():
            for v in vs:
                hits[0] += g.wing_press(v, "wing") + g.wing_press(v, "sweep")
            g.step(1 / g.TICK)
        ms = []
        for _ in range(40):
            for v in vs:  # outside the timing: keep each vampire on a live villager (the presses always have a foe)
                hs = [u for u in g.units.values() if u.alive and u.kind in (fang.VILLAGER, fang.SOLDIER)]
                h = min(hs, key=lambda u: (u.x - v.x) ** 2 + (u.y - v.y) ** 2)
                place(v, h.x - 1.2, h.y)
                v.a = 0.0
            ms.append(cpu_ms(tick))
        return ms, hits[0], g
    on, off = [], []
    for _ in range(3):
        on.append(run(True))
        off.append(run(False))
    med = statistics.median(min(c) for c in zip(*(r[0] for r in on)))
    base = statistics.median(min(c) for c in zip(*(r[0] for r in off)))
    hits, g = on[-1][1], on[-1][2]
    print(f"\nfang wings max-load tick (3 L7 vampires pressing): median {med:.2f} ms (wings off {base:.2f} ms), "
          f"good presses {hits}, units {len(g.units)}; budget Pi 10 ms")
    assert g.phase == "night" and g.wings and off[-1][1] == 0
    assert hits >= 3 * 2  # every vampire's strike and sweep landed at least once (the wing path ran)
    assert med <= 20.0  # 2x the Pi budget
    assert med <= base * 1.5 + 1.0  # the wings add little to the T1 tick (loose: a loaded Mac is noisy)

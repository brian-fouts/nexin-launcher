"""Skimmer power-ups mode, step 2 (docs/arcade/skimmer-skirmish.md "power-ups mode", feedback 140fa5ba; tech PW1-PW25):
the rules, the spots, movement under a boost and in a well, what each player is told, and nothing at all with the option
off."""
import json
import math
import os
import random
import statistics
import time

import pytest

from arcade import catalog
from arcade.games import skimmer as sk
from arcade.games.skimmer_maps import FOUR_WAY, FOUR_WAY_3, POWER_SPOTS, TILE
from arcade.tests.test_skimmer import TRACE_FRONT, far, fill_bolts, fill_specials, game

DT = sk.DT
P = sk.POWER
Y = 9.5 * TILE  # the Courtyard's row 9: open from wall to wall


def pgame(ships=2, **settings):
    """Power-ups on, one person a ship ("a", "b", ...), teams in turn, live and unshielded, no pads on the dev arena."""
    g = game(powerups=True, **settings)
    for i in range(ships):
        assert g.seat(chr(97 + i), f"P{i}", i % g.nteams)
    g.begin()
    for s in g.skiffs.values():
        s.shield = 0.0
    return g


def duel(**settings):
    g = pgame(**settings)
    a, b = g.skiffs["a"], g.skiffs["b"]
    a.x, a.y, b.x, b.y = 200.0, Y, 1300.0, Y
    return g, a, b


def give(g, s, *kinds):
    for k in kinds:
        n, last = len(g.events), g.ev_id
        g._pw_few, keep, g.pads = False, g.pads, [{"x": s.x, "y": s.y, "r": 24, "kind": k, "at": None}]
        g._pw_take(s, g.pads[0], 0)
        g.pads = keep
        del g.events[n:]
        g.ev_id = last


def press(g, s, special=None, to=None, **msg):
    """One right click, with `special` selected first."""
    if special:
        g.command(s.pid, {"special": special})
    s.pressed = getattr(s, "pressed", 0)
    if s.pages.get(None, [None, None])[1] is None:
        g.command(s.pid, {"n2": s.pressed})  # the first count heard only sets it
    s.pressed += 1
    x, y = to or (s.x + 100, s.y)
    g.command(s.pid, {"n2": s.pressed, "ax": x, "ay": y, **msg})


def run(g, n, each=None):
    for i in range(n):
        if each:
            each(i)
        g.step(DT)


def zone(g, s, kind, x, y):
    """A cloud or a well of `s`'s at (x, y), as its canister leaves it."""
    g._pw_open({"k": kind, "o": s.pid, "tm": s.side}, x, y)
    return (g.clouds if kind == "gas" else g.wells)[-1]


def kinds(g):
    return [e["k"] for _i, _t, e, _to in g.events]


# ------------------------------------------------------------------------------- the option
def test_only_a_real_true_turns_it_on():
    for bad in ("true", "True", 1, 1.0, None, [], [True], {}, "on", False):
        assert "powerups" not in sk.settings_ok({"powerups": bad}), bad
        assert not sk.Game({"powerups": bad}, random.Random(1)).power
    assert sk.settings_ok({"powerups": True})["powerups"] is True
    assert "powerups" not in sk.settings_ok({}) and "powerups" not in sk.SCHEMA_DEFAULTS
    row = next(f for f in catalog.GAMES["skimmer-skirmish"].schema if f["key"] == "powerups")
    assert row["type"] == "boolean" and row["default"] is False


OFF_VIEW = {"t", "score", "s", "b", "r", "w", "g", "d", "fl", "board", "ev", "bv", "me"}
OFF_ME = {"id", "tm", "alive", "rs", "hp", "mana", "k", "d", "c", "fl", "seq", "vx", "vy", "x", "y", "base", "sh", "sp", "ch",
          "rf"}
OFF_STATIC = {"arena", "blurb", "tile", "grid", "w", "h", "stands", "base_zone", "capture_r", "screen", "teams", "phys",
              "mana_max", "bolt_mana", "bolt_cd", "bolt_speed", "shot_marks", "hp", "respawn", "causes", "skill", "specials",
              "special_ids", "ric_speed", "seeker_speed", "grenade_speed", "mode", "kill_limit", "neutral", "obelisks",
              "portal_cd"}


@pytest.mark.parametrize("mode", ["capture the flag", "switches", "deathmatch"])
def test_off_means_off(mode, monkeypatch):
    """PW23: no power-up function runs, and view and static have the normal game's keys. (That every value is the same
    too: arcade.tools.skimmer_view_hash on both versions.)"""
    def never(*_a, **_k):
        raise AssertionError("a power-up function ran with the option off")
    names = [n for n in vars(sk.Game) if n.startswith("_pw_")]
    assert len(names) > 15
    for n in names:
        monkeypatch.setattr(sk.Game, n, never)
    monkeypatch.setattr(sk, "Powers", never)
    g = sk.Game({"mode": mode}, random.Random(3))
    g.seat("p", "Pat", 0)
    for i in range(1, 12):
        g.add_bot(i % 2)
    g.begin()
    extra = {"switches": {"ob", "ht"}, "deathmatch": {"kl"}}.get(mode, set())
    for k in range(450):
        g.command("p", {"mx": 1, "fire": 1, "fire2": 1, "n2": k // 9, "special": "emp" if k % 50 else "seeker"})
        g.step(DT)
        if k % 10 == 9:
            for pid in (*g.skiffs, None):
                v = g.view(pid, 0)
                assert OFF_VIEW - set(v) <= {"me"} and set(v) - OFF_VIEW <= extra
                assert set(v.get("me", ())) - OFF_ME <= {"cause", "dn"}
                assert not any({"ar", "ds"} & set(p) for p in v["s"])
    assert set(g.static()) - {"hold_t", "switch_names"} == OFF_STATIC
    assert g.static()["causes"] is sk.CAUSES and g.skiffs["p"].special == "seeker" and g.weapons is sk.WEAPONS


def test_the_normal_games_tables_are_not_extended():
    """PW13: they go out in `static`, size ch / rf and the balance math."""
    assert sk.SPECIAL_IDS == ["ricochet", "seeker", "grenade"] and sk.WEAPONS == ["bolt", *sk.SPECIAL_IDS]
    assert set(sk.CAUSES) == set(sk.WEAPONS) and not set(sk.TIMED) & set(sk.SPECIALS)
    g, a, _b = duel()
    st = g.static()
    assert st["special_ids"] == sk.SPECIAL_IDS and set(st["causes"]) == {*sk.CAUSES, "gas"}
    assert st["pw"]["ids"] == ["speed", "armor", "health", "emp", "gas", "gravity"] and st["pw"]["n"] is P
    json.dumps(st)
    assert len(g.view("a")["me"]["ch"]) == 3
    g.result = "over"
    assert ["k_gas", "Gas kills"] in g.summary()["cols"]
    off = game()
    off.seat("a", "A", 0)
    off.result = "over"
    assert not any(c[0] == "k_gas" for c in off.summary()["cols"])


# ------------------------------------------------------------------------------- boosts
def test_the_numbers():
    """The plan's table, in ticks."""
    assert all(P[k]["time"] == 900 for k in P) and sk.POWER_IDS == ["speed", "armor", "health", "emp", "gas", "gravity"]
    assert (P["speed"]["factor"], P["armor"]["hull"], P["health"]["hull"], P["health"]["every"]) == (1.6, 50, 50, 3)
    e, c, w = P["emp"], P["gas"], P["gravity"]
    assert (e["radius"], e["off"], e["max"], e["regen"], e["speed"]) == (64, 150, 1, 240, 400)
    assert (c["radius"], c["life"], c["dmg"], c["every"], c["max"], c["regen"]) == (80, 150, 4, 6, 2, 240)
    assert (w["radius"], w["arm"], w["life"], w["max"], w["regen"]) == (160, 8, 90, 2, 240)
    p = sk.SKIMMER_PHYS
    assert (p["boost"], p["pull_radius"], p["pull_centre"], p["pull_rim"]) == (1.6, 160, 200, 40)
    fastest = p["speed"] * p["boost"] + p["carry"] + p["pull_centre"]
    assert fastest <= p["cap"] and p["cap"] / 30 == 16


def test_speed_boost_is_1_6_times_for_900_moves():
    g, a, _b = duel()
    a.x = 60.0
    give(g, a, "speed")
    assert g.speed_of(a) == pytest.approx(153.6)
    a.carry = 1
    assert g.speed_of(a) == pytest.approx(84.48)
    a.carry = None
    steps = []
    for _ in range(903):
        a.x, x0 = 60.0, 60.0
        g.command("a", {"mx": 1})
        g.step(DT)
        steps.append(a.x - x0)
    assert sum(1 for d in steps if d == pytest.approx(5.12)) == 900 and steps[899:901] == pytest.approx([5.12, 3.2])


def test_a_boosted_carrier_creeps_up_a_belt_and_gets_no_hint_that_it_cannot():
    g, a, _b = duel(arena="Ley Crossing")
    a.x, a.y, a.carry = 500.0, 8.5 * TILE, 1
    g.flags[1].update(state="carried", pid="a", by=0)
    give(g, a, "speed")
    run(g, 5, lambda _i: g.command("a", {"mx": -1}))
    assert a.vx == pytest.approx(56 - 84.48) and not a.hinted
    a.pw.boost = 0
    run(g, 5, lambda _i: g.command("a", {"mx": -1}))
    assert a.vx == pytest.approx(56 - 52.8) and "current" in a.hinted


def test_armor_takes_50_then_the_hull():
    g, a, b = duel()
    give(g, b, "armor")
    g.damage(b, 34, a, "ricochet")
    assert b.hp == 100 and b.pw.armor == 16
    g.damage(b, 34, a, "ricochet")
    assert b.hp == 82 and b.pw.armor == 0 and b.pw.armor_t == 0
    give(g, b, "armor")
    run(g, 899)
    assert b.pw.armor == 50
    run(g, 1)
    assert b.pw.armor == 0
    g.damage(b, 12, a, "bolt")
    assert b.hp == 70


@pytest.mark.parametrize("armor", [50, 0.5])
def test_a_direct_grenade_kills_through_armor_and_its_shrapnel_does_not_pass(armor):
    """Owner: "grenade still instant kill"."""
    g, a, b = duel()
    give(g, b, "armor")
    b.pw.armor = armor
    b.x = a.x + 100
    press(g, a, "grenade", (b.x, b.y))
    a.charges["grenade"] = 1
    run(g, 40)
    assert not b.alive and b.cause["w"] == "grenade" and a.kills == 1 and "gv" not in b.cause
    # a miss close by: shrapnel, which armor takes
    g, a, b = duel()
    give(g, b, "armor")
    g._burst({"o": "a", "tm": 0, "a": 0.0}, b.x - 40, b.y)
    assert b.alive and b.hp == 100 and b.pw.armor == pytest.approx(50 - g.piece_damage(28))


def test_the_spawn_shield_still_wards_a_direct_grenade():
    g, a, b = duel()
    b.shield = 3.0
    g._burst({"o": "a", "tm": 0, "a": 0.0}, b.x, b.y)
    assert b.alive and b.hp == 100


def test_health_gives_whole_points_50_at_most_never_past_a_full_hull():
    g, _a, b = duel()
    b.hp = 20
    give(g, b, "health")
    seen = []
    run(g, 150, lambda _i: seen.append(b.hp))
    seen.append(b.hp)
    assert b.hp == 70 and all(isinstance(h, int) for h in seen) and set(map(lambda q: q[1] - q[0], zip(seen, seen[1:]))) == {0, 1}
    assert seen[31] - seen[1] == 10  # 10 a second
    run(g, 200)
    assert b.hp == 70 and b.pw.heal == 0 and b.pw.heal_t == 0
    b.hp = 97
    give(g, b, "health")
    run(g, 60)
    assert b.hp == 100 and b.pw.heal == 47  # it waits at a full hull
    b.hp = 60
    run(g, 60)
    assert b.hp == 80
    b.hp = 100
    run(g, 780)
    b.hp = 50
    run(g, 30)
    assert b.hp == 50  # what is left after 30 s is gone
    b.hp = 99.5
    give(g, b, "health")
    run(g, 5)
    assert b.hp == 100


# ------------------------------------------------------------------------------- charges, the cycle, expiry
def shots(g, s, ticks, kind):
    """Presses every tick for `ticks`: the ticks a shot left on."""
    out = []
    for i in range(ticks):
        press(g, s, kind if i == 0 else None)
        ids = g.pid_seq
        g.step(DT)
        if any(e["k"] in ("emp", "toss") and t == g.tick for _i, t, e, _to in g.events) and g.pid_seq > ids:
            out.append(i)
    return out


@pytest.mark.parametrize("kind", ["gas", "gravity"])
def test_gas_and_gravity_start_with_two_and_get_five_uses(kind):
    g, a, _b = duel()
    give(g, a, kind)
    got = shots(g, a, 960, kind)
    assert len(got) == 5 and got[:2] == [0, 1] and got[2] == 240 and max(got) < 900


def test_emp_shots_are_8_s_apart_over_repicks_and_deaths():
    """PW11: so one holder disables a ship for at most 20 of 30 s."""
    g, a, b = duel()
    a.x, b.x = 400.0, 560.0
    a.hp = b.hp = 10 ** 6
    fired, off = [], []
    give(g, a, "emp")
    for i in range(2400):
        if i % 97 == 0 and a.alive:
            give(g, a, "emp")  # again and again
        if i == 1000:
            g._kill(a, None, "bolt")
        if i == 1100:
            g._spawn(a)
            a.x, a.y, a.shield = 400.0, Y, 0.0
            give(g, a, "emp")
        if a.alive:
            press(g, a, "emp" if a.special != "emp" else None, (b.x, b.y))
        n = kinds(g).count("emp")
        last = g.ev_id
        g.step(DT)
        if any(e["k"] == "emp" and i_ > last for i_, _t, e, _to in g.events):
            fired.append(g.tick)
        off.append(b.pw.off > 0)
        assert n <= 2
    gaps = [q - p for p, q in zip(fired, fired[1:])]
    assert len(fired) >= 8 and min(gaps) >= 240
    worst = max(sum(off[i:i + 900]) for i in range(0, len(off) - 900, 5))
    assert 450 < worst <= 600


def test_a_new_weapon_is_not_selected_and_only_held_ones_can_be():
    g, a, _b = duel()
    g.command("a", {"special": "gas"})
    assert a.special == "ricochet"  # not held: refused
    a.pw.lock = 0
    g.command("a", {"special": "seeker"})
    give(g, a, "gas")
    assert a.special == "seeker" and g.view("a")["me"]["sp"] == "seeker"
    g.command("a", {"special": "gas"})
    assert a.special == "gas" and g.view("a")["me"]["sp"] == "gas"
    for bad in ("speed", "armor", "", None, 3, ["gas"]):
        g.command("a", {"special": bad})
        assert a.special == "gas"
    press(g, a)
    g.step(DT)
    assert [c["k"] for c in g.cans] == ["gas"] and a.pw.timed["gas"][0] == 1


def test_a_held_button_fires_a_timed_weapon_once():
    g, a, _b = duel()
    give(g, a, "gas")
    g.command("a", {"special": "gas"})
    run(g, 30, lambda _i: g.command("a", {"fire2": 1, "ax": 400, "ay": Y}))
    assert len(g.cans) == 1


@pytest.mark.parametrize("kind", sk.TIMED)
def test_running_out_in_the_tick_of_a_press_a_held_button_a_selection_and_a_death(kind):
    """PW13, PW15: no KeyError, back to the special before it, and nothing meant for it fires that special."""
    for what in ("press", "hold", "select", "death", "late press", "late hold", "refused"):
        for before in (3, 2, 1, 0):  # ticks left when it happens
            g, a, b = duel()
            g.command("a", {"special": "seeker"})
            a.charges = {k: 2 for k in sk.SPECIAL_IDS}
            give(g, a, kind)
            if what != "select":
                g.command("a", {"special": kind})
            a.pw.timed[kind][2] = max(1, before)
            a.pw.timed[kind][0] = 0 if what != "press" else 1
            g.command("a", {"n2": 0})
            if before == 0:
                g.step(DT)
                assert a.special == "seeker"
            if what == "press":
                for n in (1, 2, 3):
                    g.command("a", {"n2": n, "fire2": 1})
            elif what == "hold":
                g.command("a", {"n2": 1, "fire2": 1})
            elif what == "select":
                g.command("a", {"special": kind})
            elif what == "death":
                g.command("a", {"n2": 3, "fire2": 1})
                g._kill(a, b, "bolt")
                assert a.special == "seeker" and not a.pw.timed
            run(g, 3, lambda _i: g.command("a", {"n2": 3, "fire2": 1}) if what in ("press", "hold") else None)
            assert a.special == ("seeker") and kind not in a.pw.timed
            if what == "late press":
                g.command("a", {"n2": 2})
            elif what == "late hold":
                g.command("a", {"n2": 1, "fire2": 1})
            elif what == "refused":
                a.pw.lock = 0
                g.command("a", {"special": kind})  # sent before the page knew
                g.command("a", {"n2": 1, "fire2": 1})
            held = what in ("press", "hold", "late hold", "refused")
            run(g, 30, lambda _i: g.command("a", {"fire2": held}))
            assert not g.wisps and a.charges["seeker"] == (2 if a.alive else 0), (what, before)
            if a.alive:  # let go and pressed again: the missile, as ever
                g.command("a", {"fire2": 0})
                g.command("a", {"fire2": 1, "n2": 9})
                g.step(DT)
                assert len(g.wisps) == 1, (what, before)


def test_a_new_selection_ends_the_wait_after_running_out():
    g, a, _b = duel()
    a.charges["seeker"] = 2
    give(g, a, "gas")
    g.command("a", {"special": "gas"})
    a.pw.timed["gas"][2] = 1
    g.step(DT)
    press(g, a)
    assert not a.taps
    press(g, a, "seeker")
    g.step(DT)
    assert len(g.wisps) == 1


def test_it_returns_to_the_special_before_through_other_timed_ones():
    g, a, _b = duel()
    give(g, a, "emp", "gas")
    for sp in ("grenade", "emp", "gas"):
        g.command("a", {"special": sp})
    a.pw.timed["gas"][2] = 1
    g.step(DT)
    assert a.special == "grenade" and "emp" in a.pw.timed


def test_a_bot_holding_a_timed_weapon_never_breaks_the_match():
    """Whatever it has selected when a timed weapon comes, runs out or is lost."""
    g = game(powerups=True)
    for i in range(6):
        g.add_bot(i % 2)
    g.begin()
    for k in range(900):
        for s in g.skiffs.values():
            if s.alive and k % 60 == 0:
                give(g, s, *sk.POWER_IDS)
                s.charges = {q: 2 for q in sk.SPECIAL_IDS}
                s.special = sk.TIMED[(k // 60) % 3]
                s.pw.timed[s.special][2] = 1 + k % 7
        g.step(DT)
    assert g.tick == 900


def test_several_at_once_run_on_their_own_timers_and_the_same_one_starts_over():
    g, a, _b = duel()
    give(g, a, *sk.POWER_IDS)
    run(g, 100)
    give(g, a, "speed", "gas")
    a.pw.armor = 10
    give(g, a, "armor")
    q = a.pw
    assert (q.boost, q.armor, q.armor_t, q.timed["gas"][2], q.timed["gravity"][2], q.heal_t) == (900, 50, 900, 900, 800, 800)


def test_death_takes_everything_and_a_new_life_starts_clean():
    g, a, b = duel()
    give(g, a, *sk.POWER_IDS)
    a.pw.off = 90
    g._kill(a, b, "bolt")
    q = a.pw
    assert not (q.boost or q.armor or q.armor_t or q.heal or q.heal_t or q.off or q.timed)
    assert g.view("a")["me"]["pw"] == {}


# ------------------------------------------------------------------------------- EMP
def emp_at(g, a, x, y):
    give(g, a, "emp")
    a.pw.emp_at = -999
    a.pw.timed["emp"][0] = 1
    press(g, a, "emp", (x, y))


def test_emp_disables_enemies_within_64_px_of_the_hit_and_does_no_damage():
    g = pgame(8)
    a, b, c, d, e, f, x, h = (g.skiffs[p] for p in "abcdefgh")  # a, c, e, x: team 0
    a.x, a.y = 400.0, Y
    b.x, b.y = 560.0, Y  # hit
    hit_x = b.x - 15
    d.x, d.y = hit_x, Y + 64 + 12 - 0.5  # its hull just inside
    f.x, f.y = hit_x, Y - 64 - 12 - 0.5  # just outside
    c.x, c.y = 580.0, Y + 30  # a team mate in the middle of it
    h.x, h.y, h.shield = 590.0, Y - 20, 3.0
    h.home = g.arena.stand[1] = (h.x, h.y)
    e.x = x.x = 1200.0
    emp_at(g, a, b.x, b.y)
    run(g, 14)
    assert b.pw.off and d.pw.off and not f.pw.off and not c.pw.off and not a.pw.off and not h.pw.off
    assert {s.hp for s in g.skiffs.values()} == {100} and not g.emps
    ev = [q for _i, _t, q, _to in g.events if q["k"] == "emph"]
    assert len(ev) == 1 and ev[0]["pid"] == "a" and ev[0]["tm"] == 0


def test_emp_on_a_wall_reaches_round_it_not_through_it_and_an_ally_blocks_it():
    g, a, b = duel()
    wall = 10.5 * TILE + 3  # the Courtyard's bar at column 10, its east face
    a.x, a.y = 480.0, 6 * TILE
    b.x, b.y = wall + 20, 6 * TILE + 60
    emp_at(g, a, wall, a.y)
    run(g, 14)
    assert b.pw.off
    g, a, b = duel()
    a.x, a.y = 480.0, 6 * TILE
    b.x, b.y = wall - 26, 6 * TILE  # behind the wall
    emp_at(g, a, wall, a.y)
    run(g, 14)
    assert not b.pw.off and "emph" in kinds(g)
    g = pgame(3)
    a, b, c = (g.skiffs[p] for p in "abc")
    a.x, a.y, c.x, c.y, b.x, b.y = 400.0, Y, 500.0, Y, 700.0, Y
    emp_at(g, a, b.x, b.y)
    run(g, 25)
    assert not b.pw.off and not c.pw.off and "emph" in kinds(g)


def test_emp_range_and_bounce_are_the_missiles():
    g, a, b = duel()
    a.aspect = 0.5
    g2, a2, b2 = duel()
    a2.aspect = 0.5
    a.x = a2.x = 200.0
    emp_at(g, a, 900, Y)
    a2.charges["seeker"] = 1
    press(g2, a2, "seeker", (900, Y))
    ends = []
    for q, lst in ((g, "emps"), (g2, "wisps")):
        x = 0
        for _ in range(80):
            q.step(DT)
            if getattr(q, lst):
                x = getattr(q, lst)[0]["x"]
        ends.append(x)
    assert ends[0] == ends[1] > 500 and "emph" not in kinds(g)  # out of range in the open: nothing


def test_a_disabled_ship_fires_nothing_for_5_s_and_does_all_the_rest():
    g, a, b = duel()
    a.x = 400.0
    a.charges = {k: 1 for k in sk.SPECIAL_IDS}
    give(g, a, "gas")
    a.mana, a.pw.off = 0.0, 150
    x0 = a.x
    n = 0
    for i in range(150):
        n += 1
        g.command("a", {"mx": 1 if i < 20 else 0, "fire": 1, "fire2": 1, "n1": n, "n2": n, "aa": 0.0, "ax": 900, "ay": Y,
                        "special": ("gas", "seeker")[i % 2]})
        g.step(DT)
        assert g.projectiles() == 0 and not a.shots
    assert a.pw.off == 0 and a.x > x0 + 60  # it flew, over a hundred presses came to nothing
    assert a.mana == 100 and a.refill["seeker"] > 4.9  # energy and charges ran on
    g.command("a", {})
    g.step(DT)
    assert g.projectiles() == 0  # none of them fires late
    # a fresh hold after it: as many lasers as any
    counts = []
    for s in (a, b):
        s.x, s.y, s.mana, s.cd = 700.0, Y, 100, 0
        s.shots = 0
        run(g, 30, lambda _i: g.command(s.pid, {"fire": 1, "aa": math.pi / 2, "ax": s.x, "ay": s.y + 50}))
        g.command(s.pid, {})
        counts.append(s.shots)
    assert counts[0] == counts[1] >= 4


def test_disabled_a_held_missile_button_works_again_after_it():
    g, a, _b = duel()
    a.charges["seeker"] = 2
    g.command("a", {"special": "seeker"})
    a.pw.off = 20
    run(g, 20, lambda _i: g.command("a", {"fire2": 1}))
    assert not g.wisps
    run(g, 1, lambda _i: g.command("a", {"fire2": 1}))
    assert len(g.wisps) == 1


def test_disabled_you_still_take_flags_drop_them_capture_claim_and_pick_up():
    g, a, b = duel()
    b.x, b.y = 700.0, 48.0
    a.pw.off = 10 ** 4
    a.x, a.y = g.arena.stand[1]
    g.step(DT)
    assert a.carry == 1
    g.command("a", {"drop": 1})
    g.step(DT)
    assert a.carry is None
    g._home(g.flags[1])
    g.step(DT)
    assert a.carry == 1
    a.x, a.y = g.arena.stand[0]
    g.step(DT)
    assert g.score[0] == 1
    g.flags[0].update(state="dropped", x=600.0, y=Y, wait=0, timer=9)
    a.x, a.y = 600.0, Y
    g.step(DT)
    assert g.flags[0]["state"] == "home" and a.returns == 1
    g.pads = [{"x": a.x, "y": a.y, "r": 24, "kind": "speed", "at": None}]
    g.step(DT)
    assert a.pw.boost == 900 and a.pw.off
    g, a, b = duel(arena="Ley Crossing", mode="switches")
    a.pw.off = 10 ** 4
    a.x, a.y = g.obelisks[0]["x"], g.obelisks[0]["y"]
    b.x, b.y = 6 * TILE, 27 * TILE
    run(g, 32)
    assert g.obelisks[0]["own"] == 0


def test_a_second_hit_starts_the_5_s_again():
    g, a, b = duel()
    b.pw.off = 30
    g._pw_burst({"tm": 0, "o": "a"}, b.x, b.y, b, a)
    assert b.pw.off == 150


# ------------------------------------------------------------------------------- gas
def test_the_whole_cloud_is_100_and_flying_through_at_most_36():
    g, a, b = duel()
    zone(g, a, "gas", b.x, b.y)
    run(g, 150)
    assert not b.alive and b.cause["w"] == "gas" and a.kills == 1 and a.kills_by["gas"] == 1 and not g.clouds
    worst = 0
    for off in range(0, 32, 3):
        g, a, b = duel()
        zone(g, a, "gas", 700, Y)
        b.x = 700 - 100 - off / 10
        run(g, 70, lambda _i: g.command("b", {"mx": 1}))
        assert b.x > 780
        worst = max(worst, 100 - b.hp)
    assert worst == 36


def test_gas_hits_on_entry_then_every_6_ticks_and_stepping_out_and_in_gives_nothing_extra():
    g, a, b = duel()
    zone(g, a, "gas", 700, Y)
    b.x = 700.0
    hp = []
    run(g, 13, lambda _i: hp.append(b.hp))
    assert hp == [100, 96, 96, 96, 96, 96, 96, 92, 92, 92, 92, 92, 92] and b.hp == 88
    for i in range(12):
        b.x = 700.0 if i % 2 else 900.0
        g.step(DT)
    assert b.hp >= 80


def test_clouds_do_not_add_up_and_a_wall_stops_them():
    g, a, b = duel()
    for _ in range(2):
        zone(g, a, "gas", b.x, b.y)
    run(g, 60)
    assert b.hp == 60
    g, a, b = duel()
    wall = 10.5 * TILE
    b.x, b.y = wall - 30, 6 * TILE
    zone(g, a, "gas", wall + 20, 6 * TILE)
    run(g, 150)
    assert b.hp == 100


def test_gas_and_wells_never_touch_the_thrower_their_team_or_a_shielded_ship():
    g = pgame(4)
    a, b, c, d = (g.skiffs[p] for p in "abcd")
    for s, x in ((a, 690.0), (c, 710.0), (b, 730.0), (d, 670.0)):
        s.x, s.y = x, Y
    b.shield, b.home = 100.0, (b.x, b.y)
    g.arena.stand[1] = (b.x, b.y)
    d.x = 660.0
    zone(g, a, "gas", 700, Y)
    zone(g, a, "gravity", 700, Y)
    run(g, 60)
    assert (a.x, c.x, b.x) == (690, 710, 730) and a.hp == c.hp == b.hp == 100
    assert d.hp < 100 and d.x == pytest.approx(700, abs=0.01)


def test_gas_goes_through_armor_like_any_damage():
    g, a, b = duel()
    give(g, b, "armor")
    zone(g, a, "gas", b.x, b.y)
    run(g, 150)
    assert b.alive and b.hp == 50 and b.pw.armor == 0


def test_canisters_fly_as_the_grenade_and_burst_at_the_cursor_or_on_an_enemy():
    for kind, zones in (("gas", "clouds"), ("gravity", "wells")):
        g, a, b = duel()
        give(g, a, kind)
        press(g, a, kind, (a.x + 90, a.y))
        g.step(DT)
        assert math.hypot(g.cans[0]["vx"], g.cans[0]["vy"]) == pytest.approx(120)
        run(g, 24)
        z = getattr(g, zones)
        assert len(z) == 1 and (z[0]["x"], z[0]["y"]) == (290, Y) and not g.cans and b.hp == 100
        assert not any(e["k"] == "burst" for _i, _t, e, _to in g.events)
        press(g, a, None, (a.x + 200, a.y))
        b.x, b.y = a.x + 60, a.y
        run(g, 25)
        assert len(z := getattr(g, zones)) == 2 and z[1]["x"] == pytest.approx(b.x - 16, abs=5) and b.x < 300 and b.alive and not b.pw.off


def test_a_zones_centre_is_whole_px_and_never_in_a_wall():
    g, a, _b = duel()
    rng = random.Random(4)
    ar = g.arena
    for _ in range(300):
        x, y = rng.uniform(9 * TILE, 12 * TILE), rng.uniform(2.6 * TILE, 8 * TILE)
        if ar.in_wall(x, y):
            x, y = g._wall_side(x, y, rng.uniform(0, 6.28))
        z = zone(g, a, rng.choice(("gas", "gravity")), x, y)
        assert isinstance(z["x"], int) and isinstance(z["y"], int) and not ar.in_wall(z["x"], z["y"])
        assert math.dist((x, y), (z["x"], z["y"])) <= math.sqrt(2)


def test_zone_caps():
    """PW8: 2 of each a ship, 8 a room, the oldest goes; shots and canisters are in the 200, zones are not."""
    g = pgame(12)
    ids = {}
    for s in g.skiffs.values():
        for kind in ("gas", "gravity"):
            ids[s.pid, kind] = [zone(g, s, kind, 700, Y)["id"] for _ in range(3)]
            mine = [z["id"] for z in (g.clouds if kind == "gas" else g.wells) if z["o"] == s.pid]
            assert mine == ids[s.pid, kind][1:]
    assert len(g.clouds) == len(g.wells) == 8 and g.projectiles() == 0
    assert [z["o"] for z in g.wells] == [p for p in list(g.skiffs)[-4:] for _ in range(2)]
    a = g.skiffs["a"]
    for s in g.skiffs.values():
        s.x, s.y = (300.0, Y) if s is a else (1300.0, Y)
    give(g, a, "emp", "gas")
    press(g, a, "emp")
    g.step(DT)
    press(g, a, "gas", (a.x + 90, a.y))
    g.step(DT)
    assert g.projectiles() == 2 == len(g.emps) + len(g.cans)
    fill_bolts(g)
    g.bolts = g.bolts[:sk.MAX_PROJECTILES - 2]
    press(g, a, None, (a.x + 200, a.y))
    g.step(DT)
    assert g.projectiles() <= sk.MAX_PROJECTILES and len(g.cans) == 2


# ------------------------------------------------------------------------------- wells
def drift(r, out, wells=1, boost=False, carry=False, ticks=90):
    """An enemy `r` px right of a well that starts to pull now, idle or thrusting outward: its place each tick."""
    g, a, b = duel()
    for _ in range(wells):
        zone(g, a, "gravity", 700, Y)["arm"] = 0
    b.x, b.y = 700.0 + r, Y
    if boost:
        b.pw.boost = 900
    if carry:
        b.carry = 0
    path = []
    for _ in range(ticks):
        b.mx, b.my = float(out), 0.0
        g.move(b, DT)
        g._pw_tick()
        path.append(b.x - 700)
    assert not g.wells
    return path


def test_an_idle_ship_is_in_the_middle_in_under_2_s_and_lies_still_there():
    path = drift(159, 0)
    assert path[59] == pytest.approx(0, abs=0.01) and max(abs(x) for x in path[59:]) < 0.01


def test_two_wells_on_one_point_pull_as_one():
    assert drift(159, 0, 2) == drift(159, 0) and drift(110, 1, 2) == drift(110, 1)


def test_who_gets_out():
    """Normal speed: held inside 104 px, out from 110 px; boosted: out from beyond 46 px; a carrier only near the rim."""
    assert drift(103, 1)[-1] < 160 and drift(110, 1)[-1] > 160 and drift(110, 1)[-2] > 160
    assert next(i for i, x in enumerate(drift(110, 1)) if x >= 160) <= 70
    assert drift(110, 1, 2)[-1] > 160
    assert drift(44, 1, boost=True)[-1] < 60 and drift(60, 1, boost=True)[-1] > 160
    assert drift(140, 1, carry=True)[-1] < 140 and drift(155, 1, carry=True)[-1] > 155


def test_a_well_shows_for_8_ticks_and_pulls_for_90():
    g, a, b = duel()
    b.x = 800.0
    w = zone(g, a, "gravity", 700, Y)
    assert (w["arm"], w["left"]) == (8, 90)
    g.step(DT)  # (thrown in the tick before)
    moved = [b.x < 800]
    for _ in range(100):
        x = b.x
        b.x = 800.0
        g.step(DT)
        moved.append(b.x < 800)
        del x
    assert moved.index(True) == 8 and sum(moved) == 90 and not g.wells


def test_the_pull_presses_against_a_wall_and_never_through():
    g, a, b = duel()
    wall = 10.5 * TILE
    b.x, b.y = wall + 60, 6 * TILE
    zone(g, a, "gravity", wall - 40, 6 * TILE)["arm"] = 0
    run(g, 60)
    assert b.x == pytest.approx(wall + 3 + sk.R, abs=1e-6) and b.y == pytest.approx(6 * TILE)


def test_a_grenade_on_a_held_ship_says_so_to_the_victim_only():
    g, a, b = duel()
    b.x = 740.0
    zone(g, a, "gravity", 700, Y)["arm"] = 0
    a.charges["grenade"] = 1
    a.x = 620.0
    press(g, a, "grenade", (700, Y))
    run(g, 40)
    assert not b.alive and b.cause == {"by": "P0", "bt": 0, "w": "grenade", "own": False, "gv": 1}
    assert g.view("b")["me"]["cause"]["gv"] == 1
    assert not any("gv" in e for _i, _t, e, _to in g.events)


def test_held_ships_end_within_a_grenades_reach():
    """Gravity, then a grenade, is an allowed combo: thrusting any way, they end within 7 px of the middle."""
    for k in range(8):
        g, a, b = duel()
        b.x, b.y = 720.0, Y
        zone(g, a, "gravity", 700, Y)["arm"] = 0
        run(g, 60, lambda _i: g.command("b", {"mx": math.cos(k * math.pi / 4), "my": math.sin(k * math.pi / 4)}))
        far_ = math.dist((b.x, b.y), (700, Y))
        assert far_ < 120  # normal thrust balances the pull at 104 px, reached only slowly
    g, a, b = duel()
    b.x = 730.0
    zone(g, a, "gravity", 700, Y)["arm"] = 0
    run(g, 60)
    assert abs(b.x - 700) < 7


# ------------------------------------------------------------------------------- spots
def test_first_after_10_s_then_20_s_after_each_pick_up():
    g = pgame(5, arena="Orbital Yards")
    for s in g.skiffs.values():
        s.x, s.y = 300.0, 200.0
    run(g, 299)
    assert [p["kind"] for p in g.pads] == [None, None]
    run(g, 1)
    assert all(p["kind"] for p in g.pads)
    run(g, 700)
    assert all(p["kind"] for p in g.pads)  # untouched ones stay
    a, p = g.skiffs["a"], g.pads[0]
    a.x, a.y = p["x"], p["y"] + 24
    g.step(DT)
    assert p["kind"] is None and g.pads[1]["kind"]
    a.x, a.y = 300.0, 200.0
    run(g, 599)
    assert p["kind"] is None
    run(g, 1)
    assert p["kind"]


def test_the_spoke_refills_after_10_s():
    g = pgame(8, teams=4)
    assert g.arena.name == FOUR_WAY and len(g.pads) == 1 and g.pads[0]["r"] == 36
    for s in g.skiffs.values():
        s.x, s.y = 300.0, 200.0
    run(g, 300)
    a, p = g.skiffs["a"], g.pads[0]
    a.x, a.y = p["x"] - 20, p["y"]
    g.step(DT)
    assert p["kind"] is None
    a.x, a.y = 300.0, 200.0
    run(g, 299)
    assert p["kind"] is None
    run(g, 1)
    assert p["kind"]


def test_with_4_ships_one_at_a_time_taking_turns():
    g = game(powerups=True, arena="Relay Station")
    g.seat("a", "A", 0)
    for i in range(3):
        g.add_bot(i % 2)  # bots count
    g.begin()
    turns = []
    for _ in range(300 + 5 * 601):
        for s in g.skiffs.values():
            if s.alive:
                s.x, s.y = 300.0, 200.0
        up = [i for i, p in enumerate(g.pads) if p["kind"]]
        assert len(up) <= 1
        if up:
            turns.append((up[0], g.tick))
            g._pw_take(g.skiffs["a"], g.pads[up[0]], up[0])
        g.step(DT)
    assert [i for i, _t in turns[:5]] == [0, 1, 0, 1, 0] and turns[1][1] - turns[0][1] == 600
    assert pgame(5, arena="Relay Station")._pw_few is False
    g = pgame(4, teams=4)
    g.pads[0]["kind"] = "speed"
    g._pw_take(g.skiffs["a"], g.pads[0], 0)
    assert g.pads[0]["at"] == g.tick + 600  # Spoke with few ships: 20 s too


def test_the_bag_deals_all_six_before_any_repeats():
    g = pgame(5, arena="Orbital Yards")
    for _ in range(20):
        assert sorted(g._pw_deal() for _ in range(6)) == sorted(sk.POWER_IDS)
    orders = {tuple(pgame()._pw_deal() for _ in range(6)) for _ in range(2)}
    assert len(orders) == 1  # a seeded match replays


def test_two_at_once_the_nearer_takes_it_and_only_the_living():
    g = pgame(4)
    a, b, c, d = (g.skiffs[p] for p in "abcd")
    for s, dx in ((a, 20), (b, 10), (c, 23), (d, 0)):
        s.x, s.y = 700.0 + dx, Y
    d.alive, d.respawn = False, 99.0
    g.pads = [{"x": 700, "y": Y, "r": 24, "kind": "speed", "at": None}]
    b.carry = 0  # a flag carrier may
    g.step(DT)
    assert [s.pw.boost for s in (a, b, c, d)] == [0, 900, 0, 0]
    b.carry = None
    a.x, b.x = 710.0, 690.0  # equally near: the lower id
    g.pads[0].update(kind="armor", at=None)
    g.step(DT)
    assert a.pw.armor == 50 and not b.pw.armor
    c.x = a.x = b.x = 700 + 24.1
    g.pads[0].update(kind="armor", at=None)
    g.step(DT)
    assert g.pads[0]["kind"] == "armor"


def test_spots_two_teams_open_and_equally_far():
    for name in sk.ARENA_NAMES:
        ar = sk.Arena(name)
        assert len(POWER_SPOTS[name]) == 2
        for x, y in POWER_SPOTS[name]:
            assert x == ar.w / 2  # on the mirror line
            cy = int(y // TILE)
            assert ar.passable(31, cy) and ar.passable(32, cy) and not ar.in_wall(x, y)
            far_ = []
            for t, stand in enumerate(ar.stand):
                f = ar.geo_from(ar.tile(*stand))
                far_.append(min(f[cy * ar.cols + 31], f[cy * ar.cols + 32]))
            assert far_[0] == pytest.approx(far_[1]) and 24.5 <= far_[0] <= 26.5, (name, far_)


@pytest.mark.parametrize("teams", [3, 4])
def test_the_spoke_spot_every_team_has_its_own_corner_equally_far_and_can_touch_it(teams):
    g = pgame(teams * 2, teams=teams)
    ar = g.arena
    assert ar.name == {3: FOUR_WAY_3, 4: FOUR_WAY}[teams]
    (x, y), = POWER_SPOTS[ar.name]
    cx, cy = ar.tile(x, y)
    assert ar.in_wall(x, y)
    mine = []
    for stand in ar.stand:
        f = ar.geo_from(ar.tile(*stand))
        d, corner = min((f[(cy + j) * ar.cols + cx + i], (cx + i, cy + j)) for i in (-1, 1) for j in (-1, 1))
        assert ar.passable(*corner) and d == pytest.approx(11.1, abs=0.1)
        mine.append(corner)
    assert len(set(mine)) == teams
    for t, corner in enumerate(mine):  # standing there isn't enough; flying on at the post is
        s = g.skiffs[chr(97 + t)]
        for o in g.skiffs.values():
            o.x, o.y = 300.0, 200.0
        s.x, s.y = (corner[0] + 0.5) * TILE, (corner[1] + 0.5) * TILE
        g.pads[0].update(kind="speed", at=None)
        s.pw.boost = 0
        g.step(DT)
        assert not s.pw.boost
        a = math.atan2(y - s.y, x - s.x)
        run(g, 15, lambda _i: g.command(s.pid, {"mx": math.cos(a), "my": math.sin(a)}))
        assert s.pw.boost
        s.x, s.y = 300.0, 200.0


def test_a_smaller_team_count_at_start_moves_the_spots_with_the_arena():
    g = game(powerups=True, teams=4, arena="Relay Station")
    for i in range(2):
        g.seat(chr(97 + i), "x", i)
    g.begin()
    assert g.nteams == 2 and [(p["x"], p["y"]) for p in g.pads] == POWER_SPOTS["Relay Station"]
    assert g.static()["pw"]["spots"] == [[1024, 272, 24.0], [1024, 848, 24.0]]


# ------------------------------------------------------------------------------- what each player is told
def js(v):
    return json.dumps(v, sort_keys=True)


def test_your_own_view_has_the_exact_numbers():
    g, a, b = duel()
    give(g, a, *sk.POWER_IDS)
    run(g, 30)
    a.pw.armor, a.pw.off, a.hp = 33.4, 77, 100
    m = g.view("a")["me"]["pw"]
    assert m == {"b": 870, "a": [34, 870], "h": [50, 870], "ds": 77,
                 "w": [[3, 1, 0.0, 870], [4, 2, 0.0, 870], [5, 2, 0.0, 870]]}
    assert g.view("b")["me"]["pw"] == {} and "pw" not in g.view(None).get("me", {})


def test_others_see_only_armor_up_and_disabled():
    """PW18: the same view whatever else they have, team mates too, on screen."""
    for viewer in ("b", "c", None):
        views = []
        for k in range(2):
            g = pgame(3)
            a, b, c = (g.skiffs[p] for p in "abc")
            a.x, a.y, b.x, b.y, c.x, c.y = 600.0, Y, 700.0, Y, 650.0, Y
            a.pw.armor, a.pw.armor_t, a.pw.off = (50, 900, 150) if k else (1, 5, 3)
            if k:
                give(g, a, "speed", "health", "emp", "gas")
                a.special = "gas"
                a.pw.armor, a.pw.armor_t = 50, 900
            views.append(g.view(viewer, 0))
        assert js(views[0]) == js(views[1])
        row = next(p for p in views[0]["s"] if p["id"] == "a")
        assert row["ar"] == 1 and row["ds"] == 1
        assert set(row) <= {"id", "tm", "x", "y", "vx", "vy", "hd", "hl", "ar", "ds"}
        assert not {"ar", "ds"} & {k for p in views[0]["s"] if p["id"] != "a" for k in p}


def spot_view(dx, dy, kind="gas", at=None):
    g, a, b = duel(arena="Orbital Yards")
    p = g.pads[0]
    p.update(kind=kind, at=at)
    a.x, a.y = p["x"] + dx, p["y"] + dy
    b.x, b.y = 300.0, 900.0
    return g, g.view("a", 0)


def test_which_power_up_only_on_your_screen_that_there_is_one_only_on_the_minimap():
    """PW19, at the default 16:9 view: full data to 442 x 291 px, dots to 693 x 390."""
    assert spot_view(430, 0)[1]["pw"] == [[0, 4]]
    for dx, dy in ((460, 0), (0, 300), (680, 380)):
        a, b = (js(spot_view(dx, dy, k)[1]) for k in ("gas", "speed"))
        assert a == b and json.loads(a)["pw"] == [[0]]
    for dx, dy in ((700, 0), (0, 400)):
        a, b, c = (js(spot_view(dx, dy, *q)[1]) for q in (("gas",), (None, 40), (None, 500)))
        assert a == b == c and json.loads(a)["pw"] == []
    near = js(spot_view(100, 0, None, 40)[1])
    assert near == js(spot_view(100, 0, None, 500)[1]) and json.loads(near)["pw"] == []  # never the refill time
    g, _v = spot_view(0, 0)
    assert "at" not in js(g.static()["pw"]["spots"]) and g.view(None)["pw"] == [[0, 4]]


def test_a_pick_up_is_seen_and_heard_only_near_it_and_names_the_kind_only_to_the_taker():
    g = pgame(3)
    a, b, c = (g.skiffs[p] for p in "abc")
    a.x, a.y, b.x, b.y, c.x, c.y = 300.0, Y, 400.0, Y, 1300.0, Y
    g.pads = [{"x": 300, "y": Y, "r": 24, "kind": "emp", "at": None}]
    since = g.ev_id
    g.step(DT)
    ev = {p: [e for e in g.view(p, since)["ev"] if e["k"] in ("pick", "got")] for p in "abc"}
    assert ev["a"] == [{"k": "pick", "pid": "a", "x": 300, "y": 304}, {"k": "got", "p": "emp"}]
    assert ev["b"] == ev["a"][:1] and ev["c"] == []


def test_shots_and_canisters_off_screen_are_plain_dots():
    g, a, b = duel()
    a.x = 600.0
    b.x = 100.0
    shot = {"o": "b", "tm": 1, "y": Y, "a": 0.0, "life": 0.5}
    can = {**shot, "vx": 120.0, "vy": 0.0, "left": 9.0, "tx": 1.0, "ty": 2.0}
    g.emps = [{**shot, "id": 901, "x": 610.0}, {**shot, "id": 902, "x": 1100.0}, {**shot, "id": 903, "x": 1400.0}]
    g.cans = [{**can, "id": 904, "x": 620.0, "k": "gravity"}, {**can, "id": 905, "x": 1110.0, "k": "gravity"}]
    v = g.view("a", 0)
    assert v["em"] == [[901, 610, 304, 0.0, 1]] and v["cn"] == [[904, 620, 304, 120, 0, 1, 1, 2, 1]]
    dots = [d for d in v["d"] if d[0] != sk.DOT_SHIP]
    assert dots == [[sk.DOT_MISSILE, 1, 34, 9], [sk.DOT_GRENADE, 1, 34, 9]]
    g.cans[1]["k"] = "gas"
    assert js(g.view("a", 0)) == js(v)


def test_zones_are_sent_while_their_edge_is_on_screen():
    """PW20: every zone whose ground is on the screen is in the view, whatever the window's shape."""
    for asp in (0.5, 16 / 9, 3.0):
        hw, hh = math.sqrt(sk.VIEW_AREA * asp) / 2, math.sqrt(sk.VIEW_AREA / asp) / 2
        for kind, key, r in (("gas", "gz", 80), ("gravity", "gw", 160)):
            m = max(96, r)
            for dx, dy, sent in ((hw + r - 2, 0, True), (0, hh + r - 2, True), (hw + m + 2, 0, False), (0, hh + m + 2, False)):
                g, a, b = duel()
                a.aspect = asp
                a.x, a.y = 768.0, 464.0
                z = {"id": 7, "o": "b", "tm": 1, "x": round(a.x + dx), "y": round(a.y + dy), "left": 50}
                (g.clouds if kind == "gas" else g.wells).append({**z, "arm": 3} if kind == "gravity" else z)
                row = [7, z["x"], z["y"], 1, 50] if kind == "gas" else [7, z["x"], z["y"], 1, 3, 50]
                assert g.view("a")[key] == ([row] if sent else []), (asp, kind, dx, dy)


def test_deathmatch_every_side_is_you_or_not():
    g = pgame(3, mode="deathmatch")
    a, b, c = (g.skiffs[p] for p in "abc")
    a.x, a.y, b.x, b.y, c.x, c.y = 600.0, Y, 640.0, Y, 680.0, Y
    for s in (a, b, c):
        zone(g, s, "gas", 600, Y)
        zone(g, s, "gravity", 640, Y)
        give(g, s, "emp", "gas")
        g._pw_emp(s, -1.2 + s.side)
        g._throw(s, s.x, s.y - 90, "gas")
    v = g.view("b", 0)
    assert [r[3] for r in v["gz"]] == [r[3] for r in v["gw"]] == [1, 0, 1]
    assert [r[4] for r in v["em"]] == [1, 0, 1] == [r[5] for r in v["cn"]]
    assert {e["tm"] for e in v["ev"] if e["k"] in ("gas", "well")} == {0, 1}
    run(g, 40)
    assert c.x != 680.0  # everyone else's enemy: pulled by a's and b's


def test_the_spawn_shields_ticks_are_the_moves_it_still_keeps_wells_off():
    """PW5: the view's number is exact, whatever 1/30 s adds up to."""
    for start in (3.0, 1.2, 0.5):
        g, a, b = duel()
        b.x, b.y = 720.0, Y
        g.arena.stand[1] = (b.x, b.y)
        b.shield = start
        zone(g, a, "gravity", 700, Y).update(arm=0, left=500)
        g.step(DT)
        say = g.view("b")["me"]["pw"].get("sh", 0)
        n = 0
        while b.x == 720.0:
            assert g.view("b")["me"]["pw"].get("sh", 0) == max(0, say - n)
            g.step(DT)
            n += 1
        assert n == say + 1 and round(start * 30) - 2 == say


def bot_room(change):
    """A bot and what it could not know, changed by `change(game, foe, mate, pad)`; what the bot does for 2 s."""
    g = game(powerups=True, arena="Orbital Yards")
    bot = g.add_bot(0)
    g.seat("mate", "M", 0)
    g.seat("foe", "F", 1)
    g.seat("z", "Z", 1)
    g.begin()
    s, m, f, z = (g.skiffs[p] for p in (bot, "mate", "foe", "z"))
    p = g.pads[0]
    for q in (s, m, f, z):
        q.shield = 0.0
        q.hp = 100
    s.x, s.y, m.x, m.y, f.x, f.y, z.x, z.y = 900.0, 900.0, 860.0, 900.0, 1000.0, 860.0, 1300.0, 200.0
    change(g, f, m, p)
    out = []
    for _ in range(60):
        g.step(DT)
        out.append((s.mx, s.my, s.ax, s.ay, s.fire, s.fire2, s.special, s.ai["job"], s.ai["target"]))
    return out


def test_a_bot_is_told_no_more_than_a_player():
    """PW22, with the state changed where it can't be seen: a pad off its screen, and what others carry."""
    def carried(g, f, m, p):
        for q in (f, m):
            give(g, q, "speed", "health", "emp", "gas", "gravity")

    def pad(g, f, m, p):
        p.update(kind="emp", at=None)

    def timer(g, f, m, p):
        p.update(at=g.tick + 5)
    base = bot_room(lambda *_a: None)
    assert any(o[4] or o[5] for o in base)  # it is in a fight
    assert bot_room(carried) == base and bot_room(pad) == base and bot_room(timer) == base


# ------------------------------------------------------------------------------- bots (step 5)
def brawl(skill="normal", n=1, foes=1, arena=None, **settings):
    """Bots on Red ("b0", ...) and people on Green ("f0", ...), all live and unshielded, far from each other."""
    g = game(powerups=True, bot_skill=skill, **({"arena": arena} if arena else {}), **settings)
    bots = [g.skiffs[g.add_bot(0)] for _ in range(n)]
    for i in range(foes):
        assert g.seat(f"f{i}", f"F{i}", 1)
    g.begin()
    them = [g.skiffs[f"f{i}"] for i in range(foes)]
    for s in g.skiffs.values():
        s.shield = 0.0
    return g, bots, them


def put(s, x, y):
    s.x, s.y = x, y


def still(g, spots, each=None):
    """A step with the ships in `spots` held where they are."""
    def hold(i):
        for s, (x, y) in spots:
            put(s, x, y)
            s.vx = s.vy = 0.0
        if each:
            each(i)
    return hold


def spot(g, s, x, y, kind="speed"):
    g._pw_few = False
    g.pads = [{"x": x, "y": y, "r": sk.POWER_TOUCH, "kind": kind, "at": None}]
    s.ai.pop("pads", None)
    return g.pads[0]


def test_a_bot_knows_a_spot_only_from_its_own_screen():
    """PW22: off its screen nothing; on it after `react`; then what it saw last, for BOT_MEMORY s; one it saw go is empty for
    the refill time, which it counts itself."""
    g, (b,), _f = brawl()
    react = sk.BOT_SKILL["normal"]["react"]
    hw, _hh = sk.BOT_SCREEN
    p = spot(g, b, 200.0 + hw + 5, Y)
    look = lambda x: (put(b, x, Y), setattr(g, "tick", g.tick + 1), setattr(g, "t", g.t + DT), g._pw_bot_look(b))  # noqa: E731
    worth = lambda: g._pw_bot_worth(b, 0)  # noqa: E731
    for _ in range(60):
        look(200.0)
    assert b.ai["pads"][0]["kind"] is None and worth() == sk.POWER_MAYBE == 45
    t0 = g.t
    while worth() != 70:
        look(210.0)
        assert b.ai["pads"][0]["kind"] in (None, "speed") and g.t - t0 < 1
    assert g.t - t0 >= react and b.ai["pads"][0]["kind"] == "speed"
    look(200.0)
    seen = g.t
    p.update(kind=None, at=g.tick + 600)  # taken while it looks away: it can't know
    while g.t - seen < sk.BOT_MEMORY - 0.2:
        look(200.0)
        assert worth() == 70 and b.ai["pads"][0]["kind"] == "speed"
    for _ in range(12):
        look(200.0)
    assert worth() == 45
    p["kind"] = "gas"
    for _ in range(20):
        look(210.0)
    assert worth() == 70 and b.ai["pads"][0]["kind"] == "gas"
    p["kind"], gone = None, g.t  # taken before its eyes
    for _ in range(20):
        look(210.0)
    assert worth() == 0
    p["kind"] = "emp"  # a wrong refill time: back at once, off its screen
    while g.t - gone < sk.POWER_AGAIN_ONE / 30 - 0.2:
        look(200.0)
        assert worth() == 0
    for _ in range(12):
        look(200.0)
    assert worth() == 45  # it may be back, by its own count


def test_a_glimpse_shorter_than_its_reaction_tells_it_nothing():
    g, (b,), _f = brawl("hard")
    spot(g, b, 400.0, Y)
    put(b, 380.0, Y)
    for _ in range(int(sk.BOT_SKILL["hard"]["react"] * 30) - 2):
        g.tick += 1
        g.t += DT
        g._pw_bot_look(b)
    put(b, 1300.0, Y)
    for _ in range(30):
        g.tick += 1
        g.t += DT
        g._pw_bot_look(b)
    assert b.ai["pads"][0]["kind"] is None


def test_bots_take_one_they_see_and_only_one_goes():
    g, (a, b), (f,) = brawl("hard", n=2)
    far(f)
    spot(g, a, 640.0, Y)
    b.ai.pop("pads", None)
    went = set()
    put(a, 440.0, Y)
    put(b, 380.0, Y)
    for _ in range(120):
        far(f)
        g.step(DT)
        went |= {s.pid for s in (a, b) if s.ai["job"] == ("power", 0) and s.ai["pads"][0]["kind"]}
        if a.pw.boost or b.pw.boost:
            break
    assert bool(a.pw.boost) != bool(b.pw.boost) and went == {(a if a.pw.boost else b).pid}


def test_no_detour_with_a_flag_nor_for_a_distant_one():
    g, (b,), (f,) = brawl("hard")  # (it misjudges nothing)
    far(f)
    spot(g, b, 500.0, Y)
    put(b, 440.0, Y)
    b.ai["pads"] = [{"raw": "speed", "since": -9.0, "went": False, "kind": "speed", "t": g.t, "until": 0.0}]
    b.ai["job"], b.carry = None, 1
    g.flags[1].update(state="carried", pid=b.pid)
    goal = g._bot_goal(b, [])
    assert b.ai["job"] == ("carry", 1) and goal == g.arena.stand[0]
    b.carry = None
    g.flags[1].update(state="home", pid=None)
    # going for the flag: one 5 tiles off is worth it, one 20 tiles off is not
    put(b, 600.0, Y)
    for off, takes in ((5, True), (20, False)):
        g.pads[0]["x"] = 600.0 + off * TILE
        b.ai["job"] = ("grab", 1)
        assert (g._bot_job(b, []) == ("power", 0)) == takes, off
    # nor instead of a flag it could take now
    g.pads[0]["x"] = 600.0 + 3 * TILE
    g.flags[1].update(state="dropped", x=600.0, y=Y + 2 * TILE)
    assert g._bot_job(b, []) == ("take", 1)


@pytest.mark.parametrize("teams", [3, 4])
def test_spoke_bots_fly_to_their_corner_and_on_at_the_post_until_they_touch_it(teams):
    g = game(powerups=True, teams=teams, arena="Orbital Yards")
    for i in range(teams):
        g.add_bot(i)
    g.begin()
    (x, y), = POWER_SPOTS[g.arena.name]
    cx, cy = g.arena.tile(x, y)
    stands = g.arena.stand
    corners = set()
    for t in range(teams):
        s = next(q for q in g.skiffs.values() if q.team == t)
        # 7 tiles out on the way from its own stand
        d = math.dist(stands[t], (x, y))
        start = [x + (stands[t][0] - x) / d * 7 * TILE, y + (stands[t][1] - y) / d * 7 * TILE]
        g.pads[0].update(kind="speed", at=None)
        put(s, *start)
        s.shield, s.pw.boost = 0.0, 0
        s.ai.update(job=("power", 0), judge=1e9, goal=None, pads=None)
        for k in range(200):
            for o in g.skiffs.values():
                if o is not s:
                    put(o, *stands[o.team])
                    o.shield = 9.0
            g.step(DT)
            tx, ty = g.arena.tile(s.x, s.y)
            if abs(tx - cx) == 1 == abs(ty - cy):
                corners.add((t, tx, ty))
            if s.pw.boost:
                break
        assert s.pw.boost, (t, s.x, s.y)
    assert {t for t, _x, _y in corners} == set(range(teams)) and len({c[1:] for c in corners}) >= teams
    assert len(g.arena.goals) <= sk.MAX_FIELDS and len(g.arena._fields) <= 2 * sk.MAX_FIELDS
    assert (cx, cy) not in g.arena._goal_set


def test_pads_are_no_path_goals():
    for name, spots in POWER_SPOTS.items():
        on, off = sk.Game({"arena": name, "powerups": True}, random.Random(1)), sk.Game({"arena": name}, random.Random(1))
        assert on.arena.goals == off.arena.goals and len(on.arena.goals) <= sk.MAX_FIELDS, (name, spots)


def fight(g, b, spots, ticks=75, each=None):
    """The bot held still among ships held still: what it presses, as (ticks from the start, what, aim)."""
    out, shoot, throw = [], g._pw_shoot, g._throw

    def shot(s, sp, a, ax, ay):
        if s is b:
            out.append((g.tick - t0, sp, ax, ay))
        shoot(s, sp, a, ax, ay)

    def lob(s, tx=None, ty=None, kind=None):
        if s is b and kind is None:
            out.append((g.tick - t0, "grenade", tx, ty))
        throw(s, tx, ty, kind)
    g._pw_shoot, g._throw, t0 = shot, lob, g.tick
    try:
        run(g, ticks, still(g, spots, each))
    finally:
        del g._pw_shoot, g._throw
    return out


def tough(*ships):
    def each(_i):
        for s in ships:
            s.hp = 100
    return each


@pytest.mark.parametrize("skill", sk.SKILLS)
def test_emp_at_an_enemy_in_a_clear_line_after_the_reaction(skill):
    g, (b,), (f,) = brawl(skill)
    give(g, b, "emp")
    k = sk.BOT_SKILL[skill]
    out = fight(g, b, [(b, (300.0, Y)), (f, (300.0 + 5 * TILE, Y))], 90, tough(b, f))
    assert [o[1] for o in out if o[1] in sk.TIMED] == ["emp"]  # one: the next charge comes 8 s later
    assert out[0][0] >= round(30 * k["react"]) >= 9  # never under 0.3 s
    assert b.pw.back in sk.SPECIALS


def test_emp_goes_to_the_flag_carrier_and_not_at_a_disabled_ship_a_wall_or_past_an_ally():
    g, (b, m), (f, h) = brawl(n=2, foes=2)
    give(g, b, "emp")
    put(b, 300.0, Y)
    put(m, 1300.0, Y)
    put(f, 300.0 + 3 * TILE, Y)
    put(h, 300.0 + 5 * TILE, Y - 2 * TILE)
    for e in (f, h):
        b.ai["first"][e.pid] = -9.0
    plan = lambda: g._pw_bot_plan(b, [f, h])  # noqa: E731
    assert plan()[0] == "emp" and plan()[1:] == (f.x, f.y)
    h.carry = 0
    assert plan()[1:] == (h.x, h.y)
    h.pw.off = 30  # its lights are out
    assert plan()[1:] == (f.x, f.y)
    put(m, 300.0 + 1.5 * TILE, Y)  # a team-mate in the way
    assert plan() is None
    put(m, 1300.0, Y)
    b.ai["first"][f.pid] = g.t - 0.1  # just seen
    assert plan() is None
    b.ai["first"][f.pid] = -9.0
    g.line_of_fire = lambda *_a: False
    assert plan() is None


def test_gravity_first_where_two_are_then_gas_and_a_grenade_into_the_well():
    g, (b,), (f, h, z) = brawl(foes=3)
    give(g, b, "gravity", "gas")
    put(b, 300.0, Y)
    put(z, 300.0 - 3 * TILE, Y)  # alone, and nearest
    put(f, 300.0 + 4 * TILE, Y)
    put(h, 300.0 + 5 * TILE, Y)
    foes = [z, f, h]
    for e in foes:
        b.ai["first"][e.pid] = -9.0
    g.pads = []
    kind, x, _y = g._pw_bot_plan(b, foes)
    assert kind == "gravity" and x >= f.x
    b.pw.timed["gravity"][0] = 0
    b.pw.timed["gas"][0] = 1  # (with two it would throw one at anyone meanwhile)
    w = zone(g, b, "gravity", 300.0 + 4 * TILE, Y)
    b.charges["grenade"] = 1
    assert g._pw_bot_plan(b, foes) is None  # not noticed yet
    b.ai["zones"] = {w["id"]: (g.t - 1.0, math.inf)}
    assert g._pw_bot_plan(b, foes) == ("gas", w["x"], w["y"])
    zone(g, b, "gas", w["x"], w["y"])
    w.update(arm=0, left=90)
    lands = 4 * TILE / 120 * 30
    assert lands < sk.POWER_BALL and g._pw_bot_plan(b, foes) is None  # too soon: they are not in the middle yet
    w["left"] = 90 - 20
    assert g._pw_bot_plan(b, foes) == ("grenade", w["x"], w["y"])
    w["left"] = int(lands) - 1  # it would land after the pull
    assert g._pw_bot_plan(b, foes) is None
    w["left"] = 70
    for e in (f, h):
        put(e, 1300.0, Y)  # nobody in it
    assert g._pw_bot_plan(b, foes) is None


def test_the_last_gas_is_for_an_enemy_that_holds_something():
    g, (b,), (f,) = brawl()
    give(g, b, "gas")
    b.pw.timed["gas"][0] = 1
    g.pads = []
    b.ai["first"][f.pid] = -9.0
    sx, sy = g.arena.stand[1]
    put(b, 700.0, Y)
    put(f, 700.0 + 3 * TILE, Y)
    assert math.dist((f.x, f.y), (sx, sy)) > sk.POWER_HOLD and g._pw_bot_plan(b, [f]) is None
    g.pads = [{"x": f.x, "y": f.y + TILE, "r": 24, "kind": None, "at": None}]
    assert g._pw_bot_plan(b, [f])[0] == "gas"
    zone(g, b, "gas", f.x, f.y)
    assert g._pw_bot_plan(b, [f]) is None  # it is in one already
    g.clouds, g.pads = [], []
    put(f, sx, sy)
    put(b, sx - 3 * TILE, sy)
    assert g._pw_bot_plan(b, [f])[0] == "gas"
    put(b, sx - 6 * TILE, sy)
    assert g._pw_bot_plan(b, [f]) is None


def test_gas_at_a_flag_carrier_and_with_a_full_load_at_anyone():
    g, (b,), (f,) = brawl()
    give(g, b, "gas")
    g.pads = []
    b.ai["first"][f.pid] = -9.0
    put(b, 700.0, Y)
    put(f, 700.0 + 3 * TILE, Y)
    assert math.dist((f.x, f.y), g.arena.stand[1]) > sk.POWER_HOLD
    assert b.pw.timed["gas"][0] == P["gas"]["max"] == 2 and g._pw_bot_plan(b, [f])[0] == "gas"
    b.pw.timed["gas"][0] = 1  # the last one: it holds nothing
    assert g._pw_bot_plan(b, [f]) is None
    f.carry = 0
    assert g._pw_bot_plan(b, [f])[0] == "gas"
    for d in (1.5, 5.5):  # too near for its own ship, too far
        put(f, 700.0 + d * TILE, Y)
        b.pw.timed["gas"][0] = 2
        assert g._pw_bot_plan(b, [f]) is None


def into_well(skill):
    """Grenades a bot with charges throws while enemies lie in its side's well, 4 tiles off, for 3 s."""
    g, (b,), (f, h) = brawl(skill, foes=2)
    x = 300.0 + 4 * TILE
    spots = [(b, (300.0, Y)), (f, (x, Y)), (h, (x + 20, Y))]
    b.charges = dict.fromkeys(sk.SPECIAL_IDS, 0)

    def each(i):
        tough(b, f, h)(i)
        b.charges["grenade"] = 2
    run(g, 40, still(g, spots, tough(b, f, h)))
    zone(g, b, "gravity", x, Y)
    return fight(g, b, spots, 90, each)


def test_easy_bots_never_follow_a_well_with_a_grenade_normal_and_hard_do():
    assert into_well("easy") == []
    for skill in ("normal", "hard"):
        assert "grenade" in [o[1] for o in into_well(skill)], skill


def test_easy_bots_spare_a_well_on_its_way_and_one_they_would_throw_past():
    g, (b,), (f,) = brawl("easy")
    put(b, 300.0, Y)
    assert not g._pw_bot_spare(b, 440.0, Y)
    g.cans = [{"k": "gravity", "tm": b.side, "tx": 440.0, "ty": Y}]
    assert g._pw_bot_spare(b, 440.0, Y) and g._pw_bot_spare(b, 600.0, Y)
    g.cans[0]["tm"] = f.side
    assert not g._pw_bot_spare(b, 440.0, Y)  # an enemy's well holds none of them
    g.cans[0].update(tm=b.side, k="gas")
    assert not g._pw_bot_spare(b, 440.0, Y)


def heed(g, yes=True):
    """Every zone and shot is noticed (or none): the `dodge` share is drawn from g.rng."""
    draw = g.rng.random
    g.rng.random = lambda: 0.0 if yes else 0.999
    return draw


@pytest.mark.parametrize("kind", ["gas", "gravity"])
def test_a_bot_leaves_enemy_gas_and_wells_after_its_reflex(kind):
    n = P[kind]
    for skill in sk.SKILLS:
        g, (b,), (f,) = brawl(skill)
        heed(g)
        k = sk.BOT_SKILL[skill]
        far(f)
        put(b, 700.0, Y)
        b.ai["goal"] = (700.0, Y)
        g._bot_goal = lambda s, _f: (700.0, Y)
        z = zone(g, f, kind, 700 - n["radius"] + (45 if kind == "gas" else 12), int(Y))  # near its right edge
        t0, out = g.tick, None
        for _ in range(97):
            g.step(DT)
            if b.ai.get("flee") and b.ai["flee"][1] and out is None:
                out = g.tick - t0
                assert b.ai["flee"][1][0] and b.ai["flee"][1][1] > 0.9  # straight out
            if math.dist((b.x, b.y), (z["x"], z["y"])) > n["radius"]:
                break
        else:
            pytest.fail(f"{skill} {kind} {b.x}")
        assert k["reflex"] * 30 <= out <= k["reflex"] * 30 + sk.DODGE_THINK + sk.BOT_THINK + 1
        # one it didn't heed: it stays
        g, (b,), (f,) = brawl(skill)
        heed(g, False)
        far(f)
        put(b, 700.0, Y)
        zone(g, f, "gas", 700 - 35, int(Y))
        g._bot_goal = lambda s, _f: (700.0, Y)
        run(g, 40)
        assert abs(b.x - 700) < 5 and b.hp < 100


def test_a_bot_goes_round_enemy_gas_and_ignores_its_own_sides():
    for mine in (False, True):
        g, (b,), (f,) = brawl("hard")
        heed(g)
        far(f)
        put(b, 610.0, Y)
        g._bot_goal = lambda s, _f: (1000.0, Y)
        c = zone(g, b if mine else f, "gas", 760, int(Y))
        near = []
        for _ in range(148):  # while the cloud lasts
            g.step(DT)
            near.append(math.dist((b.x, b.y), (c["x"], c["y"])))
            if b.x > 900:
                break
        assert b.x > 880 and b.hp == 100, (mine, b.x, b.y)
        assert (min(near) < 20) if mine else (min(near) > 80), mine


def test_a_bot_waits_outside_gas_that_covers_its_goal():
    g, (b,), (f,) = brawl("hard")
    heed(g)
    far(f)
    put(b, 560.0, Y)
    g._bot_goal = lambda s, _f: (760.0, Y)
    zone(g, f, "gas", 760, int(Y))
    run(g, 145)
    assert b.hp == 100 and 80 < 760 - b.x < 130
    run(g, 60)
    assert abs(b.x - 760) < 6


def test_no_zone_ray_every_tick():
    """PW12: the way out is decided at most every BOT_THINK ticks."""
    g, (b,), (f,) = brawl("hard")
    heed(g)
    far(f)
    calls, way = [], g._pw_bot_way
    g._pw_bot_way = lambda s, due: (calls.append(g.tick), way(s, due))[1]
    put(b, 700.0, Y)
    zone(g, f, "gravity", 700, int(Y))
    run(g, 80)
    assert calls and all(q - p >= sk.BOT_THINK for p, q in zip(calls, calls[1:]))


@pytest.mark.parametrize("kind", ["emp", "gas", "gravity"])
def test_bots_sidestep_emp_shots_and_canisters_like_any_shot(kind):
    g, (b,), (f,) = brawl("hard")
    put(b, 700.0, Y)
    put(f, 700.0 - 9 * TILE, Y)
    give(g, f, kind)
    g._pw_shoot(f, kind, 0.0, 700.0, Y)
    (i, side, _x, _y, ux, _uy, _v, clear), = g._incoming()
    assert side == f.side and ux > 0.99 and clear == (sk.DODGE_CLEAR if kind == "emp" else sk.DODGE_CLEAR_GRENADE)
    heed(g)
    g._bot_goal = lambda s, _f: (700.0, Y)
    b.hp, moved = 100, False
    for _ in range(60):
        g.step(DT)
        moved = moved or bool(b.ai.get("dodge"))
    assert moved


def test_a_disabled_bot_presses_nothing_and_starts_no_fight():
    g, (b,), (f,) = brawl()
    give(g, b, "emp", "gas", "gravity")
    b.charges = {q: 2 for q in sk.SPECIAL_IDS}
    g._pw_begin()
    spots = [(b, (300.0, Y)), (f, (300.0 + 4 * TILE, Y))]

    def each(_i):
        b.hp = f.hp = 100
        b.pw.off = 60
        assert not b.fire and not b.fire2 and not b.taps
        assert (b.ai["job"] or ("",))[0] not in ("fight", "intruder")
    out = fight(g, b, spots, 60, each)
    assert out == [] and not g.projectiles() and b.ai["target"] == f.pid
    assert not {"fight", "intruder"} & {j[0] for j in g._jobs(b, [f])}
    b.pw.off = 0
    assert {"fight", "intruder"} & {j[0] for j in g._jobs(b, [f])}
    b.pw.off = 60
    hx, _hy = g._bot_hunt(b, [f])
    assert hx < b.x  # away from it


def test_nothing_is_ever_done_for_a_person():
    """An idle person's ship among bots, with everything on it, on a spot: it takes what it touches, and that is all."""
    g = pgame(1, arena="Orbital Yards")
    for i in range(1, 6):
        g.add_bot(i % 2)
    a = g.skiffs["a"]
    p = g.pads[0]
    put(a, p["x"], p["y"])
    g.command("a", {"special": "seeker"})
    a.charges = {q: 2 for q in sk.SPECIAL_IDS}
    p.update(kind="gravity", at=None)
    mine = []
    for _ in range(300):
        a.hp = 100
        g.step(DT)
        mine += [o for lst in (g.bolts, g.rics, g.wisps, g.flasks, g.emps, g.cans) for o in lst if o["o"] == "a"]
        assert (a.mx, a.my, a.fire, a.fire2, a.taps, a.special, a.ai) == (0, 0, False, False, [], "seeker", None)
    assert a.pw.timed["gravity"][0] == 2 and not mine
    assert "a" not in g.bot_order


def test_a_bot_gets_a_timed_weapon_ready_and_goes_back_after_it():
    g, (b,), (f,) = brawl()
    far(f)
    put(b, 1300.0, Y)
    b.special = "seeker"
    give(g, b, "gas")
    run(g, 5, still(g, [(b, (1300.0, Y)), (f, (6 * TILE, 27 * TILE))]))
    assert b.special == "gas" and b.pw.back == "seeker"
    b.pw.timed["gas"][2] = 1
    g.step(DT)
    assert b.special == "seeker" and not b.pw.timed


@pytest.mark.parametrize("settings", [{"mode": "capture the flag"}, {"mode": "switches"}, {"mode": "deathmatch"},
                                      {"mode": "capture the flag", "teams": 4}], ids=lambda s: f"{s['mode']}-{s.get('teams', 2)}")
@pytest.mark.parametrize("skill", sk.SKILLS)
def test_bots_take_and_use_power_ups_in_a_match(settings, skill):
    """A short match per mode and skill (step 5 "Done means"): they take most of what comes, fire timed weapons, and still
    play for the flags; never more path fields than there are goals."""
    g = sk.Game({"powerups": True, "bot_skill": skill, **settings}, random.Random(4))
    n = 24 if g.nteams == 4 else 12
    for i in range(n):
        g.add_bot(i % g.nteams)
    g.begin()
    c, jobs, last, worst = {}, {}, 0, 0
    for _ in range(240 * 30):
        dark = {s.pid for s in g.skiffs.values() if s.pw.off > 1}
        g.step(DT)
        for i, _t, e, _to in g.events:
            if i > last:
                last = i
                c[e["k"]] = c.get(e["k"], 0) + 1
        if g.tick % 30 == 0:
            worst = max(worst, *(size(g.view(p, last - 20)) for p in g.skiffs))
        for s in g.skiffs.values():
            j = (s.ai["job"] or ("none",))[0] if s.alive else "dead"
            jobs[j] = jobs.get(j, 0) + 1
            assert not (s.pid in dark and s.alive and (s.fire or s.fire2 or s.taps))
    assert c["pick"] >= 10 and worst <= 8192
    assert sum(c.get(k, 0) for k in ("emp", "well", "gas")) >= 2, c
    total = sum(jobs.values())
    if not g.dm:
        assert jobs["power"] < 0.12 * total
        assert jobs.get("grab", 0) + jobs.get("claim", 0) > 0.2 * total
    assert len(g.arena._fields) <= 2 * sk.MAX_FIELDS and {f[0] for f in g.arena._fields} <= g.arena._goal_set


def test_bots_use_gas_in_2_team_capture_the_flag():
    """One 4-minute match per skill: gas was the rarest weapon there, for want of anyone holding a stand."""
    used = {}
    for skill in sk.SKILLS:
        g = sk.Game({"powerups": True, "bot_skill": skill}, random.Random(4))
        for i in range(12):
            g.add_bot(i % 2)
        g.begin()
        last = used[skill] = 0
        for _ in range(240 * 30):
            g.step(DT)
            used[skill] += sum(e["k"] == "gas" for i, _t, e, _to in g.events if i > last)
            last = g.ev_id
    print(f"\nclouds in 4 minutes: {used}")
    assert sum(used.values()) >= 1


# ------------------------------------------------------------------------------- size and speed
def loaded(g, zones=8):
    """`zones` clouds and as many wells on the first ship's screen (8 = the caps of PW8), 4 holders with everything."""
    me = next(iter(g.skiffs.values()))
    cx, cy = round(me.x), round(me.y)
    g.pid_seq = max(g.pid_seq, 10000)
    ships = list(g.skiffs.values())
    g.clouds, g.wells = [], []
    for i in range(zones):
        o = ships[i % 4]
        side = ships[1].side
        g.pid_seq += 2
        z = {"o": o.pid, "tm": side, "x": cx + 9 * i - 30, "y": cy + 5 * i - 15}
        g.clouds.append({**z, "id": g.pid_seq - 1, "left": 140})
        g.wells.append({**z, "id": g.pid_seq, "arm": 0, "left": 80})
    for i, s in enumerate(ships):
        if not s.alive:
            continue
        q = s.pw
        q.boost = 850
        if i < 4:
            q.armor, q.armor_t, q.heal, q.heal_t = 40, 850, 40, 850
            q.timed = {k: [1, 100, 850] for k in sk.TIMED}
    return me


POWER_KEYS = ("pw", "em", "cn", "gz", "gw")


def plain(v):
    """A view without anything of the mode."""
    v = {k: x for k, x in v.items() if k not in POWER_KEYS}
    v["s"] = [{k: x for k, x in p.items() if k not in ("ar", "ds")} for p in v["s"]]
    if "me" in v:
        v["me"] = {k: x for k, x in v["me"].items() if k != "pw"}
    return v


def size(v):
    return len(json.dumps(v, separators=(",", ":")))


@pytest.mark.parametrize("settings", [{"arena": "Orbital Yards"}, {"arena": "Relay Station", "neutral": True},
                                      {"teams": 4}, {"teams": 4, "mode": "deathmatch"}], ids=str)
def test_view_size(settings):
    """PW21: at most 600 B more, with all that 4 holders can have out at once on one screen: 4 clouds, 4 wells, 4 canisters
    and 2 EMP shots."""
    g = game(powerups=True, **settings)
    for i in range(g.seats() if g.nteams > 2 else 12):
        g.add_bot(i % g.nteams)
    g.begin()
    run(g, 240)
    added = worst = 0
    for _ in range(10):
        run(g, 12)
        me = loaded(g, 4)
        ships = list(g.skiffs.values())
        for i, s in enumerate(ships):  # a fight round one ship
            s.pw.off = 140 if s.alive and i % 3 == 0 else 0
        g.pads[0].update(kind="speed", at=None)
        g.cans, g.emps = [], []
        for i in range(4):
            g._throw(ships[i], me.x + 90, me.y + 40, ("gas", "gravity")[i % 2])
            g.cans[-1].update(x=me.x - 100.0 - 9 * i, y=me.y - 100.0, tx=me.x + 90, ty=me.y + 40, vx=-118.4, vy=-119.6)
        for i in range(2):
            g._pw_emp(ships[i], 2.34)
            if len(g.emps) <= i:  # an ally or a wall at its muzzle
                g.emps.append({"id": g.pid_seq, "o": ships[i].pid, "tm": ships[i].side, "a": -2.34})
            g.emps[-1].update(x=me.x - 110.0, y=me.y - 105.0 - 9 * i)
        fill_bolts(g)
        fill_specials(g)
        for pid in g.skiffs:
            v = g.view(pid, g.ev_id - 40)
            added, worst = max(added, size(v) - size(plain(v))), max(worst, size(v))
        v = g.view(me.pid)
        assert [len(v[k]) for k in ("gz", "gw", "cn", "em")] == [4, 4, 4, 2]
        g.rics, g.wisps, g.flasks, g.cans, g.emps = [], [], [], [], []
    print(f"\npower-ups view ({g.arena.name}, {len(g.skiffs)} ships): {added} B added at most, {worst} B at worst")
    assert added <= 600


@pytest.mark.parametrize("mode", ["capture the flag", "deathmatch"])
def test_the_worst_view_of_24_bots_in_play(mode):
    """PW21: 4 teams of 6 bots playing by themselves, nothing filled in: every view of 2 minutes within the normal game's 8192 B."""
    g = sk.Game({"teams": 4, "powerups": True, "mode": mode}, random.Random(3))
    for i in range(24):
        g.add_bot(i % 4)
    g.begin()
    worst, zones = 0, 0
    for k in range(120 * 30):
        g.step(DT)
        zones = max(zones, len(g.clouds) + len(g.wells))
        if k % 10 == 0:
            worst = max(worst, *(size(g.view(p, g.ev_id - 40)) for p in g.skiffs))
    print(f"\n24 bots, {mode}: {worst} B at worst, {zones} zones at once")
    assert zones and worst <= 8192


def test_view_size_in_play():
    """PW21: median <= 4096 B in a fight."""
    g = game(powerups=True, arena="Orbital Yards")
    for i in range(12):
        g.add_bot(i % 2)
    g.begin()
    sizes = []
    for k in range(600):
        g.step(DT)
        if k == 200:
            for s in g.skiffs.values():
                if s.alive:
                    give(g, s, *sk.POWER_IDS)
        if k > 200 and k % 10 == 0:
            sizes += [size(g.view(p, g.ev_id - 40)) for p in g.skiffs]
    assert statistics.median(sizes) <= 4096


def _ticks():
    """240 ticks: (whole tick, the mode's own work in it), ms. Its work is timed itself: two crowds, one with and one
    without the mode, fight differently within a second, and that differs by more than the mode costs."""
    g = sk.Game({"teams": 4, "powerups": True}, random.Random(1))
    for i in range(24):
        g.add_bot(i % 4)
    g.begin()
    run(g, 200)
    own = [0.0]

    def timed(fn):
        def call(*a):
            t0 = time.perf_counter()
            out = fn(*a)
            own[0] += time.perf_counter() - t0
            return out
        return call
    for n in ("_pw_tick", "_pw_pull", "_pw_fly", "_pw_armor", "_pw_bot_look", "_pw_bot_worth", "_pw_bot_spot", "_pw_bot_post",
              "_pw_bot_zones", "_pw_bot_use", "_pw_bot_arm", "_pw_bot_spare"):
        setattr(g, n, timed(getattr(g, n)))
    ts, work = [], []
    for _ in range(240):
        for i, s in enumerate(g.skiffs.values()):  # one crowd in the open, in every zone's reach, alive again every tick
            s.alive, s.pen, s.down, s.hp, s.shield = True, False, 0.0, 10 ** 6, 0.0
            s.x, s.y = 12 * TILE + 12 * (i % 6), 5 * TILE + 12 * (i // 6)
        fill_bolts(g)
        if len(g.rics) < 16:
            fill_specials(g)
        loaded(g)
        g.wells = [{**w, "tm": -1} for w in g.wells]  # everyone's enemy
        g.clouds = [{**c, "tm": -1} for c in g.clouds]
        own[0], t0 = 0.0, time.perf_counter()
        g.step(DT)
        ts.append((time.perf_counter() - t0) * 1000)
        work.append(own[0] * 1000)
        assert sum(s.pw.held == g.tick for s in g.skiffs.values()) == 24 and len(g.clouds) == 8
    return ts, work


def test_tick_cost_with_every_zone_on_everyone():
    """PW10: 24 ships, 200 projectiles, 8 clouds and 8 wells over all of them, all boosted: T1's 24-ship limits, and at
    most 0.5 ms of it is the mode's."""
    for _run in range(3):  # a busy machine only adds time
        ts, work = _ticks()
        med, mx, mine = statistics.median(ts), max(ts), statistics.median(work)
        if med <= 6 and mx <= 20 and mine <= 0.5:
            break
    print(f"\npower-ups tick, 24 ships at every cap: median {med:.2f} ms, max {mx:.1f} ms; the mode's own work {mine:.3f} ms")
    assert med <= 12 and mx <= 40 and mine <= 1.0  # twice the budgets, as the other tick tests (cto I2b)


# ------------------------------------------------------------------------------- prediction trace (PW7)
def W(x, y, arm=0, left=90):
    return [x, y, arm, left]


ROW = (Y, "courtyard")
RUN = [(20, 1.0, 0.0)]
D = math.sqrt(0.5)
# name: (arena, start x, y, carrier, boost ticks, shield ticks, wells of the enemy (the oldest first), script)
POWER_TRACE = {
    "boosted": ("courtyard", 112.0, 176.0, False, 900, 0, [], [(20, 1.0, 0.0), (5, 0.0, 0.0)]),
    "boosted diagonal into a wall": ("courtyard", 176.0, 45.0, False, 900, 0, [], [(20, D, -D)]),
    "boosted into an inside corner": ("courtyard", 260.0, 180.0, False, 900, 0, [], [(30, D, -D)]),
    "boosted along a one-way bar": ("orbital", 600.0, 390.0, False, 900, 0, [], [(25, -D, D)]),
    "boosted carrier with a belt": ("pieces", 400.0, 272.0, True, 900, 0, [], [(20, 1.0, 0.0)]),
    "boosted carrier against a belt": ("pieces", 520.0, 272.0, True, 900, 0, [], [(30, -1.0, 0.0)]),
    "boost ending": ("courtyard", 112.0, 176.0, False, 9, 0, [], RUN),
    "idle in a well": ("courtyard", 859.0, Y, False, 0, 0, [W(700, 304)], [(95, 0.0, 0.0)]),
    "out from 100 px": ("courtyard", 800.0, Y, False, 0, 0, [W(700, 304)], [(95, 1.0, 0.0)]),
    "out from 110 px": ("courtyard", 810.0, Y, False, 0, 0, [W(700, 304)], [(95, 1.0, 0.0)]),
    "out from 110 px, two on one point": ("courtyard", 810.0, Y, False, 0, 0, [W(700, 304), W(700, 304)], [(95, 1.0, 0.0)]),
    "across, 20 px off the middle": ("courtyard", 560.0, 324.0, False, 0, 0, [W(700, 304, 8)], [(98, 1.0, 0.0)]),
    "from one well to the other 50 px on": ("courtyard", 690.0, 180.0, False, 900, 0, [W(700, 304), W(750, 304)], [(60, 1.0, 0.0)]),
    "the nearer one ends first": ("courtyard", 740.0, Y, False, 0, 0, [W(800, 304), W(700, 304, 0, 20)], [(60, 0.0, 0.0)]),
    "the nearer one still arming": ("courtyard", 740.0, Y, False, 0, 0, [W(840, 304), W(700, 304, 8)], [(60, 0.0, 0.0)]),
    "a well behind a wall": ("courtyard", 400.0, 200.0, False, 0, 0, [W(300, 190)], [(60, 0.0, 0.0)]),
    "a well behind a low wall": ("courtyard", 700.0, 128.0, False, 0, 0, [W(590, 140)], [(60, 0.0, 0.0)]),
    "a well behind a corner": ("courtyard", 290.0, 160.0, False, 0, 0, [W(370, 60)], [(60, 0.0, 0.0)]),
    "a well on a belt": ("pieces", 420.0, 280.0, False, 0, 0, [W(480, 272)], [(40, 0.0, 0.0), (40, -1.0, 0.0)]),
    "shielded, then not": ("courtyard", 800.0, Y, False, 0, 12, [W(700, 304)], [(40, 0.0, 0.0)]),
}
ARENA = {"courtyard": "Sunken Courtyard", "pieces": "Ley Crossing", "orbital": "Orbital Yards"}


def power_trace():
    cases = []
    for name, (arena, x, y, carrier, boost, shield, wells, script) in POWER_TRACE.items():
        g, a, b = duel(arena=ARENA[arena])
        far(a)
        g.pads = []
        b.x, b.y, b.carry = x, y, 0 if carrier else None
        b.pw.boost = boost
        g.wells = [{"id": i + 1, "o": "a", "tm": 0, "x": wx, "y": wy, "arm": arm, "left": left}
                   for i, (wx, wy, arm, left) in enumerate(wells)]
        rows = g.view("b")["gw"]
        k, ticks = 0, []
        for n, mx, my in script:
            for _ in range(n):
                b.mx, b.my, b.shield = mx, my, 1.0 if k < shield else 0.0
                g.move(b, DT)
                g._pw_tick()
                ticks.append([b.x, b.y, b.vx, b.vy])
                k += 1
        cases.append({"name": name, "arena": arena, "start": [x, y], "carrier": carrier, "boost": boost, "shield": shield,
                      "gw": rows, "side": 1, "script": [list(s) for s in script], "ticks": ticks})
    return {"orbital": sk.Arena("Orbital Yards").grid, "cases": cases}


def test_the_power_trace_is_what_the_server_does():
    """PW7: the client replays these to 1e-6 px (skimmerPieces.test.ts). SKIMMER_WRITE_TRACE=1 writes them, after
    test_skimmer.py has written its part of the file."""
    want = power_trace()
    by = {c["name"]: c for c in want["cases"]}
    for c in want["cases"]:  # PW7's bounds
        pts = [c["start"], *c["ticks"]]
        assert all(math.dist(p[:2], q[:2]) <= 16 for p, q in zip(pts, pts[1:])), c["name"]
    one, two = by["out from 110 px"], by["out from 110 px, two on one point"]
    assert one["ticks"] == two["ticks"] and one["ticks"][-1][0] > 860 and by["out from 100 px"]["ticks"][89][0] < 860
    assert by["boosted along a one-way bar"]["ticks"][-1][0] == pytest.approx(17.5 * TILE + 3 + 12)
    assert by["a well behind a wall"]["ticks"][-1][0] == pytest.approx(10.5 * TILE + 3 + 12, abs=1e-6)
    assert by["a well behind a low wall"]["ticks"][-1][0] == pytest.approx(21 * TILE + 12, abs=1e-6)
    turn = by["from one well to the other 50 px on"]["ticks"]
    assert turn[0][0] < 725 < turn[-1][0]  # the nearest one changes on the way
    if os.environ.get("SKIMMER_WRITE_TRACE"):
        with open(TRACE_FRONT) as f:
            all_ = json.load(f)
        with open(TRACE_FRONT, "w") as f:
            json.dump({**all_, "power": want}, f, separators=(",", ":"))
            f.write("\n")
    if os.path.exists(TRACE_FRONT):  # a full checkout
        with open(TRACE_FRONT) as f:
            got = json.load(f)["power"]
        assert got["orbital"] == want["orbital"] and len(got["cases"]) == len(want["cases"])
        for gc, wc in zip(got["cases"], want["cases"]):
            assert {k: v for k, v in gc.items() if k != "ticks"} == {k: v for k, v in wc.items() if k != "ticks"}
            for gt, wt in zip(gc["ticks"], wc["ticks"]):
                assert gt == pytest.approx(wt, abs=1e-6)

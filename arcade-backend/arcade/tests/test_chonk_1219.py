"""Chonk Sticks feedback 2026-12-19 (owner 9f9e2e5c; docs/arcade/chonk-sticks.md "Feedback 2026-12-19: smooth hook
chains, mine fixes, no bullseye"; CTO CK1-CK5): steps 15-18."""
import json
import pytest
import random
from pathlib import Path

from arcade.games import chonk as ch

WORD = "bull" + "seye"  # (spelled apart so this file doesn't count itself)


def game(n=2, seed=1):
    g = ch.Game({}, random.Random(seed))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    return g


# ---------------------------------------------------------------- step 15: the centre-hit kill is gone (CK1)
def test_no_centre_hit_kill_left_in_the_server_view_events_or_shop_text():
    src = Path(ch.__file__).read_text().lower()
    assert WORD not in src
    g = game(4)
    for _ in range(30 * 20):  # 20 s of a bot-free 2 v 2 (idle humans): views, static, shop text
        g.step(1 / 30)
    blob = json.dumps([g.static(), g.view("p0"), g.view(None), g.fx]).lower()
    assert WORD not in blob
    assert all(WORD not in ch.stat_text(s, lv).lower() for s in ch.SHOP_STATS for lv in range(ch.SHOP_MAX_LEVEL + 1))
    assert ch.stat_text("armor", 4) == f"-{round(ch.ARMOR_GAIN * 4, 2):g} per hit"


def test_no_test_file_mentions_it_either():
    here = Path(__file__).parent
    assert [p.name for p in here.glob("test_chonk*.py") if p.name != Path(__file__).name
            and WORD in p.read_text().lower()] == []


# ---------------------------------------------------------------- step 16: mines land where aimed (CK2)
from arcade.tests.test_chonk_inventory import DT, P, fx, give, mine_game, park, slot, steps, throw, use  # noqa: E402


def _nouse(g, pid):
    return [e for e in g.fx if e["k"] == "nouse" and e.get("to") == pid]


def test_a_mine_lands_exactly_at_the_click():
    g, a, b, c = mine_game()
    for x, y in ((480.4, 306.7), (300 + 249.0, 306.0), (300.0, 306 - 120.5)):
        a.inv[slot(a, "mines")]["cd"] = 0
        assert use(g, a, "mines", x, y)
        m = fx(g, "mine")[-1]
        assert (m["x"], m["y"]) == (x, y)


def test_out_of_range_or_refused_spots_place_nothing_cost_nothing_and_say_why_in_my_hud():
    g, a, b, c = mine_game()
    s = slot(a, "mines")
    g.fx.clear()
    assert not use(g, a, "mines", 300 + 251, 306)  # 1 past the range: no mine moved in to 250
    assert not fx(g, "mine") and a.inv[s]["n"] == 3 and a.inv[s]["cd"] == 0
    assert [e["why"] for e in _nouse(g, "a")] == [f"Too far: mines go within {P['mines']['range']} of you."]
    assert not use(g, a, "mines", 70, 306)  # the stall band
    assert _nouse(g, "a")[-1]["why"] == "Not next to your shop."
    assert all(e.get("to") == "a" for e in g.fx if e["k"] == "nouse")  # (the room sends a `to` fx to that player only)


def test_the_spacing_refusal_never_counts_an_enemy_mine_i_cant_see():
    g, a, b, c = mine_game()
    b.x, b.y = 1500, 306  # far: the enemy mine below is fogged for a
    g.effects.append({"k": "mine", "tm": 1, "o": "b", "x": 480, "y": 306, "r": 14, "arm": 0})
    enemy = g.effects[-1]
    a.x, a.y = 300, 306
    assert not g.sees_fx(a, enemy)
    assert g.mine_refusal(a, P["mines"], 480 + 20, 306) is None  # same reply as with no mine there
    g.effects.remove(enemy)
    assert g.mine_refusal(a, P["mines"], 480 + 20, 306) is None
    g.effects.append(enemy)
    a.x = 480 - 60  # within 100: now a sees it, and it counts
    assert g.sees_fx(a, enemy) and g.mine_refusal(a, P["mines"], 480 + 20, 306) == "Too close to another mine."


def test_mine_targets_are_finite_and_in_bounds():
    g, a, b, c = mine_game()
    for tx, ty in ((float("nan"), 306), (float("inf"), 306), ("x", None), (1e300, -1e300), (None, None)):
        a.inv[slot(a, "mines")]["cd"] = 0
        g.ticks += 1
        g.use_item("a", slot(a, "mines"), {"tx": tx, "ty": ty})
    for m in fx(g, "mine"):
        assert 0 <= m["x"] <= ch.W and 0 <= m["y"] <= ch.H


def _drag_over_two_mines(g, a, b):
    a.x, a.y = 300, 150
    b.x, b.y = 700, 150
    h = throw(g, a, b.x, b.y)
    while h["cargo"] != b.pid and h in g.hooks:
        g.step(DT)
    assert h["cargo"] == b.pid
    for x in (480, 530):  # laid on the way back (the hook would carry them off on its way out)
        g.effects.append({"k": "mine", "tm": 0, "o": "a", "x": x, "y": 150, "r": 14, "arm": 0})
    hp0 = b.hp
    while h in g.hooks and b.x > 400:
        g.step(DT)
    return hp0


def test_a_dragged_enemy_sets_off_my_mine_once_per_drag():
    g, a, b, c = mine_game()
    g.effects[:] = [e for e in g.effects if e["k"] != "mine"]
    hp0 = _drag_over_two_mines(g, a, b)
    left = fx(g, "mine")
    assert len(left) == 1  # the first it crossed went off, the second stands
    assert hp0 - b.hp == pytest.approx(g.hit_damage(P["mines"]["dmg"], a, b))


def test_mines_stay_hookable():
    g, a, b, c = mine_game()
    a.y = 150
    assert use(g, a, "mines", 480, 150)
    m = fx(g, "mine")[0]
    b.x, b.y = 1150, 150
    h = throw(g, b, 0, 150)
    while h["cargo"] is not m and h in g.hooks:
        g.step(DT)
    assert m["carry"] == h["id"]


def test_step_time_with_ten_chonks_and_every_mine_out():
    """CK3: step() median with 10 chonks and all 30 mines out stays within +0.2 ms of the same match with none."""
    import statistics
    import time

    def median(mines):
        g = game(10)
        for c in g.chonks.values():
            c.shield = 0
        if mines:
            for i, c in enumerate(g.chonks.values()):
                for k in range(3):
                    x = 150 + 60 * k if c.team == 0 else ch.W - 150 - 60 * k
                    g.effects.append({"k": "mine", "tm": c.team, "o": c.pid, "x": x, "y": 30 + 55 * i, "r": 14,
                                      "arm": 0})
        ts = []
        for _ in range(150):
            t0 = time.perf_counter()
            g.step(DT)
            ts.append(time.perf_counter() - t0)
        return statistics.median(ts) * 1000

    none, full = min(median(False) for _ in range(3)), min(median(True) for _ in range(3))
    print(f"step median {none:.3f} ms, with 30 mines {full:.3f} ms")
    assert full - none < 0.2


# ---------------------------------------------------------------- step 17: the return is never too fast (CK5)
def test_return_never_faster_than_the_throw_at_every_speed_level_and_catch_distance():
    rows = []
    for lv in range(ch.SHOP_MAX_LEVEL + 1):
        s = ch.hook_speed_at(lv)
        for d in (100, 400, 818, ch.W, ch.HOOK_LENGTH[-1]):
            back = ch.drag_speed(s, d)
            assert back <= s and d / back >= d / s
        rows.append(f"S{lv} {s:.0f} u/s: drag {ch.drag_speed(s):.0f} u/s, 818 u in {818 / ch.drag_speed(s):.2f} s")
    print("\n".join(rows))


def test_a_max_level_full_hook_still_takes_about_8_s_there_and_back():
    """Owner 'chonk extreme hooks': length 20 + speed 20, nothing caught: out to the end and home in ~8 s."""
    g = game(2)
    a, b = g.chonks["p0"], g.chonks["p1"]
    a.up["hook_length"] = a.up["hook_speed"] = ch.SHOP_MAX_LEVEL
    a.shield = b.shield = 0
    b.x, b.y = ch.W - 30, 20  # out of the way
    a.x, a.y, a.cd = 200, 306, 0
    trip = ch.round_trip(a.hook_range, a.hook_speed)
    assert trip == pytest.approx(8.0, abs=0.1)
    g.command(a.pid, {"ax": 200, "ay": 0, "act": "hook"})  # straight up: bounces top/bottom, clear of the fountain
    t = 0.0
    g.step(DT)
    while any(h["o"] == a.pid for h in g.hooks) and t < 20:
        g.step(DT)
        t += DT
    print(f"max-level empty round trip {t:.2f} s (formula {trip:.2f} s)")
    assert t == pytest.approx(8.0, abs=0.5)

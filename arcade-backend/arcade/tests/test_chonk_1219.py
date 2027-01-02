"""Chonk Sticks feedback 2026-12-19 (owner 9f9e2e5c; docs/arcade/chonk-sticks.md "Feedback 2026-12-19: smooth hook
chains, mine fixes, no bullseye"; CTO CK1-CK5): steps 15-18."""
import json
import math
import pytest
import random
from pathlib import Path

from arcade.games import chonk as ch
from arcade.tests.timing import perf_scale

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
            t0 = time.thread_time()
            g.step(DT)
            ts.append(time.thread_time() - t0)
        return statistics.median(ts) * 1000

    none, full = min(median(False) for _ in range(3)), min(median(True) for _ in range(3))
    print(f"step median {none:.3f} ms, with 30 mines {full:.3f} ms")
    assert full - none < 0.2 * perf_scale()  # a slow or loaded machine gets more (timing.py)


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


# ---------------------------------------------------------------- step 18: a chain that never crosses itself (CK4)
import os  # noqa: E402

CUT_FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/chonkChainCut.fixture.json"


def crossings(pts):
    """Pairs of non-adjacent links that meet (touching counts)."""
    return [(i, j) for i in range(len(pts) - 1) for j in range(i + 2, len(pts) - 1)
            if ch.seg_cross(*pts[i], *pts[i + 1], *pts[j], *pts[j + 1]) is not None]


def bent_path(rng, n):
    """A thrower, n - 2 bends and a tip: int points on the map, each leg turning hard (loops galore)."""
    pts = [(rng.randrange(ch.W), rng.randrange(ch.H))]
    a = rng.uniform(0, 6.3)
    while len(pts) < n:
        a += rng.uniform(1.2, 3.0) * rng.choice((-1, 1))
        d = rng.uniform(40, 500)
        x, y = round(pts[-1][0] + d * math.cos(a)), round(pts[-1][1] + d * math.sin(a))
        if 0 <= x <= ch.W and 0 <= y <= ch.H and (x, y) != pts[-1]:
            pts.append((x, y))
    return pts


def cut_cases():
    rng = random.Random(1219)
    return [bent_path(rng, rng.randrange(3, 40)) for _ in range(600)]


def test_cut_loops_leaves_no_crossing_on_600_random_bent_paths_and_keeps_both_ends():
    looped = 0
    for pts in cut_cases():
        out = ch.cut_loops(pts)
        looped += bool(crossings(pts))
        assert crossings(out) == [], pts
        assert out[0] == pts[0] and out[-1] == pts[-1]
        assert ch.cut_loops(out) == out  # nothing left to cut
        assert all(p != q for p, q in zip(out, out[1:]))  # no zero-length links
    assert looped > 300  # (the cases really are tangled)


def test_server_and_client_cut_loops_share_a_fixture():
    """chonkChainCut.fixture.json = cut_loops on the first 150 cases (CHONK_WRITE_FIXTURES=1 writes it); vitest runs
    chonkChainPath.ts cutLoops on the same input and wants identical points."""
    want = [{"in": [list(p) for p in pts], "out": [list(p) for p in ch.cut_loops(pts)]} for pts in cut_cases()[:150]]
    if os.environ.get("CHONK_WRITE_FIXTURES"):
        CUT_FIXTURE.write_text(json.dumps(want, separators=(",", ":")) + "\n")
    if not CUT_FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted (container): vitest checks the fixture there")
    assert json.loads(CUT_FIXTURE.read_text()) == want


def _sent_chain(g, h, o):
    row = g._hook_row(h)
    b = row.get("b", [])
    return [(o.x, o.y)] + [(b[i], b[i + 1]) for i in range(0, len(b), 2)] + [(h["x"], h["y"])]


def test_a_bent_throw_and_a_circling_thrower_never_send_a_crossed_chain():
    from arcade.tests.test_chonk_chain import game as cgame, left_right, park, throw as cthrow, walk_to
    for seed, (ax, ay) in enumerate(((ch.W, 20), (ch.W, 590), (900, 0), (ch.W, 300))):
        g = cgame()
        a, b = left_right(g)
        park(b)
        a.up["hook_length"] = 6
        a.x, a.y = 250, 300
        h = cthrow(g, a, ax, ay)
        k = 0
        while h in g.hooks and k < 600:
            ang = k * 0.2
            walk_to(a, 250 + 120 * math.cos(ang), 300 + 120 * math.sin(ang))
            g.step(DT)
            k += 1
            if h in g.hooks and not h.get("st"):
                pts = [(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])]
                assert crossings(pts) == [], (seed, k)


def test_the_uncross_check_costs_little_per_tick():
    """CK4: each tick only the links that moved are checked: 10 hooks with 64-point chains cost well under 1 ms. The
    fastest of 10 batches: a busy machine only ever adds time, so the fastest is the code's own cost."""
    import time
    g = game(10)
    hooks = []
    for i, c in enumerate(g.chonks.values()):
        c.x, c.y = 100 + 140 * i, 300
        pts = [(c.x + 4 * k, 300 + 120 * math.sin(k / 6) + i) for k in range(64)]
        lp = [0.0]
        for p, q in zip(pts, pts[1:]):
            lp.append(lp[-1] + math.dist(p, q))
        h = {"o": c.pid, "x": pts[-1][0] + 5, "y": pts[-1][1], "path": pts, "lp": lp, "walk": [pts[0]], "lw": [0.0],
             "ri": 0}
        hooks.append((h, c))
    batches = []
    for _ in range(10):
        t0 = time.thread_time()
        for _ in range(5):
            for h, c in hooks:
                g._uncross(h, c)
        batches.append((time.thread_time() - t0) / 5 * 1000)
    per_tick = min(batches)
    print(f"uncross: {per_tick:.3f} ms a tick for 10 hooks of 64 points")
    assert per_tick < 1.0 * perf_scale() and all(len(h["path"]) == 64 for h, _ in hooks)


def test_a_refused_mine_never_throws_the_hook_or_starts_any_cooldown():
    """Live check 98b7ec50: Q out of range. The `use` message alone (through command(), as the client sends it) throws
    nothing: hook ready (cd 0), no hook out, the mine slot's cooldown and charges untouched. (A later left click on the
    play view is the hook throw by design: arenaInput's click act.)"""
    g, a, b, c = mine_game()
    s = slot(a, "mines")
    a.cd = 0.0
    hooks = len(g.hooks)
    g.ticks += 1
    g.command("a", {"act": "use", "slot": s, "tx": 300 + 300, "ty": 306, "mx": 0, "my": 0, "ax": 600, "ay": 306})
    steps(g, 0.2)
    assert not fx(g, "mine")
    assert a.cd == 0.0 and len(g.hooks) == hooks and not a.want_hook
    assert a.inv[s]["cd"] == 0 and a.inv[s]["n"] == 3
    assert g.view("a")["me"]["cd"] == 0

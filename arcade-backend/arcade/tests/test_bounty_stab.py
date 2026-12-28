"""Bounty Hunters, owner feedback f4e2a806 (docs/arcade/bounty-hunters.md, last section): "i can be next to someone and i
can't hit them". The one hit rule (shared with the client's reach mark through bountyStab.fixture.json) and the bounded
lag compensation (docs/tech/feedback-2026-12-28.md SR1-SR8)."""
import json
import math
import os
import random

import pytest

from arcade.games import bounty

from .test_bounty_predict import FRONT, WRITE

DT = 1 / 30
LAG = 0.301  # s: the round trip, the view smoothing and half a tick, as measured (the plan's "Why it feels wrong")
CASES_FRONT = os.path.join(FRONT, "bountyStab.fixture.json")


def pair(ax=300.0, ay=600.0, bx=332.0, by=600.0):
    """a and b on open floor, shields down, with enough ticks behind them for a full history."""
    g = bounty.Game({}, random.Random(1))
    for pid in ("a", "b"):
        g.add_player(pid, pid.upper())
        g.hunters[pid].shield = 0
    a, b = g.hunters["a"], g.hunters["b"]
    a.x, a.y, b.x, b.y = ax, ay, bx, by
    g.command("b", {"mx": 0, "my": 0, "ax": bx + 50, "ay": by})
    for _ in range(15):
        g.step(DT)
    g.fx.clear()
    return g, a, b


def walk(g, pid, mx, my, seconds):
    for _ in range(round(seconds / DT)):
        g.command(pid, {"mx": mx, "my": my})
        g.step(DT)


def stab(g, at, **extra):
    g.command("a", {"mx": 0, "my": 0, "ax": at[0], "ay": at[1], "act": "fire", **extra})
    g.step(DT)


def hits(g, kind="hit"):
    return [e for e in g.fx if e["k"] == kind]


# ------------------------------------------------------------------------------- the hit rule
def stab_cases():
    """[x, y, facing, target x, target y, hit]: the rule's edges, all round, and walls."""
    g = bounty.Game({}, random.Random(1))
    rows = []
    x, y = 300.0, 520.0  # open floor
    for a in (0.0, math.pi / 2, math.pi, -math.pi / 2, 2.5):
        for d in (10.0, 23.9, 24.1, 32.0, 45.0, 58.0, 64.0, 79.9, 80.1):
            edge = 60 + math.degrees(math.asin(min(1, 16 / d)))
            for deg in (0, 30, -59, edge - 0.3, 0.3 - edge, edge + 0.3, -edge - 0.3, 179):
                t = a + math.radians(deg)
                want = d <= 80 and (d < 24 or abs(deg) <= edge)
                rows.append(([x, y, a, x + math.cos(t) * d, y + math.sin(t) * d], want))
    rows += [
        ([300.0, 520.0, 0.0, 380.0, 520.0], True),  # straight ahead, exactly 80 u
        ([300.0, 520.0, 0.0, 276.0, 520.0], False),  # exactly 24 u behind
        ([340.0, 300.0, 0.0, 415.0, 300.0], False),  # the wall (360, 180, 60, 240) is in between
        ([340.0, 430.0, 0.0, 400.0, 440.0], True),  # just south of its corner: a clear line
        ([684.0, 145.0, 0.0, 720.0, 145.0], False),  # into the north block
        ([500.0, 455.0, math.pi / 2, 500.0, 530.0], False),  # across the thin block (480, 470, 110, 50)
        ([470.0, 455.0, 0.9, 500.0, 460.0], True),  # along its face
    ]
    for (sx, sy, a, tx, ty), want in rows:
        assert g._reaches(sx, sy, a, tx, ty) is want, (sx, sy, a, tx, ty)
    return [[*case, int(want)] for case, want in rows]


def test_the_hit_rules_edges_and_the_shared_case_file():
    """Straight ahead 80 u, 60 degrees plus the body, under 24 u at any angle, no walls. The same file checks the client's
    reach mark (bountyStab.test.ts, RM1); regenerate it with BOUNTY_WRITE_FIXTURES=1."""
    cases = stab_cases()
    if WRITE:
        with open(CASES_FRONT, "w") as f:
            json.dump(cases, f, separators=(",", ":"))
            f.write("\n")
    if os.path.exists(CASES_FRONT):
        with open(CASES_FRONT) as f:
            got = json.load(f)
        assert len(got) == len(cases)
        for g, w in zip(got, cases):
            assert g == pytest.approx(w, abs=1e-9)


def test_the_rules_numbers_come_from_one_place():
    r = bounty.prediction_rules()
    assert (r["STAB_REACH"], r["STAB_CLOSE"]) == (64, 24) and r["STAB_ARC"] == pytest.approx(math.pi / 3)
    assert bounty.STAB_HIT == 80


# ------------------------------------------------------------------------------- lag compensation
@pytest.mark.parametrize("gap", [32.0, 70.0])
def test_someone_walking_away_who_is_drawn_in_reach_is_hit(gap):
    g, a, b = pair(bx=300.0 + gap)
    ts = g.view("a")["me"]["ts"]  # the frame on a's screen: b stands `gap` away
    walk(g, "b", 1, 0, LAG)
    assert b.x - a.x > gap + 35
    stab(g, (b.x, b.y), vt=ts)
    assert len(hits(g)) == 1 and b.hp == bounty.HP - bounty.DAGGER_DMG


def test_the_drawn_place_is_what_lands_it():
    g, a, b = pair(bx=370.0)
    walk(g, "b", 1, 0, LAG)
    stab(g, (b.x, b.y))  # no vt (an old page): only where b is now, 109 u away
    assert not hits(g)


def test_out_of_reach_in_both_places_is_a_miss():
    g, a, b = pair(bx=384.0)
    ts = g.view("a")["me"]["ts"]
    walk(g, "b", 1, 0, LAG)
    stab(g, (b.x, b.y), vt=ts)
    assert not hits(g)


def test_someone_who_walked_into_reach_since_is_hit_too_and_both_places_are_one_hit():
    g, a, b = pair(bx=400.0)
    ts = g.view("a")["me"]["ts"]  # drawn out of reach
    walk(g, "b", -1, 0, LAG)
    stab(g, (b.x, b.y), vt=ts)
    assert len(hits(g)) == 1
    g, a, b = pair()
    stab(g, (b.x, b.y), vt=g.t - 0.2)  # in reach now and then
    assert len(hits(g)) == 1 and b.hp == bounty.HP - bounty.DAGGER_DMG


def test_a_dash_escapes():
    g, a, b = pair()
    ts = g.view("a")["me"]["ts"]
    g.command("b", {"mx": 1, "my": 0, "ax": 900, "ay": 600, "act": "dash"})
    g.step(DT)
    walk(g, "b", 0, 0, 0.1)
    assert b.x - a.x > 80
    stab(g, (b.x, b.y), vt=ts)
    assert not hits(g)


@pytest.mark.parametrize("vt", ["12.3", "now", float("nan"), float("inf"), float("-inf"), None, True, [1], {"t": 1}])
def test_a_junk_vt_means_now(vt):
    g, a, b = pair(bx=370.0)
    walk(g, "b", 1, 0, LAG)
    stab(g, (b.x, b.y), vt=vt)
    assert not hits(g) and a.vt is None
    g, a, b = pair()
    stab(g, (b.x, b.y), vt=vt)
    assert len(hits(g)) == 1  # and the stab itself still works


@pytest.mark.parametrize("vt", [0, -1e300, -10 ** 400, 10 ** 400, 1e300])
def test_the_far_past_and_the_future_gain_nothing(vt):
    g, a, b = pair(bx=370.0)
    walk(g, "b", 1, 0, 0.5)  # in reach only more than 0.35 s ago
    stab(g, (b.x, b.y), vt=vt)
    assert not hits(g)


def test_the_clamp_is_350_ms_when_the_stab_runs():
    g, a, b = pair(bx=370.0)
    walk(g, "b", 1, 0, 1.0)
    now = g.t
    x, _ = g._place_at(b.hist, now - 0.35, b.x, b.y)
    assert b.x - x == pytest.approx(0.35 * bounty.SPEED, abs=0.01)  # the history covers it, between ticks too
    assert len(b.hist) == bounty.HISTORY and g._place_at(b.hist, now - 0.5, b.x, b.y) is None


def test_walls_are_judged_from_you_to_each_place():
    # b goes round the corner of the block (360, 180, 60, 240): drawn in the open, now behind it
    g, a, b = pair(330.0, 440.0, 390.0, 440.0)
    drawn = g.t - 0.1
    b.hist.clear()
    b.hist.extend([(g.t - 0.2, 390.0, 440.0), (g.t - 0.05, 390.0, 440.0)])
    a.x, a.y = 335.0, 430.0
    assert g._blocked(a.x, a.y, 430.0, 400.0)
    b.x, b.y = 430.0, 400.0
    stab(g, (390, 440), vt=drawn)
    assert len(hits(g)) == 1
    # the wall in between at both places: no hit
    g, a, b = pair(340.0, 300.0, 415.0, 300.0)
    b.x, b.y = 438.0, 300.0
    b.hist.clear()
    b.hist.extend([(g.t - 0.2, 436.0, 310.0), (g.t - 0.05, 436.0, 310.0)])
    a.x = 344.0
    stab(g, (438, 300), vt=g.t - 0.1)
    assert not hits(g)


def test_cloak_shield_and_death_are_todays():
    g, a, b = pair()
    ts = g.view("a")["me"]["ts"]
    g.command("b", {"mx": 1, "my": 0, "act": "cloak"})
    g.step(DT)
    stab(g, (b.x, b.y), vt=ts)
    assert not hits(g) and b.hp == bounty.HP
    g, a, b = pair()
    ts = g.view("a")["me"]["ts"]
    b.shield = 1.0
    stab(g, (b.x, b.y), vt=ts)
    assert not hits(g) and len(hits(g, "block")) == 1
    g, a, b = pair()
    ts = g.view("a")["me"]["ts"]
    b.alive, b.respawn = False, 2.0
    stab(g, (b.x, b.y), vt=ts)
    assert not hits(g)


def test_a_respawn_and_a_drop_in_have_no_past():
    g, a, b = pair()
    b.alive, b.respawn, b.hp = False, DT / 2, 0
    ts = g.view("a")["me"]["ts"]
    g.step(DT)
    b.shield = 0
    assert b.alive and len(b.hist) <= 1 and math.hypot(b.x - a.x, b.y - a.y) > 80
    stab(g, (332, 600), vt=ts)
    assert not hits(g)
    # a drop-in, a tenth of a second after arriving: only the place now counts
    g.add_player("c", "C")
    c = g.hunters["c"]
    c.shield, c.x, c.y = 0, 360.0, 600.0
    ts = g.t - 0.3
    for _ in range(3):
        g.step(DT)
    assert g._place_at(c.hist, ts, c.x, c.y) is None
    a.cd["fire"] = a.root = 0
    stab(g, (c.x, c.y), vt=ts)
    assert [e["v"] for e in hits(g)] == ["c"]


def test_a_bots_seat_taken_by_a_drop_in_leaves_no_trace():
    g, a, b = pair()
    while len(g.hunters) < 8:
        g.add_bot()
    g.begin()
    bot = g.hunters[list(g.hunters)[-1]]
    bot.x, bot.y = 340.0, 600.0
    b.x = b.y = 900.0
    assert g.add_player("c", "C") and bot.pid not in g.hunters
    c = g.hunters["c"]
    assert not c.hist and c.hist is not bot.hist


def test_decoys_are_compensated_like_hunters_so_a_miss_never_gives_one_away():
    g, a, b = pair(bx=370.0)
    b.a = 0.0
    g.command("b", {"mx": 1, "my": 0, "act": "decoy"})
    g.step(DT)
    b.x = b.y = 900.0
    d = g.decoys[0]
    walk(g, "b", 0, 0, 0.2)
    ts = g.view("a")["me"]["ts"]
    d["x"], d["hist"] = 370.0, type(d["hist"])([(ts, 370.0, 600.0)], maxlen=bounty.HISTORY)
    walk(g, "b", 0, 0, LAG)
    assert d["x"] - a.x > 100
    stab(g, (d["x"], d["y"]), vt=ts)
    assert not g.decoys and hits(g, "poof")
    # your own decoy: never
    g.command("a", {"mx": 1, "my": 0, "act": "decoy"})
    g.step(DT)
    a.cd["fire"] = a.root = 0
    stab(g, (a.x + 50, a.y), vt=g.t)
    assert len(g.decoys) == 1


def test_two_clicks_in_one_tick_are_one_stab_with_the_newest_screen():
    g, a, b = pair(bx=370.0)
    ts = g.view("a")["me"]["ts"]
    walk(g, "b", 1, 0, LAG)
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": b.y, "act": "fire", "vt": "x"})
    stab(g, (b.x, b.y), vt=ts)
    assert len(hits(g, "stab")) == 1 and len(hits(g)) == 1


def test_a_vt_never_outlives_its_click():
    g, a, b = pair(bx=370.0)
    a.cd["fire"] = 0.3
    stab(g, (b.x, b.y), vt=g.t)  # refused by the cooldown
    assert a.vt is None and not hits(g, "stab")
    for drop in (lambda: g.let_go("a"), lambda: g.command("a", {"act": "stop", "ax": 0, "ay": 0})):
        g.command("a", {"act": "fire", "ax": b.x, "ay": b.y, "vt": g.t})
        assert a.vt is not None
        drop()
        assert a.vt is None and not a.want
    g.command("a", {"act": "fire", "ax": b.x, "ay": b.y, "vt": g.t})
    a.alive, a.respawn = False, 1.0
    g.step(DT)
    assert a.vt is None
    g.command("a", {"act": "dash", "vt": g.t})
    assert a.vt is None  # only a stab has one


def test_bots_get_no_compensation():
    g, a, b = pair(bx=370.0)
    walk(g, "b", 1, 0, LAG)
    g.bots.add("a")
    a.ax, a.ay, a.vt = b.x, b.y, g.t - 0.3
    g._stab(a)
    assert not hits(g)


def test_no_view_shows_anyones_past():
    g, a, b = pair()
    stab(g, (b.x, b.y), vt=g.t - 0.1)
    for pid in ("a", "b", None):
        v = g.view(pid)
        text = json.dumps(v)
        assert "hist" not in text and '"vt"' not in text
        assert all("ts" not in h for h in v["hunters"])
    assert g.view("a")["me"]["ts"] == pytest.approx(g.t, abs=1e-4)
    e = hits(g)[0]
    assert (e["x"], e["y"]) == (round(b.x, 1), round(b.y, 1))  # effects use the place now

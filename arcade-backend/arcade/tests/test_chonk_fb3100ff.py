"""Chonk Sticks feedback 3100ff6d "Bounced hooks bend only near the hit" (owner: a Wall bounce must never be deleted from
the hook's history; bounces are the fixed control points; only small tangles iron out, over ~2 s relative to hook speed).

Server half: cut_loops / _uncross / _cap_path never drop a bounce, the row names its bounces (`bn`) and, after a tangle
was cut, how long the client takes to iron it out (`ir`). The client half is chonkBounceFixed.test.ts (same fixture)."""
import json
import math
import os
import random
from pathlib import Path

import pytest

from arcade.games import chonk as ch
from arcade.tests.test_chonk_1219 import bent_path, crossings
from arcade.tests.test_chonk_chain import DT, game, left_right, park, throw, walk_to, wall

FIXED_FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/chonkChainCutFixed.fixture.json"


def fixed_cases():
    """600 tangled paths, each with a seeded third of its inner points marked as bounces."""
    rng = random.Random(3100)
    out = []
    for _ in range(600):
        pts = bent_path(rng, rng.randrange(4, 40))
        fix = sorted(k for k in range(1, len(pts) - 1) if rng.random() < 0.33)
        out.append((pts, fix))
    return out


def loop_free_crossings(pts, fixed):
    """Crossings whose loop (the points between the two links) holds no bounce: the tangles left."""
    return [(i, j) for i, j in crossings(pts) if not any(p in fixed for p in pts[i + 1:j + 1])]


def test_cut_loops_never_drops_a_bounce_and_still_irons_every_tangle():
    kept_some = 0
    for pts, fix in fixed_cases():
        fixed = {pts[k] for k in fix}
        out = ch.cut_loops(pts, fixed)
        assert out[0] == pts[0] and out[-1] == pts[-1]
        assert all(p in out for p in fixed), pts  # every bounce survives
        assert [p for p in out if p in fixed] == [p for p in pts if p in fixed]  # in their order
        assert loop_free_crossings(out, fixed) == [], pts  # nothing but bounce loops left
        assert ch.cut_loops(out, fixed) == out
        kept_some += bool(crossings(out))
    assert kept_some > 50  # (bounce loops really were kept)


def test_without_bounces_cut_loops_is_unchanged():
    for pts, _ in fixed_cases()[:200]:
        assert ch.cut_loops(pts, set()) == ch.cut_loops(pts)


def test_server_and_client_share_the_fixed_point_fixture():
    """chonkChainCutFixed.fixture.json = cut_loops with bounces on the first 150 cases (CHONK_WRITE_FIXTURES=1 writes
    it); vitest runs chonkChainPath.ts cutLoops with the same fix flags and wants identical points."""
    want = [{"in": [list(p) for p in pts], "fix": fix, "out": [list(p) for p in ch.cut_loops(pts, {pts[k] for k in fix})]}
            for pts, fix in fixed_cases()[:150]]
    if os.environ.get("CHONK_WRITE_FIXTURES"):
        FIXED_FIXTURE.write_text(json.dumps(want, separators=(",", ":")) + "\n")
    if not FIXED_FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted (container): vitest checks the fixture there")
    assert json.loads(FIXED_FIXTURE.read_text()) == want


def test_cap_path_never_drops_a_bounce():
    g = game()
    rng = random.Random(7)
    P = [(100 + 10 * i, 300 + rng.randrange(-40, 40)) for i in range(ch.PAIR_PTS + 40)]
    fixed = {P[k] for k in range(1, len(P) - 1, 3)}
    out = g._cap_path(P, fixed)
    assert len(out) == ch.PAIR_PTS and all(p in out for p in fixed)
    many = {P[k] for k in range(1, len(P) - 1)}  # (more bounces than the cap: all kept, nothing else to drop)
    assert g._cap_path(P, many) == P


def circle_over_a_bounce(g, a, h, ticks=3000, on_tick=None):
    k = 0
    while not h["back"] and k < ticks:
        ang = k * 0.25
        walk_to(a, 250 + 150 * math.cos(ang), 300 + 150 * math.sin(ang))
        g.step(DT)
        k += 1
        if on_tick:
            on_tick(k)


def test_a_bounce_survives_the_thrower_circling_over_the_chain_and_the_row_names_it():
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 20
    a.x, a.y = 250, 300
    wall(g, a.team, 330, 260, 20, 80)
    h = throw(g, a, ch.W, 300)
    seen = []

    def check(k):
        pts = [(a.x, a.y)] + g.chain_pts(h) + [(h["x"], h["y"])]
        assert all(p in pts for p in h.get("bnc", ())), k
        if h.get("bnc"):
            row = g._hook_row(h)
            b, bn = row["b"], row.get("bn", [])  # runs [first, count] of b point indices
            got = {(b[2 * q], b[2 * q + 1]) for i in range(0, len(bn), 2) for q in range(bn[i], bn[i] + bn[i + 1])}
            assert got == {(round(x), round(y)) for x, y in h["bnc"]}, k
            seen.append(k)

    circle_over_a_bounce(g, a, h, on_tick=check)
    assert h.get("bnc") and len(seen) > 20


def test_a_cut_tangle_flags_the_row_with_its_iron_time():
    """No Wall: circling over the laid chain makes tangles; the tick one is cut the row says how long to iron it out."""
    g = game()
    a, b = left_right(g)
    park(b)
    a.up["hook_length"] = 20
    a.x, a.y = 250, 300
    h = throw(g, a, ch.W, 300)
    irs = []

    def check(_k):
        if "ir" in (row := g._hook_row(h)):
            irs.append(row["ir"])

    circle_over_a_bounce(g, a, h, on_tick=check)
    assert irs and set(irs) == {ch.iron_s(h["sp"])}


def test_iron_time_is_two_seconds_at_the_base_hook_speed_and_shorter_when_faster():
    assert ch.iron_s(ch.HOOK_SPEED_BASE) == 2.0
    assert ch.iron_s(2 * ch.HOOK_SPEED_BASE) == 1.0
    assert ch.iron_s(ch.HOOK_SPEED_BASE * ch.HOOK_SPEED_GROWTH ** 10) < ch.iron_s(ch.HOOK_SPEED_BASE * ch.HOOK_SPEED_GROWTH ** 5) < 2.0

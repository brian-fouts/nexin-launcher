"""Chonk Sticks feedback 2026-12-25: 94dd9664 (the hook head points as thrown along its leg, out and home, and turns
only at a bounce) and 69ff784b (the game-over table's items as rows for pictures)."""
import math
import random

from arcade.games import chonk as ch

DT = 1 / 30


def game():
    g = ch.Game({"kill_limit": 999}, random.Random(3))
    g.add_player("a", "Ann")
    g.add_player("b", "Bo")
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    a, b = (g.chonks[p] for p in "ab")
    if a.team:
        a, b = b, a
    b.alive, b.respawn = False, 99.0  # nobody to catch
    return g, a


def fly(g, a, ang, walk=(0, 0)):
    """The whole flight: per tick (coming home?, the row's head direction)."""
    a.cd = 0
    g.command(a.pid, {"ax": a.x + 500 * math.cos(ang), "ay": a.y + 500 * math.sin(ang), "act": "hook"})
    out, h = [], None
    for _ in range(900):
        g.snack = None
        a.mx, a.my = walk
        g.step(DT)
        h = h or next(q for q in g.hooks if q["o"] == a.pid)
        if h not in g.hooks:
            return h, out
        out.append((h["back"], g._hook_row(h)["ha"], h["x"], h["y"]))
    raise AssertionError("never came home")


def test_no_bounce_no_rotation_out_or_home_even_when_the_thrower_walks():
    for walk in ((0, 0), (0, 1)):
        g, a = game()
        a.x, a.y = ch.REF_X, 150
        h, rows = fly(g, a, 0.15, walk)
        assert any(r[0] for r in rows) and any(not r[0] for r in rows)
        assert h["nb"] == 0 and len({r[1] for r in rows}) == 1 and abs(rows[0][1] - math.degrees(0.15)) < 3


def test_each_leg_keeps_its_thrown_direction_and_home_is_the_way_out_in_reverse():
    g, a = game()
    a.up["hook_length"] = 6
    a.x, a.y = ch.REF_X, 150
    h, rows = fly(g, a, -1.0)
    assert h["nb"] >= 1
    seq = lambda rs: [r[1] for i, r in enumerate(rs) if i == 0 or rs[i - 1][1] != r[1]]
    out, home = seq([r for r in rows if not r[0]]), seq([r for r in rows if r[0]])
    assert abs(out[0] + math.degrees(1.0)) < 3 and out[1] == -out[0]  # off the top edge
    assert home == out[::-1]


def test_home_it_turns_at_the_bounce_not_when_it_starts_back():
    g, a = game()
    a.up["hook_length"] = 6
    a.x, a.y = ch.REF_X, 150
    h, rows = fly(g, a, -1.0)
    turns = [i for i in range(1, len(rows)) if rows[i][1] != rows[i - 1][1]]
    out = [i for i in turns if not rows[i][0]]
    home = [i for i in turns if rows[i][0]]
    assert len(out) == len(home) == h["nb"]
    step = h["sp"] * DT
    for i, j in zip(out, home[::-1]):  # the same bounce: turned within the bend's inside (SMOOTH_GAP) and two ticks
        assert ch.dist(*rows[i][2:], *rows[j][2:]) <= ch.SMOOTH_GAP + 3 * step


def test_a_cut_chain_points_along_its_straight_line_from_the_thrower():
    g, a = game()
    a.x, a.y = 100, 100
    h = {"o": a.pid, "x": 100, "y": 300, "vx": 1.0, "vy": 0.0, "la": 0.0, "legs": {(5, 5): 1.0}}
    g._aim_straight(h, a)
    h["st"] = True
    assert abs(g.head_angle(h, a) - math.pi / 2) < 1e-9


def test_the_summary_sends_the_items_as_rows_in_shop_order():
    g, a = game()
    a.items_bought.update({"wall": 1, "flare": 3})
    g.result = "Left bank wins"
    s = g.summary()
    row = next(p for t in s["teams"] for p in t["players"] if p["n"] == a.name)
    assert s["dense"] == 1 and row["it"] == [["flare", 3], ["wall", 1]] and row["items"] == "Flare x3, Wall"

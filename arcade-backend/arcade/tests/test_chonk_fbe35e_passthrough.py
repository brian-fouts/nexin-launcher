"""Chonk Sticks feedback e35ee13e step 4: hooks pass through hooks (only walls stop a hook); the meet sends nothing."""
from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok
from arcade.tests.test_chonk_fbe35e_cooldown import DT, game, teams


def test_two_crossing_enemy_hooks_both_catch_and_nothing_clangs():
    """A and B throw straight at each other along one line: the hooks meet mid-river and pass through; each catches
    its target the same tick (a mutual pair: both pulled to the middle). The hooks' meeting sends no event."""
    g = game()
    (a,), (b,) = teams(g)
    a.x, a.y, b.x, b.y = ch.RIVER_L - 80, 200.0, ch.RIVER_R + 80, 200.0
    a.cd = b.cd = 0.0
    g.command(a.pid, {"ax": b.x, "ay": b.y, "act": "hook"})
    g.command(b.pid, {"ax": a.x, "ay": a.y, "act": "hook"})
    kinds, met, caught = [], False, False
    for _ in range(300):
        g.step(DT)
        carriers_ok(g)
        kinds += [e["k"] for e in g.fx]
        g.fx.clear()
        out = [h for h in g.hooks if not h["back"]]
        if len(out) == 2 and abs(out[0]["x"] - out[1]["x"]) < 2 * ch.HOOK_R + 40:
            met = True
        caught = caught or {h["o"]: h["cargo"] for h in g.hooks} == {a.pid: b.pid, b.pid: a.pid}
        if caught and not g.hooks:
            break
    assert met and caught and not g.hooks
    assert kinds.count("hit") == 2 and "clang" not in kinds
    assert set(kinds) <= {"throw", "hit", "chomp", "hooktip"}, kinds
    assert abs(a.x - b.x) < a.r + b.r + 20 and abs((a.x + b.x) / 2 - ch.MID) < 60  # met in the middle


def test_a_hook_passes_an_enemy_hook_flying_home():
    g = game()
    (a,), (b,) = teams(g)
    a.x, a.y, b.x, b.y = ch.RIVER_L - 80, 200.0, ch.RIVER_R + 80, 200.0
    back = {"id": 9, "o": b.pid, "x": ch.MID - 30, "y": 200.0, "vx": 1.0, "vy": 0.0, "out": 300.0, "range": b.hook_range,
            "sp": b.hook_speed, "r": b.hook_r, "back": True, "cargo": None, "bounced": False, "dbl": False}
    g.hooks = [back]
    a.cd = 0.0
    g.command(a.pid, {"ax": b.x, "ay": b.y, "act": "hook"})
    for _ in range(60):
        g.step(DT)
        mine_ = [h for h in g.hooks if h["o"] == a.pid]
        if mine_ and mine_[0]["cargo"] == b.pid:
            break
    assert mine_ and mine_[0]["cargo"] == b.pid

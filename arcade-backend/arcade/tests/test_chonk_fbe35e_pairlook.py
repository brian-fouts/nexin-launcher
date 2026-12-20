"""Feedback e35ee13e art review (step 9 FAIL, step 1 pair look): one clean chain while a pair is on. The view row of
the pair's second half (and of a dragged thrower's hook flying back along its dragger's chain) carries `ov` (the
client draws its head only); a dragged thrower's row chain leaves out its paid-out points and throw point (no chain
trailing behind it to its throw spot). Drawing only: the server's chains are unchanged."""
from arcade.games import chonk as ch
from arcade.tests.test_chonk_fbe35e import DT, LANE, game, hook, paired, park, setup_pair, teams


def rows(g):
    return {r["o"]: r for r in (g._hook_row(h) for h in g.hooks)}


def test_the_pairs_second_half_is_drawn_as_its_head_only():
    g = game()
    (a, _), (b, _) = teams(g)
    setup_pair(g, a, b)
    pr = paired(g)
    r = rows(g)
    assert pr["a"] == a.pid and "ov" not in r[a.pid] and r[b.pid]["ov"] == 1
    for _ in range(5):
        g.step(DT)
        if not g.hooks:
            break
        r = rows(g)
        assert "ov" not in r[a.pid] and r[b.pid]["ov"] == 1


def throw_back(g, a, b, bx, tip):
    """A (bottom of the lane) drags B; B threw from (bx, 300) and was dragged to its spot; B's hook is at `tip`."""
    park(g, (a, b))
    a.x, a.y, b.x, b.y = LANE, 590.0, LANE, 300.0
    h1 = hook(a, b.x, b.y, back=True, cargo=b.pid, hid=1)
    b.dragged_by = a.pid
    h2 = hook(b, *tip, vy=1.0, hid=2)
    h2.update({"path": [(bx, 300.0)], "lp": [0.0], "walk": [(bx, 300.0), (b.x, b.y)], "lw": [0.0, 1.0], "ri": 0})
    g.hooks = [h1, h2]
    return h1, h2


def test_a_dragged_throwers_row_has_no_trail_and_rides_its_draggers_chain():
    g = game()
    (a, _), (b, _) = teams(g)
    h1, h2 = throw_back(g, a, b, LANE, (LANE, 420.0))  # thrown from straight above, flying down A's chain
    h2["path"] = [(LANE, 250.0)]  # (the throw spot 50 above B: the trail would double back over B's own chain)
    h2["walk"] = [(LANE, 250.0), (b.x, b.y)]
    assert g.chain_pts(h2)  # the server's chain still has the trail
    r = rows(g)[b.pid]
    assert "b" not in r and "hw" not in r  # the row runs B -> tip
    assert r["ov"] == 1  # and lies on A's chain


def test_a_hook_thrown_off_the_draggers_line_is_drawn():
    g = game()
    (a, _), (b, _) = teams(g)
    throw_back(g, a, b, LANE, (LANE + 150, 420.0))  # aimed well off A's chain
    r = rows(g)[b.pid]
    assert "ov" not in r


def test_an_undragged_throwers_row_is_unchanged():
    g = game()
    (a, _), (b, _) = teams(g)
    throw_back(g, a, b, LANE + 200, (LANE, 420.0))
    b.dragged_by = None
    g.hooks = g.hooks[1:]
    r = rows(g)[b.pid]
    assert "ov" not in r and r.get("b")  # its chain from the hand through the throw point, as before
    assert ch.ON_DRAGGER == 12.0

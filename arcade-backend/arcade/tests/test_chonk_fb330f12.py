"""Feedback 330f12c7 (owner: "when you hook a player, they must be attached to the very end of the hook. i saw someone
attached to the chain upstream. this should never happen"). Root cause: a dragged thrower's hook flying along its
dragger's chain is sent as `ov` (head only, its chain hidden under the dragger's); when that hook carried a catch, the
catch was drawn riding the dragger's chain partway along it. Now a hook with a chonk on it always sends its own chain,
and a dragged chonk's row names the hook it rides (`dr` = that hook's thrower id) so the client never picks another."""
import random

from arcade.games import chonk as ch
from arcade.tests.test_chonk_fbe35e import DT, LANE, game, hook, teams
from arcade.tests.test_chonk_fbe35e_pairlook import rows, throw_back


def test_a_dragged_throwers_hook_with_a_catch_draws_its_own_chain():
    g = game()
    (a, c), (b, _) = teams(g)
    h1, h2 = throw_back(g, a, b, LANE, (LANE, 420.0))  # B's hook flies down A's chain: head only while empty
    assert rows(g)[b.pid]["ov"] == 1
    c.x, c.y = h2["x"], h2["y"]  # ... until it carries C (caught on A's chain, between A and B)
    h2.update({"cargo": c.pid, "back": True})
    c.dragged_by = b.pid
    g.hooks[1]["_cv"] = None
    r = rows(g)[b.pid]
    assert "ov" not in r  # B's own chain is drawn: C hangs at its end, not partway along A's chain
    assert (r["x"], r["y"]) == (ch.r1(c.x), ch.r1(c.y))
    crow = next(x for x in g.view(None)["chonks"] if x["id"] == c.pid)
    assert crow["dr"] == b.pid and (crow["x"], crow["y"]) == (r["x"], r["y"])


def test_dragged_rows_name_their_hook():
    g = game()
    (a, _), (b, _) = teams(g)
    a.x, a.y, b.x, b.y = LANE, 590.0, LANE, 300.0
    g.hooks = [hook(a, b.x, b.y, back=True, cargo=b.pid)]
    b.dragged_by = a.pid
    rows_ = {x["id"]: x for x in g.view(None)["chonks"]}
    assert rows_[b.pid]["dr"] == a.pid and "dr" not in rows_[a.pid]


def test_every_catch_rides_the_very_tip_of_its_hook_in_bot_matches():
    """30 s of 5v5 bots per seed (drags, pairs, Backhook, Wall cuts, second hooks as the bots play them): every tick,
    a chonk on a hook is at that hook's tip (the catch tick: where the hook touched its body), its row names that
    hook, the hook's row ends where the chonk's row is and draws its own chain (head only: a pair's second half,
    whose chonk is the first half's thrower end)."""
    drags = 0
    for seed in (1, 2, 3):
        g = ch.Game({}, random.Random(seed))
        for _ in range(10):
            g.add_bot()
        g.begin()
        seen = set()
        for _ in range(30 * 30):
            g.step(DT)
            view = {x["id"]: x for x in g.view(None)["chonks"]}
            hrows = {x["o"]: x for x in g.view(None)["hooks"]}
            for h in g.hooks:
                v = g.chonks.get(h["cargo"]) if isinstance(h["cargo"], str) else None
                if v is None or not v.alive:
                    continue
                drags += 1
                first = (h["id"], v.pid) not in seen
                seen.add((h["id"], v.pid))
                d = ch.dist(v.x, v.y, h["x"], h["y"])
                assert d <= (v.r + h["r"] + 1 if first else 1e-6), (seed, d, first)
                assert view[v.pid]["dr"] == h["o"]
                r = hrows[h["o"]]
                if not first:
                    assert (r["x"], r["y"]) == (view[v.pid]["x"], view[v.pid]["y"])
                pr = h.get("pair")
                assert not r.get("ov") or (pr is not None and h["o"] == pr["b"])
            if g.result:
                break
    assert drags > 300

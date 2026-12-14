"""Open work 2026-12-14 step 1 (OW2): a shield block carries the striker and victim as player ids only, so the client
can post the note to the HUD message line for those two players (no floating text over the arena)."""
import random

from arcade.games import bounty


def _pair():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "Alice")
    g.add_player("b", "Bob")
    a, b = g.hunters["a"], g.hunters["b"]
    g.fx.clear()
    return g, a, b


def test_block_event_carries_by_and_v_ids_only():
    g, a, b = _pair()
    b.shield = 1.0
    g._hit(a, b)
    blocks = [e for e in g.fx if e["k"] == "block"]
    assert blocks == [{"k": "block", "x": round(b.x, 1), "y": round(b.y, 1), "by": "a", "v": "b"}]
    assert "Alice" not in str(blocks) and "Bob" not in str(blocks)  # ids, never names


def test_hit_event_carries_the_striker_id():
    g, a, b = _pair()
    b.shield = 0
    g._hit(a, b)
    hit = next(e for e in g.fx if e["k"] == "hit")
    assert (hit["by"], hit["v"]) == ("a", "b")

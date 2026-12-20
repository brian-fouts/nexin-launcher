"""Shared Chonk Sticks test checks (feedback e35ee13e, CTO M2): one carriers_ok for every test file."""


def carriers_ok(g):
    """C28: no chonk is the cargo of two hooks, and dragged_by is its carrier's owner. K1 + M2: no drag cycle except a
    flagged mutual pair (A.dragged_by = B, B.dragged_by = A, both hooks carrying each other, both with `mate`), and no
    `mate` without its partner hook in g.hooks."""
    by_id = {h["id"]: h for h in g.hooks if "id" in h}
    for h in g.hooks:
        if "mate" in h:
            m = by_id.get(h["mate"])
            assert m is not None and m is not h, ("mate without its partner", h["id"])
            assert m.get("mate") == h["id"], ("one-sided mate", h["id"])
            assert h["cargo"] == m["o"] and m["cargo"] == h["o"], ("mates must carry each other", h["id"])
            assert h.get("pair") is not None and h["pair"] is m.get("pair"), ("mates share one pair record", h["id"])
    for c in g.chonks.values():
        carry = [h for h in g.hooks if h["cargo"] == c.pid]
        assert len(carry) <= 1, c.pid
        assert c.dragged_by == (carry[0]["o"] if carry else None), c.pid
        seen, d = [c.pid], c.dragged_by
        while d is not None:
            if d == c.pid:  # back at c: only a flagged pair may do that, and only as a 2-cycle
                assert len(seen) == 2 and carry and "mate" in carry[0], ("drag cycle", seen)
                break
            assert d not in seen, ("drag cycle not through c", seen)
            seen.append(d)
            nxt = g.chonks.get(d)
            d = nxt.dragged_by if nxt is not None else None

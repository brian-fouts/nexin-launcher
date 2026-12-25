"""The shared leak helpers of the workshop slices (docs/tech/of-fire-and-fang.md WB3, RP-R21): hidden human state never
reaches a vampire player or a watcher, and what no human saw never reaches a human player."""
import json
import random

from arcade.games import fang

WATCHER = "nobody"  # a connection with no seat


def _seen(setup, humans, vampires, settings, seed, ticks, viewers):
    g = fang.Game(settings or {}, random.Random(seed))
    for i in range(humans):
        assert g.seat(f"h{i}", f"Hero {i}", fang.HUMANS)
    for i in range(vampires):
        assert g.seat(f"v{i}", f"Vamp {i}", fang.VAMPIRES)
    g.begin()
    g.fx = []
    setup(g)
    g._sight()
    out = {}
    for tick in range(ticks + 1):
        if tick:
            g.step(0.05)
        fx, g.fx = g.fx, []  # as room.py: what each receiver is sent
        for pid in viewers:
            out[tick, pid, "view"] = json.dumps(g.view(pid))
            out[tick, pid, "static_key"] = repr(g.static_key(pid))
            out[tick, pid, "static"] = json.dumps(g.static(pid))
            out[tick, pid, "fx"] = json.dumps([g.fx_strip(pid, e) for e in fx if g.fx_visible(pid, e)])
    return g, out


def _blind(setup_a, setup_b, viewers, what, humans, vampires, settings, seed, ticks):
    a, seen_a = _seen(setup_a, humans, vampires, settings, seed, ticks, viewers)
    b, seen_b = _seen(setup_b, humans, vampires, settings, seed, ticks, viewers)
    for k, was in seen_a.items():
        assert was == seen_b[k], f"tick {k[0]}: {k[1]}'s {k[2]} gives {what} away"
    return a, b


def assert_vampire_blind(setup_a, setup_b, *, humans=1, vampires=2, settings=None, seed=1, ticks=10):
    """Two games with the same seed, one put through `setup_a(g)` and the other through `setup_b(g)` right after the
    start, which differ only in hidden human state: every vampire player and a watcher must get byte-equal view,
    static, static_key and effects, then and for `ticks` ticks. Returns both games, so the caller can check that they
    did differ for the humans."""
    viewers = [f"v{i}" for i in range(vampires)] + [WATCHER]
    return _blind(setup_a, setup_b, viewers, "hidden human state", humans, vampires, settings, seed, ticks)


def assert_human_blind(setup_a, setup_b, *, humans=2, vampires=1, settings=None, seed=1, ticks=10):
    """The mirror: the two games differ only in what no human has seen (damage done out of every human's sight), and
    every human player must get byte-equal view, static, static_key and effects (hint and dawn lines included)."""
    viewers = [f"h{i}" for i in range(humans)]
    return _blind(setup_a, setup_b, viewers, "what no human saw", humans, vampires, settings, seed, ticks)

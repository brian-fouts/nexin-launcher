"""One hash of everything a seeded 6v6 Skimmer match sends: every ship's view (and a watcher's) at every send, and the
static message without its physics numbers. The same on two versions = the option-off game is untouched (tech doc PW23).

    PYTHONHASHSEED=0 python -m arcade.tools.skimmer_view_hash [ticks]

Compare on one machine and one Python: the numbers are floats."""
import hashlib
import json
import random
import sys

from arcade.games import skimmer as sk

MODES = ("capture the flag", "switches", "deathmatch")


def match_hash(mode, ticks=1800, **settings) -> str:
    g = sk.Game({"mode": mode, **settings}, random.Random(1))
    g.seat("p", "Pat", 0)  # one person, who flies about and presses everything
    for i in range(1, 12):
        g.add_bot(i % 2)
    g.begin()
    keys, h, since = random.Random(2), hashlib.sha256(), None
    n1 = n2 = 0
    for k in range(ticks):
        if k % 3 == 0:
            n1, n2 = n1 + (keys.random() < 0.3), n2 + (keys.random() < 0.1)
            g.command("p", {"mx": keys.choice((-1, 0, 1)), "my": keys.choice((-1, 0, 1)), "ax": keys.uniform(0, g.arena.w),
                            "ay": keys.uniform(0, g.arena.h), "fire": keys.random() < 0.5, "fire2": keys.random() < 0.3,
                            "n1": n1, "n2": n2, "seq": k, "aspect": 2.0,
                            **({"special": keys.choice([*sk.SPECIAL_IDS, "emp", "gas"])} if k % 60 == 0 else {})})
        g.step(sk.DT)
        if g.tick % g.SEND_EVERY == 0:
            for pid in (*g.skiffs, None):
                h.update(json.dumps(g.view(pid, since)).encode())
            since = g.ev_id
    st = {k: v for k, v in g.static().items() if k != "phys"}
    h.update(json.dumps(st).encode())
    h.update(json.dumps(g.summary()).encode())
    return h.hexdigest()[:16]


if __name__ == "__main__":
    for m in MODES:
        print(f"{m}: {match_hash(m, int(sys.argv[1]) if len(sys.argv) > 1 else 1800)}")

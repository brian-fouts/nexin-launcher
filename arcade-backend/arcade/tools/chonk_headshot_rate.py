"""Chonk Sticks headshot calibration (docs/arcade/chonk-sticks.md "Headshot tuning"): one headless 5v5 bot pass,
`minutes` of game time (default 60), seeded. Prints bot headshots / kills, second-hook denies (an ally's hook on a chonk an enemy drags; feedback c895240d) / enemy drags, and the
share of allied second hooks on an ally-dragged victim that do nothing. One pass, no loop: the brief scales a constant
once by target / measured if a rate is out of band.
Usage: python -m arcade.tools.chonk_headshot_rate [minutes] [seed]"""
import random
import sys
import time

from arcade.games import chonk as ch


def measure(minutes=60.0, seed=1):
    st = {"kills": 0, "headshots": 0, "drags": 0, "denies": 0, "nothing": 0, "ally_second": 0, "blocks": 0, "games": 0,
          "aimed_ally": 0, "aimed_nothing": 0}
    aimed = {}  # bot pid -> the dragged chonk its last drag throw aimed at (a deliberate second hook)
    orig, orig_bot = ch.Game._second_hook, ch.Game._bot_second_hook

    def bot_second(self, c, sees):
        ok = orig_bot(self, c, sees)
        if ok:  # the target is the drag it claimed / aimed at: the first eligible one whose roll passed
            aimed[c.pid] = "enemy"  # (bots aim second hooks at enemies only since c895240d)
        return ok

    def second(self, h2, o2, v):
        h1 = next((g for g in self.hooks if g is not h2 and g["cargo"] == v.pid), None)
        o1 = self.chonks.get(h1["o"]) if h1 else None
        if o2.team == v.team:
            st["ally_second"] += 1
            st["denies" if o1 is not None and o1.team != v.team else "nothing"] += 1
            if aimed.pop(o2.pid, None) == v.pid:  # a deliberate throw at an ally (vs a hook thrown at an enemy in the way)
                st["aimed_ally"] += 1
                st["aimed_nothing"] += not (o1 is not None and o1.team != v.team)
        elif v.shield > 0:
            st["blocks"] += 1
        return orig(self, h2, o2, v)

    ch.Game._second_hook, ch.Game._bot_second_hook = second, bot_second
    try:
        dt, left, rng = 1 / 30, minutes * 60, random.Random(seed)
        while left > 0:
            g = ch.Game({}, random.Random(rng.random()))
            for _ in range(10):
                g.add_bot()
            g.begin()
            st["games"] += 1
            dragged = set()
            while not g.result and left > 0:
                g.step(dt)
                left -= dt
                for h in g.hooks:
                    v, o = g.chonks.get(h["cargo"]) if isinstance(h["cargo"], str) else None, g.chonks.get(h["o"])
                    if v is not None and o is not None and v.team != o.team and (h["id"], v.pid) not in dragged:
                        dragged.add((h["id"], v.pid))
                        st["drags"] += 1
                for e in g.fx:
                    if e["k"] == "kill":
                        st["kills"] += 1
                        st["headshots"] += e.get("how") == "headshot"
                g.fx.clear()
    finally:
        ch.Game._second_hook, ch.Game._bot_second_hook = orig, orig_bot
    st["headshot_share"] = st["headshots"] / max(1, st["kills"])
    st["deny_share"] = st["denies"] / max(1, st["drags"])
    st["nothing_share"] = st["nothing"] / max(1, st["ally_second"])  # every allied hook stopping on an ally-dragged chonk
    st["aimed_nothing_share"] = st["aimed_nothing"] / max(1, st["aimed_ally"])  # Done means: deliberate throws < 2%
    return st


if __name__ == "__main__":
    t0 = time.perf_counter()
    r = measure(float(sys.argv[1]) if len(sys.argv) > 1 else 60.0, int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    print({k: round(v, 4) if isinstance(v, float) else v for k, v in r.items()}, f"{time.perf_counter() - t0:.0f}s")

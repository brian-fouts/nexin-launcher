"""Records a piece of Bug Hunt for the page: `python -m arcade.tools.siege_hunt_record` writes siegeHunt.fixture.json. The page reads it with its own code
(siegeHuntLogic.test.ts), and test_siege_hunt.py checks that the file is up to date: what stands on the map, every stage, and Scuttlers that come
out of a mouth, run at somebody, warn, leap and die."""
import json
import random
from pathlib import Path

from arcade.games import siege_data as D
from arcade.games import siege_hunt, siege_map
from arcade.games import siege_hunt_data as H
from arcade.games.siege import Game
from arcade.games.siege_view import Viewer

FILE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/siegeHunt.fixture.json"


def record() -> dict:
    was, siege_map.HUNT = siege_map.HUNT, True
    try:
        return _record()
    finally:
        siege_map.HUNT = was


def _record() -> dict:
    g = Game({"map": "The Diggings", "bots": 0}, random.Random(3))
    g.seat("p1", "Ann", 0)
    g.set_connected("p1", True)
    g.begin()
    m, s, v = g.mode, g.soldiers["p1"], Viewer("p1")
    plain = siege_map.load("the-diggings")
    out = {"kinds": {k.n: {"name": k.name, "r": k.r, "weapon": k.weapon} for k in H.KINDS.values()}, "climb": H.CLIMB, "dig": next(q.time for q in H.MATCH if q.kind == "dig"),
           "crate": m.supplies()[0][2], "rules": m.rules(), "stands": {k: siege_hunt.cells(plain, k) for k in plain.marks if " hole" not in k}, "stages": [m.view()], "updates": [], "really": {}}
    while m.stage.kind != "push":
        m._next()
    out["stages"].append(m.view())
    s.x, s.y, s.a, s.gaze = 20.5, 51.5, 2.2, 2.2  # inside the west nest, in sight of its second mouth
    s.hp = 10_000.0  # it goes on for a while
    for step in range(1, 241):
        s.idle = 0
        g.step(D.DT)
        for c in m.den.all:
            out["really"].setdefault(str(c.n), []).append([step, round(c.x, 3), round(c.y, 3), c.state])
        if step == 200:  # one is shot, the others go on
            g.field.harm(m.den.all[0], 99, 0.5, s, s.x, s.y)
            g.field.fallen.append((m.den.all[0], s, 1))
        if step % 2 == 0:
            u = json.loads(g.view_text(v, step == 2))
            v.confirm(u["u"])
            out["updates"].append({k: u[k] for k in ("s", "z", "q", "f", "m", "p") if k in u})
    for b in m.mouths:
        b.hp, b.alive = 0.0, False
        b.changed()
        m.step(D.DT)
        out["stages"].append(m.view())
    m.core.hp, m.core.alive = 0.0, False
    for _ in range(2):
        m._next()
        out["stages"].append(m.view())
    return out


if __name__ == "__main__":
    FILE.write_text(json.dumps(record(), separators=(",", ":")) + "\n")

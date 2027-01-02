"""Records what the LIVE release's server tells a page, for the test that the new page can finish a match still running on it
(siegeLive.test.ts): a reload gives a player the new page while his match goes on in the old one. Run it with that release's code, before
anything about the updates is changed:

  git archive origin/main arcade-backend/arcade sdk/python | tar -x -C <an empty directory>
  PYTHONPATH=<it>/arcade-backend:<it>/sdk/python python arcade-backend/arcade/tools/siege_live_record.py
"""
import json
import random
from pathlib import Path

from arcade.games import siege_data as D
from arcade.games.siege import Game
from arcade.games.siege_view import Viewer

FILE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/siegeLive.fixture.json"
SECONDS = 9


def record() -> dict:
    g = Game({"soldiers": 6}, random.Random(4))
    g.seat("p1", "Ann", 0)
    g.set_connected("p1", True)
    g.begin()
    s, v, rng = g.soldiers["p1"], Viewer("p1"), random.Random(5)
    s.pack.money = 9999
    g.command("p1", {"act": "buy", "what": ["shotgun", "combat", "medkit"]})
    g.command("p1", {"act": "job", "what": "engineer"})
    bots = [o for o in g.soldiers.values() if o is not s]
    for i, o in enumerate([s, *bots]):  # all in the hall of the flag, so that there is something to tell
        o.x, o.y = 43.5 + 2.5 * i, 61.5 if i else 59.5
    inputs, told, k, a = [], [], 0, 0.0
    for i in range(SECONDS * D.TICK):
        if i % 12 == 0:
            k = rng.choice((1, 1, 17, 16, 24, 20, 128, 256, 64, 1024, 33, 0)) if not 24 <= i < 80 else 512
        if i % 5 == 0:
            a = round(a + rng.uniform(-0.5, 0.5), 3)
        inputs.append([k, a])
        g.command("p1", {"type": "input", "n": i, "k": [k], "a": [a]})
        if i == 20:  # a turret of his own, half built when he dies
            g.command("p1", {"act": "place", "what": "turret-gun", "x": s.x + 1.5, "y": s.y})
        g.step(D.DT)
        if i == 200:  # he dies and waits
            g.field.harm(s, 999, 0.0, bots[0], s.x, s.y)
        if i % 2:
            told.append(json.loads(g.view_text(v)))
            v.confirm(v.seq)
    return {"inputs": inputs, "told": told}


if __name__ == "__main__":
    FILE.write_text(json.dumps(record(), separators=(",", ":")) + "\n")

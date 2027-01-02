"""Nexin Tanks, for local pictures and play tests only (tools/local_game.py with TANKS_DEMO=1): the first city starts rich,
with everything researched and a town of buildings, turrets and walls around it. The live game never imports this."""
import math
import os

from ..games import tanks_data as D
from ..games.tanks import Game, front

PLAN = [("house", None), ("research", "laser"), ("factory", "laser"), ("research", "base"), ("factory", "base"), ("house", None),
        ("research", "wall"), ("factory", "wall"), ("research", "medkit"), ("hospital", None), ("house", None), ("factory", "medkit"),
        ("research", "mine"), ("factory", "mine"), ("house", None), ("research", "bomb"), ("factory", "bomb"), ("research", "dfg"),
        ("factory", "dfg"), ("house", None), ("research", "plasma"), ("factory", "plasma"), ("house", None), ("research", "sleeper"),
        ("factory", "sleeper"), ("house", None), ("house", None)]


def spots(g, c):
    """Places in blocks of two with lanes between them, nearest to the centre first."""
    cx, cy = c.site[0], c.site[1]
    every = [(cx - 3 + i * 6 + (i // 2) * 4, cy - 3 + j * 12 + (6 if i % 4 > 1 else 0)) for i in range(-6, 7) for j in range(-4, 5)]
    return sorted(every, key=lambda p: math.hypot(p[0] + 3 - cx, p[1] + 3 - cy))


def fill(g, team):
    c = g.cities[team]
    c.coins, c.known = 20000.0, set(D.ITEMS)
    free = spots(g, c)
    for kind, item in PLAN:
        at = next((p for p in free if c.fits(g.map, *p, front(c.site))), None)
        if at is None:
            break
        b = c.build(kind, item, *at)
        b.done = kind == "research"
        if kind == "factory":
            b.stock = min(D.CARRY[item], 4)
        g.field.block(b.id, b.solid)
    for b, left in zip([b for b in c.buildings.values() if b.kind != "centre"][:2], (0.5, 0.2)):  # shot at already: they burn
        b.hp = left * D.BUILDING_HP
    for k, b in enumerate([b for b in c.buildings.values() if b.kind in ("factory", "house")][:9]):
        item = D.TURRETS[k % 3]
        for dx, a in ((-1.5, math.pi), (7.5, 0.0)):
            me = (b.x + dx - 2.7 * math.cos(a), b.y + 3.0, a, 0.0)
            if g.field.why_not(item, me, c, [], front(c.site)) is None:
                g.field.put(item, me, team, "demo")
                break


def raid(g, p):
    """The second city's founder arrives beside the first city with a full bag, a trap of that city's in front of them."""
    p.bag = {i: D.CARRY[i] for i in D.ITEMS if i != "orb"}
    c = g.cities[0]
    near = [t for t in g.field.things.values() if t.kind == "turret"]
    ring = [(t.x + r * math.cos(a * math.pi / 24), t.y + r * math.sin(a * math.pi / 24)) for t in near for a in range(48) for r in (5, 6, 7, 8)]
    open_ = [q for q in ring if all(g._free(q[0] + i * 0.9, q[1] + j) for i in (-1, 0, 1) for j in range(4))]

    def seen_by(q):
        """How many turrets have a clear shot at a tank held there by the trap."""
        return sum(math.hypot(q[0] - t.x, q[1] + 1.5 - t.y) < 9 and g.field.clear(t.x, t.y, q[0], q[1] + 1.5, t.id) for t in near)
    x, y = max(open_, key=seen_by)
    p.tank = [x, y, math.pi / 2, 0.0]
    g.field.put("dfg", (x, y + 3.0 + D.TANK_R * 2, math.pi / 2, 0.0), c.team, "demo")


def orb(g, p, minutes=8.5):
    """Bots have built their cities for a while; the founder stands on the command centre bay of one, with the orb."""
    g.ai.wake()
    for i in range(round(minutes * 60 * D.TICK)):
        g.step(D.DT)
        if i % 30 == 0:
            g.command(p.pid, {"act": "here"})
            p.hp = D.HEALTH
    g.fx.clear()
    c = max((c for t, c in g.cities.items() if t != p.team and c.orbable), key=lambda c: len(c.buildings))
    p.tank = [c.site[0], c.site[1] + 2.5, -math.pi / 2, 0.0]
    p.foot, p.hp, p.bag = None, D.HEALTH, {"orb": 1, "rocket": D.CARRY["rocket"], "laser": D.CARRY["laser"], "medkit": 1}


def install():
    real, on = Game._start, os.environ.get("TANKS_DEMO")

    def start(self, p, team):
        if on != "orb":
            self.ai.wake = lambda: None  # the other scenarios are about people
        real(self, p, team)
        if team == 0:
            fill(self, team)
            p.bag = {i: D.CARRY[i] for i in D.ITEMS if i != "orb"}
            if on == "orb":
                orb(self, p)
        elif on == "raid":
            raid(self, p)
    Game._start = start

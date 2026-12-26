"""The town plan's wall line for tests that need a wall on its place (TP-R20: the one helper that reads it)."""
import math

from arcade.games import fang_plans as P, fang_town as T


def lay_of(g, plan=None):
    """The layout of `plan`, else of the plan in force, else (the first vote still open) Stone Ring's."""
    return g.town_lays[plan if plan is not None else g.town_plan if g.town_plan >= 0 else T.STONE_RING]


def item(g, p):
    x, y = P.spot(g, p)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    return {"k": p[0], "x": x, "y": y, "f": p[3], "ax": p[3] % 2 == 0, "a": math.degrees(math.atan2(y - vy, x - vx)),
            "fp": g._plan_foot(p), "p": p}


def line_items(g, plan=None):
    """The walls and gates in wall order round the town from the first gate."""
    return [item(g, p) for p in lay_of(g, plan)["line"]]


def standing(g, it):
    """Does a wall or gate (a site too) stand on the item's spot?"""
    return any(g._plan_ident(b.row()) == P.ident(it["p"]) for b in g.buildings.values())


def reach(piece, towers):
    """How many of these towers' bowmen reach all of a piece and whoever strikes it from outside."""
    from arcade.games.fang_village import TOWER_R
    return sum(P.reach_m(t, piece) <= TOWER_R for t in towers)

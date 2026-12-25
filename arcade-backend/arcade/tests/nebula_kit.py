"""Shared by the Nexin Nebula tests: a match where nothing happens by itself, and ships put where a test wants them."""
import math
import random

import pytest

from arcade.games import nebula, nebula_data as D
from arcade.games.nebula_wrap import diff, norm

DT = 1 / 30
ON = {"garage": True, "hulls": True}
OFF = {"garage": False, "hulls": False}
C = D.STATION_X  # the station's center, both ways
# the same scene in the middle of nowhere, across each seam and in a corner: far from the docks and the station
PLACES = [(3000.0, 1000.0), (0.0, 700.0), (700.0, 0.0), (0.0, 0.0)]
switches = pytest.fixture(params=[OFF, ON], ids=["release1", "all"])(lambda request: request.param)


def game(teams=2, on=ON, begin=True, idle_bots=True, seed=1, shut=False, **settings) -> nebula.Game:
    """`idle_bots`: every bot stays docked, so only what the test does happens. `shut`: with the wait for
    everybody at the start (test_nebula_start.py); without it the docks are open from the first tick."""
    was = dict(D.SWITCHES)
    D.SWITCHES.update(on)
    try:
        g = nebula.Game({"teams": str(teams), **settings}, random.Random(seed))
    finally:
        D.SWITCHES.update(was)
    g.opened = not shut
    if idle_bots:
        g._bot = lambda s: None
    if begin:
        g.begin()
    return g


def run(g, seconds, dt=DT):
    for _ in range(round(seconds / dt)):
        g.step(dt)


def team(g, t) -> list:
    return [s for s in g.ships if s.team == t]


def fit(g, s, cls="scout", up=False, parts=0):
    s.owned.add(cls)
    s.cls = cls
    if up:
        s.upgraded.add(cls)
    s.parts = {p: parts for p in D.PARTS}
    s.refit()
    s.hull, s.shield = s.hull_max, s.shield_max
    return s


def put(g, s, x, y, vx=0.0, vy=0.0, aim=0.0, dist=1000.0):
    """In flight at (x, y), past its launch protection."""
    s.state, s.x, s.y, s.vx, s.vy, s.aim, s.dist = nebula.FLYING, norm(x), norm(y), vx, vy, aim, dist
    s.px, s.py = s.x, s.y
    s.ring = g.ring_at(s.x, s.y)
    s.protected_until = nebula.NEVER
    g._near = None
    return s


def shoot(g, s, seconds=0.0, then=0.0):
    """Hold the trigger for `seconds` (0 = one click), let go, and let `then` pass."""
    if seconds:
        s.fire = True
        run(g, seconds)
        s.fire = False
    else:
        s.click_at = g.t
        g.step(DT)
    run(g, then)


def own_station(g, t, arms=1.0, orb=1.0):
    st = g.station
    st.owner, st.arms, st.orb, st.builds, st.held_from = t, [arms] * 4, orb, [], g.t
    return st


def quiet_guns(g):
    g._arm_guns = lambda dt: None


def at(a, x, y) -> float:
    return math.hypot(diff(a.x, x), diff(a.y, y))

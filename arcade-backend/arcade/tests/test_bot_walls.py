"""Owner 2026-12-12: "bots dont seem to understand the walls and sometimes just seem to get stuck behind them and not
play the game". A bot chasing someone it lost sight of, wandering, or sent to a spot on a wall finds its way round the
walls instead of pushing into them; a remembered spot never lies inside or beyond a wall."""
import random

import pytest

from arcade.games import bounty
from arcade.games import flintlock as F
from arcade.games.base import Sightings, point_in_rect, seg_rect_gap, walk_path
from arcade.games.flintlock_maps import TILE

T = TILE


# ------------------------------------------------------------------ shared helpers
def test_walk_path_goes_round_a_wall_and_every_leg_clears_it():
    wall = (100, 0, 40, 160)  # reaching the top edge: the only way is under it
    path = walk_path(50, 50, 200, 50, 10, [wall], 300, 300)
    assert path[-1] == (200, 50) and len(path) > 1
    pts = [(50, 50)] + path
    for a, b in zip(pts, pts[1:]):
        assert seg_rect_gap(*a, *b, wall) >= 9.0
    assert walk_path(50, 50, 50, 250, 10, [wall], 300, 300) == [(50, 250)]  # clear: straight


def test_guess_stops_where_the_way_on_is_blocked():
    m = Sightings()
    m.saw("x", 0.0, 0, 0, vx=100, vy=0)
    assert m.guess("x", 1.0) == (100, 0)
    gx, gy = m.guess("x", 1.0, ok=lambda x, y: x < 42)
    assert 34 <= gx < 42 and gy == 0  # walked on until the next step would be blocked
    assert m.guess("x", 1.0, ok=lambda x, y: False) == (0, 0)  # blocked at once: the last-seen spot itself


# ------------------------------------------------------------------ Flintlock
WALLED = [
    "################",
    "#00000000000000#",
    "#000000#########",
    "#000000#########",
    "#00000000000000#",
    "################",
]


@pytest.fixture
def walled(monkeypatch):
    monkeypatch.setitem(F.ARENAS, "Walled", {"grid": WALLED, "flag": (1.5, 1.5), "spawns": [(1.5, 2.5)],
                                             "powerups": [], "barrels": [], "blurb": ""})
    g = F.Game({"arena": "Walled"}, random.Random(1))
    g.add_player("h", "H")
    pid = g.add_bot(team=1 - g.gunners["h"].team)
    g.begin()
    bot, h = g.gunners[pid], g.gunners["h"]
    for p in (bot, h):
        p.shield = p.lock = 0.0
    return g, bot, h


def run(g, seconds, until=lambda: False):
    for _ in range(int(seconds * g.TICK)):
        g.step(1.0 / g.TICK)
        if until():
            return True
    return False


def test_flintlock_hunter_never_stands_at_a_wall_its_memory_ran_into(walled):
    """The bug: you were last seen running east into a wall; carried on 1.5 s that spot lies inside the wall, the bot
    can't walk to a wall tile, so it stood still until the memory faded (and again for the next one)."""
    g, bot, h = walled
    bot.ai["role"] = "hunter"
    bot.x, bot.y = 1.5 * T, 2.5 * T
    h.x, h.y = 12.5 * T, 4.5 * T
    g._sees = lambda a, b: a.team == b.team  # the human stays hidden
    mem = bot.ai.setdefault("mem", Sightings(F.BOT_MEMORY))
    mem.saw("h", g.t, 6.5 * T, 2.5 * T, F.SPEED, 0.0, low=False, carry=False)  # heading east, straight at the wall
    spot = mem.guess("h", g.t + 1.5, ok=g._walkable_from(6.5 * T, 2.5 * T))
    assert g.arena.level(*spot) is not None  # the guess stops at the wall
    start = bot.x
    assert run(g, 3.0, until=lambda: "h" not in mem.seen), "reached the spot, found nobody, moved on"
    assert bot.x > start + 3 * T


def test_flintlock_goal_on_a_wall_tile_walks_to_the_nearest_open_one(walled, monkeypatch):
    g, bot, h = walled
    g._sees = lambda a, b: a.team == b.team
    bot.x, bot.y = 1.5 * T, 2.5 * T
    monkeypatch.setattr(F.Game, "_bot_goal", lambda self, p: (10.5 * T, 2.5 * T))  # a wall tile
    assert run(g, 5.0, until=lambda: g.arena.tile(bot.x, bot.y) == (10, 1))


def test_flintlock_hunter_skips_a_memory_it_cannot_reach(walled):
    g, bot, h = walled
    bot.ai["role"] = "hunter"
    g._sees = lambda a, b: a.team == b.team
    mem = bot.ai.setdefault("mem", Sightings(F.BOT_MEMORY))
    g.arena.hgt[4][12] = 2  # a lone pillar top: no ramp, no jump up
    mem.saw("h", g.t, 12.5 * T, 4.5 * T, low=False, carry=False)
    goal = g._bot_goal(bot)
    assert g.arena.tile(*goal) != (12, 4) and "h" not in mem.seen


# ------------------------------------------------------------------ Bounty
def bounty_game():
    g = bounty.Game({}, random.Random(5))
    g.add_player("h", "Human")
    g.add_bot()
    g.begin()
    h = g.hunters["h"]
    bot = next(x for x in g.hunters.values() if x.pid != "h")
    h.x, h.y = 1500.0, 900.0
    h.mx = h.my = 0.0
    g.visible_to = lambda viewer, o: viewer is o
    return g, bot, h


def bounty_run(g, seconds, until):
    for _ in range(int(seconds * g.TICK)):
        g.step(1.0 / g.TICK)
        if until():
            return True
    return False


def test_bounty_bot_walks_round_a_wall_to_where_it_last_saw_you():
    g, bot, h = bounty_game()
    bot.x, bot.y = 300.0, 300.0  # west of the wall (360, 180, 60, 240)
    mem = bot.ai.setdefault("mem", Sightings(bounty.BOT_MEMORY))
    mem.saw("h", g.t, 480.0, 300.0, low=False)  # just east of it
    assert bounty_run(g, 4.0, until=lambda: "h" not in mem.seen), "got there round the wall and moved on"


def test_bounty_memory_never_lies_inside_a_wall():
    g, bot, h = bounty_game()
    bot.x, bot.y = 300.0, 300.0
    mem = bot.ai.setdefault("mem", Sightings(bounty.BOT_MEMORY))
    mem.saw("h", g.t, 520.0, 300.0, -bounty.SPEED, 0.0, low=False)  # heading west into the wall
    g.t += 1.0
    g._bot(bot, 1 / 30)
    assert not any(point_in_rect(bot.ax, bot.ay, rc) for rc in bounty.WALLS)
    assert bot.ax >= 420  # its side of the wall


@pytest.mark.parametrize("spot", bounty.ORB_SPOTS + bounty.SPAWNS)
def test_bounty_every_orb_and_spawn_spot_can_be_stood_on(spot):
    assert not any(point_in_rect(*spot, rc, bounty.R) for rc in bounty.WALLS)


def test_bounty_orb_spots_are_symmetric():
    assert sorted(bounty.ORB_SPOTS) == sorted((bounty.W - x, bounty.H - y) for x, y in bounty.ORB_SPOTS)


def test_bounty_bots_wander_without_sticking_to_walls():
    g = bounty.Game({}, random.Random(2))
    for _ in range(4):
        g.add_bot()
    g.begin()
    for h in g.hunters.values():
        h.ai["stuck"] = 0.0
    last = {p: (h.x, h.y) for p, h in g.hunters.items()}
    worst = 0.0
    for i in range(60 * g.TICK):
        g.step(1.0 / g.TICK)
        if i % g.TICK == 0:
            for p, h in g.hunters.items():
                moved = abs(h.x - last[p][0]) + abs(h.y - last[p][1])
                h.ai["stuck"] = h.ai["stuck"] + 1 if (h.alive and moved < 10 and (h.mx or h.my)) else 0
                worst = max(worst, h.ai["stuck"])
                last[p] = (h.x, h.y)
    assert worst <= 2, "no bot pushes into a wall for 3 s running"

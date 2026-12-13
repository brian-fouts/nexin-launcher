"""Bounty Hunters step B1 (docs/arcade/bounty-hunters.md, "Step 1 brief: hunter speed"): hunters walk at 130 u/s,
dash 120 u, decoys walk at SPEED, and bots still stab and get away."""
import math
import random

from arcade.games import bounty

DT = 1 / 30


def _hunter(g, pid="a"):
    g.add_player(pid, pid.upper())
    h = g.hunters[pid]
    h.shield = 0
    h.x, h.y = 500.0, 300.0  # open floor: nothing within 130 u to the right
    return h


def test_speed_constants():
    assert bounty.SPEED == 130 and bounty.DASH_DIST == 120
    # kept: time and space rules the owner set
    assert (bounty.STAB_REACH, bounty.STAB_ROOT, bounty.FLEE_TIME) == (58, 0.4, 0.9)
    assert (bounty.CLOAK_TIME, bounty.DECOY_TIME, bounty.SIGHT, bounty.REVEAL_DIST) == (3.0, 3.5, 520, 120)


def test_one_second_of_walking_moves_130():
    g = bounty.Game({}, random.Random(1))
    h = _hunter(g)
    g.command("a", {"mx": 1, "my": 0, "ax": 900, "ay": 300})
    for _ in range(30):
        g.step(DT)
    assert math.isclose(h.x - 500.0, 130.0, abs_tol=1e-6) and h.y == 300.0


def test_a_dash_moves_120_on_open_floor():
    g = bounty.Game({}, random.Random(1))
    h = _hunter(g)
    g.command("a", {"mx": 0, "my": 0, "ax": 900, "ay": 300})
    g.step(DT)  # face right, stand still
    x0 = h.x
    g.command("a", {"mx": 0, "my": 0, "ax": 900, "ay": 300, "act": "dash"})
    g.step(DT)
    assert math.isclose(h.x - x0, bounty.DASH_DIST, abs_tol=1e-6)


def test_a_decoy_walks_at_hunter_speed():
    g = bounty.Game({}, random.Random(1))
    _hunter(g)
    g.command("a", {"mx": 1, "my": 0, "ax": 900, "ay": 300, "act": "decoy"})
    g.step(DT)
    d = g.decoys[0]
    x0, y0 = d["x"], d["y"]
    g.step(DT)
    assert math.isclose(math.hypot(d["x"] - x0, d["y"] - y0), bounty.SPEED * DT, abs_tol=1e-6)


def _duel(seed):
    g = bounty.Game({}, random.Random(seed))
    g.add_player("h", "Human")
    g.add_bot()
    g.begin()
    h = g.hunters["h"]
    bot = next(x for x in g.hunters.values() if x.pid != "h")
    h.x, h.y, bot.x, bot.y = 800.0, 250.0, 860.0, 250.0  # open floor, the bot comes in from the right
    h.shield = bot.shield = 0
    return g, h, bot


def _after_root(seed, chase, seconds):
    """Gaps (s after the bot's stab root ends, distance, bot still fleeing) once the bot has stabbed `h`.
    chase: `h` walks straight at the bot from 0.25 s (a reaction) after the root ends."""
    g, h, bot = _duel(seed)
    end, rows = None, []
    for _ in range(30 * 6):
        h.hp = bounty.HP
        if end is not None and chase and g.t >= end + 0.25 - 1e-9:
            d = math.hypot(bot.x - h.x, bot.y - h.y) or 1
            g.command("h", {"mx": (bot.x - h.x) / d, "my": (bot.y - h.y) / d, "ax": bot.x, "ay": bot.y})
        rooted = bot.root > 0
        g.step(DT)
        if end is None and rooted and bot.root <= 0:
            end = g.t
        if end is not None:
            rows.append((g.t - end, math.hypot(bot.x - h.x, bot.y - h.y), bot.ai["flee"] > 0))
            if g.t - end >= seconds:
                return rows
    raise AssertionError("the bot never stabbed")


def test_gd2_bot_is_out_of_reach_of_a_still_victim_half_a_second_after_its_root():
    for seed in range(6):
        rows = _after_root(seed, chase=False, seconds=0.5)
        assert rows[-1][1] > bounty.STAB_REACH


def test_gd2_bot_gets_away_from_an_equal_speed_chaser():
    # The chaser reacts 0.25 s after the root ends and walks at SPEED, like the bot: the gap holds (brief: 46 + 32 =
    # 78 u) for the whole flee. When FLEE_TIME is up (~0.87 s, whole ticks) the bot turns and comes back for the
    # next stab, by design, so the gap is checked over the flee, not after it.
    for seed in range(6):
        rows = _after_root(seed, chase=True, seconds=1.0)
        first = rows[:next(i for i, r in enumerate(rows) if not r[2])]  # this flee, not the next stab's
        fleeing = [gap for t, gap, _ in first if t >= 0.25]
        assert fleeing and min(fleeing) >= bounty.STAB_REACH

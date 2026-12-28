"""Bounty Hunters bot skill, owner feedback f4e2a806: "bots are very hard to kill" (docs/arcade/bounty-hunters.md, last
section): the wind-up before a stab, the opening after it, and how little of each a hard bot leaves."""
import math
import random

import pytest

from arcade import catalog
from arcade.games import bounty

DT = 1 / 30
SKILLS = ["easy", "normal", "hard"]


def duel(skill="normal", gap=60.0, seed=1):
    g = bounty.Game({"bot_skill": skill}, random.Random(seed))
    g.add_player("h", "Human")
    g.add_bot()
    g.begin()
    h, bot = g.hunters["h"], g.hunters["bot-1"]
    bot.x, bot.y, h.x, h.y = 800.0, 300.0, 800.0 + gap, 300.0  # open floor
    h.shield = bot.shield = 0
    g.rng.random = lambda: 0.99  # no dash, cloak or decoy
    return g, h, bot


def until_stab(g, h, bot, move=None, limit=3.0):
    """Seconds until the bot stabs, and whether that hits."""
    t0 = g.t
    while g.t - t0 < limit:
        if move:
            move()
        g.fx.clear()
        g.step(DT)
        if any(e["k"] == "stab" for e in g.fx):
            return g.t - t0, any(e["k"] == "hit" for e in g.fx)
    return None, False


def test_the_lobby_offers_bot_skill_normal_by_default_and_junk_is_normal():
    f = next(f for f in catalog.GAMES["bounty-hunters"].schema if f["key"] == "bot_skill")
    assert f["choices"] == SKILLS == list(bounty.BOT_SKILL) and f["default"] == "normal"
    for bad in ({}, {"bot_skill": None}, {"bot_skill": "brutal"}, {"bot_skill": 3}, {"bot_skill": ["easy"]}):
        assert bounty.Game(bad, random.Random(1)).skill is bounty.BOT_SKILL["normal"]


@pytest.mark.parametrize("skill", SKILLS)
def test_each_row_is_used(skill):
    row = bounty.BOT_SKILL[skill]
    g, h, bot = duel(skill)
    t, hit = until_stab(g, h, bot)
    assert hit and row["wind"] <= t <= row["wind"] + 3 * DT
    g.step(DT)
    still = moving = 0
    x = bot.x
    for _ in range(90):  # then: rooted + standing, running, and back
        h.hp = bounty.HP
        g.step(DT)
        away = x - bot.x  # it runs left
        x = bot.x
        if away > 1e-6:
            moving += 1
        elif moving:
            break
        else:
            still += 1
    assert still * DT == pytest.approx(bounty.STAB_ROOT + row["stand"], abs=2.5 * DT)
    assert moving * DT == pytest.approx(row["run"], abs=2.5 * DT)


def test_the_opening_gate():
    """0.55 s = seeing it, reacting (0.25) and the lag (0.30): easy and normal leave more; hard is the old bot."""
    opening = {k: bounty.STAB_ROOT + r["stand"] for k, r in bounty.BOT_SKILL.items()}
    assert opening["easy"] == pytest.approx(1.0) and opening["normal"] == pytest.approx(0.75)
    assert min(opening["easy"], opening["normal"]) >= 0.55
    hard = bounty.BOT_SKILL["hard"]
    assert (bounty.STAB_ROOT, hard["stand"], hard["run"], hard["tricks"], hard["track"]) == (0.4, 0, 0.9, 1, True)
    e, n = bounty.BOT_SKILL["easy"], bounty.BOT_SKILL["normal"]
    assert e["wind"] > n["wind"] > hard["wind"] and e["tricks"] < n["tricks"] < hard["tricks"]


@pytest.mark.parametrize("skill", ["easy", "normal"])
def test_no_trick_takes_the_opening_away(skill):
    g, h, bot = duel(skill)
    until_stab(g, h, bot)
    bot.hp = 50  # hurt: it would love to dash
    g.rng.random = lambda: 0.0
    h.x, h.y = 1100.0, 300.0
    x = bot.x
    for _ in range(int((bounty.STAB_ROOT + bounty.BOT_SKILL[skill]["stand"]) / DT) - 2):
        h.cloak = 1.0 if g.t % 0.2 < 0.1 else 0.0  # losing sight of you doesn't cut it short either
        g.step(DT)
        assert bot.x == x and bot.cloak <= 0 and not g.decoys


def test_tricks_scale_with_skill():
    for skill, times in (("easy", 0.3), ("normal", 0.6), ("hard", 1.0)):
        for roll, wants in ((0.02 * times * 0.99, True), (0.02 * times * 1.01, False)):
            g, h, bot = duel(skill, gap=300.0)
            bot.hp = 50
            g.rng.random = lambda roll=roll: roll
            g._bot(bot, DT)
            assert ("dash" in bot.want) is wants


def test_the_wind_up_pauses_out_of_reach_and_restarts_after_a_run():
    g, h, bot = duel()
    for _ in range(9):
        g.step(DT)
    wind = bot.ai["wind"]
    assert 0.2 < wind < 0.35
    g._walk = lambda b, *_: setattr(b, "mx", 0.0)  # it stays put while you are away
    h.x = 800.0 + 90
    for _ in range(12):
        g.step(DT)
    assert bot.ai["wind"] == wind and bot.root <= 0
    h.x = 800.0 + 60
    t, _ = until_stab(g, h, bot)
    assert t == pytest.approx(0.55 - wind, abs=2 * DT)
    assert bot.ai["wind"] == 0 and bot.ai["on"] is None
    h.hp = bounty.HP
    del g._walk
    h.hp = 1000
    t, _ = until_stab(g, h, bot, limit=6)
    assert t >= 0.4 + 0.35 + 0.7 + 0.55 - 2 * DT  # a whole new wind-up after the run


@pytest.mark.parametrize("skill", ["easy", "normal"])
def test_a_bot_never_chases_with_its_back_turned(skill):
    """CTO review: the facing froze for good when you stepped out of reach mid wind-up, so you could circle behind it."""
    g, h, bot = duel(skill)
    for _ in range(3):
        g.step(DT)
    move = circle(g, h, bot, 100)
    for i in range(150):
        move()
        g.step(DT)
        if i > 1 and g.visible_to(bot, h) and math.dist((h.x, h.y), (bot.x, bot.y)) > bounty.STAB_HIT:  # (behind a wall it guesses)
            off = (math.atan2(h.y - bot.y, h.x - bot.x) - bot.a + math.pi) % (2 * math.pi) - math.pi
            assert abs(off) < math.radians(10)


def test_a_wind_up_left_alone_for_long_starts_over():
    g, h, bot = duel()
    for _ in range(9):
        g.step(DT)
    g._walk = lambda b, *_: setattr(b, "mx", 0.0)
    h.x = 800.0 + 90
    for _ in range(round(bounty.WIND_KEEP / DT) + 3):
        g.step(DT)
    h.x = 800.0 + 60
    assert until_stab(g, h, bot)[0] == pytest.approx(0.55, abs=2 * DT)


def circle(g, h, bot, r):
    """Walk round the bot at distance r at full speed, kept exact."""
    a = [0.0]

    def move():
        a[0] += bounty.SPEED * DT / r
        h.x, h.y = bot.x + math.cos(a[0]) * r, bot.y + math.sin(a[0]) * r
    return move


@pytest.mark.parametrize("skill,r,hit", [("normal", 45, False), ("normal", 58, True), ("easy", 58, False),
                                         ("hard", 45, True), ("hard", 58, True)])
def test_circling_beats_a_bot_that_does_not_track(skill, r, hit):
    g, h, bot = duel(skill, gap=float(r))
    assert until_stab(g, h, bot, circle(g, h, bot, r))[1] is hit


def test_the_same_circles_by_formula():
    """0.55 s at 130 u/s: 91 degrees round at 45 u against the 81 that hit; 71 against 76 at 58 u."""
    walked = bounty.SPEED * bounty.BOT_SKILL["normal"]["wind"]
    turn = {r: math.degrees(walked / r) for r in (45, 58)}
    edge = {r: 60 + math.degrees(math.asin(bounty.R / r)) for r in (45, 58)}
    assert turn[45] > edge[45] + 9 and turn[58] < edge[58] - 5
    assert math.hypot(bounty.BOT_STOP, walked) > bounty.STAB_HIT + 15  # straight sideways from 64 u: out of reach


def test_bots_stop_at_64():
    g, h, bot = duel("easy", gap=300.0)
    for _ in range(90):
        g.step(DT)
        if not (bot.mx or bot.my):
            break
    assert bounty.BOT_STOP == 64 and 64 - bounty.SPEED * DT <= h.x - bot.x <= 64


def test_a_wind_up_stays_on_its_target_and_ends_with_it():
    g, h, bot = duel("easy")
    g.add_player("i", "I")
    i = g.hunters["i"]
    i.shield, i.x, i.y = 0, 800.0, 380.0
    for _ in range(6):
        g.step(DT)
    assert bot.ai["on"] == "h"
    i.y = 340.0  # now the nearer one
    g.step(DT)
    assert bot.ai["on"] == "h"
    h.alive, h.respawn = False, 3.0
    g.step(DT)
    assert bot.ai["on"] == "i" and bot.ai["wind"] == 0  # a new target, a new wind-up


def test_bots_wind_up_only_on_what_they_see():
    g, h, bot = duel("hard")
    h.cloak = 5.0
    assert until_stab(g, h, bot, limit=2.0)[0] is None

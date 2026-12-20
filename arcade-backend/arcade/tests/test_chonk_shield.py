"""Chonk Sticks 5 s spawn shield (owner feedback 2026-12-11 step 3; tech C10-C12, C3; game-designer G4).
Messages are the shapes the client really sends (arcade-frontend src/games/input.ts arenaInput and chonk.ts)."""
import json
import random

import pytest

from arcade.games import chonk as ch

DT = 1 / 30

# arenaInput.packet(): every 50 ms, and with an action; right click adds gx/gy/queue; chonk.ts buys with {act, slot}
AIM = {"mx": 0, "my": 0, "ax": 300, "ay": 200}
HOOK = {"mx": 0, "my": 0, "ax": 300, "ay": 200, "act": "hook"}
STOP = {"mx": 0, "my": 0, "ax": 300, "ay": 200, "act": "stop"}
WASD = {"mx": 1, "my": 0, "ax": 300, "ay": 200}
RIGHT_CLICK = {"mx": 0, "my": 0, "ax": 120, "ay": 300, "gx": 120, "gy": 300, "queue": False}
BUY = {"act": "buy", "slot": "armor"}


def game(n=2, bots=0, seed=3):
    g = ch.Game({}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    for _ in range(bots):
        g.add_bot()
    g.begin()
    return g


def left_right(g):
    a, b = g.chonks["a"], g.chonks["b"]
    return (a, b) if a.team == 0 else (b, a)


def run(g, secs):
    for _ in range(round(secs / DT)):
        g.step(DT)


def test_a_fresh_spawn_is_shielded_for_5_seconds_when_idle():
    g = game()
    a, _ = left_right(g)
    assert ch.SHIELD == 5.0 and a.shield == ch.SHIELD
    run(g, 4.9)
    assert a.shield > 0
    run(g, 0.2)
    assert a.shield == 0


@pytest.mark.parametrize("msg", [AIM, STOP, BUY], ids=["aim-only", "stop", "buy"])
def test_non_moving_messages_keep_the_shield(msg):
    g = game()
    a, _ = left_right(g)
    a.gold = 1000
    for _ in range(20):  # the client sends one every 50 ms
        g.command(a.pid, dict(msg))
        g.step(DT)
    assert a.shield > ch.SHIELD - 1


def test_buying_keeps_the_shield_and_really_buys():
    g = game()
    a, _ = left_right(g)
    a.gold = 1000
    g.command(a.pid, dict(BUY))
    assert a.up["armor"] == 1 and a.shield == ch.SHIELD


@pytest.mark.parametrize("msg", [WASD, RIGHT_CLICK, HOOK], ids=["wasd", "right-click", "hook"])
def test_moving_or_throwing_ends_the_shield(msg):
    g = game()
    a, _ = left_right(g)
    g.command(a.pid, dict(msg))
    assert a.shield == 0


def test_a_move_order_given_while_down_ends_it_once_you_walk():
    g = game()
    a, _ = left_right(g)
    a.alive, a.respawn = False, 0.05
    g.command(a.pid, dict(RIGHT_CLICK))
    run(g, 0.1)
    assert a.alive and a.shield == 0  # following the order is moving


def test_being_dragged_by_a_teammate_keeps_it():
    g = game(4)
    a, _ = left_right(g)
    mate = next(c for c in g.chonks.values() if c.team == a.team and c is not a)
    mate.shield = 0
    a.x, a.y, mate.x, mate.y = 160, 300, 160, 180
    mate.ax, mate.ay = 160, 300
    mate.a = 1.5707963  # straight down at a
    g._throw(mate)
    for _ in range(60):
        g.step(DT)
        if a.dragged_by:
            break
    assert a.dragged_by == mate.pid and a.shield > 0
    assert any(f["k"] == "save" for f in g.fx)


def hook_at(g, o, v):
    """o throws straight through v's center (dead centre); returns after the hook reaches v."""
    o.shield = 0
    o.x, o.y = ch.RIVER_R + o.r + 5, v.y
    o.ax, o.ay = v.x, v.y
    o.a = 3.14159265
    o.cd = 0
    g._throw(o)
    for _ in range(90):
        g._hooks(DT)
        if any(f["k"] in ("block", "hit") for f in g.fx):
            break


def test_a_shielded_chonk_takes_no_hook_or_drag():
    g = game()
    a, b = left_right(g)
    a.x, a.y = ch.RIVER_L - a.r - 5, 150  # (a lane clear of the fountain)
    hp = a.hp
    hook_at(g, b, a)
    kinds = [f["k"] for f in g.fx]
    assert "block" in kinds and "hit" not in kinds
    assert a.alive and a.hp == hp and a.dragged_by is None and g.score == [0, 0]


def test_unshielded_a_dead_centre_hook_deals_plain_hook_damage():
    # feedback 2026-12-19 step 15 (owner 9f9e2e5c): no instant kill for a centre hit, just the hook's damage
    g = game()
    a, b = left_right(g)
    a.shield = 0
    a.x, a.y = ch.RIVER_L - a.r - 5, 150
    hp = a.hp
    hook_at(g, b, a)
    # (fb 2026-12-19 (b) step 12: the catch's chomp lands at the catch too)
    assert a.alive and a.hp == pytest.approx(hp - g.hit_damage(ch.HOOK_DMG, b, a) - g.hit_damage(ch.CHOMP_DMG, b, a))
    assert [f["k"] for f in g.fx].count("hit") == 1


def test_no_chomp_and_no_damage_of_any_kind_while_shielded():
    g = game()
    a, b = left_right(g)
    a.shield = 1.0
    h = {"cargo": a.pid, "o": b.pid}
    g._land(h, b)
    assert a.hp == a.max_hp and not any(f["k"] == "chomp" for f in g.fx)
    for how in ("hook", "far", "chomp", "headshot"):
        g._damage(b, a, 999, how=how)
    assert a.alive and a.hp == a.max_hp and b.kills == 0


def test_snapshot_sends_seconds_left_and_stays_small_at_5v5():
    g = game(2, bots=8)
    a, _ = left_right(g)
    g.step(DT)
    row = next(c for c in g.view(a.pid)["chonks"] if c["id"] == a.pid)
    assert isinstance(row["sh"], float) and 4.8 <= row["sh"] <= 5.0
    a.shield = 0
    row = next(c for c in g.view(a.pid)["chonks"] if c["id"] == a.pid)
    assert row.get("sh", 0) == 0  # left out at its default (C3)
    for c in g.chonks.values():
        c.shield = 3.33
    assert len(json.dumps(g.view(a.pid), separators=(",", ":"))) <= 2500  # tech C3


# ------------------------------------------------------------------------------------------------ bots (G4)
def bot_game(seed=5):
    g = game(1, bots=1, seed=seed)
    bot = g.chonks["bot-1"]
    return g, bot, g.chonks["a"]


@pytest.mark.parametrize("seed", range(8))
def test_a_fresh_bot_idles_1_to_2_s_keeping_its_shield_then_plays(seed):
    g, bot, _ = bot_game(seed)
    x, y = bot.x, bot.y
    run(g, 0.95)
    assert bot.shield > 0 and (bot.x, bot.y) == (x, y) and not g.hooks
    run(g, 1.1)
    assert bot.shield == 0  # then it moves (or throws) and the shield drops like anyone's


def test_a_shielded_bot_still_buys(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", False)  # the stat spread alone (items would take the gold first)
    g, bot, _ = bot_game()
    bot.gold = 1000
    g.step(DT)
    assert bot.shield > 0 and bot.bought > 0


def test_an_enemy_hook_coming_near_ends_the_bot_idle_at_once():
    """A hook it can see (on its own bank, in front of the stall's rock), 150 px off (0.25 s at the L0 speed 600, inside
    BOT_REACT 0.29 s)."""
    g, bot, a = bot_game()
    g.step(DT)
    assert bot.shield > 0
    a.shield = 0
    g.hooks.append({"id": 99, "o": a.pid, "x": bot.x, "y": bot.y - 150, "vx": 0, "vy": 1,
                    "out": 0.0, "range": 900, "sp": ch.HOOK_SPEED, "r": 10, "back": False, "cargo": None, "bounced": False, "dbl": False})
    g._bot(bot, DT)
    assert bot.shield == 0 and (bot.mx or bot.my)


def test_a_bot_respawn_idles_again():
    g, bot, a = bot_game()
    run(g, 2.5)
    assert bot.shield == 0
    bot.alive, bot.respawn = False, 0.01
    g.step(DT)
    assert bot.alive and bot.shield > 0
    run(g, 0.9)
    assert bot.shield > 0


# ------------------------------------------------------------------------------------------------ verifier fix round 1
def test_stop_with_a_held_down_key_never_breaks_the_shield_or_moves():
    """The exact message the old client sent on an S tap (S = Stop tile hotkey and WASD down): {mx 0, my 1, act stop}."""
    g = game()
    a, _ = left_right(g)
    x, y = a.x, a.y
    g.command(a.pid, {"mx": 0, "my": 1, "ax": 300, "ay": 200, "act": "stop"})
    run(g, 0.5)
    assert a.shield > ch.SHIELD - 1 and (a.x, a.y) == (x, y)


def test_stop_still_clears_the_queue():
    g = game()
    a, _ = left_right(g)
    g.command(a.pid, dict(RIGHT_CLICK))
    g.command(a.pid, {"mx": 0, "my": 1, "ax": 300, "ay": 200, "act": "stop"})
    assert a.route == [] and a.mx == a.my == 0


def test_an_order_from_before_dying_does_not_walk_you_on_respawn():
    g = game()
    a, b = left_right(g)
    a.shield = 0
    g.command(a.pid, {"mx": 0, "my": 0, "ax": 0, "ay": 0, "gx": 20, "gy": 100, "queue": False})
    assert a.route
    g._damage(b, a, 0, how="headshot")
    assert not a.alive and a.route == []
    a.respawn = 0.01
    run(g, 0.2)
    assert a.alive and a.shield > 0

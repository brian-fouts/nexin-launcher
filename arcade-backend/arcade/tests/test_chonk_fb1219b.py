"""Chonk Sticks feedback 2026-12-19 (b), steps 11-13 (docs/arcade/chonk-sticks-brief-fb1219b.md).
Step 11 (fe4fb26a): snacks first at 30 s, then one a minute, one at a time; bots aim snack throws with an error like
a player's (BOT_SNACK_ERR). Math only (formulas and quadrature), no simulation."""
import math
import random

import pytest

from arcade.games import chonk as ch

DT = 1 / 30
SNACK_ON_RIVER = (ch.H + 2 * ch.SNACK_R) / ch.SNACK_SPEED  # 14.4 s
CATCH_R = ch.SNACK_R + ch.HOOK_R  # 36 u at base
RETRY = 2 * ch.HOOK_LENGTH[0] / ch.HOOK_SPEED_BASE  # a missed round trip at base, 3.27 s
PLAYER_HIT = 0.8


def game(seed=3, n=4):
    g = ch.Game({}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0.0
    g.snack, g.snack_timer = None, 1e9
    return g


# ================================================================== step 11: snacks once a minute
def test_snacks_spawn_at_30_90_150_never_two_and_no_countdown_in_view():
    g = game()
    g.snack_timer, g.snacks = ch.SNACK_FIRST, []
    spawns, most = [], 0
    for i in range(round(160 / DT)):
        n = len(g.snacks)
        g._snack(DT)
        if len(g.snacks) > n:
            spawns.append((i + 1) * DT)
        most = max(most, len(g.snacks))
        if i % 300 == 0:
            v = g.view("a")
            assert not [k for k in v if "timer" in k or "next" in k or "count" in k]
            assert "snacks" not in v  # never two on the river: the `snack` key alone
    assert spawns == pytest.approx([30.0, 90.0, 150.0], abs=2 * DT)
    assert most == 1
    assert SNACK_ON_RIVER < ch.SNACK_EVERY  # a snack is gone long before the next is due: the slot never waits


def per_minute(every, p):
    """Buff uptime per minute, whole match (brief table): snacks taken, timed-buff s (speed/big 8 s: 4.0 a snack),
    doubles, heals, and a 2v2 player's share of time with a timed buff."""
    taken = 60.0 / every * p
    timed = taken * 8.0 * 2 / len(ch.SNACKS)
    return taken, timed, taken / len(ch.SNACKS), taken / len(ch.SNACKS), timed / 4 / 60


def test_buff_uptime_table_after_is_at_most_a_seventh_of_before():
    rows = [("before, p 0.6", 8.0, 0.6), ("before, p 0.8", 8.0, 0.8),
            ("after, p 0.8", ch.SNACK_EVERY, 0.8), ("after, p 0.95", ch.SNACK_EVERY, 0.95)]
    want = {"before, p 0.6": (4.50, 18.0, 1.12, 1.12, 0.075), "before, p 0.8": (6.00, 24.0, 1.50, 1.50, 0.100),
            "after, p 0.8": (0.80, 3.2, 0.20, 0.20, 0.013), "after, p 0.95": (0.95, 3.8, 0.24, 0.24, 0.016)}
    print("\nper minute       taken  timed-s  doubles  heals  2v2 uptime")
    for name, every, p in rows:
        got = per_minute(every, p)
        print(f"{name:15s} {got[0]:6.2f} {got[1]:8.1f} {got[2]:8.2f} {got[3]:6.2f} {got[4] * 100:9.1f} %")
        assert got == pytest.approx(want[name], abs=0.006)
    for p in (0.6, 0.8, 0.95):
        before, after = per_minute(8.0, p), per_minute(ch.SNACK_EVERY, p)
        assert after[0] <= before[0] / 7 and after[1] <= before[1] / 7


def bot_share(lam, q_bot, react, q_player=PLAYER_HIT, window=SNACK_ON_RIVER, retry=RETRY, n=4000):
    """P(the bot takes the snack): the bot's first throw at t ~ lam e^(-lam t) (midpoint quadrature over the window),
    then every `retry` s; the player's at react, react + retry, ...; the first hit wins, all inside the window."""
    def first_hit(t):
        p_bot, alive = 0.0, 1.0  # alive: nobody has hit yet
        tries = sorted([(t + k * retry, q_bot, True) for k in range(8)] +
                       [(react + k * retry, q_player, False) for k in range(8)])
        for at, q, bot in tries:
            if at >= window:
                break
            if bot:
                p_bot += alive * q
            alive *= 1 - q
        return p_bot
    h = window / n
    return sum(lam * math.exp(-lam * (i + 0.5) * h) * first_hit((i + 0.5) * h) * h for i in range(n))


def test_bot_snack_share_table_and_targets():
    lam = -30 * math.log(1 - 0.3 * 0.05)  # 30 decisions/s x 0.3 (snack branch) x 0.05 (throw)
    assert lam == pytest.approx(0.453, abs=0.001)
    q_bot = min(1.0, CATCH_R / ch.BOT_SNACK_ERR)
    assert ch.BOT_SNACK_ERR == 45 and q_bot == pytest.approx(0.8)
    table = {"today": (lam, 1.0, (0.47, 0.58, 0.66, 0.79)), "set": (lam, q_bot, (0.39, 0.48, 0.55, 0.65)),
             "slow": (0.3, q_bot, (0.30, 0.37, 0.44, 0.54))}
    print("\nbot        R_h 1.0   1.5   2.0   3.0")
    for name, (lm, q, want) in table.items():
        got = [bot_share(lm, q, r) for r in (1.0, 1.5, 2.0, 3.0)]
        print(f"{name:8s} " + " ".join(f"{x:6.2f}" for x in got))
        assert got == pytest.approx(want, abs=0.015)
    assert bot_share(lam, q_bot, 2.0) <= 0.60 and bot_share(lam, q_bot, 1.0) >= 0.35
    # bots-only rooms: two bots leave a snack untaken almost never
    assert math.exp(-2 * lam * q_bot * SNACK_ON_RIVER) < 0.001


def test_bot_snack_lead_residual_is_tiny_so_the_aim_error_is_what_misses():
    v, d = ch.HOOK_SPEED_BASE, ch.HOOK_LENGTH[0]
    residual = ch.SNACK_SPEED ** 2 * d / v ** 2  # 45 x (d_lead - d) / v with d_lead - d <= 45 d / v
    assert residual <= 6.0 < CATCH_R


def test_bot_snack_aim_error_is_drawn_once_per_throw_decision():
    g = ch.Game({}, random.Random(4))
    g.add_bot(team=0)
    g.begin()
    g.snack_timer = 1e9
    b = next(iter(g.chonks.values()))
    b.shield, b.cd = 0.0, 5.0  # cooling down: aims but never throws
    b.x, b.y = ch.RIVER_L - b.r - 1, 400.0
    sn = {"x": ch.MID, "y": 300.0, "kind": "heal"}
    g.snacks = [sn]
    offs = set()
    for _ in range(200):
        g._bot_act(b, DT)
        if b.ai.get("snk") is sn:
            lead = sn["y"] + ch.SNACK_SPEED * math.dist((b.x, b.y), (sn["x"], sn["y"])) / b.hook_speed
            offs.add(round(b.ay - lead, 6))
    assert len(offs) == 1 and abs(next(iter(offs))) <= ch.BOT_SNACK_ERR  # same error every tick: no jitter
    b.cd = 0.0
    errs = set()
    for _ in range(3000):
        b.want_hook = False
        g._bot_act(b, DT)
        if b.ai.get("snk") is sn:
            errs.add(round(b.ai["snk_e"], 6))
    assert len(errs) > 3  # every throw draws a new error, like a player's next throw
    assert all(abs(e) <= ch.BOT_SNACK_ERR for e in errs)

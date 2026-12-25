"""Chonk Sticks feedback 2026-12-19 (b), steps 11-13 (docs/arcade/chonk-sticks-brief-fb1219b.md).
Step 11 (fe4fb26a): snacks first at 30 s, then one a minute, one at a time; bots aim snack throws with an error like
a player's (BOT_SNACK_ERR). Step 12 (f086372b): all of a catch's damage (hook, chomp, bleed) lands at the catch. Step 13 (dd3e3793): a Backhook
catch of a nearly dead, just-hit teammate is a deny.
Math only (formulas and quadrature) plus single scripted throws, no simulation."""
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


# ================================================================== step 12: all damage at the catch
def duel(seed=3, bloodletter=False, backhook=False):
    g = game(seed, n=2)
    g.limit = 99
    a, b = g.chonks["a"], g.chonks["b"]
    for item in ("bloodletter",) * bloodletter + ("backhook",) * backhook:
        sx, sy, sw, sh = ch.SHOPS[a.team]
        x, y = a.x, a.y
        a.x, a.y = sx + sw + a.r + 2, sy + sh / 2
        a.gold += ch.ITEMS[item]["price"]
        assert g.buy_item(a.pid, item)
        a.x, a.y = x, y
    a.x, a.y = ch.RIVER_L - 250, ch.H / 4
    b.x, b.y = ch.RIVER_R + 100, ch.H / 4
    return g, a, b


def throw_at(g, a, b):
    a.cd = 0
    g.command(a.pid, {"ax": b.x, "ay": b.y + 15, "act": "hook"})
    g.step(DT)
    h = next(h for h in g.hooks if h["o"] == a.pid)
    for _ in range(300):
        if h["cargo"] == b.pid or h not in g.hooks or not b.alive:
            break
        g.step(DT)
    return h


@pytest.mark.parametrize("dmg", (0, 20))
def test_armor_20_catch_is_todays_hook_plus_chomp_and_the_drop_deals_nothing(dmg):
    g, a, b = duel()
    a.up["damage"], b.up["armor"] = dmg, 20
    g.fx.clear()
    h = throw_at(g, a, b)
    assert h["cargo"] == b.pid
    hook, chomp = g.hit_damage(ch.HOOK_DMG, a, b), g.hit_damage(ch.CHOMP_DMG, a, b)
    if dmg == 0:
        assert (hook, chomp) == pytest.approx((24.0, 19.0))
    after_catch = b.hp
    assert after_catch == pytest.approx(ch.HP - hook - chomp)
    nums = [e for e in g.fx if e["k"] == "chomp"]
    while h in g.hooks:
        g.fx.clear()
        g.step(DT)
        assert b.hp == after_catch  # nothing per tick
        nums += [e for e in g.fx if e["k"] == "chomp"]
    assert b.dragged_by is None and b.hp == after_catch  # nothing at the drop
    assert len(nums) == 1 and nums[0]["n"] == round(hook + chomp)  # one number per catch, the total


def test_land_alone_deals_nothing():
    g, a, b = duel()
    hp = b.hp
    g._land({"cargo": b.pid, "o": a.pid}, a)
    assert b.hp == hp and not [e for e in g.fx if e["k"] == "chomp"]


def test_double_snack_doubles_the_hook_not_the_chomp():
    g, a, b = duel()
    a.buffs["double"] = 1
    throw_at(g, a, b)
    assert ch.HP - b.hp == pytest.approx(2 * ch.HOOK_DMG + ch.CHOMP_DMG)


def bleed_tick(h):
    return ch.ITEMS["bloodletter"]["params"]["per_100"] / 100 * h["dsp"] * DT


@pytest.mark.parametrize("how", ("cut", "walk"))
def test_bleed_runs_while_dragged_and_stops_at_a_wall_cut(how):
    """e35ee13e step 5: the bleed is per tick of the drag (it replaced step 12's all-at-the-catch bleed). A Wall cut
    ends it at once; the thrower walking away (the chain pays out) keeps it running at the drag's speed."""
    g, a, b = duel(bloodletter=True)
    h = throw_at(g, a, b)
    assert b.hp == pytest.approx(ch.HP - ch.HOOK_DMG - ch.CHOMP_DMG - bleed_tick(h))
    for _ in range(4):
        hp = b.hp
        g.step(DT)
        assert hp - b.hp == pytest.approx(bleed_tick(h))
    if how == "cut":  # an enemy Wall cuts the chain mid-drag: a save, no more damage
        g._cut(h, a, {"o": b.pid}, h["x"], h["y"])
        hp = b.hp
        while h in g.hooks:
            g.step(DT)
            assert b.hp == hp
    else:  # the thrower walks away mid-drag: the drag (and the bleed) go on to the end
        a.kx, a.mx, a.my = -1, -1.0, 0.0
        n = 0
        while h in g.hooks and h["cargo"] == b.pid:
            hp = b.hp
            g.step(DT)
            if h in g.hooks and h["cargo"] == b.pid:
                assert hp - b.hp == pytest.approx(bleed_tick(h))
                n += 1
        assert n > 3
        hp = b.hp
        g.step(DT)
        assert b.hp == hp


def test_a_shielded_catch_takes_no_damage_not_even_the_bleed():
    """CTO hardening (step 14): the bleed bypasses _damage, so _catch checks the spawn shield itself: a shielded
    chonk caught with the Bloodletter takes 0 (hook, chomp and bleed) and the one chomp number is 0."""
    g, a, b = duel(bloodletter=True)
    b.shield = 2.0
    h = {"o": a.pid, "left": 2000.0, "cargo": None, "x": b.x, "y": b.y}
    hp = b.hp
    g.fx.clear()
    g._catch(h, a, b)
    nums = [e for e in g.fx if e["k"] == "chomp"]
    assert b.hp == hp and b.alive
    assert len(nums) == 1 and nums[0]["n"] == 0
    h.update({"cargo": b.pid, "sp": a.hook_speed, "dsp": 420.0})
    g._bleed(h, a, DT)  # e35ee13e: the per-tick drain checks the shield too
    assert b.hp == hp


def test_backhook_catch_chomps_and_bleeds_at_the_catch_without_hook_damage():
    g, a, b = duel(bloodletter=True, backhook=True)
    b.x, b.y = 30, 40  # out of the way: the throw flies empty
    a.cd = 0
    g.command(a.pid, {"ax": 1500, "ay": a.y, "act": "hook"})
    g.step(DT)
    h = next(h for h in g.hooks if h["o"] == a.pid)
    while h["out"] < 400:
        g.step(DT)
    b.x, b.y = a.x + 200, a.y  # steps in behind the hook
    g.fx.clear()
    for _ in range(300):
        g.step(DT)
        if h["cargo"] == b.pid:
            break
    assert h["cargo"] == b.pid
    assert b.hp == pytest.approx(ch.HP - ch.CHOMP_DMG - bleed_tick(h))  # (the catch tick's drain: e35ee13e step 5)
    assert [e["k"] for e in g.fx if e["k"] in ("hit", "chomp")] == ["chomp"]


def test_the_hit_that_crosses_zero_gets_the_kill():
    for hp, want in ((ch.HOOK_DMG, ("hook", "far")), (ch.HOOK_DMG + ch.CHOMP_DMG, ("chomp",)),
                     (ch.HOOK_DMG + ch.CHOMP_DMG + 5, ("bleed",))):
        g, a, b = duel(bloodletter=True)
        b.hp = hp
        throw_at(g, a, b)
        for _ in range(60):  # (the bleed finishes it a few ticks into the drag: e35ee13e step 5)
            if not b.alive:
                break
            g.step(DT)
        kill = [e for e in g.fx if e["k"] == "kill"]
        assert not b.alive and kill[-1]["how"] in want
        assert len([e for e in g.fx if e["k"] == "chomp"]) == 1


def one_catch_table():
    """e35ee13e step 5 (brief section 5, re-stated for the override: the Bloodletter hook hits 35): one max-range catch
    = hook + chomp (x the damage stat; hook x2 with the double snack) + 0.024 x the chain. Per damage level: the total
    before the bleed, plus a D_TYP drag's bleed, and the lowest hook length level from which the catch kills a base chonk
    / the rival who put the Bloodletter's price and the damage levels into Health (+4 HP a level, cap 20)."""
    bl = ch.ITEMS["bloodletter"]["params"]
    rows = {}
    for lv in (0, 5, 10, 20):
        m = 1 + ch.DAMAGE_GAIN * lv
        rival = ch.HP + ch.HEALTH_GAIN * min(ch.SHOP_MAX_LEVEL, next(k for k in range(20, -1, -1) if ch.shop_cost(k) <= ch.ITEMS["bloodletter"]["price"]) + lv)
        out = [ch.HOOK_DMG * m + ch.CHOMP_DMG * m]
        out.append(out[0] + bl["per_100"] * ch.D_TYP / 100)
        for dbl in (1, 2):
            hc = ch.HOOK_DMG * m * dbl + ch.CHOMP_DMG * m
            out.append(tuple(next((L for L, n in enumerate(ch.HOOK_LENGTH) if hc + bl["per_100"] * n / 100 >= t), None)
                             for t in (ch.HP, rival)))
        rows[lv] = (*out, rival)
    return rows


def test_one_catch_kill_table_matches_the_brief():
    want = {  # lv: hook + chomp, + D_TYP bleed, (base, rival) from length, double snack (base, rival), rival HP
        0: (65.0, 81.4, (4, 9), (0, 2), 128),
        5: (73.1, 89.5, (2, 10), (0, 4), 148),
        10: (81.2, 97.6, (0, 11), (0, 5), 168),
        20: (97.5, 113.9, (0, 11), (0, 3), 180),
    }
    got = one_catch_table()
    print("\ndamage lv  hook+chomp  +D_TYP bleed  one-catch kill base/rival from length  double snack  rival HP")
    for lv, row in got.items():
        print(f"{lv:9d}  {row[0]:10.1f}  {row[1]:12.1f}  L{row[2][0]} / L{row[2][1]}{'':29s}L{row[3][0]} / L{row[3][1]}  {row[4]}")
    for lv, w in want.items():
        g = got[lv]
        assert g[0] == pytest.approx(w[0], abs=0.1) and g[1] == pytest.approx(w[1], abs=0.1), lv
        assert (g[2], g[3], g[4]) == (w[2], w[3], w[4]), (lv, g)
    assert got[0][2][0] == 4  # Done 10 (re-stated; L3 until feedback 69ff784b: length x 0.9): the first length level that does at damage 0


def test_a_double_snack_catch_kill_names_the_snack_and_a_headshot_tip_names_the_save():
    g, a, b = duel()
    a.buffs["double"] = 1
    b.hp = 2 * ch.HOOK_DMG
    throw_at(g, a, b)
    kill = [e for e in g.fx if e["k"] == "kill"][-1]
    assert not b.alive and kill["tip"].startswith("Double-snack catch by A")
    assert "a Wall across the chain ends the drag" in g.death_tip(a, b, "headshot")  # c895240d: no second-hook save any more
    assert "all the way in" in ch.ITEMS["bloodletter"]["text"] and "chomped" in ch.ITEMS["backhook"]["text"]


# ================================================================== step 13: Backhook denies
def trio():
    """a (Backhook) and its teammate c on the left bank, enemy b on the right; a's hook on its way home, empty."""
    g = game(3, n=3)
    g.limit = 99
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    assert a.team == c.team != b.team
    sx, sy, sw, sh = ch.SHOPS[a.team]
    a.x, a.y = sx + sw + a.r + 2, sy + sh / 2
    a.gold += ch.ITEMS["backhook"]["price"]
    assert g.buy_item(a.pid, "backhook")
    a.x, a.y = 300.0, 150.0
    b.x, b.y = ch.W - 30, 40
    c.x, c.y = 30, 500
    a.cd = 0
    g.command(a.pid, {"ax": 1500, "ay": 150, "act": "hook"})
    g.step(DT)
    h = next(h for h in g.hooks if h["o"] == a.pid)
    while h["out"] < 400:
        g.step(DT)
    return g, a, b, c, h


def state(g):
    return {p: (x.gold - x.earned["passive"], x.kills, x.level) for p, x in g.chonks.items()}, list(g.score)


def run_home(g, a, c, h):
    c.x, c.y = a.x + 200, a.y  # steps into the hook's way home
    events = []
    while h in g.hooks:
        g.step(DT)
        events += g.fx
        g.fx.clear()
    return events


@pytest.mark.parametrize("source", ("hook", "chomp", "bleed", "mine", "arm"))
def test_every_kind_of_enemy_damage_stamps_harm_t_and_only_hooks_stamp_hit_t(source, monkeypatch):
    g, a, b, c, h = trio()
    g.t += 10.0
    c.hit_t = -99.0
    if source == "hook":
        hb = {"o": b.pid, "x": c.x, "y": c.y, "vx": -1.0, "vy": 0.0, "out": 100.0, "dbl": False, "nb": 0}
        g._plain_hit(hb, b, c)
    elif source == "bleed":
        b.mods["bloodletter"] = ch.ITEMS["bloodletter"]["params"]
        g._bleed({"cargo": c.pid, "sp": b.hook_speed, "dsp": 420.0}, b, DT)  # one tick of the drain (step 5)
    else:
        g._damage(b, c, 5, how=source)
    assert c.harm_t == g.t and c.hp < ch.HP
    assert (c.hit_t == g.t) == (source == "hook")  # the bots' Wall rule reads hook hits only
    hp = c.hp
    g.t += 1.0
    ch.Game._damage(g, a, c, 5, how="hook")  # a teammate's damage never opens the window (unpatched for the bleed case)
    assert c.harm_t == g.t - 1.0 and c.hp < hp


def test_a_low_recently_hit_teammate_is_denied_and_nobody_gains():
    g, a, b, c, h = trio()
    g._damage(b, c, 1, how="mine")
    c.hp = g.hit_damage(ch.CHOMP_DMG, a, c)
    before, score = state(g)
    deaths, team_killed = c.deaths, c.team_killed
    events = run_home(g, a, c, h)
    assert not c.alive and c.deaths == deaths + 1 and c.team_killed == team_killed + 1
    after, score2 = state(g)
    assert score2 == score
    for p in ("a", "b"):
        assert after[p] == pytest.approx(before[p])  # no gold, kill or level for anyone
    assert after["c"][2] == max(0, before["c"][2] - 1)
    kill = [e for e in events if e["k"] == "kill"]
    assert len(kill) == 1 and kill[0]["how"] == "deny" and kill[0]["tk"] == 1 and kill[0]["by"] == "A"
    assert kill[0]["tip"] == ("Denied by A: an enemy had just hit you and you were nearly dead, so they get no gold "
                              "for you.")
    assert h.get("cargo") is None and not [e for e in events if e["k"] == "backhook"]


@pytest.mark.parametrize("case", ("one_above", "too_long_ago", "shielded", "full_hp"))
def test_otherwise_a_teammate_is_rescued(case):
    g, a, b, c, h = trio()
    g._damage(b, c, 1, how="hook")
    c.hp = g.hit_damage(ch.CHOMP_DMG, a, c)
    if case == "one_above":
        c.hp += 1
    elif case == "too_long_ago":
        pass  # set every tick below: the last enemy damage 3.01 s before the catch
    elif case == "shielded":
        c.shield = 10.0  # (still up when the hook comes home)
    else:
        c.hp = c.max_hp
    hp = c.hp
    c.x, c.y = a.x + 200, a.y
    for _ in range(300):
        if case == "too_long_ago":
            c.harm_t = g.t + DT - 3.01  # step() moves the clock by DT before the hooks fly
        g.step(DT)
        if h.get("cargo") == c.pid or h not in g.hooks:
            break
    assert c.alive and h["cargo"] == c.pid and c.hp == hp  # the rescue drag, no damage


def test_the_deny_threshold_follows_damage_and_armor_and_bots_use_the_same_rule():
    g, a, b, c, h = trio()
    g._damage(b, c, 1, how="hook")
    for dmg, armor, want in ((0, 0, 30.0), (0, 20, 19.0), (20, 0, 45.0)):
        a.up["damage"], c.up["armor"] = dmg, armor
        assert g.hit_damage(ch.CHOMP_DMG, a, c) == pytest.approx(want)
        c.hp = want
        assert g.may_deny(a, c)
        c.hp = want + 1
        assert not g.may_deny(a, c)
    c.hp = 10.0
    c.harm_t = g.t - ch.DENY_WINDOW
    assert g.may_deny(a, c)
    c.harm_t = g.t - 3.01
    assert not g.may_deny(a, c)
    assert not g.may_deny(a, b)  # never an enemy
    c.harm_t = g.t
    g.bots.add(a.pid)  # a bot's Backhook: the same server rule at the catch
    g._backhook_take(h, a, c)
    assert not c.alive and a.kills == 0


def test_backhook_shop_line_names_the_deny():
    t = ch.ITEMS["backhook"]["text"]
    assert "denied if an enemy just hit them" in t and len(t.encode()) <= 200

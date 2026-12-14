"""Chonk Sticks step 5 (plan 2026-12-08): gold, the server-checked shop, hooks bouncing off rocks and edges and hitting
only while flying out, bots buying by the same rules, the per-match log for step 5b, and the tick budget (tech S1)."""
import asyncio
import json
import logging
import random
import time
from types import SimpleNamespace

import pytest

from arcade.games import chonk as ch

DT = 1 / 30


def game(n=2, **settings):
    g = ch.Game(settings, random.Random(3))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0
    return g


def at_shop(c):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    c.x = sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2
    c.y = sy + sh / 2


def left_right(g):
    a, b = g.chonks["a"], g.chonks["b"]
    return (a, b) if a.team == 0 else (b, a)


# ------------------------------------------------------------------------------------------------ shop (tech X2)
def test_one_shop_per_bank_at_the_outer_middle():
    (lx, ly, lw, lh), (rx, ry, rw, rh) = ch.SHOPS
    assert lx == 0 and rx + rw == ch.W  # outer edges
    assert ly + lh / 2 == ry + rh / 2 == ch.H / 2  # middle
    assert lx + lw < ch.RIVER_L and rx > ch.RIVER_R
    for rc in ch.ROCKS:  # no rock on top of a shop
        x, y, w, h = rc
        assert not (x < lx + lw + 30 and lx < x + w and y < ly + lh and ly < y + h)


def test_shop_only_works_very_close_to_your_own_bank_shop():
    g = game()
    a, b = left_right(g)
    a.x, a.y = ch.RIVER_L - a.r, ch.H / 2 + 200  # far away
    assert not g.buy(a.pid, "armor") and a.gold == ch.START_GOLD
    at_shop(a)
    assert g.near_shop(a) and g.buy(a.pid, "armor") and a.up["armor"] == 1
    # dragged over to the enemy bank: their shop is not yours
    sx, sy, sw, sh = ch.SHOPS[1]
    a.x, a.y = sx - a.r - 2, sy + sh / 2
    assert not g.near_shop(a) and not g.buy(a.pid, "armor")
    # just out of reach
    at_shop(b)
    b.x -= ch.SHOP_REACH + 2
    assert not g.buy(b.pid, "armor")
    # owner 2026-12-11 "can shop while dead" (C8, C19): dead anywhere = OK, alive + far = refused, after the end = refused
    b.x, b.y = ch.RIVER_R + b.r, 100
    assert not g.can_shop(b) and not g.buy(b.pid, "armor")
    b.alive = False
    assert g.can_shop(b) and g.buy(b.pid, "armor") and b.up["armor"] == 1
    assert g.view(b.pid)["me"]["shop"] is True
    g.result = "Left bank won 15-0"
    assert not g.buy(b.pid, "armor") and b.up["armor"] == 1
    b.alive = True
    at_shop(b)
    assert not g.buy(b.pid, "armor")


def test_flat_price_and_level_cap_20():
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    a.gold = 10_000
    for lv in range(1, ch.SHOP_MAX_LEVEL + 1):
        before = a.gold
        assert g.buy(a.pid, "hitbox")
        assert before - a.gold == ch.SHOP_PRICE and a.up["hitbox"] == lv  # same price every level
    assert not g.buy(a.pid, "hitbox") and a.up["hitbox"] == 20  # MAX
    assert a.spent == 20 * ch.SHOP_PRICE
    a.gold = ch.SHOP_PRICE - 1
    assert not g.buy(a.pid, "damage")  # can't afford


@pytest.mark.parametrize("slot", ["gold", "__class__", "", None, 3, ["armor"], {"armor": 1}, "ARMOR", "level"])
def test_slot_whitelist(slot):
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    g.command(a.pid, {"act": "buy", "slot": slot})
    assert a.gold == ch.START_GOLD and sum(a.up.values()) == 0


def test_buy_is_intent_only_and_keeps_moving():
    """The client sends {act: buy, slot}; the move/aim state isn't reset by it."""
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    g.command(a.pid, {"mx": 0, "my": 1, "ax": 300, "ay": 300})
    g.command(a.pid, {"act": "buy", "slot": "health", "gold": -99999, "price": 0})
    assert a.up["health"] == 1 and a.gold == ch.START_GOLD - ch.SHOP_PRICE
    assert (a.kx, a.ky, a.ax, a.ay) == (0, 1, 300, 300)


# ------------------------------------------------------------------------------------------------ each upgrade
def test_each_upgrade_changes_its_stat():
    g = game()
    a, b = left_right(g)
    base = dict(speed=a.speed, hook_speed=a.hook_speed, hook_r=a.hook_r, max_hp=a.max_hp,
                dmg=g.hit_damage(ch.HOOK_DMG, a, b), taken=g.hit_damage(ch.HOOK_DMG, b, a), win=g.bullseye_window(b, a))
    a.up = {s: 10 for s in ch.SHOP_STATS}
    assert a.hook_speed == pytest.approx(ch.hook_speed_at(10)) and base["hook_speed"] == pytest.approx(ch.HOOK_SPEED)
    assert a.hook_r == pytest.approx(ch.HOOK_R + 10 * ch.HITBOX_GAIN)
    assert a.speed == pytest.approx(base["speed"] * (1 + 10 * ch.RUN_SPEED_GAIN))
    assert a.max_hp == ch.HP + 10 * ch.HEALTH_GAIN
    assert g.hit_damage(ch.HOOK_DMG, a, b) == pytest.approx(base["dmg"] * (1 + 10 * ch.DAMAGE_GAIN))
    assert g.hit_damage(ch.HOOK_DMG, b, a) == pytest.approx(base["taken"] - 10 * ch.ARMOR_GAIN)
    assert g.bullseye_window(b, a) == pytest.approx(base["win"] * (1 - 10 * ch.BULLSEYE_ARMOR))
    # run speed multiplies the chonk-level speed; the big snack is additive and capped
    a.level = 6
    assert a.speed == pytest.approx((ch.BASE_SPEED - 6 * ch.LEVEL_SLOW) * (1 + 10 * ch.RUN_SPEED_GAIN))
    a.up["hitbox"] = 20
    a.buffs["big"] = 8
    assert a.hook_r == ch.HOOK_R_CAP
    # armor floor: never below 40% of the raw hit
    a.up["armor"] = 20
    b.up["damage"] = 0
    assert g.hit_damage(10, b, a) == pytest.approx(10 * ch.ARMOR_FLOOR)


def test_thrown_hook_uses_the_bought_speed_and_size():
    g = game()
    a, _ = left_right(g)
    a.up["hook_speed"], a.up["hitbox"] = 5, 4
    a.x, a.y = 120, 600
    g.command(a.pid, {"ax": 400, "ay": 600, "act": "hook"})
    g.step(DT)
    h = g.hooks[0]
    assert h["sp"] == pytest.approx(ch.hook_speed_at(5)) and h["r"] == pytest.approx(ch.HOOK_R + 5)


def test_health_upgrade_heals_the_gain_and_respawns_full():
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    a.hp = 50
    g.buy(a.pid, "health")
    assert a.hp == 50 + ch.HEALTH_GAIN and a.max_hp == ch.HP + ch.HEALTH_GAIN
    g._spawn(a)
    assert a.hp == a.max_hp
    a.hp = 1
    g._buff(a, "heal")
    assert a.hp == a.max_hp


def test_bullseye_ignores_health_and_armor():
    g = game()
    a, b = left_right(g)
    b.up["armor"] = b.up["health"] = 20
    g._spawn(b)
    b.shield = 0  # the 5 s spawn shield blocks every hit (owner 2026-12-11 step 3)
    g._damage(a, b, 0, how="bullseye")
    assert not b.alive and g.score[a.team] == 1


# ------------------------------------------------------------------------------------------------ gold
def test_kill_pays_team_share_and_bounty():
    g = game(4)
    a, b = left_right(g)
    mates = [c for c in g.chonks.values() if c.team == a.team and c is not a]
    b.up["armor"], b.up["health"] = 3, 2  # 5 bought levels
    gold0 = {c.pid: c.gold for c in g.chonks.values()}
    g._damage(a, b, 0, how="bullseye")
    assert a.gold - gold0[a.pid] == ch.TEAM_SHARE + ch.BOUNTY_BASE + 5 * ch.BOUNTY_PER_LEVEL
    assert a.earned["bounty"] == ch.BOUNTY_BASE + 5 * ch.BOUNTY_PER_LEVEL
    for m in mates:
        assert m.gold - gold0[m.pid] == ch.TEAM_SHARE and m.earned["team"] == ch.TEAM_SHARE
    for e in (c for c in g.chonks.values() if c.team != a.team):
        assert e.gold == gold0[e.pid]  # the losing side earns nothing from it
    kill = [f for f in g.fx if f["k"] == "kill"][-1]
    assert kill["share"] == ch.TEAM_SHARE and kill["bounty"] == 30 and kill["cb"] == 1


@pytest.mark.parametrize("deficit,mult", [(0, 1.0), (1, 1.0), (2, 1.3), (5, 1.75), (7, 2.0), (12, 2.0)])
def test_catch_up_rule(deficit, mult):
    """Decision 6: the trailing team's share x (1 + 0.15 x deficit), only from 2 behind, at most x2."""
    assert ch.comeback(deficit) == pytest.approx(mult)
    g = game()
    a, b = left_right(g)
    g.score = [0, deficit]  # a (Left) trails
    g._damage(a, b, 0, how="bullseye")
    assert a.earned["team"] == ch.TEAM_SHARE
    assert a.earned["comeback"] == pytest.approx(ch.TEAM_SHARE * (mult - 1))
    assert g.score == [1, deficit]


def test_passive_gold_per_second():
    g = game()
    a, _ = left_right(g)
    for _ in range(30):
        g.step(DT)
    assert a.earned["passive"] == pytest.approx(ch.PASSIVE_GOLD, rel=1e-6)
    assert a.gold == pytest.approx(ch.START_GOLD + ch.PASSIVE_GOLD)


def test_death_tip_names_top_stats_and_a_counter():
    g = game()
    a, b = left_right(g)
    a.up.update(damage=5, hook_speed=3, armor=1)
    assert g.death_tip(a, b, "bullseye") == "A: Damage 5, Hook speed 3. Armor narrows bullseyes"
    assert g.death_tip(a, b, "far").endswith("Run speed dodges, hook speed catches")
    b.life_hits, b.last_hook = 2, "hook"
    assert g.death_tip(a, b, "chomp").endswith("Health soaks chip damage")
    a.up = {s: 0 for s in ch.SHOP_STATS}
    b.life_hits = 0
    assert g.death_tip(a, b, "hook") == "A: no upgrades"


# ------------------------------------------------------------------------------------------------ hooks vs walls (S4)
def throw(g, c, x, y, ax, ay):
    c.x, c.y = x, y
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    return next(h for h in g.hooks if h["o"] == c.pid)


def park(g, *cs):
    for i, c in enumerate(cs):  # out of the way (top corners of their own bank)
        c.x, c.y = (30, 40 + 50 * i) if c.team == 0 else (ch.W - 30, 40 + 50 * i)


def test_hook_bounces_off_the_fountain():
    """Inventory step 4: the rocks are gone; the fountain mid-river is the wall a hook meets head-on."""
    g = game()
    a, b = left_right(g)
    park(g, b)
    fx, fy, fr = ch.FOUNTAIN
    h = throw(g, a, ch.RIVER_L - a.r, fy, ch.W, fy)  # straight at its centre
    assert h["vx"] > 0
    for _ in range(30):
        g.step(DT)
        if h["bounced"]:
            break
    assert h["bounced"] and h["vx"] < 0 and not h["back"]  # bounced back the way it came, still flying out
    assert h["x"] <= fx - fr - h["r"]  # never inside the stone
    assert any(f["k"] == "spark" for f in g.fx)


def test_hooks_keep_bouncing_off_every_wall_until_their_range_runs_out():
    """Owner 2026-12-13: hooks always bounce, off every wall; without Bouncy the bounces add no length."""
    g = game()
    a, b = left_right(g)
    park(g, b)
    h = throw(g, a, 150, 600, 150, ch.H + 100)  # down to the bottom edge, bounces up, then the top edge...
    h["range"] = 10_000
    rng = h["range"]
    for _ in range(700):  # 10000 u at the L0 speed 600: ~17 s
        g.step(DT)
        if h["back"]:
            break
    assert h["nb"] >= 2 and h["back"] and h["range"] == rng  # ...many bounces, then home at the range: no growth
    assert h["out"] >= rng


@pytest.mark.parametrize("aim,axis", [((250, -300), "vy"), ((-300, 300), "vx")])
def test_hook_bounces_off_the_edges(aim, axis):
    """Owner: all four map edges are walls (top here, and the left edge behind the thrower)."""
    g = game()
    a, b = left_right(g)
    park(g, b)
    h = throw(g, a, 100, 150, *aim)  # x 100: the column in front of the stall, clear of the rocks and above it
    sign = 1 if h[axis] > 0 else -1
    for _ in range(30):
        g.step(DT)
        if h["bounced"]:
            break
    assert h["bounced"] and (h[axis] > 0) == (sign < 0) and not h["back"]
    assert 0 <= h["x"] <= ch.W and 0 <= h["y"] <= ch.H


def test_there_is_no_bounce_setting():
    """Owner 2026-12-13: "there is no config to make hooks bounce off of walls. they always do. period." """
    from arcade.catalog import GAMES
    assert "bounce" not in {f["key"] for f in GAMES["chonk-sticks"].schema}
    g = game(bounce=False)  # an old room's stray setting is ignored
    a, b = left_right(g)
    park(g, b)
    h = throw(g, a, 150, 300, 150, -300)
    for _ in range(30):
        g.step(DT)
        if h["bounced"]:
            break
    assert h["bounced"] and not h["back"]


def test_the_fountain_shields_a_chonk_behind_it():
    """The hook stops at the stone, so a chonk just behind the fountain isn't hit through it in the same step."""
    g = game()
    a, b = left_right(g)
    fx, fy, fr = ch.FOUNTAIN
    b.x, b.y = fx + fr + b.r + 1, fy  # (a chonk in the river right behind it)
    a.up["hook_speed"] = 20  # long steps
    throw(g, a, ch.RIVER_L - a.r, fy, ch.W, fy)
    for _ in range(40):
        g.step(DT)
    assert b.hp == b.max_hp and b.dragged_by is None


def test_returning_hook_passes_through_chonks():
    """Owner: "they should hit a person as they are moving *out* and ignore people as they are going *in*"."""
    g = game()
    a, b = left_right(g)
    a.x, a.y = 40, 600
    b.x, b.y = 120, 600  # an enemy stuck on a's bank, right in the returning hook's way
    g.hooks.append({"id": 99, "o": a.pid, "x": 170.0, "y": 600.0, "vx": 1.0, "vy": 0.0, "out": 300.0, "range": 320,
                    "sp": ch.HOOK_SPEED, "r": ch.HOOK_R, "back": True, "cargo": None, "bounced": False, "dbl": False})
    for _ in range(15):
        g.step(DT)
    assert not g.hooks  # home
    assert b.hp == b.max_hp and b.dragged_by is None and b.x == 120


def test_flying_out_still_hits_and_drags():
    g = game()
    a, b = left_right(g)
    b.x, b.y = ch.RIVER_R + 60, 620
    throw(g, a, ch.RIVER_L - 30, 600, b.x, 600)
    for _ in range(90):  # out and dragged back at the L0 speed 600
        g.step(DT)
    assert b.hp < b.max_hp and b.x < ch.RIVER_L


def test_shop_is_solid_to_walk_into():
    g = game()
    a, _ = left_right(g)
    at_shop(a)
    g.command(a.pid, {"mx": -1, "my": 0})
    for _ in range(60):
        g.step(DT)
    sx, sy, sw, sh = ch.SHOPS[0]
    assert a.x >= sx + sw + a.r - 0.5 and g.near_shop(a)


# ------------------------------------------------------------------------------------------------ bots
def test_bots_walk_to_the_shop_and_buy_the_even_spread(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", False)  # the stat spread alone (items would take the gold first)
    g = ch.Game({"kill_limit": 99}, random.Random(4))
    for _ in range(4):
        g.add_bot()
    g.begin()
    for _ in range(30 * 20):
        g.step(DT)
    for pid in g.bots:
        c = g.chonks[pid]
        assert c.bought >= 3, (pid, c.bought, c.x, c.y)  # 300 start gold = 3 levels, bought at the shop
        lv = sorted(c.up.values())
        assert lv[-1] - lv[0] <= 1  # even spread: lowest stat first
        assert c.spent == c.bought * ch.SHOP_PRICE


def test_dead_bots_buy_the_even_spread_once_per_tick(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", False)  # the stat spread alone (items would take the gold first)
    g = ch.Game({"kill_limit": 99}, random.Random(4))
    pid = g.add_bot()
    g.begin()
    c = g.chonks[pid]
    c.x, c.y = ch.RIVER_L - c.r if c.team == 0 else ch.RIVER_R + c.r, 100  # died far from the stall
    c.alive, c.respawn, c.gold = False, 2.0, 5 * ch.SHOP_PRICE + 50
    calls = []
    real = g._bot_buy
    g._bot_buy = lambda b: (calls.append(b.pid), real(b))
    g.step(DT)
    assert calls == [pid]  # one buy loop this tick
    assert c.bought == 5 and max(c.up.values()) - min(c.up.values()) <= 1 and c.gold < ch.SHOP_PRICE


def test_bots_never_buy_out_of_range():
    g = ch.Game({}, random.Random(4))
    pid = g.add_bot()
    c = g.chonks[pid]
    c.x, c.y = ch.RIVER_L - c.r if c.team == 0 else ch.RIVER_R + c.r, 100
    c.ai["t"] = 99
    c.ai["goal"] = (c.x, c.y)
    g._bot_shop(c)
    assert c.bought == 0 and c.ai["path"]  # on its way, nothing bought yet


# ------------------------------------------------------------------------------------------------ view, log, budget
def test_view_static_and_summary():
    g = game()
    a, b = left_right(g)
    at_shop(a)
    v = g.view(a.pid)
    assert v["me"]["gold"] == ch.START_GOLD and v["me"]["shop"] is True and v["me"]["up"] == a.up
    # board rows are [id, kills, deaths, level, bought] (tech C3)
    assert all(len(r) == 5 and r[4] == g.chonks[r[0]].bought for r in v["board"]) and all("mhp" in c for c in v["chonks"])
    st = g.static()
    assert [list(r) for r in ch.SHOPS] == st["shops"] and st["price"] == ch.SHOP_PRICE and st["max"] == 20
    for s in ch.SHOP_STATS:
        assert len(st["stats"][s]["levels"]) == 21 and st["stats"][s]["levels"][0] != st["stats"][s]["levels"][1]
    assert g.view(None).get("me") is None
    json.dumps(g.view(a.pid)); json.dumps(st)
    g.score = [g.limit - 1, 0]
    g._damage(a, b, 0, how="bullseye")
    g.step(DT)
    sm = g.summary()
    assert sm["teams"][0]["won"] and sm["teams"][0]["name"] == "Left bank"
    keys = {k for k, _ in sm["cols"]}
    assert {"g_team", "g_comeback", "g_bounty", "g_passive", "spent"} | {f"u_{s}" for s in ch.SHOP_STATS} <= keys


def test_match_log_has_what_step_5b_needs():
    g = ch.Game({"kill_limit": 1}, random.Random(3))
    g.add_player("h", "Hana")
    g.add_bot(); g.add_bot()
    g.begin()
    for _ in range(30):
        g.step(DT)
    a = g.chonks["h"]
    v = next(c for c in g.chonks.values() if c.team != a.team)
    v.alive, v.shield = True, 0
    g._damage(a, v, 0, how="bullseye")
    g.step(DT)
    rec = g.match_log()
    assert rec["score"] == g.score and rec["duration"] > 0 and rec["result"]
    assert sum(t["humans"] for t in rec["teams"]) == 1 and sum(t["bots"] for t in rec["teams"]) == 2
    for p in rec["players"]:
        assert set(p["gold"]) == set(ch.GOLD_SOURCES) and set(p["levels"]) == set(ch.SHOP_STATS)
        assert {"spent", "unspent", "team", "bot", "kills", "deaths"} <= set(p)
    assert "Hana" not in json.dumps(rec)  # no names in the logs


@pytest.mark.asyncio
async def test_room_logs_one_matchlog_line_when_chonk_ends(caplog):
    from .conftest import BOT, lineup, make_room

    class Sock:
        async def send_json(self, m): pass

    r = make_room("chonk-sticks", {"kill_limit": 1}, lineup(["a"], [BOT]))  # a launcher-lobby lineup: 1 v 1 bot
    s = Sock()
    await r.connect(s, SimpleNamespace(identity_id="a", name="A", role="player", kind="alias", session_id="s1"))
    a = r.game.chonks["p1"]  # "a" by its per-room ordinal
    v = next(c for c in r.game.chonks.values() if c.team != a.team)
    v.shield = 0
    with caplog.at_level(logging.INFO, logger="arcade.matchlog"):
        r.game._damage(a, v, 0, how="bullseye")
        r.tick(DT)
        r.tick(DT)
    lines = [x.getMessage() for x in caplog.records if x.getMessage().startswith("MATCHLOG ")]
    assert len(lines) == 1
    assert json.loads(lines[0][len("MATCHLOG "):])["game"] == "chonk-sticks"
    await asyncio.sleep(0.05)


def test_tick_budget_10_chonks_with_hooks():
    """Tech S1: Chonk with 10 chonks + hooks <= 2 ms a tick on the Mac (asserted with 2x slack)."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for _ in range(90):  # warm up: everyone spawned, hooks in the air
        g.step(DT)
    worst_avg = 0.0
    for _ in range(3):
        t0 = time.perf_counter()
        for _ in range(60):
            for c in g.chonks.values():  # keep hooks flying
                c.cd = 0
                c.want_hook = True
            g.step(DT)
        worst_avg = max(worst_avg, (time.perf_counter() - t0) / 60)
    assert g.hooks
    assert worst_avg <= 0.004, f"{worst_avg * 1000:.2f} ms per tick"

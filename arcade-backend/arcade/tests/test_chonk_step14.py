"""Chonk Sticks feedback 2026-12-17 step 14 (docs/feedback-2026-12-17.md; balance brief in docs/arcade/chonk-sticks.md
"Balance brief: tps feedback 2026-12-17"; CTO K5/K6): Bouncy's capped reach and per-bounce falloff, the Bloodletter's
bleed, the bullseye table. Live checks on the engine (the math and prices are in test_chonk_items.py)."""
import math
import random
import time

import pytest

from arcade.games import chonk as ch
from arcade.tests import test_chonk_economy as ec
from arcade.tests.test_chonk_inventory import DT, P, game, give, park, throw

BZ = P["bouncy"]
BL = P["bloodletter"]


# ---- Bouncy (D7, K5) ----
def test_bouncy_reach_steps_and_cap_at_every_level():
    for lv in range(ch.SHOP_MAX_LEVEL + 1):
        r = ch.hook_range_at(lv)
        assert [ch.bouncy_range(BZ, r, nb) for nb in range(7)] == pytest.approx([r, 1.3 * r, 1.5 * r] + [1.6 * r] * 4)
    assert ch.bouncy_cap(BZ, ch.hook_range_at(0)) == pytest.approx(1568, abs=1)  # the 2800 floor is gone
    assert ch.bouncy_cap(BZ, ch.hook_range_at(20)) >= 10090  # L20 Bouncy out-reaches the plain L20 hook


def test_k5_1000_random_bouncy_throws_never_pass_the_cap_or_6_bounces():
    rnd = random.Random(14)
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "bouncy")
    b.alive, b.respawn = False, 1e9  # nobody to catch: every throw flies its whole path
    worst, most, t0 = 0.0, 0, time.process_time()
    for _ in range(1000):
        a.up["hook_length"] = a.up["hook_speed"] = rnd.randint(0, 20)
        a.x, a.y = rnd.uniform(30, ch.RIVER_L - 30), rnd.uniform(30, ch.H - 30)
        ang = rnd.uniform(0, 2 * math.pi)
        h = throw(g, a, a.x + 100 * math.cos(ang), a.y + 100 * math.sin(ang))
        cap, step = ch.bouncy_cap(BZ, a.hook_range), a.hook_speed * DT
        out = 0.0
        while h in g.hooks and not h["back"]:
            out = h["out"]
            g.step(DT)
        out = max(out, h["out"])
        worst, most = max(worst, out / cap), max(most, h["nb"])
        assert out <= cap + step and h["nb"] <= BZ["max_bounces"], (out, cap, h["nb"])
        while h in g.hooks:  # home before the next throw
            g.step(DT)
    print(f"K5: 1000 random Bouncy throws (L0-L20): path <= {worst:.3f} x cap (+ one tick's step), "
          f"<= {most} bounces, {time.process_time() - t0:.1f} s")


def a_hook_after(g, a, nb):
    """a's Bouncy hook in flight, as if it had bounced nb times."""
    park(g.chonks["b"])
    h = throw(g, a, a.x + 100, a.y)
    h["nb"] = nb
    return h


@pytest.mark.parametrize("nb", range(7))
def test_bouncy_hook_damage_and_bullseye_window_fall_per_bounce(nb):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "bouncy")
    h = a_hook_after(g, a, nb)
    soft = 0.75 ** nb
    assert ch.bouncy_falloff(BZ, nb) == pytest.approx(soft)
    b.hp = ch.HP
    g._plain_hit(h, a, b, close=99.0)  # a plain hit: 35 x 0.75^b (damages before armor, none here)
    assert ch.HP - b.hp == pytest.approx(ch.HOOK_DMG * soft)
    print(f"after {nb} bounces: {ch.HP - b.hp:.1f} damage")  # 35, 26, 20, 15, 11, 8, 6
    w = g.bullseye_window(a, b) * soft
    b.hp = ch.HP
    g._plain_hit(h, a, b, close=w * 1.02)  # just outside the shrunk window: a hit, not a bullseye
    assert b.alive and b.hp < ch.HP
    b.hp = ch.HP
    g._plain_hit(h, a, b, close=w * 0.98)
    assert not b.alive  # inside it: a bullseye


def test_plain_hooks_keep_full_damage_after_bounces():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    h = a_hook_after(g, a, 3)
    g._plain_hit(h, a, b, close=99.0)
    assert ch.HP - b.hp == pytest.approx(ch.HOOK_DMG)


# ---- Bloodletter (D5, K6) ----
def drag(g, a, v, until_home=True, each=None):
    """a hooks v (straight across), then the drag runs (each(h) every tick while v is the cargo)."""
    h = throw(g, a, v.x, v.y + 15)  # (15 off its centre: a plain hit, not a bullseye)
    for _ in range(300):
        if h["cargo"] == v.pid or h not in g.hooks:
            break
        g.step(DT)
    assert h["cargo"] == v.pid
    while until_home and h in g.hooks and h["cargo"] == v.pid:
        if each:
            each(h)
        g.step(DT)
    return h


def setup(armor=0, cap=None, monkeypatch=None):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "bloodletter")
    if cap is not None:
        monkeypatch.setitem(a.mods["bloodletter"], "cap", cap)
    a.x, a.y = ch.RIVER_L - 250, ch.H / 4  # (clear of the fountain mid-river)
    b.x, b.y = ch.RIVER_R + 100, ch.H / 4
    b.up["armor"] = armor
    return g, a, b


@pytest.mark.parametrize("armor", (0, 20))
def test_bleed_is_3_per_100_u_dragged_flat_whatever_the_armor(armor, monkeypatch):
    g, a, b = setup(armor, cap=1e9, monkeypatch=monkeypatch)
    seen = {"path": 0.0, "last": None, "checks": 0}

    def each(h):
        if seen["last"] is not None:
            seen["path"] += math.dist(seen["last"], (b.x, b.y))
            assert h.get("bled", 0.0) == pytest.approx(BL["per_100"] * seen["path"] / 100, abs=1e-6)
            seen["checks"] += 1
        seen["last"] = (b.x, b.y)
    drag(g, a, b, each=each)
    assert seen["checks"] > 10 and seen["path"] > 400


def test_bleed_caps_per_drag_and_can_kill_for_the_dragger(monkeypatch):
    assert BL["cap"] == 30.0  # step 17: 30 a drag (reached at 2000 u); an ~800 u drag here bleeds ~12
    g, a, b = setup(cap=8.0, monkeypatch=monkeypatch)  # a cap below this drag's bleed, so the cap bites
    h = drag(g, a, b, until_home=False)
    hp_hit = b.hp
    while h in g.hooks and h["cargo"] == b.pid:
        g.step(DT)
    assert h["bled"] == pytest.approx(8.0)
    chomp = g.hit_damage(ch.CHOMP_DMG, a, b)
    assert b.hp == pytest.approx(hp_hit - 8.0 - chomp)
    g, a, b = setup()
    h = drag(g, a, b, until_home=False)
    b.hp = 5.0
    kills, events = a.kills, []
    while b.alive and h in g.hooks:
        g.step(DT)
        events += [e for e in g.fx if e.get("k") == "kill"]
        g.fx.clear()
    assert not b.alive and a.kills == kills + 1
    k = events[-1]
    assert k["how"] == "bleed" and k["kid"] == a.pid and k["tip"].startswith("Bled out by A")
    assert "Health outlasts the Bloodletter" in k["tip"]


def test_no_bleed_on_a_teammates_rescue_or_a_shielded_chonk():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    give(g, a, "bloodletter")
    park(b)
    a.x, a.y, c.x, c.y = 200, ch.H / 2, 500, ch.H / 2
    h = drag(g, a, c)
    assert c.hp == ch.HP and not h.get("bled")
    g, a, b = setup()
    h = drag(g, a, b, until_home=False)
    b.shield, hp = 5.0, b.hp
    g.step(DT)
    assert b.hp == hp


# ---- bullseye (D4): BULLSEYE stays 7; the table ----
def test_bullseye_table():
    assert ch.BULLSEYE == 7
    rows = [("chonk 0 vs chonk 0, no upgrades", ec.BASE, ec.BASE, 0, 0, 0.175),
            ("chonk 0, hitbox 10, vs chonk 0", ec.build(hitbox=10), ec.BASE, 0, 0, 0.133),
            ("chonk 3 vs chonk 3", ec.BASE, ec.BASE, 3, 3, 0.265),
            ("chonk 0 vs armor 20", ec.BASE, ec.build(armor=20), 0, 0, 0.088)]
    for name, att, tgt, ac, tc, want in rows:
        p = ec.p_bullseye(att, tgt, ac, tc)
        print(f"D4 P(bullseye | hit) {name}: {100 * p:.1f}%")
        assert p == pytest.approx(want, abs=0.001), name
    assert 0.15 <= ec.p_bullseye(ec.BASE, ec.BASE) <= 0.20  # the band at chonk 0 vs chonk 0


def test_bots_may_carry_the_bloodletter():
    assert "bloodletter" in ch.PERMANENTS  # the bot policy's permanent is join order mod the permanents


def test_shop_sells_the_bloodletter_as_a_permanent_and_selling_drops_its_effect():
    g = game()
    a = g.chonks["a"]
    gold = a.gold
    give(g, a, "bloodletter")
    assert a.mods.get("bloodletter") == BL and a.gold == pytest.approx(gold)  # (give tops up the price)
    cat = ch.ITEM_CATALOG["bloodletter"]
    assert cat["name"] == "Bloodletter" and cat["kind"] == "permanent" and cat["price"] == ch.ITEMS["bloodletter"]["price"]
    assert len(cat["text"].encode()) <= 200
    s = next(i for i, q in enumerate(a.inv) if q and q["item"] == "bloodletter")
    from arcade.tests.test_chonk_inventory import at_shop
    at_shop(a)
    assert g.sell_item(a.pid, s) and "bloodletter" not in a.mods


def test_k8_5v5_server_tick_with_bouncy_and_bloodletter():
    """CTO K8: a 5v5 where every chonk carries Bouncy and the Bloodletter, hooks always flying: mean tick <= 3 ms."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for c in g.chonks.values():
        give(g, c, "bouncy", "bloodletter")
    for _ in range(90):
        g.step(DT)
    t0 = time.perf_counter()
    for _ in range(300):
        for c in g.chonks.values():
            c.cd, c.want_hook = 0, True
        g.step(DT)
    mean = (time.perf_counter() - t0) / 300
    print(f"K8 5v5 server tick mean {mean * 1000:.2f} ms")
    if mean > 0.003:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: K8 tick mean s {mean} over its 0.003 budget (cto I2b)")
    assert mean <= 0.006

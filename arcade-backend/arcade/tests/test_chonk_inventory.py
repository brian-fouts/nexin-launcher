"""Chonk Sticks inventory step 2 (docs/arcade/chonk-sticks.md "Inventory: 6 slots ...", step 2; tech C31-C40): the
6-slot inventory, buy / use / sell checked by the server, the eight items' effects, the one `sees` for players and
bots, state size and the tick budget. The rocks left in inventory step 4 (test_chonk_step4.py)."""
import json
import math
import random
import time

import pytest

from arcade.games import chonk as ch
from arcade.games.base import num

DT = 1 / 30
P = {k: v["params"] for k, v in ch.ITEMS.items()}


def game(n=2, **settings):
    """a, c, e ... on the left bank, b, d ... on the right (add_player fills the smaller bank)."""
    g = ch.Game({"kill_limit": 99, **settings}, random.Random(3))
    for i in range(n):
        g.add_player("abcdefghij"[i], "ABCDEFGHIJ"[i])
    g.begin()
    g.snack, g.snack_timer = None, 1e9
    for c in g.chonks.values():
        c.shield = 0
    return g


def at_shop(c):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    c.x = sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2
    c.y = sy + sh / 2


def give(g, c, *items):
    """Buy each item at the stall (gold topped up) and put the chonk back where it stood."""
    x, y = c.x, c.y
    for item in items:
        at_shop(c)
        c.gold += ch.ITEMS[item]["price"]
        assert g.buy_item(c.pid, item), item
    c.x, c.y = x, y


def slot(c, item):
    return next(i for i, s in enumerate(c.inv) if s and s["item"] == item)


def use(g, c, item, tx, ty, **kw):
    g.ticks += 1  # one use a tick: each call here is a new tick
    return g.use_item(c.pid, slot(c, item), {"tx": tx, "ty": ty, **kw})


def steps(g, secs):
    for _ in range(round(secs / DT)):
        g.step(DT)


def park(*cs):
    for i, c in enumerate(cs):  # out of the way (top corners of their own bank)
        c.x, c.y = (30, 40 + 50 * i) if c.team == 0 else (ch.W - 30, 40 + 50 * i)
        c.mx = c.my = 0.0


def fx(g, k, **match):
    return [e for e in g.effects if e["k"] == k and all(e[m] == v for m, v in match.items())]


def throw(g, c, ax, ay):
    c.cd = 0
    g.command(c.pid, {"ax": ax, "ay": ay, "act": "hook"})
    g.step(DT)
    return next(h for h in g.hooks if h["o"] == c.pid)


# ================================================================== the engine (C31-C34)
def test_every_item_has_an_effect_and_text():
    """C31: one ITEMS row + one EFFECTS entry per item; the engine names no item."""
    assert set(ch.EFFECTS) == {v["effect"] for v in ch.ITEMS.values()}
    for k, v in ch.ITEMS.items():
        e = ch.EFFECTS[v["effect"]]
        assert e.get("use") or e.get("mods"), k
        assert v["price"] > 0 and v["cap"] >= 1 and 0 < len(v["text"].encode()) <= 200
        if v["kind"] == "consumable":
            assert e.get("use"), k
    assert len(json.dumps(ch.ITEM_CATALOG)) < 2100 and len(ch.ITEMS_VERSION) == 8


def test_buy_fills_slots_stacks_and_refuses_when_full():
    g = game()
    a, _ = g.chonks["a"], g.chonks["b"]
    at_shop(a)
    a.gold = 10_000
    for _ in range(3):
        assert g.buy_item("a", "flare")
    assert not g.buy_item("a", "flare")  # stack cap 3
    assert a.inv[0] == {"item": "flare", "n": 3, "cd": 0.0} and a.inv[1] is None
    assert g.buy_item("a", "bouncy") and not g.buy_item("a", "bouncy")  # a permanent never twice
    assert g.buy_item("a", "wall") and not g.buy_item("a", "wall")  # Wall cap 1
    for item in ("totem", "backhook", "grapple"):
        assert g.buy_item("a", item)
    gold = a.gold
    assert None not in a.inv and not g.buy_item("a", "mines") and a.gold == gold  # "Inventory full"
    assert a.item_spent == 3 * 50 + 900 + 85 + 30 + 1200 + 1500 and a.items_bought["flare"] == 3


def test_buy_needs_the_stall_gold_and_a_running_match():
    g = game()
    a = g.chonks["a"]
    a.x, a.y = ch.RIVER_L - 40, 300
    assert not g.buy_item("a", "flare")  # away from the stall
    at_shop(a)
    a.gold = ch.ITEMS["flare"]["price"] - 1
    assert not g.buy_item("a", "flare")
    for bad in (None, 3, "Flare", "rocks", ["flare"], True):
        a.gold = 1000
        assert not g.buy_item("a", bad)
    a.alive = False  # dead anywhere = can shop
    a.x = ch.RIVER_L - 40
    assert g.buy_item("a", "flare")
    g.result = "over"
    assert not g.buy_item("a", "flare")


def test_buy_command_routes_items_and_stats(monkeypatch):
    monkeypatch.setattr(ch, "ITEMS_LIVE", True)
    g = game()
    a = g.chonks["a"]
    at_shop(a)
    g.command("a", {"act": "buy", "item": "flare"})
    g.command("a", {"act": "buy", "slot": "armor"})
    assert a.inv[0]["item"] == "flare" and a.up["armor"] == 1


def test_sell_refund_rule_and_where():
    """C34: floor(0.5 x price x charges_left / charges); permanents half price; only where you can shop."""
    g = game()
    a = g.chonks["a"]
    give(g, a, "flare", "flare", "grapple", "mines")
    a.x, a.y = ch.RIVER_L - 40, 300
    assert not g.sell_item("a", 0)  # away from the stall
    at_shop(a)
    gold = a.gold
    assert g.sell_item("a", slot(a, "flare")) and a.gold == gold + math.floor(0.5 * ch.ITEMS["flare"]["price"] * 2)
    gold = a.gold
    a.inv[slot(a, "mines")]["n"] = 0  # all three out: still half price
    assert g.sell_item("a", slot(a, "mines")) and a.gold == gold + ch.ITEMS["mines"]["price"] // 2 == gold + 350
    for bad in (True, False, "0", 1.0, -1, 6, None, 0):  # 0 is now empty
        assert not g.sell_item("a", bad)
    g.result = "over"
    assert not g.sell_item("a", slot(a, "grapple"))


def test_items_are_kept_on_death_and_the_dead_cant_use_them():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare", "bouncy")
    g._damage(b, a, 999)
    assert not a.alive and a.inv[0]["item"] == "flare" and a.mods.get("bouncy")
    assert not use(g, a, "flare", 1200, 300)
    steps(g, ch.RESPAWN + 0.1)
    assert a.alive and a.inv[0]["n"] == 1 and a.mods.get("bouncy")


def test_use_validation_c33():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare", "flare", "flare")
    a.x, a.y = 500, 306
    s = slot(a, "flare")
    for bad in (True, False, "0", 0.0, -1, 6, None, [0]):
        g.ticks += 1
        assert not g.use_item("a", bad, {"tx": 1200, "ty": 300})
    g.ticks += 1
    assert not g.use_item("a", (s + 1) % 6, {"tx": 1200, "ty": 300})  # an empty slot
    g.ticks += 1
    assert g.use_item("a", s, {"tx": 1200, "ty": 300})
    a.inv[s]["cd"] = 0.0
    assert not g.use_item("a", s, {"tx": 1200, "ty": 300})  # one use a tick
    g.ticks += 1
    a.inv[s]["cd"] = 0.5
    assert not g.use_item("a", s, {"tx": 1200, "ty": 300})  # cooldown
    a.inv[s]["cd"] = 0.0
    a.dragged_by = "b"
    assert not use(g, a, "flare", 1200, 300)  # while dragged
    a.dragged_by = None
    # NaN / inf fall back to the aim, and the target is clamped to the range
    a.ax, a.ay = 1200, 300
    assert use(g, a, "flare", float("nan"), float("inf"))
    f = g.effects[-1]
    assert (f["x"], f["y"]) == (1200, 300)
    g.result = "over"
    a.inv[s] = {"item": "flare", "n": 1, "cd": 0.0}
    assert not use(g, a, "flare", 1200, 300)
    assert b.inv == [None] * 6


def test_num_rejects_non_finite():
    assert num(float("nan"), 7) == 7 and num(float("inf"), 7) == 7 and num("-inf", 7) == 7 and num("1e999", 7) == 7


def test_use_ends_the_shield_buy_and_sell_dont(monkeypatch):
    monkeypatch.setattr(ch, "ITEMS_LIVE", True)
    g = game()
    a = g.chonks["a"]
    a.shield = ch.SHIELD
    give(g, a, "flare", "totem")
    at_shop(a)
    assert g.sell_item("a", slot(a, "totem")) and a.shield == ch.SHIELD
    a.x, a.y = 500, 306
    g.command("a", {"act": "use", "slot": slot(a, "flare"), "tx": 1200, "ty": 300})
    assert a.shield == 0 and fx(g, "flare")


def test_target_is_clamped_to_the_range():
    g = game()
    a = g.chonks["a"]
    give(g, a, "flare")
    a.x, a.y = 400, 306
    assert use(g, a, "flare", 3000, 306)
    f = fx(g, "flare")[0]
    assert f["x"] == pytest.approx(400 + P["flare"]["range"]) and f["y"] == 306


# ================================================================== Flare + the one `sees` (C37-C40)
def blind(monkeypatch):
    """The owner's fog (inventory step 4): the enemy bank is fogged unless a teammate, a hook tip or a Flare lifts it,
    so a fresh game is already blind there (kept for the callers)."""


def test_flare_lifts_the_fog_after_it_lands_for_10s(monkeypatch):
    blind(monkeypatch)
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    a.x, a.y, c.x, c.y = 500, 306, 300, 200
    b.x, b.y = 1300, 150
    give(g, a, "flare")
    assert not g.sees(a, b.x, b.y, b.r)
    assert use(g, a, "flare", 1300, 200)
    assert not g.sees(a, b.x, b.y, b.r)  # still in the air
    steps(g, P["flare"]["flight"] + DT)
    assert g.sees(a, b.x, b.y, b.r) and g.sees(c, b.x, b.y, b.r)  # team_shared
    assert "b" in {r["id"] for r in g.view("c")["chonks"]}
    assert not g.sees(a, 1300, 500, 10)  # outside the circle
    g._damage(b, c, 999)
    assert g.sees(c, b.x, b.y, b.r)  # works_while_dead
    steps(g, P["flare"]["secs"] - 0.2)
    assert g.sees(a, b.x, b.y, b.r)
    steps(g, 0.3)
    assert not fx(g, "flare") and not g.sees(a, b.x, b.y, b.r)


def test_flare_only_on_the_river_or_enemy_bank_and_two_per_team():
    g = game()
    a = g.chonks["a"]
    give(g, a, "flare", "flare", "flare")
    a.x, a.y = 500, 306
    assert not use(g, a, "flare", 300, 306)  # own bank
    assert use(g, a, "flare", 700, 306)
    a.inv[slot(a, "flare")]["cd"] = 0
    assert use(g, a, "flare", 1200, 100)
    a.inv[slot(a, "flare")]["cd"] = 0
    assert use(g, a, "flare", 1200, 500)
    assert [(f["x"], f["y"]) for f in fx(g, "flare")] == [(1200, 100), (1200, 500)]  # oldest replaced
    assert a.inv[0] is None  # used up


def test_enemy_sees_the_flare_and_the_lit_area(monkeypatch):
    blind(monkeypatch)
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare")
    a.x, a.y = 500, 306
    use(g, a, "flare", 700, 306)  # the river, b's half? no: left of MID, a's half
    steps(g, 0.5)
    assert [e[0] for e in g.view("b")["fx_on"]] == ["flare"]  # enemy_sees: the flame shows to both teams
    assert g.sees(b, 700, 306) and g.sees(b, a.x + 150, a.y)  # ... and lifts the fog in it for them too
    assert not g.sees(b, 300, 306)


def test_flare_in_flight_carries_the_throwers_hand_only_to_who_may_see_it(monkeypatch):
    """Art step 5: the flare stick arcs from the thrower's hand (ox, oy while it flies); an enemy who can't see the
    thrower gets no origin (no free reveal); once down the row is back to six numbers."""
    blind(monkeypatch)
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare")
    a.x, a.y = 500, 306
    use(g, a, "flare", 700, 306)
    steps(g, 0.1)
    own = g.view("a")["fx_on"][0]
    assert own[4] == 0 and own[6:] == [500, 306]
    enemy = g.view("b")["fx_on"][0]
    assert len(enemy) == (8 if g.sees(b, 500, 306) else 6)
    steps(g, 0.5)
    assert len(g.view("a")["fx_on"][0]) == 6 and g.view("a")["fx_on"][0][4] > 0


def flare_rows_in_flight(g, viewer, before=None):
    """The viewer's Flare rows every tick until the Flare lands (calling `before(g)` once, 0.1 s in)."""
    rows, t0 = [], g.t
    while any(e["k"] == "flare" and e["land"] > 0 for e in g.effects):
        if before and g.t - t0 >= 0.1:
            before(g)
            before = None
        rows += [r for r in g.view(viewer)["fx_on"] if r[0] == "flare"]
        g.step(DT)
    return rows


def test_flare_hand_hidden_at_the_throw_stays_hidden_when_the_spot_is_lit_mid_flight(monkeypatch):
    """CTO C40: the thrower was in the fog when it threw; 0.1 s later a reveal circle lands on the throw point (its
    Q4 reveal). The enemy still never gets the hand: no 8-number row at any tick of the flight."""
    blind(monkeypatch)
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare")
    a.x, a.y = 300, 306
    b.x, b.y = 1400, 306
    g.step(DT)
    assert not g.sees(b, a.x, a.y, a.r)  # hidden at the throw
    use(g, a, "flare", 700, 306)
    hand = (a.x, a.y)

    def reveal(g):
        a.shown_until = g.t + 5.0  # a reveal on the throw point mid-flight
        g._fog_v += 1
    rows = flare_rows_in_flight(g, "b", reveal)
    assert g.sees(b, *hand)  # the spot is lit now ...
    assert rows and all(len(r) == 6 for r in rows)  # ... but no enemy row ever carried the hand


def test_flare_hand_seen_at_the_throw_goes_to_the_enemy():
    """C40: a thrower the enemy saw at the throw (here: on the river, always seen) sends its hand to the enemy."""
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare")
    a.x, a.y = 600, 306  # in the river
    b.x, b.y = 1400, 306
    g.step(DT)
    assert g.sees(b, a.x, a.y, a.r)
    use(g, a, "flare", 1000, 150)
    rows = flare_rows_in_flight(g, "b")
    assert rows and all(len(r) == 8 for r in rows) and rows[0][6:] == [600, 306]


def test_sees_parity_view_and_bots(monkeypatch):
    """C37: for random positions and Flares, the chonks a player's view shows are exactly the ones `sees` gives a bot
    in the same seat (one function for both)."""
    rng = random.Random(7)
    g = game(6)
    for c in g.chonks.values():
        give(g, c, "flare")
    for trial in range(60):
        g.effects, g._lit = [], []
        for c in g.chonks.values():
            c.x, c.y = rng.uniform(30, ch.W - 30), rng.uniform(30, ch.H - 30)
            c.x = g._on_bank(c.team if rng.random() < 0.8 else 1 - c.team, c.x, c.r)
            c.alive = rng.random() < 0.9
        for c in rng.sample(list(g.chonks.values()), 3):
            g.effects.append({"k": "flare", "tm": c.team, "o": c.pid, "x": rng.uniform(540, ch.W),
                              "y": rng.uniform(0, ch.H), "r": 200, "land": 0, "t": 5})
        g._lit = list(g.effects)
        for me in g.chonks.values():
            view = {r["id"] for r in g.view(me.pid)["chonks"]}
            bot = {e.pid for e in g.chonks.values() if e.alive and (e.team == me.team or g.sees(me, e.x, e.y, e.r))}
            assert view == bot, trial


# ================================================================== Wall
def wall_at(g, c, x=440, y=306):
    give(g, c, "wall")
    assert use(g, c, "wall", x, y)
    return fx(g, "wall", o=c.pid)[0]


def test_wall_stops_enemy_hooks_and_goes_after_exactly_10_enemy_hits():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 150  # (y 150: the hooks' line clears the fountain mid-river)
    w = wall_at(g, a, 440, 150)
    assert w["rect"] == (428, 90, 24, 120)
    b.x, b.y = 1200, 150
    for k in range(10):
        h = throw(g, b, 0, 150)
        while not h["back"] or h in g.hooks and h["vx"] < 0:
            g.step(DT)
            if h["back"]:
                break
        assert a.hp == ch.HP, k  # never through the Wall
        assert (w["hits"] == 10 - k - 1) if k < 9 else w not in g.effects
        while h in g.hooks:
            g.step(DT)
    assert not g._wall_fx and not g._wrects
    b.x = 1050
    h = throw(g, b, 0, 150 + 20)  # the 11th flies through to a
    steps(g, 1.6)  # 750 u at the L0 speed 600
    assert a.hp < ch.HP


def test_own_hooks_bounce_off_the_wall_without_wearing_it():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 306
    park(b)
    w = wall_at(g, a)
    h = throw(g, a, 1000, 306)
    steps(g, 0.3)
    assert h["bounced"] and w["hits"] == P["wall"]["hits"]


def test_wall_goes_after_60s_and_recast_survives_death():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 306
    park(b)
    w = wall_at(g, a)
    assert a.inv[slot(a, "wall") if any(a.inv) else 0] is None
    steps(g, P["wall"]["secs"] - 0.1)
    assert w in g.effects
    steps(g, 0.2)
    assert w not in g.effects
    give(g, a, "wall")
    assert not use(g, a, "wall", 440, 306)  # recast 270 s from placement
    g._damage(b, a, 999)
    steps(g, P["wall"]["recast"] - P["wall"]["secs"] - 0.5)  # dead and alive again: it keeps running
    assert a.alive
    a.x, a.y = 300, 306
    assert not use(g, a, "wall", 440, 306)
    steps(g, 1.0)
    a.x, a.y = 300, 306
    assert use(g, a, "wall", 440, 306)


@pytest.mark.parametrize("where", ["enemy bank", "near the enemy river edge", "on a chonk", "on a spawn slot",
                                   "by the stall", "near the waterline", "near the top edge", "near another wall", "on a mine"])
def test_illegal_wall_placements_are_refused(where):
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    park(b, c)
    a.x, a.y = 500, 306
    give(g, a, "wall")
    x, y = {"enemy bank": (760, 306), "near the enemy river edge": (ch.RIVER_R - 25, 306),
            "on a chonk": (440, 306), "on a spawn slot": ch.spawn_slots(0, ch.BASE_R)[0],
            "by the stall": (52 + 12 + 40, 306), "near the waterline": (ch.RIVER_L - 12 - 40, 306), "near the top edge": (440, 60 + 30),
            "near another wall": (440 + 60, 306), "on a mine": (440, 306)}[where]
    if where in ("enemy bank", "near the enemy river edge"):
        a.x = 950  # a stranded in reach of the enemy bank (never allowed)
        x = ch.RIVER_R + 40 if where == "enemy bank" else x
    if where == "on a chonk":
        c.x, c.y = 440, 330
    if where in ("on a spawn slot", "by the stall"):
        a.x, a.y = 250, 306
    if where == "near another wall":
        g.effects.append({"k": "wall", "tm": 0, "o": "c", "x": 440, "y": 306, "rect": (428, 246, 24, 120), "hits": 10,
                          "t": 60})
        g._walls_changed()
    if where == "on a mine":
        g.effects.append({"k": "mine", "tm": 0, "o": "c", "x": 440, "y": 250, "r": 14, "arm": 0})
    assert not use(g, a, "wall", x, y)
    assert a.inv[slot(a, "wall")]["n"] == 1  # nothing spent


def test_wall_flush_with_an_edge_is_fine_and_it_blocks_walking():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 500, 120
    w = wall_at(g, a, 640, 20)  # in the river, clamped flush to the top edge
    assert w["rect"][1] == 0
    g._fx_remove(w)
    a.recast.clear()
    a.x, a.y = 300, 306
    wall_at(g, a)
    a.x, a.y = 420, 306
    for _ in range(60):
        g._walk(a, a.x + a.speed * DT, a.y)
    assert a.x == pytest.approx(428 - a.r)


def test_bots_path_round_a_wall_to_the_shop():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 300, 306
    give(g, a, "wall")
    assert use(g, a, "wall", 440, 306)
    a.x, a.y = 490, 306  # the Wall between a and its stall
    path = g._path_to_shop(a)
    pts = [(a.x, a.y)] + path
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        assert ch.seg_rect_dist(x1, y1, x2, y2, g._wrects[0]) >= a.r - 1e-6
    assert len(path) > 1


# ================================================================== Healing totem
def test_totem_heals_everyone_in_its_ring_up_to_max_for_20s():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    a.x, a.y = 300, 306
    give(g, a, "totem")
    assert use(g, a, "totem", 400, 306)
    t = fx(g, "totem")[0]
    a.x = 250  # outside
    b.x, b.y, c.x, c.y = 400, 306 + 100, 400, 306 + 115  # an enemy inside, an ally outside
    a.hp, b.hp, c.hp = 50, 50, 50
    steps(g, 2.0)
    rate = P["totem"]["hps"]
    assert a.hp == 50 and b.hp == pytest.approx(50 + 2 * rate, abs=0.05) and c.hp == 50
    a.x = 400
    a.hp = a.max_hp - 0.1
    steps(g, 1.0)
    assert a.hp == a.max_hp
    steps(g, P["totem"]["secs"] - 3.1)
    assert t in g.effects
    steps(g, 0.2)
    assert t not in g.effects


def test_one_enemy_hook_kills_a_totem_own_hooks_pass():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 150
    give(g, a, "totem")
    assert use(g, a, "totem", 480, 150)
    t = fx(g, "totem")[0]
    park(b)
    h = throw(g, a, 1000, 150)  # own hook: through it
    steps(g, 0.3)
    assert t in g.effects and not h["back"]
    while h in g.hooks:
        g.step(DT)
    b.x, b.y = 1200, 150
    h = throw(g, b, 0, 150)
    steps(g, 1.4)  # 720 u at the L0 speed 600
    assert t not in g.effects and h["cargo"] is None and h["back"]


def test_totem_placement_range_and_fog(monkeypatch):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 306
    give(g, a, "totem")
    assert not use(g, a, "totem", 20, 306)  # clamped to (50, 306): inside the stall
    assert use(g, a, "totem", 900, 306)  # clamped to 250: (550, 306) in the river
    t = fx(g, "totem")[0]
    assert (t["x"], t["y"]) == (550, 306)
    blind(monkeypatch)
    t["x"] = 300  # on a's bank: b sees it only where its team lifts the fog (nothing does here)
    assert not g.view("b").get("fx_on")
    assert g.view("a")["fx_on"][0][0] == "totem"


# ================================================================== Backhook
def backhook_setup(g):
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 150
    park(b)
    give(g, a, "backhook")
    h = throw(g, a, 1500, 150)
    while h["out"] < 400:
        g.step(DT)
    return a, b, h


def test_backhook_empty_return_catches_an_enemy_drag_and_chomp_no_hook_damage():
    g = game()
    a, b, h = backhook_setup(g)
    b.x, b.y = 500, 150  # stepped in behind the hook
    while h in g.hooks:
        if h["cargo"] == "b":
            assert b.hp == ch.HP - ch.CHOMP_DMG  # caught: the chomp at the catch (step 12), no hook damage
        g.step(DT)
    assert b.hp == ch.HP - ch.CHOMP_DMG and b.dragged_by is None and g.chonks["b"].x < ch.RIVER_L


def test_backhook_rescues_a_teammate_and_skips_the_shielded():
    g = game(3)
    a, b, h = backhook_setup(g)
    c = g.chonks["c"]
    c.x, c.y = 500, 150
    while h in g.hooks and not h["cargo"]:
        g.step(DT)
    assert h["cargo"] == "c" and c.dragged_by == "a"
    g2 = game()
    a, b, h = backhook_setup(g2)
    b.x, b.y, b.shield = 500, 150, 3.0
    while h in g2.hooks:
        g2.step(DT)
        assert h["cargo"] is None


def test_backhook_owners_hook_rows_carry_bh_others_dont():
    """Step 7 E: the client draws the reverse barb only on an owner's hook (the row's bh flag)."""
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(a, b)
    give(g, a, "backhook")
    ha, hb = throw(g, a, 500, 150), throw(g, b, 900, 150)
    mine = next(r for r in g.view("a")["hooks"] if r["o"] == "a")
    theirs = next(r for r in g.view("b")["hooks"] if r["o"] == "b")  # (each in its own view: the fog)
    assert mine.get("bh") == 1 and "bh" not in theirs


def test_backhook_needs_an_empty_hook_and_selling_turns_it_off():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    a.x, a.y = 300, 150
    park(c)
    give(g, a, "backhook")
    b.x, b.y = 900, 150 + 20
    h = throw(g, a, 1500, 150)
    while h["cargo"] != "b":
        g.step(DT)
    c.x, c.y = 600, 150  # on the way home: the hook already carries b
    while h in g.hooks:
        g.step(DT)
        assert h["cargo"] in ("b", None)
    assert c.hp == ch.HP and c.dragged_by is None
    g2 = game()
    a, b, h = backhook_setup(g2)
    at_shop(a)
    assert g2.sell_item("a", slot(a, "backhook")) and not a.mods
    a.x, a.y = 300, 150
    b.x, b.y = 500, 150
    while h in g2.hooks:
        g2.step(DT)
    assert b.hp == ch.HP


def test_backhook_catches_after_a_bounce():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 306
    park(b)
    give(g, a, "backhook")
    h = throw(g, a, 300, 0)  # straight up: bounces off the top edge
    while not h["back"]:
        g.step(DT)
    assert h["bounced"]
    b.x, b.y = 300, 420  # on its way home from the bottom
    while h in g.hooks:
        g.step(DT)
    assert b.hp == ch.HP - ch.CHOMP_DMG


# ================================================================== Bouncy
def test_bouncy_grows_the_range_per_bounce_up_to_the_cap():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 100, 306
    give(g, a, "bouncy")
    h = throw(g, a, 0, 306)  # into its own back wall (over the stall: hooks fly over it), then the fountain head-on
    ranges = [h["range"]]
    for _ in range(200):
        g.step(DT)
        if h not in g.hooks or h["back"]:
            break
        if h["range"] != ranges[-1]:
            ranges.append(h["range"])
    p = P["bouncy"]  # balance brief 2026-12-17: +30%, +20%, +10% of the throw's range, <= 1.6x
    R = ch.HOOK_RANGE
    assert ranges == pytest.approx([R, 1.3 * R, 1.5 * R, 1.6 * R][:len(ranges)])
    assert h["nb"] >= 2 and len(ranges) - 1 <= len(p["adds"])


def test_bouncy_grows_only_its_first_bounces_and_without_it_bounces_add_nothing():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 500, 306
    a.up["hook_length"] = 20  # a long hook to bounce many times
    give(g, a, "bouncy")
    h = throw(g, a, 500 + 40, 0)  # steep: top and bottom edges again and again
    grown = []
    while not h["back"]:
        r0 = h["range"]
        g.step(DT)
        if h["range"] != r0:
            grown.append(h["nb"])
    # it keeps bouncing past the 3rd bounce (up to 6, then home), but only the first 3 add length
    assert h["nb"] == P["bouncy"]["max_bounces"] and grown == [1, 2, 3]
    assert h["range"] == pytest.approx(ch.bouncy_cap(P["bouncy"], a.hook_range))
    g2 = game()
    a, b = g2.chonks["a"], g2.chonks["b"]
    park(b)
    a.x, a.y = 500, 306
    a.up["hook_length"] = 20
    h = throw(g2, a, 500 + 40, 0)
    while not h["back"]:
        g2.step(DT)
    assert h["nb"] >= 2 and h["range"] == a.hook_range  # bounces off every wall, never longer without Bouncy


def trace(x0, y0, a, rects):
    """Pure ray trace of a Bouncy base hook's centre (the rules of Game._hook_out, no game ticks): legs
    [(x1, y1, x2, y2, length so far at the start, what it hit at the end)]."""
    p = P["bouncy"]
    vx, vy = math.cos(a), math.sin(a)
    x, y = x0 + vx * ch.BASE_R, y0 + vy * ch.BASE_R
    r0 = ch.hook_range_at(BACK_WALL_LEVEL)
    rng, out, nb, legs = float(r0), 0.0, 0, []
    while out < rng:
        far = rng - out
        w = ch.first_wall(x, y, x + vx * far, y + vy * far, rects)
        if w is None:
            legs.append((x, y, x + vx * far, y + vy * far, out, None))
            break
        t, axis, i = w
        nx, ny = x + vx * far * t, y + vy * far * t
        what = "left" if i < 0 and nx <= 0.5 else "right" if i < 0 and nx >= ch.W - 0.5 else "edge" if i < 0 else "rock"
        legs.append((x, y, nx, ny, out, what))
        out += far * t
        if axis is None or nb >= p["max_bounces"]:
            break
        x, y = clamp(nx - vx * 0.5, 0, ch.W), clamp(ny - vy * 0.5, 0, ch.H)
        if axis == "x":
            vx = -vx
        else:
            vy = -vy
        nb += 1
        rng = ch.bouncy_range(p, r0, nb)
    return legs


BACK_WALL_LEVEL = 2  # balance brief 2026-12-17 (no 2800 floor): the shot needs hook length 2 (test_chonk_items 8)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def back_wall_shot(x0, y0, xt, yt):
    """An angle from (x0, y0) whose Bouncy path bounces off the own back wall, then the enemy's back wall, and then
    meets a base chonk at (xt, yt) while flying back toward the river (from behind), touching nobody before."""
    hit_r = ch.BASE_R + ch.HOOK_R
    for k in range(3600):
        a = math.pi / 2 + k * math.pi / 3600  # aimed left (into the own back wall)
        legs = trace(x0, y0, a, ch.ROCKS)
        walls = []
        for x1, y1, x2, y2, out, what in legs:
            t = ch.seg_circle_hit(x1, y1, x2, y2, xt, yt, hit_r)
            if t is not None:
                ok = walls[:1] == ["left"] and "right" in walls and x2 < x1
                # with margin: the centre line passes within half the corridor, and range left over
                d = abs((xt - x1) * (y2 - y1) - (yt - y1) * (x2 - x1)) / (math.hypot(x2 - x1, y2 - y1) or 1)
                if ok and d < hit_r / 2:
                    return a, legs
                break
            if what:
                walls.append(what)
    return None


def test_bouncy_back_wall_shot_on_the_real_map():
    """Owner: "you should be able to bounce off of your own back wall, have that bounce off the enemy's back wall,
    and connect with one of their players from behind". Real map (rocks still in), a base chonk with Bouncy (hook
    length 2 since the 2800 floor went, 2026-12-17) on its own bank: a pure ray trace finds the angle; then one live
    throw at it connects."""
    xt, yt = ch.RIVER_R + ch.BANK / 2, ch.H / 2  # an enemy mid-bank
    found = None
    for x0 in (60, 100, 140, 250, 300):
        for y0 in (ch.H / 2 - 60, ch.H / 2 + 60, 60, ch.H - 60, 200, 420):
            if not all(ch.stall_gap(x0, y0, rc) >= ch.BASE_R for rc in ch.ROCKS + ch.SHOPS):
                continue
            shot = back_wall_shot(x0, y0, xt, yt)
            if shot:
                found = (x0, y0, *shot)
                break
        if found:
            break
    assert found, "no back-wall shot from the own bank"
    x0, y0, a, legs = found
    g = game()
    me, b = g.chonks["a"], g.chonks["b"]
    give(g, me, "bouncy")
    me.up["hook_length"] = BACK_WALL_LEVEL
    me.x, me.y, b.x, b.y = x0, y0, xt, yt
    h = throw(g, me, x0 + math.cos(a) * 100, y0 + math.sin(a) * 100)
    for _ in range(150):
        if h["cargo"] or h not in g.hooks:
            break
        g.step(DT)
    assert h["cargo"] == "b" and h["nb"] >= 2 and b.hp < ch.HP


def test_bouncy_and_backhook_long_return_catches():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 300, 306
    give(g, a, "bouncy", "backhook")
    h = throw(g, a, 300, 0)
    while not h["back"]:
        g.step(DT)
    assert h["nb"] >= 2
    b.x, b.y = (h["x"] + a.x) / 2, (h["y"] + a.y) / 2  # on the way home
    while h in g.hooks:
        g.step(DT)
    assert b.hp == ch.HP - ch.CHOMP_DMG


# ================================================================== Grappling hook
def test_grapple_ignores_chonks_attaches_to_a_wall_and_pulls_you_just_outside_it():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 306
    wall_at(g, a)  # rect x 428..452
    give(g, a, "grapple")
    b.x, b.y = 400, 306  # in the way: ignored
    assert use(g, a, "grapple", 440, 306)
    steps(g, 0.15)
    assert a.grapple["st"] == "pull" and b.dragged_by is None and b.hp == ch.HP
    steps(g, 0.6)
    assert a.grapple is None and a.x == pytest.approx(428 - a.r, abs=1.0) and a.y == pytest.approx(306, abs=0.5)
    assert not use(g, a, "grapple", 440, 306)  # cooldown 25 s
    a.inv[slot(a, "grapple")]["cd"] = 0.0
    assert use(g, a, "grapple", 440, 306)


@pytest.mark.parametrize("aim", ["top edge", "stall", "rock"])
def test_grapple_does_not_hold_on_map_edges_stalls_or_rocks(aim):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    give(g, a, "grapple")
    a.x, a.y, tx, ty = {"top edge": (300, 100, 300, -400), "stall": (200, 306, 0, 306),
                        "rock": (300, 200, 0, 200)}[aim]
    assert use(g, a, "grapple", tx, ty)
    for _ in range(60):
        g.step(DT)
        assert a.grapple is None or a.grapple["st"] != "pull"
    assert a.grapple is None


def test_grapple_cancelled_when_hooked_dead_or_the_wall_breaks():
    for how in ("hooked", "dead", "wall"):
        g = game()
        a, b = g.chonks["a"], g.chonks["b"]
        park(b)
        a.x, a.y = 250, 306
        w = wall_at(g, a)
        give(g, a, "grapple")
        assert use(g, a, "grapple", 440, 306)
        steps(g, 0.2)
        assert a.grapple and a.grapple["st"] == "pull"
        if how == "hooked":
            a.dragged_by = "b"
        elif how == "dead":
            g._damage(b, a, 999)
        else:
            g._fx_remove(w)
        g.step(DT)
        assert a.grapple is None, how


def test_no_hook_throw_while_pulled_and_selling_drops_it():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    park(b)
    a.x, a.y = 200, 306
    wall_at(g, a, 440, 306)
    give(g, a, "grapple")
    assert use(g, a, "grapple", 440, 306)
    steps(g, 0.2)
    assert a.grapple["st"] == "pull"
    a.cd = 0
    g.command("a", {"ax": 1000, "ay": 306, "act": "hook"})
    g.step(DT)
    assert not g.hooks
    at_shop(a)
    assert g.sell_item("a", slot(a, "grapple")) and a.grapple is None


# ================================================================== Giant's Arm
def arm_game():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    a.x, a.y = 500, 306
    c.x, c.y = 500, 360  # an ally within grab range
    b.x, b.y = 1100, 306  # an enemy within throw range, across the river
    give(g, a, "arm")
    return g, a, b, c


def test_arm_throws_an_ally_across_the_river_onto_an_enemy():
    g, a, b, c = arm_game()
    assert use(g, a, "arm", b.x, b.y, px=c.x, py=c.y)
    assert c.thrown and a.shield == 0
    steps(g, P["arm"]["flight"] + DT)
    assert c.thrown is None and ch.bank_of(c.x) == 1
    assert ch.dist(c.x, c.y, b.x, b.y) == pytest.approx(b.r + c.r + 2, abs=1.5)  # lands next to it
    assert c.hp == ch.HP and b.hp == ch.HP - P["arm"]["dmg_landed"]
    c.mx = -1.0  # stays on that bank as after a drag
    steps(g, 1.0)
    assert c.x >= ch.RIVER_R + c.r


def test_arm_throws_an_enemy_onto_an_enemy_both_damaged_kill_credit():
    g = game(4)
    a, b, c, d = (g.chonks[k] for k in "abcd")
    park(c)
    a.x, a.y = 500, 306
    b.x, b.y = 560, 306  # an enemy stranded next to a
    d.x, d.y = 1000, 200
    give(g, a, "arm")
    b.hp = 10
    assert use(g, a, "arm", d.x, d.y, px=b.x, py=b.y)
    steps(g, P["arm"]["flight"] + DT)
    assert not b.alive and a.kills == 1 and d.hp == ch.HP - P["arm"]["dmg_landed"]


def test_arm_refusals():
    g, a, b, c = arm_game()
    c.x = 700  # ally out of grab range
    assert not use(g, a, "arm", b.x, b.y, px=c.x, py=c.y)
    c.x = 500
    b.x = 1300  # nobody to land on within 650 (c is the one grabbed)
    assert not use(g, a, "arm", b.x, b.y, px=c.x, py=c.y)
    g2 = game()
    a, b = g2.chonks["a"], g2.chonks["b"]
    give(g2, a, "arm")
    a.x, a.y, b.x, b.y = 500, 306, 560, 306
    b.shield = 2.0  # a shielded enemy can't be grabbed; and a can't grab itself
    assert not use(g2, a, "arm", 500, 306, px=500, py=306)
    b.shield = 0
    assert not use(g2, a, "arm", 500, 306, px=560, py=306)  # nobody else to land on


def test_thrown_chonk_cant_be_hooked_and_lands_clear():
    g, a, b, c = arm_game()
    wall_at(g, a, 700, 150)
    b.x, b.y = 1050, 306
    assert use(g, a, "arm", b.x, b.y, px=c.x, py=c.y)
    steps(g, 0.2)
    h = {"id": 99, "o": "b", "x": c.x + 30, "y": c.y, "vx": -1.0, "vy": 0.0, "out": 0, "range": 800, "sp": 1230,
         "r": 13, "back": False, "cargo": None, "bounced": False, "dbl": False}
    g._hook_hits(h, b, c.x + 30, c.y, c.x - 30, c.y)  # straight through c's centre: c is in the air
    assert h["cargo"] != "c" and c.hp == ch.HP
    steps(g, P["arm"]["flight"])
    for o in g.chonks.values():
        if o is not c and o.alive:
            assert ch.dist(c.x, c.y, o.x, o.y) >= c.r + o.r
    assert all(ch.stall_gap(c.x, c.y, rc) >= c.r for rc in ch.ROCKS + ch.SHOPS + g._wrects)


def test_grabbing_a_dragged_chonk_frees_the_hook():
    g, a, b, c = arm_game()
    h = {"id": 99, "o": "b", "x": c.x, "y": c.y, "vx": 1.0, "vy": 0.0, "out": 300, "range": 800, "sp": 1230, "r": 13,
         "back": True, "cargo": "c", "bounced": False, "dbl": False}
    g.hooks.append(h)
    c.dragged_by = "b"
    assert use(g, a, "arm", b.x, b.y, px=c.x, py=c.y)
    assert h["cargo"] is None and c.dragged_by is None and c.thrown


# ================================================================== Land mines
def mine_game():
    g = game(3)
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    park(b, c)
    a.x, a.y = 300, 306
    give(g, a, "mines")
    return g, a, b, c


def test_mines_three_live_the_fourth_refused_and_refills():
    g, a, b, c = mine_game()
    s = slot(a, "mines")
    for k, (x, y) in enumerate(((480, 306), (480, 380), (480, 230))):
        assert use(g, a, "mines", x, y), k
        a.inv[s]["cd"] = 0
    assert a.inv[s]["n"] == 0 and not use(g, a, "mines", 420, 306)
    m = fx(g, "mine")[0]
    g._fx_remove(m)  # gone: back in 20 s
    steps(g, P["mines"]["refill"] - 0.1)
    assert a.inv[s]["n"] == 0
    steps(g, 0.2)
    assert a.inv[s]["n"] == 1


def test_mine_arms_then_blasts_enemies_only():
    g, a, b, c = mine_game()
    assert use(g, a, "mines", 480, 306)
    m = fx(g, "mine")[0]
    trig = P["mines"]["trigger"]
    b.x, b.y = 480 + trig + b.r - 1, 306
    c.x, c.y = 480, 306 - 30  # an ally on it: never triggers, never hurt
    g.step(DT)
    assert m in g.effects and b.hp == ch.HP  # arming (1.5 s)
    b.x = 700  # away while it arms
    steps(g, P["mines"]["arm"])
    assert m in g.effects and c.hp == ch.HP
    b.x = 480 + trig + b.r - 1
    g.step(DT)
    assert m not in g.effects and b.hp == ch.HP - P["mines"]["dmg"] and c.hp == ch.HP and a.hp == ch.HP
    assert a.refills == [P["mines"]["refill"]]


def test_thrown_enemies_and_rescue_drags_dont_trigger_mines():
    """Step 16 (owner 9f9e2e5c): an enemy MY team drags sets my mine off (test_chonk_1219); one its own team pulls
    to safety, or one in flight, doesn't."""
    g = game(4)
    a, b, c, d = (g.chonks[k] for k in "abcd")
    park(b, c, d)
    a.x, a.y = 300, 306
    give(g, a, "mines")
    assert use(g, a, "mines", 480, 306)
    steps(g, P["mines"]["arm"] + DT)
    b.x, b.y, b.dragged_by = 480, 306, "d"  # d is b's teammate: a rescue
    g.step(DT)
    assert fx(g, "mine") and b.hp == ch.HP
    b.dragged_by, b.thrown = None, {"t": 1.0, "T": 1.0, "fx": 480, "fy": 306, "tx": 480, "ty": 306, "onto": None}
    assert g._drag_may_mine(b, 0, P["mines"]) is False


def test_hooked_mines_enemy_disarms_own_replants():
    g, a, b, c = mine_game()
    a.y = 150  # (y 150: the hooks' line clears the fountain mid-river)
    assert use(g, a, "mines", 480, 150)
    m = fx(g, "mine")[0]
    b.x, b.y = 1150, 150
    h = throw(g, b, 0, 150)
    while h["cargo"] is not m and h in g.hooks:
        g.step(DT)
    assert m["carry"] == h["id"]
    while h in g.hooks:
        g.step(DT)
    assert m not in g.effects and a.refills
    a.inv[slot(a, "mines")]["cd"] = 0
    assert use(g, a, "mines", 480, 150)
    m2 = fx(g, "mine")[0]
    park(b)
    h = throw(g, a, 1000, 150)
    while h in g.hooks:
        g.step(DT)
    assert m2 in g.effects and m2["carry"] is None and m2["arm"] > 0 and m2["x"] < 480


def test_mines_hidden_from_enemies_unless_close_or_lit():
    g, a, b, c = mine_game()
    assert use(g, a, "mines", 480, 306)
    b.x, b.y = 1200, 306
    assert not g.view("b").get("fx_on") and g.view("a")["fx_on"][0][0] == "mine"
    b.x, b.y = 480 + 90, 306  # within 100 (outside the trigger)
    assert g.view("b")["fx_on"][0][0] == "mine"
    b.x = 1200
    g.effects.append({"k": "flare", "tm": 1, "o": "b", "x": 500, "y": 306, "r": 200, "land": 0, "t": 5})
    g._lit = [g.effects[-1]]
    assert "mine" in [e[0] for e in g.view("b")["fx_on"]]
    # bots read the same rule
    assert g.sees_fx(b, fx(g, "mine")[0])


def test_selling_mines_removes_them_and_placements_stay_clear():
    g, a, b, c = mine_game()
    assert not use(g, a, "mines", 20, 306)  # clamped to (50, 306): inside the stall
    assert not use(g, a, "mines", 70, 306)  # the stall band
    assert use(g, a, "mines", 480, 306)
    a.inv[slot(a, "mines")]["cd"] = 0
    assert not use(g, a, "mines", 480, 330)  # 44 apart
    at_shop(a)
    assert g.sell_item("a", slot(a, "mines")) and not fx(g, "mine") and not a.refills


def test_match_end_clears_everything():
    g, a, b, c = mine_game()
    assert use(g, a, "mines", 480, 306)
    g.score[0] = g.limit
    g.step(DT)
    assert g.result and not g.effects and not g.view("a").get("fx_on")


# ================================================================== property test (C34)
def test_random_buy_use_sell_death_never_farms_gold():
    rng = random.Random(11)
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    items = list(ch.ITEMS)
    for _ in range(600):
        r = rng.random()
        if r < 0.35:
            at_shop(a)
            before, item = a.gold, rng.choice(items)
            if g.buy_item("a", item):
                s = a.inv[slot(a, item)]
                at = slot(a, item)
                if rng.random() < 0.5:  # buy then sell never raises gold
                    assert g.sell_item("a", at) and a.gold <= before
        elif r < 0.55:
            at_shop(a)
            g.sell_item("a", rng.randrange(6))
        elif r < 0.85:
            a.x, a.y = rng.uniform(100, 530), rng.uniform(30, 580)
            g.ticks += 1
            g.use_item("a", rng.randrange(6), {"tx": rng.uniform(0, ch.W), "ty": rng.uniform(0, ch.H),
                                                "px": a.x, "py": a.y + 50})
        elif r < 0.9:
            g._damage(b, a, 999)
        else:
            g.step(DT)
        assert a.gold >= 0 and len(a.inv) == 6
        held = [s["item"] for s in a.inv if s]
        assert len(held) == len(set(held))  # one slot per item, no duplicate permanent
        for s in a.inv:
            if s:
                it = ch.ITEMS[s["item"]]
                assert (1 if it["kind"] == "consumable" else 0) <= s["n"] <= it["cap"]
        assert len(g.effects) <= ch.MAX_EFFECTS
        if not a.alive and rng.random() < 0.3:
            steps(g, ch.RESPAWN + 0.1)


# ================================================================== state (C36/C40)
def test_me_inv_is_compact_and_own_only():
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    give(g, a, "flare", "wall")
    a.x, a.y = 300, 306
    use(g, a, "wall", 440, 306)
    v = g.view("a")
    assert v["me"]["inv"] == [["flare", 1, 0], 0, 0, 0, 0, 0]  # the wall slot emptied
    a.inv[1] = {"item": "wall", "n": 1, "cd": 0.0}
    assert g.view("a")["me"]["inv"][1] == ["wall", 1, 2700]  # its recast (270 s) shows on the tile
    assert "inv" not in json.dumps(g.view("b")["chonks"])  # nobody else's inventory


def test_item_catalog_on_request_once():
    g = game()
    st = g.static()
    assert st["items_v"] == ch.ITEMS_VERSION and st["slots"] == 6 and "items" not in st
    g.command("a", {"act": "items"})
    v = g.view("a")
    assert v["items"] == ch.ITEM_CATALOG and v["items_v"] == ch.ITEMS_VERSION
    assert "items" not in g.view("a")


def test_per_tick_state_5v5_full_inventories_flares_walls():
    """C36: 5v5, every chonk with 6 items, 4 Flares lit, 6 Walls, 6 totems, 9 mines: a player's per-tick view + fx
    under 2.5 KB (the room's other fields measured in test_chonk_state_size.py stay ~100 B)."""
    g = ch.Game({"kill_limit": 999}, random.Random(5))
    g.add_player("a", "A")
    for _ in range(9):
        g.add_bot()
    g.begin()
    steps(g, 1.0)
    for c in g.chonks.values():
        c.inv = [{"item": k, "n": 1, "cd": 3.3} for k in ("flare", "wall", "totem", "backhook", "bouncy", "mines")]
        g._inv_changed(c)
    for t in (0, 1):
        for i in range(2):
            g.effects.append({"k": "flare", "tm": t, "o": "a", "x": 700 + 300 * t, "y": 150 + 300 * i, "r": 200,
                              "land": 0, "t": 5.5})
        for i in range(3):
            x = 470 if t == 0 else ch.W - 470
            g.effects.append({"k": "wall", "tm": t, "o": "a", "x": x, "y": 100 + 200 * i,
                              "rect": (x - 12, 40 + 200 * i, 24, 120), "hits": 7, "t": 33.3})
            g.effects.append({"k": "totem", "tm": t, "o": "a", "x": x - 80, "y": 100 + 200 * i, "r": 14, "t": 12.2})
        for i in range(5 if t == 0 else 4):
            g.effects.append({"k": "mine", "tm": t, "o": "a", "x": 300 + 40 * i if t == 0 else ch.W - 300 - 40 * i,
                              "y": 500, "r": 14, "arm": 0})
    g._lit = [e for e in g.effects if e["k"] == "flare"]
    g._walls_changed()
    worst = 0
    since = g.view("a")["bv"]  # the one-off opening message (roster, map) is bounded in test_chonk_state_size.py
    g.fx = []
    for _ in range(90):
        g.step(DT)
        v = g.view("a", since)
        since = v["bv"]
        msg = {"type": "state", "phase": "playing", "g": v, "fx": g.fx}
        g.fx = []
        worst = max(worst, len(json.dumps(msg, separators=(",", ":"))))
    assert worst <= 2500, worst


# ================================================================== bots (C35, G7)
@pytest.fixture
def bot_items(monkeypatch):
    monkeypatch.setattr(ch, "BOT_ITEMS", True)


def test_bots_carry_items_in_live_play():
    """Inventory step 8 shipped the bar and the item art: bots buy items in live play (no test switch needed)."""
    assert ch.BOT_ITEMS is True
    g = ch.Game({"kill_limit": 999}, random.Random(2))
    for _ in range(4):
        g.add_bot()
    g.begin()
    for c in g.chonks.values():
        c.gold = 200  # enough for the first shop's two Flares
    carried = False
    for _ in range(round(20 / DT)):  # (any time in 20 s: by the end the Flares may all be thrown)
        g.step(DT)
        carried = carried or any(any(c.inv) for c in g.chonks.values())
    assert carried


def test_bots_buy_two_flares_then_a_level_of_each_then_their_permanent(bot_items):
    g = ch.Game({"kill_limit": 999}, random.Random(2))
    for _ in range(6):
        g.add_bot()
    g.begin()
    steps(g, 0.2)
    for c in g.chonks.values():
        assert c.items_bought == {"flare": 2}
        assert ch.Game._bot_perm(c) in ch.PERMANENTS
    assert len({ch.Game._bot_perm(c) for c in g.chonks.values()}) == len(ch.PERMANENTS)
    c = next(iter(g.chonks.values()))
    perm = ch.ITEMS[ch.Game._bot_perm(c)]["price"]
    c.gold = len(ch.SHOP_STATS) * ch.SHOP_PRICE + perm - 1
    at_shop(c)
    g._bot_buy(c)
    assert set(c.up.values()) == {1} and c.gold == perm - 1 and g._bot_saving(c)  # one of each, then it saves
    c.gold += 1 + ch.shop_price(1)
    g._bot_buy(c)
    assert c.items_bought.get(ch.Game._bot_perm(c)) == 1 and c.bought > 0


def test_bot_lights_a_flare_where_it_last_saw_an_enemy(bot_items, monkeypatch):
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    del g.chonks["b"], g.names["b"]
    pid = g.add_bot()
    bot = g.chonks[pid]
    assert bot.team == 1
    give(g, bot, "flare")
    bot.items_bought["grapple"] = 1  # its shop list done: stays in its strip
    bot.shield = 0
    bot.x, bot.y = ch.RIVER_R + 60, 306
    a.x, a.y = ch.RIVER_L - 60, 306
    g.hooks = [{"o": pid, "x": a.x + 40, "y": a.y}]  # its hook's tip lifts the fog round a (owner fog)
    g._bot(bot, DT)
    assert "a" in bot.ai["mem"].seen
    g.hooks = []
    g._fog_v += 1  # (what a tick does after things moved)
    a.y = 150  # slipped into the fog
    for _ in range(int(BOT_EVERY / DT) + 2):
        g._bot(bot, DT)
    f = fx(g, "flare", o=pid)
    assert f and abs(f[0]["x"] - (ch.RIVER_L - 60)) < 80
    n = len(g.effects)
    bot.inv[0] = {"item": "flare", "n": 1, "cd": 0.0}
    for _ in range(int(3 / DT)):
        g._bot(bot, DT)
    assert len(g.effects) == n  # <= 1 per 10 s


BOT_EVERY = ch.BOT_ITEM_EVERY


def test_bot_walls_up_after_being_hooked_and_plants_mines(bot_items):
    g = game()
    a = g.chonks["a"]
    del g.chonks["b"], g.names["b"]
    pid = g.add_bot()
    bot = g.chonks[pid]
    bot.items_bought.update(flare=2, mines=1)
    give(g, bot, "wall", "mines")
    bot.shield = 0
    bot.x, bot.y = ch.RIVER_R + 250, 306  # (Walls keep 88 off the waterline)
    park(a)
    bot.hit_t, bot.hit_by, bot.hit_dir = g.t, "a", (-1.0, 0.0)  # a hook from the left (C37: where it came from)
    a.x, a.y = ch.RIVER_L - 60, 306
    for _ in range(int(1.5 / DT)):
        g._bot(bot, DT)
        g.ticks += 1
        g.t += DT
    assert fx(g, "wall", o=pid) and fx(g, "mine", o=pid)


def test_tick_budget_bots_with_six_items_flares_walls_bouncy(bot_items):
    """C35: 10 bots, each with 6 items (Bouncy + Backhook on every hook), Flares lit, Walls up, mines out, hooks
    flying: <= 2 ms target, 4 ms asserted."""
    g = ch.Game({"kill_limit": 999}, random.Random(9))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for c in g.chonks.values():
        c.inv = [{"item": k, "n": ch.ITEMS[k]["charges"], "cd": 0.0}
                 for k in ("flare", "wall", "totem", "bouncy", "backhook", "mines")]
        c.items_bought = {"flare": 2, ch.Game._bot_perm(c): 1}
        g._inv_changed(c)
        c.up["hook_length"] = 10
    for t in (0, 1):
        for i in range(2):
            g.effects.append({"k": "flare", "tm": t, "o": "x", "x": 700 + 300 * t, "y": 150 + 300 * i, "r": 200,
                              "land": 0, "t": 999})
        for i in range(3):
            x = 470 if t == 0 else ch.W - 470
            g.effects.append({"k": "wall", "tm": t, "o": "x", "x": x, "y": 100 + 200 * i,
                              "rect": (x - 12, 40 + 200 * i, 24, 120), "hits": 999, "t": 999})
    g._lit = [e for e in g.effects if e["k"] == "flare"]
    g._walls_changed()
    for _ in range(90):
        g.step(DT)
    worst_avg = 0.0
    for _ in range(3):
        t0 = time.perf_counter()
        for _ in range(60):
            for c in g.chonks.values():
                c.cd = 0
                c.want_hook = True
            g.step(DT)
        worst_avg = max(worst_avg, (time.perf_counter() - t0) / 60)
    assert g.hooks and all(h.get("bz") for h in g.hooks)
    assert worst_avg <= 0.004, f"{worst_avg * 1000:.2f} ms per tick"


def test_matchlog_counts_items():
    g = game()
    a = g.chonks["a"]
    give(g, a, "flare")
    a.x, a.y = 500, 306
    use(g, a, "flare", 1200, 300)
    g.score[0] = g.limit
    g.step(DT)
    row = next(p for p in g.match_log()["players"] if p["team"] == 0)
    assert row["items_bought"] == {"flare": 1} and row["items_used"] == {"flare": 1}


def test_one_hook_throw_wears_a_wall_once_even_when_it_bounces_back_onto_it():
    # owner: "survives 10 hits from enemy hooks"; verifier 2026-12-14 saw one throw count twice on a bounce back
    g = game()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y = 300, 150
    w = wall_at(g, a, 440, 150)
    b.x, b.y = 1200, 150
    full = P["wall"]["hits"]
    h = throw(g, b, 0, 150)
    while w["hits"] == full and h in g.hooks:
        g.step(DT)
    assert w["hits"] == full - 1
    if not h["back"]:  # send the same throw back at the Wall (as if it bounced off an edge)
        h["x"], h["vx"], h["vy"], h["nb"] = 520, -abs(h["vx"]) or -600, 0, 0
        for _ in range(20):
            if h not in g.hooks or h["back"]:
                break
            g.step(DT)
    assert w["hits"] == full - 1  # the same throw never counts twice
    while h in g.hooks:
        g.step(DT)
    throw(g, b, 0, 150)
    steps(g, 1.6)
    assert w["hits"] == full - 2  # a new throw counts again

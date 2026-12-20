"""Chonk Sticks inventory step 8 (docs/arcade/chonk-sticks.md step 8): items live for people and bots, the Flare's
"revealed N chonks" count, the Land mines slot's refill timer in `me.inv`, item names in the catalog and the
game-over screen's Items column."""
import json
import random

from arcade.games import chonk as ch

DT = 1 / 30


def game(n=2):
    g = ch.Game({"kill_limit": 99}, random.Random(3))
    for i in range(n):
        g.add_player("abcd"[i], "ABCD"[i])
    g.begin()
    g.snack, g.snack_timer = None, 1e9
    for c in g.chonks.values():
        c.shield = 0
    return g


def at_shop(c):
    sx, sy, sw, sh = ch.SHOPS[c.team]
    c.x = sx + sw + c.r + 2 if c.team == 0 else sx - c.r - 2
    c.y = sy + sh / 2


def test_items_are_live_for_people_and_bots():
    assert ch.ITEMS_LIVE and ch.BOT_ITEMS
    g = game()
    a = g.chonks["a"]
    a.gold = 1000
    at_shop(a)
    g.command("a", {"act": "buy", "item": "flare"})
    assert a.inv[0] == {"item": "flare", "n": 1, "cd": 0.0}
    g.command("a", {"act": "sell", "slot": 0})
    assert a.inv[0] is None and a.gold == 1000 - 50 + 25


def test_flare_event_counts_the_enemies_it_reveals():
    g = game(3)  # a, c left; b right
    a, b = g.chonks["a"], g.chonks["b"]
    a.gold = 1000
    at_shop(a)
    assert g.buy_item("a", "flare")
    a.x, a.y = ch.RIVER_L - 60, 306
    b.x, b.y = ch.RIVER_R + 150, 306
    g.ticks += 1
    assert g.use_item("a", 0, {"tx": ch.RIVER_R + 120, "ty": 306})
    g.fx.clear()
    for _ in range(20):
        g.step(DT)
        e = [e for e in g.fx if e["k"] == "flare"]
        if e:
            break
    assert e and e[0]["tm"] == a.team and e[0]["n"] == 1  # b only: own chonks are never counted


def test_mines_slot_carries_the_next_refill():
    g = game()
    a = g.chonks["a"]
    a.gold = 1000
    at_shop(a)
    assert g.buy_item("a", "mines")
    row = g.view("a")["me"]["inv"][0]
    assert row == ["mines", 3, 0]  # no refill running: three fields as before (C36)
    a.refills = [12.34, 5.01]
    row = g.view("a")["me"]["inv"][0]
    assert row[:2] == ["mines", 3] and row[3] == 51  # the soonest, in tenths, rounded up


def test_catalog_names_every_item_and_stays_small():
    assert {k: v["name"] for k, v in ch.ITEM_CATALOG.items()} == {
        "flare": "Flare", "wall": "Wall", "totem": "Healing totem", "backhook": "Backhook", "bouncy": "Bouncy hook",
        "bloodletter": "Bloodletter", "grapple": "Grappling hook", "arm": "Giant's Arm", "mines": "Land mines"}
    assert len(json.dumps(ch.ITEM_CATALOG)) < 2100  # (2000 until the Backhook deny line, fb 2026-12-19 b; sent once per socket)


def test_game_over_lists_items_per_player():
    assert ch.item_list({}) == "-"
    assert ch.item_list({"wall": 1, "flare": 3}) == "Flare x3, Wall"  # shop order, counts past one
    g = game()
    a = g.chonks["a"]
    a.items_bought = {"flare": 2, "arm": 1}
    g.result = "Left bank wins"
    s = g.summary()
    assert ["items", "Items"] in s["cols"]
    row = next(p for t in s["teams"] for p in t["players"] if p["n"] == a.name)
    assert row["items"] == "Flare x2, Giant's Arm"
    assert g.match_log()["players"][0]["items_bought"] in ({"flare": 2, "arm": 1}, {})

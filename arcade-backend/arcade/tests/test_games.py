import dataclasses
import math
"""Every game: bots (or scripted players) play for a while without errors, views are JSON-safe, inputs are
validated, and games can end."""
import json
import random

import pytest

from arcade import catalog
from arcade.games import bling, bounty, castle, chonk, escape, levels


def run(game, seconds, every=None):
    dt = 1.0 / game.TICK
    for i in range(int(seconds * game.TICK)):
        game.step(dt)
        if every:
            every(game, i)
        if game.result:
            break
    return game


def views_ok(game, ids):
    for pid in list(ids) + [None]:
        json.dumps(game.view(pid))
    if hasattr(game, "static"):
        json.dumps(game.static())


@pytest.mark.parametrize("slug", sorted(catalog.GAMES))
def test_catalog_game_classes_load(slug):
    spec = catalog.GAMES[slug]
    cls = spec.game_class()
    g = cls({f["key"]: f["default"] for f in spec.schema}, random.Random(1))
    assert g.add_player("h1", "Human")
    g.begin()
    run(g, 3)
    views_ok(g, ["h1"])


def test_bounty_bots_fight_and_someone_wins():
    g = bounty.Game({"kill_limit": 5}, random.Random(3))
    g.add_player("h1", "Human")
    for _ in range(5):
        g.add_bot()
    g.begin()
    run(g, 400)
    assert g.result and "won" in g.result
    assert sum(h.kills for h in g.hunters.values()) >= 5
    views_ok(g, g.hunters)


def test_bounty_cloak_hides_from_far_enemies():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.x, a.y, b.x, b.y = 100, 100, 900, 900
    a.shield = b.shield = 0
    g.command("b", {"type": "input", "act": "cloak", "ax": 0, "ay": 0})
    g.step(1 / 30)
    assert all(h["id"] != "b" for h in g.view("a")["hunters"])
    assert any(h["id"] == "b" for h in g.view("b")["hunters"])
    b.x, b.y = 150, 100  # close: revealed
    assert any(h["id"] == "b" for h in g.view("a")["hunters"])


def test_bounty_you_survive_one_hit_and_die_on_the_second():
    # owner: "you can survive 1 hit, you die after the second hit" (from behind too: no instant kills)
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 300, 300, 400, 300
    b.a = 0.0  # b faces away from a
    g._hit(a, b)
    assert b.alive and b.hp > 0
    g._hit(a, b)
    assert not b.alive and a.kills == 1


def test_bounty_a_stab_roots_you_then_you_can_run():
    # owner: "you stand still, attack, and then try to run away"; "the characters seem to spin when they attack"
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    a = g.hunters["a"]
    a.shield = 0
    a.x, a.y = 300.0, 600.0
    g.command("a", {"mx": 1, "my": 0, "ax": 400, "ay": 600, "act": "fire"})
    g.step(1 / 30)
    x0, a0 = a.x, a.a
    g.command("a", {"mx": 1, "my": 0, "ax": 300, "ay": 900})  # keeps pushing right, aiming elsewhere
    for _ in range(int(bounty.STAB_ROOT * 30) - 2):
        g.step(1 / 30)
    assert a.x == x0 and a.a == a0  # stood still, didn't turn
    run(g, 0.3)
    assert a.x > x0 + 20  # then off you go


def test_bounty_bots_stab_then_run_instead_of_circling():
    g = bounty.Game({}, random.Random(5))
    g.add_player("h", "Human")
    g.add_bot()
    g.begin()
    h = g.hunters["h"]
    bot = next(x for x in g.hunters.values() if x.pid != "h")
    h.x, h.y, bot.x, bot.y = 800.0, 250.0, 860.0, 250.0
    h.shield = bot.shield = 0
    stabbed_at, fled = None, False
    for i in range(30 * 6):
        h.hp = bounty.HP
        g.step(1 / 30)
        if stabbed_at is None and bot.root > 0:
            stabbed_at = dist0 = math.hypot(bot.x - h.x, bot.y - h.y)
        if stabbed_at is not None and bot.root <= 0 and math.hypot(bot.x - h.x, bot.y - h.y) > dist0 + 40:
            fled = True
            break
    assert stabbed_at is not None and fled


def test_bounty_daggers_stab_at_arms_length_not_across_the_map():
    # owner: "the weapons used in this game should be melee"; "you made the dagger into a gun"
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 300, 600, 500, 600  # 200 apart: out of reach
    b.a = math.pi  # facing a
    g.command("a", {"mx": 0, "my": 0, "ax": 500, "ay": 600, "act": "fire"})
    run(g, 1)
    assert b.hp == bounty.HP and not hasattr(g, "daggers")
    a.x, b.x = 300, 300 + bounty.STAB_REACH - 5  # in reach, face to face
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": 600, "act": "fire"})
    g.step(1 / 30)
    assert b.hp == bounty.HP - bounty.DAGGER_DMG
    b.hp = bounty.HP
    a.cd["fire"] = 0
    a.root = 0
    g.command("a", {"mx": 0, "my": 0, "ax": 0, "ay": 600, "act": "fire"})  # stabbing the other way
    g.step(1 / 30)
    assert b.hp == bounty.HP


def test_bounty_rejects_garbage_input():
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.command("a", {"mx": "nan", "my": 1e99, "ax": None, "act": "launch_nukes"})
    g.step(1 / 30)
    h = g.hunters["a"]
    assert -1 <= h.my <= 1 and h.mx == 0 and not h.want


def test_chonk_teams_and_a_hook_drags_and_damages():
    g = chonk.Game({"kill_limit": 3}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.chonks["a"], g.chonks["b"]
    assert a.team != b.team
    a.shield = b.shield = 0
    a.x, a.y = chonk.RIVER_L - 30, 600  # clear of rocks (hooks stop at rocks now, step 5)
    b.x, b.y = chonk.RIVER_R + 60, 620
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": 600, "act": "hook"})
    run(g, 4)  # the L0 hook flies 600/s (speed and length brief)
    assert b.hp < chonk.HP
    assert b.x < chonk.RIVER_L  # dragged over to a's bank


def test_chonk_dead_centre_hit_is_plain_hook_damage():
    # feedback 2026-12-19 step 15 (owner 9f9e2e5c): the centre-hit instant kill is gone
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.chonks["a"], g.chonks["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = chonk.RIVER_L - 30, 600, chonk.RIVER_R + 60, 600
    g.command("a", {"ax": b.x, "ay": 600, "act": "hook"})
    for _ in range(40):
        g.step(1 / 30)
        if any(e["k"] == "hit" for e in g.fx):
            break
    # (fb 2026-12-19 (b) step 12: the catch's chomp lands at the catch too)
    assert b.alive and b.hp == chonk.HP - chonk.HOOK_DMG - chonk.CHOMP_DMG and g.score[a.team] == 0
    assert not any("bull" + "seye" in json.dumps(e) for e in g.fx)


def test_chonk_bots_finish_a_game():
    g = chonk.Game({"kill_limit": 5}, random.Random(5))
    g.add_player("h", "H")
    for _ in range(5):
        g.add_bot()
    g.begin()
    run(g, 600)
    assert g.result and "won" in g.result
    views_ok(g, g.chonks)


def test_castle_build_rules():
    g = castle.Game({"starting_gold": 300}, random.Random(1))
    g.add_player("a", "A")
    x0, y0 = castle.zone_x0(0) + castle.FOOT, castle.ZONE_Y + castle.FOOT
    assert g.build("a", "barracks", x0, y0)
    assert not g.build("a", "barracks", x0 + 37.3, y0 + 12.9)  # overlaps it
    assert not g.build("a", "nuke", x0 + 120, y0)
    assert not g.build("a", "barracks", 1900, y0)  # outside your build area
    assert not g.build("a", "roost", x0 + 120, y0)  # 200 left, costs 240
    assert g.players["a"]["gold"] == 200
    assert not g.strike("a", castle.CASTLE_X[0] + castle.STRIKE_REACH + 1, castle.CASTLE_Y)  # too far from own castle
    assert g.strike("a", castle.CASTLE_X[0] + castle.STRIKE_REACH, castle.CASTLE_Y)
    assert not g.strike("a", castle.CASTLE_X[0] + 100, castle.CASTLE_Y)  # one per game


def test_castle_bots_destroy_a_castle():
    g = castle.Game({"starting_gold": 600}, random.Random(4))
    g.add_player("h", "H")
    g.add_bot()
    g.add_bot()
    g.add_bot()
    g.begin()
    run(g, castle.TIME_LIMIT)
    assert g.result
    views_ok(g, g.players)


def test_castle_units_are_monsters_that_show_when_they_fight():
    # owner: "castle fight needs real towers and real monsters"
    for k, u in castle.UNITS.items():
        assert any(m in u["name"] for m in ("Orc", "Centaur", "Minotaur", "Goblin", "Archer", "Catapult", "Dragon", "Shaman", "Troll",
                                            "Harpy")), k
    g = castle.Game({"starting_gold": 600}, random.Random(4))
    g.add_player("h", "H")
    g.add_bot()
    g.add_bot()
    g.begin()
    fought = died = False
    for _ in range(int(240 * castle.TICK)):
        g.step(1 / castle.TICK)
        flat = g.view("h")["u"]  # 5 ints a unit (castle.py wire_units): code bit 1 = fighting (bit 0 = slowed)
        assert len(flat) == 5 * len(g.units)
        fought = fought or any(flat[i + 1] & 2 for i in range(0, len(flat), 5))
        for e in g.fx:
            if e.get("k") == "die":
                assert "id" in e
                died = True
        g.fx.clear()
        if fought and died:
            break
    assert fought and died


def test_castle_counters_hit_harder():
    m = castle.MATRIX
    assert m["magic"]["heavy"] > m["normal"]["heavy"]
    assert m["pierce"]["light"] > m["pierce"]["medium"]
    assert m["siege"]["fort"] > m["normal"]["fort"]


def test_bling_eight_tracks_of_twenty_levels_cost_more_and_everyone_sees_them():
    # owner: "grunt upgrades include: attack speed, move speed, armor, health, health regen rate, number of units,
    # attack damage, splash damage ... every upgrade should have, lets say 20 levels"
    assert set(bling.TRACKS) == {"atk_speed", "move_speed", "armor", "health", "regen", "count", "damage", "splash"}
    assert bling.MAX_LEVEL == 20
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    p = g.p["a"]
    for slot in bling.TRACKS:
        p["gold"] = 10 ** 9
        for lv in range(20):
            c = bling.cost(slot, lv)
            assert c > bling.cost(slot, lv - 1) if lv else True
            assert g.buy("a", slot)
        assert not g.buy("a", slot)  # 20 is the top
    s = g.stats("a")
    assert s["dmg"] == bling.GRUNT["dmg"] + 60 and s["count"] == bling.COUNT0 + 20 and s["splash_k"] > 0
    assert not g.buy("a", "lasers")
    assert g.view("b")["bases"][0]["lv"]["damage"] == 20  # everyone sees your bling


def test_bling_gold_trickles_in_and_kills_pay():
    # owner: "you get gold for upgrades as a distribution over time (passive) and you get gold from killing other
    # grunts and buildings"
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g0 = g.p["a"]["gold"]
    run(g, 10)
    assert g.p["a"]["gold"] >= g0 + 9 * bling.INCOME
    g.units.clear()
    g._spawn("b")
    (uid,) = list(g.units)
    before = g.p["a"]["gold"]
    g._damage(("u", uid), 10 ** 6, "a")
    assert uid not in g.units and g.p["a"]["gold"] == before + g.worth("b") and g.p["a"]["kills"] == 1
    g.p["b"]["gold"] = 1000
    bx, by = g.p["b"]["gx"] + 150, g.p["b"]["gy"]
    assert g.build("b", "tower", bx, by)
    (bid,) = list(g.builds)
    before = g.p["a"]["gold"]
    g._damage(("b", bid), 10 ** 6, "a")
    assert not g.builds and g.p["a"]["gold"] == before + bling.BUILDINGS["tower"]["bounty"]


def test_bling_barricades_and_towers_go_in_your_own_base_and_block():
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    a = g.p["a"]
    a["gold"] = 10 ** 6
    gx, gy = a["gx"], a["gy"]
    assert g.build("a", "barricade", gx + 150.5, gy + 120.25)
    assert not g.build("a", "barricade", gx + 160, gy + 125)  # on top of it
    assert not g.build("a", "tower", g.p["b"]["gx"], g.p["b"]["gy"] + 150)  # in someone else's base
    assert not g.build("a", "tower", gx, gy)  # on the Garage
    assert g.build("a", "tower", gx - 160.7, gy + 90.3)
    bar = next(b for b in g.builds.values() if b["kind"] == "barricade")
    rx, ry, rw, rh = bar["rect"]
    x, y = rx + rw / 2, ry - 30  # walk straight down through it
    for _ in range(60):
        y += 2
        for rect in g._obstacles():
            x, y, _ = bling.circle_rect_push(x, y, bling.R, rect)
    assert y < ry  # stopped at the barricade


def test_bling_buildings_are_125x_and_a_barricade_in_a_gate_leaves_a_path():
    # owner 2026-12-09: "the buildings should be about 25% larger" (collision grows with the drawing)
    assert (bling.BUILDINGS["tower"]["r"], bling.BUILDINGS["barricade"]["w"], bling.BUILDINGS["barricade"]["h"]) == (28, 112, 28)
    st = bling.Game({}, random.Random(1)).static()["buildings"]  # sent to the client for its placement ghost
    assert (st["tower"]["r"], st["barricade"]["w"], st["barricade"]["h"]) == (28, 112, 28)
    assert bling.GARAGE_R == 62.5 and bling.GARAGE_R + 16 + bling.R < bling.PLOT / 2 - bling.WALL  # spawn ring inside
    # one barricade across a plot gate still leaves a lane a grunt fits through (two can close it, as before)
    assert bling.GATE - bling.BUILDINGS["barricade"]["w"] >= 2 * bling.R + 20
    # a grunt held at a barricade's end is still within the smash check's reach of its centre
    half = bling.BUILDINGS["barricade"]["w"] / 2
    assert ((half + bling.R) ** 2 + (bling.BUILDINGS["barricade"]["h"] / 2 + bling.R) ** 2) ** 0.5 < 90


def test_bling_fog_of_war_hides_what_you_cant_see():
    # owner: "you will need to implement fog of war"
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g.units.clear()
    g._spawn("b")
    (uid,) = list(g.units)
    assert all(u[0] != uid for u in g.view("a")["units"])  # b's grunt at b's Garage: out of a's sight
    assert any(u[0] == uid for u in g.view("b")["units"])
    u = g.units[uid]
    u["x"], u["y"] = g.p["a"]["gx"] + 100, g.p["a"]["gy"]  # walks into a's base
    assert any(row[0] == uid for row in g.view("a")["units"])
    assert g.view(None)["fog"] is False  # watchers see everything


def test_bling_grid_of_walled_bases_and_grunts_route_through_the_gates():
    # owner: "the grid layout": walled plots with gates (positions stay continuous); 2 players: the pair layout
    g = bling.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g.units.clear()
    g._spawn("a")
    (uid,) = list(g.units)
    u = g.units[uid]
    tx, ty = g.p["b"]["gx"] + 0.37, g.p["b"]["gy"] - 0.81  # the next base over, through two walls
    g.p["a"]["rally"] = (tx, ty)
    for _ in range(int(60 * bling.TICK)):
        g._units(1 / bling.TICK)
        if uid not in g.units:
            break
        for (rx, ry, rw, rh) in g.map.walls:
            assert not (rx < u["x"] < rx + rw and ry < u["y"] < ry + rh)  # never inside a wall
        if dist_(u["x"], u["y"], tx, ty) < 80 or u["fight"]:
            break
    assert dist_(u["x"], u["y"], tx, ty) < 120 or u["fight"]


def dist_(x1, y1, x2, y2):
    return math.hypot(x1 - x2, y1 - y2)


def test_bling_bots_end_the_game():
    g = bling.Game({"time_limit": 4}, random.Random(7))
    g.add_player("h", "H")
    for _ in range(3):
        g.add_bot()
    g.begin()
    run(g, 4 * 60 + 5)
    assert g.result
    views_ok(g, g.p)
    assert sum(sum(p["lv"].values()) for p in g.p.values()) > 10  # the bots blinged


def test_bling_has_no_bouncer():
    # owner 2026-12-11: "the boss fight is not supposed to be there": no Bouncer in the view, the static or the rules
    g = bling.Game({}, random.Random(4))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    assert "boss" not in g.view("a") and "boss" not in g.view(None)
    assert "boss" not in json.dumps(g.static()).lower() and "middle" not in g.static()
    assert not hasattr(bling, "BOSS") and not hasattr(g, "boss") and not hasattr(g, "_boss")
    # no grunt targets anything at the old middle: a grunt parked in the empty middle of the map with nobody near finds nothing
    g.units.clear()
    g._spawn("a")
    (u,) = g.units.values()
    u["x"], u["y"] = g.map.size / 2, g.map.size / 2
    g._index()
    assert g._find(u) is None
    u["hold"] = True
    for _ in range(int(5 * bling.TICK)):
        g.step(1 / bling.TICK)
    assert u["id"] in g.units and u["hp"] == g.stats("a")["hp"] and not u["fight"]
    assert not any(e["k"] in ("smash", "boss_down") for e in g.fx)


def test_bling_last_two_garages_falling_together_is_a_draw():
    g = bling.Game({}, random.Random(4))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g._damage(("g", "a"), 10 ** 6, "b")
    g._damage(("g", "b"), 10 ** 6, "a")
    g.step(1 / bling.TICK)
    assert g.result == "Draw: the last Garages fell together"
    assert "Bouncer" not in g.result


def test_bling_late_joiner_watches():
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    assert not g.add_player("late", "Late")


# ---------------------------------------------------------------------------------------- escape games
@pytest.mark.parametrize("pack", [levels.ICE, levels.POLAR, levels.SUGAR])
def test_levels_are_well_formed(pack):
    import collections
    for L in pack:
        m = L["map"]
        assert sum(row.count("S") for row in m) == 1, L["name"]
        assert sum(row.count("E") for row in m) == 1, L["name"]
        assert set("".join(m)) <= set("#.mfu_SCEMTBKo*bgjr"), L["name"]
        start = next((c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch == "S")
        seen, q = {start}, collections.deque([start])
        tp = {tuple(a): tuple(b) for a, b in L.get("teleports", [])}
        while q:
            c, r = q.popleft()
            for n in [(c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)] + ([tp[(c, r)]] if (c, r) in tp else []):
                if 0 <= n[1] < len(m) and 0 <= n[0] < len(m[n[1]]) and m[n[1]][n[0]] not in "#r" and n not in seen:
                    seen.add(n)
                    q.append(n)
        for r, row in enumerate(m):
            for c, ch in enumerate(row):
                if ch in "EB*C":
                    assert (c, r) in seen, (L["name"], ch, c, r)


def _escape(module, **settings):
    g = module.Game(settings, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    return g


# the old single-screen tutorial, kept as a small test map (the real ice mazes are all big now)
BUNNY = {"name": "Bunny Slope", "enemies": [], "map": [
    "########################################", "#______.........................########",
    "#__S___.........................########", "#______.........................########",
    "#########################.......########", "#########################...____########",
    "#########################...__E_########", "########################################"]}


def _small_ice(g, lvl=BUNNY):
    from arcade.games import ice
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[lvl])
    g.level_i = 0
    g._load()
    return g


def test_ice_slides_and_snow_kills():
    from arcade.games import ice
    g = _small_ice(_escape(ice))
    a = g.players["a"]
    # put a on ice heading up into the snow wall
    a.x, a.y = 10 * escape.T + 16, 2 * escape.T + 16
    a.a = -1.5708
    a.ready = 0
    g.step(1 / 30)
    assert a.on_ice
    run(g, 1)
    assert not a.alive and a.body


def test_ice_touch_revives_and_all_dead_costs_a_continue():
    from arcade.games import ice
    g = _escape(ice)
    a, b = g.players["a"], g.players["b"]
    g._die(a, "test")
    b.x, b.y = a.body
    g.step(1 / 30)
    assert a.alive and b.saves == 1
    c0 = g.continues
    g.level_i = 1  # past the free warm-up level
    g._die(a, "test")
    g._die(b, "test")
    g.step(1 / 30)
    assert g.continues == c0 - 1 and a.alive and b.alive


def test_mirror_ice_turns_the_other_way():
    from arcade.games import ice
    g = _escape(ice)
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[{"name": "m", "enemies": [], "map": [
        "############", "#S_........#", "#__mmmmmmm_#", "#_________E#", "############"]}])
    g.level_i = 0
    g._load()
    a = g.players["a"]
    a.x, a.y = 5 * escape.T + 16, 2 * escape.T + 16  # mirror ice
    a.skates = True  # steering on mirror ice needs skates
    a.on_ice, a.a = True, 3.14159  # sliding left
    g.command("a", {"kx": 0, "ky": -1})  # ask for "up"
    g._move(a, 1 / 30)
    mirrored = a.a
    a.x, a.y, a.a = 5 * escape.T + 16, 1 * escape.T + 16, 3.14159  # normal ice
    g._move(a, 1 / 30)
    assert a.a > 3.14159 > mirrored  # normal ice turns one way, mirror ice the other


def test_exit_advances_level_and_last_exit_wins():
    from arcade.games import ice
    g = _escape(ice, start_level=len(levels.ICE))  # the last level
    a = g.players["a"]
    ex = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "E")
    a.x, a.y = (ex[0] + .5) * escape.T, (ex[1] + .5) * escape.T
    g.step(1 / 30)
    assert g.result and "escaped" in g.result


def test_polar_needs_boots_to_steer_and_checkpoint_revives():
    from arcade.games import polar
    g = _escape(polar)
    a, b = g.players["a"], g.players["b"]
    ic, ir = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "." and g.grid[r][c + 1] == ".")
    a.x, a.y, a.on_ice, a.a = ic * escape.T + 16, ir * escape.T + 16, True, 0.0
    g.command("a", {"kx": 0, "ky": 1})
    g._move(a, 1 / 30)
    assert a.a == 0.0  # no boots: no steering
    a.boots = True
    g._move(a, 1 / 30)
    assert a.a > 0
    g._die(b, "test")
    cp = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "C")
    a.x, a.y = (cp[0] + .5) * escape.T, (cp[1] + .5) * escape.T
    a.alive = True
    g._revives()
    assert b.alive


def test_ice_skates_steer_fast_ice_and_are_kept_forever():
    from arcade.games import ice
    g = _escape(ice)
    a = g.players["a"]
    assert any(ch == "K" for L in ice.PRESET.levels for row in L["map"] for ch in row)
    # skates lie on the start pad of the first level that needs them (mirror or fast ice), and every one after
    need = [i for i, L in enumerate(ice.PRESET.levels) if any(set(row) & set("fm") for row in L["map"])]
    assert any("K" in row for row in ice.PRESET.levels[need[0]]["map"])
    first_fast = next(i for i, L in enumerate(ice.PRESET.levels) if any("f" in row for row in L["map"]))
    g.level_i = first_fast
    g._load()
    fc, fr = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "f")
    a.x, a.y, a.on_ice, a.a, a.ready = (fc + .5) * escape.T, (fr + .5) * escape.T, True, 0.0, 0.0
    g.command("a", {"kx": 0, "ky": 1})
    g._move(a, 1 / 30)
    assert a.a == 0.0  # fast ice, no skates: you slide straight
    kc, kr = next(k for k, ch in g.items.items() if ch == "K")
    a.x, a.y = (kc + .5) * escape.T, (kr + .5) * escape.T
    g._pickups()
    assert a.skates and g.items.get((kc, kr)) == "K"  # picked up; still there for teammates
    a.x, a.y, a.on_ice, a.a = (fc + .5) * escape.T, (fr + .5) * escape.T, True, 0.0
    g._move(a, 1 / 30)
    assert a.a > 0  # now you can steer
    # black ice: no steering, even with skates
    first_black = next(i for i, L in enumerate(ice.PRESET.levels) if any("u" in row for row in L["map"]))
    uc, ur = next((c, r) for r, row in enumerate(ice.PRESET.levels[first_black]["map"]) for c, ch in enumerate(row) if ch == "u")
    g.level_i = first_black
    g._load()
    a.x, a.y, a.on_ice, a.a, a.ready = (uc + .5) * escape.T, (ur + .5) * escape.T, True, 0.0, 0.0
    g._move(a, 1 / 30)
    assert a.a == 0.0
    g._die(a, "test")
    g._respawn(a)
    assert a.skates  # kept after dying
    g.level_i += 1
    g._load()
    assert a.skates  # and on the next level
    assert any(pl.get("sk") for pl in g.view("a")["pl"])  # the client knows who has skates


def test_ice_boost_ice_only_straight_two_seconds_every_ten():
    from arcade.games import ice
    g = _small_ice(_escape(ice))
    a = g.players["a"]
    a.ready = 0
    g.command("a", {"boost": 1})
    assert a.boosted == 0 and a.boost_cd == 0  # on the start pad (ground): nothing, cooldown not spent
    ic, ir = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == ".")
    a.x, a.y, a.on_ice, a.a = (ic + 2.5) * escape.T, (ir + .5) * escape.T, True, 0.0
    x0 = a.x
    g._move(a, 0.1)
    plain = a.x - x0
    g.command("a", {"boost": 1})
    assert a.boosted == escape.BOOST_TIME and a.boost_cd == escape.BOOST_EVERY
    g.command("a", {"kx": 0, "ky": 1})
    x1 = a.x
    g._move(a, 0.1)
    assert a.a == 0.0  # no steering while boosted
    assert a.x - x1 > plain * 1.5  # faster
    g.command("a", {"boost": 1})
    assert a.boost_cd == escape.BOOST_EVERY  # still cooling down: no second boost
    for _ in range(int(2.1 / 0.1)):
        g._move(a, 0.1)
    assert a.boosted == 0
    g._move(a, 0.05)
    assert a.a > 0  # steering again


def _ice(mode="co-op", n=4, level=4):
    from arcade.games import ice
    g = ice.Game({"mode": mode, "start_level": level}, random.Random(1))
    for i in range(n):
        g.add_player("abcdefgh"[i], "ABCDEFGH"[i])
    g.begin()
    for p in g.players.values():
        p.ready = 0
    return g


def _put(g, p, ch):
    c, r = next((c, r) for r, row in enumerate(g.grid) for c, ch2 in enumerate(row) if ch2 == ch)
    p.x, p.y = (c + .5) * escape.T, (r + .5) * escape.T
    return c, r


def test_milestone_brings_teammates_and_is_the_respawn():
    g = _ice()
    a, b, c = g.players["a"], g.players["b"], g.players["c"]
    mc, mr = _put(g, a, "M")
    g._revives()
    assert g.milestone[0] == (mc, mr)
    assert abs(b.x - a.x) <= 1.5 * escape.T and abs(b.y - a.y) <= 1.5 * escape.T  # brought to the milestone
    g._die(c, "test")
    c.body = (a.x, a.y)  # a stands on c's body: c revives at the milestone (not at the body)
    g._revives()
    assert c.alive and abs(c.x - (mc + .5) * escape.T) <= 1.5 * escape.T


def test_race_teams_dont_revive_each_other_and_a_wiped_team_is_out():
    g = _ice("2 teams")
    a, b, c, d = (g.players[k] for k in "abcd")
    assert {a.team, b.team, c.team, d.team} == {0, 1} and a.team != b.team
    g._die(b, "test")
    b.body = (a.x, a.y)  # a is on the other team: no revive
    g._revives()
    assert not b.alive
    mate = next(p for p in (c, d) if p.team == b.team)
    g._die(mate, "test")
    g._team_wipes()
    assert b.team in g.out and not g.result
    _put(g, a, "E")
    g.step(1 / 30)
    assert g.wins.get(a.team) == 1 and g.level_i == 4  # a's team won the level; on to the next
    assert all(p.alive for p in g.players.values()) and not g.out


def test_free_for_all_no_revives_start_over_at_the_beginning():
    g = _ice("free for all", 3)
    a, b = g.players["a"], g.players["b"]
    assert len({p.team for p in g.players.values()}) == 3
    _put(g, a, "M")
    g._revives()
    assert not g.milestone  # no milestones in free for all
    g._die(b, "test")
    b.body = (a.x, a.y)
    g._revives()
    assert not b.alive
    for _ in range(40):
        g.step(1 / 30)
    assert b.alive  # started over
    sx, sy = g.starts[0]
    assert abs(b.x - (sx + .5) * escape.T) <= 1.5 * escape.T


def test_race_winner_after_the_last_level():
    g = _ice("2 teams", 2, level=len(levels.ICE))
    a, b = g.players["a"], g.players["b"]
    _put(g, a, "E")
    g.step(1 / 30)
    assert not g.result and g.finished == [a.team] and a.benched and not a.alive  # a's team watches; b's races on
    _put(g, b, "E")
    g.step(1 / 30)
    assert g.result == "Red team won the race with 2 points (Blue team 1)"


def test_race_joiner_goes_to_the_smallest_team():
    """Game-designer 6 (non-roster-locked): with 2 teams a drop-in joins the empty team, then they alternate."""
    g = _ice("2 teams", 1)
    g.add_player("b", "B")
    g.add_player("c", "C")
    assert [g.players[k].team for k in "abc"] == [0, 1, 0]


def test_a_lone_team_races_unscored_until_a_rival_joins():
    """Game-designer 6: no race scoring below 2 teams; the HUD says "Waiting for a rival" (view "wr")."""
    g = _ice("2 teams", 1)
    a = g.players["a"]
    assert g.waiting_rival() and g.view("a")["wr"] is True
    level = g.level_i
    _put(g, a, "E")
    g.step(1 / 30)
    assert not g.wins and not g.finished and g.level_i == level and not g.result  # nothing scored
    assert a.alive and not g.touching(a.x, a.y, "E")  # back to the start
    assert any(e["k"] == "practice" for e in g.fx)
    g._die(a, "test")
    g.step(1 / 30)
    assert a.alive and not g.out and not g.result  # a wipe isn't a loss either
    g.add_player("b", "B")  # a rival drops in: the race counts from now on
    b = g.players["b"]
    b.ready = 0
    assert b.team == 1 and not g.waiting_rival() and g.view("a")["wr"] is False
    _put(g, a, "E")
    g.step(1 / 30)
    assert g.finished == [a.team]


def test_co_op_never_waits_for_a_rival():
    assert not _ice("co-op", 1).waiting_rival()


def _race(mode, n, rw, level=4):
    from arcade.games import ice
    g = ice.Game({"mode": mode, "start_level": level, "race_win": rw}, random.Random(1))
    for i in range(n):
        g.add_player("abcdefgh"[i], "ABCDEFGH"[i])
    g.begin()
    for p in g.players.values():
        p.ready = 0
    return g


def test_finish_order_ranks_teams_and_the_slow_ones_get_a_minute():
    g = _race("3 teams", 3, "finish order")
    a, b, c = (g.players[k] for k in "abc")
    _put(g, b, "E")
    g.step(1 / 30)
    assert g.finished == [b.team] and g.close_in is not None and g.level_i == 3
    _put(g, a, "E")
    g.step(1 / 30)
    assert g.finished == [b.team, a.team] and g.level_i == 3  # c still has time
    c.x, c.y = _put(g, c, "S") and (c.x, c.y)
    for _ in range(int(escape.CLOSE_TIME * 30) + 5):
        g.step(1 / 30)
        if g.level_i != 3:
            break
    assert g.level_i == 4  # c's team ran out of time: next level, everyone back
    assert g.points == {b.team: 3, a.team: 2} and all(p.alive for p in g.players.values())
    assert g.view("a")["pts"] == {str(b.team): 3, str(a.team): 2} and g.view("a")["rw"] == "finish order"


def test_last_team_standing_wins_when_the_others_are_wiped():
    g = _race("2 teams", 4, "last standing")
    a, b, c, d = (g.players[k] for k in "abcd")
    g._die(b, "test")
    g._die(d, "test")  # b and d are the Blue team
    g.step(1 / 30)
    assert g.eliminated == [b.team]
    assert g.result == "Red team is the last team standing"


def test_last_one_standing_in_free_for_all_one_death_and_youre_out():
    g = _race("free for all", 3, "last standing")
    a, b, c = (g.players[k] for k in "abc")
    g._die(b, "test")
    for _ in range(60):
        g.step(1 / 30)
    assert not b.alive and b.benched and g.eliminated == [b.team] and not g.result  # no starting over
    _put(g, a, "E")
    g.step(1 / 30)
    assert g.level_i == 3  # c is still racing this level
    _put(g, c, "E")
    g.step(1 / 30)
    assert g.level_i == 4 and a.alive and c.alive and not b.alive and b.benched  # b stays out on the next level
    g._die(c, "test")
    g.step(1 / 30)
    assert g.result == "A is the last one standing"


def test_last_standing_survivors_of_the_final_level_rank_by_finish():
    g = _race("2 teams", 2, "last standing", level=len(levels.ICE))
    a, b = g.players["a"], g.players["b"]
    _put(g, b, "E")
    g.step(1 / 30)
    _put(g, a, "E")
    g.step(1 / 30)
    assert g.result == "Blue team won the race: first of the 2 still standing"


def test_ice_has_the_race_win_setting():
    keys = {s["key"]: s for s in catalog.GAMES["ice-shenanigans"].schema}
    assert keys["race_win"]["choices"] == ["finish order", "last standing"]


def test_teleporter_sends_you_to_its_pair_heading_the_same_way():
    from arcade.games import ice
    lvl = {"name": "tp", "map": ["#########", "#S_T#___#", "#___#_E_#", "#########"], "teleports": [[[3, 1], [5, 1]]],
           "enemies": []}
    g = _ice(n=1, level=1)
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[lvl])
    g.level_i = 0
    g._load()
    a = g.players["a"]
    a.ready, a.a = 0, 0.3
    _put(g, a, "T")
    g.step(1 / 30)
    assert (int(a.x // escape.T), int(a.y // escape.T)) == (5, 1) and a.a == 0.3
    assert g.view("a")["lvl"]["tp"] == [[[3, 1], [5, 1]]]
    assert not g.milestone  # a teleporter is not a milestone


def test_escape_map_is_sent_once_per_level():
    g = _ice(n=1, level=1)
    v = g.static_version
    assert "map" not in g.view("a")["lvl"] and g.view("a")["lvl"]["v"] == v
    assert g.static()["v"] == v and len(g.static()["map"]) == g.rows
    g._level_done(g.players["a"])
    assert g.static_version == v + 1 and g.view("a")["lvl"]["v"] == v + 1
    g.level_i = next(i for i, L in enumerate(levels.ICE) if L["ripples"])  # brief 2026-12-17: ripples from L8
    g._load()
    assert g.view("a")["lvl"]["rp"] == g.L["ripples"] and g.L["ripples"]  # big maps ripple


def test_respawn_freeze_stops_chain_deaths():
    from arcade.games import sugar
    from arcade.games.escape import T
    g = _escape(sugar)
    a = g.players["a"]
    # hold the key toward the nearest edge of the start pad (into the void)
    dirs = [(0, -1), (0, 1), (-1, 0), (1, 0)]
    def steps(d):
        k = 0
        while g.tile(a.x + d[0] * k * T / 2, a.y + d[1] * k * T / 2) != "#":
            k += 1
        return k
    kx, ky = min(dirs, key=steps)
    for pid in g.players:
        g.command(pid, {"kx": kx, "ky": ky})
    c0 = g.continues
    run(g, 1.2)
    assert all(p.alive for p in g.players.values()) and g.continues == c0
    run(g, 1.6)  # free at 1.5 s, walks off the pad, everyone respawns frozen again
    assert g.continues == c0  # level 1 is a free warm-up
    assert all(p.ready > 0 for p in g.players.values())  # ...but they did wipe and respawn frozen
    g.level_i = 1
    run(g, 3)
    assert g.continues < c0  # past the warm-up, a wipe costs a continue
    assert not g.result

def test_sugar_crash():
    from arcade.games import sugar
    g = _escape(sugar)
    a = g.players["a"]
    a.inv, a.ready = escape.BAD_TRIP, 0
    for _ in range(escape.BAD_TRIP):
        g.command("a", {"eat": 0})
    assert not a.alive


def test_shroom_world_is_about_shrooms_not_candy():
    """Owner: "this lollypop game is supposed to be shroom world... everything should be psychedelic"."""
    from arcade.games import sugar
    assert sugar.PRESET.name == "Shroom World"
    assert catalog.GAMES["sugar-rush"].name == "Shroom World"
    text = json.dumps(sugar.PRESET.levels).lower()
    for word in ("candy", "lollipop", "sugar", "clown", "teacup", "mime"):
        assert word not in text, word
    g = _escape(sugar)
    a = g.players["a"]
    a.inv, a.ready = escape.BAD_TRIP, 0
    g.fx.clear()
    for _ in range(escape.BAD_TRIP):
        g.command("a", {"eat": 0})
    assert not a.alive and any(e.get("why") == "bad trip: 3 shrooms active" for e in g.fx)


def test_escape_rooms_have_no_bots():
    from arcade.games import ice
    g = ice.Game({}, random.Random(1))
    assert g.add_bot() is None


def _monster_level(enemies):
    from arcade.games import ice
    lvl = {"name": "m", "map": ["############", "#S_________#", "#__________#", "#_________E#", "############"],
           "enemies": enemies}
    g = _ice(n=1, level=1)
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[lvl])
    g.level_i = 0
    g._load()
    a = g.players["a"]
    a.ready = 0
    return g, a


def test_goblins_trot_in_single_file():
    g, _ = _monster_level([{"type": "pack", "path": [[2, 2], [9, 2]], "n": 3, "gap": 0.9, "what": "a goblin"}])
    g._enemy_pos(g.enemies[0])
    pts = g.enemies[0]["pts"]
    assert len(pts) == 3
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        assert math.hypot(x1 - x0, y1 - y0) <= 0.9 * escape.T + 1


def test_troll_lunges_at_whoever_comes_close_then_goes_back():
    g, a = _monster_level([{"type": "guard", "c": [6, 2], "reach": 2.5, "size": 1.6, "what": "a troll"}])
    e = g.enemies[0]
    a.x, a.y = 1.5 * escape.T, 1.5 * escape.T  # far away
    for _ in range(10):
        g._enemy_pos(e)
    assert e["st"] == "idle" and (e["x"], e["y"]) == (6.5 * escape.T, 2.5 * escape.T)
    a.x, a.y = 8.5 * escape.T, 2.5 * escape.T  # two tiles away: it lunges
    g._enemy_pos(e)
    assert e["st"] == "lunge"
    for _ in range(60):
        g._enemy_pos(e)
    assert e["st"] in ("back", "idle") and e["x"] > 6.5 * escape.T - 1
    for _ in range(200):
        g._enemy_pos(e)
    assert (e["x"], e["y"]) == (6.5 * escape.T, 2.5 * escape.T)  # home again
    # a troll is big: it hits from further away than a wolf
    a.x, a.y = e["x"] + escape.R + escape.ENEMY_R + 5, e["y"]
    e["pts"] = [(e["x"], e["y"])]
    g._deaths(1 / 30)
    assert not a.alive


def test_centaur_charges_end_to_end_and_rests():
    g, _ = _monster_level([{"type": "charge", "a": [1, 2], "b": [10, 2], "rest": 1.0, "what": "a centaur"}])
    e = g.enemies[0]
    e["ph"] = 0
    xs = []
    for i in range(300):
        g.t = i / 30
        g._enemy_pos(e)
        xs.append(e["x"])
        assert e["y"] == 2.5 * escape.T  # a straight line
    assert min(xs) == 1.5 * escape.T and max(xs) == 10.5 * escape.T
    assert xs.count(10.5 * escape.T) >= 25  # it stops at the end before turning


def test_generated_levels_have_the_new_monsters():
    from arcade.games.levels import ICE
    kinds = {e["type"] for L in ICE for e in L["enemies"]}
    assert {"pack", "guard", "charge", "patrol"} <= kinds
    names = {e["what"] for L in ICE for e in L["enemies"]}
    assert {"a goblin", "a troll", "a centaur"} <= names


def test_ice_steering_turns_a_full_circle_inside_a_three_tile_lane():
    """Owner: "i should be able to do an entire circle within the lanes" (the corridors are 3 tiles wide)."""
    from arcade.games import ice
    open_ice = {"name": "Rink", "enemies": [], "map": ["#" * 24] + ["#_S" + "." * 20 + "#"] + ["#" + "." * 22 + "#"] * 14 + ["#" * 23 + "E"]}
    g = _small_ice(_escape(ice), open_ice)
    a = g.players["a"]
    a.x, a.y, a.a, a.ready = 12 * escape.T, 8 * escape.T, 0.0, 0
    g.step(1 / 30)
    a.on_ice = True
    a.tx = a.ty = None  # keep steering ahead of the heading (as if the keys swept round)
    xs, ys, turned, last = [], [], 0.0, a.a
    while turned < 2 * math.pi and len(xs) < 90:
        g.players["a"].kx, g.players["a"].ky = math.cos(a.a + 1.5), math.sin(a.a + 1.5)
        g.step(1 / 30)
        xs.append(a.x); ys.append(a.y)
        turned += a.a - last
        last = a.a
    assert a.alive
    width = max(max(xs) - min(xs), max(ys) - min(ys))
    assert width <= 3 * escape.T - 2 * escape.R, width  # the whole circle fits the lane, body and all
    assert len(xs) / 30 < 1.0  # and a full circle takes well under a second


def test_ice_turning_a_half_circle_takes_a_third_of_a_second():
    assert math.pi / escape.TURN < 0.4


def test_patrols_stop_at_each_end_facing_back_before_walking_back():
    """Owner: a pacing wolf turns around in ~5 frames and doesn't run the other way until it has."""
    pts = [[0, 0], [4, 0]]
    total, pause = 4 * escape.T, 20.0
    along = escape.EscapeGame._along
    x0, _, f0 = along(pts, total - 10, pause)
    assert f0 == pytest.approx(0.0)  # walking +x
    xa, _, fa = along(pts, total + 1, pause)
    xb, _, fb = along(pts, total + pause - 1, pause)
    assert xa == xb == pytest.approx((4 + .5) * escape.T)  # standing at the end through the pause
    assert abs(abs(fa) - math.pi) < 1e-9 and abs(abs(fb) - math.pi) < 1e-9  # already facing back
    xc, _, fc = along(pts, total + pause + 10, pause)
    assert xc < xb and abs(abs(fc) - math.pi) < 1e-9  # then walks back
    xd, _, fd = along(pts, 2 * total + pause + 1, pause)
    assert xd == pytest.approx(.5 * escape.T) and fd == pytest.approx(0.0)  # at the start: paused, facing out again


def test_patrol_views_carry_each_monsters_facing():
    from arcade.games import ice
    g = _escape(ice)
    g.step(1 / 30)
    v = g.view("a")
    walkers = [e for e in v["en"] if e["k"] in ("patrol", "pack")]
    assert walkers and all(len(e["f"]) == len(e["p"]) for e in walkers)


def test_chonk_nobody_walks_over_the_river_and_the_hooked_stay_stuck():
    """Owner: people were going over the river on their own; only a hook takes you over, then you're stuck there."""
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B")
    g.begin()
    a, b = g.chonks["a"], g.chonks["b"]
    a.shield = b.shield = 0
    a.x, a.y = chonk.RIVER_L - 100, 450.0
    a.mx, a.my = 1, 0
    for _ in range(120):
        g.step(1 / 30)
    assert a.x <= chonk.RIVER_L - a.r  # walked to the water's edge and no further
    # b, hooked over to the left bank, can't walk home
    b.x, b.y = chonk.RIVER_L - 120, 200.0
    b.mx, b.my = 1, 0
    for _ in range(120):
        g.step(1 / 30)
    assert b.alive and b.x <= chonk.RIVER_L - b.r


def test_chonk_a_hooked_enemy_lands_on_the_bank_not_in_the_river():
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B")
    g.begin()
    a, b = g.chonks["a"], g.chonks["b"]
    a.x, a.y, b.x, b.y = chonk.RIVER_L - a.r, 450.0, chonk.RIVER_R + 100, 450.0  # a right at the water's edge
    b.shield = 0
    h = {"cargo": "b"}
    g._land(h, a)
    assert b.x <= chonk.RIVER_L - b.r


def test_chonk_fog_hides_the_enemy_bank_and_their_hooks():
    """Owner Q2 (inventory step 4): the enemy bank is fogged; only a teammate standing on it, a team hook's tip or a
    Flare lifts it. Your own bank and the river are always in full view, watchers see everything, and the reveal is the
    team's, so the dead still see what their team reveals. (Detailed rules: test_chonk_step4.py.)"""
    g = chonk.Game({}, random.Random(2))
    g.add_player("a", "A"); g.add_player("b", "B"); g.add_player("c", "C")
    g.begin()
    a, b, c = g.chonks["a"], g.chonks["b"], g.chonks["c"]
    assert (a.team, b.team, c.team) == (0, 1, 0)
    a.x, a.y = chonk.RIVER_L - 10, 100  # a on its own (left) bank, looking across the river
    b.x, b.y = chonk.RIVER_R + 100, 100  # on its own bank: in a's fog
    c.x, c.y = chonk.W - 60, chonk.H - 60  # a's teammate, stranded far down the enemy bank
    ids = lambda v: {ch["id"] for ch in v["chonks"]}
    assert "b" not in ids(g.view("a")) and "c" in ids(g.view("a"))  # teammates always seen
    assert {"a", "b", "c"} <= ids(g.view("watcher"))  # watchers see all
    g.hooks.append({"id": 99, "o": "b", "x": b.x, "y": b.y, "r": 13})
    assert not [h for h in g.view("a")["hooks"] if h["o"] == "b"]
    g.hooks.clear()
    b.x, b.y = c.x - 100, c.y  # next to the stranded teammate: in its reveal circle
    g._fog_v += 1
    assert "b" in ids(g.view("a"))
    a.alive = False  # dead: the team's reveals still show
    assert "b" in ids(g.view("a"))
    a.alive = True
    b.x, b.y = chonk.RIVER_R - 100, 100  # wading in the river: always in view
    g._fog_v += 1
    assert "b" in ids(g.view("a"))
    b.x, b.y = 200, 500  # hooked over onto a's bank: a's own bank is always in full view
    assert chonk.bank_of(b.x) == 0 and "b" in ids(g.view("a"))


def test_every_ice_enemy_is_shown_where_it_is():
    # owner: "you have an invisible troll ... nothing invisible should kill a person"
    from arcade.games import ice, polar, sugar
    for cls, slug_levels in ((ice.Game, levels.ICE), (polar.Game, levels.POLAR), (sugar.Game, levels.SUGAR)):
        for i, lv in enumerate(slug_levels):
            g = cls({"start_level": i + 1}, random.Random(1))
            g.add_player("a", "A")
            g.begin()
            for _ in range(5):
                g.step(1 / g.TICK)
            en = g.view("a")["en"]
            assert len(en) == len(g.enemies)
            for e, row in zip(g.enemies, en):
                assert row["p"], (lv["name"], e["type"])  # every enemy has a position on screen
                if e["type"] == "guard":
                    assert row["r"] > 0 and len(row["h"]) == 2


# ---------------------------------------------------------------------------------------- Shroom World obstacles
def _walkable(m, c, r):
    return 0 <= r < len(m) and 0 <= c < len(m[r]) and m[r][c] != "#"


def test_shroom_world_levels_big_scrolling_safe_checkpoints_one_hard_shroom():
    # owner: "this isn't a 1-screen map. its a 20-screen size map that must scroll ... 3 minute minimum per level, 7
    # minute maximum"; "the checkpoints are safe areas with bricks"; "there is 1 mushroom per level and it's difficult to
    # get to"; "every level should have obstacles - ... timing for explosions and pacing monsters"
    from arcade.games import shroomgen
    for L in levels.SUGAR:
        m = L["map"]
        assert len(m[0]) * len(m) / (32 * 19.2) >= 20, L["name"]
        shrooms = [(c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch in "o*"]
        # step 6 (f87a6e1c, 4839bf62): shrooms sit on optional side paths; 2026-12-17 (e3f64fa9 "precisely 1 shroom
        # per level"): one risky side path, its one shroom at the end
        assert sorted(shrooms) == sorted(tuple(b["tiles"][-1]) for b in L["branches"]), L["name"]
        assert len(shrooms) == 1, (L["name"], shrooms)
        kinds = [e["type"] for e in L["enemies"]]
        assert len(kinds) >= 18  # obstacles everywhere: mutants from level 1, archers' volleys from level 2
        assert len(L["bands"]) >= 3  # safe brick checkpoints, right across the road
        marks = [(c, r) for r, row in enumerate(m) for c, ch in enumerate(row) if ch in "SCE"]
        for e in L["enemies"]:
            if e["type"] == "boom":  # never on a safe band, the start or the exit
                assert all(math.hypot(c - e["c"][0], r - e["c"][1]) > e["radius"] + 0.5 for c, r in marks), (L["name"], e)
    assert {"boom"} <= {e["type"] for L in levels.SUGAR[1:] for e in L["enemies"]}
    for seed, name, hint, lv, first in (levels.SHROOM_LEVELS[0], levels.SHROOM_LEVELS[-1]):
        _, st = shroomgen.generate(seed, name, hint, lv, first=first)
        assert shroomgen.MIN_TIME <= st["time"] <= shroomgen.MAX_TIME


def test_shroom_world_level_one_monsters_walk_far_off_the_path():
    # owner: "the monsters need to have a much bigger path for level 1. they must walk clear off the path and give the
    # player a long window to walk by. on later levels, it will be shorter in places"
    def offs(L):
        return [e["off"] for e in L["enemies"] if e["type"] == "patrol" and "off" in e]
    first, last = offs(levels.SUGAR[0]), offs(levels.SUGAR[-1]) or [0]
    assert first and sum(first) / len(first) >= 5  # far out into the void on level 1
    assert sum(last) / len(last) < sum(first) / len(first)  # shorter later
    L = levels.SUGAR[0]
    for e in L["enemies"]:
        if e["type"] == "patrol":
            (x0, y0), (x1, y1) = e["path"]
            ends = [L["map"][y][x] for x, y in ((x0, y0), (x1, y1))]
            assert ends == ["#", "#"]  # both ends of the round are out in the void, clear of the path


def test_shroom_world_checkpoints_are_safe():
    # owner: "the checkpoints are safe areas with bricks that no monsters can attack you on"
    from arcade.games import sugar
    from arcade.games.escape import T
    g = _escape(sugar)
    a = g.players["a"]
    a.ready = 0
    (cc, cr) = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "C")
    a.x, a.y = (cc + .5) * T, (cr + .5) * T
    g.enemies = [{"type": "chase", "zone": [cc - 2, cr - 2, cc + 2, cr + 2], "x": a.x, "y": a.y, "pts": [(a.x, a.y)], "what": "a necromancer"},
                 {"type": "boom", "c": [cc, cr], "radius": 2, "x": a.x, "y": a.y, "live": True, "pts": [(a.x, a.y)], "what": "a volley of arrows"}]
    g._deaths(1 / 30)
    assert a.alive  # right on top of them, on the bricks: safe
    (pc, pr) = min(((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "_"),
                   key=lambda t: abs(t[0] - cc) + abs(t[1] - cr))  # the path right next to the pad
    a.x, a.y = (pc + .5) * T, (pr + .5) * T
    g.enemies[0]["pts"] = [(a.x, a.y)]
    g._deaths(1 / 30)
    assert not a.alive  # off the bricks the same monster gets you

def _shroom(level=1):
    from arcade.games import sugar
    g = sugar.Game({"start_level": level}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    return g


def test_puffballs_swell_then_blast_only_inside_their_ring():
    g = _shroom(2)  # archers arrive on level 2
    e = next(e for e in g.enemies if e["type"] == "boom")
    g.enemies = [e]  # just this volley (the big maps put other monsters nearby)
    a = g.players["a"]
    a.ready = 0
    every, blast = e["every"], 0.35
    e["ph"] = 0.0
    g.t = every - blast - e.get("fuse", 1.5) / 2  # halfway through the fuse
    g._enemy_pos(e)
    row = next(r for r, x in zip(g.view("a")["en"], g.enemies) if x is e)
    assert not row["bl"] and 0.4 < row["fz"] < 0.6 and row["r"] == e["radius"] * 32 and row["p"]
    a.x, a.y = e["x"], e["y"]  # standing right on it while it only swells: safe
    g._deaths(1 / 30)
    assert a.alive
    g.fx.clear()
    g.t = every - blast / 2
    g._enemy_pos(e)
    assert e["live"] and any(f["k"] == "boom" for f in g.fx)
    # the blast says who loosed it, so the client plays arrows, not an explosion (owner feedback 7d016fc3)
    assert next(f for f in g.fx if f["k"] == "boom")["by"] == e.get("by", "archer")
    # step out along the path (the paths are 3 tiles wide: sideways is the void)
    out = e["radius"] * 32 + 9 + 4
    dx, dy = next((dx, dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if g.tile(e["x"] + dx * out, e["y"] + dy * out) != "#")
    a.x, a.y = e["x"] + dx * out, e["y"] + dy * out  # just outside the ring
    g._deaths(1 / 30)
    assert a.alive
    a.x, a.y = e["x"] + dx * e["radius"] * 32, e["y"] + dy * e["radius"] * 32  # inside the ring
    g._deaths(1 / 30)
    assert not a.alive


def test_the_shadow_roams_when_nobody_is_in_its_room():
    # owner: "the walking ghost thing blocks the path forever. it needs to roam around randomly when it's not tracking
    # someone (pick a random point on a circle in front of them and walk that way unless its into a wall)"
    from arcade.games.escape import T
    lvl = next(i for i, L in enumerate(levels.SUGAR) if any(x["type"] == "chase" for x in L["enemies"]))
    g = _shroom(lvl + 1)  # a level with a necromancer
    e = next(e for e in g.enemies if e["type"] == "chase")
    a = g.players["a"]
    a.x, a.y = 2.5 * T, 2.5 * T  # at the start, outside every shadow's room
    seen = set()
    for _ in range(30 * 20):
        g._enemy_pos(e)
        assert g.tile(e["x"], e["y"]) != "#"  # never walks into a wall
        seen.add((int(e["x"] // T), int(e["y"] // T)))
    assert len(seen) >= 6  # it got around, it didn't stand still
    # and it walks ahead of itself: each new hop is within 60 degrees of its heading while there's room
    turns = []
    for _ in range(200):
        h0, wt0 = e.get("hd"), e.get("wt")
        g._enemy_pos(e)
        if e.get("wt") != wt0 and h0 is not None and e.get("wt"):
            d = math.atan2(e["wt"][1] - e["y"], e["wt"][0] - e["x"])
            turns.append(abs((d - h0 + math.pi) % (2 * math.pi) - math.pi))
    assert turns and sum(t <= math.pi / 3 + 0.2 for t in turns) / len(turns) > 0.6


def test_the_shadow_still_hunts_whoever_walks_into_its_room():
    from arcade.games.escape import T
    lvl, e = next((i, x) for i, L in enumerate(levels.SUGAR) for x in L["enemies"] if x["type"] == "chase")
    g = _shroom(lvl + 1)
    e = next(x for x in g.enemies if x["type"] == "chase")
    a = g.players["a"]
    c0, r0, c1, r1 = e["zone"]
    a.x, a.y = (c1 + .5) * T, (r1 + .5) * T
    e["x"], e["y"] = (c0 + .5) * T, (r0 + .5) * T
    d0 = math.hypot(a.x - e["x"], a.y - e["y"])
    for _ in range(30):
        g._enemy_pos(e)
    assert math.hypot(a.x - e["x"], a.y - e["y"]) < d0 - 20

def test_castle_buildings_snap_to_the_slot_grid():
    # owner 2026-12-11: "snap all towers to a grid so they are easier to place efficiently" (Castle Squabble only;
    # supersedes "none of the games should be on a grid system" there: docs/arcade/castle-squabble.md step 1)
    g = castle.Game({"starting_gold": 1000}, random.Random(1))
    g.add_player("a", "A")
    x0, y0 = castle.zone_x0(0) + castle.FOOT, castle.ZONE_Y + castle.FOOT
    assert g.build("a", "barracks", x0 + 17.3, y0 + 31.7)
    b = next(iter(g.buildings.values()))
    assert (b["x"], b["y"]) == (x0, y0)  # on the slot's centre
    assert not g.build("a", "barracks", x0 - 20, y0 + 10)  # the same slot
    assert g.build("a", "barracks", x0 + castle.CELL - 20, y0 + 10)  # the next slot
    g.command("a", {"act": "build", "kind": "range", "x": x0 + 200.5, "y": y0 + 300.25})
    assert any((b["x"], b["y"]) == castle.cell_center(0, 3, 4) for b in g.buildings.values())


# ---------------------------------------------------------------------------------------- no grid
def test_positions_between_tiles_touch_both_tiles():
    # owner: "it is not a grid. a player can be at locations that are tiny fractions between 2 tiles. a valid location
    # is both (1,2) and (1.0293, 1.98382). none of the games should be on a grid system"
    from arcade.games import sugar
    from arcade.games.escape import R, T
    g = _escape(sugar)
    (ec, er), = [(c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "E"]
    # centre just left of the exit tile, body overlapping it by a hair: that counts (it used to need the centre inside)
    x, y = ec * T - R + 0.5, (er + 0.5) * T
    assert g.tile(x, y) != "E" and g.touching(x, y, "E") == [(ec, er)]
    assert g.touching(ec * T - R - 0.5, y, "E") == []  # a hair further: not touching
    # across a corner: touches all the tiles it overlaps, nearest first
    hits = g.touching(ec * T + 0.0293 * T, er * T - 0.0162 * T, None)
    assert (ec, er) in hits and len(hits) >= 2


def test_reaching_the_exit_from_between_tiles_clears_the_level():
    from arcade.games import sugar
    from arcade.games.escape import R, T
    g = _escape(sugar)
    (ec, er), = [(c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "E"]
    a = g.players["a"]
    a.ready = 0
    a.x, a.y = ec * T - R + 1.37, (er + 0.5) * T + 3.21  # just off the exit's left edge, overlapping it
    assert g.tile(a.x, a.y) != "E"
    lvl = g.level_i
    for _ in range(3):
        g.step(1 / g.TICK)
    assert g.level_i == lvl + 1 or g.result


def test_items_are_grabbed_by_touch_not_by_cell():
    from arcade.games import sugar
    from arcade.games.escape import ITEM_R, R, T
    g = _escape(sugar)
    a = g.players["a"]
    key = next(k for k, ch in g.items.items() if ch == "o")
    cx, cy = (key[0] + .5) * T, (key[1] + .5) * T
    a.x, a.y = cx + R + ITEM_R - 0.5, cy + 0.37  # from the next tile over, just touching it
    assert (int(a.x // T), int(a.y // T)) != key
    g._pickups()
    assert key not in g.items


def test_a_body_lies_where_it_fell_when_that_is_safe():
    from arcade.games import sugar
    from arcade.games.escape import T
    g = _escape(sugar)
    a = g.players["a"]
    x, y = a.x + 3.7, a.y - 2.9
    assert g._safe_near(x, y) == (x, y)  # no snapping to a tile centre
    k = 0
    while g.tile(a.x + k * T / 4, a.y) != "#":
        k += 1
    sx, sy = g._safe_near(a.x + (k + 2) * T / 4, a.y)  # just off the path: the nearest safe point, wherever on its tile
    assert g.tile(sx, sy) != "#"

def test_every_maze_game_revives_when_an_ally_walks_over_the_body():
    # owner: "all maze games are multiplayer and players revive when allies walk over their corpse. in shroom world, they
    # revive in place (not sent back to a checkpoint)"
    from arcade.games import ice, polar, sugar
    for mod in (ice, polar, sugar):
        assert mod.PRESET.revive_touch, mod.PRESET.name
    g = _escape(sugar)
    a, b = g.players["a"], g.players["b"]
    a.ready = b.ready = 0
    b.x, b.y = b.x + 5.3, b.y + 2.1  # dies somewhere safe, between tiles
    spot = (b.x, b.y)
    g._die(b, "test")
    assert b.body == spot
    a.x, a.y = spot[0] + 6, spot[1]
    g._revives()
    assert b.alive and (b.x, b.y) == spot  # right where they fell, no checkpoint trip


def test_castle_centaurs_kick_in_melee():
    # owner: "in castle fight, they are attacking as ranged but they are very much melee"; "they are supposed to kick"
    spec = castle.UNITS["archer"]
    assert spec["range"] <= 40 and "Javelin" not in spec["name"]
    g = castle.Game({}, random.Random(1))
    g.add_player("a", "A")
    u = {"id": 1, "kind": "archer", "team": 0, "owner": "a", "x": 500.0, "y": 400.0, "tgt": ("u", 2)}
    g.fx.clear()
    g._attack(u, spec, (520.0, 400.0, 10))
    assert any(e["k"] == "swing" for e in g.fx) and not any(e["k"] == "shot" for e in g.fx)


def test_castle_fliers_melee_cant_hit_air_ranged_can():
    # owner: "castle fight needs 2 types of flying characters ... one will be optimized to kill ground (splash), one will
    # be optimized to kill air. melee ground units cant attack air units but ranged ground units can"
    U = castle.UNITS
    fliers = [k for k, s in U.items() if s.get("fly")]
    assert sorted(fliers) == ["drake", "wyrm"]
    # owner 2026-12-10 (brief "Roster"): the Fire Dragon hits land only, the Gargoyle air only
    assert U["drake"]["splash"] > 0 and U["drake"]["hits"] == ("ground",)
    assert U["wyrm"]["vs_air"] > 1 and U["wyrm"]["hits"] == ("air",)
    assert {b["unit"] for b in castle.BUILDINGS.values()} >= {"drake", "wyrm"}
    for k, s in U.items():
        if not s.get("fly"):
            assert castle.can_hit(s, "drake") == (s["range"] > castle.MELEE and k != "catapult"), k
    assert not castle.can_hit(U["footman"], "wyrm") and castle.can_hit(U["wizard"], "wyrm")
    g = castle.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    orc = {"id": 1, "kind": "footman", "team": 0, "owner": "a", "x": castle.W / 2, "y": 400.0}
    dragon = {"id": 2, "kind": "drake", "team": 1, "owner": "b", "x": castle.W / 2 + 10, "y": 400.0}
    g.units = {1: dict(orc), 2: dict(dragon)}
    g._index()
    tgt = g._find_target(g.units[1])
    assert tgt is None or tgt[0] != "u"  # the orc can't pick the dragon above it
    assert g._find_target(g.units[2]) == ("u", 1)  # the dragon can hit the orc


def test_bling_select_some_grunts_and_move_only_them():
    # owner: "i need to be able to select some units and move them without moving others" (in Bling My Grunt)
    g = bling.Game({}, random.Random(3))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g.units.clear()
    for _ in range(4):
        g._spawn("a")
    ids = sorted(g.units)
    a = g.p["a"]
    spot = (a["gx"] - 150.0, a["gy"] - 150.0)
    g.command("a", {"act": "order", "ids": ids[:2], "x": spot[0], "y": spot[1]})
    g.command("b", {"act": "order", "ids": ids[2:], "x": 0, "y": 0})  # not b's grunts: ignored
    for _ in range(int(12 * bling.TICK)):
        g._units(1 / bling.TICK)
    yard = a["rally"]
    for uid in ids[:2]:
        u = g.units[uid]
        assert math.hypot(u["x"] - spot[0], u["y"] - spot[1]) < 60  # went where they were sent
    for uid in ids[2:]:
        u = g.units[uid]
        assert math.hypot(u["x"] - yard[0], u["y"] - yard[1]) < 60  # the others stayed with the rally point
    assert [r[6] for r in g.view("a")["units"] if r[0] in ids[:2]] == [1, 1]
    g.command("a", {"act": "release", "ids": ids[:2]})
    assert all(g.units[i]["route"] == [] for i in ids[:2])


def test_bounty_cloaked_hunters_cant_be_stabbed_and_cloak_is_short():
    # owner: "you shouldnt be able to attack someone that is cloaked. but cloak lasts for only a few seconds"
    assert bounty.CLOAK_TIME <= 3.0
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.shield = b.shield = 0
    a.x, a.y, b.x, b.y = 300.0, 600.0, 300.0 + bounty.STAB_REACH - 10, 600.0
    g.command("b", {"mx": 0, "my": 0, "ax": 0, "ay": 600, "act": "cloak"})
    g.step(1 / 30)
    assert b.cloak > 0
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": b.y, "act": "fire"})
    g.step(1 / 30)
    assert b.hp == bounty.HP  # the stab went right through
    run(g, bounty.CLOAK_TIME + 0.2)
    assert b.cloak <= 0
    b.x, b.y = a.x + bounty.STAB_REACH - 10, a.y  # (cloaked, b may have drifted)
    a.cd["fire"], a.root = 0, 0
    g.command("a", {"mx": 0, "my": 0, "ax": b.x, "ay": b.y, "act": "fire"})
    g.step(1 / 30)
    assert b.hp == bounty.HP - bounty.DAGGER_DMG  # visible again: hit


def test_bounty_fog_of_war_walls_and_distance_hide_hunters():
    # owner: "assassins needs fog of war"
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    a, b = g.hunters["a"], g.hunters["b"]
    a.x, a.y, b.x, b.y = 300.0, 300.0, 330.0, 300.0
    assert any(h["id"] == "b" for h in g.view("a")["hunters"])
    b.x, b.y = 300.0 + bounty.SIGHT + 50, 300.0  # too far
    assert all(h["id"] != "b" for h in g.view("a")["hunters"])
    wx, wy, ww, wh = bounty.WALLS[0]  # behind a wall
    a.x, a.y = wx - 40.0, wy + wh / 2
    b.x, b.y = wx + ww + 40.0, wy + wh / 2
    assert all(h["id"] != "b" for h in g.view("a")["hunters"])
    assert any(h["id"] == "a" for h in g.view("a")["hunters"])  # you always see yourself
    assert len(g.view(None)["hunters"]) == 2  # watchers see everything


def test_castle_units_defend_their_castle_before_marching_on():
    # owner: "the monsters should walk to defend your castle before they go on to the other side"
    g = castle.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    home = castle.CASTLE_X[0]
    g.units = {
        # a fresh unit from the build area behind the castle (owner 2026-12-11: never backwards, so only a unit that
        # still has the raider ahead of it goes to defend)
        1: {"id": 1, "kind": "footman", "team": 0, "owner": "a", "x": home - 300.0, "y": castle.CASTLE_Y + 150, "hp": 260, "max": 260, "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0},
        2: {"id": 2, "kind": "raider", "team": 1, "owner": "b", "x": home + 80.0, "y": castle.CASTLE_Y - 200, "hp": 160, "max": 160, "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0},
    }
    g._index()
    assert g._find_target(g.units[1]) == ("u", 2)  # far beyond its aggro, but at our castle: go defend
    g.units[2]["x"] = castle.W / 2 + 300  # the raider out on their side: march on as usual
    g._index()
    assert g._find_target(g.units[1]) != ("u", 2)


def test_castle_dragons_breathe_on_ground_units():
    # owner: "i don't think the dragons are attacking ground units. neither the red nor the blue are breathing anything"
    for kind, breath in (("drake", "fire"),):  # the Gargoyle (wyrm) is melee and air-only: no breath, no frost
        g = castle.Game({}, random.Random(1))
        g.add_player("a", "A")
        g.add_player("b", "B")
        g.units = {
            1: {"id": 1, "kind": kind, "team": 0, "owner": "a", "x": 1000.0, "y": 400.0, "hp": 500.0, "max": 500.0, "cd": 0.0, "tgt": None, "retarget": 0.0, "lane": 0.0},
            2: {"id": 2, "kind": "footman", "team": 1, "owner": "b", "x": 1060.0, "y": 400.0, "hp": 260.0, "max": 260.0, "cd": 5.0, "tgt": None, "retarget": 9.0, "lane": 0.0},
        }
        g.fx.clear()
        for _ in range(int(3 * castle.TICK)):
            g._index()
            g._units(1 / castle.TICK)
        foe = g.units.get(2)
        assert foe is None or foe["hp"] < 260, kind
        assert any(e["k"] == "shot" and e.get("a") == breath for e in g.fx), kind


def test_castle_seats_are_the_lineups_and_nothing_fills_them():
    # owner 2026-12-19 (0a5e6e7b): "filling with bots doesn't match other games. i need to assign bots to seats / we
    # are limited to 2 people per game": the lobby's seat grid seats players and bots (room._seat_lineup); begin()
    # adds no one, uneven sides stay as seated, up to 5 a side; an old `seats` setting is ignored
    def seats(g):
        return [(sum(1 for q, p in g.players.items() if p["team"] == t and q not in g.bots),
                 sum(1 for q, p in g.players.items() if p["team"] == t and q in g.bots)) for t in (0, 1)]

    for settings, humans, bots, want in [
        ({}, [0], [1], [(1, 0), (0, 1)]),
        ({}, [0, 0, 0], [1], [(3, 0), (0, 1)]),  # 3 v 1: the host's choice, no compensation
        ({}, [0, 0, 1, 1, 1], [0, 0, 0, 1, 1], [(2, 3), (3, 2)]),  # 10 in all (no 2-player cap)
        ({"seats": 2}, [0, 1, 1], [], [(1, 0), (2, 0)]),  # an older room's `seats`: ignored
        ({}, [], [0, 1, 1], [(0, 1), (0, 2)]),  # Watch bots: the bots the host seated
    ]:
        g = castle.Game(settings, random.Random(1))
        for i, side in enumerate(humans):
            assert g.seat(f"p{i}", f"P{i}", side)
        for side in bots:
            assert g.add_bot(side)
        g.begin()
        assert seats(g) == want, (settings, humans, bots)
        for p in g.players.values():
            assert p["gold"] == g.start_gold  # no compensation for the smaller side
        assert g.castle == [castle.CASTLE_HP, castle.CASTLE_HP]
    g = castle.Game({}, random.Random(1))
    for i in range(5):
        assert g.add_bot(0)
    assert g.add_bot(0) is None and g.seat("late", "Late", 0) is False  # 5 a side
    run(g, 5)


def test_bling_grunts_defend_their_whole_base_and_new_grunts_rally():
    # owner: "spawned units automatically rally to a point. the perception radius needs to increase so they will
    # auto-attack stuff in their base"
    g = bling.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g.units.clear()
    a = g.p["a"]
    px, py, pw, ph = g.plot_rect("a")
    g._spawn("a")
    g._spawn("b")
    mine, raider = (u for u in g.units.values())
    mine["x"], mine["y"] = px + 60, py + 60
    raider["x"], raider["y"] = px + pw - 60, py + ph - 60  # far across the yard, way past any aggro
    g._index()
    assert g._find(mine) == ("u", raider["id"])
    g.units.clear()
    a["rally"] = (px + 120.0, py + ph - 120.0)
    g._spawn("a")
    (u,) = g.units.values()
    for _ in range(int(15 * bling.TICK)):
        g._units(1 / bling.TICK)
    assert math.hypot(u["x"] - a["rally"][0], u["y"] - a["rally"][1]) < 60  # a new grunt walks to the rally point


def test_level_one_troll_is_fair():
    # owner: "the troll on the grass in ice shenanigans is impossible. dial down the difficulty. its level 1 man"
    # (since step 11 walking paths are rare, so level 1 may have no troll at all: any troll a gentle level (hard 0) can
    # roll is the fair one)
    from arcade.games import ice, icegen
    rng = random.Random(3)
    trolls = [e for _ in range(200) for e in icegen._monsters([(5, 5), (6, 5), (7, 5)], (1, 0), "g", rng, 0.0)
              if e["type"] == "guard"]
    assert trolls
    for e in trolls:
        assert e["reach"] <= 1.5 and e["windup"] >= 0.5
    for e in levels.ICE[0]["enemies"]:
        if e["type"] == "guard":
            assert e["reach"] <= 1.5 and e["windup"] >= 0.5 and 260 * e["speed"] <= escape.WALK * 1.15
    hard = [e for e in levels.ICE[-1]["enemies"] if e["type"] == "guard"]
    assert hard and all(e["reach"] > trolls[0]["reach"] for e in hard)  # still nasty later on
    # it rears up first: a player who keeps walking gets past
    first = next(i for i, L in enumerate(levels.ICE) if any(e["type"] == "guard" for e in L["enemies"]))
    g = ice.Game({"start_level": first + 1}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    e = next(x for x in g.enemies if x["type"] == "guard")
    a = g.players["a"]
    a.ready = 0
    from arcade.games.escape import T
    hx, hy = (e["c"][0] + .5) * T, (e["c"][1] + .5) * T
    a.x, a.y = hx + T * 1.2, hy
    g._enemy_pos(e)
    assert e["st"] == "windup"
    assert g.view("a")["en"][g.enemies.index(e)]["wu"] is True


def test_maze_games_have_a_max_players_setting():
    # owner: "the maze games dont seem to have a lobby or max player selector"
    for slug in ("ice-shenanigans", "polar-pickup", "sugar-rush"):
        seats = next(f for f in catalog.GAMES[slug].schema if f["key"] == "seats")
        assert seats["min"] == 1 and seats["max"] == 8 and seats["default"] == 8


def test_shroom_world_walks_at_half_speed():
    # owner: "the movement speed in shroom world is too fast. half it"
    from arcade.games import escape, sugar, shroomgen
    assert sugar.PRESET.walk == escape.WALK / 2 == shroomgen.WALK


def test_chonk_map_is_wide_and_the_hook_reaches_half_the_enemy_bank():
    # owner 2026-12-12: "use the whole screen ... widen the map", "the river should be wider" (map rescale brief: river
    # 2.5x the old 120, base range from your river edge half way into the enemy bank; step 6 sells more range);
    # "the characters move too fast. they should move at about half this pace"
    assert chonk.RIVER_L == chonk.W - chonk.RIVER_R == chonk.BANK and chonk.RIVER_R - chonk.RIVER_L == chonk.RIVER_W >= 180
    assert chonk.FIGHT_RANGE == chonk.RIVER_W + chonk.BANK // 2 and chonk.HOOK_RANGE == chonk.HOOK_LENGTH[0]
    assert chonk.BASE_SPEED == 125
    for x, y, w, h in chonk.ROCKS:
        assert 0 <= x and x + w <= chonk.RIVER_L or chonk.RIVER_R <= x and x + w <= chonk.W


def test_castle_game_over_summary_has_both_teams_and_damage():
    # owner: "the castlefight game over screen should show a summary. the players on the winning team, the players on
    # the losing team. how much damage they did, basic stats"
    g = castle.Game({"starting_gold": 5000}, random.Random(3))
    g.add_player("a", "Ann")
    g.add_player("b", "Bob")
    for t in (0, 1):  # the lobby seats the bots now (feedback 2026-12-19 step 3)
        g.add_bot(t)
    g.begin()
    assert g.summary() is None  # not over yet
    run(g, 240)  # bots build and fight for four minutes
    if not g.result:
        g.castle[1] = 0
        g.step(1 / 20)
    s = g.summary()
    assert [t["won"] for t in s["teams"]] == [True, False]
    names = {r["n"] for t in s["teams"] for r in t["players"]}
    assert {"Ann", "Bob"} <= names
    row = s["teams"][0]["players"][0]
    assert {"dmg", "castle", "kills", "built", "spent", "spawned", "lost", "razed", "bot"} <= set(row)
    total = sum(r["dmg"] for t in s["teams"] for r in t["players"])
    assert total > 0


def test_shift_click_queues_moves_in_the_mazes_and_a_plain_click_resets():
    # owner: "in all maze games, shift+click should queue up a movement action. the queue is endless. a click without
    # shift resets the queue"
    from arcade.games import sugar as sg
    g = sg.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    p = g.players["a"]
    g.command("a", {"tx": p.x + 40, "ty": p.y})
    for k in range(1, 6):
        g.command("a", {"tx": p.x + 40 * k, "ty": p.y + 10 * k, "queue": True})
    assert len(p.route) == 5
    assert len(g.view("a")["pl"][0]["q"]) == 6  # the current target and the five queued
    g.command("a", {"tx": p.x - 30, "ty": p.y})  # plain click: the queue is gone
    assert p.route == [] and p.tx == p.x - 30
    for k in range(1200):
        g.command("a", {"tx": p.x + k, "ty": p.y, "queue": True})
    assert len(p.route) == 1000  # effectively endless


def test_right_click_move_orders_queue_in_bounty_and_chonk():
    # owner: "bounty hunters, assassins, pudge wars.. every game where you control a character, you must be able to
    # queue commands"
    g = bounty.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.begin()
    h = g.hunters["a"]
    h.x, h.y = 560.0, 260.0  # open ground (no walls between)
    g.command("a", {"gx": 640, "gy": 260})
    g.command("a", {"gx": 640, "gy": 340, "queue": True})
    assert len(h.route) == 2
    run(g, 3)
    assert abs(h.x - 640) < 12 and abs(h.y - 340) < 12  # walked both legs
    g.command("a", {"gx": 500, "gy": 500})
    g.command("a", {"mx": 1, "my": 0})  # WASD takes over and drops the orders
    assert h.route == []
    c = chonk.Game({}, random.Random(2))
    c.add_player("a", "A")
    c.begin()
    me = c.chonks["a"]
    c.command("a", {"gx": chonk.W - 10, "gy": 450})  # across the river: stops at its own bank
    gx = me.route[0][0]
    assert (gx <= chonk.RIVER_L) if me.x < chonk.MID else (gx >= chonk.RIVER_R)


# owner (2026-12-08): "the S key should clear the command queue and make the selected units stop moving. They will still
# respond to agro, if they have it" -- a `stop` command in every game that queues moves (route.py)
def test_stop_clears_the_queue_and_halts_in_the_mazes():
    from arcade.games import sugar as sg
    g = sg.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    p = g.players["a"]
    p.ready = 0
    g.command("a", {"tx": p.x + 40, "ty": p.y})
    for k in range(2, 5):
        g.command("a", {"tx": p.x + 40 * k, "ty": p.y, "queue": True})
    assert p.tx is not None and len(p.route) == 3
    g.command("a", {"stop": 1})
    assert p.tx is None and p.route == [] and g.view("a")["pl"][0]["q"] == []
    assert g._desired(p) is None  # nothing left to walk toward


@pytest.mark.parametrize("module", [bounty, chonk])
def test_stop_clears_the_queue_and_halts_in_bounty_and_chonk(module):
    g = module.Game({}, random.Random(2))
    g.add_player("a", "A")
    g.begin()
    u = (g.hunters if module is bounty else g.chonks)["a"]
    u.x, u.y = (560.0, 260.0) if module is bounty else (u.x, module.H / 2)  # open ground
    y0, dy = u.y, 150.0 if module is bounty else 200.0
    g.command("a", {"gx": u.x, "gy": y0 + dy})
    g.command("a", {"gx": u.x, "gy": y0 + dy * 1.5, "queue": True})
    run(g, 0.2)
    assert len(u.route) == 2 and u.y > y0 + 5  # walking the first leg
    g.command("a", {"mx": 0, "my": 0, "act": "stop"})
    assert u.route == []
    x1, y1 = u.x, u.y
    run(g, 1)
    assert abs(u.x - x1) < 1 and abs(u.y - y1) < 1  # stood still


def test_bling_stop_holds_the_selected_grunts_and_they_still_fight():
    g = bling.Game({}, random.Random(3))
    g.add_player("a", "A")
    g.add_player("b", "B")
    g.begin()
    g.units.clear()
    for _ in range(3):
        g._spawn("a")
    ids = sorted(g.units)
    a = g.p["a"]
    g.command("a", {"act": "order", "ids": ids, "x": a["gx"] - 300.0, "y": a["gy"] - 300.0})
    for _ in range(int(0.5 * bling.TICK)):
        g._units(1 / bling.TICK)
    where = {i: (g.units[i]["x"], g.units[i]["y"]) for i in ids}
    g.command("a", {"act": "stop", "ids": ids[:2]})
    g.command("b", {"act": "stop", "ids": ids[2:]})  # not b's grunts: ignored
    for _ in range(int(3 * bling.TICK)):
        g._units(1 / bling.TICK)
    for i in ids[:2]:
        u = g.units[i]
        assert math.hypot(u["x"] - where[i][0], u["y"] - where[i][1]) < 8  # stopped where they stood
    u3 = g.units[ids[2]]
    assert math.hypot(u3["x"] - where[ids[2]][0], u3["y"] - where[ids[2]][1]) > 20  # the unselected one kept going
    # aggro still pulls a stopped grunt into a fight
    held = g.units[ids[0]]
    g._spawn("b")
    foe = next(v for v in g.units.values() if v["owner"] == "b")
    foe["x"], foe["y"] = held["x"] + bling.AGGRO * 0.5, held["y"]
    for _ in range(bling.RETARGET_TICKS):  # its next look round (at most every 0.25 s)
        g._units(1 / bling.TICK)
    assert held["tgt"] == ("u", foe["id"])


def test_bounty_stop_never_moves_whatever_rides_along():
    # owner 2026-12-12: WASD only moves; Stop (X) clears the queue and stands still even if mx/my or gx/gy ride along
    g = bounty.Game({}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    h = g.hunters["a"]
    g.command("a", {"mx": 0, "my": 0, "ax": 300, "ay": 200, "gx": h.x + 300, "gy": h.y, "queue": False})
    assert h.route
    g.command("a", {"mx": 0, "my": 1, "ax": 310, "ay": 210, "act": "stop", "gx": h.x + 300, "gy": h.y})
    assert not h.route and (h.kx, h.ky, h.mx, h.my) == (0, 0, 0, 0)
    assert (h.ax, h.ay) == (310, 210)
    x, y = h.x, h.y
    for _ in range(15):
        g.step(1 / 30)
    assert (round(h.x, 3), round(h.y, 3)) == (round(x, 3), round(y, 3))

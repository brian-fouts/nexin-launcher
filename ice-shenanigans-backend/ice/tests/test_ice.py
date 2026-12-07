"""Ice Shenanigans: bots (or scripted players) play without errors, views are JSON-safe, inputs are validated,
and the game ends."""
import dataclasses
import math
import random

import pytest

from gamekit import escape
from gamekit.testing import every_enemy_is_shown, level_well_formed, put, run, smoke, two_players

from ice import game as ice
from ice.levels import ICE
from ice.spec import SPEC


def test_spec_game_runs():
    smoke(SPEC)


def test_levels_are_well_formed():
    for L in ICE:
        level_well_formed(L)


def test_every_enemy_is_shown_where_it_is():
    every_enemy_is_shown(ice.Game, ICE)


def _escape(module, **settings):
    return two_players(module.Game, **settings)


# the old single-screen tutorial, kept as a small test map (the real ice mazes are all big now)
BUNNY = {"name": "Bunny Slope", "enemies": [], "map": [
    "########################################", "#______.........................########",
    "#__S___.........................########", "#______.........................########",
    "#########################.......########", "#########################...____########",
    "#########################...__E_########", "########################################"]}


def _small_ice(g, lvl=BUNNY):
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[lvl])
    g.level_i = 0
    g._load()
    return g


def test_ice_slides_and_snow_kills():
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
    g = _escape(ice, start_level=6)
    a = g.players["a"]
    ex = next((c, r) for r, row in enumerate(g.grid) for c, ch in enumerate(row) if ch == "E")
    a.x, a.y = (ex[0] + .5) * escape.T, (ex[1] + .5) * escape.T
    g.step(1 / 30)
    assert g.result and "escaped" in g.result


def test_ice_skates_steer_fast_ice_and_are_kept_forever():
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
    uc, ur = next((c, r) for L in [ice.PRESET.levels[3]] for r, row in enumerate(L["map"]) for c, ch in enumerate(row) if ch == "u")
    g.level_i = 3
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
    g = ice.Game({"mode": mode, "start_level": level}, random.Random(1))
    for i in range(n):
        g.add_player("abcdefgh"[i], "ABCDEFGH"[i])
    g.begin()
    for p in g.players.values():
        p.ready = 0
    return g


def test_milestone_brings_teammates_and_is_the_respawn():
    g = _ice()
    a, b, c = g.players["a"], g.players["b"], g.players["c"]
    mc, mr = put(g, a, "M")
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
    put(g, a, "E")
    g.step(1 / 30)
    assert g.wins.get(a.team) == 1 and g.level_i == 4  # a's team won the level; on to the next
    assert all(p.alive for p in g.players.values()) and not g.out


def test_free_for_all_no_revives_start_over_at_the_beginning():
    g = _ice("free for all", 3)
    a, b = g.players["a"], g.players["b"]
    assert len({p.team for p in g.players.values()}) == 3
    put(g, a, "M")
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
    g = _ice("2 teams", 2, level=6)
    a, b = g.players["a"], g.players["b"]
    put(g, a, "E")
    g.step(1 / 30)
    assert not g.result and g.finished == [a.team] and a.benched and not a.alive  # a's team watches; b's races on
    put(g, b, "E")
    g.step(1 / 30)
    assert g.result == "Red team won the race with 2 points (Blue team 1)"


def _race(mode, n, rw, level=4):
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
    put(g, b, "E")
    g.step(1 / 30)
    assert g.finished == [b.team] and g.close_in is not None and g.level_i == 3
    put(g, a, "E")
    g.step(1 / 30)
    assert g.finished == [b.team, a.team] and g.level_i == 3  # c still has time
    c.x, c.y = put(g, c, "S") and (c.x, c.y)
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
    put(g, a, "E")
    g.step(1 / 30)
    assert g.level_i == 3  # c is still racing this level
    put(g, c, "E")
    g.step(1 / 30)
    assert g.level_i == 4 and a.alive and c.alive and not b.alive and b.benched  # b stays out on the next level
    g._die(c, "test")
    g.step(1 / 30)
    assert g.result == "A is the last one standing"


def test_last_standing_survivors_of_the_final_level_rank_by_finish():
    g = _race("2 teams", 2, "last standing", level=6)
    a, b = g.players["a"], g.players["b"]
    put(g, b, "E")
    g.step(1 / 30)
    put(g, a, "E")
    g.step(1 / 30)
    assert g.result == "Blue team won the race: first of the 2 still standing"


def test_ice_has_the_race_win_setting():
    keys = {s["key"]: s for s in SPEC.schema}
    assert keys["race_win"]["choices"] == ["finish order", "last standing"]


def test_teleporter_sends_you_to_its_pair_heading_the_same_way():
    lvl = {"name": "tp", "map": ["#########", "#S_T#___#", "#___#_E_#", "#########"], "teleports": [[[3, 1], [5, 1]]],
           "enemies": []}
    g = _ice(n=1, level=1)
    g.PRESET = dataclasses.replace(ice.PRESET, levels=[lvl])
    g.level_i = 0
    g._load()
    a = g.players["a"]
    a.ready, a.a = 0, 0.3
    put(g, a, "T")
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
    g.level_i = 2
    g._load()
    assert g.view("a")["lvl"]["rp"] == g.L["ripples"] and g.L["ripples"]  # big maps ripple


def test_escape_rooms_have_no_bots():
    g = ice.Game({}, random.Random(1))
    assert g.add_bot() is None


def _monster_level(enemies):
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
    kinds = {e["type"] for L in ICE for e in L["enemies"]}
    assert {"pack", "guard", "charge", "patrol"} <= kinds
    names = {e["what"] for L in ICE for e in L["enemies"]}
    assert {"a goblin", "a troll", "a centaur"} <= names


def test_ice_steering_turns_a_full_circle_inside_a_three_tile_lane():
    """Owner: "i should be able to do an entire circle within the lanes" (the corridors are 3 tiles wide)."""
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
    g = _escape(ice)
    g.step(1 / 30)
    v = g.view("a")
    walkers = [e for e in v["en"] if e["k"] in ("patrol", "pack")]
    assert walkers and all(len(e["f"]) == len(e["p"]) for e in walkers)

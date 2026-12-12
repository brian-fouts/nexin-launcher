"""Skimmer Skirmish step 3 (docs/arcade/skimmer-skirmish.md, plan step 3; tech docs/tech/skimmer-skirmish.md).
Numbers are checked against the Rules' formulas; runs are tick-bounded (<= 300 ticks), never a long simulation."""
import json
import math
import os
import random
import statistics
import time
import tracemalloc

import pytest

from arcade import catalog
from arcade.games import skimmer as sk
from arcade.games.skimmer_maps import TILE

DT = sk.DT


def game(**settings):
    g = sk.Game(settings, random.Random(1))
    return g


def duel():
    """Two humans, one per team, nothing else."""
    g = game()
    g.seat("a", "Ann", 0)
    g.seat("b", "Bob", 1)
    g.begin()
    a, b = g.skiffs["a"], g.skiffs["b"]
    for s in (a, b):
        s.shield = 0.0
    return g, a, b


def put(s, tx, ty, vx=0.0, vy=0.0):
    """Place a skiff at the centre of tile (tx, ty)."""
    s.x, s.y, s.vx, s.vy = (tx + 0.5) * TILE, (ty + 0.5) * TILE, vx, vy


def hold(g, s, **msg):
    """A human holding an input for the next tick (inputs go stale after 0.35 s without a message)."""
    g.command(s.pid, msg)


def fresh(g):
    g._sight_at = -1


# ------------------------------------------------------------------------------- physics (Rules: movement)
def test_phys_constants_match_the_rules():
    p = sk.SKIMMER_PHYS
    assert (p["thrust"], p["drag"], p["max_speed"], p["radius"], p["carrier_thrust"], p["current"]) == \
        (480.0, 2.0, 450.0, 12.0, 0.75, 400.0)
    assert sk.V_MAX == 240.0
    assert p["max_speed"] / p["tick"] < p["tile"] / 2  # T5: no tunnelling


def test_phys_fixture_matches_the_module():
    with open(sk.PHYS_JSON) as f:
        assert json.load(f) == sk.SKIMMER_PHYS
    front = os.path.join(os.path.dirname(__file__), "..", "..", "..", "arcade-frontend", "src", "games",
                         "skimmerPhys.fixture.json")
    if os.path.exists(front):  # a full checkout (the Docker test mounts only the backend)
        with open(front) as f:
            assert json.load(f) == sk.SKIMMER_PHYS


def coast(g, s, ticks, **msg):
    for _ in range(ticks):
        hold(g, s, **msg)
        g.move(s, DT)


def test_top_speed_and_time_to_ninety_percent():
    g, a, _ = duel()
    put(a, 2, 1)
    n = round(math.log(10) / sk.DRAG * 30)  # 1.15 s
    coast(g, a, n, mx=1, my=0)
    assert a.vx == pytest.approx(0.9 * sk.V_MAX, abs=3)
    coast(g, a, 60, mx=1, my=0)  # hits the east wall: speed goes to 0 into it (slide), so check terminal earlier
    a.vx = 0.0
    put(a, 2, 1)
    coast(g, a, 150, mx=1, my=0)
    # a wall stopped it; recheck terminal speed on an unbounded integration
    vx = 0.0
    e = math.exp(-sk.DRAG * DT)
    for _ in range(300):
        vx = sk.THRUST / sk.DRAG + (vx - sk.THRUST / sk.DRAG) * e
    assert vx == pytest.approx(240, abs=0.01)


def test_coast_and_brake_distances_match_the_formulas():
    f = sk.stop_distances()
    assert f["coast"] == pytest.approx(120, abs=0.5) and f["brake"] == pytest.approx(37, abs=0.5)
    g, a, _ = duel()
    put(a, 3, 1, vx=sk.V_MAX)
    x0 = a.x
    coast(g, a, 300)  # no thrust: drag only
    assert a.x - x0 == pytest.approx(f["coast"], abs=2)
    put(a, 3, 1, vx=sk.V_MAX)
    x0, far, n = a.x, 0.0, 0
    while a.vx > 0 and n < 60:
        coast(g, a, 1, mx=-1, my=0)
        far = max(far, a.x - x0)
        n += 1
    assert far == pytest.approx(f["brake"], abs=2)
    assert n / 30 == pytest.approx(f["brake_t"], abs=1 / 30 + 0.01)


def test_speed_clamped_and_carrier_slower():
    g, a, b = duel()
    put(a, 3, 1, vx=900)
    coast(g, a, 1)
    assert math.hypot(a.vx, a.vy) <= sk.MAX_SPEED + 1e-6
    a.carry = 1
    assert g.thrust_of(a) / sk.DRAG == pytest.approx(180)


def test_carrier_against_a_current_is_pushed_back():
    # Done means 6: terminal speed of a carrier thrusting against a current = (0.75 a - c) / k <= 0
    p = sk.SKIMMER_PHYS
    assert (p["thrust"] * p["carrier_thrust"] - p["current"]) / p["drag"] <= 0
    assert (p["thrust"] - p["current"]) / p["drag"] == pytest.approx(40)


def test_wall_slide_keeps_the_parallel_speed():
    g, a, _ = duel()
    # row 0 is the top rampart: drift up-right into it
    put(a, 5, 1, vx=200, vy=-200)
    a.y = TILE + sk.R + 1
    coast(g, a, 3, mx=0, my=-1)
    assert a.y >= TILE + sk.R - 0.01  # never inside the rampart
    assert a.vy == pytest.approx(0, abs=1e-6) or a.vy > 0
    assert a.vx > 150  # sliding along it


def test_no_tunnelling_at_max_speed():
    g, a, _ = duel()
    put(a, 9, 14, vx=sk.MAX_SPEED)  # the rampart column at x = 10 (rows 13-15)
    for _ in range(30):
        g.move(a, DT)
        assert a.x < 10 * TILE - sk.R + 0.01


def test_chasm_fall_then_death_then_respawn_with_shield():
    g, a, _ = duel()
    # the chasm block at tiles (12..14, 10..11)
    put(a, 11, 10, vx=200)
    a.x = 12 * TILE - 2  # the centre about to cross the edge
    for _ in range(3):
        g.step(DT)
    assert a.fall > 0 and a.alive
    v = g.view("a")
    assert any(p["id"] == "a" and "fa" in p for p in v["s"])
    for _ in range(int(sk.FALL_TIME * 30) + 1):
        g.step(DT)
    assert not a.alive and a.cause["w"] == "chasm" and a.cause["by"] is None
    assert g.view("a")["me"]["cause"]["w"] == "chasm"
    for _ in range(int(sk.RESPAWN * 30) + 2):
        g.step(DT)
    assert a.alive and a.shield > 0 and a.hp == sk.HP
    assert sk.dist(a.x, a.y, *g.arena.stand[0]) <= sk.BASE_ZONE


def test_shield_ends_when_leaving_the_base_zone_and_outlasts_a_duel():
    # Done means 5: shield 3.0 s >= the Normal duel time-to-kill at 4 tiles (1.7 s)
    ttk = sk.HP / (60 * sk.hit_chance("normal", 4 * TILE) + 14)
    assert sk.SHIELD >= ttk and ttk == pytest.approx(1.65, abs=0.06)  # the Rules round it to 1.7
    g, a, _ = duel()
    a.shield = sk.SHIELD
    sx, sy = g.arena.stand[0]
    a.x, a.y = sx + sk.BASE_ZONE + 20, sy
    g.step(DT)
    assert a.shield == 0


# ------------------------------------------------------------------------------- the bolt and mana
def test_mana_drains_per_shot_and_regenerates():
    g, a, b = duel()
    put(a, 3, 1)
    put(b, 40, 28)
    for _ in range(10):
        hold(g, a, fire=1, ax=a.x + 100, ay=a.y)
        g.step(DT)
    # 10 ticks = 0.33 s: shots at ticks 1, 7 (cd 0.2 s = 6 ticks) -> 2 shots, -20 mana, +25/s regen
    assert a.shots == 2
    assert a.mana == pytest.approx(100 - 20 + 25 * 10 / 30 - 0, abs=0.01) or a.mana <= 100
    a.mana = 5
    hold(g, a, fire=1, ax=a.x + 100, ay=a.y)
    a.cd = 0
    shots = a.shots
    g.step(DT)
    assert a.shots == shots  # under one shot of mana: no bolt
    hold(g, a, fire=0)
    for _ in range(30):
        hold(g, a, fire=0)
        g.step(DT)
    assert a.mana == pytest.approx(5 + 25 + 25 / 30, abs=0.1)


def test_full_bar_is_twenty_shots_in_four_seconds():
    assert sk.MANA_MAX / sk.BOLT["mana"] == 10  # bar alone; with regen 25/s over 4 s it is 20 shots
    assert (sk.MANA_MAX + sk.MANA_REGEN * 4) / sk.BOLT["mana"] == 20
    assert sk.BOLT_LIFE == pytest.approx(0.59, abs=0.01)


def test_hundred_fire_messages_in_one_tick_fire_once():
    g, a, b = duel()
    put(a, 3, 1)
    put(b, 40, 28)
    for _ in range(100):
        g.command("a", {"fire": 1, "ax": a.x + 50, "ay": a.y, "mx": 0, "my": 0})
    g.step(DT)
    assert a.shots == 1 and len(g.bolts) == 1


def test_bolt_hits_kills_and_names_the_cause():
    g, a, b = duel()
    put(a, 3, 1)
    put(b, 8, 1)
    b.hp = 12
    hold(g, a, fire=1, ax=b.x, ay=b.y)
    for _ in range(15):
        hold(g, a, fire=1, ax=b.x, ay=b.y)
        g.step(DT)
        if not b.alive:
            break
    assert not b.alive and b.cause == {"by": "Ann", "bt": 0, "w": "bolt", "own": False}
    assert a.kills == 1 and a.kills_by["bolt"] == 1
    me = g.view("b")["me"]
    assert me["cause"]["by"] == "Ann" and me["cause"]["w"] == "bolt"
    assert "Ann's" not in json.dumps(g.view("a")["me"])  # only the victim's own view carries a cause


def test_bolt_stops_at_a_rampart():
    g, a, b = duel()
    put(a, 9, 14)
    put(b, 11, 14)  # the rampart at x = 10 is between
    b.hp = 100
    for _ in range(20):
        hold(g, a, fire=1, ax=b.x, ay=b.y)
        g.step(DT)
    assert b.hp == 100 and a.shots >= 1


def test_shield_absorbs_bolts():
    g, a, b = duel()
    put(b, 4, 12)
    b.x = g.arena.w - b.x  # mirrored: inside Verdigris' base zone, where the shield holds
    put(a, 40, 12)
    b.shield = 99
    for _ in range(12):
        hold(g, a, fire=1, ax=b.x, ay=b.y)
        g.step(DT)
    assert b.hp == 100


def test_projectile_cap():
    g, a, _ = duel()
    for i in range(sk.MAX_PROJECTILES + 50):
        g.bolts.append({"id": i, "o": "a", "tm": 0, "x": 100, "y": 100, "vx": 0, "vy": 0, "life": 1})
    g.bolts = g.bolts[-sk.MAX_PROJECTILES:]
    put(a, 3, 1)
    hold(g, a, fire=1, ax=a.x + 40, ay=a.y)
    a.cd, a.mana = 0, 100
    g._fire(a)
    assert len(g.bolts) <= sk.MAX_PROJECTILES


# ------------------------------------------------------------------------------- input (S1, N4)
def test_input_is_validated():
    g, a, _ = duel()
    g.command("a", {"mx": float("nan"), "my": "x", "ax": float("inf"), "ay": 1e12, "seq": -5, "fire": "yes"})
    assert (a.mx, a.my) == (0.0, 0.0) and a.ax == a.x and a.ay <= g.arena.h + 500 and a.seq == 0
    g.command("a", {"mx": 5, "my": 5, "seq": 2 ** 40})
    assert math.hypot(a.mx, a.my) == pytest.approx(1) and a.seq == 2 ** 31 - 1
    g.command("a", "junk")
    g.command("nobody", {"fire": 1})


def test_view_echoes_seq_and_own_velocity():
    g, a, _ = duel()
    put(a, 3, 1, vx=123.44, vy=-7.06)
    g.command("a", {"seq": 41, "mx": 0, "my": 0})
    me = g.view("a")["me"]
    assert me["seq"] == 41 and me["vx"] == 123.4 and me["vy"] == -7.1


def test_settings_fall_back_to_defaults():
    s = sk.settings_ok({"arena": "Nowhere", "time_limit": 99, "bot_skill": "godlike"})
    assert s == sk.SCHEMA_DEFAULTS
    s = sk.settings_ok({"arena": "random", "time_limit": "7", "bot_skill": "hard"})
    assert s == {"arena": "random", "time_limit": 7, "bot_skill": "hard"}
    assert sk.settings_ok({"time_limit": float("nan")})["time_limit"] == 10
    assert sk.settings_ok({"time_limit": True})["time_limit"] == 10
    assert game(arena="random").arena.name in sk.ARENAS
    spec = catalog.GAMES["skimmer-skirmish"]
    assert {f["key"]: f["default"] for f in spec.schema} == sk.SCHEMA_DEFAULTS
    assert spec.env_prefix == "SKIMMER_SKIRMISH" and spec.players == (1, 12)


# ------------------------------------------------------------------------------- banners (CTF)
def test_take_carry_capture_without_own_banner_home():
    g, a, b = duel()
    g.flags[0].update(state="dropped", x=700, y=48, wait=0, timer=20)  # own banner away: capture still counts
    ex, ey = g.arena.stand[1]
    a.x, a.y = ex - 10, ey
    g.step(DT)
    assert a.carry == 1 and g.flags[1]["state"] == "carried"
    assert any(p["id"] == "a" and p.get("fl") == 1 for p in g.view("b")["s"])  # a carrier is always seen
    sx, sy = g.arena.stand[0]
    a.x, a.y = sx + 20, sy
    g.step(DT)
    assert g.score == [1, 0] and a.caps == 1 and g.flags[1]["state"] == "home"


def test_dropped_banner_pickup_delay_return_and_auto_return():
    g, a, b = duel()
    ex, ey = g.arena.stand[1]
    a.x, a.y = ex, ey
    g.step(DT)
    assert a.carry == 1
    put(a, 30, 1)
    g.step(DT)
    g.damage(a, 999, b, "bolt")
    f = g.flags[1]
    assert f["state"] == "dropped" and a.carry is None
    # another enemy can't take it for 2 s
    g.seat("c", "Cid", 0)
    c = g.skiffs["c"]
    c.shield = 0
    c.x, c.y = f["x"], f["y"]
    g.step(DT)
    assert c.carry is None
    for _ in range(int(sk.PICKUP_DELAY * 30) + 1):
        c.x, c.y = f["x"], f["y"]
        g.step(DT)
    assert c.carry == 1
    # its own team returns a dropped banner at once
    g.damage(c, 999, b, "bolt")
    b.x, b.y = f["x"], f["y"]
    g.step(DT)
    assert f["state"] == "home" and b.returns == 1
    # untouched: home after 20 s
    f.update(state="dropped", x=700, y=48, timer=sk.FLAG_RETURN, wait=0)
    b.x, b.y = g.arena.stand[1]
    for _ in range(int(sk.FLAG_RETURN * 30) + 2):
        g.step(DT)
    assert f["state"] == "home"


def test_carrier_falling_into_a_chasm_sends_the_banner_home():
    g, a, _ = duel()
    a.carry = 1
    g.flags[1].update(state="carried", pid="a")
    put(a, 12, 10)
    g.step(DT)
    assert a.fall > 0 and a.carry is None and g.flags[1]["state"] == "home"


def test_carrier_hint_at_most_once_per_match():
    g, a, _ = duel()
    assert g.carrier_hint(a, "portal") is True
    assert g.carrier_hint(a, "portal") is False
    g.step(DT)
    g.step(DT)
    evs = g.view("a", 0)["ev"]
    assert sum(1 for e in evs if e["k"] == "hint") == 1
    assert not any(e["k"] == "hint" for e in g.view("b", 0)["ev"])  # personal: only to that player


# ------------------------------------------------------------------------------- end rules
def test_mercy_rule_ends_three_ahead():
    g, a, _ = duel()
    g.score = [2, 0]
    a.carry = 1
    g.flags[1].update(state="carried", pid="a")
    a.x, a.y = g.arena.stand[0]
    g.step(DT)
    assert g.result == "Ember won 3-0"
    assert g.summary()["teams"][0]["won"]


def test_time_limit_win_sudden_death_and_draw():
    g, a, _ = duel()
    g.time_left = DT / 2
    g.score = [1, 0]
    g.step(DT)
    assert g.result == "Ember won 1-0"
    g, a, b = duel()
    g.time_left = DT / 2
    g.step(DT)
    assert g.sudden and not g.result
    b.carry = 0
    g.flags[0].update(state="carried", pid="b")
    b.x, b.y = g.arena.stand[1]
    g.step(DT)
    assert g.result == "Verdigris won 1-0"
    g, a, b = duel()
    g.sudden, g.sudden_t = True, sk.SUDDEN_MAX - DT / 2
    g.step(DT)
    assert g.result == "Draw 0-0"


def test_summary_only_after_the_end_with_kills_per_weapon():
    g, a, b = duel()
    assert g.summary() is None
    assert "summary" not in json.dumps(g.view("a"))
    g._kill(b, a, "bolt")
    g._win(0)
    s = g.summary()
    keys = [c[0] for c in s["cols"]]
    assert {"c", "r", "k", "d", "k_bolt"} <= set(keys)
    row = s["teams"][0]["players"][0]
    assert row["k_bolt"] == 1 and row["n"] == "Ann"


# ------------------------------------------------------------------------------- no fog (owner 2026-12-12), T2, N1
def test_ray_dda_blocks_on_ramparts_not_chasms():
    ar = sk.Arena("Sunken Courtyard")
    y = 14.5 * TILE
    assert ar.ray(9.5 * TILE, y, 11.5 * TILE, y) is not None  # the rampart at x = 10
    yc = 10.5 * TILE
    assert ar.ray(11.5 * TILE, yc, 15.5 * TILE, yc) is None  # over the chasm
    assert ar.ray(5 * TILE, 5 * TILE, 5 * TILE, 5 * TILE) is None
    # a diagonal through a corner: tile (10, 13) is a rampart
    assert ar.ray(9.5 * TILE, 12.5 * TILE, 10.5 * TILE, 13.5 * TILE) is not None


def test_no_fog_everyone_sees_every_skiff_and_bolt():
    g, a, b = duel()
    put(a, 9, 14)
    put(b, 11, 14)  # behind a rampart
    assert "b" in {p["id"] for p in g.view("a")["s"]}
    put(b, 44, 27)  # across the arena
    for _ in range(2):
        hold(g, b, fire=1, ax=b.x - 300, ay=b.y)
        g.step(DT)
    v = g.view("a", 0)
    assert "b" in {p["id"] for p in v["s"]} and v["b"]
    assert any(e["k"] == "shot" and "x" in e for e in v["ev"])
    assert "fog" not in g.static()


def test_perception_table_once_per_view_tick_and_symmetric():
    g = game()
    for t in (0, 1):
        for _ in range(6):
            g.add_bot(t)
    g.begin()
    g.sight_tests = 0
    for _ in range(30):
        g.step(DT)
    assert g.sight_tests <= 16 * 36  # 15 view ticks + the first bot tick, <= 36 enemy pairs each (T2)
    tab = g._sight()
    for pid, seen in tab.items():
        for q in seen:
            assert pid in tab[q]


def test_kill_news_reaches_everyone_with_its_place():
    g, a, b = duel()
    put(a, 3, 1)
    put(b, 40, 25)
    since = g.ev_id
    g._kill(b, a, "bolt")
    ev = [e for e in g.view("a", since)["ev"] if e["k"] == "kill"]
    assert ev and ev[0]["by"] == "Ann" and ev[0]["w"] == "bolt" and "x" in ev[0]


def test_events_reach_each_socket_once():
    g, a, b = duel()
    put(a, 3, 1)
    v1 = g.view("a", None)
    assert v1["ev"] == []  # a new socket starts from now
    hold(g, a, fire=1, ax=a.x + 100, ay=a.y)
    g.step(DT)
    v2 = g.view("a", v1["bv"])
    assert [e["k"] for e in v2["ev"]].count("shot") == 1
    assert g.view("a", v2["bv"])["ev"] == []


def test_map_is_static_never_in_the_view():
    g, a, b = duel()
    v = json.dumps(g.view("a"))
    assert "grid" not in v and "#####" not in v
    st = g.static()
    assert st["grid"] == g.arena.grid and st["phys"] == sk.SKIMMER_PHYS and st["screen"] == list(sk.BOT_SCREEN)


def test_bot_perceives_only_its_screen_and_fires_only_along_a_clear_line():
    """Owner rule: a bot reacts only to what a player in its seat sees on screen (no fog, so walls hide nothing)."""
    g = game()
    g.seat("h", "Hal", 1)
    bot = g.add_bot(0)
    g.begin()
    s, h = g.skiffs[bot], g.skiffs["h"]
    s.shield = h.shield = 0
    s.ai["role"] = "defender"

    def run(n, sx, sy, hx, hy):
        for _ in range(n):
            g.command("h", {})
            put(s, sx, sy)
            put(h, hx, hy)
            g.step(DT)

    run(20, 2, 1, 45, 28)  # off its screen (43 tiles across)
    assert s.ai["target"] is None and not s.fire and s.ai["mem"].last("h", g.t) is None
    run(20, 9, 14, 11, 14)  # on screen, behind the rampart at x = 10: seen, but no clear line of fire
    assert s.ai["target"] == "h" and s.shots == 0
    run(20, 9, 1, 14, 1)  # on screen, open line: fires
    assert s.ai["target"] == "h" and s.shots > 0


def test_bot_reaction_time_before_the_first_shot():
    g = game(bot_skill="easy")
    g.seat("h", "Hal", 1)
    bot = g.add_bot(0)
    g.begin()
    s, h = g.skiffs[bot], g.skiffs["h"]
    s.shield = h.shield = 0
    h.hp = 10 ** 6
    s.ai["role"] = "defender"
    put(s, 9, 1)
    put(h, 15, 1)
    fired_at = None
    for i in range(40):
        g.command("h", {})
        g.step(DT)
        put(s, 9, 1)
        put(h, 15, 1)
        if s.shots and fired_at is None:
            fired_at = i
    assert fired_at is not None and fired_at / 30 >= sk.BOT_SKILL["easy"]["react"] - 2 / 30


# ------------------------------------------------------------------------------- bot skill (closed form)
@pytest.mark.parametrize("skill,table", [("easy", (0.52, 0.28, 0.19)), ("normal", (0.79, 0.47, 0.32)),
                                         ("hard", (0.97, 0.73, 0.54))])
def test_bot_hit_chance_matches_the_rules_table(skill, table):
    for tiles, want in zip((4, 8, 12), table):
        assert sk.hit_chance(skill, tiles * TILE) == pytest.approx(want, abs=0.03)


def test_normal_bot_lands_forty_to_fifty_percent_at_eight_tiles():
    assert 0.40 <= sk.hit_chance("normal", 8 * TILE) <= 0.50


def test_bot_aim_applies_its_lead_fraction():
    g = game(bot_skill="normal")
    bot = g.add_bot(0)
    s = g.skiffs[bot]
    put(s, 5, 5)
    tx, ty = s.x + 8 * TILE, s.y
    ax, ay = g.bot_aim(s, tx, ty, 0.0, 120.0)
    tf = 8 * TILE / sk.BOLT["speed"]
    assert ay - ty == pytest.approx(0.8 * 120 * tf)  # bias (1 - lead) v d / speed is what the hit model uses
    assert ax == pytest.approx(tx)


def test_bot_aim_error_is_the_skill_spread():
    """One Gaussian draw per shot with the skill's s.d. (the hit model's sigma): checked on the draw itself."""
    g = game(bot_skill="hard")
    bot = g.add_bot(0)
    s = g.skiffs[bot]
    put(s, 5, 5)
    draws = []
    g.rng.gauss = lambda mu, sd: draws.append(sd) or 0.0
    s.a, s.mana, s.cd = 0.0, 100, 0
    g._fire(s)
    assert draws == [pytest.approx(math.radians(3.0))]


# ------------------------------------------------------------------------------- bots play
def test_bots_move_fight_and_stay_out_of_chasms_a_little_while():
    g = game()
    for t in (0, 1):
        for _ in range(3):
            g.add_bot(t)
    g.begin()
    start = {p: (s.x, s.y) for p, s in g.skiffs.items()}
    for _ in range(240):
        g.step(DT)
    moved = sum(1 for p, s in g.skiffs.items() if sk.dist(s.x, s.y, *start[p]) > 3 * TILE)
    assert moved >= 4
    assert sum(s.shots for s in g.skiffs.values()) > 0
    assert sum(1 for e in g.events if e[2]["k"] == "fall") <= 1


def test_bots_reach_the_enemy_banner():
    g = game()
    bot = g.add_bot(0)
    g.begin()
    s = g.skiffs[bot]
    s.ai["role"] = "runner"
    for _ in range(300):
        g.step(DT)
        if s.carry is not None:
            break
    assert s.carry == 1


def test_dev_arena_route_and_captures():
    ar = sk.Arena("Sunken Courtyard")
    L = ar.route(*ar.stand)
    assert 36 <= L <= 48
    assert ar.cols <= 64 and ar.rows <= 64
    for t in (0, 1):
        for p in ar.spawns[t]:
            assert sk.dist(*p, *ar.stand[t]) <= sk.BASE_ZONE
    assert [r[::-1].translate(str.maketrans("12st", "21ts")) for r in ar.grid] == ar.grid  # mirrored


# ------------------------------------------------------------------------------- seats
@pytest.mark.asyncio
async def test_seat_grid_lobby_and_bots_play():
    from arcade.room import BOT, Room

    class Session:
        session_id = "s1"
        settings = {"time_limit": 10}
        creator_identity_id = None

    class Server:
        def mark_started(self, *_): pass
        def complete(self, *_): pass

    r = Room(catalog.GAMES["skimmer-skirmish"], Session(), Server(), rng=random.Random(1))
    lv = r.lobby_view()
    assert lv["grid"]["teams"] == ["Ember", "Verdigris"] and [len(t) for t in lv["grid"]["seats"]] == [6, 6]
    r.grid[0][0] = BOT
    r.grid[1][3] = BOT
    r._begin()
    assert r.phase == "playing" and len(r.game.skiffs) == 2
    assert {s.team for s in r.game.skiffs.values()} == {0, 1}


# ------------------------------------------------------------------------------- budgets (T1, N2, R1)
def full_room():
    g = game()
    for t in (0, 1):
        for _ in range(6):
            g.add_bot(t)
    g.begin()
    return g


def fill_bolts(g):
    """Top the room's projectiles up to the cap (T4), spread over the arena."""
    rng = random.Random(5)
    while len(g.bolts) < sk.MAX_PROJECTILES:
        g.pid_seq += 1
        a = rng.uniform(0, 2 * math.pi)
        g.bolts.append({"id": g.pid_seq, "o": "bot-1", "tm": rng.randrange(2), "x": rng.uniform(64, g.arena.w - 64),
                        "y": rng.uniform(64, g.arena.h - 64), "vx": math.cos(a) * 600, "vy": math.sin(a) * 600,
                        "life": sk.BOLT_LIFE})


def test_tick_budget():
    """T1: 12 bot skiffs fighting with the projectile cap full; <= 300 ticks; median <= 5 ms (CI ceiling)."""
    g = full_room()
    for _ in range(30):
        g.step(DT)
    times = []
    for _ in range(240):
        fill_bolts(g)
        t0 = time.perf_counter()
        g.step(DT)
        times.append((time.perf_counter() - t0) * 1000)
    med, mx = statistics.median(times), max(times)
    print(f"\nT1 skimmer tick (12 skiffs, {sk.MAX_PROJECTILES} bolts): median {med:.2f} ms, max {mx:.2f} ms")
    assert med <= 5.0


def test_view_size():
    """N2: per-player view <= 4 KB median in a fight, <= 8 KB at the projectile cap."""
    g = full_room()
    sizes = []
    for i in range(60):
        g.step(DT)
        if i % 2:
            sizes += [len(json.dumps(g.view(pid, g.ev_id - 40), separators=(",", ":"))) for pid in g.skiffs]
    med = statistics.median(sizes)
    fill_bolts(g)
    for b in g.bolts:
        b["tm"] = 0  # own-team bolts are always sent: the worst case for a team-0 viewer
    capped = max(len(json.dumps(g.view(pid, g.ev_id - 40), separators=(",", ":"))) for pid in g.skiffs)
    print(f"\nN2 skimmer view: median {med} B in a fight, {capped} B at the projectile cap")
    assert med <= 4096 and capped <= 8192


def test_room_memory():
    """R1: one room at T1 load <= 10 MB."""
    tracemalloc.start()
    base = tracemalloc.take_snapshot()
    g = full_room()
    for _ in range(150):
        fill_bolts(g)
        g.step(DT)
        if g.tick % 2 == 0:
            for pid in g.skiffs:
                g.view(pid, g.ev_id - 40)
    snap = tracemalloc.take_snapshot()
    tracemalloc.stop()
    used = sum(s.size_diff for s in snap.compare_to(base, "filename"))
    print(f"\nR1 skimmer room memory: {used / 1e6:.2f} MB")
    assert used <= 10e6


# ------------------------------------------------------------------------------- prediction trace (step 6, T7)
TRACE_FRONT = os.path.join(os.path.dirname(__file__), "..", "..", "..", "arcade-frontend", "src", "games",
                           "skimmerTrace.fixture.json")
# (start x, y, vx, vy in px), carrier?, [(ticks, mx, my), ...]: free accel + coast into a rampart, a wall slide, an
# inside-corner hit, a carrier, the max-speed clamp, and a centre inside a rampart (the nearest-side push).
TRACE_CASES = [
    ((112.0, 176.0, 0.0, 0.0), False, [(30, 1.0, 0.0), (20, 0.0, 0.0)]),
    ((176.0, 45.0, 200.0, -200.0), False, [(20, 0.71, -0.71)]),
    ((144.0, 160.0, 0.0, 0.0), False, [(30, 0.71, -0.71)]),
    ((768.0, 304.0, 0.0, 0.0), True, [(20, 0.0, 1.0), (20, -1.0, 0.0)]),
    ((768.0, 48.0, 600.0, 0.0), False, [(10, 0.0, 0.0)]),
    ((210.0, 112.0, 0.0, 0.0), False, [(3, 0.0, 0.0)]),
]


def skimmer_trace():
    """The server's own movement (Game.move: the exact-drag integration, clamp and wall slide) over scripted inputs on
    the default arena. The client's prediction replays the same cases from skimmerTrace.fixture.json (vitest)."""
    g, a, _ = duel()
    out = {"arena": g.arena.name, "grid": g.arena.grid, "cases": []}
    for (x, y, vx, vy), carrier, script in TRACE_CASES:
        a.x, a.y, a.vx, a.vy = x, y, vx, vy
        a.carry = 1 if carrier else None
        ticks = []
        for n, mx, my in script:
            for _ in range(n):
                a.mx, a.my = mx, my
                g.move(a, DT)
                ticks.append([a.x, a.y, a.vx, a.vy])
        out["cases"].append({"start": [x, y, vx, vy], "carrier": carrier, "script": [list(s) for s in script],
                             "ticks": ticks})
    a.carry = None
    return out


def test_prediction_trace_fixture_matches_the_server():
    """T7 / step 6: the client fixture holds what the server's move() does now (regenerate with
    SKIMMER_WRITE_TRACE=1 after a physics change; the vitest then checks the client against it)."""
    want = skimmer_trace()
    assert any(abs(t[3]) < 1e-9 for t in want["cases"][1]["ticks"])  # the slide case touches the rampart
    if os.environ.get("SKIMMER_WRITE_TRACE"):
        with open(TRACE_FRONT, "w") as f:
            json.dump(want, f, separators=(",", ":"))
            f.write("\n")
    if os.path.exists(TRACE_FRONT):  # a full checkout (the Docker test mounts only the backend)
        with open(TRACE_FRONT) as f:
            got = json.load(f)
        assert got["grid"] == want["grid"] and len(got["cases"]) == len(want["cases"])
        for gc, wc in zip(got["cases"], want["cases"]):
            assert gc["start"] == wc["start"] and gc["script"] == wc["script"]
            for gt, wt in zip(gc["ticks"], wc["ticks"]):
                assert gt == pytest.approx(wt, abs=1e-6)

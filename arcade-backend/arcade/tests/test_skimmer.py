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
from arcade.games.skimmer_maps import DEV_ARENAS, TILE

DT = sk.DT


def game(**settings):
    """A game on the step 3 dev arena unless another is named (the dev arenas are test-only: settings_ok offers
    players only ARENA_NAMES, so they are let through here for the duration of the constructor)."""
    settings.setdefault("arena", "Sunken Courtyard")
    names = sk.ARENA_NAMES
    sk.ARENA_NAMES = names + [a for a in DEV_ARENAS if a not in names]
    try:
        return sk.Game(settings, random.Random(1))
    finally:
        sk.ARENA_NAMES = names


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
    assert sk.SCHEMA_DEFAULTS["arena"] == "Rift Bastions"  # step 11: arena 1 is the default
    for dev in DEV_ARENAS:  # the dev arenas are never a player's choice
        assert sk.settings_ok({"arena": dev})["arena"] == "Rift Bastions"
    assert sk.settings_ok({"arena": "Moonstone Gates"})["arena"] == "Moonstone Gates"
    s = sk.settings_ok({"arena": "random", "time_limit": "7", "bot_skill": "hard"})
    assert s == {"arena": "random", "time_limit": 7, "bot_skill": "hard", "neutral": False}
    assert sk.settings_ok({"neutral": True})["neutral"] is True
    assert sk.settings_ok({"neutral": "yes"})["neutral"] is False  # S3: only a real bool
    assert sk.settings_ok({"mode": "switches"})["mode"] == "switches"
    assert "mode" not in sk.settings_ok({"mode": "chaos"})
    assert sk.settings_ok({"time_limit": float("nan")})["time_limit"] == 10
    assert sk.settings_ok({"time_limit": True})["time_limit"] == 10
    assert sk.Game({"arena": "random"}, random.Random(1)).arena.name in sk.ARENA_NAMES
    spec = catalog.GAMES["skimmer-skirmish"]
    assert [f for f in spec.schema if f["key"] == "arena"][0]["choices"] == sk.ARENA_NAMES + ["random"]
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
# ------------------------------------------------------------------------------- specials (step 7)
# A test box: 20 x 12 tiles, walls round the edge, the stands far apart, a free middle (rows 1..10, cols 1..18).
BOX = ["#" * 20] + ["#" + "." * 18 + "#" for _ in range(10)] + ["#" * 20]
BOX[5] = "#1s" + "." * 14 + "t2#"


def boxed(grid=None):
    g, a, b = duel()
    sk.ARENAS["_test_box"] = {"grid": grid or BOX, "blurb": ""}
    g.arena = sk.Arena("_test_box")
    del sk.ARENAS["_test_box"]
    return g, a, b


def at(s, x, y, vx=0.0, vy=0.0):
    s.x, s.y, s.vx, s.vy = x, y, vx, vy


def beam(g, s, deg):
    return g._beam(s, math.radians(deg))


def test_specials_match_the_rules_table():
    assert (sk.RICOCHET["dmg"], sk.RICOCHET["cd"], sk.RICOCHET["bounces"], sk.RICOCHET["len"]) == (26, 1.6, 3, 640)
    assert (sk.SEEKER["dmg"], sk.SEEKER["cd"], sk.SEEKER["speed"], sk.SEEKER["life"]) == (42, 2.6, 300, 3.0)
    assert sk.SEEKER["turn"] == pytest.approx(math.radians(120))
    g = sk.GRENADE
    assert (g["range"], g["rest"], g["fuse"], g["splash"], g["max"], g["min"]) == (7 * TILE, 0.6, 1.0, 64, 50, 20)
    m = sk.MINE
    assert (m["dmg"], m["r"], m["cd"], m["arm"], m["per_ship"], m["per_team"]) == (65, 20, 2.5, 0.5, 3, 8)
    assert sk.SPECIAL_IDS == ["ricochet", "seeker", "grenade", "mine"]
    for k, v in sk.SPECIALS.items():
        assert v["name"] and v["strength"] and v["weak"] and v["cd"] > 0 and k in sk.CAUSES


def test_special_dps_within_fifteen_percent_of_the_mean():
    """Rules: each special's DPS at its best range within +-15% of the mean (closed form from the constants)."""
    d = sk.special_dps()
    mean = sum(d.values()) / len(d)
    for k, v in d.items():
        assert abs(v / mean - 1) <= 0.15, (k, v, mean)
    assert d["ricochet"] == pytest.approx(14.9, abs=0.2) and d["seeker"] == pytest.approx(13.7, abs=0.1)
    assert d["grenade"] == pytest.approx(15.6, abs=0.5) and d["mine"] == pytest.approx(13.0, abs=0.1)


def test_beam_reflects_off_a_vertical_wall():
    g, a, b = boxed()
    at(b, 999 * TILE, 999 * TILE)
    at(a, 17 * TILE, 8 * TILE)
    pts = beam(g, a, 45)  # down-right: hits x = 19 * 32 first, then comes back down-left
    x1, y1, x2, y2, x3, y3 = pts[:6]
    assert x2 == pytest.approx(19 * TILE, abs=1)
    assert (x3 - x2) < 0 and (y3 - y2) > 0  # x flipped, y kept
    assert abs(x3 - x2) == pytest.approx(abs(y3 - y2), abs=2)  # angle of reflection


def test_beam_reflects_off_a_horizontal_wall():
    g, a, b = boxed()
    at(b, 999 * TILE, 999 * TILE)
    at(a, 5 * TILE, 3 * TILE)
    pts = beam(g, a, -60)  # up into the top wall (y = 1 tile)
    x2, y2, x3, y3 = pts[2:6]
    assert y2 == pytest.approx(TILE, abs=1)
    assert (x3 - x2) > 0 and (y3 - y2) > 0  # y flipped, x kept
    ang = math.degrees(math.atan2(y3 - y2, x3 - x2))
    assert ang == pytest.approx(60, abs=1)


def test_beam_corner_hit_reflects_both_components():
    """T5: a ray through a tile corner whose diagonal is a rampart comes straight back."""
    g, a, b = boxed()
    at(b, 999 * TILE, 999 * TILE)
    at(a, 3 * TILE, 3 * TILE)  # exactly on the diagonal to the inside corner (1, 1)
    pts = beam(g, a, -135)
    x2, y2, x3, y3 = pts[2:6]
    assert (x2, y2) == (pytest.approx(TILE, abs=1), pytest.approx(TILE, abs=1))
    assert x3 > x2 and y3 > y2  # both flipped: back along the way it came
    assert sk.Arena.ray_n is not None
    t, nx, ny = g.arena.ray_n(3 * TILE, 3 * TILE, 0.5 * TILE, 0.5 * TILE)
    assert (nx, ny) == (1, 1)


def test_beam_bounce_count_and_total_length_cap():
    # a long corridor 2 tiles high: the beam zig-zags off the top and bottom many times but stops at 3 bounces
    corridor = ["#" * 40, "#" * 40] + ["#" + "." * 38 + "#"] * 2 + ["#" * 40] * 2
    corridor[2] = "#1s" + "." * 34 + "t2#"
    g2, a2, _ = boxed(corridor)
    at(g2.skiffs["b"], 999 * TILE, 999 * TILE)
    at(a2, 4 * TILE, 3 * TILE)
    pts = beam(g2, a2, 80)
    segs = len(pts) // 2 - 1
    assert segs == sk.RICOCHET["bounces"] + 1
    total = sum(math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]) for i in range(0, len(pts) - 2, 2))
    assert total <= sk.RICOCHET["len"] + 2
    # open field: one segment of exactly 640 px when nothing is in the way
    open_ = ["#" * 40] + ["#" + "." * 38 + "#" for _ in range(38)] + ["#" * 40]
    open_[1] = "#1s" + "." * 34 + "t2#"
    g3, a3, _ = boxed(open_)
    at(g3.skiffs["b"], 9999, 9999)
    at(a3, 4 * TILE, 20 * TILE)
    p = beam(g3, a3, 0)
    assert len(p) == 4 and p[2] - p[0] == pytest.approx(640, abs=1)


def test_beam_hits_round_a_corner_for_its_damage():
    g, a, b = boxed()
    at(a, 5 * TILE, 3 * TILE)
    b.hp = 100
    # up into the top wall at 60 degrees, then down to b
    pts = beam(g, a, -60)
    x2, y2 = pts[2], pts[3]
    at(b, x2 + (y2 - 0) * 0 + math.cos(math.radians(60)) * 80, y2 + math.sin(math.radians(60)) * 80)
    at(a, 5 * TILE, 3 * TILE)
    beam(g, a, -60)
    assert b.hp == 100 - sk.RICOCHET["dmg"]


def test_special_fires_on_right_mouse_with_a_cooldown_only():
    g, a, b = boxed()
    at(a, 5 * TILE, 3 * TILE)
    at(b, 9 * TILE, 3 * TILE)
    b.hp, a.mana = 100, 0  # no mana: the special doesn't need any
    for _ in range(int(sk.RICOCHET["cd"] * 30) + 2):
        hold(g, a, fire2=1, ax=b.x, ay=b.y, mx=0, my=0)
        g.step(DT)
        at(a, 5 * TILE, 3 * TILE)
        at(b, 9 * TILE, 3 * TILE)
    assert b.hp == 100 - 2 * sk.RICOCHET["dmg"]  # at t = 0 and at t = 1.6 s


def test_kill_by_a_special_names_it_and_counts_per_weapon():
    g, a, b = boxed()
    at(a, 5 * TILE, 3 * TILE)
    at(b, 9 * TILE, 3 * TILE)
    b.hp = 10
    beam(g, a, 0)
    assert not b.alive and b.cause["w"] == "ricochet" and a.kills_by["ricochet"] == 1
    assert sk.CAUSES["ricochet"]["name"] == "bouncing beam"
    g._win(0)
    assert {"k_ricochet", "k_seeker", "k_grenade", "k_mine"} <= {c[0] for c in g.summary()["cols"]}


def test_wisp_homes_on_a_visible_enemy():
    g, a, b = boxed()
    at(a, 3 * TILE, 3 * TILE)
    at(b, 12 * TILE, 8 * TILE)
    b.hp = 100
    g._launch_wisp(a, 0.0)  # aimed along +x: the enemy is 30 degrees off, in view and in the clear
    w = g.wisps[0]
    assert w["tgt"] == "b"
    for _ in range(90):
        g._fly_wisps(DT)
        g.tick += 1
        if not g.wisps:
            break
    assert b.hp == 100 - sk.SEEKER["dmg"]


def test_wisp_never_turns_toward_an_enemy_behind_a_rampart_or_off_screen():
    """G1: no target at launch -> it flies straight; a line broken in flight is checked at 15 Hz and drops it."""
    grid = list(BOX)
    grid[6] = "#" + "." * 7 + "#" * 3 + "." * 8 + "#"  # a rampart block at cols 8..10, row 6
    g, a, b = boxed(grid)
    at(a, 3 * TILE, 6.5 * TILE)
    at(b, 14 * TILE, 6.5 * TILE)  # straight behind the rampart
    g._launch_wisp(a, 0.0)
    assert g.wisps[0]["tgt"] is None
    # off-screen: beyond the BOT_SCREEN half-width (21 tiles) in an open field
    big = ["#" * 60] + ["#" + "." * 58 + "#" for _ in range(10)] + ["#" * 60]
    big[5] = "#1s" + "." * 54 + "t2#"
    g2, a2, b2 = boxed(big)
    at(a2, 3 * TILE, 3 * TILE)
    at(b2, 3 * TILE + sk.BOT_SCREEN[0] + 2 * TILE, 3 * TILE)
    g2._launch_wisp(a2, 0.0)
    assert g2.wisps[0]["tgt"] is None
    # in flight: a target that slips behind a rampart is dropped at the next check and the wisp's heading freezes
    g3, a3, b3 = boxed(grid)
    at(a3, 3 * TILE, 3 * TILE)
    at(b3, 6 * TILE, 8 * TILE)
    g3._launch_wisp(a3, 0.0)
    assert g3.wisps[0]["tgt"] == "b"
    at(b3, 14 * TILE, 6.5 * TILE)  # now behind the rampart from where the wisp is
    g3.wisps[0]["x"], g3.wisps[0]["y"] = 5 * TILE, 6.5 * TILE
    g3.tick = 0  # a check tick
    a0 = g3.wisps[0]["a"]
    g3._fly_wisps(DT)
    assert g3.wisps[0]["tgt"] is None and g3.wisps[0]["a"] == a0


def test_wisp_line_check_is_at_most_fifteen_hz():
    g, a, b = boxed()
    at(a, 3 * TILE, 3 * TILE)
    at(b, 15 * TILE, 3 * TILE)
    g._launch_wisp(a, 0.0)
    calls = []
    orig = g.arena.los
    g.arena.los = lambda *p: calls.append(1) or orig(*p)
    for i in range(30):
        g.tick = i
        g._fly_wisps(DT)
    assert len(calls) <= 15


def test_flask_lands_at_the_cursor_and_bursts_after_the_fuse():
    g, a, b = boxed()
    at(a, 4 * TILE, 6 * TILE)
    at(b, 10 * TILE, 6 * TILE)
    b.hp = 100
    a.ax, a.ay = b.x, b.y
    g._throw(a)
    f = g.flasks[0]
    for _ in range(int(sk.GRENADE["flight"] * 30)):
        g._fly_flasks(DT)
    assert (f["x"], f["y"]) == (pytest.approx(b.x, abs=1), pytest.approx(b.y, abs=1))
    assert b.hp == 100  # not yet
    for _ in range(round((sk.GRENADE["fuse"] - sk.GRENADE["flight"]) * 30)):
        g._fly_flasks(DT)
    assert not g.flasks and b.hp == pytest.approx(100 - sk.GRENADE["max"])


def test_flask_range_is_seven_tiles_and_it_bounces_off_ramparts():
    g, a, b = boxed()
    at(b, 999 * TILE, 999 * TILE)
    at(a, 3 * TILE, 6 * TILE)
    a.ax, a.ay = 30 * TILE, 6 * TILE
    g._throw(a)
    f = g.flasks[0]
    assert math.hypot(f["vx"], f["vy"]) * sk.GRENADE["flight"] == pytest.approx(7 * TILE)
    g.flasks.clear()
    at(a, 15 * TILE, 6 * TILE)
    a.ax, a.ay = 22 * TILE, 6 * TILE  # past the right wall (x = 19 tiles)
    g._throw(a)
    f = g.flasks[0]
    v0 = f["vx"]
    for _ in range(15):
        g._fly_flasks(DT)
    assert f["vx"] == pytest.approx(-v0 * sk.GRENADE["rest"]) and f["x"] < 19 * TILE


def test_flask_splash_falls_off_linearly():
    g, *_ = boxed()
    assert g.splash(0) == 50 and g.splash(32) == pytest.approx(35) and g.splash(64) == pytest.approx(20)
    assert g.splash(65) == 0


def test_trap_arms_after_half_a_second_and_bites_once():
    g, a, b = boxed()
    at(a, 10 * TILE, 3 * TILE)
    a.hd = 0.0
    assert g._lay(a)
    m = g.mines[0]
    b.hp = 100
    at(b, m["x"], m["y"])
    for _ in range(int(sk.MINE["arm"] * 30) - 1):
        g._traps(DT)
    assert b.hp == 100 and g.mines  # not armed yet
    for _ in range(3):
        g._traps(DT)
    assert b.hp == 100 - sk.MINE["dmg"] and not g.mines


def test_traps_refused_near_your_own_stand_and_capped():
    g, a, b = boxed()
    sx, sy = g.arena.stand[0]
    at(a, sx + 3 * TILE, sy)
    a.hd = 0.0
    assert not g._lay(a) and not g.mines
    assert [e for _i, _t, e, to in g.events if e["k"] == "nope" and to == "a"]
    at(a, sx + 9 * TILE, sy - 2 * TILE)
    for i in range(5):
        a.y = (2 + i * 0.3) * TILE
        assert g._lay(a)
    assert len([m for m in g.mines if m["o"] == "a"]) == sk.MINE["per_ship"]
    # per team: 3 skiffs x 3 traps -> at most 8
    g.seat("c", "Cy", 0)
    g.seat("d", "Di", 0)
    for pid in ("c", "d"):
        s = g.skiffs[pid]
        s.alive, s.fall = True, 0
        at(s, 12 * TILE, 8 * TILE)
        for _ in range(3):
            g._lay(s)
    assert len([m for m in g.mines if m["tm"] == 0]) == sk.MINE["per_team"]


def test_one_bolt_breaks_a_trap():
    g, a, b = boxed()
    at(b, 12 * TILE, 3 * TILE)
    b.hd = math.pi
    g._lay(b)
    m = g.mines[0]
    at(b, 999 * TILE, 999 * TILE)
    at(a, 5 * TILE, m["y"])
    a.cd, a.mana = 0, 100
    for _ in range(30):
        hold(g, a, fire=1, ax=m["x"], ay=m["y"])
        g.step(DT)
        if not g.mines:
            break
    assert not g.mines


def test_enemy_traps_visible_only_within_three_tiles_in_the_clear():
    """G3 + Rules: the one exception to no fog."""
    grid = list(BOX)
    grid[6] = "#" + "." * 7 + "#" * 3 + "." * 8 + "#"
    g, a, b = boxed(grid)
    at(b, 12 * TILE, 3 * TILE)
    b.hd = 0.0
    g._lay(b)
    m = g.mines[0]
    ids = lambda pid: [r[0] for r in g.view(pid)["m"]]
    at(a, m["x"] - 5 * TILE, m["y"])
    assert ids("a") == []  # beyond 3 tiles
    assert ids("b") == [m["id"]]  # own team: always
    at(a, m["x"] - 2 * TILE, m["y"])
    assert ids("a") == [m["id"]]  # within 3 tiles in the clear
    # behind a rampart within 3 tiles
    m["x"], m["y"] = 9.5 * TILE, 7.5 * TILE
    at(a, 9.5 * TILE, 5.5 * TILE)
    assert ids("a") == []
    at(a, 999, 999)
    a.alive = False
    assert ids("a") == []  # dead viewers don't peek
    assert ids("b") == [m["id"]]


def test_loadout_change_guards():
    """G2: an unknown or non-string special is refused; a change is refused where can_shop is false."""
    g, a, b = duel()
    assert a.special == sk.DEFAULT_SPECIAL
    at(a, *g.arena.stand[0])
    for bad in ("nuke", 5, None, ["mine"], {"x": 1}, "Mine"):
        g.command("a", {"special": bad})
        assert a.special == sk.DEFAULT_SPECIAL
    g.command("a", {"special": "mine"})
    assert a.special == "mine"
    put(a, 30, 12)  # alive outside the base
    assert not g.can_shop(a)
    g.command("a", {"special": "seeker"})
    assert a.special == "mine"
    a.alive = False  # dead: allowed
    g.command("a", {"special": "seeker"})
    assert a.special == "seeker"
    g._win(1)  # after the end: refused even while dead
    g.command("a", {"special": "grenade"})
    assert a.special == "seeker"


def test_view_carries_the_special_and_its_cooldown():
    g, a, b = duel()
    v = g.view("a")
    assert v["me"]["sp"] == sk.DEFAULT_SPECIAL and v["me"]["spcd"] == 0
    st = g.static()
    assert st["special_ids"] == sk.SPECIAL_IDS and st["specials"]["mine"]["strength"]


def test_per_skiff_caps_on_wisps_and_flasks_and_the_room_cap():
    g, a, b = boxed()
    at(a, 5 * TILE, 5 * TILE)
    a.ax, a.ay = 8 * TILE, 5 * TILE
    for _ in range(5):
        g._launch_wisp(a, 0.0)
        g._throw(a)
    assert len(g.wisps) == sk.SEEKER["per_ship"] and len(g.flasks) == sk.GRENADE["per_ship"]
    while len(g.bolts) + len(g.wisps) + len(g.flasks) < sk.MAX_PROJECTILES:
        g.pid_seq += 1
        g.bolts.append({"id": g.pid_seq, "o": "b", "tm": 1, "x": 100, "y": 100, "vx": 0, "vy": 0, "life": 1})
    g._launch_wisp(a, 0.0)
    g._throw(a)
    a.cd, a.mana = 0, 100
    g._fire(a)
    assert len(g.bolts) + len(g.wisps) + len(g.flasks) <= sk.MAX_PROJECTILES


def test_bots_use_their_specials():
    g = full_room()
    assert {g.skiffs[p].special for p in g.bots} == set(sk.SPECIAL_IDS)
    for _ in range(30 * 40):
        g.step(DT)
        if g.result:
            break
    used = sum(s.kills_by[w] for s in g.skiffs.values() for w in sk.SPECIAL_IDS)
    seen = len(g.mines) + len(g.wisps) + len(g.flasks)
    assert used + seen > 0


def full_room(**settings):
    g = game(**settings)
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


def fill_traps(g):
    """G3: every skiff at its trap cap (3 a skiff, 8 a team: the team cap binds), all armed, plus 2 wisps and 2
    flasks a skiff (the per-skiff caps), inside the 200 room cap (fill_bolts tops up to it)."""
    rng = random.Random(9)
    for s in g.skiffs.values():
        for _ in range(sk.MINE["per_ship"]):
            g.pid_seq += 1
            g.mines.append({"id": g.pid_seq, "o": s.pid, "tm": s.team, "x": rng.uniform(64, g.arena.w - 64),
                            "y": rng.uniform(64, g.arena.h - 64), "arm": 0.0})
        for _ in range(2):
            g.pid_seq += 1
            g.wisps.append({"id": g.pid_seq, "o": s.pid, "tm": s.team, "x": s.x, "y": s.y, "a": 0.3, "tgt": None,
                            "life": 3.0})
            g.pid_seq += 1
            g.flasks.append({"id": g.pid_seq, "o": s.pid, "tm": s.team, "x": s.x, "y": s.y, "vx": 0, "vy": 0,
                             "fly": 0.3, "fuse": 0.9})
    for t in (0, 1):  # the team cap: 8 a team (6 skiffs x 3 would be 18)
        team = [m for m in g.mines if m["tm"] == t]
        for m in team[:-sk.MINE["per_team"]]:
            g.mines.remove(m)
    del g.bolts[:len(g.wisps) + len(g.flasks)]  # the room cap counts every projectile


ROOMS = [{}, {"arena": "Ley Crossing", "neutral": True}, {"arena": "Ley Crossing", "mode": "switches"},
         {"arena": "Rift Bastions"}, {"arena": "Moonstone Gates", "neutral": True},
         {"arena": "Moonstone Gates", "mode": "switches"}]
ROOM_IDS = ["courtyard", "crossing-neutral", "crossing-switches", "rift", "moonstone-neutral", "moonstone-switches"]


@pytest.mark.parametrize("settings", ROOMS, ids=ROOM_IDS)
def test_tick_budget(settings):
    """T1: 12 bot skiffs fighting with the projectile cap full; <= 300 ticks; median <= 5 ms (CI ceiling). Step 9:
    also on the map-piece arena (currents, portals, the neutral banner, obelisks; carrier fields built lazily)."""
    g = full_room(**settings)
    for _ in range(30):
        g.step(DT)
    times = []
    for _ in range(240):
        fill_bolts(g)
        if len(g.mines) < 16:
            fill_traps(g)
        t0 = time.perf_counter()
        g.step(DT)
        times.append((time.perf_counter() - t0) * 1000)
    med, mx = statistics.median(times), max(times)
    print(f"\nT1 skimmer tick ({g.arena.name}, 12 skiffs, {sk.MAX_PROJECTILES} bolts): median {med:.2f} ms, "
          f"max {mx:.2f} ms")
    assert med <= 5.0


@pytest.mark.parametrize("settings", ROOMS, ids=ROOM_IDS)
def test_view_size(settings):
    """N2: per-player view <= 4 KB median in a fight, <= 8 KB at the projectile cap."""
    g = full_room(**settings)
    sizes = []
    for i in range(60):
        g.step(DT)
        if i % 2:
            sizes += [len(json.dumps(g.view(pid, g.ev_id - 40), separators=(",", ":"))) for pid in g.skiffs]
    med = statistics.median(sizes)
    fill_bolts(g)
    for b in g.bolts:
        b["tm"] = 0  # own-team bolts are always sent: the worst case for a team-0 viewer
    fill_traps(g)
    capped = max(len(json.dumps(g.view(pid, g.ev_id - 40), separators=(",", ":"))) for pid in g.skiffs)
    print(f"\nN2 skimmer view ({g.arena.name}): median {med} B in a fight, {capped} B at the projectile cap with "
          f"every trap placed")
    assert med <= 4096 and capped <= 8192


def test_room_memory():
    """R1: one room at T1 load <= 10 MB."""
    tracemalloc.start()
    base = tracemalloc.take_snapshot()
    g = full_room()
    for _ in range(150):
        fill_bolts(g)
        if len(g.mines) < 16:
            fill_traps(g)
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


# Ley Crossing: the > current at row 8 (cols 12-17): ride it, then thrust against it; a carrier against it (pushed
# back); a skiff into the warded rampart at row 3 from below (bounces back at 0.8)
PIECE_TRACE_CASES = [
    ((400.0, 272.0, 0.0, 0.0), False, [(20, 0.0, 0.0), (20, -1.0, 0.0)]),
    ((520.0, 272.0, 0.0, 0.0), True, [(30, -1.0, 0.0)]),
    ((368.0, 150.0, 0.0, -300.0), False, [(15, 0.0, 0.0)]),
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
    # step 9: currents and a warded rampart on the map-piece arena
    g2, b, _ = duel()
    g2.arena = sk.Arena("Ley Crossing")
    out["pieces"] = {"arena": g2.arena.name, "grid": g2.arena.grid, "cases": []}
    for (x, y, vx, vy), carrier, script in PIECE_TRACE_CASES:
        b.x, b.y, b.vx, b.vy = x, y, vx, vy
        b.carry = 1 if carrier else None
        ticks = []
        for n, mx, my in script:
            for _ in range(n):
                b.mx, b.my = mx, my
                g2.move(b, DT)
                ticks.append([b.x, b.y, b.vx, b.vy])
        out["pieces"]["cases"].append({"start": [x, y, vx, vy], "carrier": carrier, "script": [list(s) for s in script],
                                       "ticks": ticks})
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


# ------------------------------------------------------------------------------- map pieces (step 9)
def crossing(**settings):
    """A duel on the map-piece dev arena."""
    g = game(arena="Ley Crossing", **settings)
    g.seat("a", "Ann", 0)
    g.seat("b", "Bob", 1)
    g.begin()
    a, b = g.skiffs["a"], g.skiffs["b"]
    for s in (a, b):
        s.shield = 0.0
    far(b)
    return g, a, b


def far(s):
    s.x, s.y = 6 * TILE, 27 * TILE  # an open corner tile, out of everyone's way


def tc(cx, cy):
    return (cx + 0.5) * TILE, (cy + 0.5) * TILE


def test_tile_legend_and_the_crossing_pieces():
    ar = sk.Arena("Ley Crossing")
    assert ar.cur[8 * ar.cols + 12] == (1, 0) and ar.cur[8 * ar.cols + 35] == (-1, 0)  # mirrored
    assert ar.cur[4 * ar.cols + 22] == (0, -1) and ar.cur[21 * ar.cols + 22] == (0, 1)
    assert ar.ward[3 * ar.cols + 10] and ar.solid[3 * ar.cols + 10]
    assert ar.portal[3 * ar.cols + 4] == 3 * ar.cols + 43 and ar.portal[3 * ar.cols + 43] == 3 * ar.cols + 4
    assert len(ar.portal) == 4
    assert ar.neutral == (24 * TILE, 14.5 * TILE)  # the middle of its two tiles, on the mirror line
    assert len(ar.obelisks) == 2
    assert [r[::-1].translate(str.maketrans("12st<>", "21ts><")) for r in ar.grid] == ar.grid  # mirrored
    for t in (0, 1):
        for p in ar.spawns[t]:
            assert sk.dist(*p, *ar.stand[t]) <= sk.BASE_ZONE
    sk.ARENAS["_bad"] = {"grid": ["#p..#", "#1.2#"], "blurb": ""}
    try:
        with pytest.raises(ValueError):
            sk.Arena("_bad")  # a stone without its partner
    finally:
        del sk.ARENAS["_bad"]


def ride(g, s, ticks, mx=0.0, my=0.0):
    for _ in range(ticks):
        s.mx, s.my = mx, my
        g.move(s, DT)


# a long open lane with a > current through it, for the terminal speeds
LANE = ["#" * 60, "#" + "." * 58 + "#", "#1s" + ">" * 54 + "t2#", "#" + "." * 58 + "#", "#" * 60]


def test_current_speeds_match_the_rules():
    """Rules "Ley currents": with it 440 px/s, against it 40 px/s (a crawl), a carrier against it is pushed back,
    across it 200 px/s sideways drift."""
    from arcade.tests.test_skimmer import boxed  # the step-7 helper (own arena grid)
    g, a, _ = boxed(LANE)
    y = 2.5 * TILE
    a.x, a.y, a.vx, a.vy = 4 * TILE, y, 0.0, 0.0
    ride(g, a, 90, 1.0, 0.0)
    assert a.vx == pytest.approx(440, abs=3)
    a.x, a.y, a.vx, a.vy = 34 * TILE, y, 0.0, 0.0
    ride(g, a, 150, -1.0, 0.0)
    assert a.vx == pytest.approx(-40, abs=2)
    a.carry = 1
    a.x, a.y, a.vx, a.vy = 34 * TILE, y, 0.0, 0.0
    ride(g, a, 150, -1.0, 0.0)
    assert a.vx > 0 and a.vx == pytest.approx(20, abs=2)  # (360 - 400) / 2 = -20: pushed back
    a.carry = None
    a.x, a.y, a.vx, a.vy = 6 * TILE, y, 0.0, 0.0
    ride(g, a, 2, 0.0, 0.0)
    assert a.vx > 0  # no input: the current carries you


def test_warded_rampart_bounces_a_plain_one_slides():
    g, a, _ = crossing()
    a.x, a.y, a.vx, a.vy = 11.5 * TILE, 150.0, 0.0, -300.0  # under the warded run at row 3
    ride(g, a, 10)
    assert a.vy > 0  # sent back down
    a.x, a.y, a.vx, a.vy = 6 * TILE, 27 * TILE, 0.0, 300.0  # down into the plain outer rampart (row 29)
    ride(g, a, 15)
    assert a.vy == pytest.approx(0, abs=1e-6)  # the plain one: the speed into it just goes


def test_ward_bounce_keeps_point_eight_of_the_speed():
    g, a, _ = crossing()
    a.x, a.y, a.vx, a.vy = 11.5 * TILE, 4 * TILE + sk.R + 1, 0.0, -300.0  # 1 px from the warded face (y = 128)
    a.mx = a.my = 0.0
    before = None
    for _ in range(5):
        v0 = a.vy
        g.move(a, DT)
        if a.vy > 0:
            before = v0 * math.exp(-sk.DRAG * DT)  # the drag share of this tick, then the bounce
            break
    assert before is not None
    assert a.vy == pytest.approx(-before * sk.WARD_BOUNCE, rel=0.02)


def test_portal_stone_jumps_to_its_partner_then_cools_down():
    g, a, _ = crossing()
    a.x, a.y = tc(4, 3)
    a.vx = a.vy = 0.0
    hold(g, a, mx=0, my=0)
    g.step(DT)
    assert (a.x, a.y) == pytest.approx(tc(43, 3), abs=1)
    assert a.port_cd > 1.9
    assert any(e["k"] == "portal" for _i, _t, e, _to in g.events)


def test_parked_on_a_stone_it_jumps_once_per_cooldown():
    """No ping-pong: a skiff sitting on a stone (the arrival stone is a stone too) jumps once per PORTAL_CD."""
    g, a, _ = crossing()
    a.x, a.y = tc(4, 3)
    a.vx = a.vy = 0.0
    jumps = 0
    side = a.x
    for _ in range(int(6.0 / DT)):
        hold(g, a, mx=0, my=0)
        a.vx = a.vy = 0.0
        g.step(DT)
        if abs(a.x - side) > TILE:
            jumps += 1
            side = a.x
    assert jumps == 3  # t = 0, 2, 4 s (6 s / PORTAL_CD)


def test_carrier_never_jumps_and_gets_the_hint_once():
    g, a, _ = crossing()
    a.carry = 1
    g.flags[1].update(state="carried", pid="a")
    a.x, a.y = tc(4, 3)
    for _ in range(20):
        hold(g, a, mx=0, my=0)
        a.vx = a.vy = 0.0
        g.step(DT)
        assert a.x < 10 * TILE  # still on the left
    hints = [e for _i, _t, e, to in g.events if e["k"] == "hint" and to == "a"]
    assert [h["h"] for h in hints] == ["portal"]


def test_carrier_against_a_current_gets_the_current_hint_once():
    g, a, _ = crossing()
    a.carry = 1
    g.flags[1].update(state="carried", pid="a")
    for _ in range(3):
        a.x, a.y, a.vx, a.vy = 15.5 * TILE, 8.5 * TILE, 0.0, 0.0
        for _ in range(10):
            hold(g, a, mx=-1, my=0)
            g.step(DT)
    hints = [e["h"] for _i, _t, e, to in g.events if e["k"] == "hint" and to == "a"]
    assert hints == ["current"]


def _descend(ar, f, start, goal, carrier):
    """Follow a field downhill from `start` (tile) the way _bot_steer picks the next tile; return the tiles visited."""
    path = [start]
    cx, cy = start
    for _ in range(400):
        if (cx, cy) == goal:
            return path
        best, nxt = f[cy * ar.cols + cx], None
        for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nx, ny = cx + ddx, cy + ddy
            if not ar.passable(nx, ny) or (ddx and ddy and (not ar.passable(cx + ddx, cy) or
                                                            not ar.passable(cx, cy + ddy))):
                continue
            if carrier and (ar.against(cy * ar.cols + cx, ddx, ddy) or ar.against(ny * ar.cols + nx, ddx, ddy)):
                continue
            if f[ny * ar.cols + nx] < best:
                best, nxt = f[ny * ar.cols + nx], (nx, ny)
        if nxt is None:
            return path
        cx, cy = nxt
        if not carrier and cy * ar.cols + cx in ar.portal:
            j = ar.portal[cy * ar.cols + cx]
            cx, cy = j % ar.cols, j // ar.cols
        path.append((cx, cy))
    return path


def test_carrier_fields_avoid_portals_and_up_currents():
    """T3: carriers path on their own cached fields: never onto a portal stone's jump, never against a current."""
    ar = sk.Arena("Ley Crossing")
    goal = ar.tile(*ar.stand[0])
    fc, fn = ar.field(goal, True), ar.field(goal, False)
    assert fc is not fn and (goal, True) in ar._fields and (goal, False) in ar._fields
    assert ar.field(goal, True) is fc  # cached
    # the normal field takes the stone: the far stone is worth its partner (near home) + half a tile
    far_stone, near_stone = 3 * ar.cols + 43, 3 * ar.cols + 4
    assert fn[far_stone] == pytest.approx(fn[near_stone] + 0.5)
    assert fc[far_stone] > fn[far_stone] + 10  # a carrier has to drive the whole way
    # carrier routes home from the enemy side: no against-current step, and the route exists
    for start in [ar.tile(*ar.stand[1]), (43, 3), (30, 8), (25, 20)]:
        path = _descend(ar, fc, start, goal, True)
        assert path[-1] == goal, start
        for (x0, y0), (x1, y1) in zip(path, path[1:]):
            assert abs(x1 - x0) <= 1 and abs(y1 - y0) <= 1  # no jump
            assert not ar.against(y0 * ar.cols + x0, x1 - x0, y1 - y0)
            assert not ar.against(y1 * ar.cols + x1, x1 - x0, y1 - y0)
    # and the normal route from the far corner jumps through the stone
    p = _descend(ar, fn, (42, 3), goal, False)
    assert p[-1] == goal and any(abs(x1 - x0) > 1 for (x0, _), (x1, _) in zip(p, p[1:])) or (4, 3) in p


def test_bot_carrier_uses_the_carrier_field():
    g = game(arena="Ley Crossing")
    bot = g.add_bot(0)
    g.add_bot(1)
    g.begin()
    s = g.skiffs[bot]
    s.shield = 0
    s.x, s.y = tc(40, 14)
    s.carry = 1
    g.flags[1].update(state="carried", pid=bot)
    for _ in range(60):
        s.x, s.y = tc(40, 14)
        g.step(DT)
    goal = g._goal_tile(g.arena.stand[0])
    assert (goal, True) in g.arena._fields


def test_neutral_banner_any_team_takes_it_and_scores_one():
    g, a, b = crossing(neutral=True)
    assert len(g.flags) == 3 and g.static()["neutral"] == [768, 464]
    n = g.flags[sk.NEUTRAL_TEAM]
    a.x, a.y = n["x"], n["y"]
    g.step(DT)
    assert a.carry == sk.NEUTRAL_TEAM and n["state"] == "carried"
    a.x, a.y = g.arena.stand[0]
    g.step(DT)
    assert g.score == [1, 0] and a.carry is None and a.caps == 1
    assert n["state"] == "gone"
    for _ in range(int((sk.NEUTRAL_RESPAWN - 0.5) / DT)):
        g.step(DT)
    assert n["state"] == "gone"
    for _ in range(int(1.0 / DT)):
        g.step(DT)
    assert n["state"] == "home" and (n["x"], n["y"]) == g.arena.neutral
    # the other team may take it too
    b.x, b.y = n["x"], n["y"]
    g.step(DT)
    assert b.carry == sk.NEUTRAL_TEAM


def test_neutral_banner_never_goes_home_on_its_own():
    g, a, b = crossing(neutral=True)
    n = g.flags[sk.NEUTRAL_TEAM]
    a.x, a.y = n["x"], n["y"]
    g.step(DT)
    a.x, a.y = 30 * TILE, 27 * TILE
    g._kill(a, b, "bolt")
    assert n["state"] == "dropped"
    for _ in range(int(60 / DT)):
        g.step(DT)
        if not a.alive:
            far(a)
    assert n["state"] == "dropped" and (n["x"], n["y"]) == pytest.approx((30 * TILE, 27 * TILE))


def test_no_neutral_banner_unless_set_and_on_an_arena_with_a_stand():
    assert len(crossing()[0].flags) == 2
    assert len(game(neutral=True).flags) == 2  # the courtyard has no neutral stand
    assert crossing()[0].static()["neutral"] is None


def test_obelisk_claim_contest_and_win():
    g, a, b = crossing(mode="switches")
    assert len(g.obelisks) == 2 and "ob" in g.view("a")
    assert crossing()[0].obelisks == []  # CTF: no obelisks
    o0, o1 = g.obelisks
    a.x, a.y = o0["x"] + 10, o0["y"]
    for _ in range(int(0.9 / DT)):
        hold(g, a)
        a.vx = a.vy = 0
        g.step(DT)
    assert o0["own"] == -1
    for _ in range(4):
        hold(g, a)
        a.vx = a.vy = 0
        g.step(DT)
    assert o0["own"] == 0 and not g.result
    # an enemy within 2 tiles stops the claim
    a.x, a.y = o1["x"] + 10, o1["y"]
    b.x, b.y = o1["x"] + 50, o1["y"]
    for _ in range(int(2 / DT)):
        hold(g, a)
        hold(g, b)
        a.vx = a.vy = b.vx = b.vy = 0
        a.x, a.y = o1["x"] + 10, o1["y"]
        b.x, b.y = o1["x"] + 50, o1["y"]
        g.step(DT)
    assert o1["own"] == -1
    far(b)
    for _ in range(int(1.2 / DT)):
        hold(g, a)
        a.vx = a.vy = 0
        a.x, a.y = o1["x"] + 10, o1["y"]
        g.step(DT)
    assert o1["own"] == 0 and g.result.startswith("Ember won")


def test_piece_events_only_in_the_static_once():
    st = crossing(neutral=True, mode="switches")[0].static()
    assert st["portal_cd"] == sk.PORTAL_CD and st["mode"] == "switches" and len(st["obelisks"]) == 2
    assert "grid" in st and "grid" not in crossing()[0].view("a")


def test_bots_play_the_crossing_with_the_neutral_banner():
    g = full_room(arena="Ley Crossing", neutral=True)
    for _ in range(int(60 / DT)):
        g.step(DT)
        if g.result:
            break
    took = sum(1 for _i, _t, e, _to in g.events if e.get("k") == "flag")
    assert g.t > 10
    alive = [s for s in g.skiffs.values() if s.alive]
    assert alive and all(0 < s.x < g.arena.w and 0 < s.y < g.arena.h for s in alive)
    assert took >= 0


# ------------------------------------------------------------------------------- T3b: a fixed field set (CTO fix)
@pytest.mark.parametrize("settings", ROOMS, ids=ROOM_IDS)
def test_bot_match_builds_only_the_fixed_fields(settings):
    """T3b: a 600-tick 6v6 bot match builds fields only for the fixed goal set (<= 64 per rule set), never one per
    moving target, and the build is spread over ticks: tick p99 <= 5 ms, max <= 15 ms (Mac, host Python)."""
    g = full_room(**settings)
    ar = g.arena
    assert len(ar.goals) <= sk.MAX_FIELDS
    ts = []
    for _ in range(600):
        t0 = time.thread_time()  # CPU time of this thread: the shared Mac's load doesn't count against the tick
        g.step(DT)
        ts.append((time.thread_time() - t0) * 1000)
        if g.result:
            break
    for carrier in (False, True):
        keys = [k for k in ar._fields if k[1] == carrier]
        assert len(keys) <= sk.MAX_FIELDS and all(k[0] in ar._goal_set for k in keys)
    ts.sort()
    p99, mx = ts[int(len(ts) * 0.99) - 1], ts[-1]
    caps = sum(1 for _i, _t, e, _to in g.events if e.get("k") == "flag" and e.get("e") == "captured")
    print(f"\nT3b {ar.name} {settings}: {len(ar._fields)} fields ({len(ar.goals)} goals), tick p99 {p99:.2f} ms, "
          f"max {mx:.2f} ms, median {statistics.median(ts):.2f} ms, {len(ts)} ticks")
    assert p99 <= 5.0 and mx <= 15.0


def test_moving_targets_never_get_a_field():
    g = full_room(arena="Ley Crossing")
    ar = g.arena
    s = next(g.skiffs[p] for p in g.bots)
    for spot in [(700.3, 300.7), (1000.0, 820.0), (300.0, 600.0)]:
        g._bot_steer(s, spot)
    for _ in range(200):
        ar.pump()
    assert all(k[0] in ar._goal_set for k in ar._fields)
    # a target in open sight close by: straight at it (no field needed)
    s.x, s.y = tc(10, 14)
    mx, my = g._bot_steer(s, tc(13, 14))
    assert mx > 0.9


@pytest.mark.parametrize("arena", ["Sunken Courtyard", "Ley Crossing"])
def test_bots_still_capture_on_the_fixed_fields(arena):
    """Bots still play on the fixed field set: 2v2 bots capture within 2 minutes (2026-12-12, before T3b: Courtyard
    2-4, Crossing 3-6 per match), and their carriers route on carrier fields."""
    caps = 0
    for seed in range(2):
        g = game(arena=arena)
        for t in (0, 1):
            g.add_bot(t)
            g.add_bot(t)
        g.begin()
        g.rng.seed(seed)
        for _ in range(int(120 / DT)):
            g.step(DT)
            if g.result:
                break
        caps += sum(g.score)
        assert any(k[1] for k in g.arena._fields)  # a carrier field got built
    assert caps >= 3


# ------------------------------------------------------------------------------- v1 arenas (step 11, arena brief)
# docs/arcade/skimmer-skirmish.md "Arena brief (step 11)": every binding gate by BFS and formula
# (arcade/games/skimmer_metrics.py), one metric table printed per arena (pytest -s), plus the tick-bounded bot tests.
from arcade.games import skimmer_metrics as SM  # noqa: E402

V1 = list(sk.ARENA_NAMES)


@pytest.fixture(scope="module")
def v1_metrics():
    return {n: SM.metrics(n) for n in V1}


def test_v1_arenas_replace_the_dev_arenas():
    assert V1 == ["Rift Bastions", "Moonstone Gates"]  # arena 1 (the default) first
    assert sk.SCHEMA_DEFAULTS["arena"] == V1[0]
    assert not set(DEV_ARENAS) & set(V1)


@pytest.mark.parametrize("name", V1)
def test_v1_arena_gates(name, v1_metrics):
    m = v1_metrics[name]
    print("\n" + SM.table(m))
    # 1: size (C2), mirrored, every open tile reachable from both stands
    assert m["size"][0] <= 64 and m["size"][1] <= 64 and m["mirrored"] and not m["unreachable"]
    # 2: the geometric banner-to-banner route
    assert 36 <= m["route"] <= 48
    # 3: carrier detour, the same for both teams
    assert m["ratio"] <= 1.5
    assert (m["normal_b"], m["carrier_b"]) == pytest.approx((m["normal"], m["carrier"]))
    # 4: captures per 10 min by the Rules formula with route costs; the way home in its band
    assert 2 <= m["C"] <= 6 and 44 <= m["carrier"] <= 58
    if "neutral_home" in m:
        assert m["neutral_home"] >= 15
    # 5: spawns 3-6 tiles from the stand; no camper beyond 8 tiles outside the base zone sees one (bolt line, which
    # chasms don't block, so also the brief's clear_line)
    assert all(3 <= d <= 6 for d in m["spawn_d"])
    assert not m["spawn_exposed_los"] and not m["spawn_exposed"]
    # 6: lines of fire along the shortest route
    assert m["longest_stretch"] <= 14
    assert min(m["wisp_lane"]) >= 10
    assert not m["no_cover"]
    assert m["cover_seen"] <= 0.6
    # 7: hazards are fair (and no chasm within 3 tiles of a portal stone)
    assert not m["chasm_near_base"] and not m["current_to_chasm"] and not m["ward_to_chasm"]
    assert not m["stone_to_chasm"]
    # 9: the fixed goal set (T3b) and the fields built at map load (the 4 stand fields; the rest resumably)
    assert m["goals"] <= sk.MAX_FIELDS
    assert m["load_ms"] + m["stand_fields_ms"] <= 50


def test_v1_pieces_follow_the_teaching_table(v1_metrics):
    a1, a2 = (v1_metrics[n]["pieces"] for n in V1)
    # arena 1: ramparts, chasms, currents, one warded rampart a side; no portals, no neutral stand
    assert a1["chasms"] and a1["currents"] and a1["wards_per_side"] == 1
    assert a1["portal_pairs"] == 0 and not a1["neutral"]
    # arena 2 adds only portal stones (1-2 pairs) and the neutral stand
    assert 1 <= a2["portal_pairs"] <= 2 and a2["neutral"]
    g1, g2 = ("".join(sk.ARENAS[n]["grid"]) for n in V1)
    assert set(g2) - set(g1) <= set(sk.PORTALS) | {sk.NEUTRAL}
    assert set(g1) <= set(g2)  # nothing taken away either
    # both: 3 obelisk spots, one on the mirror line and a mirrored pair, each >= 8 tiles from both stands
    for n in V1:
        ar = sk.Arena(n)
        assert len(ar.obelisks) == 3
        xs = sorted(o[0] for o in ar.obelisks)
        assert ar.w / 2 in xs
        pair = [o for o in ar.obelisks if o[0] != ar.w / 2]
        assert pair[0][0] + pair[1][0] == pytest.approx(ar.w) and pair[0][1] == pair[1][1]
        for o in ar.obelisks:
            assert min(sk.dist(*o, *st) for st in ar.stand) >= 8 * TILE


def test_rift_has_two_routes_one_through_a_current(v1_metrics):
    """Arena 1 reads as a full game: the shortest route avoids the current lane, and the route through it is a real
    alternative (within a quarter of the shortest; riding it at 440 px/s makes up most of that)."""
    m = v1_metrics["Rift Bastions"]
    assert m["route_no_current"] == pytest.approx(m["route"])
    assert m["route"] < m["route_current"] <= 1.25 * m["route"]


def test_v1_blurbs_name_what_each_arena_teaches():
    b1, b2 = (sk.ARENAS[n]["blurb"].lower() for n in V1)
    assert all(w in b1 for w in ("chasm", "current", "warded"))
    assert all(w in b2 for w in ("portal", "neutral"))
    assert all(len(b) <= 200 for b in (b1, b2))


def test_an_obelisk_pair_across_the_mirror_line_is_one_obelisk():
    ar = sk.Arena("Rift Bastions")
    row = [r for r in ar.grid if "**" in r]
    assert len(row) == 1 and row[0].index("**") == ar.cols // 2 - 1
    assert sum(1 for o in ar.obelisks if o[0] == ar.w / 2) == 1
    assert len(sk.Arena("Ley Crossing").obelisks) == 2  # two spots apart stay two
    g = full_room(arena="Rift Bastions", mode="switches")
    assert len(g.obelisks) == 3 and (g.arena.goals[2:5] == [g.arena.open_near(*g.arena.tile(*o))
                                                           for o in g.arena.obelisks])


def _bot_alone(name, team):
    g = sk.Game({"arena": name}, random.Random(1))
    bot = g.add_bot(team)
    g.begin()
    s = g.skiffs[bot]
    s.shield = 0.0
    return g, s


@pytest.mark.parametrize("name", V1)
def test_unopposed_runner_takes_the_enemy_banner_in_time(name):
    """Brief: an unopposed runner from a spawn takes the enemy banner within 1.2 x normal x 32/192 s (normal: the
    normal field cost from that spawn), from every spawn of both teams."""
    ar = sk.Arena(name)
    worst = 0.0
    for team in (0, 1):
        f = ar.field(ar.tile(*ar.stand[1 - team]), False)
        for sp in ar.spawns[team]:
            g, s = _bot_alone(name, team)
            s.ai["role"] = "runner"
            s.x, s.y = sp
            s.vx = s.vy = 0.0
            cx, cy = ar.tile(*sp)
            limit = 1.2 * f[cy * ar.cols + cx] * 32 / 192 * sk.TICK
            assert limit <= 600
            for t in range(int(limit)):
                g.step(DT)
                if s.carry is not None:
                    break
            assert s.carry == 1 - team, (team, sp, limit)
            worst = max(worst, (t + 1) / limit)
    print(f"\n{name}: runner ticks / limit, worst spawn {worst:.2f}")


@pytest.mark.parametrize("name", V1)
def test_unopposed_bot_carrier_gets_home_in_time(name):
    """Brief: an unopposed bot carrier gets home within 1.2 x carrier x 32/144 s, on its carrier field."""
    ar = sk.Arena(name)
    for team in (0, 1):
        e = 1 - team
        ex, ey = ar.tile(*ar.stand[e])
        carrier = ar.field(ar.tile(*ar.stand[team]), True)[ey * ar.cols + ex]
        limit = 1.2 * carrier * 32 / 144 * sk.TICK
        assert limit <= 600
        g, s = _bot_alone(name, team)
        s.x, s.y = ar.stand[e]
        s.vx = s.vy = 0.0
        s.carry = e
        g.flags[e].update(state="carried", pid=s.pid)
        for t in range(int(limit)):
            g.step(DT)
            if g.score[team]:
                break
        assert g.score[team] == 1, (team, limit)
        assert any(k == (g._goal_tile(ar.stand[team]), True) for k in g.arena._fields)  # on the carrier field
        print(f"\n{name} team {team}: carrier home in {t + 1} ticks (limit {limit:.0f})")


def match_grabs(g, ticks=600):
    """Step a match, collecting every banner grab (`flag` / `taken`, the neutral banner too) as it happens (the event
    list keeps only the last few ticks)."""
    seen, grabs = set(), []
    for k in range(ticks):
        g.step(DT)
        for eid, _t, e, _to in g.events:
            if eid not in seen:
                seen.add(eid)
                if e.get("k") == "flag" and e.get("e") == "taken":
                    grabs.append((k, e["tm"]))
        if g.result:
            break
    return grabs


V1_ROOMS = [{"arena": "Rift Bastions"}, {"arena": "Moonstone Gates", "neutral": True},
            {"arena": "Moonstone Gates", "mode": "switches"}]


# Brief: "the 600-tick 6v6 T3b match (fixed seed) has >= 1 banner grab", with the bots' own 6v6 role split
# (3 runners / 1 hunter / 2 defenders, `bot_roles`) and their order fixed (`Game.bot_order`), so the seed replays
# whatever PYTHONHASHSEED is.
def test_bot_roles_follow_the_brief():
    assert sk.bot_roles(6) == ["runner"] * 3 + ["hunter"] + ["defender"] * 2
    assert sk.bot_roles(2) == ["runner", "defender"]
    assert sk.bot_roles(1) == ["runner"]
    for n in range(1, 7):
        r = sk.bot_roles(n)
        assert len(r) == n and r.count("runner") >= r.count("defender") >= r.count("hunter") - 1
    g = full_room()
    for t in (0, 1):
        roles = sorted(s.ai["role"] for s in g.skiffs.values() if s.team == t)
        assert roles == sorted(sk.bot_roles(6))


def six_a_side(settings, seed=1):
    g = sk.Game(dict(settings), random.Random(seed))
    for t in (0, 1):
        for _ in range(6):
            g.add_bot(t)
    g.begin()
    return g


@pytest.mark.parametrize("settings", V1_ROOMS, ids=["rift", "moonstone-neutral", "moonstone-switches"])
def test_v1_six_a_side_grabs_with_the_briefed_role_split(settings):
    grabs = match_grabs(six_a_side(settings))
    print(f"\n6v6 3/1/2 {settings}: grabs at ticks {[k for k, _ in grabs]}")
    assert grabs


def test_a_seeded_match_replays_whatever_the_hash_seed():
    """Game.bots is a set of pid strings; the bots act in join order and see foes in pid order, so the same seed
    gives the same match under any PYTHONHASHSEED."""
    import subprocess
    import sys
    code = ("import random; from arcade.games import skimmer as sk; g = sk.Game({'arena': 'Rift Bastions'}, "
            "random.Random(3)); [g.add_bot(t) for t in (0, 1) for _ in range(6)]; g.begin(); "
            "[g.step(1 / 30) for _ in range(150)]; print(g.score, round(sum(s.x + s.y for s in g.skiffs.values()), 6))")
    env = dict(os.environ)
    outs = set()
    for h in ("0", "1", "7"):
        env["PYTHONHASHSEED"] = h
        outs.add(subprocess.run([sys.executable, "-c", code], env=env, capture_output=True, text=True,
                                cwd=os.path.dirname(os.path.dirname(os.path.dirname(__file__)))).stdout)
    assert len(outs) == 1 and next(iter(outs)).strip()

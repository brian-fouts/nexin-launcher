"""Skimmer Skirmish Switches mode (open-work 2026-12-14 step 7; brief docs/arcade/skimmer-skirmish.md "Step 7 brief:
Switches mode"; CTO OW7). Math and scripted ticks only: no bot simulation decides a gate here."""
import math
import statistics
import time

import pytest

from arcade.games import skimmer as sk
from arcade.games import skimmer_metrics as skm
from arcade.tests.test_skimmer import fill_bolts, fill_specials, game
from arcade.games.skimmer_maps import TILE

DT = sk.DT
# the brief's table: D (tiles) and T at w = 0 / 5 / 10 / 30
TABLE = {"Orbital Yards": (43.38, (18, 23, 28, 48)), "Relay Station": (43.21, (18, 23, 28, 48))}
WAITS = (0, 5, 10, 30)


def floor_t(ar, w):
    """The brief's floor: pen wait + the farthest trip at SPEED + the claim + the 4-tile duel."""
    return w + sk.switch_reach(ar) * TILE / sk.SPEED + sk.OBELISK_CLAIM + sk.SWITCH_DUEL


def reach_by_metrics(ar):
    """D again from skimmer_metrics' own geometric BFS (independent of Arena.geo_from) and the normal field."""
    d = 0.0
    for o in ar.obelisks:
        g = ar.open_near(*ar.tile(*o))
        geo, f = skm.geo(ar, g), ar.field(g, False)
        for t in (0, 1):
            for p in ar.spawns[t]:
                i = ar.tile(*p)
                d = max(d, geo.get(i, 0.0), f[i[1] * ar.cols + i[0]])
    return d


@pytest.mark.parametrize("name", sk.ARENA_NAMES)
def test_hold_time_formula_per_arena(name):
    """Done 1: T(w) >= w + D x 32 / 96 + 1.0 + 1.6 and at most 1 s more; the brief's table; D within 0.1 tile."""
    ar = sk.Arena(name)
    d = sk.switch_reach(ar)
    assert d == pytest.approx(reach_by_metrics(ar), abs=1e-6)
    assert len(ar.obelisks) == 3
    for w in WAITS:
        t = sk.switch_hold_time(name, w)
        assert isinstance(t, int)
        assert floor_t(ar, w) <= t <= floor_t(ar, w) + 1
    if name in TABLE:
        assert d == pytest.approx(TABLE[name][0], abs=0.1)
        assert tuple(sk.switch_hold_time(ar, w) for w in WAITS) == TABLE[name][1]
    print(f"\n{name}: D {d:.2f} tiles, T(0/5/10/30) = {[sk.switch_hold_time(ar, w) for w in WAITS]}")


def test_duel_constant_is_the_normal_4_tile_duel():
    assert 100 / (60 * 0.81 + 15.1) <= sk.SWITCH_DUEL <= 100 / (60 * 0.81 + 15.1) + 0.05


def switches(name="Orbital Yards", wait=5, pen_start=False, neutral=False):
    """A Switches room with one human per team, on a launcher arena."""
    g = game(pen_start=pen_start, arena=name, mode="switches", respawn_wait=wait, neutral=neutral)
    g.seat("a", "Ann", 0)
    g.seat("b", "Bob", 1)
    g.begin()
    return g, g.skiffs["a"], g.skiffs["b"]


def park(g, *ships):
    """Out of everyone's way and out of the claim radius: in their pens (dead ships never claim)."""
    for s in ships:
        s.alive, s.respawn = False, 1e9


def own_all(g, team):
    for o in g.obelisks:
        o["own"] = team


def run(g, seconds, each=None):
    for _ in range(round(seconds / DT)):
        if each:
            each()
        g.step(DT)


@pytest.mark.parametrize("name", sk.ARENA_NAMES)
def test_start_rush_is_always_contested(name):
    """Done 2: all 3 switches go to team 0 the tick every team 1 ship is killed. The match has no result at T - 0.1 s;
    a team 1 ship that respawns at its farthest spawn and flies the route at SPEED reaches the farthest switch with
    >= 1.0 + 1.6 s to spare (and its uncontested claim stops the countdown); with nobody contesting, team 0 wins at
    T + 0.1 s."""
    wait = 5
    g, a, b = switches(name, wait)
    park(g, a)
    ar = g.arena
    # the farthest trip: spawn spot and switch
    best = None
    for p in ar.spawns[1]:
        for i, o in enumerate(g.obelisks):
            path, length = skm.route_path(ar, ar.tile(*p), ar.open_near(*ar.tile(o["x"], o["y"])))
            if best is None or length > best[0]:
                best = (length, p, i, path)
    length, spot, far_i, path = best
    own_all(g, 0)
    g._kill(b, None, "bolt")  # just killed: the full pen wait
    assert not b.alive and b.respawn == pytest.approx(wait)
    g.step(DT)
    assert g.hold_team == 0 and g.hold_left == pytest.approx(g.hold_need - 0, abs=DT)
    T = g.hold_need
    assert T == sk.switch_hold_time(name, wait)
    start = g.t
    # the defender: out of the pen at its farthest spawn, then along the route at SPEED (scripted, no physics)
    while not b.alive:
        g.command(b.pid, {"mx": 1})  # you leave the pen by moving
        g.step(DT)
    g.command(b.pid, {"mx": 0})
    b.x, b.y = spot
    b.shield = 0.0
    walked = [0.0]
    pts = [skm.tc(t) for t in path]

    def fly():
        walked[0] += sk.SPEED * DT
        k, left = 0, walked[0]
        while k + 1 < len(pts) and left >= sk.dist(*pts[k], *pts[k + 1]):
            left -= sk.dist(*pts[k], *pts[k + 1])
            k += 1
        if k + 1 < len(pts):
            (x1, y1), (x2, y2) = pts[k], pts[k + 1]
            f = left / sk.dist(x1, y1, x2, y2)
            b.x, b.y = x1 + (x2 - x1) * f, y1 + (y2 - y1) * f
        else:
            b.x, b.y = g.obelisks[far_i]["x"], g.obelisks[far_i]["y"]
        b.vx = b.vy = 0.0
    o = g.obelisks[far_i]
    while sk.dist(b.x, b.y, o["x"], o["y"]) > sk.OBELISK_R:
        fly()
        g.step(DT)
        assert not g.result
    arrive = g.t - start
    spare = T - arrive
    print(f"\n{name}: T {T} s, defender at the farthest switch after {arrive:.2f} s, {spare:.2f} s to spare")
    assert arrive <= wait + length * TILE / sk.SPEED + 0.2
    assert spare >= sk.OBELISK_CLAIM + sk.SWITCH_DUEL
    # nobody guards it: the claim lands before T and the countdown stops
    run(g, sk.OBELISK_CLAIM + 0.1, lambda: setattr(b, "vx", 0.0))
    assert o["own"] == 1 and g.hold_team == -1 and not g.result
    assert g.t - start < T - 0.1

    # uncontested: no result at T - 0.1, team 0's at T + 0.1
    g2, a2, b2 = switches(name, wait)
    park(g2, a2, b2)
    own_all(g2, 0)
    g2.step(DT)
    run(g2, T - 0.1 - DT)
    assert not g2.result and g2.hold_left == pytest.approx(0.1, abs=DT + 1e-9)
    run(g2, 0.2)
    assert g2.result == "Red held all 3 switches"
    assert g2.summary()["teams"][0]["won"] and g2.summary()["teams"][0]["name"] == "Red"


def claim(g, s, o, seconds):
    """Ship s sits on switch o for `seconds`."""
    def sit():
        s.x, s.y = o["x"] + 6, o["y"]
        s.vx = s.vy = 0.0
    run(g, seconds, sit)


def test_retake_resets_the_countdown_and_a_rehold_needs_a_full_T():
    """Done 3: a team 1 claim completing at T - 1 s stops the countdown (reset, not pause); re-holding all 3 needs a
    full T again."""
    g, a, b = switches()
    park(g, a)
    b.shield = 0.0
    T = g.hold_need
    own_all(g, 0)
    g.step(DT)
    assert g.hold_team == 0
    t0 = g.t
    o = g.obelisks[0]
    run(g, T - 2 - DT)  # b starts its claim 2 s before the end: it completes at T - 1 s
    claim(g, b, o, sk.OBELISK_CLAIM + DT)
    assert g.t - t0 <= T - 1 + 2 * DT
    assert o["own"] == 1 and g.hold_team == -1 and g.hold_left == 0 and not g.result
    stops = [e for _i, _t, e, _to in g.events if e.get("k") == "obelisk" and e.get("stop")]
    assert stops and stops[-1]["tm"] == 1 and stops[-1]["nm"] == o["nm"]
    assert "ht" not in g.view("a")
    run(g, 3.0)  # the stopped countdown doesn't run on
    assert not g.result
    # team 0 retakes it: a fresh, full T
    park(g, b)
    a.alive, a.shield = True, 0.0
    claim(g, a, o, sk.OBELISK_CLAIM + DT)
    assert o["own"] == 0 and g.hold_team == 0
    t1 = g.t
    assert g.hold_left == pytest.approx(T, abs=2 * DT)
    park(g, a)
    run(g, T - 0.2)
    assert not g.result and g.t - t1 < T
    run(g, 0.4)
    assert g.result == "Red held all 3 switches"


def test_switches_mode_has_no_flags_two_teams_and_a_clock_end():
    """Done 4: flags == [] even with Neutral on; clock end 2 - 1 -> the 2 wins, 1 - 1 (one unowned) -> draw; 2 teams."""
    g, a, b = switches("Relay Station", neutral=True)
    assert g.arena.neutral and g.flags == [] and g.static()["neutral"] is None
    assert len(g.obelisks) == 3 and g.static()["hold_t"] == g.hold_need
    park(g, a, b)
    for o, own in zip(g.obelisks, (1, 1, 0)):
        o["own"] = own
    g.time_left = 0.5 * DT
    g.step(DT)
    assert g.result == "Green won 2-1 on switches"
    assert g.summary()["teams"][0]["name"] == "Green" and g.summary()["teams"][0]["note"] == "2 switches held"
    g, a, b = switches()
    park(g, a, b)
    for o, own in zip(g.obelisks, (0, 1, -1)):
        o["own"] = own
    g.step(DT)
    g.time_left = 0.5 * DT
    g.step(DT)
    assert g.result == "Draw 1-1" and g.summary()["teams"][0]["draw"]
    # always 2 teams: the lobby can't ask for more, and 12 seats fill Red and Green only
    g = game(arena="Orbital Yards", mode="switches", teams=4)
    assert g.seat("h", "Hal", 3)
    for t in (0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2):
        g.add_bot(t)
    assert {s.team for s in g.skiffs.values()} == {0, 1} and len(g.skiffs) == 12
    assert sk.settings_ok({"mode": "switches", "teams": 4}) == {**sk.SCHEMA_DEFAULTS, "mode": "switches", "teams": 2}
    assert g.static()["teams"] == ["Red", "Green"]  # step 9: TEAM_NAMES has 4, a 2-team room names 2


def test_claim_events_names_board_and_end_board_claims():
    """The news carries the switch's name and the team; the board slot shows switches held; the end board shows
    claims and kills per player."""
    g, a, b = switches()
    park(g, b)
    a.shield = 0.0
    names = sorted(o["nm"] for o in g.obelisks)
    assert names == ["north", "south-east", "south-west"]
    o = g.obelisks[0]
    claim(g, a, o, sk.OBELISK_CLAIM + DT)
    ev = [e for _i, _t, e, _to in g.events if e.get("k") == "obelisk"]
    assert ev[-1]["tm"] == 0 and ev[-1]["nm"] == "north" and ev[-1]["stop"] is False
    assert g.view("a")["score"] == [1, 0] and a.claims == 1
    for o in g.obelisks[1:]:
        claim(g, a, o, sk.OBELISK_CLAIM + DT)
    v = g.view("b")
    assert v["score"] == [3, 0] and v["ht"][0] == 0 and 0 < v["ht"][1] <= g.hold_need
    assert [e for _i, _t, e, _to in g.events if e.get("k") == "hold"][-1]["T"] == g.hold_need
    run(g, g.hold_need + 0.2)
    s = g.summary()
    assert [c[0] for c in s["cols"]][:3] == ["cl", "k", "d"] and "c" not in [c[0] for c in s["cols"]]
    assert s["teams"][0]["players"][0]["cl"] == 3


def test_a_contested_switch_is_not_claimed():
    g, a, b = switches()
    a.shield = b.shield = 0.0
    o = g.obelisks[1]

    def both():
        a.x, a.y, b.x, b.y = o["x"] + 6, o["y"], o["x"] + 50, o["y"]
        a.vx = a.vy = b.vx = b.vy = 0.0
    run(g, 2.0, both)
    assert o["own"] == -1


@pytest.mark.parametrize("name", sk.ARENA_NAMES)
def test_sightlines_against_the_half_view(name):
    """Done 6 (G6), measured against HALF_SCREEN = BOT_SCREEN / TILE (13.6 x 4.85 tiles): (a) no spawn spot or flag
    stand (either team's, or the neutral one) inside a switch's half-view box; (b) no two switches share one."""
    ar = sk.Arena(name)
    hw, hh = skm.HALF_SCREEN
    assert (hw, hh) == pytest.approx((13.6, 4.85), abs=0.02)

    def inside(p, q):
        return abs(p[0] - q[0]) / TILE <= hw and abs(p[1] - q[1]) / TILE <= hh
    spots = [p for t in (0, 1) for p in ar.spawns[t]] + list(ar.stand) + ([ar.neutral] if ar.neutral else [])
    for o in ar.obelisks:
        assert not [p for p in spots if inside(o, p)], (name, o)
    obs = ar.obelisks
    for i in range(len(obs)):
        for j in range(i + 1, len(obs)):
            assert not inside(obs[i], obs[j]), (name, obs[i], obs[j])


def test_bots_take_guard_and_retake():
    """Bots (brief): the nearest switch the team doesn't own; when the team holds all 3, one bot per switch guards it
    (nearest first) and the rest hunt; when the enemy holds all 3, every bot goes to its nearest enemy switch."""
    g = game(arena="Orbital Yards", mode="switches")
    for t in (0, 1):
        for _ in range(4):
            g.add_bot(t)
    g.begin()
    red = [g.skiffs[p] for p in g.bot_order if g.skiffs[p].team == 0]
    obs = g.obelisks
    for k, s in enumerate(red):
        o = obs[k % 3]
        s.x, s.y = o["x"] + 40 + k, o["y"]
    # nothing owned: each goes to its nearest switch
    for s in red:
        gx, gy = g._bot_switch_goal(s, [])
        assert (gx, gy) == min(((o["x"], o["y"]) for o in obs), key=lambda p: sk.dist(s.x, s.y, *p))
    own_all(g, 1)  # the enemy holds all 3: all go to the nearest enemy switch
    assert all(g._bot_switch_goal(s, []) in [(o["x"], o["y"]) for o in obs] for s in red)
    own_all(g, 0)  # Red holds all: 3 guards, one per switch, nearest first; the 4th hunts
    guards = g.switch_guards(0)
    assert sorted(guards.values()) == [0, 1, 2] and len(guards) == 3
    assert red[3].pid not in guards  # the farther of the two at switch 0
    for s in red[:3]:
        o = obs[guards[s.pid]]
        assert g._bot_switch_goal(s, []) == (o["x"], o["y"])
    obs[2]["own"] = 1  # one lost: the nearest bots go to retake it
    assert g._bot_switch_goal(red[2], []) == (obs[2]["x"], obs[2]["y"])


def test_bots_play_switches_and_claim():
    g = game(arena="Orbital Yards", mode="switches", respawn_wait=0)
    for t in (0, 1):
        for _ in range(3):
            g.add_bot(t)
    g.begin()
    run(g, 40.0)
    assert any(o["own"] >= 0 for o in g.obelisks)
    assert sum(s.claims for s in g.skiffs.values()) >= 1


@pytest.mark.parametrize("name", sk.ARENA_NAMES)
def test_tick_budget_in_switches(name):
    """Done 8 (T1 in Switches, OW7): 12 bot ships with the projectile cap full, median tick <= 3 ms (host CPU time;
    the switch check reuses the tick's hit grid: O(switches x ships in radius))."""
    from arcade.tests.test_skimmer import full_room
    g = full_room(arena=name, mode="switches")
    for _ in range(30):
        g.step(DT)
    times = []
    for _ in range(240):
        fill_bolts(g)
        if len(g.rics) < 16:
            fill_specials(g)
        t0 = time.thread_time()
        g.step(DT)
        times.append((time.thread_time() - t0) * 1000)
    med = statistics.median(times)
    print(f"\nT1 Switches ({name}, 12 ships, cap full): median {med:.2f} ms CPU")
    if med > 3.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: T1 Switches median ms {med} over its 3.0 budget (cto I2b)")
    assert med <= 6.0


def test_switch_check_uses_the_hit_grid():
    """The switch check reads only the 3 x 3 hit-grid cells round each switch, not every ship."""
    g, a, b = switches()
    seen = []
    real = g._buckets

    def spy():
        grid = real()
        seen.append(grid)
        return grid
    g._buckets = spy
    g.bolts.append({"id": 1, "o": "-", "tm": 0, "x": 5 * TILE, "y": 5 * TILE, "vx": 1.0, "vy": 0.0, "life": 1.0})
    g.step(DT)
    assert len(seen) == 1  # _fly's grid, reused by the switches this tick
    g.bolts.clear()
    g.step(DT)
    assert len(seen) == 2  # no bolts: the switches build it once
    assert math.isfinite(g.hold_left)


def test_no_number_changes():
    """Done 9: Switches adds no weapon, speed or arena number."""
    assert sk.SPEED == 96 and sk.OBELISK_CLAIM == 1.0 and sk.OBELISK_R == TILE and sk.OBELISK_GUARD == 2 * TILE
    assert sk.BOLT["dmg"] == 12 and sk.BOLT["speed"] == 400.0 and sk.MATCH_MIN == 10
    assert sk.SCHEMA_DEFAULTS == {"arena": "Orbital Yards", "bot_skill": "normal", "neutral": False, "respawn_wait": 5,
                                "teams": 2}


def test_a_down_ship_never_claims_a_switch():
    """FB2: a ship down at its death spot (2 s) on a switch is dead: it doesn't claim it."""
    g, a, b = switches()
    a.shield = b.shield = 0.0
    o = g.obelisks[0]
    a.x, a.y = o["x"] + 6, o["y"]
    g._kill(a, b, "bolt")
    park(g, b)
    run(g, 1.9)
    assert a.down > 0 and (a.x, a.y) == (o["x"] + 6, o["y"]) and o["own"] == -1 and a.claims == 0

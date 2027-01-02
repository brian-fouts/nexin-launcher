"""Skimmer Skirmish step 9, game-dev's half: 3-4 teams on Spoke Station (docs/arcade/skimmer-skirmish.md "Step 9
brief", Done means 3-7; requirements docs/tech/open-work-2026-12-14.md OW9-OW12). The arena itself is tested in
test_skimmer_fourway.py."""
import json
import math
import random
import statistics
import time
import tracemalloc

import pytest

from arcade import catalog
from arcade.games import skimmer as sk
from arcade.games import skimmer_maps as MAPS

DT = 1 / 30
MATCH_TICKS = 1500  # 50 s, as the 2-team grab gate


def game(teams, ships=0, seed=1, **settings):
    g = sk.Game({"teams": teams, **settings}, random.Random(seed))
    for i in range(ships):
        assert g.seat(f"p{i}", f"P{i}", i % teams)
    return g


def out(g, pid):
    """Out of the start pen at once, shield off (these tests time play, not the wait)."""
    s = g.skiffs[pid]
    g._spawn(s)
    s.shield = 0.0
    return s


# ------------------------------------------------------------------------------- Done means 4: the teams setting
@pytest.mark.parametrize("v,want", [(2, 2), (3, 3), (4, 4), ("3", 3), (3.0, 3), ("4", 4), (None, 2), (1, 2), (5, 2),
                                    (2.5, 2), ("four", 2), ([], 2), (True, 2), ("", 2), ({}, 2), (float("nan"), 2)])
def test_teams_setting_accepts_2_3_4_only(v, want):
    assert sk.team_count(v, "ctf") == want
    assert sk.settings_ok({"teams": v})["teams"] == want
    assert sk.Game({"teams": v}, random.Random(1)).nteams == want


def test_switches_is_always_two_teams_and_deathmatch_takes_any_count():
    assert sk.settings_ok({"mode": "switches", "teams": 4})["teams"] == 2
    g = sk.Game({"mode": "switches", "teams": 4}, random.Random(1))
    assert g.nteams == 2 and g.arena.name in sk.ARENA_NAMES and g.seats() == 12
    g = sk.Game({"mode": "deathmatch", "teams": 4}, random.Random(1))
    assert g.nteams == 4 and g.arena.name == "Spoke Station" and g.flags == [] and g.seats() == 24


def test_seats_per_team_count():
    for teams, per in ((2, 6), (3, 8), (4, 6)):
        g = game(teams)
        assert g.seats() == teams * per
        for i in range(30):  # 25+ joiners never crash: the extras are refused (they watch)
            g.add_player(f"x{i}", f"X{i}")
        assert len(g.skiffs) == teams * per
        sizes = [sum(1 for s in g.skiffs.values() if s.team == t) for t in range(teams)]
        assert sizes == [per] * teams, sizes
    assert sk.Game.MAX_BOTS == 23


def test_three_and_four_teams_play_spoke_station_whatever_the_arena_setting():
    assert game(4, arena="Orbital Yards").arena.name == "Spoke Station"
    assert game(3, arena="Relay Station", neutral=True).arena.name == "Spoke Station (3 teams)"
    g = game(3, neutral=True)
    assert not g.has_neutral and len(g.flags) == 3 and g.score == [0, 0, 0]
    assert g.static()["teams"] == ["Red", "Green", "Blue"] and g.static()["neutral"] is None
    assert game(4).static()["teams"] == ["Red", "Green", "Blue", "Yellow"]


def test_two_teams_keep_the_neutral_banner_at_index_2():
    g = sk.Game({"arena": "Relay Station", "neutral": True}, random.Random(1))
    assert g.has_neutral and len(g.flags) == 3 and g._neutral(2) and g.static()["teams"] == ["Red", "Green"]


def test_seated_ships_cap_the_team_count_at_start():
    g = game(4, ships=2)
    g.begin()
    assert g.nteams == 2 and g.arena.name in sk.ARENA_NAMES and len(g.flags) == 2 and g.score == [0, 0]
    g = game(4, ships=3)
    g.begin()
    assert g.nteams == 3 and g.arena.name == "Spoke Station (3 teams)"
    g = sk.Game({"teams": 4}, random.Random(1))
    for i, t in enumerate((0, 3, 3)):  # three ships, two of them on Yellow: Yellow folds into the smallest live team
        g.seat(f"p{i}", f"P{i}", t)
    g.begin()
    assert g.nteams == 3 and sorted(s.team for s in g.skiffs.values()) == [0, 1, 2]
    assert all(s.team < 3 for s in g.skiffs.values())
    g = game(4, ships=4)
    g.begin()
    assert g.nteams == 4 and g.arena.name == "Spoke Station"


def test_every_ship_enters_its_own_teams_pen():
    g = game(4, ships=24)
    g.begin()
    for s in g.skiffs.values():
        assert s.pen and g.arena.tile(s.x, s.y) in {g.arena.tile(*p) for p in g.arena.pens[s.team]}


def test_catalog_offers_the_teams_setting_and_its_layouts():
    spec = catalog.GAMES["skimmer-skirmish"]
    f = [f for f in spec.schema if f["key"] == "teams"][0]
    assert f["choices"] == ["2", "3", "4"] and f["default"] == "2" and spec.players == (1, 24)
    by = spec.layout_by_setting
    assert by["key"] == "mode"
    ctf = by["layouts"]["capture the flag"]
    assert ctf["key"] == "teams"
    for n in ("2", "3", "4"):
        lay = ctf["layouts"][n]
        g = game(int(n))
        assert lay["teams"] == list(sk.TEAM_NAMES[:int(n)]) and lay["seats"] == g.seats() and lay["bots"] == "seat"
    assert by["layouts"]["switches"]["seats"] == 12
    dm = by["layouts"]["deathmatch"]["layouts"]
    assert dm["2"]["seats"] == 12 and dm["3"]["seats"] == 24 == dm["4"]["seats"]


def test_lobby_arena_choices_stay_the_two_team_arenas():
    spec = catalog.GAMES["skimmer-skirmish"]
    arenas = [f for f in spec.schema if f["key"] == "arena"][0]["choices"]
    assert arenas == sk.ARENA_NAMES + ["random"]
    assert not set(MAPS.FOUR_WAY_ARENAS.values()) & set(arenas)


def test_more_bot_names_for_24_ships_all_distinct():
    assert len(sk.BOT_NAMES) >= 24 and len(set(sk.BOT_NAMES)) == len(sk.BOT_NAMES)
    g = sk.Game({"teams": 4}, random.Random(1))
    g.seat("h", "Human", 0)
    pids = [g.add_bot() for _ in range(30)]
    assert sum(1 for p in pids if p) == 23 and len(g.skiffs) == 24
    names = [s.name for s in g.skiffs.values()]
    assert len(set(names)) == len(names)


# ------------------------------------------------------------------------------- Done means 5: scoring
def take(g, s, t):
    s.x, s.y = g.flags[t]["x"], g.flags[t]["y"]
    g.step(DT)


def test_any_enemy_flag_scores_one_for_the_carriers_team():
    g = game(4, ships=4)
    g.begin()
    a = out(g, "p0")  # Red
    for t in (1, 2, 3):
        take(g, a, t)
        assert a.carry == t and g.flags[t]["state"] == "carried"
        a.x, a.y = g.arena.stand[0]
        g.step(DT)
        assert a.carry is None and g.flags[t]["state"] == "home"
    assert g.score == [3, 0, 0, 0] and g.result is None  # no limit, no early end (owner rule 26)
    assert g.lost[1][0] == g.lost[2][0] == g.lost[3][0] == 1


def test_a_third_team_picks_up_a_dropped_flag_after_the_delay_and_scores_it():
    g = game(3, ships=3)
    g.begin()
    a, b, c = (out(g, p) for p in ("p0", "p1", "p2"))  # Red, Green, Blue
    take(g, a, 1)  # Red takes Green's flag
    a.x, a.y = 23.5 * sk.TILE, 22.5 * sk.TILE
    g.step(DT)
    g.damage(a, 999, c, "bolt")
    f = g.flags[1]
    assert f["state"] == "dropped"
    dropped = [e[2] for e in g.events if e[2].get("k") == "flag" and e[2].get("e") == "dropped"][-1]
    assert dropped["by"] == 0 and dropped["tm"] == 1  # the HUD line names the dropping team
    c.x, c.y = f["x"], f["y"]
    g.step(DT)
    assert c.carry is None  # not for PICKUP_DELAY s
    for _ in range(int(sk.PICKUP_DELAY * 30) + 1):
        c.x, c.y = f["x"], f["y"]
        g.step(DT)
    assert c.carry == 1
    taken = [e[2] for e in g.events if e[2].get("k") == "flag" and e[2].get("e") == "taken"]
    assert taken[-1]["by"] == 2 and taken[-1]["tm"] == 1
    c.x, c.y = g.arena.stand[2]
    g.step(DT)
    assert g.score == [0, 0, 1] and g.lost[1] == [0, 0, 1]
    cap = [e[2] for e in g.events if e[2].get("k") == "flag" and e[2].get("e") == "captured"][-1]
    assert cap["by"] == 2 and cap["tm"] == 1


def test_own_touch_returns_a_dropped_flag():
    g = game(4, ships=4)
    g.begin()
    a, b = out(g, "p0"), out(g, "p1")
    take(g, a, 1)
    a.x, a.y = 23.5 * sk.TILE, 22.5 * sk.TILE
    g.step(DT)
    g.damage(a, 999, b, "bolt")
    f = g.flags[1]
    b.x, b.y = f["x"], f["y"]
    g.step(DT)
    assert f["state"] == "home" and b.returns == 1
    ev = [e[2] for e in g.events if e[2].get("k") == "flag" and e[2].get("e") == "returned"][-1]
    assert ev["by"] == 1 and ev["tm"] == 1


@pytest.mark.parametrize("score,result,winner", [
    ([1, 3, 0, 2], "Green won with 3 captures", 1),
    ([3, 1, 3, 0], "Draw: Red and Blue 3 each", None),
    ([0, 0, 0, 0], "Draw: Red, Green, Blue and Yellow 0 each", None),
])
def test_the_clock_end_unique_top_wins_tied_top_draws(score, result, winner):
    g = game(4, ships=4)
    g.begin()
    g.score = list(score)
    g.time_left = DT / 2
    g.step(DT)
    assert g.result == result and g.winner == winner
    s = g.summary()
    assert [t["won"] for t in s["teams"]].count(True) == (1 if winner is not None else 0)
    top = max(score)
    assert all(t["draw"] == (winner is None and t["note"].startswith(f"{top} captures")) for t in s["teams"])


def test_three_teams_draw_text_and_the_board_order():
    g = game(3, ships=3)
    g.begin()
    g.score = [2, 2, 1]
    g.time_left = DT / 2
    g.step(DT)
    assert g.result == "Draw: Red and Green 2 each"
    s = g.summary()["teams"]
    assert [t["name"] for t in s] == ["Red", "Green", "Blue"] and [t["draw"] for t in s] == [True, True, False]


def test_the_end_board_lists_flags_lost_per_team():
    g = game(4, ships=4)
    g.begin()
    g.lost[0][1], g.lost[0][2] = 1, 2
    g.score = [0, 1, 2, 0]
    g._win(2)
    s = g.summary()
    assert [t["name"] for t in s["teams"]] == ["Blue", "Green", "Red", "Yellow"]  # the winner, then by score
    notes = {t["name"]: t.get("note", "") for t in s["teams"]}
    assert "flags lost to Green 1, Blue 2" in notes["Red"] and "no flags lost" in notes["Yellow"]


def test_two_teams_keep_their_result_text():
    g = sk.Game({"arena": "Orbital Yards"}, random.Random(1))
    g.seat("a", "Ann", 0)
    g.seat("b", "Bob", 1)
    g.begin()
    g.score = [3, 1]
    g._win(0)
    assert g.result == "Red won 3-1"


def test_deathmatch_on_four_teams_spreads_the_pens():
    g = sk.Game({"mode": "deathmatch", "teams": 4}, random.Random(1))
    for i in range(8):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    assert g.nteams == 4 and g.arena.name == "Spoke Station"
    assert sorted(sum(1 for s in g.skiffs.values() if s.team == t) for t in range(4)) == [2, 2, 2, 2]


# ------------------------------------------------------------------------------- Q8 bots
def _alone(teams, team):
    g = sk.Game({"teams": teams}, random.Random(1))
    g.cap_teams = lambda: None  # one bot on a 3-4 team arena: keep the count
    pid = g.add_bot(team)
    g.begin()
    return g, out(g, pid)


@pytest.mark.parametrize("teams", [3, 4])
def test_q8_unopposed_runner_takes_an_adjacent_flag_in_time(teams):
    """Q8: an unopposed runner takes an adjacent flag within 1.2 x normal x 32 / 96 s (normal: the field cost from
    its spawn), every live team."""
    for team in range(teams):
        g, s = _alone(teams, team)
        ar = g.arena
        sp = (s.x, s.y)
        cx, cy = ar.tile(*sp)
        # every enemy flag it might pick: the limit is the cheapest (an adjacent one)
        limit = min(1.2 * ar.field(ar.tile(*ar.stand[t]), False)[cy * ar.cols + cx] * 32 / sk.SPEED * sk.TICK
                    for t in range(teams) if t != team)
        for k in range(int(limit)):
            g.step(DT)
            if s.carry is not None:
                break
        assert s.carry is not None and s.carry != team, (teams, team, limit)
        assert sk.SPEED == 96


@pytest.mark.parametrize("teams", [3, 4])
def test_q8_unopposed_carrier_gets_home_in_time(teams):
    """Q8: an unopposed carrier gets home within 1.2 x carrier x 32 / 52.8 s from an adjacent stand."""
    for team in range(teams):
        g, s = _alone(teams, team)
        ar = g.arena
        e = (team + 1) % teams
        ex, ey = ar.tile(*ar.stand[e])
        carrier = ar.field(ar.tile(*ar.stand[team]), True)[ey * ar.cols + ex]
        limit = 1.2 * carrier * 32 / 52.8 * sk.TICK
        s.x, s.y = ar.stand[e]
        s.carry = e
        g.flags[e].update(state="carried", pid=s.pid)
        for k in range(int(limit)):
            g.step(DT)
            if g.score[team]:
                break
        assert g.score[team] == 1, (teams, team, limit)


def full(teams, seed, n=24):
    g = sk.Game({"teams": teams}, random.Random(seed))
    for i in range(n):
        g.add_bot(i % teams)
    g.begin()
    return g


def grab_teams(g, ticks):
    seen, teams = set(), set()
    for _ in range(ticks):
        g.step(DT)
        for eid, _t, e, _to in g.events:
            if eid not in seen:
                seen.add(eid)
                if e.get("k") == "flag" and e.get("e") == "taken":
                    teams.add(e["by"])
    return teams


def test_bots_never_target_their_own_flag_and_spread_by_cost():
    g = full(4, 1, n=4)
    s = [x for x in g.skiffs.values() if x.team == 0][0]
    out(g, s.pid)
    f = g._runner_flag(s)
    assert f is not None and f["team"] != 0
    s.ai["mem"].saw("x", g.t, *g.arena.stand[f["team"]], 0, 0)  # an enemy seen at that stand: +4 tiles
    s.ai["mem"].saw("y", g.t, *g.arena.stand[f["team"]], 0, 0)
    assert g.flag_cost(s, f["team"]) >= 8


def q8_match(seed, teams=4, n=24):
    """One full-length bot match: (teams that grabbed, captures, runner deaths, runner deaths within 3 tiles of the
    hub)."""
    g = full(teams, seed, n)
    seen, grabbed, deaths, hub = set(), set(), 0, 0
    hx, hy = g.arena.w / 2, g.arena.h / 2
    last_job = {}
    for _ in range(MATCH_TICKS):
        last_job.update((p, s.ai["job"][0]) for p, s in g.skiffs.items() if s.alive and s.ai["job"])
        g.step(DT)
        for eid, _t, e, _to in g.events:
            if eid in seen:
                continue
            seen.add(eid)
            if e.get("k") == "flag" and e.get("e") == "taken":
                grabbed.add(e["by"])
            if e.get("k") == "kill" and last_job.get(e["vid"], "") == "grab":
                deaths += 1
                hub += math.dist((e["x"], e["y"]), (hx, hy)) <= 3 * sk.TILE
    return grabbed, sum(g.score), deaths, hub


def test_q8_four_by_six_bots_grab_and_capture():
    """Q8 (game-designer decision a5f20421): 4 x 6 bots, seeds 1-4, MATCH_TICKS: every seed >= 1 grab; >= 3 seeds
    with >= 3 of 4 teams grabbing; >= 1 capture in >= 2 seeds. Printed only: the runner deaths near the hub."""
    runs = [q8_match(seed) for seed in (1, 2, 3, 4)]
    deaths, hub = sum(r[2] for r in runs), sum(r[3] for r in runs)
    print(f"\nQ8 4 x 6: teams grabbing {[len(r[0]) for r in runs]}, captures {[r[1] for r in runs]}, "
          f"runner deaths near the hub {hub}/{deaths} ({100 * hub / max(1, deaths):.0f}%)")
    assert all(r[0] for r in runs)
    assert sum(1 for r in runs if len(r[0]) >= 3) >= 3
    assert sum(1 for r in runs if r[1] >= 1) >= 2


@pytest.mark.parametrize("teams", [3, 4])
def test_q8_each_team_attacks_the_next_team_clockwise(teams):
    """Red -> Green -> Blue (-> Yellow) -> Red; every runner of a team shares that one target."""
    g = full(teams, 1)
    for _ in range(600):  # until every team has its runners out of the pen
        g.step(DT)
        if all(len(g._team_runners(t)) >= 3 for t in range(teams)):
            break
    for t in range(teams):
        assert g.team_target(t) == (t + 1) % teams
        runners = g._team_runners(t)
        assert len(runners) >= 3
        assert {r.ai["flag"] for r in runners} == {(t + 1) % teams}


def test_q8_a_carried_target_moves_on_to_the_next_clockwise_flag_at_home_or_dropped():
    g = full(4, 1)
    g.flags[1].update(state="carried")
    assert g.clockwise_target(0) == 2
    g.flags[2].update(state="dropped")
    assert g.clockwise_target(0) == 2
    g.flags[2].update(state="carried")
    assert g.clockwise_target(0) == 3
    g.flags[3].update(state="carried")
    assert g.clockwise_target(0) is None


@pytest.mark.parametrize("seed", range(1, 13))
def test_q8_no_runner_enters_the_ring_alone_before_the_rally_timeout(seed):
    """A runner crosses into RALLY_R tiles of its target stand (flag at home) only with its wave: every runner at the
    rally spot, or RALLY_WAIT s after the first got there. "Every runner" is every live one when the wave went: a lone
    survivor (its teammates down or in the pen) waits RALLY_WAIT s for company first. (Until 2027-01-02 half of these
    seeds broke this: a bot back from a fight flew through the ring to its spot, a lone runner was a full wave at once.)"""
    g = full(4, seed)
    inside = {}
    live_at_go = {}  # team -> live runners when its wave went
    entries = 0
    target = {}
    for _ in range(MATCH_TICKS):
        g.step(DT)
        for t in range(4):
            p = g._pack(t)
            if target.get(t) != p["t"]:  # a new target, another ring: where they were against the old one says nothing
                target[t] = p["t"]
                for r in g._team_runners(t):
                    inside.pop(r.pid, None)
            if not p["go"]:
                live_at_go.pop(t, None)
            elif t not in live_at_go:
                live_at_go[t] = len(g._team_runners(t))
            # not rallying (no target, the flag is off its stand, or escorting a carrier home): forget where the
            # runners were, so a runner already inside when the flag returns (it chased the dropped flag in) is no
            # "entry"; only an outside -> inside move seen while rallying counts
            if p["t"] is None or g.flags[p["t"]]["state"] != "home" or \
                    any(g.skiffs[f["pid"]].team == t for f in g.flags if f["state"] == "carried"):
                for r in g._team_runners(t):
                    inside.pop(r.pid, None)
                continue
            for r in g._team_runners(t):
                now = math.dist((r.x, r.y), g.arena.stand[p["t"]]) <= sk.RALLY_R * sk.TILE
                if now and inside.get(r.pid) is False:
                    entries += 1
                    assert p["go"] and r.pid in p["wave"], (g.t, t, r.pid)
                    assert len(p["wave"]) >= min(2, live_at_go[t]) or g.t - p["first"] >= sk.RALLY_WAIT, (g.t, t, p)
                inside[r.pid] = now
        for pid, s in g.skiffs.items():  # (a bot that went in for another job, a fight, and then goes for the flag is no entry)
            if not s.alive or (s.ai["job"] or ("",))[0] != "grab":
                inside.pop(pid, None)
    assert entries >= 3


def test_q8_a_bot_grenades_a_defender_behind_a_firing_slit():
    """A runner that sees an enemy 2-7 tiles off with no laser line because of a firing slit throws a charged
    grenade at it; behind a solid wall, or with a clear line, it doesn't."""
    g = full(4, 1, n=4)
    assert g.nteams == 4
    ar, T = g.arena, sk.TILE
    s, e = [out(g, next(p for p, x in g.skiffs.items() if x.team == t)) for t in (0, 1)]
    pair = next(((x, y), (x + dx, y + dy)) for y in range(ar.rows) for x in range(ar.cols) if ar.passable(x, y)
                for dx in range(-7, 8) for dy in range(-7, 8)
                if 2 <= math.hypot(dx, dy) <= 7 and abs(dy) * T <= sk.BOT_SCREEN[1] - T and 0 <= x + dx < ar.cols and 0 <= y + dy < ar.rows
                and ar.passable(x + dx, y + dy)
                and ar.ray((x + .5) * T, (y + .5) * T, (x + dx + .5) * T, (y + dy + .5) * T, True) is not None
                and ar.ray((x + .5) * T, (y + .5) * T, (x + dx + .5) * T, (y + dy + .5) * T, blast=True) is None)
    (s.x, s.y), (e.x, e.y) = [((c[0] + .5) * T, (c[1] + .5) * T) for c in pair]
    s.charges["grenade"] = 1
    e.shield = 0.0
    s.ai["first"][e.pid] = g.t - 5  # seen long enough to react
    g._bot_pick = lambda *_: False  # no other special in play: this test is about the nest grenade
    g._sight_at = -1  # fresh perception for the new positions (the screen box: fair, what a player would see)
    g._bot(s)
    assert not s.fire2 and s.special == "grenade"  # changing to the grenade takes it `swap` s
    g.t += sk.BOT_SKILL[g.skill]["swap"] + 0.01
    g._bot(s)
    assert s.fire2 and s.special == "grenade"
    assert (s.ax, s.ay) == ((pair[1][0] + .5) * T, (pair[1][1] + .5) * T)
    assert not g._nest_grenade(s, s, 0.0)  # too close
    s.x, s.y = e.x + 3 * T, e.y  # a clear line (or a wall): no grenade
    if g.line_of_fire(s, e.x, e.y) or ar.ray(s.x, s.y, e.x, e.y, blast=True) is not None:
        assert not g._nest_grenade(s, e, 3 * T)


def test_a_bot_wedged_in_a_wall_tile_drives_out():
    """Owner rule 37's thin walls let a ship's centre sit in a wall tile's open part; a bot there steers to a
    neighbour it can drive to in a straight line instead of pushing into the wall forever (found at 24 ships)."""
    g, s = _alone(4, 0)
    ar = g.arena
    wall = next((x, y) for y in range(ar.rows) for x in range(ar.cols)
                if not ar.passable(x, y) and MAPS.SPOKE[y][x] == "#" and 0 < x < ar.cols - 1 and 0 < y < ar.rows - 1
                and ar.passable(x + 1, y) and ar.passable(x, y + 1) and ar.passable(x + 1, y + 1))
    s.pen = False  # out of the holding pen (in it, every tile but the pen blocks the ship)
    s.x, s.y = (wall[0] + 0.97) * sk.TILE, (wall[1] + 0.97) * sk.TILE  # bottom-right corner of the wall tile
    goal = ((wall[0] + 6.5) * sk.TILE, (wall[1] + 6.5) * sk.TILE)
    d0 = math.dist((s.x, s.y), goal)
    mx, my = g._bot_steer(s, goal)
    assert (mx, my) != (0.0, 0.0)
    for _ in range(60):
        s.mx, s.my = g._bot_steer(s, goal)
        g.move(s, DT)
    # out of the wall tile and well on its way (it may be crossing another thin wall's open part by then)
    assert ar.tile(s.x, s.y) != wall and math.dist((s.x, s.y), goal) <= d0 - 2 * sk.TILE


# ------------------------------------------------------------------------------- Done means 7: 24-ship budgets
def _budget(mode):
    """24 bots (4 x 6) with the projectile cap full every tick (test_skimmer's fill_bolts / fill_specials)."""
    from .test_skimmer import fill_bolts, fill_specials
    g = sk.Game({"teams": 4, "mode": mode}, random.Random(1))
    for i in range(24):
        g.add_bot(i % 4)
    g.begin()
    # no gc.freeze(): measured 2026-12-14 it changed nothing (the max is every ship's grenades bursting in one tick,
    # fill_specials' worst case: shrapnel traces), so production runs without it
    ts, sizes = [], []
    for k in range(600):
        fill_bolts(g)
        if len(g.rics) < 16:
            fill_specials(g)
        t0 = time.perf_counter()
        g.step(DT)
        ts.append((time.perf_counter() - t0) * 1000)
        if k % 2 == 1:
            sizes += [len(json.dumps(g.view(pid, g.ev_id - 40), separators=(",", ":"))) for pid in g.skiffs]
    return g, ts, sizes


@pytest.mark.parametrize("mode", ["ctf", "deathmatch"])
def test_tick_and_view_budget_at_24_ships(mode):
    """OW9-OW10 (T1, N2): 24 ships (4 x 6 bots), the projectile cap full, 600 ticks: tick median <= 6 ms, max <= 20 ms;
    every player's view <= 4 KB median, <= 8 KB at most."""
    for _run in range(3):  # a busy shared machine only adds time: up to 3 runs, the first within budget counts
        g, ts, capped = _budget(mode)
        med, mx = statistics.median(ts), max(ts)
        if med <= 6 and mx <= 20:
            break
    fight = full(4, 1) if mode == "ctf" else sk.Game({"teams": 4, "mode": mode}, random.Random(1))
    if mode != "ctf":
        for i in range(24):
            fight.add_bot(i % 4)
        fight.begin()
    sizes = []
    for k in range(600):  # the median in a fight (as test_skimmer's N2): bots fighting, no cap fill
        fight.step(DT)
        if k % 10 == 9:
            sizes += [len(json.dumps(fight.view(pid, fight.ev_id - 40), separators=(",", ":"))) for pid in fight.skiffs]
    print(f"\n24 ships {mode}, {sk.MAX_PROJECTILES} projectiles: tick median {med:.2f} ms, max {mx:.1f} ms; view median "
          f"{statistics.median(sizes)} B in a fight, max {max(capped)} B at the cap")
    assert len(g.skiffs) == 24
    if med > 6:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: 24-ship tick median ms {med} over its 6 budget (cto I2b)")
    assert med <= 12
    if mx > 20:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: 24-ship tick max ms {mx} over its 20 budget (cto I2b)")
    assert mx <= 40
    assert statistics.median(sizes) <= 4096 and max(capped) <= 8192


def test_room_memory_at_24_ships():
    """OW11 (R1): a 24-ship room <= 10 MB (tracemalloc), arena + fields + 600 ticks of play."""
    tracemalloc.start()
    try:
        g = full(4, 1)
        for _ in range(600):
            g.step(DT)
        cur, _peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    print(f"\n24-ship room: {cur / 1e6:.2f} MB")
    assert cur <= 10e6


@pytest.mark.parametrize("teams", [3, 4])
def test_f_drops_another_teams_flag_with_3_and_4_teams(teams):
    """FB5 (8d570529) with 3-4 teams: F drops the carried flag at the ship like a death drop."""
    g = game(teams, ships=teams)
    g.begin()
    assert g.nteams == teams
    h = out(g, "p0")
    f = g.flags[teams - 1]
    h.carry = f["team"]
    f.update(state="carried", pid="p0")
    g.command("p0", {"drop": 1})
    g.step(DT)
    assert h.carry is None and f["state"] == "dropped" and f["wait"] > 0
    assert (f["x"], f["y"]) == pytest.approx((h.x, h.y), abs=sk.SPEED * DT + 1)

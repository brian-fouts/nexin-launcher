"""What each Nexin Nebula player may know (docs/tech/nexin-nebula.md V1-V7, N1, N4, N5), and the release switches in what
is sent. "Unseen" is tested to the byte: changing it changes nothing in the viewer's message."""
import json
import math

import pytest

from arcade.games import nebula, nebula_data as D
from arcade.games.nebula_station import ORB
from arcade.games.nebula_wrap import diff, norm
from arcade.tests.nebula_kit import C, DT, OFF, ON, PLACES, fit, game, own_station, put, quiet_guns, run, shoot, switches, team

at_every_place = pytest.mark.parametrize("px,py", PLACES, ids=["middle", "seam-x", "seam-y", "corner"])
# the viewer's box at 16:9: half of it, plus the margin
HW = math.sqrt(D.VIEW_AREA * 16 / 9) / 2 + D.VIEW_MARGIN
HH = math.sqrt(D.VIEW_AREA * 9 / 16) / 2 + D.VIEW_MARGIN


def scene(px=3000.0, py=1000.0, on=ON, teams=2):
    g = game(teams, on, begin=False)
    g.add_player("p1", "Ann")
    g.begin()
    me = g.ship_of("p1")
    me.aspect = 16 / 9
    put(g, me, px, py)
    foe = put(g, team(g, 1 - me.team if me.team < 2 else 0)[0], px + 1500, py + 1500)
    return g, me, foe


def seen(g, pid="p1"):
    return json.dumps(g.view(pid), separators=(",", ":"))


def shown(g, i, pid="p1"):
    return next((r for r in g.view(pid)["ships"] if r[0] == i), None)


# ------------------------------------------------------------------------------- ships (V1-V3)
@at_every_place
def test_enemy_ships_only_inside_the_view_box(px, py):
    for dx, dy, visible in ((HW - 2, 0, True), (HW + 2, 0, False), (0, HH - 2, True), (0, -HH - 2, False),
                            (-HW + 2, -HH + 2, True), (-HW - 2, HH - 2, False)):
        g, me, foe = scene(px, py)
        put(g, foe, px + dx, py + dy)
        assert (shown(g, foe.i) is not None) is visible, (dx, dy)
        if visible:
            row = shown(g, foe.i)
            assert abs(diff(row[1], foe.x)) <= 0.5 and 0 <= row[1] < 6000 and 0 <= row[2] < 6000


@at_every_place
def test_an_unseen_enemy_changes_no_byte(px, py):
    g, me, foe = scene(px, py)
    was = seen(g)
    put(g, foe, px + HW + 5, py - 20, 300, 100, aim=2)
    fit(g, foe, "dreadnought", True, 3)
    foe.gold, foe.fire, foe.mx, foe.hull = 9999, True, 1.0, 40
    assert seen(g) == was
    g._new_shot(D.WEAPONS["light"], "light", foe.team, foe.x, foe.y, 0.0)
    foe.beam = (30, 1.0, 0.0, g.tick, "laser", False)
    assert seen(g) == was


def test_what_a_seen_enemy_shows_and_hides():
    g, me, foe = scene()
    put(g, foe, 3200, 1000, 100.4, -50.6, aim=1.234)
    foe.mx, foe.my, foe.hull = 0.0, 1.0, 85
    row = shown(g, foe.i)
    assert row[:9] == [foe.i, 3200, 1000, 100, -51, 90, math.ceil(6 * 85 / foe.hull_max), foe.life, 0]
    was = seen(g)
    foe.aim, foe.gold, foe.cd, foe.hit_at, foe.hull, foe.shield, foe.dist, foe.active_at = -2, 1e5, 9, g.t, 90, 5, 3, 7
    assert seen(g) == was  # aim, gold, reload, timers and exact health aren't there
    life = foe.life
    g._dock(foe)
    assert foe.life == life + 1  # N5
    foe.state = nebula.DEAD
    put(g, me, *g.docks[foe.team])
    assert shown(g, foe.i) is None


def test_teammates_always_enemies_never_on_the_minimap():
    g, me, foe = scene()
    mates = [s for s in team(g, me.team) if s is not me]
    put(g, mates[0], 5500, 5500)
    put(g, mates[1], 3100, 1000)
    v = g.view("p1")
    assert {m[0] for m in v["mates"]} | {r[0] for r in v["ships"]} == {s.i for s in team(g, me.team)}
    assert shown(g, mates[1].i) and [mates[0].i, 5500, 5500] in v["mates"]
    mates[0].state = nebula.DEAD
    assert mates[0].i not in {m[0] for m in g.view("p1")["mates"]}


# ------------------------------------------------------------------------------- shots, beams, blasts, sounds
@at_every_place
def test_shots_and_beams_only_where_they_are_on_screen(px, py):
    g, me, foe = scene(px, py)
    put(g, foe, px + HW + 100, py)
    g._new_shot(D.WEAPONS["light"], "light", foe.team, norm(px + HW - 3), norm(py), math.pi)
    g._new_shot(D.WEAPONS["light"], "light", foe.team, norm(px + HW + 3), norm(py), math.pi)
    foe.beam = (380, -1.0, 0.0, g.tick, "focus", True)
    v = g.view("p1")
    assert len(v["shots"]) == 1 and v["shots"][0][3:5] == [round(norm(px + HW - 3)) % 6000, round(py)]
    (who, x, y, x2, y2, gun, side, stopped), = v["beams"]
    assert (gun, side, stopped) == ("focus", foe.team, 1)
    assert who == -1 and diff(px, x) == pytest.approx(HW, abs=1) and diff(px, x2) == pytest.approx(HW - 280, abs=1)
    foe.beam = (90, -1.0, 0.0, g.tick, "focus", True)
    assert "beams" not in g.view("p1")


@at_every_place
def test_blasts_and_sounds_only_inside_the_box(px, py):
    g, me, foe = scene(px, py)
    for k in ("blast", "hit", "boom", "ward"):
        for dx, visible in ((HW - 2, True), (HW + 2, False), (-HW - 2, False)):
            g.fx = []
            g.emit(k, x=round(norm(px + dx)) % 6000, y=round(py))
            assert g.fx_visible("p1", g.fx[0]) is visible


def test_kill_lines_have_no_position_and_private_news_goes_to_one():
    g, me, foe = scene()
    g._hurt(foe, 1e5, "light", me.team, me)
    lines = [e for e in g.fx if e["k"] == "kill"]
    assert lines[0].keys() <= {"k", "v", "by", "tm", "w", "g"} and g.fx_visible("p1", lines[0])
    boom = next(e for e in g.fx if e["k"] == "boom")
    assert not g.fx_visible("p1", boom)
    g.fx = []
    me.gold = 1e4
    g._dock(me)
    g.buy(me, "engine1")
    assert g.fx[0]["to"] == "p1"


# ------------------------------------------------------------------------------- the station (V4)
def test_the_station_is_what_you_last_saw():
    g, me, foe = scene(teams=3)
    quiet_guns(g)
    third = next(t for t in range(3) if t not in (me.team, foe.team))
    run(g, DT)
    was = g.view("p1")["st"]
    assert was["o"] == -1
    st = own_station(g, third)
    st.hit_at = g.t  # nothing grows during this test
    run(g, 1)
    assert g.view("p1")["st"] == was  # taken far away
    text = json.dumps(g.view("p1")["st"])
    st.arms[1] = 0.2
    run(g, 1)
    assert json.dumps(g.view("p1")["st"]) == text
    x, y = C + D.STATION_R + HW - D.VIEW_MARGIN, C
    put(g, me, x - 3, y)
    run(g, DT)
    assert g.view("p1")["st"]["o"] == third and g.view("p1")["st"]["a"][1] == 2
    put(g, me, 3000, 1000)
    st.arms[1] = 0.0
    run(g, 1)
    assert g.view("p1")["st"]["a"][1] == 2  # and remembered
    # its fall is news for the team that loses it and the one that breaks it
    a = put(g, team(g, foe.team)[0], C + 400, C)
    st.arms = [0.0] * 4
    g.fx = []
    g._hurt_station(ORB, 1e6, a)
    orb = next(e for e in g.fx if e["k"] == "orb")
    assert not g.fx_visible("p1", orb) and g.view("p1")["st"]["o"] == third
    assert all(s.station["o"] == -1 for s in team(g, foe.team) + team(g, third))
    assert "news" not in g.fx_strip("p1", orb)


def test_own_capture_is_news_everywhere():
    g, me, foe = scene()
    mate = next(s for s in team(g, me.team) if s is not me)
    put(g, mate, C + 100, C)
    run(g, 15.2)
    assert g.view("p1")["st"]["o"] == me.team
    assert g.fx_visible("p1", next(e for e in g.fx if e["k"] == "take"))
    assert foe.station["o"] == -1


# ------------------------------------------------------------------------------- watchers, results (V6)
def test_a_watcher_sees_the_station_and_nothing_else():
    g, me, foe = scene()
    was = seen(g, None)
    put(g, foe, 500, 5000)
    put(g, me, 5000, 500, 100, 5)
    assert seen(g, None) == was
    v = g.view(None)
    assert "me" not in v and "mates" not in v and v["ships"] == []
    put(g, foe, C + 200, C)
    assert [r[0] for r in g.view(None)["ships"]] == [foe.i]
    assert g.summary() is None


# ------------------------------------------------------------------------------- the view box's shape
def test_the_view_keeps_its_area_and_changes_shape_at_most_every_five_seconds():
    g, me, foe = scene()
    for sent, used in ((1.0, 1.0), (99, 3.0), (0.01, 0.5)):
        g.t += 5
        g.command("p1", {"aspect": sent})
        _, _, hw, hh = g.box_of(me)
        assert me.aspect == used and 4 * hw * hh == pytest.approx(D.VIEW_AREA)
    g.command("p1", {"aspect": 2.0})
    assert me.aspect == 0.5
    g.t += 5
    g.command("p1", {"aspect": 2.0})
    assert me.aspect == 2.0


# ------------------------------------------------------------------------------- bots see no more (V7)
def test_an_unseen_enemy_changes_no_bots_decision():
    def flight(where):
        g = game(idle_bots=False, seed=5)
        a, b = team(g, 0)[0], team(g, 1)[0]
        for s in g.ships:
            if s not in (a, b):
                s.state, s.respawn_at = nebula.DEAD, 1e9
        put(g, a, 3000, 500)
        g._bot = lambda s, real=g._bot: real(s) if s is a else None
        out = []
        for k in range(60):
            put(g, b, *where)
            g.step(DT)
            out.append((a.x, a.y, a.mx, a.my, a.aim, a.fire))
        return out
    assert flight((500, 5500)) == flight((5000, 4000)) == flight((3000, 500 - HH - 80))


# ------------------------------------------------------------------------------- sizes (N1) and valid json
def test_view_sizes():
    g = game(begin=False)
    for i in range(12):
        g.add_player(f"p{i}", "A name of 24 characters!")
    g.begin()
    for s in g.ships:
        put(g, fit(g, s, D.CLASS_IDS[s.i % 6], True, 3), 3000 + 40 * s.i, 1000 + 7 * s.i, 123.4, -98.7)
        s.mx, s.gold = 1.0, 12345
    usual = len(seen(g))
    for k in range(D.SHOTS_MAX):
        s = g.ships[k % 12]
        b = g._new_shot(D.WEAPONS[s.gun] if D.WEAPONS[s.gun]["kind"] != "beam" else D.WEAPONS["light"], s.gun, s.team,
                        3000 + 5 * k, 1000 + 2 * k, 1.234)
        b.who, b.seq = s.who, 12345
        b.id = 20000 + k
    v = g.view("p3")
    assert len(v["shots"]) == D.SHOTS_MAX and len(v["ships"]) == 12
    print("all in one box:", usual, "bytes; with 96 shots:", len(seen(g, "p3")))
    assert usual <= 4096 and len(seen(g, "p3")) <= 6144


def test_own_ship_is_exact_and_positions_are_valid():
    g, me, foe = scene()
    put(g, me, 5999.996, 1234.5678, 33.3333, 0)
    m = g.view("p1")["me"]
    assert (m["x"], m["y"], m["vx"]) == (0, 1234.57, 33.33)
    shoot(g, me)
    b = g.view("p1")["shots"][0]
    assert b[-1] == me.seq == -1


def test_the_scoreboard_comes_only_when_it_changed():
    g, me, foe = scene()
    v = g.view("p1")
    assert len(v["board"]) == 12 and "board" not in g.view("p1", v["bv"])
    foe.kills += 1
    w = g.view("p1", v["bv"])
    assert w["bv"] == v["bv"] + 1 and len(w["board"]) == 12


# ------------------------------------------------------------------------------- release switches
def test_switched_off_nothing_about_gold_parts_or_hulls_is_sent():
    words = ("gold", "shop", "own", "parts", "sh", "shMax", "cls", "up", "bounty", "price", "needle", "fighter", "dreadnought")
    for on, there in ((OFF, False), (ON, True)):
        g, me, foe = scene(on=on)
        put(g, foe, 3200, 1000)
        run(g, 1)
        g._hurt(foe, 1e5, "light", me.team, me)
        text = json.dumps([g.view("p1"), g.static(), g.fx, g.view(None)])
        found = [w for w in words if f'"{w}"' in text]
        assert bool(found) is there, found
        assert len(g.view("p1")["ships"][0]) == (15 if there else 9)
        assert len(g.view("p1")["board"][0]) == (6 if there else 5)


def test_bounties_are_in_the_scoreboard_only():
    g, me, foe = scene()
    put(g, foe, 3200, 1000)
    was = shown(g, foe.i)
    foe.streak, foe.survived = 7, 200.0
    g.t += 1
    assert shown(g, foe.i) == was
    assert next(r for r in g.view("p1")["board"] if r[0] == foe.i)[5] == g.bounty(foe) == 100 + 175 + 170


def test_bounties_grow_once_a_second_not_with_every_message():
    g, me, foe = scene()
    for i, s in enumerate(g.ships):  # each grows at a moment of its own
        if s is not me:
            put(g, s, 3200 + 5 * i, 1000)
        s.survived = 40.0 + i / 12
    changes, v = 0, g.view("p1")["bv"]
    for _ in range(60):
        g.step(DT)
        bv = g.view("p1")["bv"]
        changes, v = changes + (bv != v), bv
    assert 1 <= changes <= 3
    g._hurt(foe, 1e5, "light", me.team, me)
    row = next(r for r in g.view("p1")["board"] if r[0] == foe.i)
    assert row[4:] == [1, 100]  # a death ends the bounty at once


def test_a_hit_says_when_a_shield_took_it():
    for shield in (30.0, 0.0):
        g, me, foe = scene()
        put(g, foe, 3150, 1000)
        fit(g, foe, parts=1 if shield else 0)
        g.fx.clear()
        shoot(g, me, then=0.4)
        hit = [e for e in g.fx if e["k"] == "hit"]
        assert len(hit) == 1 and hit[0].get("sh", 0) == (1 if shield else 0)


def test_a_working_repair_bot_shows_and_only_while_it_works():
    g, me, foe = scene()
    put(g, foe, 3200, 1000)
    fit(g, foe, parts=2)
    assert not shown(g, foe.i)[8] & 4
    foe.hull, foe.hit_at = 50.0, g.t
    assert not shown(g, foe.i)[8] & 4  # it was just hit
    g.t += D.REPAIR_WAIT
    assert shown(g, foe.i)[8] & 4
    foe.parts["repair"] = 0
    assert not shown(g, foe.i)[8] & 4


def test_the_static_part_is_json_and_small(switches):
    g = game(3, switches)
    text = json.dumps(g.static(), allow_nan=False)
    assert len(text) < 8000 and g.static()["perTeam"] == 4


def test_charge_heat_and_blasts_as_the_page_reads_them():
    """docs/tech/nexin-nebula.md N7: the last field of a ship's row, and a blast's middle, radius, gun and team."""
    g, me, foe = scene()
    put(g, me, 3000, 1000)
    put(g, fit(g, foe, "gunship", True), 3200, 1000)
    row = lambda: next(r for r in g.view("p1")["ships"] if r[0] == foe.i)  # noqa: E731
    assert row()[9] == D.CLASS_IDS.index("gunship") and row()[13:] == [1, 0]
    foe.charge = 0.7
    assert row()[14] == 3
    fit(g, foe, "interceptor", True)
    for seconds, level in ((0.0, 0), (0.9, 1), (2.0, 2), (4.0, 4), (9.0, 4)):
        foe.heat = (me.i, me.life, seconds)
        assert row()[14] == level
    g.fx.clear()
    put(g, fit(g, foe, "dreadnought", True), 3300, 1000, aim=math.pi / 2, dist=150)
    foe.click_at = g.t
    run(g, 1)
    assert [e for e in g.fx if e["k"] == "blast"] == [{"k": "blast", "x": 3300, "y": 1150, "w": "shock", "r": 125, "tm": foe.team}]

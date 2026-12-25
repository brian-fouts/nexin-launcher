"""Balance v1 of Nexin Nebula (docs/arcade/nexin-nebula.md): its numbers live in nebula_data.py only, and its formulas
give the tables in the doc ("Done means" 1 to 9 and 11). Closed form, nothing simulated. Also the browser's copy of the
numbers: NEBULA_WRITE_FIXTURES=1 rewrites arcade-frontend/src/games/nebulaRules.json."""
import json
import math
import os
import pathlib
import re

import pytest

from arcade.games import nebula_bots as bots, nebula_data as D
from arcade.games import nebula_math as M
from arcade.tests.nebula_kit import OFF, ON, game, run

ROOT = pathlib.Path(__file__).resolve().parents[3]
DOC = ROOT / "docs" / "arcade" / "nexin-nebula.md"
RULES = ROOT / "arcade-frontend" / "src" / "games" / "nebulaRules.json"
C = list(D.CLASSES)


# ------------------------------------------------------------------------------- 1: every value, as in the doc
def doc_rows(first_cell: str) -> list:
    """The cells of every table row of the Balance section that starts with this cell."""
    if not DOC.exists():
        pytest.skip("docs not in this checkout (container run)")
    text = DOC.read_text().split("## Balance v1")[1].split("## Plan v1")[0]
    return [[c.strip().strip("*") for c in line.strip().strip("|").split("|")] for line in text.splitlines()
            if line.startswith(f"| {first_cell} |")]


def num(cell: str) -> float:
    return float(re.search(r"[\d.]+", cell.replace(",", "")).group())


@pytest.mark.parametrize("cls", C)
def test_ship_classes_match_the_doc(cls):
    c = D.CLASSES[cls]
    row = next(r for r in doc_rows(c["name"]) if len(r) == 9)
    assert (num(row[1]), num(row[2]), num(row[4]), num(row[5]), num(row[7])) == \
        (c["hull"], pytest.approx(c["armor"] * 100), c["thrust"], c["top"], c["r"])
    assert c["price"] == (0 if row[8] == "start" else num(row[8]))
    assert num(row[3]) == round(c["hull"] / (1 - c["armor"]))
    assert num(row[6]) == pytest.approx(2 * c["top"] / c["thrust"], abs=0.051)


@pytest.mark.parametrize("gun", list(D.WEAPONS))
def test_guns_match_the_doc(gun):
    w = D.WEAPONS[gun]
    name = {"light": "Light projectiles", "siege": "Siege gun"}.get(gun, w["name"])
    row = next(r for r in doc_rows(name) if len(r) == 10)
    assert w["price"] == (0 if row[1] == "-" else num(row[1]))
    assert (num(row[2]), num(row[6]), num(row[7].split(",")[-1])) == (w["dmg"], w["range"], w["r"])
    if w["kind"] == "beam":
        assert row[3] == "held" and row[5] == "instant"
    else:
        assert num(row[3]) == round(w["rate"], 2) and num(row[5]) == w["speed"]
    assert w.get("blast", 0) == (0 if row[8] == "-" else num(row[8]))
    assert num(row[4]) == pytest.approx(w["dmg"] * w["rate"], abs=0.51)


def test_the_other_numbers():
    assert D.CLASSES["scout"]["guns"] == ("light", "needle") and [c["guns"][1] for c in D.CLASSES.values()] == \
        ["needle", "focus", "rail", "charged", "remote", "shock"]
    assert (D.WEAPONS["needle"]["streak"], D.WEAPONS["needle"]["streak_max"]) == (0.2, 3.4)
    assert (D.WEAPONS["focus"]["heat"], D.WEAPONS["focus"]["heat_max"]) == (0.25, 2.0)
    assert (D.WEAPONS["remote"]["top"], D.WEAPONS["remote"]["accel"]) == (1000, 700)
    assert D.WEAPONS["shock"]["shove"] == (320, 100) and D.WEAPONS["siege"]["station"] == D.WEAPONS["shock"]["station"] == 1.25
    assert {w for w, d in D.WEAPONS.items() if d.get("pierce")} == {"needle", "rail"}
    assert D.PART_PRICES == (200, 500, 1000) and D.ENGINE_THRUST[1:] == (.2, .4, .6) and D.ENGINE_TOP[1:] == (.1, .2, .3)
    assert D.SHIELD[1:] == (.2, .4, .6) and D.REPAIR[1:] == (.01, .02, .03)
    assert (D.SHIELD_WAIT, D.SHIELD_FILL, D.REPAIR_WAIT, D.DOCK_REPAIR) == (6, 6, 5, .1)
    assert (D.STATION_HP, D.DECK_R, D.ORB_R, D.ARM_FROM, D.ARM_TO, D.ARM_HALF, D.STATION_R) == (400, 160, 44, 160, 217, 23, 240)
    assert D.ARM_GUN["dmg"] * D.ARM_GUN["rate"] == 12 and (D.ARM_GUN["speed"], D.ARM_GUN["r"], D.ARM_GUN["range"]) == (500, 4, 320)
    assert (D.QUIET, D.REGEN, D.ARM_RETURN, D.ARM_RETURN_HP, D.REBUILD_EVERY, D.CAPTURE) == (12, .015, 45, .5, 5, 15)
    assert (D.GOLD_START, D.INCOME, D.HOLD_INCOME, D.ASSIST, D.BREAK_ARM, D.BREAK_ORB) == (150, 4, 3, 50, 25, 100)
    assert (D.BEHIND_KILLS, D.BEHIND_MAX, D.BEHIND_KILLS_HULLS, D.BEHIND_MAX_HULLS) == (4, 3, 2, 5)
    assert (D.RESPAWN, D.RELOAD, D.PROTECTION, D.DOCK_R, D.VIEW_AREA) == (5, 10, 2, 250, 800000)


def test_full_builds_cost_what_the_doc_says():
    full = {c: M.build_price((c, 1, 3, 3)) + sum(D.PART_PRICES) for c in C}
    assert full == {"scout": 5600, "interceptor": 6100, "fighter": 6700, "gunship": 7300, "frigate": 7800, "dreadnought": 8800}


def test_charging_guns_fire_at_the_rate_in_the_table():
    for gun in ("rail", "charged"):
        w = D.WEAPONS[gun]
        assert M.reload_of(gun) + w["charge"] == pytest.approx(1 / w["rate"])
    tap = M.shot_at("charged", 0.0)
    base = D.WEAPONS["plasma"]
    assert {k: tap[k] for k in ("dmg", "speed", "range", "r", "blast")} == {k: base[k] for k in ("dmg", "speed", "range", "r", "blast")}
    assert M.reload_of("charged") == pytest.approx(1 / base["rate"])
    assert M.shot_at("charged", 0.5)["dmg"] == (40 + 145) / 2 and M.shot_at("charged")["r"] == 16


# ------------------------------------------------------------------------------- 2: the model gives the doc's tables
def test_hit_chances():
    for gun, w in D.WEAPONS.items():
        name = {"light": "Light projectiles", "siege": "Siege gun"}.get(gun, w["name"])
        row = next(r for r in doc_rows(name) if "/" in r[1])
        for cls, cell in zip(C, row[1:]):
            bare, full = (float(x) for x in cell.split("/"))
            assert M.hit_chance(gun, cls, 0)[0] == pytest.approx(bare, abs=0.006), (gun, cls)
            assert M.hit_chance(gun, cls, 3)[0] == pytest.approx(full, abs=0.006), (gun, cls)


@pytest.mark.parametrize("upgraded,parts,which", [(0, 0, 0), (1, 3, 1)])
def test_time_to_kill_tables(upgraded, parts, which):
    for cls in C:
        name = D.CLASSES[cls]["name"].replace("Missile frigate", "Frigate")
        rows = [r for r in doc_rows(name) if len(r) == 7 and all(re.fullmatch(r"[\d.]+", x) for x in r[1:])]
        for victim, cell in zip(C, rows[which][1:]):
            assert M.time_to_kill(M.gun(cls, upgraded), victim, parts, parts) == pytest.approx(float(cell), rel=0.05)


# ------------------------------------------------------------------------------- 3-4: no class wins everything
@pytest.mark.parametrize("gold", [5500, 9400])
def test_no_class_is_far_ahead_or_behind(gold):
    t = M.duel_table(gold)
    assert set(t) == set(C) and max(t.values()) <= 1.25 and min(t.values()) >= 0.85


def test_the_full_scout_beats_the_dreadnought_which_beats_the_rest():
    full = {c: (c, 1, 3, 3) for c in C}
    assert M.duel(full["scout"], full["dreadnought"]) > 1
    for c in C[1:5]:
        assert M.duel(full["dreadnought"], full[c]) > 1, c


# ------------------------------------------------------------------------------- 5-6: the station
@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_breaking_the_station(teams):
    n = D.SHIPS // teams
    assert 9 <= M.break_time("scout", n, teams) <= 11
    assert 1.5 <= M.assaults("scout", n, n, teams) <= 2.5
    arm, orb = M.station_parts(teams)
    assert arm * 4 + orb == 400 * n and arm * 4 == orb
    assert M.station_parts(teams, 20 * 60)[1] == M.station_parts(teams, 50 * 60)[1] == 2 * orb


def test_without_the_strain_rule_hiding_would_win():
    assert M.assaults("scout", 6, 6, 2, shelter=False) > 1.5 * M.assaults("scout", 6, 6, 2)  # 3.2 against 2.0


# ------------------------------------------------------------------------------- 7-8, 11: gold
def test_income_and_the_power_gap():
    for row, net in zip(M.INCOME_ROWS, (5.6, 6.6, 4.7, 7.2, 4.0)):
        assert M.net_income(row) == pytest.approx(net, abs=0.06), row
    assert M.power_gap("leading", "trailing", 15) <= 1.25
    assert M.power_gap("lopsided, leading", "lopsided, trailing", 15) <= 1.5


def test_the_first_part_within_a_minute():
    assert (min(D.PART_PRICES) - D.GOLD_START) / D.INCOME <= 60


@pytest.mark.parametrize("survived,pays", [(30, (100, 125, 175, 400)), (90, (160, 185, 235, 460)),
                                           (180, (250, 275, 325, 550)), (330, (400, 425, 475, 700)),
                                           (900, (400, 425, 475, 700))])
def test_kill_gold_table(survived, pays):
    assert tuple(M.kill_gold(s, survived) for s in (0, 1, 3, 12)) == pays
    assert M.kill_gold(20, survived) == pays[-1]


def test_a_longer_life_or_streak_never_pays_less():
    for streak in (0, 1, 5, 12, 30):
        pay = [M.kill_gold(streak, t) for t in range(0, 400)]
        assert pay == sorted(pay) and pay[29] == pay[30] and all(b > a for a, b in zip(pay[30:330], pay[31:331]))
        assert pay[0] == M.kill_gold(streak, 0) >= 100 + min(300, 25 * streak)  # survival never lowers the streak part
    for t in (0, 60, 500):
        pay = [M.kill_gold(s, t) for s in range(30)]
        assert pay == sorted(pay)
    assert M.kill_gold(3, 90.9) == 235  # whole seconds only


def test_repeat_kills_lower_only_the_base():
    assert [M.kill_gold(4, 100, n) for n in range(4)] == [270, 270, 195, 195]


def test_capture_gold():
    assert [M.capture_gold(60 * m) for m in (0, 1, 3, 7, 20)] == [150, 200, 300, 500, 500]


# ------------------------------------------------------------------------------- 9 and the cto's limits
def test_ranges_and_the_most_shots_in_the_air():
    assert max(w["range"] for w in D.WEAPONS.values()) <= D.RANGE_MAX
    assert M.peak_shots() <= D.SHOTS_MAX  # T7: no shot is ever dropped


def test_flight_formula():
    v = (0.0, 0.0)
    for _ in range(30):
        v = M.fly(*v, 1, 0, 420, 340, 1 / 30)
    assert v == (pytest.approx(340), 0)  # at top speed after 340 / 420 s, and not past it
    for _ in range(150):
        v = M.fly(*v, 0, 0, 420, 340, 1 / 30)
    assert v[0] / 340 == pytest.approx(0.67, abs=0.005)  # "after 5 s of drifting you still have 67%"
    t, v = 0, (340.0, 0.0)
    while v[0] > -339.9:
        v, t = M.fly(*v, -1, 0, 420, 340, 1 / 30), t + 1
    assert t / 30 == pytest.approx(2 * 340 / 420, abs=0.05)  # reverse course, 1.6 s
    fast = M.fly(500, 0, 1, 0, 140, 205, 1 / 30)[0]
    assert 498 < fast < 500  # thrown faster than its top speed: thrust adds nothing, friction still works


@pytest.mark.parametrize("cls,px", list(zip(C, (122, 138, 165, 213, 269, 366))))
def test_shove_distances(cls, px):
    assert M.shove_distance(cls, 320) == pytest.approx(px, abs=0.6)


def test_blast_shares():
    assert M.blast_share(12, 12, 125) == M.blast_share(-5, 12, 125) == 0.5
    assert M.blast_share(125, 12, 125) == pytest.approx(0.15) and M.blast_share(125.1, 12, 125) == 0
    assert M.shove_speed("shock", 0, 125) == 320 and M.shove_speed("shock", 125, 125) == 100


@pytest.mark.parametrize("teams", D.TEAM_COUNTS)
def test_docks(teams):
    d = D.docks(teams)
    assert len(d) == teams
    from arcade.games.nebula_wrap import dist
    assert all(dist(*p, D.STATION_X, D.STATION_Y) == pytest.approx(1500) for p in d)
    rivals = sorted(round(dist(*d[0], *p)) for p in d[1:])
    assert rivals == {2: [3000], 3: [2598, 3000], 4: [2121, 2121, 3000]}[teams]


def test_a_saver_has_the_dreadnoughts_price_after_seven_to_nine_minutes():
    """"Done means" 15, as a chain of lives: gold grows by the gross of an even match, every death halves it, one death per
    129 s. The share of savers at each amount of gold, moved on second by second; no match is played."""
    gross, dies, price = D.BOT_INCOME, 1 / M.RESPAWN_PLUS_LIFE, D.CLASSES["dreadnought"]["price"]
    at = {float(D.GOLD_START): 1.0}
    have, t = 0.0, 0
    while have < 0.5:
        t += 1
        now: dict = {}
        for gold, share in at.items():
            up, down = round(gold + gross, 1), round((gold + gross) / 2 / gross) * gross + 0.0
            if up >= price:
                have += share
                continue
            now[up] = now.get(up, 0.0) + share * (1 - dies)
            now[round(down, 1)] = now.get(round(down, 1), 0.0) + share * dies
        at = now
    assert 7 <= t / 60 <= 9


# ------------------------------------------------------------------------------- the browser's copy, and the switches
GARAGE = {"garage": True, "hulls": False}


def test_the_browser_has_the_same_numbers():
    if not RULES.parent.is_dir():
        pytest.skip("arcade-frontend not in this checkout (container run)")
    for path, switches in ((RULES, OFF), (RULES.with_name("nebulaGarageRules.json"), GARAGE), (RULES.with_name("nebulaFullRules.json"), None)):
        # a match begun on release 1, on release 2; what is live: all ships and guns
        want = json.loads(json.dumps(D.front(switches)))
        if os.environ.get("NEBULA_WRITE_FIXTURES"):
            path.write_text(json.dumps(want, indent=1) + "\n")
        assert json.loads(path.read_text()) == want


def test_this_release_has_all_six_ships_and_their_guns():
    assert D.SWITCHES == {"garage": True, "hulls": True}
    assert list(D.front()["classes"]) == C and D.front() == D.front(ON)


def test_a_release_names_only_what_it_contains():
    off, garage, on = D.front(OFF), D.front({"garage": True, "hulls": False}), D.front(ON)
    text = json.dumps(off).lower()
    for word in ("price", "gold", "shield", "engine", "needle", "fighter", "laser", "parts", "repair", "bounty"):
        assert word not in text, word
    assert list(off["classes"]) == ["scout"] and list(off["weapons"]) == ["light"]
    assert list(garage["classes"]) == ["scout"] and list(garage["weapons"]) == ["light", "needle"] and "parts" in garage
    assert list(on["classes"]) == C and list(on["weapons"]) == list(D.WEAPONS)
    assert list(D.front({"garage": False, "hulls": True})["classes"]) == ["scout"]  # hulls need the garage
    assert math.isclose(on["dock"]["at"]["2"][0][0], 1500)


def test_a_list_of_hulls_turns_on_just_those():
    some = D.front({"garage": True, "hulls": ("dreadnought",)})
    assert list(some["classes"]) == ["scout", "dreadnought"] and list(some["weapons"]) == ["light", "needle", "siege", "shock"]
    assert list(D.front({"garage": True, "hulls": ()})["classes"]) == ["scout"]
    assert D.front({"garage": True, "hulls": tuple(C[1:])}) == D.front(ON)
    g = game(on={"garage": True, "hulls": ("dreadnought",)}, begin=False)
    g.add_player("p1", "x")
    g.begin()
    s = g.ship_of("p1")
    s.gold = 1e6
    for item in [c for c in C if c != "dreadnought"] + ["laser", "remote", "charged"]:
        assert not g.buy(s, item) and not g.pay(s, item), item
    assert g.buy(s, "dreadnought") and g.buy(s, "shock")
    # the page counts the classes it was told of
    assert next(r for r in g.view("p1")["ships"] if r[0] == s.i)[9] == list(g.static()["classes"]).index("dreadnought") == 1


def test_bots_only_fly_the_hulls_that_are_on():
    g = game(on={"garage": True, "hulls": ("dreadnought",)}, idle_bots=False)
    for _ in range(40):
        for s in g.ships:
            s.gold = 2500.0
            if s.state == "docked":
                bots.shop(g, s)
        run(g, 1)
    assert {c for s in g.ships for c in s.owned} == {"scout", "dreadnought"}
    for t in (0, 1):
        assert sum("dreadnought" in s.owned for s in g.ships if s.team == t) >= 1

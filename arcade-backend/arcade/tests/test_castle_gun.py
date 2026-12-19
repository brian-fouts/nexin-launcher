"""Castle Squabble balance fix, round 1 (docs/arcade/castle-squabble.md "Balance fix brief, round 1: match length"):
the castle gun's kill capacity at the gate (60 dmg / 1.0 s, no splash since feedback 2026-12-19), its kills paying half the bounty to the
castle's team, and the MATCHLOG fields that make a live sample valid. Single interactions only (no matches)."""
import random

from arcade.tests.castle_seats import seat_bots
from arcade.games import castle as C

from .test_castle_roster import game, unit


def shots_to_clear(g, team=0):
    """Fire team's castle gun until no enemy unit is left (one tick's index a shot); the number of shots."""
    for n in range(1, 20):
        g._index()
        g.castle_cd[team] = 0
        g._castles(1 / C.TICK)
        if not any(u["team"] != team for u in g.units.values()):
            return n
    return None


def test_the_gun_table():
    # feedback 2026-12-19 "Step 2 finding: the walking-pace trench" (920d762a): 60 dmg / 1.0 s, no splash
    assert C.CASTLE_GUN == dict(dmg=60, range=300, cd=1.0, atk="normal", splash=0)
    assert C.GUN_BOUNTY == 0.5
    assert C.CASTLE_HP == 4000  # brief "Step 1 brief: numbers" (2026-12-19) item 5
    assert C.Game({}).static()["gun"] == C.CASTLE_GUN  # the castle panel text and the shot fx read it from static


def test_the_gun_deals_60_dps_to_one_target():
    """A footman (heavy armour: normal x1.0) held at the gate for 20 s of gun: 60 a second on average, one shot a
    second, +-20% a roll."""
    g = game()
    g.rng = random.Random(4)
    v = unit(1, "footman", 1, C.CASTLE_X[0] + 200, C.CASTLE_Y)
    v["hp"] = v["max"] = 10 ** 6
    g.units = {1: v}
    shots = 0
    for _ in range(20 * C.TICK):
        g.fx = []
        g._index()
        g._castles(1 / C.TICK)
        shots += sum(1 for e in g.fx if e["k"] == "shot")
    taken = 10 ** 6 - g.units[1]["hp"]
    assert shots == 20
    assert 0.9 * 60 * 20 <= taken <= 1.1 * 60 * 20


def test_a_lone_raider_falls_in_three_or_four_shots():
    for seed in range(20):  # 160 hp: 60 +-20% a shot
        g = game()
        g.rng = random.Random(seed)
        g.units = {1: unit(1, "raider", 1, C.CASTLE_X[0] + 150, C.CASTLE_Y)}
        assert shots_to_clear(g) in (3, 4)


def test_no_splash_a_unit_30_from_the_target_takes_nothing():
    g = game()
    x0 = C.CASTLE_X[0] + 200
    g.units = {1: unit(1, "footman", 1, x0, C.CASTLE_Y),            # the target (nearest)
               2: unit(2, "footman", 1, x0 + 30, C.CASTLE_Y),       # enemy ground 30 from it: untouched
               3: unit(3, "drake", 1, x0 + 10, C.CASTLE_Y + 25)}    # enemy flier next to it: untouched
    g._index()
    g._castles(1 / C.TICK)
    assert g.units[1]["hp"] < C.UNITS["footman"]["hp"]
    assert g.units[2]["hp"] == C.UNITS["footman"]["hp"] and g.units[3]["hp"] == C.UNITS["drake"]["hp"]
    shot = [e for e in g.fx if e["k"] == "shot"]
    assert len(shot) == 1 and shot[0]["gun"] == 1 and "r" not in shot[0]  # no splash ring to draw


def test_a_flier_target_is_hit_alone():
    g = game()
    x0 = C.CASTLE_X[0] + 120
    g.units = {1: unit(1, "drake", 1, x0, C.CASTLE_Y), 2: unit(2, "wyrm", 1, x0 + 30, C.CASTLE_Y)}
    g._index()
    g._castles(1 / C.TICK)
    assert g.units[1]["hp"] < C.UNITS["drake"]["hp"] and g.units[2]["hp"] == C.UNITS["wyrm"]["hp"]


def test_gun_kills_pay_half_the_bounty_to_the_castles_team_split_evenly():
    g = game()
    g.add_player("c", "C")  # West: a (first seat) and c
    assert g.players["c"]["team"] == 0
    before = {q: p["gold"] for q, p in g.players.items()}
    v = unit(1, "footman", 1, C.CASTLE_X[0] + 100, C.CASTLE_Y)
    v["hp"] = 1
    g.units = {1: v}
    g._index()
    g._castles(1 / C.TICK)
    assert 1 not in g.units
    share = round(C.UNITS["footman"]["bounty"] * 0.5)  # 3
    assert share == 3
    assert g.players["a"]["gold"] - before["a"] == 2  # 1 each + the remainder to the first seat
    assert g.players["c"]["gold"] - before["c"] == 1
    assert g.players["b"]["gold"] == before["b"]  # the unit's own side earns nothing
    assert g.players["a"]["kills"] == 0  # the gun's kills are no one's
    die = [e for e in g.fx if e["k"] == "die"][0]
    assert die["gt"] == 0 and die["g"] == 1 and "by" not in die


def test_gun_bounty_scales_with_the_units_level():
    g = game()
    v = unit(1, "knight", 1, C.CASTLE_X[0] + 100, C.CASTLE_Y)
    v["hp"], v["lvl"] = 1, 3
    g.units = {1: v}
    before = g.players["a"]["gold"]
    g._index()
    g._castles(1 / C.TICK)
    assert g.players["a"]["gold"] - before == round(C.UNITS["knight"]["bounty"] * C.level_mult(3) * 0.5)


def test_matchlog_records_the_launch_settings_and_each_humans_actions():
    g = C.Game({"starting_gold": 300, "time_limit": 20}, random.Random(3))
    g.add_player("h", "H")
    seat_bots(g, 0, 1)
    team = g.players["h"]["team"]
    assert g.build("h", "barracks", *C.cell_center(team, 0, 0))
    bid = next(iter(g.buildings))
    g.players["h"]["gold"] += 1000
    assert g.upgrade("h", bid)
    assert g.sell("h", bid)
    assert g.strike("h", C.CASTLE_X[team], C.CASTLE_Y)
    log = g.match_log()
    assert log["settings"] == {"starting_gold": 300, "time_limit": 20}  # no `seats` (step 3: the lineup seats)
    rows = log["players"]
    human = [r for r in rows if not r["bot"]]
    assert len(human) == 1 and human[0]["acts"] == 4
    assert all("acts" not in r for r in rows if r["bot"])


def test_the_coach_line_when_a_full_castle_fell_after_ten_minutes():
    g = game()
    g.castle10 = [C.CASTLE_HP, C.CASTLE_HP]
    g.castle[0] = 0
    g.result = "East team won (castle destroyed)"
    assert g.summary()["fell"] == {"a": C.COACH_OUTGREW}
    # not when it was already hurt at 10 min, nor before 10 min, nor on a draw
    g.castle10 = [C.CASTLE_HP - 1, C.CASTLE_HP]
    assert g.summary()["fell"] == {}
    g.castle10 = None
    assert g.summary()["fell"] == {}
    g.castle10, g.result = [C.CASTLE_HP, C.CASTLE_HP], C.DRAW
    assert g.summary()["fell"] == {}


# balance round 3 halved unit kills; the owner reverted it (2026-12-13): full bounty, the gun pays half of it
def test_a_unit_kill_pays_the_full_bounty():
    assert C.BOUNTY_SCALE == 1.0
    for lvl, paid in ((1, 6), (3, 12)):  # a Grunt (bounty 6): L1 pays 6, L3 (x2) pays 12
        g = game()
        v = unit(1, "footman", 1, 2000, C.CASTLE_Y)
        v["lvl"] = lvl
        g.units = {1: v}
        before = g.players["a"]["gold"]
        g._hurt_unit(v, 10_000, "a")
        assert g.players["a"]["gold"] - before == paid
        assert [e for e in g.fx if e["k"] == "die"][0]["g"] == paid


def test_a_gun_kill_pays_the_castle_team_half_a_unit_kill():
    for lvl in (1, 3):
        g = game()
        v = unit(1, "footman", 1, 2000, C.CASTLE_Y)
        v["lvl"] = lvl
        g.units = {1: v}
        team = [p for p in g.players.values() if p["team"] == 0]
        before = sum(p["gold"] for p in team)
        g._hurt_unit(v, 10_000, None, gun=0)
        assert sum(p["gold"] for p in team) - before == (3 if lvl == 1 else 6)  # half of 6 / 12


def test_bounty_scale_is_sent_to_the_client():
    st = game().static()
    assert st["bounty_scale"] == C.BOUNTY_SCALE and st["gun_bounty"] == C.GUN_BOUNTY

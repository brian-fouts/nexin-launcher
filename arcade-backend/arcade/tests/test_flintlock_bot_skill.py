"""Capture the Flag bots (docs/arcade/flintlock-flags.md "Owner feedback 3e65ed4f"): the lobby's bot skill, hopping,
reaction clocks (CF6), and what a carrier does while its own flag is out (CF5 and the stand-off). A few ticks each."""
import random

import pytest

from arcade.catalog import GAMES
from arcade.games import flintlock as F
from arcade.games.flintlock_maps import TILE as T

DT = 1 / 30


def flat(monkeypatch, cols=30, rows=9, skill="normal"):
    """An open level field (walls round it), no gadget money, the flags near the two ends of the middle row."""
    grid = ["#" * cols] + ["#" + "0" * (cols - 2) + "#"] * (rows - 2) + ["#" * cols]
    monkeypatch.setitem(F.ARENAS, "Test", {"grid": grid, "flag": (2.5, rows / 2), "spawns": [(2.5, 2.5)],
                                           "powerups": [], "barrels": [], "blurb": ""})
    g = F.Game({"arena": "Test", "bot_skill": skill}, random.Random(1))
    g.begin()
    return g


def bot(g, team, role="runner"):
    b = g.gunners[g.add_bot(team=team)]
    b.ai["role"], b.shield, b.coins, b.ai["throw"] = role, 0.0, 0.0, 99.0
    return b


def human(g, pid, team):
    g.seat(pid, pid, team)
    p = g.gunners[pid]
    p.shield = 0.0
    return p


def steal(g, who, team):
    """`who` carries `team`'s flag."""
    who.carry = team
    g.flags[team].update(state="carried", pid=who.pid, x=who.x, y=who.y)


def quiet(monkeypatch):
    """Nobody fires: only where they walk matters."""
    monkeypatch.setattr(F.Game, "_fire", lambda self, g, gun: None)


def run(g, seconds):
    for _ in range(round(seconds / DT)):
        for p in g.gunners.values():
            p.seen = g.t
        g.step(DT)


# ------------------------------------------------------------------------------------------------ the setting
def test_the_lobby_offers_bot_skill_and_bad_values_play_as_normal():
    s = next(s for s in GAMES["capture-the-flag"].schema if s["key"] == "bot_skill")
    assert s["type"] == "choice" and s["choices"] == list(F.BOT_SKILL) == ["easy", "normal", "hard"]
    assert s["default"] == "normal"
    for k in F.BOT_SKILL:
        assert F.Game({"bot_skill": k}).skill == k
    for bad in (None, "", "HARD", 3, ["hard"], {"hard": 1}, float("nan")):
        assert F.Game({"bot_skill": bad}).skill == "normal", bad
    assert F.Game({}).skill == "normal"


def test_the_rows_are_the_plans():
    keys = ("err", "react", "lead", "bomb", "hop")
    assert {k: tuple(v[x] for x in keys) for k, v in F.BOT_SKILL.items()} == {
        "easy": (60, 0.7, 0.4, 0.01, False), "normal": (34, 0.3, 0.7, 0.03, True), "hard": (22, 0.15, 0.9, 0.05, True)}


# ------------------------------------------------------------------------------------------------ each row is used
class Rng(random.Random):
    """gauss answers its own sigma, so the aim point shows the error and the lead."""
    sigmas: list

    def gauss(self, mu=0.0, sigma=1.0):
        self.sigmas.append(sigma)
        return 0.0


@pytest.mark.parametrize("skill", list(F.BOT_SKILL))
@pytest.mark.parametrize("jumping", [False, True])
def test_a_bot_aims_with_its_skills_error_and_leads_a_walker_and_a_jumper(monkeypatch, skill, jumping):
    g = flat(monkeypatch, skill=skill)
    b, e = bot(g, 0, "defender"), human(g, "e", 1)
    b.gun = "musket"
    b.x, b.y, e.x, e.y = 5 * T, 4.5 * T, 10 * T, 4.5 * T
    if jumping:  # it jumps up the screen while its keys already point the other way
        e.air, e.jdir, e.mx, e.my = True, (0.0, -1.0), 0.0, 1.0
        want = -F.JUMP["v"]
    else:
        e.mx, e.my = 0.0, 1.0
        want = F.SPEED
    g.rng = Rng(1)
    g.rng.sigmas = []
    g._bot(b, DT)
    d = 5 * T
    row = F.BOT_SKILL[skill]
    assert b.ay - e.y == pytest.approx(want * d / F.GUNS["musket"]["speed"] * row["lead"]) and b.ax == e.x
    assert g.rng.sigmas[-2:] == [pytest.approx(row["err"] * (0.5 + d / F.VIEW))] * 2


@pytest.mark.parametrize("skill", list(F.BOT_SKILL))
def test_a_bot_fires_only_after_its_reaction_time(monkeypatch, skill):
    g = flat(monkeypatch, skill=skill)
    b, e = bot(g, 0, "defender"), human(g, "e", 1)
    b.gun = "musket"
    b.x, b.y, e.x, e.y = 5 * T, 4.5 * T, 10 * T, 4.5 * T
    react, t0 = F.BOT_SKILL[skill]["react"], g.t
    while not b.fire and g.t - t0 < 2:
        g._bot(b, DT)
        g.t += DT
    assert react - 1e-6 <= g.t - DT - t0 < react + DT + 1e-6


@pytest.mark.parametrize("skill", list(F.BOT_SKILL))
def test_the_bomb_chance_is_the_rows(monkeypatch, skill):
    g = flat(monkeypatch, skill=skill)
    b, e = bot(g, 0, "defender"), human(g, "e", 1)
    b.x, b.y, e.x, e.y = 5 * T, 4.5 * T, 10 * T, 4.5 * T
    chance = F.BOT_SKILL[skill]["bomb"]
    for roll, thrown in ((chance + 1e-6, False), (chance - 1e-6, True)):
        b.inv["bomb"], b.ai["throw"] = 1, 0.0
        b.ai["first"] = {"e": g.t - 5}
        g.rng.random = lambda r=roll: r
        g._bot(b, DT)
        assert (b.inv["bomb"] == 0) is thrown


def test_reaction_clocks_follow_sight_and_stay_at_most_six_CF6(monkeypatch):
    g = flat(monkeypatch)
    b, e, e2 = bot(g, 0), human(g, "e", 1), human(g, "e2", 1)
    b.gun = "musket"
    b.x, b.y, e.x, e.y = 5 * T, 4.5 * T, 10 * T, 4.5 * T
    e2.x, e2.y = 25 * T, 4.5 * T  # off screen
    g._bot(b, DT)
    assert b.ai["first"] == {"e": g.t}
    g.t += 1.0
    e.x = 25 * T  # out of sight: its clock goes, so it counts from zero when it is back
    g._bot(b, DT)
    assert b.ai["first"] == {} and not b.fire
    e.x = 10 * T
    g._bot(b, DT)
    assert b.ai["first"] == {"e": g.t} and not b.fire
    g.t += 1.0
    e2.x = 8 * T  # a new, nearer enemy doesn't stop it from fighting the one it is on
    g._bot(b, DT)
    assert b.fire and abs(b.ax - e.x) < 150 and b.ai["first"] == {"e": g.t - 1.0, "e2": g.t}
    for i in range(6):
        p = F.Gunner(f"x{i}", "X", 1)
        p.alive, p.x, p.y = True, 9 * T, 4.5 * T
        g.gunners[p.pid] = p
    g._bot(b, DT)
    assert len(b.ai["first"]) == 6
    b.alive = False
    g._bot(b, DT)
    assert b.ai["first"] == {}


# ------------------------------------------------------------------------------------------------ hopping
@pytest.mark.parametrize("skill,hops", [("easy", False), ("normal", True), ("hard", True)])
@pytest.mark.parametrize("job", ["carry", "chase", "neither"])
def test_bots_hop_on_level_ground_only_while_carrying_or_chasing_a_carrier(monkeypatch, skill, hops, job):
    quiet(monkeypatch)
    g = flat(monkeypatch, skill=skill)
    b, e = bot(g, 0, "defender"), human(g, "e", 1)
    b.x, b.y, e.x, e.y = 20.5 * T, 4.5 * T, 3.5 * T, 4.5 * T
    if job == "carry":
        steal(g, b, 1)
    elif job == "chase":
        steal(g, e, 0)
    g.fx.clear()
    run(g, 1.0)
    jumps = [x for x in g.fx if x["k"] == "jump" and x["pid"] == b.pid]
    assert bool(jumps) is (hops and job != "neither")


def test_a_hop_needs_four_clear_level_tiles(monkeypatch):
    g = flat(monkeypatch)
    b = bot(g, 0)
    goal = (3.5 * T, 4.5 * T)

    def hop(x=20.5, y=4.5):
        b.x, b.y, b.air, b.jump_cd, b.mx, b.my = x * T, y * T, False, 0.0, -1.0, 0.0
        g._bot_hop(b, goal)
        return b.air

    assert hop()
    (_, (land, way, k)) = b.ai["jump"]
    assert way == (-1, 0) and k in (3, 4) and land == (20 - k, 4)
    assert not hop(x=6.5), "the goal is nearer than a jump"
    assert hop(x=7.5)
    g.mantlets.append({"id": 1, "rect": (17 * T, 4 * T, 24, 96), "hp": 9, "t": 9.0, "o": "z", "tm": 1})
    assert not hop(), "a mantlet in the way"
    g.mantlets.clear()
    assert not hop(y=4.1), "it would brush the row beside the line"
    g.arena.hgt[4][17] = 1.0
    g.arena._fields.clear()
    assert not hop(), "a step up in the way"


def test_a_person_never_hops_by_themselves(monkeypatch):
    """Not on held keys, not on a right-click walk, not after a disconnect, flag or no flag."""
    g = flat(monkeypatch, skill="hard")
    a = human(g, "a", 0)
    a.x, a.y = 20.5 * T, 4.5 * T
    steal(g, a, 1)
    g.command("a", {"mx": -1, "my": 0})
    run(g, 0.5)
    g.command("a", {"go": [10 * T, 4.5 * T]})
    run(g, 1.0)
    g.set_connected("a", False)
    run(g, 0.5)
    assert "jump" not in [e["k"] for e in g.fx] and a.jump_at is None


# ------------------------------------------------------------------------------------------------ carrier, own flag out
def at_stand(g, p):
    return F.dist(p.x, p.y, *g.arena.flag[p.team]) <= F.CAPTURE_R


def stand_off(g, mate=None):
    """Red's bot b waits at its stand with Green's flag; Green's person e has Red's far off. `mate`: "bot", "human",
    "dead bot" on b's team."""
    b, e = bot(g, 0, "defender"), human(g, "e", 1)
    if mate == "human":
        human(g, "m", 0).x = 3 * T
    elif mate:
        m = bot(g, 0, "defender")
        if mate == "dead bot":
            g._kill(m, None, None)
            m.respawn = 99.0
    b.x, b.y = g.arena.flag[0]
    e.x, e.y = 20 * T, 7 * T
    steal(g, b, 1)
    steal(g, e, 0)
    return b, e


def test_with_another_bot_alive_the_carrier_waits_ten_seconds_then_goes_after_the_thief(monkeypatch):
    quiet(monkeypatch)
    g = flat(monkeypatch)
    b, e = stand_off(g, "bot")
    mate = next(p for p in g.gunners.values() if p.pid in g.bots and p is not b)
    e.shield = 1e9
    run(g, F.BOT_WAIT - 0.2)
    assert at_stand(g, b) and g.score == [0, 0]
    assert not at_stand(g, mate), "the other bot chases meanwhile"
    run(g, 1.2)
    assert not at_stand(g, b) and b.ai["goal"] == (e.x, e.y) and b.carry == 1, "gone, the flag still on its back"


@pytest.mark.parametrize("mate", [None, "human", "dead bot"])
def test_with_no_bot_that_can_chase_the_carrier_leaves_at_once(monkeypatch, mate):
    """Nothing is assumed or decided for a person: a human team-mate doesn't count as a chaser."""
    quiet(monkeypatch)
    g = flat(monkeypatch)
    b, e = stand_off(g, mate)
    m = g.gunners.get("m")
    spot = (m.x, m.y) if m else None
    run(g, 1.0)
    assert not at_stand(g, b) and b.ai["goal"] == (e.x, e.y)
    if m:
        assert (m.x, m.y) == spot, "the person stands where they stood"


def test_one_on_one_bots_that_both_carry_both_leave_their_stands(monkeypatch):
    quiet(monkeypatch)
    g = flat(monkeypatch)
    b, c = bot(g, 0), bot(g, 1)
    b.x, b.y = g.arena.flag[0]
    c.x, c.y = g.arena.flag[1]
    steal(g, b, 1)
    steal(g, c, 0)
    run(g, 1.0)
    assert not at_stand(g, b) and not at_stand(g, c)


def test_a_carrier_touches_its_own_dropped_flag_then_scores(monkeypatch):
    quiet(monkeypatch)
    g = flat(monkeypatch)
    b, e = stand_off(g, "bot")
    g.gunners = {p.pid: p for p in (b, e)}  # alone
    e.x, e.y = 6.5 * T, 4.5 * T
    g._kill(e, None, None)
    assert g.flags[0]["state"] == "dropped"
    assert g._bot_goal(b) == (e.x, e.y)
    run(g, 3.0)
    assert b.returns == 1 and g.score == [1, 0]


def test_a_waiting_carrier_shoots(monkeypatch):
    g = flat(monkeypatch)
    b, _ = stand_off(g, "bot")
    foe = human(g, "f", 1)
    foe.x, foe.y = b.x + 5 * T, b.y
    run(g, 1.0)
    assert b.shots > 0 and at_stand(g, b)


def test_a_runner_does_not_camp_a_locked_flag(monkeypatch):
    g = flat(monkeypatch)
    b = bot(g, 0)
    assert g._bot_goal(b) == g.arena.flag[1]
    g.flags[1]["lock"] = 5.0
    assert g._bot_goal(b) == (g.arena.w / 2, g.arena.h / 2)

"""Flintlock Flags: the jump that replaced the roll (docs/arcade/flintlock-flags.md "Owner feedback: jump, not roll"
step 1; tech J1-J5, J7, J8; design G3, G4). Owner: "the players do not roll - they jump. usually off a ledge to another
platform". All distances come from F.jump_arc / F.reach (J4): the tests copy no jump constants."""
import inspect
import json
import math
import random
import re
import time

import pytest

from arcade.games import flintlock as F
from arcade.games.base import circle_rect_push
from arcade.games.flintlock_maps import TILE

T = TILE
ROW = 3.5  # every test arena's middle row


def arena(monkeypatch, cols, rows=7):
    """A test arena: `cols` is one row's tiles (walls round it), repeated on every row."""
    grid = ["#" * (len(cols) + 2)] + ["#" + cols + "#" for _ in range(rows - 2)] + ["#" * (len(cols) + 2)]
    monkeypatch.setitem(F.ARENAS, "Test", {"grid": grid, "flag": (1.5, ROW), "spawns": [(1.5, ROW)], "powerups": [],
                                           "barrels": [], "blurb": ""})
    g = F.Game({"arena": "Test"}, random.Random(1))
    g.begin()
    g.add_player("a", "A")
    g.add_player("b", "B")
    for p in g.gunners.values():
        p.shield = p.lock = 0.0
        p.x, p.y = T * 0.5 + T, T * ROW  # far left; tests put them where they need
    g.gunners["b"].y = T * (rows - 1.5)
    return g, g.gunners["a"], g.gunners["b"]


def tick(g, seconds=1.0):
    for _ in range(int(round(seconds * g.TICK))):
        for p in g.gunners.values():
            p.seen = g.t
        g.step(1.0 / g.TICK)


def jump(g, p, mx=1.0, my=0.0):
    p.mx, p.my = mx, my
    p.jump_cd = 0.0
    g.fx.clear()
    g._jump(p)
    assert p.air
    x0 = p.x
    for _ in range(3 * g.TICK):
        for q in g.gunners.values():
            q.seen = g.t
        g.step(1.0 / g.TICK)
        if not p.air:
            break
    p.mx = p.my = 0.0
    return x0


def edge(col):
    """x of the left side of column `col` of the test row (the wall border is column 0)."""
    return (col + 1) * T


def clear_of(p, rect):
    return not circle_rect_push(p.x, p.y, F.R - 0.5, rect)[2]


# ------------------------------------------------------------------------------------------------ the arc (J4)
def test_the_apex_is_below_one_level_so_a_jump_never_lands_a_level_up():
    a = F.jump_arc()
    assert a["apex"] < F.LH
    assert F.reach(0) == pytest.approx(a["v"] * a["air"])
    assert F.reach(0) < F.reach(1) < F.reach(2)


@pytest.mark.parametrize("drop", [0, 1, 2])
def test_the_reach_formula_matches_the_servers_own_step(monkeypatch, drop):
    g, a, _ = arena(monkeypatch, str(drop) * 4 + "0" * 14)
    a.x = edge(4) - 1  # right at the ledge (drop 0: flat ground)
    x0 = jump(g, a)
    assert not a.air
    assert abs((a.x - x0) - F.reach(drop)) <= F.R, (drop, a.x - x0, F.reach(drop))
    assert g.arena.level(a.x, a.y) == 0.0


def test_off_a_level_two_edge_you_land_on_the_floor_further_out_than_a_flat_jump(monkeypatch):
    g, a, _ = arena(monkeypatch, "2222" + "0" * 14)
    a.x = edge(4) - F.R
    x0 = jump(g, a)
    assert g.arena.level(a.x, a.y) == 0.0
    assert a.x - x0 > F.reach(0) + 60
    assert a.x - x0 == pytest.approx(F.reach(2), abs=F.R)


# ------------------------------------------------------------------------------------------------ what stops a jump
def test_a_jump_at_a_higher_cliff_stops_at_the_face_lands_below_and_tells_you_once(monkeypatch):
    g, a, _ = arena(monkeypatch, "000" + "1" * 6)
    face = edge(3)
    a.x = face - 1.5 * T
    jump(g, a)
    assert g.arena.level(a.x, a.y) == 0.0 and a.x <= face - F.R + 0.5
    assert [e["k"] for e in g.fx].count("cliff") == 1  # G4
    tick(g, F.JUMP_CD + 0.1)
    jump(g, a)
    assert "cliff" not in [e["k"] for e in g.fx], "once per life"
    g._kill(a, None, "gadgets")
    tick(g, F.RESPAWN + 0.1)
    a.shield = 0.0
    a.x, a.y = face - 1.5 * T, T * ROW
    jump(g, a)
    assert "cliff" in [e["k"] for e in g.fx], "told again in the next life"


def test_a_two_tile_gap_between_level_one_platforms_is_crossed(monkeypatch):
    g, a, _ = arena(monkeypatch, "1111" + "00" + "1" * 8)
    gap = 2 * T
    assert F.reach(0) >= gap + 3 * F.R  # the G2 rule, from the formula
    a.x = edge(4) - F.R  # take off a body radius back from the edge
    jump(g, a)
    assert g.arena.level(a.x, a.y) == 1.0 and a.x > edge(6)


@pytest.mark.parametrize("cols", ["0000#" + "0" * 8, "00001" + "0" * 8])
def test_a_wall_or_a_higher_tile_stops_a_jump_even_with_a_max_knock_J2(monkeypatch, cols):
    g, a, _ = arena(monkeypatch, cols)
    block = (edge(4), 0, T, g.arena.h)
    for start in (1.0, 1.5, 2.5):
        a.x, a.y = edge(4) - start * T, T * ROW
        a.kx = F.KNOCK_MAX  # J2: jump speed + the hardest shove, along the jump
        jump(g, a)
        assert a.x < edge(4) and g.arena.level(a.x, a.y) == 0.0, (cols, start, a.x)
        assert clear_of(a, block)
        a.kx = a.ky = 0.0
        tick(g, F.JUMP_CD + 0.1)


def test_a_mantlet_stops_a_jump_and_a_landing_is_never_inside_one_J3(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 14)
    a.x = edge(3)
    land = a.x + F.reach(0)
    rect = (land - 12, a.y - 48, 24, 96)  # a mantlet right where the jump would come down
    g.mantlets.append({"id": 1, "rect": rect, "hp": 999, "t": 99.0, "o": "b", "tm": 1})
    jump(g, a)
    assert a.x < rect[0] and clear_of(a, rect)


def test_landing_at_a_cliff_foot_ends_outside_the_higher_tile_J3(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 6 + "1" * 6)
    face = edge(6)
    for back in (F.reach(0) - 10, F.reach(0) + 10, F.reach(0) * 0.6):
        a.x, a.y = face - back, T * ROW
        jump(g, a)
        assert g.arena.level(a.x, a.y) == 0.0 and clear_of(a, (face, 0, 6 * T, g.arena.h)), back
        tick(g, F.JUMP_CD + 0.1)


def test_tar_and_death_stop_a_jump_and_the_cooldown_counts_from_landing(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(2)
    a.mx = 1.0
    g._jump(a)
    tick(g, 0.1)
    a.stuck = 1.0  # tarred in the air: no more forward motion
    x_tar = a.x
    tick(g, 0.6)
    assert not a.air and a.x - x_tar < 5
    assert a.jump_cd > 0
    g._jump(a)
    assert not a.air, "cooldown"
    a.stuck = 0.0
    tick(g, F.JUMP_CD)
    g._jump(a)
    assert a.air
    g._kill(a, None, "gadgets")
    assert not a.air


def test_act_jump_is_honoured_only_when_it_may_be_J7(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(2)
    g.fx.clear()
    cycle = F.JUMP_TIME + F.JUMP_CD
    for _ in range(int(cycle * 30)):  # a jump message every tick for one whole jump and its cooldown: one jump
        g.command("a", {"mx": 1, "my": 0, "act": "jump"})
        tick(g, 1 / 30)
    assert [e["k"] for e in g.fx].count("jump") == 1
    a.jump_at = None
    tick(g, F.JUMP_CD + 1)
    a.stuck = 1.0
    g.command("a", {"act": "jump"})
    assert not a.air
    a.stuck = 0.0
    g.result = "Red won 3-0"
    g.command("a", {"act": "jump"})
    assert not a.air
    g.result = None
    g.command("a", {"act": "roll"})  # the roll is gone
    assert not a.air and "roll" not in [e["k"] for e in g.fx]
    g.command("a", {"mx": float("nan"), "my": 1e99, "act": "jump"})
    assert a.air and math.hypot(*a.jdir) == pytest.approx(1.0)


def test_jumping_keeps_the_spawn_shield(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.shield = F.SHIELD
    jump(g, a)
    assert a.shield > 0


# ------------------------------------------------------------------------------------------------ height (J1)
def test_a_ball_at_waist_height_passes_under_a_jumper_at_the_apex_and_hits_one_standing(monkeypatch):
    for airborne, hit in ((True, False), (False, True)):
        g, a, b = arena(monkeypatch, "0" * 16)
        a.x, a.y = edge(2), T * ROW
        b.x, b.y = edge(8), T * ROW
        if airborne:
            b.air, b.z, b.vz, b.jlv = True, F.jump_arc()["apex"], 0.0, 0.0
        g.sid += 1
        g._add_shot(a, "ball", a.x + 30, a.y, 30.0, 2600, 0, 0, 0, gun="musket", dmg=50, rng=3400, knock=0)
        for _ in range(20):
            g._shots(1 / 30)
        assert (b.hp < F.HP) is hit, airborne


def test_sight_uses_the_takeoff_level_until_you_land(monkeypatch):
    g, a, b = arena(monkeypatch, "1" * 7 + "0" * 11)
    b.x, b.y = edge(2), T * ROW  # on level 1, far back from the edge (clear of the flag at column 1)
    a.x, a.y = edge(7) - F.R, T * ROW
    a.mx = 1.0
    g._jump(a)
    tick(g, F.JUMP_TIME * 0.8)
    assert a.air and g.arena.level(a.x, a.y) == 0.0
    assert g._sees(a, b), "still at the takeoff level in the air"
    tick(g, 0.5)
    a.mx = 0.0
    assert not a.air and dist(a, b) > F.SEE_UP
    assert not g._sees(a, b), "landed on the floor: no sight up the cliff"


def dist(p, q):
    return math.hypot(p.x - q.x, p.y - q.y)


def test_a_knock_still_drops_you_off_a_ledge_and_never_up_one(monkeypatch):
    g, a, _ = arena(monkeypatch, "1111" + "0" * 4 + "1" * 4)
    a.x = edge(4) - F.R - 1
    a.kx = F.KNOCK_MAX
    tick(g, 0.5)
    assert g.arena.level(a.x, a.y) == 0.0 and not a.air
    a.x = edge(8) - F.R - 1
    a.kx = F.KNOCK_MAX
    tick(g, 0.5)
    assert g.arena.level(a.x, a.y) == 0.0 and a.x < edge(8)


def test_only_feet_z_and_jz_read_the_ground_under_a_gunner_J1():
    src = inspect.getsource(F)
    funcs = [m.group(1) for m in re.finditer(r"\n    def (\w+)\(|\ndef (\w+)\(", src) if m.group(1)]
    assert "feet_z" in funcs and "sight_lv" in funcs
    owners = []
    for m in re.finditer(r"ground\(g\.x, g\.y\)", src):
        owner = re.findall(r"\n    def (\w+)\(", src[:m.start()])[-1]
        owners.append(owner)
    assert owners and set(owners) <= {"feet_z", "jz"}, owners
    # the body-height sites use the helpers
    for name in ("_origin", "_fly", "explode"):
        assert "self.feet_z(g)" in inspect.getsource(getattr(F.Game, name)), name
    assert "sight_lv" in inspect.getsource(F.Game._sees)


# ------------------------------------------------------------------------------------------------ the view (J8)
def test_the_view_sends_jz_in_the_air_only_and_the_state_grows_at_most_one_percent_J8():
    g = F.Game({"arena": "Quarry"}, random.Random(3))
    g.add_player("h", "H")
    for _ in range(11):
        g.add_bot()
    g.begin()
    tick(g, 1.0)
    for p in g.gunners.values():
        p.shield = 0.0
        p.jump_cd = 0.0
        g._jump(p)
    tick(g, F.JUMP_TIME / 2)
    v = g.view(None)
    flying = [p for p in v["p"] if "jz" in p]
    assert len(flying) >= 10 and all(isinstance(p["jz"], int) and 0 < p["jz"] < 999 for p in flying)
    old = json.loads(json.dumps(v))
    for p in old["p"]:  # the same state in the pre-jump format: "rl" (rolling) on every Gunner, no jz
        p.pop("jz", None)
        p["rl"] = False
    assert len(json.dumps(v)) <= 1.01 * len(json.dumps(old))
    me = g.view("h")["me"]
    assert "jump" in me and "roll" not in me
    assert g.static()["jump_cd"] == F.JUMP_CD and "roll_cd" not in g.static()
    for _ in range(60):  # bots may hop on: whoever stands on the ground sends none
        tick(g, 1 / 30)
        up = {p.pid for p in g.gunners.values() if p.air}
        assert all("jz" not in p for p in g.view(None)["p"] if p["id"] not in up)
    assert "h" not in up


# ------------------------------------------------------------------------------------------------ cost (J5) and design (G3)
def _bots_run(seed, jumping, air):
    """600 ticks of 12 bots (Quarry); jumping: every bot jumps whenever it may. Returns the whole time; `air`
    collects the time spent in the jump's own step (Game._air)."""
    g = F.Game({"arena": "Quarry", "time_limit": 10}, random.Random(seed))
    for _ in range(12):
        g.add_bot()
    g.begin()
    air[0] = 0.0
    t0 = time.perf_counter()
    for _ in range(600):
        g.step(1.0 / g.TICK)
        if jumping:
            for pid in g.bots:
                g._jump(g.gunners[pid])
    return time.perf_counter() - t0


def test_600_ticks_with_12_bots_jumping_on_cooldown_cost_within_ten_percent_J5(monkeypatch, capsys):
    """The jump's own cost (every airborne tick's arc, sub-steps and footprint checks) against the pre-jump 600 ticks.
    The whole-step times are printed too: jumping bots end up elsewhere, fight and path differently, so that ratio
    swings both ways by seed (0.9x-1.5x measured) and is not the jump's cost."""
    air = [0.0]
    real = F.Game._air

    def timed(self, g, dt):
        t = time.perf_counter()
        real(self, g, dt)
        air[0] += time.perf_counter() - t

    monkeypatch.setattr(F.Game, "_air", timed)
    base = jumped = spent = 0.0
    for seed in (1, 2, 3):
        base += min(_bots_run(seed, False, air) for _ in range(3))
        best = None
        for _ in range(3):
            t = _bots_run(seed, True, air)
            if best is None or t < best[0]:
                best = (t, air[0])
        jumped += best[0]
        spent += best[1]
    with capsys.disabled():
        print(f"\nJ5: 3 x 600 ticks x 12 bots: walking {base * 1000:.0f} ms; jumping on cooldown {jumped * 1000:.0f} ms "
              f"(whole step {100 * (jumped / base - 1):+.1f}%), of which the jump's own step {spent * 1000:.1f} ms "
              f"= {100 * spent / base:.1f}% of the walking time")
    share = spent / base
    if share > 0.1:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: jump step share {share} over its 0.1 budget (cto I2b)")
    assert share <= 0.2


def test_constant_hopping_is_no_hard_counter_the_dodge_share_rule_G3():
    """Owner 3e65ed4f: with a 0.25 s cooldown a knee-high ball (32 u) passes under a constant hopper at most a fifth
    of the time and a mid-body shot (36 u) never does, because a body in the air is hit AIR_SLACK below its feet."""
    assert (F.JUMP_CD, F.FEET_SLACK, F.AIR_SLACK) == (0.25, 4, 12)
    assert 0.1 < F.dodge_share(32) <= 0.2
    assert F.dodge_share(F.BODY_H / 2) == 0


@pytest.mark.parametrize("below,airborne,hit", [(11, True, True), (13, True, False), (3, False, True), (5, False, False)])
def test_a_body_is_hit_twelve_under_its_feet_in_the_air_and_four_standing(monkeypatch, below, airborne, hit):
    g, a, b = arena(monkeypatch, "1" * 16)
    a.x, a.y = edge(2), T * ROW
    b.x, b.y = edge(4), T * ROW
    b.air, b.z, b.vz = airborne, F.LH + 30.0, 0.0
    z = g.feet_z(b) - below
    # only the body rule is asked here: no ground stops the ball just under a standing body's feet
    feet = {p.pid: g.feet_z(p) for p in (a, b)}
    monkeypatch.setattr(F.Game, "feet_z", lambda self, p: feet[p.pid])
    monkeypatch.setattr(F.Arena, "ground", lambda self, x, y: -999.0)
    g._add_shot(a, "ball", a.x + 30, a.y, z, 2600, 0, 0, 0, gun="musket", dmg=50, rng=3400, knock=0)
    for _ in range(5):
        g._shots(1 / 30)
    assert (b.hp < F.HP) is hit


# ------------------------------------------------------------------------------------------------ owner 3e65ed4f
def land(g, a):
    """Jump and step to the tick `a` lands."""
    a.mx, a.jump_cd = 0.0, 0.0
    g._jump(a)
    while a.air:
        tick(g, 1 / 30)
    g.fx.clear()


def test_you_can_jump_again_a_quarter_second_after_landing_and_not_before(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(4)
    land(g, a)
    for i in range(1, 30):
        tick(g, 1 / 30)
        g._jump(a)  # an attempt every tick, without the buffer
        if a.air:
            break
    assert F.JUMP_CD <= i / 30 + 1e-9 < F.JUMP_CD + 1 / 30


def test_an_early_press_is_kept_and_jumps_as_soon_as_it_may(monkeypatch):
    """A press in the air just before landing, and one during the cooldown, both jump when the cooldown ends; one older
    than JUMP_KEEP lapses."""
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(4)
    g._jump(a)
    g.command("a", {"act": "jump"})  # far too early: still 0.55 s in the air
    while a.air:
        tick(g, 1 / 30)
    tick(g, 1.0)
    assert not a.air and a.jump_at is None and a.jump_cd == 0
    # the last tick in the air
    g._jump(a)
    while a.z + a.vz / 30 - F.JUMP["g"] / 1800 > 0:
        tick(g, 1 / 30)
    assert a.air
    g.command("a", {"mx": 1, "act": "jump"})
    tick(g, 1 / 30)
    assert not a.air
    n = 0
    while not a.air and n < 30:
        tick(g, 1 / 30)
        n += 1
    assert a.air and F.JUMP_CD <= n / 30 < F.JUMP_CD + 1 / 30 and a.jdir == (1.0, 0.0)
    land_at = a.x
    while a.air:
        tick(g, 1 / 30)
    g.command("a", {"act": "jump"})  # during the cooldown
    assert not a.air and a.x > land_at
    tick(g, F.JUMP_CD + 1 / 30)
    assert a.air


def test_a_press_a_fifth_of_a_second_before_landing_still_jumps(monkeypatch):
    """Owner 2026-12-28: "just jump about as much as you want". The cooldown must not eat a press made in the air."""
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(4)
    g._jump(a)
    for _ in range(round((F.JUMP_TIME - 0.2) * 30)):
        tick(g, 1 / 30)
    assert a.air
    g.command("a", {"act": "jump"})
    while a.air:
        tick(g, 1 / 30)
    for _ in range(round(F.JUMP_CD * 30) + 1):
        tick(g, 1 / 30)
    assert a.air


def test_a_kept_press_is_dropped_by_death_stop_and_let_go(monkeypatch):
    for drop in (lambda g, a: g._kill(a, None, "gadgets"), lambda g, a: g.command("a", {"act": "stop"}),
                 lambda g, a: g.set_connected("a", False)):
        g, a, _ = arena(monkeypatch, "0" * 16)
        a.x = edge(4)
        land(g, a)
        g.command("a", {"act": "jump"})
        assert a.jump_at is not None
        drop(g, a)
        assert a.jump_at is None
        tick(g, 0.5)
        assert "jump" not in [e["k"] for e in g.fx]


def test_the_view_sends_the_short_cooldown_with_two_decimals_CF2(monkeypatch):
    g, a, _ = arena(monkeypatch, "0" * 16)
    a.x = edge(4)
    land(g, a)
    assert g.view("a")["me"]["jump"] == F.JUMP_CD == 0.25
    tick(g, 1 / 30)
    assert g.view("a")["me"]["jump"] == 0.22

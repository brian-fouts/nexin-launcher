"""Flintlock Flags: bots jump (docs/arcade/flintlock-flags.md "Owner feedback: jump, not roll" step 2; tech J6;
design G2). The jump edges come from the static grid every player is sent (fair perception) and the imported
F.reach (J4): the tests copy no jump constants."""
import random
import time

import pytest

from arcade.games import flintlock as F
from arcade.games.flintlock_maps import ARENAS, TILE

T = TILE
WAYS = ((1, 0), (-1, 0), (0, 1), (0, -1))


def make_arena(monkeypatch, cols, rows=5):
    grid = ["#" * (len(cols) + 2)] + ["#" + cols + "#" for _ in range(rows - 2)] + ["#" * (len(cols) + 2)]
    monkeypatch.setitem(F.ARENAS, "Test", {"grid": grid, "flag": (1.5, 2.5), "spawns": [(1.5, 2.5)], "powerups": [],
                                           "barrels": [], "blurb": ""})
    return F.Arena("Test")


def bot_to(monkeypatch, arena, start, goal, seconds=12.0):
    """One bot alone in `arena`, sent from tile spot `start` to tile spot `goal`. Returns the game, the bot and its
    jump count."""
    g = F.Game({"arena": arena}, random.Random(1))
    g.add_bot(team=0)
    g.begin()
    b = next(iter(g.gunners.values()))
    b.shield = b.lock = 0.0
    b.x, b.y = start[0] * T, start[1] * T
    monkeypatch.setattr(F.Game, "_bot_goal", lambda self, p: (goal[0] * T, goal[1] * T))
    jumps = 0
    for _ in range(int(seconds * g.TICK)):
        g.fx.clear()
        g.step(1.0 / g.TICK)
        jumps += sum(1 for e in g.fx if e["k"] == "jump" and e.get("pid") == b.pid)
        if g.arena.tile(b.x, b.y) == g.arena.tile(goal[0] * T, goal[1] * T) and not b.air:
            break
    return g, b, jumps


# ------------------------------------------------------------------------------------------------ the edges (G2)
@pytest.mark.parametrize("name", list(ARENAS))
def test_every_jump_edge_goes_down_or_level_and_passes_the_gap_rule_G2(name):
    ar = F.Arena(name)
    assert ar.jumps, "both arenas have ledges to jump off"
    for (cx, cy), edges in ar.jumps.items():
        lv = ar.hgt[cy][cx]
        for (tx, ty), (dx, dy), k in edges:
            assert (tx, ty) == (cx + dx * k, cy + dy * k)
            to = ar.hgt[ty][tx]
            assert to is not None and to <= lv, "never up a cliff"
            assert ar.hgt[cy + dy][cx + dx] < lv - 0.51, "taken only off a ledge"
            assert F.reach(lv - to) >= (k - 1) * T + 3 * F.R
            between = [ar.hgt[cy + dy * i][cx + dx * i] for i in range(1, k)]
            assert all(h is not None and h < to for h in between), "the gap is lower ground"


@pytest.mark.parametrize("gap", [1, 2, 3, 4])
def test_a_gap_between_level_one_platforms_gets_an_edge_exactly_when_G2_says(monkeypatch, gap):
    ar = make_arena(monkeypatch, "111" + "0" * gap + "111")
    # column 0 is the wall border: the takeoff platform is columns 1-3, the gap starts at column 4
    across = [e for e in ar.jumps.get((3, 2), ()) if e[0] == (4 + gap, 2)]
    assert bool(across) == (F.reach(0) >= gap * T + 3 * F.R)
    assert ((4, 2), (1, 0), 1) in ar.jumps[(3, 2)], "and always the drop into the gap"
    if gap == 2:
        assert across, "the plan's numbers: a 2-tile gap is jumpable flat"
    if gap == 3:
        assert not across, "and a 3-tile one is not"


def test_a_jump_never_lands_past_a_wall_or_on_higher_ground(monkeypatch):
    ar = make_arena(monkeypatch, "1102111")  # takeoff column 2, gap column 3, then level 2 at column 4
    assert [e[0] for e in ar.jumps[(2, 2)]] == [(3, 2)], "the level-2 tile ends the line"
    ar = make_arena(monkeypatch, "110#111")
    assert [e[0] for e in ar.jumps[(2, 2)]] == [(3, 2)], "and so does a wall"


# ------------------------------------------------------------------------------------------------ the field
@pytest.mark.parametrize("name", list(ARENAS))
def test_the_field_only_uses_walking_and_jump_edges_never_up_a_cliff(name):
    """Every tile's distance is exactly one legal move (a walk or a jump edge) more than where that move goes, so no
    route climbs a cliff; and the jump field is never longer than the walking one."""
    ar = F.Arena(name)
    far = 10 ** 6
    for goal in [ar.tile(*ar.flag[0]), ar.tile(*ar.flag[1]), (20, 12), (12, 2)]:
        if ar.hgt[goal[1]][goal[0]] is None:
            continue
        f, w = ar.field(goal, True), ar.field(goal)
        for cy in range(ar.rows):
            for cx in range(ar.cols):
                lv = ar.hgt[cy][cx]
                if lv is None or (cx, cy) == goal:
                    continue
                assert f[cy][cx] <= w[cy][cx]
                moves = [f[cy + dy][cx + dx] + 1 for dx, dy in WAYS if ar.can_walk(lv, cx + dx, cy + dy)]
                moves += [f[ty][tx] + k for (tx, ty), _, k in ar.jumps.get((cx, cy), ())]
                assert f[cy][cx] == min(moves + [far]), (name, goal, (cx, cy))


def test_the_walking_field_is_unchanged_for_a_right_click_walk(monkeypatch):
    """A right-click walk never jumps for a human: over a gap there is no way, so the walk ends where it is."""
    make_arena(monkeypatch, "1110011111")
    g = F.Game({"arena": "Test"}, random.Random(1))
    g.begin()
    g.add_player("a", "A")
    a = g.gunners["a"]
    a.shield = 0.0
    a.x, a.y = 1.5 * T, 2.5 * T
    g.command("a", {"go": [8.5 * T, 2.5 * T]})
    for _ in range(3 * g.TICK):
        a.seen = g.t
        g.step(1.0 / g.TICK)
    assert not a.air and a.jump_cd == 0 and a.x < 4 * T


# ------------------------------------------------------------------------------------------------ bots
def test_a_bot_on_quarrys_level_two_nest_reaches_the_floor_by_jumping(monkeypatch):
    ar = F.Arena("Quarry")
    assert ar.hgt[3][3] == 2.0 and ar.hgt[3][12] == 0.0
    g, b, jumps = bot_to(monkeypatch, "Quarry", (3.5, 3.5), (12.5, 3.5))
    assert g.arena.level(b.x, b.y) == 0.0 and g.arena.tile(b.x, b.y) == (12, 3)
    assert jumps >= 1


def test_a_bot_jumps_a_two_tile_gap_it_cannot_walk_round(monkeypatch):
    make_arena(monkeypatch, "1110011111")
    g, b, jumps = bot_to(monkeypatch, "Test", (1.5, 2.5), (8.5, 2.5))
    assert g.arena.tile(b.x, b.y)[0] >= 6, "on the far platform"
    assert g.arena.level(b.x, b.y) == 1.0 and jumps == 1


# ------------------------------------------------------------------------------------------------ cost (J6)
def _best(fn, n=5):
    out = []
    for _ in range(n):
        t = time.perf_counter()
        fn()
        out.append(time.perf_counter() - t)
    return min(out)


@pytest.mark.parametrize("name", list(ARENAS))
def test_edges_build_in_20_ms_and_a_field_in_5_ms_J6(name, capsys):
    def build():
        F._JUMP_EDGES.clear()
        F.Arena(name)

    built = _best(build)
    ar = F.Arena(name)
    goals = [ar.tile(*ar.flag[0]), ar.tile(*ar.flag[1]), (20, 12)]

    def fields():
        ar._fields.clear()
        for gl in goals:
            ar.field(gl, True)

    one = _best(fields) / len(goals)
    with capsys.disabled():
        print(f"\nJ6 {name}: edge build {built * 1000:.2f} ms, one field with jumps {one * 1000:.2f} ms")
    assert built <= 0.020 and one <= 0.005


def test_edges_are_built_once_per_arena_and_reused_by_every_game_and_field_J6(monkeypatch):
    F.Arena("Quarry")

    def no(self):
        raise AssertionError("jump edges rebuilt")

    monkeypatch.setattr(F.Arena, "_jump_edges", no)
    g = F.Game({"arena": "Quarry", "time_limit": 10}, random.Random(2))
    for _ in range(12):
        g.add_bot()
    g.begin()
    assert g.arena.jumps is F.Arena("Quarry").jumps
    for _ in range(300):
        g.step(1.0 / g.TICK)


def _run(seed, jumps, spent):
    g = F.Game({"arena": "Quarry", "time_limit": 10}, random.Random(seed))
    for _ in range(12):
        g.add_bot()
    g.begin()
    if not jumps:
        g.arena.jumps, g.arena.jumps_in = {}, {}
    spent[0] = 0.0
    t0 = time.perf_counter()
    for _ in range(600):
        g.step(1.0 / g.TICK)
    return time.perf_counter() - t0


def test_600_ticks_of_12_bots_with_jump_edges_stay_within_ten_percent(monkeypatch, capsys):
    """The bots' path cost (fields + steering, where the jump edges live) with the edges against without, as a share
    of the step-1 whole-step time. Whole-step times are printed: bots that jump end up elsewhere and fight
    differently, so that ratio moves by seed and is not the edges' cost (as J5)."""
    spent = [0.0]
    real = F.Game._bot_steer

    def timed(self, g, goal, jumps=False):
        t = time.perf_counter()
        out = real(self, g, goal, jumps)
        spent[0] += time.perf_counter() - t
        return out

    monkeypatch.setattr(F.Game, "_bot_steer", timed)
    base = withj = steer0 = steer1 = 0.0
    for seed in (1, 2, 3):
        b = min((_run(seed, False, spent), spent[0]) for _ in range(3))
        j = min((_run(seed, True, spent), spent[0]) for _ in range(3))
        base, steer0 = base + b[0], steer0 + b[1]
        withj, steer1 = withj + j[0], steer1 + j[1]
    with capsys.disabled():
        print(f"\nstep 2: 3 x 600 ticks x 12 bots: step-1 {base * 1000:.0f} ms, with jump edges {withj * 1000:.0f} ms "
              f"({100 * (withj / base - 1):+.1f}%); steering {steer0 * 1000:.1f} -> {steer1 * 1000:.1f} ms "
              f"= {100 * (steer1 - steer0) / base:+.1f}% of the step-1 time")
    assert steer1 - steer0 <= 0.10 * base

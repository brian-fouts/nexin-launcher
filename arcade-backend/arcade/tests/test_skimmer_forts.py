"""Skimmer flag forts (open-work 2026-12-14 step 8; game-designer brief "Step 8 brief: Flag forts", rule 41, gates
F1-F6; art brief "Flag forts"). Counts and formulas only (BFS, DDA): no simulation. The one tick-bounded run checks
the grenade-through-slit branch in `_burst` and the laser's rule-40 crossing."""
import pytest

from arcade.games import skimmer as sk
from arcade.games import skimmer_maps as MAPS
from arcade.games import skimmer_metrics as SM
from arcade.games.skimmer_maps import TILE
from arcade.tests.test_skimmer import BOX, DT, at, boxed, hold, throw

V2 = list(sk.ARENA_NAMES)
BASE = {"Orbital Yards": MAPS.mirrored(MAPS.ORBITAL_LEFT), "Relay Station": MAPS.mirrored(MAPS.RELAY_LEFT)}
# the pre-fort numbers (brief F1/F2): normal / carrier field costs, C(5), carrier detour ratio
# C(5) at the defender DPS of the three-hit bouncing laser (owner 8872185d; 0.097 / 0.106 before it), same routes
PRE = {"Orbital Yards": (47.49, 47.49, 0.063, 1.00), "Relay Station": (41.47, 47.49, 0.069, 1.145)}


@pytest.fixture(scope="module")
def forts():
    return {n: SM.fort_metrics(sk.Arena(n)) for n in V2}


@pytest.fixture(scope="module")
def metrics():
    return {n: SM.metrics(n) for n in V2}


# ------------------------------------------------------------------------------------------------ rule 41 mechanic
# a wall column at x = 10 with an east-only slit at row 5 (the front is east, the nest west)
SLIT_BOX = [row[:10] + ("E" if i == 5 else "#") + row[11:] if 1 <= i <= 10 else row for i, row in enumerate(BOX)]


def _burst_at(grid, bx, by, victim):
    g, a, b = boxed(grid)
    at(a, 16.5 * TILE, by)  # the thrower out front, east
    at(b, *victim)
    b.hp = 100
    throw(g, a, bx, by)
    for _ in range(200):
        g._fly_flasks(DT)
        if not g.flasks:
            break
    return b.hp


def test_grenade_shrapnel_passes_a_slit_but_not_a_wall():
    """Done means 1: a burst 1 tile in front of the slit hits an enemy 1 tile behind it (64 px: 30 - 24 x 52 / 128);
    the same burst in front of a plain wall tile of the same run does nothing."""
    y = 5.5 * TILE
    hp = _burst_at(SLIT_BOX, 11.5 * TILE, y, (9.5 * TILE, y))
    assert hp == pytest.approx(100 - sk.Game.piece_damage(64 - sk.R), abs=0.01)
    assert 100 - hp >= 20  # brief F4: a grenade just behind the slit hits the nest for >= 20
    y = 3.5 * TILE
    assert _burst_at(SLIT_BOX, 11.5 * TILE, y, (9.5 * TILE, y)) == 100


def test_blast_flag_opens_only_one_way_walls():
    ar = boxed(SLIT_BOX)[0].arena
    y = 5.5 * TILE
    assert ar.ray(13 * TILE, y, 8 * TILE, y) is not None and ar.ray(8 * TILE, y, 13 * TILE, y) is not None
    assert ar.ray(13 * TILE, y, 8 * TILE, y, blast=True) is None and ar.ray(8 * TILE, y, 13 * TILE, y, blast=True) is None
    assert ar.ray(13 * TILE, 3.5 * TILE, 8 * TILE, 3.5 * TILE, blast=True) is not None  # a wall bar still blocks
    assert not ar.los(13 * TILE, y, 8 * TILE, y)  # sight, routes and fields keep rule 40


def _laser(shooter_x, target_x):
    g, a, b = boxed(SLIT_BOX)
    y = 5.5 * TILE
    at(a, shooter_x, y)
    at(b, target_x, y)
    b.hp = 100
    for _ in range(30):  # 4.5 tiles at 400 px/s: 0.36 s
        hold(g, a, fire=1, ax=target_x, ay=y)
        at(a, shooter_x, y)
        at(b, target_x, y)
        g.step(DT)
    return b.hp


def test_laser_crosses_a_slit_only_from_the_nest():
    """Done means 1: fired at the slit from the front, no laser enters; fired from the nest, it crosses and hits."""
    assert _laser(13.5 * TILE, 8.5 * TILE) == 100
    assert _laser(8.5 * TILE, 13.5 * TILE) < 100


# ------------------------------------------------------------------------------------------------ the layout
@pytest.mark.parametrize("name", V2)
def test_fort_grid(name):
    """Done means 4: 3-8 new slits a fort, >= 2 facings, each on a former `#` of a straight run (art F-A1: never a
    corner, T, end or double wall), pointing away from the stand; mirrored E <-> W; no floor tile changed."""
    ar, base = sk.Arena(name), BASE[name]
    fort = MAPS.FORTS[name]
    assert 3 <= len(fort) <= 8 and len(set(fort.values())) >= 2
    sx, sy = ar.tile(*ar.stand[0])
    changed = [(x, y) for y in range(ar.rows) for x in range(ar.cols) if ar.grid[y][x] != base[y][x]]
    mirror = {(ar.cols - 1 - x, y) for x, y in fort}
    assert set(changed) == set(fort) | mirror
    for (x, y), ch in fort.items():
        assert base[y][x] == "#" and ar.grid[y][x] == ch
        assert ar.grid[y][ar.cols - 1 - x] == ch.translate(MAPS.MIRROR)
        w = MAPS.GATES[ch]
        assert (x - sx) * w[0] + (y - sy) * w[1] > 0  # away from the stand
        rail = lambda cx, cy: ar.grid[cy][cx] in "#%" + "".join(MAPS.GATES)  # noqa: E731
        along = [(0, -1), (0, 1)] if w[0] else [(-1, 0), (1, 0)]
        across = [(-1, 0), (1, 0)] if w[0] else [(0, -1), (0, 1)]
        assert all(rail(x + dx, y + dy) for dx, dy in along), (x, y)  # a straight run
        assert not any(rail(x + dx, y + dy) for dx, dy in across), (x, y)  # no corner, T, cross, double wall
    # no floor tile changes: the open tiles and the ship mask are the pre-fort ones
    assert [ar.passable(x, y) for y in range(ar.rows) for x in range(ar.cols)] == \
        [ch not in "#%~o[]" + "".join(MAPS.GATES) for row in base for ch in row]
    assert set(MAPS.FORTS) == set(V2)  # the dev arenas get no forts


def test_fort_slits_are_the_same_on_both_arenas():
    assert MAPS.FORTS["Orbital Yards"] == MAPS.FORTS["Relay Station"]


# ------------------------------------------------------------------------------------------------ gates F1-F5
@pytest.mark.parametrize("name", V2)
def test_fort_table_and_gates(name, forts, metrics):
    """Done means 2-3: the fort table, then F1-F5 asserted."""
    print("\n" + SM.fort_table(name))
    fm, m = forts[name], metrics[name]
    normal, carrier, c5, ratio = PRE[name]
    # F1: field costs unchanged within 0.5 tile, C(5) no lower; F2: the carrier detour no higher
    assert abs(m["normal"] - normal) <= 0.5 and abs(m["carrier"] - carrier) <= 0.5
    assert m["C"] >= c5 - 0.0005 and m["ratio"] <= ratio + 0.0005
    fort = [s for s in fm["slits"] if s["fort"]]
    assert len(fort) == len(MAPS.FORTS[name])
    free = 0
    for s in fort:
        n = len(s["nest"])
        assert n > 0
        assert s["reached"] == n, s["tile"]  # F3: every nest tile grenade-able from an attacker tile
        assert s["depth"] <= SM.NEST_DEPTH, s["tile"]  # F4: one grenade deep
        assert s["free"] / n >= 0.75, s["tile"]  # F3: from cover no slit watches
        free += s["free"]
    assert all(s["reached"] == len(s["nest"]) for s in fm["slits"])  # the back doors stay grenade-able too
    # F5: 50-85% of the runner's last route tiles covered (the back doors alone cover less)
    share = fm["route_covered"] / fm["route"]
    assert 0.5 <= share <= 0.85 and fm["route_covered"] > fm["route_covered_doors"]


def test_fort_metrics_cached():
    ar = sk.Arena(V2[0])
    assert SM.fort_metrics(ar) is SM.fort_metrics(ar)


def test_grenade_reach_numbers():
    """The brief's closed form: a 2-tile nest is left in 64 / 96 = 0.67 s, a 7-tile throw takes 7 x 32 / 120 = 1.87 s;
    shrapnel at the nest's deepest tile (2 tiles past the back face point, 64 px less the 12 px hull) still >= 20."""
    assert 7 * TILE / sk.GRENADE["speed"] == pytest.approx(1.867, abs=0.001)
    assert sk.Game.piece_damage(SM.NEST_DEPTH * TILE - sk.R) >= 20

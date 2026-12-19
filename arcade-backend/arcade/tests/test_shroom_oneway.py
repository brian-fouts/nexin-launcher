"""Shroom World's one-way checkpoint bands (plan docs/feedback-2026-12-13.md step 10; tech SW15-SW17).
Feedback b68f28d6, owner answer A: once you have crossed band k you can't move back past its near edge (a wall, never a
death); crossing band k revives the dead teammates whose bodies are behind it, on band k (same team only)."""
import math
import random
import time

from arcade.games import sugar
from arcade.games.escape import R, T

DT = 1 / 30


def _game(n=2):
    g = sugar.Game({}, random.Random(1))
    for i in range(n):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    g.enemies = []  # nothing else kills during these tests
    for p in g.players.values():
        p.ready = 0.0
    return g


def _straight_band(g):
    """A band whose route runs straight for 3 tiles before and after it (so walking along its normal stays on the
    road), and its index (1-based)."""
    route = [tuple(t) for t in g.L["route"]]
    ri = {t: i for i, t in enumerate(route)}
    for k, b in enumerate(g.bands, 1):
        on = sorted(ri[tuple(t)] for t in g.L["bands"][k - 1] if tuple(t) in ri)
        lo, hi = on[0] - 3, on[-1] + 3
        if lo < 0 or hi >= len(route):
            continue
        d = (int(b.fx), int(b.fy))
        if all((route[i + 1][0] - route[i][0], route[i + 1][1] - route[i][1]) == d for i in range(lo, hi)):
            return k, b
    raise AssertionError("no straight band")


def _put(p, b, s, l=None):
    p.x, p.y = b.at(s, (b.lo + b.hi) / 2 if l is None else l)
    p.tx = p.ty = None
    p.route.clear()
    p.kx = p.ky = 0.0


def _keys(p, b, sign):
    p.kx, p.ky = b.fx * sign, b.fy * sign


def _run(g, secs):
    for _ in range(int(secs / DT)):
        g.step(DT)
        g.fx.clear()


def test_every_band_has_an_axis_forward_normal_from_the_route_and_three_tiles_of_depth():
    for i in range(len(sugar.PRESET.levels)):
        g = sugar.Game({"start_level": i + 1}, random.Random(1))
        assert len(g.bands) == g.bands_n >= 3
        route = g.L["route"]
        for b, tiles in zip(g.bands, g.L["bands"]):
            assert abs(b.fx) + abs(b.fy) == 1.0
            assert b.far - b.near == 3 * T
            # forward = along the route: the start is behind the band's line, the next route tiles ahead of it
            ri = {tuple(t): j for j, t in enumerate(route)}
            last = max(ri[tuple(t)] for t in tiles if tuple(t) in ri)
            nx = route[min(last + 1, len(route) - 1)]
            assert b.s((nx[0] + .5) * T, (nx[1] + .5) * T) > b.far - T / 2
        assert g.static()["bd"] == [b.view() for b in g.bands]  # the forward normal goes to the client (art, HUD)


def test_cross_then_walk_back_stays_on_the_far_side_and_never_dies():
    g = _game()
    k, b = _straight_band(g)
    g.band_at = k - 1
    p = g.players["p0"]
    p.crossed = k - 1
    _put(p, b, b.near - T)  # behind the band
    _keys(p, b, +1)
    _run(g, 3)
    assert p.crossed == k and b.s(p.x, p.y) > b.far
    _keys(p, b, -1)  # WASD back for 5 s
    _run(g, 5)
    assert p.alive and p.deaths == 0
    assert b.s(p.x, p.y) >= b.near + R - 1e-6  # held at the near edge: your body never goes back past it
    assert abs(b.s(p.x, p.y) - (b.near + R)) < 1e-6  # pressed against the wall, not bounced
    assert p.crossed == k


def test_a_fast_move_can_not_skip_either_edge():
    g = _game()
    k, b = _straight_band(g)
    p = g.players["p0"]
    p.crossed = k - 1
    _put(p, b, b.near - 4)
    _keys(p, b, +1)
    g._move(p, 1.5)  # one huge tick: 112 units, from in front of the near edge to past the far edge
    assert b.s(p.x, p.y) > b.far and p.crossed == k
    _keys(p, b, -1)
    g._move(p, 3.0)  # 225 units straight back in one tick
    assert b.s(p.x, p.y) == b.near + R


def test_a_click_behind_a_crossed_band_is_clamped_to_its_far_side_and_you_stop_there():
    g = _game()
    k, b = _straight_band(g)
    p = g.players["p0"]
    p.crossed = g.band_at = k
    _put(p, b, b.far + T)
    tx, ty = b.at(b.near - 5 * T, (b.lo + b.hi) / 2)
    g.command(p.pid, {"tx": tx, "ty": ty})
    _run(g, 4)
    assert p.alive and p.tx is None  # arrived: no endless push into the wall
    assert abs(b.s(p.x, p.y) - b.far) < 4
    # a queued waypoint behind it is clamped too
    _put(p, b, b.far + T)
    g.command(p.pid, {"tx": p.x, "ty": p.y})
    g.command(p.pid, {"tx": tx, "ty": ty, "queue": True})
    _run(g, 4)
    assert p.alive and p.tx is None and not p.route and abs(b.s(p.x, p.y) - b.far) < 4


def test_a_player_who_has_not_crossed_walks_through_both_ways():
    g = _game()
    k, b = _straight_band(g)
    p = g.players["p0"]
    p.crossed = k - 1
    _put(p, b, b.far - T / 2)  # on the band, not yet past its far edge
    _keys(p, b, -1)
    _run(g, 2)
    assert p.alive and b.s(p.x, p.y) < b.near  # back off the band: nothing stops you
    _keys(p, b, +1)
    _run(g, 4)
    assert p.crossed == k and b.s(p.x, p.y) > b.far


def test_respawn_sets_crossed_to_the_band_reached_on_the_band_facing_forward():
    g = _game()
    p = g.players["p0"]
    for k, b in enumerate(g.bands, 1):
        g.band_at = k
        g._respawn(p)
        assert p.crossed == k
        assert b.near < b.s(p.x, p.y) < b.far and b.lo < b.l(p.x, p.y) < b.hi
        assert math.isclose(math.cos(p.a), b.fx, abs_tol=1e-9) and math.isclose(math.sin(p.a), b.fy, abs_tol=1e-9)
    g.band_at = 0
    g._respawn(p)
    assert p.crossed == 0


def test_a_team_wipe_respawns_everyone_on_the_last_band():
    g = _game(3)
    g.band_at = 2
    b = g.bands[1]
    for p in g.players.values():
        g._die(p, "test")
    g.step(DT)
    for p in g.players.values():
        assert p.alive and p.crossed == 2 and b.near < b.s(p.x, p.y) < b.far


def test_crossing_a_band_revives_only_dead_teammates_behind_it_on_the_band():
    g = _game(4)
    k, b = _straight_band(g)
    a, mate, rival, ahead = (g.players[f"p{i}"] for i in range(4))
    rival.team = 1  # another team (Shroom World is co-op; the rule is per team)
    for p in (a, mate, rival):
        p.crossed = k - 1
    ahead.crossed = k  # died past band k: their body is not behind it
    for p in (mate, rival, ahead):
        g._die(p, "test")
    g.fx.clear()
    _put(a, b, b.near - T)
    _keys(a, b, +1)
    _run(g, 3)
    assert a.crossed == k
    assert mate.alive and mate.crossed == k and b.near < b.s(mate.x, mate.y) < b.far
    assert math.isclose(math.cos(mate.a), b.fx, abs_tol=1e-9)
    assert not rival.alive and rival.body is not None  # other teams' dead stay down
    assert not ahead.alive  # a body past the band waits for a touch (or the next band)
    assert a.saves == 1


def test_the_revive_and_checkpoint_events_name_the_band():
    g = _game(2)
    k, b = _straight_band(g)
    a, mate = g.players["p0"], g.players["p1"]
    a.crossed = mate.crossed = g.band_at = k - 1
    g._die(mate, "test")
    seen = []
    g.emit = lambda kind, **kw: seen.append((kind, kw))
    _put(a, b, b.far - 2)
    _keys(a, b, +1)
    g.step(DT)
    kinds = {kind: kw for kind, kw in seen}
    assert kinds["checkpoint"]["band"] == k and kinds["checkpoint"]["of"] == g.bands_n
    assert kinds["revive"] == {**kinds["revive"], "who": "P1", "by": "P0", "band": k}


def test_touching_a_band_no_longer_moves_the_checkpoint_only_crossing_does():
    g = _game()
    k, b = _straight_band(g)
    p = g.players["p0"]
    p.crossed = g.band_at = k - 1
    _put(p, b, b.near + T)  # standing on the band
    g.step(DT)
    assert g.band_at == k - 1 and p.crossed == k - 1


def test_monsters_are_not_clamped_by_bands():
    g = _game()
    k, b = _straight_band(g)
    for p in g.players.values():
        p.crossed = g.band_at = k  # everyone past the band: the wall is up for players
    # a patrol walking straight back across the band
    a, z = b.at(b.far + T, (b.lo + b.hi) / 2), b.at(b.near - 4 * T, (b.lo + b.hi) / 2)
    g.enemies = [{"type": "patrol", "path": [[a[0] / T - .5, a[1] / T - .5], [z[0] / T - .5, z[1] / T - .5]], "ph": 0.0}]
    ss = []
    for _ in range(int(3 / DT)):
        g._enemy_pos(g.enemies[0])
        ss.append(b.s(g.enemies[0]["x"], g.enemies[0]["y"]))
        g.t += DT
    assert min(ss) < b.near  # it walked back past the near edge


def test_polar_checkpoints_revive_only_the_same_team():
    from arcade.games import polar
    g = polar.Game({}, random.Random(1))
    for i in range(3):
        g.add_player(f"p{i}", f"P{i}")
    g.begin()
    a, b_, c = (g.players[f"p{i}"] for i in range(3))
    b_.team = 1  # another team: a checkpoint brings back only your own
    for p in (b_, c):
        g._die(p, "test")
    cp = next((x, y) for y, row in enumerate(g.grid) for x, ch in enumerate(row) if ch == "C")
    a.x, a.y, a.ready = (cp[0] + .5) * T, (cp[1] + .5) * T, 0.0
    g._revives()
    assert c.alive and not b_.alive


def test_eight_players_walking_across_bands_tick_under_1_5_ms():
    """SW11 budget with the one-way clamp in play: 8 players walking back and forth across a band."""
    g = _game(8)
    k, b = _straight_band(g)
    ps = list(g.players.values())
    for i, p in enumerate(ps):
        p.crossed = k if i % 2 else k - 1
        _put(p, b, b.near + T + i * 3)
    g.band_at = k
    spent, n = 0.0, 300
    for t in range(n):
        for i, p in enumerate(ps):
            p.alive, p.body, p.ready = True, None, 0.0
            _keys(p, b, 1 if (t // 30 + i) % 2 else -1)
        t0 = time.perf_counter()
        g.step(DT)
        spent += time.perf_counter() - t0
    per_s = spent / n
    if per_s > 0.0015:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: shroom one-way tick s {per_s} over its 0.0015 budget (cto I2b)")
    assert per_s < 0.003

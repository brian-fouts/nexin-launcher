"""The cost of one Nexin Nebula tick and view (docs/tech/nexin-nebula.md T2, T3, T5): a scripted fight around an attacked
station, twelve ships with every gun in use and never dead, under 20 s of game time."""
import json

import pytest

from arcade.games import nebula_data as D
from arcade.tests.nebula_kit import C, DT, fit, game, own_station, put, team
from arcade.tests.timing import cpu_ms, perf_scale, tickwise_min

LIMITS = {"median": 1.2, "p95": 2.5, "p99": 4.0, "max": 10.0}  # ms, dev Mac


def fight():
    g = game(3, idle_bots=False, seed=4)
    for s in g.ships:
        fit(g, s, D.CLASS_IDS[s.i % 6], True, 3)
        put(g, s, C + 260 * (s.i % 4 - 1.5), C - 330 + 90 * s.i % 660)
    own_station(g, 2)
    return g


def test_nebula_tick_budget(capsys):
    most, sizes = 0, []

    def one():
        nonlocal most
        g, costs = fight(), []
        for _ in range(300):
            for s in g.ships:
                s.hull = s.hull_max  # nobody drops out: the worst case all along
            g.station.arms = [max(a, 0.3) for a in g.station.arms]
            costs.append(cpu_ms(lambda: g.step(DT)))
            most = max(most, len(g.shots))
            g.fx.clear()
        return costs
    costs = sorted(tickwise_min(one, 2))
    got = {"median": costs[150], "p95": costs[285], "p99": costs[297], "max": costs[-1]}
    g = fight()
    g.add_player("p", "x")
    views = []
    for _ in range(60):
        g.step(DT)
        views.append(cpu_ms(lambda: sizes.append(len(json.dumps(g.view("p"), separators=(",", ":"))))))
    view = sorted(views)[30]
    with capsys.disabled():
        print("\nnebula tick ms:", {k: round(v, 3) for k, v in got.items()}, "| view + json ms:", round(view, 3),
              "| view bytes:", sorted(sizes)[30], "| most shots:", most)
    assert most > 12  # it was a fight
    for k, limit in LIMITS.items():
        assert got[k] <= limit * perf_scale(), k
    assert view <= 0.3 * perf_scale()


def test_bots_decide_five_times_a_second_two_at_a_time(monkeypatch):
    from arcade.games import nebula_bots
    g = game(idle_bots=False)
    seen = []
    monkeypatch.setattr(nebula_bots, "think", lambda g, s: seen.append((g.tick, s.i)))
    for _ in range(60):
        g.step(DT)
    per_tick = [sum(t == k for t, _ in seen) for k in range(1, 61)]
    assert max(per_tick) == 2 and len(seen) == 12 * 10


@pytest.mark.parametrize("seed", [1, 2, 3, 4, 5, 6])
def test_bots_launch_fight_and_leave_the_dock(seed):
    """The least a match against bots needs, whatever the seed: all fly out, their shots land, and somebody scores within
    two minutes (it stops at the first kill)."""
    g = game(idle_bots=False, seed=seed)
    hits = 0
    while not sum(g.score) and g.t < 120:
        g.step(DT)
        hits += sum(e["k"] == "hit" for e in g.fx)
        g.fx.clear()
    assert sum(g.score) >= 1 and hits > 5 and all(s.life > 0 for s in g.ships)

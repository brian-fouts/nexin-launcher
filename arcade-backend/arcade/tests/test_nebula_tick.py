"""The cost of one Nexin Nebula tick and view (docs/tech/nexin-nebula.md T2, T3, T5): a scripted fight around an attacked
station, twelve ships with every gun in use and never dead, under 20 s of game time."""
import json
import math

import pytest

from arcade.games import nebula
from arcade.games import nebula_bots as B
from arcade.games import nebula_data as D
from arcade.games import nebula_math as M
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


@pytest.mark.parametrize("cls", ["dreadnought", "gunship", "interceptor"])
def test_twelve_of_a_kind_all_firing_over_the_station(cls, capsys):
    """The worst fight of Release 3: twelve full ships of one class around the station, all in reach of each other, every bot
    thinking, every gun going off as fast as it can, nobody ever dead."""
    def start():
        g = game(2, idle_bots=False, seed=4)
        for s in g.ships:
            fit(g, s, cls, True, 3)
        own_station(g, 1)
        return g

    def tick(g, k):
        for s in g.ships:
            a = math.tau * s.i / 12 + 0.01 * k
            s.hull, s.state = s.hull_max, "flying"
            put(g, s, C + 190 * math.cos(a), C + 190 * math.sin(a), aim=s.aim, dist=s.dist)
            s.fire = True
            s.click_at = g.t
        g.station.arms, g.station.orb = [1.0] * 4, 1.0
        g.fx.clear()
        g.step(DT)
    blasts, most = 0, 0

    def one():
        nonlocal blasts, most
        g, costs = start(), []
        for k in range(300):
            costs.append(cpu_ms(lambda: tick(g, k)))
            blasts += sum(e["k"] == "blast" for e in g.fx)
            most = max(most, len(g.shots))
        return costs
    costs = sorted(tickwise_min(one, 2))
    g, sizes = start(), []
    g.add_player("p", "x")
    for k in range(120):
        tick(g, k)
        sizes.append(len(json.dumps({**g.view("p"), "fx": g.fx}, separators=(",", ":"))))
    got = {"median": costs[150], "p95": costs[285], "p99": costs[297], "max": costs[-1]}
    with capsys.disabled():
        print(f"\n12 {cls}s firing, tick ms:", {k: round(v, 3) for k, v in got.items()}, "| view bytes:", sorted(sizes)[60], "to",
              max(sizes), "| most shots:", most, "| blasts in 10 s:", blasts // 2)
    assert most > 12 or blasts or cls == "interceptor"
    for k, limit in LIMITS.items():
        assert got[k] <= limit * perf_scale(), k
    assert max(sizes) <= 6144


def test_no_step_of_a_match_works_out_a_table(monkeypatch):
    """The duel model costs tens of milliseconds the first time: all of it was done when the server started. Every bot shops,
    whatever it flies and has met, and no cached formula gets a new entry."""
    kept = {f"{m.__name__}.{k}": f for m in (M, B, nebula) for k, f in vars(m).items() if hasattr(f, "cache_info")}
    assert "arcade.games.nebula_math.hit_chance" in kept
    for f in kept.values():
        f.cache_clear()
    for name in ("hit_chance", "time_to_kill", "duel"):
        monkeypatch.setattr(M, name, lambda *a, name=name, **k: pytest.fail(f"{name} worked out during a match"))
    looks = 0
    for teams in D.TEAM_COUNTS:
        g = game(teams, idle_bots=False)
        for k in range(600):
            if k % 40 == 0:
                for s in g.ships:
                    fit(g, s, D.CLASS_IDS[(s.i + k // 40) % 6], k % 80 == 0, 1)
                    s.gold, s.brain.shop_at = 3000.0, 0.0
                    s.brain.foes = {99: (D.CLASS_IDS[k // 40 % 6], k // 40 % 2)}
                    g._dock(s)
                    looks += 1
            g.step(DT)
            g.fx.clear()
    assert looks > 400 and {n: f.cache_info().currsize for n, f in kept.items()} == dict.fromkeys(kept, 0)

"""No dock is better than another: whatever the rules do for one team, they do for the others, turned with their dock."""
import itertools
import math
import random

import pytest

from arcade.games import nebula, nebula_bots as bots, nebula_data as D
from arcade.games.nebula_station import ARMS, Station, rebuild_order
from arcade.games.nebula_wrap import diff, norm


def rebuilt(teams, team, angles=None):
    """[(seconds after the capture, arm)] by playing one."""
    st, t, dt = Station(teams, angles), 0.0, 1 / 30
    while st.owner is None:
        t += dt
        st.step(t, dt, {team: [1]})
    took, out = t, []
    while len(out) < 4:
        out += [(round(t - took), i) for i in ARMS if st.arms[i] and i not in [a for _, a in out]]
        t += dt
        st.step(t, dt, {})
    return out


@pytest.mark.parametrize("teams", [2, 4])
def test_the_arms_come_back_clockwise_from_the_owners_dock(teams):
    turned = []
    for team in range(teams):
        back = rebuilt(teams, team)
        assert [t for t, _ in back] == [0, 5, 10, 15] and [i for _, i in back] == rebuild_order(teams, D.DOCK_ANGLES[teams][team])
        away = [(D.ARM_ANGLES[i] - D.DOCK_ANGLES[teams][team]) % 360 for _, i in back]
        assert away == sorted(away)
        turned.append(away)
    assert all(a == turned[0] for a in turned)


@pytest.mark.parametrize("angles", list(itertools.permutations(D.DOCK_ANGLES[3])))
def test_with_three_teams_the_arms_follow_the_dock_that_was_dealt(angles):
    for team, dock in enumerate(angles):
        back = rebuilt(3, team, angles)
        assert [t for t, _ in back] == [0, 5, 10, 15]
        assert tuple(D.ARM_ANGLES[i] for _, i in back) == D.ARM_ORDER_3[dock]
    assert D.ARM_ORDER_3 == {210: (225, 135, 315, 45), 330: (315, 135, 45, 225), 30: (45, 135, 225, 315)}


def test_each_match_deals_three_docks_by_chance_and_everything_follows():
    places, dealt = sorted((round(x), round(y)) for x, y in D.docks(3)), []
    assert places == [(1701, 2250), (4299, 2250), (4299, 3750)]  # the lower left stays empty
    for seed in range(300):
        g = nebula.Game({"teams": 3}, random.Random(seed))
        at = [(round(x), round(y)) for x, y in g.docks]
        assert sorted(at) == places
        dealt.append(tuple(at))
        assert [(round(x), round(y)) for x, y in g.static()["dock"]["at"]["3"]] == at  # what the page draws
        assert [(round(x), round(y)) for x, y in D.docks(3, g.station.docks)] == at
        for s in g.ships:
            x, y = g.docks[s.team]
            assert g.ring_at(s.x, s.y) == s.team and s.ring == s.team
            assert s.aim == math.atan2(diff(y, D.STATION_Y), diff(x, D.STATION_X))
    counts = [dealt.count(d) for d in set(dealt)]
    assert len(counts) == 6 and min(counts) > 25
    for teams in (2, 4):
        g = nebula.Game({"teams": teams}, random.Random(3))
        assert g.docks == D.docks(teams) and g.static() == nebula.Game({"teams": teams}, random.Random(4)).static()


def pair(seed):
    """A match, and the same match turned half round, each team in the other's place."""
    games = []
    for shift in (0, 6):
        g = nebula.Game({"teams": 2}, random.Random(seed))
        for i in range(D.SHIPS):
            g.ships[(i + shift) % D.SHIPS].rng = random.Random(seed * 100 + i)
        g.begin()
        games.append(g)
    return games


@pytest.mark.parametrize("seed", [1, 2])
def test_a_match_turned_half_round_plays_the_same(seed, monkeypatch):
    """The sharpest test for a favored side: where the two part, something in the rules or the bots knows left from right.
    (After some minutes they do part, by the last digits of the numbers.)"""
    real = bots._on_deck

    def on_deck(s, b, t):  # the one place where chance picks a direction on the map
        was = b.spot_at
        x, y = real(s, b, t)
        if s.team == 1 and b.spot_at != was:
            b.spot = norm(2 * D.STATION_X - x), norm(2 * D.STATION_Y - y)
        return b.spot
    monkeypatch.setattr(bots, "_on_deck", on_deck)
    a, b = pair(seed)
    for _ in range(60 * a.TICK):
        a.step(1 / a.TICK)
        b.step(1 / b.TICK)
        for s in a.ships:
            o = b.ships[(s.i + 6) % D.SHIPS]
            off = math.hypot(diff(s.x, 2 * D.STATION_X - o.x), diff(s.y, 2 * D.STATION_Y - o.y))
            assert s.state == o.state and off < 1, f"ship {s.i} after {a.t:.1f} s: {off:.1f} px apart, {s.state}/{o.state}"
    assert a.score == b.score[::-1] and a.station.captures == b.station.captures >= 1

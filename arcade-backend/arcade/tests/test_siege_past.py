"""A page shows the others a moment late, where they really were, and its shots meet them as it saw them (siege_field.py Shot.past)."""
import pytest

from arcade.games import siege_data as D

from .test_siege_play import game, put, told


def fired(shows, past=None, drift=0.0):
    """Ann shoots along a line where p2 stood `D.PAST_MOST` steps ago and until `drift` m a step took him off it. Did it hit?"""
    g = game(2)
    a, b = put(g, "p1", 46, 56.5), put(g, "p2", 49, 56.5)
    b.past = D.PAST_MOST if past is None else past
    for _ in range(D.PAST_MOST):
        g.step(D.DT)
    n = a.last + 1
    for i in range(20):
        b.y += drift
        msg = {"type": "input", "n": n + i, "k": [D.FIRE if i == 0 else 0], "a": [0.0]}
        if shows is not None:
            msg["v"] = g.field.steps + 1 - shows
        g.command("p1", msg)
        g.step(D.DT)
    return b.hp < 100


def test_a_shot_meets_him_where_its_page_showed_him():
    drift = 0.15  # 4.5 m/s across the line: 0.7 m off it when the shot is there
    assert not fired(None, drift=drift)  # the page before this one: as it was
    assert not fired(0, drift=drift)
    assert fired(12, drift=drift)


def test_people_are_only_looked_for_a_moment_back_so_that_they_can_sidestep():
    assert D.PAST_PEOPLE / D.TICK < 0.15
    assert not fired(12, past=D.PAST_PEOPLE, drift=0.15)
    g = game(1, soldiers=3)
    assert g.soldiers["p1"].past == D.PAST_PEOPLE and all(g.soldiers[p].past == D.PAST_MOST for p in g.bots)


@pytest.mark.parametrize("shows", [-5, 10 ** 9, "12", 1.5, None, True, [3]])
def test_what_a_page_says_it_shows_is_checked(shows):
    g = game(2)
    a = put(g, "p1", 46, 56.5)
    g.command("p1", {"type": "input", "n": a.last + 1, "k": [D.FIRE], "a": [0.0], "v": shows})
    g.step(D.DT)
    assert a.shows is None and [q.past for q in g.field.shots] == [0]


def test_however_old_it_says_its_picture_is_it_goes_back_half_a_second_at_most():
    g = game(2)
    a = put(g, "p1", 46, 56.5)
    for _ in range(60):
        g.step(D.DT)
    g.command("p1", {"type": "input", "n": a.last + 1, "k": [D.FIRE], "a": [0.0], "v": 1})
    g.step(D.DT)
    assert [q.past for q in g.field.shots] == [D.PAST_MOST] and D.PAST_MOST <= D.TICK / 2


def test_nobody_is_hit_where_he_stood_before_he_came_back():
    g = game(2)
    b = put(g, "p2", 49, 56.5)
    for _ in range(20):
        g.step(D.DT)
    g.field.place(b)
    assert not b.trail


def test_a_page_is_told_the_top_speed():
    g = game(1)
    assert told(g, "p1")["me"][29] == round(D.JOBS["rifleman"].top * 100)

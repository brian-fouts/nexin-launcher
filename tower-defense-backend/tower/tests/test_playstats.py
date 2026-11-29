"""play_report: what real people build and how well it works (tower/playstats.py)."""
from datetime import datetime, timedelta, timezone

import pytest

from tower import playstats

NOW = datetime(2026, 11, 29, 12, tzinfo=timezone.utc)


def wave(level, towers, lives=20):
    return {"do": "wave", "level": level, "lives": lives, "towers": towers}


def play(log, outcome="lost", updated=NOW, level=2, player="p1"):
    return {"outcome": outcome, "updated": updated, "level_reached": level, "player_key": player,
            "config_hash": "c1", "log": log}


MG = ["machine_gun", 1, 0, 0, 200]
LASER = ["laser", 2, 0, 0, 900]
ICE = ["ice", 3, 0, 0, 1500]


def test_main_tower_is_the_damage_tower_with_the_most_gold():
    assert playstats.main_tower([MG, LASER, ICE]) == "laser"  # ice has more gold but is support
    assert playstats.main_tower([ICE]) is None


def test_waves_record_survival_lives_and_damage():
    log = [{"do": "build", "tower": "machine_gun"}, wave(1, [MG]),
           {"do": "cleared", "level": 1, "lives": 18, "damage": {"machine_gun": 500}},
           wave(2, [MG], lives=18), {"do": "over", "level": 2, "lives": 0, "damage": {"machine_gun": 90}}]
    w1, w2 = playstats.waves(log)
    assert (w1["survived"], w1["lost"], w1["main"]) == (True, 2, "machine_gun")
    assert (w2["survived"], w2["lost"]) == (False, 18)


def test_a_wave_walked_away_from_is_not_counted():
    assert playstats.waves([wave(1, [MG])]) == []


def test_games_left_running_count_as_left():
    assert playstats.outcome(play([], "playing", NOW - timedelta(hours=2)), NOW) == "left"
    assert playstats.outcome(play([], "playing", NOW - timedelta(minutes=5)), NOW) == "playing"


def test_report_per_level_main_tower_results():
    a = play([{"do": "build", "tower": "machine_gun"}, wave(1, [MG]), {"do": "cleared", "level": 1, "lives": 20,
              "damage": {"machine_gun": 100}}], player="p1")
    b = play([{"do": "build", "tower": "laser"}, wave(1, [LASER]), {"do": "over", "level": 1, "lives": 0,
              "damage": {"laser": 100}}], player="p2")
    text = playstats.report([a, b], NOW)
    assert "2 games by 2 players" in text
    row = next(l for l in text.splitlines() if l.startswith("| 1 |"))
    assert "| 2 | 50% |" in row and "machine_gun 1/1" in row and "laser 0/1" in row
    assert "machine_gun 50%" in row
    assert "Openings" in text and "machine_gun x1" in text


def test_empty_report():
    assert playstats.report([], NOW) == "No games recorded yet."


@pytest.mark.django_db
def test_play_report_command_runs():
    from io import StringIO

    from django.core.management import call_command
    out = StringIO()
    call_command("play_report", stdout=out)
    assert "No games recorded yet." in out.getvalue()

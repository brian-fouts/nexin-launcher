"""Play analytics (owner, 2026-11-29): real play styles recorded for balancing, best effort, no names."""
import copy
import io
import json
from unittest import mock

import pytest
from django.core.management import call_command

from tower import analytics, sim
from tower.tools import strategies
from tower.models import Play

MAP = sim.load_map()
CFG = sim.load_config()


def played_game():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG), player_name="Ann")
    g.gold = 10_000
    _, x, z = strategies.best_spot(g, "machine_gun")
    t = g._build("machine_gun", x, z)
    g.upgrade(t.id)
    g.countdown = 0.05
    for _ in range(int(120 / 0.05)):
        g.step(0.05)
        if g.level == 2:
            break
    g.sell(t.id)
    g.concede()
    return g


def test_the_play_log_records_what_the_player_did_and_each_wave():
    g = played_game()
    kinds = [e["do"] for e in g.playlog]
    assert kinds[:3] == ["build", "upgrade", "wave"]
    assert "cleared" in kinds and kinds[-2:] == ["sell", "over"]
    build = g.playlog[0]
    assert build["tower"] == "machine_gun" and build["level"] == 1 and build["phase"] == "countdown"
    wave = next(e for e in g.playlog if e["do"] == "wave")
    assert wave["towers"][0][:2] == ["machine_gun", 2] and wave["gold"] == g.playlog[1]["gold"]
    cleared = next(e for e in g.playlog if e["do"] == "cleared")
    assert cleared["level"] == 1 and "leaks" in cleared
    assert g.playlog[-1]["conceded"] is True


def test_players_are_a_salted_hash_not_their_identity():
    key = analytics.player_key("identity-123")
    assert len(key) == 16 and "identity" not in key
    assert key == analytics.player_key("identity-123") != analytics.player_key("identity-124")


def test_the_balance_version_changes_with_the_numbers_only():
    a = copy.deepcopy(CFG)
    b = copy.deepcopy(CFG)
    assert analytics.config_hash(a) == analytics.config_hash(b)
    b["towers"]["laser"]["dps"] += 1
    assert analytics.config_hash(a) != analytics.config_hash(b)


@pytest.mark.django_db
def test_a_finished_game_is_saved_and_exported():
    g = played_game()
    assert analytics.save_play(g, "s1", "identity-123")
    p = Play.objects.get()
    assert p.session_id == "s1" and p.conceded and p.level_reached == 2
    assert p.player_key == analytics.player_key("identity-123")
    assert p.config_hash == analytics.config_hash(g.cfg)
    out = io.StringIO()
    with mock.patch("sys.stdout", out):
        call_command("export_plays")
    row = json.loads(out.getvalue().splitlines()[0])
    assert row["player"] == p.player_key and row["log"][0]["do"] == "build"
    assert "Ann" not in out.getvalue()  # no names in the analytics


def test_saving_never_breaks_a_game():
    g = played_game()
    with mock.patch.object(Play.objects, "create", side_effect=RuntimeError("database down")):
        assert analytics.save_play(g, "s1", "identity-123") is False

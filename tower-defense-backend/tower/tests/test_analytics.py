"""Play analytics (owner, 2026-11-29): real play styles recorded for balancing, best effort, no names."""
import copy
import io
import json
from unittest import mock

import pytest
from django.core.management import call_command

from tower import analytics, sim, tuning
from tower.tools import strategies
from tower.models import Play, Tuning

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
    assert len(wave["towers"][0]) == 5  # type, level, x, z, gold spent on it
    cleared = next(e for e in g.playlog if e["do"] == "cleared")
    assert cleared["level"] == 1 and "leaks" in cleared
    assert cleared["damage"]["machine_gun"] > 0  # what did the work this wave
    assert g.playlog[-1]["conceded"] is True


def test_players_are_a_salted_hash_not_their_identity():
    key = analytics.player_key("identity-123")
    assert len(key) == 16 and "identity" not in key
    assert key == analytics.player_key("identity-123") != analytics.player_key("identity-124")


def test_the_tuning_signature_changes_with_any_config_or_map_change():
    base = tuning.signature(CFG, MAP)
    assert base == tuning.signature(copy.deepcopy(CFG), copy.deepcopy(MAP))
    cfg = copy.deepcopy(CFG)
    cfg["towers"]["laser"]["dps"] += 1
    m = copy.deepcopy(MAP)
    m["path"]["halfWidth"] += 1
    assert len({base, tuning.signature(cfg, MAP), tuning.signature(CFG, m)}) == 3
    from unittest import mock as _m
    with _m.patch.object(tuning, "sim_hash", return_value="other-rules"):
        assert tuning.signature(CFG, MAP) != base  # changed game rules = a new tuning


def test_the_live_config_has_a_tuning_record():
    """Every game.json/map.json that can reach players is recorded (tower/data/tunings). After a hand edit run
    `python -m tower.tuning record "what changed"`; the strategy search records its own output."""
    rec = tuning.load(tuning.signature(CFG, MAP))
    assert rec, "no tuning record for the current game.json + map.json: run python -m tower.tuning record ..."
    assert rec["config"] == CFG and rec["meta"].get("pass")
    assert (tuning.TUNINGS / "maps" / f"{rec['map_sha256']}.json").exists()


def test_recording_keeps_the_first_record(tmp_path):
    sig = tuning.record(CFG, MAP, {"pass": "coarse"}, root=tmp_path)
    assert tuning.record(CFG, MAP, {"pass": "other"}, root=tmp_path) == sig
    assert tuning.load(sig, tmp_path)["meta"]["pass"] == "coarse"


@pytest.mark.django_db
def test_a_finished_game_is_saved_and_exported():
    g = played_game()
    assert analytics.save_play(g, "s1", "identity-123")
    p = Play.objects.get()
    assert p.session_id == "s1" and p.conceded and p.outcome == "conceded" and p.level_reached == 2
    assert p.stats["towers"]["machine_gun"]["damage"] > 0
    assert p.player_key == analytics.player_key("identity-123")
    assert p.config_hash == tuning.signature(g.cfg, g.map)
    t = Tuning.objects.get(signature=p.config_hash)  # production keeps the exact config it was played on
    assert t.config == g.cfg and t.game_map == g.map and t.meta.get("pass")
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


def test_start_now_is_recorded():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG), player_name="Ann")
    g.start_now()
    assert g.playlog[0]["do"] == "start_now" and g.playlog[0]["skipped"] > 0


@pytest.mark.django_db
def test_one_row_per_game_updated_as_it_goes():
    """Saved after waves and on disconnect, so a game the player walks away from is still there (outcome playing)."""
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG), player_name="Ann")
    _, x, z = strategies.best_spot(g, "machine_gun")
    g._build("machine_gun", x, z)
    assert analytics.save_play(g, "s2", "identity-1")
    assert Play.objects.get(session_id="s2").outcome == "playing"
    g.concede()
    assert analytics.save_play(g, "s2", "identity-1")
    assert Play.objects.count() == 1 and Play.objects.get().outcome == "conceded"


def test_the_saved_copy_does_not_change_with_the_game():
    g = sim.Game(copy.deepcopy(MAP), copy.deepcopy(CFG), player_name="Ann")
    _, x, z = strategies.best_spot(g, "machine_gun")
    g._build("machine_gun", x, z)
    fields = analytics.play_fields(g, "s3", "identity-1")
    g.concede()
    assert len(fields["log"]) == 1 and fields["outcome"] == "playing"

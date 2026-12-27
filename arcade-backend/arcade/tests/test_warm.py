"""Everything loads at the pod's start (arcade/warm.py), before the matchmaker may send anybody."""
import gc
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from arcade import apps, catalog, metrics, nexin, warm

BACKEND = Path(__file__).resolve().parents[2]
RELEASE = BACKEND.parent / "infra/k8s/arcade/arcade-backend.release.yaml"


@pytest.fixture
def pod(monkeypatch):
    monkeypatch.setattr(warm, "freeze", lambda: 0)  # this process goes on with other tests
    monkeypatch.setattr(warm, "_done", False)
    monkeypatch.setattr(metrics, "LOAD_SECONDS", {})
    monkeypatch.setenv("METRICS_PORT", "9102")
    monkeypatch.setattr(sys, "argv", ["/usr/local/bin/daphne"])


def test_only_the_server_loads_and_only_once(pod, monkeypatch):
    monkeypatch.setattr(warm, "load", lambda: {"x": 1.0})
    monkeypatch.setattr(sys, "argv", ["manage.py", "check"])
    assert not warm.start_if_configured()
    monkeypatch.setattr(sys, "argv", ["/usr/local/bin/daphne"])
    monkeypatch.delenv("METRICS_PORT")
    assert not warm.start_if_configured()
    monkeypatch.setenv("METRICS_PORT", "9102")
    assert warm.start_if_configured() and metrics.LOAD_SECONDS == {"x": 1.0}
    assert not warm.start_if_configured()


def test_it_is_all_loaded_before_the_pod_registers(monkeypatch):
    did = []
    monkeypatch.setattr(warm, "start_if_configured", lambda: did.append("load"))
    monkeypatch.setattr(nexin, "start_if_configured", lambda: did.append("register"))
    monkeypatch.setattr(metrics, "start_if_configured", lambda: did.append("metrics"))
    apps.ArcadeConfig.ready(None)
    assert did == ["load", "register", "metrics"]


def test_one_broken_game_never_stops_the_others(pod, monkeypatch, caplog):
    broken = catalog.GameSpec("broken", "Broken", "no_such_module", (1, 2))
    games = {"broken": broken, "bling-my-grunt": catalog.GAMES["bling-my-grunt"]}
    monkeypatch.setattr(catalog, "GAMES", games)
    assert warm.start_if_configured()
    assert set(metrics.LOAD_SECONDS) == {"bling-my-grunt"} and "broken didn't load" in caplog.text


def test_a_match_that_fails_to_start_stops_nothing_either(pod, monkeypatch, caplog):
    monkeypatch.setattr(catalog, "GAMES", {s: catalog.GAMES[s] for s in warm.FIRST_MATCH})

    def fails(spec):
        raise RuntimeError("no map")
    monkeypatch.setattr(warm, "_match", fails)
    assert warm.start_if_configured() and metrics.LOAD_SECONDS == {} and "didn't load" in caplog.text


def test_a_real_start_loads_every_game_of_the_catalog():
    code = """
import json, random, sys
sys.argv = ["daphne"]
state = random.getstate()
import django; django.setup()
from arcade import catalog, metrics
from arcade.games import fang_shade
print("OUT" + json.dumps([sorted(metrics.LOAD_SECONDS), sorted(catalog.GAMES), all(f"arcade.games.{s.module}" in sys.modules for s in catalog.GAMES.values()),
                          len(fang_shade._GROUND), state == random.getstate()]))
"""
    env = {**os.environ, "METRICS_PORT": "0", "NEXIN_HEARTBEAT": "0", "DJANGO_SETTINGS_MODULE": "config.settings"}
    r = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=120)
    line = next((x for x in r.stdout.splitlines() if x.startswith("OUT")), None)
    assert line, r.stderr[-2000:]
    loaded, games, modules, ground, dice = json.loads(line[3:])
    assert loaded == games and modules and ground == 1 and dice
    assert f"loaded {len(games)} of {len(games)} games" in r.stderr


def test_a_match_after_the_freeze_is_freed_again_and_the_collector_stays_on():
    code = """
import gc, json, random, sys, weakref
sys.argv = ["daphne"]
was, real, left = gc.get_threshold(), gc.freeze, []
def freeze():  # what of the throwaway match is there still?
    left.append(sum(type(o).__module__ == "arcade.games.fang" and type(o).__name__ in ("Game", "Unit") for o in gc.get_objects()))
    real()
gc.freeze = freeze
import django; django.setup()
from arcade import catalog
frozen = gc.get_freeze_count()
g = catalog.GAMES["of-fire-and-fang"].game_class()({}, random.Random(1))
g.begin()
for _ in range(40):
    g.step(0.05)
g.result = "over"
here = weakref.ref(g)
gc.collect()
alive = here() is not None
del g
gc.collect()
print("OUT" + json.dumps([frozen, left, alive, here() is None, gc.isenabled(), was == gc.get_threshold(), gc.get_freeze_count()]))
"""
    env = {**os.environ, "METRICS_PORT": "0", "NEXIN_HEARTBEAT": "0", "DJANGO_SETTINGS_MODULE": "config.settings"}
    r = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=120)
    line = next((x for x in r.stdout.splitlines() if x.startswith("OUT")), None)
    assert line, r.stderr[-2000:]
    frozen, left, alive, gone, on, same, after = json.loads(line[3:])
    assert frozen > 20000 and left == [0]  # of the throwaway match nothing is left
    assert alive and gone and on and same and after <= frozen


def test_nothing_is_frozen_while_a_room_exists(monkeypatch):
    from arcade import room
    monkeypatch.setattr(room, "ROOMS", {"s1": object()})
    monkeypatch.setattr(gc, "freeze", lambda: pytest.fail("frozen with a room"))
    assert warm.freeze() == 0


@pytest.mark.skipif(not RELEASE.exists(), reason="the image has no infra folder")
def test_a_slow_start_isnt_taken_for_a_hang():
    text = RELEASE.read_text()
    probe = text.split("startupProbe:")[1].split("readinessProbe:")[0]
    assert "/api/health/" in probe and "periodSeconds: 2" in probe and "failureThreshold: 60" in probe

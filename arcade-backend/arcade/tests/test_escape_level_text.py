"""The level name + hint of every escape game, as the client's HUD log shows them. arcade-frontend
src/games/escapeLevelText.fixture.json is this contract (written here with ESCAPE_WRITE_FIXTURES=1); iceTeach.test.ts
checks every hint wraps into log rows of <= 46 characters with no word lost. The frontend test runs in a container that
mounts only arcade-frontend, so it reads the fixture, not this package: a changed name or hint fails here until the
fixture is rewritten."""
import json
import os
from pathlib import Path

import pytest

from arcade.games import levels, polarmaps

FIXTURE = Path(__file__).resolve().parents[3] / "arcade-frontend/src/games/escapeLevelText.fixture.json"  # absent in the container
WRITE = bool(os.environ.get("ESCAPE_WRITE_FIXTURES"))


def contract():
    return [
        {"game": "Ice", "levels": [{"name": t[1], "hint": t[2]} for t in levels.ICE_LEVELS]},
        {"game": "Shroom World / Sugar Rush", "levels": [{"name": t[1], "hint": t[2]} for t in levels.SHROOM_LEVELS]},
        {"game": "Polar", "levels": [{"name": n, "hint": h} for n, h in zip(polarmaps.NAMES, polarmaps.HINTS, strict=True)]},
    ]


def test_contract_reads_every_level_of_every_escape_game():
    c = contract()
    assert [len(g["levels"]) for g in c] == [len(levels.ICE_LEVELS), len(levels.SHROOM_LEVELS), len(polarmaps.NAMES)]
    for g in c:
        for lv in g["levels"]:
            assert isinstance(lv["name"], str) and lv["name"] and isinstance(lv["hint"], str) and lv["hint"], g["game"]


def test_client_fixture_is_current():
    """escapeLevelText.fixture.json = contract() (ESCAPE_WRITE_FIXTURES=1 writes it). Ship both in one deploy."""
    want = contract()
    if WRITE:
        FIXTURE.write_text(json.dumps(want, indent=1, ensure_ascii=False) + "\n")
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted (container): vitest checks the fixture there")
    assert json.loads(FIXTURE.read_text()) == want, "run ESCAPE_WRITE_FIXTURES=1 pytest arcade/tests/test_escape_level_text.py"

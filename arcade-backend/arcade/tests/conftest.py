import pytest

from arcade import room


@pytest.fixture(autouse=True)
def _no_start_grace(monkeypatch):
    """Most tests start a game right after connecting; the host start grace has its own tests (test_room.py)."""
    monkeypatch.setattr(room, "START_GRACE_SECONDS", 0.0)

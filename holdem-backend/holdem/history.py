"""Hand history in Postgres (database `holdem`). Best effort and off the event loop: the game never waits on it."""
from django.db import close_old_connections
from django.utils import timezone

from datetime import datetime, timezone as dt_tz


def _ts(t: float):
    return datetime.fromtimestamp(t, tz=dt_tz.utc)


def game_started(session_id: str, settings: dict, now: float) -> None:
    from .models import GameRecord
    close_old_connections()
    GameRecord.objects.update_or_create(game_id=session_id, defaults={"settings": settings,
                                                                      "started_at": _ts(now)})


def save_hand(session_id: str, record: dict) -> None:
    from .models import HandRecord
    close_old_connections()
    HandRecord.objects.update_or_create(game_id=session_id, hand_no=record["hand_no"], defaults={"data": record})


def game_ended(session_id: str, places: list, now: float) -> None:
    from .models import GameRecord
    close_old_connections()
    GameRecord.objects.update_or_create(game_id=session_id, defaults={"ended_at": _ts(now),
                                                                      "result": places})


__all__ = ["game_started", "save_hand", "game_ended", "timezone"]

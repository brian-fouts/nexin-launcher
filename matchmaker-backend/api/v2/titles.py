"""Titles: games that start on demand (docs/game-servers.md). A game announces itself once per deploy; what it said is
kept in the database and, as a GameServer with a `title`, in the registry, so nothing of the game has to run."""
import re
import time

from ..models import Title
from .registry import REGISTRY, Registry

NAME = re.compile(r"[a-z0-9-]{1,63}(/[a-z0-9-]{1,63}){1,2}")  # namespace/template[/game]: one image may hold several games


def announce(app, title: str, declared: dict, now: float) -> None:
    Title.objects.update_or_create(app=app, defaults={"name": title, "declared": declared})
    REGISTRY.put_title(game_id=str(app.app_id), title=title, now=now, **declared)


def _rows() -> list:
    now = time.time()
    return [{"game_id": str(t.app_id), "title": t.name, "now": now, **t.declared} for t in Title.objects.order_by("app_id")]


Registry.load_titles = staticmethod(_rows)

"""Save finished games for balancing (tower/models.py). Best effort: a database problem never touches a game."""
from __future__ import annotations

import hashlib
import json
import logging

from django.conf import settings

log = logging.getLogger(__name__)


def player_key(identity_id: str) -> str:
    """Groups one player's games without storing who they are."""
    return hashlib.sha256(f"{settings.SECRET_KEY}:play:{identity_id}".encode()).hexdigest()[:16]


def config_hash(cfg: dict) -> str:
    """The balance version: towers, monsters, upgrades and levels (not the map art)."""
    keep = {k: cfg.get(k) for k in ("towers", "monsters", "upgrade", "levels", "rules")}
    return hashlib.sha256(json.dumps(keep, sort_keys=True).encode()).hexdigest()[:16]


def play_fields(game, session_id: str, identity_id: str) -> dict:
    over = next((e for e in reversed(game.playlog) if e["do"] == "over"), {})
    return {
        "session_id": session_id,
        "player_key": player_key(identity_id),
        "config_hash": config_hash(game.cfg),
        "level_reached": game.level,
        "conceded": bool(over.get("conceded")),
        "lives_left": game.lives,
        "seconds": round(game.t, 1),
        "result": str(over.get("result", ""))[:200],  # without the player's name
        "log": game.playlog,
    }


def save_play(game, session_id: str, identity_id: str) -> bool:
    from .models import Play
    try:
        Play.objects.create(**play_fields(game, session_id, identity_id))
        return True
    except Exception:  # noqa: BLE001 - analytics must never break the game
        log.exception("could not save the play of session %s", session_id)
        return False

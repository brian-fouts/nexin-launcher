"""Play analytics (tower/models.py): saved after every wave, on disconnect and at game over. Best effort: a database
problem never touches a game. The game loop only takes a copy (cheap); the write happens off the loop."""
from __future__ import annotations

import hashlib
import json
import logging

from django.conf import settings

from . import tuning

log = logging.getLogger(__name__)


def player_key(identity_id: str) -> str:
    """Groups one player's games without storing who they are."""
    return hashlib.sha256(f"{settings.SECRET_KEY}:play:{identity_id}".encode()).hexdigest()[:16]


_known: set[str] = set()  # tuning signatures already stored by this process


def _tuning(game) -> tuple[str, dict | None]:
    """The game's tuning signature, plus its full config the first time this process sees it."""
    sig = tuning.signature(game.cfg, game.map)
    if sig in _known:
        return sig, None
    rec = tuning.load(sig) or {}
    meta = rec.get("meta") or {"pass": "unrecorded"}
    return sig, {"meta": meta, "config": game.cfg, "game_map": game.map}


def play_fields(game, session_id: str, identity_id: str) -> dict:
    """A copy of where the game stands, safe to write from another thread while the game goes on."""
    sig, new_tuning = _tuning(game)
    over = next((e for e in reversed(game.playlog) if e["do"] == "over"), None)
    outcome = "playing" if over is None else ("conceded" if over.get("conceded") else "lost")
    return json.loads(json.dumps({
        "session_id": session_id,
        "player_key": player_key(identity_id),
        "config_hash": sig,
        "_tuning": new_tuning,
        "outcome": outcome,
        "level_reached": game.level,
        "conceded": outcome == "conceded",
        "lives_left": game.lives,
        "seconds": round(game.t, 1),
        "result": str((over or {}).get("result", ""))[:200],  # without the player's name
        "log": game.playlog,
        "stats": game.stats,
    }))


def save_fields(fields: dict) -> bool:
    from .models import Play, Tuning
    try:
        fields = dict(fields)
        new_tuning = fields.pop("_tuning", None)
        if new_tuning is not None:
            Tuning.objects.get_or_create(signature=fields["config_hash"], defaults=new_tuning)
            _known.add(fields["config_hash"])
        Play.objects.update_or_create(session_id=fields["session_id"],
                                      defaults={k: v for k, v in fields.items() if k != "session_id"})
        return True
    except Exception:  # noqa: BLE001 - analytics must never break the game
        log.exception("could not save the play of session %s", fields.get("session_id"))
        return False


def save_play(game, session_id: str, identity_id: str) -> bool:
    try:
        fields = play_fields(game, session_id, identity_id)
    except Exception:  # noqa: BLE001
        log.exception("could not read the play of session %s", session_id)
        return False
    return save_fields(fields)

"""How much each game is played, for the owner's stats dashboard (docs/monitoring.md "Nexin stats").

Every game server reports its live sessions to the matchmaker in each heartbeat, so one place sees all games. A session
counts from the first heartbeat in which it is in progress with a person connected (bots, watchers and our own automated
test players, api/v2/identity.py, never count).
Minutes are person-minutes: two people playing for ten minutes is twenty.

Time adds up in memory and is written to PlayHour (one row per session and clock hour) when a session is first seen,
once a minute, and when it ends. A matchmaker restart loses under a minute per live session. ActivePlayer keeps when each
person last played, under a keyed hash: no names or ids of players are stored.
"""
import logging
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone

from django.db import transaction
from django.utils.crypto import salted_hmac
from django.db.models import F

from .models import ActivePlayer, PlayHour
from .v2.identity import is_test_id

log = logging.getLogger(__name__)

FLUSH_SECONDS = 60
GAP_MAX_SECONDS = 15  # a longer silence between two heartbeats isn't counted as play
FORGET_SECONDS = 120  # a server that vanished: its sessions are written out and dropped after this


@dataclass
class _Live:
    server_id: str
    game_name: str
    last: float  # last heartbeat that had it in progress with someone connected, or paused (people == 0)
    people: int = 0
    flushed: float = 0.0
    unsaved: dict = field(default_factory=dict)  # clock hour (epoch seconds) -> person-seconds
    players: set = field(default_factory=set)  # everyone connected since the last write


class PlayStats:
    def __init__(self):
        self._lock = threading.Lock()
        self._live: dict[str, _Live] = {}

    def heartbeat(self, *, server_id: str, game_name: str, snapshots: list, now: float) -> None:
        """Count one heartbeat. Never raises: stats must not break matchmaking."""
        try:
            self._save(self._count(server_id, game_name, snapshots, now), now)
        except Exception:
            log.exception("play stats: heartbeat not counted")

    def _count(self, server_id, game_name, snapshots, now) -> list:
        """Add this heartbeat's time; returns [(session_id, game_name, {hour: seconds}, players)] due to be written."""
        due, seen = [], set()
        with self._lock:
            for snap in snapshots:
                sid = str(snap.get("session_id") or "")
                if not sid or len(sid) > 64 or snap.get("state") != "in_progress":
                    continue
                connected = snap.get("connected_players")
                players = {str(p) for p in connected if p and not is_test_id(p)} if isinstance(connected, list) else set()
                people = len(players)
                live = self._live.get(sid)
                if live is None:
                    if not people:
                        continue
                    live = self._live[sid] = _Live(server_id, game_name, now)
                    live.unsaved[_hour(now)] = 0.0  # a row at once: the session counts from now
                elif live.people:
                    # the time since the last beat belongs to the people who were there then
                    gap = min(max(0.0, now - live.last), GAP_MAX_SECONDS)
                    if gap:
                        live.unsaved[_hour(now)] = live.unsaved.get(_hour(now), 0.0) + gap * live.people
                live.server_id, live.last, live.people = server_id, now, people
                live.players |= players
                seen.add(sid)
                if live.unsaved and now - live.flushed >= FLUSH_SECONDS:
                    due.append((sid, live.game_name, live.unsaved, live.players))
                    live.unsaved, live.players, live.flushed = {}, set(), now
            for sid, live in list(self._live.items()):
                ended = live.server_id == server_id and sid not in seen
                if ended or now - live.last > FORGET_SECONDS:
                    del self._live[sid]
                    if live.unsaved:
                        due.append((sid, live.game_name, live.unsaved, live.players))
        return due

    def _save(self, due: list, now: float) -> None:
        for sid, game_name, hours, players in due:
            try:
                with transaction.atomic():
                    for hour, seconds in hours.items():
                        row, new = PlayHour.objects.get_or_create(
                            session_id=sid, hour=datetime.fromtimestamp(hour, timezone.utc),
                            defaults={"game_name": game_name, "person_seconds": seconds})
                        if not new and seconds:
                            PlayHour.objects.filter(pk=row.pk).update(person_seconds=F("person_seconds") + seconds)
                    ActivePlayer.objects.bulk_create(
                        [ActivePlayer(player=hashed(p), last_played=datetime.fromtimestamp(now, timezone.utc))
                         for p in sorted(players)],
                        update_conflicts=True, unique_fields=["player"], update_fields=["last_played"])
            except Exception:
                log.exception("play stats: not saved, trying again in a minute")
                self._put_back(sid, hours, players)

    def _put_back(self, sid, hours, players) -> None:
        with self._lock:
            live = self._live.get(sid)
            if live:
                live.players |= players
                for hour, seconds in hours.items():
                    live.unsaved[hour] = live.unsaved.get(hour, 0.0) + seconds


def hashed(identity_id: str) -> str:
    return salted_hmac("nexin.playstats", identity_id, algorithm="sha256").hexdigest()


def _hour(now: float) -> int:
    return int(now // 3600) * 3600


PLAYSTATS = PlayStats()

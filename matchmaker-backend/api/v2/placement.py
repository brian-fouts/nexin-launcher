"""Which game server a new game goes to (docs/game-servers.md).

A game's servers may be an autoscaled fleet: each holds `capacity` games, and a new one starts when too few have room.
A server without a capacity (0) holds any number, and the caller's choice of server stands, as before fleets."""
import logging

from . import control
from .registry import REGISTRY

log = logging.getLogger(__name__)
NO_ROOM = "All game servers are busy right now. Another one is starting: try again in a few seconds."


class NoRoom(control.ControlError):
    def __init__(self):
        super().__init__(NO_ROOM, 503)


def place(server, now: float, **kwargs) -> tuple:
    """Create the session on `server`, or on any server of its fleet with room: (the server that took it, its answer).
    A fleet server that is full after all (two starts at once) or doesn't answer (it just stopped) is skipped."""
    if not server.capacity:
        return server, control.create_session(server, **kwargs)
    for s in REGISTRY.with_room(server.game_id, now):
        try:
            return s, control.create_session(s, **kwargs)
        except control.ControlError as e:
            if not e.elsewhere:
                raise
            log.info("server %s didn't take a new game: %s", s.server_id, e)
    raise NoRoom()

"""
Nexin game-server SDK (docs/matchmaker-spec.md §4, §7). Standard library only.

    from nexin_game import GameServer, MatchmakerClient
    mm = MatchmakerClient("http://matchmaker-backend.matchmaker:8000", app_id, app_secret)
    gs = GameServer(mm, name="Checkers", frontend_url="https://game.loki-console.com",
                    control_url="http://game-backend.checkers:8001/internal/", players=(2, 2), watchers_max=10,
                    connect_path="/checkers")
    gs.start()                                   # register + heartbeat thread (re-registers after a 404)
    status, body = gs.handle_control(headers, json_body)  # mount at <control_url>sessions
    seat = gs.join(ticket)                       # on WebSocket connect: validates the ticket, seats the identity
    gs.disconnect(seat)                          # on WebSocket close
    gs.complete(session_id, "Brian won")

Release-based deploys (several releases side by side, docs/deploys.md): pass release=<image tag> and
draining=draining_from_file(release, "/etc/nexin-release/current"); call write_status(...) every few seconds.
Autoscaled fleets (a pod per game, docs/game-servers.md): pass **fleet_from_env() and serve gs.load() in-cluster.
"""
from .client import MatchmakerClient, MatchmakerError
from .server import (GameServer, Seat, SeatError, Session, SessionRefused, draining_from_file, fleet_from_env,
                     start_from_env, start_status_writer, write_status)

__all__ = ["GameServer", "MatchmakerClient", "MatchmakerError", "Seat", "SeatError", "Session", "SessionRefused",
           "draining_from_file", "fleet_from_env", "start_from_env", "start_status_writer", "write_status"]

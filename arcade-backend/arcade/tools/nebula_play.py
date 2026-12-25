"""One local Nexin Nebula room without a matchmaker, for scripts/nebula-play.mjs and for playing on this machine (never
part of a deploy: nothing imports it). Any ticket is a seat with that name; a ticket starting with "watch" watches.

    cd arcade-backend && PYTHONPATH=../sdk/python python -m arcade.tools.nebula_play [--port 8041] [--teams 2] [--kills 20] [--garage]

then, with the dev server's proxy on it (ARCADE_BACKEND_URL=http://127.0.0.1:8041), open
/nexin-nebula?ticket=ann&session_id=s1"""
import argparse
import os
from types import SimpleNamespace


class LocalServer:
    """The parts of nexin_game.GameServer the consumer and the Room call."""

    def __init__(self, settings: dict, first: str):
        self.first = first
        self.session = SimpleNamespace(session_id="s1", settings=settings, watchers_allowed=True, lineup=[
            {"team": 0, "seat": 0, "identity_id": first, "name": first.capitalize()}])
        self.here: dict = {}

    def join(self, ticket, session_id=None):
        role = "watcher" if ticket.startswith("watch") else "player"
        if role == "player":
            self.here[ticket] = self.here.get(ticket, 0) + 1
        return SimpleNamespace(identity_id=ticket, name=ticket.capitalize(), role=role, kind="alias", session_id="s1")

    def get(self, session_id):
        return self.session

    def disconnect(self, seat):
        if seat.role == "player":
            self.here[seat.identity_id] -= 1

    def absent_seats(self, sid):
        return [] if self.here.get(self.first) else [dict(self.session.lineup[0])]

    def touch(self, seat):
        pass

    mark_started = lock_roster = complete = lambda self, *a, **k: None

    def seat_cap(self, s):
        return 12

    def propose_rematch(self, *a, **k):
        return {"offer_id": "o1", "expires_at": 0}

    def accept_rematch(self, *a, **k):
        return {"tickets": {}}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8041)
    p.add_argument("--teams", default="2")
    p.add_argument("--kills", type=int, default=20)
    p.add_argument("--minutes", type=int, default=10)
    p.add_argument("--first", default="ann")
    p.add_argument("--garage", action="store_true", help="with gold, the shop and the Scout's upgrades, in this process only")
    a = p.parse_args()
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    from config.asgi import application
    from arcade import nexin
    from arcade.games import nebula_data
    nebula_data.SWITCHES["garage"] |= a.garage
    local = LocalServer({"teams": a.teams, "kill_limit": a.kills, "time_limit": a.minutes}, a.first)
    nexin.server = lambda slug: local if slug == "nexin-nebula" else None
    from daphne.endpoints import build_endpoint_description_strings
    from daphne.server import Server
    Server(application, endpoints=build_endpoint_description_strings(host="127.0.0.1", port=a.port)).run()


if __name__ == "__main__":
    main()

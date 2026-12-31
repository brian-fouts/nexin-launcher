"""One game on this machine without the launcher, for local play tests (scripts/tanks-play.mjs):
`python -m arcade.tools.local_game nexin-tanks 8035`. The ticket is the player's name. Listens on 127.0.0.1 only."""
import os
import sys

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ["NEXIN_HEARTBEAT"] = "0"


class Local:
    """Stands in for the matchmaker: every ticket is good, and says who you are."""
    def __init__(self):
        self.session = ""

    def post(self, path, body):
        if path == "tickets/validate":
            name = str(body["ticket"])[:24] or "Test"
            return {"session_id": self.session, "identity_id": name.lower(), "name": name, "role": "player", "kind": "alias"}
        return {}


def main(slug: str, port: int):
    from config.asgi import application
    from daphne.endpoints import build_endpoint_description_strings
    from daphne.server import Server

    from arcade import catalog, nexin
    if slug == "nexin-tanks" and os.environ.get("TANKS_DEMO"):
        from arcade.tools import tanks_demo
        tanks_demo.install()
    client = Local()
    srv = nexin.build(catalog.GAMES[slug], client)
    status, made = srv.handle_control({"authorization": f"Bearer {srv.control_token}"}, {
        "lineup": [{"team": 0, "seat": 0, "identity_id": "test ann", "name": "Test Ann"}]})
    assert status == 201, made
    client.session = made["session_id"]
    nexin.set_for_tests(slug, srv)
    print(f"{slug} on 127.0.0.1:{port}, session {client.session}", flush=True)
    Server(application, endpoints=build_endpoint_description_strings(host="127.0.0.1", port=port)).run()


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))

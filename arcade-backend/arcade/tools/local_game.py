"""One game on this machine without the launcher, for local play tests (scripts/tanks-play.mjs):
`python -m arcade.tools.local_game nexin-tanks 8035`. The ticket is the player's name. Listens on 127.0.0.1 only.
LOCAL_SETTINGS='{"flags": 2}' are the match's settings, LOCAL_MATES="Test Bo" who is in Test Ann's team. For Nexin Siege, SIEGE_TIME_S=60 shortens the match, SIEGE_MONEY is what
everybody starts with, SIEGE_STREAK=5 how many everybody has killed when he first comes to life, SIEGE_STAGE=2 begins a Bug Hunt (SIEGE_HUNT=1) at that stage, SIEGE_SWARM=1 fills it with bots to 24 soldiers and sends as many creatures as there may be, all hard to kill; what a step and an
update cost is printed every ten seconds."""
import dataclasses
import json
import os
import sys
import time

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


def siege_local(limit: float | None):
    """Nexin Siege for a play test: a shorter match, and its times."""
    from arcade.games import siege, siege_data, siege_field, siege_modes
    siege_data.MONEY = float(os.environ.get("SIEGE_MONEY") or siege_data.MONEY)
    start, step, text = siege_modes.Flags.__init__, siege.Game.step, siege.Game.view_text
    spent = {"step": [], "update": []}

    def init(self, *a):
        start(self, *a)
        if limit:
            self.time = limit
    siege_modes.Flags.__init__ = init
    hunt_local(limit)

    def timed(name, f):
        def run(self, *a):
            t0 = time.perf_counter()
            out = f(self, *a)
            spent[name].append((time.perf_counter() - t0) * 1000)
            if name == "step" and self.field.steps % 300 == 0:
                print(f"siege {self.t:.0f} s, {len(self.soldiers)} soldiers, {len(self.bots)} bots: " + ", ".join(
                    f"{k} {sorted(v)[len(v) // 2]:.2f} ms (95% {sorted(v)[int(len(v) * 0.95)]:.2f}, most {max(v):.2f})" for k, v in spent.items() if v), flush=True)
                for v in spent.values():
                    v.clear()
            return out
        return run
    had, seated = int(os.environ.get("SIEGE_STREAK") or 0), siege_field.Soldier.__init__

    def soldier(self, *a, **k):
        seated(self, *a, **k)
        self.streak = set(range(10001, 10001 + had))
    siege_field.Soldier.__init__ = soldier
    siege.Game.step, siege.Game.view_text = timed("step", step), timed("update", text)


def hunt_local(limit: float | None):
    """Bug Hunt for a play test."""
    from arcade.games import siege_hunt, siege_hunt_data
    begin, strength, stage, swarm = siege_hunt.Hunt.start, siege_hunt.Hunt._strength, int(os.environ.get("SIEGE_STAGE") or 0), bool(os.environ.get("SIEGE_SWARM"))

    def start(self):
        begin(self)
        if limit:
            self.time = limit
        while self.at < stage:
            self._next()
        if swarm:  # they climb out all round the generator, not at the map's holes, so that the picture is full at once
            import math
            g, mid = self.lair.g, self.generator
            yard = [c for c in range(g.n * g.n) if g.free[c] and 4 < math.dist((c % g.n + 0.5, c // g.n + 0.5), (mid.x, mid.y)) < 9]
            for hole in self.lair.rims:
                self.lair.mids[hole], self.lair.rims[hole] = (mid.x, mid.y + 6), yard[::7] + yard[3::7]
    siege_hunt.Hunt.start = start
    if swarm:
        siege_hunt.Hunt.fill = lambda self, soldiers: siege_hunt_data.CROWD
        siege_hunt.Hunt.bots = lambda self, people: siege_hunt_data.CROWD - people
        siege_hunt.Hunt._strength = lambda self: max(strength(self), 23.8)
        siege_hunt_data.KINDS = {k: dataclasses.replace(v, health=v.health * 40, damage=1) for k, v in siege_hunt_data.KINDS.items()}  # so that all of them stay in the picture
        siege_hunt_data.GENERATOR *= 1000


def main(slug: str, port: int):
    from config.asgi import application
    from daphne.endpoints import build_endpoint_description_strings
    from daphne.server import Server

    from arcade import catalog, nexin
    if slug == "nexin-tanks" and os.environ.get("TANKS_DEMO"):
        from arcade.tools import tanks_demo
        tanks_demo.install()
    if slug == "nexin-siege":
        siege_local(float(os.environ.get("SIEGE_TIME_S") or 0) or None)
    client = Local()
    srv = nexin.build(catalog.GAMES[slug], client)
    status, made = srv.handle_control({"authorization": f"Bearer {srv.control_token}"}, {
        "settings": json.loads(os.environ.get("LOCAL_SETTINGS") or "{}"),
        "lineup": [{"team": 0, "seat": i, "identity_id": n.lower(), "name": n} for i, n in enumerate(["Test Ann", *filter(None, os.environ.get("LOCAL_MATES", "").split(","))])]})
    assert status == 201, made
    client.session = made["session_id"]
    nexin.set_for_tests(slug, srv)
    print(f"{slug} on 127.0.0.1:{port}, session {client.session}", flush=True)
    Server(application, endpoints=build_endpoint_description_strings(host="127.0.0.1", port=port)).run()


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))

"""Autoscaler for the game servers (docs/game-servers.md). Standard library only.

Every 2 seconds, per fleet (fleets.json): ask each server whether it has room for another game, remove the ones whose
games are over, and keep `spare` servers with room beside the full ones, at most `max` in all. A server that is being
stopped (an update, a node drain) is no longer counted: it finishes its games on its own (nexin_game.drain).
It never stops a game: a server Kubernetes picks when scaling down drains first, like in an update. When this program
is down, games go on and the spare servers still take new ones."""
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

SECONDS = 2
SHRINK_AFTER = 3  # rounds in a row that want fewer servers, so a passing moment removes none
SA = "/var/run/secrets/kubernetes.io/serviceaccount"
ROOM, FULL, DONE, STARTING, UNKNOWN, OLD = "room", "full", "done", "starting", "unknown", "old"
NOT_A_FLEET = {"old": True}  # the answer of a version from before the game had /internal/load (404)


def state(pod: dict, load) -> str:
    """What one server counts as. `load`: its answer to /internal/load, or None."""
    ready = any(c["type"] == "Ready" and c["status"] == "True" for c in pod.get("status", {}).get("conditions", []))
    if load is NOT_A_FLEET:
        return OLD if ready else STARTING
    if load is None:
        return UNKNOWN if ready else STARTING
    if load["room"]:
        return ROOM if ready else STARTING
    return DONE if load["draining"] and not load["busy"] else FULL


def wanted(states: list, spare: int, most: int) -> int:
    """Servers there should be: the ones that can't take a game (full, or not answering: it may hold one) + the spares.
    A game still on a version from before it was a fleet is one server with all its games: its links name no server, so
    beside a second one players would end up on the wrong one."""
    if OLD in states and not any(s in (ROOM, FULL, DONE) for s in states):
        return 1
    return max(1, min(most, sum(s in (FULL, UNKNOWN) for s in states) + spare))


class Fleet:
    def __init__(self, spec: dict, api, ask):
        self.ns, self.name, self.port = spec["namespace"], spec["deployment"], spec["port"]
        self.spare, self.max = spec["spare"], spec["max"]
        self.api, self.ask = api, ask
        self.fewer = 0
        self.said = None

    def round(self) -> None:
        pods = [p for p in self.api("GET", f"/api/v1/namespaces/{self.ns}/pods?labelSelector=app%3D{self.name}")["items"]
                if not p["metadata"].get("deletionTimestamp") and p.get("status", {}).get("phase") in ("Running", "Pending")]
        with ThreadPoolExecutor(16) as ex:
            loads = list(ex.map(lambda p: self.ask(p.get("status", {}).get("podIP"), self.port), pods))
        states = [state(p, load) for p, load in zip(pods, loads)]
        for p, s in zip(pods, states):
            if s == DONE:  # its Deployment starts a fresh one in its place
                self.api("DELETE", f"/api/v1/namespaces/{self.ns}/pods/{p['metadata']['name']}")
        path = f"/apis/apps/v1/namespaces/{self.ns}/deployments/{self.name}/scale"
        now, want = self.api("GET", path)["spec"].get("replicas", 0), wanted(states, self.spare, self.max)
        self.fewer = self.fewer + 1 if want < now else 0
        if want > now or self.fewer >= SHRINK_AFTER:
            self.api("PATCH", path, {"spec": {"replicas": want}})
            self.fewer = 0
        line = f"{self.name}: {want} wanted, {now} set; " + ", ".join(
            f"{states.count(s)} {s}" for s in (ROOM, FULL, DONE, STARTING, UNKNOWN, OLD) if s in states)
        if ROOM not in states and OLD not in states and want >= self.max:
            line += f"; NO ROOM and at the maximum of {self.max}"
        if line != self.said:
            print(line)
            self.said = line


def kubernetes(method: str, path: str, body=None):
    with open(f"{SA}/token") as f:  # read each time: Kubernetes renews it
        headers = {"Authorization": f"Bearer {f.read().strip()}", "Content-Type": "application/merge-patch+json"}
    req = urllib.request.Request("https://kubernetes.default.svc" + path, method=method, headers=headers,
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=10, context=ssl.create_default_context(cafile=f"{SA}/ca.crt")) as r:
        return json.load(r)


def ask_server(ip, port: int):
    if not ip:
        return None
    try:
        req = urllib.request.Request(f"http://{ip}:{port}/internal/load", headers={"Host": "localhost"})
        with urllib.request.urlopen(req, timeout=2) as r:
            d = json.load(r)
        return d if all(isinstance(d.get(k), bool) for k in ("room", "busy", "draining")) else None
    except urllib.error.HTTPError as e:  # before OSError, which it is
        return NOT_A_FLEET if e.code == 404 else None
    except (OSError, ValueError, AttributeError):
        return None


def main() -> None:
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fleets.json")) as f:
        fleets = [Fleet(spec, kubernetes, ask_server) for spec in json.load(f)]
    while True:
        for fleet in fleets:
            try:
                fleet.round()
            except Exception as e:  # the API may be restarting: say so and try again
                print(f"{fleet.name}: {type(e).__name__}: {e}", file=sys.stderr)
        with open("/tmp/alive", "w"):
            pass
        time.sleep(SECONDS)


if __name__ == "__main__":
    main()

"""Starts game servers on demand (docs/game-servers.md). Standard library only.

A title is a suspended CronJob labelled nexin.io/title: the template of its servers. Nothing of it runs.
- New template (a deploy): a publish Job from it migrates the database and announces the game to the launcher, and every
  other worker downloads the image. Only then do new matches use it: until that worked, they use the one before.
- POST /start {"title": "<namespace>/<name>[/<game>]"} (the launcher): a Job with one server for one match. It answers as
  soon as the server has a place, or 503 when there is no room. The server stops by itself (nexin_game SDK).
It never stops a game, and nothing here is lost when it restarts: what it knows is on the CronJobs. Two of them run."""
import hashlib
import json
import os
import secrets
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SECONDS = 2
WARM_SECONDS = 120  # the other workers get this long to download the image; a slow one doesn't hold up the update
RETRY_SECONDS = 60  # a failed publish is tried again after this
PLACE_SECONDS = 8
# All matches together may reserve this much, so there is always room for the launcher, its updates and the builds.
CPU_BUDGET = int(os.environ.get("CPU_BUDGET", "8000"))
NAMESPACES = [n for n in os.environ.get("NAMESPACES", "").split(",") if n]
SA = "/var/run/secrets/kubernetes.io/serviceaccount"
TITLE, MATCH = "nexin.io/title", "nexin.io/match"
GAMES_CPU = "nexin.io/games-cpu"  # {"<game>": "200m"}: one image with several games, some of which need more than it asks for
READY, READY_IMAGE, FAILED_IMAGE, PUBLISH = ("nexin.io/ready", "nexin.io/ready-image", "nexin.io/failed-image",
                                             "nexin.io/publish")


class Full(Exception):
    """No room for another server now."""


def millicores(q) -> int:
    q = str(q or 0)
    return int(q[:-1]) if q.endswith("m") else int(float(q) * 1000)


def server_of(spec: dict) -> dict:
    return spec["template"]["spec"]["containers"][0]


def cpu(pod_spec: dict) -> int:
    return sum(millicores(c.get("resources", {}).get("requests", {}).get("cpu")) for c in pod_spec["containers"])


def version(spec: dict) -> str:
    return hashlib.sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:10]


class Starter:
    def __init__(self, api, namespaces, clock=time.time, sleep=time.sleep):
        self.api, self.namespaces, self.clock, self.sleep = api, namespaces, clock, sleep
        self.lock = threading.Lock()

    def jobs(self, ns: str, name: str = "") -> str:
        return f"/apis/batch/v1/namespaces/{ns}/jobs" + (f"/{name}" if name else "")

    def job(self, name: str, spec: dict, labels: dict) -> dict:
        spec = json.loads(json.dumps(spec))
        spec["template"].setdefault("metadata", {}).setdefault("labels", {}).update(labels)
        return {"apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": name, "labels": labels}, "spec": spec}

    def create(self, ns: str, job: dict) -> None:
        try:
            self.api("POST", self.jobs(ns), job)
        except urllib.error.HTTPError as e:
            if e.code != 409:  # the other starter was first
                raise

    # ------------------------------------------------------------------------------------ a match
    def start(self, title: str) -> str:
        ns, name, *game = title.split("/")
        if ns not in self.namespaces or len(game) > 1:
            raise KeyError(title)
        try:
            cron = self.api("GET", f"/apis/batch/v1/namespaces/{ns}/cronjobs/{name}")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise KeyError(title) from e
            raise
        meta = cron["metadata"]
        if TITLE not in meta.get("labels", {}) or READY not in meta.get("annotations", {}):
            raise KeyError(title)
        start_id = f"{name}-{secrets.token_hex(4)}"
        job = self.job(start_id, json.loads(meta["annotations"][READY]), {MATCH: "true"})
        env = server_of(job["spec"]).setdefault("env", [])
        env.append({"name": "NEXIN_START_ID", "value": start_id})
        if game:
            env.append({"name": "NEXIN_GAME", "value": game[0]})
            own = json.loads(meta["annotations"].get(GAMES_CPU, "{}")).get(game[0])
            if own:
                server_of(job["spec"]).setdefault("resources", {}).setdefault("requests", {})["cpu"] = own
        with self.lock:
            used = sum(cpu(p["spec"]) for n in self.namespaces for p in
                       self.api("GET", f"/api/v1/namespaces/{n}/pods?labelSelector={MATCH}%3Dtrue")["items"]
                       if p.get("status", {}).get("phase") in ("Pending", "Running"))
            need = cpu(job["spec"]["template"]["spec"])
            if used + need > CPU_BUDGET:
                raise Full(f"{used}m of {CPU_BUDGET}m in use, {name} needs {need}m")
            self.create(ns, job)
        why = self.placed(ns, start_id)
        if why:
            self.api("DELETE", self.jobs(ns, start_id) + "?propagationPolicy=Background")
            raise Full(why)
        return start_id

    def placed(self, ns: str, job: str) -> str:
        """"" once the server has a place on a Pi, else why not."""
        end = self.clock() + PLACE_SECONDS
        while self.clock() < end:
            for p in self.api("GET", f"/api/v1/namespaces/{ns}/pods?labelSelector=job-name%3D{job}")["items"]:
                for c in p.get("status", {}).get("conditions", []):
                    if c["type"] == "PodScheduled" and c["status"] == "True":
                        return ""
                    if c["type"] == "PodScheduled" and c.get("reason") == "Unschedulable":
                        return c.get("message", "no room")
            self.sleep(0.05)
        return "no place found in time"

    # ------------------------------------------------------------------------------------ a deploy
    def round(self) -> None:
        for ns in self.namespaces:
            try:
                for cron in self.api("GET", f"/apis/batch/v1/namespaces/{ns}/cronjobs?labelSelector={TITLE}")["items"]:
                    self.publish(ns, cron)
            except Exception as e:  # the API may be restarting: say so and go on
                print(f"{ns}: {type(e).__name__}: {e}", file=sys.stderr)

    def publish(self, ns: str, cron: dict) -> None:
        name, notes = cron["metadata"]["name"], cron["metadata"].get("annotations", {})
        spec = cron["spec"]["jobTemplate"]["spec"]
        if READY in notes and version(json.loads(notes[READY])) == version(spec):
            return
        v, image = version(spec), server_of(spec)["image"]
        labels = {"nexin.io/publish": f"{name}-{v}"}
        found = self.api("GET", self.jobs(ns) + f"?labelSelector=nexin.io/publish%3D{name}-{v}")["items"]
        jobs = {j["metadata"]["name"]: j for j in found}
        main = jobs.get(f"{name}-publish-{v}")
        if main is None:
            print(f"{ns}/{name}: publishing {image}")
            self.create(ns, self.job(f"{name}-publish-{v}", self.short(spec, json.loads(notes[PUBLISH])), labels))
            for node in self.workers():
                warm = self.short(spec, ["true"])
                warm["template"]["spec"]["nodeSelector"] = {"kubernetes.io/hostname": node}
                self.create(ns, self.job(f"{name}-warm-{v}-{node}"[:63], warm, labels))
            return
        age = self.clock() - _seconds(main["metadata"]["creationTimestamp"])
        ended = {c["type"] for c in main.get("status", {}).get("conditions", []) if c["status"] == "True"}
        path = f"/apis/batch/v1/namespaces/{ns}/cronjobs/{name}"
        if "Failed" in ended:
            if notes.get(FAILED_IMAGE) != image:
                print(f"{ns}/{name}: publishing {image} failed: new matches stay on the version before", file=sys.stderr)
                self.api("PATCH", path, {"metadata": {"annotations": {FAILED_IMAGE: image}}})
            if age > RETRY_SECONDS:
                self.api("DELETE", self.jobs(ns, main["metadata"]["name"]) + "?propagationPolicy=Background")
        elif "Complete" in ended:
            warming = [j for n, j in jobs.items() if "-warm-" in n and not j.get("status", {}).get("conditions")]
            if not warming or age > WARM_SECONDS:
                self.api("PATCH", path, {"metadata": {"annotations": {
                    READY: json.dumps(spec), READY_IMAGE: image, FAILED_IMAGE: None}}})
                print(f"{ns}/{name}: new matches use {image}")

    def short(self, spec: dict, command: list) -> dict:
        """The title's pod, running `command` instead of a server: same image, settings and network rules."""
        spec = json.loads(json.dumps(spec))
        pod, c = spec["template"]["spec"], server_of(spec)
        c["command"] = command
        for k in ("lifecycle", "livenessProbe", "readinessProbe", "startupProbe", "ports", "args"):
            c.pop(k, None)
        c["resources"] = {"requests": {"cpu": "20m", "memory": "64Mi"}, "limits": {"memory": "512Mi"}}
        c.setdefault("env", []).append({"name": "NEXIN_HEARTBEAT", "value": "0"})  # it is no server
        pod["terminationGracePeriodSeconds"] = 30
        return {**spec, "activeDeadlineSeconds": 240, "ttlSecondsAfterFinished": 300, "backoffLimit": 2}

    def workers(self) -> list:
        return [n["metadata"]["name"] for n in self.api("GET", "/api/v1/nodes?labelSelector=workload-type%3Dpi")["items"]
                if not n["spec"].get("unschedulable") and any(
                    c["type"] == "Ready" and c["status"] == "True" for c in n["status"]["conditions"])]


def _seconds(stamp: str) -> float:
    import calendar
    return calendar.timegm(time.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ"))


def kubernetes(method: str, path: str, body=None):
    with open(f"{SA}/token") as f:  # read each time: Kubernetes renews it
        headers = {"Authorization": f"Bearer {f.read().strip()}",
                   "Content-Type": "application/merge-patch+json" if method == "PATCH" else "application/json"}
    req = urllib.request.Request("https://kubernetes.default.svc" + path, method=method, headers=headers,
                                 data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req, timeout=10, context=ssl.create_default_context(cafile=f"{SA}/ca.crt")) as r:
        return json.load(r)


def handler(starter):
    class Handler(BaseHTTPRequestHandler):
        def answer(self, status: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self.answer(200 if self.path == "/healthz" else 404, {})

        def do_POST(self):
            title = "?"
            try:
                n = int(self.headers.get("Content-Length") or 0)
                if self.path != "/start" or not 0 < n < 1000:
                    return self.answer(404, {})
                title = str(json.loads(self.rfile.read(n))["title"])
                t0 = time.monotonic()
                start_id = starter.start(title)
                print(f"{title}: {start_id} has a place after {time.monotonic() - t0:.2f} s")
                self.answer(200, {"start_id": start_id})
            except Full as e:
                print(f"{title}: NO ROOM: {e}")
                self.answer(503, {"reason": "full"})
            except (KeyError, ValueError, TypeError):
                self.answer(404, {"reason": "no such title"})
            except Exception as e:
                print(f"{title}: {type(e).__name__}: {e}", file=sys.stderr)
                self.answer(500, {})

        def log_message(self, *a):
            pass
    return Handler


def main() -> None:
    starter = Starter(kubernetes, NAMESPACES)
    server = ThreadingHTTPServer(("0.0.0.0", 8080), handler(starter))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    while True:
        starter.round()
        with open("/tmp/alive", "w"):
            pass
        time.sleep(SECONDS)


if __name__ == "__main__":
    main()

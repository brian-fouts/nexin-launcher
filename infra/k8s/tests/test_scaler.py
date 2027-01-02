"""Tests for infra/k8s/fleet/scaler.py against a fake cluster. Run by test_k8s.sh, or: python3 infra/k8s/tests/test_scaler.py"""
import contextlib
import http.server
import io
import pathlib
import sys
import threading
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "fleet"))
import scaler  # noqa: E402

ROOM = {"room": True, "busy": False, "draining": False}
FULL = {"room": False, "busy": True, "draining": False}
DONE = {"room": False, "busy": False, "draining": True}
RESULT = {"room": False, "busy": True, "draining": True}  # over, people still on the result screen


class Cluster:
    """A Deployment: keeps `replicas` pods that aren't stopping, like Kubernetes does."""

    def __init__(self, *loads, spare=2, most=5):
        self.pods, self.replicas, self.n, self.scaled = {}, len(loads), 0, []
        for load in loads:
            self.start(load)
        self.fleet = scaler.Fleet({"namespace": "x", "deployment": "g", "port": 1, "spare": spare, "max": most}, self.api, self.ask)

    def start(self, load, ready=True):
        self.n += 1
        self.pods[f"p{self.n}"] = {"load": load, "ready": ready, "stopping": False}

    def ask(self, ip, port):
        return self.pods[ip]["load"]

    def api(self, method, path, body=None):
        if path.endswith("/scale"):
            if method == "PATCH":
                self.replicas = body["spec"]["replicas"]
                self.scaled.append(self.replicas)
            return {"spec": {"replicas": self.replicas}}
        if method == "DELETE":
            self.pods[path.rsplit("/", 1)[1]]["stopping"] = True
            return {}
        return {"items": [{"metadata": {"name": k, **({"deletionTimestamp": "x"} if p["stopping"] else {})},
                           "status": {"phase": "Running", "podIP": k, "conditions": [
                               {"type": "Ready", "status": str(p["ready"])}]}} for k, p in self.pods.items()]}

    def live(self):
        return {k: p for k, p in self.pods.items() if not p["stopping"]}

    def go(self, rounds=1):
        for _ in range(rounds):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.fleet.round()
            self.out = out.getvalue()
            while len(self.live()) < self.replicas:
                self.start(ROOM)
            for k in [k for k, p in self.live().items() if p["load"] == ROOM][:max(0, len(self.live()) - self.replicas)]:
                self.pods[k]["stopping"] = True
        return self


class ScalerTest(unittest.TestCase):
    def test_a_game_still_on_its_old_version_is_one_server(self):
        """2027-01-02: Hold'em's settings went live before its new version; the autoscaler made 8 servers of the old one."""
        old = scaler.NOT_A_FLEET
        self.assertEqual(Cluster(old).go(5).scaled, [])
        self.assertEqual(Cluster(old, old, old).go(5).scaled, [1])
        c = Cluster(old)
        c.start(None, ready=False)  # its new version is starting beside it
        self.assertEqual(c.go(5).scaled, [])
        c.pods["p2"] = {"load": ROOM, "ready": True, "stopping": False}  # and answers: from now on it is a fleet
        self.assertEqual(c.go().scaled, [2])

    def test_only_a_404_means_old(self):
        class Answer(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_error(int(code[0]))

            def log_message(self, *a):
                pass
        code = [404]
        srv = http.server.HTTPServer(("127.0.0.1", 0), Answer)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            self.assertIs(scaler.ask_server("127.0.0.1", srv.server_port), scaler.NOT_A_FLEET)
            code[0] = 500  # may hold a game: full, as before
            self.assertIsNone(scaler.ask_server("127.0.0.1", srv.server_port))
        finally:
            srv.shutdown()
            srv.server_close()

    def test_a_server_that_fills_up_brings_another(self):
        c = Cluster(ROOM, ROOM).go(5)
        self.assertEqual(c.scaled, [])  # enough room: nothing to do
        c.pods["p1"]["load"] = FULL
        c.go()
        self.assertEqual(c.scaled, [3])

    def test_a_finished_server_is_removed_and_the_running_one_never(self):
        c = Cluster(ROOM, ROOM, FULL, DONE).go(10)
        self.assertTrue(c.pods["p4"]["stopping"])
        self.assertFalse(c.pods["p3"]["stopping"])
        self.assertEqual(sorted(p["load"]["room"] for p in c.live().values()), [False, True, True])

    def test_people_on_the_result_screen_are_left_alone(self):
        self.assertFalse(Cluster(ROOM, ROOM, RESULT).go(10).pods["p3"]["stopping"])

    def test_never_more_than_the_maximum_and_it_says_so(self):
        c = Cluster(*[FULL] * 5).go(5)
        self.assertEqual(c.scaled, [])
        c = Cluster(*[FULL] * 5).go()
        self.assertIn("NO ROOM and at the maximum of 5", c.out)

    def test_an_update_does_not_count_the_old_servers(self):
        c = Cluster(ROOM, ROOM, FULL, FULL)
        c.pods["p3"]["stopping"] = c.pods["p4"]["stopping"] = True  # draining, their games go on
        c.go(5)
        self.assertEqual((c.replicas, len(c.live())), (2, 2))
        self.assertEqual([c.pods[k]["load"] for k in ("p3", "p4")], [FULL, FULL])

    def test_a_silent_server_may_hold_a_game(self):
        c = Cluster(ROOM, ROOM, None).go(10)
        self.assertFalse(c.pods["p3"]["stopping"])
        self.assertEqual(c.replicas, 3)

    def test_one_quiet_moment_removes_nothing(self):
        c = Cluster(ROOM, ROOM, ROOM).go(2)
        self.assertEqual(c.scaled, [])
        self.assertEqual(c.go(1).scaled, [2])

    def test_a_starting_server_is_not_ordered_twice(self):
        c = Cluster(ROOM, FULL)
        c.replicas = 3
        c.start(ROOM, ready=False)
        self.assertEqual(c.go(3).scaled, [])


if __name__ == "__main__":
    unittest.main()

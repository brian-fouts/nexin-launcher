"""The starter (infra/k8s/fleet/starter.py) against a pretend Kubernetes. Run: python3 infra/k8s/tests/test_starter.py"""
import copy
import io
import json
import pathlib
import sys
import unittest
import urllib.error
from contextlib import redirect_stderr, redirect_stdout

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "fleet"))
import starter as st  # noqa: E402

SPEC = {"backoffLimit": 0, "ttlSecondsAfterFinished": 120, "template": {"metadata": {"labels": {"app": "game-backend"}}, "spec": {
    "restartPolicy": "Never", "nodeSelector": {"workload-type": "pi"}, "terminationGracePeriodSeconds": 604800,
    "containers": [{"name": "game-backend", "image": "x/checkers:1", "env": [{"name": "A", "value": "1"}],
                    "lifecycle": {"preStop": {}}, "livenessProbe": {}, "ports": [{"containerPort": 8001}],
                    "resources": {"requests": {"cpu": "100m", "memory": "128Mi"}}}]}}}


class Cluster:
    def __init__(self):
        self.t = 1_800_000_000.0
        self.crons = {"game-backend": {"metadata": {"name": "game-backend", "labels": {"nexin.io/title": "true"},
                                                    "annotations": {"nexin.io/publish": '["sh", "-c", "go"]'}},
                                       "spec": {"suspend": True, "jobTemplate": {"spec": copy.deepcopy(SPEC)}}}}
        self.jobs, self.condition = {}, {"type": "PodScheduled", "status": "True"}
        self.nodes = ["n1", "n2"]
        self.busy = []  # pods of matches

    def api(self, method, path, body=None):
        path, _, query = path.partition("?")
        kind = path.split("/")[-1] if path.split("/")[-1] in ("jobs", "pods", "cronjobs", "nodes") else path.split("/")[-2]
        name = path.split("/")[-1]
        if kind == "nodes":
            return {"items": [{"metadata": {"name": n}, "spec": {"unschedulable": n == "off"},
                               "status": {"conditions": [{"type": "Ready", "status": "True"}]}} for n in self.nodes]}
        if kind == "cronjobs":
            if method == "PATCH":
                notes = self.crons[name]["metadata"]["annotations"]
                for k, v in body["metadata"]["annotations"].items():
                    notes.pop(k, None) if v is None else notes.update({k: v})
                return {}
            if name == "cronjobs":
                return {"items": copy.deepcopy(list(self.crons.values()))}
            if name not in self.crons:
                raise urllib.error.HTTPError(path, 404, "", {}, None)
            return copy.deepcopy(self.crons[name])
        if kind == "pods":
            if "job-name" in query:
                return {"items": [{"status": {"conditions": [self.condition] if self.condition else []}}]}
            return {"items": self.busy}
        if method == "POST":
            if body["metadata"]["name"] in self.jobs:
                raise urllib.error.HTTPError(path, 409, "", {}, None)
            import time
            self.jobs[body["metadata"]["name"]] = {**copy.deepcopy(body), "status": {}}
            self.jobs[body["metadata"]["name"]]["metadata"]["creationTimestamp"] = time.strftime(
                "%Y-%m-%dT%H:%M:%SZ", time.gmtime(self.t))
        elif method == "DELETE":
            self.jobs.pop(name)
        else:
            label = query.split("%3D")[-1]
            return {"items": [j for j in self.jobs.values() if j["metadata"]["labels"].get("nexin.io/publish") == label]}
        return {}

    def end(self, part, how="Complete"):
        for n, j in self.jobs.items():
            if part in n:
                j["status"] = {"conditions": [{"type": how, "status": "True"}]}


class Base(unittest.TestCase):
    def setUp(self):
        self.k = Cluster()
        self.s = st.Starter(self.k.api, ["checkers"], clock=lambda: self.k.t, sleep=self.sleep)
        self.out = io.StringIO()

    def sleep(self, s):
        self.k.t += s

    def round(self):
        with redirect_stdout(self.out), redirect_stderr(self.out):
            self.s.round()

    def notes(self):
        return self.k.crons["game-backend"]["metadata"]["annotations"]

    def publish(self):
        self.round()
        self.k.end("-publish-")
        self.k.end("-warm-")
        self.round()
        self.k.jobs.clear()

    def deploy(self, image):
        st.server_of(self.k.crons["game-backend"]["spec"]["jobTemplate"]["spec"])["image"] = image


class Publish(Base):
    def test_a_new_version_is_announced_and_downloaded_everywhere_before_matches_use_it(self):
        self.round()
        self.assertEqual(sorted(n.split("-")[2] for n in self.k.jobs), ["publish", "warm", "warm"])
        main = next(j for n, j in self.k.jobs.items() if "-publish-" in n)["spec"]
        c = main["template"]["spec"]["containers"][0]
        self.assertEqual(c["command"], ["sh", "-c", "go"])
        self.assertIn({"name": "NEXIN_HEARTBEAT", "value": "0"}, c["env"])
        self.assertFalse({"lifecycle", "livenessProbe", "ports"} & set(c))
        self.assertEqual(main["template"]["spec"]["terminationGracePeriodSeconds"], 30)
        self.assertEqual({j["spec"]["template"]["spec"]["nodeSelector"].get("kubernetes.io/hostname")
                          for n, j in self.k.jobs.items() if "-warm-" in n}, {"n1", "n2"})
        self.k.end("-publish-")
        self.round()
        self.assertNotIn(st.READY, self.notes())  # a Pi is still downloading
        self.k.end("-warm-")
        self.round()
        self.assertEqual(self.notes()[st.READY_IMAGE], "x/checkers:1")
        self.assertEqual(json.loads(self.notes()[st.READY]), SPEC)
        before = len(self.k.jobs)
        self.round()
        self.assertEqual(len(self.k.jobs), before)

    def test_a_slow_pi_does_not_hold_up_the_update(self):
        self.round()
        self.k.end("-publish-")
        self.k.t += st.WARM_SECONDS + 1
        self.round()
        self.assertEqual(self.notes()[st.READY_IMAGE], "x/checkers:1")

    def test_a_cordoned_pi_is_skipped(self):
        self.k.nodes.append("off")
        self.round()
        self.assertEqual(len(self.k.jobs), 3)

    def test_a_version_that_fails_never_gets_a_match_and_is_tried_again(self):
        self.publish()
        self.deploy("x/checkers:2")
        self.round()
        self.k.end("-publish-", "Failed")
        self.round()
        self.assertEqual((self.notes()[st.READY_IMAGE], self.notes()[st.FAILED_IMAGE]), ("x/checkers:1", "x/checkers:2"))
        job = self.s.start("checkers/game-backend")
        self.assertEqual(st.server_of(self.k.jobs[job]["spec"])["image"], "x/checkers:1")
        self.k.t += st.RETRY_SECONDS + 1
        self.round()
        self.assertFalse([n for n in self.k.jobs if "-publish-" in n])
        self.round()
        self.k.end("-publish-")
        self.k.end("-warm-")
        self.round()
        self.assertEqual(self.notes()[st.READY_IMAGE], "x/checkers:2")
        self.assertNotIn(st.FAILED_IMAGE, self.notes())

    def test_other_settings_are_a_new_version_too(self):
        self.publish()
        st.server_of(self.k.crons["game-backend"]["spec"]["jobTemplate"]["spec"])["env"][0]["value"] = "2"
        self.round()
        self.assertTrue(self.k.jobs)


class Start(Base):
    def setUp(self):
        super().setUp()
        self.publish()

    def test_a_match_gets_its_own_server_that_knows_its_start(self):
        a, b = self.s.start("checkers/game-backend"), self.s.start("checkers/game-backend")
        self.assertNotEqual(a, b)
        job = self.k.jobs[a]
        self.assertIn({"name": "NEXIN_START_ID", "value": a}, st.server_of(job["spec"])["env"])
        self.assertEqual(job["spec"]["template"]["metadata"]["labels"], {"app": "game-backend", "nexin.io/match": "true"})
        self.assertEqual(job["spec"]["backoffLimit"], 0)

    def test_one_image_with_several_games(self):
        job = self.k.jobs[self.s.start("checkers/game-backend/chonk-sticks")]
        self.assertIn({"name": "NEXIN_GAME", "value": "chonk-sticks"}, st.server_of(job["spec"])["env"])
        same = st.cpu(job["spec"]["template"]["spec"])
        self.k.crons["game-backend"]["metadata"]["annotations"][st.GAMES_CPU] = '{"nexin-tanks": "200m"}'
        tanks, other = (self.k.jobs[self.s.start(f"checkers/game-backend/{g}")] for g in ("nexin-tanks", "chonk-sticks"))
        self.assertEqual([st.cpu(j["spec"]["template"]["spec"]) for j in (tanks, other)], [200, same])

    def test_an_update_leaves_running_matches_alone(self):
        job = self.s.start("checkers/game-backend")
        self.deploy("x/checkers:2")
        self.publish_keeping()
        self.assertEqual(st.server_of(self.k.jobs[job]["spec"])["image"], "x/checkers:1")
        self.assertEqual(st.server_of(self.k.jobs[self.s.start("checkers/game-backend")]["spec"])["image"], "x/checkers:2")

    def publish_keeping(self):
        self.round()
        self.k.end("-publish-")
        self.k.end("-warm-")
        self.round()

    def test_no_room_takes_the_job_back(self):
        self.k.condition = {"type": "PodScheduled", "status": "False", "reason": "Unschedulable", "message": "0/4 nodes"}
        with self.assertRaises(st.Full):
            self.s.start("checkers/game-backend")
        self.assertEqual(self.k.jobs, {})
        self.k.condition = None
        with self.assertRaises(st.Full):
            self.s.start("checkers/game-backend")
        self.assertEqual(self.k.jobs, {})

    def test_matches_never_take_the_room_of_the_launcher(self):
        one = {"status": {"phase": "Running"}, "spec": SPEC["template"]["spec"]}
        over = {"status": {"phase": "Succeeded"}, "spec": SPEC["template"]["spec"]}
        self.k.busy = [one] * (st.CPU_BUDGET // 100 - 1) + [over] * 50
        self.s.start("checkers/game-backend")
        self.k.busy.append(one)
        with self.assertRaises(st.Full):
            self.s.start("checkers/game-backend")

    def test_only_published_titles_start(self):
        self.k.crons["other"] = {"metadata": {"name": "other", "labels": {}, "annotations": {}}, "spec": {}}
        for title in ("kube-system/x", "checkers/other", "checkers/nope", "checkers/a/b/c"):
            with self.assertRaises(KeyError):
                self.s.start(title)
        with self.assertRaises(ValueError):
            self.s.start("checkers")


class Http(Base):
    def ask(self, body, path="/start"):
        import threading
        import urllib.request
        server = st.ThreadingHTTPServer(("127.0.0.1", 0), st.handler(self.s))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with redirect_stdout(self.out), redirect_stderr(self.out):
                with urllib.request.urlopen(f"http://127.0.0.1:{server.server_port}{path}", data=body, timeout=5) as r:
                    return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, None
        finally:
            server.shutdown()
            server.server_close()

    def test_answers(self):
        self.publish()
        status, body = self.ask(b'{"title": "checkers/game-backend"}')
        self.assertEqual((status, body["start_id"] in self.k.jobs), (200, True))
        for bad in (b"{}", b"[]", b"no", b'{"title": "checkers"}', b'{"title": "x/y"}', b'{"title": "checkers/nope"}'):
            self.assertEqual(self.ask(bad)[0], 404, bad)
        self.assertEqual(self.ask(b'{"title": "x"}', "/other")[0], 404)
        self.k.condition = None
        self.assertEqual(self.ask(b'{"title": "checkers/game-backend"}')[0], 503)


if __name__ == "__main__":
    unittest.main()

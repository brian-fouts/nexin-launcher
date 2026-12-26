#!/usr/bin/env python3
"""scripts/vuln-check.py without a cluster or internet: python3 scripts/tests/test_vuln_check.py"""
import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location("vc", pathlib.Path(__file__).resolve().parents[1] / "vuln-check.py")
vc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vc)

CLUSTER = """@@k3s v1.37.2+k3s1
@@image reg/x/checkers-backend:abc
eco Debian:13
os openssl 3.5.9-1
py Django 5.2.20
asks Python 3.12.16
reach router,WORKS
@@image postgres:17-alpine
eco Alpine:v3.24
os musl 1.2.6-r2
asks postgres (PostgreSQL) 17.12
@@image reg/x/checkers-frontend:abc
asks nginx version: nginx/1.31.11
"""


class VulnCheck(unittest.TestCase):
    def test_reads_what_really_runs(self):
        k3s, images, asked, reach = vc.parse_cluster(CLUSTER)
        self.assertEqual(k3s, "v1.37.2+k3s1")
        self.assertEqual(images["reg/x/checkers-backend:abc"],
                         [("Debian:13", "openssl", "3.5.9-1"), ("PyPI", "Django", "5.2.20")])
        self.assertEqual(images["postgres:17-alpine"], [("Alpine:v3.24", "musl", "1.2.6-r2")])
        self.assertEqual(asked, {("python", "3.12.16"), ("postgres", "17.12"), ("nginx", "1.31.11")})
        self.assertEqual(reach, {"reg/x/checkers-backend:abc": ["router", "WORKS"]})

    def test_newest_patch_stays_in_the_line_and_skips_prereleases(self):
        tags = ["v3.7.9", "v3.7.23", "v3.8.3", "v3.7.24-rc.1", "junk"]
        self.assertEqual(vc.newest_patch("v3.7.13", tags), "v3.7.23")
        self.assertIsNone(vc.newest_patch("v3.7.23", tags))
        self.assertEqual(vc.newest("v3.7.23", tags), "v3.8.3")
        self.assertIsNone(vc.newest("v3.8.3", tags))

    def test_the_build_pipelines_images_are_checked_too(self):
        plan = (vc.ROOT / "scripts/ci/plan.sh").read_text()
        self.assertEqual({"docker", "alpine/k8s"}, {name for name, _ in vc.pipeline_images(plan)})
        self.assertEqual({("alpine/k8s", "1.31.4")}, vc.pipeline_images('D="${D:-alpine/k8s:1.31.4}"'))

    def test_version_spellings(self):
        self.assertEqual(vc.newest_patch("v1.37.2+k3s1", ["v1.37.4+k3s1", "v1.38.0-rc3+k3s1"]), "v1.37.4+k3s1")
        self.assertEqual(vc.newest_patch("17.12", ["REL_17_13", "REL_19_0", "REL_19_BETA1"]), "REL_17_13")
        self.assertEqual(vc.newest("17.12", ["REL_17_13", "REL_19_0"]), "REL_19_0")
        self.assertEqual(vc.newest_patch("29.10.1-dind", ["docker-v29.10.2"]), "docker-v29.10.2")

    def test_only_holes_somebody_fixed_for_this_system(self):
        vuln = {"affected": [
            {"package": {"ecosystem": "Alpine:v3.23", "name": "musl"}, "ranges": [{"events": [{"fixed": "9"}]}]},
            {"package": {"ecosystem": "Alpine:v3.24", "name": "musl"},
             "ranges": [{"events": [{"introduced": "0"}, {"fixed": "1.2.6-r3"}]}]}]}
        self.assertEqual(vc.fixed_in(vuln, "Alpine:v3.24", "musl"), ["1.2.6-r3"])
        self.assertEqual(vc.fixed_in(vuln, "Debian:13", "musl"), [])

    def test_npm_lock(self):
        lock = {"packages": {"": {"version": "0"}, "node_modules/a": {"version": "1.0.0"},
                             "node_modules/a/node_modules/@b/c": {"version": "2.0.0"}}}
        self.assertEqual(vc.npm_packages(lock), [("npm", "@b/c", "2.0.0"), ("npm", "a", "1.0.0")])

    def test_proxy_goes_through_a_worker_and_standby_nodes_are_left_out(self):
        table = ("# name lan role wg user\nm 1.1.1.1 server 10.0.0.1 o\nw1 1.1.1.2 worker 10.0.0.2 pi\n"
                 "w2 1.1.1.3 standby 10.0.0.3 pi\nproxy [2600::1] proxy 10.0.0.9 admin\n")
        self.assertEqual(vc.nodes(table), [("m", "o@1.1.1.1", "server", ""), ("w1", "pi@1.1.1.2", "worker", ""),
                                           ("proxy", "admin@10.0.0.9", "proxy", "pi@1.1.1.2")])


if __name__ == "__main__":
    unittest.main()

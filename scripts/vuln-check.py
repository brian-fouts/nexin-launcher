#!/usr/bin/env python3
"""What do we run that has a known hole, or has fallen behind? (owner 2026-12-26; docs/vulnerabilities.md)

Lists what is really installed, not what a tag promises: OS and Python packages inside every running container, OS
packages on every node and the AWS proxy (HAProxy, WireGuard, the kernel), the websites' npm packages, and the versions
of Kubernetes, Postgres, Python, nginx, Grafana and the other third-party images. Three questions:
  TO PATCH   known holes that have a fix (public OSV database; only package names and versions are sent), waiting
             security updates, a newer patch release of the line we run, or a line its makers stopped fixing
  BEHIND     a newer version exists: move to it before the old one stops getting fixes
  NETWORK    a public app that can reach the home network or the internet (infra/k8s/network-policies.yaml)

Usage: scripts/vuln-check.py            exit 0: nothing to do, 1: to patch or a network limit is open, 2: a check could not run
Needs ssh to the nodes (infra/nodes/nodes.txt) and internet. Python standard library only: no scanner to trust.
Never run it in CircleCI: its logs are public."""
import concurrent.futures as cf
import json
import pathlib
import re
import subprocess
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OSV = "https://api.osv.dev/v1"

# image name -> (git repository, how its tags look). The newest tag with the same major.minor is the patch to run.
UPSTREAM = {
    "grafana/grafana": "https://github.com/grafana/grafana",
    "library/traefik": "https://github.com/traefik/traefik",
    "prom/prometheus": "https://github.com/prometheus/prometheus",
    "prom/node-exporter": "https://github.com/prometheus/node_exporter",
    "registry.k8s.io/kube-state-metrics/kube-state-metrics": "https://github.com/kubernetes/kube-state-metrics",
    "rancher/mirrored-coredns-coredns": "https://github.com/coredns/coredns",
    "rancher/mirrored-metrics-server": "https://github.com/kubernetes-sigs/metrics-server",
    "rancher/local-path-provisioner": "https://github.com/rancher/local-path-provisioner",
    "alpine": "https://github.com/alpinelinux/aports",  # the deploy job; its tools are installed fresh each time
    "k3s": "https://github.com/k3s-io/k3s",
    "amazon/aws-cli": "https://github.com/aws/aws-cli",
    "docker": "https://github.com/moby/moby",
    "postgres": "https://github.com/postgres/postgres",
    "python": "https://github.com/python/cpython",
    "nginx": "https://github.com/nginx/nginx",
    "ghcr.io/windtf/wireproxy": "https://github.com/windtf/wireproxy",  # Venue's VPN; no shell in the image
}

# lines whose makers stopped fixing them: image name -> oldest major still supported (docs.docker.com, endoflife.date)
OLDEST_SUPPORTED_MAJOR = {"docker": 29}

# Run in every public backend: what must stay out of reach, and one thing that must not (proves the test works)
REACH = '''
import socket, concurrent.futures as f
T = {"router": ("192.168.2.254", 80), "control plane ssh": ("192.168.2.40", 22), "node ssh": ("192.168.2.39", 22),
     "kubelet": ("10.100.0.12", 10250), "proxy ssh": ("10.100.0.2", 22), "Kubernetes API": ("10.43.0.1", 443),
     "internet": ("1.1.1.1", 443), "WORKS": ("10.43.0.10", 53)}
def t(i):
    try: socket.create_connection(i[1], 3).close(); return i[0]
    except OSError: return ""
def six():  # the node over IPv6 link-local, which network policies do not cover (infra/nodes/checks/harden.sh)
    try:
        mac = next(l.split()[3] for l in open("/proc/net/arp") if l.split()[0].endswith(".1"))
        b = [int(x, 16) for x in mac.split(":")]; b[0] ^= 2
        a = "fe80::%02x%02x:%02xff:fe%02x:%02x%02x" % tuple(b)
        s = socket.socket(socket.AF_INET6); s.settimeout(3); s.connect((a, 22, 0, socket.if_nametoindex("eth0")))
        return "node ssh over IPv6"
    except (OSError, StopIteration, ValueError): return ""
print("reach", ",".join(x for x in [*f.ThreadPoolExecutor(8).map(t, T.items()), six()] if x))
'''

# Run in a container's shell: one "kind name version" line per package.
INVENTORY = r'''
if command -v dpkg-query >/dev/null; then . /etc/os-release; echo "eco Debian:$VERSION_ID"
  dpkg-query -W -f='os ${source:Package} ${source:Version}\n' | sort -u
elif [ -f /lib/apk/db/installed ]; then echo "eco Alpine:v$(cut -d. -f1,2 /etc/alpine-release)"
  awk -F: '$1=="o"{o=$2} $1=="V"{v=$2} $0==""{print "os",o,v}' /lib/apk/db/installed | sort -u
fi
command -v python >/dev/null && python -c '
import importlib.metadata as m
for d in m.distributions(): print("py", d.metadata["Name"], d.version)' || true
'''

# On the server: every running container once per image, each inventory between markers.
CLUSTER = r'''
K="sudo k3s kubectl"
echo "@@k3s $($K version 2>/dev/null | awk '/Server/{print $3}')"
$K get pods -A --field-selector=status.phase=Running -o jsonpath='{range .items[*]}{.metadata.namespace}{" "}{.metadata.name}{range .spec.containers[*]}{" "}{.name}{"="}{.image}{end}{"\n"}{end}' |
awk '{for (i=3;i<=NF;i++) {split($i,a,"="); if (!seen[a[2]]++) print $1,$2,a[1],a[2]}}' |
while read -r ns pod c image; do
  echo "@@image $image"
  $K -n "$ns" exec "$pod" -c "$c" -- sh -c "$INV" < /dev/null 2>/dev/null
  case "$image" in
    *postgres*) echo "asks $($K -n "$ns" exec "$pod" -c "$c" -- postgres -V < /dev/null 2>/dev/null)" ;;
    *-frontend:*) echo "asks $($K -n "$ns" exec "$pod" -c "$c" -- nginx -v < /dev/null 2>&1)" ;;
    *-backend:*) echo "asks $($K -n "$ns" exec "$pod" -c "$c" -- python -V < /dev/null 2>/dev/null)"
      $K -n "$ns" exec "$pod" -c "$c" -- python -c "$REACH" < /dev/null 2>/dev/null ;;
  esac
done
'''
HOST = r'''sudo -n apt-get update -qq >/dev/null 2>&1 || echo "note package lists not refreshed"
. /etc/os-release; echo "eco Debian:$VERSION_ID"
apt-get -s dist-upgrade 2>/dev/null | awk '/^Inst/ && (/[Ss]ecurity/ || $2 ~ /^(linux-image|wireguard|haproxy)/){print "security",$2}'
[ -e /var/run/reboot-required ] && echo reboot; true'''


def ssh(target: str, script: str, jump="", timeout=240) -> str:
    r = subprocess.run(["ssh", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes", *(["-J", jump] if jump else []), target,
                        "bash", "-s"], input=script, capture_output=True, text=True, timeout=timeout)
    if r.returncode:
        raise RuntimeError(r.stderr.strip()[-200:] or f"ssh exit {r.returncode}")
    return r.stdout


def parse_cluster(text: str) -> tuple:
    """-> (k3s version, {image: [(ecosystem, name, version)]}, {(software, version)}, {image: [what it can reach]})"""
    k3s, images, now, eco, asked, reach, image = "", {}, None, None, set(), {}, ""
    for line in text.splitlines():
        p = line.split()
        if line.startswith("@@k3s"):
            k3s = p[1] if len(p) > 1 else ""
        elif line.startswith("@@image"):
            image = p[1]
            now, eco = images.setdefault(image, []), None
        elif p[:1] == ["asks"]:
            m = re.search(r"(postgres|Python|nginx)\D*([0-9.]+)", line)
            if m:
                asked.add((m[1].lower(), m[2]))
        elif p[:1] == ["reach"]:
            reach[image] = [x for x in line[6:].split(",") if x]
        elif p[:1] == ["eco"]:
            eco = p[1]
        elif now is not None and len(p) == 3 and p[0] == "os" and eco:
            now.append((eco, p[1], p[2]))
        elif now is not None and len(p) == 3 and p[0] == "py":
            now.append(("PyPI", p[1], p[2]))
    return k3s, images, asked, reach


def pipeline_images(plan: str) -> set:
    """scripts/ci/plan.sh -> {(image, tag)}: they run only during a build or deploy, so the cluster rarely shows them."""
    return {split_image(i) for i in re.findall(r":-([a-z][\w./-]*:\d[\w.-]*)\}", plan)}


def version_key(tag: str):
    """v3.7.13 / 1.14.7 / v1.37.2+k3s1 -> comparable tuple; None for pre-releases and anything else."""
    tag = re.sub(r"^(docker-|release-)|-(dind|cli|alpine)$", "", tag)
    m = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)(?:\+k3s(\d+))?", tag)
    if m:
        return tuple(int(x or 0) for x in m.groups())
    m = re.fullmatch(r"(?:REL_)?(\d+)[._](\d+)", tag)  # Postgres: major.patch
    return (int(m[1]), 0, int(m[2]), 0) if m else None


def newest_patch(current: str, tags: list):
    """The newest tag in the same major.minor line, when it is newer than the one we run."""
    cur = version_key(current)
    if not cur:
        return None
    line = [(version_key(t), t) for t in tags if version_key(t) and version_key(t)[:2] == cur[:2]]
    best = max(line, default=None)
    return best[1] if best and best[0] > cur else None


def newest(current: str, tags: list):
    """The newest release of all, when it is a newer line than ours."""
    cur, best = version_key(current), max(((version_key(t), t) for t in tags if version_key(t)), default=None)
    return best[1] if cur and best and best[0][:2] > cur[:2] else None


def npm_packages(lock: dict) -> list:
    """Everything a package-lock.json installs: [("npm", name, version)]"""
    return sorted({("npm", v.get("name") or path.rsplit("node_modules/", 1)[1], v["version"])
                   for path, v in lock.get("packages", {}).items() if "node_modules/" in path and v.get("version")})


def direct_latest(kind: str, name: str) -> str:
    url = f"https://pypi.org/pypi/{name}/json" if kind == "PyPI" else f"https://registry.npmjs.org/{name}/latest"
    with urllib.request.urlopen(url, timeout=30) as r:
        d = json.load(r)
    return d["info"]["version"] if kind == "PyPI" else d["version"]


def direct_packages(images: dict) -> dict:
    """What we chose ourselves (not what that pulls in): {(kind, name, version): {where}}"""
    out = {}
    for req in ROOT.glob("*-backend/requirements.txt"):
        names = {re.split(r"[><=\[; ]", line)[0].lower() for line in req.read_text().splitlines() if line[:1].isalpha()}
        repo = req.parent.name.replace("game-backend", "checkers-backend")
        for image, pkgs in images.items():
            if f"/{repo}:" in image:
                for eco, n, v in pkgs:
                    if eco == "PyPI" and n.lower() in names:
                        out.setdefault(("PyPI", n, v), set()).add(repo)
    for f in ROOT.glob("*-frontend/package.json"):
        pkg, lock = json.loads(f.read_text()), json.loads(f.with_name("package-lock.json").read_text())
        for n, spec in {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}.items():
            v = lock["packages"].get(f"node_modules/{n}", {}).get("version")
            if v and "://" not in spec:
                out.setdefault(("npm", n, v), set()).add(f.parent.name)
    return out


def split_image(image: str) -> tuple:
    name, _, tag = image.partition("@")[0].rpartition(":")
    return name.removeprefix("docker.io/"), tag


def remote_tags(repo: str) -> list:
    r = subprocess.run(["git", "ls-remote", "--tags", "--refs", repo], capture_output=True, text=True, timeout=90)
    if r.returncode:
        raise RuntimeError(f"no tags from {repo}")
    return [line.rsplit("refs/tags/", 1)[1] for line in r.stdout.splitlines() if "refs/tags/" in line]


def post(path: str, body: dict) -> dict:
    req = urllib.request.Request(f"{OSV}/{path}", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def get(path: str) -> dict:
    with urllib.request.urlopen(f"{OSV}/{path}", timeout=60) as r:
        return json.load(r)


def fixed_in(vuln: dict, eco: str, name: str) -> list:
    """Versions that fix it for this package, or [] when nobody has fixed it yet."""
    out = []
    for a in vuln.get("affected", []):
        p = a.get("package", {})
        if p.get("ecosystem", "").split(":")[0] == eco.split(":")[0] and p.get("name", "").lower() == name.lower() \
                and (":" not in eco or p["ecosystem"] == eco):
            out += [e["fixed"] for r in a.get("ranges", []) if r.get("type") != "GIT" for e in r.get("events", [])
                    if "fixed" in e]
    return sorted(set(out))


def lookup(packages: list) -> dict:
    """{(ecosystem, name, version): [(id, fixed versions)]}, only holes that have a fix."""
    found = {}
    for i in range(0, len(packages), 500):
        part = packages[i:i + 500]
        res = post("querybatch", {"queries": [{"package": {"ecosystem": e, "name": n}, "version": v}
                                              for e, n, v in part]})["results"]
        for pkg, r in zip(part, res):
            if r.get("vulns"):
                found[pkg] = [v["id"] for v in r["vulns"]]
    ids = sorted({i for v in found.values() for i in v})
    with cf.ThreadPoolExecutor(12) as ex:
        detail = dict(zip(ids, ex.map(lambda i: get(f"vulns/{i}"), ids)))
    out = {}
    for (e, n, v), vs in found.items():
        hits = [(i, fixed_in(detail[i], e, n)) for i in vs if not detail[i].get("withdrawn")]
        hits = [(i, f) for i, f in hits if f]
        if hits:
            out[(e, n, v)] = hits
    return out


def nodes(text: str) -> list:
    """nodes.txt -> [(name, ssh target, role, jump host)]"""
    rows = [line.split() for line in text.splitlines() if line.strip() and not line.startswith("#")]
    jump = next((f"{r[4]}@{r[1]}" for r in rows if r[2] == "worker"), "")
    # the proxy's ssh listens on WireGuard only: go through a worker. Standby nodes are switched off.
    return [(r[0], f"{r[4]}@{r[3]}" if r[2] == "proxy" else f"{r[4]}@{r[1]}", r[2], jump if r[2] == "proxy" else "")
            for r in rows if r[2] != "standby"]


def main() -> int:
    todo, behind, network, broken = [], [], [], []
    hosts = nodes((ROOT / "infra/nodes/nodes.txt").read_text())
    server = next(h[1] for h in hosts if h[2] == "server")
    prelude = "".join(f"{k}=$(cat <<'{k}_END'\n{v}\n{k}_END\n)\n" for k, v in (("INV", INVENTORY), ("REACH", REACH)))
    with cf.ThreadPoolExecutor(16) as ex:
        cluster = ex.submit(ssh, server, prelude + CLUSTER)
        host_jobs = {h[0]: ex.submit(ssh, h[1], HOST, h[3]) for h in hosts}
        tag_jobs = {name: ex.submit(remote_tags, repo) for name, repo in UPSTREAM.items()}
        k3s, images, asked, reach = "", {}, set(), {}
        try:
            k3s, images, asked, reach = parse_cluster(cluster.result())
        except Exception as e:
            broken.append(f"cluster: {e}")
        for name, job in host_jobs.items():
            try:
                lines = job.result().splitlines()
                pk = [line.split()[1] for line in lines if line.startswith("security ")]
                if pk:
                    todo.append(f"node {name}: {len(pk)} updates ({', '.join(pk[:8])}{' ...' if len(pk) > 8 else ''})")
                if "reboot" in lines:
                    todo.append(f"node {name}: needs a reboot to finish an update")
                broken += [f"node {name}: {line[5:]}" for line in lines if line.startswith("note ")]
            except Exception as e:
                broken.append(f"node {name}: {e}")
        running = {("k3s", k3s)} | asked | {split_image(i) for i in images}
        running |= pipeline_images((ROOT / "scripts/ci/plan.sh").read_text())
        for name, tag in sorted(running):
            name = name.removeprefix("library/") if name not in UPSTREAM else name
            major = re.match(r"v?(\d+)", tag)
            if name in OLDEST_SUPPORTED_MAJOR and major and int(major[1]) < OLDEST_SUPPORTED_MAJOR[name]:
                todo.append(f"{name} {tag}: no longer supported, go to {OLDEST_SUPPORTED_MAJOR[name]}")
            if name in tag_jobs and version_key(tag):
                try:
                    tags = tag_jobs[name].result()
                    if newest_patch(tag, tags):
                        todo.append(f"{name} {tag}: newer patch {newest_patch(tag, tags)}")
                    if newest(tag, tags):
                        behind.append(f"{name} {tag}: newest is {newest(tag, tags)}")
                except Exception as e:
                    broken.append(f"{name}: {e}")
        direct = direct_packages(images)
        latest = {k: ex.submit(direct_latest, k[0], k[1]) for k in direct}
        for (kind, name, version), where in sorted(direct.items()):
            try:
                new = latest[(kind, name, version)].result()
                if new != version:
                    behind.append(f"{kind} {name} {version}: newest is {new}; in {', '.join(sorted(where))}")
            except Exception as e:
                broken.append(f"{kind} {name}: {e}")
    where = {}
    for image, pkgs in images.items():
        name = split_image(image)[0].rsplit("/", 1)[-1]
        for p in pkgs:
            where.setdefault(p, set()).add(name)
        if not pkgs and split_image(image)[0] not in UPSTREAM:
            broken.append(f"image {name}: nothing listed, no shell and not in UPSTREAM")
    for f in ROOT.glob("*-frontend/package-lock.json"):
        for p in npm_packages(json.loads(f.read_text())):
            where.setdefault(p, set()).add(f.parent.name)
    try:
        for (eco, name, version), hits in sorted(lookup(sorted(where)).items()):
            fixes = sorted({f for _, fs in hits for f in fs})
            todo.append(f"{eco} {name} {version}: {len(hits)} known ({', '.join(i for i, _ in hits[:4])}), fixed in "
                        f"{', '.join(fixes[-3:])}; in {', '.join(sorted(where[(eco, name, version)]))}")
    except Exception as e:
        broken.append(f"OSV: {e}")
    for image, got in sorted(reach.items()):
        name = split_image(image)[0].rsplit("/", 1)[-1]
        if "WORKS" not in got:
            broken.append(f"network test in {name}: it reached nothing at all, so it proves nothing")
        if set(got) - {"WORKS"}:
            network.append(f"{name} can reach: {', '.join(x for x in got if x != 'WORKS')}")
    print(f"checked {len(images)} images, {len(where)} packages, {len(hosts)} machines, k3s {k3s}, "
          f"network limits of {len(reach)} public apps")
    for title, rows in (("TO PATCH", todo), ("NETWORK", network), ("BEHIND", behind), ("COULD NOT CHECK", broken)):
        if rows:
            print(f"\n{title}")
            print("\n".join(f"- {r}" for r in rows))
    return 1 if todo or network else 2 if broken else 0


if __name__ == "__main__":
    sys.exit(main())

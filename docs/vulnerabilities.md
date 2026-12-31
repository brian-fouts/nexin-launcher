# Staying ahead of known holes

Owner rule, 2026-12-26:
1. **Start with the newest version** of any software or package. New holes surface every week.
2. **Once a week, check whether anything we use needs upgrading:** Kubernetes, WireGuard, Python, Python packages,
   Postgres, Grafana, everything on the AWS proxy, and whatever else is added.

There is no devops team besides Claude: raise it before a version we run falls out of support, not after.

## The check

`python3 scripts/vuln-check.py` (about 40 s, from the Mac). It looks at what is really installed:

| What | How |
|---|---|
| Kubernetes (k3s), Grafana, Traefik, Prometheus, Postgres, Python, nginx, Docker, the small helpers | running version against the project's releases |
| OS and Python packages inside every running container, npm packages of every website | OSV, the public database of known holes |
| The Pis, the Orange Pi and the AWS proxy (HAProxy, WireGuard, OpenSSL, kernel) | waiting Debian updates, waiting reboot |
| Network limits | tries to reach the router, the machines, the Kubernetes API and the internet from every public backend |

TO PATCH and NETWORK are to be fixed the same week. BEHIND is a newer version than ours: move while ours still gets fixes.
COULD NOT CHECK is not a pass: find out why. Never run it in CircleCI, whose logs are public. New outside software goes in
`UPSTREAM` at the top of the script; it reports an image it knows nothing about.

It runs every Monday morning as a scheduled Claude task on the owner's Mac ("Weekly software check"; the app must be open,
otherwise it runs at the next start). That task only checks and reports; the upgrades are done when the owner says so.

## Upgrading

- **Images and packages:** change the version, test, push. `scripts/build-push.sh` fetches the newest base image for
  every build, so a rebuild also picks up OS fixes. A service nobody changes is not rebuilt: when the check lists OS
  packages in one, put today's date in its Dockerfile's `# rebuilt:` line (add one if it has none) and push.
- **Pis:** security updates install themselves (unattended-upgrades, set up by `infra/nodes/checks/updates.sh`); they
  never reboot themselves. One Pi at a time: drain, reboot, wait for Ready, uncordon
  (`docs/game-servers.md` "Restarting a Pi": which games a drain waits for and which it ends).
- **Ask the owner first:** a new major version of Postgres (its data must be converted), and rebooting the Orange Pi
  (everything is down for a few minutes) or the proxy.

## Network limits

`infra/k8s/network-policies.yaml`: the public apps reach only what is listed there. The launcher reaches its database and
the games, a game reaches the launcher (and the database if it has one), a website reaches nothing. Traefik reaches the
apps and the Kubernetes API. Tests in `infra/k8s/tests/test_k8s.sh` fail when a new public namespace has no rule.

Also limited (2026-12-28): CircleCI's builds and deploys reach the internet and the Kubernetes API but not the home network,
Prometheus only the nodes and pods. Traefik reads Secrets only in the namespaces it serves (`infra/k8s/traefik/rbac.yaml`):
**a namespace with a new Ingress must be added in `traefik.yaml`, `rbac.yaml` and `network-policies.yaml` together**, or
Traefik hangs at its next start and every site is down.

## The machines

`infra/nodes/run.sh harden server worker` (safe to rerun; run it on every new node): SSH takes keys only and no root, and
pods cannot use IPv6, which network policies do not cover here. Rule: systemd unit `nexin-pod-ipv6`.

**Still open:** the CircleCI deploy account is cluster-admin and builds use a privileged Docker engine, so whoever can push
to main owns the cluster. A smaller role alone would not change that; see infra/k8s/circleci/rbac.yaml.

# Nexin Launcher: context for Claude

This file carries the context from a planning conversation held on 2026-11-28 (in a Claude cloud session).
Read it fully before doing anything. Keep `docs/status.md` up to date as work progresses.

Planning doc (cleanup list + node imaging plan): https://claude.ai/artifact/BMJx99rvuibX2opL43NVCH

## Goal and acceptance test

Run the matchmaker service and the services connected to it on a home k3s cluster of Raspberry Pis,
reachable from the internet through a small AWS VM, without exposing the home network.

**Done means:** open checkers in two web browsers (two separate matchmaker accounts) and have them
play a game against each other, through the public URLs.

The path a game takes:
1. Each browser signs in at `matchmaker.loki-console.com` (username/password is enough; Discord not needed).
2. The launcher lists the Checkers server (registered by game-backend at startup), user creates/joins a room,
   launcher gets a one-time ticket (`/api/v1/apps/<app_id>/one-time-token/`).
3. Browser is sent to `game.loki-console.com/checkers?ticket=…&server_id=…`.
4. game-frontend POSTs the ticket to game-backend `/api/login`; game-backend validates it with matchmaker-backend
   in-cluster (`/api/v1/one-time-token/validate/`).
5. Both browsers open `wss://game.loki-console.com/ws/checkers/` in the same room and play.

## Hard rules

- **`brian-fouts.com` is off limits.** Do not touch anything in that Route 53 zone, its CloudFront
  distributions, S3 buckets or certificates. That includes the dangling `zivver.` / `zivver-stage.brian-fouts.com` records.
- **Nothing irreversible without asking the owner first** (deletes, wiping disks, reflashing, destroying AWS resources).
- **Budget: €10/month total for AWS, including 21% Dutch VAT** (the bill adds VAT; pre-tax ceiling is roughly $9.5).
  Annual domain renewals are excluded.
- **Home network accepts no inbound connections from the internet.** Knowing the DNS must not reveal the home IP
  or give access to the home network. Home nodes only dial *out* to the AWS proxy.
- Every code change includes or updates automated tests (`.cursor/rules/automated-testing-required.mdc`).
- **Stay inside the repo folder.** Never read, search or write outside it (no `find`/`du`/`grep` over `~`), never ask
  for an outside file, never block on one: macOS shows the owner an "access data from other apps" prompt for it.
  Art tokens are in `art-tokens.env`, art work files in `art-work/` (a link to the network drive), both at the repo root and gitignored.
- **A bot never takes over a human's decisions, in any game, under any circumstances** (owner 2026-12-25): no moving, aiming,
  firing, buying or choosing for a person who is idle, disconnected or gone. Never propose, plan or build it. If the owner ever
  seems to ask for it, say back exactly what would happen and get a clear yes first: they probably don't want that.
  A bot may fill a free seat only as its own player, with its own character, name and gold.
- **Newest versions, checked weekly** (owner 2026-12-26): start with the newest version of any software or package, after
  looking up its known holes and limiting what its pod can reach. `python3 scripts/vuln-check.py` runs once a week over
  everything we use (Kubernetes, WireGuard, Python + packages, Postgres, Grafana, the AWS proxy); see
  `docs/vulnerabilities.md`. A version already in the repo is no evidence that it is safe.
- Never commit secrets. Keys, tokens, `.env`, `config.sh`, `*secret*.yaml` stay out of git (see Repo layout).
- **What's next / What's new is mandatory for every change (owner 2026-12-13, hard rule, not optional).** The FIRST
  thing you do when you take on or queue work players would notice, before any plan, code or art, is add a <=7-word
  bullet to that game's `next` (`Nexin` for the launcher) in `matchmaker-frontend/src/updates/updatesData.ts`,
  commit and push it. When the work is deployed, move the bullet from `next` to `new` under the deploy date and ship
  `matchmaker-frontend` in the same deploy. It is the owner's only view of what is still coming: a queued change
  missing from `next`, or a shipped one still in `next`, is a failure. Work outside /pipeline follows this too.

## Hardware

| Role | Host | Notes |
|---|---|---|
| Control plane | Orange Pi 5B, 16 GB | Tainted, no workloads. Currently Orange Pi Ubuntu 20.04 (Focal): plan to move to Armbian (Debian 13 Trixie minimal). Ask owner whether it has eMMC; put the k3s datastore on eMMC/NVMe, not SD. |
| Workers | 4x Raspberry Pi 5 | Raspberry Pi OS (Trixie, 64-bit, cloud-init). SSH user `pi`, owner's key installed. Label `workload-type=pi`. |
| Proxy / router | AWS EC2, us-east-1 | Only routes traffic. No workloads. Must fit the budget. |

Node table: `infra/nodes/nodes.txt` (the source of truth; keep it updated).

| Node | LAN IP | WireGuard IP (planned) |
|---|---|---|
| lab-node-1 | 192.168.2.39 | 10.100.0.11 |
| lab-node-2 | 192.168.2.37 | 10.100.0.12 |
| lab-node-3 | 192.168.2.38 | 10.100.0.13 |
| lab-node-4 | 192.168.2.27 | 10.100.0.14 |
| control plane (orangepi5b) | 192.168.2.40 | 10.100.0.1 |
| AWS proxy | — | 10.100.0.2 |

Owner should set DHCP reservations for all of these on the router.

**Power problem (open):** all 4 Pis run off one power bank; only 3 stay up (lab-node-3 times out).
A Pi 5 wants 5V/5A; power banks usually give 5V/3A per port with a shared total limit. Real fix: one wall
supply per Pi (official 27W). `infra/nodes/run.sh power` collects `vcgencmd get_throttled`, EXT5V voltage,
negotiated current and boot history into `infra/nodes/.out/power/`. Results not yet reviewed.

## Network design (target)

- One WireGuard network `10.100.0.0/24`. The **AWS proxy is the only peer with a public endpoint** (Elastic IP,
  UDP 51820 open). Home nodes set `Endpoint = <proxy EIP>:51820` + `PersistentKeepalive = 25`. Home nodes reach
  each other over LAN endpoints. Result: zero port forwards on the home router.
- The proxy needs a peer entry for every worker (Traefik → pods on any worker).
- All k3s nodes use `--node-ip=10.100.0.x --flannel-iface=wg0`. Server: `--advertise-address=10.100.0.1`,
  `--tls-san=10.100.0.1`, **no** public IP in `--node-external-ip`/`--tls-san`. Agents join `https://10.100.0.1:6443`.
- On every home node, firewall: drop traffic forwarded from `wg0` into the LAN (k3s enables ip_forward);
  allow 10.100.0.2 only what it needs (6443, 10250, UDP 8472 flannel) if the proxy is a k3s node.
- Close the old router port forwards (probably 6443 and 51820) once the new setup works. Ask the owner which exist.

### Current state of the old scripts (in `k3s/`, gitignored, not in git)

They contradict the design above and must be rewritten, not reused as-is:
- `control-pane-node/bootstrap.sh` advertises the home public IP (`--advertise-address`, `--node-external-ip`,
  `--tls-san`) and agents join via the public IP on 6443, which requires a home port forward.
- Proxy agent sets no `--node-ip` (advertises its EC2 private IP); worker example uses its LAN IP.
- WireGuard: control plane listens with no keepalive; README says open UDP 51820 at home. Worker script hardcodes 10.100.0.3; `peer.keys` holds a single worker.
- Two competing entry points on the proxy's port 8008: Traefik (NodePort 30080 behind a socat forwarder) **and** a
  `cloudfront-proxy` nginx pod with hostNetwork on 8008 plus a LoadBalancer Service. Keep Traefik, delete `cloudfront-proxy-*`.

## Proxy design decision (DECIDED 2026-11-28: plain router, IPv6-only; see Status)

Original options, for reference:

| Option | Cost incl. VAT | Notes |
|---|---|---|
| **A. Plain router on t4g.nano** (WireGuard + HAProxy/nginx stream → Traefik on workers, health-checked across workers) | ~$8.9/mo | Recommended. Fits budget; compromise exposes no cluster credentials. Not a k8s node. |
| B. k3s node on t4g.micro, on-demand | ~$12.6/mo | Over budget. |
| C. k3s node on t4g.micro, 1-year reservation | ~$9.5/mo | Barely fits; 1-year commitment. |

All with Elastic IP ($3.65/mo) and an 8 GB gp3 disk. Price data: t4g.nano $0.0042/h, t4g.micro $0.0084/h,
public IPv4 $0.005/h (us-east-1, checked 2026-11-28).

## AWS: current state (inventoried 2026-11-28, read-only)

Account 698077201572, everything relevant in us-east-1.

- **EC2** `i-058219032ffdc2b2b` "ShitBucketIngressRouter": t2.micro (x86_64), auto-assigned public IP (no EIP),
  20 GB gp3, key pair `nexin-keypair`, no instance profile. SG `sg-02867e18791db023f` (launch-wizard-1) allows
  22/80/443/8008 from 0.0.0.0/0 and **no UDP 51820**. Plan: replace it (Terraform), don't import.
- **CloudFront** `E2BGWKW8Y7V7DY` serves `matchmaker.`, `matchmaker-api.`, `game.`, `game-api.`, `discord-bot.loki-console.com`.
  Origin = EC2 public DNS, port 8008, HTTP only. Default behavior: UseOriginCacheControlHeaders cache policy +
  AllViewer origin request policy (Host header forwarded). Needs `/api/*` and `/ws/*` behaviors with CachingDisabled.
  Cert: wildcard `*.loki-console.com` + apex (ACM, us-east-1, issued, in use). Plan: import.
- Other CloudFront distributions: `play.` and `cast.loki-console.com` (S3 sites) are out of scope; brian-fouts.com ones are off limits.
  Note: `towerdefense.`/`towerdefense-api.` CNAME to the `play.` distribution, which doesn't list them (broken).
- **Route 53**: both `loki-console.com` and `brian-fouts.com` are registered and hosted here. loki-console.com zone
  `Z10265473P519EB25BXZP`; app hosts are CNAMEs to `d2jajvd16pq1p2.cloudfront.net`. Apex and some records point at private LAN IPs (192.168.0.x).
- **ECR** repos (no lifecycle policies, last push 2026-03-15): `loadstone-gaming/{matchmaker-backend, matchmaker-frontend,
  checkers-backend, checkers-frontend, tower-defense-backend, tower-defense-frontend, discord-bot}`. Plan: import + add lifecycle policies.
  Old repos `jenkins` (5.3 GB) and `loki-api` (1.6 GB) cost storage; ask before deleting.
- **IAM**: `loadstone-gaming-deploy` (policy LoadstoneGamingECRPublisher, 2 active keys) is used for ECR. Stale active keys
  unused since 2024 on `bfouts`, `bfouts-dev`, `jenkins` (2), `ses-smtp-user…`: recommend deactivating (ask first).
  Root has MFA, no root access keys. The AWS connector was signed in as root: switch to a ReadOnlyAccess role.
- **Bill**: ~$21/month normally (October $41 incl. $16 domain renewal). Project share today: t2.micro $8.63 + IPv4 $3.72
  + EBS $1.60 = $13.95 pre-tax (~$16.9 with VAT): over budget. Internet egress ~0.5 GB/month (free).
  Existing AWS Budget "My Monthly Cost Budget" = $10 USD.

### Zivver cleanup (owner said "remove zivver"; awaiting final "yes" on the exact list)

Delete: ECR `zivver-api` (7 images); log group `/aws/eks/zivver-eks/cluster` (empty); IAM role
`AmazonEKSTFEBSCSIRole-zivver-eks` (detach `AmazonEBSCSIDriverPolicy` first); IAM policy
`zivver-eks-cluster-ClusterEncryption…` (unattached); the zivver EKS OIDC provider.
Leave: generic `AWSServiceRoleForAmazonEKS*` roles; brian-fouts.com DNS records.
KMS key `alias/eks/zivver-eks` (~$3/mo) is locked even to root by its key policy: needs an AWS Support case, then schedule deletion.

## Application gaps blocking the acceptance test

- `game-backend` and `game-frontend` images are built amd64-only (plain `docker build`); they won't run on the Pis.
- `game-backend/Dockerfile` runs gunicorn (WSGI): no WebSockets. Must run
  `python manage.py migrate && python manage.py register_with_matchmaker && daphne -b 0.0.0.0 -p 8001 config.asgi:application`.
- No Kubernetes manifests exist for checkers. Needs Deployment/Service/Ingress for game-backend and game-frontend,
  a Secret with `MATCHMAKING_APP_ID`/`MATCHMAKING_SECRET`, config `BACKEND_URL=http://matchmaker-backend.matchmaker:8000`,
  `GAME_FRONTEND_URL=https://game.loki-console.com`, and its own Postgres database (e.g. `checkers` on the existing server).
  Single replica (game state is in-process).
- Matchmaker manifests (`k3s/apps/matchmaker/`): two ConfigMaps named `matchmaker-backend-config` disagree on
  `POSTGRES_HOST` (`db` is correct; the Service is `db`); `ingress.yaml` duplicates the per-host ingresses;
  `REDIS_URL` points at a Redis that isn't deployed (drop it: single replica falls back to in-memory channel layer).
- Frontends read `VITE_API_URL` / `VITE_GAME_API_URL` at build time; CI passes none, so they use same-origin URLs.
  Route by path on each host: `matchmaker.loki-console.com` `/api` + `/ws` → matchmaker-backend, rest → frontend;
  `game.loki-console.com` `/api` + `/ws` → game-backend, rest → game-frontend. Removes CORS too.
- One-time manual step: in the launcher, create a "Checkers" App, put its app_id/secret in the game-backend Secret.
- Weak spot: matchmaker keeps the server list in memory and game-backend registers once at startup. If matchmaker
  restarts, Checkers disappears (status reports get 404 and are dropped). Workaround: restart game-backend.
  Proper fix: re-register on 404 from `/app/status/`.
- `_get_client_ip` trusts the first X-Forwarded-For entry and the server list exposes `ip_address` to all users.

## Builds and deploys

All nodes are arm64 (Pi 5, Orange Pi 5B; proxy would be t4g). Images are `linux/arm64`, tagged with the git SHA;
manifests reference SHA tags, not `:latest`. **CircleCI deploys (owner 2026-12-19):** `main` holds finished,
deployable work only and every push to `main` deploys the services it changed (cloud arm64 builds, then a deploy
job on a CircleCI runner inside k3s that applies and pushes the Deploy commit). Work in progress stays on branches.
Details: `docs/deploys.md` "CircleCI pipeline". Local `scripts/deploy.sh` is break-glass only (`DEPLOY_LOCAL=1`).

## Repo layout (target)

```
infra/
  terraform/   # AWS only: proxy EC2 + EIP + SG + SSM params + instance profile, ECR + lifecycle, CloudFront, ACM, Route 53 records, IAM (pull-only + push-only), Budget. S3 state backend with use_lockfile. Import existing CloudFront/ACM/DNS/ECR first and plan to zero diff.
  k8s/         # Kustomize: base + matchmaker, checkers, traefik
  nodes/       # nodes.txt, run.sh, checks/, bootstrap + WireGuard scripts generated from the node table
  secrets/     # gitignored; *.example templates committed
```
Today `k3s/` is entirely gitignored and `k8s/` holds nothing tracked: the infra is not in git. Move it under `infra/`,
separate the secrets (node.key, peer.keys, config.sh, backend-secret.yaml, aws-ecr-credentials-secret.yaml), then track it.
Delete `k3s/z_deprecated` and `cloudfront-proxy-*`. Keep docker-compose + `nginx/` for local dev.
README mentions `./deploy/start.sh` and `docker-compose.deploy.yml`, which don't exist.

## Node imaging approach

Don't clone configured SD cards (duplicates machine-id, SSH host keys, k3s identity, WireGuard keys).
Use stock images + per-node cloud-init seed files generated from `nodes.txt`, then an idempotent setup script.
Restore = flash stock image, copy that node's seed files to the boot partition, boot, run one command.
Workers are disposable; real state = control plane `/var/lib/rancher/k3s/server` and the Postgres data (back up with pg_dump).

## How to run things on the nodes

From a Claude Code session on the owner's Mac (has LAN access and the owner's SSH keys): `ssh pi@<ip> …` directly,
or `infra/nodes/run.sh <check>` to run `infra/nodes/checks/<check>.sh` on every node and save output to
`infra/nodes/.out/<check>/` (gitignored).

## Docker work is queued (one job at a time)

Parallel builds, test containers, deploys and prunes from different sessions broke Docker and deploys, so all
Docker work on the Mac runs through one FIFO queue, `scripts/queue.sh` (shared by every session and worktree).
`build-push.sh`, `test-backend.sh`, `test-frontend.sh` and `art-image.sh` queue themselves; the break-glass local `deploy.sh` queues only
its tests and builds, all before it takes the deploy lock, so the lock is held ~5 min (git + kubectl only; stale after
15 min without a heartbeat; a holder that lost it stops). Deploy build/push jobs use the queue's priority lane
(`--priority`: ahead of waiting jobs, never preempting the running one); don't use it for anything else. Anything
else that touches Docker (`docker build/run/compose`, `docker system prune`, volume cleanup) must be wrapped:
`scripts/queue.sh run --name "<what>" -- <command...>`. `scripts/queue.sh status` shows the running and waiting
jobs. Long waits are normal: run queued commands in the background, never delete tickets by hand. Deploy phase
timings: `.git/deploy-times.log`.

## Live site traffic is budgeted (owner 2026-12-16)

AWS warned that CloudFront was at 50% of its monthly free allowance by Dec 16, and our own agents are nearly all of
the traffic (24 h of origin logs: HeadlessChrome 42% of page/asset requests, more than any real player; fresh
profiles download every bundle, model and texture again). Rules:
- Develop, film, benchmark and soak-test against **local** builds (vite preview / docker-compose), never the public
  hosts. Scripts that can target live default to local; `--live` is opt-in (scripts/art-frames.mjs, scripts/art-motion.py).
- After a deploy, the live check is **one short pass**: one browser session, only the pages the step changed, a few
  minutes, then close it. No full playthroughs, perf/lag runs, reload loops or polling of public URLs on live.
  Prefer `curl -sI` when rendering isn't needed. Reuse one browser context per run so its cache works.
- Never leave a tab on a live game open: game sockets stream state until closed.
- Name every automated player on the live site "Test …": the stats dashboard counts only real people (docs/monitoring.md).

## Harnesses leave nothing behind (owner 2026-12-14)

Leftovers filled the owner's disk and slowed the Mac to a crawl (386 Chrome profiles = 22 GB of temp folders,
Chrome/node harnesses running for 20 h, a 23 h vite server, 60 stale worktrees, 23 GB of Docker cache). Rules:
- Anything that starts a browser, dev server or background process runs through `scripts/harness.sh [--max 30m] -- <cmd>`.
  It gives the command a private TMPDIR and kills the whole process tree and deletes that folder on exit, crash, Ctrl-C,
  timeout, or SIGKILL of the harness itself. Write outputs you keep (screenshots, reports) outside `$TMPDIR`.
- Tracked scripts that launch a browser re-run themselves under it (the `NEXIN_HARNESS` preamble). New ones must too:
  `scripts/tests/test_harness.sh` fails on any browser-launching script without it. Never `nohup`/`&` a server and walk away.
- Temp worktrees: `git worktree remove` them before finishing. Docker test containers: `--rm`.
- Safety net: `scripts/reap.sh` (launchd `com.nexin.reap`, every 15 min, log `~/Library/Logs/nexin-reap.log`) kills
  orphaned harness trees older than 1 h, deletes unused browser profiles and dead harness folders, removes clean stale
  worktrees (no uncommitted work, commits reachable elsewhere), and trims Docker every 6 h through the queue.
  `scripts/reap.sh --dry-run` shows what it would do; `--install` (re)installs the launchd agent.

## Order of work

1. Fix node power; confirm all 4 Pis stable. Prepare the Orange Pi (OS, storage).
2. WireGuard + k3s on the nodes per the network design (after the proxy decision).
3. Terraform for AWS (import, then new proxy, SG, EIP, CloudFront behaviors, budget).
4. arm64 builds for all services; daphne command for game-backend.
5. Clean up matchmaker manifests; add checkers manifests and path-based Ingresses (Kustomize).
6. CloudFront `/api/*` and `/ws/*` behaviors for `matchmaker.` and `game.`.
7. Create the Checkers App, fill the Secret, run the two-browser test.

## Status

Lives in `docs/status.md` (read it when you need current progress; append updates there, not here).

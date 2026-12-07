# Nexin Launcher: context for Claude

This file carries the context from a planning conversation held on 2026-11-28 (in a Claude cloud session).
Read it fully before doing anything. Keep the "Status" section at the bottom up to date as work progresses.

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
- Never commit secrets. Keys, tokens, `.env`, `config.sh`, `*secret*.yaml` stay out of git (see Repo layout).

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

## Builds

All nodes are arm64 (Pi 5, Orange Pi 5B; proxy would be t4g). Build `linux/arm64` only, tagged with the git SHA,
from the owner's Apple Silicon Mac (native, fast). Planned: `scripts/build-push.sh <service>` running
`docker buildx build --platform linux/arm64 --push`. Manifests reference SHA tags, not `:latest`.
CircleCI (`.circleci/`) has been idle since March; CI/CD is not required for now.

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

## Order of work

1. Fix node power; confirm all 4 Pis stable. Prepare the Orange Pi (OS, storage).
2. WireGuard + k3s on the nodes per the network design (after the proxy decision).
3. Terraform for AWS (import, then new proxy, SG, EIP, CloudFront behaviors, budget).
4. arm64 builds for all services; daphne command for game-backend.
5. Clean up matchmaker manifests; add checkers manifests and path-based Ingresses (Kustomize).
6. CloudFront `/api/*` and `/ws/*` behaviors for `matchmaker.` and `game.`.
7. Create the Checkers App, fill the Secret, run the two-browser test.

## Status

- 2026-11-28: Planning done. 3 of 4 Pis up (lab-node-3 off, power). `infra/nodes/` created (nodes.txt, run.sh, checks/power.sh).
  Waiting on: power check results, proxy design decision, Orange Pi eMMC question, "yes" for zivver cleanup.
- 2026-11-28 (later): Power check on nodes 1, 2, 4: throttled=0x0, EXT5V 5.16–5.25 V, but negotiated max only 900 mA
  (supply doesn't advertise 5A, so USB current is capped and load spikes are a risk). lab-node-3 back on the network but rejects the
  owner's SSH keys (same host key as before). All Pis: memory cgroup disabled (k3s agent won't start), no k3s, no WireGuard,
  `pi` needs a sudo password. Added `infra/nodes/checks/prepare.sh` (cgroup cmdline fix, wireguard-tools + iptables,
  per-node WG key; no join) + `infra/nodes/tests/test_prepare.sh`. Not run yet: needs passwordless sudo, then a reboot.
- 2026-11-28: Control plane online, `orangepi@192.168.2.24` (hostname orangepi5b). Still Orange Pi 1.1.0 Focal, kernel
  6.1.99-rockchip, cgroup v1, 16 GB. **eMMC answer: yes**, 233 GB eMMC (mmcblk0) still holds the factory Android image
  (super/userdata partitions); OS runs from a 128 GB SD card (mmcblk1). No k3s, no WireGuard, no old k3s state. Sudo needs a password.
  Note: home nodes reach each other over LAN WireGuard endpoints, so the control plane + workers can be set up before the proxy exists.
- 2026-11-28: **Decision (owner): Armbian on eMMC** for the control plane, wiping the factory Android image. Image:
  Armbian community 26.11.0-trunk.137, Orangepi5b, trixie, vendor kernel 6.1.172, minimal
  (sha256 8344afe2785b6f4930791ad40afec2356fb655ff38ebcb310b7cc687802d4fe7, from the GitHub release asset digest).
  Owner flashes it from the running SD system; the SD card (old Focal) stays as a fallback.
- 2026-11-28: lab-node-3 SSH fixed. Its power check: throttled=0x50000 (under-voltage and throttling have occurred
  this boot), EXT5V 4.82 V, 900 mA. It's the node starved by the shared power bank. Master not flashed yet (still Focal on SD).
  Still no passwordless sudo on any node.
- 2026-11-28: Passwordless sudo set on all 4 Pis. `run.sh prepare` ran on all 4 (memory cgroup added to cmdline.txt,
  backup at cmdline.txt.bak-k3s; wireguard-tools + iptables installed; WG keys created, public keys in
  `infra/nodes/wg-pubkeys.txt`). Rebooted: memory cgroup active on all 4. **lab-node-3 is under-voltage right now at idle**
  (throttled=0x50005 right after boot); the others are 0x0. Next: master on Armbian, then WireGuard + k3s server, then join the Pis.
- 2026-11-28: Master flashed. Armbian community 26.11.0-trunk.137 trixie, kernel 6.1.172-vendor-rk35xx, root on eMMC
  (/dev/mmcblk0p1, 230 GB), cgroup v2 with memory, NTP synced. New IP **192.168.2.40** (Armbian MAC 5a:66:42:7e:fe:87;
  owner to add DHCP reservation). Interface is `end0`, not `eth0`. wireguard-tools present, iptables not. SSH key installed
  for `orangepi`; passwordless sudo not yet confirmed. SD card (old Focal) removed, kept as fallback.
  Unrelated device on LAN: 192.168.2.17 (a Raspberry Pi on Debian 12), not part of the cluster.
- 2026-11-28: Owner: keep lab-node-3 out of the cluster for now (power). nodes.txt now has an ssh_user column and roles
  server/worker/standby (lab-node-3 = standby: still gets run.sh checks, kept out of WireGuard/k3s). Added
  `infra/nodes/lib.sh` (node table, wg0.conf + k3s config.yaml renderers), `wireguard.sh` (push wg0.conf, LAN endpoints,
  private key loaded via PostUp so configs hold no secrets, ping matrix), `k3s.sh` (server then agents; token sent over
  ssh stdin, never saved locally; agents pinned to the server's k3s version; bundled Traefik disabled), and
  `tests/test_lib.sh`. `run.sh` takes role filters (`run.sh prepare server`). Nothing applied yet: waiting on passwordless
  sudo for `orangepi`. The wg0→LAN forward-drop firewall rule is deferred to the proxy step (no non-home peer yet).
- 2026-11-28: Master locale was es_US (Armbian wizard): set to en_US.UTF-8 system-wide, removed the es_US exports from
  ~orangepi/.bashrc (backup .bashrc.bak-locale). Passwordless sudo for orangepi done.
- 2026-11-28: **Cluster up (home side).** WireGuard wg0 on orangepi5b + lab-node-1/2/4 over LAN endpoints, full ping
  matrix ok, wg-quick@wg0 enabled. k3s v1.37.2+k3s1: server on orangepi5b (10.100.0.1, control-plane NoSchedule taint,
  bundled Traefik disabled, datastore on eMMC), agents lab-node-1/2/4 Ready (10.100.0.11/12/14, label workload-type=pi).
  Flannel VXLAN over wg0 (MTU 1370), cross-node pod ping, cluster DNS and internet egress verified with test pods (removed).
  coredns/metrics-server/local-path-provisioner run on the master (k3s gives them control-plane tolerations; system only).
  API listens on all interfaces (LAN 192.168.2.40:6443 too; no router forward). Kubectl: `ssh orangepi@192.168.2.40 sudo k3s kubectl ...`.
  lab-node-3 stays standby until it has its own supply: to add it, set role=worker in nodes.txt, run `wireguard.sh`
  (restarts wg0 everywhere, brief blip) then `k3s.sh lab-node-3`. Next per "Order of work": proxy decision, then Terraform.
- 2026-11-28: Master boot order (Armbian vendor U-Boot 2017.09 on eMMC): `boot_targets=usb0 mmc1 nvme0 nvme1 scsi0 mmc0 ...`
  (mmc1 = SD, mmc0 = eMMC). **A bootable SD card or USB stick takes priority over the eMMC.** Do not insert the old
  Focal SD card (or any bootable USB stick) while the master runs from eMMC: the next reboot would boot Focal and drop the control plane.
  A blank or data-only card is fine. No SPI flash on this board.
- 2026-11-28: **Proxy decided (owner):** requirements = ≤ €10/month incl. VAT, home network not discoverable from DNS or
  headers, strictest inbound rules, stable; k8s not required. Chosen: plain router, **IPv6-only** (no public IPv4, saves
  $3.65/mo): t4g.nano Debian 13 (ami-069529ef0bf4146f9, pinned), credits=standard, IMDSv2, no key pair, no IAM role.
  SG inbound = TCP 80 from CloudFront IPv6 origin-facing prefix list (pl-02d12e369a4312e03) + UDP 51820 from home
  2a02:a473:98a0::/64; egress = TCP 443 + UDP 51820 to home; IPv6 only. sshd listens only on 10.100.0.2 (wg0); reach it
  via a worker (`ssh -J pi@192.168.2.39 admin@10.100.0.2`). nftables mirrors the SG. HAProxy requires header
  X-Origin-Verify (Terraform random secret, for CloudFront) and strips Server/X-Powered-By/Via; backends = every worker's
  Traefik NodePort 30080 over wg0. Proxy WG key in gitignored infra/secrets/proxy-wg.key (public key in wg-pubkeys.txt)
  so rebuilds keep key + fixed IPv6 (subnet ::100). AAAA origin.loki-console.com for CloudFront.
  Systems Manager not usable (needs IPv4). Est. ≈ $4.73/mo pre-tax (≈ $5.70 with VAT) + KMS $2.96 until zivver key is deleted.
  Code: infra/terraform/proxy (local state, gitignored; `terraform test` + tests/static.sh), AWS profile `nexin-terraform`,
  provider pinned to account 698077201572. Plan: 9 to add, 0 change, 0 destroy. **Not applied yet: waiting for owner approval.**
  Still open: deleting DNS leaks (A 192.168.0.75 on apex/api./certbot., stale _acme-challenge TXT); Traefik on the cluster;
  worker WG peer + firewall for the proxy; CloudFront origin switch + header + /api,/ws behaviors; retire old t2.micro.
- 2026-11-28: Owner approved apply + DNS cleanup. **DNS:** deleted A 192.168.0.75 on loki-console.com, api., certbot.
  and the stale _acme-challenge TXT (change C05634551YFN0HSW2QAMO). **Terraform:** 8 of 9 created (vpc-0cc5eb805589f2ed6,
  subnet-035f783868887204f, sg-0a9b86ccc654c8690, igw, route table, AAAA origin.loki-console.com -> 2600:1f10:4f98:5200::100
  (fixed), secret). **aws_instance failed: VcpuLimitExceeded.** Account's "Running On-Demand Standard instances" vCPU
  quota (L-1216C47A) is 1 (AWS default 5); the old t2.micro uses it, t4g.nano needs 2. Quota increase needs a request
  > 5 (e.g. 8; quotas cost nothing). Automatic request was blocked by Claude Code's permission check: owner to decide.
  Alternative: stop the old t2.micro (frees its vCPU; it serves nothing now that the old cluster is gone) - still only
  1 < 2, so the quota must rise either way. Re-run `terraform apply` once raised.
- 2026-11-28: Owner requested the vCPU quota increase to 8 (request created 17:02 UTC, status PENDING; applied value
  still 1, so RunInstances still fails). When `GetServiceQuota ec2 L-1216C47A` shows 8: `terraform plan -out` + apply
  in infra/terraform/proxy (only aws_instance.proxy left to create).
- 2026-11-28: **Owner decision: reuse the existing t2.micro i-058219032ffdc2b2b as the proxy for now; costs must not
  rise above today's.** New t4g.nano is gated off (`create_instance = false`, test enforces it); the Terraform VPC/subnet/SG/
  AAAA (all free) stay for later. Quota request for 8 vCPU still open as a support case (not needed today).
  **ACTION ITEM (cost):** project AWS ≈ $14/mo pre-tax (≈ €14–16 with VAT) vs the €10 target: t2.micro $8.63 + IPv4 $3.65
  + 20 GB EBS $1.60. Fix = set create_instance=true (t4g.nano IPv6-only, ≈ $3.70), point CloudFront at
  origin.loki-console.com (IPv6 origin, port 80), add the proxy's IPv6 endpoint for the workers, then terminate the t2.micro.
  Also: KMS zivver key $2.96/mo (support case), old ECR repos.
- 2026-11-28: **Proxy live on the t2.micro (Amazon Linux 2023, x86).** `infra/nodes/proxy.sh` (tests in test_lib.sh):
  old k3s-agent + socat forwarder stopped/disabled (not uninstalled), old 443 NAT redirect removed, old wg0.conf backed up
  (wg0.conf.bak-old, held the home IPv4). WireGuard 10.100.0.2 (key infra/secrets/proxy-wg.key, MTU 1420; peers = workers,
  no endpoints). HAProxy 3.0 on :8008 (CloudFront's origin port) requires X-Origin-Verify, strips Server/X-Powered-By/Via,
  backends = Traefik NodePort 30080 on lab-node-1/2/4 (all UP). sshd listens only on 10.100.0.2:
  `ssh -i ~/.ssh/nexin-keypair.pem -J pi@192.168.2.39 ec2-user@10.100.0.2`; re-run with `PROXY_VIA_WG=1 LOCKDOWN=1 infra/nodes/proxy.sh`.
  **SG sg-02867e18791db023f now:** IN tcp 8008 from pl-3b927c52 (CloudFront IPv4) + udp 51820 from 77.163.104.32/32 (home);
  OUT tcp 443 + udp 51820 to home. 22/80/443/8008-from-world removed (verified closed). Break-glass if WireGuard dies:
  attach an instance profile with AmazonSSMManagedInstanceCore (SSM agent is running) and use Session Manager, or
  temporarily re-add tcp 22 from home (sshd also needs 10-nexin.conf removed). **Never STOP this instance**: its public IP
  is auto-assigned; a stop changes it (breaks CloudFront origin + workers' endpoint). Reboot is fine.
  Home IPv4 77.163.104.32 (stable so far); if it changes, update the two SG rules.
  After a proxy wg0 restart the tunnels take up to ~2–3 min to recover (workers re-handshake; proxy can't dial home).
  Left untouched on the VM: Docker with 10 stopped docker-compose containers from Mar 2026 (incl. postgres; maybe old
  data in a volume): ask before removing.
- 2026-11-28: Home side for the proxy: Traefik v3.7.13 (bundled k3s chart 41.6.101, official image pinned; chart's default
  rancher mirror tag doesn't exist) as DaemonSet on workers, NodePort 30080, dashboard off (`infra/k8s/traefik/traefik.yaml`).
  Workers' wg0 now peers with the proxy (endpoint 23.22.245.182) and a mangle PREROUTING chain NEXIN-PROXY lets the proxy
  reach only tcp 30080 (+ replies); verified proxy can't reach worker ssh or the master. **Lesson:** recreating wg0 on a k3s
  node silently breaks flannel VXLAN (pod network) until flannel.1 is rebuilt: wireguard.sh now deletes flannel.1 and
  restarts k3s after a wg0 change and checks pod reachability per node.
- 2026-11-28: **Next:** CloudFront must send X-Origin-Verify (HAProxy returns 403 without it; the site was already down:
  old backends gone). Plan: import E2BGWKW8Y7V7DY into infra/terraform/proxy (`cloudfront.tf.pending` has the import block;
  rename to .tf and `terraform plan -generate-config-out=cloudfront_generated.tf`) and add the header from
  random_password.origin_verify. Blocked: `nexin-terraform` has no CloudFront permissions (owner to grant, scoped to that
  distribution). Then /api/* + /ws/* behaviors with CachingDisabled when the apps are deployed.
- 2026-11-28: **CloudFront E2BGWKW8Y7V7DY now in Terraform** (infra/terraform/proxy/cloudfront.tf, imported, prevent_destroy)
  and sends X-Origin-Verify. nexin-terraform got inline policy `nexin-cloudfront` (iam-nexin-terraform-cloudfront.json,
  scoped to that distribution). **Verified end to end:** https://matchmaker. and https://game.loki-console.com reach Traefik on
  the Pis (404 until apps exist), no Server/X-Powered-By header. Distribution has a WAF web ACL "CreatedByCloudFront-459ffd05"
  attached (no WAF charge on the bill so far).
- 2026-11-28: Bill explained to owner: "Virtual Private Cloud" = public IPv4 of the t2.micro (23.22.245.182, the account's
  only public IPv4; $0.005/h). "Key Management Service" ≈ $3/mo = the zivver EKS key alias/eks/zivver-eks
  (59ac7f3b-3998-468a-9bc2-3265d5675e00); key policy denies even root, so only AWS Support can schedule its deletion.
  AWS-managed keys are free. The new Terraform VPC costs nothing.
- 2026-11-28: **arm64 builds.** `scripts/build-push.sh [--no-push] [service...]` (tests: scripts/tests/test_build_push.sh):
  docker build --platform linux/arm64 on the Mac (native), tag = 12-char git SHA or `<sha>-dirty-<hash of that folder's
  uncommitted changes>`, game-* -> loadstone-gaming/checkers-*, never :latest. ECR login uses the AWS CLI with
  AWS_PROFILE (default `default` = IAM user loadstone-gaming-deploy, key …HEVI; the `loadstone` profile is a different user). Production Dockerfiles of both backends now:
  daphne (ASGI; both use Channels WebSockets) instead of gunicorn, ENV DEBUG=false, non-root user `app`; matchmaker runs
  collectstatic at build (whitenoise). Tests: api/tests/test_asgi.py + games/tests/test_asgi.py (pass inside the images).
  All four built and smoke-tested locally (health 200, SPAs serve). Docker Desktop 20.10 (2022) on the Mac.
  First tags: matchmaker-backend a25c179b568d-dirty-ffec973c, matchmaker-frontend a25c179b568d,
  checkers-backend a25c179b568d-dirty-6873db40, checkers-frontend a25c179b568d (dirty tags change once committed).
  Pushed to ECR 2026-11-28 18:09 UTC (profile `default`).
  For the manifests step: set DJANGO_SECRET_KEY (settings default is insecure), ALLOWED_HOSTS, DEBUG=false; k3s needs ECR
  pull credentials (ECR tokens expire after 12 h: refresher or pull-only IAM user). Frontends have no package-lock.json
  (unpinned npm installs; add lockfiles). Full backend test suites need Postgres (not run).
- 2026-11-28: **Owner: this is Nexin; Loadstone is a separate project they're no longer involved in.** Nexin uses the
  account with loki-console.com (698077201572). The `loadstone` AWS profile was deleted from ~/.aws/credentials (it was a
  different user). ECR pushes use the `default` profile (IAM user loadstone-gaming-deploy in this account).
  **ACTION ITEM (naming):** keep the existing `loadstone-gaming/*` ECR repo names and the loadstone-gaming-deploy user
  for now; later rename to nexin/* (repos via Terraform + lifecycle policies, a nexin push user, update build-push.sh +
  manifests) and remove the leftovers (also profiles `loadstone-ci`, `old-default` if unused).

- 2026-11-28: **App manifests** in `infra/k8s/` (Kustomize; root kustomization = traefik + ecr-refresh + matchmaker + checkers).
  Tests: `infra/k8s/tests/test_k8s.sh` (offline; kubectl + ruby + jq). Server-side dry run on the cluster: clean.
  Deploy: `infra/k8s/apply.sh` (renders locally, applies on the master over ssh; Secrets built from gitignored
  infra/secrets/matchmaker.env + checkers.env, generated on first run, and the Terraform ECR pull key; prints no values).
  - **Owner decision: Postgres runs on the master** (only exception to the no-workloads taint; eMMC + steady power).
    postgres:17-alpine, StorageClass `local-path-retain` (Retain), db-init creates database/user `checkers` on first start.
  - matchmaker ns: db, matchmaker-backend (initContainer migrate, daphne), matchmaker-frontend, Ingress
    matchmaker.loki-console.com /api,/ws -> backend, / -> frontend. checkers ns: game-backend (initContainers migrate +
    register_with_matchmaker; /app/data emptyDir; 1 replica, Recreate), game-frontend, Ingress game.loki-console.com.
    Probes send Host: localhost (ALLOWED_HOSTS is strict). Image tags pinned in each kustomization's `images:`.
  - ECR pulls: CronJob `ecr-refresh` (ns ecr-refresh, every 8 h, amazon/aws-cli:2.42.5, plain sh + curl to the API)
    writes Secret ecr-registry into matchmaker + checkers; RBAC limited to that Secret. AWS key = IAM user
    `nexin-ecr-pull` (pull-only on loadstone-gaming/*), in infra/terraform/proxy/ecr-pull.tf (+ test).
    **Not applied: creating the access key was blocked by Claude Code's permission check; owner to approve.**
  - Removed the CloudFront `import` block (import done; it broke `terraform test`); the apply test run now targets only
    the route53 record + instance (mocked CloudFront has prevent_destroy). terraform test: 6/6 pass.
  - Namespaces matchmaker/checkers/ecr-refresh exist (empty). Nothing else deployed yet.
- 2026-11-28: vCPU quota L-1216C47A is now **64** (owner confirmed). The t4g.nano is no longer blocked: the cost
  action item (create_instance=true, CloudFront -> origin.loki-console.com, retire the t2.micro) can be done when the owner wants.
  Owner approved creating nexin-ecr-pull + deploy. terraform apply failed: nexin-terraform lacks iam:CreateUser. Scoped
  policy written to infra/terraform/proxy/iam-nexin-terraform-ecr-pull-user.json (only user/nexin-ecr-pull); granting it
  was blocked by Claude Code's permission check, so the owner attaches it as inline policy `nexin-ecr-pull-user`.
- 2026-11-28: **Deployed.** nexin-ecr-pull created (key …RERV; nexin-terraform got inline policy `nexin-ecr-pull-user`,
  scoped to that user, added by the owner in the console). ecr-refresh job ran ok for matchmaker + checkers.
  Backend images now use numeric `USER 10001` (runAsNonRoot can't verify a named user); tags
  matchmaker-backend a25c179b568d-dirty-6699b326, checkers-backend a25c179b568d-dirty-33b576e8.
  **Owner decision: Checkers app owned by service account `nexin-admin`** (password in gitignored
  infra/secrets/launcher-admin.env). App "Checkers" app_id 6e83ab1b-56e0-43b7-84db-6da613856419; id + secret in
  infra/secrets/checkers.env -> game-backend-secret. game-backend registered (server shows in the launcher).
  **Verified through the public URLs:** both SPAs, /api health, matchmaker login, server list, one-time ticket ->
  game-backend /api/v1/login/ 200 (reuse -> 401), wss upgrade 101 on /ws/checkers/ and /ws/matchmaker/.
  CloudFront default behavior (UseOriginCacheControlHeaders) passes API + WebSockets fine; dedicated /api,/ws
  CachingDisabled behaviors are still a nice-to-have. **Next: owner's two-browser checkers test.**
- 2026-11-28: Bug fix: CheckersConsumer._room_id raised IndexError (WebSocket 500, "Disconnected") when the URL had
  no room_id. Correction (later): the launcher does pass room_id when creating/joining a room; only its plain
  "play" link (servers without room_config.max_rooms) omits it, and then players share room "default". Fixed + games/tests/test_room_id.py. checkers-backend a25c179b568d-dirty-82772778 deployed.
- 2026-11-28: **ACCEPTANCE TEST PASSED (owner):** two browsers, two accounts, checkers game through the public URLs.
  Open items: cost (t4g.nano IPv6 proxy, quota now 64; retire t2.micro), KMS zivver key support case, zivver cleanup
  "yes", old ECR repos jenkins/loki-api, loadstone -> nexin naming, Postgres backups (pg_dump), game-backend
  re-register on matchmaker 404, frontend lockfiles, lab-node-3 power supply, DHCP reservations, committing infra to git.
- 2026-11-28: **Cost reduction: proxy moved to the t4g.nano** i-072faf1a94efb93bd (Debian 13, IPv6-only,
  2600:1f10:4f98:5200::100, no public IPv4, no key pair; cloud-init config; WG MTU 1420 added). `create_instance`
  now defaults to true. nodes.txt proxy row = `[2600:1f10:4f98:5200::100]`, user `admin`; workers' wg0 dial it over
  IPv6 (home IPv6 egress works). CloudFront origin = origin.loki-console.com, port 80, **ip_address_type = ipv6**
  (default ipv4 gave 502). SSH: `ssh -J pi@192.168.2.39 admin@10.100.0.2` (key ~/.ssh/id_ed25519). Verified: site,
  API, wss 101, HAProxy backends all UP. infra/nodes/proxy.sh is legacy (old Amazon Linux box only).
  **Lesson:** two proxies with the same WireGuard key make the workers' peer endpoint roam between them (flapping).
  So the **old t2.micro i-058219032ffdc2b2b is STOPPED** (not terminated; 20 GB EBS + Docker data kept, public IPv4
  released). Its SG sg-02867e18791db023f is unused. **Terminate needs the owner's OK** (Docker volumes may hold old data).
  Expected AWS for the project: t4g.nano ≈ $3.07 + 8 GB gp3 $0.64 ≈ $3.71/mo pre-tax (≈ $4.50 with VAT), plus
  $1.60 for the stopped t2.micro's EBS until terminated, plus KMS zivver key $2.96 (support case).
- 2026-11-28: **Cleanup (owner approved):** terminated the old t2.micro i-058219032ffdc2b2b (disk + old Docker data
  deleted with it) and its SG sg-02867e18791db023f; deleted ECR jenkins, loki-api, zivver-api; zivver log group,
  role AmazonEKSTFEBSCSIRole-zivver-eks, policy zivver-eks-cluster-ClusterEncryption…, the zivver EKS OIDC provider.
  EC2 now = only the t4g.nano (8 GB gp3, no public IPv4, 0 Elastic IPs). Project AWS ≈ $3.71/mo pre-tax (≈ $4.50 with
  VAT), within the €10 budget. **Left:** KMS key alias/eks/zivver-eks (~$3/mo) needs the owner's AWS Support case.
- 2026-11-28: **Software planning started (docs only, no code until the owner says so):** docs/README.md +
  docs/matchmaker-vision.md (owner answers Q1–Q30), docs/matchmaker-spec.md (design), docs/build-plan.md (7 steps).
- 2026-11-28: **Build started (owner).** Step 1 done: `matchmaker-backend/api/v2/` (registry.py in-memory servers/sessions/
  rematch offers; views.py + urls.py under /api/v2/; tickets.py signed 60 s single-use JWT; identity.py signed alias
  cookie `nexin_identity`; game_settings.py field-list schema; control.py = matchmaker -> game `POST <control_url>sessions`
  with the control_token the game sent at registration (app secrets are stored hashed, so they can't sign)).
  Tests: api/tests/test_v2.py (43 pass). Run backend tests with `scripts/test-backend.sh <service> [pytest args]`
  (prod image + throwaway Postgres, source mounted). 2 old v1 tests already failed before v2 (test_auth 404,
  one-time-token expires 300 vs 60); left for step 7. Not deployed yet. Step 2 done: discord_exchange also sets the v2 cookie (test_v2_discord.py). Next: step 3 SDK.
- 2026-11-28: Step 3 done: game-server SDK `sdk/python/nexin_game/` (stdlib only: MatchmakerClient, GameServer with
  register/heartbeat thread + re-register on 404, handle_control, join/disconnect/touch, complete, rematch calls).
  Tests: `scripts/test-backend.sh sdk` (15) + matchmaker api/tests/test_v2_sdk.py (end to end in-process). test-backend.sh
  mounts the SDK at /sdk on PYTHONPATH for every backend. Next: step 4 checkers on v2 (images get the SDK via
  `--build-context sdk=sdk/python`).
- 2026-11-28: Step 4 code done (not deployed: checkers v2 needs the v2 launcher, step 5; deploy both together).
  game-backend: games/nexin.py (SDK GameServer, started in AppConfig.ready; NEXIN_HEARTBEAT=0 disables),
  POST /internal/sessions (control API; no Ingress route), ticket-bound consumer (roster[0]=black, starts on 2nd
  player, watchers read-only max 10, empty before start -> "game abandoned", "<name> won", "stalemate" = side to move
  has no legal move, rematch via SDK; matchmaker HTTP calls run with thread_sensitive=False because the rematch
  calls back into /internal/sessions). Removed: login/heartbeat views, room_registry, matchmaker_client,
  register_with_matchmaker (+ init container). Tests: 16 backend; game-frontend src/game/protocol.ts + vitest (10)
  via `scripts/test-frontend.sh game-frontend` (Node 22 in Docker; Mac Node is 16). game-frontend now has a
  package-lock.json. Image gets the SDK via `docker buildx build --build-context sdk=sdk/python` (build-push.sh).
- 2026-11-28: **Steps 4+5 deployed** (all four images e2deecf43db1). Launcher v2 at https://matchmaker.loki-console.com/
  (src/v2: / games list + alias prompt, /games/:id sessions + create form; polls every 3 s instead of /ws/launcher/,
  design deviation, fine for now; old launcher home moved to /legacy until step 7). Verified on the public site:
  aliases via cookie, create (matchmaker -> game-backend /internal/sessions in-cluster), join + watcher tickets,
  wss play as black/red, watcher sees moves, reused ticket refused, counts 1 session / 2 players.
  Frontend checks: `scripts/test-frontend.sh matchmaker-frontend` (14 tests; fixed 4 old tsc errors; the image build
  skips tsc). Next: step 6 Tower Defense, then step 7 cleanup (v1 removal incl. the pod-IP leak).
- 2026-11-28: **Step 6 deployed: Tower Defense** at https://towerdefense.loki-console.com (namespace towerdefense,
  1 player + up to 10 read-only watchers, "<name> reached wave N", Play again; watchers see wave/towers/gold, not the
  enemy simulation, which runs in the player's browser). CloudFront alias + Route 53 CNAME in Terraform
  (aws_route53_record.towerdefense; literal CloudFront domain because CloudFront only accepts an alias once DNS points
  at it; plan = no changes). Game credentials (D7): infra/secrets/towerdefense.env (generated) + `manage.py
  ensure_game_app` run by apply.sh (secret via stdin); TD app_id c750f85c-dcdf-42c9-af66-ab3ddbbb53be, owner user
  nexin-games. Fixed: complete now carries roster + watchers (Play again right after a quick game failed before the
  first heartbeat). Backends at 2ec7d039a252. Verified public: create, watch, towers, game over, Play again redirects.
  2 old TD map tests fail on main too (expect 5 path segments, map has 4); untouched.
  Next: step 7 (remove v1: pod-IP leak, password login, Apps UI, nexin-admin; Checkers app -> nexin-games).
- 2026-11-28: **Step 7 deployed (matchmaker fac70d3508be): v1 removed** (password register/login, Apps API/UI,
  server/room stores incl. the pod-IP leak, old one-time tickets, /ws/matchmaker/, old home page). Kept: Discord OAuth
  (also sets the v2 cookie), /auth/me, LFG, Discord bot, app-token. apply.sh now provisions Checkers + Tower Defense
  apps via ensure_game_app (owner = system user nexin-games). Verified public: both games listed after the restart,
  v1 endpoints 404, no IPs/ports/internal names/control URLs in launcher responses. Matchmaker tests 70 pass.
  **Owner to do:** browser run of the acceptance checklist in docs/build-plan.md; OK to delete the nexin-admin
  account (can't sign in anymore; owns nothing). OneTimeToken model/table still exists (unused; drop with a migration later).
- 2026-11-28: **Checkers moved to https://checkers.loki-console.com** (owner: "game." made sense with one game).
  Route 53 CNAME aws_route53_record.checkers + CloudFront alias (Terraform, plan = no changes), Ingress host,
  ALLOWED_HOSTS, GAME_FRONTEND_URL. Launcher tickets now point there. game.loki-console.com still served (old links);
  removing it (DNS record + alias + Ingress rule) waits for the owner's OK.
- 2026-11-29: **Tower Defense rebuilt per docs/tower-defense-design.md** (owner's answers): server-authoritative
  simulation (tower/sim.py, 20 Hz; snapshots ~10 Hz to player + watchers), new map (tower/data/map.json: winding road,
  river + 4 bridges, lakes, forest; 45 s to the castle), 12 towers incl. ice/plague/tesla/marker/beacon, endless wave
  at level 60, castle damage stages, new three.js renderer + HUD (frontend src/render, src/ui). Numbers live in
  tower/data/game.json. Visual check was done with a local harness (stub matchmaker + headless Chromium, scratchpad only).

- 2026-11-29: **Tower Defense difficulty v2 + playtest changes** (docs/tower-defense-design.md, "Difficulty v2" and
  "Changes from playtesting"): Runner/Brute/Swarmling monsters with their own models, boss waves every 5 levels
  (5 Runners, 10 Brute, 40 Swarm), evasion only vs bullets/beams, armor, Brute leak = 5 lives; wave health measured
  by a bot (`python -m tower.tools.calibrate`, curve in tower/data/curve.json); pick-then-place building with a
  green/red ghost; walk-to-build; ice splash with 2-5 s slow; wide map + camera framing the road; bigger models;
  Play again never silent (keep-alive pings, SDK keeps finished sessions 1 h). SDK change reaches checkers on its next build.
- 2026-11-29: **ECR lifecycle policies applied** (from the cloud chat) to all 7 `loadstone-gaming/*` repos; text in
  `infra/ecr/lifecycle-policy.json` (not yet in Terraform). Per repo (repos never affect each other): rule 1 protects the
  image tagged **`stable`** (never expires); rule 2 keeps the **20 newest tagged** images (clean and -dirty- alike) and
  expires older ones. Untagged images are deliberately untouched (matchmaker repos hold untagged children of the March
  multi-arch indexes). Preview: nothing expires today. `stable` set on the deployed tags: matchmaker-backend/frontend
  fac70d3508be, checkers-backend 2ec7d039a252, checkers-frontend e2deecf43db1, tower-defense-backend/frontend 462b11dd1181,
  discord-bot = its March `latest` (not deployed). **Rule: whenever a new tag is deployed, move `stable` to it**
  (ECR PutImage with the same manifest + tag `stable`; repos are MUTABLE). TODO: have `infra/k8s/apply.sh` do this after a
  successful rollout, and manage the policies in Terraform.
- 2026-11-29: **Tower Defense playtest round 2** (docs/tower-defense-design.md, "More playtest changes"): synthesized
  sound (src/audio: per-attack sounds with rate/voice limits + compressor, death splat, castle scream, countdown ticks,
  wave trumpet, mute button), per-level `clearBonus` (100 × level), evasion scales with speed, ice burst 20 → 45 by
  level, flamethrower reach 42, corpses squash and fade over 5 s, irregular merged lakes. Calibration bot now upgrades
  once its plan is bought; boss health per level in curve.json `bossAt`.
- 2026-11-29: **Tower Defense round 3** (docs/tower-defense-design.md): upgrades are better value than more towers
  (`level_power`), Brute armor = 1% of max health per hit, recalibrated (bot upgrades + buys boss counters), game-over
  summary + tips, oil summary credit, flame shader jet, messy oil splats, sounds in C major, "Click for sound" when the
  browser blocks audio, oil slicks always inside range. **Matchmaker:** rematch accepts `watchers` [{identity_id, name,
  kind}] so watchers keep their names (SDK `propose_rematch(watchers=...)`; checkers doesn't send them yet).
- 2026-11-29: Tower Defense: upgrade tiers visible per level (render/tiers.ts), Beacon boost shown on towers, watchers see
  tower costs/sell values, monster panel lists status effects + what it's doing (snapshot rows gained beacon boost and
  monster speed/progress/DoT).
- 2026-11-29: Tower Defense: towers double at level 5 and again at 10 (`upgrade.doubleAt`; two/four weapons or flame
  jets; laser pierces 1 enemy at 5, all at 10), ice uncapped with shatter explosions from level 10, machine gun bang,
  bigger level-scaled ice balls with frost trail, Start now button. Recalibrated (growth 1.2252).
- 2026-11-29: Tower Defense: multi-weapon towers aim/fire independently (priorities first/closest/strongest/weakest),
  oil 2/4 slicks, fortified (non-glowing) upgrade look for fire/poison/bullet towers, walking legs, tesla buff, laser
  beam width by level + pierce falloff 0.75, projectiles scale with level, ice whoosh, glass-shatter sound + mist,
  summary fits without scrolling (no map zoom behind it). Calibration bot now focuses upgrades; calibrated to wave 25 (wave 26 grunts 3.2x, runners 9x, brutes 3.7x the old health).
- 2026-11-29: Tower Defense sounds are now CC0 recordings (owner: no synthesized sounds): clips in
  tower-defense-frontend/public/sfx (cut by tools/sfx/cut.py from BigSoundBank + OpenGameArt CC0 packs; raw downloads
  not in git), layered/pitched/filtered per src/audio/recipes.ts. Quit button added.
- 2026-11-29: **Tower Defense difficulty v3**: tower/tools/strategies.py (coarse/fine passes; tests
  tower/tests/test_strategies.py) replaces the single bot. Levels 1-11 deployed from the coarse pass, 12+ old curve
  scaled. Findings + next steps in docs/tower-defense-design.md "Difficulty v3". Run it on the Mac:
  `python3 -m tower.tools.strategies coarse 20 8` (8 workers, ~40 min for 20 levels).
- 2026-11-29: **Deploys go through `scripts/deploy.sh <service>...` only** (owner: reproducible script, not MCP or
  hand-run steps; production never runs code that isn't on GitHub). It refuses unless on main with no uncommitted
  changes and not behind origin, runs the tests, builds/pushes (SHA tag), pins the tag in infra/k8s, applies, waits
  for rollout, commits "Deploy ...", pushes main to GitHub, and moves the ECR `stable` tag with the AWS CLI
  (profile `default`). Tests: scripts/tests/test_deploy.sh. This replaces the manual flow and the MCP stable-tag step.
- 2026-11-29: **Tower Defense play analytics live** (backend c786e698ad01): finished games -> Postgres database
  `towerdefense` (user towerdefense, password TOWERDEFENSE_DB_PASSWORD in infra/secrets/matchmaker.env, created
  idempotently by apply.sh), table tower_play; export with `manage.py export_plays`. Also: cannon shells now lead fast
  monsters correctly; plague = green goo ball + green cloud; Runner tip no longer says "upgrade your Ice".
- 2026-11-29: **Tower Defense tuning a63ac649ae93d8e8 + analytics v2.** Towers rebalanced (oil ignite x2 +0.5/level,
  laser 130, rocket 380, tesla 260, cannon 150, plague 250 spread 0.7); levels 1-17 from a coarse search stopped at the
  owner's 40-minute time box (1-9 have 2-4 winning main towers; 10+ only laser and too easy: unreliable), 18+
  extrapolated. **Tuning signatures (owner):** every tuning pass writes tower/data/tunings/<sig>.json (sig = sha256 of
  game.json + map.json); hand edits: `python -m tower.tuning record "..."`; a test fails without a record. Plays are
  saved per wave/disconnect/end (one row per game, outcome playing/lost/conceded), with per-wave damage per tower type;
  prod stores each tuning's config in table tower_tuning. Read with `manage.py play_report` (per tuning).
  **Owner: no open-ended tuning loops; time-box tuning, then let real play data drive the next change.**
- 2026-11-29: **Game-over coach** (docs/tower-defense-design.md "Game-over coach"): tower/coach.py analyzes a finished
  game from its play log in <0.1 s using tower/data/expertise.json (learned per tuning by tower/tools/expertise.py,
  ~3 min; the strategy search reruns it) and the game-over screen shows its top 3 lessons. Also tower/tools/diagnose.py
  (slower, simulation-based check of one exported game). After any game.json/map.json change: spot_ratings, expertise,
  tuning record (tests fail otherwise).
- 2026-11-30: **Tower Defense levels 1-59 retuned from expertise** (docs/tower-defense-design.md "Level tuning from
  expertise"): `python -m tower.tools.tune_levels 59 8` (~4 min; per level ≤ 10 s + verification sims) after
  `python -m tower.tools.damage_factors` (14 s, learned sim/formula factors; the tuner learns them if stale).
  10% of 420 play styles win; every tower can win, none guarantees or is required. Plague dps 250 -> 150.
- 2026-11-30: Coach fixes: "focus"/"wrong tool" advice capped upgrades at level 12 (cheap towers looked best, late
  games got no lesson); poison model now follows at most 80 monsters per group (late games took ~25 s, now < 0.1 s);
  wrong-tool advice no longer names the tower the focus advice recommends. Expertise relearned. Gap: the expertise
  curve covers levels 1-15 only; later levels borrow level 15's strength -> lives curve.
- 2026-11-30: Tower Defense spawn offsets (docs/tower-defense-design.md "Spawn offsets"): each monster spawns at an offset
  from the wave start; groups may set their own `offsets` (e.g. spread-out bosses). No timing changed (same ticks on
  every level). Expertise curve now learned for every level 1-59 (cut waves, full-budget builds; ~21 min).
- 2026-11-30: **Tower Defense tuning is math-only** (docs/tower-defense-design.md "Math-only tuning"). Owner rules: no
  simulation except tower interactions (< 10 matches); never > 1 min of simulation without asking; a retune pass takes
  minutes. Pass: `python -m tower.tools.tune_levels 59` (~1 min) + `python -m tower.tools.make_levels` (writes game.json;
  the tuner only writes curve.json). Expertise relearn removed. Level 1 fixed (a lone Machine Gun leaked).
- 2026-11-30: Tower Defense: towers double as one body with more barrels/nozzles; oil = pumpjack -> refinery; flame jet
  and burning oil redrawn; castle burns below 5 lives; debug start + 2x/4x fast forward; no zoom/pan; boss levels keep
  their gold with little monsters (boss = its normal-wave bounty); lit oil nerfed; levels retuned (math, ~1 min).
- 2026-11-30: Tower Defense: debug start moved to launcher options (Starting wave / Starting gold on the create form;
  settings schema from tower/nexin.py), sassy coach lines after debug games, oil rig changes every level, small flames
  on burning monsters, tower-panel overflow fixed.
- 2026-12-01: Tower Defense looks (all deployed): Kenney CC0 trees + castle (public/models, src/render/art.ts), per-type
  upgrade themes (src/render/themes.ts), machine gun single/twin/quad on one shared target (`sharedTarget`, levels
  retuned by math), particle-accelerator laser, one-ball Tesla, aiming rocket launcher with veering rockets, snail
  slime, rat-barn plague (rat shots), radar marker with a ping per mark, oil rig -> refinery step by step, per-tower
  target priority in the tower panel. **Note:** deploy.sh needs a clean tree; when another session has uncommitted
  work in the repo, don't stash it (it is being edited live) - wait or ask.
- 2026-12-07: **No more "arcade"** (owner: "every game should have its own backend and its own frontend. we can have a
  shared directory"). The seven real-time games are each `<slug>-backend` + `<slug>-frontend`, namespace `<slug>`,
  host `<slug>.loki-console.com`, secrets `infra/secrets/<slug>.env` (takes over the game's App from `arcade.env`);
  common code in `shared/` (`shared/python/gamekit`, `shared/web`; build context `shared`). Game list:
  `scripts/games.sh`. Deploy: `scripts/deploy.sh --game <slug>|all`. Docs: docs/games/README.md. Branch
  `split-arcade-games` (not yet deployed). Cutover needs: terraform apply (new repos, DNS, aliases), deploy all 14
  services, then delete the old `arcade` namespace (its backend registers the same Apps) - owner's OK first.


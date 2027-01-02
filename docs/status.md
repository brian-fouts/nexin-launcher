# Nexin Launcher: status log

Moved out of CLAUDE.md to keep per-session context small. Newest entries are kept as they were.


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

- 2026-12-10: **Shop building art** (owner: "a shop from a nomadic traveler or maybe a renaissance bazaar", for every
  game with a shop; docs/art/shop-stall.md): one code-built merchant's bazaar stall (striped pavilion, kilim-draped
  counter with spices and jugs, brass lanterns lit while you can shop), `arcade-frontend/src/games/merchantStall.ts`.
  Chonk Sticks' stall frames rebaked with it; the Menagerie shows it as "Merchant Stall (shop)" for review.
- 2026-12-11: **deploy.sh works alongside other sessions** (owner: "work together with other sessions. add a lock
  file to the deploy script that times out ... only one deploy is running at a time"). Each deploy takes
  `.git/deploy.lock` (shared by all worktrees; waits up to DEPLOY_LOCK_WAIT=2700 s; a lock whose process died or
  older than DEPLOY_LOCK_TTL=3600 s is taken over), then ships origin/main from a fresh temporary worktree, so other
  sessions' uncommitted edits never block it; unpushed local commits are refused; the Deploy commit is pushed with
  rebase-and-retry. Secrets/terraform state are read from the main checkout. Tests: scripts/tests/test_deploy.sh.
- 2026-12-11: **Docker job queue.** `scripts/queue.sh run [--name L] -- <cmd>` / `status`: one Docker job at a time,
  FIFO, across all sessions and worktrees (tickets in `<git common dir>/nexin-queue`; dead jobs dropped, jobs over
  NEXIN_QUEUE_TTL=7200 s skipped). deploy.sh, build-push.sh, test-backend.sh, test-frontend.sh, art-image.sh queue
  themselves; nested calls (deploy -> tests -> build) run inside the parent's turn via NEXIN_QUEUE_HELD. Fixes
  parallel builds/tests/prunes breaking Docker and deploys. Tests: scripts/tests/test_queue.sh.
- 2026-12-11 Castle Squabble: every building upgradable to level 10 (owner ask). A level costs 40% of the base cost and
  adds +50% of its hp/damage (spawned units, tower arrows, shrine heal); income grows with the gold in it. Same gold
  buys a stronger army (square-law edge 1.43 at L10). Units drawn 7%/level bigger; buildings 3%/level taller in the same
  square, stone tint by tier (L4 limestone, L7 sandstone, L10 gold). Upgrade popover (click your building / U). Bots
  upgrade too. Details: docs/arcade/castle-squabble.md "Built (2026-12-11)".
- 2026-12-11 Bots perceive like players (owner: "ive seen bots attack me from off screen"). Shared `Sightings`
  memory (games/base.py): last-seen spot, heading, carry/low notes, fades. Flintlock bots fire only inside a
  player-sized screen (BOT_SCREEN 680 across / 554 up / 355 down, was the 760 fog radius) and hunters chase last-seen
  spots; Chonk bots hook/dodge only what the rocks let them see; Bounty bots hunt last-seen spots. Rule for all future
  bots: docs/arcade/README.md "Bots perceive like players".
- 2026-12-12: **Bots understand walls** (owner: "bots dont seem to understand the walls and sometimes just seem to get
  stuck behind them and not play the game"). `Sightings.guess(ok=)` walks a remembered heading and stops before a
  wall/cliff (a guess no longer lands inside a wall). Flintlock: a goal on a wall tile walks to the nearest open tile
  (`Arena.open_near`); a hunter forgets a remembered spot it can't reach instead of standing still. Bounty: bots walk
  round the walls (`base.walk_path`, visibility graph over grown wall corners, corner graph cached per layout, ~0.3 ms
  a plan) when chasing, hunting a memory or wandering; the centre orb spot (800, 500) was inside the centre block
  (unreachable, blocked an orb slot): now (680, 500) + (920, 500). Tests: arcade/tests/test_bot_walls.py.
- 2026-12-12: **Short deploy lock** (owner: "deploys shouldnt take this long" / "locks shouldn't last forever. they
  should take like 5 minutes"; "the lock holder will need to know they no longer have it"). deploy.sh runs tests and
  build/push (one priority-lane queue job per service) before taking `.git/deploy.lock`; inside it only pin, push,
  apply, rollout, stable (no Docker queue). origin/main moving meanwhile deploys the tested build. Lock: token +
  heartbeat refreshed per step; stale after DEPLOY_LOCK_TTL=900 s without one (old-format locks: 3600 s); waiters
  give up after DEPLOY_LOCK_WAIT=1800 s and print holder, hold time and step; a holder whose lock was taken over stops
  (exit 3, "lost the deploy lock to ...; nothing further applied"). queue.sh: `run --priority` / NEXIN_QUEUE_PRIORITY=1
  lane, FIFO per lane, turns claimed under a mutex. Per-phase timing line per deploy in `.git/deploy-times.log`.
  Tests: scripts/tests/test_queue.sh, test_deploy.sh, test_deploy_race.sh.

**2026-12-13 Matchmaker DB backup (matchmaker-spec §12 step 5).** CronJob `matchmaker/db-backup`: nightly 03:30
(Europe/Amsterdam) `pg_dump -Fc` of `nexin` to `/var/backups/nexin-db` on orangepi5b (eMMC), keeps 7, verified with
`pg_restore --list` before pruning. Restore one-liner in docs/feedback-workflow.md "Backups". Applied by
`infra/k8s/apply.sh` (not yet applied).
- 2026-12-13: **Checkers lobby + bot** (owner: "a screen ... that allow the host to wait for a player or to assign a
  bot"; docs/checkers-design.md §1, docs/tech/checkers-lobby.md). Live at f75953a5b293: in-game lobby (Black/Red, host
  Start with 3 s grace, "Start with 1 bot?"), board only after Start (roster locked), bot `games/bot.py` (alpha-beta,
  20k nodes / 250 ms, own thread pool; pod p95 250 ms, 87Mi peak). Live check passed except rejoining an empty lobby
  after "Back to games" (socket stays open + matchmaker's 60 s used-ticket hold). Not fixed: matchmaker-spec §13
  (owner rule: rosters fill in the launcher lobby) replaces this in-game lobby in its step 5 and reuses the bot.
- 2026-12-13: **Friendly game URLs** (owner: "the link for games should have a friendly name. the uuid in the url
  should be reserved for sessions NOT games"). Launcher game pages are `/games/<slug>` (name slugified:
  `/games/castle-squabble`); `/join/<uuid>` stays for sessions. `GET /api/v2/games` and `games/<slug>` return `slug`,
  invite info returns `game_slug`; same-name games get `-2`; old `/games/<game_id>` links still work and the page
  redirects to the slug. Code: `registry.slugify/game_slugs/resolve_game`, `share.gamePath`.

## 2026-12-13: launcher lobby rosters, sharing, listing pictures, synopsis (live)
- matchmaker-spec §10 sharing, §11 listing pictures (12/12 incl. Skimmer), §13 lobby rosters (steps 1-9), §14 how-to-play synopsis + phone layout: all live and live-verified.
- Live tags: matchmaker-backend d77689ab7b5b, arcade/checkers/holdem frontends + arcade-backend 137cc87669d6, game/holdem/TD backends f9f729050f17.
- §13 step 8: matchmaker refuses creatable registrations without `lobby` (draining old releases allowed, drain-only). Kill switch: env NEXIN_REQUIRE_LOBBY=0.
- Open (cosmetic): Checkers "Back to games" link low contrast; Hold'em "Blinds go up every: 10" has no unit; with a blocked clipboard the share link box covers a wrapped game name.

## 2026-12-15: matchmaker-spec §15 rejoin (shipped)
- Fixed-roster games are re-joinable as the same person: launcher "Your games" + "You're in this game" + Rejoin,
  `/rejoin/<session_id>`, reload keeps the seat (ticket stripped on hello, one hop via the launcher). Steps 1-8 built
  per the spec; step 9: What's new (Nexin, 2026-12-15) lists "Rejoin your game after a disconnect" and "Reload keeps
  your seat".
- P1/P6 measured (5 readings 1 min apart): matchmaker-backend 49/42/33/36/51m (was 258m), db ~32m steady (was 126m;
  target 30m). Heartbeats cause under 40% of the db's connection churn (App cache refresh, 12/min); the rest is other
  API traffic + autovacuum across 6 databases, so the pooling fallback was not applied (docs/tech/rejoin.md P1).
  matchmaker-backend `requests.cpu` 100m -> 62m (p95 51m x 1.2).
- 2026-12-16: **CloudFront free-tier warning (50% by Dec 16).** Found: origin logs (24 h, probes/heartbeats excluded)
  ~3.4k public requests/day, HeadlessChrome (our harnesses) 42%; unversioned TD/arcade art is no-cache (revalidated
  every load), and fresh headless profiles re-download everything. The game-server heartbeats (15k/h) are in-cluster and
  never touch CloudFront; game sockets stream 0.03-0.27 GB/h each. Changes: scripts/art-motion.py defaults to the local
  preview (`--live` opt-in) and reuses one browser context across views; CLAUDE.md "Live site traffic is budgeted";
  verifier mode=live = one short pass. Couldn't read CloudFront metrics: nexin-terraform lacks cloudwatch:GetMetricStatistics.
- 2026-12-19 **Deploys move to CircleCI** (owner: "deploy only finished work, configure kubernetes to run as a node
  that has access to the kube cluster and push from there"). Branch `ci-deploy`: plan/build/deploy pipeline
  (docs/deploys.md "CircleCI pipeline"), container runner in k3s (`infra/k8s/circleci`), IAM user `nexin-ecr-ci` and
  ECR `nexin/private-sfx` (terraform), agents commit to `work/<topic>` branches; main = deployable. Not live yet:
  needs the owner's OK for the runner token, the CI access key and a GitHub deploy key.
- 2026-12-11: **Docker job queue.** `scripts/queue.sh run [--name L] -- <cmd>` / `status`: one Docker job at a time,
  FIFO, across all sessions and worktrees (tickets in `<git common dir>/nexin-queue`; dead jobs dropped, jobs over
  NEXIN_QUEUE_TTL=7200 s skipped). deploy.sh, build-push.sh, test-backend.sh, test-frontend.sh, art-image.sh queue
  themselves; nested calls (deploy -> tests -> build) run inside the parent's turn via NEXIN_QUEUE_HELD. Fixes
  parallel builds/tests/prunes breaking Docker and deploys. Tests: scripts/tests/test_queue.sh.
- 2026-12-19: **Monitoring live** (docs/monitoring.md): Prometheus + node-exporter + kube-state-metrics + Grafana in
  namespace `monitoring`; dashboard "Nexin load" at https://grafana.loki-console.com (admin password in
  infra/secrets/monitoring.env). Shows per-pod CPU (1.0 = a Python backend saturated), CFS throttling, Traefik
  latency, node CPU/temperature/clock. Only checkers game-backend has a CPU limit.
- 2026-12-19: **Arcade game-loop timing** (docs/monitoring.md): arcade-backend serves Prometheus metrics on :9102
  (tick, bot-thinking and view-sending time per game, loop lag, live rooms/bots/humans); dashboard row "Arcade game
  loop". Only new arcade releases have it (draining ones are frozen).

- 2026-12-20: Of Fire and Fang vampire wings SHELVED by the owner, to revisit later (note in docs/arcade/of-fire-and-fang.md, wings section). WINGS_LIVE stays False.

- 2026-12-20: feedback round (2026-12-19) 12/13 shipped; axe swing + 13bef1b6 paused, see docs/todo-axe-swing.md

- 2026-12-25: **Nexin Nebula Release 1 live** (c1b9ec9c, 06:43; docs/arcade/nexin-nebula.md): Scouts, one station, bots, 2 to 4
  teams of 12 ships in all, drop-in. Live pass with two browsers: 8 of 8, 60 fps at 180-190 ms ping. Pi 5 tick at most 0.76 ms.
  Nobody has listened to its 12 sounds yet. Next: Release 2 (gold, shop, Scout upgrades), then Release 3 (five hulls).
  Can wait: minimap overlap in windows under about 1100 px; a second reload within 30 s ends on the arcade's game list.
  To look at: a first launcher visit preloads about 82 MB of games (the live check used about 437 MB in private windows).
- 2026-12-25: **Nexin Nebula Release 2 live** (a9238602, about 10:44): Scout garage with gold, the shop (B), 10 parts, bots that buy,
  kill rewards that grow with streak and survival, 7 new sounds, Menagerie previews on the Terrain page. Live check passed (60 fps at
  about 180 ms ping, reload and late join keep gold and parts).
- 2026-12-25: **Nexin Nebula balance update live** (07c4957a, about 11:47): hulls +10%, up to 3 extra gold per second for a team that is
  behind on kills, new 3-team docks dealt at random, a held key no longer launches a docked ship. Bot matches: median ship life 88 / 85 /
  87 s for 2 / 3 / 4 teams; 19 of 200 two-team matches one-sided at 10 minutes. Known: with 3 teams the lower right dock wins about half.
  Next: Release 3, five bigger ships, on work/nexin-nebula, work/nexin-nebula-game and work/nexin-nebula-art, behind the `hulls` switch.
- 2026-12-25: **Nexin Nebula small update live** (9f0d6e09, about 13:04): a ship launches towards the station before the mouse has moved,
  station and ship art at about half the triangles, the Scout breaks up along ragged edges, models load from versioned addresses. The
  server rules for the five bigger ships are in, switched off (`hulls` False). Next release: `public/models/nebula` can be deleted.
- 2026-12-25: **Nexin Nebula steering options live** (1595522b, about 14:45; owner feedback): an options popover (O) with "Follow the ship"
  (new default: W flies towards the crosshair, S backwards, A and D sideways) and "Follow the screen" (as before), kept in the browser.
  Live check passed. Open with the owner: S as the first key in the dock launches forward first.
- 2026-12-25: **Nexin Nebula Release 3 live** (337968000, about 16:55; docs/arcade/nexin-nebula.md): five bigger ships (Interceptor, Fighter,
  Gunship, Missile frigate, Dreadnought) with two guns each, paid for in installments that survive death, bots that fly all six, up to 5
  extra gold per second for a team behind on kills, a shop that fits low windows (Castle Squabble's Build menu too). Bot matches: 13 of 200
  two-team matches one-sided at 10 minutes. Pi 5 step at most 1.15 ms with all six ships. Off switch: `hulls` False in a new commit.
  Open: one team runs away with minutes 1 to 6 in 24% of two-team matches (target 20%), look at the first 40 matches between people;
  nobody has listened to the 19 new sounds; S as the first key in the dock launches forward first (asked the owner).
- 2026-12-25: **Skimmer Skirmish steering fix** (feedback bb7292bd; docs/tech/skimmer-skirmish.md C6): during a network hiccup the client
  replayed only one usual round trip of your inputs, so a turn stalled after ~22 px; it now replays all of them (up to 1 s). Input packets
  stay under the server's rate limit, lost key and mouse releases no longer stick, and E fires the special too (Opera's gestures use the
  right button; a page can't turn them off). Lag measured the same day: the arcade loop is on time (99% within 2.3 ms), the home network
  answers in ~4 ms, but the public path Amsterdam -> us-east-1 -> home is ~200 ms. Moving the proxy to
  Europe is NOT the fix (owner): the other player is in Canada, near Virginia, and crosses the Atlantic to the Pis either way.
- 2026-12-25: **Chonk Sticks feedback 69ff784b + 94dd9664** (docs/arcade/chonk-sticks.md, last section): hook length and top hook speed 10%
  down, the hook head points as thrown along each leg (turns only at bounces, out and home), one fixed key per item (F Q C E X Z, Stop on R),
  and a game over screen that fits without scrolling. By formula gold/min rises 7-11%; length + speed builds now beat pure speed by up to 1.32.
- 2026-12-25: **Chonk Sticks gold** (owner: at most one maxed stat a match; docs/arcade/chonk-sticks.md, last section): a stat's levels cost
  250 rising by 18 (8,420 to max, was 2,000), permanent items 700-2,500, income unchanged. By formula no player earns two maxed stats (16,840)
  at a default kill limit.
- 2026-12-25: **Bots never play for a person** (owner's hard rule), all arcade games, Nexin Nebula too: no-show and
  disconnected seats stay theirs and stand still (no stand-ins in Capture the Flag, Castle, Skimmer; no bot-driven chonks), Een passes a late
  or away turn by a clock rule that chooses nothing, a player's vampire in Of Fire and Fang is warned of the sun but never walked to shade.
  `test_no_takeover.py` runs every game with an idle, an absent and a dropped-out player and fails if anything is chosen for them.
- 2026-12-25: **Bots never decide for people, in every arcade game** (owner's hard rule, CLAUDE.md). Live 21:51 (7f04b9e2: Chonk Sticks, Een,
  Castle Squabble, Capture the Flag, Skimmer Skirmish, Of Fire and Fang) and 22:09 (a9410809: Nexin Nebula). Idle, late or absent people's
  characters stay theirs, unplayed; `test_no_takeover.py` guards every game. Een: a turn that runs out draws and passes, and 5 minutes
  without a card ends the match. Nebula: a leaver takes ship and gold along, a bot fills the seat as its own pilot.
  Also live (a9c23dd0, 20:08): Nebula's docks open together at the start, bots count their own crew (2 and 3 teams), a break-off hint.
  Open: whether a person's enchanted wolf (Fang) hunts by itself by day (asked the owner); Een's "Nobody won" results heading reads oddly;
  long Nebula death tips may be cut off at 1024 wide; test_fang_night11's seeded night-1 contact test (sim) fails, also before this change.
- 2026-12-26: **Way back into a match live** (0214a51f, about 07:17): Een joins the games a reload goes back into, one click on "Go back to
  your game" (also on "Connection lost."), the launcher offers Rejoin after about 6 s. Live check in Een passed; the other seven games were
  checked locally only. The first build (d6fc7b61) failed in CI: a test read a file of another service, which the build container doesn't
  have. Checks across services belong in `scripts/tests/` (see `test_rejoin_games.sh`).
  Also live that night: Nebula counts a first key press made while loading; all arcade games start with browser storage blocked.
  Follow-ups for another session, none urgent:
  - Nexin Nebula: the list at the end of docs/arcade/nexin-nebula.md.
  - Rejoin: after "Connection lost." and one click back, a reload within 30 s lands on the launcher and needs one more click on Rejoin;
    an ended match's address opened within 30 s says "Couldn't get you back into your game." instead of "This game has ended."
    (`arcade-frontend/src/rejoin.ts`, `matchmaker-frontend/src/v2/RejoinPage.tsx`).
  - The launcher itself stays blank when its own browser storage is blocked (the arcade's answer is `arcade-frontend/src/storage.ts`).
  - Chonk Sticks has no clock, so one idle person can keep a match open.
  - Still waiting for the owner's answer: whether a person's enchanted wolf (Fang) hunts by itself by day (`_wolf_hunt` and `on_hurt` in
    `fang_creatures.py`; if not, add creatures to `test_no_takeover.py`).
- 2026-12-26: **Skimmer Skirmish feedback edfd9d5d**: lasers, missiles and bouncing lasers never end in mid-air on their shooter's screen, and
  Orbital Yards (the default map) has no conveyors any more. Rules and numbers: docs/arcade/skimmer-skirmish.md, "Owner feedback edfd9d5d".
- 2026-12-26: **Public "Nexin stats" dashboard** for the owner's iPad (docs/monitoring.md): sessions, minutes and feedback per game over the
  past day and week, DAU and MAU. The matchmaker now records play per session and hour (`api_play_hour`); Grafana shares this one dashboard without a login.
- 2026-12-26: **Nexin stats counts only real people** (owner): automated players on the live site are marked when they pick a name
  (docs/monitoring.md). Grafana 13.3.4; its pod can reach only DNS and Prometheus (NetworkPolicy `grafana-egress`).
- 2026-12-26: **Skimmer Skirmish**: bot habits and dodging scale with difficulty, allied ships block allied shots (not grenades), nobody leaves the
  pen until they move, and the laser fires harmlessly in the pen. Bots have no fixed roles any more: each takes whatever job is most useful right now. Rules and numbers: docs/arcade/skimmer-skirmish.md, "Owner rules 2026-12-26".
- 2026-12-26 Newest versions everywhere (owner rule; docs/vulnerabilities.md): k3s v1.37.4 on all nodes, Pis on kernel 6.18.65 with
  automatic security updates, Python 3.15, Django 6.1, Node 26, Vite 8, Vitest 5, Traefik 3.8.3, Grafana 13.4.1, build
  engine Docker 29. Public pods can no longer reach the home network, the nodes or the internet
  (infra/k8s/network-policies.yaml). The nightly backup now dumps every database (it only had the launcher's). Before the
  change: /var/backups/k3s on the Orange Pi (cluster database, token, dump of all databases). Postgres 17 -> 19 the same day
  (owner OK; docs/tech/postgres-upgrade.md; the 17 files stay in claim `postgres-data`), then the Orange Pi's OS updates and restart. Weekly check: scheduled Claude task, report only.
- 2026-12-27: Of Fire and Fang, owner's 2026-12-21 workshop designs ("build it", 2026-12-25). Steps SD, VB, RP, VS, UD, TP, orders, ST and LS are live.
  Live today, in order: 50d88759 (torch shadows), d07a55fe (raids, burnt nests, soft shadow edges, cheaper crowds, bots finish walls),
  510b5d32 (walls go round a person's building, hint before the click), d81f6209 (match crash past 40 bodies), 84333554 (all games loaded
  at pod start, slow first tick gone; 12 games in 1.5 s on the Pi, 98 MiB idle).
  - Two-day check, due 2026-12-29 (docs/monitoring.md, "First rollout with games loaded at start"): `arcade_gc_seconds` generation 2 under
    20 ms (none had run yet), pod memory levels off (103 MiB idle before, 116 after three matches). First live 6v6 reading: tick mean 6.5 ms, p99 about 14.
  - The better vampire bot (VB4) is live since 23:51 as 54420048, with the way-home cure (owner: "ship it"). Not run on that commit: the sim
    suite, the 32/44 comparison and a playthrough (nobody plays yet).
  - What comes next (proposal the owner asked for; docs/arcade/of-fire-and-fang.md, "What comes next"): an easier first match, the hero's
    crimson cloak, then dogs and refugees, which need a design workshop with the owner first.
  - Open with the owner, nothing waits: danger at night behind a finished wall ("Numbers (VB4)": A climb where it's dark, B a reason to go
    out, C leave it; C holds); may soldiers lay down their weapon; does the town wall throw torch shadows too.
  - Later: Easy's small version, all-bot matches' two old vampire faults (changes the 44). Known red sims, unchanged: seeded 6v6 Normal
    night 1 contact, nights 1 to 3 [6-6-easy].
- 2026-12-29: **Owner feedback f4e2a806, 3e65ed4f, 1b5f4101, 8872185d plus "disable gestures on Opera"**, one batch.
  Plan index: last section of `docs/arcade/flintlock-flags.md`; requirements `docs/tech/feedback-2026-12-28.md`.
  - Bounty Hunters: stab wedge 64 u, 60 degrees each side, judged where a person saw the target (up to 0.35 s back);
    lobby setting for bot skill, default normal.
  - Capture the Flag: no early end; your own flag must be home to score; jump cooldown 0.25 s; starts with the volley
    gun, reload by balls fired; fixed gadget keys Q E R F G; one picture atlas; guns stay in hands in fog.
  - Skimmer Skirmish: own flag home to score; grenade and bouncing laser cooldown 0 (charges stay); three bouncing hits
    kill; lasers drawn along the angle flown; own ship moves evenly on an uneven line (`scripts/skimmer-hitch.mjs`).
    Framerate badges in all games show the slowest frame of the last second.
  - Opera: a page can't switch mouse gestures off. Back inside a match is swallowed, reload and close ask first, the
    launcher names the two Opera settings (`docs/browser-gestures.md`). Not tested in a real Opera.
  - Open: Skimmer bot rally check fails on about half the seeds, before and after this batch (note in the test);
    musket, volley and mortar gun models need low-detail versions before they can replace the blunderbuss model in hands;
    the owner's own connection has not been measured for hitching.
- 2026-12-30: **Owner feedback 4832b484**, Skimmer Skirmish power-ups: EMP, gas and gravity are one shot each (gone after 30 s
  unused, no refill), and taking the enemy flag loses every power-up. Bots throw their one gas at any enemy in range.
  Rules: `docs/arcade/skimmer-skirmish.md`, last section, "One use".
- 2026-12-31: **Owner feedback 6660c761 (freezes)**, Of Fire and Fang: every shader is built and drawn once behind the loading
  screen, and there are 57 instead of 82 (human's page) and 134 (vampire's). `docs/tech/of-fire-and-fang.md`, "The rehearsal";
  check with `arcade-frontend/scripts/fang-firsts.mjs`. Open: the load time on Windows with Firefox has not been measured.
- 2026-12-31: **Owner feedback 6660c761, beb6f29d, ccd6961d, b22843ac, 735c3042, 8269fe58**, Of Fire and Fang: gates lock (L) at
  dusk and night; archers are drawn on the tower platform and free ones man empty towers; villagers come in at night, also with no
  torch lit; vampire bots on Normal and Hard keep coming back all night; by day the bell rings only for a foe that attacks or is in
  town; F takes only the villager you chose. Rules: `docs/arcade/of-fire-and-fang.md`.
- 2026-12-31: **One server per game, autoscaled and drained** (owner's design, `docs/game-servers.md`), Checkers first: each pod
  holds one game, an autoscaler keeps two with room ready, and an update or a Pi drain lets games finish on the old servers while
  new games start on the new version. Replaces the plan to move more backends to release files. The first deploy of this still ends
  running games once (the old servers don't know how to drain). Next: Hold'em, Tower Defense, the arcade.
- 2026-12-31: **Nexin Tanks** (owner's design: `docs/arcade/nexin-tanks.md`; plan: `docs/tech/nexin-tanks.md`; look:
  `docs/art/nexin-tanks.md`), built in small steps the owner plays along the way. Build 1: four sites on a 512 x 512 map of rock and
  lava, driving, the cannon, the holding cell; up to 16 people, no bots. Build 2: cities with
  coins, research, factories, housing, turrets, traps, mayors and joining (live, looked at on the site).
  Build 3: orbs, rockets, pointers, scores, and bots that start, build, defend and raid cities (live as
  e602c092, bots seen arriving on the site). First owner feedback (2027-01-01): the holding cell is inside the command centre, no free house, no gun until you
  pick up lasers from your own factory (bots too), the mayor drives a tank model of their own, laser and base turret research first, 30 s
  each with a notice, and the build menu shows only what can be built. Second round (same day): buildings fit on all
  open ground near the centre and a refusal says why, bots drive rounds and make way for the mayor, tanks no longer push each other,
  and arrive on the command centre's bay, so no ground is reserved. Third round: hospitals need no research and have no limit, a lab costs 0.5/s,
  the laser is a gun (4 per city), 10 turrets of each kind, bots leave a new city alone. Fourth: the build menu is a plain dropdown on right click
  (or B) that never resizes; one fire key (Space or left click: rockets first, then
  the laser); two research lines in the owner's order (laser, bomb,
  medkit, orb, rocket, DFG; turret, mine, plasma, wall, sleeper); a city can be orbed with 11 buildings or an orb factory.
  Rock and lava fill whole squares of the building grid (map redrawn). Bots make orb runs as a team (1 in 4 succeeded in
  simulated games on the old map; on the smaller one about 1 in 20 of twice as many runs, 2 cities in 16 games of 14 min: defenders are home more.
  Tried without gain: dash from 36 tiles, longer hold, weakest target first, two raiders, fight outside first, orb speed 0.88), mayors stay home, bot cities no longer stall; bazookas are guns (4 a city); pages are told nothing of rivals they have not met. New map (owner, 2027-01-02): 352 x 352, half a minute
  between centres, nothing mirrored, every city with its own lava and rocks and its own bot plans; items, factories and turrets redrawn so each has
  its own outline and colour. Next: its own servers, saved scores (needs a Discord application from the owner), saving a
  running game. Engine sound: recordings chosen, not downloaded yet (Epidemic Sound, military vehicles: "Tank, T-72, Exterior, Engine
  Idle, 1400 Rpm, Close" and "Tank, BMP 1, 31, Exterior, Normal Movement, RPM, Tracks").
- 2027-01-02: **Hold'em and Tower Defense: one server per game too** (`docs/game-servers.md`). Updates and Pi drains let their games
  finish; a server also waits until the last hand or play is saved. One shared router base (`infra/k8s/game-router`). Left: the arcade. Live since 03:10; a Checkers
  game went through its own update, a Hold'em and a Tower Defense game were played and saved. Two mistakes on the way: new games of
  both were unreliable 01:31-01:50 (settings applied before the images; the autoscaler now handles that), and two shared copies of
  `protocol.ts` weren't updated, which failed the launcher and arcade builds until fixed.
- 2027-01-02: **Nexin Siege step 3, first playable, live** (f9a3cc95, 07:34): up to 12 people and bots, Cinder Basin, 1 to 5
  flags. How it works: `docs/tech/nexin-siege.md` "Step 3 as built"; choices made: `docs/arcade/nexin-siege.md` "Open decisions" 3 to 8.
  Checked on the site: launcher, lobby, Start, walking out of the camp, shooting, 60 FPS, no page errors; Nexin Tanks still starts; Menagerie
  pages for rifleman, heavy, medic and the base room. Two real people in one live match: not tried yet.
- 2027-01-02: **Nexin Siege step 4, money, shop, weight, heavy and medic, live** (03594c18, 08:50). Checked on the site: one click buys the ready-made set,
  a class change gives its kit, no page errors. Load test again on a Pi: 32 people within the limits but for one send of 15.2 ms (42% of a core). The
  shotgun's share of bot kills went from over 50% to 19%. First build failed on a test that read a page file the server image doesn't have; for 25 min the new
  page ran with the old server (matches worked, the shop sold nothing). Crash counters and their
  Grafana panels came with the deploy. Next: step 5 (engineer), then 6 (infiltrator, art done), 7 (car). Bug Hunt: map and art brief approved on `work/siege-bughunt-map`.
- 2027-01-02: **Nexin Siege step 7, the armoured car, live** (1f06928d, 17:38): engineers start one in a workshop, it is paid in parts and built by one or two,
  driver and gunner, runs people over, can be shot to pieces and repaired. Live pass, engineer and infiltrator: 60 FPS, about 180 ms, no page errors, 90 MB.
  Not seen live: a car itself (bots build none). Pi, 24 people + 16 bots + 4 cars: step 5.2 ms of 6, sending 3.1 of 7; cars at full speed still to be measured.
  Also fixed: two arcade page tests left behind by one server per match, which had stopped two builds. Next: 6c (grenades, smoke, pulse), then Bug Hunt H1 with its switch off.
- 2027-01-02: **Nexin Siege step 6b, ballistic and energy weapons, live** (5cc5074a; owner: "there are 2 basic types of weapons: ballistic and energy"). Ballistic guns use bullets
  you buy (bought on return by default); plasma rifle, carbine and sniper need no ammo but an energy core that weighs 5 kg. Live pass: engineer and infiltrator, 60 FPS, about 190 ms,
  no page errors. Not seen live: a finished turret (refused: "Too close to a safe area"), firing a plasma gun, the scope, the sensor. Three small faults are fixed on work/siege-step7:
  an old ammo bill shown after a reload, a set forgetting the magazines left behind, one fill not being enough near the weight limit.
- 2027-01-02: **Nexin Siege step 6, the infiltrator, live** (d7719a78, 12:00): invisibility, blade from behind, plasma sniper with a scope, the engineer's
  sensor; your own soldier shows his sprint; the shimmer was too weak to see on dark earth and is stronger. Reviews: game-designer, cto (one fault: who
  was built over could land in a wall or off the map, fixed), art-director, tester PASS. Live: infiltrator class, set, invisible, walking and back, 60 FPS,
  ~180 ms, no page errors. Not seen live: a finished turret ("No room for it there", beside a rock), the sniper's scope, the sensor.
- 2027-01-02: **Nexin Siege: smooth enemies, slower running, live 2027-01-02 10:57** (7593d2ee; owner: "move speed is too fast. and enemies are skipping around too much").
  Everybody runs 25% slower; others are shown where they really were, 3 steps behind, instead of guessed ahead: skips per visible enemy from 16 a second
  to 0.04 (recorded bot fights, 190 ms); shots are checked against what the shooter saw (at most 0.13 s back for people). Live: new release served,
  60 FPS, 181-210 ms, no page errors, class and shop work. Not seen on the live site: a turret built to the end (the test soldier, slower now, was
  still in the safe area), and skipping wasn't measured there.
- 2027-01-02: **Nexin Siege step 5, the engineer, live** (31cf386b, 10:12): gun and rocket turrets, barricades, repairs; everything is drawn
  once behind the loading screen. Measured on a Pi: 32 people with room, 50 just misses the sending limit, two matches of 24 fit in one pod
  (`docs/tech/nexin-siege.md`). Checked on the site: became an engineer, bought the set, put down a barricade, 60 FPS, no errors. **Not yet
  seen on the site:** a turret built to the end (the spot was too near the camp); it worked locally. Do it with step 6's check.
  Next: step 6 (in review soon), 7 (car; art done on `work/siege-scene`), 8 (teams, 32 people). Bug Hunt art: Scuttler done, ground and
  landmarks in progress (`work/siege-bughunt-art`, `work/siege-bughunt-land`).
- 2027-01-02: **Nexin Tanks: turrets outrange every gun, guns destroy everything** (owner). Turrets reach 14 tiles and take 1 s to aim at somebody new;
  laser and bazooka 11 from the muzzle; backing up is faster (4.5) and brakes harder, so one shot and out works. Buildings have 600 health and burn when
  damaged; mines, DFGs, bombs, walls, turrets and buildings of any team can be shot, by people also their own. Bots use the same attack (`_peek`).
  Numbers and why: `docs/arcade/nexin-tanks.md` "Turret aim". Running games keep the old rules.
- 2027-01-02: **Games run only while they are played** (`docs/game-servers.md`; owner: "the idle state shouldn't actually cost hardly
  anything"). A game announces itself at its deploy; Start makes a server for that one match (Checkers live: 3.3 to 3.9 s), which stops
  when the match is over. Checkers live since 12:29, then Hold'em, Tower Defense and the arcade. Gone: spare servers, the autoscaler, the
  arcade's releases. All live since 15:20 (Hold'em 5.2 s, Nexin Tanks 4.6 s, Een 4.0 s to start). Then one web server and one
  router for all games' pages (`infra/k8s/games`), live since 15:36. What runs for the games while nobody plays reserves 100m CPU and 128 MB
  (before: 1,620m and 1.4 GB).

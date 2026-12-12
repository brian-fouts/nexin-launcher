# Release-based deploys (deploys don't wait for players)

Feedback 2026-12-08 step 16, option A of the deploy plan (https://claude.ai/artifact/DJrg4XX35o4RqVoszASwME).
Owner: "if people are playing the games forever ... that should not block deploys".

A game backend that opts in runs one Deployment + Service per **release** (release id = image tag, the git SHA).
A deploy starts the new release beside the old ones; the old ones keep their matches and take no new ones (they
**drain**). No deploy waits, and draining has no time limit. At most 3 releases are live per backend (newest + 2
draining); a 4th deploy stops the oldest draining release (an empty one first) and prints the sessions that ends.

## Opt-in

A backend opts in by having `infra/k8s/<ns>/<service>.release.yaml` (a template; see the arcade one). The next
`scripts/deploy.sh <service>` then swaps the old single Deployment (`#@legacy <file>`) for the rendered
`<service>-releases.yaml` in the kustomization, and removes the old Deployment once the new release is up (that one
deploy still ends the old pod's matches: it has no per-release route). Enabled: **arcade-backend**. Next:
tower-defense-backend, game-backend, holdem-backend (each needs the SDK release/draining arguments, a per-release ws
route in its backend and frontend, and a template).

Singleton games (one persistent world) can't opt in yet: the matchmaker's `Registry.register` replaces every other
server of a singleton game, which would drop a draining release's world. The SDK raises if `release=` is set for one.

## How it works

| Piece | What it does |
|---|---|
| `scripts/deploy.sh` | Renders the new release, keeps the live ones (their blocks frozen: re-rendering would restart a draining pod), drops drained ones (no live sessions; the previous newest always drains for one deploy) and ones with no ready pod, applies the cap, waits for the new release, then switches the shared Service/ConfigMap to it (a "Switch" commit, so /api and plain /ws never point at a pod that isn't up), deletes unlisted Deployments/Services and logs their sessions (control characters stripped). A deploy also drops the old generated `<service>-config` (`#@legacy-config`) from the kustomization, and gc deletes its ConfigMaps once the old Deployment is gone. Lock, never-downgrade, check_source and tests unchanged; redeploying the newest tag changes nothing. |
| ConfigMap `<service>-release` | `current: <newest tag>`, mounted as a volume: a release whose tag differs is draining (updates without a restart, within about a minute). |
| SDK (`nexin_game`) | `release=` puts `?r=<tag>` in every new session's connect URL; `draining=` is reported at register and on every heartbeat; `write_status()` writes the live sessions to `/tmp/nexin-status.json`, which deploy.sh reads with `kubectl exec` (no new network endpoint). |
| Matchmaker | New sessions and rematches go to the newest non-draining server; a draining server keeps its sessions (resume, watch). |
| Routing | `/r/<tag>/ws` → that release's Service (Ingress `<service>-releases`); `/api` and plain `/ws` → the newest. `/internal` is never routed. Each release registers its own Service as control URL. |
| Frontend | Reads `?r=<tag>` (hex only) and opens `/r/<tag>/ws/...`; without it, `/ws/...`. |

## Resources (tech R2)

3 arcade releases request 750m CPU / 384Mi. Everything on the workers then requests about 1.15 CPU / 1.1 GiB, well
inside 2 workers (one of 3 down: 8 CPU, 15.7 GiB). `infra/k8s/tests/test_k8s.sh` checks this on every run.

## Deploy order for the first enable

matchmaker-backend (draining-aware placement) and arcade-frontend (`/r/<tag>/ws`) first, then arcade-backend.
In the wrong order nothing breaks, but draining releases may still get new sessions or reconnects may land on the
newest release, as before.

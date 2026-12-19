# Deploys

## CircleCI pipeline (owner 2026-12-19)

Owner: "deploys are a big bottleneck ... deploy only finished work, configure kubernetes to run as a node that has
access to the kube cluster and push from there". Local deploys from the Mac (Docker queue + deploy lock) are gone.

- **`main` is deployable.** Only finished, tested work is merged to `main`; every push to `main` deploys the services
  it changed. Work in progress lives on branches; pushing a branch runs nothing.
- **plan** (`.circleci/config.yml`, setup workflow, main only): `scripts/ci/plan.sh <base> HEAD` maps the files
  changed since the last full deploy (tag `ci-deployed`, moved forward by each successful deploy job; so a failed
  pipeline's services go out with the next push) to services (service folders; `sdk/python` → the SDK backends; `private-sfx.lock` → the sfx frontends;
  `infra/k8s` alone → an apply) and continues with the generated pipeline. Nothing deployable: a no-op.
  Each service is diffed from the commit its running image was built from (its `newTag` in the kustomization;
  owner 2026-12-19: "only rebuild services that actually change"), so it rebuilds only when its own inputs changed
  since. Test files (`*/tests/*`, `*.test.ts(x)`) and `*.md` count as no change. A pin unknown to git falls back to
  the base above.
- **One at a time** (owner 2026-12-19: "only 1 deploy at a time", "block a second build"): build jobs share one
  CircleCI `serial-group` and deploy jobs another, so only one build and one deploy run at once. CircleCI skips an
  older pipeline's waiting job once a newer one joins the group (by design, not configurable), and jobs whose commit
  a newer push (not a `[skip ci]` Deploy commit) replaced skip themselves (`scripts/ci/superseded.sh`): the newest
  pipeline plans from each service's running image, so it ships those changes too. (One shared group for build and
  deploy starved deploys: each finished build's deploy was skipped for the next pipeline's build.)
- **A failing service doesn't hold back the rest**: the build job tries every service and records the ones that
  passed (workspace file `built`); the deploy runs after the build passed *or* failed and ships what built. The failed
  one keeps its old pin, so the next push retries it; the pipeline still shows red. The deploy job never skips as
  superseded (that starved deploys while pushes kept coming); only builds do.
- **build** (one job per pipeline, CircleCI cloud `arm.medium`, native linux/arm64, services one after another): `scripts/ci/build.sh <service>`:
  shared-art and sound-catalogue gates, the service's tests (backends in the image just built), push
  `<repo>:<12-char SHA>` to ECR as IAM user `nexin-ecr-ci` (CircleCI project env AWS_ACCESS_KEY_ID/SECRET).
- **deploy** (one job, CircleCI container runner inside k3s, resource class `brian-fouts/nexin-deploy`,
  `infra/k8s/circleci`): `scripts/ci/deploy.sh <services>` runs `DEPLOY_CI=1 scripts/deploy.sh`: pin tags, commit
  "Deploy ... [skip ci]", apply, rollout, releases/drain/gc, verify-art, move `stable`, push main with a GitHub deploy
  key. The runner only dials out (no inbound to the home network). `maxConcurrentTasks: 1` serializes deploys,
  replacing the deploy lock. The job pod's ServiceAccount (`circleci/default`) is cluster-admin: apply.sh manages
  namespaces, CRDs and cluster roles. `scripts/ci/bin/ssh` turns deploy.sh's `ssh <server> sudo k3s kubectl ...`
  into plain kubectl and refuses anything else.
- **Secrets**: apply.sh (run from the Mac) copies `infra/secrets/circleci.env` (RUNNER_TOKEN, CI_AWS_*),
  `github-deploy-key` and the app env files into Secret `circleci/nexin-deploy`, and the runner token into
  `circleci/circleci-runner-token`. In CI, `NEXIN_SECRETS_FIXED=1` makes apply.sh fail rather than generate a value.
  The project is open source, so build logs are public: never print a secret.
- **Epidemic sfx**: licensed files can't be in this public repo. `scripts/private-sfx.sh push` (Mac) packs
  `private-sfx/<host>/` into ECR image `nexin/private-sfx:<content hash>` and writes `private-sfx.lock`; commit it.
  Frontend builds pull it.
- **Break-glass**: `DEPLOY_LOCAL=1 scripts/deploy.sh <service>` on the Mac runs the old local flow (queue + lock).
  Only when CircleCI or the runner is down.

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

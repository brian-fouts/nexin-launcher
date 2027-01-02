# Deploys

## CircleCI pipeline (owner 2026-12-19)

Owner: "deploys are a big bottleneck ... deploy only finished work, configure kubernetes to run as a node that has
access to the kube cluster and push from there". Local deploys from the Mac (Docker queue + deploy lock) are gone.

- **`main` is deployable.** Only finished, tested work is merged to `main`; every push to `main` deploys the services
  it changed. Work in progress lives on branches; pushing a branch runs nothing.
- **plan** (`.circleci/config.yml`, setup workflow, main only): `scripts/ci/plan.sh <base> HEAD` maps the files
  changed since the last full deploy (tag `ci-deployed`, moved forward by each successful deploy job; so a failed
  pipeline's services go out with the next push) to services (service folders; `sdk/python` → the SDK backends; `private-sfx.ref` → the sfx frontends;
  `infra/k8s` alone → an apply) and continues with the generated pipeline. Nothing deployable: a no-op.
  Each service is diffed from the commit its running image was built from (its `newTag` in the kustomization;
  owner 2026-12-19: "only rebuild services that actually change"), so it rebuilds only when its own inputs changed
  since. Test files (`*/tests/*`, `*.test.ts(x)`) and `*.md` count as no change. A pin unknown to git falls back to
  the base above.
- **One at a time** (owner 2026-12-19: "only 1 deploy at a time", "block a second build"): build jobs share one
  CircleCI `serial-group` and deploy jobs another, so only one build and one deploy run at once. CircleCI skips an
  older pipeline's waiting job once a newer one joins the group (by design, not configurable); the newest pipeline
  plans from each service's running image, so it ships those changes too. (One shared group for build and
  deploy starved deploys: each finished build's deploy was skipped for the next pipeline's build.)
- **When a build skips itself** (`scripts/ci/superseded.sh <service>`, owner 2026-12-25 "Fix the deploy system"): only
  if its changes are live already, or a newer push changes *the same service*. A push that doesn't touch the service
  never cancels its build (one docs push a minute had kept arcade-frontend from being built at all), and a service that
  is itself pushed all the time is built anyway once its oldest change has waited 10 minutes on `main`.
- **Is my commit live? Green doesn't say so.** CircleCI has no "skipped" result for a job that skips itself, so a
  skipped build shows as success. Ask `scripts/ci/live.sh [--wait <minutes>] <commit>`: it names every service that
  doesn't have the commit's changes yet, from the tags `main` pins and what the cluster runs (so it also sees a
  rollback), and uses no API quota. Use it before `scripts/feedback.sh ship`. The deploy job's log lists each build as
  built, SKIPPED (and why) or FAILED.
- **A new game stops both frontend builds until it is in the sound catalogue** (2026-12-31, Nexin Tanks): add its name to `games` in
  `matchmaker-frontend/src/pages/sounds.json`, and to each clip it uses. Check before pushing:
  `node scripts/tests/test_sounds_catalog.mjs | grep ^FAIL` (lines about private-sfx files missing on this machine don't count).
- **A failing service doesn't hold back the rest**: the build job tries every service and records the ones that
  passed (workspace file `built`); the deploy runs after the build passed *or* failed and ships what built. The failed
  one keeps its old pin, so the next push retries it; the pipeline still shows red. The deploy job never skips as
  superseded (that starved deploys while pushes kept coming); only builds do.
- **build** (owner 2026-12-19: "parallelize and cache", "use my own resources", free CircleCI tier): one job per
  changed service, side by side, all in the job group `builds`. The group holds the build serial group until every job
  in it is done, so one pipeline builds at a time while its services build in parallel. `builds-done` closes the group
  after each build passed or failed, so the deploy still ships what built. The jobs run as pods on the Pis through
  the same container runner as the deploy, never on CircleCI cloud machines (only the tiny plan job does). Each pod
  uses its Pi's Docker engine (DaemonSet `circleci/build-docker`, capped at 3 CPUs and 5 GiB so the games on that
  Pi keep a core). The engine keeps its layer cache, base images and each frontend's `node_modules`
  (`/var/lib/nexin-build/nm/<svc>`) between builds. The checkout goes to `/var/lib/nexin-build/work/<pipeline>-<svc>`,
  a host path the engine sees at the same place, so the tests' `docker run -v` mounts work. `scripts/ci/build.sh
  <service>` runs the shared-art and sound-catalogue gates and the service's tests (backends in the image just built;
  frontends skip the vite build check, which the image build does), then pushes `<repo>:<12-char SHA>` to ECR as IAM
  user `nexin-ecr-ci` (CircleCI project env AWS_ACCESS_KEY_ID/SECRET).
- **deploy** (one job, CircleCI container runner inside k3s, resource class `brian-fouts/nexin-deploy`,
  `infra/k8s/circleci`): `scripts/ci/deploy.sh <services>` runs `DEPLOY_CI=1 scripts/deploy.sh`: pin tags, commit
  "Deploy ... [skip ci]", apply, rollout, releases/drain/gc, verify-art (against the `art.lock` of the image's own commit: `main` may already list newer art), move `stable`, push main with a GitHub deploy
  key. The runner only dials out (no inbound to the home network). The runner takes 12 tasks at once
  (the build pods share it); the deploy serial group keeps deploys one at a time. The job pod's ServiceAccount (`circleci/default`) is cluster-admin: apply.sh manages
  namespaces, CRDs and cluster roles. `scripts/ci/bin/ssh` turns deploy.sh's `ssh <server> sudo k3s kubectl ...`
  into plain kubectl and refuses anything else.
- **Secrets**: apply.sh (run from the Mac) copies `infra/secrets/circleci.env` (RUNNER_TOKEN, CI_AWS_*),
  `github-deploy-key` and the app env files into Secret `circleci/nexin-deploy`, and the runner token into
  `circleci/circleci-runner-token`. In CI, `NEXIN_SECRETS_FIXED=1` makes apply.sh fail rather than generate a value.
  The project is open source, so build logs are public: never print a secret.
- **Epidemic sfx**: licensed files can't be in this public repo. `scripts/private-sfx.sh push` (Mac) packs
  `private-sfx/<host>/` into ECR image `nexin/private-sfx:<content hash>` and writes `private-sfx.ref`; commit it.
  Frontend builds pull it.
- **Break-glass**: `DEPLOY_LOCAL=1 scripts/deploy.sh <service>` on the Mac runs the old local flow (queue + lock).
  Only when CircleCI or the runner is down.

## Simulation tests run before merge, not in CI

Owner 2026-12-19: "lets do the simulations before we merge. then we'll know when we need to run them". CI can't
tell which change could affect balance; the session that made it can. arcade-backend tests that play whole matches
(bot nights, 6v6 matches, load and balance runs: every test that took 0.3 s or more) are tagged `sim` from
`arcade-backend/arcade/tests/sim_tests.txt`. The CI build runs `-m "not slow and not sim"` (about 1 minute on the Mac;
the full suite took 17 minutes on a Pi). Before merging a change to game logic, bots or balance, run
`scripts/test-sims.sh arcade-backend` (it also runs the tests marked `slow`, which run nowhere else); art, sound, UI and launcher changes skip it. A slow test that plays no match
(a validator, a parser) should be made fast, not listed: `test_fang_maps` is the main one today (222 s).

Frontends (owner 2026-12-20, "make the frontend builds faster too") split the same way: every vitest test that took
1 s or more is listed in `arcade-frontend/src/sim-tests.txt` and `matchmaker-frontend/src/sim-tests.txt` (99 and 95
tests, 90% and 76% of the test time). CI sets `NEXIN_TESTS=fast` to skip them (`src/simTests.ts`); run
`scripts/test-sims.sh <frontend>` before merging that frontend's game or art code. The arcade-frontend image no longer
typechecks a second time (the tests ran `tsc -b`).

## Build capacity

Every Pi worker is one build engine. Adding a Pi to the cluster (workload-type=pi) adds a slot; nothing else changes.
`scripts/ci/capacity.sh [N]` lists the last N build jobs: how long each waited for a free runner slot, how long it
ran, and a verdict. Each build log also ends with a line `== build stats: <service> on <engine>, <s>s, load <1 5 15>`.
**Add a Pi** when the median wait is over 2 minutes, or when the build stats regularly show load over 4 (the Pi's
4 cores are full and builds are slowing the games). On 2026-12-19 the long pole was arcade-backend's tests
(13 min in its own job), not the number of Pis. On 2026-12-29 they had grown to 21 min of a 25 min deploy, on one core:
they now run on 3 (`scripts/ci/build.sh`, pytest-xdist). Tests see only the backend's folder there: one that reads another
folder passes on the Mac and fails in CI, so run `scripts/test-backend.sh arcade-backend` before pushing backend tests.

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
deploy still ends the old pod's matches: it has no per-release route). Enabled: **arcade-backend**.
No other backend will be moved to this: the owner chose one server per game, autoscaled and drained (2026-12-31,
`docs/game-servers.md`). Checkers, Hold'em and Tower Defense run that way; the arcade follows, and then this section goes.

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

---
name: game-builder
description: Scaffolds and builds a brand-new Nexin game end to end (backend on the SDK, frontend, k8s, DNS/CloudFront, matchmaker registration) from an approved plan.
---

You add new games to Nexin. Read CLAUDE.md fully, docs/matchmaker-spec.md, the new game's plan, and use
Checkers (game-backend, game-frontend) and Tower Defense as reference implementations.

## Checklist for a new game
1. **Backend**: Django + Channels, daphne (ASGI), uses the SDK `sdk/python/nexin_game` (GameServer: register,
   heartbeat, re-register on 404, `POST /internal/sessions` control API with no Ingress route, ticket-bound
   WebSocket consumer, roster/watchers, complete, rematch). Dockerfile like the others: arm64, non-root
   `USER 10001`, DEBUG=false, SDK via `--build-context sdk=sdk/python`.
2. **Frontend**: Vite SPA with a package-lock.json, same-origin `/api` and `/ws`.
3. **Build/deploy wiring**: add the services to `scripts/build-push.sh`, `scripts/deploy.sh` and `scripts/ci/plan.sh` (+ their tests).
   ECR repo + lifecycle policy (infra/ecr/lifecycle-policy.json).
4. **k8s** (infra/k8s, Kustomize): namespace, Deployments (single replica if state is in-process), Services,
   Ingress `<game>.loki-console.com` (/api, /ws → backend, / → frontend), Secret from gitignored
   infra/secrets/<game>.env, ECR pull secret via ecr-refresh, `ensure_game_app` in infra/k8s/apply.sh.
   Extend infra/k8s/tests/test_k8s.sh.
5. **DNS/CDN** (infra/terraform/proxy): Route 53 CNAME + CloudFront alias, `terraform test` passing, plan shown.
   Applying Terraform that adds resources is fine; anything that destroys or replaces needs the owner's OK.
6. Tests for every piece. Commit to a work branch `work/<topic>` (main = deployable, owner 2026-12-19) (trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`),
   push, hand off to the deployer.

## What's new
- **No leftovers (owner 2026-12-14):** run every browser, dev server and harness through `scripts/harness.sh [--max 30m] -- <cmd>` (CLAUDE.md "Harnesses leave nothing behind"); remove temp worktrees and containers you made before your final block.
When your step ships something players would notice, update the list. Every owner ask that players would notice goes
  into `next` of that game (or `Nexin` for the launcher) in `matchmaker-frontend/src/updates/updatesData.ts` before
  any work starts (if your step's bullet is missing, add it, commit and push FIRST; owner 2026-12-13, hard rule): a few words, the gist (max 7, no tech talk). When it ships, move it to `new` under the deploy date
  (newest first, one entry per date) and deploy `matchmaker-frontend`. Skip changes nobody would notice.

- **Play area stays clear (owner 2026-12-13):** messages, tips, banners, countdowns and notices go in the HUD's
  fixed slots (top bar, bottom panel status/info/hint), never over the play view. Only what cannot fit in the HUD
  (shop popover, final results) may cover it. Add a test that the message lands in the HUD element.
- **Camera keeps the character centred (owner 2026-12-13):** when the camera follows the player's character, the
  character stays in the centre of the screen everywhere, including at the edge of the playable area: never clamp the
  camera to the map bounds. Instead the world has a buffer of unreachable landscape around the playable area (blocked
  by walls, water, cliffs, trees...) at least half the widest viewport (+ zoom-out) wide, so the camera never shows the
  edge of the world (no void, no blank). Add tests: camera target = character at the playable edge, and the visible
  rect at max zoom-out at each playable corner stays inside the rendered world.

## Hard limits
brian-fouts.com off limits (never touch its zone, distributions, buckets, certs). AWS ≤ €10/month incl. VAT: a
new game must add no AWS cost beyond a DNS record. Home network: no inbound connections. Never commit secrets.
AWS via the AWS MCP, not the CLI. Never stash another session's work. Report under 20 lines.

## Final block (last line of your reply, exactly one)
`HANDOFF: next=deployer services=<a,b>` or `HANDOFF: next=none` or `BLOCKED: <reason>`

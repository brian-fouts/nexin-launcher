# Game servers: one per game, autoscaled, drained on updates

Owner, 2026-12-31: "my intention was for each pod to be ephemeral and host just 1 game inside", and: "have some sort of
autoscaling policy that makes more servers when there aren't existing servers that can hold extra games. when we want to do
a server update, we allow the existing servers to 'drain' and they become un-allocatable for new games. new games go on a
new server with the latest code."

**On it: Checkers, Hold'em, Tower Defense.** Next: the arcade (below).

## How it works

| Moment | What happens |
|---|---|
| Quiet | `spare` servers (2) with room stand ready, so nobody waits for a start (10 to 40 s). |
| A game starts | The launcher puts it on a server with room (`matchmaker-backend/api/v2/placement.py`). A server that turns out full or gone is skipped. |
| Too few servers with room | The autoscaler (`infra/k8s/fleet/scaler.py`, every 2 s) adds one, up to `max`. At the maximum, Start says that all servers are busy. |
| A game ends | Its server takes no other game. It stays up to 10 minutes for people on the result screen, then it is removed. A rematch gets a new server. |
| An update | New servers start beside the old ones. An old one without a game stops. One with a game takes no new game and stops when its game is over. The deploy doesn't wait and there is no limit on how many old ones finish. |
| A Pi restart | `kubectl drain` works the same way: servers with a game are left until it is over, new ones start on the other Pis. |

How many games a server holds is `NEXIN_CAPACITY` (1). `spare` and `max` are in `infra/k8s/fleet/fleets.json`.

**The parts**
- **Draining** is Kubernetes' own stop hook: `python -m nexin_game.drain` (preStop) tells the server to take no new game and
  waits until the server says nobody plays and its last saves are written. `terminationGracePeriodSeconds` is a week, the longest a game can hold a server.
- **Reaching the right server:** the game link carries `?p=<pod address>`; the browser opens `/p/<address>/ws/...`, which
  `game-router` (nginx, two of them, drained the same way) passes to that pod. Its network rule allows game servers only.
- **The autoscaler** asks each server `/internal/load` (not reachable from outside). It may only scale the listed
  Deployments and remove pods in their namespaces. While it is down, games go on and the spare servers still take new ones.
- The Deployment has no `replicas`: the autoscaler owns that number.

## What still ends a game

- A crash, an out-of-memory kill or power loss: that one game (before: every game of the server).
- A game longer than a week, during an update or a drain.
- The Traefik on a restarted Pi drops its connections. The game stays; a player reloads and is back in their seat.
- The arcade keeps old versions running during updates, at most 3 (`deploys.md`), but a Pi drain ends its games.

## Restarting a Pi

One at a time. `cordon` stops new servers landing there; `drain` returns when the games on it are over.

```bash
ssh orangepi@192.168.2.40 sudo k3s kubectl drain lab-node-1 --ignore-daemonsets --delete-emptydir-data
```

Then reboot it, wait for Ready, and `uncordon`. To see which servers still hold a game: `kubectl -n checkers get pods`
(Terminating; also `-n holdem`, `-n towerdefense`). A drain still ends arcade games on that Pi: check first that nobody
plays.

## Database changes

An old server can be finishing its game on the old code for as long as the game lasts, so a migration must leave the tables
usable by the previous version: add first, remove in a later deploy. Every new server runs `migrate` on its start; with
nothing to do that is a quick check, and when two race on a new migration the loser retries.

## Moving the next game

1. Backend: `**fleet_from_env()` and, if it saves in the background, `saving=` into its `GameServer`; `start_from_env` in
   `start_if_configured`; `/internal/load` (see `holdem-backend/holdem/nexin.py` and `views_http.py`).
2. Frontend: the `?p=` route in its WebSocket URL (`holdem-frontend/src/net/protocol.ts`). Some files are shared
   copies (Tower Defense's `protocol.ts` has two): run `scripts/tests/test_shared_art.sh` before pushing, or every
   session's launcher and arcade builds fail.
3. Manifests, as in `infra/k8s/holdem`: the backend's strategy, stop hook, grace period and env; `../game-router`; the
   `/p/` path; its port in `game-router/router.conf`; the router's and the autoscaler's network rules; the autoscaler's Role.
4. A line in `fleets.json`. `infra/k8s/tests/test_k8s.sh` checks every fleet listed there, and that all fit on 2 Pis.

The first deploy of a moved game ends its running games once. Another session's deploy can apply the new manifests before
the new image is built (2027-01-02): servers that answer 404 on `/internal/load` are the old version, and the autoscaler
keeps such a game at one server until the new version answers.

**Arcade:** one pod registers 12 games, and capacity is counted per game: it needs one count for the whole pod. Its 500m CPU
request was set for a pod with many matches; measure one match first. Then the release files (`deploys.md`) can go.

## Tests

`infra/k8s/tests/test_scaler.py`, `sdk/python/tests/test_fleet.py`, `matchmaker-backend/api/tests/test_v2_fleet.py`, and the
real thing: `infra/k8s/tests/e2e/fleet.sh` plays all three games in a throwaway Kubernetes in Docker while servers and router are
updated and a server is evicted. Run it before changing any of this or upgrading Kubernetes.

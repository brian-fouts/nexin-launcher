# Game servers: one per game, autoscaled, drained on updates

Owner, 2026-12-31: "my intention was for each pod to be ephemeral and host just 1 game inside", and: "have some sort of
autoscaling policy that makes more servers when there aren't existing servers that can hold extra games. when we want to do
a server update, we allow the existing servers to 'drain' and they become un-allocatable for new games. new games go on a
new server with the latest code."

**On it: Checkers.** Next: Hold'em, Tower Defense, then the arcade (steps below).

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
  waits until the server says nobody plays. `terminationGracePeriodSeconds` is a week, the longest a game can hold a server.
- **Reaching the right server:** the game link carries `?p=<pod address>`; the browser opens `/p/<address>/ws/...`, which
  `game-router` (nginx, two of them, drained the same way) passes to that pod. Its network rule allows game servers only.
- **The autoscaler** asks each server `/internal/load` (not reachable from outside). It may only scale the listed
  Deployments and remove pods in their namespaces. While it is down, games go on and the spare servers still take new ones.
- The Deployment has no `replicas`: the autoscaler owns that number.

## What still ends a game

- A crash, an out-of-memory kill or power loss: that one game (before: every game of the server).
- A game longer than a week, during an update or a drain.
- The Traefik on a restarted Pi drops its connections. The game stays; a player reloads and is back in their seat.
- Updates of Hold'em and Tower Defense, until they are moved. The arcade keeps old versions running, at most 3 (`deploys.md`).

## Restarting a Pi

One at a time. `cordon` stops new servers landing there; `drain` returns when the games on it are over.

```bash
ssh orangepi@192.168.2.40 sudo k3s kubectl drain lab-node-1 --ignore-daemonsets --delete-emptydir-data
```

Then reboot it, wait for Ready, and `uncordon`. To see which servers still hold a game: `kubectl -n checkers get pods`
(Terminating). Until Hold'em, Tower Defense and the arcade are moved, a drain ends their games on that Pi: check first
that nobody plays.

## Moving the next game

1. Backend: `**fleet_from_env()` into its `GameServer`, the status writer in `start_if_configured`, and `/internal/load`
   (see `game-backend/games/nexin.py` and `views.py`).
2. Frontend: the `?p=` route in its WebSocket URL (`game-frontend/src/game/protocol.ts`).
3. Manifests, as in `infra/k8s/checkers`: the backend's strategy, stop hook, grace period and env; `router.yaml` +
   `router.conf` with its port; the `/p` path; the router's and the autoscaler's network rules; the autoscaler's Role.
4. A line in `fleets.json`. `infra/k8s/tests/test_k8s.sh` checks every fleet listed there, and that all fit on 2 Pis.

**Hold'em, Tower Defense:** each start runs `migrate`; with servers starting all day that should become one job per deploy.
**Arcade:** one pod registers 12 games, and capacity is counted per game: it needs one count for the whole pod. Its 500m CPU
request was set for a pod with many matches; measure one match first. Then the release files (`deploys.md`) can go.

## Tests

`infra/k8s/tests/test_scaler.py`, `sdk/python/tests/test_fleet.py`, `matchmaker-backend/api/tests/test_v2_fleet.py`, and the
real thing: `infra/k8s/tests/e2e/fleet.sh` plays Checkers in a throwaway Kubernetes in Docker while servers and router are
updated and a server is evicted. Run it before changing any of this or upgrading Kubernetes.

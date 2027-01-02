# Game servers: one per match, started on demand

Owner, 2027-01-02: "the idle state shouldn't actually cost hardly anything. really all we need is for each title to have a
way of saying 'hey im a game and here are the modes you can pass in and heres what i need to start up'" and "backends should
scale based on demand, and should not be running when there are no games running".

**On it: Checkers.** Next: Hold'em, Tower Defense, the arcade (today: "Fleets" and `deploys.md`).

| Moment | What happens |
|---|---|
| A deploy | The title file (`infra/k8s/checkers/game-backend.title.yaml`, a CronJob that is always suspended) gets the new image. The starter (`infra/k8s/fleet/starter.py`, two of them) runs its publish command once: migrate, then `announce` the game, its modes and players to the launcher, which keeps that in its database. Every Pi downloads the image. Only then do new matches use it. Running ones are not touched and finish on their version. |
| A bad deploy | The publish command fails: the deploy fails, new matches stay on the version before, and it is tried again every minute. |
| Nobody plays | Nothing of the game runs. Lobbies cost nothing either. |
| Start is pressed | The launcher asks the starter for a server; it makes a Job from the published title. When that has registered, it gets the match. |
| No room | Start says all servers are busy. All matches together may reserve `CPU_BUDGET` (starter.yaml), so the launcher, updates and builds always fit. A running game is never slowed for a new one. |
| The match is over | The server stops when everyone has left, or after 1 minute on the result screen. A server whose match never came stops after 1 minute. |
| A Pi restart | `kubectl drain` waits: the server's stop hook returns when its match is over. |

What a match reserves is in the title file (`resources.requests`): what one measured match needs, not a limit.

## When a match ends by itself, and long games

| Rule | Default | A game sets it with |
|---|---|---|
| Nobody of the lineup shows up | 1 min | |
| Everyone has left | 5 min (arcade: 90 s, its own rule) | `GameServer(empty_seconds=...)`, `None` = never |
| People are connected, but nobody does anything | warning after 10 min, end after 15 min | on only with `on_idle=`; `idle_seconds=(warn, end)` |

**There is no maximum length** (owner 2027-01-02: "it's possible to have game servers that stay online for long periods of
time. sometimes hours or days. maybe some day some persistent server that's online forever"). A match runs for hours or days
while somebody plays; updates leave it alone. Only a Pi drain gives up on it, after a week (`terminationGracePeriodSeconds`).
A world that must be there without players is no title: give it a Deployment and `mode="singleton"`. It registers itself
like any server, never ends, and the starter and its limits have nothing to do with it. It loses its world when its pod
moves, unless the game saves it.

## Moving a game to on demand

1. Backend: `**fleet_from_env()` in its `GameServer`, an `announce` command, no migrate at the start, `gs.acted(seat)` on real
   input and `on_idle=` for the warning (see `game-backend/games`). `RUN python -m compileall` in its Dockerfile.
2. Frontend: the `?p=` route; keep the result up when the connection closes after it; show the idle warning.
3. `<service>.title.yaml` next to its other manifests instead of the Deployment and Service; its namespace in `starter.yaml`
   (`NAMESPACES`, Role, RoleBinding); out of `fleets.json`, the autoscaler's Role and its network rule; no `/api` and `/ws` in
   the Ingress. `scripts/deploy.sh` sees the title file, waits for the publishing and removes the old Deployment.

# Fleets (Hold'em, Tower Defense, until they move)

Owner, 2026-12-31: "my intention was for each pod to be ephemeral and host just 1 game inside", and: "have some sort of
autoscaling policy that makes more servers when there aren't existing servers that can hold extra games. when we want to do
a server update, we allow the existing servers to 'drain' and they become un-allocatable for new games. new games go on a
new server with the latest code."

## How it works

| Moment | What happens |
|---|---|
| Quiet | `spare` servers (2) with room stand ready, so nobody waits for a start (10 to 40 s). |
| A game starts | The launcher puts it on a server with room (`matchmaker-backend/api/v2/placement.py`). A server that turns out full or gone is skipped. |
| Too few servers with room | The autoscaler (`infra/k8s/fleet/scaler.py`, every 2 s) adds one, up to `max`. At the maximum, Start says that all servers are busy. |
| A game ends | Its server takes no other game. It stays up to 1 minute for people on the result screen, then it is removed. A rematch gets a new server. |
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

**Arcade:** one pod registers 12 games, and capacity is counted per game: it needs one count for the whole pod. Its 500m CPU
request was set for a pod with many matches; measure one match first. Then the release files (`deploys.md`) can go.

## Tests

On demand: `infra/k8s/tests/test_starter.py`, `sdk/python/tests/test_on_demand.py`,
`matchmaker-backend/api/tests/test_v2_on_demand.py`, `game-backend/games/tests/test_on_demand.py`. Fleets:
`infra/k8s/tests/test_scaler.py`, `sdk/python/tests/test_fleet.py`, `matchmaker-backend/api/tests/test_v2_fleet.py`. And the real thing: `infra/k8s/tests/e2e/fleet.sh` plays all three games in a throwaway Kubernetes in Docker while servers and router are
updated and a server is evicted. Run it before changing any of this or upgrading Kubernetes.

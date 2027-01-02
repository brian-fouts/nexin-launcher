# Game servers: one per match, started on demand

Owner, 2027-01-02: "the idle state shouldn't actually cost hardly anything. really all we need is for each title to have a
way of saying 'hey im a game and here are the modes you can pass in and heres what i need to start up'" and "backends should
scale based on demand, and should not be running when there are no games running".

**All games are on it** (Checkers since 2027-01-02; measured there, live: 3.3 to 3.9 s from Start to the server, the board
within 4 s). The arcade is one image with many games: each match gets a server of its own that knows only its game
(`NEXIN_GAME`).

| Moment | What happens |
|---|---|
| A deploy | The title file (`infra/k8s/<game>/<service>.title.yaml`, a CronJob that is always suspended) gets the new image. The starter (`infra/k8s/fleet/starter.py`, two of them) runs its publish command once: migrate, then `announce` the game, its modes and players to the launcher, which keeps that in its database. Every Pi downloads the image. Only then do new matches use it. Running ones are not touched and finish on their version. |
| A bad deploy | The publish command fails: the deploy fails, new matches stay on the version before, and it is tried again every minute. |
| Nobody plays | Nothing of the game runs. Lobbies cost nothing either. |
| Start is pressed | The launcher asks the starter for a server; it makes a Job from the published title. When that has registered, it gets the match. |
| No room | Start says all servers are busy. All matches together may reserve `CPU_BUDGET` (starter.yaml), so the launcher, updates and builds always fit. A running game is never slowed for a new one. |
| The match is over | The server stops when everyone has left, or after 1 minute on the result screen. A server whose match never came stops after 1 minute. |
| A Pi restart | `kubectl drain` waits: the server's stop hook returns when its match is over. |

What a match reserves is in the title file (`resources.requests`): what one measured match needs, not a limit. An arcade game
that needs more or less CPU than the others has its number in the title's `nexin.io/games-cpu`.

**Reaching the right server:** the game link carries `?p=<pod address>`; the browser opens `/p/<address>/ws/...`, which
`game-router` (nginx, two of them) passes to that pod. Its network rule allows game servers only. A restarted router keeps
its open games until they are over, for up to a week (the preStop hook and `terminationGracePeriodSeconds`).

**The pages** of all games come from one nginx, `games-web` (`infra/k8s/games`). Each game's page is still its own image, built
and deployed by itself: it is mounted read-only, and `web.sh` takes the game's own `nginx.conf` with it. It lives in the
launcher's namespace, as does the router: Traefik would need a restart, which cuts every open game, to watch a new one.
A new page image, or one rolled back, restarts only this nginx, after the new one serves.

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
   (`NAMESPACES`, Role, RoleBinding) and its pods in `game-router-outgoing` (`network-policies.yaml`); its host in `games/ingress.yaml`
   and its page in `games/web.yaml` and `web.sh`. `scripts/deploy.sh` sees the title file, waits for the publishing and removes the old Deployment.

## What still ends a game

- A crash, an out-of-memory kill or power loss: that one game (before: every game of the server).
- A game longer than a week, during an update or a drain.
- The Traefik on a restarted Pi drops its connections. The game stays; a player reloads and is back in their seat.

## Restarting a Pi

One at a time. `cordon` stops new servers landing there; `drain` returns when the games on it are over.

```bash
ssh orangepi@192.168.2.40 sudo k3s kubectl drain lab-node-1 --ignore-daemonsets --delete-emptydir-data
```

Then reboot it, wait for Ready, and `uncordon`. To see which servers still hold a game: `kubectl -n checkers get pods`
(Running; also `-n holdem`, `-n towerdefense`, `-n arcade`).

## Database changes

An old server can be finishing its game on the old code for as long as the game lasts, so a migration must leave the tables
usable by the previous version: add first, remove in a later deploy. The publish command migrates, once per deploy, before the
first match on the new version.

## Tests

`infra/k8s/tests/test_starter.py`, `sdk/python/tests/test_on_demand.py`, `matchmaker-backend/api/tests/test_v2_on_demand.py`, and
`test_on_demand.py` in each game. And the real thing: `infra/k8s/tests/e2e/fleet.sh` plays Checkers, Hold'em, Tower Defense and
two arcade games in a throwaway Kubernetes in Docker while servers and router are updated and a server is evicted. Run it
before changing any of this or upgrading Kubernetes.

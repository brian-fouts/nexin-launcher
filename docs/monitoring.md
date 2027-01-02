# Monitoring

Owner request 2026-12-19: see how the cluster is doing and prove (or rule out) that the bots' AI is slowing the
servers down.

**Dashboard:** https://grafana.loki-console.com (user `admin`, password `GRAFANA_ADMIN_PASSWORD` in
`infra/secrets/monitoring.env`, gitignored). Opens on "Nexin load". No anonymous access, no sign-up. One dashboard is public: "Nexin stats", below.

## What runs (namespace `monitoring`, `infra/k8s/monitoring/`)

| Piece | What it gives |
|---|---|
| Prometheus v3 (one pod on a Pi, 8 Gi local-path volume, 15 days / 6 GB) | Stores everything, scrapes every 15 s |
| node-exporter (DaemonSet, all 4 nodes, listens on the WireGuard IP only) | Host CPU per core, load, memory, SoC temperature, CPU clock |
| kubelet cAdvisor | Per-pod CPU, CFS throttling, memory, network |
| kube-state-metrics | Restarts, limits, pod info |
| Traefik metrics | HTTP request rate and latency per backend service |
| Grafana | Dashboards, provisioned from git |

| arcade-backend `/metrics` on port 9102 (arcade/metrics.py, not routed publicly) | Per game: tick time, bot thinking time, view-sending time, loop lag; live rooms, bots, humans; `arcade_dropped_messages_total`: messages lost to an error, all of them (the log has the first of each connection); `arcade_crashed_rooms_total`: matches that ended on an error |

Apps can add their own metrics: annotate the pod `prometheus.io/scrape: "true"` and `prometheus.io/port: "<port>"`.

## Reading the "Nexin load" dashboard

- **Backend CPU per pod (cores):** a game backend is one Python process, so it can use at most ~1 core. A line
  pinned at 1.0 (red dashed) means that backend is saturated and every match it hosts lags.
- **CPU throttling per pod:** only pods with a CPU limit can be throttled. Today only checkers `game-backend` has
  one (1 core; one pod per game, `docs/game-servers.md`, so there are several and they come and go); arcade, holdem and towerdefense backends have none, so for them watch the CPU panel instead.
- **HTTP latency p95 / requests per second:** from Traefik. WebSocket game traffic is one long request there, so
  in-game tick lag is not visible here; that needs app metrics (tick duration, bot think time).
- **Busiest single core, SoC temperature, CPU clock:** a Pi slows its clock at 80 °C or on low voltage, which
  also causes lag that is not the bots' fault.

- **Arcade game loop row:** *Loop lag p95* is the lag players feel (all rooms in a pod share one Python thread, so
  one slow game delays all of them; > 33 ms = a tick late). *Where arcade CPU goes* splits the pods' busy time into
  bots thinking / rest of the simulation / sending views. Bot time is measured around each game's bot brain
  (`_bot`, Een `_brain`, Fang `creature_ai`).

- **Crashed matches and lost messages** (same row, 2027-01-02): both should be empty. A bar names the game; the arcade pod's log has the error.

- **Hitches from loading and garbage collection** (2026-12-27): the arcade loads every game at the pod's start
  (`arcade/warm.py`, one log line "loaded 12 of 12 games in ... s"; `arcade_load_seconds{game}`) and freezes what it loaded, so
  Python's garbage collector no longer looks through it (`arcade_gc_frozen_objects`; 0 = it didn't work).
  `arcade_gc_seconds{generation}` times each collection; generation 2 is a full one, and every room waits for it.
  **Compare over the two days after the release:** full collections over 20 ms
  (`arcade_gc_seconds_count{generation="2"}` minus the bucket `le="0.02"`) should be none; ticks over 100 ms and loop lag over
  100 ms per match (`arcade_tick_seconds`, `arcade_loop_lag_seconds`) against the two days before, most of all when the
  first room of a game opens; the pod's memory should level off as before.

Proof that bots cause lag = loop lag rising while "bots thinking" dominates the arcade CPU stack (and the backend
CPU panel nears 1.0), with temperature and clock normal.

### First rollout with games loaded at start

The cto's yes / no list (2026-12-27). Fewer than 12 games, a restart or an ended match is a fail at once; any other no is
reported.

| Look at | Yes | No |
|---|---|---|
| Log line "loaded 12 of 12 games" | 12 | fewer: fail at once |
| Load time on the Pi (same line) | up to 15 s (15 to 30 s: report it) | over 30 s |
| Pod | Ready, 0 restarts | a restart: fail at once |
| `arcade_load_seconds` | 12 games | fewer: fail at once |
| `arcade_gc_frozen_objects` | over 20,000 | less |
| Memory, idle | up to 160 MiB | over 200 MiB |
| Memory after a 6v6 Fang match | up to 250 MiB | over 300 MiB |
| First Fang match of the pod | no tick over 0.1 s | one or more |
| A first Fang room opens while another game runs | no `arcade_loop_lag_seconds` over 0.1 s | one or more |
| An old release with a match running | stays up, the match goes on | the match ended: fail at once |

Over two days: no generation 2 collection over 20 ms (an aim), and memory levels off.

## The "Nexin stats" dashboard (public)

Owner request 2026-12-26: sessions, minutes and feedback per game over the past day and week, plus DAU and MAU, on an iPad that can't
sign in again. Address: `https://grafana.loki-console.com/public-dashboards/<STATS_SHARE_TOKEN>` (the token is in
`infra/k8s/monitoring/grafana.yaml`; it is an address, not a secret). No login, never expires, refreshes every 5 minutes.

- **How it's public:** Grafana's own dashboard sharing. Visitors get this dashboard's saved queries and nothing else.
  Grafana's database goes with its pod, so the `share-stats` container puts the share back at the same address
  (`grafana/share-stats.sh`). Changing the token breaks the iPad's bookmark.
- **Where the numbers come from:** every game reports its live sessions to the matchmaker every 5 s.
  `matchmaker-backend/api/playstats.py` adds them up in the table `api_play_hour` (one row per session and clock hour, no
  player data); `api/metrics.py` serves the totals to Prometheus on :9102 (not routed publicly).
- **What counts:** a session is in progress with a person connected; bots and watchers don't count. Minutes add up over
  people (two people for ten minutes = twenty). Play windows move in whole clock hours.
- **Our own tests don't count** (owner): whoever picks a name in headless Chrome, Claude's browser pane or a script gets an
  identity id starting `alias-test-` (`api/v2/identity.py`) and is left out of every number, feedback too. So is a name
  starting with "Test" or "Verif": use one when a test player's browser looks like a normal one (a phone-size viewport).
- **DAU / MAU:** different people who played anything in the past 24 hours / 30 days (`api_active_player`, a keyed hash
  and a time per person). Counted since 2026-12-26, so MAU is complete from 2027-01-25. The same person on two devices
  without Discord sign-in counts twice.
- **Feedback** counts everything sent, whatever its status. "Website and art" is feedback that isn't about one game.
- **Time charts only** (owner 2026-12-26: no numbers, no filled bars): one line per game over the past week, the right edge
  is now. Each point is the total of the 24 hours before it. Lines start on 2026-12-26: the metrics were renamed then, as
  the stored samples of the first hours had counted our own test runs.
- **No scrolling** (owner: nobody touches the iPad): four charts, at most 8 lines each; the least played games of the week
  are added up as "Other games". Only an iPad mini held upright is too narrow (Grafana stacks the charts there).
- Play is counted from the release that added this on; there is no older history (Prometheus can't tell tests from people).

## Keeping Grafana from being a way in

Its pages are reachable from the internet, so (owner 2026-12-26):
- NetworkPolicy `grafana-egress`: the pod can only reach DNS and Prometheus, not the router, nodes, other apps or internet.
  No Kubernetes token in the pod. A new data source needs a rule there.
- Update the image when https://grafana.com/security/security-advisories/ lists a fix for our version line (13.3.4 fixed
  the critical CVE-2026-142621).

## Changing it

- Dashboards: edit `infra/k8s/monitoring/grafana/make_dashboard.py` ("Nexin stats": `make_stats.py`), run it, apply. Tests fail if the JSON is stale.
- Apply only monitoring: `kubectl apply -k infra/k8s/monitoring` (every `apply.sh` run applies it too, with the
  `grafana-admin` Secret).
- Public host: `aws_route53_record.grafana` + the alias in `infra/terraform/proxy/cloudfront.tf`.
- Tests: `infra/k8s/tests/test_k8s.sh` ("monitoring:" checks), `terraform test` (grafana_has_its_host).

#!/usr/bin/env python3
"""Writes nexin-load.json, the Grafana dashboard "Nexin load". Edit here, then run:
    python3 infra/k8s/monitoring/grafana/make_dashboard.py
The test infra/k8s/tests/test_k8s.sh fails when the JSON is out of date."""
import json, pathlib, sys

APPS = 'namespace=~"$namespace"'
CTR = f'container!="", container!="POD", {APPS}'
panels, y = [], 0


def row(title):
    global y
    panels.append({"type": "row", "title": title, "collapsed": False, "gridPos": {"x": 0, "y": y, "w": 24, "h": 1},
                   "id": len(panels) + 1, "panels": []})
    y += 1


def ts(title, desc, exprs, unit, x, w=12, h=8, max_=None, threshold=None, stack=False):
    fc = {"unit": unit, "custom": {"lineWidth": 1, "fillOpacity": 10, "showPoints": "never",
                                   "stacking": {"mode": "normal" if stack else "none"}}}
    if max_ is not None:
        fc["max"] = max_
    if threshold is not None:
        fc["thresholds"] = {"mode": "absolute", "steps": [{"color": "green", "value": None},
                                                         {"color": "red", "value": threshold}]}
        fc["custom"]["thresholdsStyle"] = {"mode": "dashed"}
    panels.append({
        "type": "timeseries", "title": title, "description": desc, "id": len(panels) + 1,
        "datasource": {"type": "prometheus", "uid": "prometheus"},
        "gridPos": {"x": x, "y": y, "w": w, "h": h},
        "fieldConfig": {"defaults": fc, "overrides": []},
        "options": {"legend": {"displayMode": "table", "placement": "right", "calcs": ["max", "mean"],
                               "sortBy": "Max", "sortDesc": True},
                    "tooltip": {"mode": "multi", "sort": "desc"}},
        "targets": [{"refId": chr(65 + i), "expr": e, "legendFormat": l} for i, (e, l) in enumerate(exprs)],
    })


row("Game backends: is one pegged or throttled?")
ts("Backend CPU per pod (cores)",
   "A Python backend runs its game loop on one core: a line sitting at 1.0 means that process is saturated and "
   "every match it hosts slows down, whatever the node has left.",
   [(f'sum by (namespace, pod) (rate(container_cpu_usage_seconds_total{{{CTR}}}[1m]))', "{{pod}}")],
   "none", 0, threshold=1)
ts("CPU throttling per pod (% of periods)",
   "Share of 100 ms scheduler periods in which the pod hit its CPU limit and was paused. Only pods with a CPU "
   "limit can be throttled (today: checkers game-backend, 1 core).",
   [(f'100 * sum by (namespace, pod) (rate(container_cpu_cfs_throttled_periods_total{{{CTR}}}[1m])) / '
     f'sum by (namespace, pod) (rate(container_cpu_cfs_periods_total{{{CTR}}}[1m]))', "{{pod}}")],
   "percent", 12, max_=100, threshold=25)
y += 8
ts("HTTP latency p95 by service (Traefik)",
   "95th percentile time to answer API requests, per backend. WebSocket traffic is excluded (a socket is one "
   "long request); game-tick lag inside a socket needs app metrics.",
   [('histogram_quantile(0.95, sum by (le, service) (rate(traefik_service_request_duration_seconds_bucket'
     '{protocol="http"}[5m])))', "{{service}}")],
   "s", 0)
ts("Requests per second by service (Traefik)", "Incoming HTTP requests and WebSocket opens per backend.",
   [('sum by (service) (rate(traefik_service_requests_total[1m]))', "{{service}}")], "reqps", 12)
y += 8
row("Arcade game loop (app metrics, arcade-backend)")
ts("Loop lag p95 by game (s)",
   "How late each room's loop wakes up. All rooms in one arcade pod share one Python thread, so a slow tick anywhere "
   "delays every room in that pod. Above the red line (33 ms = one tick) players feel it.",
   [('histogram_quantile(0.95, sum by (le, game) (rate(arcade_loop_lag_seconds_bucket[1m])))', "{{game}}")],
   "s", 0, threshold=0.033)
ts("Where arcade CPU goes (cores, all pods)",
   "Time spent per second in bot brains, the rest of the simulation and sending views. Bots near the top of the "
   "stack while lag rises = the bots are the cost. 1.0 = one pod's whole core.",
   [('sum(rate(arcade_bot_seconds_sum[1m]))', "bots thinking"),
    ('sum(rate(arcade_tick_seconds_sum[1m])) - sum(rate(arcade_bot_seconds_sum[1m]))', "rest of simulation"),
    ('sum(rate(arcade_broadcast_seconds_sum[1m]))', "sending views")],
   "none", 12, stack=True, threshold=1)
y += 8
ts("Bot thinking per game (cores)", "Seconds per second spent in bot brains, per game and pod.",
   [('sum by (game, pod) (rate(arcade_bot_seconds_sum[1m]))', "{{game}} {{pod}}")], "none", 0)
ts("Tick time p95 by game (s)", "One simulation step, bots included. Over 33 ms the game can't keep 30 ticks a second.",
   [('histogram_quantile(0.95, sum by (le, game) (rate(arcade_tick_seconds_bucket[1m])))', "{{game}}")],
   "s", 12, threshold=0.033)
y += 8
ts("Live bots and humans by game", "Bots and connected humans in playing rooms.",
   [('sum by (game) (arcade_bots)', "{{game}} bots"), ('sum by (game) (arcade_humans_connected)', "{{game}} humans")],
   "none", 0, w=24)
y += 8
ts("Crashed matches by game (last 15 min)", "Matches that ended because the game raised an error. Should be empty: the pod's log has the error ('room ... crashed').",
   [('sum by (game) (increase(arcade_crashed_rooms_total[15m])) > 0', "{{game}}")], "none", 0, threshold=1)
ts("Lost messages by game (last 15 min)", "Players' messages that raised an error and were lost. The log has the first of each connection ('dropped a message').",
   [('sum by (game) (increase(arcade_dropped_messages_total[15m])) > 0', "{{game}}")], "none", 12, threshold=1)
y += 8
row("Nodes")
ts("Node CPU busy (%)", "All cores of the node together. Pi 5 = 4 cores.",
   [('100 * (1 - avg by (node) (rate(node_cpu_seconds_total{mode="idle"}[1m])))', "{{node}}")],
   "percent", 0, max_=100, threshold=80)
ts("Busiest single core per node (%)",
   "The hottest core: one saturated core is what a pegged Python process looks like from the node's side.",
   [('100 * (1 - min by (node) (rate(node_cpu_seconds_total{mode="idle"}[1m])))', "{{node}}")],
   "percent", 12, max_=100, threshold=90)
y += 8
ts("SoC temperature (°C)",
   "A Pi 5 starts slowing its CPU clock at 80 °C (and on low supply voltage), which also adds latency.",
   [('max by (node) (node_thermal_zone_temp)', "{{node}}")], "celsius", 0, threshold=80)
ts("CPU clock (GHz)", "Falls when the node throttles itself for heat or power. Pi 5 full speed = 2.4 GHz.",
   [('avg by (node) (node_cpu_scaling_frequency_hertz) / 1e9', "{{node}}")], "none", 12)
y += 8
row("Memory and restarts")
ts("Memory per pod", "Working set (what the memory limit is checked against).",
   [(f'sum by (namespace, pod) (container_memory_working_set_bytes{{{CTR}}})', "{{pod}}")], "bytes", 0)
ts("Container restarts (last 15 min)", "OOM kills and crashes show up here.",
   [(f'sum by (namespace, pod) (increase(kube_pod_container_status_restarts_total{{{APPS}}}[15m])) > 0',
     "{{pod}}")], "none", 12)
y += 8

dash = {
    "uid": "nexin-load", "title": "Nexin load", "tags": ["nexin"], "timezone": "browser",
    "schemaVersion": 39, "version": 1, "refresh": "30s", "time": {"from": "now-6h", "to": "now"},
    "templating": {"list": [{
        "name": "namespace", "label": "Namespace", "type": "query", "multi": True, "includeAll": True,
        "datasource": {"type": "prometheus", "uid": "prometheus"},
        "query": {"query": "label_values(kube_pod_info, namespace)", "refId": "ns"},
        "definition": "label_values(kube_pod_info, namespace)",
        "current": {"text": ["arcade", "checkers", "holdem", "towerdefense", "matchmaker"],
                    "value": ["arcade", "checkers", "holdem", "towerdefense", "matchmaker"]},
        "refresh": 2}]},
    "panels": panels,
}
out = pathlib.Path(__file__).with_name("nexin-load.json")
text = json.dumps(dash, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:  # used by the tests: print nothing when the JSON is current
    if out.read_text() != text:
        print(f"{out} is out of date: run {__file__}")
else:
    out.write_text(text)

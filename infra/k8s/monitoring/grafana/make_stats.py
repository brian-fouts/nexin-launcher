#!/usr/bin/env python3
"""Writes nexin-stats.json, the owner's iPad dashboard "Nexin stats" (docs/monitoring.md). Edit here, then run:
    python3 infra/k8s/monitoring/grafana/make_stats.py
The test infra/k8s/tests/test_k8s.sh fails when the JSON is out of date.

Time charts only, no numbers or bars (owner 2026-12-26), over the past week: the right edge is now. Every point is a
total over the 24 hours before it, so one evening's play stays visible for a day. Every chart
gets the same games in the same order (api/metrics.py), at most 8, so a game has one colour everywhere and no two share
one. Nobody touches the iPad, so it must fit one screen without scrolling, either way up. Only an iPad mini held upright
(744 wide) is too narrow for two columns: Grafana then stacks the charts and the last one falls off the screen. Shared publicly, so it may only show totals per game: no names, no
template variables (shared dashboards don't support them)."""
import json, pathlib, sys

PROM = {"type": "prometheus", "uid": "prometheus"}


def chart(id_, title, desc, targets, x, y, h, empty, colors=None):
    return {
        "type": "timeseries", "title": title, "description": desc, "id": id_, "datasource": PROM,
        "gridPos": {"x": x, "y": y, "w": 12, "h": h},
        "fieldConfig": {
            "defaults": {"unit": "short", "decimals": 0, "min": 0, "noValue": empty,
                         "color": {"mode": "palette-classic"},
                         "custom": {"drawStyle": "line", "lineWidth": 3, "fillOpacity": 0, "showPoints": "never",
                                    "lineInterpolation": "stepAfter", "spanNulls": 3600000, "axisSoftMax": 4}},
            "overrides": [{"matcher": {"id": "byName", "options": n},
                           "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": c}}]}
                          for n, c in (colors or {}).items()]},
        "options": {"legend": {"displayMode": "list", "placement": "bottom", "showLegend": True, "calcs": []},
                    "tooltip": {"mode": "multi", "sort": "desc"}},
        "targets": [{"refId": chr(65 + i), "expr": expr, "legendFormat": legend, "range": True, "instant": False}
                    for i, (expr, legend) in enumerate(targets)]}


def per_game(metric):
    # "Website and art" sorts after every game, so leaving it out of the play charts shifts no colours
    if metric != "nexin_daily_feedback":
        metric += '{game!="Website and art"}'
    return [(f"max by (game) ({metric})", "{{game}}")]


panels = [
    chart(1, "Sessions per day", "Matches with at least one person playing, in the 24 hours up to each moment.",
          per_game("nexin_daily_sessions"), 0, 0, 8, "Nobody has played yet"),
    chart(2, "Minutes played per day", "Added up over people: two people playing for ten minutes is twenty.",
          per_game("nexin_daily_minutes"), 12, 0, 8, "Nobody has played yet"),
    chart(3, "Feedback per day", "Everything sent from the launcher in the 24 hours up to each moment.",
          per_game("nexin_daily_feedback"), 0, 8, 7, "No feedback yet"),
    chart(4, "Players", "Different people who played: in the past 24 hours (DAU) and the past 30 days (MAU). Counted "
          "since 2026-12-26.", [("max(nexin_daily_players)", "DAU"), ("max(nexin_monthly_players)", "MAU")],
          12, 8, 7, "Nobody has played yet", {"DAU": "blue", "MAU": "purple"}),
]
dash = {"uid": "nexin-stats", "title": "Nexin stats", "tags": ["nexin"], "timezone": "browser", "schemaVersion": 39,
        "version": 1, "refresh": "5m", "time": {"from": "now-7d", "to": "now"}, "templating": {"list": []},
        "timepicker": {"hidden": True},  # always the past week; the page still refreshes itself
        "panels": panels}
out = pathlib.Path(__file__).with_name("nexin-stats.json")
text = json.dumps(dash, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:  # used by the tests: print nothing when the JSON is current
    if not out.exists() or out.read_text() != text:
        print(f"{out} is out of date: run {__file__}")
else:
    out.write_text(text)

#!/usr/bin/env python3
"""Writes nexin-stats.json, the owner's iPad dashboard "Nexin stats" (docs/monitoring.md). Edit here, then run:
    python3 infra/k8s/monitoring/grafana/make_stats.py
The test infra/k8s/tests/test_k8s.sh fails when the JSON is out of date.

One table, a row per game, sized to fit an iPad without scrolling, either way up. Shared publicly, so it may only show
totals per game: no names, no template variables (shared dashboards don't support them)."""
import json, pathlib, sys

COLUMNS = [("Sessions, past day", "nexin_play_sessions", "1d", "blue"),
           ("Sessions, past week", "nexin_play_sessions", "7d", "blue"),
           ("Minutes, past day", "nexin_play_minutes", "1d", "green"),
           ("Minutes, past week", "nexin_play_minutes", "7d", "green"),
           ("Feedback, past day", "nexin_feedback_posted", "1d", "orange"),
           ("Feedback, past week", "nexin_feedback_posted", "7d", "orange")]
PROM = {"type": "prometheus", "uid": "prometheus"}

overrides = [{"matcher": {"id": "byName", "options": "Game"},
              "properties": [{"id": "custom.width", "value": 160}, {"id": "custom.align", "value": "left"},
                             {"id": "custom.cellOptions", "value": {"type": "auto"}}]}]
overrides += [{"matcher": {"id": "byName", "options": title},
               "properties": [{"id": "color", "value": {"mode": "fixed", "fixedColor": color}},
                              {"id": "custom.footer.reducers", "value": ["sum"]}]}
              for title, _, _, color in COLUMNS]
table = {
    "type": "table", "title": "Per game", "id": 1, "datasource": PROM,
    "description": "Sessions: matches with at least one person playing. Minutes: added up over people, so two people "
                   "playing for ten minutes is twenty. Feedback: everything sent from the launcher.",
    "gridPos": {"x": 0, "y": 0, "w": 24, "h": 17},
    "fieldConfig": {"defaults": {"unit": "none", "decimals": 0, "min": 0, "fieldMinMax": True, "noValue": "–",
                                 "custom": {"align": "right", "minWidth": 80, "wrapHeaderText": True,
                                            "cellOptions": {"type": "gauge", "mode": "basic",
                                                            "valueDisplayMode": "text"}}},
                    "overrides": overrides},
    "options": {"showHeader": True, "cellHeight": "sm", "sortBy": [{"displayName": "Minutes, past week", "desc": True}]},
    "targets": [{"refId": chr(65 + i), "instant": True, "range": False, "format": "table",
                 "expr": f'max by (game) ({metric}{{window="{window}"}})'}
                for i, (_, metric, window, _) in enumerate(COLUMNS)],
    "transformations": [
        {"id": "merge", "options": {}},
        {"id": "organize", "options": {
            "excludeByName": {"Time": True},
            "indexByName": {"game": 0, **{f"Value #{chr(65 + i)}": i + 1 for i in range(len(COLUMNS))}},
            "renameByName": {"game": "Game", **{f"Value #{chr(65 + i)}": c[0] for i, c in enumerate(COLUMNS)}}}}],
}
dash = {"uid": "nexin-stats", "title": "Nexin stats", "tags": ["nexin"], "timezone": "browser", "schemaVersion": 39,
        "version": 1, "refresh": "5m", "time": {"from": "now-5m", "to": "now"}, "templating": {"list": []},
        "timepicker": {"hidden": True},  # the windows are fixed; the page still refreshes itself
        "panels": [table]}
out = pathlib.Path(__file__).with_name("nexin-stats.json")
text = json.dumps(dash, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:  # used by the tests: print nothing when the JSON is current
    if not out.exists() or out.read_text() != text:
        print(f"{out} is out of date: run {__file__}")
else:
    out.write_text(text)

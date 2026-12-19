#!/usr/bin/env bash
# Build capacity on the Pis (docs/deploys.md "Build capacity"): for the last N build jobs on main, how long each
# waited for a free runner slot, how long it ran, and the verdict on adding a Pi. Public CircleCI API, no token.
# Usage: scripts/ci/capacity.sh [N=30]
set -euo pipefail
N=${1:-30}
SLUG=${CIRCLE_SLUG:-gh/brian-fouts/nexin-launcher}
API=https://circleci.com/api
curl -fsS "$API/v1.1/project/$SLUG?limit=100&filter=completed" |
  python3 -c '
import json, sys, urllib.request, statistics, datetime as dt
n, api, slug = int(sys.argv[1]), sys.argv[2], sys.argv[3]
jobs = [j for j in json.load(sys.stdin) if (j.get("workflows") or {}).get("job_name", "").startswith("build-") and (j.get("workflows") or {}).get("workflow_name") == "deploy"][:n]
def t(s): return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
waits, runs = [], []
for j in jobs:
    d = json.load(urllib.request.urlopen("%s/v2/project/%s/job/%s" % (api, slug, j["build_num"])))
    if not (d.get("queued_at") and d.get("started_at") and d.get("stopped_at")): continue
    w = (t(d["started_at"]) - t(d["queued_at"])).total_seconds(); r = (t(d["stopped_at"]) - t(d["started_at"])).total_seconds()
    waits.append(w); runs.append(r)
    print("%-32s %-8s waited %5.0fs  ran %5.0fs" % (d["name"], d["status"], w, r))
if not waits: print("no build jobs yet"); sys.exit(0)
mw, mr = statistics.median(waits), statistics.median(runs)
print(f"median wait {mw:.0f}s, median run {mr:.0f}s over {len(waits)} jobs")
print("verdict: ADD A PI (builds queue for a slot)" if mw > 120 else "verdict: enough Pis")
' "$N" "$API" "$SLUG"

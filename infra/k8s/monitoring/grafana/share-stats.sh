#!/bin/sh
# Keeps the dashboard "Nexin stats" shared publicly at a fixed address (docs/monitoring.md): Grafana can't provision a
# share from a file and its database is thrown away with the pod. Runs next to Grafana, checks once a minute.
# The token is not a secret: the owner wants the page open to anyone. Only this dashboard is shared, and Grafana runs
# only its saved queries for visitors.
API=${GRAFANA_API:-http://localhost:3000/api}/dashboards/uid/nexin-stats/public-dashboards
AUTH="admin:$GF_SECURITY_ADMIN_PASSWORD"
share_once() {
  curl -sf -m 10 -K - "$API" <<C | grep -q "\"accessToken\":\"$STATS_SHARE_TOKEN\"" && return 0
user = "$AUTH"
C
  # the password goes over stdin, never argv
  curl -sf -m 10 -o /dev/null -K - -H 'Content-Type: application/json' -d "{\"uid\":\"nexin-stats-share\",\"accessToken\":\"$STATS_SHARE_TOKEN\",\"isEnabled\":true,\"share\":\"public\",\"timeSelectionEnabled\":false,\"annotationsEnabled\":false}" "$API" <<C && echo "shared nexin-stats"
user = "$AUTH"
C
}
[ -n "$SHARE_ONCE" ] && { share_once; exit; }
while :; do
  if share_once; then sleep 60; else sleep 5; fi
done

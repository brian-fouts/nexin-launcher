#!/bin/sh
# One nginx for the pages of every game (web.yaml, docs/game-servers.md). Each game's image is mounted under /games/<name> with
# its files and its own nginx.conf; here that conf gets its host names and its folder, so its caching rules stay with the
# game and the image still runs by itself.
set -eu
GAMES="${GAMES:-/games}" OUT="${OUT:-/tmp/sites}"
rm -rf "$OUT"; mkdir -p "$OUT"
site() { # name host...
  name=$1; shift
  sed -e 's/listen 80 default_server;/listen 8080;/' -e "s/server_name _;/server_name $*;/" \
    -e "s#root /usr/share/nginx/html;#root $GAMES/$name/usr/share/nginx/html;#" \
    -e "s#include /etc/nginx/nexin-versions#include $GAMES/$name/etc/nginx/nexin-versions#" \
    "$GAMES/$name/etc/nginx/conf.d/default.conf" > "$OUT/$name.conf"
  # a conf that changed its wording would silently keep port 80 or another game's files: stop, the old pod goes on serving
  for want in "listen 8080;" "server_name $*;" "root $GAMES/$name/"; do
    grep -qF "$want" "$OUT/$name.conf" || { echo "$name: no '$want' in its nginx.conf" >&2; exit 1; }
  done
}
site checkers checkers.loki-console.com game.loki-console.com
site holdem holdem.loki-console.com
site towerdefense towerdefense.loki-console.com
site arcade arcade.loki-console.com
[ -n "${RENDER_ONLY:-}" ] || exec nginx -c /etc/nexin/web.conf -g "daemon off;"

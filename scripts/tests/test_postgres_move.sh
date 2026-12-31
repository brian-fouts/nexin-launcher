#!/usr/bin/env bash
# scripts/postgres-move.sh with a fake cluster: when it switches, and that it goes back when anything is off.
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }
mkdir "$TMP/bin"; export LOG="$TMP/log"
cat > "$TMP/bin/sudo" <<'F'
#!/bin/bash
[[ "$1" == install ]] && exit 0
shift 2; a="$*"; in=""   # drops "k3s kubectl"
case "$a" in *"apply -f -"*|*"exec -i"*) in=$(cat) ;; esac
echo "$a ${in:0:40}" | tr '\n' ' ' >> "$LOG"; echo >> "$LOG"
case "$a" in
  *"printenv PGDATA") echo "${OLD:-/old}" ;;
  *"get pods --no-headers") [[ -z "${BUILD:-}" ]] || echo "ccita-1 1/1 Running" ;;
  *pg_dumpall*) printf -- '-- data\n-- PostgreSQL %s\n--\n' "${DUMP_END-database cluster dump complete}" ;;
  *"count(*) from pg_database"*) echo 1 ;;
  *"show server_version"*) echo 19.0 ;;
  *"-- sh -c psql -U \$POSTGRES_USER -d \$POSTGRES_DB -At") echo "${PLAYING:-0}" ;;
  *"psql -U"*"-f /dump/"*) echo "${LOAD_ERR:-ERROR:  role \"nexin\" already exists}" >&2 ;;
  *"exec -i db-load -- sh") seq 1 20; echo "${COPY:-same}" ;;
  *"exec -i deploy/db -- sh") seq 1 20; echo same ;;
esac
exit 0
F
chmod +x "$TMP/bin/sudo"
"$DIR/postgres-move.sh" --print | sed -n '/^set -euo/,$p' > "$TMP/move.sh"
move() { : > "$LOG"; env "$@" NEWDATA=/new PVC=pvc-doc LOADER=loader-doc SWITCH=switch-doc PATH="$TMP/bin:$PATH" bash "$TMP/move.sh" > "$TMP/out" 2>&1; }
has() { grep -c -- "$1" "$LOG"; }

move A=1; check "a good copy: ends well" 0 $?
check "a good copy: switches once" 1 "$(has switch-doc)"
check "switches only after the copy is compared" "yes" "$(awk '/exec -i db-load/{c=NR} /switch-doc/{s=NR} END{print (c && s && c < s) ? "yes" : "no"}' "$LOG")"
check "the backends and the autoscaler start again" 5 "$(has 'replicas=1')"
check "never deletes a volume" 0 "$(grep -ciE 'delete (pvc|pv|persistent)' "$LOG")"
for bad in COPY=other "LOAD_ERR=ERROR:  relation broken" DUMP_END=cut; do
  move "$bad"; check "$bad: fails" 1 $?
  check "$bad: never switches" 0 "$(has switch-doc)"
  check "$bad: the backends and the autoscaler start again" 5 "$(has 'replicas=1')"
done
for wait in PLAYING=2 BUILD=1; do move "$wait"; check "$wait: refuses" 1 $?; check "$wait: stops nothing" 0 "$(has 'replicas=0')"; done
move OLD=/new; check "already moved: does nothing" "0 0" "$? $(has 'replicas=0')"
(( fails == 0 )) && echo "all passed" || { echo "$fails failed"; exit 1; }

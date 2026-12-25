#!/usr/bin/env bash
# After a deploy: the private art players get (through CloudFront) is the art <service>/art.lock lists, byte for byte.
# Scope: only the private art in art.lock (served unversioned from /art/, so a cache can hold an old copy). Pictures
# and other files bundled from src/ (e.g. the launcher's listing .webp) get content-hashed names from vite and can't be
# served stale, so they are not checked here (2026-12-15: an icon-only deploy printed "no art changed", which read as
# a skipped change).
# Live check 90d32450: art.lock pinned the re-baked Gunner (826ac5c5), the image held it, but the public
# /art/characters/game/gunner.glb still answered the old bake (1620a2a7) from CloudFront's hour cache, and nothing
# noticed. The frontends now send unversioned art with no-cache; this check makes any stale copy fail the deploy.
#
# Usage: scripts/verify-art.sh [--at <commit>] [--since <commit>] <service>...
#   --at:    the art.lock of that commit (the one the image was built from) instead of this checkout's, which may be newer.
#   --since: check only the files whose hash changed since that commit's art.lock (deploy.sh passes the tag it replaces);
#            all files when the commit or its art.lock is unknown.
#   A service without an art.lock is skipped.
# Env: VERIFY_ART_BASE (a base URL for every service instead of https://<host>, e.g. file:///tmp/x in tests),
#      VERIFY_ART_ROOT (the repo whose art.lock is read; default this checkout),
#      VERIFY_ART_WAIT (seconds to keep retrying stale files, default 90), VERIFY_ART_POLL (default 10),
#      VERIFY_ART_CAP (hard cap on the whole run, default VERIFY_ART_WAIT + 60, never above 150 s: a stalled CDN must not
#      hold the deploy lock; CTO review of 179cfd95). Each fetch: 10 s to connect, 30 s in all, less near the cap.
#      DRY_RUN=1: print what would be checked.
set -euo pipefail
ROOT="${VERIFY_ART_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
WAIT="${VERIFY_ART_WAIT:-90}"
POLL="${VERIFY_ART_POLL:-10}"
CAP="${VERIFY_ART_CAP:-$((WAIT + 60))}"; (( CAP <= 150 )) || CAP=150
T0=$(date +%s)
left() { echo $(( T0 + CAP - $(date +%s) )); }  # seconds before the hard cap

host_for() {
  case "$1" in
    arcade-frontend) echo arcade.loki-console.com ;;
    matchmaker-frontend) echo matchmaker.loki-console.com ;;
    tower-defense-frontend) echo towerdefense.loki-console.com ;;
    *) return 1 ;;
  esac
}

lock_files() { sed -n 's/^#   \([0-9a-f]\{64\}\)  \(.*\)$/\1  \2/p'; }  # art.lock on stdin -> "sha  path"

lock_now() { # service -> its art.lock at commit $AT (--at), else the tree's
  if [[ -n "$AT" ]]; then git -C "$ROOT" show "$AT:$1/art.lock"; else cat "$ROOT/$1/art.lock"; fi
}

wanted() { # service since -> "sha  path" lines to check
  local now old
  now=$(lock_now "$1" | lock_files)
  if [[ -n "$2" ]] && old=$(git -C "$ROOT" show "$2:$1/art.lock" 2>/dev/null); then
    comm -23 <(sort <<< "$now") <(lock_files <<< "$old" | sort)
  else
    echo "$now"
  fi
}

# sha256sum (coreutils: the CI deploy image, alpine) or shasum (macOS); the CI image has no shasum, so every file read
# as "not served" and each CI deploy rolled the frontends back (pipeline 2454, 2026-12-19).
sha256() { if command -v sha256sum > /dev/null; then sha256sum; else shasum -a 256; fi | cut -d' ' -f1; }

served() { # url -> sha256 of the body, or "missing (<http code>)"
  local body code t
  t=$(left); (( t < 30 )) || t=30; (( t > 1 )) || t=1
  body=$(mktemp)
  code=$(curl -sS -o "$body" -w '%{http_code}' --connect-timeout 10 --max-time "$t" "$1" 2>/dev/null) || code=000
  if [[ "$1" == file://* && -s "$body" ]] || [[ "$code" == 200 ]]; then sha256 < "$body"
  else echo "missing ($code)"; fi
  rm -f "$body"
}

cdn_note() { # url -> "x-cache ..., age ..." when the answer came through a cache
  [[ "$1" == http* ]] && (( $(left) > 0 )) || return 0
  curl -sSI --connect-timeout 5 --max-time 5 "$1" 2>/dev/null | tr -d '\r' | grep -iE '^(x-cache|age|cache-control):' | tr '\n' ' ' || true
}

main() {
  local since="" s base url sha path got todo stale n=0 bad=0 deadline
  AT=""
  while [[ "${1:-}" == --since || "${1:-}" == --at ]]; do
    if [[ "$1" == --at ]]; then AT="${2:-}"; else since="${2:-}"; fi
    shift 2
  done
  (( $# )) || { echo "usage: $0 [--at <image commit>] [--since <commit>] <service>..." >&2; exit 2; }
  [[ -z "$AT" ]] || git -C "$ROOT" cat-file -e "$AT^{commit}" 2> /dev/null || { echo "verify-art: unknown commit $AT" >&2; exit 2; }
  for s in "$@"; do
    lock_now "$s" > /dev/null 2>&1 || { echo "verify-art: $s has no art.lock, skipped"; continue; }
    if [[ -n "${VERIFY_ART_BASE:-}" ]]; then base="${VERIFY_ART_BASE%/}"
    else base="https://$(host_for "$s")" || { echo "verify-art: no public host known for $s" >&2; exit 2; }; fi
    todo=$(wanted "$s" "$since")
    [[ -n "$todo" ]] || {
      echo "verify-art: $s: no private art (art.lock) changed since ${since:-?}; nothing to check (bundled files under src/ get hashed names, so no cache can serve them stale)"
      continue; }
    if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ verify $(grep -c . <<< "$todo") art file(s) of $s at $base/art/"; continue; fi
    deadline=$(( $(date +%s) + WAIT ))
    while :; do
      stale=""
      while IFS= read -r line; do
        sha=${line%%  *}; path=${line#*  }; url="$base/art/${path// /%20}"
        if (( $(left) <= 0 )); then  # the hard cap: everything not yet confirmed counts as not served
          stale+="$sha  $path  not checked (hard cap ${CAP}s reached)"$'\n'; continue
        fi
        got=$(served "$url")
        [[ "$got" == "$sha" ]] || stale+="$sha  $path  $got"$'\n'
      done <<< "$todo"
      [[ -z "$stale" || $(date +%s) -ge $deadline ]] && break
      (( $(left) > POLL )) || break
      echo "verify-art: $s: $(grep -c . <<< "$stale") file(s) not served yet, retrying in ${POLL}s"
      sleep "$POLL"
      todo=$(awk -F'  ' 'NF { print $1 "  " $2 }' <<< "$stale")
    done
    n=$(grep -c . <<< "$(wanted "$s" "$since")")
    if [[ -z "$stale" ]]; then echo "verify-art: $s: $n art file(s) served as art.lock lists"; continue; fi
    while IFS= read -r line; do
      [[ -n "$line" ]] || continue
      sha=${line%%  *}; rest=${line#*  }; path=${rest%%  *}; got=${rest#*  }
      echo "STALE $s /art/$path: served $got, art.lock $sha $(cdn_note "$base/art/${path// /%20}")" >&2
      bad=$((bad + 1))
    done <<< "$stale"
  done
  if (( bad > 0 && $(left) <= 0 )); then
    echo "verify-art: gave up after the ${CAP}s cap (the public URL is slow or stalled); the art is not confirmed" >&2
  fi
  (( bad == 0 )) || { echo "verify-art: $bad art file(s) are not what art.lock lists (stale cache or wrong image)" >&2; exit 1; }
}

main "$@"

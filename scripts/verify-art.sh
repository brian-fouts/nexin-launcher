#!/usr/bin/env bash
# After a deploy: the private art players get (through CloudFront) is the art <service>/art.lock lists, byte for byte.
# Live check 90d32450: art.lock pinned the re-baked Gunner (826ac5c5), the image held it, but the public
# /art/characters/game/gunner.glb still answered the old bake (1620a2a7) from CloudFront's hour cache, and nothing
# noticed. The frontends now send unversioned art with no-cache; this check makes any stale copy fail the deploy.
#
# Usage: scripts/verify-art.sh [--since <commit>] <service>...
#   --since: check only the files whose hash changed since that commit's art.lock (deploy.sh passes the tag it replaces);
#            all files when the commit or its art.lock is unknown.
#   A service without an art.lock is skipped.
# Env: VERIFY_ART_BASE (a base URL for every service instead of https://<host>, e.g. file:///tmp/x in tests),
#      VERIFY_ART_ROOT (the repo whose art.lock is read; default this checkout),
#      VERIFY_ART_WAIT (seconds to keep retrying stale files, default 90), VERIFY_ART_POLL (default 10).
#      DRY_RUN=1: print what would be checked.
set -euo pipefail
ROOT="${VERIFY_ART_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
WAIT="${VERIFY_ART_WAIT:-90}"
POLL="${VERIFY_ART_POLL:-10}"

host_for() {
  case "$1" in
    arcade-frontend) echo arcade.loki-console.com ;;
    matchmaker-frontend) echo matchmaker.loki-console.com ;;
    tower-defense-frontend) echo towerdefense.loki-console.com ;;
    *) return 1 ;;
  esac
}

lock_files() { sed -n 's/^#   \([0-9a-f]\{64\}\)  \(.*\)$/\1  \2/p'; }  # art.lock on stdin -> "sha  path"

wanted() { # service since -> "sha  path" lines to check
  local now old
  now=$(lock_files < "$ROOT/$1/art.lock")
  if [[ -n "$2" ]] && old=$(git -C "$ROOT" show "$2:$1/art.lock" 2>/dev/null); then
    comm -23 <(sort <<< "$now") <(lock_files <<< "$old" | sort)
  else
    echo "$now"
  fi
}

served() { # url -> sha256 of the body, or "missing (<http code>)"
  local body code
  body=$(mktemp)
  code=$(curl -sS -o "$body" -w '%{http_code}' --max-time 120 "$1" 2>/dev/null) || code=000
  if [[ "$1" == file://* && -s "$body" ]] || [[ "$code" == 200 ]]; then shasum -a 256 < "$body" | cut -d' ' -f1
  else echo "missing ($code)"; fi
  rm -f "$body"
}

cdn_note() { # url -> "x-cache ..., age ..." when the answer came through a cache
  [[ "$1" == http* ]] || return 0
  curl -sSI --max-time 30 "$1" 2>/dev/null | tr -d '\r' | grep -iE '^(x-cache|age|cache-control):' | tr '\n' ' ' || true
}

main() {
  local since="" s base url sha path got todo stale n=0 bad=0 deadline
  while [[ "${1:-}" == --since ]]; do since="${2:-}"; shift 2; done
  (( $# )) || { echo "usage: $0 [--since <commit>] <service>..." >&2; exit 2; }
  for s in "$@"; do
    [[ -f "$ROOT/$s/art.lock" ]] || { echo "verify-art: $s has no art.lock, skipped"; continue; }
    if [[ -n "${VERIFY_ART_BASE:-}" ]]; then base="${VERIFY_ART_BASE%/}"
    else base="https://$(host_for "$s")" || { echo "verify-art: no public host known for $s" >&2; exit 2; }; fi
    todo=$(wanted "$s" "$since")
    [[ -n "$todo" ]] || { echo "verify-art: $s: no art changed since ${since:-?}"; continue; }
    if [[ "${DRY_RUN:-0}" == 1 ]]; then echo "+ verify $(grep -c . <<< "$todo") art file(s) of $s at $base/art/"; continue; fi
    deadline=$(( $(date +%s) + WAIT ))
    while :; do
      stale=""
      while IFS= read -r line; do
        sha=${line%%  *}; path=${line#*  }; url="$base/art/${path// /%20}"
        got=$(served "$url")
        [[ "$got" == "$sha" ]] || stale+="$sha  $path  $got"$'\n'
      done <<< "$todo"
      [[ -z "$stale" || $(date +%s) -ge $deadline ]] && break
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
  (( bad == 0 )) || { echo "verify-art: $bad art file(s) are not what art.lock lists (stale cache or wrong image)" >&2; exit 1; }
}

main "$@"

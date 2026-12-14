#!/usr/bin/env bash
# Removes junk that harnesses and agent sessions leave on the owner's Mac. Runs every 15 minutes from launchd.
# Junk filled the disk and slowed the Mac to a crawl (2026-12-14: 386 Chrome profiles = 22 GB in the temp folder,
# Chrome/node harnesses running 20 h, a 23 h vite, 60 stale worktrees, 23 GB of Docker cache).
#
# Usage:
#   scripts/reap.sh              reap now (what launchd runs)
#   scripts/reap.sh --dry-run    print what would be reaped, change nothing
#   scripts/reap.sh --install    install/refresh the launchd agent (every 15 min + at login); --uninstall removes it
#
# What it removes (and what it never touches):
# 1. Orphaned harness processes: a process tree whose top process was re-parented to launchd (ppid 1) at least
#    REAP_PROC_AGE_MIN (60) minutes ago, is a script/runtime/headless browser (node, npm, python, sh, Chrome...), and
#    shows a harness marker somewhere in the tree (--headless, --remote-debugging, --user-data-dir=, vite, open.mjs,
#    playwright, runserver, a temp path...). Your own terminals, apps and normal Chrome are not orphans (their top
#    process is an app, not a bare runtime), and processes still under a live Claude session are left alone.
# 2. Temp folders (macOS user temp + /private/tmp) older than REAP_TEMP_AGE_MIN (10) minutes that are browser profiles
#    or dead scripts/harness.sh folders, and that no running process names or has as its working directory.
# 3. Git worktrees of this repo, other than the main checkout, that are not locked, have no uncommitted or untracked
#    files, have no commit that exists only there, were not modified in REAP_WT_AGE_MIN (360) minutes, and are not any
#    process's working directory. Branches are kept.
# 4. Docker, at most every 6 h and through scripts/queue.sh: stopped containers older than 2 h, images unused for
#    72 h, build cache unused for 72 h, anonymous volumes. Named volumes (databases, node_modules) are kept.
set -uo pipefail
ROOT="${REAP_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)}"  # launchd pipes origin/main's copy in
STATE="${REAP_STATE:-$HOME/Library/Caches/nexin-reap}"
PROC_AGE_MIN="${REAP_PROC_AGE_MIN:-60}"
TEMP_AGE_MIN="${REAP_TEMP_AGE_MIN:-10}"
WT_AGE_MIN="${REAP_WT_AGE_MIN:-360}"
DOCKER_EVERY_S="${REAP_DOCKER_EVERY_S:-21600}"
WT_EVERY_S="${REAP_WT_EVERY_S:-21600}"  # git status over big art worktrees takes minutes: not every 15 min
DRY=0
LABEL=com.nexin.reap

log() { echo "$(date '+%F %T') reap: $*"; }

# ---------------------------------------------------------------------------------------------------- snapshots
# "pid ppid age_seconds command" per line. REAP_PS_FILE: a fixture in the same format (tests).
ps_snapshot() {
  if [[ -n "${REAP_PS_FILE:-}" ]]; then cat "$REAP_PS_FILE"; return; fi
  ps -Ao pid=,ppid=,etime=,command= | awk '{
    e = $3; d = 0; n = split(e, a, "-"); if (n == 2) { d = a[1]; e = a[2] }
    n = split(e, t, ":"); s = 0; for (i = 1; i <= n; i++) s = s * 60 + t[i]
    $3 = s + d * 86400; print }'
}
# working directories of all my processes, one per line. REAP_CWD_FILE: a fixture (tests).
cwd_snapshot() {
  if [[ -n "${REAP_CWD_FILE:-}" ]]; then cat "$REAP_CWD_FILE"; return; fi
  lsof -a -d cwd -u "$(id -u)" -Fn 2> /dev/null | sed -n 's/^n//p'
}

# due <name> <seconds>: true when <name> last ran more than <seconds> ago (or never); --dry-run never records a run
due() {
  local stamp="$STATE/$1.stamp" now; now=$(date +%s)
  [[ -f "$stamp" ]] && (( now - $(cat "$stamp") < $2 )) && return 1
  (( DRY )) || echo "$now" > "$stamp"
  return 0
}

# ---------------------------------------------------------------------------------------------------- 1. processes
# orphan_trees < snapshot: prints "root_pid pid..." (root first, whole tree) for each orphaned harness tree
orphan_trees() {
  awk -v min_age="$((PROC_AGE_MIN * 60))" -v self="$$" '
    {
      pid = $1; ppid[pid] = $2; age[pid] = $3
      c = $0; sub(/^ *[0-9]+ +[0-9]+ +[0-9]+ +/, "", c); cmd[pid] = c
      kids[$2] = kids[$2] " " pid
    }
    function tree(p,   k, n, i, out) { out = p; n = split(kids[p], k, " "); for (i = 1; i <= n; i++) out = out " " tree(k[i]); return out }
    function marked(p,   k, n, i) {
      if (cmd[p] ~ /--headless|--remote-debugging|--user-data-dir=|vite|open\.mjs|playwright|puppeteer|runserver|daphne|http\.server|pytest|vitest|port-forward|\/nexin-harness\/|\/\.claude\/jobs\/|\/private\/tmp\/|^\/tmp\/| \/tmp\/|\/var\/folders\//) return 1
      n = split(kids[p], k, " "); for (i = 1; i <= n; i++) if (marked(k[i])) return 1
      return 0
    }
    function runtime(c,   first) {
      if (c ~ /Google Chrome\.app\/Contents\/MacOS\/Google Chrome|Chromium|chrome-headless-shell/) return c ~ /--headless|--remote-debugging|--user-data-dir=/
      if (c ~ /\.app\/Contents\//) return 0               # any other app: not ours to kill
      first = c; sub(/ .*/, "", first); sub(/.*\//, "", first)
      return first ~ /^(node|npm|npx|pnpm|yarn|bun|deno|tsx|python[0-9.]*|Python|bash|sh|zsh|perl|esbuild|vite|daphne|uvicorn|gunicorn|kubectl|socat)$/
    }
    END {
      for (p in ppid) {
        if (ppid[p] != 1 || age[p] < min_age || p == self) continue
        if (cmd[p] ~ /(^|\/)claude( |$)|reap\.sh|harness\.sh --watchdog|queue\.sh/) continue
        if (!runtime(cmd[p]) || !marked(p)) continue
        print tree(p)
      }
    }'
}

reap_procs() {
  local snap trees line p pids=""
  snap=$(ps_snapshot)
  trees=$(orphan_trees <<< "$snap")
  [[ -z "$trees" ]] && return 0
  while read -r line; do
    log "orphaned harness: $(awk -v p="${line%% *}" '$1 == p { $1 = $2 = $3 = ""; print substr($0, 4, 140) }' <<< "$snap") (pids $line)"
    pids="$pids $line"
  done <<< "$trees"
  (( DRY )) && return 0
  kill -TERM $pids 2> /dev/null
  for p in 1 2 3 4 5 6; do sleep 0.5; kill -0 $pids 2> /dev/null || break; done
  kill -KILL $pids 2> /dev/null
  return 0
}

# ---------------------------------------------------------------------------------------------------- 2. temp folders
temp_roots() {
  if [[ -n "${REAP_TEMP_ROOTS:-}" ]]; then tr ':' '\n' <<< "$REAP_TEMP_ROOTS"; return; fi
  local t; t=$(getconf DARWIN_USER_TEMP_DIR 2> /dev/null) && [[ -n "$t" ]] && echo "${t%/}"
  echo /private/tmp
}
is_profile() { # a browser profile: Chrome/Chromium write "Local State" or a Default/ folder at its top (or one deeper)
  local d="$1"
  [[ -e "$d/Local State" || -d "$d/Default" ]] && return 0
  compgen -G "$d/*/Local State" > /dev/null
}
dead_harness() { # a scripts/harness.sh folder whose owner process is gone
  local d="$1" o
  [[ -f "$d/.owner" ]] || return 0
  o=$(cat "$d/.owner" 2> /dev/null)
  [[ -z "$o" ]] || ! kill -0 "$o" 2> /dev/null
}
in_use() { # $1 path, $2 all command lines, $3 all cwds
  [[ "$2" == *"$1"* ]] && return 0
  grep -qF -- "$1" <<< "$3"
}
temp_junk() { # prints the temp folders to delete
  local cmds cwds root d
  cmds=$(ps_snapshot); cwds=$(cwd_snapshot)
  while read -r root; do
    [[ -d "$root" ]] || continue
    while IFS= read -r d; do
      case "$(basename "$d")" in com.*|nexin-harness) continue ;; esac
      is_profile "$d" || continue
      in_use "$d" "$cmds" "$cwds" && continue
      echo "$d"
    done < <(find "$root" -mindepth 1 -maxdepth 1 -type d -user "$(id -u)" -mmin +"$TEMP_AGE_MIN" 2> /dev/null)
    [[ -d "$root/nexin-harness" ]] || continue
    while IFS= read -r d; do
      dead_harness "$d" || continue
      in_use "$d" "$cmds" "$cwds" && continue
      echo "$d"
    done < <(find "$root/nexin-harness" -mindepth 1 -maxdepth 1 -type d -mmin +"$TEMP_AGE_MIN" 2> /dev/null)
  done < <(temp_roots)
}
reap_temp() {
  local d n=0 kb=0
  while IFS= read -r d; do
    [[ -n "$d" ]] || continue
    kb=$((kb + $(du -sk "$d" 2> /dev/null | cut -f1 || echo 0))); n=$((n + 1))
    (( DRY )) || rm -rf "$d"
  done < <(temp_junk)
  (( n )) && log "temp: $n folders, $((kb / 1024)) MB$( (( DRY )) && echo ' (dry run)')"
  return 0
}

# ---------------------------------------------------------------------------------------------------- 3. worktrees
stale_worktrees() { # prints worktree paths that are safe to remove
  local repo="${REAP_REPO:-$ROOT}" cwds w locked recent head reach
  cwds=$(cwd_snapshot)
  git -C "$repo" worktree list --porcelain 2> /dev/null | awk '
    /^worktree /{ if (w != "") print w "\t" l; w = substr($0, 10); l = 0; n++ ; first = (n == 1) }
    /^locked/{ l = 1 }
    END { if (w != "") print w "\t" l }' | tail -n +2 | while IFS=$'\t' read -r w locked; do
    [[ -d "$w" && "$locked" == 0 ]] || continue
    grep -q -- "^$w\(/\|$\)" <<< "$cwds" && continue
    [[ -z "$(git -C "$w" status --porcelain 2> /dev/null | head -1)" ]] || continue
    recent=$(find "$w" -maxdepth 4 \( -name node_modules -o -name .git \) -prune -o -type f -mmin -"$WT_AGE_MIN" -print 2> /dev/null | head -1)
    [[ -z "$recent" ]] || continue
    head=$(git -C "$w" rev-parse HEAD 2> /dev/null) || continue
    if ! git -C "$w" symbolic-ref -q HEAD > /dev/null; then  # detached: its commits must live on some other ref
      reach=$(git -C "$repo" for-each-ref --contains "$head" --format='%(refname)' refs/heads refs/remotes refs/tags | head -1)
      [[ -n "$reach" ]] || continue
    fi
    echo "$w"
  done
}
reap_worktrees() {
  local repo="${REAP_REPO:-$ROOT}" w
  while IFS= read -r w; do
    [[ -n "$w" ]] || continue
    log "worktree: $w$( (( DRY )) && echo ' (dry run)')"
    (( DRY )) || git -C "$repo" worktree remove --force "$w" 2>&1 | head -2
  done < <(stale_worktrees)
  (( DRY )) || git -C "$repo" worktree prune 2> /dev/null
  return 0
}

# ---------------------------------------------------------------------------------------------------- 4. docker
docker_up() { perl -e 'alarm 10; exec @ARGV' docker info > /dev/null 2>&1; }
docker_trim() { # runs inside the queue
  docker container prune -f --filter until=2h | tail -1
  docker image prune -a -f --filter until=72h | tail -1
  docker builder prune -a -f --filter until=72h | tail -1
  docker volume prune -f | tail -1  # anonymous volumes only (Docker >= 23); named volumes stay
}
reap_docker() {
  command -v docker > /dev/null && docker_up || return 0
  due docker "$DOCKER_EVERY_S" || return 0
  if (( DRY )); then log "docker: would trim (stopped containers > 2 h, unused images/cache > 72 h, anonymous volumes)"; return 0; fi
  log "docker: trimming"
  NEXIN_QUEUE_WAIT=900 "$ROOT/scripts/queue.sh" run --name "reap: docker trim" -- bash -c "$(declare -f docker_trim); docker_trim" 2>&1 | sed 's/^/  /'
}

# ---------------------------------------------------------------------------------------------------- launchd
plist() { # runs the reaper as pushed to origin/main (the shared checkout may lag or hold other sessions' edits)
  local repo; repo=$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")
  cat << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>-c</string><string>git -C '$repo' show origin/main:scripts/reap.sh | REAP_ROOT='$repo' /bin/bash -s</string></array>
  <key>StartInterval</key><integer>900</integer>
  <key>RunAtLoad</key><true/>
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>10</integer>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/nexin-reap.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/nexin-reap.log</string>
</dict>
</plist>
EOF
}
install_agent() {
  local p="$HOME/Library/LaunchAgents/$LABEL.plist"
  mkdir -p "$(dirname "$p")"
  plist > "$p"
  launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null
  launchctl bootstrap "gui/$(id -u)" "$p" && echo "installed $p (every 15 min; log: ~/Library/Logs/nexin-reap.log)"
}

main() {
  case "${1:-}" in
    --install) install_agent; return ;;
    --uninstall) launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null; rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"; echo removed; return ;;
    --dry-run) DRY=1 ;;
  esac
  mkdir -p "$STATE"
  if ! mkdir "$STATE/lock" 2> /dev/null; then  # one reap at a time; a lock older than 1 h is from a dead run
    [[ -n "$(find "$STATE/lock" -maxdepth 0 -mmin +60 2> /dev/null)" ]] || return 0
  fi
  trap 'rmdir "$STATE/lock" 2> /dev/null' EXIT
  reap_procs
  reap_temp
  if (( DRY )) || due worktrees "$WT_EVERY_S"; then reap_worktrees; fi
  reap_docker
}

[[ "${REAP_LIB_ONLY:-0}" == 1 ]] || main "$@"

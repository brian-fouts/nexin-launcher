#!/usr/bin/env bash
# Tests for scripts/reap.sh: it reaps orphaned harnesses, stale browser profiles and clean stale worktrees, and leaves
# the owner's own processes, live work and anything with uncommitted changes alone. Run: scripts/tests/test_reap.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d) && T=$(cd "$T" && pwd -P) || exit 1  # git reports /private/var, mktemp /var
trap 'rm -rf "$T"' EXIT
REAP_LIB_ONLY=1 . "$DIR/reap.sh"
set +e +o pipefail

# ---- 1. processes: "pid ppid age_s command"
CH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
cat > "$T/ps" << EOF
1 0 99999 /sbin/launchd
100 1 72000 node open.mjs [["alice","http://127.0.0.1:8741/chonk-sticks"]]
101 100 72000 $CH --allow-pre-commit-input --remote-debugging-pipe --user-data-dir=/var/folders/x/T/puppeteer_dev_profile-1
102 101 72000 $CH Helper (Renderer) --type=renderer
200 1 80000 npm exec vite --port 5397 --strictPort
201 200 80000 node /private/tmp/wb-wt/matchmaker-frontend/node_modules/.bin/vite --port 5397
300 1 9000 $CH --headless=new --mute-audio --remote-debugging-port=9340 --user-data-dir=/tmp/holdem-harness
400 1 600 node open.mjs
500 1 99000 /Applications/Utilities/Terminal.app/Contents/MacOS/Terminal
501 500 99000 -zsh
502 501 99000 node /Users/me/app/node_modules/.bin/vite --port 5173
600 1 99000 $CH
601 600 99000 $CH Helper (Renderer) --type=renderer
700 1 99000 /opt/homebrew/Caskroom/claude-code/2.1.332/claude daemon run
701 700 9000 node /private/tmp/vq-harness/stairs4.mjs
800 1 99000 /usr/bin/python3 /Users/me/bin/sync-photos.py
900 1 99000 /bin/bash /repo/scripts/reap.sh
1000 1 99000 /Applications/Utilities/Adobe Creative Cloud Experience/CCXProcess/CCXProcess.app/Contents/MacOS/Creative Cloud Content Manager.node /tmp/x
EOF
trees=$(PROC_AGE_MIN=60 orphan_trees < "$T/ps")
roots=$(awk '{print $1}' <<< "$trees" | sort -n | tr '\n' ' ')
check "procs: orphaned open.mjs, npm/vite and headless Chrome are reaped, nothing else" "100 200 300 " "$roots"
check "procs: the whole tree goes (node, Chrome, its helper)" "100 101 102" "$(grep '^100 ' <<< "$trees" | tr ' ' '\n' | sort -n | tr '\n' ' ' | sed 's/ $//')"
check "procs: npm exec takes its vite child" "200 201" "$(grep '^200 ' <<< "$trees")"
check "procs: young orphan (10 min) is left for now" "" "$(grep '^400' <<< "$trees")"
check "procs: owner's terminal vite untouched" "" "$(grep -w 502 <<< "$trees")"
check "procs: owner's normal Chrome untouched" "" "$(grep -w 600 <<< "$trees")"
check "procs: harness under a live Claude session untouched" "" "$(grep -w 701 <<< "$trees")"
check "procs: unrelated launch agents untouched" "" "$(grep -wE '800|900|1000' <<< "$trees")"
check "procs: age limit is configurable" "100 200 300 400 " "$(PROC_AGE_MIN=1 orphan_trees < "$T/ps" | awk '{print $1}' | sort -n | tr '\n' ' ')"

# ---- 2. temp folders
R="$T/tmp"; mkdir -p "$R"
mkprof() { mkdir -p "$1/Default"; echo '{}' > "$1/Local State"; }
mkprof "$R/old-profile"; mkprof "$R/tmpabc123"; mkdir -p "$R/tmpdeep/sub" && echo '{}' > "$R/tmpdeep/sub/Local State"
mkprof "$R/in-use-profile"; mkprof "$R/cwd-profile"; mkprof "$R/com.google.Chrome.abc"; mkprof "$R/new-profile"
mkdir -p "$R/not-a-profile/x"; echo keep > "$R/not-a-profile/x/file"
mkdir -p "$R/nexin-harness/h.dead" "$R/nexin-harness/h.live"
echo 999999 > "$R/nexin-harness/h.dead/.owner"; echo $$ > "$R/nexin-harness/h.live/.owner"
for d in "$R"/* "$R"/nexin-harness/*; do touch -t 202601010000 "$d"; done; touch "$R/new-profile"
echo "123 1 99 $CH --headless --user-data-dir=$R/in-use-profile" > "$T/ps2"
echo "$R/cwd-profile/Default" > "$T/cwd2"
junk=$(REAP_TEMP_ROOTS="$R" REAP_PS_FILE="$T/ps2" REAP_CWD_FILE="$T/cwd2" temp_junk | sed "s|$R/||" | sort | tr '\n' ' ')
check "temp: stale profiles and dead harness folders, nothing else" "nexin-harness/h.dead old-profile tmpabc123 tmpdeep " "$junk"
DRY=0 REAP_TEMP_ROOTS="$R" REAP_PS_FILE="$T/ps2" REAP_CWD_FILE="$T/cwd2" reap_temp > /dev/null
check "temp: reap deletes them" "no no" "$([[ -e $R/old-profile ]] && echo yes || echo no) $([[ -e $R/nexin-harness/h.dead ]] && echo yes || echo no)"
check "temp: everything else kept" "yes yes yes yes yes yes" "$(for d in in-use-profile cwd-profile com.google.Chrome.abc new-profile not-a-profile nexin-harness/h.live; do [[ -e $R/$d ]] && echo -n 'yes ' || echo -n 'no '; done | sed 's/ $//' | cut -d' ' -f1-6)"

# ---- 3. worktrees
G="$T/repo"; git init -q "$G"; git -C "$G" -c user.email=t@t -c user.name=t commit -q --allow-empty -m one
gc() { git -C "$1" -c user.email=t@t -c user.name=t commit -q --allow-empty -m "$2"; }
mkdir -p "$G/f"; echo a > "$G/f/a"; git -C "$G" add f; gc "$G" two
for w in clean dirty untracked locked unique branch busy; do git -C "$G" worktree add -q --detach "$T/wt-$w" HEAD; done
echo b >> "$T/wt-dirty/f/a"
echo new > "$T/wt-untracked/new.txt"
git -C "$G" worktree lock "$T/wt-locked"
gc "$T/wt-unique" "only here"
git -C "$T/wt-branch" switch -q -c topic; gc "$T/wt-branch" "on a branch"
echo "$T/wt-busy/f" > "$T/cwd3"
find "$T"/wt-* -name .git -prune -o -type f -exec touch -t 202601010000 {} +  # last touched long ago
stale=$(REAP_REPO="$G" REAP_CWD_FILE="$T/cwd3" WT_AGE_MIN=360 stale_worktrees | sed "s|$T/||" | sort | tr '\n' ' ')
check "worktrees: only clean ones whose commits live elsewhere" "wt-branch wt-clean " "$stale"
touch "$T/wt-clean/f/a"
check "worktrees: recently modified ones are kept" "wt-branch" "$(REAP_REPO="$G" REAP_CWD_FILE="$T/cwd3" WT_AGE_MIN=360 stale_worktrees | sed "s|$T/||")"
touch -t 202601010000 "$T/wt-clean/f/a"
DRY=0 REAP_REPO="$G" REAP_CWD_FILE="$T/cwd3" WT_AGE_MIN=360 reap_worktrees > /dev/null
check "worktrees: removed from disk" "no no" "$([[ -e $T/wt-clean ]] && echo yes || echo no) $([[ -e $T/wt-branch ]] && echo yes || echo no)"
check "worktrees: their branch is kept" yes "$(git -C "$G" rev-parse -q --verify topic > /dev/null && echo yes || echo no)"
check "worktrees: the rest are still there" 6 "$(git -C "$G" worktree list | wc -l | tr -d ' ')"

# ---- schedule: slow passes (worktrees, docker) run at most every 6 h
STATE="$T/state"; mkdir -p "$STATE"
check "due: first time" 0 "$(DRY=0 due wt 3600; echo $?)"
check "due: not again within the interval" 1 "$(DRY=0 due wt 3600; echo $?)"
check "due: again once the interval passed" 0 "$(echo $(( $(date +%s) - 4000 )) > "$STATE/wt.stamp"; DRY=0 due wt 3600; echo $?)"
check "due: a dry run records nothing" 0 "$(DRY=1 due fresh 3600 > /dev/null; DRY=0 due fresh 3600; echo $?)"

# ---- 4. docker trim keeps named volumes; launchd agent
has() { grep -qF -- "$2" <<< "$1" && echo yes || echo no; }
src=$(cat "$DIR/reap.sh")
check "docker: volume prune without --all (anonymous only)" no "$(grep -q 'volume prune.*\(-a\|--all\)' <<< "$src" && echo yes || echo no)"
check "docker: goes through the queue" yes "$(has "$src" 'queue.sh" run --name "reap: docker trim"')"
check "piped in (launchd): ROOT comes from REAP_ROOT" /some/repo "$(REAP_ROOT=/some/repo REAP_LIB_ONLY=1 bash -s <<< "$src; echo \$ROOT")"
p=$(plist)
check "launchd: every 15 min" yes "$(has "$p" '<key>StartInterval</key><integer>900</integer>')"
main_repo=$(dirname "$(git -C "$DIR" rev-parse --path-format=absolute --git-common-dir)")
check "launchd: runs the pushed reaper from the main checkout" yes "$(has "$p" "git -C '$main_repo' show origin/main:scripts/reap.sh | REAP_ROOT='$main_repo' /bin/bash -s")"
check "launchd: plist is valid" 0 "$(plutil -lint - <<< "$p" > /dev/null; echo $?)"

echo; if [[ $fails -eq 0 ]]; then echo "all passed"; else echo "$fails failed"; exit 1; fi

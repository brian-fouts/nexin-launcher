#!/usr/bin/env bash
# scripts/verify-art.sh (live check 90d32450: art.lock pinned the re-baked Gunner, the public URL served the old file
# from a cache, and the deploy passed). A temp repo with an art.lock and a served tree (file://): matching files pass;
# a stale or missing file fails and is named with both hashes; --since checks only the files whose hash changed.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
V="$ROOT/scripts/verify-art.sh"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has() { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  missing: [$2]"; echo "  in: [$3]"; fails=$((fails+1)); fi; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
repo="$T/repo" served="$T/served"
mkdir -p "$repo/arcade-frontend" "$served/art/characters/game"
sha() { shasum -a 256 < "$1" | cut -d' ' -f1; }
echo old-gunner > "$served/art/characters/game/gunner.glb"; echo mask > "$served/art/characters/game/mask.png"
lock() { { echo "# Private art for arcade-frontend (sha256  path under /art):"
  for f in "$@"; do echo "#   $(sha "$T/$f")  characters/game/$(basename "$f" | sed 's/^v[0-9]*-//')"; done
  echo "example.invalid/art-private@sha256:0000"; } > "$repo/arcade-frontend/art.lock"; }
cp "$served/art/characters/game/gunner.glb" "$T/v1-gunner.glb"; cp "$served/art/characters/game/mask.png" "$T/v1-mask.png"
echo new-gunner > "$T/v2-gunner.glb"
git -C "$repo" init -q; lock v1-gunner.glb v1-mask.png
git -C "$repo" add -A; git -C "$repo" -c user.email=t@t -c user.name=t commit -qm v1; v1=$(git -C "$repo" rev-parse HEAD)
run() { VERIFY_ART_ROOT="$repo" VERIFY_ART_BASE="file://$served" VERIFY_ART_WAIT="${W:-0}" VERIFY_ART_POLL=1 "$V" "$@" 2>&1; }

out=$(run arcade-frontend); code=$?
check "served files match art.lock: pass" 0 $code
has "says how many it checked" "arcade-frontend: 2 art file(s) served as art.lock lists" "$out"

# the CI deploy image (alpine) has sha256sum but no shasum: a shasum that isn't there must not read as "not served"
mkdir -p "$T/noshasum"; printf '#!/bin/sh\necho "shasum: command not found" >&2; exit 127\n' > "$T/noshasum/shasum"
chmod +x "$T/noshasum/shasum"
if command -v sha256sum > /dev/null; then
  out=$(PATH="$T/noshasum:$PATH" run arcade-frontend); code=$?
  check "no shasum (CI image): sha256sum is used, matching files pass" 0 $code
fi
check "the script never calls shasum when sha256sum exists" 1 "$(grep -c 'if command -v sha256sum > /dev/null; then sha256sum; else shasum -a 256; fi' "$V")"

lock v2-gunner.glb v1-mask.png  # the lock bump; the served gunner is still the old one (the live bug)
out=$(run arcade-frontend); code=$?
check "a stale file fails" 1 $code
has "names the file and both hashes" "STALE arcade-frontend /art/characters/game/gunner.glb: served $(sha "$T/v1-gunner.glb"), art.lock $(sha "$T/v2-gunner.glb")" "$out"
check "only the stale file is named" 1 "$(grep -c STALE <<< "$out")"

out=$(run --since "$v1" arcade-frontend); code=$?
check "--since: the bumped file is still checked (and fails)" 1 $code
echo junk > "$served/art/characters/game/mask.png"  # an unchanged file served wrong: not --since's business
cp "$T/v2-gunner.glb" "$served/art/characters/game/gunner.glb"
out=$(run --since "$v1" arcade-frontend); code=$?
check "--since: only files whose hash changed are checked" 0 $code
has "--since: one file checked" "1 art file(s) served as art.lock lists" "$out"
git -C "$repo" add -A; git -C "$repo" -c user.email=t@t -c user.name=t commit -qm v2  # nothing in art.lock changed since v2
out=$(run --since "$(git -C "$repo" rev-parse HEAD)" arcade-frontend); code=$?
check "--since the same lock: passes" 0 $code
has "--since the same lock: names the scope, not 'no art changed'" "no private art (art.lock) changed since" "$out"
out=$(run arcade-frontend); code=$?
check "without --since every file is checked (the junk mask fails)" 1 $code
out=$(run --since deadbeef arcade-frontend); code=$?
check "--since an unknown commit checks every file" 1 $code
cp "$T/v1-mask.png" "$served/art/characters/game/mask.png"

# --at: another push bumped art.lock while this image was deploying (2026-12-25: two good frontends were rolled back)
v2=$(git -C "$repo" rev-parse HEAD); echo newest-gunner > "$T/v3-gunner.glb"; lock v3-gunner.glb v1-mask.png
out=$(run --since "$v1" arcade-frontend); check "a newer art.lock in the tree fails the older image (the check is real)" 1 $?
out=$(run --at "$v2" --since "$v1" arcade-frontend); check "--at the image's commit: its own art is served, passes" 0 $?
echo wrong > "$served/art/characters/game/gunner.glb"
out=$(run --at "$v2" --since "$v1" arcade-frontend); check "--at: art the image should have but isn't served still fails" 1 $?
out=$(run --at deadbeef arcade-frontend); check "--at an unknown commit: an error, not a pass" 2 $?
cp "$T/v2-gunner.glb" "$served/art/characters/game/gunner.glb"; lock v2-gunner.glb v1-mask.png

rm "$served/art/characters/game/gunner.glb"
out=$(run arcade-frontend); code=$?
check "a missing file fails" 1 $code
has "a missing file is named as missing" "/art/characters/game/gunner.glb: served missing" "$out"

# a file that turns up while it waits (a cache expiring) passes
(sleep 1.5; cp "$T/v2-gunner.glb" "$served/art/characters/game/gunner.glb") &
out=$(W=8 run arcade-frontend); code=$?; wait
check "retries until the file is served" 0 $code
has "says it is retrying" "not served yet, retrying" "$out"

# a stalled CDN (CTO review of 179cfd95): a listener that accepts and never answers. The run stops at the hard cap,
# fails, and says so; it never holds the deploy lock for minutes per file.
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
python3 -c 'import socket,time,sys
s=socket.socket(); s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1); s.bind(("127.0.0.1",int(sys.argv[1]))); s.listen(16)
c=[]
while True: c.append(s.accept()[0])' "$port" & hang=$!
sleep 0.5; t0=$(date +%s)
out=$(VERIFY_ART_ROOT="$repo" VERIFY_ART_BASE="http://127.0.0.1:$port" VERIFY_ART_WAIT=1 VERIFY_ART_POLL=1 VERIFY_ART_CAP=4 "$V" arcade-frontend 2>&1); code=$?
dt=$(( $(date +%s) - t0 )); kill $hang 2> /dev/null; wait $hang 2> /dev/null
check "stalled CDN: fails" 1 $code
check "stalled CDN: stops at the cap (4 s), not after a timeout per file" 1 "$(( dt <= 6 ))"
has "stalled CDN: says it gave up at the cap" "gave up after the 4s cap" "$out"
has "stalled CDN: unchecked files are named" "not checked (hard cap 4s reached)" "$out"
check "cap: default is the wait + 60 s, never above 150 s" 1 "$(grep -cF 'CAP="${VERIFY_ART_CAP:-$((WAIT + 60))}"; (( CAP <= 150 )) || CAP=150' "$V")"
grep -q -- '--connect-timeout 10 --max-time "$t"' "$V"; check "each fetch: 10 s connect, at most 30 s" "0 1" "$? $(grep -c '(( t < 30 )) || t=30' "$V")"

out=$(run matchmaker-frontend); code=$?
check "a service with no art.lock is skipped" 0 $code
has "says so" "matchmaker-frontend has no art.lock, skipped" "$out"
out=$(DRY_RUN=1 VERIFY_ART_ROOT="$repo" "$V" arcade-frontend 2>&1); code=$?
check "dry run: prints, passes" "0 + verify 2 art file(s) of arcade-frontend at https://arcade.loki-console.com/art/" "$code $out"
"$V" > /dev/null 2>&1; check "no service: usage error" 2 $?
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

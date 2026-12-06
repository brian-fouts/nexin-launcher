#!/usr/bin/env bash
# Tests for scripts/art-image.sh and the art.lock handling in build-push.sh. Run: scripts/tests/test_art_image.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has()   { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] not in output"; fails=$((fails+1)); fi; }

ART_IMAGE_LIB_ONLY=1 . "$DIR/art-image.sh"
set +e +o pipefail
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/a/characters" && echo one > "$T/a/characters/x.glb" && echo two > "$T/a/y.txt" && touch "$T/a/.DS_Store"
l=$(art_files "$T/a")
check "listing: every file, sorted, with its sha256" "2" "$(wc -l <<< "$l" | tr -d ' ')"
has "listing: paths are relative to the folder" "  characters/x.glb" "$l"
[[ "$l" != *DS_Store* ]]; check "listing: .DS_Store ignored" 0 $?
t1=$(art_tag svc "$T/a")
[[ "$t1" =~ ^svc-[0-9a-f]{12}$ ]]; check "tag: service + content hash" 0 $?
check "tag: same files, same tag" "$t1" "$(art_tag svc "$T/a")"
echo three > "$T/a/y.txt"
[[ "$(art_tag svc "$T/a")" != "$t1" ]]; check "tag: changed file, new tag" 0 $?
lock=$(lock_text svc REF@sha256:abc "$l")
check "lock: the last line is the image reference" "REF@sha256:abc" "$(tail -1 <<< "$lock")"
check "lock: everything else is a comment" 0 "$(sed '$d' <<< "$lock" | grep -vc '^#')"

# build-push.sh reads the reference and passes it as the "art" build context
BUILD_PUSH_LIB_ONLY=1 . "$DIR/build-push.sh"
set +e +o pipefail
ROOT=$T; mkdir -p "$T/svc"; printf '%s\n' "$lock" > "$T/svc/art.lock"
check "build-push: art_ref skips the comments" "REF@sha256:abc" "$(art_ref svc)"
art_ref nolock > /dev/null; check "build-push: no art.lock, no art" 1 $?
has "build-push: frontend build gets the art context" 'art=docker-image://$art' "$(cat "$DIR/build-push.sh")"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

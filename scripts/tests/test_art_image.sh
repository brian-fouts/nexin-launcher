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

# ---- the asset gate, scripts/art-check.mjs (plan step 15b, CTO F1-F7): one passing fixture, one failing per rule
FX="$DIR/tests/art-fixtures.mjs"; CHECK="$DIR/art-check.mjs"
node "$FX" "$T/fx/pass" pass; out=$(node "$CHECK" "$T/fx/pass"); check "gate: a model within every limit passes" "0" "$?"
has "gate: the pass fixture reads PNG, JPEG and WebP sizes" "1024,512" "$out"
for c in no-move:move no-attack:attack no-hit:hit no-die:die short-clip:hit triangles:triangles joints:joints \
         image-size:image-size file-size:file-size game-lod-missing:game-lod-missing extension:extensions \
         game-triangles:triangles game-joints:game-joints; do
  name=${c%%:*} rule=${c#*:}
  node "$FX" "$T/fx/$name" "$name"
  out=$(node "$CHECK" "$T/fx/$name"); code=$?
  check "gate: $name fails" 1 "$code"
  has "gate: $name names the rule ($rule)" "x $rule:" "$out"
  node "$CHECK" --report "$T/fx/$name" > /dev/null; check "gate: $name in report mode exits 0" 0 $?
done
[[ $(wc -c < "$T/fx/pass/characters/beast.glb") -lt 10240 ]]; check "gate: fixtures stay under 10 KB" 0 $?
out=$(node "$CHECK" "$T/fx/pass/missing-folder" 2>&1); check "gate: no folder, usage error" 2 $?
has "gate: reads the clip names from the Menagerie's list" "matchmaker-frontend/src/pages/menagerieClips.json" "$(cat "$CHECK")"
# an allowlist entry covers only the exact file it names (sha256) and only its rules
out=$(node --input-type=module -e "
  import { checkFolder } from '$CHECK'; import crypto from 'crypto'; import fs from 'fs'
  const f = '$T/fx/joints/characters/beast.glb', sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12)
  const ok = checkFolder('$T/fx/joints', { 'characters/beast.glb': { sha, rules: ['joints'], reason: 'test' }, 'characters/game/beast.glb': { sha: 'other', rules: ['joints'], reason: 'test' } })
  console.log(ok.rows.map((r) => r.file + '=' + r.fails.length + '/' + r.allowed.length).join(' '), ok.stale.length)")
check "gate: allowlist applies to its exact file only, other version reported stale" "characters/beast.glb=0/1 characters/game/beast.glb=1/0 1" "$out"

# ---- art-image.sh runs the gate first: a failure stops it before hashing/building and leaves art.lock alone
R="$T/repo"; mkdir -p "$R/scripts" "$R/svc" "$R/matchmaker-frontend/src/pages" "$T/bin"
cp "$DIR/art-image.sh" "$DIR/art-check.mjs" "$R/scripts/"
cp "$DIR/../matchmaker-frontend/src/pages/menagerieClips.json" "$R/matchmaker-frontend/src/pages/"
printf '# old lock\nREF@sha256:old\n' > "$R/svc/art.lock"; before=$(shasum "$R/svc/art.lock")
for t in docker aws; do printf '#!/bin/sh\necho %s >> "%s/called"\n' "$t" "$T" > "$T/bin/$t"; chmod +x "$T/bin/$t"; done
out=$(PATH="$T/bin:$PATH" DRY_RUN=1 "$R/scripts/art-image.sh" svc "$T/fx/no-die" 2>"$T/err"); code=$?
check "art-image DRY_RUN: failed gate exits non-zero" 1 "$code"
check "art-image DRY_RUN: failed gate prints no lock" "" "$out"
has "art-image DRY_RUN: says why" "art-check failed" "$(cat "$T/err")"
check "art-image DRY_RUN: art.lock unchanged" "$before" "$(shasum "$R/svc/art.lock")"
PATH="$T/bin:$PATH" "$R/scripts/art-image.sh" svc "$T/fx/no-die" > /dev/null 2>&1
check "art-image: failed gate never reaches aws or docker build" "no" "$([[ -e "$T/called" ]] && echo yes || echo no)"
check "art-image: failed gate, art.lock unchanged" "$before" "$(shasum "$R/svc/art.lock")"
out=$(PATH="$T/bin:$PATH" DRY_RUN=1 "$R/scripts/art-image.sh" svc "$T/fx/pass" 2>/dev/null)
has "art-image DRY_RUN: passing gate prints the lock listing" "characters/game/beast.glb" "$out"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

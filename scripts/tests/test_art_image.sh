#!/usr/bin/env bash
# Tests for scripts/art-image.sh and the art.lock handling in build-push.sh. Run: scripts/tests/test_art_image.sh
set -u
export NEXIN_QUEUE=off  # unit tests with fake tools never wait behind real Docker jobs
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }
has()   { if [[ "$3" == *"$2"* ]]; then echo "ok   $1"; else echo "FAIL $1: [$2] not in output"; fails=$((fails+1)); fi; }

ART_IMAGE_LIB_ONLY=1 . "$DIR/art-image.sh"
set +e +o pipefail
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
# the fixtures reuse real model ids (vampire-demon, mummy): keep them off the real clip list (rule clip-list)
real_clips=$(env -u ART_MODEL_CLIPS node --input-type=module -e "import { MODEL_CLIPS } from '$DIR/art-check.mjs'; console.log(MODEL_CLIPS.centaur.join())")
echo '{}' > "$T/model-clips.json"; export ART_MODEL_CLIPS="$T/model-clips.json"
mkdir -p "$T/a/characters" && echo one > "$T/a/characters/x.glb" && echo two > "$T/a/y.txt" && touch "$T/a/.DS_Store"
l=$(art_files "$T/a")
check "listing: every file, sorted, with its sha256" "2" "$(wc -l <<< "$l" | tr -d ' ')"
has "listing: paths are relative to the folder" "  characters/x.glb" "$l"
[[ "$l" != *DS_Store* ]]; check "listing: .DS_Store ignored" 0 $?
t1=$(art_tag svc "$T/a")
[[ "$t1" =~ ^svc-[0-9a-f]{12}$ ]]; check "tag: service + content hash" 0 $?
check "tag: same files, same tag" "$t1" "$(art_tag svc "$T/a")"
[[ "$(ART_FORMAT=1 art_tag svc "$T/a")" != "$t1" ]]; check "tag: new image format, new tag (no reuse of a format-1 image)" 0 $?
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
         image-size:image-size file-size:file-size game-lod-missing:game-lod-missing extension:extensions anim-inputs:anim-inputs \
         game-triangles:triangles game-joints:game-joints game-joints-renamed:game-joints prop-scale:prop-scale prop-scale-arrow:prop-scale; do
  name=${c%%:*} rule=${c#*:}
  node "$FX" "$T/fx/$name" "$name"
  out=$(node "$CHECK" "$T/fx/$name"); code=$?
  check "gate: $name fails" 1 "$code"
  has "gate: $name names the rule ($rule)" "x $rule:" "$out"
  node "$CHECK" --report "$T/fx/$name" > /dev/null; check "gate: $name in report mode exits 0" 0 $?
done
node "$FX" "$T/fx/game-joints-subset" game-joints-subset; node "$CHECK" "$T/fx/game-joints-subset" > /dev/null; check "gate: a game LOD with fewer joints than its full model passes" 0 $?
# M8: fewer joints but one name the full model lacks fails on the name, not the count
has "gate: game-joints-renamed names the joint not in the full model" "not in the full model: mixamorig:Extra" "$(node "$CHECK" "$T/fx/game-joints-renamed")"
for c in prop-scale-clip-props weapons-no-scale; do
  node "$FX" "$T/fx/$c" "$c"; node "$CHECK" "$T/fx/$c" > /dev/null; check "gate: prop-scale asks only files whose code shows the props, and only scale ($c passes)" 0 $?
done
has "gate: prop-scale names the clip and the prop node" "walk: prop_bow" "$(node "$CHECK" "$T/fx/prop-scale")"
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

# ---- step 17b (CTO V1-V3): game-clips-all for ALL_CLIPS models (vampire-demon), which never get an allowance
node "$FX" "$T/fx/allc" all-clips vampire-demon
out=$(node "$CHECK" "$T/fx/allc"); check "game-clips-all: vampire-demon LOD with every clip passes" 0 $?
node "$FX" "$T/fx/allm" all-clips-missing vampire-demon
out=$(node "$CHECK" "$T/fx/allm"); check "game-clips-all: vampire-demon LOD missing clips fails" 1 $?
has "game-clips-all: names the rule and the missing clips" "x game-clips-all: missing bite, takeoff" "$out"
node "$FX" "$T/fx/allb" all-clips-missing beast
node "$CHECK" "$T/fx/allb" > /dev/null; check "game-clips-all: only for models in ALL_CLIPS" 0 $?
out=$(node --input-type=module -e "
  import { checkFolder, configErrors, ALL_CLIPS, ALLOW, FULL, GAME } from '$CHECK'
  const drop = checkFolder('$T/fx/allm', {}, { 'vampire-demon': { drop: ['takeoff'], reason: 'test' } })
  console.log(drop.rows.find((r) => r.file === 'characters/game/vampire-demon.glb').fails.map((f) => f.msg).join('|'))
  console.log(configErrors({}, { 'vampire-demon': { drop: ['walk'], reason: 't' } }).length, configErrors({}, { 'vampire-demon': { drop: ['land'], reason: 't' } }).length)
  console.log('vampire-demon' in ALL_CLIPS, configErrors().length, Object.keys(ALLOW).some((k) => k.includes('vampire-demon')))
  console.log(FULL.joints, FULL.fileBytes, GAME.joints, GAME.fileBytes)")
check "game-clips-all: a takeoff drop leaves only bite missing" "missing bite (vampire-demon needs every clip of its full model in the game LOD)" "$(sed -n 1p <<< "$out")"
check "game-clips-all: only takeoff, then land, may be dropped" "1 1" "$(sed -n 2p <<< "$out")"
check "game-clips-all: vampire-demon is in ALL_CLIPS, never in ALLOW" "true 0 false" "$(sed -n 3p <<< "$out")"
check "vampire limits: 65 joints, full 3 MB, game 600 KB" "65 3145728 65 614400" "$(sed -n 4p <<< "$out")"
mkdir -p "$T/fx/vj"; node --input-type=module -e "import { write } from '$FX'; write('$T/fx/vj', 'joints', 'vampire-demon')"
out=$(node --input-type=module -e "
  import { checkFolder, report } from '$CHECK'; import crypto from 'crypto'; import fs from 'fs'
  const f = '$T/fx/vj/characters/vampire-demon.glb', sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12)
  const r = checkFolder('$T/fx/vj', { 'characters/vampire-demon.glb': { sha, rules: ['joints'], reason: 'test' } })
  console.log(r.rows[0].fails.map((x) => x.rule).join(','), r.rows[0].allowed.length, r.config.length, report(r).failed)")
check "never allowed: a vampire-demon ALLOW entry is ignored and is itself an error" "joints 0 1 3" "$out"
# horror five (plan 2026-12-10 step 2, CTO H1): each id is on NEVER_ALLOW; an ALLOW entry for one (full or game LOD)
# is a config error and is never applied
out=$(node --input-type=module -e "
  import { configErrors, NEVER_ALLOW, ALLOW } from '$CHECK'
  const ids = ['werewolf', 'mummy', 'flesh-golem', 'scarecrow', 'wraith']
  const allow = (rel) => ({ [rel]: { sha: 'x', rules: ['tris'], reason: 't' } })
  console.log(ids.every((id) => NEVER_ALLOW.includes(id)),
    ids.map((id) => configErrors(allow('characters/' + id + '.glb'), {}).length + configErrors(allow('characters/game/' + id + '.glb'), {}).length).join(','),
    configErrors(allow('characters/zombie.glb'), {}).length, Object.keys(ALLOW).some((k) => ids.some((id) => k.endsWith('/' + id + '.glb'))))
  console.log(configErrors(allow('characters/game/wraith.glb'), {})[0])")
check "horror five: all five ids are never allowed, an ALLOW entry for each is an error, others are not" "true 2,2,2,2,2 0 false" "$(sed -n 1p <<< "$out")"
check "horror five: the error names the model" "ALLOW characters/game/wraith.glb: wraith must pass, it may never be allowed" "$(sed -n 2p <<< "$out")"
mkdir -p "$T/fx/wj"; node --input-type=module -e "import { write } from '$FX'; write('$T/fx/wj', 'joints', 'wraith')"
out=$(node --input-type=module -e "
  import { checkFolder } from '$CHECK'; import crypto from 'crypto'; import fs from 'fs'
  const f = '$T/fx/wj/characters/wraith.glb', sha = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 12)
  const r = checkFolder('$T/fx/wj', { 'characters/wraith.glb': { sha, rules: ['joints'], reason: 'test' } })
  console.log(r.rows[0].fails.map((x) => x.rule).join(','), r.rows[0].allowed.length, r.config.length)")
check "horror five: a wraith ALLOW entry is ignored (still fails) and is itself an error" "joints 0 1" "$out"
# owner rule 2026-12-08 (plan step 13): only the named temporary exceptions may be excused a move/attack/hit/die, and
# a model listed in menagerieModelClips.json must carry exactly those clips (rule clip-list)
out=$(node --input-type=module -e "
  import { configErrors, CLIP_KIND_EXCEPTIONS, LOOK_CHECKPOINTS, ALLOW, KINDS } from '$CHECK'
  const allow = (id, rules) => ({ ['characters/' + id + '.glb']: { sha: 'x', rules, reason: 't' } })
  console.log(CLIP_KIND_EXCEPTIONS.join(','), configErrors(allow('zombie', ['hit']), {}).length, configErrors(allow('zombie', ['joints']), {}).length,
    configErrors(allow('centaur', ['hit']), {}).length, configErrors().length,
    Object.entries(ALLOW).every(([rel, a]) => !a.rules.some((r) => KINDS.includes(r)) || [...CLIP_KIND_EXCEPTIONS, ...Object.keys(LOOK_CHECKPOINTS)].some((id) => rel.endsWith('/' + id + '.glb'))))
  console.log(configErrors(allow('beast', ['die', 'joints']), {})[0])")
check "clip rule: only centaur and the dragons may be excused a clip kind, and ALLOW keeps to that" "centaur,fire-dragon,ice-dragon 1 0 0 0 true" "$(sed -n 1p <<< "$out")"
check "clip rule: the error names the model and the kinds" "ALLOW characters/beast.glb: may not excuse die (owner rule: move, attack, hit and die are required)" "$(sed -n 2p <<< "$out")"
# look checkpoints are temporary: F2b deleted fang-soldier-recast's entry, F11 fang-worker-recast's (the F9 body is
# fang-worker now); fang-vampire-s3 (W3a, until W3b) is left
out=$(node --input-type=module -e "
  import { configErrors, LOOK_CHECKPOINTS } from '$CHECK'
  const allow = (id, rules) => ({ ['characters/game/' + id + '.glb']: { sha: 'x', rules, reason: 't' } })
  console.log(Object.keys(LOOK_CHECKPOINTS).join(','), /TEMPORARY: W3b/.test(LOOK_CHECKPOINTS['fang-vampire-s3']),
    configErrors(allow('fang-vampire-s3', ['attack', 'hit', 'die']), {}).length, configErrors(allow('fang-vampire-s3', ['move']), {}).length,
    configErrors(allow('fang-worker-recast', ['attack']), {}).length, configErrors(allow('fang-worker', ['hit']), {}).length,
    configErrors(allow('fang-soldier-recast', ['attack']), {}).length, configErrors(allow('fang-soldier', ['hit']), {}).length)")
check "look checkpoint: fang-vampire-s3 (W3a) only, excused attack/hit/die never move; fang-worker(-recast) and fang-soldier(-recast) may not be excused a clip kind" "fang-vampire-s3 true 0 1 1 1 1 1" "$out"
# F2b pinned (2026-12-19): TEMP_F2B is gone; no fang-soldier file has an allowance, and a folder with the F2b soldier
# has no config error (the forced-removal check went with it)
out=$(node --input-type=module -e "
  import * as C from '$CHECK'
  console.log('TEMP_F2B' in C, 'isTempF2b' in C, Object.keys(C.ALLOW).filter((r) => r.includes('fang-soldier')).length)")
check "F2b pinned: TEMP_F2B deleted, no fang-soldier allowance" "false false 0" "$out"
mkdir -p "$T/fx/f2b"; node --input-type=module -e "import { write } from '$FX'; write('$T/fx/f2b', 'pass', 'fang-soldier')"
out=$(node --input-type=module -e "
  import { checkFolder } from '$CHECK'
  const r = checkFolder('$T/fx/f2b'); console.log(r.config.length)")
check "F2b pinned: a folder with the F2b fang-soldier.glb has no config error" "0" "$out"
out=$(node --input-type=module -e "
  import { clipKinds } from '$CHECK'
  const k = clipKinds(['idle_pike', 'walk_pike', 'attack_sword', 'hit', 'die_pike'].map((name) => ({ name, seconds: 1 })))
  const none = clipKinds([{ name: 'walking_pikes', seconds: 1 }, { name: 'attack_spear', seconds: 1 }])
  console.log(k.move.clip, k.attack.clip, k.hit.clip, k.die.clip, !!none.move.error, !!none.attack.error)")
check "clip kinds: F2b per-weapon clips (walk_pike, attack_sword, die_pike) count as their plain kind; other suffixes do not" "walk_pike attack_sword hit die_pike true true" "$out"
# F2b (cto WC1): fang-soldier's game LOD carries all four weapons: 4,000 tris, the 432,112-byte soldier + 0.5 MB;
# W3 (cto R2/CA): fang-vampire-s3, S1 + wings, 4,400 tris and <= 1.5x S1's 608,832 bytes; fang-vampire (AS5 T3-T5
# clips) the same 1.5x file, GAME's tris; nobody else
out=$(node --input-type=module -e "
  import { check, GAME, GAME_OVER } from '$CHECK'
  const m = (tris, bytes) => ({ tris, bytes, joints: 60, primitives: 1, materials: 1, images: [], required: [], used: [], clips: [] })
  const rules = (r) => r.fails.map((f) => f.rule).filter((x) => x === 'triangles' || x === 'file-size').join('+') || 'ok'
  console.log(Object.keys(GAME_OVER).join(','), GAME_OVER['fang-soldier'].tris, GAME_OVER['fang-soldier'].fileBytes, GAME_OVER['fang-vampire-s3'].tris, GAME_OVER['fang-vampire-s3'].fileBytes, GAME_OVER['fang-vampire'].fileBytes, GAME_OVER['fang-vampire'].tris,
    rules(check(m(3999, 904348), 'game', null, 'fang-soldier')), rules(check(m(4001, 960000), 'game', null, 'fang-soldier')),
    rules(check(m(3999, 904348), 'game', null, 'fang-worker')), GAME.tris)")
check "game caps: only fang-soldier (WC1), fang-vampire-s3 (W3) and fang-vampire (file, AS5) get more; others keep GAME" "fang-soldier,fang-vampire-s3,fang-vampire 4000 956400 4400 913248 913248 undefined ok triangles+file-size triangles+file-size 3500" "$out"
node "$FX" "$T/fx/cl" pass
out=$(node --input-type=module -e "
  import { checkFolder } from '$CHECK'
  const run = (mc) => checkFolder('$T/fx/cl', {}, {}, mc).rows.filter((r) => r.file === 'characters/beast.glb')[0].fails.map((f) => f.rule).join(',') || 'pass'
  const names = checkFolder('$T/fx/cl', {}, {}, {}).rows[0].m.clips.map((c) => c.name)
  console.log(run({}), run({ beast: names }), run({ beast: [...names].reverse() }), run({ beast: names.slice(1) }))")
check "clip-list: the gate reads matchmaker-frontend's menagerieModelClips.json by default" "Idle" "$real_clips"
check "clip-list: unlisted passes, same clips (any order) pass, a different list fails" "pass pass pass clip-list" "$out"
out=$(node "$CHECK" --clip-list "$T/fx/cl" beast)
has "clip-list: --clip-list prints the line to record" '"beast": [' "$out"
node "$CHECK" --clip-list "$T/fx/cl/none" > /dev/null 2>&1; check "clip-list: no folder, usage error" 2 $?

# ---- the shared animation cut-down, scripts/art-anim.mjs: a fixture clip shrinks
out=$(node --input-type=module -e "
  import { cutTrack, keysPerSecond, MAX_FPS, TOLERANCE } from '$DIR/art-anim.mjs'
  const n = 121, times = Float32Array.from({ length: n }, (_, i) => i / 60) // 2 s at 60 keys/s
  const vec = (f) => Float32Array.from({ length: n * 3 }, (_, j) => f(times[Math.floor(j / 3)], j % 3))
  const quat = (f) => Array.from({ length: n }, (_, i) => { const a = f(times[i]) / 2; return [0, Math.sin(a), 0, Math.cos(a)] }).flat()
  const clip = [
    { node: 'mixamorig:Hips', path: 'translation', values: vec((t, c) => (c === 1 ? 1 + 0.05 * Math.sin(3 * t) : 0.1 * c)), rest: [0, 1, 0.2] },
    { node: 'mixamorig:Spine', path: 'translation', values: vec((t, c) => 0.1 * c), rest: [0, 0.1, 0.2] },
    { node: 'mixamorig:Spine', path: 'scale', values: vec(() => 1), rest: [1, 1, 1] },
    { node: 'mixamorig:LeftArm', path: 'rotation', values: Float32Array.from(quat(() => 0.3)), rest: [0, Math.sin(0.15), 0, Math.cos(0.15)] },
    { node: 'mixamorig:Head', path: 'rotation', values: Float32Array.from(quat(() => 0.5)), rest: [0, 0, 0, 1] },
    { node: 'mixamorig:RightArm', path: 'rotation', values: Float32Array.from(quat((t) => 0.8 * Math.sin(2 * t))), rest: [0, 0, 0, 1] },
    { node: 'mixamorig:RightHand', path: 'rotation', values: Float32Array.from(quat((t) => 0.4 * t)), rest: [0, 0, 0, 1] },
  ]
  let before = 0, after = 0, worst = 0
  const res = clip.map((tr) => { before += n * (1 + tr.values.length / n); const o = cutTrack({ ...tr, times }); if (o) after += o.times.length * (1 + o.values.length / o.times.length); return o })
  console.log(res.map((o, i) => clip[i].node.split(':')[1] + '.' + clip[i].path[0] + '=' + (o ? o.times.length : 'x')).join(' '))
  console.log(res.every((o) => !o || keysPerSecond(o.times) <= MAX_FPS), after < before / 2, res[6].times.length < 10, res[5].times.length < 61)
  // the kept keys still give the 30 keys/s curve: check the RightArm at every original key within 1e-3
  const o = res[5]
  for (let i = 0; i < n; i++) { let j = 0; while (j < o.times.length - 2 && o.times[j + 1] <= times[i]) j++
    const u = (times[i] - o.times[j]) / (o.times[j + 1] - o.times[j]), y = o.values[j * 4 + 1] * (1 - u) + o.values[j * 4 + 5] * u
    worst = Math.max(worst, Math.abs(y - clip[5].values[i * 4 + 1])) }
  console.log(worst < 1e-3, TOLERANCE)")
check "cut-down: non-Hips translation, scale and rest-pose constant tracks dropped" "Hips.t" "$(sed -n 1p <<< "$out" | cut -d= -f1)"
has "cut-down: Spine translation, Spine scale, LeftArm (at rest) gone; Head (constant, not rest) keeps 2 keys" "Spine.t=x Spine.s=x LeftArm.r=x Head.r=2" "$(sed -n 1p <<< "$out")"
check "cut-down: <= 30 keys/s, fixture clip less than half, a steady turn under 10 keys, a swing under 61" "true true true true" "$(sed -n 2p <<< "$out")"
check "cut-down: kept keys follow the curve, tolerance 1e-4" "true 0.0001" "$(sed -n 3p <<< "$out")"
out=$(node --input-type=module -e "
  import { cutTrack } from '$DIR/art-anim.mjs'
  const times = Float32Array.from({ length: 61 }, (_, i) => i / 30), s3 = (f) => Float32Array.from({ length: 183 }, (_, j) => f(Math.floor(j / 3)))
  const r = (node, f) => cutTrack({ node, path: 'scale', times, values: s3(f), rest: [1, 1, 1] })
  const arrow = r('prop_arrow', (i) => (i < 40 ? 1 : 0)), hidden = r('prop_axe', () => 0), shown = r('prop_axe', () => 1), spine = r('mixamorig:Spine', (i) => (i < 40 ? 1 : 0))
  console.log(Array.from(arrow.times, (t) => Math.round(t * 30)).join(','), Array.from(arrow.values).filter((_, j) => j % 3 === 0).join(','), hidden.times.length, hidden.values[0], shown.times.length, shown.values[0], spine)")
check "cut-down: a prop bone's show/hide scale keeps its switch (arrow hidden at the loose), hidden props stay hidden, shown ones keep 2 keys" "0,39,40,60 1,1,0,0 2 0 2 1 null" "$out"
out=$(node --input-type=module -e "
  import { cutTrack, isBowPart } from '$DIR/art-anim.mjs'
  const times = Float32Array.from({ length: 31 }, (_, i) => i / 30), v3 = (f) => Float32Array.from({ length: 93 }, (_, j) => f(Math.floor(j / 3), j % 3))
  const t = (node) => cutTrack({ node, path: 'translation', times, values: v3((i, c) => (c === 2 ? i / 30 : 0)), rest: [0, 0, 0] })
  const s = (node) => cutTrack({ node, path: 'scale', times, values: v3((i) => (i < 20 ? 1 : 1e-4)), rest: [1, 1, 1] })
  console.log(!!t('bow_string'), !!t('soldier_rig|bow_arrow'), t('mixamorig:RightHand'), s('bow_arrow').times.length, s('bow_string_x'), ['bow_string', 'bow_arrow', 'prop_bow', 'rainbow_arrow', 'bow_arrows'].map(isBowPart).join(' '))")
check "cut-down: a bow's string and arrow keep their moves (translation) and the arrow its show/hide; other bones lose translation" "true true null 4 null true true false false false" "$out"
out=$(node --input-type=module -e "
  import { cutTrack, propsByCode } from '$DIR/art-anim.mjs'
  const times = Float32Array.from({ length: 31 }, (_, i) => i / 30), v3 = (f) => Float32Array.from({ length: 93 }, (_, j) => f(Math.floor(j / 3), j % 3))
  const s = (node) => cutTrack({ node, path: 'scale', times, values: v3((i) => (i < 20 ? 1 : 1e-4)), rest: [1, 1, 1], byCode: true })
  const t = cutTrack({ node: 'bow_arrow', path: 'translation', times, values: v3((i, c) => (c === 2 ? i / 30 : 0)), rest: [0, 0, 0], byCode: true })
  console.log(s('prop_bow'), s('bow_arrow'), s('bow_string'), !!t, propsByCode(['rig|prop_bow', 'prop_sword', 'mixamorig:prop_axe', 'prop_pike']), propsByCode(['prop_bow', 'prop_quiver', 'prop_spear']))")
check "cut-down: a file whose code shows its props (all four weapon bones) keeps no prop or bow-part scale, the arrow keeps its moves" "null null null true true false" "$out"
out=$(node --input-type=module -e "
  import { cutTrack } from '$DIR/art-anim.mjs'
  const q = [0, 0.3, 0, Math.sqrt(1 - 0.09)], one = cutTrack({ node: 'mixamorig:Head', path: 'rotation', times: [0], values: q, rest: [0, 0, 0, 1] })
  const flat = cutTrack({ node: 'mixamorig:Head', path: 'rotation', times: [0.5, 0.5], values: [...q, ...q], rest: [0, 0, 0, 1] })
  console.log(Array.from(one.times).join(','), Array.from(flat.times).join(','), one.values.length)")
check "cut-down: a constant track with no time span keeps 1 key (times strictly increasing)" "0 0.5 4" "$out"
out=$(node --input-type=module -e "
  import { isHips } from '$DIR/art-anim.mjs'
  console.log(['mixamorig:Hips', 'mixamorig_Hips', 'mixamorigHips', 'mixamorig1Hips', 'Hips', 'Armature|Hips', 'mixamorigLeftHips', 'NotHips'].map(isHips).join(' '))")
check "cut-down: the root is Hips in every Mixamo spelling (mixamorigHips: three.js export), not a bone ending in Hips" "true true true true true true false false" "$out"
has "art-lod.mjs runs the shared cut-down" "cutAnim(doc)" "$(cat "$DIR/art-lod.mjs")"

# ---- plan 18b (docs/tech/gunner.md G1-G5): swappable long guns under characters/guns/ (full) + guns/game/
node "$FX" "$T/fx/gun-pass" gun-pass; out=$(node "$CHECK" "$T/fx/gun-pass"); check "guns: a 1 m rod with grip/support/muzzle/butt passes" 0 $?
has "guns: the full and the game gun are both checked" "characters/guns/game/rod.glb" "$out"
for c in gun-triangles:triangles gun-no-muzzle:gun-anchors gun-skinned:gun-skin gun-game-primitives:primitives gun-long:gun-length; do
  name=${c%%:*} rule=${c#*:}
  node "$FX" "$T/fx/$name" "$name"
  out=$(node "$CHECK" "$T/fx/$name"); code=$?
  check "guns: $name fails" 1 "$code"
  has "guns: $name names the rule ($rule)" "x $rule:" "$out"
done
[[ $(wc -c < "$T/fx/gun-pass/characters/guns/rod.glb") -lt 10240 ]]; check "guns: fixtures stay under 10 KB" 0 $?
rm "$T/fx/gun-pass/characters/guns/game/rod.glb"; out=$(node "$CHECK" "$T/fx/gun-pass")
has "guns: a full gun without its game gun fails" "x gun-game-missing:" "$out"
out=$(node --input-type=module -e "
  import { GUN_FULL, GUN_GAME, GUN_ANCHORS, ALL_CLIPS, configErrors } from '$CHECK'
  console.log(GUN_FULL.tris, GUN_FULL.primitives, GUN_FULL.materials, GUN_FULL.imagePx, GUN_FULL.fileBytes, GUN_GAME.tris, GUN_GAME.primitives, GUN_GAME.materials, GUN_GAME.imagePx, GUN_GAME.fileBytes)
  console.log(GUN_ANCHORS.names.join(','), GUN_ANCHORS.butt.join('-'), GUN_ANCHORS.length.join('-'), GUN_ANCHORS.supportOffAxis)
  console.log('gunner' in ALL_CLIPS, configErrors({}, { gunner: { ...ALL_CLIPS.gunner, drop: ['kneel'] } }).length, configErrors({}, { gunner: { ...ALL_CLIPS.gunner, drop: ['aim'] } }).length)")
check "guns: G1/G2 limits" "3000 2 2 1024 524288 400 1 1 128 65536" "$(sed -n 1p <<< "$out")"
check "guns: G4 anchors, butt 0.30-0.35 m, length 0.6-1.6 m, support within 3 cm" "grip,support,muzzle,butt 0.3-0.35 0.6-1.6 0.03" "$(sed -n 2p <<< "$out")"
check "gunner: in ALL_CLIPS; may drop kneel (then aim) only, never a jump clip" "true 0 1" "$(sed -n 3p <<< "$out")"

# ---- plan feedback-2026-12-11 step 2a (CTO M2/M3, A1): clip pose check, per model (art-check.mjs --clip-pose <id>)
# Not in the default gate: the mummy's old Grasp/Rise fail it until step 2b rebuilds them (run it on the art folder by hand).
node "$FX" "$T/fx/pose-pass" pose-pass; out=$(node "$CHECK" --clip-pose mummy "$T/fx/pose-pass"); code=$?
check "pose: a stiff reach and a heel-pivot rise pass (full and game LOD)" 0 "$code"
has "pose: the game LOD is checked too" "pass     characters/game/mummy.glb" "$out"
for c in pose-floor:pose-floor pose-hands-high:pose-hands-high pose-reach:pose-reach pose-length:pose-length pose-start:pose-start \
         pose-face-down:pose-start pose-end-upright:pose-end-upright pose-foot-slide:pose-foot-slide pose-end-idle:pose-end-idle \
         pose-missing:pose-clip-missing; do
  name=${c%%:*} rule=${c#*:}
  node "$FX" "$T/fx/$name" "$name"
  out=$(node "$CHECK" --clip-pose mummy "$T/fx/$name"); code=$?
  check "pose: $name fails" 1 "$code"
  has "pose: $name names the rule ($rule)" "x $rule:" "$out"
done
has "pose: face down is not face up" "face 180 deg from up" "$(node "$CHECK" --clip-pose mummy "$T/fx/pose-face-down")"
[[ $(node "$CHECK" --clip-pose mummy "$T/fx/pose-end-idle" | grep -c "x ") == 2 ]]; check "pose: one rule fails per broken clip (end-idle: full + game)" 0 $?
[[ $(wc -c < "$T/fx/pose-pass/characters/mummy.glb") -lt 10240 ]]; check "pose: fixtures stay under 10 KB" 0 $?
# CTF live check 112e2600 (89006b01): a strafe's cloak hem trails behind-opposite the move (gunner hemTrails)
node "$FX" "$T/fx/pose-hem-pass" pose-hem-pass gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-hem-pass"); code=$?
check "pose: strafe cloaks trailing the move pass (gunner, full and game LOD)" 0 "$code"
node "$FX" "$T/fx/pose-hem-into" pose-hem-into gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-hem-into"); code=$?
check "pose: a strafe-left cloak leaning into the move fails" 1 "$code"
has "pose: it names the clip and says into the move" "x pose-hem: run_left: hem " "$out"
has "pose: ...leans into the move" "it leans into the move" "$out"
[[ $(grep -c "x pose-hem" <<< "$out") == 2 ]]; check "pose: only run_left fails, in the full model and the game LOD" 0 $?
node "$FX" "$T/fx/pose-hem-no-cloak" pose-hem-no-cloak gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-hem-no-cloak"); code=$?
check "pose: a gunner with no cloak joints fails" 1 "$code"
has "pose: no cloak joints named" "no Cloak1..CloakN joints in the skin" "$out"
# open-work 2026-12-14 step 12: the Gunner's hip strings swing with the fall and lie down at the end of die (stringsHang)
node "$FX" "$T/fx/pose-strings-pass" pose-strings-pass gunner; node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-pass" > /dev/null
check "pose: hip strings that swing and end hanging pass (gunner, full and game LOD)" 0 $?
node "$FX" "$T/fx/pose-strings-still" pose-strings-still gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-still"); code=$?
check "pose: strings still against the hips through die fail" 1 "$code"
has "pose: ...named as still strings" "x pose-strings: die: StringR swings 0 deg" "$out"
node "$FX" "$T/fx/pose-strings-up" pose-strings-up gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-up"); code=$?
check "pose: strings sticking up at the end of die fail" 1 "$code"
has "pose: ...named as sticking up" "sticks up instead of lying down" "$out"
[[ $(grep -c "x pose-strings" <<< "$out") == 2 ]]; check "pose: one string failure per file (full + game LOD)" 0 $?
node "$FX" "$T/fx/pose-strings-none" pose-strings-none gunner; node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-none" > /dev/null
check "pose: a gunner export without string joints is not judged (arcade's older game LOD)" 0 $?
out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-strings-up"); check "pose gate: the art build fails sticking-up strings" 1 $?
# AD FAIL 568998cb: tips must end on the body (not raked out past the hip) and never jut > 35 deg forward of the thigh
node "$FX" "$T/fx/pose-strings-near" pose-strings-near gunner; node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-near" > /dev/null
check "pose: strings ending on the thigh and hanging in walk pass" 0 $?
node "$FX" "$T/fx/pose-strings-far" pose-strings-far gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-far"); code=$?
check "pose: strings raked out past the hip at the end of die fail" 1 "$code"
has "pose: ...named as raked out" "rakes out past the hip" "$out"
node "$FX" "$T/fx/pose-strings-fwd" pose-strings-fwd gunner; out=$(node "$CHECK" --clip-pose gunner "$T/fx/pose-strings-fwd"); code=$?
check "pose: strings jutting forward of the thigh in walk fail" 1 "$code"
has "pose: ...named as bristles" "walk: StringR points 60 deg forward of the thigh" "$out"
# the art build runs the gunner's pose rules (--clip-pose --all) on the files the folder has; a regression blocks it
node "$CHECK" --clip-pose --all "$T/fx/pose-hem-pass" > /dev/null; check "pose gate: the art build passes a trailing hem" 0 $?
out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-hem-into"); check "pose gate: the art build fails a hem into the move" 1 $?
has "pose gate: it names the rule" "x pose-hem: run_left" "$out"
mkdir -p "$T/fx/pose-hem-game/characters/game" && cp "$T/fx/pose-hem-into/characters/game/gunner.glb" "$T/fx/pose-hem-game/characters/game/"
out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-hem-game"); check "pose gate: a game-LOD-only folder (arcade) is checked too" 1 $?
has "pose gate: the missing full model is skipped, not failed" "skip     characters/gunner.glb" "$out"
mkdir -p "$T/fx/pose-none"; node "$CHECK" --clip-pose --all "$T/fx/pose-none" > /dev/null; check "pose gate: a folder with no gated model passes" 0 $?
# owner 2026-12-19, the Vampire's Stand still: "the hands are crossed for some reason" (handsApart, gated)
node "$FX" "$T/fx/pose-apart-pass" pose-apart-pass fang-vampire; node "$CHECK" --clip-pose --all "$T/fx/pose-apart-pass" > /dev/null
check "pose gate: a vampire with its hands apart in idle, walk and run passes" 0 $?
node "$FX" "$T/fx/pose-apart-crossed" pose-apart-crossed fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-apart-crossed"); code=$?
check "pose gate: the art build fails crossed hands in idle" 1 "$code"
has "pose: crossed hands are named, with the frame count" "x pose-hands-apart: idle: the hands cross on " "$out"
[[ $(grep -c "x pose-hands-apart" <<< "$out") == 1 ]]; check "pose: only the full model's idle fails (the game LOD fixture has no idle)" 0 $?
node "$FX" "$T/fx/pose-apart-close" pose-apart-close fang-vampire; out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-apart-close"); code=$?
check "pose: hands too close (not crossed) fail" 1 "$code"
has "pose: ...with the separation in shoulder widths" "x pose-hands-apart: idle: the hands come 0.44 shoulder widths apart" "$out"
node "$FX" "$T/fx/pose-apart-no-arms" pose-apart-no-arms fang-vampire; out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-apart-no-arms"); code=$?
check "pose: no shoulder joints fails" 1 "$code"
has "pose: ...and says why" "no LeftArm/RightArm joints in the skin" "$out"
# AD c88aa0c8 / ccbcea66: get-up's last 1.0 s and lie-down's first 2.0 s are judged; crossing while lying is not
out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-apart-pass"); check "pose: crossing outside the get-up / lie-down windows passes" "clip pose fang-vampire: pass" "$(grep "clip pose" <<< "$out")"
node "$FX" "$T/fx/pose-apart-getup-end" pose-apart-getup-end fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-apart-getup-end"); code=$?
check "pose gate: hands crossing at the end of get-up fail" 1 "$code"
has "pose: ...named on get-up" "x pose-hands-apart: get-up: the hands cross on " "$out"
node "$FX" "$T/fx/pose-apart-liedown-start" pose-apart-liedown-start fang-vampire; out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-apart-liedown-start"); code=$?
check "pose: hands crossed at the start of lie-down fail" 1 "$code"
has "pose: ...named on lie-down" "x pose-hands-apart: lie-down: the hands cross on " "$out"
node "$FX" "$T/fx/pose-apart-liedown-crouch" pose-apart-liedown-crouch fang-vampire; out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-apart-liedown-crouch"); code=$?
check "pose: hands clasped through the lie-down crouch (1.3-1.7 s) fail" 1 "$code"
has "pose: ...named on lie-down" "x pose-hands-apart: lie-down: the hands cross on " "$out"
# owner 2026-12-19, the claw rake: "does weird things with his head and feet" (headSteady, feetFixed, gated)
# feedback 2026-12-19 step 5 (brief 12.2): open claw (handOpen), seamless held loops (loopSeam), no foot slide at DRAG_SPEED (footSlide)
node "$FX" "$T/fx/pose-rake-open" pose-rake-open fang-vampire; out=$(node "$CHECK" --clip-pose fang-vampire "$T/fx/pose-rake-open"); code=$?
check "pose gate: an open claw rake, seamless loops and a drag matched to DRAG_SPEED pass" 0 "$code"
node "$FX" "$T/fx/pose-rake-fist" pose-rake-fist fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-rake-fist"); code=$?
check "pose gate: a rake with a closed fist fails" 1 "$code"
has "pose: ...named with the finger and angle" "x pose-hand-open: attack: Right Index joint 1 bends 80 deg" "$out"
node "$FX" "$T/fx/pose-loop-seam" pose-loop-seam fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-loop-seam"); code=$?
check "pose gate: a feed loop that ends 10 deg off its start fails" 1 "$code"
has "pose: ...named with the joint" "x pose-loop-seam: feed: last frame 10.0 deg off the first at Head" "$out"
node "$FX" "$T/fx/pose-loop-dup" pose-loop-dup fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-loop-dup"); code=$?
check "pose gate: a drag loop with a duplicated first frame fails" 1 "$code"
has "pose: ...as a stall at the join" "x pose-loop-seam: hide-drag: the loop stalls at the join: LeftFoot moves" "$out"
node "$FX" "$T/fx/pose-loop-slide" pose-loop-slide fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-loop-slide"); code=$?
check "pose gate: a drag stride slower than DRAG_SPEED fails" 1 "$code"
has "pose: ...with the slide and the speed it read" "x pose-foot-slide: hide-drag: left foot slides 20.00 cm while planted at 1 m/s" "$out"
node "$FX" "$T/fx/pose-rake-head" pose-rake-head fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-rake-head"); code=$?
check "pose gate: a rake whose head whips 40 deg fails" 1 "$code"
has "pose: ...named with the angle" "x pose-head-steady: attack: the head turns 39 deg off its start aim" "$out"
node "$FX" "$T/fx/pose-rake-feet" pose-rake-feet fang-vampire; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-rake-feet"); code=$?
check "pose gate: a rake that hops a foot 20 cm fails" 1 "$code"
has "pose: ...named with the distance" "x pose-feet-fixed: attack: left foot moves 0.22 m from where it stands" "$out"
# owner 2026-12-19 + AD aa02d8b6, the soldier's pike thrust: the head's travel, height and timing (propTravel, gated).
# The stick fixtures have no hands or mesh, so the F10 rules fail them by name; these checks read the propTravel lines.
node "$FX" "$T/fx/pose-pike-pass" pose-pike-pass fang-soldier; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-pike-pass")
check "pose: a pike drawn 1.1 m back and driven to 2.93 m at 0.43 s has no travel failure" "0" "$(grep -c 'pose-prop-travel' <<< "$out")"
has "pose: a rig with no hand knuckles fails G1 by name" "x pose-pike-grip: attack_pike: no Right hand knuckle joints" "$out"
has "pose: a rig with no skinned mesh fails G5 by name" "x pose-shoulder: walk: no skinned mesh to measure" "$out"
has "pose: a soldier with no pike swing fails" "x pose-clip-missing: attack_pike_swing: no attack_pike_swing clip" "$out"
node "$FX" "$T/fx/pose-pike-short" pose-pike-short fang-soldier; out=$(node "$CHECK" --clip-pose --all "$T/fx/pose-pike-short"); code=$?
check "pose gate: a pike nudged forward fails" 1 "$code"
has "pose: ...named with the travel (F10: ~1 m from the hip, not the overhand 1.5)" "x pose-prop-travel: attack_pike: the head travels 0.79 m (rearmost t 0.17 s, foremost t 0.43 s), want >= 0.9" "$out"
node "$FX" "$T/fx/pose-pike-high" pose-pike-high fang-soldier; out=$(node "$CHECK" --clip-pose fang-soldier "$T/fx/pose-pike-high"); code=$?
check "pose: a pike head above the shoulder fails" 1 "$code"
has "pose: ...named with the height" "x pose-prop-travel: attack_pike: the head rises to 1.60 m" "$out"
node "$FX" "$T/fx/pose-pike-late" pose-pike-late fang-soldier; out=$(node "$CHECK" --clip-pose fang-soldier "$T/fx/pose-pike-late"); code=$?
check "pose: a late pike contact fails" 1 "$code"
has "pose: ...named with the time" "x pose-prop-travel: attack_pike: contact at t 0.80 s, want 0.38-0.48 s" "$out"
# F10 (owner 2026-12-19: overhand pike, no swing, the axe shoulder "flattens into basically nothing"): the real soldier
# files, kept outside git (Mixamo-derived). v40 is today's faulty file, the fail fixture for each gate; v41 the fix.
F10="${ART_F10_DIR:-$HOME/nexin-art-work/fang/soldier/F10}"
if [[ -f "$F10/v40/characters/fang-soldier.glb" && -f "$F10/v41/characters/fang-soldier.glb" ]]; then
  out=$(node "$CHECK" --clip-pose fang-soldier "$F10/v40"); code=$?
  check "F10 v40: today's soldier fails the gate" 1 "$code"
  has "F10 G1 v40: overhand palm fails" "x pose-pike-grip: attack_pike: Right palm faces sideways" "$out"
  has "F10 G1 v40: the shaft above the shoulder fails" "x pose-pike-grip: idle_pike: the shaft rises to" "$out"
  has "F10 G2/G10 v40: the thrust path fails" "x pose-thrust-path: attack_pike:" "$out"
  has "F10 G4 v40: the shaft through the body fails" "x pose-shaft-clear: attack_pike:" "$out"
  has "F10 G5 v40: the axe chop's flattened shoulder fails" "x pose-shoulder: attack_axe: Right upper arm ring at 0.17 of its length keeps 71%" "$out"
  has "F10 G5 v40: the axe chop's upper arm twist fails" "x pose-shoulder: attack_axe: Right upper arm twists" "$out"
  has "F10 G3 v40: no pike swing" "x pose-clip-missing: attack_pike_swing" "$out"
  out=$(node "$CHECK" --clip-pose fang-soldier "$F10/v41"); code=$?
  check "F10 v41: the fixed soldier passes every gate (full + game)" 0 "$code"
else echo "skip F10 real-file checks (no $F10/v40 + v41)"; fi
node "$CHECK" --clip-pose --all "$T/fx/pose-pass" > /dev/null; check "pose gate: the mummy is not gated (by-hand check)" 0 $?
# owner 2026-12-19 "the shoulder still collapses": the soldier's skinned shoulders keep their shape in every clip
out=$(node "$DIR/tests/test_art_shoulders.mjs"); code=$?
check "shoulders gate: a folded shoulder fails, a raised arm with the clavicle passes" 0 "$code"
has "pose gate: art-image.sh runs it" 'art-check.mjs" --clip-pose --all' "$(cat "$DIR/art-image.sh")"
node "$CHECK" --clip-pose nobody "$T/fx/pose-pass" > /dev/null; check "pose: a model with no rules is a usage error" 2 $?
node "$CHECK" --clip-pose mummy "$T/fx/missing" > /dev/null 2>&1; check "pose: no folder, usage error" 2 $?
out=$(node "$CHECK" "$T/fx/pose-reach"); check "pose: the default gate does not run the pose check (a pose failure passes the gate)" 0 $?
[[ "$out" != *"x pose-"* ]]; check "pose: no pose rule in the default gate output" 0 $?
out=$(node --input-type=module -e "
  import { POSE, MIN_FRAMES, frameTimes, sampleChannel } from '$DIR/art-pose.mjs'
  const m = POSE.mummy.clips
  console.log(MIN_FRAMES, frameTimes(0.2).length, frameTimes(2).length, POSE.mummy.floor, m.attack.seconds.join('-'), m.rise.seconds.join('-'), m.attack.reach, m.rise.start.hipsY, m.rise.start.fromHorizontalDeg, m.rise.endUprightDeg, m.attack.feetPlanted, m.rise.endLikeIdle.hips, m.rise.endLikeIdle.spineDeg)
  const q = Math.SQRT1_2, s = (i) => sampleChannel({ times: Float64Array.from([0, 1]), values: Float64Array.from([0, 0, 0, 1, q, 0, 0, q]), k: 4, interp: i, quat: true }, 0.5).map((x) => x.toFixed(4)).join(',')
  const c = sampleChannel({ times: Float64Array.from([0, 1]), values: Float64Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 0, 0, 0]), k: 3, interp: 'CUBICSPLINE', quat: false }, 0.5)
  console.log(s('LINEAR'), s('STEP'), c.join(','))")
check "pose: M2/M3/A1 limits, >= 12 frames (30/s when longer)" "12 12 61 -0.02 1-2.2 2-4.5 0.35 0.35 25 10 0.05 0.05 10" "$(sed -n 1p <<< "$out")"
check "pose: slerp halfway, step, cubic spline" "0.3827,0.0000,0.0000,0.9239 0.0000,0.0000,0.0000,1.0000 1,1,1" "$(sed -n 2p <<< "$out")"

# ---- plan feedback-2026-12-11 "Werewolf redo" step 2 (CTO W1-W5): generic motion checks, art-pose.mjs --motion <id>
# One pass and one fail fixture per check; the walk is a real in-place IK cycle carried at its ground speed.
POSE="$DIR/art-pose.mjs"
motion() { node "$POSE" --motion werewolf "$T/mo/$1/art" --sources "$T/mo/$1/sources" --record "$T/mo/$1/art-sources.json"; }
for c in motion-pass motion-sign; do
  node "$FX" "$T/mo/$c" "$c"; out=$(motion "$c"); code=$?
  check "motion: $c passes (full and game LOD)" 0 "$code"
  has "motion: $c checks the game LOD" "pass     characters/game/werewolf.glb" "$out"
done
node "$FX" "$T/mo/motion-release" motion-release; out=$(motion motion-release); code=$?
check "motion: a bow arrow back in the quiver in one frame at the loose (a 60 cm jump) is not a flip" 0 "$code"
node "$FX" "$T/mo/motion-arrow-flip" motion-arrow-flip; out=$(motion motion-arrow-flip)
has "motion: a bow arrow that turns 120 deg in a frame without leaving still flips" "x motion-flip: hit: bow_arrow turns 120 deg" "$out"
node "$FX" "$T/mo/motion-wing" motion-wing; out=$(motion motion-wing); code=$?
check "motion: a static code-animated wing joint below the floor is not a sink (vampireWings.ts poses it)" 0 "$code"
has "motion: the in-place walk is carried at its ground speed" "carried 0.80 m/s" "$(motion motion-pass)"
has "motion: per-clip numbers for the reviews (W10)" "walk 1.00s: slide 0.000 m, flip 11 deg, bend 0/67 deg (hyper/flex)" "$(motion motion-pass)"
# rule:only = no other rule may fire for this fixture
for c in motion-slide:motion-slide:only motion-flip:motion-flip: motion-bend:motion-bend:only motion-jitter:motion-jitter:only \
         motion-sink:motion-sink:only motion-float:motion-float:only motion-loop:motion-loop:only motion-hip-lift:motion-hip-lift:only \
         motion-no-record:motion-source:only motion-joints:motion-joints:only motion-units:motion-units:only; do
  IFS=: read -r name rule only <<< "$c"
  node "$FX" "$T/mo/$name" "$name"
  out=$(motion "$name"); code=$?
  check "motion: $name fails" 1 "$code"
  has "motion: $name names the rule ($rule)" "x $rule:" "$out"
  [[ -z "$only" ]] || check "motion: $name fails only $rule" 0 "$(grep '    x ' <<< "$out" | grep -vc "x $rule:")"
done
out=$(motion motion-flip); has "motion: a flip names joint, frames and angle" "x motion-flip: hit: Spine turns 120 deg between t 0.28 and 0.32 s, want <= 60" "$out"
out=$(motion motion-slide); has "motion: a slide names toe, contact and drift" "LeftToeBase slides 0.080 m while planted (t 0.00-0.60 s), want <= 0.05" "$out"
out=$(motion motion-bend); has "motion: a hyperextended knee" "LeftLeg bends the wrong way by 20 deg (t 0.00 s), want <= 10" "$out"
out=$(motion motion-jitter); has "motion: jitter by acceleration" "Spine angular acceleration 24 deg per frame pair" "$out"
has "motion: jitter by reversals" "Spine reverses 7 times within 0.3 s" "$out"
out=$(motion motion-sink); has "motion: sink" "x motion-sink: die: LeftToeBase at Y -0.030 m" "$out"
out=$(motion motion-float); has "motion: float while planted" "lowest joint LeftToeBase at Y 0.060 m while a foot is planted" "$out"
out=$(motion motion-loop); has "motion: loop pop (W2)" "x motion-loop: idle: Spine is 30 deg apart between the last frame and frame 0, want <= 10" "$out"
out=$(motion motion-hip-lift); has "motion: hip lift vs the source clip (W3)" "x motion-hip-lift: die: Hips Y 0.050 m off source werewolf-src.glb \"Source die\" x 1" "$out"
# a build that slowed a clip (TEMPO) records rate: built time t reads the source at start + t x rate, wrapped for loops
check "motion: source time follows start, rate and loop" "0.5 0.95 0.445 0.25" "$(cd "$(dirname "$POSE")" && node --input-type=module -e 'import { sourceTime } from "./art-motion.mjs"; const a = sourceTime({ start: 0.5 }, 1), b = sourceTime({ start: 0.5, rate: 0.9 }, 1), c = sourceTime({ start: 0.5, rate: 0.9, loop: true }, 1), d = sourceTime({ rate: 0.5 }, 1); console.log([a(0), b(0.5), c(1.05), d(0.5)].map((x) => +x.toFixed(4)).join(" "))')"
check "motion: source time holds and reverses" "0.3 0.3 3.4 1" "$(cd "$(dirname "$POSE")" && node --input-type=module -e 'import { sourceTime } from "./art-motion.mjs"; const h = sourceTime({ hold: 0.3 }, 5), r = sourceTime({ start: 1, reverse: 2.4, rate: 1.2 }, 5); console.log([h(0), h(4), r(0), r(2)].map((x) => +x.toFixed(4)).join(" "))')"
check "motion: layer and chained clips have no hips source" "upper chain" "$(cd "$(dirname "$POSE")" && node --input-type=module -e 'import { sourceLookup } from "./art-motion.mjs"; const f = sourceLookup("v", { v: { burn: { layer: "upper", file: "x.glb" }, feed: { chain: "a + b", file: "x.glb" } } }, "/nonexistent"); console.log(f({ name: "burn" }).layer, f({ name: "feed" }).layer)')"
check "motion: a recorded lift moves the source hips track" "-0.277 0" "$(cd "$(dirname "$POSE")" && node --input-type=module -e 'import { hipsLift } from "./art-motion.mjs"; console.log(hipsLift({ lift: -0.277 }), hipsLift({}))')"
out=$(motion motion-no-record); has "motion: a missing source record fails (W3)" "x motion-source: hit: no source recorded for werewolf hit" "$out"
out=$(motion motion-joints); has "motion: missing Mixamo bones are named (W4)" "no LeftForeArm joint in the skin" "$out"
out=$(node "$POSE" --motion werewolf "$T/mo/motion-pass/art" --sources "$T/mo/nowhere" --record "$T/mo/motion-pass/art-sources.json")
has "motion: a missing source file fails, never skips" "x motion-source: walk: source file werewolf-src.glb not found" "$out"
node "$POSE" --motion werewolf "$T/mo/missing" > /dev/null 2>&1; check "motion: no folder, usage error" 2 $?
mkdir -p "$T/mo/pv/art/preview/game"; cp "$T/mo/motion-pass/art/characters/werewolf.glb" "$T/mo/pv/art/preview/"; cp "$T/mo/motion-pass/art/characters/game/werewolf.glb" "$T/mo/pv/art/preview/game/"
out=$(node "$POSE" --motion werewolf "$T/mo/pv/art" --sources "$T/mo/motion-pass/sources" --record "$T/mo/motion-pass/art-sources.json"); code=$?
check "motion: preview files (W8) are checked when characters/ has none" 0 "$code"
has "motion: preview game LOD checked" "pass     characters/game/werewolf.glb" "$(motion motion-pass)"
has "motion: preview path reported" "pass     preview/game/werewolf.glb" "$out"
s0=$(date +%s); for i in 1 2 3; do motion motion-pass > /dev/null; done; s1=$(date +%s)
[[ $((s1 - s0)) -le 15 ]]; check "motion: a full model, all clips, full + LOD within 5 s (x3)" 0 $?
out=$(node --input-type=module -e "
  import { MOTION, LOOPS, REQUIRED } from '$DIR/art-motion.mjs'
  import { PLANT_HEIGHT } from '$POSE'
  const m = MOTION
  console.log(PLANT_HEIGHT, m.plantSpeed, m.slide, m.flipDeg, m.hyperDeg, m.flexDeg, m.accDeg, m.reversalDeg, m.reversalWindow, m.reversals, m.sink, m.float, m.seamDeg, m.seamHips, m.hipsTrack)
  console.log(LOOPS.join(','), REQUIRED.length)
  import('$DIR/art-motion.mjs').then(({ qangle }) => console.log(qangle([0, 0, 0, 1], [0, 0, 0, -1]).toFixed(3), qangle([0, 0, 0, 1], [Math.SQRT1_2, 0, 0, Math.SQRT1_2]).toFixed(1)))")
check "motion: W1/W2/W3 limits" "0.03 0.25 0.05 60 10 160 20 3 0.3 2 -0.02 0.05 10 0.03 0.01" "$(sed -n 1p <<< "$out")"
check "motion: seams on idle/walk/run; 15 Mixamo bones required" "idle,walk,run 15" "$(sed -n 2p <<< "$out")"
check "motion: |dot| angle: q and -q are no turn, 90 deg is 90" "0.000 90.0" "$(sed -n 3p <<< "$out")"
out=$(node --input-type=module -e "
  import { gaitDir, gaitSpeed } from '$DIR/art-motion.mjs'
  const t = Array.from({ length: 10 }, (_, i) => i / 30), foot = t.map((x) => [0.3 - 3 * x, 0, 0.05])
  console.log(JSON.stringify([gaitDir('run'), gaitDir('run_back'), gaitDir('walk_left'), gaitDir('run_right'), gaitDir('idle')]), gaitSpeed([foot], t, 0.03, gaitDir('run_left')).toFixed(2))")
check "motion: directional gaits carried in their own direction (Gunner AD5)" "[[0,0,1],[0,0,-1],[1,0,0],[-1,0,0],null] 3.00" "$out"
out=$(node --input-type=module -e "
  import { turningTimes, densest } from '$DIR/art-motion.mjs'
  const t = Array.from({ length: 31 }, (_, i) => i / 30)
  console.log(turningTimes(t.map((x) => 10 * Math.sin(2 * Math.PI * x)), t, 3).map((x) => x.toFixed(2)).join(' '), turningTimes(t.map((x, i) => (i % 2 ? 1 : -1)), t, 3).length)
  console.log(densest([0, 0.1, 0.2, 0.25, 0.9], 0.3).n, densest([0, 0.5, 1], 0.3).n)")
check "motion: turning points with 3 deg hysteresis (a 1 Hz swing turns twice, 2 deg noise never)" "0.23 0.73 0" "$(sed -n 1p <<< "$out")"
check "motion: most turning points in any 0.3 s window" "4 1" "$(sed -n 2p <<< "$out")"
[[ "$(node "$CHECK" --clip-pose mummy "$T/fx/pose-pass")" != *"motion-"* ]]; check "motion: the mummy's clip pose check is unchanged (no motion rules)" 0 $?
python3 -c "import json,sys; d=json.load(open('$DIR/../matchmaker-frontend/art-sources.json')); sys.exit(0 if '_about' in d else 1)"; check "motion: art-sources.json is in git, valid JSON, with its format note (W3)" 0 $?

# ---- frame strips, scripts/art-frames.mjs (W6/W7): frame-time math, layout, never into the shipped art folder
FR="$DIR/art-frames.mjs"
out=$(node --input-type=module -e "
  import { stripTimes, stripLayout, insideDir, frameUrl, stripFile, LOOPS, MIN_FRAMES } from '$FR'
  const f = (a) => a.map((x) => +x.toFixed(4)).join(',')
  console.log(f(stripTimes(2, 'die')), '|', f(stripTimes(1, 'walk')), '|', stripTimes(1, 'attack', 3).length, stripTimes(1.5, 'rise', 12).length, stripTimes(3, 'rise', 12)[11])
  console.log(JSON.stringify(stripLayout(8)), JSON.stringify(stripLayout(12)), JSON.stringify(stripLayout(24)), LOOPS.join(','), MIN_FRAMES)
  console.log(insideDir('/a/art/strips', '/a/art'), insideDir('/a/art', '/a/art'), insideDir('/a/strips/x', '/a/art'), insideDir('/a/artwork', '/a/art'))
  console.log(frameUrl('http://localhost:4173/', 'were wolf'), frameUrl('https://x', 'werewolf', 'low'), stripFile('/o', 'werewolf', 'die'), stripFile('/o', 'werewolf', 'die', 'low'))")
check "frames: one-shots include the last frame, loops stop one step short, never fewer than 8" "0,0.2857,0.5714,0.8571,1.1429,1.4286,1.7143,2 | 0,0.125,0.25,0.375,0.5,0.625,0.75,0.875 | 8 12 3" "$(sed -n 1p <<< "$out")"
check "frames: two rows, 256 px cells, never wider than 2048" '{"cell":256,"width":2048,"height":512} {"cell":170,"width":2040,"height":340} {"cell":85,"width":2040,"height":170} idle,walk,run,fly 8' "$(sed -n 2p <<< "$out")"
check "frames: inside-folder test" "true true false false" "$(sed -n 3p <<< "$out")"
check "frames: URL and strip file names" "http://localhost:4173/menagerie?pick=were%20wolf&frames=1 https://x/menagerie?pick=werewolf&frames=1&detail=low /o/werewolf/die-strip.png /o/werewolf/die-low-strip.png" "$(sed -n 4p <<< "$out")"
mkdir -p "$T/artw"; out=$(node "$FR" werewolf --art "$T/artw" --out "$T/artw/strips" 2>&1); code=$?
check "frames: refuses to write into the art folder (W7), before starting Chrome" 2 "$code"
has "frames: says why" "refusing to write strips into the art folder" "$out"
has "frames: headless Chrome is always muted" "'--mute-audio'" "$(cat "$FR")"
has "frames: seeks by clip time through the hook, never by wall clock" "window.__menagerieFrames.show(" "$(cat "$FR")"

# ---- art-image.sh runs the gate first: a failure stops it before hashing/building and leaves art.lock alone
R="$T/repo"; mkdir -p "$R/scripts" "$R/svc" "$R/matchmaker-frontend/src/pages" "$T/bin"
cp "$DIR/art-image.sh" "$DIR/art-check.mjs" "$DIR/art-anim.mjs" "$DIR/art-pose.mjs" "$DIR/art-pose-grip.mjs" "$DIR/art-skin.mjs" "$DIR/art-budget.mjs" "$DIR/art-prop.mjs" "$R/scripts/"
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
PATH="$T/bin:$PATH" DRY_RUN=1 "$R/scripts/art-image.sh" svc "$T/fx/game-joints-renamed" > /dev/null 2>&1
check "art-image: renamed game LOD joint (M8) fails the gate" 1 $?
check "art-image: renamed game LOD joint, art.lock unchanged" "$before" "$(shasum "$R/svc/art.lock")"
out=$(PATH="$T/bin:$PATH" DRY_RUN=1 "$R/scripts/art-image.sh" svc "$T/fx/pass" 2>/dev/null)
has "art-image DRY_RUN: passing gate prints the lock listing" "characters/game/beast.glb" "$out"
# W7: frame strips never ship: art-image.sh refuses a folder holding any *strip*.png (the build context is the folder)
mkdir -p "$T/fx/pass/review" && echo png > "$T/fx/pass/review/walk-strip.png"
out=$(PATH="$T/bin:$PATH" DRY_RUN=1 "$R/scripts/art-image.sh" svc "$T/fx/pass" 2>"$T/err"); code=$?
check "art-image: a folder with frame strips is refused (W7)" 1 "$code"
has "art-image: names the strip" "review/walk-strip.png" "$(cat "$T/err")"
check "art-image: strips refused, art.lock unchanged" "$before" "$(shasum "$R/svc/art.lock")"
rm -r "$T/fx/pass/review"

# ---- pinned art never expires (2026-12-11: the keep-20 rule expired TD's pinned image and broke its build)
POL="$DIR/../infra/ecr/art-lifecycle-policy.json"
out=$(python3 - "$POL" <<'PY'
import json, sys
r = sorted(json.load(open(sys.argv[1]))["rules"], key=lambda x: x["rulePriority"])
first = r[0]["selection"]
print(first["tagStatus"], first["tagPatternList"], first["countType"], first["countNumber"] >= 100000)
# every rule that can expire a pin-* image comes after the pin rule (ECR: a higher-priority match shields an image)
print(all(x["rulePriority"] > r[0]["rulePriority"] for x in r[1:]), len(r))
PY
)
check "policy: rule 1 keeps every pin-* image (count never reached)" "tagged ['pin-*'] imageCountMoreThan True" "$(sed -n 1p <<< "$out")"
check "policy: the expiry rule ranks below the pin rule" "True 2" "$(sed -n 2p <<< "$out")"
# only the latest stays (owner 2026-12-11): every unpinned image (tagged or not) expires 1-3 days after its push
out=$(python3 - "$POL" <<'PY2'
import json, sys
r = sorted(json.load(open(sys.argv[1]))["rules"], key=lambda x: x["rulePriority"])[1]["selection"]
print(r["tagStatus"], r["countType"], r["countUnit"], 1 <= r["countNumber"] <= 3)
PY2
)
check "policy: unpinned images expire 1-3 days after push" "any sinceImagePushed days True" "$out"
# ECR rejects a rule description over 255 characters (2026-12-11: the apply failed on 301)
check "policy: every description fits ECR's 255 limit" "True" "$(python3 -c 'import json,sys; print(all(len(r["description"]) <= 255 for r in json.load(open(sys.argv[1]))["rules"]))' "$POL")"
has "policy: the art repo uses the art policy, not the shared one" 'ecr/art-lifecycle-policy.json' "$(cat "$DIR/../infra/terraform/proxy/ecr-art.tf")"
check "policy: pin prefix in art-image.sh matches the policy" "pin-" "$PIN"
has "art-image: pins the image before writing art.lock" 'pin_digest "$svc" "$digest" "$tag" > /dev/null ||' "$(cat "$DIR/art-image.sh")"
# every committed art.lock pins a digest, and its image carries the pin tag (lock_digest = what --pin-locks checks)
for lock in "$DIR"/../*/art.lock; do
  d=$(lock_digest "$lock"); [[ "$d" =~ ^sha256:[0-9a-f]{64}$ ]]; check "lock: $(basename "$(dirname "$lock")")/art.lock pins a digest" 0 $?
done
lock_digest "$T/nolock" > /dev/null; check "lock: no file, no digest" 1 $?
printf '# c\nREF:tag\n' > "$T/badlock"; lock_digest "$T/badlock" > /dev/null; check "lock: a tag reference (not a digest) is refused" 1 $?

# pin_digest / pin_locks against a fake ECR (the ecr function): images = digest -> tags
D1=sha256:$(printf '1%.0s' {1..64}) D2=sha256:$(printf '2%.0s' {1..64}) D3=sha256:$(printf '3%.0s' {1..64})
ecr() {
  echo "$*" >> "$T/ecr.log"
  local d; d=$(sed -n 's/.*imageDigest=\(sha256:[0-9a-f]*\).*/\1/p' <<< "$*")
  case "$1" in
    describe-images) case "$d" in "$D1") [[ "$*" != *--query* ]] || echo "svc-aaaaaaaaaaaa" ;; "$D2") [[ "$*" != *--query* ]] || printf 'pin-svc-b\tsvc-b\n' ;; *) return 254 ;; esac ;;
    batch-get-image) printf '["application/vnd.oci.image.index.v1+json", "{\\n  \\"schemaVersion\\": 2\\n}\\n"]\n' ;;
    put-image) cp "$(sed -n 's#.*file://\([^ ]*\).*#\1#p' <<< "$*")" "$T/put-manifest" ;;
  esac
}
: > "$T/ecr.log"
check "pin: an unpinned image gets pin-<its service tag>" "pin-svc-aaaaaaaaaaaa" "$(pin_digest svc "$D1")"
has "pin: put-image keeps the digest" "put-image --image-tag pin-svc-aaaaaaaaaaaa --image-digest $D1" "$(cat "$T/ecr.log")"
has "pin: with the source media type" "--image-manifest-media-type application/vnd.oci.image.index.v1+json" "$(cat "$T/ecr.log")"
check "pin: the manifest bytes are passed exactly (trailing newline kept)" "$(printf '{\n  "schemaVersion": 2\n}\nX')" "$(cat "$T/put-manifest"; echo X)"
: > "$T/ecr.log"
check "pin: an image already pinned is left alone" "pin-svc-b" "$(pin_digest svc "$D2")"
[[ "$(cat "$T/ecr.log")" != *put-image* ]]; check "pin: no put-image when pinned" 0 $?
check "pin: a given tag wins (art-image.sh passes the new image's tag)" "pin-svc-new" "$(pin_digest svc "$D1" svc-new)"
R2="$T/locks"; mkdir -p "$R2/a" "$R2/b" "$R2/c" "$R2/d"
printf '# x\nREF@%s\n' "$D1" > "$R2/a/art.lock"; printf '# x\nREF@%s\n' "$D2" > "$R2/b/art.lock"
printf '# x\nREF@%s\n' "$D3" > "$R2/c/art.lock"; printf '# x\nREF:latest\n' > "$R2/d/art.lock"
out=$(ROOT=$R2 pin_locks); code=$?
check "pin-locks: a missing or bad lock fails" 1 "$code"
has "pin-locks: pins the unpinned" "ok      a $D1 pin-a-" "$out"
has "pin-locks: keeps the pinned" "ok      b $D2 pin-svc-b" "$out"
has "pin-locks: names the missing digest" "MISSING c $D3" "$out"
has "pin-locks: names a lock without a digest" "BAD     d" "$out"
rm "$R2/c/art.lock" "$R2/d/art.lock"; ROOT=$R2 pin_locks > /dev/null; check "pin-locks: all present, exit 0" 0 $?

# the pin moves (owner 2026-12-11: "we should only keep the latest"): fake ECR with images E1..E4 of svc
E1=sha256:$(printf 'a%.0s' {1..64}) E2=sha256:$(printf 'b%.0s' {1..64}) E3=sha256:$(printf 'c%.0s' {1..64}) E4=sha256:$(printf 'd%.0s' {1..64})
ecr() {
  echo "$*" >> "$T/ecr.log"
  case "$1" in
    describe-images) printf '%s\t%s\n' \
      "$E1" "svc-111111111111,pin-svc-111111111111" "$E2" "pin-svc-222222222222,svc-222222222222" \
      "$E3" "svc-333333333333" "$E4" "pin-svc-444444444444" "$D1" "pin-svcx-555555555555,svcx-555555555555" ;;
  esac
}
: > "$T/ecr.log"
out=$(unpin_others svc "$E3" "$E2")
check "pin moves: the older pin is removed, main's lock pin kept" "pin-svc-111111111111" "$out"
has "pin moves: by deleting only the tag" "batch-delete-image --image-ids imageTag=pin-svc-111111111111" "$(cat "$T/ecr.log")"
[[ "$(cat "$T/ecr.log")" != *pin-svc-222222222222* ]]; check "pin moves: origin/main's lock digest keeps its pin" 0 $?
[[ "$(cat "$T/ecr.log")" != *pin-svc-444444444444* ]]; check "pin moves: an image whose only tag is the pin is not deleted" 0 $?
[[ "$(cat "$T/ecr.log")" != *pin-svcx-* ]]; check "pin moves: another service's pin (shared prefix) is untouched" 0 $?
: > "$T/ecr.log"; out=$(unpin_others svc "$E3")
check "pin moves: no main lock, every older pin goes" "pin-svc-111111111111 pin-svc-222222222222" "$(echo $out)"
has "art-image: moves the pin after pinning, before writing art.lock" 'unpin_others "$svc" "$digest" "$(main_digest "$svc")"' "$(sed -n '/^main()/,/^}/p' "$DIR/art-image.sh")"
has "pin-locks: moves the pin too" 'unpin_others "$svc" "$digest"' "$(sed -n '/^pin_locks()/,/^}/p' "$DIR/art-image.sh")"
# main_digest reads origin/main's art.lock (a repo with one commit, origin/main = that commit)
G="$T/git"; mkdir -p "$G/svc" && git -C "$G" init -q && printf '# x\nREF@%s\n' "$E2" > "$G/svc/art.lock" &&
  git -C "$G" add . && git -C "$G" -c user.email=t@t -c user.name=t commit -qm x && git -C "$G" update-ref refs/remotes/origin/main HEAD
check "main lock: origin/main's digest" "$E2" "$(ROOT=$G main_digest svc)"
check "main lock: none for a service without one" "" "$(ROOT=$G main_digest other)"

# 2026-12-17: a source file with mode 0700 shipped as -rwx------ root and nginx answered 403 for all private art
mkdir -p "$T/perm/src/sub" && echo a > "$T/perm/src/sub/m.glb" && chmod 0700 "$T/perm/src/sub/m.glb" "$T/perm/src/sub"
art_context "$T/perm/src" "$T/perm/ctx"; check "context: builds" 0 $?
check "context: a 0700 file becomes 0644" 644 "$(stat -f %Lp "$T/perm/ctx/art/sub/m.glb" 2>/dev/null || stat -c %a "$T/perm/ctx/art/sub/m.glb")"
check "context: a 0700 dir becomes 0755" 755 "$(stat -f %Lp "$T/perm/ctx/art/sub" 2>/dev/null || stat -c %a "$T/perm/ctx/art/sub")"
check "context: the source is left as it was" 700 "$(stat -f %Lp "$T/perm/src/sub/m.glb" 2>/dev/null || stat -c %a "$T/perm/src/sub/m.glb")"
mkdir -p "$T/nochmod" && printf '#!/bin/sh\nexit 0\n' > "$T/nochmod/chmod" && command chmod +x "$T/nochmod/chmod"
# a chmod that changes nothing: the build must fail, not ship unreadable files
out=$(PATH="$T/nochmod:$PATH" art_context "$T/perm/src" "$T/perm/ctx2" 2>&1); check "context: still unreadable -> fails" 1 $?
has "context: names the unreadable file" "sub/m.glb" "$out"
chmod -R u+rwx "$T/perm"
has "art-image: main builds the context with art_context" 'art_context "$src" "$ctx"' "$(sed -n '/^main()/,/^}/p' "$DIR/art-image.sh")"

[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }

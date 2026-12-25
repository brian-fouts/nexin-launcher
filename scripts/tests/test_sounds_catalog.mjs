#!/usr/bin/env node
// The launcher's sound catalogue (matchmaker-frontend/src/pages/sounds.json, the /sounds page, docs/matchmaker-spec.md
// §16 step 3, docs/tech/sounds-page.md C1-C4, S6) must match the sound files the games ship. Each frontend's Docker
// build and vitest see only their own folder, so this host-side check ties them together. Node only: no Docker, no
// network, no npm packages, no build (C4: the data is a .json file read directly). Reports every mismatch (C2):
//   - every mp3 in arcade / tower-defense / holdem `public/sfx` is an entry, and every entry's file exists
//   - the launcher's own `public/sfx` holds only harpy_shriek.mp3, byte-identical to the arcade file
//   - every name in arcade-frontend/src/audio.ts `FILES` is an arcade entry
//   - ids are `<host>.<file>` and unique; hosts are the three game hosts; `hash` = first 8 hex of the file's sha256
//   - the game list = the arcade catalogue's game names (arcade-backend/arcade/catalog.py) + Checkers, Hold'em, Tower
//     Defense; every entry's games are in it
//   - every `replace` has a reason; every `review` is a list of plain bullets
//   - every file has one line in its folder's CREDITS.txt "Per-file credits" block. Allowed sound credits: CC0, or
//     exactly `Epidemic Sound (subscription)` (owner 2026-12-19), or exactly `Owner's own recording` (2026-12-25). A CC BY credit passes only on an entry marked
//     "To be replaced" (replace); anything else fails.
//   - Epidemic files are never in git (the repo is public; docs/art/README.md "Epidemic files: private-sfx"): a file
//     credited `Epidemic Sound (subscription)` (or whose sounds.json source names Epidemic) lives in the gitignored
//     `private-sfx/<host>/` at the repo root (NEXIN_PRIVATE_SFX overrides; deploy.sh copies it into the build tree's
//     public/sfx). It must exist there (a catalogued Epidemic sound that is missing stops the deploy), match its
//     hash, and never be tracked by git; nothing under private-sfx/ may be tracked; private-sfx holds only Epidemic
//     files (CC0 files stay committed in public/sfx). private-sfx/_staging/ (work in progress) is never checked.
// Usage: node scripts/tests/test_sounds_catalog.mjs [--root <repo>]   (no --root: self-tests on fixtures, then the repo)
//   NEXIN_PRIVATE_SFX=<dir>: the private Epidemic folder (default <root>/private-sfx; deploy.sh passes the shared
//   checkout's, never a folder outside the repo)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HOST_DIRS = { arcade: 'arcade-frontend', towerdefense: 'tower-defense-frontend', holdem: 'holdem-frontend' }
export const OTHER_GAMES = ['Checkers', "Hold'em", 'Tower Defense'] // not in the arcade catalogue
export const PRIVATE_SFX = 'private-sfx' // at the repo root, gitignored: private-sfx/<host>/<file>.mp3
const LAUNCHER_SFX = 'matchmaker-frontend/public/sfx'
const LAUNCHER_COPIES = ['harpy_shriek'] // byte copies of arcade files (the Menagerie plays it)
export const EPIDEMIC = 'Epidemic Sound (subscription)'
export const OWN = "Owner's own recording"
const CREDIT_HEAD = /^Per-file credits\b/
const CREDIT_LINE = /^ {2}([A-Za-z0-9_-]+)\.mp3: (.+)$/

const replaced = (s) => typeof s?.replace === 'string' && s.replace.trim() !== ''
const sha8 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8)
const mp3s = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort() : [])

/** 'cc0' | 'epidemic' | 'own' | 'ccby' | null for one credit line's text. */
export function licenceOf(credit) {
  if (credit.trim() === EPIDEMIC) return 'epidemic'
  if (credit.trim() === OWN) return 'own'
  if (/\bCC BY-(NC|ND|SA)\b/.test(credit)) return null
  if (/\bCC0\b/.test(credit)) return 'cc0'
  if (/\bCC BY \d/.test(credit)) return 'ccby'
  return null
}

/** Repo-relative paths git tracks under `root` ([] if `root` is not the top of a git checkout). */
export function gitTracked(root) {
  const git = (...a) => execFileSync('git', ['-C', root, ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()
  try {
    if (git('rev-parse', '--show-prefix').trim()) return []
    return git('ls-files', '-z').split('\0').filter(Boolean)
  } catch {
    return []
  }
}

/** The "Per-file credits" block of a CREDITS.txt: file -> list of credit texts (a file named twice has two). */
export function perFileCredits(text) {
  const out = new Map()
  let inBlock = false
  for (const line of text.split('\n')) {
    if (CREDIT_HEAD.test(line)) { inBlock = true; continue }
    if (!inBlock) continue
    if (!line.trim()) { inBlock = false; continue }
    const m = CREDIT_LINE.exec(line)
    if (!m) continue // the block heading's wrapped second line
    out.set(m[1], [...(out.get(m[1]) ?? []), m[2]])
  }
  return out
}

/** Every mismatch between the catalogue and the files under `root`, as plain lines (empty = all good).
 *  opts.privateDir: the private Epidemic folder (default <root>/private-sfx); opts.tracked: git-tracked paths
 *  (default: `git ls-files` of root). */
export function checkCatalog(root, opts = {}) {
  const bad = []
  const p = (rel) => join(root, rel)
  const privateDir = opts.privateDir ?? join(root, PRIVATE_SFX)
  const tracked = new Set(opts.tracked ?? gitTracked(root))
  for (const t of tracked) {
    if (t === PRIVATE_SFX || t.startsWith(`${PRIVATE_SFX}/`)) bad.push(`${t} is tracked by git: private-sfx is never committed (the repo is public): git rm --cached it`)
  }
  // which files are Epidemic: their CREDITS line (read first, so a missing file still knows it is Epidemic)
  const epidemic = {}
  for (const [host, dir] of Object.entries(HOST_DIRS)) {
    const cp = p(`${dir}/public/sfx/CREDITS.txt`)
    const credits = existsSync(cp) ? perFileCredits(readFileSync(cp, 'utf8')) : new Map()
    epidemic[host] = new Set([...credits].filter(([, ls]) => ls.some((l) => licenceOf(l) === 'epidemic')).map(([f]) => f))
  }
  let data
  try {
    data = JSON.parse(readFileSync(p('matchmaker-frontend/src/pages/sounds.json'), 'utf8'))
  } catch (e) {
    return [`sounds.json unreadable: ${e.message}`]
  }
  const sounds = Array.isArray(data.sounds) ? data.sounds : []
  if (!Array.isArray(data.sounds)) bad.push('sounds.json has no "sounds" list')

  // the game list comes from the code
  const catalog = readFileSync(p('arcade-backend/arcade/catalog.py'), 'utf8')
  const arcadeGames = [...catalog.matchAll(/GameSpec\(\s*"[^"]+",\s*"([^"]+)"/g)].map((m) => m[1])
  if (!arcadeGames.length) bad.push('arcade-backend/arcade/catalog.py: no GameSpec names found')
  const known = new Set([...arcadeGames, ...OTHER_GAMES])
  const listed = new Set(Array.isArray(data.games) ? data.games : [])
  for (const g of known) if (!listed.has(g)) bad.push(`games list misses "${g}" (a game in the code)`)
  for (const g of listed) if (!known.has(g)) bad.push(`games list has "${g}", not a game in the code`)
  if (Array.isArray(data.games) && new Set(data.games).size !== data.games.length) bad.push('games list has a duplicate')

  const ids = new Set()
  const byHost = { arcade: new Map(), towerdefense: new Map(), holdem: new Map() }
  for (const [i, s] of sounds.entries()) {
    const at = `sounds[${i}] ${s?.id ?? '?'}`
    if (!s || typeof s !== 'object') { bad.push(`${at}: not an object`); continue }
    if (ids.has(s.id)) bad.push(`${at}: duplicate id`)
    ids.add(s.id)
    if (!(s.host in HOST_DIRS)) { bad.push(`${at}: unknown host "${s.host}"`); continue }
    if (s.id !== `${s.host}.${s.file}`) bad.push(`${at}: id is not "${s.host}.${s.file}"`)
    for (const k of ['file', 'name', 'usedFor', 'source']) {
      if (typeof s[k] !== 'string' || !s[k].trim()) bad.push(`${at}: empty "${k}"`)
    }
    if (!Array.isArray(s.games)) bad.push(`${at}: games is not a list`)
    else for (const g of s.games) if (!known.has(g)) bad.push(`${at}: unknown game "${g}"`)
    if ('replace' in s && (typeof s.replace !== 'string' || !s.replace.trim())) bad.push(`${at}: replace has no reason`)
    if ('review' in s && (!Array.isArray(s.review) || !s.review.length || s.review.some((b) => typeof b !== 'string' || !b.trim()))) {
      bad.push(`${at}: review must be a list of non-empty bullets`)
    }
    if (/\bCC BY\b/.test(s.source ?? '') && !replaced(s)) bad.push(`${at}: CC BY source without "To be replaced"`)
    byHost[s.host].set(s.file, s)
    if (/Epidemic/i.test(s.source ?? '')) epidemic[s.host].add(s.file)
    const rel = `${HOST_DIRS[s.host]}/public/sfx/${s.file}.mp3`
    const priv = join(privateDir, s.host, `${s.file}.mp3`)
    let f = p(rel)
    if (epidemic[s.host].has(s.file)) {
      if (tracked.has(rel)) bad.push(`${at}: ${rel} is an Epidemic Sound file tracked by git: never commit Epidemic audio (the repo is public): git rm --cached it and keep it in ${PRIVATE_SFX}/${s.host}/`)
      if (existsSync(f) && existsSync(priv) && !readFileSync(f).equals(readFileSync(priv))) {
        bad.push(`${at}: ${rel} differs from ${PRIVATE_SFX}/${s.host}/${s.file}.mp3 (a stale copy)`)
      }
      if (!existsSync(f)) f = priv
      if (!existsSync(f)) { bad.push(`${at}: Epidemic sound ${s.file}.mp3 is missing: put it in ${PRIVATE_SFX}/${s.host}/ at the repo root (never committed; the deploy copies it in)`); continue }
    }
    if (!existsSync(f)) { bad.push(`${at}: file ${rel} is missing`); continue }
    const h = sha8(readFileSync(f))
    if (s.hash !== h) bad.push(`${at}: hash ${s.hash} does not match the file (${h})`)
  }

  // every shipped file is listed and credited
  for (const [host, dir] of Object.entries(HOST_DIRS)) {
    const sfx = `${dir}/public/sfx`
    const priv = mp3s(join(privateDir, host))
    for (const f of priv) {
      if (!epidemic[host].has(f)) bad.push(`${PRIVATE_SFX}/${host}/${f}.mp3 is not credited "${EPIDEMIC}": only Epidemic files live in ${PRIVATE_SFX} (CC0 files are committed in ${sfx})`)
    }
    const files = [...new Set([...mp3s(p(sfx)), ...priv])].sort()
    for (const f of files) if (!byHost[host].has(f)) bad.push(`${sfx}/${f}.mp3 is not in sounds.json`)
    bad.push(...checkCredits(p, sfx, files, (f) => byHost[host].get(f)))
  }
  const launcher = mp3s(p(LAUNCHER_SFX))
  for (const f of launcher) {
    if (!LAUNCHER_COPIES.includes(f)) { bad.push(`${LAUNCHER_SFX}/${f}.mp3: the launcher holds only copies of game files`); continue }
    const orig = p(`arcade-frontend/public/sfx/${f}.mp3`)
    if (!existsSync(orig) || !readFileSync(orig).equals(readFileSync(p(`${LAUNCHER_SFX}/${f}.mp3`)))) {
      bad.push(`${LAUNCHER_SFX}/${f}.mp3 is not byte-identical to arcade-frontend/public/sfx/${f}.mp3`)
    }
  }
  bad.push(...checkCredits(p, LAUNCHER_SFX, launcher, (f) => byHost.arcade.get(f)))

  // the arcade's preloaded list
  const audio = readFileSync(p('arcade-frontend/src/audio.ts'), 'utf8')
  const start = audio.indexOf('export const FILES')
  if (start < 0) bad.push('arcade-frontend/src/audio.ts: no FILES list')
  else {
    const list = audio.slice(start, audio.indexOf('];', start))
    for (const m of list.matchAll(/"([A-Za-z0-9_-]+)"/g)) {
      if (!byHost.arcade.has(m[1])) bad.push(`arcade FILES "${m[1]}" is not in sounds.json`)
    }
  }
  return bad
}

function checkCredits(p, sfx, files, entryOf) {
  const bad = []
  const path = p(`${sfx}/CREDITS.txt`)
  if (!existsSync(path)) return files.length ? [`${sfx}/CREDITS.txt is missing`] : []
  const credits = perFileCredits(readFileSync(path, 'utf8'))
  for (const f of files) {
    const lines = credits.get(f) ?? []
    if (!lines.length) { bad.push(`${sfx}/CREDITS.txt names no ${f}.mp3 (add "  ${f}.mp3: <source>, CC0" under Per-file credits)`); continue }
    if (lines.length > 1) bad.push(`${sfx}/CREDITS.txt names ${f}.mp3 ${lines.length} times`)
    const lic = licenceOf(lines[0])
    if (!lic) bad.push(`${sfx}/CREDITS.txt ${f}.mp3: not an allowed sound credit (CC0, or exactly "${EPIDEMIC}" or "${OWN}"): ${lines[0]}`)
    else if (lic === 'ccby' && !replaced(entryOf(f))) bad.push(`${sfx}/CREDITS.txt ${f}.mp3: CC BY is not an allowed sound licence (only on a sound marked "To be replaced")`)
  }
  for (const f of credits.keys()) if (!files.includes(f)) bad.push(`${sfx}/CREDITS.txt credits ${f}.mp3, which is not in the folder`)
  return bad
}

// ------------------------------------------------------------------------------------------------- self-tests
const ARCADE_CREDITS = 'Arcade sounds.\n\nPer-file credits (checked):\n  a1.mp3: BigSoundBank #1, CC0 (thing)\n  sad.mp3: "Sad" by X, CC BY 3.0\n'
function fixture(over = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sounds-catalog-'))
  const w = (rel, body) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body) }
  const files = { 'arcade-frontend/public/sfx/a1.mp3': 'A1', 'arcade-frontend/public/sfx/sad.mp3': 'SAD',
    'arcade-frontend/public/sfx/harpy_shriek.mp3': 'HARPY', 'tower-defense-frontend/public/sfx/t1.mp3': 'T1',
    'private-sfx/holdem/e1.mp3': 'E1', 'matchmaker-frontend/public/sfx/harpy_shriek.mp3': 'HARPY', ...over.files }
  for (const [rel, body] of Object.entries(files)) if (body !== null) w(rel, body)
  const h = (rel) => sha8(Buffer.from(files[rel] ?? ''))
  const sounds = [
    { id: 'arcade.a1', file: 'a1', host: 'arcade', games: ['Game One'], name: 'a1', usedFor: 'x', source: 'CC0', hash: h('arcade-frontend/public/sfx/a1.mp3') },
    { id: 'arcade.sad', file: 'sad', host: 'arcade', games: [], name: 'sad', usedFor: 'x', source: 'CC BY 3.0', hash: h('arcade-frontend/public/sfx/sad.mp3'), replace: 'CC BY' },
    { id: 'arcade.harpy_shriek', file: 'harpy_shriek', host: 'arcade', games: ['Game One'], name: 'h', usedFor: 'x', source: 'CC0', hash: sha8(Buffer.from('HARPY')) },
    { id: 'towerdefense.t1', file: 't1', host: 'towerdefense', games: ['Tower Defense'], name: 't1', usedFor: 'x', source: 'CC0', hash: h('tower-defense-frontend/public/sfx/t1.mp3') },
    { id: 'holdem.e1', file: 'e1', host: 'holdem', games: ["Hold'em"], name: 'e1', usedFor: 'x', source: EPIDEMIC, hash: h('private-sfx/holdem/e1.mp3') },
  ]
  const data = { games: ['Game One', 'Checkers', "Hold'em", 'Tower Defense'], sounds: over.sounds ? over.sounds(sounds) : sounds }
  w('matchmaker-frontend/src/pages/sounds.json', JSON.stringify(over.data ? over.data(data) : data))
  w('arcade-backend/arcade/catalog.py', over.catalog ?? 'GAMES = [\n    GameSpec("game-one", "Game One", "one", (1, 2), []),\n]\n')
  w('arcade-frontend/src/audio.ts', over.audio ?? 'export const FILES = ["a1", "sad",\n  "harpy_shriek"];\n')
  w('arcade-frontend/public/sfx/CREDITS.txt', over.arcadeCredits ?? ARCADE_CREDITS + '  harpy_shriek.mp3: Owl, CC0\n')
  w('tower-defense-frontend/public/sfx/CREDITS.txt', 'TD.\n\nPer-file credits:\n  t1.mp3: BigSoundBank #2, CC0\n')
  w('holdem-frontend/public/sfx/CREDITS.txt', over.holdemCredits ?? `Holdem.\n\nPer-file credits:\n  e1.mp3: ${EPIDEMIC}\n`)
  w('matchmaker-frontend/public/sfx/CREDITS.txt', 'Launcher.\n\nPer-file credits:\n  harpy_shriek.mp3: Owl, CC0\n')
  return root
}

function selfTest() {
  let fails = 0
  const expect = (what, over, wanted) => {
    const root = fixture(over)
    const got = checkCatalog(root, { tracked: over.tracked ?? [], privateDir: over.privateDir?.(root) })
    rmSync(root, { recursive: true, force: true })
    const ok = wanted.length ? wanted.every((w) => got.some((g) => g.includes(w))) && got.length === wanted.length : !got.length
    console.log(`${ok ? 'ok  ' : 'FAIL'} self-test: ${what}`)
    if (!ok) { fails++; console.log(`  wanted: ${JSON.stringify(wanted)}\n  got:    ${JSON.stringify(got)}`) }
  }
  const edit = (id, f) => (ss) => ss.map((s) => (s.id === id ? f({ ...s }) : s))
  expect('a consistent catalogue passes (CC BY on a "To be replaced" entry, an Epidemic file in private-sfx)', {}, [])
  expect('an mp3 on disk that is not listed', { files: { 'holdem-frontend/public/sfx/e2.mp3': 'E2' } },
    ['e2.mp3 is not in sounds.json', 'names no e2.mp3'])
  expect('an Epidemic file copied into the build tree passes', { files: { 'holdem-frontend/public/sfx/e1.mp3': 'E1' } }, [])
  expect('a stale Epidemic copy in the build tree fails', { files: { 'holdem-frontend/public/sfx/e1.mp3': 'OLD' } },
    ['differs from private-sfx/holdem/e1.mp3', 'does not match'])
  expect('a missing Epidemic file fails with a plain message', { files: { 'private-sfx/holdem/e1.mp3': null } },
    ['Epidemic sound e1.mp3 is missing: put it in private-sfx/holdem/', 'credits e1.mp3, which is not in the folder'])
  expect('NEXIN_PRIVATE_SFX: the private folder can live elsewhere',
    { files: { 'private-sfx/holdem/e1.mp3': null, 'shared/private-sfx/holdem/e1.mp3': 'E1' }, privateDir: (r) => join(r, 'shared/private-sfx'),
      sounds: edit('holdem.e1', (s) => ({ ...s, hash: sha8(Buffer.from('E1')) })) }, [])
  expect('an Epidemic file tracked by git fails', { files: { 'holdem-frontend/public/sfx/e1.mp3': 'E1' }, tracked: ['holdem-frontend/public/sfx/e1.mp3'] },
    ['e1.mp3 is an Epidemic Sound file tracked by git'])
  expect('a source naming Epidemic counts even without the credit', {
    sounds: edit('arcade.a1', (s) => ({ ...s, source: 'Epidemic Sound: Laser 3' })), tracked: ['arcade-frontend/public/sfx/a1.mp3'] },
    ['a1.mp3 is an Epidemic Sound file tracked by git'])
  expect('anything under private-sfx tracked by git fails', { tracked: ['private-sfx/holdem/e1.mp3'] }, ['private-sfx/holdem/e1.mp3 is tracked by git'])
  expect('work in progress under private-sfx/_staging is not checked', { files: { 'private-sfx/_staging/holdem/wip.mp3': 'W', 'private-sfx/_staging/wip2.mp3': 'W2' } }, [])
  expect('a CC0 file in private-sfx fails (CC0 stays committed)', { files: { 'private-sfx/towerdefense/t1.mp3': 'T1' } },
    ['private-sfx/towerdefense/t1.mp3 is not credited'])
  expect('CC0 files tracked by git pass as before',
    { tracked: ['tower-defense-frontend/public/sfx/t1.mp3', 'arcade-frontend/public/sfx/a1.mp3', 'tower-defense-frontend/public/sfx/CREDITS.txt'] }, [])
  expect('an entry whose file is missing', { files: { 'tower-defense-frontend/public/sfx/t1.mp3': null } },
    ['t1.mp3 is missing', 'credits t1.mp3, which is not in the folder'])
  expect('a hash that does not match its file', { sounds: edit('arcade.a1', (s) => ({ ...s, hash: '00000000' })) }, ['hash 00000000 does not match'])
  expect('a duplicate id', { sounds: (ss) => [...ss, ss[0]] }, ['duplicate id'])
  expect('an unknown game', { sounds: edit('arcade.a1', (s) => ({ ...s, games: ['Menagerie'] })) }, ['unknown game "Menagerie"'])
  expect('the games list must match the code', { catalog: 'GameSpec("x", "Game One", "o", (1, 2), [])\nGameSpec("y", "Game Two", "t", (1, 2), [])\n' },
    ['misses "Game Two"'])
  expect('an empty replace reason', { sounds: edit('arcade.sad', (s) => ({ ...s, replace: ' ' })) },
    ['replace has no reason', 'CC BY source without', 'CC BY is not an allowed sound licence'])
  expect('CC BY credit on a kept sound fails', { sounds: edit('arcade.sad', (s) => { delete s.replace; return s }) },
    ['CC BY source without', 'CC BY is not an allowed sound licence'])
  expect('a file not named in CREDITS', { arcadeCredits: ARCADE_CREDITS }, ['names no harpy_shriek.mp3'])
  expect('a credit that is neither CC0 nor the exact Epidemic text', { holdemCredits: 'H.\n\nPer-file credits:\n  e1.mp3: Epidemic Sound\n' },
    ['e1.mp3: not an allowed sound credit'])
  expect("the owner's own recording passes with its exact credit", { arcadeCredits: ARCADE_CREDITS.replace('BigSoundBank #1, CC0 (thing)', OWN) + '  harpy_shriek.mp3: Owl, CC0\n' }, [])
  expect('a CC BY-NC credit fails even when replaced', { arcadeCredits: ARCADE_CREDITS.replace('CC BY 3.0', 'CC BY-NC 3.0') + '  harpy_shriek.mp3: Owl, CC0\n' },
    ['sad.mp3: not an allowed sound credit'])
  expect('the launcher copy must be byte-identical', { files: { 'matchmaker-frontend/public/sfx/harpy_shriek.mp3': 'OTHER' } },
    ['not byte-identical'])
  expect('an arcade FILES name must be listed', { audio: 'export const FILES = ["a1", "gone"];\n' }, ['FILES "gone"'])
  expect('review must be non-empty bullets; a flag and its removal both pass',
    { sounds: edit('arcade.a1', (s) => ({ ...s, review: [] })) }, ['review must be a list'])
  expect('a review flag with bullets passes', { sounds: edit('arcade.a1', (s) => ({ ...s, review: ['new sound'] })) }, [])
  expect('every mismatch is reported, not just the first',
    { sounds: (ss) => ss.map((s) => ({ ...s, hash: 'ffffffff' })) }, ss5('does not match'))
  return fails
}
const ss5 = (w) => Array(5).fill(w)

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const t0 = Date.now()
  const ri = process.argv.indexOf('--root')
  let fails = 0
  if (ri < 0) fails += selfTest()
  const root = ri >= 0 ? process.argv[ri + 1] : join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const bad = checkCatalog(root, process.env.NEXIN_PRIVATE_SFX ? { privateDir: process.env.NEXIN_PRIVATE_SFX } : {})
  for (const b of bad) console.log(`FAIL ${b}`)
  if (!bad.length) {
    const n = JSON.parse(readFileSync(join(root, 'matchmaker-frontend/src/pages/sounds.json'), 'utf8')).sounds.length
    console.log(`ok   sounds.json: ${n} sounds match the files, CREDITS and the game list`)
  }
  fails += bad.length
  console.log(`${fails ? `${fails} failed` : 'all ok'} (${Date.now() - t0} ms)`)
  process.exit(fails ? 1 : 0)
}

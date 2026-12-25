// Tests for scripts/art-budget.mjs (Of Fire and Fang per-character budget table, CA1-CA5; plan feedback 2026-12-18 F1).
// Run: node scripts/tests/test_art_budget.mjs   (plain Node, fixtures in a temp folder, nothing committed)
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import { glb } from './art-fixtures.mjs'
import { CAPS, budgetErrors, checkBudgets, measureBudget } from '../art-budget.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
let fails = 0
const check = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `  (got: ${got})`}`); if (!ok) fails++ }
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'art-budget-'))
const put = (dir, id, buf) => { const d = path.join(T, dir, 'characters', 'game'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${id}.glb`), buf) }
const png = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6; return b }
try {
  // the table: every Fang character the F-steps touch is a line; F1 adds the hero (CA1 <= 4k tris, CA5 <= 1.5x bytes)
  const hero = CAPS['fang-hero']
  check('CAPS has fang-hero', !!hero)
  check('fang-hero tris cap within CA1 (4,000) and art-check GAME (3,500)', hero.tris <= 3500, hero.tris)
  check('fang-hero: 1 primitive, 1 material, <= 4 influences, <= 65 joints', hero.primitives === 1 && hero.materials === 1 && hero.influences <= 4 && hero.joints <= 65)
  check('fang-hero: <= 1024 px images, <= 30 keys/s', hero.imagePx <= 1024 && hero.keysPerSec <= 30)
  check('fang-hero bytes cap is 1.5x the replaced file (326,204 B)', hero.maxBytes === Math.floor(326204 * 1.5), hero.maxBytes)
  // F3: both villagers have a line, within art-check's GAME caps (3,500 tris, 256 px; both files GAME_OVER's
  // 680,000 B: hers since step 15, his since the repairs)
  for (const [id, bytes] of [['fang-worker', 680000], ['fang-worker-girl', 680000]]) {
    const c = CAPS[id]
    check(`CAPS has ${id} within art-check GAME caps`, !!c && c.tris <= 3500 && c.imagePx <= 256 && c.maxBytes <= bytes && c.primitives === 1 && c.materials === 1 && c.keysPerSec <= 30, JSON.stringify(c))
  }

  // F2b (cto WC1): the soldier with all four weapons has its line; the F2a look checkpoint's line is gone
  const soldier = CAPS['fang-soldier']
  check('CAPS has fang-soldier at WC1: 4,000 tris, FB14 932,112 bytes, albedo + one packed texture (CA3)', !!soldier && soldier.tris === 4000 && soldier.imagePx <= 256 && soldier.maxBytes === 932112 && soldier.primitives === 1 && soldier.materials === 1 && soldier.images <= 2 && soldier.joints <= 65 && soldier.influences <= 4 && soldier.keysPerSec <= 30, JSON.stringify(soldier))
  check('CAPS has no fang-soldier-recast (F2b deleted the look checkpoint)', !('fang-soldier-recast' in CAPS))
  // F11: the F9 body moved onto fang-worker; the look checkpoint's line is gone
  check('CAPS has no fang-worker-recast (F11 deleted the F9 look checkpoint)', !('fang-worker-recast' in CAPS))
  const worker = CAPS['fang-worker']
  check('CAPS has fang-worker within art-check GAME caps (3,500 tris, 680,000 bytes, 1 primitive and material)', !!worker && worker.tris === 3500 && worker.maxBytes === 680000 && worker.primitives === 1 && worker.materials === 1 && worker.joints <= 65 && worker.influences <= 4 && worker.keysPerSec <= 30, JSON.stringify(worker))

  // under the caps: passes and prints the numbers
  put('ok', 'fang-hero', glb({ tris: 2700, joints: 34, clips: [['walk', 1]], images: [png(256, 256)] }))
  put('ok', 'fang-worker', glb({ tris: 2500, joints: 35 }))
  const ok = checkBudgets(path.join(T, 'ok'))
  check('a file under the caps passes', ok.failed === 0, ok.lines.join())
  check('one line per listed character present', ok.lines.length === 2 && ok.lines[1].includes('budget fang-worker: 2500 tris'), ok.lines.join(' | '))
  check('the line prints the measured numbers', /pass {2}budget fang-hero: 2700 tris, 1 prim, 1 mat, 34 joints, .* 256 px, \d+ bytes/.test(ok.lines[0]), ok.lines[0])

  // each cap fails with the measured number
  put('tris', 'fang-hero', glb({ tris: 3600, joints: 34 }))
  const tr = checkBudgets(path.join(T, 'tris'))
  check('over the triangle cap fails with the number', tr.failed === 1 && tr.lines[0].includes('tris 3600 > 3500'), tr.lines[0])
  put('mat', 'fang-hero', glb({ tris: 1000, primitives: 2, materials: 2 }))
  const mt = checkBudgets(path.join(T, 'mat'))
  check('a second primitive/material fails', mt.failed === 1 && mt.lines[0].includes('primitives 2 > 1') && mt.lines[0].includes('materials 2 > 1'), mt.lines[0])
  put('px', 'fang-hero', glb({ tris: 1000, images: [png(512, 512)] }))
  check('an image over 256 px fails', checkBudgets(path.join(T, 'px')).lines[0].includes('imagePx 512 > 256'))
  put('big', 'fang-hero', glb({ tris: 1000, pad: hero.maxBytes }))
  check('a file over 1.5x the replaced bytes fails', /bytes \d+ > 489306/.test(checkBudgets(path.join(T, 'big')).lines[0]))
  put('joints', 'fang-hero', glb({ tris: 1000, joints: 70 }))
  check('more than 65 joints fails', checkBudgets(path.join(T, 'joints')).lines[0].includes('joints 70 > 65'))
  // keys/s: the fixture's clip has 2 keys over 0.02 s = 50 keys/s
  put('keys', 'fang-hero', glb({ tris: 1000, clips: [['walk', 0.02]] }))
  const kb = measureBudget(path.join(T, 'keys', 'characters', 'game', 'fang-hero.glb'))
  check('keys/s is measured per channel', kb.keysPerSec === 50, kb.keysPerSec)
  check('over 30 keys/s fails', budgetErrors(kb, hero).some((e) => e.startsWith('keysPerSec 50 > 30')))
  // a file not in the folder is not judged (art folders that hold other games' art)
  fs.mkdirSync(path.join(T, 'none'))
  check('no listed file: nothing judged', checkBudgets(path.join(T, 'none')).lines.length === 0)

  // the CLI exits 1 on a failure (art-check.mjs runs the same table in its gate)
  let code = 0
  try { execFileSync(process.execPath, [path.join(HERE, '..', 'art-budget.mjs'), path.join(T, 'tris')], { stdio: 'pipe' }) } catch (e) { code = e.status }
  check('CLI: exit 1 over budget', code === 1, code)
  code = 0
  try { execFileSync(process.execPath, [path.join(HERE, '..', 'art-budget.mjs'), path.join(T, 'ok')], { stdio: 'pipe' }) } catch (e) { code = e.status }
  check('CLI: exit 0 under budget', code === 0, code)
  // art-check's gate prints the budget line and fails on it
  let out = ''; code = 0
  try { out = execFileSync(process.execPath, [path.join(HERE, '..', 'art-check.mjs'), path.join(T, 'tris')], { stdio: 'pipe' }).toString() } catch (e) { code = e.status; out = e.stdout.toString() }
  check('art-check gate runs the budget table', out.includes('FAIL  budget fang-hero') && code === 1, `${code} ${out.slice(-200)}`)
} finally { fs.rmSync(T, { recursive: true, force: true }) }
console.log(fails ? `${fails} failing` : 'all passing')
process.exit(fails ? 1 : 0)

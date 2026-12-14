#!/usr/bin/env node
// Frame strips for motion reviews (plan docs/feedback-2026-12-11.md "Werewolf redo" step 2, CTO W6/W7/W9).
// Opens the Menagerie in the Mac's headless Chrome (always --mute-audio) at /menagerie?pick=<id>&frames=1, drives its
// window.__menagerieFrames hook by clip time (mixer.setTime, never wall-clock screenshots) and writes one PNG per clip:
// row 1 the side view, row 2 the game camera, >= 8 frames each (<= 2048 px wide), each frame labelled with its time.
// No dependencies (Node 16+): CDP over --remote-debugging-pipe.
//
// Usage: node scripts/art-frames.mjs <id> [clip] [--live] [--url <base>] [--detail high|low] [--frames 8] [--out <dir>]
//   default --url http://localhost:4173 (vite preview of matchmaker-frontend with the art served at /art);
//   --live = https://matchmaker.loki-console.com (verifier). --detail low = the game LOD (file name ends -low).
//   Output: <out>/<id>/<clip>[-low]-strip.png, default out ~/nexin-art-work/strips. Never inside the art folder that
//   scripts/art-image.sh ships (W7: it copies the whole folder into the public image); art-image.sh refuses strips too.
//   Budget: the whole creature (7 clips) <= 60 s; over it, the script says so and exits 1.
import { spawn, spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

export const MIN_FRAMES = 8
export const MAX_WIDTH = 2048
export const CELL = 256
export const BUDGET_MS = 60000
/** Clips that loop: their last frame is frame 0 again, so the strip spreads n frames over one cycle without it. */
export const LOOPS = ['idle', 'walk', 'run', 'fly']
export const LOCAL = 'http://localhost:4173'
export const LIVE = 'https://matchmaker.loki-console.com'
const WORK = process.env.NEXIN_ART_WORK || path.join(os.homedir(), 'nexin-art-work')
export const STRIPS = path.join(WORK, 'strips')
export const ART = path.join(WORK, 'mbuild/m/art')

/** Clip times of a strip's frames: t_i = i*d/(n-1) (one-shots: die, rise, attack... include the last frame), loops i*d/n. */
export function stripTimes(seconds, clip, n = MIN_FRAMES) {
  const k = Math.max(MIN_FRAMES, Math.floor(n))
  return Array.from({ length: k }, (_, i) => (LOOPS.includes(clip) ? (seconds * i) / k : (seconds * i) / (k - 1)))
}

/** Cell size and strip size for n frames: two rows (side, game camera), never wider than MAX_WIDTH. */
export function stripLayout(n, maxWidth = MAX_WIDTH, cell = CELL) {
  const c = Math.min(cell, Math.floor(maxWidth / n))
  return { cell: c, width: c * n, height: c * 2 }
}

/** True when `child` is `parent` or inside it (W7: strips never go into the shipped art folder). */
export function insideDir(child, parent) {
  const r = path.relative(path.resolve(parent), path.resolve(child))
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r))
}

export function frameUrl(base, id, detail = 'high') {
  return `${base.replace(/\/$/, '')}/menagerie?pick=${encodeURIComponent(id)}&frames=1${detail === 'low' ? '&detail=low' : ''}`
}

export function stripFile(out, id, clip, detail = 'high') {
  return path.join(out, id, `${clip}${detail === 'low' ? '-low' : ''}-strip.png`)
}

export function parseArgs(argv) {
  const a = [...argv], opt = (k, d) => { const i = a.indexOf(k); if (i < 0) return d; const v = a[i + 1]; a.splice(i, 2); return v }
  const flag = (k) => { const i = a.indexOf(k); if (i < 0) return false; a.splice(i, 1); return true }
  const live = flag('--live')
  const o = { url: opt('--url', live ? LIVE : LOCAL), detail: opt('--detail', 'high'), frames: Number(opt('--frames', MIN_FRAMES)), out: opt('--out', STRIPS), art: opt('--art', ART) }
  const [id, clip] = a
  return { ...o, id, clip }
}

// ---------------------------------------------------------------------------------------------------- CDP over a pipe
function chrome() {
  const exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'art-frames-'))
  const p = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${prof}`, '--window-size=1280,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })
  p.stderr.on('data', () => {})
  const out = p.stdio[3], inp = p.stdio[4], waiting = new Map()
  let next = 1, buf = ''
  inp.on('data', (d) => {
    buf += d.toString('utf8')
    let i
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1)
      if (m.id && waiting.has(m.id)) { const [ok, ko] = waiting.get(m.id); waiting.delete(m.id); m.error ? ko(new Error(JSON.stringify(m.error))) : ok(m.result) }
    }
  })
  const send = (method, params = {}, sessionId) => new Promise((ok, ko) => {
    const id = next++
    waiting.set(id, [ok, ko])
    out.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0')
  })
  const exited = new Promise((r) => p.once('exit', r))
  const close = async () => { // Chrome writes its profile until it exits: remove it after, best effort
    p.kill(); await Promise.race([exited, sleep(5000)])
    try { fs.rmSync(prof, { recursive: true, force: true }) } catch { /* a temp folder; the OS cleans it */ }
  }
  return { send, close }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function main(argv) {
  const o = parseArgs(argv)
  if (!o.id || !['high', 'low'].includes(o.detail) || !(o.frames >= MIN_FRAMES)) {
    console.error('usage: node scripts/art-frames.mjs <id> [clip] [--live] [--url <base>] [--detail high|low] [--frames 8] [--out <dir>]')
    return 2
  }
  if (insideDir(o.out, o.art)) { console.error(`refusing to write strips into the art folder ${o.art} (W7: it ships in the image); use --out elsewhere`); return 2 }
  const t0 = Date.now(), c = chrome()
  try {
    const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true })
    const s = (m, p) => c.send(m, p, sessionId)
    const js = async (expression) => {
      const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    await s('Page.enable')
    await s('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
    const url = frameUrl(o.url, o.id, o.detail)
    await s('Page.navigate', { url })
    let clips = null
    for (let i = 0; i < 120 && !clips; i++) {
      await sleep(250)
      clips = await js('window.__menagerieFrames ? window.__menagerieFrames.clips : null').catch(() => null)
      if (!clips) {
        const msg = await js("document.querySelector('.mng-loading')?.textContent ?? ''").catch(() => '')
        if (/isn't in this build|Could not/.test(msg)) throw new Error(`${url}: ${msg}`)
      }
    }
    if (!clips) throw new Error(`${url}: no frames hook after 30 s (is ${o.id} a character in the Menagerie, and is this build new enough?)`)
    const todo = o.clip ? clips.filter((x) => x.name === o.clip) : clips
    if (!todo.length) throw new Error(`${o.id} has no clip ${o.clip} (has ${clips.map((x) => x.name).join(', ')})`)
    // the 3D view only: captions and hints off, a square from the middle of the canvas
    await js("(() => { const st = document.createElement('style'); st.textContent = '.mng-caption,.mng-hint,.mng-loading{display:none!important}'; document.head.appendChild(st) })()")
    const rect = await js("(() => { const r = document.querySelector('.mng-view canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()")
    const side = Math.min(rect.w, rect.h), sq = { x: rect.x + (rect.w - side) / 2, y: rect.y + (rect.h - side) / 2 }
    fs.mkdirSync(path.join(o.out, o.id), { recursive: true })
    const written = []
    for (const clip of todo) {
      const times = stripTimes(clip.seconds, clip.name, o.frames), lay = stripLayout(times.length)
      const shots = []
      for (const view of ['side', 'game']) for (const t of times) {
        const ok = await js(`window.__menagerieFrames.show(${JSON.stringify(clip.name)}, ${t}, ${JSON.stringify(view)})`)
        if (!ok) throw new Error(`the hook refused ${clip.name} t ${t} ${view}`)
        const { data } = await s('Page.captureScreenshot', { format: 'png', clip: { x: sq.x, y: sq.y, width: side, height: side, scale: lay.cell / side } })
        shots.push({ data, label: `${view} ${t.toFixed(2)}s` })
      }
      const png = await js(`(async () => {
        const L = ${JSON.stringify(lay)}, shots = ${JSON.stringify(shots)}, n = shots.length / 2
        const cv = document.createElement('canvas'); cv.width = L.width; cv.height = L.height
        const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, L.width, L.height); g.font = '12px sans-serif'
        for (let i = 0; i < shots.length; i++) {
          const im = new Image(); im.src = 'data:image/png;base64,' + shots[i].data; await im.decode()
          const x = (i % n) * L.cell, y = Math.floor(i / n) * L.cell
          g.drawImage(im, x, y, L.cell, L.cell)
          g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y, L.cell, 16); g.fillStyle = '#fff'; g.fillText(shots[i].label, x + 4, y + 12)
        }
        return cv.toDataURL('image/png').split(',')[1]
      })()`)
      const file = stripFile(o.out, o.id, clip.name, o.detail)
      fs.writeFileSync(file, Buffer.from(png, 'base64'))
      written.push(file)
      console.log(`${clip.name} ${clip.seconds.toFixed(2)}s: ${times.length} frames x 2 views -> ${file}`)
    }
    const ms = Date.now() - t0
    console.log(`art-frames ${o.id} (${o.detail}): ${written.length} strip(s) in ${(ms / 1000).toFixed(1)} s`)
    if (ms > BUDGET_MS) { console.error(`over the ${BUDGET_MS / 1000} s budget (W6)`); return 1 }
    return 0
  } catch (e) {
    console.error(`art-frames: ${e.message}`)
    return 1
  } finally { await c.close() }
}

if (process.argv[1] && fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1])) {
  if (!process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    const h = path.join(path.dirname(fileURLToPath(import.meta.url)), 'harness.sh')
    process.exit(spawnSync(h, ['--max', '2h', '--', process.execPath, ...process.argv.slice(1)], { stdio: 'inherit' }).status ?? 1)
  }
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}

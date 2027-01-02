#!/usr/bin/env node
// Skimmer Skirmish: how even is the motion? (owner feedback 8872185d: "it feels like the game is hitching but it says
// 60 fps"). Local only: starts this checkout's dev server, opens the real client on a made-up network
// (skimmerBenchPage.ts hitchPage) in headless Chrome (muted) and flies straight for `--s` seconds per run:
//   even   views on time, 100 ms round trip          late   one view in 30 arrives 80 ms late
//   slow   as even, the processor 4x slower          far    180 ms round trip (--all)     jitter  100 ms + 0-30 ms (--all)
// Per run: the longest frame, frames over 33 ms, the share of frames in which your own ship (the camera) moved more than a
// quarter more or less than full speed covers, and frames in which another ship stood still or jumped (over 1.5x).
// Usage: node scripts/skimmer-hitch.mjs [--s 20] [--all | --only jitter] [--json out.json]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "10m", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

const SPEED = 96 // px/s, skimmerLogic PHYS.speed
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export const RUNS = [
  { name: 'even', q: 'rtt=100' }, { name: 'late', q: 'rtt=100&late=80' }, { name: 'slow', q: 'rtt=100', cpu: 4 },
  { name: 'far', q: 'rtt=180', all: true }, { name: 'jitter', q: 'rtt=100&jitter=30', all: true },
]

/** The numbers of one run from the page's log ({dt, own, other, wait} per frame). */
export function analyse(log) {
  const n = log.dt.length, step = (i) => (SPEED * log.dt[i]) / 1000
  const count = (f) => { let k = 0; for (let i = 0; i < n; i++) if (f(i)) k++; return k }
  const max = (a) => a.reduce((m, v) => Math.max(m, v), 0)
  return {
    frames: n, longest: max(log.dt), over33: count((i) => log.dt[i] > 33.4),
    uneven: (100 * count((i) => Math.abs(log.own[i]) > 0.25 * step(i))) / Math.max(1, n),
    still: count((i) => Math.abs(log.other[i]) < 0.1 * step(i)), jumps: count((i) => log.other[i] > 1.5 * step(i)),
    fastest: max(log.other.map((d, i) => d / step(i))), wait: max(log.wait), load: log.load,
  }
}

export function chrome(extra = []) {
  const exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'skimmer-hitch-'))
  const p = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${prof}`, '--window-size=1280,720', ...extra, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })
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
  const close = async () => { p.kill(); await Promise.race([exited, sleep(5000)]); try { fs.rmSync(prof, { recursive: true, force: true }) } catch { /* temp */ } }
  return { send, close }
}

/** This checkout's own dev server on a free port. */
export async function devServer() {
  const dir = fileURLToPath(new URL('../arcade-frontend', import.meta.url)), port = 5400 + Math.floor(Math.random() * 400)
  const p = spawn(process.execPath, [path.join(dir, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    { cwd: dir, stdio: 'ignore' })
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(url)).ok) return { url, close: () => p.kill() } } catch { /* not up yet */ }
    await sleep(250)
  }
  p.kill()
  throw new Error('the dev server did not start (npm install in arcade-frontend?)')
}

export async function main(argv) {
  const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
  const secs = Number(opt('--s')) || 20, out = {}
  const dev = await devServer(), c = chrome()
  try {
    for (const run of RUNS.filter((r) => (opt('--only') ? r.name === opt('--only') : !r.all || argv.includes('--all')))) {
      const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true })
      const s = (m, p) => c.send(m, p, sessionId)
      const js = async (expression) => (await s('Runtime.evaluate', { expression, returnByValue: true })).result.value
      await s('Page.enable')
      if (run.cpu) await s('Emulation.setCPUThrottlingRate', { rate: run.cpu })
      await s('Page.navigate', { url: `${dev.url}/skimmer-skirmish?bench=1&hitch=1&s=${secs}&${run.q}` })
      for (let i = 0; i < (secs + 30) * 2 && !(await js('!!window.__hitch && window.__hitch.done')); i++) await sleep(500)
      const log = await js('window.__hitch')
      if (!log || !log.done) throw new Error(`${run.name}: the page never finished`)
      const r = (out[run.name] = analyse(log))
      console.log(`${run.name.padEnd(7)}${String(r.frames).padStart(5)} frames | longest ${r.longest.toFixed(0)} ms, over 33 ms: ${r.over33}`
        + ` | own ship uneven ${r.uneven.toFixed(1)}% | others still ${r.still}, jumps ${r.jumps} (fastest ${r.fastest.toFixed(1)}x) | view waited ${r.wait.toFixed(0)} ms | loading: longest ${r.load.toFixed(0)} ms`)
      await c.send('Target.closeTarget', { targetId })
    }
    if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 1))
    return 0
  } finally { await c.close(); dev.close() }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.message); process.exit(1) })
}

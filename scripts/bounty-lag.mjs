#!/usr/bin/env node
// Bounty Hunters plan step 3 (feedback 30c1ef55, CTO BH4): measures key-down -> own hunter moves on the live site.
// A guest alias opens a Bounty lobby with 3 bots, starts it and plays in the Mac's headless Chrome (always
// --mute-audio). A page hook timestamps (performance.now) every key event, every input packet sent, every view
// received and every ping/pong. Then it taps D / A (held 350 ms, alternating so you stay put) and reports per tap:
//   key -> first input packet with that move (input.ts timer wait), packet -> first view where you moved (RTT +
//   server tick + view cadence), view -> your hunter starts moving on screen (Snapshots stamp + 100 ms delay,
//   replayed from the real arrivals with util.ts's stamp rule), and the measured ping and stamp lag.
// No dependencies (Node 18+: fetch). Budget: <= 60 s of play. Usage: node scripts/bounty-lag.mjs [--taps 24] [--json f]
import { spawnSync as harnessSpawn } from "node:child_process";
import { realpathSync as harnessReal } from "node:fs";
import { fileURLToPath as harnessPath, pathToFileURL as harnessUrl } from "node:url";
if (process.argv[1] && import.meta.url === harnessUrl(harnessReal(process.argv[1])).href && !process.env.NEXIN_HARNESS) { // under scripts/harness.sh: no Chrome, profile or temp file outlives this script
  const h = harnessPath(new URL("harness.sh", import.meta.url));
  process.exit(harnessSpawn(h, ["--max", "2h", "--", process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" }).status ?? 1);
}
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

export const BASE = 'https://matchmaker.loki-console.com'
export const DRAW_DELAY = 100 // bounty.ts new Snapshots(100)
export const SLACK = 80, PULL = 0.1 // util.ts Snapshots
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** util.ts Snapshots.push's stamps for these arrival times (ms). */
export function stamps(arrivals, gap = 500) {
  const out = []
  let interval = 0, lastArrival = null, prev
  for (const now of arrivals) {
    if (prev !== undefined && now - prev >= gap) { prev = undefined; lastArrival = null }
    let t = now
    if (lastArrival !== null && prev !== undefined) {
      const raw = now - lastArrival
      interval = interval ? interval + 0.1 * (raw - interval) : raw
      const even = prev + interval
      t = Math.min(now, Math.max(now - SLACK, even + (now - even) * PULL))
    }
    lastArrival = now; prev = t; out.push(t)
  }
  return out
}

export function quantiles(xs) {
  const s = [...xs].sort((a, b) => a - b), at = (p) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]
  return { n: s.length, median: s.length ? at(0.5) : NaN, p90: s.length ? at(0.9) : NaN }
}

/** Per tap: the waits from the page log. log = { keys: [t, key, type], sends: [t, mx], views: [t, x, alive], rtts: [ms] } */
export function analyse(log) {
  const st = stamps(log.views.map((v) => v[0]))
  const taps = []
  for (const [tk, key, type] of log.keys) {
    if (type !== 'keydown') continue
    const dir = key === 'd' ? 1 : key === 'a' ? -1 : 0
    if (!dir) continue
    const s = log.sends.find(([t, mx]) => t >= tk && mx === dir)
    if (!s) continue
    const before = [...log.views].reverse().find((v) => v[0] <= s[0])
    if (!before || !before[2]) continue // dead: nothing moves
    const i = log.views.findIndex((v) => v[0] > s[0] && v[2] && (v[1] - before[1]) * dir > 0.5)
    if (i < 1 || log.views[i][0] - tk > 1000) continue
    const tv = log.views[i][0]
    const screen = Math.max(tv, st[i - 1] + DRAW_DELAY)
    taps.push({ input: s[0] - tk, net: tv - s[0], draw: screen - tv, total: screen - tk })
  }
  const lags = log.views.map((v, i) => v[0] - st[i]).slice(10)
  return { taps, stampLag: quantiles(lags), rtt: quantiles(log.rtts) }
}

// ---------------------------------------------------------------------------------------------- live run
const HOOK = `(() => {
  const L = window.__lag = { keys: [], sends: [], views: [], rtts: [], pings: new Map() };
  for (const k of ['keydown', 'keyup']) window.addEventListener(k, (e) => { if (!e.repeat) L.keys.push([performance.now(), e.key.toLowerCase(), k]); }, true);
  const WS = window.WebSocket;
  window.WebSocket = function (...a) {
    const ws = new WS(...a);
    const send = ws.send.bind(ws);
    ws.send = (d) => { try { const m = JSON.parse(d); const t = performance.now();
      if (m.type === 'input' && 'mx' in m) L.sends.push([t, m.mx]); else if (m.type === 'ping') L.pings.set(m.t, t); } catch {} send(d); };
    ws.addEventListener('message', (ev) => { const t = performance.now(); try { const m = JSON.parse(ev.data);
      if (m.type === 'state' && m.phase === 'playing' && m.g && m.g.me) L.views.push([t, m.g.me.x, m.g.me.alive]);
      else if (m.type === 'pong' && L.pings.has(m.t)) L.rtts.push(t - L.pings.get(m.t)); } catch {} });
    return ws;
  };
  window.WebSocket.prototype = WS.prototype; Object.assign(window.WebSocket, { OPEN: 1, CLOSED: 3, CONNECTING: 0, CLOSING: 2 });
})()`

async function api(jar, method, p, body) {
  const r = await fetch(BASE + p, { method, headers: { Origin: BASE, 'Content-Type': 'application/json', ...(jar.c ? { Cookie: jar.c } : {}) },
    body: body ? JSON.stringify(body) : undefined })
  const sc = r.headers.get('set-cookie'); if (sc) jar.c = sc.split(';')[0]
  const txt = await r.text()
  let j = null; try { j = JSON.parse(txt) } catch { /* not json */ }
  return { status: r.status, j }
}

async function ticketUrl() {
  const jar = {}
  const a = await api(jar, 'POST', '/api/v2/identity/alias', { name: `LagProbe${Math.floor(Math.random() * 900 + 100)}` })
  if (a.status !== 201) throw new Error(`alias: ${a.status} ${JSON.stringify(a.j)}`)
  const s = await api(jar, 'POST', '/api/v2/games/bounty-hunters/sessions', {})
  if (s.status !== 201) throw new Error(`session: ${s.status} ${JSON.stringify(s.j)}`)
  if (s.j.url) return s.j.url
  const lid = s.j.lobby_id
  await api(jar, 'POST', `/api/v2/lobbies/${lid}/bots`, { count: 3 })
  for (let i = 0; i < 20; i++) {
    const st = await api(jar, 'POST', `/api/v2/lobbies/${lid}/start`, {})
    if (st.status === 200 && st.j?.go) return st.j.go
    if (st.status === 200) { const g = await api(jar, 'GET', `/api/v2/lobbies/${lid}`); if (g.j?.go) return g.j.go }
    await sleep(1000)
  }
  throw new Error('lobby never started')
}

function chrome() {
  const exe = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'bounty-lag-'))
  const p = spawn(exe, ['--headless=new', '--mute-audio', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${prof}`, '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })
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

export async function main(argv) {
  const taps = Number(argv[argv.indexOf('--taps') + 1]) || 24
  const jsonOut = argv.includes('--json') ? argv[argv.indexOf('--json') + 1] : null
  const url = await ticketUrl()
  const c = chrome(), t0 = Date.now()
  try {
    const { targetId } = await c.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true })
    const s = (m, p) => c.send(m, p, sessionId)
    const js = async (expression) => (await s('Runtime.evaluate', { expression, returnByValue: true })).result.value
    await s('Page.enable')
    await s('Page.addScriptToEvaluateOnNewDocument', { source: HOOK })
    await s('Page.navigate', { url })
    for (let i = 0; i < 80 && !(await js('window.__lag && window.__lag.views.length > 20')); i++) await sleep(250)
    if (!(await js('window.__lag.views.length > 20'))) throw new Error('no views: did the game start?')
    const key = async (k, type) => s('Input.dispatchKeyEvent', { type, key: k, code: `Key${k.toUpperCase()}`,
      windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), text: type === 'keyDown' ? k : undefined })
    for (let i = 0; i < taps && Date.now() - t0 < 55000; i++) {
      const k = i % 2 ? 'a' : 'd'
      await key(k, 'keyDown'); await sleep(350); await key(k, 'keyUp')
      await sleep(600 + ((i * 17) % 50)) // spreads the taps over the input timer's phase
    }
    const log = await js('({ keys: __lag.keys, sends: __lag.sends, views: __lag.views, rtts: __lag.rtts })')
    if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(log))
    const r = analyse(log)
    const row = (n) => { const q = quantiles(r.taps.map((t) => t[n])); return `${n.padEnd(6)} median ${q.median.toFixed(1)} ms, p90 ${q.p90.toFixed(1)} ms` }
    console.log(`taps measured: ${r.taps.length} of ${taps}; ping median ${r.rtt.median.toFixed(1)} ms, p90 ${r.rtt.p90.toFixed(1)} ms (n ${r.rtt.n}); stamp lag median ${r.stampLag.median.toFixed(1)} ms, p90 ${r.stampLag.p90.toFixed(1)} ms`)
    for (const n of ['input', 'net', 'draw', 'total']) console.log(row(n))
    return 0
  } finally { await c.close() }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.message); process.exit(1) })
}

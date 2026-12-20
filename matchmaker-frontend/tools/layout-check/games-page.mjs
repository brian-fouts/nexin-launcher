#!/usr/bin/env node
// Real-browser layout check of the games page (feedback c1d71611 + 2fc052ee; verifier 20272653 found what jsdom can't:
// the page shrank to its content and the "Join a game" strip widened the page). Headless Chrome (muted) lays out the
// launcher's real stylesheet (src/index.css) around the games page's markup (the class chain GamesPage.test.tsx checks
// against the real component) and measures, per viewport:
//   - the games page fills the space .nexin-main gives it (up to its 1840 px max width)
//   - nothing scrolls sideways (document scrollWidth == viewport), the strip scrolls inside itself
//   - grid columns: 1 on phones, 3 at 1100 and 1280, 4 at 1600, 5 at 1920 and 2560
//   - "Forget me" stays inside the viewport
// Usage: scripts/harness.sh -- node matchmaker-frontend/tools/layout-check/games-page.mjs     (exit 1 on any failure)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const MM = join(dirname(fileURLToPath(import.meta.url)), '../..')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const css = pathToFileURL(process.env.LAYOUT_CSS ?? join(MM, 'src/index.css')).href // LAYOUT_CSS: check another copy
const pic = pathToFileURL(join(MM, 'src/v2/listing/checkers.webp')).href
const NAMES = ['Bling My Grunt', 'Bounty Hunters', 'Capture the Flag', 'Castle Squabble', 'Checkers', 'Chonk Sticks', 'Een',
  'Ice Shenanigans', 'Of Fire and Fang', 'Polar Pickup', 'Shroom World', 'Skimmer Skirmish', "Texas Hold'em", 'Tower Defense']
const SYN = 'Classic 8x8 checkers for two, against a friend or a bot. Move diagonally, jumps are forced. Take every enemy piece to win.'

function page(open) {
  const strip = open === 0 ? '' : `<section aria-label="Join a game" class="v2-open"><h2 style="margin: 0.5rem 0">Join a game</h2>
<ul class="v2-open-strip">${Array.from({ length: open }, (_, i) => `<li class="v2-card v2-open-card"><span class="v2-open-pic"><img src="${pic}" width="96" height="96"></span>
<span class="v2-card-body v2-open-body"><span class="v2-title">${i === 1 ? 'Capture the Flag' : NAMES[i % NAMES.length]}</span><span class="v2-muted">${i === 0 ? '&lt;img src=x onerror=alert(1)&gt;Averyveryverylonghostname' : i === 1 ? 'Alice' : `host${i}`}'s game</span><span class="v2-muted">3 seats left</span>
<a href="#" class="v2-open-join" role="button">Join</a></span></li>`).join('')}</ul></section>`
  const cards = NAMES.map((n) => `<li class="v2-card"><a class="v2-pic"><img src="${pic}" width="128" height="128"></a>
<div class="v2-card-body"><a class="v2-title">${n}</a><span class="v2-muted">1 active session · 2 playing</span><p class="v2-synopsis">${SYN}</p></div></li>`).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${css}"></head><body><div id="root">
<div class="nexin-app" style="min-height: 100vh; background: #000; color: #fff; display: flex; flex-direction: column">
<header class="nexin-header"><div class="nexin-header-left"><a class="nexin-brand">Nexin</a></div></header>
<div class="nexin-shell"><main class="nexin-main">
<div class="v2-page v2-games-page"><div class="v2-row"><h1 style="margin: 0">Games</h1>
<span class="v2-muted">Playing as <strong>Ann</strong> <button type="button" class="v2-small" id="forget">Forget me</button></span></div>
${strip}<ul class="v2-list v2-games-grid" aria-label="Games">${cards}</ul></div></main></div></div></div>
<script>addEventListener('load', () => setTimeout(() => {
  const main = document.querySelector('.nexin-main'), cs = getComputedStyle(main), pg = document.querySelector('.v2-games-page')
  const avail = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
  const grid = getComputedStyle(document.querySelector('.v2-games-grid')).gridTemplateColumns.split(' ').length
  const strip = document.querySelector('.v2-open-strip'), forget = document.getElementById('forget').getBoundingClientRect()
  const sr = strip && strip.getBoundingClientRect(), jr = strip && strip.querySelector('.v2-open-join').getBoundingClientRect()
  const card = strip && strip.querySelector('.v2-open-card').getBoundingClientRect()
  const normal = strip && strip.querySelectorAll('.v2-open-card')[1] // 'Capture the Flag', host 'Alice'
  const cut = normal ? [...normal.querySelectorAll('.v2-open-body > span')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent) : null
  parent.document.title = JSON.stringify({ vw: innerWidth, scroll: document.documentElement.scrollWidth, avail, page: pg.getBoundingClientRect().width,
    grid, stripScroll: strip ? strip.scrollWidth > strip.clientWidth : null, forgetRight: forget.right,
    joinIn: strip ? jr.left >= sr.left && jr.right <= sr.left + strip.clientWidth : null, cardW: card ? card.width : null,
    stripW: strip ? strip.clientWidth : null, cut })
}, 200))</script></body></html>`
}

const CASES = [[320, 1, 1], [375, 1, 1], [375, 20, 1], [390, 0, 1], [800, 20, 2], [1100, 20, 3], [1280, 20, 3], [1280, 1, 3], [1600, 20, 4], [1920, 20, 5], [2560, 20, 5]]
const tmp = mkdtempSync(join(tmpdir(), 'layout-check-'))
let fails = 0
for (const [vw, open, cols] of CASES) {
  const file = join(tmp, `p-${vw}-${open}.html`)
  // Chrome's window is at least 500 px wide: the page runs in an iframe of exactly the viewport width (its media
  // queries and innerWidth are the iframe's), and reports to the outer page's title.
  const inner = page(open).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  writeFileSync(file, `<!DOCTYPE html><html><head><title></title></head><body style="margin:0">
<iframe srcdoc="${inner}" style="border:0;display:block;width:${vw}px;height:900px"></iframe></body></html>`)
  let dom = ''
  try {
    dom = execFileSync(CHROME, ['--headless=new', '--mute-audio', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
      `--user-data-dir=${join(tmp, 'profile')}`, '--force-device-scale-factor=1', `--window-size=${Math.max(vw, 600)},900`,
      '--virtual-time-budget=3000', '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch (e) { dom = String(e.stdout ?? '') }
  const raw = dom.match(/<title>([^<]*)<\/title>/)?.[1]
  if (!raw) { console.log(`FAIL ${vw}px open=${open}: no measurement`); fails++; continue }
  const m = JSON.parse(raw.replace(/&quot;/g, '"'))
  const want = Math.min(m.avail, 1840)
  const errs = []
  if (m.vw !== vw) errs.push(`viewport ${m.vw}`)
  if (Math.abs(m.page - want) > 1) errs.push(`page ${m.page} px, space ${want} px`)
  if (m.scroll > m.vw) errs.push(`page scrolls sideways (${m.scroll} > ${m.vw})`)
  if (m.grid !== cols) errs.push(`${m.grid} columns, want ${cols}`)
  if (m.forgetRight > m.vw) errs.push(`Forget me cut off (${m.forgetRight})`)
  if (open >= 20 && vw < 2560 && m.stripScroll !== true) errs.push('strip does not scroll inside itself')
  if (open > 0 && m.joinIn !== true) errs.push(`first card's Join outside the strip's visible area (card ${m.cardW} px, strip ${m.stripW} px)`)
  if (open === 1 && m.stripScroll) errs.push('one session, yet the strip scrolls')
  if (open >= 2 && vw >= 800 && m.cut.length) errs.push(`normal card text cut: ${m.cut.join(' | ')}`)
  console.log(`${errs.length ? 'FAIL' : 'ok  '} ${vw}px open=${open}: page ${Math.round(m.page)}/${Math.round(want)} px, ${m.grid} columns, scrollWidth ${m.scroll}${errs.length ? ' -- ' + errs.join('; ') : ''}`)
  fails += errs.length ? 1 : 0
}
process.exit(fails ? 1 : 0)

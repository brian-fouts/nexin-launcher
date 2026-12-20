#!/usr/bin/env node
// Renders the per-game link preview cards (feedback a454b089, docs/feedback-2026-12-19-b.md step 5, sharing-links.md
// S7 as amended): public/og/<slug>.png, 1200x630, <= 300 KB, one per catalog game (src/v2/listingArt.ts LISTING).
// The card: the launcher card colour (#080808 = rgba(255,255,255,0.03) on the black page) with the game's listing
// picture drawn at 520 px (the 256 px file scaled up on purpose: Discord shows the card ~400 px wide, so the picture
// lands at ~170 px, near its launcher size; at 256 it was ~85 px and unrecognisable) and the game name in white.
// Chrome's screenshot is re-encoded losslessly (pngopt.mjs: RGB, best filter per row, level 9) to stay <= 300 KB.
// Lettering: Cinzel Black (docs/art/game-listing.md captions) when OG_FONT names Cinzel-Black.ttf (read in place,
// SIL OFL 1.1, baked into pixels), else the launcher's own bold sans title lettering.
// Headless Chrome, muted, via scripts/harness.sh (temp profile cleaned up). Run once after a listing picture or
// game name changes and commit the files:
//   scripts/harness.sh -- node matchmaker-frontend/tools/og-cards/render.mjs [slug...]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { decode, encode } from './pngopt.mjs'

const MM = join(dirname(fileURLToPath(import.meta.url)), '../..')
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const FONT = process.env.OG_FONT ?? ''

// The catalog, read from the committed source (no network): name -> listing file.
const listing = readFileSync(join(MM, 'src/v2/listingData.ts'), 'utf8')
const games = [...listing.matchAll(/^\s*(?:'((?:[^'\\]|\\.)*)'|"([^"]*)"|([A-Za-z]+)): \{ file: '([a-z0-9-]+)'/gm)]
  .map((m) => ({ name: (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'"), file: m[4] }))
const slugify = (name) => {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/^-+|-+$/g, '')
  return s || 'game'
}
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const only = process.argv.slice(2)

const tmp = mkdtempSync(join(tmpdir(), 'og-cards-'))
mkdirSync(join(MM, 'public/og'), { recursive: true })
for (const g of games) {
  const slug = slugify(g.name)
  if (only.length && !only.includes(slug)) continue
  const pic = pathToFileURL(join(MM, 'src/v2/listing', `${g.file}.webp`)).href
  const face = FONT ? `@font-face { font-family: OgName; src: url('${pathToFileURL(FONT).href}'); font-weight: 900; }` : ''
  const family = FONT ? 'OgName' : "'Helvetica Neue', Helvetica, Arial, sans-serif"
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${face}
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #080808; }
.card { position: absolute; inset: 0; display: flex; align-items: center; gap: 56px; padding: 0 56px; }
.pic { flex: 0 0 auto; width: 520px; height: 520px; border: 1px solid rgba(255,255,255,0.18); border-radius: 8px;
  overflow: hidden; box-sizing: border-box; }
.pic img { display: block; width: 100%; height: 100%; image-rendering: auto; }
.text { flex: 0 1 560px; min-width: 0; }
.name { color: #fff; font-family: ${family}; font-weight: ${FONT ? 900 : 700}; font-size: ${g.name.length > 12 ? 72 : 88}px;
  line-height: 1.05; overflow-wrap: normal; word-break: normal; hyphens: none; letter-spacing: ${FONT ? '0.02em' : '-0.01em'}; ${FONT ? 'text-transform: uppercase;' : ''} }
.by { margin-top: 28px; display: flex; align-items: center; gap: 16px; color: rgba(255,255,255,0.7);
  font: 600 40px 'Helvetica Neue', Helvetica, Arial, sans-serif; }
.logo { width: 48px; height: 48px; }
</style></head><body><div class="card"><div class="pic"><img src="${pic}" width="520" height="520"></div>
<div class="text"><div class="name">${esc(g.name)}</div><div class="by"><img class="logo" src="${pathToFileURL(join(MM, 'public/favicon.svg')).href}">on Nexin</div></div>
</div></body></html>`
  const page = join(tmp, `${slug}.html`)
  writeFileSync(page, html)
  const out = join(MM, 'public/og', `${slug}.png`)
  rmSync(out, { force: true })
  try { // Chrome may exit non-zero after writing the screenshot (display-link noise on macOS): the file decides
    execFileSync(CHROME, ['--headless=new', '--mute-audio', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    `--user-data-dir=${join(tmp, 'profile')}`, '--force-device-scale-factor=1', '--window-size=1200,630',
    '--virtual-time-budget=3000', `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' })
  } catch { /* checked below */ }
  if (!existsSync(out)) throw new Error(`${slug}: Chrome wrote no screenshot`)
  // over 300 KB (a busy picture): round the picture area's channels to steps of 2, 4, ... until it fits (text untouched)
  const shot = decode(readFileSync(out))
  for (let step = 1; ; step *= 2) {
    const px = { ...shot, rgb: Buffer.from(shot.rgb) }
    if (step > 1) for (let y = 55; y < 575; y++) for (let x = 56; x < 576; x++) for (let k = 0; k < 3; k++) {
      const i = (y * px.w + x) * 3 + k
      px.rgb[i] = Math.min(255, Math.round(px.rgb[i] / step) * step)
    }
    const bytes = encode(px)
    writeFileSync(out, bytes)
    if (bytes.length <= 300 * 1024 || step >= 16) { if (step > 1) console.log(`${slug}: picture rounded to steps of ${step}`); break }
  }
  const png = readFileSync(out)
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), kb = Math.round(statSync(out).size / 1024)
  console.log(`${out}  ${w}x${h}  ${kb} KB`)
  if (w !== 1200 || h !== 630 || kb > 300) throw new Error(`${slug}: card must be 1200x630 and <= 300 KB`)
}

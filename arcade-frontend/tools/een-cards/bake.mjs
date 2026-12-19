// Een card bake (docs/art/een.md; plan docs/een-design.md step 2). Reproducible: fixed seeds, no network.
// Draws the 58-frame card atlas, the table tile and the launcher picture with @napi-rs/canvas (Skia), at 4x and
// filtered down. Never part of the game build. How to run: run.sh (sets up the canvas package outside the repo).
//
//   node bake.mjs --font <dir with Cinzel-Black.ttf, Cinzel-Bold.ttf> --wood <dark_wooden_planks_diff_1k.jpg>
//                 [--review <dir>]           review images (sheet, fans, greyscale row) go there, never the repo
//
// Writes arcade-frontend/public/sprites/een/{cards-<hash>.webp, table-<hash>.webp, cards.json} and
// matchmaker-frontend/src/v2/listing/een.webp.
import { createCanvas, loadImage, GlobalFonts, Path2D } from '@napi-rs/canvas'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
// run.sh copies this file next to its canvas package and passes --root (ESM resolves packages from the file's folder)
const ROOT = resolve(arg('--root', resolve(dirname(fileURLToPath(import.meta.url)), '../../..')))
const FE = join(ROOT, 'arcade-frontend')
const FONT = arg('--font'), WOOD = arg('--wood'), REVIEW = arg('--review')
if (!FONT || !WOOD) { console.error('usage: node bake.mjs --font <dir> --wood <jpg> [--review <dir>]'); process.exit(2) }
GlobalFonts.registerFromPath(join(FONT, 'Cinzel-Black.ttf'), 'CinzelBlack')
GlobalFonts.registerFromPath(join(FONT, 'Cinzel-Bold.ttf'), 'CinzelBold')

// ------------------------------------------------------------------------------------------------ the brief's numbers
export const COLORS = { // field, dark (emblem / shade); fixed order garnet, amber, jade, amethyst
  g: { name: 'garnet', field: '#7e2430', dark: '#4e141c', emblem: 'flame' },
  a: { name: 'amber', field: '#c88a2c', dark: '#7e5414', emblem: 'sun' },
  j: { name: 'jade', field: '#2e8a78', dark: '#17544a', emblem: 'leaf' },
  m: { name: 'amethyst', field: '#6c50a6', dark: '#3e2b66', emblem: 'moon' },
}
const ORDER = ['g', 'a', 'j', 'm']
const BONE = '#efe4cc', BONE2 = '#d9c9a6', INK = '#120d0a', BRASS = '#b08a4a', IRON = '#1b1714'
const FW = 136, FH = 204, CW = 132, CH = 200, PAD = 2, R = 10, S = 4 // frame, card, gutter, radius, supersample
const COLS = 15, AW = 2048, AH = 1024

// ------------------------------------------------------------------------------------------------ helpers
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const css = ([r, g, b], a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`
const scale = (h, k) => css(hex(h).map((v) => Math.min(255, v * k)))
const mixc = (a, b, t) => { const x = hex(a), y = hex(b); return css(x.map((v, i) => v + (y[i] - v) * t)) }
const grey = (h, k) => { const [r, g, b] = hex(h); const l = 0.299 * r + 0.587 * g + 0.114 * b; return css([l * k, l * k, l * k]) }
/** The WebP without its ICCP chunk (the encoder adds an sRGB profile; the listing check allows no ICC/EXIF/XMP). */
function stripIcc(buf) {
  const parts = [], hdr = Buffer.from(buf.subarray(0, 12))
  for (let off = 12; off + 8 <= buf.length;) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4), end = off + 8 + size + (size & 1)
    if (id !== 'ICCP') parts.push(Buffer.from(buf.subarray(off, end)))
    if (id === 'VP8X') parts[parts.length - 1][8] &= ~0x20 // the ICC flag
    off = end
  }
  const out = Buffer.concat([hdr, ...parts]); out.writeUInt32LE(out.length - 8, 4)
  return out
}
const sha8 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8)

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
function brass(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  g.addColorStop(0, '#e2c486'); g.addColorStop(0.35, '#b08a4a'); g.addColorStop(0.6, '#7d5c28'); g.addColorStop(1, '#c49c58')
  return g
}

// ------------------------------------------------------------------------------------------------ emblems (unit box)
function emblemPath(kind) {
  const p = new Path2D()
  if (kind === 'flame') { // upright, 3 tongues
    p.moveTo(0, -1)
    p.bezierCurveTo(0.12, -0.62, 0.32, -0.46, 0.3, -0.2)
    p.bezierCurveTo(0.4, -0.36, 0.5, -0.5, 0.52, -0.7)
    p.bezierCurveTo(0.7, -0.38, 0.76, -0.05, 0.72, 0.3)
    p.bezierCurveTo(0.68, 0.76, 0.36, 1, 0, 1)
    p.bezierCurveTo(-0.36, 1, -0.68, 0.76, -0.72, 0.3)
    p.bezierCurveTo(-0.76, -0.05, -0.7, -0.38, -0.52, -0.7)
    p.bezierCurveTo(-0.5, -0.5, -0.4, -0.36, -0.3, -0.2)
    p.bezierCurveTo(-0.32, -0.46, -0.12, -0.62, 0, -1)
    p.closePath()
  } else if (kind === 'sun') { // disc + 8 straight rays
    p.arc(0, 0, 0.46, 0, Math.PI * 2); p.closePath()
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2, w = 0.2
      p.moveTo(Math.cos(a - w) * 0.58, Math.sin(a - w) * 0.58)
      p.lineTo(Math.cos(a) * 1.0, Math.sin(a) * 1.0)
      p.lineTo(Math.cos(a + w) * 0.58, Math.sin(a + w) * 0.58)
      p.closePath()
    }
  } else if (kind === 'leaf') { // lobed oak leaf, tilted 30 degrees
    const pts = [], N = 120, rot = (30 * Math.PI) / 180, k = 0.92
    const T = (x, y) => [k * (x * Math.cos(rot) - y * Math.sin(rot)), k * (x * Math.sin(rot) + y * Math.cos(rot))]
    const w = (t) => { const env = 0.56 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 0.7); return env * (0.58 + 0.42 * Math.pow(Math.abs(Math.cos(Math.PI * (t * 4.5 - 0.25))), 0.6)) }
    for (let i = 0; i <= N; i++) { const t = i / N; pts.push(T(w(t), -1 + 1.72 * t)) }
    for (let i = N; i >= 0; i--) { const t = i / N; pts.push(T(-w(t), -1 + 1.72 * t)) }
    p.moveTo(...pts[0]); for (const q of pts.slice(1)) p.lineTo(...q); p.closePath()
    // the stem
    const s = [T(0.05, 0.68), T(0.045, 1.02), T(-0.045, 1.02), T(-0.05, 0.68)]
    p.moveTo(...s[0]); for (const q of s.slice(1)) p.lineTo(...q); p.closePath()
  } else if (kind === 'moon') { // crescent opening right
    const r1 = 0.92, cx2 = 0.42, r2 = 0.8, d = cx2
    const x = (d * d + r1 * r1 - r2 * r2) / (2 * d), y = Math.sqrt(r1 * r1 - x * x)
    const a1 = Math.atan2(-y, x), a2 = Math.atan2(y, x), b1 = Math.atan2(y, x - cx2), b2 = Math.atan2(-y, x - cx2)
    p.moveTo(x, -y); p.arc(0, 0, r1, a1, a2, true); p.arc(cx2, 0, r2, b1, b2 + Math.PI * 2, false); p.closePath()
  }
  return p
}
const EMBLEM = Object.fromEntries(['flame', 'sun', 'leaf', 'moon'].map((k) => [k, emblemPath(k)]))
function emblemDetail(ctx, kind, color, lw) { // inner lines: flame's inner tongue, leaf midrib; unit space
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  if (kind === 'flame') {
    ctx.beginPath(); ctx.moveTo(0, -0.12); ctx.bezierCurveTo(0.24, 0.16, 0.34, 0.42, 0.3, 0.62)
    ctx.bezierCurveTo(0.26, 0.82, 0.12, 0.88, 0, 0.88); ctx.bezierCurveTo(-0.12, 0.88, -0.26, 0.82, -0.3, 0.62)
    ctx.bezierCurveTo(-0.34, 0.42, -0.24, 0.16, 0, -0.12); ctx.stroke()
  } else if (kind === 'leaf') {
    const rot = (30 * Math.PI) / 180, k = 0.92, T = (x, y) => [k * (x * Math.cos(rot) - y * Math.sin(rot)), k * (x * Math.sin(rot) + y * Math.cos(rot))]
    ctx.beginPath(); ctx.moveTo(...T(0, -0.86)); ctx.lineTo(...T(0, 0.9)); ctx.stroke()
    for (const t of [0.25, 0.47, 0.69]) { const y = -1 + 1.72 * t; ctx.beginPath(); ctx.moveTo(...T(0, y + 0.1)); ctx.lineTo(...T(0.3, y - 0.05)); ctx.moveTo(...T(0, y + 0.1)); ctx.lineTo(...T(-0.3, y - 0.05)); ctx.stroke() }
  }
  ctx.restore()
}
/** An emblem `size` px across at (x, y): style 'index' (bone, dark stroke), 'watermark' (embossed dark), or a colour. */
function emblem(ctx, kind, x, y, size, style, opt = {}) {
  const u = size / 2
  ctx.save(); ctx.translate(x, y); ctx.scale(u, u)
  const p = EMBLEM[kind]
  if (style === 'watermark') {
    ctx.globalAlpha = 0.6; ctx.fillStyle = opt.dark; ctx.fill(p)
    ctx.globalAlpha = 0.28; ctx.lineWidth = 1 / u; ctx.strokeStyle = opt.dark; ctx.translate(0.7 / u, 0.7 / u); ctx.stroke(p)
    ctx.globalAlpha = 0.32; ctx.strokeStyle = BRASS; ctx.translate(-1.4 / u, -1.4 / u); ctx.stroke(p)
    ctx.translate(0.7 / u, 0.7 / u); ctx.globalAlpha = 0.45; emblemDetail(ctx, kind, opt.dark, 2 / u)
  } else if (style === 'index') {
    ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = (opt.stroke ?? 2.4) / u; ctx.stroke(p)
    ctx.fillStyle = BONE; ctx.fill(p); emblemDetail(ctx, kind, INK, 1 / u)
  } else { // coloured (Wild): colour fill, bone rim, dark outside
    ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = 3.2 / u; ctx.stroke(p)
    ctx.strokeStyle = opt.rim ?? BONE; ctx.lineWidth = 1.4 / u; ctx.stroke(p)
    ctx.fillStyle = style; ctx.fill(p); emblemDetail(ctx, kind, opt.detail ?? 'rgba(18,13,10,0.55)', 1.1 / u)
  }
  ctx.restore()
}

// ------------------------------------------------------------------------------------------------ glyphs (Cinzel)
const capRatio = {}
function capOf(family) {
  if (capRatio[family]) return capRatio[family]
  const c = createCanvas(10, 10).getContext('2d'); c.font = `100px ${family}`
  return (capRatio[family] = c.measureText('H').actualBoundingBoxAscent / 100)
}
/** Bone text: dark 2 px stroke outside, soft shadow down-right; `cap` = cap height px, centred on (x, y). */
function glyph(ctx, text, x, y, cap, opt = {}) {
  const fam = opt.family ?? 'CinzelBlack', px = cap / capOf(fam)
  ctx.save(); ctx.font = `${px}px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  const base = y + cap / 2, sw = opt.stroke ?? 2
  ctx.lineJoin = 'round'; ctx.lineWidth = sw * 2
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 2 * S; ctx.shadowOffsetX = 1.4 * S; ctx.shadowOffsetY = 1.4 * S
  ctx.strokeStyle = INK; ctx.strokeText(text, x, base)
  ctx.shadowColor = 'transparent'
  const g = ctx.createLinearGradient(0, base - cap, 0, base)
  g.addColorStop(0, opt.top ?? BONE); g.addColorStop(1, opt.bottom ?? BONE2)
  ctx.fillStyle = g; ctx.fillText(text, x, base)
  if (opt.bar) { // 6 and 9: a short bar under the numeral
    const w = ctx.measureText(text).width * 0.62, t = Math.max(1.6, cap * 0.075), by = base + cap * 0.14
    ctx.lineWidth = sw * 2; ctx.strokeStyle = INK; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x - w / 2, by); ctx.lineTo(x + w / 2, by); ctx.lineWidth = t + sw * 2; ctx.stroke()
    ctx.strokeStyle = BONE2; ctx.lineWidth = t; ctx.stroke()
  }
  ctx.restore()
}

// ------------------------------------------------------------------------------------------------ action symbols
function gauntlet(ctx, x, y, h) { // palm out, fingers up (halt); h = height px
  const k = h / 64
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineJoin = 'round'
  const parts = []
  const fingers = [[-13, -27], [-4.5, -33], [4.5, -31], [13, -25]]
  for (const [fx, top] of fingers) parts.push((c) => rrect(c, fx - 4, top, 8, -4 - top, 4))
  parts.push((c) => { c.beginPath(); c.save(); c.translate(-16, 6); c.rotate(-0.62); rrect(c, -4, -20, 8.5, 22, 4.2); c.restore() })
  parts.push((c) => rrect(c, -17.5, -9, 35, 25, 6))
  parts.push((c) => { c.beginPath(); c.moveTo(-17, 15); c.lineTo(17, 15); c.lineTo(21, 31); c.lineTo(-21, 31); c.closePath() })
  ctx.strokeStyle = INK; ctx.lineWidth = 4 / k * 1
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 2 * S; ctx.shadowOffsetX = 1.4 * S; ctx.shadowOffsetY = 1.4 * S
  for (const f of parts) { f(ctx); ctx.stroke() }
  ctx.shadowColor = 'transparent'
  const g = ctx.createLinearGradient(0, -34, 0, 31); g.addColorStop(0, BONE); g.addColorStop(1, BONE2)
  for (const f of parts) { f(ctx); ctx.fillStyle = g; ctx.fill() }
  // plates and rivets (iron gauntlet)
  ctx.strokeStyle = 'rgba(18,13,10,0.75)'; ctx.lineWidth = 1.3 / k * 1
  for (const [fx, top] of fingers) for (const f of [0.36, 0.66]) { const yy = top + (-4 - top) * f; ctx.beginPath(); ctx.moveTo(fx - 3.4, yy); ctx.lineTo(fx + 3.4, yy); ctx.stroke() }
  ctx.beginPath(); ctx.moveTo(-15, 21); ctx.lineTo(15, 21); ctx.stroke()
  ctx.fillStyle = 'rgba(18,13,10,0.8)'
  for (const rx of [-12, 0, 12]) { ctx.beginPath(); ctx.arc(rx, 26, 1.6, 0, Math.PI * 2); ctx.fill() }
  ctx.restore()
}
function reverseArrows(ctx, x, y, h) { // two forged hooked arrows chasing each other round a circle
  const k = h / 64, r = 21
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineJoin = 'round'
  const arcs = [[(200 * Math.PI) / 180, (338 * Math.PI) / 180], [(20 * Math.PI) / 180, (158 * Math.PI) / 180]]
  const head = (a) => {
    const p = [Math.cos(a) * r, Math.sin(a) * r], d = [-Math.sin(a), Math.cos(a)], n = [Math.cos(a), Math.sin(a)]
    const P = (u, v) => [p[0] + d[0] * u + n[0] * v, p[1] + d[1] * u + n[1] * v]
    const pts = [P(12, 0), P(-3, 10), P(1, 4.5), P(1, -4.5), P(-3, -10)]
    return (c) => { c.beginPath(); c.moveTo(...pts[0]); for (const q of pts.slice(1)) c.lineTo(...q); c.closePath() }
  }
  const tail = (a) => { // a forged flared tail
    const p = [Math.cos(a) * r, Math.sin(a) * r], d = [-Math.sin(a), Math.cos(a)], n = [Math.cos(a), Math.sin(a)]
    const P = (u, v) => [p[0] + d[0] * u + n[0] * v, p[1] + d[1] * u + n[1] * v]
    const pts = [P(2, 4.5), P(-3, 7), P(-1, 0), P(-3, -7), P(2, -4.5)]
    return (c) => { c.beginPath(); c.moveTo(...pts[0]); for (const q of pts.slice(1)) c.lineTo(...q); c.closePath() }
  }
  const shapes = arcs.flatMap(([a0, a1]) => [head(a1), tail(a0)])
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 2 * S; ctx.shadowOffsetX = 1.4 * S; ctx.shadowOffsetY = 1.4 * S
  ctx.strokeStyle = INK
  for (const [a0, a1] of arcs) { ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.lineWidth = 13; ctx.lineCap = 'butt'; ctx.stroke() }
  for (const s of shapes) { s(ctx); ctx.lineWidth = 4; ctx.stroke() }
  ctx.shadowColor = 'transparent'
  const g = ctx.createLinearGradient(0, -30, 0, 30); g.addColorStop(0, BONE); g.addColorStop(1, BONE2)
  for (const [a0, a1] of arcs) { ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.lineWidth = 9; ctx.strokeStyle = g; ctx.stroke() }
  for (const s of shapes) { s(ctx); ctx.fillStyle = g; ctx.fill() }
  ctx.strokeStyle = 'rgba(18,13,10,0.55)'; ctx.lineWidth = 1 // the hammered seam along each band
  for (const [a0, a1] of arcs) { ctx.beginPath(); ctx.arc(0, 0, r, a0 + 0.05, a1 - 0.02); ctx.stroke() }
  ctx.restore()
}

// ------------------------------------------------------------------------------------------------ card surfaces
const LINEN = (() => { // linen grain: fine warp/weft threads, used at <= 4% contrast
  const c = createCanvas(CW * S, CH * S), x = c.getContext('2d'), r = rng(7)
  for (let i = 0; i < CH * S; i += 2) { x.fillStyle = r() < 0.5 ? '#fff' : '#000'; x.globalAlpha = 0.25 + r() * 0.75; x.fillRect(0, i, CW * S, 1) }
  for (let i = 0; i < CW * S; i += 2) { x.fillStyle = r() < 0.5 ? '#fff' : '#000'; x.globalAlpha = 0.25 + r() * 0.75; x.fillRect(i, 0, 1, CH * S) }
  return c
})()
const BRUSHED = (() => { // brushed iron grain for the Wild
  const c = createCanvas(CW * S, CH * S), x = c.getContext('2d'), r = rng(11)
  for (let i = 0; i < 1400; i++) { x.fillStyle = r() < 0.5 ? '#fff' : '#000'; x.globalAlpha = r(); x.fillRect(r() * CW * S - 40, r() * CH * S, 30 + r() * 220, 1) }
  return c
})()
const KNURL = (() => { // engraved diamond knurl for the back
  const c = createCanvas(CW * S, CH * S), x = c.getContext('2d'), step = 7 * S
  x.lineWidth = 1.2 * S
  for (let o = -CH * S; o < CW * S + CH * S; o += step) {
    for (const [col, dx] of [['#000', S * 0.7], ['#fff', 0]]) {
      x.strokeStyle = col; x.beginPath(); x.moveTo(o + dx, 0); x.lineTo(o + dx + CH * S, CH * S); x.moveTo(o + dx, 0); x.lineTo(o + dx - CH * S, CH * S); x.stroke()
    }
  }
  return c
})()

function field(ctx, base, grain, grainAlpha) {
  rrect(ctx, 0, 0, CW, CH, R); ctx.save(); ctx.clip()
  const g = ctx.createRadialGradient(CW / 2, CH * 0.47, 8, CW / 2, CH / 2, CH * 0.62)
  g.addColorStop(0, scale(base, 1.16)); g.addColorStop(0.55, base); g.addColorStop(1, scale(base, 0.8))
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH)
  ctx.save(); ctx.scale(1 / S, 1 / S); ctx.globalAlpha = grainAlpha; ctx.globalCompositeOperation = 'overlay'; ctx.drawImage(grain, 0, 0); ctx.restore()
  ctx.restore()
}
function wear(ctx, seed) { // soft wear at the corners: rubbed lacquer, a few nicks along the edge
  const r = rng(seed)
  rrect(ctx, 0, 0, CW, CH, R); ctx.save(); ctx.clip()
  for (const [cx, cy] of [[0, 0], [CW, 0], [0, CH], [CW, CH]]) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16); g.addColorStop(0, 'rgba(239,228,204,0.16)'); g.addColorStop(1, 'rgba(239,228,204,0)')
    ctx.fillStyle = g; ctx.fillRect(cx - 16, cy - 16, 32, 32)
    for (let i = 0; i < 7; i++) { ctx.fillStyle = `rgba(239,228,204,${0.06 + r() * 0.1})`; ctx.beginPath(); ctx.arc(cx + (cx ? -1 : 1) * r() * 11, cy + (cy ? -1 : 1) * r() * 11, 0.3 + r() * 0.7, 0, 7); ctx.fill() }
  }
  ctx.restore()
}
function gilt(ctx) { // the gilt line 5 px inside the edge, a 1 px darker line outside it, the gilt card edge
  ctx.save()
  rrect(ctx, 0.5, 0.5, CW - 1, CH - 1, R - 0.5); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(176,138,74,0.55)'; ctx.stroke()
  rrect(ctx, 3.5, 3.5, CW - 7, CH - 7, R - 3.5); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(18,13,10,0.45)'; ctx.stroke()
  rrect(ctx, 5, 5, CW - 10, CH - 10, R - 5); ctx.lineWidth = 2; ctx.strokeStyle = brass(ctx, 0, 0, CW, CH); ctx.stroke()
  ctx.restore()
}
function cornerIndex(ctx, draw) { draw(); ctx.save(); ctx.translate(CW, CH); ctx.rotate(Math.PI); draw(); ctx.restore() }

let LOGO // the Nexin logo as an enamel inlay: drawing and colours kept, saturation -15%, black outlines as dark iron
async function logo() {
  if (LOGO) return LOGO
  const img = await loadImage(join(ROOT, 'holdem-frontend/public/nexin-logo.png'))
  const c = createCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0)
  const d = x.getImageData(0, 0, img.width, img.height), p = d.data
  for (let i = 0; i < p.length; i += 4) {
    let [r, g, b] = [p[i], p[i + 1], p[i + 2]]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    if (l < 45) { const t = l / 45; [r, g, b] = [0x14 + t * 20, 0x11 + t * 18, 0x10 + t * 16] } // outlines: dark iron #141110
    else { r = l + (r - l) * 0.85; g = l + (g - l) * 0.85; b = l + (b - l) * 0.85; r *= 0.93; g *= 0.91; b *= 0.86 } // -15% sat, aged
    p[i] = r; p[i + 1] = g; p[i + 2] = b
  }
  x.putImageData(d, 0, 0)
  return (LOGO = c)
}
/** The logo centred in a round aged-brass bezel `d` px across, on a dark enamel ground. */
function bezelLogo(ctx, cx, cy, d, lg, logoW) {
  const r = d / 2
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3 * S; ctx.shadowOffsetX = 1.2 * S; ctx.shadowOffsetY = 1.6 * S
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = brass(ctx, cx - r, cy - r, cx + r, cy + r); ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.beginPath(); ctx.arc(cx, cy, r - 0.6, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(18,13,10,0.7)'; ctx.stroke()
  const ri = r - Math.max(3, d * 0.06)
  ctx.beginPath(); ctx.arc(cx, cy, ri, 0, Math.PI * 2); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(18,13,10,0.8)'; ctx.stroke()
  const eg = ctx.createRadialGradient(cx, cy - ri * 0.3, 2, cx, cy, ri); eg.addColorStop(0, '#2a2420'); eg.addColorStop(1, '#141110')
  ctx.beginPath(); ctx.arc(cx, cy, ri - 0.6, 0, Math.PI * 2); ctx.fillStyle = eg; ctx.fill(); ctx.save(); ctx.clip()
  const w = logoW ?? ri * 1.62, h = (w * lg.height) / lg.width
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(lg, cx - w / 2, cy - h * 0.56, w, h)
  const sh = ctx.createLinearGradient(cx - ri, cy - ri, cx + ri * 0.3, cy + ri * 0.4) // faint enamel sheen
  sh.addColorStop(0, 'rgba(255,248,230,0.10)'); sh.addColorStop(0.5, 'rgba(255,248,230,0.03)'); sh.addColorStop(1, 'rgba(255,248,230,0)')
  ctx.fillStyle = sh; ctx.fillRect(cx - ri, cy - ri, ri * 2, ri * 2)
  ctx.restore(); ctx.restore()
}

// ------------------------------------------------------------------------------------------------ the 58 faces
const VALUES = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D2']
const CAPTION = { S: 'SKIP', R: 'REVERSE', D2: 'DRAW TWO' }
export const WILD_EMBLEM_AT = { g: [36, 46], a: [96, 46], j: [96, 154], m: [36, 154] } // clockwise from top-left
export const EMBLEM_RECT = 26 // the numeral-free square around each emblem on `w` (cards.json emblems)

function colouredFace(ctx, c, v, seed) {
  const C = COLORS[c]
  field(ctx, C.field, LINEN, 0.05); wear(ctx, seed); gilt(ctx)
  emblem(ctx, C.emblem, CW / 2, CH / 2 - 2, 100, 'watermark', { dark: C.dark })
  const action = v in CAPTION
  if (!action) glyph(ctx, v, CW / 2, CH / 2 - 2, 70, { bar: v === '6' || v === '9', stroke: 2.2 })
  else {
    if (v === 'S') gauntlet(ctx, CW / 2, 92, 64)
    if (v === 'R') reverseArrows(ctx, CW / 2, 92, 64)
    if (v === 'D2') glyph(ctx, '+2', CW / 2, 90, 46, { stroke: 2.2 })
    glyph(ctx, CAPTION[v], CW / 2, 140, 10, { family: 'CinzelBold', stroke: 1.5 })
  }
  cornerIndex(ctx, () => {
    if (v === 'S') gauntlet(ctx, 18.5, 20.5, 23)
    else if (v === 'R') reverseArrows(ctx, 18.5, 20.5, 25)
    else if (v === 'D2') glyph(ctx, '+2', 18.5, 20.5, 15, { stroke: 1.5 })
    else glyph(ctx, v, 18.5, 20.5, 22, { bar: v === '6' || v === '9', stroke: 1.6 })
    emblem(ctx, C.emblem, 18.5, 46, 16, 'index', { stroke: 2.2 })
  })
}
function wildFace(ctx, lg, pick, seed) {
  if (!pick) {
    rrect(ctx, 0, 0, CW, CH, R); ctx.save(); ctx.clip()
    const g = ctx.createRadialGradient(CW / 2, CH * 0.47, 8, CW / 2, CH / 2, CH * 0.62)
    g.addColorStop(0, '#2a2420'); g.addColorStop(0.6, IRON); g.addColorStop(1, '#100d0b'); ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH)
    ctx.save(); ctx.scale(1 / S, 1 / S); ctx.globalAlpha = 0.06; ctx.globalCompositeOperation = 'overlay'; ctx.drawImage(BRUSHED, 0, 0); ctx.restore()
    ctx.restore()
  } else field(ctx, COLORS[pick].field, LINEN, 0.05)
  wear(ctx, seed); gilt(ctx)
  bezelLogo(ctx, CW / 2, CH / 2, 84, lg)
  for (const c of ORDER) {
    const [x, y] = WILD_EMBLEM_AT[c], C = COLORS[c]
    if (!pick) emblem(ctx, C.emblem, x, y, 22, C.field)
    else if (c === pick) emblem(ctx, C.emblem, x, y, 33, 'index', { stroke: 3 }) // bone: its own colour would vanish on its field
    else emblem(ctx, C.emblem, x, y, 22, grey(C.field, 0.42), { rim: 'rgba(150,140,125,0.6)', detail: 'rgba(18,13,10,0.4)' })
  }
  glyph(ctx, 'WILD', CW / 2, 181, 11, { family: 'CinzelBold', stroke: 1.5 })
  cornerIndex(ctx, () => { // the four mini emblems as a 2 x 2 block
    ORDER.forEach((c, i) => {
      const x = 11 + (i === 1 || i === 2 ? 11 : 0), y = 12 + (i >= 2 ? 11 : 0), C = COLORS[c]
      if (c === pick) emblem(ctx, C.emblem, x, y, 11.5, 'index', { stroke: 1.8 })
      else emblem(ctx, C.emblem, x, y, 10, pick ? grey(C.field, 0.42) : C.field, { rim: pick ? 'rgba(150,140,125,0.6)' : BONE })
    })
  })
}
function back(ctx, lg) {
  rrect(ctx, 0, 0, CW, CH, R); ctx.save(); ctx.clip()
  const g = ctx.createRadialGradient(CW / 2, CH * 0.45, 8, CW / 2, CH / 2, CH * 0.62)
  g.addColorStop(0, '#231e1b'); g.addColorStop(0.6, '#191513'); g.addColorStop(1, '#0f0c0b'); ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH)
  ctx.save(); ctx.scale(1 / S, 1 / S); ctx.globalAlpha = 0.07; ctx.drawImage(KNURL, 0, 0); ctx.restore()
  ctx.restore()
  // 6 px aged-brass frame
  ctx.save(); rrect(ctx, 0, 0, CW, CH, R); ctx.clip()
  const frame = new Path2D(); frame.rect(-2, -2, CW + 4, CH + 4)
  const inner = new Path2D(); inner.roundRect ? inner.roundRect(6, 6, CW - 12, CH - 12, R - 5) : inner.rect(6, 6, CW - 12, CH - 12)
  frame.addPath(inner); ctx.fillStyle = brass(ctx, 0, 0, CW, CH); ctx.fill(frame, 'evenodd')
  ctx.restore()
  rrect(ctx, 6, 6, CW - 12, CH - 12, R - 5); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(18,13,10,0.8)'; ctx.stroke()
  rrect(ctx, 0.5, 0.5, CW - 1, CH - 1, R - 0.5); ctx.strokeStyle = 'rgba(70,50,20,0.9)'; ctx.stroke()
  rrect(ctx, 10, 10, CW - 20, CH - 20, R - 8); ctx.lineWidth = 1.2; ctx.strokeStyle = brass(ctx, 0, 0, CW, CH); ctx.stroke() // gilt line
  for (const [x, y] of [[3.2, 3.2], [CW - 3.2, 3.2], [3.2, CH - 3.2], [CW - 3.2, CH - 3.2]].map(([x, y]) => [x + (x < CW / 2 ? 2 : -2), y + (y < CH / 2 ? 2 : -2)])) {
    const rg = ctx.createRadialGradient(x - 0.6, y - 0.6, 0.2, x, y, 2.2); rg.addColorStop(0, '#f1dca8'); rg.addColorStop(0.6, '#9a7638'); rg.addColorStop(1, '#3a2a12')
    ctx.beginPath(); ctx.arc(x, y, 2.1, 0, Math.PI * 2); ctx.fillStyle = rg; ctx.fill()
  }
  wear(ctx, 99)
  bezelLogo(ctx, CW / 2, 88, 104, lg, 88)
  glyph(ctx, 'EEN', CW / 2, 160, 15, { family: 'CinzelBold', top: '#e6c67e', bottom: '#d8b46a', stroke: 1.6 })
}

// ------------------------------------------------------------------------------------------------ atlas
export function frameKeys() {
  const out = []
  ORDER.forEach((c, row) => { VALUES.forEach((v, col) => out.push([`${c}${v}`, col, row])); out.push([`w_${c}`, 13, row]) })
  out.push(['w', 0, 4], ['back', 1, 4])
  return out
}
async function cardCanvas(key) {
  const c = createCanvas(CW * S, CH * S), ctx = c.getContext('2d'); ctx.scale(S, S)
  const lg = await logo(), seed = [...key].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7)
  if (key === 'back') back(ctx, lg)
  else if (key === 'w') wildFace(ctx, lg, null, seed)
  else if (key.startsWith('w_')) wildFace(ctx, lg, key[2], seed)
  else colouredFace(ctx, key[0], key.slice(1), seed)
  // filter down 4x in two halvings (no aliasing)
  let src = c
  for (const k of [2, 1]) { const d = createCanvas(CW * k, CH * k), x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, CW * k, CH * k); src = d }
  return src
}

// ------------------------------------------------------------------------------------------------ table
const lstar = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; const Y = 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y }
async function table() {
  const img = await loadImage(WOOD), N = 1024
  const c = createCanvas(N, N), x = c.getContext('2d'); x.drawImage(img, 0, 0, N, N)
  const d = x.getImageData(0, 0, N, N), p = d.data
  let mean = [0, 0, 0]; for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += p[i + k]
  mean = mean.map((v) => v / (N * N))
  const grade = (gain, contrast) => (v, k) => { const warm = [1.1, 0.98, 0.78][k]; return Math.max(0, (mean[k] + (v - mean[k]) * contrast) * gain * warm) }
  let gain = 0.6, out
  for (let it = 0; it < 12; it++) { // oiled: darker, warmer, grain contrast down; table average L* 21
    const gr = grade(gain, 0.72); let L = 0, n = 0
    for (let i = 0; i < p.length; i += 4 * 97) { L += lstar(gr(p[i], 0), gr(p[i + 1], 1), gr(p[i + 2], 2)); n++ }
    out = L / n; gain *= Math.pow(21 / out, 0.9)
  }
  const gr = grade(gain, 0.72)
  for (let i = 0; i < p.length; i += 4) for (let k = 0; k < 3; k++) p[i + k] = gr(p[i + k], k)
  x.putImageData(d, 0, 0)
  return { canvas: c, L: out }
}

// ------------------------------------------------------------------------------------------------ review + launcher
function vignette(ctx, w, h) { // screen-space, centre 100%, corners ~60%, warm centre
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2)
  g.addColorStop(0, 'rgba(255,190,110,0.06)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(8,4,2,0.4)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
}
function tableFill(ctx, tbl, w, h, px = 1) {
  ctx.save(); ctx.scale(px, px); ctx.fillStyle = ctx.createPattern(tbl, 'repeat'); ctx.fillRect(0, 0, w / px, h / px); ctx.restore()
}
function drawCard(ctx, img, x, y, h, rot = 0, dim = 1) { // a card centred at (x, y), h px tall, with contact shadow
  const w = (h * CW) / CH
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot)
  ctx.save(); ctx.translate(0.015 * h, 0.015 * h); ctx.filter = `blur(${Math.max(1, h * 0.012)}px)`; ctx.globalAlpha = 0.32
  rrect(ctx, -w / 2, -h / 2, w, h, (R * h) / CH); ctx.fillStyle = '#000'; ctx.fill(); ctx.restore()
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, -w / 2, -h / 2, w, h)
  if (dim < 1) { ctx.globalAlpha = 1 - dim; rrect(ctx, -w / 2, -h / 2, w, h, (R * h) / CH); ctx.fillStyle = '#000'; ctx.fill() }
  ctx.restore()
}
function fan(ctx, imgs, cx, by, h, spread, raised = () => false) { // a hand fanned along the bottom
  const n = imgs.length, w = (h * CW) / CH, step = Math.min(w * 0.62, spread / Math.max(1, n - 1))
  imgs.forEach((im, i) => {
    const t = i - (n - 1) / 2, up = raised(i)
    drawCard(ctx, im, cx + t * step, by - h / 2 - (up ? h * 0.15 : 0) + Math.abs(t) * 0.6, h, t * 0.012, up ? 1 : 0.6)
  })
}

async function main() {
  const atlas = createCanvas(AW, AH), actx = atlas.getContext('2d')
  const frames = {}, imgs = {}
  for (const [key, col, row] of frameKeys()) {
    const im = await cardCanvas(key); imgs[key] = im
    const x = col * FW, y = row * FH
    actx.drawImage(im, x + PAD, y + PAD)
    frames[key] = { x, y, w: FW, h: FH }
  }
  const emblems = Object.fromEntries(ORDER.map((c) => {
    const [ex, ey] = WILD_EMBLEM_AT[c]; return [c, { x: PAD + ex - EMBLEM_RECT / 2, y: 4 * FH + PAD + ey - EMBLEM_RECT / 2, w: EMBLEM_RECT, h: EMBLEM_RECT }]
  }))
  const atlasBuf = stripIcc(atlas.encodeSync('webp', 92))
  const tbl = await table(), tableBuf = stripIcc(tbl.canvas.encodeSync('webp', 88))
  const dir = join(FE, 'public/sprites/een'); mkdirSync(dir, { recursive: true })
  for (const f of readdirSync(dir)) if (/^(cards|table)-[0-9a-f]{8}\.webp$/.test(f)) rmSync(join(dir, f))
  const cardsName = `cards-${sha8(atlasBuf)}.webp`, tableName = `table-${sha8(tableBuf)}.webp`
  writeFileSync(join(dir, cardsName), atlasBuf); writeFileSync(join(dir, tableName), tableBuf)
  writeFileSync(join(dir, 'cards.json'), JSON.stringify({
    image: cardsName, width: AW, height: AH, card: { w: CW, h: CH, pad: PAD, radius: R }, frames, emblems,
    table: { image: tableName, size: 1024 }, colors: Object.fromEntries(ORDER.map((c) => [c, { name: COLORS[c].name, field: COLORS[c].field }])),
  }, null, 1) + '\n')
  console.log(`atlas ${cardsName} ${atlasBuf.length} B, table ${tableName} ${tableBuf.length} B (L* ${tbl.L.toFixed(1)}), ${Object.keys(frames).length} frames`)

  // launcher picture: three cards fanned ~15 degrees on the oak, camera 55 degrees above, EEN! below
  const L = createCanvas(1024, 1024), lx = L.getContext('2d')
  tableFill(lx, tbl.canvas, 1024, 1024, 1.6)
  lx.save(); lx.translate(512, 470); lx.scale(1, 0.84)
  drawCard(lx, imgs.back, 420, 150, 330, 0.5, 0.92)
  drawCard(lx, imgs.jR, -205, 20, 390, -0.3)
  drawCard(lx, imgs.w, -30, -20, 390, -0.04)
  drawCard(lx, imgs.a1, 195, 15, 390, 0.26)
  lx.restore()
  vignette(lx, 1024, 1024); vignette(lx, 1024, 1024)
  glyph(lx, 'EEN!', 512, 900, 112, { family: 'CinzelBlack', top: '#e0b553', bottom: '#a87a26', stroke: 12 })
  const small = createCanvas(256, 256), sx = small.getContext('2d')
  let src = L; for (const k of [512, 256]) { const d = createCanvas(k, k), x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, k, k); src = d }
  sx.drawImage(src, 0, 0)
  let q = 94, lbuf
  do { lbuf = stripIcc(small.encodeSync('webp', q)); q -= 4 } while (lbuf.length > 38 * 1024 && q > 40)
  writeFileSync(join(ROOT, 'matchmaker-frontend/src/v2/listing/een.webp'), lbuf)
  console.log(`launcher een.webp ${lbuf.length} B (q ${q + 4})`)

  if (!REVIEW) return
  mkdirSync(REVIEW, { recursive: true })
  const save = (c, name) => { writeFileSync(join(REVIEW, name), c.encodeSync('png')); console.log('review', join(REVIEW, name)) }
  // (5) the full sheet at 1:1 on the table
  const sheet = createCanvas(2100, 1080), sh = sheet.getContext('2d'); tableFill(sh, tbl.canvas, 2100, 1080); vignette(sh, 2100, 1080)
  sh.drawImage(atlas, 30, 30); save(sheet, 'een-sheet.png')
  // (1-4) a 1920 x 1080 table: 7-card hand, discard with w_j, draw pile, three opponent fans
  const T = createCanvas(1920, 1080), tx = T.getContext('2d'); tableFill(tx, tbl.canvas, 1920, 1080)
  const hand = ['g7', 'aS', 'j2', 'mR', 'w', 'aD2', 'g9'].map((k) => imgs[k])
  fan(tx, hand, 960, 1050, 204, 640, (i) => [0, 1, 4, 6].includes(i))
  for (let i = 0; i < 4; i++) drawCard(tx, imgs.back, 860 - i, 500 - i, 170)
  ;[['a3', -0.1], ['aR', 0.08], ['j3', -0.04], ['w_j', 0.06]].forEach(([k, r]) => drawCard(tx, imgs[k], 1060, 500, 170, r))
  const opp = (cx, cy, rot, n) => { tx.save(); tx.translate(cx, cy); tx.rotate(rot); fan(tx, Array(n).fill(imgs.back), 0, 60, 90, 260, () => true); tx.restore() }
  opp(960, 150, Math.PI, 7); opp(150, 520, Math.PI / 2, 12); opp(1770, 520, -Math.PI / 2, 4)
  vignette(tx, 1920, 1080); save(T, 'een-table.png')
  // 25-card hand
  const T2 = createCanvas(1920, 600), t2 = T2.getContext('2d'); tableFill(t2, tbl.canvas, 1920, 600)
  const keys = frameKeys().map(([k]) => k).filter((k) => k !== 'back' && !k.startsWith('w_'))
  fan(t2, Array.from({ length: 25 }, (_, i) => imgs[keys[(i * 7) % keys.length]]), 960, 580, 204, 1500, (i) => i % 3 === 0)
  vignette(t2, 1920, 600); save(T2, 'een-hand25.png')
  // (6) the four 7s and Skips, colour and greyscale
  const row = createCanvas(1220, 900), rx = row.getContext('2d'); tableFill(rx, tbl.canvas, 1220, 900)
  ORDER.forEach((c, i) => { rx.drawImage(imgs[`${c}7`], 20 + i * 150, 30); rx.drawImage(imgs[`${c}S`], 620 + i * 150, 30) })
  const gd = rx.getImageData(0, 0, 1220, 260), gp = gd.data
  for (let i = 0; i < gp.length; i += 4) { const l = 0.2126 * gp[i] + 0.7152 * gp[i + 1] + 0.0722 * gp[i + 2]; gp[i] = gp[i + 1] = gp[i + 2] = l }
  rx.putImageData(gd, 0, 260)
  ORDER.forEach((c, i) => { rx.drawImage(imgs[`w_${c}`], 20 + i * 150, 520) }); rx.drawImage(imgs.w, 620, 520); rx.drawImage(imgs.back, 770, 520)
  // small sizes: a 56 px back, 96 px hand cards
  ;['back', 'g6', 'm9', 'jR'].forEach((k, i) => drawCard(rx, imgs[k], 960 + i * 70, 800, i ? 96 : 56))
  save(row, 'een-colours.png')
  const up = createCanvas(512, 256), ux = up.getContext('2d'); ux.drawImage(small, 0, 0); ux.drawImage(small, 300, 80, 96, 96); save(up, 'een-launcher.png')
}
main().catch((e) => { console.error(e); process.exit(1) })

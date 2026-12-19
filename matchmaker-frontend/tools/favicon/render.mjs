#!/usr/bin/env node
// Renders the Nexin logo favicons (feedback 31da33db, docs/feedback-2026-12-19.md step 1): the header's red #E8000E
// square with a white bold N, drawn as one polygon (no font, no text). Writes favicon.svg, favicon-32.png and
// apple-touch-icon.png (180 px) into matchmaker-frontend/public and arcade-frontend/public. Node only (zlib), no deps.
// Run once after changing the shape and commit the files: node matchmaker-frontend/tools/favicon/render.mjs
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const RED = [0xe8, 0x00, 0x0e], WHITE = [0xff, 0xff, 0xff]
const BOX = 32, RADIUS = 3 // the header logo: 32 px square, small rounded corners
// a bold N in the 32-unit box: left stem, diagonal (a parallel band from the top-left to the bottom-right), right stem
const N = [[8, 25], [8, 7], [13, 7], [19, 16.8], [19, 7], [24, 7], [24, 25], [19, 25], [13, 15.2], [13, 25]]

function inPoly(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function inRoundRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), BOX - r), cy = Math.min(Math.max(y, r), BOX - r)
  return x >= 0 && y >= 0 && x <= BOX && y <= BOX && (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
function chunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

/** RGBA PNG of the logo at `size` px, 4x4 supersampled. `radius` 0 = full square (iOS rounds the touch icon itself). */
function png(size, radius) {
  const SS = 4, raw = Buffer.alloc(size * (size * 4 + 1))
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0 // filter: none
    for (let px = 0; px < size; px++) {
      let red = 0, white = 0
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = ((px + (sx + 0.5) / SS) / size) * BOX, y = ((py + (sy + 0.5) / SS) / size) * BOX
        if (!inRoundRect(x, y, radius)) continue
        if (inPoly(x, y, N)) white++; else red++
      }
      const a = (red + white) / (SS * SS), o = py * (size * 4 + 1) + 1 + px * 4
      for (let c = 0; c < 3; c++) raw[o + c] = red + white ? Math.round((RED[c] * red + WHITE[c] * white) / (red + white)) : 0
      raw[o + 3] = Math.round(a * 255)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BOX} ${BOX}">` +
  `<rect width="${BOX}" height="${BOX}" rx="${RADIUS}" fill="#E8000E"/>` +
  `<path d="M${N.map((p) => p.join(' ')).join('L')}Z" fill="#fff"/></svg>\n`

const repo = join(fileURLToPath(new URL('.', import.meta.url)), '../../..')
for (const app of ['matchmaker-frontend', 'arcade-frontend']) {
  const dir = join(repo, app, 'public')
  writeFileSync(join(dir, 'favicon.svg'), svg)
  writeFileSync(join(dir, 'favicon-32.png'), png(32, RADIUS))
  writeFileSync(join(dir, 'apple-touch-icon.png'), png(180, 0))
  console.log('wrote', dir)
}

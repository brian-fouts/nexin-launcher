// Shroom World's look (owner: "it's not about candy, it's about doing drugs. everything should be psychedelic"; art
// direction from the owner's reference shots, ~/nexin-art-refs/shroom-world: a bright blurry rainbow patchwork all
// around, dark glittering purple paths with a raised glowing edge, giant spotted mushrooms, carnival jesters). Our own
// take: the patchwork drifts and turns through the colours, the world breathes, the pickups are glowing mushrooms.

/** The world's hue shift (degrees) at `now` ms: one full trip round the colour wheel every 24 s. */
export const tripHue = (now: number) => ((now / 24000) * 360) % 360;

/** How much the world breathes at `now` ms (a scale around 1), deeper the higher you are (trip 0..100). Sober (trip 0)
 *  it holds still: exactly 1 (D13, feedback aa1da580: the camera trips only after you eat a shroom). */
export function breathe(now: number, trip = 0): number {
  if (!(trip > 0)) return 1;
  return 1 + (0.006 + 0.018 * Math.min(1, trip / 100)) * Math.sin(now / 900);
}

/** The vortex's rainbow stops at `now` (hsl strings), shifted round the wheel. */
export function vortexStops(now: number, n = 7): string[] {
  const h0 = tripHue(now) * 2;
  return Array.from({ length: n }, (_, i) => `hsl(${Math.round((h0 + (i * 360) / (n - 1)) % 360)}, 85%, ${i % 2 ? 22 : 34}%)`);
}

/** Fills `rect` (world units) with the swirling void: a turning rainbow, pulsing rings from the middle of the view. */
export function drawVortex(g2: CanvasRenderingContext2D, rect: [number, number, number, number], now: number) {
  const [x0, y0, x1, y1] = rect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2;
  const turn = (now / 9000) % (Math.PI * 2);
  const cg = g2.createConicGradient(turn, cx, cy);
  vortexStops(now).forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
  g2.fillStyle = cg;
  g2.fillRect(x0, y0, x1 - x0, y1 - y0);
  // rings breathing outward
  const ring = R / 7, off = ((now / 60) % ring);
  g2.lineWidth = ring * 0.35;
  for (let r = off; r < R; r += ring) {
    g2.strokeStyle = `hsla(${Math.round((tripHue(now) * 3 + r) % 360)}, 90%, 60%, ${0.16 * (1 - r / R)})`;
    g2.beginPath(); g2.arc(cx, cy, r, 0, Math.PI * 2); g2.stroke();
  }
}

/** A glowing magic mushroom (pickup) at x, y; `golden` is the +1 continue one. */
export function drawShroom(g2: CanvasRenderingContext2D, x: number, y: number, now: number, seed: number, golden = false) {
  const bob = Math.sin(now / 400 + seed) * 1.5;
  const hue = golden ? 48 : (tripHue(now) * 4 + seed * 47) % 360;
  g2.save();
  g2.translate(x, y + bob);
  g2.shadowColor = `hsl(${hue}, 100%, 65%)`; g2.shadowBlur = 12;
  g2.fillStyle = "#f4ead8"; // stem
  g2.beginPath(); g2.moveTo(-3, 8); g2.quadraticCurveTo(-4, 1, -2.5, -1); g2.lineTo(2.5, -1); g2.quadraticCurveTo(4, 1, 3, 8); g2.closePath(); g2.fill();
  g2.fillStyle = `hsl(${hue}, 90%, ${golden ? 55 : 58}%)`; // cap
  g2.beginPath(); g2.ellipse(0, -2, 9, 7, 0, Math.PI, 0); g2.closePath(); g2.fill();
  g2.shadowBlur = 0;
  g2.fillStyle = "rgba(255,255,255,.85)"; // spots
  for (const [sx, sy, r] of [[-4.5, -4, 1.6], [1, -6.5, 1.4], [4.8, -3.2, 1.2]]) { g2.beginPath(); g2.arc(sx, sy, r, 0, Math.PI * 2); g2.fill(); }
  g2.restore();
}

/** Harlequin patchwork colours (the rainbow under everything). */
export const PATCH = ["#ff3b3b", "#ff9f1c", "#ffe14d", "#3ddc84", "#2f80ff", "#a64dff", "#ff4fb8"];

let patchCache: HTMLCanvasElement | null = null;
/** A seamless tile of blurred harlequin diamonds (built once). */
export function patchworkTile(size = 256): HTMLCanvasElement {
  if (patchCache) return patchCache;
  const raw = document.createElement("canvas");
  raw.width = raw.height = size * 3;
  const g = raw.getContext("2d")!;
  const d = size / 4; // diamonds per tile edge: 4
  for (let i = -1; i <= 13; i++) for (let j = -2; j <= 26; j++) { // covers the whole 3x3 sheet
    const cx = i * d + (j % 2 ? d / 2 : 0), cy = j * d / 2;
    const ii = ((i % 4) + 4) % 4, jj = ((j % 8) + 8) % 8; // the colours repeat with the tile: no seams
    g.fillStyle = PATCH[(ii * 3 + jj * 5) % PATCH.length];
    g.beginPath(); g.moveTo(cx, cy - d / 2); g.lineTo(cx + d / 2, cy); g.lineTo(cx, cy + d / 2); g.lineTo(cx - d / 2, cy); g.closePath(); g.fill();
  }
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const o = out.getContext("2d")!;
  o.filter = "blur(18px) saturate(1.3)"; // soft and dreamy, like it's seen through the trip
  o.drawImage(raw, -size, -size); // the middle of a 3x3 sheet: blurred edges wrap seamlessly
  patchCache = out;
  return out;
}

/** The hue-rotate colour matrix (Filter Effects spec, the CSS `hue-rotate()` filter), row-major 3x3 for `deg`. */
export function hueMatrix(deg: number): number[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

/** Hue steps of the pre-baked patchwork (the world turns through them; neighbours crossfade): 36 x 10 degrees. */
export const HUE_STEP = 10, HUE_TILES = 360 / HUE_STEP;
/** The hue tiles (each the blurred base, hue-rotated by i x HUE_STEP; 256x256, 36 = 9.4 MB at most) and their patterns. */
const hueTiles: (HTMLCanvasElement | null)[] = new Array(HUE_TILES).fill(null);
const huePats: (CanvasPattern | null)[] = new Array(HUE_TILES).fill(null);
let patCtx: CanvasRenderingContext2D | null = null; // the context the patterns were made for
let basePx: Uint8ClampedArray | null = null; // the blurred base tile's pixels (dropped once every tile is baked)
let patM: DOMMatrix | null = null; // the patterns' drift, updated in place every frame
let built = 0; // tiles baked so far (all HUE_TILES: done)
/** How many hue tiles are baked (tests: bounded by HUE_TILES). */
export const hueTilesBuilt = () => built;

/** Bakes hue tile `i` from the already-blurred base (pixel colour matrix, no canvas filter, no re-blur). */
function bakeHueTile(i: number): void {
  const base = patchworkTile(), n = base.width;
  if (!basePx) basePx = base.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, n, n).data;
  const cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!;
  const img = g.createImageData(n, n), d = img.data, src = basePx, m = hueMatrix(i * HUE_STEP);
  for (let k = 0; k < d.length; k += 4) {
    const r = src[k], gg = src[k + 1], b = src[k + 2];
    d[k] = m[0] * r + m[1] * gg + m[2] * b; d[k + 1] = m[3] * r + m[4] * gg + m[5] * b; d[k + 2] = m[6] * r + m[7] * gg + m[8] * b;
    d[k + 3] = src[k + 3];
  }
  g.putImageData(img, 0, 0);
  hueTiles[i] = cv;
  if (++built === HUE_TILES) basePx = null;
}

/** The pattern for hue tile `i` on `g2` (made once per tile). */
function huePattern(g2: CanvasRenderingContext2D, i: number): CanvasPattern | null {
  if (patCtx !== g2) { huePats.fill(null); patCtx = g2; }
  return (huePats[i] ??= hueTiles[i] ? g2.createPattern(hueTiles[i]!, "repeat") : null);
}

/** Fills `rect` (world units) with the drifting, colour-turning patchwork: the pre-baked hue tile of the moment,
 *  crossfaded into the next one (no canvas filter per frame: Chrome ran `hue-rotate` over the whole screen on the CPU).
 *  Bakes at most one missing tile a frame (the one needed now first, then the next ones round the wheel). */
export function drawPatchwork(g2: CanvasRenderingContext2D, rect: [number, number, number, number], now: number) {
  const [x0, y0, x1, y1] = rect;
  const h = tripHue(now) / HUE_STEP, i = Math.floor(h) % HUE_TILES, j = (i + 1) % HUE_TILES, mix = h - Math.floor(h);
  let b = hueTiles[i] ? -1 : i;
  for (let k = 1; b < 0 && built < HUE_TILES && k < HUE_TILES; k++) if (!hueTiles[(i + k) % HUE_TILES]) b = (i + k) % HUE_TILES;
  if (b >= 0) { bakeHueTile(b); huePattern(g2, b); } // its pattern too, made with the bake (never later in a frame)
  const t = now / 1000, a = (Math.sin(t / 13) * 4 * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  patM ??= new DOMMatrix();
  patM.a = ca; patM.b = sa; patM.c = -sa; patM.d = ca; patM.e = Math.sin(t / 7) * 40 + t * 6; patM.f = Math.cos(t / 9) * 40; // translate, then rotate
  const p0 = huePattern(g2, i);
  if (!p0) return;
  p0.setTransform(patM);
  g2.fillStyle = p0;
  g2.fillRect(x0, y0, x1 - x0, y1 - y0);
  const p1 = mix > 0.02 ? huePattern(g2, j) : null;
  if (p1) {
    p1.setTransform(patM);
    const ga = g2.globalAlpha;
    g2.globalAlpha = ga * mix; g2.fillStyle = p1;
    g2.fillRect(x0, y0, x1 - x0, y1 - y0);
    g2.globalAlpha = ga;
  }
}

/** Where giant mushrooms grow: void tiles (the map's, and a `margin` of tiles all round it) at least `gap` tiles from any
 *  path, thinned to about one in `every`. Columns/rows can be negative (in the margin). */
export function mushroomSpots(map: string[], gap = 2, every = 23, margin = 0): { col: number; row: number; big: number; teal: boolean }[] {
  const out: { col: number; row: number; big: number; teal: boolean }[] = [];
  const open = (c: number, r: number) => map[r]?.[c] !== undefined && map[r][c] !== "#";
  for (let r = -margin; r < map.length + margin; r++) for (let c = -margin; c < map[0].length + margin; c++) {
    if (open(c, r)) continue;
    const h = ((c * 73856093) ^ (r * 19349663)) >>> 0;
    if (h % every) continue;
    let near = false;
    for (let dr = -gap; dr <= gap && !near; dr++) for (let dc = -gap; dc <= gap && !near; dc++) near = open(c + dc, r + dr);
    if (!near) out.push({ col: c, row: r, big: 1.6 + (h % 7) / 4, teal: (h >> 3) % 3 !== 0 });
  }
  return out;
}

/** Paints a giant spotted mushroom (scenery) standing at x, y (its foot), `size` x a tile, as vectors with gradients (the
 *  sprite bake for drawGiantShroom). */
export function paintGiantShroom(g: CanvasRenderingContext2D, x: number, y: number, T: number, size: number, teal: boolean) {
  const w = T * size, capH = w * 0.55;
  g.save();
  g.fillStyle = "rgba(20,0,30,.35)"; // shadow
  g.beginPath(); g.ellipse(x + w * 0.12, y + 2, w * 0.45, w * 0.16, 0, 0, Math.PI * 2); g.fill();
  const stem = g.createLinearGradient(x - w * 0.12, 0, x + w * 0.12, 0);
  stem.addColorStop(0, "#c9c3b2"); stem.addColorStop(0.5, "#f2eee2"); stem.addColorStop(1, "#a9a291");
  g.fillStyle = stem;
  g.beginPath(); g.moveTo(x - w * 0.13, y); g.quadraticCurveTo(x - w * 0.08, y - capH * 0.6, x - w * 0.1, y - capH * 1.05);
  g.lineTo(x + w * 0.1, y - capH * 1.05); g.quadraticCurveTo(x + w * 0.08, y - capH * 0.6, x + w * 0.13, y); g.closePath(); g.fill();
  const cy = y - capH * 1.05;
  const cap = g.createRadialGradient(x - w * 0.12, cy - capH * 0.45, w * 0.05, x, cy - capH * 0.2, w * 0.55);
  if (teal) { cap.addColorStop(0, "#9ff6ff"); cap.addColorStop(0.55, "#2fb3c6"); cap.addColorStop(1, "#0d4f63"); }
  else { cap.addColorStop(0, "#ffc27a"); cap.addColorStop(0.55, "#d9622b"); cap.addColorStop(1, "#6b2410"); }
  g.fillStyle = cap;
  g.beginPath(); g.ellipse(x, cy, w * 0.5, capH * 0.75, 0, Math.PI, 0); g.quadraticCurveTo(x, cy + capH * 0.25, x - w * 0.5, cy); g.fill();
  g.fillStyle = teal ? "rgba(10,40,60,.45)" : "rgba(255,235,200,.75)"; // spots
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (0.12 + 0.76 * ((k * 0.37) % 1)), rr = 0.25 + 0.6 * ((k * 0.61) % 1);
    g.beginPath(); g.ellipse(x - Math.cos(a) * w * 0.42 * rr, cy - Math.sin(a) * capH * 0.62 * rr, w * 0.05, w * 0.035, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** Giant mushroom sprites: one per (size, teal) at the current pixel scale (mushroomSpots makes 7 sizes x 2 = 14). */
export const MAX_SHROOM_SPRITES = 16;
const sprites = new Map<number, { cv: HTMLCanvasElement; ox: number; oy: number; w: number; h: number }>();
let spriteScale = 0, spriteT = 0;
/** How many giant mushroom sprites are cached (tests: bounded by MAX_SHROOM_SPRITES). */
export const shroomSpritesCached = () => sprites.size;

/** A giant spotted mushroom (scenery) standing at x, y (its foot), `size` x a tile: a cached sprite drawn with drawImage
 *  (baked once per size and colour at `px` screen pixels per world unit; no gradients per frame). */
export function drawGiantShroom(g: CanvasRenderingContext2D, x: number, y: number, T: number, size: number, teal: boolean, px = 1) {
  const q = Math.max(0.25, Math.ceil(px * 4) / 4); // the pixel scale, quantized (a resize re-bakes, breathing doesn't)
  if (q !== spriteScale || T !== spriteT) { sprites.clear(); spriteScale = q; spriteT = T; }
  const key = Math.round(size * 4) * 2 + (teal ? 1 : 0);
  let sp = sprites.get(key);
  if (!sp) {
    if (sprites.size >= MAX_SHROOM_SPRITES) sprites.clear();
    const w = T * size, ox = -0.56 * w, oy = -1.04 * w, sw = 1.18 * w, sh = 1.22 * w + 4; // cap top to shadow foot
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(sw * q); cv.height = Math.ceil(sh * q);
    const sg = cv.getContext("2d")!;
    sg.scale(q, q);
    paintGiantShroom(sg, -ox, -oy, T, size, teal);
    sp = { cv, ox, oy, w: cv.width / q, h: cv.height / q };
    sprites.set(key, sp);
  }
  g.drawImage(sp.cv, x + sp.ox, y + sp.oy, sp.w, sp.h);
}

/** Shroom World's trip for a frame into `out` (worldMatrix's trip): about the view's centre, breathing deeper and
 *  swaying wider with `trip` shrooms eaten, plus a slow roll while tripping. Sober (trip 0) it is the identity: no
 *  offset, roll 0, scale 1 (D13, feedback aa1da580: a still camera until you eat a shroom). */
export function tripFrame(out: { cx: number; cy: number; dx: number; dy: number; k: number; rot: number },
  view: readonly [number, number, number, number], now: number, trip: number) {
  const sway = tripSway(now, trip);
  out.cx = (view[0] + view[2]) / 2; out.cy = (view[1] + view[3]) / 2; out.k = breathe(now, trip * 20);
  out.dx = sway.dx; out.dy = sway.dy; out.rot = trip > 0 ? 0.006 * Math.sin(now / 1700) + sway.rot : 0;
  return out;
}

/** The trip's camera sway (owner: "the camera starts moving around. you can still see your character, but the ground
 *  starts moving from under your cursor. the more you trip, the more it moves and faster"): world-unit drift and a
 *  slight roll for `trip` shrooms eaten (0..5), never more than `cap` units so your character stays on screen. */
/** The sober sway: one shared frozen zero, so a sober frame allocates nothing (CTO E4). */
export const NO_SWAY: Readonly<{ dx: number; dy: number; rot: number }> = Object.freeze({ dx: 0, dy: 0, rot: 0 });
export function tripSway(now: number, trip: number, cap = 140): Readonly<{ dx: number; dy: number; rot: number }> {
  const k = Math.max(0, Math.min(1, trip / 5));
  if (k === 0) return NO_SWAY;
  const amp = Math.min(cap, 22 + 150 * k * k), w = (0.35 + 1.4 * k) / 1000; // wider and faster with every shroom
  return {
    dx: amp * Math.sin(now * w * 1.3) * Math.cos(now * w * 0.37),
    dy: amp * 0.75 * Math.cos(now * w * 0.9),
    rot: 0.09 * k * Math.sin(now * w * 0.7),
  };
}

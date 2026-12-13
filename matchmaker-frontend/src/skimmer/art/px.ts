// Skimmer Skirmish art (docs/art/skimmer-skirmish.md, step 9): the pixel toolkit every generator in this folder uses.
// Everything is rendered per pixel into float RGBA buffers at load (no DOM, so vitest can test it), then packed into
// canvases once (atlas.ts). Self-contained on purpose: matchmaker-frontend/src/skimmer/art is a byte copy for the
// Menagerie (scripts/tests/test_shared_art.sh).

/** A float RGBA image, straight (not premultiplied) alpha, 0..1, row-major. */
export interface Img { w: number; h: number; d: Float32Array }
export type RGB = [number, number, number];

export const img = (w: number, h: number): Img => ({ w, h, d: new Float32Array(w * h * 4) });

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (e0: number, e1: number, x: number) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
/** 1 inside, 0 outside a signed distance (negative inside), anti-aliased over one pixel. */
export const cover = (sd: number, aa = 1) => clamp(0.5 - sd / aa);

export function hex(c: string): RGB {
  const n = parseInt(c.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export const mixc = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const scalec = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

/** The fixed key light (upper left, toward the viewer), the half vector for a top-down viewer, the cool rim. */
const LN = Math.hypot(-0.55, -0.62, 0.56);
export const LIGHT: [number, number, number] = [-0.55 / LN, -0.62 / LN, 0.56 / LN];
const HN = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
export const HALF: [number, number, number] = [LIGHT[0] / HN, LIGHT[1] / HN, (LIGHT[2] + 1) / HN];
export const RIM: RGB = hex("#9fd4ff");

/** A stable hash of two ints and a seed, 0..1. */
export function hash(x: number, y: number, s = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, smooth, periodic with period p (lattice cells) when p > 0: tiles seamlessly. */
export function vnoise(x: number, y: number, s = 0, p = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (i: number) => (p > 0 ? ((i % p) + p) % p : i);
  const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise, 0..1-ish; periodic over p lattice cells at the base octave (each octave doubles it). */
export function fbm(x: number, y: number, oct: number, s = 0, p = 0): number {
  let sum = 0, amp = 0.5, tot = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(x * f, y * f, s + i * 17, p > 0 ? p * f : 0);
    tot += amp; amp *= 0.5; f *= 2;
  }
  return sum / tot;
}

/** A small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Writes colour + alpha into a pixel, compositing over what is there (straight alpha). */
export function put(o: Img, x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (a <= 0 || x < 0 || y < 0 || x >= o.w || y >= o.h) return;
  const i = (y * o.w + x) * 4, d = o.d;
  const da = d[i + 3], oa = a + da * (1 - a);
  if (oa <= 0) return;
  const k = a / oa, j = 1 - k;
  d[i] = r * k + d[i] * j; d[i + 1] = g * k + d[i + 1] * j; d[i + 2] = b * k + d[i + 2] * j; d[i + 3] = oa;
}

/** Draws `src` over `dst` with its top-left at (ox, oy) (integer px), optional alpha. */
export function over(dst: Img, src: Img, ox = 0, oy = 0, alpha = 1): Img {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const i = (y * src.w + x) * 4, a = src.d[i + 3] * alpha;
    if (a > 0) put(dst, x + ox, y + oy, src.d[i], src.d[i + 1], src.d[i + 2], a);
  }
  return dst;
}

/** Calls f(x, y) at each pixel centre measured from the image centre; f returns [r,g,b,a] into `out`. */
export function paint(o: Img, f: (x: number, y: number, out: number[]) => void): Img {
  const out = [0, 0, 0, 0], cx = o.w / 2, cy = o.h / 2;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    out[0] = out[1] = out[2] = out[3] = 0;
    f(x + 0.5 - cx, y + 0.5 - cy, out);
    if (out[3] > 0) put(o, x, y, out[0], out[1], out[2], out[3]);
  }
  return o;
}

/** Lit surface colour: albedo under the key light with ambient occlusion, a specular from the key light, the cool rim
 *  on the lower-right edge (nz low, normal facing lower right). n must be unit length. */
export function shade(n: number[], alb: RGB, ao: number, spec: number, gloss: number, rim: number, out: number[]): void {
  const ndl = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  const ndh = Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]);
  const sp = spec * Math.pow(ndh, gloss);
  const rl = rim * Math.pow(1 - Math.max(0, n[2]), 1.6) * Math.max(0, (n[0] + n[1]) * 0.7071);
  const lit = 0.26 * ao + 1.05 * ndl * (0.55 + 0.45 * ao);
  out[0] = alb[0] * lit + sp + RIM[0] * rl;
  out[1] = alb[1] * lit + sp + RIM[1] * rl;
  out[2] = alb[2] * lit + sp + RIM[2] * rl;
}

/** Normalises a 3-vector in place. */
export function norm(v: number[]): number[] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l; v[1] /= l; v[2] /= l;
  return v;
}

/** Glow: a hot near-white core, the colour body and a soft falloff, as colour + alpha for distance d (px) from the
 *  centre line; core/body radii in px. */
export function glow(d: number, core: number, body: number, col: RGB, out: number[], k = 1): void {
  const c = Math.exp(-(d * d) / (2 * core * core));
  const b = Math.exp(-(d * d) / (2 * body * body));
  const a = clamp((c * 0.95 + b * 0.75) * k);
  if (a <= 0.002) { out[3] = 0; return; }
  const w = clamp(c * 1.2);
  out[0] = mix(col[0], 1, w * 0.85); out[1] = mix(col[1], 1, w * 0.85); out[2] = mix(col[2], 1, w * 0.85); out[3] = a;
}

/** Bytes of an RGBA8 copy (for the ImageData the atlas builder makes). */
export function toRGBA8(o: Img): Uint8ClampedArray {
  const n = o.w * o.h * 4, out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(clamp(o.d[i]) * 255);
  return out;
}

/** A copy of `o` turned by 90 degrees clockwise k times (square images). */
export function rot90(o: Img, k: number): Img {
  k = ((k % 4) + 4) % 4;
  const r = img(o.h === o.w ? o.w : k % 2 ? o.h : o.w, k % 2 ? o.w : o.h);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    let nx = x, ny = y;
    if (k === 1) { nx = o.h - 1 - y; ny = x; } else if (k === 2) { nx = o.w - 1 - x; ny = o.h - 1 - y; } else if (k === 3) { nx = y; ny = o.w - 1 - x; }
    const i = (y * o.w + x) * 4, j = (ny * r.w + nx) * 4;
    r.d[j] = o.d[i]; r.d[j + 1] = o.d[i + 1]; r.d[j + 2] = o.d[i + 2]; r.d[j + 3] = o.d[i + 3];
  }
  return r;
}

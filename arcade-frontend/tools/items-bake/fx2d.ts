// The mine's blast, smoke and water column as textured flipbook frames (inventory plan step 7, art-director round 1:
// "textured fire + smoke flipbooks, soft edges, thrown dirt clods; smoke rises and thins; a textured white water
// column with spray"). Made in code: every puff is a soft-edged ball whose density and colour are broken up by fractal
// value noise (fbm), lit from the top left like the rest of the map; clods are lumpy shaded polygons on ballistic arcs.
// Drawn straight into the sprite's world box with the orcs' camera mapping (a ground point (x, z) at (x, z), a height
// h TAN higher), so the frames line up with the baked 3D items. Only the baked frames ship.
import { TAN } from "../../src/games/chonkFountainLogic";

type Box = { x0: number; y0: number; w: number; h: number };
const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- value noise (hashed lattice, smooth interpolation), 3D so each puff and frame gets its own slice
const hash = (x: number, y: number, z: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function fbm(x: number, y: number, z: number, oct = 5): number {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, z); n += a; x *= 2.03; y *= 2.03; z *= 1.7; a *= 0.5; }
  return s / n;
}

/** One puff to draw: centre (world x, height h, depth z), radius r (world units), colour from the density/heat. */
export type Puff = {
  x: number; h: number; z: number; r: number; seed: number;
  /** Colour at a point: `n` the noise there (0..1), `lit` the top-left light (−1..1). */
  col: (n: number, lit: number) => [number, number, number];
  alpha: number; /** 0 = a full soft ball .. 1 = mostly eaten away (thinning smoke, breaking spray) */ erode: number;
  /** noise scale (features per radius) */ grain?: number;
};

/** A canvas for the world box at `scale` px/unit with the puffs painted far-to-near (over), soft edged. */
export function paint(box: Box, scale: number, puffs: Puff[], extra?: (g: CanvasRenderingContext2D, toPx: (x: number, h: number, z: number) => [number, number]) => void): HTMLCanvasElement {
  const W = Math.round(box.w * scale), H = Math.round(box.h * scale);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!, im = g.createImageData(W, H), d = im.data;
  const toPx = (x: number, h: number, z: number): [number, number] => [(x - box.x0) * scale, (z - h * TAN - box.y0) * scale];
  const order = [...puffs].sort((a, b) => a.z - b.z);
  for (const p of order) {
    const [cx, cy] = toPx(p.x, p.h, p.z), R = p.r * scale, gr = p.grain ?? 2.2;
    const x0 = Math.max(0, Math.floor(cx - R * 1.35)), x1 = Math.min(W - 1, Math.ceil(cx + R * 1.35));
    const y0 = Math.max(0, Math.floor(cy - R * 1.35)), y1 = Math.min(H - 1, Math.ceil(cy + R * 1.35));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const dx = (px - cx) / R, dy = (py - cy) / R;
      const n = fbm(dx * gr + p.seed * 3.1, dy * gr - p.seed * 1.7, p.seed * 0.37);
      const rr = Math.hypot(dx, dy) + (n - 0.5) * 0.7; // a noisy, billowing edge
      let a = 1 - sstep(0.55, 1.0, rr); // soft falloff
      if (a <= 0) continue;
      a *= sstep(p.erode * 0.8, p.erode * 0.8 + 0.28, n + 0.12 * (1 - rr)); // eaten away from the thin parts as it thins
      a *= p.alpha;
      if (a <= 0.004) continue;
      // light from the top left: the surface normal of a ball, plus the noise's own relief
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, dx * dx + dy * dy)));
      const lit = clamp((-dx * 0.55 - dy * 0.65 + nz * 0.35) + (n - 0.5) * 0.8, -1, 1);
      const [r, gg, b] = p.col(n, lit), i = (py * W + px) * 4, ia = d[i + 3] / 255, oa = a + ia * (1 - a);
      d[i] = (r * 255 * a + d[i] * ia * (1 - a)) / oa; d[i + 1] = (gg * 255 * a + d[i + 1] * ia * (1 - a)) / oa;
      d[i + 2] = (b * 255 * a + d[i + 2] * ia * (1 - a)) / oa; d[i + 3] = oa * 255;
    }
  }
  g.putImageData(im, 0, 0);
  extra?.(g, toPx);
  return c;
}

const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hx = (h: string) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const FIRE = ["#fff4c8", "#ffd27a", "#f59a3a", "#d0581f", "#7a2a14", "#2e221c"].map(hx);
/** Fire colour: 1 = white-hot core .. 0 = soot. */
export function fire(heat: number): [number, number, number] {
  const t = (1 - clamp(heat)) * (FIRE.length - 1), i = Math.min(FIRE.length - 2, Math.floor(t));
  return mix(FIRE[i], FIRE[i + 1], t - i);
}

/** Dirt clods on ballistic arcs `t` s after the blast (lumpy shaded polygons, a few fine crumbs). */
function clods(g: CanvasRenderingContext2D, toPx: (x: number, h: number, z: number) => [number, number], t: number, scale: number, n = 26) {
  const G = 9.8 * 45 * 1.4;
  for (let i = 0; i < n; i++) {
    const a = rnd(i, 11) * Math.PI * 2, el = 0.75 + rnd(i, 12) * 0.7, v = 120 + rnd(i, 13) * 160;
    const h = v * Math.sin(el) * t - 0.5 * G * t * t;
    if (h < 0) continue;
    const x = Math.cos(a) * v * Math.cos(el) * t, z = Math.sin(a) * v * Math.cos(el) * t * 0.8;
    const [px, py] = toPx(x, h, z), s = (i < 10 ? 1.3 + rnd(i, 14) * 1.5 : 0.55 + rnd(i, 14) * 0.5) * scale, k = 5 + (i % 3);
    g.beginPath();
    for (let j = 0; j < k; j++) { const aa = (j / k) * Math.PI * 2 + rnd(i, 15) * 6 + t * 9 * (rnd(i, 16) - 0.5), rr = s * (0.7 + 0.5 * rnd(i * 7 + j, 17)); g.lineTo(px + Math.cos(aa) * rr, py + Math.sin(aa) * rr); }
    g.closePath();
    const gr = g.createLinearGradient(px - s, py - s, px + s, py + s);
    gr.addColorStop(0, "#6a5440"); gr.addColorStop(1, "#2a1f17");
    g.fillStyle = gr; g.fill();
  }
}

/** The fireball-and-dirt burst, `u` (0..1) of its 0.4 s: a white-yellow flash of fire swelling into orange billows
 *  that cool to dark soot at their edges and rise; clods thrown up and out. */
export function boomFrame(box: Box, scale: number, u: number): HTMLCanvasElement {
  const puffs: Puff[] = [], grow = 1 - (1 - u) ** 2.4;
  for (let i = 0; i < 22; i++) {
    const a = rnd(i, 1) * Math.PI * 2, up = rnd(i, 2), sp = 0.4 + rnd(i, 3) * 0.8;
    const d = 26 * grow * sp, r = (7 + 8 * rnd(i, 4)) * (0.45 + 0.85 * grow);
    const heat0 = 1.15 - u * 1.2 - rnd(i, 5) * 0.3 - d / 70;
    puffs.push({ x: Math.cos(a) * d * 1.2, h: 6 + 30 * grow * up + 22 * u * u, z: Math.sin(a) * d * 0.7, r, seed: i + 1, alpha: u > 0.8 ? 1 - (u - 0.8) * 2.5 : 1,
      erode: Math.max(0, u - 0.55) * 1.2, grain: 1.9,
      col: (n, lit) => { const c = fire(heat0 + (n - 0.5) * 0.9 + lit * 0.12); const k = heat0 < 0.3 ? 0.75 + 0.35 * lit : 1; return [c[0] * k, c[1] * k, c[2] * k]; } });
  }
  return paint(box, scale, puffs, (g, toPx) => clods(g, toPx, 0.4 * u + 0.02, scale));
}

/** The dark smoke after it, `u` (0..1) through its life: grey-brown billows rising from the blast, spreading, breaking
 *  up and thinning to nothing (never a flat blob). */
export function smokeFrame(box: Box, scale: number, u: number): HTMLCanvasElement {
  const puffs: Puff[] = [];
  for (let i = 0; i < 16; i++) {
    const a = rnd(i, 21) * Math.PI * 2, d = (5 + 14 * rnd(i, 22)) * (0.8 + 0.7 * u), r = (8 + 6 * rnd(i, 23)) * (0.85 + 0.75 * u);
    const base = 0.22 + 0.06 * rnd(i, 24) + 0.14 * u;
    puffs.push({ x: Math.cos(a) * d + 8 * u, h: 22 + 50 * u + rnd(i, 25) * 26 * (1 - 0.3 * u), z: Math.sin(a) * d * 0.6, r, seed: i + 40,
      alpha: 0.9 * (1 - u * 0.55), erode: 0.12 + u * 0.85, grain: 1.6,
      col: (n, lit) => { const k = base + 0.16 * lit + 0.1 * (n - 0.5); return [k * 1.02, k * 0.97, k * 0.92]; } });
  }
  return paint(box, scale, puffs);
}

/** The white water column, `u` (0..1) through its 0.8 s: it shoots up, hangs, collapses and spreads as falling spray. */
export function splashFrame(box: Box, scale: number, u: number): HTMLCanvasElement {
  const puffs: Puff[] = [];
  const H = 100 * Math.sin(Math.min(1, u * 1.7) * Math.PI / 2) * (u > 0.6 ? 1 - (u - 0.6) * 1.6 : 1);
  const spread = 1 + 1.8 * Math.max(0, u - 0.35);
  for (let i = 0; i < 20; i++) {
    const f = i / 19, a = rnd(i, 31) * Math.PI * 2, rr = (2 + 8 * f * f) * spread * rnd(i, 32);
    const r = (6 + 4 * (1 - f) + 6 * f * f) * (0.8 + 0.4 * rnd(i, 33)) * (0.55 + 0.45 * Math.min(1, u * 3));
    puffs.push({ x: Math.cos(a) * rr, h: Math.max(r * 0.3, H * f), z: Math.sin(a) * rr * 0.7, r, seed: i + 70,
      alpha: u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1, erode: Math.max(0, u - 0.45) * 1.3, grain: 2.6,
      col: (n, lit) => { const k = 0.8 + 0.2 * lit + 0.08 * (n - 0.5); return [k * 0.93, k * 0.97, Math.min(1, k * 1.02)]; } });
  }
  return paint(box, scale, puffs, (g, toPx) => { // spray: drops thrown out of the column, falling back
    const T = 0.8 * u, G = 9.8 * 45;
    for (let i = 0; i < 50; i++) {
      const a = rnd(i, 41) * Math.PI * 2, el = 1.0 + rnd(i, 42) * 0.45, v = 130 + rnd(i, 43) * 140, t = Math.max(0, T - 0.04);
      const h = 10 + v * Math.sin(el) * t - 0.5 * G * t * t;
      if (h < 0 || t <= 0) continue;
      const [px, py] = toPx(Math.cos(a) * v * Math.cos(el) * t, h, Math.sin(a) * v * Math.cos(el) * t * 0.7), s = (0.6 + rnd(i, 44) * 0.9) * scale;
      const gr = g.createRadialGradient(px - s * 0.3, py - s * 0.3, 0, px, py, s);
      gr.addColorStop(0, "rgba(250,252,255,.95)"); gr.addColorStop(0.7, "rgba(205,218,230,.8)"); gr.addColorStop(1, "rgba(205,218,230,0)");
      g.fillStyle = gr; g.fillRect(px - s, py - s, 2 * s, 2 * s);
    }
  });
}

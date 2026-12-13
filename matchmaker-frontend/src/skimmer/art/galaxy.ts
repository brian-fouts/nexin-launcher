// Skimmer Skirmish's galaxy (docs/art/skimmer-skirmish.md "Galaxy", tech V6): 3 seamless layers painted once at load
// with fixed seeds: far stars, a purple/blue nebula with magenta accents and dark dust lanes (<= 35% luminance, so
// ships and shots always read over a window), near stars with small 4-point flares. Pure pixels; the game turns each
// into a repeating pattern (skimmerSpace.ts) and moves it at its parallax factor.
import { type Img, type RGB, clamp, fbm, hex, img, mixc, rng, smooth } from "./px";

/** The layers, far to near (brief: parallax 0.10 / 0.25 / 0.45). `px` = image side; `size` = the side it is drawn at
 *  (the nebula is soft: painted at 256 and drawn at 1024). */
export const GALAXY = [
  { kind: "stars", f: 0.1, px: 1024, size: 1024, seed: 11 },
  { kind: "nebula", f: 0.25, px: 256, size: 1024, seed: 23 },
  { kind: "near", f: 0.45, px: 512, size: 512, seed: 37 },
] as const;
export const SPACE = hex("#05040d");
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Adds a soft round star at (x, y) (wraps round the edges: the layer tiles). */
function star(o: Img, x: number, y: number, r: number, col: RGB, b: number, flare = 0) {
  const R = Math.ceil(r * 3 + flare * 6 + 1);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const px = ((Math.floor(x) + dx) % o.w + o.w) % o.w, py = ((Math.floor(y) + dy) % o.h + o.h) % o.h;
    const fx = Math.floor(x) + dx + 0.5 - x, fy = Math.floor(y) + dy + 0.5 - y, d2 = fx * fx + fy * fy;
    let a = Math.exp(-d2 / (2 * r * r)) * b;
    if (flare > 0) a += flare * (Math.exp(-(fy * fy) / 0.18) * Math.exp(-Math.abs(fx) / 2.2) + Math.exp(-(fx * fx) / 0.18) * Math.exp(-Math.abs(fy) / 2.2)) * 0.6;
    if (a < 0.004) continue;
    const i = (py * o.w + px) * 4, k = clamp(a);
    // additive onto the layer (stars over stars brighten)
    o.d[i] = clamp(o.d[i] + col[0] * k); o.d[i + 1] = clamp(o.d[i + 1] + col[1] * k); o.d[i + 2] = clamp(o.d[i + 2] + col[2] * k);
    o.d[i + 3] = clamp(Math.max(o.d[i + 3], k));
  }
}
const STAR_COLS: RGB[] = [hex("#ffffff"), hex("#dfe9ff"), hex("#bcd2ff"), hex("#fff1dc"), hex("#ffd9b8")];

export function paintGalaxyLayer(kind: string, size: number, seed: number): Img {
  const o = img(size, size), rnd = rng(seed);
  if (kind === "stars") {
    // a faint blue-violet ground so the far layer isn't flat black
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const n = fbm(x / 128, y / 128, 4, seed, size / 128);
      const c = mixc(SPACE, hex("#0d0a22"), smooth(0.35, 0.8, n));
      const i = (y * size + x) * 4;
      o.d[i] = c[0]; o.d[i + 1] = c[1]; o.d[i + 2] = c[2]; o.d[i + 3] = 1;
    }
    const n = Math.round(size * size / 190);
    for (let k = 0; k < n; k++) {
      const b = Math.pow(rnd(), 3.2), col = STAR_COLS[Math.floor(rnd() * 3)];
      star(o, rnd() * size, rnd() * size, 0.45 + b * 0.35, col, 0.25 + b * 0.75);
    }
    return o;
  }
  if (kind === "nebula") {
    // domain-warped periodic fbm: soft clouds in purples and blue, magenta accents, dark dust lanes; alpha so the far
    // stars glint through the thin parts
    const P = 4; // lattice cells across the tile at the base octave
    const deep = hex("#1c1248"), purple = hex("#43207f"), blue = hex("#1f4aa8"), cyan = hex("#2a78b8"), mag = hex("#7d2a8f");
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * P, v = (y / size) * P;
      const wx = fbm(u + 3.1, v + 1.7, 4, seed + 1, P) - 0.5, wy = fbm(u - 2.3, v + 4.9, 4, seed + 2, P) - 0.5;
      const d = fbm(u + wx * 1.6, v + wy * 1.6, 5, seed, P);
      const hueN = fbm(u * 0.5 + 10, v * 0.5, 3, seed + 3, P / 2);
      const dust = smooth(0.52, 0.66, fbm(u * 1.5 + wy, v * 1.5 + wx, 4, seed + 4, P * 1.5));
      const dens = smooth(0.38, 0.82, d) * (1 - dust * 0.75);
      let c = mixc(deep, purple, smooth(0.3, 0.7, dens));
      c = mixc(c, blue, smooth(0.3, 0.55, hueN) * 0.95); // the brief's blue: about half the clouds
      c = mixc(c, cyan, smooth(0.62, 0.8, hueN) * smooth(0.5, 0.85, d) * 0.6);
      c = mixc(c, mag, smooth(0.62, 0.8, fbm(u * 2 + 5, v * 2, 3, seed + 5, P * 2)) * dens * 0.7);
      c = mixc(c, mixc(c, [1, 1, 1], 0.25), smooth(0.7, 0.95, d) * 0.5); // brighter knots
      // cap luminance at 35% (brief)
      const L = lum(c) * (0.35 + 0.65 * dens);
      const k = L > 0.33 ? 0.33 / L : 1;
      const i = (y * size + x) * 4;
      o.d[i] = c[0] * k; o.d[i + 1] = c[1] * k; o.d[i + 2] = c[2] * k; o.d[i + 3] = clamp(0.1 + dens * 0.85);
    }
    return o;
  }
  // near: sparse 2-3 px stars, a few with 4-point flares
  const n = Math.round(size * size / 4200);
  for (let k = 0; k < n; k++) {
    const b = rnd(), col = STAR_COLS[Math.floor(rnd() * STAR_COLS.length)], big = b > 0.82;
    star(o, rnd() * size, rnd() * size, big ? 1.1 + rnd() * 0.5 : 0.75 + rnd() * 0.35, col, 0.7 + b * 0.3, big ? 0.6 + rnd() * 0.5 : 0);
  }
  return o;
}

/** Max luminance of a layer's colours weighted by alpha (tests: the nebula stays <= 35%). */
export function maxLuminance(o: Img): number {
  let m = 0;
  for (let i = 0; i < o.w * o.h; i++) m = Math.max(m, lum([o.d[i * 4], o.d[i * 4 + 1], o.d[i * 4 + 2]]) * o.d[i * 4 + 3]);
  return m;
}


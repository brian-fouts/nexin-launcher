// Nexin Tanks' ground (docs/art/nexin-tanks.md, Ground, Lava, Rocks): where everything lies, and one baked piece of 8 x 8 tiles.
// A port of tools/tanks-bake/terrain_preview.py, whose header explains the order of the layers: change both together. Every choice
// comes from chance(tile x, tile y, salt), so a piece is the same whenever it is made and what crosses its side is in both.
export const P = 8, T = 64, EDGE = 32; // tiles in a piece; px a tile in the pictures; rock beyond the map's edge
const GROUND = 0, LAVA = 1, ROCK = 2, S = P * T;
export const FILES = ["ground", "ground-dressing", "lava-crust", "lava-shore", "rock"] as const;
type Rect = [number, number, number, number];
export interface Info {
  "ground-dressing": { rects: [number, number, number][]; stones: [number, number]; cracks: [number, number]; grit: [number, number]; ash: [number, number]; rut: number };
  rock: { ax: number; ay: number; shadowScale: number; slab: Rect; slabTiles: number; kinds: { tw: number; th: number; rect: Rect; shadow: Rect }[] };
}
export interface MapData { size: number; tiles: Uint8Array; site: readonly [number, number] }
/** x, y (tiles), kind, drawn with x and y swapped (the light stays right), scale */
export type Boulder = [number, number, number, 0 | 1, number];
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Pics = Record<(typeof FILES)[number], CanvasImageSource & { width: number; height: number }>;
export type Canvas = HTMLCanvasElement | OffscreenCanvas;

export function chance(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 0x1f1f1f1f) ^ Math.imul(y, 0x5f356495) ^ Math.imul(salt, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
export function noise(x: number, y: number, size: number, salt: number): number {
  const fx = x / size, fy = y / size, i = Math.floor(fx), j = Math.floor(fy); let u = fx - i, v = fy - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const g = (a: number, b: number) => (chance(i + a, j + b, salt) & 1023) / 1023;
  return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v;
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), mod = (a: number, n: number) => ((a % n) + n) % n;

/** The whole map: its tiles with rock all round, the roads and their ruts, and a boulder over every rock tile. */
export class Terrain {
  readonly wide: number; readonly t: Uint8Array;
  readonly rocks: Boulder[]; readonly tops: Boulder[] = []; readonly ruts: [number, number, number][];
  private roads: [number, number][][];
  constructor(private map: MapData, private info: Info) {
    const n = map.size, w = this.wide = n + 2 * EDGE, t = this.t = new Uint8Array(w * w).fill(ROCK);
    for (let y = 0; y < n; y++) t.set(map.tiles.subarray(y * n, y * n + n), (y + EDGE) * w + EDGE);
    this.roads = this.makeRoads(); this.ruts = this.makeRuts(); this.rocks = this.fill();
  }
  at(x: number, y: number) { const m = this.wide - 1; return this.t[clamp(y + EDGE, 0, m) * this.wide + clamp(x + EDGE, 0, m)]; }

  /** The open ways between the cities: the curves of arcade/tools/tanks_map_make.py, for the upper left quarter. */
  private makeRoads() {
    const s = this.map.site[0], half = this.map.size / 2, e = half + 1;
    return ([[[s + 4, s], [e, 58], 14], [[s, s + 4], [58, e], 14], [[s + 4, s + 4], [e, e], 22], [[e, 150], [150, e], 10]] as [number[], number[], number][]).map(([a, b, bend]) => {
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]), line: [number, number][] = [];
      for (let i = 0; i <= 100; i += 2) {
        const t = i / 100, w = Math.sin(t * Math.PI * 2) * bend;
        line.push([a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / d) * w, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / d) * w]);
      }
      return line;
    });
  }
  private road(x: number, y: number) {
    const n = this.map.size, half = n / 2, qx = x > half ? n - x : x, qy = y > half ? n - y : y; let best = 99;
    for (const l of this.roads) for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay, t = clamp(((qx - ax) * dx + (qy - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      best = Math.min(best, Math.hypot(ax + dx * t - qx, ay + dy * t - qy));
    }
    return best;
  }
  /** Old wheel lines along the roads, left out where a noise is low: x, y, direction. */
  private makeRuts() {
    const n = this.map.size, half = n / 2, out: [number, number, number][] = [];
    for (const l of this.roads) {
      let left = 14;
      for (let i = 1; i < l.length; i++) {
        const [ax, ay] = l[i - 1], [bx, by] = l[i], d = Math.hypot(bx - ax, by - ay); let at = left;
        for (; at < d; at += 2.2) {
          const x = ax + ((bx - ax) * at) / d, y = ay + ((by - ay) * at) / d; if (x >= half || y >= half) continue;
          for (const mx of [0, 1]) for (const my of [0, 1]) {
            const X = mx ? n - x : x, Y = my ? n - y : y;
            if (noise(X, Y, 12, 6) > 0.5) out.push([X, Y, Math.atan2(my ? ay - by : by - ay, mx ? ax - bx : bx - ax)]);
          }
        }
        left = at - d;
      }
    }
    return out;
  }
  /** Big boulders where they fit, then smaller, then whatever still shows is covered (they may overlap). */
  private fill(): Boulder[] {
    const n = this.wide, t = this.t, K = this.info.rock.kinds, free = new Uint8Array(n * n), I = new Int32Array((n + 1) * (n + 1)), spots: number[] = [], out: Boulder[] = [];
    for (let y = 0; y < n; y++) for (let x = 0, row = 0; x < n; x++) {
      const i = y * n + x; if (t[i] === ROCK) { free[i] = 1; row++; spots.push(i); }
      I[(y + 1) * (n + 1) + x + 1] = I[y * (n + 1) + x + 1] + row;
    }
    const sizes = new Map<number, [number, 0 | 1][]>();
    for (const f of [0, 1] as const) K.forEach((k, i) => { const id = f ? k.th * 8 + k.tw : k.tw * 8 + k.th; if (!sizes.has(id)) sizes.set(id, []); sizes.get(id)!.push([i, f]); });
    const pick = (w: number, h: number, r: number) => { const ks = sizes.get(w * 8 + h)!; return ks[r % ks.length]; };
    const solid = (x: number, y: number, w: number, h: number) => x >= 0 && y >= 0 && x + w <= n && y + h <= n
      && I[(y + h) * (n + 1) + x + w] - I[y * (n + 1) + x + w] - I[(y + h) * (n + 1) + x] + I[y * (n + 1) + x] === w * h;
    const count = (a: Uint8Array, x: number, y: number, w: number, h: number) => { let c = 0; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) c += a[j * n + i]; return c; };
    const put = (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j++) free.fill(0, j * n + x, j * n + x + w);
      out.push([x - EDGE, y - EDGE, ...pick(w, h, chance(x, y, 7)), 1]);
    };
    // the last number: a big one is left out now and then, so large ridges don't become rows
    for (const [w, h, odds] of [[4, 4, 55], [4, 2, 45], [2, 4, 60], [3, 3, 60], [4, 2, 100], [2, 4, 100], [2, 2, 100]]) for (const s of spots) {
      if (!free[s]) continue; const x = s % n, y = (s - x) / n;
      if (chance(x, y, w * 8 + h) % 100 < odds && solid(x, y, w, h) && count(free, x, y, w, h) === w * h) put(x, y, w, h);
    }
    for (const s of spots) {
      if (!free[s]) continue; const x = s % n, y = (s - x) / n; let best: number[] | null = null;
      for (const [w, h] of [[2, 2], [3, 3], [4, 2], [2, 4]]) for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) if (solid(x - a, y - b, w, h)) {
        const g = count(free, x - a, y - b, w, h) * 4 - w * h; if (!best || g > best[0]) best = [g, x - a, y - b, w, h];
      }
      if (best) put(best[1], best[2], best[3], best[4]); else { free[s] = 0; out.push([x - EDGE, y - EDGE, ...sizes.get(18)![chance(x, y, 7) % 4], 0.5]); }
    }
    // shadows and overlaps run to the lower right, so that is the drawing order
    const key = (r: Boulder) => 2 * r[0] + 2 * r[1] + (K[r[2]].tw + K[r[2]].th) * r[4], order = (a: Boulder, b: Boulder) => key(a) - key(b) || a[0] - b[0];
    // wide ridges: more boulders lying on top, off the rows, where rock goes on for a tile all round them
    const taken = new Uint8Array(n * n);
    for (const s of spots) {
      const x = s % n, y = (s - x) / n, r = chance(x, y, 9) % 100; if (r >= 50) continue;
      const [w, h] = [[3, 3], [4, 2], [2, 4], [2, 2], [4, 4]][r % 5];
      if (!solid(x - 1, y - 1, w + 2, h + 2) || count(taken, x, y, w, h)) continue;
      for (let j = y; j < y + h; j++) taken.fill(1, j * n + x, j * n + x + w);
      this.tops.push([x - EDGE, y - EDGE, ...pick(w, h, chance(x, y, 8)), 1]);
    }
    this.tops.sort(order); return out.sort(order);
  }

  /** The ground's lightness at a tile's middle: large light and dark places, and roads a little lighter. 1 = as painted. */
  tone(x: number, y: number) {
    const v = noise(x, y, 23, 1) * 0.55 + noise(x, y, 10, 2) * 0.3 + noise(x, y, 4.5, 3) * 0.15, k = 1 + clamp((v - 0.5) * 3.4, -1, 1) * (v < 0.5 ? 0.26 : 0.17);
    return k + (1.15 - k) * clamp((6.5 + noise(x, y, 6, 4) * 3 - this.road(x, y)) / 5, 0, 1) * 0.55;
  }
  /** What lies on the ground around a piece: x, y (tiles), frame, turn, swapped. Only where all ground within reach is open. */
  dressing(px: number, py: number, big: boolean): [number, number, number, number, boolean][] {
    const D = this.info["ground-dressing"], step = big ? 5 : 3, out: [number, number, number, number, boolean][] = [], X = px * P, Y = py * P;
    for (let j = Math.floor((Y - 4) / step); j <= Math.floor((Y + P + 4) / step); j++) for (let i = Math.floor((X - 4) / step); i <= Math.floor((X + P + 4) / step); i++) {
      const h = chance(i, j, big ? 12 : 11), x = (i + ((h >>> 8) & 255) / 255) * step, y = (j + ((h >>> 16) & 255) / 255) * step, roll = h & 255; let f: number, turn = 0, reach = 1.3;
      if (big) { if (roll >= 130) continue; f = D.ash[0] + ((h >>> 24) % 3); turn = (((h >>> 4) & 15) * Math.PI) / 8; reach = 1.6; }
      else {
        if (roll > 330 * (noise(x, y, 9, 5) - 0.22)) continue; // in clusters
        const kind = (h >>> 24) & 7, [a, b] = kind < 3 ? D.stones : kind < 5 ? D.cracks : D.grit; f = a + ((h >>> 27) % (b - a));
      }
      if ([-1, 0, 1].every((a) => [-1, 0, 1].every((b) => this.at(Math.floor(x + a * reach), Math.floor(y + b * reach)) === GROUND))) out.push([x, y, f, turn, !big && ((h >>> 23) & 1) === 1]);
    }
    if (big) for (const [x, y, a] of this.ruts) if (Math.abs(x - X - 4) < 6.1 && Math.abs(y - Y - 4) < 6.1) out.push([x, y, D.rut, a, false]);
    return out;
  }
  /** Which corner piece lies where the four tiles round (x, y) meet: 1 = upper left is lava, 2 upper right, 4 lower left, 8 lower right. */
  shore(x: number, y: number) { return (this.at(x - 1, y - 1) === LAVA ? 1 : 0) + (this.at(x, y - 1) === LAVA ? 2 : 0) + (this.at(x - 1, y) === LAVA ? 4 : 0) + (this.at(x, y) === LAVA ? 8 : 0); }
  near(px: number, py: number, list: Boulder[]) { const X = px * P, Y = py * P; return list.filter((r) => r[0] > X - 5.2 && r[0] < X + P + 0.3 && r[1] > Y - 5.2 && r[1] < Y + P + 0.3); }
}

/** Bakes pieces; keeps its few spare canvases between them. */
export class Baker {
  private spare: Record<string, Ctx> = {};
  constructor(private w: Terrain, private info: Info, private pics: Pics, private make: (w: number, h: number) => Canvas) {}
  private canvas(name: string, size = S): Ctx {
    let g = this.spare[name]; if (!g) { const c = this.make(size, size); g = this.spare[name] = c.getContext("2d", { willReadFrequently: false }) as Ctx; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, size, size); return g;
  }
  /** 10 x 10 values, one a tile and one spare all round, spread over the piece without steps. */
  private spread(g: Ctx, at: (i: number, j: number) => number, grey: boolean) {
    const n = P + 2, q = this.canvas("small", n), d = q.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, v = Math.round(clamp(at(i, j), 0, 1) * 255); d.data[o] = d.data[o + 1] = d.data[o + 2] = grey ? v : 0; d.data[o + 3] = grey ? 255 : v; }
    q.putImageData(d, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(q.canvas, -T, -T, n * T, n * T);
  }
  private mask(g: Ctx, px: number, py: number, size: number, salt: number, middle: number, hard: number) {
    this.spread(g, (i, j) => (noise(px * P + i - 0.5, py * P + j - 0.5, size, salt) - middle) * hard + 0.5, false);
  }
  /** A repeating picture, moved by whole tiles, plain or with x and y swapped. */
  private tiled(g: Ctx, pic: Pics["ground"], x: number, y: number, swap: boolean) {
    const n = pic.width; g.setTransform(1, 0, 0, 1, 0, 0);
    for (let b = mod(y, n) - n; b < S; b += n) for (let a = mod(x, n) - n; a < S; a += n) {
      if (a + n <= 0 || b + n <= 0) continue;
      if (swap) g.setTransform(0, 1, 1, 0, a, b); else g.setTransform(1, 0, 0, 1, a, b); g.drawImage(pic, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  private boulder(g: Ctx, r: Boulder, px: number, py: number, shadow: boolean) {
    const R = this.info.rock, [x, y, k, f, s] = r, [sx, sy, w, h] = R.kinds[k][shadow ? "shadow" : "rect"], z = shadow ? R.shadowScale * s : s;
    const a = Math.round((x - px * P) * T - R.ax * s), b = Math.round((y - py * P) * T - R.ay * s);
    if (f) g.setTransform(0, z, z, 0, a, b); else g.setTransform(z, 0, 0, z, a, b);
    g.drawImage(this.pics.rock, sx, sy, w, h, 0, 0, w, h); g.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** A layer of shadows at full black laid down once, so where they overlap they don't add up. */
  private shade(g: Ctx, list: Boulder[], px: number, py: number) {
    const q = this.canvas("shade"); for (const r of list) this.boulder(q, r, px, py, true);
    q.globalCompositeOperation = "source-in"; q.fillStyle = "#14110f"; q.fillRect(0, 0, S, S);
    g.globalAlpha = 0.45; g.drawImage(q.canvas, 0, 0); g.globalAlpha = 1;
  }

  /** The piece at 64 px a tile (the same canvas every time), and whether it holds lava. */
  piece(px: number, py: number): { canvas: Canvas; lava: boolean } {
    const w = this.w, X = px * P, Y = py * P, pic = this.pics, g = this.canvas("out");
    // ground, mixed with itself swapped over; then its large light and dark places
    this.tiled(g, pic.ground, -X * T, -Y * T, false);
    let q = this.canvas("mix"); this.tiled(q, pic.ground, -(X + P) * T, -Y * T, true); q.globalCompositeOperation = "destination-in"; this.mask(q, px, py, 6, 23, 0.5, 6);
    g.drawImage(q.canvas, 0, 0);
    g.globalCompositeOperation = "overlay"; this.spread(g, (i, j) => w.tone(X + i - 0.5, Y + j - 0.5) / 2, true); g.globalCompositeOperation = "source-over";
    for (const big of [true, false]) for (const [x, y, f, turn, swap] of w.dressing(px, py, big)) {
      const [fx, fy, n] = this.info["ground-dressing"].rects[f];
      g.setTransform(1, 0, 0, 1, Math.round((x - X) * T), Math.round((y - Y) * T)); if (turn) g.rotate(turn); if (swap) g.transform(0, 1, 1, 0, 0, 0);
      g.drawImage(pic["ground-dressing"], fx, fy, n, n, -n / 2, -n / 2, n, n);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const shore: [number, number, number][] = [];
    for (let y = 0; y <= P; y++) for (let x = 0; x <= P; x++) { const c = w.shore(X + x, Y + y); if (c) shore.push([x * T - T / 2, y * T - T / 2, (chance(X + x, Y + y, 31) & 3) * 16 + c]); }
    const corner = (f: number, x: number, y: number) => g.drawImage(pic["lava-shore"], (f % 16) * T, Math.floor(f / 16) * T, T, T, x, y, T, T);
    g.globalCompositeOperation = "destination-out"; for (const [x, y, f] of shore) corner(f, x, y);
    g.globalCompositeOperation = "source-over"; for (const [x, y, f] of shore) corner(64 + f, x, y);
    const rocks = w.near(px, py, w.rocks);
    if (rocks.length) {
      this.shade(g, rocks, px, py);
      const [sx, sy] = this.info.rock.slab, n = this.info.rock.slabTiles;
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++)
        if ([-1, 0, 1].every((a) => [-1, 0, 1].every((b) => w.at(X + x + a, Y + y + b) === ROCK))) g.drawImage(pic.rock, sx + mod(X + x, n) * T, sy + mod(Y + y, n) * T, T, T, x * T, y * T, T, T);
      for (const r of rocks) this.boulder(g, r, px, py, false);
      for (const r of w.near(px, py, w.tops)) { this.shade(g, [r], px, py); this.boulder(g, r, px, py, false); }
    }
    if (shore.length) { g.globalCompositeOperation = "destination-over"; g.drawImage(this.crust(px, py), 0, 0); g.globalCompositeOperation = "source-over"; }
    return { canvas: g.canvas, lava: shore.length > 0 };
  }
  /** The still crust under a piece, its cracks see-through: mixed with itself swapped over, a third copy closing some places. */
  private crust(px: number, py: number): Canvas {
    const c = this.pics["lava-crust"], out = this.canvas("crust"); this.tiled(out, c, 0, 0, false);
    out.globalCompositeOperation = "destination-out"; this.mask(out, px, py, 4, 21, 0.5, 12);
    let q = this.canvas("mix"); this.tiled(q, c, 3 * T, 6 * T, true); q.globalCompositeOperation = "destination-in"; this.mask(q, px, py, 4, 21, 0.5, 12);
    out.globalCompositeOperation = "lighter"; out.drawImage(q.canvas, 0, 0); out.globalCompositeOperation = "source-over";
    q = this.canvas("mix"); this.tiled(q, c, 6 * T, 1 * T, true); q.globalCompositeOperation = "destination-in"; this.mask(q, px, py, 7, 22, 0.66, 9);
    out.drawImage(q.canvas, 0, 0); return out.canvas;
  }
}

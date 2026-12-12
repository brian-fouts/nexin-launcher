// The generated rune skiff (docs/art/skimmer-skirmish.md "Skiff generator", step 4): every look number lives in one
// SKIFF_LOOK preset, and this file renders the skiff's layers into plain RGBA buffers (DOM-free, so vitest sees the
// real pixels). Each symmetric layer is computed for one half of the hull (y >= 0) and mirrored row for row across the
// hull axis, wood grain included, so the neutral skiff is pixel-symmetric by construction. States (bank, aim, hit,
// fall, wreck) only ever change transforms and alphas at draw time (skiffPose), never the base image.
// Shared with the Menagerie (matchmaker-frontend src/skimmer: an identical copy, scripts/tests/test_shared_art.sh).
// Units: world px at zoom 1 (1 tile = 32); the layers are rendered at look.scale px per unit. +x = bow, y = beam.

export type RGB = [number, number, number];
export type EmblemId = "flame" | "leaf" | "moon" | "sun";

/** A material texture as plain pixels (the browser decodes it once; tests pass a made-up one). */
export interface Tex { w: number; h: number; data: Uint8ClampedArray | Uint8Array }
export interface SkiffTextures { wood: Tex; bronze: Tex; canvas: Tex }

export interface SkiffLook {
  name: string;
  /** Atlas px per world unit (4x: DPR 2 and a 2x zoom stay sharp). */
  scale: number;
  hull: {
    length: number; beam: number;
    /** Where the beam is widest, from the stern (0..1). */
    widest: number;
    /** The transom's half-width as a share of the widest half-beam, and how far its corners sit forward (units). */
    transom: number; transomRound: number;
    /** Stern and bow fullness exponents (bigger = fuller). */
    sternFull: number; bowFull: number;
    strakes: number;
    /** Bronze cap and gunwale widths (units), the inner AO band under the gunwale. */
    rim: number; gunwale: number; aoBand: number;
    seam: number; butt: number;
    thwarts: number[]; thwartWidth: number;
    mastAt: number; mastFoot: number;
    crystalAt: number; seat: number;
    socketAt: number; socket: number;
    /** The hull stripe (team dye) runs along the gunwale between these x (units from the middle). */
    stripe: [number, number];
  };
  sail: {
    at: number; length: number; span: number; billow: number; panels: number; bolt: number;
    yard: number; yardSpan: number;
    /** Trailing-edge ripple per flutter frame: amplitude (units) and phase. */
    flutter: { amp: number; phase: number; shift: number }[];
  };
  pennant: { length: number; width: number; ripple: number[] };
  crystal: { length: number; width: number; spur: number; spurWidth: number; halo: number };
  /** Material tints (multiplied into the textures) and flat colours. */
  colors: {
    wood: RGB; gunwale: RGB; tar: RGB; bronze: RGB; bronzeWorn: RGB; canvas: RGB; yard: RGB;
    crystal: RGB; crystalCore: RGB; glow: RGB; shadow: RGB; flash: RGB; chasm: RGB;
    emblemDark: RGB; emblemLight: RGB; splinter: RGB; ember: RGB; scorch: RGB; mist: RGB;
  };
  /** Texture sampling: texture px per atlas px (wood grain, bronze, canvas weave). */
  texScale: { wood: number; bronze: number; canvas: number };
  /** Texture contrast kept (1 = as shipped; lower calms dark cracks that read as black at game zoom). Applied at build
   *  time: a preset whose textures already carry it (FANTASY: wood 0.6 and bronze 0.8 baked into the JPEGs) says 1. */
  texContrast: { wood: number; bronze: number };
  light: { seamWood: number; interiorDark: number; gunwaleLit: number; rimLit: number; ao: number; thwartLit: number; sailLit: number; wear: number };
  shadow: { dx: number; dy: number; alpha: number; blur: number };
  glow: { rx: number; ry: number; base: number; thrust: number; flare: number; flareTime: number; flicker: number; stretch: number; carrier: number };
    /** spin: glint steps (1/glints of a turn) per LOOP, a whole number so the Menagerie's loops stay seamless. */
  shield: { r: number; width: number; fill: number; glints: number; glint: number; alpha: number; flicker: number; spin: number };
  motion: {
    bobPeriod: number; bobScale: number; bobShadow: number;
    bankMax: number; bankTurn: number; bankDrift: number; bankShadow: number; bankSail: number;
    kickScale: number; kickTime: number;
    hitJolt: number; hitTime: number; flashTime: number; flashAlpha: number;
    fallTime: number; fallScale: number; fallTilt: number;
    /** How dark the chasm silhouette gets over the skiff at the end of a fall. */
    darkAlpha: number;
    shieldTime: number; shieldFlicker: number;
    sailRate: number; sailRateSpeed: number; maxSpeed: number;
    /** Thrust read from acceleration (other players' skiffs), px/s^2; drag k (1/s). */
    thrustSeen: number; drag: number; turnEase: number;
  };
  /** The wreck: cut line, drift, and each piece's small shadow (opacity, size, how far it sits under the piece). */
  wreck: { cut: number; jag: number; time: number; spread: number; spin: number; shadowAlpha: number; shadowScale: number; shadowLift: number };
  /** The four team emblems (README team order: Ember, Verdigris, Indigo, Ochre), stroke width in units. */
  emblems: EmblemId[]; emblemSize: number; emblemStroke: number;
  /** Which teams paint their emblem light (on a dark dye) instead of dark. */
  emblemLightOn: boolean[];
  /** The four team dyes in README order (skimmerLogic DYES, tested equal) and their names, for the Menagerie. */
  dyes: string[]; dyeNames: string[];
  textures: { wood: string; bronze: string; canvas: string };
}

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** The fantasy preset (default): a weathered oak hover-skiff with aged bronze fittings and a canvas sail. */
export const FANTASY: SkiffLook = {
  name: "fantasy",
  scale: 4,
  hull: {
    length: 30, beam: 16, widest: 0.45, transom: 0.62, transomRound: 1.4, sternFull: 2.2, bowFull: 2.1, strakes: 5,
    rim: 0.55, gunwale: 1.05, aoBand: 1.4, seam: 0.14, butt: 0.12,
    thwarts: [-9, 7.5], thwartWidth: 2.1, mastAt: 0, mastFoot: 1.3, crystalAt: 11.2, seat: 1.55, socketAt: -13.6, socket: 0.75,
    stripe: [-12, 9],
  },
  sail: {
    at: 0, length: 10, span: 14, billow: 0.35, panels: 5, bolt: 0.35, yard: 0.8, yardSpan: 15.2,
    flutter: [{ amp: 0.35, phase: 0, shift: 0 }, { amp: 0.6, phase: 2.1, shift: 0.25 }, { amp: 0.45, phase: 4.2, shift: -0.2 }],
  },
  pennant: { length: 7, width: 1.5, ripple: [0, 2.1, 4.2] },
  crystal: { length: 6, width: 3, spur: 5, spurWidth: 0.9, halo: 2 },
  colors: {
    wood: [1.12, 1.0, 0.86], gunwale: [1.15, 1.03, 0.9], tar: hex("#1c1712"), bronze: [0.95, 1.0, 0.9], bronzeWorn: hex("#b48a4c"),
    canvas: hex("#e9e1cf"), yard: [0.85, 0.74, 0.6], crystal: hex("#9fdcf2"), crystalCore: hex("#f4fbff"), glow: hex("#cfefff"),
    shadow: hex("#000000"), flash: hex("#fff8ec"), chasm: hex("#1a2130"), emblemDark: hex("#1f1a14"), emblemLight: hex("#efe6d2"),
    splinter: hex("#8a7458"), ember: hex("#ff9a4a"), scorch: hex("#17130f"), mist: hex("#d9e2ea"),
  },
  texScale: { wood: 1, bronze: 1.5, canvas: 1.2 },
  texContrast: { wood: 1, bronze: 1 }, // baked into skiff_wood/bronze_256.jpg (0.6 / 0.8, CREDITS.txt): no build cost
  light: { seamWood: 0.4, interiorDark: 0.16, gunwaleLit: 1.18, rimLit: 1.35, ao: 0.34, thwartLit: 1.14, sailLit: 0.2, wear: 0.18 },
  shadow: { dx: 5, dy: 7, alpha: 0.35, blur: 1.6 },
  glow: { rx: 19, ry: 11.5, base: 0.5, thrust: 0.32, flare: 0.35, flareTime: 0.15, flicker: 0.1, stretch: 0.35, carrier: 0.55 },
  shield: { r: 18, width: 1.3, fill: 0.07, glints: 8, glint: 1.1, alpha: 0.85, flicker: 8, spin: 6 },
  motion: {
    bobPeriod: 1.4, bobScale: 0.02, bobShadow: 1,
    bankMax: 0.15, bankTurn: 0.33, bankDrift: 1.6, bankShadow: 1.5, bankSail: 1.2,
    kickScale: 0.97, kickTime: 0.1,
    hitJolt: 2, hitTime: 0.15, flashTime: 0.1, flashAlpha: 0.7,
    fallTime: 0.6, fallScale: 0.4, fallTilt: Math.PI / 6, darkAlpha: 0.9,
    shieldTime: 3, shieldFlicker: 0.5,
    sailRate: 2.5, sailRateSpeed: 9, maxSpeed: 240,
    thrustSeen: 260, drag: 2, turnEase: 12,
  },
  wreck: { cut: 1.5, jag: 1.4, time: 1.5, spread: 14, spin: 0.9, shadowAlpha: 0.3, shadowScale: 0.6, shadowLift: 0.5 },
  emblems: ["flame", "leaf", "moon", "sun"], emblemSize: 3.2, emblemStroke: 0.8,
  emblemLightOn: [true, false, true, false],
  dyes: ["#a83a2a", "#93c07a", "#26306a", "#e6cc78"], dyeNames: ["Ember", "Verdigris", "Indigo", "Ochre"],
  textures: { wood: "skiff_wood_256.jpg", bronze: "skiff_bronze_256.jpg", canvas: "skiff_canvas_256.jpg" },
};

/** The look in use (the owner may still pick sci-fi: a second preset swaps it without touching the game). */
export const SKIFF_LOOK: SkiffLook = FANTASY;
export default SKIFF_LOOK;

// ------------------------------------------------------------------------------------------------ hull shape
/** The half-beam (units) at x (units from the middle, +x = bow); 0 outside the hull's length. */
export function halfBeam(look: SkiffLook, x: number): number {
  const h = look.hull, L = h.length, B = h.beam / 2;
  const u = (x + L / 2) / L;
  if (u < 0 || u > 1) return 0;
  if (u < h.widest) {
    const s = u / h.widest;
    return B * (h.transom + (1 - h.transom) * (1 - Math.pow(1 - s, h.sternFull)));
  }
  const s = (u - h.widest) / (1 - h.widest);
  return B * Math.pow(1 - Math.pow(s, h.bowFull), 0.9);
}

/** The stern edge's x at half-beam y (a rounded transom: the corners sit transomRound forward of the axis). */
export function sternX(look: SkiffLook, y: number): number {
  const h = look.hull, w0 = halfBeam(look, -h.length / 2);
  const q = Math.min(1, Math.abs(y) / w0);
  return -h.length / 2 + h.transomRound * q * q;
}

/** Inside the hull outline? */
export function inHull(look: SkiffLook, x: number, y: number): boolean {
  const ay = Math.abs(y);
  return x >= sternX(look, ay) && ay <= halfBeam(look, x);
}

/** The half-hull outline (y >= 0) as a polyline from the stern on the axis, round the transom corner, along the side
 *  to the bow on the axis: [x0, y0, x1, y1, ...]. */
export function halfOutline(look: SkiffLook, n = 72): number[] {
  const h = look.hull, L = h.length, w0 = halfBeam(look, -L / 2);
  const pts: number[] = [];
  for (let i = 0; i <= 8; i++) { const y = (w0 * i) / 8; pts.push(sternX(look, y), y); }
  // the side: start where the transom curve meets the side, so the polyline never doubles back
  const x0 = sternX(look, w0);
  for (let i = 1; i <= n; i++) { const x = x0 + ((L / 2 - x0) * i) / n; pts.push(x, halfBeam(look, x)); }
  pts[pts.length - 1] = 0;
  return pts;
}

/** Squared distance from (x, y) to the segment a-b. */
function seg2(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  let t = ((x - ax) * dx + (y - ay) * dy) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - x, ey = ay + dy * t - y;
  return ex * ex + ey * ey;
}
const seg = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => Math.sqrt(seg2(x, y, ax, ay, bx, by));

/** Distance from (x, y) to a polyline. */
function polyDist(p: number[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const d = seg2(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Signed distance to the hull outline (units, + inside); the transom's axis point counts as an edge too. */
export function hullDist(look: SkiffLook, outline: number[], x: number, y: number): number {
  const ay = Math.abs(y);
  const d = polyDist(outline, x, ay);
  return inHull(look, x, ay) ? d : -d;
}

/** hullDist on a pixel grid (half rows), fast: the distance to the side along its local normal (per column) and to the
 *  transom along its normal (per row), the nearer of the two; exact on straight edges, within a few hundredths of a
 *  unit at the corners (tested against hullDist). */
export function hullField(look: SkiffLook, w: number, rows: number, ax: number): Float32Array {
  const outline = halfOutline(look);
  const S = look.scale, L = look.hull.length, f = new Float32Array(w * rows), e = 0.5 / S;
  const sx = new Float32Array(rows), sk = new Float32Array(rows);
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) / S, w0 = halfBeam(look, -L / 2);
    sx[r] = sternX(look, y);
    const sl = y < w0 ? (sternX(look, y + e) - sternX(look, y - e)) / (2 * e) : 0;
    sk[r] = 1 / Math.sqrt(1 + sl * sl);
  }
  const w0 = halfBeam(look, -L / 2);
  for (let i = 0; i < w; i++) {
    const x = (i + 0.5 - ax) / S;
    const xx = Math.max(-L / 2, x);
    const hb = x < -L / 2 ? w0 : halfBeam(look, xx), sl = x < -L / 2 ? 0 : (halfBeam(look, xx + e) - halfBeam(look, xx - e)) / (2 * e);
    const ck = 1 / Math.sqrt(1 + sl * sl);
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) / S;
      const d = x >= L / 2 ? -Math.hypot(x - L / 2, y) : Math.min((hb - y) * ck, (x - sx[r]) * sk[r]);
      // the transom corners and the bow tip, near the edge: exact (few pixels)
      f[r * w + i] = Math.abs(d) < 2.5 && (x < -L / 2 + 4 || x > L / 2 - 4) ? hullDist(look, outline, x, y) : d;
    }
  }
  return f;
}

/** Part placement (units from the middle along the axis): read by the draw code and the tests. */
export function parts(look: SkiffLook) {
  const h = look.hull;
  return {
    crystal: h.crystalAt, socket: h.socketAt, mast: h.mastAt, thwarts: h.thwarts,
    pennantTip: h.socketAt - look.pennant.length,
    /** The wreck's cut line (x at beam y): jagged along plank lines, the same every build. */
    cutAt: (y: number) => wreckCut(look, y),
  };
}

export function wreckCut(look: SkiffLook, y: number): number {
  const w = look.wreck, k = Math.floor((y + look.hull.beam) / (look.hull.beam / look.hull.strakes / 2));
  return w.cut + ((hash(k * 7 + 3) * 2 - 1) * w.jag);
}

// ------------------------------------------------------------------------------------------------ small maths
/** A stable 0..1 hash of an integer. */
export function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
/** A stable 0..1 hash of a string (a skiff's id: its bob phase). */
export function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return hash(h);
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Value noise (smooth), deterministic. */
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (i: number, j: number) => hash(i * 374761 + j * 668265 + seed * 1013);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Bilinear texture sample (wrapping) into out[0..2], 0..255. */
function sample(t: Tex, u: number, v: number, out: number[]): void {
  const w = t.w, h = t.h;
  u = ((u % w) + w) % w; v = ((v % h) + h) % h;
  const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
  const x1 = (x0 + 1) % w, y1 = (y0 + 1) % h;
  const ch = t.data.length / (w * h) >= 4 ? 4 : t.data.length / (w * h) >= 3 ? 3 : 1;
  for (let k = 0; k < 3; k++) {
    const kk = ch === 1 ? 0 : k;
    const a = t.data[(y0 * w + x0) * ch + kk], b = t.data[(y0 * w + x1) * ch + kk];
    const c = t.data[(y1 * w + x0) * ch + kk], d = t.data[(y1 * w + x1) * ch + kk];
    out[k] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }
}

// ------------------------------------------------------------------------------------------------ layers
/** A texture with its contrast scaled about its mean (done once per build). */
function contrast(t: Tex, k: number): Tex {
  if (k === 1) return t;
  const n = t.w * t.h, ch = t.data.length / n, src = t.data, d = new Uint8ClampedArray(src.length), cc = Math.min(3, ch);
  d.set(src);
  for (let c = 0; c < cc; c++) {
    let sum = 0;
    for (let i = c; i < src.length; i += ch) sum += src[i];
    const off = (sum / n) * (1 - k);
    for (let i = c; i < src.length; i += ch) d[i] = off + src[i] * k;
  }
  return { w: t.w, h: t.h, data: d };
}

/** One rendered layer: straight-alpha RGBA, and the pixel where the hull's middle (or the sprite's centre) sits. */
export interface Layer { w: number; h: number; data: Uint8ClampedArray; ax: number; ay: number }

/** A dye-free layer (sail or trim): its alpha, and per pixel what the dye pass needs (4 numbers). Computed once per
 *  flutter frame and shared by every team; only the y >= 0 half is shaded (the tint mirrors it). */
interface Shape { w: number; h: number; ax: number; a: Uint8ClampedArray; v: Float32Array }
function shape(w: number, h: number, ax: number, scale: number, px: (x: number, y: number, out: number[]) => number, xs?: [number, number]): Shape {
  const a = new Uint8ClampedArray(w * h), v = new Float32Array(w * h * 4), out = [0, 0, 0, 0], half = h / 2;
  const i0 = xs ? Math.max(0, Math.floor(xs[0] * scale + ax)) : 0, i1 = xs ? Math.min(w, Math.ceil(xs[1] * scale + ax)) : w;
  for (let j = half; j < h; j++) {
    const y = (j + 0.5 - half) / scale;
    for (let i = i0; i < i1; i++) {
      const al = px((i + 0.5 - ax) / scale, y, out);
      if (al <= 0) continue;
      const p = j * w + i;
      a[p] = Math.round(clamp01(al) * 255);
      v[p * 4] = out[0]; v[p * 4 + 1] = out[1]; v[p * 4 + 2] = out[2]; v[p * 4 + 3] = out[3];
    }
  }
  return { w, h, ax, a, v };
}
/** One team's layer from a shape: tint(x, y, the pixel's 4 numbers at offset q, rgb out) colours each covered pixel. */
function tinted(s: Shape, scale: number, tint: (x: number, y: number, v: Float32Array, q: number, out: number[]) => void): Layer {
  const L = newLayer(s.w, s.h, s.ax, s.h / 2), d = L.data, out = [0, 0, 0], half = s.h / 2;
  for (let j = half; j < s.h; j++) {
    const y = (j + 0.5 - half) / scale, m = s.h - 1 - j;
    for (let i = 0; i < s.w; i++) {
      const p = j * s.w + i, al = s.a[p];
      if (!al) continue;
      tint((i + 0.5 - s.ax) / scale, y, s.v, p * 4, out);
      const o = p * 4, o2 = (m * s.w + i) * 4;
      d[o] = d[o2] = out[0]; d[o + 1] = d[o2 + 1] = out[1]; d[o + 2] = d[o2 + 2] = out[2]; d[o + 3] = d[o2 + 3] = al;
    }
  }
  return L;
}

/** A copy of a layer's shape (alpha) in one flat colour. */
function recolour(l: Layer, rgb: RGB): Layer {
  const o = newLayer(l.w, l.h, l.ax, l.ay), d = o.data, a = l.data;
  for (let i = 0; i < d.length; i += 4) if (a[i + 3]) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = a[i + 3]; }
  return o;
}

function newLayer(w: number, h: number, ax: number, ay: number): Layer {
  return { w, h, data: new Uint8ClampedArray(w * h * 4), ax, ay };
}

/** Renders a symmetric layer: `px(x, y, out)` is called for the half y >= 0 only (pixel centres, units) and returns
 *  the alpha (0..1) with the colour in out; each row is copied to its mirror row. h is even, the axis between rows. */
/** A layer drawn by px for the y >= 0 half and mirrored. */
function mirrored(w: number, h: number, ax: number, scale: number, px: (x: number, y: number, out: number[]) => number): Layer {
  const L = newLayer(w, h, ax, h / 2);
  const out = [0, 0, 0];
  const half = h / 2;
  for (let j = half; j < h; j++) {
    const y = (j + 0.5 - half) / scale;
    const m = h - 1 - j;
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5 - ax) / scale;
      const a = px(x, y, out);
      if (a <= 0) continue;
      const o = (j * w + i) * 4, o2 = (m * w + i) * 4;
      const r = out[0], g = out[1], b = out[2], al = Math.round(clamp01(a) * 255);
      L.data[o] = L.data[o2] = r; L.data[o + 1] = L.data[o2 + 1] = g; L.data[o + 2] = L.data[o2 + 2] = b;
      L.data[o + 3] = L.data[o2 + 3] = al;
    }
  }
  return L;
}

/** The hull canvas: from the pennant's tip to past the bow, the full beam plus a margin. */
function hullFrame(look: SkiffLook) {
  const S = look.scale, h = look.hull;
  const x0 = h.socketAt - look.pennant.length - 1, x1 = h.length / 2 + 1.5;
  const half = Math.max(h.beam / 2, look.sail.yardSpan / 2) + 1;
  const w = Math.ceil((x1 - x0) * S), hh = 2 * Math.ceil(half * S);
  return { w, h: hh, ax: Math.round(-x0 * S) };
}

interface Ctx {
  look: SkiffLook; tex: SkiffTextures; outline: number[]; c: number[]; fits: number[][];
  /** hullDist at the hull frame's pixel centres, half rows only (computed once: every layer looks it up). */
  field: Float32Array; fw: number; fh: number; fax: number;
}

/** hullDist looked up in the field (pixel centres of the hull frame grid, or any grid offset from it by whole px). */
function dist(k: Ctx, x: number, y: number): number {
  const i = Math.floor(x * k.look.scale + k.fax), r = Math.floor(Math.abs(y) * k.look.scale);
  if (i < 0 || i >= k.fw || r >= k.fh) return -99;
  return k.field[r * k.fw + i];
}

/** The neutral hull: planks with tarred seams and butt joints, the gunwale and its bronze cap, two thwarts, the mast
 *  step, the crystal seat and the pennant socket; lit from straight above (interior darker toward the keel, a lit rim
 *  all round, ambient occlusion under the gunwale and either side of the thwarts and fittings). */
function hullPixel(k: Ctx, x: number, y: number, out: number[]): number {
  const { look, tex, c } = k, h = look.hull, S = look.scale, lt = look.light, col = look.colors;
  const d = dist(k, x, y);
  const a = clamp01(d * S + 0.5);
  if (a <= 0) return 0;
  const wear = vnoise(x * 0.35, y * 0.35, 11);
  const fit = (cx: number) => Math.hypot(x - cx, y);
  // bronze fittings on the floor: crystal seat, mast step, pennant socket (rings, AO round them)
  const fits = k.fits;
  for (let q = 0; q < fits.length; q++) {
    const cx = fits[q][0], r = fits[q][1];
    const rr = fit(cx);
    if (rr < r) {
      sample(tex.bronze, x * S * look.texScale.bronze + 91, y * S * look.texScale.bronze + 17, c);
      const ring = rr > r * 0.62 ? lt.rimLit : 0.75; // a lit ring with a darker socket
      const worn = smooth(0.55, 0.8, wear) * smooth(r * 0.55, r * 0.95, rr);
      for (let i = 0; i < 3; i++) out[i] = Math.min(255, (c[i] * col.bronze[i] * (1 - worn) + col.bronzeWorn[i] * worn) * ring);
      return a;
    }
  }
  if (d < h.rim) { // the bronze cap on the gunwale: lit, worn bright on its crest
    sample(tex.bronze, x * S * look.texScale.bronze, y * S * look.texScale.bronze, c);
    const crest = 1 - Math.abs(d / h.rim - 0.5) * 2;
    const worn = smooth(0.62, 0.95, wear + 0.2 * crest);
    const lit = 0.85 + (lt.rimLit - 0.85) * crest;
    for (let i = 0; i < 3; i++) out[i] = Math.min(255, (c[i] * col.bronze[i] * (1 - worn) + col.bronzeWorn[i] * worn) * lit);
    return a;
  }
  if (d < h.rim + h.gunwale) { // the gunwale's top: one lit board following the sheer
    sample(tex.wood, x * S * look.texScale.wood + 37, (d * S) * look.texScale.wood + 211, c);
    const lit = lt.gunwaleLit * (0.92 + 0.08 * Math.sin(((d - h.rim) / h.gunwale) * Math.PI));
    for (let i = 0; i < 3; i++) out[i] = Math.min(255, c[i] * col.gunwale[i] * lit * (1 + lt.wear * (wear - 0.5)));
    return a;
  }
  // the interior: strakes following the hull's curve
  const inner = halfBeam(look, x) - h.rim - h.gunwale;
  const v = inner > 0.05 ? Math.min(1, Math.abs(y) / inner) : 1;
  const n = h.strakes;
  const sv = v * (n - 0.5) + 0.5; // the keel plank straddles the axis
  const k0 = Math.floor(sv);
  const fr = sv - k0;
  const plankW = inner / (n - 0.5);
  const seamD = Math.min(fr, 1 - fr) * plankW;
  // per-plank grain offsets, butt joints
  const gx = x * S * look.texScale.wood + hash(k0 * 13 + 5) * 256;
  const gy = fr * plankW * S * look.texScale.wood + k0 * 41;
  sample(tex.wood, gx, gy, c);
  const butt = -h.length / 2 + 4 + hash(k0 * 31 + 7) * (h.length - 10);
  const isButt = Math.abs(x - butt) < h.butt && k0 > 0;
  // light: darker toward the keel, AO under the gunwale's inner edge
  const depth = 1 - lt.interiorDark * (1 - v);
  const under = d - h.rim - h.gunwale;
  let ao = 1 - lt.ao * (1 - smooth(0, h.aoBand, under));
  // the thwarts (raised cross planks) and their AO on the floor
  for (let q = 0; q < h.thwarts.length; q++) {
    const tx = h.thwarts[q];
    const dx = Math.abs(x - tx);
    if (dx < h.thwartWidth / 2) {
      sample(tex.wood, Math.abs(y) * S * look.texScale.wood + tx * 17, (x - tx) * S * look.texScale.wood + 400, c);
      const edge = smooth(h.thwartWidth / 2, h.thwartWidth / 2 - 0.35, dx);
      const lit = lt.thwartLit * (0.82 + 0.18 * edge);
      const aoT = 1 - lt.ao * 0.7 * (1 - smooth(0, 0.9, under)); // where it meets the gunwale
      for (let i = 0; i < 3; i++) out[i] = Math.min(255, c[i] * col.gunwale[i] * lit * aoT);
      return a;
    }
    ao *= 1 - lt.ao * 0.8 * (1 - smooth(h.thwartWidth / 2, h.thwartWidth / 2 + 1.1, dx));
  }
  for (let q = 0; q < fits.length; q++) ao *= 1 - lt.ao * 0.6 * (1 - smooth(fits[q][1], fits[q][1] + 0.8, fit(fits[q][0])));
  const shade = depth * ao * (1 + lt.wear * (wear - 0.5));
  if (seamD < h.seam || isButt) { // tarred seams: dark, but still wood-toned under the tar
    for (let i = 0; i < 3; i++) out[i] = col.tar[i] * (1 - lt.seamWood) + c[i] * col.wood[i] * shade * lt.seamWood;
    return a;
  }
  const bevel = 0.9 + 0.1 * smooth(0, 0.35, seamD); // plank edges round off into the seam
  for (let i = 0; i < 3; i++) out[i] = Math.min(255, c[i] * col.wood[i] * shade * bevel);
  return a;
}

/** The emblem's signed distance (units, + inside the stroke) in sail space (+x toward the bow, y across). */
export function emblemDist(look: SkiffLook, id: EmblemId, x: number, y: number): number {
  const s = look.emblemSize, w = look.emblemStroke / 2, ay = Math.abs(y);
  switch (id) {
    case "flame": // a double upward chevron (pointing at the bow), like a flame's tongues
      return w - Math.min(seg(x, ay, -s * 0.35, s * 0.85, s * 0.75, 0), seg(x, ay, -s * 0.95, s * 0.6, -s * 0.15, 0));
    case "leaf": // a vertical stroke with two barbs reaching up and out (toward the bow)
      return w - Math.min(seg(x, ay, -s, 0, s, 0), seg(x, ay, -s * 0.15, 0, s * 0.6, s * 0.8));
    case "moon": { // a crescent opening toward the stern
      const r1 = Math.hypot(x, y) - s * 0.95, r2 = Math.hypot(x + s * 0.55, y) - s * 0.8;
      return Math.min(-r1, r2);
    }
    case "sun": // a ring with a dot
      return Math.max(w - Math.abs(Math.hypot(x, y) - s * 0.85), s * 0.28 - Math.hypot(x, y));
  }
}

const sailHalf = (look: SkiffLook) => look.sail.span / 2;

/** The sail's trailing (aft) edge at beam y for a flutter frame: a scalloped canvas edge. */
function sailAft(look: SkiffLook, f: number, ay: number): number {
  const sl = look.sail, fl = sl.flutter[f % sl.flutter.length];
  return sl.at - sl.length / 2 + fl.amp * (0.5 + 0.5 * Math.sin(ay * 1.3 + fl.phase)) * smooth(0.5, sailHalf(look), ay + 1);
}

/** The dye layer (one team, one flutter frame): sail with emblem and yard, the hull stripe, the stern pennant.
 *  The sail is also the wreck's third piece. */
/** The sail of flutter frame f, before its dye: out = the yard's colour (out[3] = 0), or for canvas out[0] = its light
 *  and out[1] = the weave (out[3] = 1); returns the alpha. tintSail puts each team's dye and emblem on it. */
function sailPixel(k: Ctx, f: number, x: number, y: number, out: number[]): number {
  const { look, tex, c } = k, S = look.scale, sl = look.sail, col = look.colors;
  const fl = sl.flutter[f % sl.flutter.length];
  out[3] = 0;
  // the yard: a spar across the sail's leading edge, bronze-capped
  const yardX = sl.at + sl.length / 2 - sl.yard / 2 + fl.shift * 0.3;
  if (Math.abs(x - yardX) < sl.yard / 2 && y < sl.yardSpan / 2) {
    const cap = y > sl.yardSpan / 2 - 0.7;
    if (cap) { sample(tex.bronze, x * S * 2, y * S * 2, c); for (let i = 0; i < 3; i++) out[i] = Math.min(255, c[i] * col.bronze[i] * look.light.rimLit); }
    else {
      sample(tex.wood, y * S + 300, (x - yardX) * S * 2 + 120, c);
      const round = 0.75 + 0.35 * Math.cos(((x - yardX) / (sl.yard / 2)) * Math.PI / 2);
      for (let i = 0; i < 3; i++) out[i] = Math.min(255, c[i] * col.yard[i] * round);
    }
    return clamp01((sl.yardSpan / 2 - y) * S + 0.5);
  }
  // the sail: canvas dyed in the team colour, billowing, panel seams, a bolt-rope edge, the emblem
  const fore = sl.at + sl.length / 2, aft = sailAft(look, f, y);
  const half = sailHalf(look) - 0.25 * (1 - Math.cos(((x - aft) / (fore - aft)) * Math.PI)) * 0.5;
  if (x >= aft && x <= fore && y <= half) {
    const edgeA = clamp01(Math.min(x - aft, fore - x, half - y) * S + 0.5);
    sample(tex.canvas, x * S * look.texScale.canvas, y * S * look.texScale.canvas, c);
    const weave = c[0] / 255;
    const u = (x - aft) / (fore - aft); // 0 at the aft edge, 1 at the yard
    const bil = Math.sin(Math.PI * Math.min(1, Math.max(0, u + fl.shift * 0.2)));
    const across = 1 - 0.18 * Math.pow(y / sailHalf(look), 2);
    let lit = (1 - look.light.sailLit) + look.light.sailLit * 2 * bil * sl.billow * 2.8;
    lit *= across * (0.86 + 0.28 * weave);
    // panel seams across the beam, the bolt rope round the edge
    const pw = sl.span / sl.panels, pf = ((y + sl.span / 2) % pw) / pw;
    if (Math.min(pf, 1 - pf) * pw < 0.09) lit *= 0.82;
    if (Math.min(x - aft, fore - x, half - y) < sl.bolt) lit *= 0.8;
    out[0] = lit; out[1] = weave; out[3] = 1;
    return edgeA;
  }
  return 0;
}

/** The trim (one team, one ripple frame): the stern pennant and the hull stripe. */
/** The trim of ripple frame f before its dye: out[0] = the light the dye is multiplied by; returns the alpha. */
function trimPixel(k: Ctx, f: number, x: number, y: number, out: number[]): number {
  const { look, tex, c } = k, S = look.scale, h = look.hull;
  // the stern pennant: a dyed tongue of canvas streaming aft from the socket
  const pn = look.pennant, px = h.socketAt - x;
  if (px > 0 && px < pn.length) {
    const t = px / pn.length;
    const wv = pn.width * (1 - t) * (0.75 + 0.25 * Math.cos(t * 6 + pn.ripple[f % pn.ripple.length]));
    if (y < wv) {
      sample(tex.canvas, x * S + 77, y * S, c);
      const lit = (0.75 + 0.25 * Math.cos(t * 6 + pn.ripple[f % pn.ripple.length] + 1.2)) * (0.85 + 0.25 * c[0] / 255);
      out[0] = lit;
      return clamp01((wv - y) * S + 0.5);
    }
  }
  // the hull stripe: dye painted on the gunwale board, worn through in places
  const d = dist(k, x, y);
  if (d >= h.rim && d < h.rim + h.gunwale && x > h.stripe[0] && x < h.stripe[1]) {
    const wear = vnoise(x * 0.9, y * 0.9, 29);
    if (wear > 0.78) return 0;
    sample(tex.wood, x * S + 37, d * S + 211, c);
    const g = c[0] / 255;
    out[0] = (0.7 + 0.5 * g) * look.light.gunwaleLit;
    return 0.92 * smooth(0.78, 0.66, wear) * clamp01(Math.min(x - h.stripe[0], h.stripe[1] - x) * 2);
  }
  return 0;
}


/** Every layer and sprite of one look, for these team dyes: what the atlas packs (keys: frameKeys). */
export function renderSkiffLayers(look: SkiffLook, dyes: string[], tex: SkiffTextures): Map<string, Layer> {
  const S = look.scale;
  const h = look.hull;
  const fr = hullFrame(look);
  const outline = halfOutline(look);
  tex = { wood: contrast(tex.wood, look.texContrast.wood), bronze: contrast(tex.bronze, look.texContrast.bronze), canvas: tex.canvas };
  const fh = fr.h / 2, field = hullField(look, fr.w, fh, fr.ax);
  const k: Ctx = { look, tex, outline, c: [0, 0, 0], fits: [[h.crystalAt, h.seat], [h.mastAt, h.mastFoot], [h.socketAt, h.socket]], field, fw: fr.w, fh, fax: fr.ax };
  const out = new Map<string, Layer>();
  out.set("hull", mirrored(fr.w, fr.h, fr.ax, S, (x, y, o) => hullPixel(k, x, y, o)));
  const nFrames = look.sail.flutter.length;
  // the sail (its own small frame: it leans into turns, and is the wreck's third piece) and the trim (the pennant and
  // the hull stripe, spanning the pennant's tip to the stripe's end): shaded once per flutter frame, then dyed per team
  const sw = Math.ceil((look.sail.length + 2) * S), sh = 2 * Math.ceil((look.sail.yardSpan / 2 + 1) * S);
  const sax = Math.round((look.sail.length / 2 + 1 - look.sail.at) * S);
  const tx: [number, number] = [h.socketAt - look.pennant.length - 1, h.stripe[1] + 1];
  const sails: Shape[] = [], trims: Shape[] = [];
  for (let f = 0; f < nFrames; f++) {
    sails.push(shape(sw, sh, sax, S, (x, y, o) => sailPixel(k, f, x, y, o)));
    trims.push(shape(fr.w, fr.h, fr.ax, S, (x, y, o) => trimPixel(k, f, x, y, o), tx));
  }
  dyes.forEach((css, t) => {
    const dye = hex(css);
    const col = look.colors, emblem = look.emblems[t % look.emblems.length];
    const em = look.emblemLightOn[t % look.emblemLightOn.length] ? col.emblemLight : col.emblemDark;
    for (let f = 0; f < nFrames; f++) {
      out.set(`sail${t}_${f}`, tinted(sails[f], S, (x, y, v, q, o) => {
        if (!v[q + 3]) { o[0] = v[q]; o[1] = v[q + 1]; o[2] = v[q + 2]; return; } // the yard: no dye
        // canvas = dye mixed into stained off-white, under the team's emblem
        const lit = v[q], weave = v[q + 1];
        const ea = clamp01(emblemDist(look, emblem, x - look.sail.at, y) * S + 0.5) * 0.9;
        for (let i = 0; i < 3; i++) o[i] = Math.min(255, (dye[i] * 0.88 + col.canvas[i] * 0.12) * lit * (1 - ea) + em[i] * (0.8 + 0.2 * weave) * ea);
      }));
      out.set(`trim${t}_${f}`, tinted(trims[f], S, (_x, _y, v, q, o) => { for (let i = 0; i < 3; i++) o[i] = Math.min(255, dye[i] * v[q]); }));
    }
  });
  // silhouettes: flash (pale) and dark (the chasm colour), same frame as the hull
  // (the outline of the hull, its first-frame sail and pennant: their layers' alphas combined, no second trace)
  const flash = newLayer(fr.w, fr.h, fr.ax, fr.h / 2), hullA = out.get("hull")!.data, fc = look.colors.flash;
  const sail0 = sails[0], trim0 = trims[0], sdx = sax - fr.ax, sdy = sh / 2 - fr.h / 2;
  for (let j = fr.h / 2; j < fr.h; j++) {
    const js = j + sdy, m = fr.h - 1 - j;
    for (let i = 0; i < fr.w; i++) {
      const p = j * fr.w + i, is = i + sdx;
      let a = Math.max(hullA[p * 4 + 3], trim0.a[p]);
      if (is >= 0 && is < sw && js < sh) a = Math.max(a, sail0.a[js * sw + is]);
      if (!a) continue;
      const o = p * 4, o2 = (m * fr.w + i) * 4;
      flash.data[o] = flash.data[o2] = fc[0]; flash.data[o + 1] = flash.data[o2 + 1] = fc[1]; flash.data[o + 2] = flash.data[o2 + 2] = fc[2];
      flash.data[o + 3] = flash.data[o2 + 3] = a;
    }
  }
  out.set("flash", flash);
  out.set("dark", recolour(flash, look.colors.chasm)); // the same shape: copy it, don't trace it twice
  // the shadow: the hull blurred, straight from its distance field (a gaussian of sigma 0.55 x blur across an edge is
  // ~ a smoothstep over +-2 sigma; no blur passes). The thin pennant casts too little to show and is left out.
  const sg = 2 * 0.55 * look.shadow.blur, sc = look.colors.shadow;
  out.set("shadow", mirrored(fr.w, fr.h, fr.ax, S, (x, y, o) => { o[0] = sc[0]; o[1] = sc[1]; o[2] = sc[2]; return smooth(-sg, sg, dist(k, x, y)); }));
  // the keel glow: a soft cyan-white pool under the hull, its centre at the frame's anchor
  const g = look.glow, gw = 2 * Math.ceil(g.rx * S), gh = 2 * Math.ceil(g.ry * S);
  out.set("glow", mirrored(gw, gh, gw / 2, S, (x, y, o) => {
    const r = Math.hypot(x / g.rx, y / g.ry);
    if (r >= 1) return 0;
    const core = smooth(0.55, 0, r);
    for (let i = 0; i < 3; i++) o[i] = look.colors.glow[i] + (255 - look.colors.glow[i]) * core * 0.6;
    return Math.pow(1 - r, 1.8) * 0.85;
  }));
  // the prow crystal + aim spur (anchor = the crystal's centre; +x points along the aim)
  const cr = look.crystal, cw = Math.ceil((cr.length / 2 + cr.spur + cr.halo) * S) + Math.ceil((cr.length / 2 + cr.halo) * S);
  const ch = 2 * Math.ceil((cr.width / 2 + cr.halo) * S);
  out.set("crystal", mirrored(cw, ch, Math.ceil((cr.length / 2 + cr.halo) * S), S, (x, y, o) => {
    const hl = cr.length / 2, hw = cr.width / 2;
    // an elongated hexagonal gem: |x|/hl + y/hw <= 1, flat sides in the middle third
    const gem = Math.max(Math.abs(x) / hl - 0.35, 0) / 0.65 + y / hw;
    if (gem <= 1) {
      const ridge = 1 - y / hw; // lit along the ridge, darker facets
      const fore = x > 0 ? 1 : 0.82;
      for (let i = 0; i < 3; i++) o[i] = Math.min(255, look.colors.crystal[i] * (0.7 + 0.3 * ridge * fore) + (look.colors.crystalCore[i] - look.colors.crystal[i]) * Math.pow(ridge, 3) * 0.8);
      return clamp01((1 - gem) * hw * S + 0.5);
    }
    // the spur: a tapering bright line ahead of the gem
    const sx = x - hl;
    if (sx > 0 && sx < cr.spur) {
      const t = sx / cr.spur, wv = cr.spurWidth / 2 * (1 - t);
      if (y < wv + 0.5) {
        for (let i = 0; i < 3; i++) o[i] = look.colors.crystalCore[i];
        return clamp01((wv - y) * S + 0.5) * (1 - t * 0.6) + clamp01(1 - y / (wv + 0.5)) * 0.25 * (1 - t);
      }
    }
    // a soft halo round the gem
    const hd = Math.max(0, gem - 1) * hw;
    if (hd < cr.halo) { for (let i = 0; i < 3; i++) o[i] = look.colors.glow[i]; return 0.35 * Math.pow(1 - hd / cr.halo, 2); }
    return 0;
  }));
  // the spawn ward: a thin shell with a refracting rim and rune glints
  const sd = look.shield, sr = Math.ceil((sd.r + sd.width + sd.glint + 1) * S) * 2;
  out.set("shield", mirrored(sr, sr, sr / 2, S, (x, y, o) => {
    const r = Math.hypot(x, y), d = Math.abs(r - sd.r);
    let a = 0;
    if (r < sd.r) a = sd.fill * (0.5 + 0.5 * r / sd.r);
    const rim = Math.max(0, 1 - d / sd.width);
    a = Math.max(a, rim * rim * 0.9);
    // inner refraction line
    a = Math.max(a, Math.max(0, 1 - Math.abs(r - (sd.r - sd.width * 1.4)) / 0.35) * 0.35);
    // glints: small diamonds round the rim
    let gd = d / (sd.glint * 0.6); // off the rim band no glint reaches: skip the angle
    if (gd < 1) {
      const ang = Math.atan2(y, x), step = (Math.PI * 2) / sd.glints;
      gd += (Math.abs(((ang + step / 2) % step) - step / 2) * sd.r) / sd.glint; // + arc distance to the nearest glint
    }
    if (gd < 1) a = Math.max(a, 1 - gd);
    for (let i = 0; i < 3; i++) o[i] = look.colors.glow[i] + (255 - look.colors.glow[i]) * Math.min(1, rim + (gd < 1 ? 1 - gd : 0));
    return a;
  }));
  // the wreck: bow and stern halves of the neutral hull, cut along a jagged plank line
  const hull = out.get("hull")!;
  const bow = newLayer(hull.w, hull.h, hull.ax, hull.ay), stern = newLayer(hull.w, hull.h, hull.ax, hull.ay);
  for (let j = 0; j < hull.h; j++) {
    const cut = wreckCut(look, (j + 0.5 - hull.ay) / S) * S + hull.ax - 0.5; // pixel i is bow side when i > cut
    const row = j * hull.w * 4, first = Math.min(hull.w, Math.max(0, Math.floor(cut) + 1)) * 4;
    bow.data.set(hull.data.subarray(row + first, row + hull.w * 4), row + first);
    stern.data.set(hull.data.subarray(row, row + first), row);
  }
  out.set("wreckBow", bow);
  out.set("wreckStern", stern);
  // small sprites: a splinter, a cyan mote, an ember, a mist puff, a scorch mark
  const blob = (r: number, rgb: RGB, alpha: number, pow: number, sx = 1) => {
    const n = 2 * Math.ceil(r * S * sx);
    return mirrored(n, 2 * Math.ceil(r * S), n / 2, S, (x, y, o) => {
      const d = Math.hypot(x / sx, y) / r;
      if (d >= 1) return 0;
      o[0] = rgb[0]; o[1] = rgb[1]; o[2] = rgb[2];
      return alpha * Math.pow(1 - d, pow);
    });
  };
  out.set("splinter", mirrored(Math.ceil(3.2 * S), 2 * Math.ceil(0.6 * S), Math.ceil(1.6 * S), S, (x, y, o) => {
    const t = Math.abs(x) / 1.6;
    if (t >= 1 || y > 0.45 * (1 - t)) return 0;
    for (let i = 0; i < 3; i++) o[i] = look.colors.splinter[i] * (0.8 + 0.3 * (1 - t));
    return 1;
  }));
  out.set("mote", blob(1.3, look.colors.glow, 0.9, 1.6));
  out.set("ember", blob(1.1, look.colors.ember, 1, 1.3));
  out.set("mist", blob(6, look.colors.mist, 0.55, 1.5));
  out.set("scorch", mirrored(2 * Math.ceil(9 * S), 2 * Math.ceil(6 * S), Math.ceil(9 * S), S, (x, y, o) => {
    const n = vnoise(x * 0.5 + 9, y * 0.5, 41);
    const d = Math.hypot(x / 9, y / 6) + (n - 0.5) * 0.35;
    if (d >= 1) return 0;
    o[0] = look.colors.scorch[0]; o[1] = look.colors.scorch[1]; o[2] = look.colors.scorch[2];
    return 0.75 * smooth(1, 0.45, d);
  }));
  return out;
}

/** The frame keys the draw code needs, for n teams. */
export function frameKeys(look: SkiffLook, teams: number): string[] {
  const keys = ["hull", "flash", "dark", "shadow", "glow", "crystal", "shield", "wreckBow", "wreckStern", "splinter", "mote", "ember", "mist", "scorch"];
  for (let t = 0; t < teams; t++) {
    for (let f = 0; f < look.sail.flutter.length; f++) keys.push(`sail${t}_${f}`, `trim${t}_${f}`);
  }
  return keys;
}

// ------------------------------------------------------------------------------------------------ atlas packing
export interface Frame { x: number; y: number; w: number; h: number; ax: number; ay: number }
export const ATLAS_MAX = 2048;

/** Shelf-packs frames (1 px gutter) into a canvas no wider than ATLAS_MAX; returns placements and the atlas size. */
export function packAtlas(sizes: Map<string, { w: number; h: number; ax: number; ay: number }>, maxW = ATLAS_MAX): { w: number; h: number; frames: Record<string, Frame> } {
  const items = [...sizes.entries()].sort((a, b) => b[1].h - a[1].h || b[1].w - a[1].w);
  const frames: Record<string, Frame> = {};
  let x = 0, y = 0, rowH = 0, w = 0;
  for (const [key, s] of items) {
    if (x + s.w > maxW) { x = 0; y += rowH + 1; rowH = 0; }
    frames[key] = { x, y, w: s.w, h: s.h, ax: s.ax, ay: s.ay };
    x += s.w + 1;
    rowH = Math.max(rowH, s.h);
    w = Math.max(w, x);
  }
  return { w, h: y + rowH, frames };
}

// ------------------------------------------------------------------------------------------------ states -> pose
/** What a skiff is doing this frame (all times in seconds). */
export interface SkiffState {
  heading: number; aim: number; vx: number; vy: number;
  thrusting: boolean; thrustAge: number; turnRate: number;
  carry: boolean;
  /** Seconds of spawn ward left (0 = none). */
  shield: number;
  hitAge: number; hitDir: number;
  /** Seconds into a chasm fall (< 0 = not falling); fallSide: +1 / -1, the side it went over. */
  fallT: number; fallSide: number;
  /** Seconds since it was wrecked (< 0 = whole). */
  wreckT: number;
  /** Per-skiff bob phase 0..1 (hashId), and the sail's flutter phase (frames advanced, integrated with speed). */
  phase: number; sailPhase: number;
}

export interface SkiffPose {
  /** Hull rotation (radians) and scales along (sx) and across (sy) the hull. */
  rot: number; sx: number; sy: number;
  /** World offset of the hull (the hit jolt). */
  dx: number; dy: number;
  /** Screen-space shadow offset (never rotated) and its opacity. */
  shadowDx: number; shadowDy: number; shadowAlpha: number;
  /** Keel glow opacity, stretch along the hull and its shift aft (units). */
  glow: number; glowStretch: number; glowDx: number;
  sailFrame: number; sailDy: number;
  crystalRot: number;
  alpha: number; dark: number; flash: number;
  shieldAlpha: number; shieldRot: number;
  /** The bank (-1..1, + = turning clockwise on screen) and the fall's tilt (radians), for tests and effects. */
  bank: number; tilt: number; scale: number;
}

export function newPose(): SkiffPose {
  return { rot: 0, sx: 1, sy: 1, dx: 0, dy: 0, shadowDx: 0, shadowDy: 0, shadowAlpha: 1, glow: 0, glowStretch: 1, glowDx: 0,
    sailFrame: 0, sailDy: 0, crystalRot: 0, alpha: 1, dark: 0, flash: 0, shieldAlpha: 0, shieldRot: 0, bank: 0, tilt: 0, scale: 1 };
}

export function newState(): SkiffState {
  return { heading: 0, aim: 0, vx: 0, vy: 0, thrusting: false, thrustAge: 99, turnRate: 0, carry: false, shield: 0,
    hitAge: 99, hitDir: 0, fallT: -1, fallSide: 1, wreckT: -1, phase: 0, sailPhase: 0 };
}

/** The Menagerie's loop length (s): the bob (1.4 s) and the glow flicker's periods divide it, so loops are seamless. */
export const LOOP = 8.4;
const TAU = Math.PI * 2;

/** The pose of a skiff in `state` at time t (s), written into out (no allocation). Every look number from SKIFF_LOOK. */
export function skiffPose(look: SkiffLook, st: SkiffState, t: number, out: SkiffPose = newPose()): SkiffPose {
  const m = look.motion, g = look.glow;
  const bob = Math.sin(TAU * (t / m.bobPeriod + st.phase));
  let scale = 1 + m.bobScale * bob;
  // bank: a turn or a sideways drift leans the hull (the beam narrows, the shadow shifts out, the sail leans in)
  const ch = Math.cos(st.heading), sh = Math.sin(st.heading);
  const lat = (-sh * st.vx + ch * st.vy) / m.maxSpeed; // + = drifting toward the hull's right (screen, y down)
  let bank = st.turnRate * m.bankTurn - lat * m.bankDrift;
  bank = bank < -1 ? -1 : bank > 1 ? 1 : bank;
  // the thrust kick: the hull pitches (shorter along its length) for kickTime, the keel glow flares
  const kick = st.thrusting && st.thrustAge < m.kickTime ? 1 - (1 - m.kickScale) * Math.sin(Math.PI * st.thrustAge / m.kickTime) : 1;
  let tilt = 0, dark = 0, shadowAlpha = 1, alpha = 1;
  if (st.fallT >= 0) {
    const q = clamp01(st.fallT / m.fallTime);
    scale *= 1 - (1 - m.fallScale) * q;
    tilt = m.fallTilt * q;
    dark = q;
    shadowAlpha = Math.max(0, 1 - 2 * q);
    alpha = q < 0.85 ? 1 : (1 - q) / 0.15;
  }
  out.scale = scale;
  out.bank = bank;
  out.tilt = tilt;
  out.rot = st.heading + tilt * (st.fallSide < 0 ? -1 : 1);
  out.sx = scale * kick;
  out.sy = scale * (1 - m.bankMax * Math.abs(bank)) * Math.cos(tilt);
  // hit: a jolt along the hit direction, recovering in hitTime; a pale flash
  const j = st.hitAge < m.hitTime ? m.hitJolt * Math.pow(1 - st.hitAge / m.hitTime, 2) : 0;
  out.dx = Math.cos(st.hitDir) * j;
  out.dy = Math.sin(st.hitDir) * j;
  out.flash = st.hitAge < m.flashTime ? m.flashAlpha * (1 - st.hitAge / m.flashTime) : 0;
  // the shadow: fixed down-right, bobbing 1 px, shifted to the outside of a turn
  out.shadowDx = (look.shadow.dx + m.bobShadow * bob) * scale + m.bankShadow * bank * sh;
  out.shadowDy = (look.shadow.dy + m.bobShadow * bob) * scale - m.bankShadow * bank * ch;
  out.shadowAlpha = look.shadow.alpha * shadowAlpha;
  // keel glow: a flicker whose periods divide LOOP; brighter and stretched aft while thrusting; dimmer on a carrier
  const flick = g.flicker * (0.6 * Math.sin(TAU * (t * 60 / LOOP + st.phase)) + 0.4 * Math.sin(TAU * (t * 95 / LOOP + 0.37)));
  let glow = g.base + flick;
  if (st.thrusting) glow += g.thrust + (st.thrustAge < g.flareTime ? g.flare * (1 - st.thrustAge / g.flareTime) : 0);
  if (st.carry) glow *= g.carrier;
  out.glow = clamp01(glow) * (1 - dark) * alpha;
  out.glowStretch = st.thrusting ? 1 + g.stretch : 1;
  out.glowDx = st.thrusting ? -g.stretch * look.hull.length * 0.25 : 0;
  out.sailFrame = ((Math.floor(st.sailPhase) % look.sail.flutter.length) + look.sail.flutter.length) % look.sail.flutter.length;
  out.sailDy = m.bankSail * bank;
  out.crystalRot = st.aim;
  out.alpha = alpha;
  out.dark = dark;
  // the spawn ward: steady, flickering only in its last shieldFlicker seconds
  if (st.shield > 0) {
    out.shieldAlpha = look.shield.alpha * (st.shield > m.shieldFlicker ? 1 : 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(TAU * st.shield * look.shield.flicker)));
  } else out.shieldAlpha = 0;
  // the shell is glints-fold symmetric, so its turn wraps every glint step (seamless loops)
  out.shieldRot = ((((t * look.shield.spin) / LOOP) % 1 + 1) % 1) * (TAU / look.shield.glints);
  return out;
}

/** A wreck piece's offset (units, in the hull's frame), spin and opacity, wreckT seconds after the wreck. piece: 0 bow,
 *  1 stern, 2 sail. */
export function wreckPiece(look: SkiffLook, piece: number, wreckT: number, out: { x: number; y: number; rot: number; alpha: number; scale: number }) {
  const w = look.wreck, q = clamp01(wreckT / w.time), e = 1 - Math.pow(1 - q, 2);
  const dir = piece === 0 ? [1, 0.45] : piece === 1 ? [-0.9, -0.5] : [0.1, 0.9];
  out.x = dir[0] * w.spread * e;
  out.y = dir[1] * w.spread * e;
  out.rot = (piece === 0 ? 1 : piece === 1 ? -0.8 : 1.6) * w.spin * e;
  out.scale = piece === 2 ? 1 + 0.15 * e : 1;
  out.alpha = q < 0.7 ? 1 : 1 - (q - 0.7) / 0.3;
  return out;
}

// ------------------------------------------------------------------------------------------------ motion tracking
/** Per-skiff motion memory for the game: turn rate (from the heading), thrust (known for your own skiff, read from the
 *  acceleration for others), the sail's flutter phase, hit and shield timers. One per skiff id, reused every frame. */
export class SkiffMotion {
  readonly st: SkiffState = newState();
  private hd = 0; private vx = 0; private vy = 0; private init = false; private hp = -1; private shOn = false;
  private shieldT = 0; private accX = 0; private accY = 0;
  private look: SkiffLook;
  constructor(id: string, look: SkiffLook = SKIFF_LOOK) { this.look = look; this.st.phase = hashId(id); }

  /** thrust: true/false when known (your own skiff's keys), null to read it from the velocity's change. */
  update(dt: number, hd: number, aim: number, vx: number, vy: number, hp: number, shield: boolean, carry: boolean,
    fall: number, thrust: boolean | null): SkiffState {
    const m = this.look.motion, st = this.st;
    if (!this.init || dt <= 0) {
      this.init = true; this.hd = hd; this.vx = vx; this.vy = vy; this.hp = hp;
      st.heading = hd; st.aim = aim; st.vx = vx; st.vy = vy;
      return st;
    }
    let dh = hd - this.hd;
    dh = ((dh + Math.PI * 3) % TAU) - Math.PI;
    const k = 1 - Math.exp(-dt * m.turnEase);
    st.turnRate += (dh / dt - st.turnRate) * k;
    this.hd = hd;
    this.accX += ((vx - this.vx) / dt - this.accX) * k;
    this.accY += ((vy - this.vy) / dt - this.accY) * k;
    this.vx = vx; this.vy = vy;
    const seen = Math.hypot(this.accX + m.drag * vx, this.accY + m.drag * vy) > m.thrustSeen;
    const on = thrust ?? seen;
    if (on && !st.thrusting) st.thrustAge = 0; else st.thrustAge += dt;
    st.thrusting = on;
    st.heading = hd; st.aim = aim; st.vx = vx; st.vy = vy; st.carry = carry;
    if (this.hp >= 0 && hp < this.hp) { st.hitAge = 0; st.hitDir = hd + Math.PI; } else st.hitAge += dt;
    this.hp = hp;
    if (shield && !this.shOn) this.shieldT = m.shieldTime;
    this.shOn = shield;
    this.shieldT = shield ? Math.max(0.05, this.shieldT - dt) : 0;
    st.shield = this.shieldT;
    if (fall > 0) { if (st.fallT < 0) st.fallSide = (-Math.sin(hd) * vx + Math.cos(hd) * vy) >= 0 ? 1 : -1; st.fallT = fall * m.fallTime; }
    else st.fallT = -1;
    const speed = Math.hypot(vx, vy);
    st.sailPhase += dt * (m.sailRate + m.sailRateSpeed * Math.min(1, speed / m.maxSpeed));
    return st;
  }
}

// ------------------------------------------------------------------------------------------------ the Menagerie's loops
/** The `move` loop: a figure-eight of thrust over LOOP seconds. Position on a lemniscate; the hull faces the thrust
 *  (acceleration plus drag), so it points into each turn while the skiff slides on its velocity (the drift). */
export const FIGURE8 = { ax: 150, ay: 70 };
export function moveLoop(look: SkiffLook, t: number, st: SkiffState, pos: { x: number; y: number }): SkiffState {
  const w = TAU / LOOP, ax = FIGURE8.ax, ay = FIGURE8.ay, m = look.motion;
  const at = (tt: number, o: number[]) => {
    const p = w * tt;
    // x = ax sin p, y = ay sin 2p / 2... and derivatives
    o[0] = ax * Math.sin(p); o[1] = (ay / 2) * Math.sin(2 * p);
    o[2] = ax * w * Math.cos(p); o[3] = ay * w * Math.cos(2 * p);
    o[4] = -ax * w * w * Math.sin(p); o[5] = -2 * ay * w * w * Math.sin(2 * p);
  };
  const o = [0, 0, 0, 0, 0, 0];
  const thrustDir = (tt: number) => { at(tt, o); return Math.atan2(o[5] + m.drag * o[3], o[4] + m.drag * o[2]); };
  const thrustMag = (tt: number) => { at(tt, o); return Math.hypot(o[5] + m.drag * o[3], o[4] + m.drag * o[2]); };
  at(t, o);
  pos.x = o[0]; pos.y = o[1];
  st.vx = o[2]; st.vy = o[3];
  st.heading = thrustDir(t);
  const h = 1 / 120;
  let dh = thrustDir(t + h) - thrustDir(t - h);
  dh = ((dh + Math.PI * 3) % TAU) - Math.PI;
  st.turnRate = dh / (2 * h);
  // coasting where little thrust is needed: the thrust kicks back in as the skiff leaves each lobe's end
  const on = (tt: number) => thrustMag(tt) > m.thrustSeen * 0.5;
  st.thrusting = on(t);
  let age = 0;
  if (st.thrusting) { while (age < 0.3 && on(t - age - 1 / 60)) age += 1 / 60; }
  st.thrustAge = st.thrusting ? (age >= 0.3 ? 99 : age) : 99;
  // the crystal aims at a fixed target beside the loop, so it swings against the hull
  st.aim = Math.atan2(-90 - o[1], 40 - o[0]);
  // the sail flutters faster when fast: integrated over the loop's speed, scaled so whole frame cycles fit LOOP
  st.sailPhase = sailPhaseAt(look, t);
  st.carry = false;
  return st;
}

/** The move loop's sail flutter phase: the rate follows the speed, and the loop holds a whole number of cycles. */
export function sailPhaseAt(look: SkiffLook, t: number): number {
  const m = look.motion, w = TAU / LOOP, ax = FIGURE8.ax, ay = FIGURE8.ay;
  const rate = (tt: number) => { const p = w * tt; return m.sailRate + m.sailRateSpeed * Math.min(1, Math.hypot(ax * w * Math.cos(p), ay * w * Math.cos(2 * p)) / m.maxSpeed); };
  const n = 64;
  const integ = (T: number) => { let s = 0; for (let i = 0; i < n; i++) s += rate((T * (i + 0.5)) / n); return (s * T) / n; };
  const tm = ((t % LOOP) + LOOP) % LOOP;
  const total = integ(LOOP), frames = look.sail.flutter.length;
  const fit = Math.max(frames, Math.round(total / frames) * frames) / total;
  return integ(tm) * fit;
}

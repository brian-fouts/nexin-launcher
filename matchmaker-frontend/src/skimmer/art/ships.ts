// Skimmer Skirmish ships (docs/art/skimmer-skirmish.md "Ships", owner rules 1, 11, 12): two designs, both a circular
// hull of 4 identical quadrants with no turret, no barrel and no aim cue (owner 2026-12-13: "do not give aim queues";
// the cursor is the aim read). Green = the eyeball (gunmetal sphere, one great eye with a green iris). Red, blue and
// yellow = the geometric template (faceted armour disc), one function with colour parameters only.
//
// Rendered per pixel at SCALE px per world px in two passes: a geometry pass (normals, ambient occlusion, materials,
// where the team enamel and lights go) done once per design, then a cheap colour pass per team. Everything is pure;
// atlas.ts packs the result into one canvas at load.
import {
  type Img, type RGB, clamp, cover as pxCover, fbm, glow, hash, hex, img, mix, mixc, norm, over, paint as pxPaint, put, shade, smooth, vnoise,
} from "./px";

/** Atlas px per world px. The view zooms in so a ship is 60-90 CSS px (owner 2026-12-13): at 8x the 24 px hull is
 *  192 px, sharp at DPR 2. Shapes are laid out in design px (4 per world px, hull radius 48) and sampled at K. */
export const SCALE = 8;
const K = SCALE / 4;
const cover = (sd: number, aa = 1) => pxCover(sd * K, aa);
const kimg = (w: number, h: number) => img(Math.ceil(w * K), Math.ceil(h * K));
const paint = (o: Img, f: (x: number, y: number, out: number[]) => void) => pxPaint(o, (x, y, out) => f(x / K, y / K, out));
/** World px: the hull radius (= the collision radius) and how far the template's 4 tips jut past it. */
export const SHIP_R = 12;
export const TIP = 1;
const R = SHIP_R * 4; // 48 design px
/** Side of the hull sprites (px): the hull, its 4 tips and anti-aliasing. */
export const HULL_PX = 112 * K;

export type Design = "eye" | "geo";
export interface Team { id: string; name: string; design: Design; deep: string; body: string; hot: string }
/** Team order = the game's team index (0 red, 1 green, 2 blue, 3 yellow). Three baked tones each (brief: palette). */
export const TEAMS: Team[] = [
  { id: "red", name: "Red", design: "geo", deep: "#6e0a12", body: "#e8343a", hot: "#ffd6cc" },
  { id: "green", name: "Green", design: "eye", deep: "#0a4a20", body: "#39e46a", hot: "#d8ffe2" },
  { id: "blue", name: "Blue", design: "geo", deep: "#0b2a70", body: "#3b8cff", hot: "#d8e9ff" },
  { id: "yellow", name: "Yellow", design: "geo", deep: "#6e4c04", body: "#ffd23a", hot: "#fff5cf" },
];
/** The neutral flag's colour (silver-white) and the neutral emissive (bounce edges, unclaimed switches). */
export const NEUTRAL = { deep: "#5a6472", body: "#dfe8f2", hot: "#ffffff" };

/** The geometry pass: per pixel coverage, normal, albedo, ambient occlusion, gloss, and where team colour goes. */
export interface GBuf {
  w: number; h: number;
  a: Float32Array; n: Float32Array; alb: Float32Array; ao: Float32Array; spec: Float32Array; gloss: Float32Array;
  /** enamel amount (team body/deep mix by ev), team emissive, hot emissive, iris amount, contact shadow (lit only) */
  ena: Float32Array; ev: Float32Array; emT: Float32Array; emH: Float32Array; cs: Float32Array;
}
function gbuf(w: number, h: number): GBuf {
  const f = (k = 1) => new Float32Array(w * h * k);
  return { w, h, a: f(), n: f(3), alb: f(3), ao: f(), spec: f(), gloss: f(), ena: f(), ev: f(), emT: f(), emH: f(), cs: f() };
}

// a pixel's surface while it is being built (mutable scratch, reused)
const S = { r: 0, g: 0, b: 0, nx: 0, ny: 0, nz: 1, ao: 1, spec: 0, gloss: 8, ena: 0, ev: 0, emT: 0, emH: 0, cs: 0 };
function setAlb(c: RGB, k = 1) { S.r = mix(S.r, c[0], k); S.g = mix(S.g, c[1], k); S.b = mix(S.b, c[2], k); }
function setN(x: number, y: number, z: number, k = 1) { S.nx = mix(S.nx, x, k); S.ny = mix(S.ny, y, k); S.nz = mix(S.nz, z, k); }
function store(g: GBuf, i: number, a: number) {
  const v = norm([S.nx, S.ny, S.nz]);
  g.a[i] = a; g.n[i * 3] = v[0]; g.n[i * 3 + 1] = v[1]; g.n[i * 3 + 2] = v[2];
  g.alb[i * 3] = S.r; g.alb[i * 3 + 1] = S.g; g.alb[i * 3 + 2] = S.b;
  g.ao[i] = S.ao; g.spec[i] = S.spec; g.gloss[i] = S.gloss; g.ena[i] = S.ena; g.ev[i] = S.ev; g.emT[i] = S.emT; g.emH[i] = S.emH; g.cs[i] = S.cs;
}
function reset() { S.r = S.g = S.b = 0; S.nx = S.ny = 0; S.nz = 1; S.ao = 1; S.spec = 0; S.gloss = 8; S.ena = S.ev = S.emT = S.emH = S.cs = 0; }

/** The quadrant frame of a point: the quadrant's axis angle `q` (a multiple of 90 deg) and local coords (lx outward
 *  along it, ly across). Everything decorated in (lx, |ly|) is the same in all 4 quadrants and mirror symmetric. */
function quad(x: number, y: number, diag: boolean, o: { q: number; c: number; s: number; lx: number; ly: number }) {
  const th = Math.atan2(y, x) - (diag ? Math.PI / 4 : 0);
  const q = Math.round(th / (Math.PI / 2)) * (Math.PI / 2) + (diag ? Math.PI / 4 : 0);
  o.q = q; o.c = Math.cos(q); o.s = Math.sin(q);
  o.lx = x * o.c + y * o.s; o.ly = -x * o.s + y * o.c;
  return o;
}
const Q = { q: 0, c: 1, s: 0, lx: 0, ly: 0 };
/** A local-frame normal (nx along the quadrant axis, ny across) back to the world frame, mixed in by k. */
function setLocalN(lx: number, ly: number, lz: number, k: number) {
  setN(lx * Q.c - ly * Q.s, lx * Q.s + ly * Q.c, lz, k);
}
/** A domed rivet/bolt at local (bx, ±by) of radius rb: albedo, normal, its ring of occlusion. */
function bolt(lx: number, ly: number, bx: number, by: number, rb: number, col: RGB) {
  const sy = ly < 0 ? -by : by, dx = lx - bx, dy = ly - sy, d = Math.hypot(dx, dy);
  if (d > rb + 1.4) return;
  S.ao *= mix(0.5, 1, smooth(rb, rb + 1.3, d)) ;
  const k = cover(d - rb);
  if (k <= 0) return;
  const t = Math.min(1, d / rb);
  setLocalN(dx / rb * 0.85, dy / rb * 0.85, Math.sqrt(Math.max(0.05, 1 - t * t * 0.72)), k);
  setAlb(col, k); S.spec = mix(S.spec, 0.7, k); S.gloss = mix(S.gloss, 44, k); S.ena *= 1 - k;
  // a hex-socket dimple in the head
  const kd = cover(d - rb * 0.32) * k;
  if (kd > 0) { setAlb([0.12, 0.13, 0.15], kd * 0.8); }
}

// ------------------------------------------------------------------------------------------------ the eyeball
const RL = 0.56 * R; // lens opening (iris visible), >= 50% of the hull diameter across
const RB = 0.69 * R; // bezel outer edge
const STEEL_DARK = hex("#3a3f46"), GUN = hex("#6b727c"), WORN = hex("#a1a8b1"), BOLT = hex("#99a0a9"), SEAM = hex("#121417");
const VENT_IN = hex("#101215"), SLAT = hex("#4c535c");

/** Iris fibres: a sum of cos(4 m theta) (90-degree periodic and even: 4-fold and mirror symmetric). */
const FIB = Array.from({ length: 26 }, (_, i) => 3 + i * 3 + Math.floor(hash(i, 3, 7) * 3)).map((m, i) => ({ m: 4 * m, a: 0.3 + hash(i, m, 9) * 0.7, p: hash(i, 1, 13) }));
/** Fibre brightness at angle th (warped by a symmetric wave) and radius rho: thin bright strands, 0..1. */
function fibre(th: number, rho: number): number {
  const w = th + 0.045 * Math.sin(8 * th) * rho + 0.02 * Math.sin(20 * th);
  let s = 0, tot = 0;
  for (const f of FIB) {
    // each strand set fades in and out along the radius (all radially symmetric weights)
    const band = 0.5 + 0.5 * Math.cos((rho * (2 + f.p * 3) + f.p) * Math.PI);
    const c = 0.5 + 0.5 * Math.cos(f.m * w);
    s += f.a * band * c * c * c; tot += f.a * band;
  }
  return clamp(s / (tot * 0.42 + 1e-6));
}

export function eyeGeometry(): GBuf {
  const N = HULL_PX, g = gbuf(N, N), c = N / 2;
  const lightDir = [-0.66, -0.75];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = (px + 0.5 - c) / K, y = (py + 0.5 - c) / K, r = Math.hypot(x, y), i = py * N + px;
    const a = cover(r - R);
    if (a <= 0) continue;
    reset();
    quad(x, y, false, Q);
    const lx = Q.lx, aly = Math.abs(Q.ly), phi = Math.atan2(aly, lx), th = Math.atan2(y, x);
    if (r > RB - 1) { // ---- the hull: a polished gunmetal dome, 4 plates split on the diagonals
      const u = r / R, nr = u * 0.9 + smooth(R - 3.5, R, r) * 0.55;
      setN(Math.cos(th) * nr, Math.sin(th) * nr, Math.sqrt(Math.max(0.03, 1 - Math.min(0.97, nr * nr))));
      const brush = vnoise(r * 1.7, phi * 46, 3) * 0.06 + vnoise(r * 0.25, phi * 9, 4) * 0.05;
      const grime = fbm(lx * 0.11, aly * 0.11, 3, 5);
      setAlb(mixc(GUN, [0.27, 0.29, 0.32], smooth(0.45, 0.8, grime) * 0.5));
      S.r += brush; S.g += brush; S.b += brush * 1.1;
      S.spec = 0.42; S.gloss = 26;
      // edge wear on the rolled rim
      const wear = smooth(R - 2.6, R - 0.9, r) * smooth(0.38, 0.55, fbm(lx * 0.45, aly * 0.45, 2, 9));
      setAlb(WORN, wear * 0.8);
      // the seat groove round the bezel
      const gd = Math.abs(r - (RB + 1.1));
      S.ao *= mix(0.32, 1, smooth(0.6, 2.2, gd));
      setAlb(SEAM, cover(gd - 0.7) * 0.8);
      // the diagonal seams between the 4 plates (distance to the quadrant edge)
      const sd = (lx - aly) * Math.SQRT1_2;
      S.ao *= mix(0.45, 1, smooth(0.8, 3.2, sd));
      setAlb(mixc([S.r, S.g, S.b], WORN, 0.35), smooth(0.9, 1.5, sd) * (1 - smooth(1.5, 2.4, sd)) * 0.6); // bevel catch
      const ks = cover(sd - 0.85);
      setAlb(SEAM, ks); S.spec *= 1 - ks;
      // two panel lines per plate
      const pa = 0.42, pd = Math.abs(aly * Math.cos(pa) - lx * Math.sin(pa)), inRange = smooth(RB + 2.5, RB + 3.5, r) * (1 - smooth(R - 5.5, R - 4.5, r));
      const kp = cover(pd - 0.42) * inRange;
      setAlb(SEAM, kp * 0.85); S.ao *= 1 - kp * 0.3;
      setAlb(WORN, cover(Math.abs(pd - 0.95) - 0.3) * inRange * 0.25);
      // a small hatch between the panel line and the seam
      const ha = 0.61, hx = lx * Math.cos(ha) + aly * Math.sin(ha) - 40, hy = -lx * Math.sin(ha) + aly * Math.cos(ha);
      const hb = Math.max(Math.abs(hx) - 3, Math.abs(hy) - 2.3);
      if (hb < 1.5) {
        setAlb(mixc([S.r, S.g, S.b], [0.44, 0.47, 0.52], 0.5), cover(hb) * 0.6);
        setAlb(SEAM, cover(Math.abs(hb) - 0.38) * 0.9);
        S.ao *= mix(0.7, 1, smooth(0, 1.2, Math.abs(hb)));
        const rv = Math.hypot(hx - 1.9, Math.abs(hy) - 1.3);
        setAlb(BOLT, cover(rv - 0.55));
      }
      // the vent slot on the plate's axis, with louvres
      const vx = lx - 40, vb = Math.max(Math.abs(vx) - 2.3, aly - 5.2);
      if (vb < 1.6) {
        S.ao *= mix(0.55, 1, smooth(0, 1.4, vb));
        const kv = cover(vb);
        if (kv > 0) {
          const ph = (aly + 0.3) % 2.1, slat = smooth(0.2, 0.7, ph) * (1 - smooth(1.2, 1.7, ph));
          setAlb(mixc(VENT_IN, SLAT, slat), kv); setLocalN(0.45 * slat, 0, 1, kv); S.ao = mix(S.ao, 0.55 + 0.45 * slat, kv); S.spec *= 1 - kv * 0.6;
        }
      }
      // bolts either side of the vent
      bolt(lx, Q.ly, 36.5 * Math.cos(0.22), 36.5 * Math.sin(0.22), 1.9, BOLT);
      // the green seam light near the rim (dim here; the glow layer brightens it)
      const sl = Math.max(Math.abs(r - (R - 3.0)) - 0.55, (phi - 0.34) * r);
      S.ao *= mix(0.5, 1, smooth(0.2, 1.3, sl));
      setAlb(SEAM, cover(sl - 0.55) * 0.9);
      const ke = cover(sl);
      S.emT = Math.max(S.emT, ke * 0.75); S.emH = Math.max(S.emH, ke * 0.15);
    }
    const kBez = cover(r - RB) * cover(RL - r); // ---- the lens bezel: dark steel, raised, 8 tiny bolts
    if (kBez > 0 || (r > RL - 1 && r < RB + 1)) {
      const t = clamp((r - RL) / (RB - RL)), dh = 1.5 * Math.cos(Math.PI * t);
      const nx = -dh * Math.cos(th), ny = -dh * Math.sin(th), k = r < RB ? (r > RL ? 1 : cover(RL - r)) : cover(r - RB);
      const brush = vnoise(phi * 70, r * 2.2, 11) * 0.05;
      setN(nx, ny, 1, k); setAlb([STEEL_DARK[0] + brush, STEEL_DARK[1] + brush, STEEL_DARK[2] + brush * 1.1], k);
      S.spec = mix(S.spec, 0.65, k); S.gloss = mix(S.gloss, 38, k); S.ao = mix(S.ao, 1, k); S.emT *= 1 - k; S.emH *= 1 - k;
      S.ao *= mix(0.6, 1, smooth(RL - 0.5, RL + 1.2, r)); // the inner lip's shade
      const bm = (RL + RB) / 2;
      bolt(lx, Q.ly, bm * Math.cos(Math.PI / 8), bm * Math.sin(Math.PI / 8), 1.45, BOLT);
    }
    const kIris = cover(r - RL); // ---- the iris (the pupil is its own layer: it breathes)
    if (kIris > 0) {
      const rho = r / RL;
      const fib = smooth(0.15, 0.95, fibre(th, rho));
      const crypt = smooth(0.7, 0.82, fbm(phi * 18, rho * 9, 2, 21)) * smooth(0.5, 0.6, rho) * (1 - smooth(0.8, 0.88, rho));
      const collarR = 0.5 + 0.035 * Math.cos(20 * th) + 0.02 * Math.cos(44 * th);
      const deep = hex("#06401b"), body = hex("#39e46a"), light = hex("#a8ffc6"), limb = hex("#021a0b");
      let col = mixc(deep, body, 0.25 + 0.75 * fib);
      col = mixc(col, light, (1 - smooth(collarR - 0.02, collarR + 0.04, rho)) * smooth(0.3, 0.4, rho) * (0.55 + 0.45 * fib));
      col = mixc(col, deep, crypt * 0.85);
      const furrow = Math.exp(-((rho - 0.68) ** 2) / 0.0004) + Math.exp(-((rho - 0.79) ** 2) / 0.0003);
      col = mixc(col, deep, furrow * 0.35 * (0.5 + 0.5 * Math.cos(12 * th)));
      col = mixc(col, limb, smooth(0.8, 0.97, rho));
      col = mixc(col, hex("#052611"), 1 - smooth(0.26, 0.36, rho)); // under the pupil
      setN(-x / RL * 0.22, -y / RL * 0.22, 1, kIris);
      setAlb(col, kIris);
      S.spec = mix(S.spec, 0.25, kIris); S.gloss = mix(S.gloss, 60, kIris);
      S.emT = mix(S.emT, (0.2 + 0.55 * fib) * (1 - smooth(0.78, 0.98, rho)) * smooth(0.28, 0.4, rho), kIris);
      S.emH = mix(S.emH, 0, kIris);
      S.ena = 0;
      // the bezel's shadow on the glass (upper-left inside), lighting only
      const facing = Math.max(0, (Math.cos(th) * lightDir[0] + Math.sin(th) * lightDir[1]));
      S.cs = (1 - smooth(0, 6, RL - r)) * (0.35 + 0.6 * facing) * kIris;
    }
    store(g, i, a);
  }
  return g;
}

// ------------------------------------------------------------------------------------------------ the template
const DC = 25; // the core housing: a diamond, vertex to vertex 50 px = 52% of the hull diameter
const EM = 11.5; // the emitter lens radius
const WHITE_STEEL = hex("#c8ced6"), BARE = hex("#8b929b"), HOUSING = hex("#5d646d");

/** The template's silhouette: a circle with 4 short points on the diagonals (signed distance, px). */
function geoSd(x: number, y: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), a = (ax + ay) * Math.SQRT1_2, b = Math.abs(ax - ay) * Math.SQRT1_2;
  const tipA = R + TIP * 4, w = 7 * (tipA - a) / 13;
  const tip = Math.max((b - w) * 0.88, a - tipA);
  return Math.min(Math.hypot(x, y) - R, tip);
}
/** Height of the armour at (x, y): faceted wedges (2 side facets on a diagonal ridge, an outer bevel, an inner
 *  facet) as a soft minimum of planes, so the facets meet in crisp anti-aliased ridges. */
function geoH(x: number, y: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), a = (ax + ay) * Math.SQRT1_2, b = Math.abs(ax - ay) * Math.SQRT1_2;
  const r = Math.hypot(x, y);
  const side = 0.62 * (a - b) * Math.SQRT1_2 + 2;
  const out = 3.2 * (Math.max(R - r, R + TIP * 4 - a - b * 0.9)) + 0.6;
  const inner = 1.0 * ((ax + ay - DC) * Math.SQRT1_2) + 1.2;
  const k = 0.35;
  const m1 = -k * Math.log(Math.exp(-side / k) + Math.exp(-out / k) + Math.exp(-inner / k));
  return m1;
}

export function geoGeometry(): GBuf {
  const N = HULL_PX, g = gbuf(N, N), c = N / 2, e = 0.5;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const x = (px + 0.5 - c) / K, y = (py + 0.5 - c) / K, i = py * N + px;
    const a = cover(geoSd(x, y));
    if (a <= 0) continue;
    reset();
    quad(x, y, true, Q); // quadrant frames centred on the diagonals: each wedge is one frame
    const ax = Math.abs(x), ay = Math.abs(y), r = Math.hypot(x, y), wa = Q.lx, wb = Math.abs(Q.ly), dm = ax + ay;
    // ---- the wedges
    const hx = (geoH(x + e, y) - geoH(x - e, y)) / (2 * e), hy = (geoH(x, y + e) - geoH(x, y - e)) / (2 * e);
    setN(-hx, -hy, 1);
    const side = 0.62 * (wa - wb) * Math.SQRT1_2 + 2, out = 3.2 * Math.max(R - r, R + TIP * 4 - wa - wb * 0.9) + 0.6;
    const onBevel = smooth(-0.4, 0.4, side - out); // the white-steel outer bevel
    const v = fbm(wa * 0.16, wb * 0.16, 3, 31);
    setAlb(BARE); S.ena = 1 - onBevel; S.ev = 0.55 + 0.45 * smooth(0.3, 0.75, v);
    S.spec = mix(0.3, 0.75, onBevel); S.gloss = mix(18, 40, onBevel);
    setAlb(WHITE_STEEL, onBevel);
    // enamel worn to bare steel on the ridge, the rim and in chips near the edges
    const ridge = 1 - smooth(0.6, 1.6 + 1.2 * fbm(wa * 0.6, 1, 2, 41), wb);
    const edgeNear = Math.max(ridge, 1 - smooth(0, 2.5, Math.abs(side - out)), 1 - smooth(1.5, 4, (wa - wb) * Math.SQRT1_2));
    const chips = smooth(0.58, 0.66, fbm(wa * 0.7, wb * 0.7, 3, 47)) * smooth(0.2, 0.8, edgeNear + 0.25);
    const bare = clamp(ridge * 0.9 + chips);
    S.ena *= 1 - bare; S.spec = mix(S.spec, 0.55, bare * (1 - onBevel)); S.gloss = mix(S.gloss, 30, bare);
    // a fine grime wash
    S.ao *= 1 - 0.18 * smooth(0.5, 0.8, fbm(wa * 0.09, wb * 0.09, 3, 53));
    // the panel line across each wedge
    const pl = Math.abs(wa - 33.5);
    const kp = cover(pl - 0.45) * (1 - onBevel);
    setAlb(SEAM, kp); S.ena *= 1 - kp; S.ao *= 1 - 0.35 * cover(pl - 1.3);
    // a hatch on each side facet, the bolts, the vent on the ridge, the emitter slot
    const hb = Math.max(Math.abs(wa - 39) - 2.6, Math.abs(wb - 8.6) - 1.8);
    const ko = cover(Math.abs(hb) - 0.38);
    setAlb(SEAM, ko * 0.9); S.ena *= 1 - ko * 0.9; S.ao *= mix(0.75, 1, smooth(0, 1, Math.abs(hb)));
    bolt(wa, Q.ly, 29.3, 8.4, 1.8, BOLT);
    const vb = Math.max(Math.abs(wa - 40.5) - 2.5, wb - 2.4);
    if (vb < 1.6) {
      S.ao *= mix(0.55, 1, smooth(0, 1.4, vb));
      const kv = cover(vb);
      const ph = (wa - 38) % 1.7, slat = smooth(0.15, 0.55, ph) * (1 - smooth(0.95, 1.4, ph));
      setAlb(mixc(VENT_IN, SLAT, slat), kv); S.ena *= 1 - kv; S.spec *= 1 - 0.6 * kv; setLocalN(0.5 * slat, 0, 1, kv);
    }
    const sb = Math.max(Math.abs(wa - 22.5) - 1.6, wb - 0.75);
    S.ao *= mix(0.6, 1, smooth(0, 1, sb));
    const ksl = cover(sb);
    setAlb(SEAM, ksl); S.ena *= 1 - ksl; S.emT = Math.max(S.emT, ksl * 0.9); S.emH = Math.max(S.emH, ksl * 0.3);
    // ---- the cross seams between the wedges, a thin team light inside
    const sd = Math.min(ax, ay), outside = smooth(DC - 1, DC + 1, dm);
    S.ao *= mix(1, mix(0.35, 1, smooth(1.2, 3.6, sd)), outside);
    const kc = cover(sd - 1.4) * outside;
    setAlb(SEAM, kc); S.ena *= 1 - kc; S.spec *= 1 - kc;
    const kl = cover(sd - 0.45) * outside * (1 - smooth(R - 2, R, r));
    S.emT = Math.max(S.emT, kl * 0.55); S.emH = Math.max(S.emH, kl * 0.08);
    // ---- the diamond core housing: bevelled steel, 4 corner bolts, the emitter
    const kh = cover(dm - DC);
    S.ao *= mix(1, 0.45, smooth(DC + 2.8, DC, dm) * (1 - kh)); // the groove round the housing
    if (kh > 0) {
      const ein = (DC - dm) * Math.SQRT1_2; // depth into the housing from its edge
      const sx = Math.sign(x) || 1, sy = Math.sign(y) || 1;
      const outerBevel = 1 - smooth(1.6, 2.4, ein), topSlope = 0.18;
      const nxh = sx * Math.SQRT1_2 * mix(topSlope, 1.3, outerBevel), nyh = sy * Math.SQRT1_2 * mix(topSlope, 1.3, outerBevel);
      setN(nxh, nyh, 1, kh);
      const hb2 = vnoise(dm * 2, (ax - ay) * 0.6, 61) * 0.05;
      setAlb([HOUSING[0] + hb2, HOUSING[1] + hb2, HOUSING[2] + hb2 * 1.1], kh);
      setAlb(WHITE_STEEL, kh * outerBevel * 0.7);
      S.ena *= 1 - kh; S.emT *= 1 - kh; S.emH *= 1 - kh; S.spec = mix(S.spec, 0.6, kh); S.gloss = mix(S.gloss, 34, kh); S.ao = mix(S.ao, 1, kh);
      // a fine inset line on the top face
      const kin = cover(Math.abs(ein - 4.3) - 0.35) * kh;
      setAlb(SEAM, kin * 0.7);
      // 4 bolts at the corners (on the axes)
      const bq = { lx: Math.max(ax, ay), ly: Math.min(ax, ay) };
      bolt(bq.lx, bq.ly, DC - 6.2, 0, 1.7, BOLT);
      // the emitter well and lens
      const kw = cover(r - (EM + 2.2)) * kh;
      if (kw > 0) {
        const dw = 1.4;
        setN(-x / r * dw, -y / r * dw, 1, kw);
        setAlb([0.13, 0.14, 0.16], kw); S.ao *= mix(1, 0.6, kw);
      }
      const ke = cover(r - EM) * kh;
      if (ke > 0) {
        const rho = r / EM;
        setN(-x / EM * 0.3, -y / EM * 0.3, 1, ke);
        setAlb([0.08, 0.06, 0.06], ke); S.spec = mix(S.spec, 0.8, ke); S.gloss = mix(S.gloss, 70, ke);
        // lens rings and 4 vanes on the diagonals (behind the glass)
        const ring = 0.5 + 0.5 * Math.cos(rho * 22);
        const vane = cover(Math.abs(ax - ay) * Math.SQRT1_2 - 0.55) * smooth(0.35, 0.5, rho);
        S.emT = mix(S.emT, (0.55 + 0.35 * ring) * (1 - vane * 0.8) * (0.55 + 0.45 * (1 - rho)), ke);
        S.emH = mix(S.emH, Math.exp(-(rho * rho) / 0.06) * 0.9, ke);
        S.ao = mix(S.ao, 1 - 0.4 * smooth(0.75, 1, rho), ke);
      }
    }
    store(g, i, a);
  }
  return g;
}

/** The colour pass: a geometry buffer lit (or, with lit = false, as flat albedo and emission: the symmetry tests
 *  compare that) in a team's three tones. */
export function shadeGeometry(g: GBuf, team: Team, lit = true): Img {
  const o = img(g.w, g.h), deep = hex(team.deep), body = hex(team.body), hot = hex(team.hot);
  const n = [0, 0, 1], c = [0, 0, 0];
  for (let i = 0; i < g.w * g.h; i++) {
    const a = g.a[i];
    if (a <= 0) continue;
    const ena = g.ena[i], ev = g.ev[i];
    const alb: RGB = [g.alb[i * 3], g.alb[i * 3 + 1], g.alb[i * 3 + 2]];
    if (ena > 0) {
      const en = mixc(deep, body, ev * 0.78);
      alb[0] = mix(alb[0], en[0], ena); alb[1] = mix(alb[1], en[1], ena); alb[2] = mix(alb[2], en[2], ena);
    }
    n[0] = g.n[i * 3]; n[1] = g.n[i * 3 + 1]; n[2] = g.n[i * 3 + 2];
    if (lit) {
      shade(n, alb, g.ao[i], g.spec[i] * (1 - ena * 0.45), g.gloss[i], 0.42, c);
      const k = 1 - 0.78 * g.cs[i];
      c[0] *= k; c[1] *= k; c[2] *= k;
    } else { c[0] = alb[0] * g.ao[i]; c[1] = alb[1] * g.ao[i]; c[2] = alb[2] * g.ao[i]; }
    const et = g.emT[i] * (lit ? 1 - 0.5 * g.cs[i] : 1), eh = g.emH[i];
    c[0] += body[0] * et + hot[0] * eh; c[1] += body[1] * et + hot[1] * eh; c[2] += body[2] * et + hot[2] * eh;
    const j = i * 4;
    o.d[j] = clamp(c[0]); o.d[j + 1] = clamp(c[1]); o.d[j + 2] = clamp(c[2]); o.d[j + 3] = a;
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ live layers
/** The eye's pupil (breathes +-6%; never moves: no aim cue). */
export const PUPIL_R = 0.34 * RL;
export function pupil(): Img {
  const s = Math.ceil(PUPIL_R * 2 * 1.1 + 4);
  return paint(kimg(s, s), (x, y, o) => {
    const r = Math.hypot(x, y), rho = r / PUPIL_R;
    o[3] = cover(r - PUPIL_R, 1.4);
    const edge = smooth(0.7, 1, rho);
    o[0] = mix(0.005, 0.02, edge); o[1] = mix(0.012, 0.11, edge); o[2] = mix(0.008, 0.05, edge);
  });
}

/** The eye's glass: a broad wet highlight, a sharp glint (upper left, the key light), a cool counter-glint. */
export function eyeGlass(): Img {
  const s = Math.ceil(RL * 2 + 2);
  return paint(kimg(s, s), (x, y, o) => {
    const r = Math.hypot(x, y);
    if (r > RL) return;
    const ca = Math.cos(-0.7), sa = Math.sin(-0.7);
    const bx = x + 0.3 * RL, by = y + 0.34 * RL, ex = (bx * ca - by * sa) / (0.44 * RL), ey = (bx * sa + by * ca) / (0.2 * RL);
    const broad = Math.exp(-(ex * ex + ey * ey) * 1.6) * 0.3;
    const gx = (x + 0.36 * RL) / 2.5, gy = (y + 0.42 * RL) / 1.5;
    const glint = cover(Math.hypot(gx, gy) * 1.6 - 1.6, 1.4);
    const cg = cover(Math.hypot(x - 0.42 * RL, y - 0.36 * RL) - 1.0);
    const fres = smooth(0.86, 1, r / RL) * 0.1 * cover(r - RL);
    const a = clamp(broad + glint * 0.95 + cg * 0.45 + fres);
    if (a <= 0) return;
    const cool = cg * 0.45 / (a + 1e-6);
    o[0] = mix(1, 0.8, cool); o[1] = mix(1, 0.92, cool); o[2] = 1; o[3] = a;
  });
}

/** The eye's 4 seam lights near the rim, as glow (pulses slowly). */
export function eyeSeamGlow(team: Team): Img {
  const col = hex(team.body), t = [0, 0, 0, 0];
  return paint(img(HULL_PX, HULL_PX), (x, y, o) => {
    quad(x, y, false, Q);
    const r = Math.hypot(x, y), phi = Math.atan2(Math.abs(Q.ly), Q.lx);
    const d = Math.max(Math.abs(r - (R - 3.0)), Math.max(0, (phi - 0.34) * r));
    glow(d, 0.55, 2.2, col, t, 0.9);
    o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3];
  });
}

/** The template's core glow (pulses) and one arm of its seam light (drawn 4 times, turned: the chase). */
export function geoCoreGlow(team: Team): Img {
  const col = hex(team.body), t = [0, 0, 0, 0];
  return paint(kimg(40, 40), (x, y, o) => { glow(Math.hypot(x, y), 2.2, 6.5, col, t, 0.85); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3]; });
}
/** One seam arm along +x, from the housing to the rim; anchor = the ship centre. */
export const ARM = { x0: DC - 3, x1: R + 2, h: 14 };
export function geoArm(team: Team): Img {
  const col = hex(team.body), t = [0, 0, 0, 0], w = ARM.x1 - ARM.x0;
  const o = kimg(w, ARM.h);
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = ARM.x0 + (px + 0.5) / K, y = (py + 0.5) / K - ARM.h / 2;
    const end = smooth(DC - 1, DC + 2, x) * (1 - smooth(R - 3, R - 0.5, x));
    glow(Math.abs(y), 0.5, 1.8, col, t, end);
    if (t[3] > 0) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}

/** Thruster glow (neutral blue-white), pointing +x out of the rim; anchor at the rim point. */
export const THRUST = { w: 72, h: 36, ax: 6, ay: 18 };
export function thruster(): Img {
  const o = kimg(THRUST.w, THRUST.h), col = hex("#5fb4ff");
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5) / K - THRUST.ax, y = (py + 0.5) / K - THRUST.ay;
    const len = 50, w = 7 * (1 - clamp(x / len) * 0.7);
    const q = Math.hypot(Math.max(0, x) / len * 1.6 + Math.max(0, -x) / 3, y / w);
    const core = Math.exp(-q * q * 9) , body = Math.exp(-q * q * 2.2);
    const streak = (0.6 + 0.4 * Math.cos(y * 2.6)) * Math.exp(-((y / w) ** 2) * 3);
    const a = clamp(core * 1.1 + body * 0.8 * (0.75 + 0.25 * streak));
    if (a > 0.003) put(o, px, py, mix(col[0], 1, core), mix(col[1], 1, core), mix(col[2], 1, core * 0.6), a);
  }
  return o;
}

/** Muzzle flash on the rim toward the mouse (team colour, 2 frames); anchor at the rim point, pointing +x. */
export const MUZZLE = { w: 56, h: 40, ax: 14, ay: 20 };
export function muzzle(team: Team, frame: 0 | 1): Img {
  const o = kimg(MUZZLE.w, MUZZLE.h), col = hex(team.body);
  const big = frame === 0 ? 1 : 0.7, spin = frame === 0 ? 0 : 0.5;
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5) / K - MUZZLE.ax, y = (py + 0.5) / K - MUZZLE.ay, r = Math.hypot(x, y), th = Math.atan2(y, x) + spin * 0;
    const fwd = Math.exp(-(y * y) / (2 * 2.2 * 2.2)) * Math.exp(-Math.max(0, -x) / 2) * clamp(1 - x / (34 * big));
    const spikes = Math.pow(Math.abs(Math.cos(th * 2 + spin)), 18) * Math.exp(-r / (9 * big));
    const core = Math.exp(-(r * r) / (2 * 2.6 * 2.6 * big));
    const body = Math.exp(-(r * r) / (2 * 6.5 * 6.5 * big));
    const a = clamp(core + body * 0.6 + fwd * 0.8 + spikes * 0.7);
    const w = clamp(core * 1.3 + fwd * 0.4);
    if (a > 0.003) put(o, px, py, mix(col[0], 1, w), mix(col[1], 1, w), mix(col[2], 1, w), a);
  }
  return o;
}

/** Spawn shield: a thin team-tinted bubble at r 16 world px with a faint energy lattice; and its moving sheen. */
export const SHIELD_R = 16 * 4; // design px
export function shield(team: Team): Img {
  const s = SHIELD_R * 2 + 12, col = mixc(hex(team.body), [1, 1, 1], 0.3);
  return paint(kimg(s, s), (x, y, o) => {
    const r = Math.hypot(x, y), rho = r / SHIELD_R;
    if (rho > 1.08) return;
    // a hex lattice, faint, stronger toward the rim (fresnel)
    const hx = x / 7, hy = y / 7 / 0.866;
    const fx = hx - Math.floor(hx + ((Math.floor(hy) & 1) ? 0.5 : 0)) - ((Math.floor(hy) & 1) ? 0.5 : 0), fy = hy - Math.floor(hy);
    const lat = 1 - smooth(0.04, 0.12, Math.min(Math.abs(fx - 0.5), fy, 1 - fy) );
    const fres = Math.pow(clamp(rho), 6);
    const rim = Math.exp(-((r - SHIELD_R) ** 2) / (2 * 1.3 * 1.3));
    const halo = Math.exp(-((r - SHIELD_R) ** 2) / (2 * 4 * 4)) * 0.3;
    const a = clamp(0.05 + fres * 0.35 + lat * fres * 0.25 + rim * 0.85 + halo) * (rho < 1 ? 1 : Math.exp(-((r - SHIELD_R) ** 2) / 18));
    const w = rim * 0.7;
    o[0] = mix(col[0], 1, w); o[1] = mix(col[1], 1, w); o[2] = mix(col[2], 1, w); o[3] = a;
  });
}
export function shieldSheen(): Img {
  const s = SHIELD_R * 2 + 12;
  return paint(kimg(s, s), (x, y, o) => {
    const r = Math.hypot(x, y), th = Math.atan2(y, x);
    const band = Math.exp(-((r - (SHIELD_R - 3)) ** 2) / (2 * 2.2 * 2.2));
    const arc = Math.exp(-((th + 2.3) ** 2) / 0.18);
    const a = clamp(band * arc * 0.75);
    o[0] = 1; o[1] = 1; o[2] = 1; o[3] = a;
  });
}

/** A white silhouette (the 1-frame hit flash and the death flash). */
export function flashOf(hull: Img): Img {
  const o = img(hull.w, hull.h);
  for (let i = 0; i < hull.w * hull.h; i++) { o.d[i * 4] = 1; o.d[i * 4 + 1] = 1; o.d[i * 4 + 2] = 1; o.d[i * 4 + 3] = hull.d[i * 4 + 3]; }
  return o;
}

/** Damage: scorch blotches, a dark crack, ember specks; level 1 (< 50 HP) or 2 (< 25 HP). Kept off the eye's lens. */
export function scorch(hull: Img, design: Design, level: 1 | 2, seed = 5): Img {
  const o = img(hull.w, hull.h), c = hull.w / 2;
  const base = [[-22, 14, 14], [18, 24, 12], [26, -16, 11], [-14, -28, 12], [4, 36, 9], [-34, -4, 10]].slice(0, level === 1 ? 3 : 6);
  // the eye's metal is only the ring outside the bezel: its burns sit on the ring (pushed out to r 41)
  const spots = design === "eye" ? base.map(([x, y, r]) => { const l = Math.hypot(x, y) || 1; return [x / l * 41, y / l * 41, r * 0.9]; }) : base;
  const cracks = level === 1 ? [[0.6]] : [[0.6], [3.4], [5.1]];
  const lens = design === "eye" ? RB : 0;
  const bronze: RGB = [0.62, 0.36, 0.13], soot: RGB = [0.03, 0.025, 0.022];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const i = py * o.w + px, ha = hull.d[i * 4 + 3];
    if (ha <= 0) continue;
    const x = (px + 0.5 - c) / K, y = (py + 0.5 - c) / K, r = Math.hypot(x, y);
    if (r < lens) { // the eye: a cracked lens (bright fracture lines in the glass; a star of cracks when critical)
      let cr = 0;
      for (const [ang] of cracks) {
        const ox = Math.cos(ang) * lens * 0.95, oy = Math.sin(ang) * lens * 0.95; // from the bezel, inward
        const ca = -Math.cos(ang), sa = -Math.sin(ang), along = (x - ox) * ca + (y - oy) * sa, across = -(x - ox) * sa + (y - oy) * ca;
        if (along < 0 || along > lens * (level === 1 ? 0.75 : 1.1)) continue;
        const wob = (vnoise(along * 0.3, ang * 9, seed + 13) - 0.5) * 6, d = Math.abs(across - wob);
        cr = Math.max(cr, (1 - smooth(0.25, 1.1, d)) * (1 - along / (lens * 1.3)));
      }
      if (cr > 0.02) put(o, px, py, 0.92, 0.97, 0.95, ha * cr * 0.95);
      continue;
    }
    let burn = 0, core = 0;
    for (const [sx, sy, sr] of spots) {
      const n = fbm(x * 0.32 + sx, y * 0.32 + sy, 4, seed + sx);
      const ang = Math.atan2(y - sy, x - sx), streak = 0.75 + 0.5 * vnoise(ang * 3 + sx, 0, seed + 9);
      const d = Math.hypot(x - sx, y - sy) / (sr * streak * (0.6 + 0.8 * n));
      burn = Math.max(burn, 1 - smooth(0.2, 1.0, d));
      core = Math.max(core, 1 - smooth(0.05, 0.45, d));
    }
    for (const [ang] of cracks) {
      const ca = Math.cos(ang), sa = Math.sin(ang), along = x * ca + y * sa, across = -x * sa + y * ca;
      const wob = (vnoise(along * 0.35, 0, seed + 3) - 0.5) * 5;
      if (along > (design === "geo" ? 20 : RB + 1) && along < R) {
        const d = Math.abs(across - wob);
        core = Math.max(core, cover(d - 0.45));
        burn = Math.max(burn, (1 - smooth(0.4, 2.6, d)) * 0.6);
      }
    }
    if (burn <= 0.01) continue;
    // heat-tinted bronze at the burn's edge (reads on dark metal too), soot black in the middle, embers when critical
    const ember = level === 2 && hash(px, py, seed) > 0.94 && core > 0.35 ? 1 : 0;
    const col = mixc(bronze, soot, smooth(0.15, 0.7, core));
    if (ember) put(o, px, py, 1, 0.6, 0.2, ha * 0.95);
    else put(o, px, py, col[0], col[1], col[2], ha * clamp(burn * 0.85 + core * 0.5));
  }
  return o;
}

/** The carrier's rim glow in the flag's colour (the first thing a player spots). */
export function carrierRing(col: string): Img {
  const s = 112 + 16, c3 = hex(col), t = [0, 0, 0, 0];
  return paint(kimg(s, s), (x, y, o) => { glow(Math.abs(Math.hypot(x, y) - (R + 1.5)), 1.1, 4.2, c3, t, 0.9); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3]; });
}

/** The soft contact shadow under a ship (drawn 4 world px down-right; not over space). */
export function shipShadow(): Img {
  const s = 112 + 8;
  return paint(kimg(s, s), (x, y, o) => { const r = Math.hypot(x, y); o[3] = 0.5 * (1 - smooth(R - 6, R + 6, r)); });
}

/** Which quadrant (0..3) a hull pixel belongs to: the eye splits on its diagonal seams, the template on its cross. */
export function quadrantOf(design: Design, x: number, y: number): number {
  if (design === "eye") { const q = Math.round(Math.atan2(y, x) / (Math.PI / 2)); return ((q % 4) + 4) % 4; }
  return (x >= 0 ? (y >= 0 ? 0 : 3) : (y >= 0 ? 1 : 2));
}
/** The direction (radians) quadrant q flies when the ship dies. */
export const pieceDir = (design: Design, q: number) => (design === "eye" ? q * Math.PI / 2 : Math.PI / 4 + q * Math.PI / 2);

/** The death fragments: the whole ship cut into its 4 quadrants (crop, its anchor at the quadrant's centroid, and
 *  the centroid's offset from the ship centre in world px). */
export interface Piece { im: Img; ax: number; ay: number; hx: number; hy: number }
export function fragments(full: Img, design: Design): Piece[] {
  const c = full.w / 2, out: Piece[] = [];
  for (let q = 0; q < 4; q++) {
    let x0 = full.w, y0 = full.h, x1 = 0, y1 = 0, sx = 0, sy = 0, sa = 0;
    for (let py = 0; py < full.h; py++) for (let px = 0; px < full.w; px++) {
      const a = full.d[(py * full.w + px) * 4 + 3];
      if (a <= 0 || quadrantOf(design, px + 0.5 - c, py + 0.5 - c) !== q) continue;
      x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
      sx += px * a; sy += py * a; sa += a;
    }
    const im = img(x1 - x0 + 1, y1 - y0 + 1);
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      if (quadrantOf(design, px + 0.5 - c, py + 0.5 - c) !== q) continue;
      const i = (py * full.w + px) * 4, j = ((py - y0) * im.w + px - x0) * 4;
      // the broken edges darken a little (scorched)
      im.d[j] = full.d[i]; im.d[j + 1] = full.d[i + 1]; im.d[j + 2] = full.d[i + 2]; im.d[j + 3] = full.d[i + 3];
    }
    const cx = sx / sa, cy = sy / sa;
    out.push({ im, ax: cx - x0, ay: cy - y0, hx: (cx + 0.5 - c) / SCALE, hy: (cy + 0.5 - c) / SCALE });
  }
  return out;
}

/** Everything a design/team needs, as named images with anchors (px in the image that sits on the ship centre or
 *  the effect's origin). Keys: `<team>.<layer>`. */
export interface Layer { im: Img; ax: number; ay: number; hx?: number; hy?: number }
/** Every ship layer for these teams, built step by step (each `yield` is a point where a caller may hand the main
 *  thread back: atlas.buildShipAtlasAsync keeps every slice short). */
export function* shipSteps(teamIdx: number[], m: Map<string, Layer>, geo?: { eye?: GBuf; geo?: GBuf }): Generator<void, void, void> {
  const C = (im: Img): Layer => ({ im, ax: im.w / 2, ay: im.h / 2 });
  let eyeG = geo?.eye, geoG = geo?.geo;
  const sh = shipShadow();
  m.set("shadow", C(sh));
  m.set("thrust", { im: thruster(), ax: THRUST.ax * K, ay: THRUST.ay * K });
  m.set("sheen", C(shieldSheen()));
  yield;
  for (const ti of teamIdx) {
    const t = TEAMS[ti];
    if (!t) continue;
    const k = t.id;
    let hull: Img;
    const full = img(HULL_PX, HULL_PX);
    if (t.design === "eye") {
      if (!eyeG) { eyeG = eyeGeometry(); yield; }
      hull = shadeGeometry(eyeG, t);
      yield;
      const pu = pupil(), gl = eyeGlass(), sg = eyeSeamGlow(t);
      m.set(k + ".pupil", C(pu)); m.set(k + ".glass", C(gl)); m.set(k + ".lights", C(sg));
      over(full, hull); over(full, pu, Math.round((HULL_PX - pu.w) / 2), Math.round((HULL_PX - pu.h) / 2)); over(full, gl, Math.round((HULL_PX - gl.w) / 2), Math.round((HULL_PX - gl.h) / 2)); over(full, sg, 0, 0, 0.6);
    } else {
      if (!geoG) { geoG = geoGeometry(); yield; }
      hull = shadeGeometry(geoG, t);
      yield;
      const cg = geoCoreGlow(t), arm = geoArm(t);
      m.set(k + ".core", C(cg)); m.set(k + ".arm", { im: arm, ax: -ARM.x0 * K, ay: ARM.h / 2 * K });
      over(full, hull); over(full, cg, Math.round((HULL_PX - cg.w) / 2), Math.round((HULL_PX - cg.h) / 2), 0.7);
    }
    yield;
    m.set(k + ".hull", C(hull));
    m.set(k + ".flash", C(flashOf(hull)));
    m.set(k + ".dmg1", C(scorch(hull, t.design, 1)));
    yield;
    m.set(k + ".dmg2", C(scorch(hull, t.design, 2)));
    yield;
    m.set(k + ".shield", C(shield(t)));
    m.set(k + ".ring", C(carrierRing(t.body)));
    m.set(k + ".muzzle0", { im: muzzle(t, 0), ax: MUZZLE.ax * K, ay: MUZZLE.ay * K });
    m.set(k + ".muzzle1", { im: muzzle(t, 1), ax: MUZZLE.ax * K, ay: MUZZLE.ay * K });
    yield;
    fragments(full, t.design).forEach((p, q) => m.set(`${k}.piece${q}`, { im: p.im, ax: p.ax, ay: p.ay, hx: p.hx, hy: p.hy }));
  }
  m.set("neutral.ring", C(carrierRing(NEUTRAL.body)));
}
export function shipLayers(teamIdx: number[], geo?: { eye?: GBuf; geo?: GBuf }): Map<string, Layer> {
  const m = new Map<string, Layer>();
  for (const _ of shipSteps(teamIdx, m, geo)) { /* run to the end */ }
  return m;
}


// Chonk Sticks step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): one
// hook's chain as the server sends it (step 3d: `b` = the chain from the thrower's end to the tip's, ints, both ends
// left out; `bg` = the hidden links of [thrower] + b + [tip] for an enemy viewer), as a polyline with running lengths
// the tip can be placed along (HC9) and drawn with rounded corners into the frame's ChainBatch. Feedback d3ff0928 (D6,
// docs/feedback-2026-12-17.md step 5): every bend (a bounce or a walk bend) is drawn as a curve through the bend, and
// the tip is placed on that drawn curve, so it never leaves the chain.
// Reused typed arrays: nothing is allocated per frame once a path has grown to its longest chain.
import type { ChainBatch } from "./chonkChain";

/** D6 (feedback d3ff0928, curved chains): a walk bend's reach (u) along each of its links: at most this and at most
 *  half of each link (the tip's link: its whole length may be shorter, the curve runs on past the tip and is cut
 *  there). Step 18 fix round 1 (art director): a walk bend (a loop cut's crossing too) is a circular arc tangent to
 *  both links, inside the corner: it follows the chord, never bulges out the far side, and two bends one short link
 *  apart (a U-turn) join into one even round bend. */
export const CORNER_R = 100;
/** Art-director fix round 2: a bounce corner's reach: BOUNCE_R along each leg, at most BOUNCE_FRAC of the shorter leg
 *  (the tip's link not counted), so even the sharpest bounce reads as a round U on screen. */
export const BOUNCE_R = 130, BOUNCE_FRAC = 0.4;
/** D6: segments per half corner (in: from the curve's start to the bend; out: from the bend to its end). A corner adds
 *  2 x CORNER_SUBS points (K7: <= 8): its start, 3 + 3 points of curve and its end; the bend itself is the server's. */
export const CORNER_SUBS = 4;
/** D6: a gentle corner (<= CORNER_SOFT_TURN) gets half the segments; one at most CORNER_MIN_TURN stays a plain kink. */
export const CORNER_MIN_TURN = (15 * Math.PI) / 180, CORNER_SOFT_TURN = (45 * Math.PI) / 180;
const COS_MIN = Math.cos(CORNER_MIN_TURN), COS_SOFT = Math.cos(CORNER_SOFT_TURN);
/** CK4 fix round 1: the clearance scan's broad phase: links in blocks of this, a block out of range skipped whole. */
const LINK_BLOCK = 8;
/** A walk bend's arc keeps this share of the hook radius off its links at its middle (the drawn chords bow a little
 *  further in than the arc: <= 2% at 8 steps of a 180 deg turn). */
const CHORD_SLACK = 0.95;
/** D6: a corner whose reach would be under this (u: shorter than a link) stays a plain kink. */
export const CORNER_MIN_R = 6;
/** K7: rounding points per chain at most (corners nearest the two ends first; past it a corner stays a plain kink). */
export const CHAIN_ROUND_PTS = 64;
/** D6 bounce shape (art-director fix rounds 1-2): each bounce corner is one Catmull-Rom curve through the in leg's point, the bend and
 *  the out leg's point (apex at the contact: AD4, touching the Wall, the fountain or the walked spot), a little fuller
 *  than plain Catmull-Rom (1/3) at the apex. Its cubic halves' handles as fractions of the reach: CORNER_K1 along the leg (no kink where it meets the leg) and CORNER_KA x cos of
 *  half the turn along the bend's tangent (the Catmull-Rom tangent (B - A) / 2: as wide as the legs are apart there, so
 *  a sharp bounce is a narrow round apex, never a flat cap wider than its legs). */
export const CORNER_K1 = 1 / 3, CORNER_KA = 0.4;
/** The apex handle at least (fraction of the reach): a near 180 deg bounce keeps a round U tip (fix round 2: about
 *  30 u across at BOUNCE_R, ~12 px at 1280x720), slightly wider than its legs there, never a point or a flat run. */
export const CORNER_KMIN = 0.22;
/** Fine samples per half corner (SHAPES, at load): the drawn points are picked at equal turning (no joint over ~40 deg). */
const FINE = 32;

/** Step 18 (owner 9f9e2e5c, CK4): where segment ab meets segment cd (touching counts; parallel: no), written into
 *  out[0], out[1]. The same arithmetic as chonk.py seg_cross (chonkChainCut.fixture.json: identical points). */
export function segCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, out: Float64Array): boolean {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return false;
  const qx = cx - ax, qy = cy - ay, tn = qx * sy - qy * sx, un = qx * ry - qy * rx;
  if (den > 0 ? tn < 0 || tn > den || un < 0 || un > den : tn > 0 || tn < den || un > 0 || un < den) return false;
  const t = tn / den;
  out[0] = ax + rx * t; out[1] = ay + ry * t;
  return true;
}

/** Segments ab and cd cross (strictly inside both: a touch at an end, or two legs lying on one line, is no crossing). */
export function segProper(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return false;
  const qx = cx - ax, qy = cy - ay;
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return 1e-9 < t && t < 1 - 1e-9 && 1e-9 < u && u < 1 - 1e-9;
}

const CX = new Float64Array(2);
/** Per link its box (x0, x1, y0, y1), per block of LINK_BLOCK links theirs: the broad phase of cutLoops and of the
 *  corners' clearance scan (fix round 1, perf: a block out of range is skipped whole). Filled by linkBoxes for the
 *  polyline last cut, which ChainPath.round reads straight after. */
let LKB = new Float64Array(512), BKB = new Float64Array(128);
function linkBoxes(P: Float64Array, n: number) {
  if (LKB.length < 4 * n) { LKB = new Float64Array(8 * n); BKB = new Float64Array(8 * n); }
  const lk = LKB, bk = BKB;
  for (let L = 0; L < n - 1; L++) {
    const ax = P[2 * L], ay = P[2 * L + 1], bx = P[2 * L + 2], by = P[2 * L + 3], o = 4 * L, q = 4 * ((L / LINK_BLOCK) | 0);
    const x0 = ax < bx ? ax : bx, x1 = ax < bx ? bx : ax, y0 = ay < by ? ay : by, y1 = ay < by ? by : ay;
    lk[o] = x0; lk[o + 1] = x1; lk[o + 2] = y0; lk[o + 3] = y1;
    if (L % LINK_BLOCK === 0) { bk[q] = x0; bk[q + 1] = x1; bk[q + 2] = y0; bk[q + 3] = y1; continue; }
    if (x0 < bk[q]) bk[q] = x0;
    if (x1 > bk[q + 1]) bk[q + 1] = x1;
    if (y0 < bk[q + 2]) bk[q + 2] = y0;
    if (y1 > bk[q + 3]) bk[q + 3] = y1;
  }
}
/** Step 18 (owner "hook chains look tangled. they should never cross over itself"): cuts every loop out of the
 *  polyline P (n x, y pairs, thrower .. tip) in place, as chonk.py cut_loops does: walking from the thrower, a link
 *  that meets a later, non-adjacent link jumps straight to the farthest such meeting point. hid (per link) follows the
 *  links kept. Returns the new point count; both ends stay. Run only when the path changes (CK4); blocks of links
 *  whose box misses link i's are skipped whole, in the same farthest-first order. */
export function cutLoops(P: Float64Array, n: number, hid?: Uint8Array): number {
  linkBoxes(P, n);
  for (let i = 0; i < n - 1; i++) {
    const lk = LKB, bk = BKB, o = 4 * i, x0 = lk[o], x1 = lk[o + 1], y0 = lk[o + 2], y1 = lk[o + 3];
    let cut = false;
    for (let L0 = ((n - 2) / LINK_BLOCK | 0) * LINK_BLOCK; L0 >= 0 && L0 + LINK_BLOCK > i + 2 && !cut; L0 -= LINK_BLOCK) {
      const q = 4 * (L0 / LINK_BLOCK); // (a box apart: can't meet)
      if (bk[q] > x1 || bk[q + 1] < x0 || bk[q + 2] > y1 || bk[q + 3] < y0) continue;
      for (let j = Math.min(n - 2, L0 + LINK_BLOCK - 1); j > i + 1 && j >= L0; j--) {
        const oj = 4 * j;
        if (lk[oj] > x1 || lk[oj + 1] < x0 || lk[oj + 2] > y1 || lk[oj + 3] < y0) continue;
        const ax = P[2 * i], ay = P[2 * i + 1];
        if (!segCross(ax, ay, P[2 * i + 2], P[2 * i + 3], P[2 * j], P[2 * j + 1], P[2 * j + 2], P[2 * j + 3], CX)) continue;
        const x = CX[0], y = CX[1];
        const atI = x === ax && y === ay, atJ = x === P[2 * j + 2] && y === P[2 * j + 3];
        const keep = atI || atJ ? 0 : 1, shift = j - i - keep;
        const hi = hid ? hid[i] : 0, hj = hid ? hid[j] : 0;
        if (keep) { P[2 * i + 2] = x; P[2 * i + 3] = y; }
        for (let k = j + 1; k < n; k++) { P[2 * (k - shift)] = P[2 * k]; P[2 * (k - shift) + 1] = P[2 * k + 1]; }
        if (hid) {
          for (let k = j + 1; k < n - 1; k++) hid[k - shift] = hid[k];
          if (keep) { hid[i] = hi; hid[i + 1] = hj; } else hid[i] = atI ? hj : hi;
        }
        n -= shift;
        linkBoxes(P, n); // (rare: the boxes again for the cut line)
        cut = true;
        break;
      }
    }
  }
  return n;
}

/** The shortest signed turn from angle a to angle b (radians, -pi..pi). */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Within this (u, along the chain) of a drawn joint the tangent blends into the next segment's (AD-A2: no snap). */
const TAN_BLEND = 12;

/** The in half of a bounce corner that turns left by phi, reach 1: the bend at (0, 0), the curve from (-1, 0) along
 *  +x, flat along the bend's tangent (cos phi/2, sin phi/2) at the bend. Its S - 1 inner points, picked at equal
 *  turning from FINE samples, as x, y and their share of the half's length, written into out at o. Run once per table
 *  entry. */
function halfShape(phi: number, S: number, out: Float64Array, o: number) {
  const tx = Math.cos(phi / 2), ty = Math.sin(phi / 2), k2 = Math.max(CORNER_KA * tx, CORNER_KMIN);
  const x0 = -1, y0 = 0, x1 = -1 + CORNER_K1, y1 = 0, x2 = -tx * k2, y2 = -ty * k2;
  const FX = new Float64Array(FINE + 1), FY = new Float64Array(FINE + 1), FA = new Float64Array(FINE + 1), FT = new Float64Array(FINE + 1);
  const pt = (t: number, k: number) => { const m = 1 - t; return m * m * m * (k ? y0 : x0) + 3 * m * m * t * (k ? y1 : x1) + 3 * m * t * t * (k ? y2 : x2); };
  let pa = 0;
  for (let f = 0; f <= FINE; f++) {
    const t = f / FINE, m = 1 - t;
    FX[f] = pt(t, 0); FY[f] = pt(t, 1);
    const a = Math.atan2(3 * m * m * (y1 - y0) + 6 * m * t * (y2 - y1) - 3 * t * t * y2, 3 * m * m * (x1 - x0) + 6 * m * t * (x2 - x1) - 3 * t * t * x2);
    FA[f] = f ? FA[f - 1] + Math.hypot(FX[f] - FX[f - 1], FY[f] - FY[f - 1]) : 0;
    FT[f] = f ? FT[f - 1] + Math.abs(angleDiff(pa, a)) : 0;
    pa = a;
  }
  let j = 0;
  const turn = FT[FINE], arc = FA[FINE];
  for (let k = 1; k < S; k++) {
    const g = (turn * k) / S;
    while (j < FINE - 1 && FT[j + 1] < g) j++;
    const dt = FT[j + 1] - FT[j], fr = turn > 1e-9 && dt > 0 ? (g - FT[j]) / dt : turn > 1e-9 ? 0 : (FINE * k) / S - j;
    const t = (j + fr) / FINE;
    out[o++] = pt(t, 0); out[o++] = pt(t, 1); out[o++] = (FA[j] + (FA[j + 1] - FA[j]) * fr) / arc;
  }
}

/** D6/K7: the bounce half-corner shapes for every turn 0..180 deg in TABLE_N steps (built once at load), for
 *  CORNER_SUBS and CORNER_SUBS / 2 segments: a corner is a lookup, a rotation and a scale, nothing sampled per rebuild. */
const TABLE_N = 180;
function table(S: number): Float64Array {
  const w = 3 * (S - 1), out = new Float64Array((TABLE_N + 1) * w);
  for (let i = 0; i <= TABLE_N; i++) halfShape((Math.PI * i) / TABLE_N, S, out, i * w);
  return out;
}
const SHAPE_FULL = table(CORNER_SUBS), SHAPE_HALF = table(CORNER_SUBS >> 1);

/** Step 18 (CK4: the drawn chain stays within one hook radius of the server's path): per bounce table entry, the
 *  farthest a drawn half corner of reach 1 gets from its two legs (its points and the middles of its drawn segments,
 *  either segment count). A bounce's reach is at most hook radius / this. */
const DEV = (() => {
  const out = new Float64Array(TABLE_N + 1);
  const legGap = (x: number, y: number, c: number, s: number) => {
    const din = x <= 0 ? Math.abs(y) : Math.hypot(x, y); // the in leg: y = 0, x <= 0
    const t = Math.max(0, x * c + y * s), dout = Math.hypot(x - c * t, y - s * t); // the out leg from the bend along phi
    return Math.min(din, dout);
  };
  for (let i = 0; i <= TABLE_N; i++) {
    const phi = (Math.PI * i) / TABLE_N, c = Math.cos(phi), s = Math.sin(phi);
    let m = 0;
    for (const [T, S] of [[SHAPE_FULL, CORNER_SUBS], [SHAPE_HALF, CORNER_SUBS >> 1]] as [Float64Array, number][]) {
      const w = 3 * (S - 1), o = i * w;
      let px = -1, py = 0;
      for (let k = 0; k <= S - 1; k++) {
        const x = k < S - 1 ? T[o + 3 * k] : 0, y = k < S - 1 ? T[o + 3 * k + 1] : 0;
        m = Math.max(m, legGap(x, y, c, s), legGap((x + px) / 2, (y + py) / 2, c, s));
        px = x; py = y;
      }
    }
    out[i] = m;
  }
  return out;
})();

/** The fountain's circle (map u) and the hook radius a bounce off it sits at (set by the game each frame it draws
 *  the fountain): a bend there is a bounce. */
let RX = 0, RY = 0, RR = -1e9; // (plain numbers: no property access in the per-bend check)
export function setChainReflector(x: number, y: number, r: number) { RX = x; RY = y; RR = r; }
/** A bend is a bounce when the chain mirrors there about an axis (the map edges and the Walls are axis-aligned: one
 *  component flips, the other stays, within the int rounding) or it sits on the fountain's rim at hook radius hr. */
const MIRROR_TOL = 0.035;
export function isBounce(ux: number, uy: number, qx: number, qy: number, vx: number, vy: number, hr: number): boolean {
  const mx = Math.abs(ux + qx) < MIRROR_TOL && Math.abs(uy - qy) < MIRROR_TOL && Math.abs(ux) > MIRROR_TOL;
  const my = Math.abs(uy + qy) < MIRROR_TOL && Math.abs(ux - qx) < MIRROR_TOL && Math.abs(uy) > MIRROR_TOL;
  const dx = vx - RX, dy = vy - RY, onRim = Math.abs(Math.sqrt(dx * dx + dy * dy) - (RR + hr + 0.5)) <= 2;
  return mx || my || onRim;
}

const hookR = (row: any): number => { const r = row ? row.r : undefined; return typeof r === "number" ? r : 18; };

export class ChainPath {
  pts = new Float64Array(256); // x, y pairs: [thrower] + b + [tip] (the server's polyline, sharp)
  cum = new Float64Array(128); // running length at each point
  hid = new Uint8Array(128); // hid[j] = 1: link j (points j, j + 1) is in the viewer's fog (bg)
  n = 0;
  len = 0;
  /** D6/K7: the drawn chain, rounded once per rebuild (never per frame): its points (Float32, x, y pairs), the sharp
   *  running length each stands for (the tip at running length s is drawn at the drawn point for s: it never leaves the
   *  drawn chain), and the hidden flag of the drawn segment each starts. */
  dp = new Float32Array(2 * (128 + CHAIN_ROUND_PTS + 2));
  ds = new Float64Array(128 + CHAIN_ROUND_PTS + 2);
  dh = new Uint8Array(128 + CHAIN_ROUND_PTS + 2);
  dn = 0;
  /** Per bend: its half-corner segments this rebuild (0: a plain kink). */
  subs = new Uint8Array(128);
  /** Per bend: 1 a bounce (a Wall, a map edge, the fountain), 0 a walk bend. */
  bnc = new Uint8Array(128);
  /** Per bend (step 18): its reach at most: the curve within one hook radius of the path and clear of every other
   *  part of the chain (under CORNER_MIN_R: a plain kink). */
  rcap = new Float64Array(128);
  /** Per walk bend (fix round 1): tan of half its turn (0: a bounce or a plain kink): how much of a shared link it
   *  needs for a given arc radius (reach()). */
  tq = new Float64Array(128);
  /** The hook's radius (its row's r): a bounce off the fountain sits this far off the rim. */
  hr = 18;
  /** 1: the server hid link 0 (thrower -> first point), so the drawn chain starts at a cut (art-director 3f round 2:
   *  an unseen thrower's path starts at that cut point, where its own link 0 is a dropped duplicate). */
  cut0 = 0;
  /** The server's hidden link count (bg length) + 1000 cut0: a change means the fog cut the chain differently. */
  fogSig = 0;
  /** The source row this path was built from (rebuilt only when the row changes: once per snapshot). */
  row: any = null;

  private grow(n: number) {
    if (n <= this.cum.length) return;
    let m = this.cum.length;
    while (m < n) m *= 2;
    const p = new Float64Array(2 * m); p.set(this.pts); this.pts = p;
    const c = new Float64Array(m); c.set(this.cum); this.cum = c;
    const h = new Uint8Array(m); h.set(this.hid); this.hid = h;
    this.subs = new Uint8Array(m); this.bnc = new Uint8Array(m); this.rcap = new Float64Array(m); this.tq = new Float64Array(m);
    const dm = m + CHAIN_ROUND_PTS + 2;
    this.dp = new Float32Array(2 * dm); this.ds = new Float64Array(dm); this.dh = new Uint8Array(dm);
  }

  private push(x: number, y: number) {
    const i = this.n;
    if (i > 0 && this.pts[2 * i - 2] === x && this.pts[2 * i - 1] === y) return false; // (no zero-length links)
    this.grow(i + 1);
    this.pts[2 * i] = x; this.pts[2 * i + 1] = y;
    if (i === 0) this.cum[0] = 0;
    else { const dx = x - this.pts[2 * i - 2], dy = y - this.pts[2 * i - 1]; this.cum[i] = this.cum[i - 1] + Math.sqrt(dx * dx + dy * dy); } // (sqrt: hypot is several times slower)
    this.hid[i] = 0;
    this.n++;
    return true;
  }

  /** The polyline [thrower (ox, oy)] + b + [tip (tx, ty)], with bg's hidden links. A point equal to the one before it
   *  is dropped (the hidden-link indices are mapped onto the points kept). */
  set(row: any, ox: number, oy: number, b: ArrayLike<number> | undefined, tx: number, ty: number, bg?: ArrayLike<number>) {
    this.row = row; this.n = 0; this.hr = hookR(row);
    this.cut0 = bg && bg.length > 0 && bg[0] === 0 ? 1 : 0;
    this.fogSig = (bg ? bg.length : 0) + 1000 * this.cut0;
    const nb = b ? b.length >> 1 : 0;
    // keep[k] = index in the kept points of server point k (0 = thrower, 1..nb = b, nb + 1 = tip): pushes are in order,
    // so a dropped duplicate maps onto the point before it
    this.push(ox, oy);
    let hidAt = 0; // next bg entry to apply
    const bgN = bg ? bg.length : 0;
    for (let k = 0; k <= nb; k++) { // server link k joins server points k and k + 1
      const x = k < nb ? b![2 * k] : tx, y = k < nb ? b![2 * k + 1] : ty;
      const from = this.n - 1;
      const added = this.push(x, y);
      while (hidAt < bgN && bg![hidAt] < k) hidAt++;
      if (hidAt < bgN && bg![hidAt] === k && added) this.hid[from] = 1;
    }
    this.end();
  }

  /** Builds the path point by point (the Wall cut's straightening, chonkHookMotion): begin, add each point with the
   *  hidden flag of the link it starts, end. */
  begin(row: any) { this.row = row; this.n = 0; this.hr = hookR(row); }
  add(x: number, y: number, hid: number) {
    const from = this.n - 1;
    if (this.push(x, y) && from >= 0) this.hid[from] = this.pendingHid;
    this.pendingHid = hid;
  }
  end() {
    const n0 = this.n;
    this.n = cutLoops(this.pts, this.n, this.hid); // step 18: no loops (the server cut its own the same way)
    if (this.n !== n0) for (let i = 1; i < this.n; i++) {
      const dx = this.pts[2 * i] - this.pts[2 * i - 2], dy = this.pts[2 * i + 1] - this.pts[2 * i - 1];
      this.cum[i] = this.cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
    }
    if (this.n === 1) { this.grow(2); this.pts[2] = this.pts[0]; this.pts[3] = this.pts[1]; this.cum[1] = 0; this.hid[1] = 0; this.n = 2; linkBoxes(this.pts, 2); }
    this.len = this.cum[this.n - 1];
    this.round();
  }
  private pendingHid = 0;

  /** The nearest point of the (server's) polyline to (x, y): writes its running length into out[0] and returns the
   *  distance. Searched from the tip's end: on a chain that crosses itself the newest pass wins a tie. */
  project(x: number, y: number, out: Float64Array): number {
    let best = Infinity, bs = 0;
    for (let i = this.n - 2; i >= 0; i--) {
      const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], dx = this.pts[2 * i + 2] - x0, dy = this.pts[2 * i + 3] - y0;
      const l2 = dx * dx + dy * dy;
      const u = l2 > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
      const gx = x0 + dx * u - x, gy = y0 + dy * u - y, d = Math.sqrt(gx * gx + gy * gy);
      if (d < best - 0.5) { best = d; bs = this.cum[i] + u * (this.cum[i + 1] - this.cum[i]); }
    }
    out[0] = bs;
    return best;
  }

  /** The (server) link holding running length s (0..n - 2). */
  linkAt(s: number): number {
    let lo = 0, hi = this.n - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }

  /** The drawn segment holding running length s (0..dn - 2). */
  segAt(s: number): number {
    let lo = 0, hi = this.dn - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.ds[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }

  /** The drawn point at running length s (D6: on the rounded chain): writes x, y into out[0], out[1]. */
  at(s: number, out: Float64Array): Float64Array {
    s = Math.min(this.len, Math.max(0, s));
    const k = this.segAt(s), l = this.ds[k + 1] - this.ds[k], u = l > 0 ? Math.min(1, (s - this.ds[k]) / l) : 0;
    out[0] = this.dp[2 * k] + (this.dp[2 * k + 2] - this.dp[2 * k]) * u;
    out[1] = this.dp[2 * k + 1] + (this.dp[2 * k + 3] - this.dp[2 * k + 1]) * u;
    return out;
  }

  private ddir(k: number) {
    return Math.atan2(this.dp[2 * k + 3] - this.dp[2 * k + 1], this.dp[2 * k + 2] - this.dp[2 * k]);
  }
  private linkLen(i: number) { return this.cum[i + 1] - this.cum[i]; }

  /** AD-A2: the drawn chain's direction at running length s, from the thrower toward the tip: its drawn segment's,
   *  blended into the next one's within TAN_BLEND of a joint (no snap at a joint). */
  tangent(s: number): number {
    s = Math.min(this.len, Math.max(0, s));
    const k = this.segAt(s), a = this.ddir(k), l = this.ds[k + 1] - this.ds[k];
    if (l <= 0) return a;
    const w = Math.min(TAN_BLEND, 0.5 * l), d0 = s - this.ds[k], d1 = this.ds[k + 1] - s;
    if (k > 0 && d0 < w) return a + angleDiff(a, this.ddir(k - 1)) * 0.5 * (1 - d0 / w);
    if (k + 2 < this.dn && d1 < w) return a + angleDiff(a, this.ddir(k + 1)) * 0.5 * (1 - d1 / w);
    return a;
  }

  /** The reach of the corner at bend i (0: a plain kink): its share of each link, the tip's link not counted. */
  private reach(i: number): number {
    if (this.hid[i - 1] || this.hid[i]) return 0; // (a corner at a fog cut stays as the server cut it)
    const lin = this.share(i, i - 1), lout = i === this.n - 2 ? Infinity : this.share(i, i + 1);
    return Math.min(this.bnc[i] ? BOUNCE_R : CORNER_R, lin, lout, this.rcap[i]);
  }

  /** Bend i's share of the link it shares with bend (or end) j. A bounce: BOUNCE_FRAC of it; next to a bounce: half.
   *  Two walk bends split it by need (fix round 1, the art director's kinked corners: a sharp bend next to a gentle
   *  one got only half a short link and drew as a tight kink): tangent lengths in the ratio of their tan(turn / 2),
   *  so both arcs get the same radius; a plain kink or the thrower needs none. The two shares add up to the link at
   *  most, so their arcs never overlap (CK4). */
  private share(i: number, j: number): number {
    const L = this.linkLen(Math.min(i, j));
    if (this.bnc[i]) return BOUNCE_FRAC * L;
    if (j > 0 && this.bnc[j]) return 0.5 * L;
    const w = this.tq[i], wj = j > 0 ? this.tq[j] : 0;
    return w + wj > 0 ? (L * w) / (w + wj) : 0.5 * L;
  }

  /** The half-corner segments bend i asks for: 0, CORNER_SUBS / 2 (a gentle corner) or CORNER_SUBS. */
  private want(i: number): number {
    if (this.reach(i) < CORNER_MIN_R) return 0;
    const P = this.pts, c = ((P[2 * i] - P[2 * i - 2]) * (P[2 * i + 2] - P[2 * i]) + (P[2 * i + 1] - P[2 * i - 1]) * (P[2 * i + 3] - P[2 * i + 1]))
      / (this.linkLen(i - 1) * this.linkLen(i)); // cos of the turn
    return c >= COS_MIN ? 0 : c >= COS_SOFT ? CORNER_SUBS >> 1 : CORNER_SUBS;
  }

  private dadd(x: number, y: number, s: number, link: number) {
    const k = this.dn;
    if (k > 0 && s <= this.ds[k - 1]) { // (no zero-length drawn segments: the same spot again moves the last point)
      if (s < this.ds[k - 1]) return;
      this.dp[2 * k - 2] = x; this.dp[2 * k - 1] = y; return;
    }
    if (k > 0) this.dh[k - 1] = this.hid[link];
    this.dp[2 * k] = x; this.dp[2 * k + 1] = y; this.ds[k] = s; this.dh[k] = 0;
    this.dn++;
  }

  /** One bounce half corner from SHAPES (turn phi, S segments), reach r, at the bend (vx, vy) entered along (ux, uy),
   *  turning to the left (side 1) or right (-1): its inner points in order (rev: from the bend outward, the out half
   *  drawn as the in half of the reversed corner), each standing for the running length s0 + r x its share (rev: from
   *  the bend). */
  private half(phi: number, S: number, vx: number, vy: number, ux: number, uy: number, side: number, r: number,
    s0: number, rev: boolean, link: number) {
    const T = S === CORNER_SUBS ? SHAPE_FULL : SHAPE_HALF, w = 3 * (S - 1), f = (phi / Math.PI) * TABLE_N;
    const i0 = Math.min(TABLE_N - 1, Math.floor(f)), fr = f - i0;
    const nx = -uy * side, ny = ux * side; // the left of the way in (for a left turn)
    for (let kk = 1; kk < S; kk++) {
      const k = rev ? S - kk : kk, o0 = i0 * w + 3 * (k - 1), o1 = o0 + w;
      const lx = T[o0] + (T[o1] - T[o0]) * fr, ly = T[o0 + 1] + (T[o1 + 1] - T[o0 + 1]) * fr, sh = T[o0 + 2] + (T[o1 + 2] - T[o0 + 2]) * fr;
      this.dadd(vx + r * (lx * ux + ly * nx), vy + r * (lx * uy + ly * ny), rev ? s0 + r * (1 - sh) : s0 + r * sh, link);
    }
  }

  /** D6/K7: the drawn chain from the server's, every bend rounded (rebuilt once per snapshot, never per frame). A
   *  bounce is drawn through its bend (AD4: touching the Wall face or the fountain), flat along the mirror line there;
   *  a walk bend is a circular arc tangent to both links (step 18 fix round 1: inside the corner, never out past it).
   *  Each joins its links CORNER_R / BOUNCE_R (or a share of the link) away. At most CHAIN_ROUND_PTS added points:
   *  every corner gets 4 first, then those nearest the tip and the thrower 8 (art-director fix round 1; draw()). */
  private round(): void {
    const n = this.n, P = this.pts, hr = this.hr, lk = LKB, BK = BKB; // (the boxes of this cut line: end() just ran cutLoops)
    for (let i = 1; i < n - 1; i++) {
      const lin = this.linkLen(i - 1), lout = this.linkLen(i);
      if (lin <= 0 || lout <= 0) { this.bnc[i] = 0; this.rcap[i] = 0; this.tq[i] = 0; continue; }
      const ux = (P[2 * i] - P[2 * i - 2]) / lin, uy = (P[2 * i + 1] - P[2 * i - 1]) / lin;
      const qx = (P[2 * i + 2] - P[2 * i]) / lout, qy = (P[2 * i + 3] - P[2 * i + 1]) / lout;
      const c = Math.max(-1, Math.min(1, ux * qx + uy * qy));
      const bnc = isBounce(ux, uy, qx, qy, P[2 * i], P[2 * i + 1], hr);
      this.bnc[i] = bnc ? 1 : 0;
      // step 18 (CK4): every corner within one hook radius of the path. A bounce: from its table (DEV). A walk bend's
      // arc of reach t (tangent length) and turn phi has radius t / tan(phi / 2) and gets t tan(phi / 4) cos(phi / 2)
      // off its legs at its middle; its drawn chords a little more (CHORD_SLACK)
      let cap: number;
      if (bnc) {
        const f = (Math.acos(c) / Math.PI) * TABLE_N, i0 = Math.min(TABLE_N - 1, Math.floor(f)), dev = Math.max(DEV[i0], DEV[i0 + 1]);
        cap = dev > 1e-9 ? (0.98 * hr) / dev : Infinity;
      } else {
        const ch = Math.sqrt((1 + c) / 2), sh = Math.sqrt((1 - c) / 2), dev = (sh / (1 + ch)) * ch;
        cap = dev > 1e-9 ? (CHORD_SLACK * hr) / dev : Infinity;
      }
      this.tq[i] = bnc || c >= COS_MIN ? 0 : Math.sqrt((1 - c) / (1 + c));
      // CK4: a curve never crosses the chain. A corner lies within its reach of its bend, so with every reach under
      // half the distance from its bend to the nearest link not its own, each corner keeps to a disk no other link
      // enters and no other corner's disk overlaps (two neighbours share their link: <= half of it each). Where that
      // leaves under CORNER_MIN_R the corner is the cut path's plain kink. Blocks of links whose box is out of range
      // are skipped whole (fix round 1: the scan was most of the rebuild).
      const vx = P[2 * i], vy = P[2 * i + 1];
      let lim = 2 * Math.min(cap, bnc ? BOUNCE_R : CORNER_R) + 1; // (only links nearer than this matter)
      if (i + 1 <= n - 2) lim = this.linkGap(i + 1, vx, vy, lim); // the nearest along the chain first: lim shrinks early
      if (i - 2 >= 0) lim = this.linkGap(i - 2, vx, vy, lim);
      for (let q = 0, L0 = 0; L0 < n - 1; q += 4, L0 += LINK_BLOCK) {
        if (BK[q] > vx + lim || BK[q + 1] < vx - lim || BK[q + 2] > vy + lim || BK[q + 3] < vy - lim) continue;
        const L1 = Math.min(n - 1, L0 + LINK_BLOCK);
        for (let L = L0; L < L1; L++) {
          if (L >= i - 2 && L <= i + 1) continue; // (its own two links, and the two nearest, done above)
          const o = 4 * L;
          if (lk[o] > vx + lim || lk[o + 1] < vx - lim || lk[o + 2] > vy + lim || lk[o + 3] < vy - lim) continue;
          lim = this.linkGap(L, vx, vy, lim);
        }
      }
      this.rcap[i] = Math.min(cap, 0.49 * lim);
    }
    this.draw();
  }

  /** The distance from (vx, vy) to link L if under lim, else lim. */
  private linkGap(L: number, vx: number, vy: number, lim: number): number {
    const P = this.pts, cx = P[2 * L], cy = P[2 * L + 1], dx = P[2 * L + 2], dy = P[2 * L + 3];
    const ux = dx - cx, uy = dy - cy, l2 = ux * ux + uy * uy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((vx - cx) * ux + (vy - cy) * uy) / l2)) : 0;
    const gx = cx + ux * t - vx, gy = cy + uy * t - vy, g2 = gx * gx + gy * gy;
    return g2 < lim * lim ? Math.sqrt(g2) : lim;
  }

  private draw() {
    const n = this.n, P = this.pts, H = CORNER_SUBS >> 1;
    let budget = CHAIN_ROUND_PTS;
    for (let lo = 1, hi = n - 2, k = 0; lo <= hi; k++) {
      const i = k % 2 === 0 ? hi-- : lo++;
      const S = budget >= 2 * H ? this.want(i) : 0;
      this.subs[i] = S > H ? H + 0x80 : S; // (0x80: wants the full count)
      budget -= 2 * Math.min(S, H);
    }
    for (let lo = 1, hi = n - 2, k = 0; lo <= hi; k++) {
      const i = k % 2 === 0 ? hi-- : lo++;
      if (!(this.subs[i] & 0x80)) continue;
      this.subs[i] &= 0x7f;
      if (budget >= 2 * (CORNER_SUBS - H)) { this.subs[i] = CORNER_SUBS; budget -= 2 * (CORNER_SUBS - H); }
    }
    this.dn = 0;
    this.dadd(P[0], P[1], 0, 0);
    for (let i = 1; i < n; i++) {
      const S = i < n - 1 ? this.subs[i] : 0;
      const vx = P[2 * i], vy = P[2 * i + 1], si = this.cum[i];
      if (S === 0) { this.dadd(vx, vy, si, i - 1); continue; }
      const r = this.reach(i), lin = this.linkLen(i - 1), lout = this.linkLen(i);
      const ux = (vx - P[2 * i - 2]) / lin, uy = (vy - P[2 * i - 1]) / lin;
      const qx = (P[2 * i + 2] - vx) / lout, qy = (P[2 * i + 3] - vy) / lout;
      const cr = ux * qy - uy * qx, dot = ux * qx + uy * qy, side = cr >= 0 ? 1 : -1;
      this.dadd(vx - ux * r, vy - uy * r, si - r, i - 1); // the curve's start on the way in
      if (this.bnc[i]) {
        const phi = Math.abs(Math.atan2(cr, dot));
        this.half(phi, S, vx, vy, ux, uy, side, r, si - r, false, i - 1);
        this.dadd(vx, vy, si, i - 1); // the bend itself (AD4: touching what it bends on)
        this.half(phi, S, vx, vy, -qx, -qy, -side, r, si, true, i); // the out half: the reversed corner's in half
      } else { // fix round 1: a circular arc tangent to both links at r from the bend, 2 S equal steps of turn
        const c = Math.max(-1, Math.min(1, dot)), ch = Math.sqrt((1 + c) / 2), sh = Math.sqrt((1 - c) / 2);
        const R = sh > 1e-9 ? (r * ch) / sh : 0, nx = -uy * side, ny = ux * side; // radius; the centre's side
        const cx = vx - ux * r + nx * R, cy = vy - uy * r + ny * R;
        const d = Math.atan2(sh, ch) / S, cd = Math.cos(d), sd = Math.sin(d) * side; // phi / 2S a step
        let wx = -nx * R, wy = -ny * R; // centre -> the curve's start
        for (let k = 1; k < 2 * S; k++) {
          const x = wx * cd - wy * sd; wy = wx * sd + wy * cd; wx = x;
          this.dadd(cx + wx, cy + wy, si - r + (r * k) / S, k < S ? i - 1 : i);
        }
      }
      this.dadd(vx + qx * r, vy + qy * r, si + r, i); // its end on the way out
    }
    if (this.dn < 2) { this.dp[2] = this.dp[0]; this.dp[3] = this.dp[1]; this.ds[1] = this.ds[0]; this.dh[0] = this.dh[1] = 0; this.dn = 2; }
  }

  /** Adds the drawn chain from the thrower to running length s1, then on to the hook's eye (ex, ey), to the batch: the
   *  thrower's end drawn from (ox, oy) (where the thrower is drawn), corners rounded (D6), hidden links left out and
   *  every cut faded in the batch (AD-A5). The chain ends exactly at the eye (step 18 fix round 1): the eye sits off
   *  the chain's line (the shank runs beside the curve's centre), so the last EYE_JOIN x that offset of chain eases
   *  over onto it (smoothstep, EYE_STEPS points) instead of a sideways jog at the end. `cutStart`: the chain starts at
   *  a cut (an unseen thrower), faded in there; `alpha`: the whole chain's alpha (a hook fading out after it left the
   *  view). */
  emit(batch: ChainBatch, s1: number, ox: number, oy: number, ex: number, ey: number, cutStart = false, alpha = 1) {
    const D = this.dp, A = AT;
    s1 = Math.min(this.len, Math.max(0, s1));
    this.at(s1, A);
    const lx = ex - A[0], ly = ey - A[1], off = Math.sqrt(lx * lx + ly * ly);
    const s0 = off > 1 ? Math.max(0, s1 - EYE_JOIN * off) : s1; // the join starts here
    const last = this.segAt(s0); // the last drawn segment (cut at s0)
    let open = false;
    for (let k = 0; k <= last; k++) {
      if (this.dh[k]) { // into the fog: the piece ends here, faded (a cut)
        if (open) { batch.fadeEnd(); open = false; }
        continue;
      }
      const x0 = k === 0 ? ox : D[2 * k], y0 = k === 0 ? oy : D[2 * k + 1];
      if (!open) { batch.start(x0, y0, k > 0 || cutStart, alpha); open = true; }
      if (k === last) { // the cut point at s0, the join, then the eye
        const l = this.ds[k + 1] - this.ds[k], u = l > 0 ? Math.min(1, (s0 - this.ds[k]) / l) : 0;
        batch.add(D[2 * k] + (D[2 * k + 2] - D[2 * k]) * u, D[2 * k + 1] + (D[2 * k + 3] - D[2 * k + 1]) * u);
        if (s1 > s0) for (let m = 1; m < EYE_STEPS; m++) {
          const f = m / EYE_STEPS, e = f * f * (3 - 2 * f);
          this.at(s0 + (s1 - s0) * f, A);
          batch.add(A[0] + lx * e, A[1] + ly * e);
        }
        batch.add(ex, ey);
        break;
      }
      batch.add(D[2 * k + 2], D[2 * k + 3]);
    }
  }
}
/** Step 18 fix round 1: the chain eases onto the hook's eye over this many times the eye's offset from the chain's line
 *  (about 31 deg at its steepest), in EYE_STEPS steps. */
export const EYE_JOIN = 2.5, EYE_STEPS = 4;
const AT = new Float64Array(2);


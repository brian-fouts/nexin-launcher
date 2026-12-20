// Chonk Sticks step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): one
// hook's chain as the server sends it (step 3d: `b` = the chain from the thrower's end to the tip's, ints, both ends
// left out; `bg` = the hidden links of [thrower] + b + [tip] for an enemy viewer), as a polyline with running lengths
// the tip can be placed along (HC9) and drawn with rounded corners into the frame's ChainBatch. Feedback d3ff0928 (D6,
// docs/feedback-2026-12-17.md step 5): every bend (a bounce or a walk bend) is drawn as a curve through the bend, and
// the tip is placed on that drawn curve, so it never leaves the chain.
// Reused typed arrays: nothing is allocated per frame once a path has grown to its longest chain.
import type { ChainBatch } from "./chonkChain";

/** Step 14 (owner f4232132 "its still allowing right angles and the hooks should smooth out more"; docs/feedback-
 *  2026-12-19-b.md): every bend of the chain is a circular arc tangent to both its links, the same rule as chonk.py
 *  smooth_chain (chonkChainSmooth.fixture.json): the server sends the tip home and drags along these arcs and cuts them
 *  with a Wall, so what is drawn is what is hit. The arc radius a bend aims for (u). */
export const SMOOTH_R = 180;
/** An arc's middle at most this far inside its corner (u): a sharp bounce stays a U near what it bounced off. */
export const SMOOTH_GAP = 90;
/** 2 link pitches (chonkChain.ts CHAIN_PITCH 9): the tightest bend wherever its links leave room for it. */
export const SMOOTH_MIN_R = 18;
/** An arc is drawn in pieces of at most this turn. */
export const SMOOTH_STEP = (15 * Math.PI) / 180;
/** A bend of at most 10 deg stays as it is (walk jitter); one of 178 deg or more is a fold (no arc fits). */
const SMOOTH_KINK = Math.cos((10 * Math.PI) / 180), SMOOTH_FOLD = Math.cos((178 * Math.PI) / 180);
const SMOOTH_COS = (() => { const c = new Float64Array(13); for (let k = 0; k < 13; k++) c[k] = Math.cos(k * SMOOTH_STEP); return c; })();
/** A bend's arc keeps to under this share of its distance to every other link: arcs never cross the chain (CK4). */
const SMOOTH_CLEAR = 0.49;
/** CTO G14: points the arcs add per chain at most (every bend a chord first, then its pieces; nearest the ends first). */
export const CHAIN_ROUND_PTS = 64;
/** Step 14 art review round 1 (chonk.py OUT_LEAD): an outgoing tip d past a bend rounds it at most this x d: the hook
 *  flies straight into what it bounces off and the chain rounds the corner only behind it (nothing curls early). */
export const OUT_LEAD = 1;
/** CK4 fix round 1: the clearance scan's broad phase: links in blocks of this, a block out of range skipped whole. */
const LINK_BLOCK = 8;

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
 *  whose box misses link i's are skipped whole, in the same farthest-first order.
 *  Feedback 3100ff6d (chonk.py cut_loops fixed): fix (per point) marks the bounces: a loop holding one is never cut
 *  (only up to the first bounce past link i; a nearer loop may still be a tangle). fix follows the points kept. */
export function cutLoops(P: Float64Array, n: number, hid?: Uint8Array, fix?: Uint8Array): number {
  linkBoxes(P, n);
  for (let i = 0; i < n - 1; i++) {
    const lk = LKB, bk = BKB, o = 4 * i, x0 = lk[o], x1 = lk[o + 1], y0 = lk[o + 2], y1 = lk[o + 3];
    let cut = false, top = n - 2;
    if (fix) for (let k = i + 1; k < n; k++) if (fix[k]) { top = Math.min(top, k - 1); break; }
    for (let L0 = ((top < 0 ? 0 : top) / LINK_BLOCK | 0) * LINK_BLOCK; L0 >= 0 && L0 + LINK_BLOCK > i + 2 && !cut; L0 -= LINK_BLOCK) {
      const q = 4 * (L0 / LINK_BLOCK); // (a box apart: can't meet)
      if (bk[q] > x1 || bk[q + 1] < x0 || bk[q + 2] > y1 || bk[q + 3] < y0) continue;
      for (let j = Math.min(top, L0 + LINK_BLOCK - 1); j > i + 1 && j >= L0; j--) {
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
        if (fix) { for (let k = j + 1; k < n; k++) fix[k - shift] = fix[k]; if (keep) fix[i + 1] = 0; }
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

/** tan of half the turn at point i of the polyline P (n x, y pairs): 0 at an end, a zero-length link, a kink or a fold
 *  (chonk.py bend_tan). */
export function bendTan(P: ArrayLike<number>, n: number, i: number): number {
  if (i <= 0 || i >= n - 1) return 0;
  const ux = P[2 * i] - P[2 * i - 2], uy = P[2 * i + 1] - P[2 * i - 1], qx = P[2 * i + 2] - P[2 * i], qy = P[2 * i + 3] - P[2 * i + 1];
  const lu = Math.sqrt(ux * ux + uy * uy), lq = Math.sqrt(qx * qx + qy * qy);
  if (lu <= 1e-9 || lq <= 1e-9) return 0;
  const c = (ux * qx + uy * qy) / (lu * lq);
  if (c >= SMOOTH_KINK || c <= SMOOTH_FOLD) return 0;
  return Math.sqrt((1 - c) / (1 + c));
}

/** How far bend i's arc runs along each of its links (chonk.py bend_reach): at most SMOOTH_R x tan(turn / 2), its
 *  middle at most SMOOTH_GAP inside the corner, a link between two bends split in the ratio of their tan(turn / 2)
 *  (both arcs the same radius; an end link all its bend's), under SMOOTH_CLEAR of its distance to every other link.
 *  tq: bendTan per point. boxes: LKB/BKB hold this polyline's link boxes (a box out of range is skipped: same result).
 *  free: the way in sets no limit (chonk.py bend_reach free). hand: bend i is a hand point, not a bounce: no SMOOTH_GAP
 *  (art review round 2: at the hand it made a tight J). */
export function bendReach(P: ArrayLike<number>, n: number, i: number, tq: ArrayLike<number>, boxes = false, free = false, hand = false): number {
  const w = tq[i];
  if (w <= 0) return 0;
  const wa = tq[i - 1], wb = tq[i + 1];
  const vx = P[2 * i], vy = P[2 * i + 1], ax = vx - P[2 * i - 2], ay = vy - P[2 * i - 1], bx = P[2 * i + 2] - vx, by = P[2 * i + 3] - vy;
  const lin = Math.sqrt(ax * ax + ay * ay), lout = Math.sqrt(bx * bx + by * by);
  const ch = 1 / Math.sqrt(1 + w * w);
  let t = Math.min(SMOOTH_R * w, (lout * w) / (w + wb));
  if (!hand) t = Math.min(t, (SMOOTH_GAP * (1 + ch)) / (w * ch));
  if (!free) t = Math.min(t, (lin * w) / (w + wa)); // (free: the thrower's bend, its way in sets no limit: freeArc)
  const lk = LKB, bk = BKB;
  for (let L0 = 0; L0 < n - 1; L0 += LINK_BLOCK) {
    const L1 = Math.min(n - 1, L0 + LINK_BLOCK);
    if (boxes) {
      const lim = t / SMOOTH_CLEAR + 1e-6, q = 4 * (L0 / LINK_BLOCK);
      if (bk[q] > vx + lim || bk[q + 1] < vx - lim || bk[q + 2] > vy + lim || bk[q + 3] < vy - lim) continue;
    }
    for (let k = L0; k < L1; k++) {
      if (k === i - 1 || k === i) continue;
      if (boxes) {
        const lim = t / SMOOTH_CLEAR + 1e-6, o = 4 * k;
        if (lk[o] > vx + lim || lk[o + 1] < vx - lim || lk[o + 2] > vy + lim || lk[o + 3] < vy - lim) continue;
      }
      const cx = P[2 * k], cy = P[2 * k + 1], ex = P[2 * k + 2] - cx, ey = P[2 * k + 3] - cy, l2 = ex * ex + ey * ey;
      const f = l2 <= 0 ? 0 : Math.max(0, Math.min(1, ((vx - cx) * ex + (vy - cy) * ey) / l2));
      const gx = cx + ex * f - vx, gy = cy + ey * f - vy, g = Math.sqrt(gx * gx + gy * gy);
      if (SMOOTH_CLEAR * g < t) t = SMOOTH_CLEAR * g;
    }
  }
  return t;
}

/** The pieces bend i's arc is drawn in: one per SMOOTH_STEP of turn, 1..12 (chonk.py bend_pieces). */
export function bendPieces(P: ArrayLike<number>, i: number): number {
  const ux = P[2 * i] - P[2 * i - 2], uy = P[2 * i + 1] - P[2 * i - 1], qx = P[2 * i + 2] - P[2 * i], qy = P[2 * i + 3] - P[2 * i + 1];
  const c = (ux * qx + uy * qy) / (Math.sqrt(ux * ux + uy * uy) * Math.sqrt(qx * qx + qy * qy));
  let m = 1;
  while (m < 12 && c < SMOOTH_COS[m] - 1e-9) m++;
  return m;
}

/** Bend i's arc of reach t (chonk.py bend_arc), into ARC: centre x, y, radius, turn, side (1 left, -1 right), its
 *  start x, y on the way in, the unit way out x, y. */
const ARC = new Float64Array(9);
export function bendArc(P: ArrayLike<number>, i: number, t: number): Float64Array {
  const vx = P[2 * i], vy = P[2 * i + 1], ax = vx - P[2 * i - 2], ay = vy - P[2 * i - 1], bx = P[2 * i + 2] - vx, by = P[2 * i + 3] - vy;
  const lin = Math.sqrt(ax * ax + ay * ay), lout = Math.sqrt(bx * bx + by * by);
  const ux = ax / lin, uy = ay / lin, qx = bx / lout, qy = by / lout;
  const cr = ux * qy - uy * qx, side = cr >= 0 ? 1 : -1;
  const th = Math.atan2(Math.abs(cr), ux * qx + uy * qy), r = t / Math.tan(th / 2);
  const sx = vx - ux * t, sy = vy - uy * t;
  ARC[0] = sx - uy * side * r; ARC[1] = sy + ux * side * r; ARC[2] = r; ARC[3] = th; ARC[4] = side;
  ARC[5] = sx; ARC[6] = sy; ARC[7] = qx; ARC[8] = qy;
  return ARC;
}

/** Step 14 art review round 1 (chonk.py free_arc): the thrower's end. The circle through the hand P[0] tangent to bend
 *  1's way out at T along it, into FA: centre x, y, radius, turn, side (1 left, -1 right), the end on the way out x, y;
 *  false when the hand is on that line (straight). Walking off the throw line the hand's link is short: the arc runs
 *  from the hand itself, as wide as the bend's other limits allow, never a 90 deg turn within a link. */
const FA = new Float64Array(7);
export function freeArc(P: ArrayLike<number>, T: number): Float64Array | null {
  const hx = P[0], hy = P[1], vx = P[2], vy = P[3], bx = P[4] - vx, by = P[5] - vy, lq = Math.sqrt(bx * bx + by * by);
  const qx = bx / lq, qy = by / lq, ex = vx + qx * T, ey = vy + qy * T, dx = hx - ex, dy = hy - ey;
  const s = dx * -qy + dy * qx;
  if (Math.abs(s) <= 1e-9) return null;
  const sg = s > 0 ? 1 : -1, r = (dx * dx + dy * dy) / (2 * Math.abs(s)), cx = ex - qy * sg * r, cy = ey + qx * sg * r;
  const wx = hx - cx, wy = hy - cy, zx = ex - cx, zy = ey - cy;
  FA[0] = cx; FA[1] = cy; FA[2] = r; FA[3] = Math.atan2(Math.abs(wx * zy - wy * zx), wx * zx + wy * zy); FA[4] = sg; FA[5] = ex; FA[6] = ey;
  return FA;
}

/** Bends nearest the tip and the thrower first: the k-th bend (1..n - 2) in budget order. */
function budgetBend(n: number, k: number): number { return k % 2 === 0 ? n - 2 - (k >> 1) : 1 + (k >> 1); }

/** Pieces per bend under the CHAIN_ROUND_PTS cap (chonk.py smooth_chain): every bend with an arc a chord first, then
 *  its full pieces, both in budget order. want[i]: its pieces (0: no arc); got receives what it gets. */
function budget(n: number, want: Uint8Array, got: Uint8Array) {
  let left = CHAIN_ROUND_PTS;
  for (let k = 0; k < n - 2; k++) { const i = budgetBend(n, k); got[i] = 0; if (want[i] && left >= 1) { got[i] = 1; left--; } }
  for (let k = 0; k < n - 2 && left > 0; k++) {
    const i = budgetBend(n, k);
    if (got[i] && want[i] > 1) { const more = Math.min(want[i] - 1, left); got[i] += more; left -= more; }
  }
}

/** Step 14: the polyline P (n x, y pairs, thrower .. tip, no loops, no repeated points) with every bend an arc, as
 *  chonk.py smooth_chain (the same points: chonkChainSmooth.fixture.json), written into out; returns the point count.
 *  For tests and tools: ChainPath draws the same arcs without allocating. */
export function smoothChain(P: ArrayLike<number>, n: number, out: Float64Array, go = false, hand = false): number {
  if (n < 3) { for (let k = 0; k < 2 * n; k++) out[k] = P[k]; return n; }
  const tq = new Float64Array(n), t = new Float64Array(n), want = new Uint8Array(n), got = new Uint8Array(n), lead = new Float64Array(n);
  for (let i = 0; i < n; i++) tq[i] = bendTan(P, n, i);
  for (let i = n - 2, s = 0; i >= 0; i--) { s += Math.hypot(P[2 * i + 2] - P[2 * i], P[2 * i + 3] - P[2 * i + 1]); lead[i] = s; }
  for (let i = 1; i < n - 1; i++) {
    t[i] = tq[i] > 0 ? bendReach(P, n, i, tq, false, false, hand && i === 1) : 0;
    if (go) t[i] = Math.min(t[i], OUT_LEAD * lead[i]);
  }
  let T = 0; // the thrower's bend from the hand (freeArc)
  if (tq[1] > 0) {
    T = bendReach(P, n, 1, tq, false, true, hand);
    if (go) T = Math.min(T, OUT_LEAD * lead[1]);
    if (T <= Math.hypot(P[2] - P[0], P[3] - P[1]) + 1e-9) T = 0; else t[1] = T;
  }
  for (let i = 1; i < n - 1; i++) want[i] = t[i] > 0 ? bendPieces(P, i) : 0;
  budget(n, want, got);
  let m = 0;
  const add = (x: number, y: number) => {
    if (m > 0 && Math.abs(x - out[2 * m - 2]) <= 1e-6 && Math.abs(y - out[2 * m - 1]) <= 1e-6) return;
    out[2 * m] = x; out[2 * m + 1] = y; m++;
  };
  add(P[0], P[1]);
  for (let i = 1; i < n - 1; i++) {
    const g = got[i];
    if (!g) { add(P[2 * i], P[2 * i + 1]); continue; }
    const F = i === 1 && T > 0 ? freeArc(P, T) : null;
    if (F) {
      const d = F[3] / g, cd = Math.cos(d), sd = Math.sin(d) * F[4];
      let wx = P[0] - F[0], wy = P[1] - F[1];
      for (let k = 1; k < g; k++) { const x = wx * cd - wy * sd; wy = wx * sd + wy * cd; wx = x; add(F[0] + wx, F[1] + wy); }
      add(F[5], F[6]);
      continue;
    }
    const A = bendArc(P, i, t[i]), cx = A[0], cy = A[1], th = A[3], side = A[4], qx = A[7], qy = A[8];
    add(A[5], A[6]);
    const d = th / g, cd = Math.cos(d), sd = Math.sin(d) * side;
    let wx = A[5] - cx, wy = A[6] - cy;
    for (let k = 1; k < g; k++) { const x = wx * cd - wy * sd; wy = wx * sd + wy * cd; wx = x; add(cx + wx, cy + wy); }
    add(P[2 * i] + qx * t[i], P[2 * i + 1] + qy * t[i]);
  }
  add(P[2 * n - 2], P[2 * n - 1]);
  out[2 * m - 2] = P[2 * n - 2]; out[2 * m - 1] = P[2 * n - 1]; // (the ends stay exactly)
  return m;
}

export class ChainPath {
  pts = new Float64Array(256); // x, y pairs: [thrower] + b + [tip] (the server's polyline, sharp)
  cum = new Float64Array(128); // running length at each point
  hid = new Uint8Array(128); // hid[j] = 1: link j (points j, j + 1) is in the viewer's fog (bg)
  fix = new Uint8Array(128); // fix[i] = 1: point i is a bounce (row bn, 3100ff6d): never cut, a reshape's anchor
  n = 0;
  len = 0;
  /** D6/K7: the drawn chain, rounded once per rebuild (never per frame): its points (Float32, x, y pairs), the sharp
   *  running length each stands for (the tip at running length s is drawn at the drawn point for s: it never leaves the
   *  drawn chain), and the hidden flag of the drawn segment each starts. */
  dp = new Float32Array(2 * (128 + CHAIN_ROUND_PTS + 2));
  ds = new Float64Array(128 + CHAIN_ROUND_PTS + 2);
  dh = new Uint8Array(128 + CHAIN_ROUND_PTS + 2);
  dn = 0;
  /** Step 14, per bend this rebuild: tan of half its turn (bendTan), its arc's reach (bendReach; 0: no arc), the
   *  pieces it asks for and the pieces the CHAIN_ROUND_PTS cap gives it. */
  tq = new Float64Array(128);
  reachOf = new Float64Array(128);
  want = new Uint8Array(128);
  got = new Uint8Array(128);
  /** Art review round 1: the thrower's bend's reach from the hand (freeArc; 0: none, the hand's link is long enough),
   *  and the outgoing tip's running length its bends are led by (OUT_LEAD; Infinity: no lead, the tip is coming home). */
  free = 0;
  lead = Infinity;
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
    const fx = new Uint8Array(m); fx.set(this.fix); this.fix = fx;
    this.tq = new Float64Array(m); this.reachOf = new Float64Array(m); this.want = new Uint8Array(m); this.got = new Uint8Array(m);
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
    this.hid[i] = 0; this.fix[i] = 0;
    this.n++;
    return true;
  }

  /** The polyline [thrower (ox, oy)] + b + [tip (tx, ty)], with bg's hidden links. A point equal to the one before it
   *  is dropped (the hidden-link indices are mapped onto the points kept). */
  set(row: any, ox: number, oy: number, b: ArrayLike<number> | undefined, tx: number, ty: number, bg?: ArrayLike<number>, hand = false) {
    this.row = row; this.n = 0; this.hand = hand;
    this.cut0 = bg && bg.length > 0 && bg[0] === 0 ? 1 : 0;
    this.fogSig = (bg ? bg.length : 0) + 1000 * this.cut0;
    const nb = b ? b.length >> 1 : 0;
    // keep[k] = index in the kept points of server point k (0 = thrower, 1..nb = b, nb + 1 = tip): pushes are in order,
    // so a dropped duplicate maps onto the point before it
    this.push(ox, oy);
    let hidAt = 0; // next bg entry to apply
    const bgN = bg ? bg.length : 0;
    const bn = row?.bn, bnN = bn ? bn.length : 0;
    for (let k = 0; k <= nb; k++) { // server link k joins server points k and k + 1
      const x = k < nb ? b![2 * k] : tx, y = k < nb ? b![2 * k + 1] : ty;
      const from = this.n - 1;
      const added = this.push(x, y);
      while (hidAt < bgN && bg![hidAt] < k) hidAt++;
      if (hidAt < bgN && bg![hidAt] === k && added) this.hid[from] = 1;
      if (added && k < nb) for (let q = 0; q + 1 < bnN; q += 2) if (k >= bn[q] && k < bn[q] + bn[q + 1]) { this.fix[this.n - 1] = 1; break; }
    }
    this.end();
  }

  /** Builds the path point by point (the Wall cut's straightening, chonkHookMotion): begin, add each point with the
   *  hidden flag of the link it starts, end. */
  begin(row: any, hand = false) { this.row = row; this.n = 0; this.hand = hand; }
  /** Art review round 2: the first point after the thrower is the hand's (row hw: walked or thrown from), not a
   *  bounce: no SMOOTH_GAP at bend 1 (chonk.py smooth_chain hand). */
  hand = false;
  add(x: number, y: number, hid: number, fix = 0) {
    const from = this.n - 1;
    const added = this.push(x, y);
    if (added && from >= 0) this.hid[from] = this.pendingHid;
    if (added && fix) this.fix[this.n - 1] = 1;
    this.pendingHid = hid;
  }
  /** cut = false (3100ff6d): a tangle being ironed out (HookMotion's reshape over the row's ir) is drawn as it is,
   *  pulled straight bit by bit, not cut in one frame. */
  end(cut = true) {
    const n0 = this.n;
    if (cut) this.n = cutLoops(this.pts, this.n, this.hid, this.fix);
    else linkBoxes(this.pts, this.n); // (the boxes cutLoops leaves for round's clearance scan) // step 18: no loops (the server cut its own the same way; 3100ff6d: never a bounce)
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

  /** Step 14: the drawn chain from the server's, every bend an arc (bendReach: the arc the server's tip runs on),
   *  rebuilt once per snapshot, never per frame. A bend at a fog cut stays as the server cut it. At most
   *  CHAIN_ROUND_PTS added points (the budget: chords first, bends nearest the ends first). */
  private round(): void {
    const n = this.n, P = this.pts, tq = this.tq; // (LKB/BKB: the boxes of this cut line: end() just ran cutLoops)
    for (let i = 0; i < n; i++) tq[i] = bendTan(P, n, i);
    for (let i = 1; i < n - 1; i++) {
      const r = tq[i] > 0 && !this.hid[i - 1] && !this.hid[i] ? bendReach(P, n, i, tq, true, false, this.hand && i === 1) : 0;
      this.reachOf[i] = r;
      this.want[i] = r > 0 ? bendPieces(P, i) : 0;
    }
    this.free = 0;
    if (n >= 3 && this.reachOf[1] > 0) {
      const T = bendReach(P, n, 1, tq, true, true, this.hand);
      if (T > this.cum[1] + 1e-9) this.free = T;
    }
    budget(n, this.want, this.got);
    this.lead = Infinity;
    this.draw();
  }

  /** Art review round 1: the tip is going out and drawn at running length s: every bend it passed d ago is rounded at
   *  most OUT_LEAD x d (chonk.py smooth_chain out: at s = len the server's arcs). Redraws only while some bend is led
   *  (a few bends near the tip, a few frames after each bounce), so mostly free. CTO (G14): `step` eases the lead
   *  open, at most that much further than `from` (default: the lead now) this call: a tip turning for home lets its
   *  led arcs open over a few frames on the same server points instead of a reshape. */
  leadTo(s: number, step = Infinity, from = this.lead) {
    if (s > from + step) s = from + step;
    let led = false;
    for (let i = this.n - 2; i >= 1; i--) {
      const room = OUT_LEAD * (s - this.cum[i]);
      if (room >= 2 * SMOOTH_R + SMOOTH_GAP) break; // (farther back: no reach is that long)
      if (room < Math.max(this.reachOf[i], i === 1 ? this.free : 0)) { led = true; break; }
    }
    if (!led) s = Infinity;
    if (s === this.lead) return;
    this.lead = s;
    this.draw();
  }

  private draw() {
    const n = this.n, P = this.pts, led = this.lead !== Infinity;
    this.dn = 0;
    this.dadd(P[0], P[1], 0, 0);
    for (let i = 1; i < n; i++) {
      let g = i < n - 1 ? this.got[i] : 0;
      const vx = P[2 * i], vy = P[2 * i + 1], si = this.cum[i];
      const room = led ? OUT_LEAD * Math.max(0, this.lead - si) : Infinity;
      let t = Math.min(this.reachOf[i], room);
      if (g && i === 1 && this.free > 0) { // the thrower's bend from the hand (freeArc) while its link is short
        const T = Math.min(this.free, room), F = T > si + 1e-9 ? freeArc(P, T) : null;
        if (F) {
          const d = F[3] / g, cd = Math.cos(d), sd = Math.sin(d) * F[4], se = si + T;
          let wx = P[0] - F[0], wy = P[1] - F[1];
          for (let k = 1; k < g; k++) { const x = wx * cd - wy * sd; wy = wx * sd + wy * cd; wx = x; this.dadd(F[0] + wx, F[1] + wy, (se * k) / g, 2 * k < g ? 0 : 1); }
          this.dadd(F[5], F[6], se, 1);
          continue;
        }
        t = Math.min(t, si); // (led below the hand's link: the plain arc, as chonk.py)
      }
      if (t <= 1e-9) g = 0;
      if (g === 0) { this.dadd(vx, vy, si, i - 1); continue; }
      const A = bendArc(P, i, t), cx = A[0], cy = A[1], qx = A[7], qy = A[8];
      this.dadd(A[5], A[6], si - t, i - 1); // the arc's start on the way in
      const d = A[3] / g, cd = Math.cos(d), sd = Math.sin(d) * A[4];
      let wx = A[5] - cx, wy = A[6] - cy;
      for (let k = 1; k < g; k++) { // the arc in g equal pieces of turn (each point stands for its share of 2 t)
        const x = wx * cd - wy * sd; wy = wx * sd + wy * cd; wx = x;
        this.dadd(cx + wx, cy + wy, si - t + (2 * t * k) / g, 2 * k < g ? i - 1 : i);
      }
      this.dadd(vx + qx * t, vy + qy * t, si + t, i); // its end on the way out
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
  emit(batch: ChainBatch, s1: number, ox: number, oy: number, ex: number, ey: number, cutStart = false, alpha = 1, hx = NaN, hy = NaN) {
    const D = this.dp, A = AT;
    s1 = Math.min(this.len, Math.max(0, s1));
    this.at(s1, A);
    const lx = ex - A[0], ly = ey - A[1], off = Math.sqrt(lx * lx + ly * ly);
    const head = hx === hx; // art review round 1: the head's heading given: the chain comes into the eye along the shank
    // (with the head: at least HEAD_JOIN, longer the more the shank is off the chain's way: HEAD_PER_RAD u a radian)
    const s0 = head ? Math.max(0, s1 - Math.max(EYE_JOIN * off, HEAD_JOIN, HEAD_PER_RAD * Math.abs(angleDiff(this.tangent(s1), Math.atan2(hy, hx)))))
      : off > 1 ? Math.max(0, s1 - EYE_JOIN * off) : s1; // the join starts here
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
        if (head && s1 > s0) { // a cubic from the chain at s0 (its own direction) into the eye along the shank (hx, hy)
          this.at(s0, A);
          const px = A[0], py = A[1], a0 = this.tangent(s0), m = Math.hypot(ex - px, ey - py);
          const tx = Math.cos(a0) * m, ty = Math.sin(a0) * m, ux = hx * m, uy = hy * m;
          for (let j = 1; j < HEAD_STEPS; j++) {
            const f = j / HEAD_STEPS, f2 = f * f, f3 = f2 * f;
            const h00 = 2 * f3 - 3 * f2 + 1, h10 = f3 - 2 * f2 + f, h01 = -2 * f3 + 3 * f2, h11 = f3 - f2;
            batch.add(h00 * px + h10 * tx + h01 * ex + h11 * ux, h00 * py + h10 * ty + h01 * ey + h11 * uy);
          }
        } else if (s1 > s0) for (let m = 1; m < EYE_STEPS; m++) {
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
/** Art review round 1: with the head's heading the last HEAD_JOIN u (3 links) of chain bend into the shank's line
 *  (a cubic tangent to the chain and to the shank: no kink at the ring), in HEAD_STEPS steps. */
export const HEAD_JOIN = 27, HEAD_STEPS = 12, HEAD_PER_RAD = 60;
const AT = new Float64Array(2);


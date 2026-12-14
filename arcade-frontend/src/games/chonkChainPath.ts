// Chonk Sticks step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): one
// hook's chain as the server sends it (step 3d: `b` = the chain from the thrower's end to the tip's, ints, both ends
// left out; `bg` = the hidden links of [thrower] + b + [tip] for an enemy viewer), as a polyline with running lengths
// the tip can be placed along (HC9) and drawn with rounded bounce corners (HC10) into the frame's ChainBatch.
// Reused typed arrays: nothing is allocated per frame once a path has grown to its longest chain.
import type { ChainBatch } from "./chonkChain";

/** HC10: a bounce corner's radius (u): at most this and at most half the shorter of its two links. */
export const CORNER_R = 18;
/** HC10: sub-segments per rounded corner. */
export const CORNER_SUBS = 4;

/** A corner's radius at vertex i of a polyline whose links (in and out) are `lin` and `lout` long. */
export const cornerR = (lin: number, lout: number) => Math.max(0, Math.min(CORNER_R, 0.5 * lin, 0.5 * lout));

/** The shortest signed turn from angle a to angle b (radians, -pi..pi). */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class ChainPath {
  pts = new Float64Array(256); // x, y pairs: [thrower] + b + [tip]
  cum = new Float64Array(128); // running length at each point
  hid = new Uint8Array(128); // hid[j] = 1: link j (points j, j + 1) is in the viewer's fog (bg)
  n = 0;
  len = 0;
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
  }

  private push(x: number, y: number) {
    const i = this.n;
    if (i > 0 && this.pts[2 * i - 2] === x && this.pts[2 * i - 1] === y) return false; // (no zero-length links)
    this.grow(i + 1);
    this.pts[2 * i] = x; this.pts[2 * i + 1] = y;
    this.cum[i] = i === 0 ? 0 : this.cum[i - 1] + Math.hypot(x - this.pts[2 * i - 2], y - this.pts[2 * i - 1]);
    this.hid[i] = 0;
    this.n++;
    return true;
  }

  /** The polyline [thrower (ox, oy)] + b + [tip (tx, ty)], with bg's hidden links. A point equal to the one before it
   *  is dropped (the hidden-link indices are mapped onto the points kept). */
  set(row: any, ox: number, oy: number, b: ArrayLike<number> | undefined, tx: number, ty: number, bg?: ArrayLike<number>) {
    this.row = row; this.n = 0;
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
    if (this.n === 1) { this.grow(2); this.pts[2] = this.pts[0]; this.pts[3] = this.pts[1]; this.cum[1] = 0; this.hid[1] = 0; this.n = 2; }
    this.len = this.cum[this.n - 1];
  }

  /** Builds the path point by point (the Wall cut's straightening, chonkHookMotion): begin, add each point with the
   *  hidden flag of the link it starts, end. */
  begin(row: any) { this.row = row; this.n = 0; }
  add(x: number, y: number, hid: number) {
    const from = this.n - 1;
    if (this.push(x, y) && from >= 0) this.hid[from] = this.pendingHid;
    this.pendingHid = hid;
  }
  end() {
    if (this.n === 1) { this.grow(2); this.pts[2] = this.pts[0]; this.pts[3] = this.pts[1]; this.cum[1] = 0; this.hid[1] = 0; this.n = 2; }
    this.len = this.cum[this.n - 1];
  }
  private pendingHid = 0;

  /** The nearest point of the polyline to (x, y): writes its running length into out[0] and returns the distance.
   *  Searched from the tip's end: on a chain that crosses itself the newest pass wins a tie. */
  project(x: number, y: number, out: Float64Array): number {
    let best = Infinity, bs = 0;
    for (let i = this.n - 2; i >= 0; i--) {
      const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], dx = this.pts[2 * i + 2] - x0, dy = this.pts[2 * i + 3] - y0;
      const l2 = dx * dx + dy * dy;
      const u = l2 > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
      const d = Math.hypot(x0 + dx * u - x, y0 + dy * u - y);
      if (d < best - 0.5) { best = d; bs = this.cum[i] + u * (this.cum[i + 1] - this.cum[i]); }
    }
    out[0] = bs;
    return best;
  }

  /** The link holding running length s (0..n - 2). */
  linkAt(s: number): number {
    let lo = 0, hi = this.n - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }

  /** The point at running length s: writes x, y into out[0], out[1]. */
  at(s: number, out: Float64Array): Float64Array {
    s = Math.min(this.len, Math.max(0, s));
    const i = this.linkAt(s), l = this.cum[i + 1] - this.cum[i], u = l > 0 ? (s - this.cum[i]) / l : 0;
    out[0] = this.pts[2 * i] + (this.pts[2 * i + 2] - this.pts[2 * i]) * u;
    out[1] = this.pts[2 * i + 1] + (this.pts[2 * i + 3] - this.pts[2 * i + 1]) * u;
    return out;
  }

  private dir(i: number) {
    return Math.atan2(this.pts[2 * i + 3] - this.pts[2 * i + 1], this.pts[2 * i + 2] - this.pts[2 * i]);
  }
  private linkLen(i: number) { return this.cum[i + 1] - this.cum[i]; }

  /** AD-A2: the drawn chain's direction at running length s, from the thrower toward the tip: the link's direction,
   *  turning through a rounded corner (within its radius of the bend) the way the drawn curve does. */
  tangent(s: number): number {
    s = Math.min(this.len, Math.max(0, s));
    const i = this.linkAt(s), a = this.dir(i);
    if (i > 0) { // in the corner at the start of this link
      const r = cornerR(this.linkLen(i - 1), this.linkLen(i)), d = s - this.cum[i];
      if (r > 0 && d < r) return a + angleDiff(a, this.dir(i - 1)) * 0.5 * (1 - d / r);
    }
    if (i + 2 < this.n) { // in the corner at its end
      const r = cornerR(this.linkLen(i), this.linkLen(i + 1)), d = this.cum[i + 1] - s;
      if (r > 0 && d < r) return a + angleDiff(a, this.dir(i + 1)) * 0.5 * (1 - d / r);
    }
    return a;
  }

  /** Adds the chain from the thrower to running length s1, then on to the hook's eye (ex, ey), to the batch: the
   *  thrower's end drawn from (ox, oy) (where the thrower is drawn), bounce corners rounded (HC10), hidden links left out
   *  and every cut faded in the batch (AD-A5). `cutStart`: the chain starts at a cut (an unseen thrower), faded in
   *  there; `alpha`: the whole chain's alpha (a hook fading out after it left the view). */
  emit(batch: ChainBatch, s1: number, ox: number, oy: number, ex: number, ey: number, cutStart = false, alpha = 1) {
    const P = this.pts, n = this.n;
    s1 = Math.min(this.len, Math.max(0, s1));
    const last = s1 >= this.len ? n - 2 : this.linkAt(s1); // the last link drawn (cut at s1)
    let open = false;
    for (let j = 0; j <= last; j++) {
      if (this.hid[j]) { // into the fog: the piece ends here, faded (a cut)
        if (open) { batch.fadeEnd(); open = false; }
        continue;
      }
      const x0 = j === 0 ? ox : P[2 * j], y0 = j === 0 ? oy : P[2 * j + 1];
      if (!open) { batch.start(x0, y0, j > 0 || cutStart, alpha); open = true; }
      if (j === last) { // the cut point at s1, then the eye
        const l = this.linkLen(j), u = l > 0 ? (s1 - this.cum[j]) / l : 0;
        batch.add(P[2 * j] + (P[2 * j + 2] - P[2 * j]) * u, P[2 * j + 1] + (P[2 * j + 3] - P[2 * j + 1]) * u);
        batch.add(ex, ey);
        break;
      }
      // the bend at point j + 1: rounded when the next link is drawn too
      const vx = P[2 * j + 2], vy = P[2 * j + 3];
      const lin = this.linkLen(j);
      const lout = j + 1 === last ? s1 - this.cum[j + 1] : this.linkLen(j + 1);
      const r = this.hid[j + 1] ? 0 : cornerR(lin, lout);
      if (r <= 0.5) { batch.add(vx, vy); continue; }
      const ix = (vx - P[2 * j]) / lin, iy = (vy - P[2 * j + 1]) / lin;
      const lo = this.linkLen(j + 1), qx = (P[2 * j + 4] - vx) / lo, qy = (P[2 * j + 5] - vy) / lo;
      const ax = vx - ix * r, ay = vy - iy * r, bx = vx + qx * r, by = vy + qy * r;
      batch.add(ax, ay);
      for (let k = 1; k < CORNER_SUBS; k++) { // a quadratic curve a -> (the bend) -> b: inside the corner's radius
        const t = k / CORNER_SUBS, w0 = (1 - t) * (1 - t), w1 = 2 * t * (1 - t), w2 = t * t;
        batch.add(w0 * ax + w1 * vx + w2 * bx, w0 * ay + w1 * vy + w2 * by);
      }
      batch.add(bx, by);
    }
  }
}

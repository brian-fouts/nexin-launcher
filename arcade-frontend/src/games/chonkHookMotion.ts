// Chonk Sticks step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): where
// each hook, its chain and its catch are drawn between two snapshots.
// - HC9: the tip moves along the chain, not straight: out, it runs on along the newer snapshot's chain past the
//   bounces it made since; home, it retraces the older one (the chain behind it is gone: AD-A3, no tail).
// - Feedback 94dd9664 (owner): the head points the way it was thrown along the leg it is on (row `ha`), out and home
//   alike, and turns only at a bounce, at most TURN_MAX a frame. Rows without `ha` (an older server, the art previews):
//   along the drawn chain's tangent, away from the thrower (AD-A2).
// - A dragged chonk rides the drawn head (HC9; feedback 330f12c7: the very end of the drawn hook, the head's curve
//   centre, which is the server's tip and hitbox) and turns at most TURN_MAX a frame (AD-A4).
// - A server correction (the path changed under the tip, a Wall cut, a release) is eased: the drawn spot slides to
//   the new one within EASE_S, never more than EASE_STEP a frame on top of the thing's own motion.
// - The chain itself never swaps shape in one frame (art-director 3f, the Wall cut's V turning straight): the last
//   drawn chain is pulled onto the new one over RESHAPE_S, no point more than EASE_STEP a frame.
// Built from the raw snapshot rows: the paths are rebuilt once per snapshot, nothing is allocated per frame.
import { HOOK_CURVE, HOOK_EYE, hookScale } from "./chonkArtLogic";
import { angleDiff, ChainPath, SMOOTH_R } from "./chonkChainPath";
import type { ChainBatch } from "./chonkChain";

/** AD-A2/AD-A4: the most a hook head or a dragged chonk turns in one frame (30 deg). */
export const TURN_MAX = Math.PI / 6;
/** A correction is eased over at most this long (s) ... */
export const EASE_S = 0.1;
/** ... moving at most this far (u) in one frame. */
export const EASE_STEP = 40;
/** Faster than anything moves (u/s; the L20 hook ~2500): a bigger step in one frame is a correction, not motion. */
export const MOVE_MAX = 3200;
/** The older tip within this of the newer chain (or the reverse): the tip is on that chain. */
export const ON_CHAIN = 24;
/** e35ee13e step 8: a tip coming home past a bend rides the full chain's arc, which lies farther inside the corner than
 *  the older row's own (its last link is short, so its arc is tight): ON_CHAIN as tuned at SMOOTH_R 120, scaled with
 *  the radius (36 at 180), so the bend dropping is no reshape (no snap when a bend re-forms). */
export const ON_HOME = (ON_CHAIN * SMOOTH_R) / 120;
/** A dragged chonk is eased this long (s) after its drag ends (the release spot). */
export const RELEASE_EASE = 0.4;
/** Art-director 3f motion fix round 1: when the chain's shape changes under it (a Wall cut: the bent chain becomes the
 *  straight line home), the last drawn chain is pulled onto the new one over at least this long (s) ... */
export const RESHAPE_S = 0.3; // (art review round 2: 0.15 snapped a Wall cut's S-curve straight in one 1/15 s capture)
/** ... if any of its points is farther than this (u) from the new chain (less: the new chain is drawn at once). */
export const RESHAPE_MIN = 4;
/** Art review round 2: the drawn head moves at most this (u) a frame more than its tip (20 u a 1/15 s capture). */
export const HEAD_SLIDE = 5;
/** CTO (G14): u/s a tip's led arcs open at when only the lead changed (a plain bounce turnaround: the same server
 *  points, no reshape). Feedback 3100ff6d (owner: "over the course of 20 frames, a sharp edge should become smooth"):
 *  300 u (the longest reach) in 20 frames at 60 fps. */
export const LEAD_OPEN = 900;
/** Feedback 3100ff6d: the frames a sharp bend takes to open into its arc (LEAD_OPEN; an outgoing tip's arcs grow with
 *  its travel past the bounce, OUT_LEAD: ~20 frames at the base hook speed, fewer for faster hooks). */
export const SHARP_FRAMES = 20;

/** Art-director 3f round 2: an enemy hook whose row leaves the view (its head went into the fog: the server sends no
 *  row there, HC7) flies on along its last motion for this long (s) while its chain fades out, never popping. */
export const LINGER_S = 0.2;
// (and one coming back out of the fog, its thrower unseen, fades in over the same time: its chain over the river
// would otherwise appear whole in one frame)
/** ... unless it ended within this (u) of its thrower (it came home: gone at once). */
export const HOME_R = 60;

/** Turns `from` toward `to` by at most `max` radians. */
export function turnToward(from: number, to: number, max = TURN_MAX): number {
  const d = angleDiff(from, to);
  return from + Math.max(-max, Math.min(max, d));
}

/** Eases jumps out of a moving point: motion passes through, a jump is spread over EASE_S, <= EASE_STEP a frame. */
export class Ease {
  x = 0; y = 0; // the drawn spot
  private lx = NaN; private ly = NaN; // last frame's target
  private ox = 0; private oy = 0; // drawn - target
  private rate = 0; // u/s the offset closes at

  reset() { this.lx = NaN; this.ox = this.oy = 0; }

  step(tx: number, ty: number, dt: number): this {
    if (this.lx !== this.lx) { this.lx = tx; this.ly = ty; this.x = tx; this.y = ty; return this; }
    const jx = tx - this.lx, jy = ty - this.ly;
    if (Math.hypot(jx, jy) > MOVE_MAX * Math.max(dt, 1 / 240) + 8) { // a correction: keep the drawn spot where it was
      this.ox -= jx; this.oy -= jy;
      this.rate = Math.hypot(this.ox, this.oy) / EASE_S;
    }
    this.lx = tx; this.ly = ty;
    const m = Math.hypot(this.ox, this.oy);
    if (m > 0) {
      const close = Math.min(m, EASE_STEP, Math.max(this.rate * dt, 0.5));
      this.ox *= (m - close) / m; this.oy *= (m - close) / m;
    }
    this.x = tx + this.ox; this.y = ty + this.oy;
    return this;
  }
  get off() { return Math.hypot(this.ox, this.oy); }
}

const byId = new WeakMap<object, Map<any, any>>();
/** A snapshot's rows by id (built once per snapshot). */
function rowsOf(snap: any, key: "chonks" | "hooks"): Map<any, any> {
  const list = snap?.[key];
  if (!list) return EMPTY;
  let m = byId.get(list);
  if (!m) { m = new Map(); for (const r of list) m.set(key === "hooks" ? r.o : r.id, r); byId.set(list, m); }
  return m;
}
const EMPTY = new Map<any, any>();

/** One hook drawn this frame: x, y = its drawn head; a = its angle; s = how far along `path` the tip is. */
export class HookTrack {
  pa = new ChainPath(); pb = new ChainPath();
  path: ChainPath | null = null;
  s = 0; mode = 0; // 1: on the newer chain (going out), 2: on the older (coming home), 0: neither (a straight lerp)
  s0 = 0; s1 = 0; // the tip runs from s0 to s1 along `path` over the pair
  ease = new Ease();
  a = NaN;
  target = NaN; // the heading the head turns toward this frame (heading())
  ra0 = NaN; // the head's angle when the running reshape began (heading(): it turns from there to the new chain's)
  eye = new Float64Array(3); // the head's eye on the drawn chain and the chain's length up to it (seat())
  row = { o: null as any, x: 0, y: 0, r: 0, al: 1, fa: 1, bh: 0, ov: 0, hx: 0, hy: 0 }; // the drawn row (ov: head only, its chain is its dragger's) (hx, hy: where the head is drawn,
  // its eye on the drawn chain: art review round 1) (bh: the thrower owns Backhook) (for the fog's reveal holes and the head
  // draw): fa = its fade after it left the view (1 while in view), al = the head's alpha (chonk.ts: fa x the fog depth)
  seen = -1; // the frame it was last placed (-1: never: a new track is fresh)
  vx = 0; vy = 0; // the drawn head's velocity (u/s), for its flight on after it left the view
  gone = -1; // s since its row left the view (-1: in view)
  born = LINGER_S; // s since it came into view out of the fog (an unseen thrower's: its chain fades in over LINGER_S)
  /** The reshape (Wall cut): `pm` is the chain drawn while k < 1, the old chain's points (fp, at fraction fu of its
   *  length, fh = their link's hidden flag) pulled onto the new chain at the same fractions. */
  pm = new ChainPath();
  k = 1;
  private fp = new Float64Array(256); private fu = new Float64Array(128); private fh = new Uint8Array(128);
  /** 3100ff6d: per captured point its bounce flag, and its anchors on the new chain: the running lengths of the anchor
   *  before (fa) and after (fb; -1: the tip) and its fraction between them (fl). Anchors are the thrower, the tip and
   *  every bounce on both chains: a reshape moves only what lies between anchors that changed (local, not global). */
  private ff = new Uint8Array(128); private fa = new Float64Array(128); private fb = new Float64Array(128); private fl = new Float64Array(128);
  private fk = new Uint8Array(128); // fk[i] = 1: captured point i is an anchor (a bounce both chains have): it stays put
  /** The reshape's shortest duration (s): RESHAPE_S, or the server's iron time for a cut tangle (row ir). */
  rs = RESHAPE_S;
  private fn = 0; private dk = 0;
  private age = 0; private age0 = 0; // s since the reshape began; its age when this snapshot's part began
  private pair: [any, any] = [null, null];
  private tmp = new Float64Array(2);
  private t2 = new Float64Array(2); // (the reshape's: tmp is what place() hands back)
  /** The lead is easing open (leadOnly): ChainPath.leadTo steps it LEAD_OPEN x dt a frame. */
  leadEase = false;
  dt = 1 / 60; // this frame's (update sets it before place)
  /** The chain as drawn last frame (up to its tip) into fp/fu/fh. */
  private capture() {
    const src = this.k < 1 ? this.pm : this.path;
    if (!src) { this.fn = 0; return; }
    const s = src === this.pm ? src.len : Math.min(this.mode ? this.s : src.len, src.len);
    if (s <= 0) { this.fn = 0; return; }
    let m = 0;
    for (let i = 0; i < src.n && src.cum[i] < s; i++) {
      if (2 * m + 2 > this.fp.length) break; // (128 points: far past any chain's bounces)
      this.fp[2 * m] = src.pts[2 * i]; this.fp[2 * m + 1] = src.pts[2 * i + 1];
      this.fu[m] = src.cum[i] / s; this.fh[m] = src.hid[i]; this.ff[m] = src.fix[i]; m++;
    }
    if (2 * m + 2 <= this.fp.length) { src.at(s, this.t2); this.fp[2 * m] = this.t2[0]; this.fp[2 * m + 1] = this.t2[1]; this.fu[m] = 1; this.fh[m] = 0; this.ff[m] = 0; m++; }
    this.fn = m;
  }

  /** 3100ff6d: each captured point's anchors on the new chain (`path`): a captured bounce that is still a bounce of
   *  the new chain (the same point, before the tip) is an anchor and stays where it is; the points between two anchors
   *  map onto the new chain between them at the same fraction of their stretch. */
  private anchor() {
    const p = this.path!, s = this.tipS(), n = this.fn;
    let ia = 0, sa = 0, j = 0;
    this.fk.fill(0, 0, n);
    while (ia < n - 1) {
      let ib = n - 1, sb = -1; // (the tip)
      for (let i = ia + 1; i < n - 1; i++) {
        if (!this.ff[i]) continue;
        const x = this.fp[2 * i], y = this.fp[2 * i + 1];
        let k = j + 1;
        while (k < p.n - 1 && !(p.fix[k] && p.pts[2 * k] === x && p.pts[2 * k + 1] === y)) k++;
        if (k < p.n - 1 && p.cum[k] >= sa && p.cum[k] <= s) { ib = i; sb = p.cum[k]; j = k; this.fk[i] = 1; break; }
      }
      const u0 = this.fu[ia], du = this.fu[ib] - u0;
      for (let i = ia; i < ib; i++) { this.fa[i] = sa; this.fb[i] = sb; this.fl[i] = du > 0 ? (this.fu[i] - u0) / du : 0; }
      if (ib === n - 1) break;
      ia = ib; sa = sb;
    }
    this.fa[n - 1] = sa; this.fb[n - 1] = -1; this.fl[n - 1] = 1;
  }

  /** Where captured point i goes on the new chain now (its anchors' stretch, the tip where it is drawn). */
  private aim(i: number, out: Float64Array) {
    if (this.fk[i]) { out[0] = this.fp[2 * i]; out[1] = this.fp[2 * i + 1]; return out; }
    const sb = this.fb[i] < 0 ? this.tipS() : this.fb[i];
    return this.path!.at(this.fa[i] + (sb - this.fa[i]) * this.fl[i], out);
  }

  /** How far the older snapshot's chain (pa) is off the newer one (pb), its points the newer chain still has (not
   *  past its tip): 0 when the server's chain kept its shape (art review round 2: a running reshape keeps its end). */
  private moved(): number {
    const a = this.pa, b = this.pb;
    let m = 0;
    for (let i = 1; i + 1 < a.n && a.cum[i] < b.len - 1; i++) { // (not the part the tip has come home past)
      const d = b.project(a.pts[2 * i], a.pts[2 * i + 1], this.t2);
      if (this.t2[0] < b.len - 1) m = Math.max(m, d);
    }
    return m;
  }

  /** Did the newer tip (rb) come home past the older chain's (pa) bends that the newer row no longer has: it is on
   *  the older chain as drawn (ON_CHAIN), not past the first of them, its arc included (a Wall cut's tip is: it is
   *  still out beyond them)? */
  private cameHome(rb: any): boolean {
    const a = this.pa, j = ((rb.b ? rb.b.length : 0) >> 1) + 1;
    if (j >= a.n - 1) return false;
    let best = Infinity, bs = 0;
    for (let i = 0; i + 1 < a.dn; i++) {
      const x0 = a.dp[2 * i], y0 = a.dp[2 * i + 1], dx = a.dp[2 * i + 2] - x0, dy = a.dp[2 * i + 3] - y0, l2 = dx * dx + dy * dy;
      const u = l2 > 0 ? Math.min(1, Math.max(0, ((rb.x - x0) * dx + (rb.y - y0) * dy) / l2)) : 0;
      const d = Math.hypot(x0 + dx * u - rb.x, y0 + dy * u - rb.y);
      if (d < best) { best = d; bs = a.ds[i] + (a.ds[i + 1] - a.ds[i]) * u; }
    }
    return best <= ON_HOME && bs <= a.cum[j] + a.reachOf[j] + 1;
  }

  /** Where the drawn tip is on `path` (running length). */
  private tipS() { return this.mode ? this.s : this.path!.len; }

  /** How far the captured chain's inner points are off the new chain (0: it runs through them all, as when a chain
   *  only grows or shrinks along itself), and the farthest any must move to its spot at the same fraction (`far`). */
  private gap(): number {
    let g = 0, far = 0;
    const p = this.path!;
    this.anchor();
    for (let i = 1; i + 1 < this.fn; i++) {
      const x = this.fp[2 * i], y = this.fp[2 * i + 1];
      // (the same bounce point as the new chain's: on it; a chain only growing or shrinking never projects)
      if (!(i < p.n - 1 && p.pts[2 * i] === x && p.pts[2 * i + 1] === y)) g = Math.max(g, p.project(x, y, this.t2));
      this.aim(i, this.t2);
      far = Math.max(far, Math.hypot(this.t2[0] - this.fp[2 * i], this.t2[1] - this.fp[2 * i + 1]));
    }
    this.far = far;
    return g;
  }
  private far = 0;

  /** One frame of the reshape: k toward 1 (at least rs, no point over EASE_STEP a frame), pm rebuilt. */
  reshape(dt: number, tx: number, ty: number) {
    if (this.k >= 1) return;
    this.age += dt;
    const k = this.k = Math.min(1, this.k + Math.min(dt / Math.max(dt, this.rs - this.age0), this.dk));
    if (k < 1) this.build(k, tx, ty);
  }

  /** The chord of `p` over L behind running length s (the head's heading on it), or NaN. */
  private chord(p: ChainPath, s: number, L: number): number {
    if (s - L < 0) return NaN;
    p.at(s, this.t2);
    const bx = this.t2[0], by = this.t2[1];
    p.at(s - L, this.t2);
    const dx = bx - this.t2[0], dy = by - this.t2[1];
    return dx * dx + dy * dy > 1 ? Math.atan2(dy, dx) : NaN;
  }

  /** pm: the captured chain pulled k of the way onto the new one, ending at the tip (tx, ty). */
  private build(k: number, tx: number, ty: number) {
    const p = this.path!, pm = this.pm;
    pm.begin(p.row, p.hand);
    pm.add(p.pts[0], p.pts[1], this.fh[0]);
    for (let i = 1; i + 1 < this.fn; i++) {
      this.aim(i, this.t2);
      const x = this.fp[2 * i], y = this.fp[2 * i + 1];
      pm.add(x + (this.t2[0] - x) * k, y + (this.t2[1] - y) * k, this.fh[i], this.ff[i]);
    }
    pm.add(tx, ty, 0); // the tip where it is placed this frame
    pm.end(this.rs <= RESHAPE_S); // (3100ff6d: a tangle the server cut irons out over rs, not in this frame)
  }

  /** Places the tip for snapshot rows ra (older, may be null) and rb, blend t. */
  place(ra: any, rb: any, ca: Map<any, any>, cb: Map<any, any>, t: number) {
    if (this.pair[0] !== ra || this.pair[1] !== rb) {
      const had = this.path !== null, sig = had ? this.path!.fogSig : -1;
      const oLead = had ? this.path!.lead : Infinity;
      if (had) this.capture(); // before pa/pb are rebuilt
      if (ra && ra === this.pb.row) { const p = this.pa; this.pa = this.pb; this.pb = p; } // the newer is now the older
      if (ra && this.pa.row !== ra) build(this.pa, ra, ca.get(ra.o));
      if (this.pb.row !== rb) build(this.pb, rb, cb.get(rb.o));
      this.pair[0] = ra; this.pair[1] = rb;
      this.mode = 0;
      if (!ra) { this.path = this.pb; this.mode = 1; this.s0 = this.s1 = this.pb.len; }
      else {
        const dA = this.pb.project(ra.x, ra.y, this.tmp), sA = this.tmp[0]; // the older tip on the newer chain
        const dB = this.pa.project(rb.x, rb.y, this.tmp), sB = this.tmp[0]; // the newer tip on the older chain
        if (dA <= dB && dA <= ON_CHAIN) { this.path = this.pb; this.mode = 1; this.s0 = sA; this.s1 = this.pb.len; }
        // home along the older chain only if the newer one is the same chain cut back at the tip: the newer tip on the
        // older chain's link past the newer's own bounces (a Wall cut's straight line home is not: the tip is still past
        // a bounce the newer chain no longer has)
        else if (dB <= ON_CHAIN && this.pa.linkAt(sB) <= this.pb.n - 2) { this.path = this.pa; this.mode = 2; this.s0 = this.pa.len; this.s1 = sB; }
        else { this.path = this.pb; this.s0 = this.s1 = this.pb.len; }
      }
      // CTO (G14): the server's chain kept its points (the same bends, a bounce added at the tip going out or one the
      // tip came home past; the same hand and fog cut): only the lead changed (a bounce turnaround: the led arcs open as
      // the tip turns home). No reshape: the lead goes on from where it was drawn and eases open (LEAD_OPEN)
      const leadOnly = had && !!ra && this.pa.hand === this.pb.hand && this.path!.fogSig === sig && sameBends(ra.b, rb.b, this.cameHome(rb));
      this.leadEase = leadOnly && oLead !== Infinity && this.mode !== 1; // (going out: the lead is the tip's anyway)
      if (this.leadEase) this.path!.leadTo(this.mode === 1 ? this.s0 : Infinity, LEAD_OPEN * this.dt, oLead);
      else this.path!.leadTo(this.mode === 1 ? this.s0 : Infinity); // (art review round 1: an outgoing tip leads its bends)
      // (3f round 2: not when the fog cuts the chain differently, as when its thrower goes out of sight: the old
      // chain's points pulled across would show in the fog; the server's cut is drawn at once, faded at the cut)
      if (leadOnly && this.k >= 1) this.k = 1;
      else if (had && this.fn > 2 && this.path!.fogSig === sig) { // the new chain far from the drawn one (a Wall cut): pull the drawn one onto it
        this.s = this.mode ? this.s0 : this.path!.len;
        const g = this.gap();
        // a reshape already running goes on from where it is drawn and still ends RESHAPE_S after it began, unless the
        // server's chain changed shape again (art review round 2: a cut coming during one gets its own RESHAPE_S)
        // (a reshape running goes on even when the new chain is close: the head's last bit of turn still eases)
        if (g > RESHAPE_MIN || this.k < 1) {
          const mv = this.moved(), ir = rb.ir > 0 ? Math.max(RESHAPE_S, +rb.ir) : 0; // (3100ff6d: a cut tangle irons out slowly)
          if (this.k >= 1 || mv > RESHAPE_MIN) { this.age0 = 0; this.ra0 = this.a; this.rs = ir || RESHAPE_S; } else { this.age0 = this.age; if (ir > this.rs) this.rs = ir; }
          this.age = this.age0; this.k = 0; this.dk = (EASE_STEP * 0.75) / this.far;
        }
        else this.k = 1;
      } else this.k = 1;
    }
    const p = this.path!;
    if (this.leadEase) { // (easing open: a step a frame until nothing is led)
      p.leadTo(Infinity, LEAD_OPEN * this.dt);
      if (p.lead === Infinity) this.leadEase = false;
    }
    if (this.mode) {
      this.s = this.s0 + (this.s1 - this.s0) * t;
      if (this.mode === 1) p.leadTo(this.s);
      p.at(this.s, this.tmp); return this.tmp;
    }
    this.s = p.len;
    this.tmp[0] = ra.x + (rb.x - ra.x) * t; this.tmp[1] = ra.y + (rb.y - ra.y) * t;
    return this.tmp;
  }

  /** The chain's direction at the tip (AD-A2); a straight lerp uses the last link. */
  tangent(): number { return this.path!.tangent(this.mode ? this.s : this.path!.len); }

  /** Art review round 1: the head's heading, the drawn chain's chord over the head's own length L behind the tip (the
   *  eye rides the chain L back, the shank lies from it to the tip): round a bend or through a bounce the head pivots
   *  with the chain instead of pointing along the travel with the chain kinked at its ring. A straight lerp, or a tip
   *  within L of the thrower, uses the tangent. */
  heading(L: number): number {
    if (this.k < 1 && this.ra0 === this.ra0 && L > 0) {
      // art review round 2: while the chain reshapes (a Wall cut), the head turns evenly from where it was to the new
      // chain's heading over RESHAPE_S (the drawn chain's own end is a blend, too uneven to steer by): no snap
      const p = this.path!, c = this.chord(p, this.mode ? Math.min(this.s, p.len) : p.len, L);
      if (c === c) return this.ra0 + angleDiff(this.ra0, c) * Math.min(1, this.age / this.rs);
    }
    const p = this.drawn();
    if (!p || L <= 0) return this.tangent();
    const c = this.chord(p, this.tipOn(p), L);
    return c === c ? c : this.tangent();
  }

  /** Feedback 94dd9664: the head's direction as thrown on the leg the drawn tip is on, from the rows' `ha` (degrees):
   *  the older row's until the drawn tip passes the bounce between them, then the newer's. NaN: no `ha` sent. */
  thrown(ra: any, rb: any): number {
    if (rb.ha == null) return NaN;
    const to = (rb.ha * Math.PI) / 180;
    if (!ra || ra.ha == null || ra.ha === rb.ha || !this.mode) return to;
    const p = this.path!;
    let i = p.n - 2;
    while (i > 0 && !p.fix[i]) i--; // the bounce nearest the tip's end of the chain it runs on
    if (i <= 0) return to;
    const passed = this.mode === 1 ? this.s >= p.cum[i] : this.s <= p.cum[i];
    return passed ? to : (ra.ha * Math.PI) / 180;
  }
  byLeg = false; // this frame's heading came from `ha`: the head pivots about its tip (seat)

  /** The chain the head rides this frame (the reshape's while it runs, else the one the tip runs on); none on a
   *  straight lerp (mode 0: the head is drawn at the tip, its eye tip-relative). */
  drawn(): ChainPath | null { return this.k < 1 ? this.pm : this.mode ? this.path : null; }
  /** How far along `p` (drawn()) the tip is. */
  tipOn(p: ChainPath): number { return p === this.pm ? p.len : Math.min(this.s, p.len); }

  /** Art review round 1: the head rides the drawn chain. Its eye sits on the chain L (the eye's reach behind the curve
   *  along the head) back from the tip, the head lies from there toward the tip at angle a: (hx, hy) = the head's
   *  drawn centre (lx, ly: the eye in head space); `eye` gets the eye and the chain length up to it. The server's tip
   *  (row.x, y) stays the hitbox and what a dragged chonk rides. */
  seat(lx: number, ly: number, eye: Float64Array): boolean {
    const p = this.drawn();
    if (!p) { this.row.hx = this.row.x; this.row.hy = this.row.y; return false; }
    const sE = Math.max(0, this.tipOn(p) + lx); // (lx < 0: the eye is behind the curve)
    p.at(sE, this.t2);
    const c = Math.cos(this.a), sn = Math.sin(this.a);
    // (thrown direction: the eye is lx behind the tip along the head, on the chain in straight flight; off it round a
    // bend the chain's end bends into the shank: ChainPath.emit)
    if (this.byLeg) { this.t2[0] = this.row.x + c * lx; this.t2[1] = this.row.y + sn * lx; }
    eye[0] = this.t2[0]; eye[1] = this.t2[1]; eye[2] = sE;
    this.row.hx = eye[0] - (c * lx - sn * ly); this.row.hy = eye[1] - (sn * lx + c * ly);
    return true;
  }
}

/** The newer row's bends (b) are the older's, or the older's and more at the tip's end; `home`: or the older's with
 *  the last ones left out that the tip came home past (`home`) (CTO: then the drawn chain changes only its lead). */
function sameBends(a: ArrayLike<number> | undefined, b: ArrayLike<number> | undefined, home: boolean): boolean {
  const na = a ? a.length : 0, nb = b ? b.length : 0;
  if (nb < na && !home) return false;
  for (let i = 0, m = Math.min(na, nb); i < m; i++) if (a![i] !== b![i]) return false;
  return true;
}

function build(p: ChainPath, row: any, o: any) {
  const b = row.b, bg = row.bg;
  if (o) p.set(row, o.x, o.y, b, row.x, row.y, bg, !!row.hw); // (hw: b's first point is the hand's, art review round 2)
  else if (b && b.length >= 2) p.set(row, b[0], b[1], b, row.x, row.y, bg); // an unseen thrower: link 0 is hidden
  else p.set(row, row.x, row.y, undefined, row.x, row.y);
}

/** Every hook's drawn head, chain and catch for a frame. */
export class HookMotion {
  tracks = new Map<any, HookTrack>();
  /** The drawn hook rows (reused objects): {o, x, y, r}. */
  list: { o: any; x: number; y: number; r: number; al: number; fa: number; bh: number; hx: number; hy: number }[] = [];
  /** Each hook's head angle, by thrower id (drawMeatHooks reads it). */
  angles = new Map<any, number>();
  private frame = 0;
  private drag = new Map<any, { ease: Ease; a: number; until: number }>();

  /** Places every hook of snapshot b, blended from a at t. `enemy(o)`: the thrower `o` is on the viewer's enemy team
   *  (its hook may leave the view into the fog: it lingers, LINGER_S); none = no hook lingers. */
  update(a: any, b: any, t: number, dt: number, enemy?: (o: any) => boolean) {
    const f = ++this.frame;
    const ha = rowsOf(a, "hooks"), ca = rowsOf(a, "chonks"), cb = rowsOf(b, "chonks");
    this.list.length = 0;
    for (const rb of b?.hooks ?? []) {
      let tr = this.tracks.get(rb.o);
      if (!tr) { tr = new HookTrack(); this.tracks.set(rb.o, tr); }
      const ra = a === b ? null : ha.get(rb.o) ?? null;
      tr.dt = dt;
      const p = tr.place(ra, rb, ca, cb, t);
      const fresh = tr.seen !== f - 1; // a new throw (or back in view): no easing from an old spot
      if (fresh) { tr.ease.reset(); tr.k = 1; tr.born = enemy && enemy(rb.o) && !cb.has(rb.o) ? 0 : LINGER_S; }
      else tr.born = Math.min(LINGER_S, tr.born + dt);
      tr.reshape(dt, p[0], p[1]);
      tr.ease.step(p[0], p[1], dt);
      const leg = tr.thrown(ra, rb);
      tr.byLeg = leg === leg;
      const target = tr.target = tr.byLeg ? leg : tr.heading(-(HOOK_EYE.x - HOOK_CURVE.cx) * hookScale(rb.r));
      tr.a = fresh || tr.a !== tr.a ? target : turnToward(tr.a, target);
      tr.seen = f;
      if (!fresh && dt > 0) { tr.vx = (tr.ease.x - tr.row.x) / dt; tr.vy = (tr.ease.y - tr.row.y) / dt; } else if (fresh) tr.vx = tr.vy = 0;
      const px = tr.row.hx, py = tr.row.hy, own = Math.hypot(tr.ease.x - tr.row.x, tr.ease.y - tr.row.y);
      tr.row.o = rb.o; tr.row.x = tr.ease.x; tr.row.y = tr.ease.y; tr.row.r = rb.r; tr.row.bh = rb.bh ? 1 : 0; tr.row.ov = rb.ov ? 1 : 0; tr.gone = -1;
      const sc = hookScale(rb.r), lx = (HOOK_EYE.x - HOOK_CURVE.cx) * sc, ly = -HOOK_CURVE.cy * sc;
      if (tr.seat(lx, ly, tr.eye) && !fresh) {
        // art review round 2: the seated head moves at most HEAD_SLIDE a frame more than its tip (a reshape's drawn
        // chain lags and catches up: no jump); the chain's end joins the eye where the head is drawn
        const dx = tr.row.hx - px, dy = tr.row.hy - py, m = Math.hypot(dx, dy), lim = own + HEAD_SLIDE;
        if (m > lim) {
          tr.row.hx = px + (dx * lim) / m; tr.row.hy = py + (dy * lim) / m;
          const c = Math.cos(tr.a), sn = Math.sin(tr.a);
          tr.eye[0] = tr.row.hx + c * lx - sn * ly; tr.eye[1] = tr.row.hy + sn * lx + c * ly;
        }
      }
      const ub = tr.born / LINGER_S;
      tr.row.fa = ub * ub * (3 - 2 * ub);
      this.list.push(tr.row);
      this.angles.set(rb.o, tr.a);
    }
    for (const tr of this.tracks.values()) {
      if (tr.seen === f) continue;
      if (tr.gone < 0) { // just left the view: into the fog (an enemy's, away from home) lingers, anything else ends
        const o = cb.get(tr.row.o);
        const home = o && Math.hypot(o.x - tr.row.x, o.y - tr.row.y) < HOME_R;
        tr.gone = enemy && enemy(tr.row.o) && !home && tr.seen === f - 1 ? 0 : LINGER_S;
      } else tr.gone += dt;
      tr.seen = f;
      if (tr.gone >= LINGER_S) { this.tracks.delete(tr.row.o); this.angles.delete(tr.row.o); continue; }
      tr.row.x += tr.vx * dt; tr.row.y += tr.vy * dt; tr.row.hx += tr.vx * dt; tr.row.hy += tr.vy * dt;
      const u = tr.gone / LINGER_S;
      tr.row.fa = 1 - u * u * (3 - 2 * u);
      this.list.push(tr.row);
    }
  }

  /** Adds every drawn chain to the batch: thrower (where it is drawn) -> the path up to the tip -> the head's eye. A
   *  hook whose thrower is unseen (not in `pos`, the drawn chonks by id) draws only the chain the server sent past the fog (its first link is hidden). */
  emit(batch: ChainBatch, pos: Map<any, any>) {
    for (const tr of this.tracks.values()) {
      const o = pos.get(tr.row.o), shaping = tr.k < 1, p = shaping ? tr.pm : tr.path;
      if (!p) continue;
      // e35ee13e art review (one clean chain): row flag ov = this hook's chain lies on the chain of the hook dragging
      // its thrower (the second half of a mutual pair, or a dragged thrower's hook flying back along its dragger's
      // chain): only that one is drawn; this hook is its head alone, from the first row that says so
      if (tr.row.ov) continue;
      // an unseen thrower: only the chain the server sent past the fog, faded in at its cut (link 0 hidden: cut0); a
      // chain whose thrower the server shows but this frame doesn't draw yet is left out for that frame
      if (!o && !tr.pb.cut0) continue;
      // the chain ends at the hook's eye (chonkArtLogic hookEye, inlined: no tuple a frame): up to the tip minus the
      // eye's distance behind it along the head, then on to the eye
      const sc = hookScale(tr.row.r), lx = (HOOK_EYE.x - HOOK_CURVE.cx) * sc, ly = -HOOK_CURVE.cy * sc;
      const c = Math.cos(tr.a), sn = Math.sin(tr.a);
      // (riding the chain: the eye is on it, seat(); a straight lerp: tip-relative, the chain up to its last bend)
      const ride = tr.drawn() === p;
      const ex = ride ? tr.eye[0] : tr.row.x + c * lx - sn * ly, ey = ride ? tr.eye[1] : tr.row.y + sn * lx + c * ly;
      const s1 = ride ? tr.eye[2] : Math.max(0, p.cum[Math.max(0, p.n - 2)]);
      const x0 = o ? o.x : p.pts[0], y0 = o ? o.y : p.pts[1]; // (the thrower where it is drawn)
      p.emit(batch, s1, x0, y0, ex, ey, !o, tr.row.fa, c, sn);
    }
  }

  /** HC9/AD-A4: a dragged chonk (row flag dr: the id of the hook's thrower it rides; `true` from an older server: the
   *  nearest hook) rides its hook's drawn head (hx, hy: the head's curve centre, where the drawn chain ends), turning
   *  at most TURN_MAX a frame; after its drag ends it slides (eased) to where the server put it down. Feedback
   *  330f12c7: while dragged nothing eases it apart from the head (it was eased on its own and rode the tip, not the
   *  head, so it could hang off the chain's end). Changes the drawn rows in place. */
  drags(a: any, b: any, t: number, dt: number, chonks: any[], now: number) {
    const ca = rowsOf(a, "chonks"), ha = rowsOf(a, "hooks");
    for (const ch of chonks) {
      let d = this.drag.get(ch.id);
      const rb = rowsOf(b, "chonks").get(ch.id);
      let riding = false;
      if (rb?.dr) {
        const tr = (typeof rb.dr === "string" || typeof rb.dr === "number" ? this.tracks.get(rb.dr) : undefined) ?? this.nearest(b, rb);
        if (tr) {
          const rowB = tr.pb.row ?? tr.pa.row;
          // the server's catch sits on the tip (0) except on its catch tick (where the hook touched its body): that
          // offset closes over the snapshot pair
          let ox = rb.x - rowB.x, oy = rb.y - rowB.y;
          const ra = ca.get(ch.id), hA = ha.get(tr.row.o);
          if (ra?.dr && hA) {
            const oxa = ra.x - hA.x, oya = ra.y - hA.y;
            if (ra.dr === rb.dr && ra.dr !== true || Math.hypot(oxa - ox, oya - oy) < EASE_STEP) { ox = oxa + (ox - oxa) * t; oy = oya + (oy - oya) * t; }
          }
          ch.x = tr.row.hx + ox; ch.y = tr.row.hy + oy;
          riding = true;
        }
        if (!d) { d = { ease: new Ease(), a: ch.a, until: 0 }; this.drag.set(ch.id, d); }
        d.until = now + RELEASE_EASE * 1000;
      }
      if (!d) continue;
      if (now > d.until) { this.drag.delete(ch.id); continue; }
      if (riding) d.ease.reset(); // (on the head exactly; the release slide eases from the last spot on it)
      d.ease.step(ch.x, ch.y, dt);
      ch.x = d.ease.x; ch.y = d.ease.y;
      if (ch.a != null) { d.a = turnToward(d.a, ch.a); ch.a = d.a; }
    }
    for (const id of this.drag.keys()) if (!rowsOf(b, "chonks").has(id)) this.drag.delete(id);
  }

  /** The track whose newest tip is nearest the dragged chonk (it rides that tip). */
  private nearest(_b: any, rb: any): HookTrack | null {
    let best: HookTrack | null = null, bd = Infinity;
    for (const tr of this.tracks.values()) {
      const row = tr.pb.row ?? tr.pa.row;
      if (!row) continue;
      const d = Math.hypot(row.x - rb.x, row.y - rb.y) - (rb.r ?? 0) - (row.r ?? 0);
      if (d < bd) { bd = d; best = tr; }
    }
    return best && bd < 60 ? best : null;
  }
}

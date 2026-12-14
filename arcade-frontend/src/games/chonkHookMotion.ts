// Chonk Sticks step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): where
// each hook, its chain and its catch are drawn between two snapshots.
// - HC9: the tip moves along the chain, not straight: out, it runs on along the newer snapshot's chain past the
//   bounces it made since; home, it retraces the older one (the chain behind it is gone: AD-A3, no tail).
// - AD-A2: the head lies along the drawn chain's tangent, away from the thrower (eye toward the chain, never flipped on
//   the way home), turning at most TURN_MAX a frame.
// - A dragged chonk rides the drawn tip (HC9) and turns at most TURN_MAX a frame (AD-A4).
// - A server correction (the path changed under the tip, a Wall cut, a release) is eased: the drawn spot slides to
//   the new one within EASE_S, never more than EASE_STEP a frame on top of the thing's own motion.
// Built from the raw snapshot rows: the paths are rebuilt once per snapshot, nothing is allocated per frame.
import { HOOK_CURVE, HOOK_EYE, hookScale } from "./chonkArtLogic";
import { angleDiff, ChainPath } from "./chonkChainPath";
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
/** A dragged chonk is eased this long (s) after its drag ends (the release spot). */
export const RELEASE_EASE = 0.4;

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
  row = { o: null as any, x: 0, y: 0, r: 0 }; // the drawn row (for the fog's reveal holes and the head draw)
  seen = 0;
  private pair: [any, any] = [null, null];
  private tmp = new Float64Array(2);

  /** Places the tip for snapshot rows ra (older, may be null) and rb, blend t. */
  place(ra: any, rb: any, ca: Map<any, any>, cb: Map<any, any>, t: number) {
    if (this.pair[0] !== ra || this.pair[1] !== rb) {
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
        else if (dB <= ON_CHAIN) { this.path = this.pa; this.mode = 2; this.s0 = this.pa.len; this.s1 = sB; }
        else { this.path = this.pb; this.s0 = this.s1 = this.pb.len; }
      }
    }
    const p = this.path!;
    if (this.mode) { this.s = this.s0 + (this.s1 - this.s0) * t; p.at(this.s, this.tmp); return this.tmp; }
    this.s = p.len;
    this.tmp[0] = ra.x + (rb.x - ra.x) * t; this.tmp[1] = ra.y + (rb.y - ra.y) * t;
    return this.tmp;
  }

  /** The chain's direction at the tip (AD-A2); a straight lerp uses the last link. */
  tangent(): number { return this.path!.tangent(this.mode ? this.s : this.path!.len); }
}

function build(p: ChainPath, row: any, o: any) {
  const b = row.b, bg = row.bg;
  if (o) p.set(row, o.x, o.y, b, row.x, row.y, bg);
  else if (b && b.length >= 2) p.set(row, b[0], b[1], b, row.x, row.y, bg); // an unseen thrower: link 0 is hidden
  else p.set(row, row.x, row.y, undefined, row.x, row.y);
}

/** Every hook's drawn head, chain and catch for a frame. */
export class HookMotion {
  tracks = new Map<any, HookTrack>();
  /** The drawn hook rows (reused objects): {o, x, y, r}. */
  list: { o: any; x: number; y: number; r: number }[] = [];
  /** Each hook's head angle, by thrower id (drawMeatHooks reads it). */
  angles = new Map<any, number>();
  private frame = 0;
  private drag = new Map<any, { ease: Ease; a: number; until: number }>();

  /** Places every hook of snapshot b, blended from a at t. */
  update(a: any, b: any, t: number, dt: number) {
    const f = ++this.frame;
    const ha = rowsOf(a, "hooks"), ca = rowsOf(a, "chonks"), cb = rowsOf(b, "chonks");
    this.list.length = 0;
    for (const rb of b?.hooks ?? []) {
      let tr = this.tracks.get(rb.o);
      if (!tr) { tr = new HookTrack(); this.tracks.set(rb.o, tr); }
      const ra = a === b ? null : ha.get(rb.o) ?? null;
      const p = tr.place(ra, rb, ca, cb, t);
      const fresh = tr.seen !== f - 1; // a new throw (or back in view): no easing from an old spot
      if (fresh) tr.ease.reset();
      tr.ease.step(p[0], p[1], dt);
      const target = tr.tangent();
      tr.a = fresh || tr.a !== tr.a ? target : turnToward(tr.a, target);
      tr.seen = f;
      tr.row.o = rb.o; tr.row.x = tr.ease.x; tr.row.y = tr.ease.y; tr.row.r = rb.r;
      this.list.push(tr.row);
      this.angles.set(rb.o, tr.a);
    }
    for (const tr of this.tracks.values()) if (tr.seen !== f) { this.tracks.delete(tr.row.o); this.angles.delete(tr.row.o); }
  }

  /** Adds every drawn chain to the batch: thrower (where it is drawn) -> the path up to the tip -> the head's eye. A
   *  hook whose thrower is unseen (not in `pos`, the drawn chonks by id) draws only the chain the server sent past the fog (its first link is hidden). */
  emit(batch: ChainBatch, pos: Map<any, any>) {
    for (const tr of this.tracks.values()) {
      const p = tr.path, o = pos.get(tr.row.o);
      if (!p) continue;
      if (!o && !p.hid[0]) continue; // (an unseen thrower's hook comes out of the fog without its chain)
      // the chain ends at the hook's eye (chonkArtLogic hookEye, inlined: no tuple a frame): up to the tip minus the
      // eye's distance behind it along the head, then on to the eye
      const sc = hookScale(tr.row.r), lx = (HOOK_EYE.x - HOOK_CURVE.cx) * sc, ly = -HOOK_CURVE.cy * sc;
      const c = Math.cos(tr.a), sn = Math.sin(tr.a);
      const ex = tr.row.x + c * lx - sn * ly, ey = tr.row.y + sn * lx + c * ly;
      const back = Math.max(0, -lx);
      const s1 = tr.mode ? Math.max(0, tr.s - back) : Math.max(0, p.cum[Math.max(0, p.n - 2)]);
      const x0 = o ? o.x : p.pts[0], y0 = o ? o.y : p.pts[1]; // (the thrower where it is drawn)
      p.emit(batch, s1, x0, y0, ex, ey);
    }
  }

  /** HC9/AD-A4: a dragged chonk (row flag dr) rides its hook's drawn tip, turning at most TURN_MAX a frame; after its
   *  drag ends it slides (eased) to where the server put it down. Changes the drawn rows in place. */
  drags(a: any, b: any, t: number, dt: number, chonks: any[], now: number) {
    const ca = rowsOf(a, "chonks"), ha = rowsOf(a, "hooks");
    for (const ch of chonks) {
      let d = this.drag.get(ch.id);
      const rb = rowsOf(b, "chonks").get(ch.id);
      if (rb?.dr) {
        const tr = this.nearest(b, rb);
        if (tr) {
          const rowB = tr.pb.row ?? tr.pa.row;
          let ox = rb.x - rowB.x, oy = rb.y - rowB.y;
          const ra = ca.get(ch.id), hA = ha.get(tr.row.o);
          if (ra?.dr && hA) {
            const oxa = ra.x - hA.x, oya = ra.y - hA.y;
            if (Math.hypot(oxa - ox, oya - oy) < EASE_STEP) { ox = oxa + (ox - oxa) * t; oy = oya + (oy - oya) * t; }
          }
          ch.x = tr.row.x + ox; ch.y = tr.row.y + oy;
        }
        if (!d) { d = { ease: new Ease(), a: ch.a, until: 0 }; this.drag.set(ch.id, d); }
        d.until = now + RELEASE_EASE * 1000;
      }
      if (!d) continue;
      if (now > d.until) { this.drag.delete(ch.id); continue; }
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

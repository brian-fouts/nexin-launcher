// Chonk Sticks: every chain on screen in one batch (hook length build, CTO HL5/HL6; docs/arcade/chonk-sticks.md
// "Hook length curve brief"). A level-20 Bouncy hook flies ~34500 u through up to ~59 bounces and the chain follows the
// last 32 of them (the server's `b` points), so the cost is bounded by what is on screen, not by the length:
// - each segment is clipped to the visible world rect + CHAIN_PAD before any link is made (off screen: skipped);
// - nothing is allocated per frame: polylines go into a reused Float64Array, links are made in place;
// - all link bodies go in one path, stroked twice (iron body, then the lit edge): 2 strokes a frame for every chain
//   (plus 2 per alpha step of the fades where a chain enters the fog, step 3e AD-A5, only while one is on screen);
// - at most CHAIN_MAX_LINKS links: past that the pitch grows and a plain iron line runs under the links.

export const CHAIN_PITCH = 9, CHAIN_MAX_LINKS = 1500, CHAIN_PAD = 24;
/** Half a flat link's length (ChainBatch.link): a link this near a joint lies along the chord it spans. */
export const LINK_HALF = 4.5;
export const CHAIN_IRON = { body: "#403c37", lit: "#5f5a53" };

/** The visible world rect (x0, y0, x1, y1). */
export type Rect = [number, number, number, number];

/** The part of segment (x0, y0)-(x1, y1) inside rect r: writes [t0, t1] into `out` and returns true, or false when it
 *  misses (Liang-Barsky). No allocation. */
export function clipSeg(x0: number, y0: number, x1: number, y1: number, r: Rect, out: Float64Array): boolean {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (let k = 0; k < 4; k++) {
    const p = k === 0 ? -dx : k === 1 ? dx : k === 2 ? -dy : dy;
    const q = k === 0 ? x0 - r[0] : k === 1 ? r[2] - x0 : k === 2 ? y0 - r[1] : r[3] - y0;
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 > t1) return false;
  }
  out[0] = t0; out[1] = t1;
  return true;
}

/** The context calls the batch makes (a CanvasRenderingContext2D, or a counting fake in tests). */
export interface ChainCtx {
  beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  stroke(): void; strokeStyle: any; lineWidth: number; lineCap: CanvasLineCap; globalAlpha: number;
}

/** AD-A5 (step 3e): where a chain enters the viewer's fog it fades out over this length (u), the reveal circles' soft
 *  edge (chonkBankLogic FOG_FEATHER), its alpha 0 at the cut. */
export const CHAIN_FADE = 28;
/** The fade's alpha steps: each step is one more pair of strokes, only while a cut is on screen. */
export const CHAIN_FADE_STEPS = 4;
/** The chain's alpha `d` u from a cut: 0 at the cut, 1 from CHAIN_FADE on (smoothstep). */
export const chainFade = (d: number) => { const x = Math.min(1, Math.max(0, d / CHAIN_FADE)); return x * x * (3 - 2 * x); };

/** The frame's chains: polylines of world points (thrower -> bounce points -> hook eye), filled each frame, drawn once.
 *  Links run on at CHAIN_PITCH along each whole chain (corners included), so a rounded bend doesn't bunch them. */
export class ChainBatch {
  pts = new Float64Array(1024); // x, y pairs of every chain, back to back
  ends = new Int32Array(64); // where each chain's points end (in pairs)
  fades = new Uint8Array(64); // per chain: bit 1 = faded in at its start (a cut), bit 2 = faded out at its end
  alphas = new Float64Array(64); // per chain: its whole alpha (1, or a hook fading out after it left the view)
  n = 0; chains = 0; links = 0; lines = 0; faded = 0; // this frame: pairs, chains, links drawn, plain-line segments, faded links
  strokes = 0; // strokes this frame (2, plus 2 per fade step in use)
  private clip = new Float64Array(2);
  private lens = new Float64Array(64); // per chain: its whole length (for the fade at its end)
  private seg = new Float64Array(3 * 512); // per point this frame: its segment's length, visible t0, t1 (t0 > t1: hidden)
  private fl = new Float64Array(6 * 256); // faded links this frame: x, y, cs, sn, odd, alpha
  private nf = 0;
  private fadeIn = 0; // the chain being added: faded in at its start
  private fadeOut = 0;
  private alpha = 1;

  reset() { this.n = 0; this.chains = 0; this.fadeIn = 0; this.fadeOut = 0; this.alpha = 1; }

  /** Starts a chain at the thrower (or, fadeIn, at a cut where it comes out of the fog), drawn at `alpha`. */
  start(x: number, y: number, fadeIn = false, alpha = 1) {
    if (this.chains > 0 || this.n > 0) this.endChain();
    this.fadeIn = fadeIn ? 1 : 0; this.fadeOut = 0; this.alpha = alpha;
    this.add(x, y);
  }

  /** The chain being added ends at a cut into the fog: it fades out toward its end. */
  fadeEnd() { this.fadeOut = 2; }

  add(x: number, y: number) {
    if (2 * this.n + 2 > this.pts.length) { const p = new Float64Array(this.pts.length * 2); p.set(this.pts); this.pts = p; } // rare: grows once
    this.pts[2 * this.n] = x; this.pts[2 * this.n + 1] = y; this.n++;
  }

  /** Adds the server's flat bounce list [x0, y0, x1, y1, ...] (oldest first). */
  addFlat(b: ArrayLike<number> | undefined) {
    if (!b) return;
    for (let i = 0; i + 1 < b.length; i += 2) this.add(b[i], b[i + 1]);
  }

  private endChain() {
    if (this.chains >= this.ends.length) {
      const e = new Int32Array(this.ends.length * 2); e.set(this.ends); this.ends = e;
      const f = new Uint8Array(this.ends.length); f.set(this.fades); this.fades = f;
      const al = new Float64Array(this.ends.length); al.set(this.alphas); this.alphas = al;
      this.lens = new Float64Array(this.ends.length);
    }
    if (this.chains === 0 || this.ends[this.chains - 1] !== this.n) {
      this.fades[this.chains] = this.fadeIn | this.fadeOut;
      this.alphas[this.chains] = this.alpha;
      this.ends[this.chains++] = this.n;
    }
  }

  /** Visible chain length (world u) in rect r; fills each chain's whole length and each segment's length and clip
   *  (the draw pass reads them: one hypot and one clip per segment a frame). */
  private visible(r: Rect): number {
    if (3 * this.n > this.seg.length) this.seg = new Float64Array(6 * this.n); // rare: grows with the longest frame
    const seg = this.seg;
    let len = 0, from = 0;
    for (let c = 0; c < this.chains; c++) {
      const to = this.ends[c];
      let whole = 0;
      for (let i = from; i + 1 < to; i++) {
        const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], x1 = this.pts[2 * i + 2], y1 = this.pts[2 * i + 3];
        const sl = Math.hypot(x1 - x0, y1 - y0);
        whole += sl;
        seg[3 * i] = sl;
        if (sl > 0 && clipSeg(x0, y0, x1, y1, r, this.clip)) {
          seg[3 * i + 1] = this.clip[0]; seg[3 * i + 2] = this.clip[1];
          len += (this.clip[1] - this.clip[0]) * sl;
        } else { seg[3 * i + 1] = 1; seg[3 * i + 2] = 0; }
      }
      this.lens[c] = whole;
      from = to;
    }
    return len;
  }

  private pa = new Float64Array(2); private pb = new Float64Array(2);
  /** The point d along the chain from the start of its segment i (d < 0: back into earlier segments, past the
   *  segment's end: on into later ones), within the chain's points [from, to), clamped at its ends. */
  private pointOn(i: number, from: number, to: number, d: number, out: Float64Array) {
    const seg = this.seg;
    while (d < 0 && i > from) { i--; d += seg[3 * i]; }
    while (d > seg[3 * i] && i + 2 < to) { d -= seg[3 * i]; i++; }
    const sl = seg[3 * i], u = sl > 0 ? Math.max(0, Math.min(1, d / sl)) : 0, P = this.pts;
    out[0] = P[2 * i] + (P[2 * i + 2] - P[2 * i]) * u; out[1] = P[2 * i + 1] + (P[2 * i + 3] - P[2 * i + 1]) * u;
  }

  /** One link at (x, y) along (cs, sn): seen edge-on (odd) or flat (its two long sides; round caps close the ring;
   *  ellipse() cost 10x, HL5 budget). */
  private static link(g2: ChainCtx, x: number, y: number, cs: number, sn: number, odd: boolean) {
    if (odd) { g2.moveTo(x - cs * 6, y - sn * 6); g2.lineTo(x + cs * 6, y + sn * 6); return; }
    g2.moveTo(x - cs * 4.5 - sn * 3, y - sn * 4.5 + cs * 3); g2.lineTo(x + cs * 4.5 - sn * 3, y + sn * 4.5 + cs * 3);
    g2.moveTo(x - cs * 4.5 + sn * 3, y - sn * 4.5 - cs * 3); g2.lineTo(x + cs * 4.5 + sn * 3, y + sn * 4.5 - cs * 3);
  }

  private static strokeIron(g2: ChainCtx) {
    g2.strokeStyle = CHAIN_IRON.body; g2.lineWidth = 3.5; g2.stroke();
    g2.strokeStyle = CHAIN_IRON.lit; g2.lineWidth = 1; g2.stroke();
  }

  /** Draws every chain added since reset(), clipped to `view` (+ CHAIN_PAD): 2 strokes, plus 2 per fade step while a
   *  chain's cut into the fog is on screen (AD-A5). */
  draw(g2: ChainCtx, view: Rect) {
    this.endChain();
    this.links = 0; this.lines = 0; this.faded = 0; this.strokes = 0; this.nf = 0;
    if (this.chains === 0) return;
    const r: Rect = RECT;
    r[0] = view[0] - CHAIN_PAD; r[1] = view[1] - CHAIN_PAD; r[2] = view[2] + CHAIN_PAD; r[3] = view[3] + CHAIN_PAD;
    const len = this.visible(r);
    if (len <= 0) return;
    const pitch = Math.max(CHAIN_PITCH, len / CHAIN_MAX_LINKS);
    const merged = pitch > CHAIN_PITCH; // over the cap: a plain iron line under spaced links (AD-A1: same link size)
    g2.beginPath();
    const seg = this.seg;
    let from = 0;
    for (let c = 0; c < this.chains; c++) {
      const to = this.ends[c], fin = this.fades[c] & 1, fout = this.fades[c] & 2, whole = this.lens[c], ca = this.alphas[c];
      let D = 0; // running length along this chain: link j sits at (j + 0.5) pitch, flat and edge-on in turn
      let pen = false; // (merged) the plain line runs on from the last segment's end
      for (let i = from; i + 1 < to; i++) {
        const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], x1 = this.pts[2 * i + 2], y1 = this.pts[2 * i + 3];
        const sl = seg[3 * i], t0 = seg[3 * i + 1], t1 = seg[3 * i + 2];
        if (t0 <= t1) {
          const cs = (x1 - x0) / sl, sn = (y1 - y0) / sl;
          const a = t0 * sl, b = t1 * sl;
          if (merged && ca >= 1) { // one continuous plain line through the visible run (a rounded bend: lineTo only)
            if (!pen || t0 > 0) g2.moveTo(x0 + cs * a, y0 + sn * a);
            g2.lineTo(x0 + cs * b, y0 + sn * b); this.lines++;
            pen = t1 >= 1;
          }
          for (let j = Math.max(0, Math.ceil((D + a) / pitch - 0.5)); (j + 0.5) * pitch <= D + b && this.links < CHAIN_MAX_LINKS; j++) {
            const dc = (j + 0.5) * pitch, d = dc - D, x = x0 + cs * d, y = y0 + sn * d;
            let lc = cs, ls = sn;
            if (d < LINK_HALF || d > sl - LINK_HALF) { // step 18 fix round 1: astride a joint, along the chord over the link's own length (a curve reads as one even bend)
              this.pointOn(i, from, to, d - LINK_HALF, this.pa); this.pointOn(i, from, to, d + LINK_HALF, this.pb);
              const cx = this.pb[0] - this.pa[0], cy = this.pb[1] - this.pa[1], cl = Math.sqrt(cx * cx + cy * cy);
              if (cl > 1e-6) { lc = cx / cl; ls = cy / cl; }
            }
            const al = Math.min(fin ? chainFade(dc) : 1, fout ? chainFade(whole - dc) : 1) * ca;
            if (al < 1) { // near a cut: drawn after, in its alpha step (or not at all at the cut)
              if (al * CHAIN_FADE_STEPS >= 1 && this.nf < this.fl.length / 6) {
                const o = 6 * this.nf++;
                this.fl[o] = x; this.fl[o + 1] = y; this.fl[o + 2] = lc; this.fl[o + 3] = ls; this.fl[o + 4] = j % 2; this.fl[o + 5] = al;
              }
              this.faded++;
            } else ChainBatch.link(g2, x, y, lc, ls, j % 2 === 1);
            this.links++;
          }
        } else pen = false;
        D += sl;
      }
      from = to;
    }
    g2.lineCap = "round";
    ChainBatch.strokeIron(g2); this.strokes += 2;
    if (this.nf > 0) { // AD-A5: the links near a cut, a step of alpha at a time (floored: never brighter than the fade)
      for (let k = 1; k < CHAIN_FADE_STEPS; k++) {
        let any = false;
        for (let i = 0; i < this.nf; i++) {
          const o = 6 * i;
          if (Math.floor(this.fl[o + 5] * CHAIN_FADE_STEPS) !== k) continue;
          if (!any) { g2.globalAlpha = k / CHAIN_FADE_STEPS; g2.beginPath(); any = true; }
          ChainBatch.link(g2, this.fl[o], this.fl[o + 1], this.fl[o + 2], this.fl[o + 3], this.fl[o + 4] === 1);
        }
        if (any) { ChainBatch.strokeIron(g2); this.strokes += 2; }
      }
      g2.globalAlpha = 1;
    }
    g2.lineCap = "butt";
  }
}
const RECT: Rect = [0, 0, 0, 0];

/** HL6: the aim line's end and whether the reach tick shows. The end is at min(mouse distance, range) along the line,
 *  then clamped into the visible rect; the tick shows only when the end is the real reach and on screen. Writes
 *  [ex, ey, tick 0|1] into `out`. */
export function aimEnd(mx: number, my: number, ax: number, ay: number, range: number, view: Rect, out: Float64Array): Float64Array {
  const d = Math.hypot(ax - mx, ay - my) || 1;
  const L = Math.min(d, range);
  let ex = mx + (ax - mx) / d * L, ey = my + (ay - my) / d * L, tick = d >= range ? 1 : 0;
  const cx = Math.min(view[2], Math.max(view[0], ex)), cy = Math.min(view[3], Math.max(view[1], ey));
  if (cx !== ex || cy !== ey) { // off screen: stop the line at the screen edge along its own direction
    const ux = (ax - mx) / d, uy = (ay - my) / d;
    let t = L;
    if (ux > 0) t = Math.min(t, (view[2] - mx) / ux); else if (ux < 0) t = Math.min(t, (view[0] - mx) / ux);
    if (uy > 0) t = Math.min(t, (view[3] - my) / uy); else if (uy < 0) t = Math.min(t, (view[1] - my) / uy);
    t = Math.max(0, t);
    ex = mx + ux * t; ey = my + uy * t; tick = 0;
  }
  out[0] = ex; out[1] = ey; out[2] = tick;
  return out;
}

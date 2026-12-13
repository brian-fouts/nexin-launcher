// Chonk Sticks: every chain on screen in one batch (hook length build, CTO HL5/HL6; docs/arcade/chonk-sticks.md
// "Hook length curve brief"). A level-20 Bouncy hook flies ~34500 u through up to ~59 bounces and the chain follows the
// last 32 of them (the server's `b` points), so the cost is bounded by what is on screen, not by the length:
// - each segment is clipped to the visible world rect + CHAIN_PAD before any link is made (off screen: skipped);
// - nothing is allocated per frame: polylines go into a reused Float64Array, links are made in place;
// - all link bodies go in one path, stroked twice (iron body, then the lit edge): 2 strokes a frame for every chain;
// - at most CHAIN_MAX_LINKS links: past that the pitch grows and a plain iron line runs under the links.

export const CHAIN_PITCH = 9, CHAIN_MAX_LINKS = 1500, CHAIN_PAD = 24;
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
  stroke(): void; strokeStyle: any; lineWidth: number; lineCap: CanvasLineCap;
}

/** The frame's chains: polylines of world points (thrower -> bounce points -> hook eye), filled each frame, drawn once. */
export class ChainBatch {
  pts = new Float64Array(1024); // x, y pairs of every chain, back to back
  ends = new Int32Array(64); // where each chain's points end (in pairs)
  n = 0; chains = 0; links = 0; lines = 0; // this frame: pairs, chains, links drawn, plain-line segments drawn
  private clip = new Float64Array(2);

  reset() { this.n = 0; this.chains = 0; }

  /** Starts a chain at the thrower. */
  start(x: number, y: number) {
    if (this.chains > 0 || this.n > 0) this.endChain();
    this.add(x, y);
  }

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
    if (this.chains >= this.ends.length) { const e = new Int32Array(this.ends.length * 2); e.set(this.ends); this.ends = e; }
    if (this.chains === 0 || this.ends[this.chains - 1] !== this.n) this.ends[this.chains++] = this.n;
  }

  /** Visible chain length (world u) in rect r. */
  private visible(r: Rect): number {
    let len = 0, from = 0;
    for (let c = 0; c < this.chains; c++) {
      const to = this.ends[c];
      for (let i = from; i + 1 < to; i++) {
        const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], x1 = this.pts[2 * i + 2], y1 = this.pts[2 * i + 3];
        if (clipSeg(x0, y0, x1, y1, r, this.clip)) len += (this.clip[1] - this.clip[0]) * Math.hypot(x1 - x0, y1 - y0);
      }
      from = to;
    }
    return len;
  }

  /** Draws every chain added since reset(), clipped to `view` (+ CHAIN_PAD): 2 strokes. */
  draw(g2: ChainCtx, view: Rect) {
    this.endChain();
    this.links = 0; this.lines = 0;
    if (this.chains === 0) return;
    const r: Rect = RECT;
    r[0] = view[0] - CHAIN_PAD; r[1] = view[1] - CHAIN_PAD; r[2] = view[2] + CHAIN_PAD; r[3] = view[3] + CHAIN_PAD;
    const len = this.visible(r);
    if (len <= 0) return;
    const pitch = Math.max(CHAIN_PITCH, len / CHAIN_MAX_LINKS);
    const merged = pitch > CHAIN_PITCH; // over the cap: a plain iron line under spaced links
    g2.beginPath();
    let from = 0;
    for (let c = 0; c < this.chains; c++) {
      const to = this.ends[c];
      let k0 = 0; // link parity carries along the chain (alternating flat / edge-on)
      for (let i = from; i + 1 < to; i++) {
        const x0 = this.pts[2 * i], y0 = this.pts[2 * i + 1], x1 = this.pts[2 * i + 2], y1 = this.pts[2 * i + 3];
        const sl = Math.hypot(x1 - x0, y1 - y0);
        if (sl > 0 && clipSeg(x0, y0, x1, y1, r, this.clip)) {
          const cs = (x1 - x0) / sl, sn = (y1 - y0) / sl;
          const a = this.clip[0] * sl, b = this.clip[1] * sl;
          if (merged) { g2.moveTo(x0 + cs * a, y0 + sn * a); g2.lineTo(x0 + cs * b, y0 + sn * b); this.lines++; }
          for (let j = Math.max(0, Math.ceil(a / pitch - 0.5)); (j + 0.5) * pitch <= b && this.links < CHAIN_MAX_LINKS; j++) {
            const d = (j + 0.5) * pitch, x = x0 + cs * d, y = y0 + sn * d;
            if ((k0 + j) % 2 === 1) { g2.moveTo(x - cs * 6, y - sn * 6); g2.lineTo(x + cs * 6, y + sn * 6); }
            else { // a link seen flat: its two long sides (round caps close the ring); ellipse() cost 10x (HL5 budget)
              g2.moveTo(x - cs * 4.5 - sn * 3, y - sn * 4.5 + cs * 3); g2.lineTo(x + cs * 4.5 - sn * 3, y + sn * 4.5 + cs * 3);
              g2.moveTo(x - cs * 4.5 + sn * 3, y - sn * 4.5 - cs * 3); g2.lineTo(x + cs * 4.5 + sn * 3, y + sn * 4.5 - cs * 3);
            }
            this.links++;
          }
        }
        k0 += Math.floor(sl / pitch);
      }
      from = to;
    }
    g2.lineCap = "round";
    g2.strokeStyle = CHAIN_IRON.body; g2.lineWidth = 3.5; g2.stroke();
    g2.strokeStyle = CHAIN_IRON.lit; g2.lineWidth = 1; g2.stroke();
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

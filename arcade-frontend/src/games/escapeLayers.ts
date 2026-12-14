// The escape games' stacked layers (plan docs/feedback-2026-12-13.md step 1b, CTO SW21): no per-frame copy of a WebGL
// canvas into the 2D canvas (on a software 2D canvas that readback cost ~36 ms a frame). Three layers, all the game
// canvas's fixed size, in the page:
//   1. the game's own 2D canvas (c.canvas): the ground (patchwork, mushrooms, tiles, marks, tells, hazards)
//   2. the WebGL canvas in view (the ice board, or Shroom World's Menagerie cast), placed by a CSS matrix
//   3. a 2D overlay over the models (players' rings and labels, effects, and on the ice board the markers)
// One world -> screen matrix a frame (the camera and Shroom World's trip) goes to every layer: setTransform on both 2D
// canvases, the same matrix as CSS on the WebGL canvas, so the models stay locked to the ground.
import type { Fit } from "../util";

/** A 2D affine matrix [a, b, c, d, e, f] (as canvas setTransform / CSS matrix()): world units -> CSS px. */
export type Mat = [number, number, number, number, number, number];

/** out = m * [a b c d e f] (the new transform applies first, as ctx.transform). */
function mul(m: Mat, a: number, b: number, c: number, d: number, e: number, f: number) {
  const ma = m[0], mb = m[1], mc = m[2], md = m[3], me = m[4], mf = m[5];
  m[0] = ma * a + mc * b; m[1] = mb * a + md * b;
  m[2] = ma * c + mc * d; m[3] = mb * c + md * d;
  m[4] = ma * e + mc * f + me; m[5] = mb * e + md * f + mf;
}

/**
 * The frame's world -> CSS px matrix into `out`: the camera fit, then (Shroom World) the trip about the view's centre
 * (cx, cy): sway (dx, dy), breathing scale k, roll rot. Same as translate(ox, oy) scale(s) translate(cx + dx, cy + dy)
 * scale(k) rotate(rot) translate(-cx, -cy) on a canvas. No trip: pass null.
 */
export function worldMatrix(out: Mat, f: Fit, trip: Trip | null): Mat {
  out[0] = f.s; out[1] = 0; out[2] = 0; out[3] = f.s; out[4] = f.ox; out[5] = f.oy;
  if (trip) {
    const cos = Math.cos(trip.rot), sin = Math.sin(trip.rot);
    mul(out, 1, 0, 0, 1, trip.cx + trip.dx, trip.cy + trip.dy);
    mul(out, trip.k * cos, trip.k * sin, -trip.k * sin, trip.k * cos, 0, 0);
    mul(out, 1, 0, 0, 1, -trip.cx, -trip.cy);
  }
  return out;
}

/** The trip of a frame (see worldMatrix). */
export type Trip = { cx: number; cy: number; dx: number; dy: number; k: number; rot: number };

/**
 * Screen -> world through the frame's matrix `m` (plan step 4, CTO SW6: feedback 4ed033c6): `x, y` in CSS px over the
 * game canvas, as `m` maps world -> CSS px. Pass the matrix the last frame was drawn with (escape.ts keeps one, `M`,
 * written by worldMatrix each frame), so a click lands on the spot drawn under the cursor however the trip sways,
 * breathes and rolls the picture. The exact inverse of the affine, no second copy of the trip maths; writes `out`.
 */
export function tripToWorld(m: Mat, x: number, y: number, out: { x: number; y: number }): { x: number; y: number } {
  const det = m[0] * m[3] - m[1] * m[2];
  const px = x - m[4], py = y - m[5];
  out.x = (m[3] * px - m[2] * py) / det;
  out.y = (m[0] * py - m[1] * px) / det;
  return out;
}

/** Puts `m` on a 2D context drawn at `dpr` device pixels per CSS px. */
export function setMatrix(g: CanvasRenderingContext2D, m: Mat, dpr: number) {
  g.setTransform(m[0] * dpr, m[1] * dpr, m[2] * dpr, m[3] * dpr, m[4] * dpr, m[5] * dpr);
}

const r6 = (v: number) => Math.round(v * 1e6) / 1e6; // 1 stays exactly 1 (an exact 1:1 layer composites crisp)

/** The CSS transform for a canvas of CSS size pw x ph that shows world rect [x0, y0, x0 + rw, y0 + rh] where `m` maps
 *  it: the same picture as drawImage(img, x0, y0, rw, rh) under `m`. With no trip it is a plain translate (scale 1),
 *  so the layer is composited 1:1, as sharp as the copy was. */
export function cssMatrix(m: Mat, x0: number, y0: number, sx = 1, sy = 1): string {
  return `matrix(${r6(m[0] * sx)},${r6(m[1] * sx)},${r6(m[2] * sy)},${r6(m[3] * sy)},${r6(m[0] * x0 + m[2] * y0 + m[4])},${r6(m[1] * x0 + m[3] * y0 + m[5])})`;
}

/** A canvas element shown at its own CSS size (pw x ph) for world rect [x0, y0, x1, y1] under a matrix; styles are
 *  written only when they change. */
class Placed {
  private w = -1;
  private h = -1;
  private tf = "";
  constructor(readonly el: HTMLCanvasElement) {
    el.style.cssText = "position:absolute;left:0;top:0;right:auto;bottom:auto;margin:0;pointer-events:none;transform-origin:0 0";
  }
  set(rect: readonly [number, number, number, number], m: Mat, pw: number, ph: number) {
    const tf = cssMatrix(m, rect[0], rect[1], (rect[2] - rect[0]) / pw, (rect[3] - rect[1]) / ph);
    if (pw !== this.w || ph !== this.h) { this.w = pw; this.h = ph; this.el.style.width = `${pw}px`; this.el.style.height = `${ph}px`; }
    if (tf !== this.tf) { this.tf = tf; this.el.style.transform = tf; }
  }
  show(on: boolean) { const d = on ? "" : "none"; if (this.el.style.display !== d) this.el.style.display = d; }
}

/** World units of map kept around the view in the tile window (re-copied only when the view leaves it). */
export const TILE_MARGIN = 512;
/** Patchwork pixels per world unit (it is a blurred, low-detail picture: the compositor scales it up). */
export const PATCH_RES = 0.5;

/**
 * The layers around the game canvas, all its fixed size, bottom to top (step 1b + fix round 1):
 *   patchwork (Shroom World: a low-res canvas, under c.canvas) / c.canvas (giant mushrooms; the ice games' ground) /
 *   tile window (Shroom World's baked paths around the view, copied 1:1 only when the view leaves it) / mid (marks,
 *   tells, hazards, items) / WebGL (ice board or the cast) / overlay (rings, labels, effects).
 * On a software 2D canvas every full-screen transformed fill or blit costs ~10-40 ms, so the patchwork and the paths
 * are composited by the GPU from CSS matrices instead of drawn into the 2D canvases each frame.
 */
export class EscapeLayers {
  readonly box: HTMLDivElement;
  readonly under: HTMLDivElement;
  readonly over: HTMLCanvasElement;
  readonly o2: CanvasRenderingContext2D;
  readonly mid: HTMLCanvasElement;
  readonly m2: CanvasRenderingContext2D;
  private gl: HTMLDivElement;
  private shown: Placed | null = null;
  private patchP: Placed;
  private pg: CanvasRenderingContext2D;
  private tileP: Placed;
  private tg: CanvasRenderingContext2D;
  private tileSrc: HTMLCanvasElement | null = null;
  private tileRect: [number, number, number, number] = [0, 0, 0, 0];
  private patchRect: [number, number, number, number] = [0, 0, 0, 0];
  private size = "";
  private dirty = false; // the overlay has pixels on it
  private midDirty = false;
  private top = "";
  /** Tile window copies so far (tests: only when the view leaves the window). */
  tileCopies = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const full = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden";
    this.box = document.createElement("div");
    this.box.style.cssText = full;
    this.under = document.createElement("div");
    this.under.style.cssText = full;
    this.gl = document.createElement("div");
    this.gl.style.cssText = full + ";display:none";
    this.over = document.createElement("canvas");
    this.over.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
    this.o2 = this.over.getContext("2d")!;
    this.mid = document.createElement("canvas");
    this.mid.style.cssText = this.over.style.cssText;
    this.m2 = this.mid.getContext("2d")!;
    this.patchP = new Placed(document.createElement("canvas"));
    this.pg = this.patchP.el.getContext("2d")!;
    this.tileP = new Placed(document.createElement("canvas"));
    this.tg = this.tileP.el.getContext("2d")!;
    this.patchP.show(false); this.tileP.show(false);
    this.under.append(this.patchP.el);
    this.box.append(this.tileP.el, this.mid, this.gl, this.over);
    canvas.before(this.under);
    canvas.after(this.box);
  }

  /** Start of a frame: the 2D layers match the game canvas (w x h CSS px at dpr); the ones drawn on are cleared. */
  begin(w: number, h: number, dpr: number) {
    const t = this.canvas.style.top; // the HUD lays the canvas out below the top bar (hud.fit): the layers follow it
    if (t !== this.top) { this.top = t; this.box.style.top = this.under.style.top = t || "0px"; }
    const W = Math.round(w * dpr), H = Math.round(h * dpr), k = `${W}x${H}`;
    if (k !== this.size) { // the layers take the game canvas's CSS size exactly (never stretched)
      this.size = k; this.over.width = this.mid.width = W; this.over.height = this.mid.height = H;
      this.dirty = this.midDirty = false;
      this.box.style.width = this.under.style.width = `${w}px`; this.box.style.height = this.under.style.height = `${h}px`;
      return;
    }
    if (this.dirty) { this.o2.setTransform(1, 0, 0, 1, 0, 0); this.o2.clearRect(0, 0, W, H); this.dirty = false; }
    if (this.midDirty) { this.m2.setTransform(1, 0, 0, 1, 0, 0); this.m2.clearRect(0, 0, W, H); this.midDirty = false; }
  }

  /** The overlay's context, for everything drawn over the WebGL layer this frame (transform set to `m`). */
  overlay(m: Mat, dpr: number): CanvasRenderingContext2D {
    this.dirty = true;
    setMatrix(this.o2, m, dpr);
    return this.o2;
  }

  /** The mid layer's context (over the tile window, under the WebGL layer), transform set to `m`. */
  middle(m: Mat, dpr: number): CanvasRenderingContext2D {
    this.midDirty = true;
    setMatrix(this.m2, m, dpr);
    return this.m2;
  }

  /** Draws the patchwork for world rect `rect` at PATCH_RES pixels per unit with `draw`, shown under `m`; null hides it. */
  patch(rect: readonly [number, number, number, number] | null, m: Mat, draw: (g: CanvasRenderingContext2D, rect: [number, number, number, number]) => void) {
    this.patchP.show(!!rect);
    if (!rect) return;
    const q = PATCH_RES, c = this.patchP.el, pw = Math.ceil((rect[2] - rect[0]) * q), ph = Math.ceil((rect[3] - rect[1]) * q);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const r = this.patchRect;
    r[0] = rect[0]; r[1] = rect[1]; r[2] = rect[0] + pw / q; r[3] = rect[1] + ph / q;
    this.pg.setTransform(q, 0, 0, q, -r[0] * q, -r[1] * q);
    draw(this.pg, r);
    this.patchP.set(r, m, pw, ph);
  }

  /** Shows the baked map picture `src` (1 px per world unit) around `view` under `m`: a window of it, copied 1:1 only
   *  when the view leaves the window or the picture changes. null hides it. */
  tiles(src: HTMLCanvasElement | null, view: readonly [number, number, number, number], m: Mat) {
    this.tileP.show(!!src);
    if (!src) return;
    const r = this.tileRect;
    if (src !== this.tileSrc || view[0] < r[0] || view[1] < r[1] || view[2] > r[2] || view[3] > r[3]) {
      this.tileSrc = src;
      r[0] = Math.max(0, Math.floor(view[0] - TILE_MARGIN)); r[1] = Math.max(0, Math.floor(view[1] - TILE_MARGIN));
      r[2] = Math.min(src.width, Math.ceil(view[2] + TILE_MARGIN)); r[3] = Math.min(src.height, Math.ceil(view[3] + TILE_MARGIN));
      if (r[2] - r[0] < 1 || r[3] - r[1] < 1) { this.tileP.show(false); this.tileSrc = null; return; }
      const c = this.tileP.el;
      c.width = r[2] - r[0]; c.height = r[3] - r[1]; // (resizing clears it)
      this.tg.drawImage(src, r[0], r[1], r[2] - r[0], r[3] - r[1], 0, 0, r[2] - r[0], r[3] - r[1]);
      this.tileCopies++;
    }
    this.tileP.set(r, m, r[2] - r[0], r[3] - r[1]);
  }

  /** Shows `img` (a WebGL canvas rendered for world rect `rect` at pw x ph CSS px) under matrix `m`; null hides it. */
  place(img: HTMLCanvasElement | null, rect: readonly [number, number, number, number] | null, m: Mat, pw = 0, ph = 0) {
    if (img !== (this.shown?.el ?? null)) {
      if (this.shown) this.shown.el.remove();
      this.shown = img ? new Placed(img) : null;
      if (img) this.gl.append(img);
      this.gl.style.display = img ? "" : "none";
    }
    if (!this.shown || !rect || pw <= 0 || ph <= 0) return;
    this.shown.set(rect, m, pw, ph);
  }

  destroy() {
    this.shown?.el.remove();
    this.box.remove();
    this.under.remove();
  }
}

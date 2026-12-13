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
export function worldMatrix(out: Mat, f: Fit, trip: { cx: number; cy: number; dx: number; dy: number; k: number; rot: number } | null): Mat {
  out[0] = f.s; out[1] = 0; out[2] = 0; out[3] = f.s; out[4] = f.ox; out[5] = f.oy;
  if (trip) {
    const cos = Math.cos(trip.rot), sin = Math.sin(trip.rot);
    mul(out, 1, 0, 0, 1, trip.cx + trip.dx, trip.cy + trip.dy);
    mul(out, trip.k * cos, trip.k * sin, -trip.k * sin, trip.k * cos, 0, 0);
    mul(out, 1, 0, 0, 1, -trip.cx, -trip.cy);
  }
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

/** The WebGL and overlay layers stacked over the game canvas (between it and the HUD), sized with it. */
export class EscapeLayers {
  readonly box: HTMLDivElement;
  readonly over: HTMLCanvasElement;
  readonly o2: CanvasRenderingContext2D;
  private gl: HTMLDivElement;
  private shown: HTMLCanvasElement | null = null;
  private w = -1;
  private h = -1;
  private tf = "";
  private size = "";
  private dirty = false; // the overlay has pixels on it
  private top = "";

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.box = document.createElement("div");
    this.box.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden";
    this.gl = document.createElement("div");
    this.gl.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden;display:none";
    this.over = document.createElement("canvas");
    this.over.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
    this.o2 = this.over.getContext("2d")!;
    this.box.append(this.gl, this.over);
    canvas.after(this.box);
  }

  /** Start of a frame: the overlay matches the game canvas (w x h CSS px at dpr) and is cleared if it was drawn on. */
  begin(w: number, h: number, dpr: number) {
    const t = this.canvas.style.top; // the HUD lays the canvas out below the top bar (hud.fit): the layers follow it
    if (t !== this.top) { this.top = t; this.box.style.top = t || "0px"; }
    const W = Math.round(w * dpr), H = Math.round(h * dpr), k = `${W}x${H}`;
    if (k !== this.size) { // the layers take the game canvas's CSS size exactly (the overlay is never stretched)
      this.size = k; this.over.width = W; this.over.height = H; this.dirty = false;
      this.box.style.width = `${w}px`; this.box.style.height = `${h}px`;
    }
    else if (this.dirty) { this.o2.setTransform(1, 0, 0, 1, 0, 0); this.o2.clearRect(0, 0, W, H); this.dirty = false; }
  }

  /** The overlay's context, for everything drawn over the WebGL layer this frame (transform set to `m`). */
  overlay(m: Mat, dpr: number): CanvasRenderingContext2D {
    this.dirty = true;
    setMatrix(this.o2, m, dpr);
    return this.o2;
  }

  /** Shows `img` (a WebGL canvas rendered for world rect `rect` at pw x ph CSS px) under matrix `m`; null hides it. */
  place(img: HTMLCanvasElement | null, rect: readonly [number, number, number, number] | null, m: Mat, pw = 0, ph = 0) {
    if (img !== this.shown) {
      if (this.shown) this.shown.remove();
      this.shown = img;
      this.w = this.h = -1; this.tf = "";
      if (img) {
        img.style.cssText = "position:absolute;left:0;top:0;right:auto;bottom:auto;margin:0;pointer-events:none;transform-origin:0 0";
        this.gl.append(img);
      }
      this.gl.style.display = img ? "" : "none";
    }
    if (!img || !rect || pw <= 0 || ph <= 0) return;
    const w = pw, h = ph, tf = cssMatrix(m, rect[0], rect[1], (rect[2] - rect[0]) / pw, (rect[3] - rect[1]) / ph);
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; img.style.width = `${w}px`; img.style.height = `${h}px`; }
    if (tf !== this.tf) { this.tf = tf; img.style.transform = tf; }
  }

  destroy() {
    this.shown?.remove();
    this.box.remove();
  }
}

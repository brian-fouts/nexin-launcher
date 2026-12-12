// Chonk Sticks' cached layers (map rescale, tech C25: no per-frame full-map rebuild). The terrain (grass banks, river
// bed, rocks, the scenery past the map's edges and the rock lip where play stops) is drawn once into a canvas the size
// of the play area and redrawn only when the size, the map or the textures change; the river's flow is drawn over it
// every frame (chonkArt.drawRiverFlow). The fog is drawn into a half-resolution canvas with its blur baked in,
// redrawn only when your character has moved a few units.
import { drawBanks, drawRiverBed, drawRock, groundReady } from "./chonkArt";
import { hash } from "./castleGround";
import { FOG, drawFog, type Pt, type Rect } from "./chonkFog";

type Map2 = { w: number; h: number; river: [number, number]; rocks: Rect[] };

/** Terrain cache key: map, rocks, canvas size and placement, pixel density and whether the textures had loaded. */
export function terrainKey(m: Map2, view: View, ready: boolean): string {
  return `${m.w}x${m.h}|${m.river}|${JSON.stringify(m.rocks)}|${view.cw}x${view.ch}|${view.s.toFixed(4)}|${view.ox.toFixed(1)},${view.oy.toFixed(1)}|${view.dpr}|${ready ? 1 : 0}`;
}

/** Fog cache key: the eye snapped to `q` units (a move smaller than that reuses the layer), map and density. */
export function fogKey(eye: Pt, q: number, enemy: [number, number], h: number, k: number): string {
  return `${Math.round(eye[0] / q)},${Math.round(eye[1] / q)}|${enemy}|${h}|${k.toFixed(3)}`;
}

/** The canvas (CSS px) and the map's placement in it. */
export type View = { cw: number; ch: number; s: number; ox: number; oy: number; dpr: number };

/** The world rect the whole canvas shows (map units): the map plus the scenery round it (review 1: "every pixel of the
 *  play area is game world"). */
export function viewWorld(v: View): [number, number, number, number] {
  return [-v.ox / v.s, -v.oy / v.s, (v.cw - v.ox) / v.s, (v.ch - v.oy) / v.s];
}

/** The stones of the low rock lip just outside the play boundary (where play stops): [x, y, rx, ry] in map units,
 *  a deterministic jumble along all four edges, `t` thick (about 0.35 m stones). */
export function lipStones(w: number, h: number, t: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const edge = (len: number, at: (u: number, off: number) => [number, number], seed: number) => {
    for (let u = -t, i = 0; u < len + t; i++) {
      const r = t * (0.38 + 0.22 * hash(i, seed)), [x, y] = at(u + r, t * (0.5 + 0.12 * (hash(i, seed + 1) - 0.5)));
      const along = r * (1 + 0.35 * hash(i, seed + 2)), across = r * (0.8 + 0.25 * hash(i, seed + 3));
      out.push(seed % 2 ? [x, y, along, across] : [x, y, across, along]);
      u += 1.55 * r;
    }
  };
  edge(w, (u, o) => [u, -o], 1);            // top
  edge(w, (u, o) => [u, h + o], 3);         // bottom
  edge(h, (u, o) => [-o, u], 2);            // left, behind your stall
  edge(h, (u, o) => [w + o, u], 4);         // right
  return out;
}

/** Soft, large blotches of lighter and darker grass so the 256 u grass repeat doesn't read as a grid on the wide map
 *  (deterministic: the same blotches every time), over the world rect `r`. */
function grassBreakup(g2: CanvasRenderingContext2D, m: Map2, [x0, y0, x1, y1]: [number, number, number, number]) {
  const n = Math.round(((x1 - x0) * (y1 - y0)) / 30000);
  g2.save();
  for (let i = 0; i < n; i++) {
    const x = x0 + hash(i, 41) * (x1 - x0), y = y0 + hash(i, 42) * (y1 - y0), r = 90 + hash(i, 43) * 170, dark = hash(i, 44) < 0.55;
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark ? "rgba(10,30,0,.16)" : "rgba(190,200,90,.09)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g2.restore();
  void m;
}

/** The rock lip and the dimmer scenery past it: the play area reads as the lit field, the rest as world beyond. */
function drawBoundary(g2: CanvasRenderingContext2D, m: Map2, r: [number, number, number, number], t: number) {
  const [x0, y0, x1, y1] = r;
  g2.save(); // the world beyond is a little darker and greyer
  g2.beginPath(); g2.rect(x0, y0, x1 - x0, y1 - y0); g2.rect(0, 0, m.w, m.h);
  g2.fillStyle = "rgba(12,16,10,.28)"; g2.fill("evenodd");
  g2.restore();
  const stones = lipStones(m.w, m.h, t);
  g2.fillStyle = "rgba(0,0,0,.35)"; // shadows (down-right sun)
  for (const [x, y, rx, ry] of stones) { g2.beginPath(); g2.ellipse(x + 0.25 * rx, y + 0.3 * ry, rx, ry, 0, 0, Math.PI * 2); g2.fill(); }
  for (const [x, y, rx, ry] of stones) {
    const v = 120 + hash(Math.round(x), Math.round(y)) * 50;
    const gr = g2.createRadialGradient(x - 0.35 * rx, y - 0.35 * ry, 0, x, y, Math.max(rx, ry));
    gr.addColorStop(0, `rgb(${v + 40},${v + 36},${v + 28})`); gr.addColorStop(1, `rgb(${v - 50},${v - 52},${v - 56})`);
    g2.fillStyle = gr; g2.beginPath(); g2.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g2.fill();
  }
  g2.strokeStyle = "rgba(20,20,20,.35)"; g2.lineWidth = 1;
  for (const [x, y, rx, ry] of stones) { g2.beginPath(); g2.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g2.stroke(); }
}

/** The lip's stone size: about 0.35 m (chonkOrcsLogic M = 45 u/m). */
export const LIP_T = 16;

export class TerrainLayer {
  private cv: HTMLCanvasElement | null = null;
  private key = "";

  /** Draws the cached terrain over the whole canvas (call with the identity transform): banks, river bed, rocks, the
   *  scenery past the map's edges and the rock lip at the play boundary. */
  draw(g2: CanvasRenderingContext2D, m: Map2, v: View) {
    const ready = groundReady();
    const key = terrainKey(m, v, ready);
    if (key !== this.key || !this.cv) {
      this.key = key;
      const cv = this.cv ?? document.createElement("canvas");
      cv.width = Math.max(1, Math.ceil(v.cw * v.dpr)); cv.height = Math.max(1, Math.ceil(v.ch * v.dpr));
      const t = cv.getContext("2d")!;
      t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, cv.width, cv.height);
      const k = v.s * v.dpr;
      t.setTransform(k, 0, 0, k, v.ox * v.dpr, v.oy * v.dpr);
      const r = viewWorld(v), pad: [number, number, number, number] = [r[0] - 40, r[1] - 40, r[2] + 40, r[3] + 40];
      drawBanks(t, m.w, m.h, m.river, pad);
      grassBreakup(t, m, pad);
      drawRiverBed(t, pad[1], pad[3], m.river);
      t.fillStyle = "rgba(255,123,84,.10)"; t.fillRect(0, 0, 8, m.h);
      t.fillStyle = "rgba(76,201,240,.10)"; t.fillRect(m.w - 8, 0, 8, m.h);
      for (const [x, y, w, h] of m.rocks) drawRock(t, x, y, w, h);
      drawBoundary(t, m, pad, LIP_T);
      this.cv = cv;
    }
    g2.drawImage(this.cv, 0, 0, v.cw, v.ch);
  }
}

export class FogLayer {
  private cv: HTMLCanvasElement | null = null;
  private key = "";
  static readonly SNAP = 4; // units
  static readonly RES = 0.5; // of the on-screen density (the blur hides it)

  /** The enemy bank's fog for an eye at `eye`, blurred as before (14 screen px at scale s, at least 4), clipped by the
   *  caller to the enemy bank. `s` = world-to-CSS-px scale, `dpr` the device pixel ratio. */
  draw(g2: CanvasRenderingContext2D, eye: Pt, rocks: Rect[], enemy: [number, number], h: number, s: number, dpr: number) {
    const k = s * dpr * FogLayer.RES;
    const blurU = Math.max(4, 14 * s) / s; // the old blur, in world units
    const pad = 3 * blurU; // room for the blur to fade in at the layer's edges: no hard seam
    const [x0, x1] = enemy;
    const key = fogKey(eye, FogLayer.SNAP, enemy, h, k);
    if (key !== this.key || !this.cv) {
      this.key = key;
      const cv = this.cv ?? document.createElement("canvas");
      cv.width = Math.max(1, Math.ceil((x1 - x0 + 2 * pad) * k)); cv.height = Math.max(1, Math.ceil((h + 2 * pad) * k));
      const t = cv.getContext("2d")!;
      t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, cv.width, cv.height);
      t.setTransform(k, 0, 0, k, (pad - x0) * k, pad * k);
      t.filter = `blur(${blurU * k}px)`;
      const snapped: Pt = [Math.round(eye[0] / FogLayer.SNAP) * FogLayer.SNAP, Math.round(eye[1] / FogLayer.SNAP) * FogLayer.SNAP];
      drawFog(t, snapped, rocks, FOG);
      t.filter = "none";
      this.cv = cv;
    }
    g2.drawImage(this.cv, x0 - pad, -pad, x1 - x0 + 2 * pad, h + 2 * pad);
  }
}

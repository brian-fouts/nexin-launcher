// Chonk Sticks' cached layers (map rescale, tech C25: no per-frame full-map rebuild). The terrain (grass banks, river
// bed, rocks, the banks' edge tints) is drawn once into a canvas at the on-screen resolution and redrawn only when the
// size, the map or the textures change; the river's flow is drawn over it every frame (chonkArt.drawRiverFlow). The fog
// is drawn into a half-resolution canvas with its blur baked in, redrawn only when your character has moved a few units.
import { drawBanks, drawRiverBed, drawRock, groundReady } from "./chonkArt";
import { hash } from "./castleGround";
import { FOG, drawFog, type Pt, type Rect } from "./chonkFog";

type Map2 = { w: number; h: number; river: [number, number]; rocks: Rect[] };

/** Terrain cache key: map, rocks, pixel density and whether the textures had loaded. */
export function terrainKey(m: Map2, k: number, ready: boolean): string {
  return `${m.w}x${m.h}|${m.river}|${JSON.stringify(m.rocks)}|${k.toFixed(3)}|${ready ? 1 : 0}`;
}

/** Fog cache key: the eye snapped to `q` units (a move smaller than that reuses the layer), map and density. */
export function fogKey(eye: Pt, q: number, enemy: [number, number], h: number, k: number): string {
  return `${Math.round(eye[0] / q)},${Math.round(eye[1] / q)}|${enemy}|${h}|${k.toFixed(3)}`;
}

/** Soft, large blotches of lighter and darker grass over the banks so the 256 u grass repeat doesn't read as a grid on
 *  the wide map (deterministic: the same blotches every time). */
function grassBreakup(g2: CanvasRenderingContext2D, m: Map2) {
  const n = Math.round((m.w * m.h) / 30000);
  g2.save();
  g2.beginPath(); g2.rect(0, 0, m.river[0], m.h); g2.rect(m.river[1], 0, m.w - m.river[1], m.h); g2.clip();
  for (let i = 0; i < n; i++) {
    const x = hash(i, 41) * m.w, y = hash(i, 42) * m.h, r = 90 + hash(i, 43) * 170, dark = hash(i, 44) < 0.55;
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark ? "rgba(10,30,0,.16)" : "rgba(190,200,90,.09)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g2.restore();
}

export class TerrainLayer {
  private cv: HTMLCanvasElement | null = null;
  private key = "";

  /** Draws the cached terrain in world units (the caller has the world transform set); `k` = canvas px per unit. */
  draw(g2: CanvasRenderingContext2D, m: Map2, k: number) {
    const ready = groundReady();
    const key = terrainKey(m, k, ready);
    if (key !== this.key || !this.cv) {
      this.key = key;
      const cv = this.cv ?? document.createElement("canvas");
      cv.width = Math.max(1, Math.ceil(m.w * k)); cv.height = Math.max(1, Math.ceil(m.h * k));
      const t = cv.getContext("2d")!;
      t.setTransform(k, 0, 0, k, 0, 0);
      drawBanks(t, m.w, m.h, m.river);
      grassBreakup(t, m);
      drawRiverBed(t, m.h, m.river);
      t.fillStyle = "rgba(255,123,84,.10)"; t.fillRect(0, 0, 8, m.h);
      t.fillStyle = "rgba(76,201,240,.10)"; t.fillRect(m.w - 8, 0, 8, m.h);
      for (const [x, y, w, h] of m.rocks) drawRock(t, x, y, w, h);
      this.cv = cv;
    }
    g2.drawImage(this.cv, 0, 0, m.w, m.h);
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

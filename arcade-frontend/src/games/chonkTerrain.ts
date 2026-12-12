// Chonk Sticks' cached layers (map rescale, tech C25: no per-frame full-map rebuild). The terrain (grass banks, river
// bed, rocks, the scenery past the map's edges and the rock lip where play stops) is drawn once into a canvas the size
// of the play area and redrawn only when the size, the map or the textures change; the river's flow is drawn over it
// every frame (chonkArt.drawRiverFlow). The fog is drawn into a half-resolution canvas with its blur baked in,
// redrawn only when your character has moved a few units.
import { bedImage, drawBanks, drawRiverBed, drawRock, groundReady, rockImage, waterEdge } from "./chonkArt";
import { hash } from "./castleGround";
import { FOG, drawFog, type Pt, type Rect } from "./chonkFog";
import { drawDressing } from "./chonkBank";
import { mapDressing } from "./chonkBankLogic";

type Map2 = { w: number; h: number; river: [number, number]; rocks: Rect[] };

/** Terrain cache key: map, rocks, canvas size and placement, pixel density, whether the textures had loaded and the
 *  bank switch (rockless: the flat dressing instead of the rocks, chonkBankLogic BANK_SWITCH). */
export function terrainKey(m: Map2, view: View, ready: boolean, rockless = false): string {
  return `${m.w}x${m.h}|${m.river}|${JSON.stringify(m.rocks)}|${view.cw}x${view.ch}|${view.s.toFixed(4)}|${view.ox.toFixed(1)},${view.oy.toFixed(1)}|${view.dpr}|${ready ? 1 : 0}|${rockless ? "bare" : "rocks"}`;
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

/** One kerb stone: centre, half-size along and across the edge, and a seed for its outline. */
export type Kerb = { x: number; y: number; a: number; c: number; seed: number; horiz: boolean };

/** The stones of the low rock kerb just outside the play boundary (where play stops), all four edges: mixed sizes
 *  (0.3-0.85 x `t`), uneven gaps, a little in and out (art review 2: a kerb, not beads). It stops at the water at the
 *  top and bottom edges (`water`: the x range of open water there, with a stone's width of mud kept clear). */
export function kerbStones(w: number, h: number, t: number, water: [number, number] = [w, w]): Kerb[] {
  const out: Kerb[] = [];
  const edge = (len: number, at: (u: number, off: number) => [number, number], seed: number, horiz: boolean, skip: (u: number) => boolean) => {
    for (let u = -t, i = 0; u < len + t; i++) {
      const a = t * (0.3 + 0.55 * hash(i, seed)), c = t * (0.35 + 0.3 * hash(i, seed + 3));
      const [x, y] = at(u + a, 1.1 * c + 0.2 * t * hash(i, seed + 1)); // fully outside, a little in and out
      if (!skip(u + a)) out.push({ x, y, a, c, seed: seed * 1000 + i, horiz });
      u += 2 * a + t * (hash(i, seed + 2) < 0.3 ? 0.05 : 0.15 + 0.7 * hash(i, seed + 4) ** 2);
    }
  };
  const inWater = (u: number) => u > water[0] - t && u < water[1] + t;
  edge(w, (u, o) => [u, -o], 1, true, inWater);           // top
  edge(w, (u, o) => [u, h + o], 3, true, inWater);        // bottom
  edge(h, (u, o) => [-o, u], 2, false, () => false);      // left, behind your stall
  edge(h, (u, o) => [w + o, u], 4, false, () => false);   // right
  return out;
}

/** A kerb stone's outline: 8 points round the ellipse, each pushed in or out a little (no two alike). */
export function kerbOutline(k: Kerb): [number, number][] {
  const [rx, ry] = k.horiz ? [k.a, k.c] : [k.c, k.a];
  return Array.from({ length: 8 }, (_, j) => {
    const ang = (j / 8) * Math.PI * 2 + 0.3 * hash(j, k.seed), f = 0.78 + 0.3 * hash(j, k.seed + 7);
    return [k.x + Math.cos(ang) * rx * f, k.y + Math.sin(ang) * ry * f] as [number, number];
  });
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

/** How much the world past the kerb is dimmed and greyed (art review 2: ~30% darker, ~20% less saturated), and the
 *  width (units) of the soft falloff that starts at the play boundary. */
export const BEYOND_DARK = 0.35, BEYOND_DESAT = 0.2, BEYOND_FALLOFF = 16;

function stonePath(g2: CanvasRenderingContext2D, k: Kerb, dx = 0, dy = 0) {
  const pts = kerbOutline(k);
  g2.beginPath();
  pts.forEach(([x, y], j) => { // rounded: quadratic curves through the midpoints
    const [nx, ny] = pts[(j + 1) % pts.length], mx = (x + nx) / 2 + dx, my = (y + ny) / 2 + dy;
    if (j === 0) g2.moveTo((pts[7][0] + x) / 2 + dx, (pts[7][1] + y) / 2 + dy);
    g2.quadraticCurveTo(x + dx, y + dy, mx, my);
  });
  g2.closePath();
}

/** The kerb and the dimmer world past it: the play area reads as the lit field at a glance. `k` = canvas px per unit. */
function drawBoundary(g2: CanvasRenderingContext2D, m: Map2, r: [number, number, number, number], t: number, k: number) {
  const [x0, y0, x1, y1] = r, f = BEYOND_FALLOFF;
  g2.save(); // the world beyond: darker and greyer, fading in over `f` past the boundary (a blurred mask)
  g2.filter = `blur(${(f / 2) * k}px)`;
  g2.beginPath(); g2.rect(x0 - 2 * f, y0 - 2 * f, x1 - x0 + 4 * f, y1 - y0 + 4 * f); g2.rect(-f / 2, -f / 2, m.w + f, m.h + f);
  g2.fillStyle = `rgba(0,0,0,${BEYOND_DARK})`; g2.fill("evenodd");
  g2.globalCompositeOperation = "saturation"; g2.fillStyle = `rgba(128,128,128,${BEYOND_DESAT})`; g2.fill("evenodd");
  g2.restore();
  const water: [number, number] = [waterEdge(m.river, 0, 0), waterEdge(m.river, 1, 0)];
  const stones = kerbStones(m.w, m.h, t, water);
  g2.save(); // soft contact shadows (down-right sun), one blurred pass
  g2.filter = `blur(${0.15 * t * k}px)`; g2.fillStyle = "rgba(0,0,0,.45)";
  for (const s of stones) { stonePath(g2, s, 0.18 * s.a, 0.22 * s.c); g2.fill(); }
  g2.restore();
  const rock = rockImage(), pat = rock ? g2.createPattern(rock, "repeat") : null;
  if (pat && rock) { const sc = (ROCK_TILE_M * 45) / rock.naturalWidth; pat.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); }
  for (const s of stones) {
    stonePath(g2, s);
    const tone = 150 + Math.round(hash(s.seed, 6) * 30); // weathered grey-brown, the Rock035 photo laid over it (as drawRock)
    g2.fillStyle = `rgb(${tone},${tone - 6},${tone - 16})`; g2.fill();
    if (pat) { g2.save(); g2.globalCompositeOperation = "overlay"; g2.fillStyle = pat; g2.fill(); g2.restore(); }
    const v = hash(s.seed, 5) * 0.12; // each stone its own tone, lit from the top left
    const gr = g2.createLinearGradient(s.x - s.a, s.y - s.a, s.x + s.a, s.y + s.a);
    gr.addColorStop(0, `rgba(255,250,235,${0.18 + v})`); gr.addColorStop(0.55, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${0.25 + v})`);
    g2.fillStyle = gr; g2.fill();
  }
}

/** The kerb stones' size: about 0.35 m (chonkOrcsLogic M = 45 u/m). Rock035's sample is ~2 m across. */
export const LIP_T = 16, ROCK_TILE_M = 2;

export class TerrainLayer {
  private cv: HTMLCanvasElement | null = null;
  private key = "";

  /** Draws the cached terrain over the whole canvas (call with the identity transform): banks, river bed, rocks (or,
   *  `rockless`, the bare banks' flat dressing: inventory plan step 3), the scenery past the map's edges and the rock
   *  lip at the play boundary. */
  draw(g2: CanvasRenderingContext2D, m: Map2, v: View, rockless = false) {
    const ready = groundReady() && !!rockImage() && (!rockless || !!bedImage()); // redraw once the textures are in (the ford's bed too)
    const key = terrainKey(m, v, ready, rockless);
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
      if (rockless) drawDressing(t, m, mapDressing(m), k);
      drawRiverBed(t, pad[1], pad[3], m.river, rockless); // switch on: the wadeable ford (plan step 3c)
      t.fillStyle = "rgba(255,123,84,.10)"; t.fillRect(0, 0, 8, m.h);
      t.fillStyle = "rgba(76,201,240,.10)"; t.fillRect(m.w - 8, 0, 8, m.h);
      if (!rockless) for (const [x, y, w, h] of m.rocks) drawRock(t, x, y, w, h);
      drawBoundary(t, m, pad, LIP_T, k);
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

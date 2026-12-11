// Bling My Grunt's own ground art (plan 2026-12-11 step 6, art brief docs/art/bling-my-grunt.md). Bling-only on purpose:
// Chonk Sticks' grass/dirt (chonkArt.ts) never change under it. Here: the olive-sage meadow grass (Grass004, no drawn
// tufts or flowers), drier and lusher macro patches from world-space noise, the dressing atlas and its stamps, and the pillarbox bands' stone + forged-iron image. Everything is drawn into the lazily baked ground tiles
// (zero draw calls a frame) except the bands (<= 4 drawImage a frame).
import { artUrl } from "../artVersion";
import { macro, type Atlas, type Stamp } from "./blingDressing";

const imgs = new Map<string, HTMLImageElement>();
const failed = new Set<string>();
function img(url: string): HTMLImageElement | null {
  let im = imgs.get(url);
  if (!im) { im = new Image(); im.onerror = () => failed.add(url); im.src = artUrl(url); imgs.set(url, im); }
  return im.complete && im.naturalWidth ? im : null;
}
const GRASS = "/art-textures/ice/grass_color.jpg";
const ATLAS = "/art-textures/bling/ground-dressing.webp", FRAMES = "/art-textures/bling/ground-dressing.json";
const ROCK = "/art-textures/ice/rock_color.jpg";
export const GRASS_UNITS = 256; // one Grass004 repeat (as step 5)
export const MACRO_CELL = 64; // world units per macro-mask pixel

let atlas: Atlas | null = null, atlasAsked = false, atlasFailed = false;
function frames(): Atlas | null {
  if (!atlasAsked) {
    atlasAsked = true;
    fetch(artUrl(FRAMES)).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => { atlas = j; }, () => { atlasFailed = true; });
  }
  return atlas;
}
/** The dressing atlas (frames + image), or null while loading / if it failed (then no dressing). */
export function dressingAtlas(): { a: Atlas; im: HTMLImageElement } | null {
  const a = frames(), im = img(ATLAS);
  return a && im ? { a, im } : null;
}

let grass: HTMLCanvasElement | null = null;
/** 256 px Grass004 under a muted olive-sage grade (no neon, no drawn tufts or flowers: those are dressing now). */
function grassTile(): HTMLCanvasElement | null {
  if (grass) return grass;
  const base = img(GRASS);
  if (!base) return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.drawImage(base, 0, 0, 256, 256);
  g.globalCompositeOperation = "saturation"; g.fillStyle = "rgba(128,128,128,.45)"; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = "overlay"; g.fillStyle = "rgba(118,128,72,.5)"; g.fillRect(0, 0, 256, 256);
  // darker than a plain meadow on purpose: every team colour stays >= 0.10 grey-level away (grass ~.21, brief check d)
  g.globalCompositeOperation = "multiply"; g.fillStyle = "rgb(128,126,110)"; g.fillRect(0, 0, 256, 256);
  return (grass = c);
}

/** True once everything a tile bake needs has loaded (or failed: a missing atlas only drops the dressing). */
export function blingGroundReady(): boolean {
  const dressing = (!!frames() || atlasFailed) && (!!img(ATLAS) || failed.has(ATLAS));
  return !!grassTile() && dressing;
}

const pattern = (g: CanvasRenderingContext2D, src: CanvasImageSource, px: number, units: number) => {
  const p = g.createPattern(src, "repeat")!;
  p.setTransform(new DOMMatrix().scale(units / px, units / px));
  return p;
};

/** The meadow grass over `box` (world units; `g` already maps world -> tile px). */
export function grassFillBling(g: CanvasRenderingContext2D): CanvasPattern | string {
  const t = grassTile();
  return t ? pattern(g, t, 256, GRASS_UNITS) : "#4c5a30";
}

let macroImg: { size: number; cv: HTMLCanvasElement } | null = null;
/** The macro variation for the whole map, MACRO_CELL units a pixel (<= 126 px on the biggest map), built once per
 *  map: a yellow-ochre veil on the drier patches (macro() > 0), a dark green shade in the lush hollows (< 0), each at
 *  most ~0.04 grey-level. */
function macroImage(size: number): HTMLCanvasElement {
  if (macroImg?.size === size) return macroImg.cv;
  const n = Math.ceil(size / MACRO_CELL) + 1, cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!, d = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = macro((i + 0.5) * MACRO_CELL, (j + 0.5) * MACRO_CELL), o = (j * n + i) * 4;
    const [r, gg, b, a] = v > 0 ? [DRY_RGB[0], DRY_RGB[1], DRY_RGB[2], Math.min(0.18, Math.max(0, v * 0.45))]
      : [LUSH_RGB[0], LUSH_RGB[1], LUSH_RGB[2], Math.min(0.26, Math.max(0, -v * 0.6))];
    d.data[o] = r; d.data[o + 1] = gg; d.data[o + 2] = b; d.data[o + 3] = Math.round(255 * a);
  }
  g.putImageData(d, 0, 0);
  macroImg = { size, cv };
  return cv;
}
export const DRY_RGB = [158, 140, 72], LUSH_RGB = [20, 32, 10];

/** Macro variation over the tile (its transform maps world -> px): the map-wide image drawn at world scale, smoothed,
 *  so every tile and LOD sample the same values (no seams). One drawImage a bake. */
export function paintMacro(g: CanvasRenderingContext2D, size: number) {
  const cv = macroImage(size);
  g.imageSmoothingEnabled = true;
  g.drawImage(cv, 0, 0, cv.width * MACRO_CELL, cv.height * MACRO_CELL);
}

/** Draw stamps from the atlas (plain drawImage; a setTransform only for the turned decals). */
export function paintStamps(g: CanvasRenderingContext2D, stamps: Stamp[], a: Atlas, im: HTMLImageElement) {
  const T = g.getTransform();
  for (const st of stamps) {
    const f = a.frames[st.f];
    if (!f) continue;
    const [ax, ay, aw, ah, upp, l, t] = f, k = upp * st.s;
    if (st.rot) {
      const c = Math.cos(st.rot), s = Math.sin(st.rot);
      g.setTransform(T.a * c, T.b * c + T.d * s, -T.a * s, T.d * c, T.a * st.x + T.e, T.d * st.y + T.f);
      g.drawImage(im, ax, ay, aw, ah, l * st.s, t * st.s, aw * k, ah * k);
      g.setTransform(T);
    } else g.drawImage(im, ax, ay, aw, ah, st.x + l * st.s, st.y + t * st.s, aw * k, ah * k);
  }
  g.setTransform(T);
}

// ------------------------------------------------------------------------------------------------ pillarbox bands
export const RIVET_EVERY = 120; // px between rivets on the iron edge
const IRON = "#3d3f42", IRON_HI = "#6b6e72", IRON_LO = "#0c0c0c";
const bands = new Map<string, HTMLCanvasElement>(); // a few sizes x sides
/** One band image (`w` x `h` px) of dark weathered stone (Rock035 under the HUD's dark grade) with a forged iron edge
 *  on the side facing the play view (`edge`: "r" = its right side, "l", "b", "t"): 4 px bevel, rivets every 120 px.
 *  Baked once per size and side; null until the stone texture has loaded. */
export function bandImage(w: number, h: number, edge: "l" | "r" | "t" | "b"): HTMLCanvasElement | null {
  const key = `${w}x${h}${edge}`;
  const hit = bands.get(key);
  if (hit) return hit;
  const rock = img(ROCK);
  if (!rock || w < 1 || h < 1) return null;
  const cv = document.createElement("canvas"); cv.width = Math.ceil(w); cv.height = Math.ceil(h);
  const g = cv.getContext("2d")!;
  g.fillStyle = g.createPattern(rock, "repeat")!; g.fillRect(0, 0, cv.width, cv.height);
  const tint = g.createLinearGradient(0, 0, 0, cv.height);
  tint.addColorStop(0, "rgba(38,37,35,.88)"); tint.addColorStop(1, "rgba(26,25,24,.9)");
  g.fillStyle = tint; g.fillRect(0, 0, cv.width, cv.height);
  // the iron edge: outer shadow, dark core, gunmetal, highlight on the top/inner face
  const vert = edge === "l" || edge === "r", len = vert ? cv.height : cv.width;
  const strip = (d: number, t: number, col: string) => { // d px from the view-facing side, t px thick
    g.fillStyle = col;
    if (edge === "r") g.fillRect(cv.width - d - t, 0, t, cv.height);
    else if (edge === "l") g.fillRect(d, 0, t, cv.height);
    else if (edge === "b") g.fillRect(0, cv.height - d - t, cv.width, t);
    else g.fillRect(0, d, cv.width, t);
  };
  strip(0, 1, IRON_LO); strip(1, 1, IRON_HI); strip(2, 1, "#4a4c50"); strip(3, 2, IRON); strip(5, 1, "#26272a"); strip(6, 2, "rgba(12,12,12,.85)");
  strip(8, 4, "rgba(0,0,0,.35)"); // the stone's shadow under the iron
  for (let p = RIVET_EVERY / 2; p < len; p += RIVET_EVERY) { // rivets on the iron band
    const c = 4.5, x = edge === "r" ? cv.width - c : edge === "l" ? c : p, y = edge === "b" ? cv.height - c : edge === "t" ? c : p;
    const gr = g.createRadialGradient(x - 0.6, y - 0.7, 0.2, x, y, 2.8);
    gr.addColorStop(0, "#9a9da2"); gr.addColorStop(0.35, "#5c5f63"); gr.addColorStop(0.75, "#2b2c2f"); gr.addColorStop(0.9, IRON_LO); gr.addColorStop(1, "rgba(12,12,12,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, 2.8, 0, Math.PI * 2); g.fill();
  }
  if (bands.size >= 8) bands.clear();
  bands.set(key, cv);
  return cv;
}

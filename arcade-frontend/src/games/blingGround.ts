// Bling My Grunt's own ground art (plan 2026-12-11 step 6, art brief docs/art/bling-my-grunt.md). Bling-only on purpose:
// Chonk Sticks' grass/dirt (chonkArt.ts) never change under it. Here: the olive-sage meadow grass (Grass004, no drawn
// tufts or flowers), drier and lusher macro patches from world-space noise, the dressing atlas and its stamps. Everything is drawn into
// the lazily baked ground tiles (zero draw calls a frame).
import { artUrl } from "../artVersion";
import { macro, type Atlas, type Stamp } from "./blingDressing";
import { color } from "../util";

/** Grunts' team mark dyes (art brief check d, measured on the rendered frame 2026-12-14): a team whose mark sits < 0.10
 *  grey from the yard earth gets a lighter shade of its own hue; never the ground, never a ring or outline added.
 *  Red #d62828 rendered .315 on earth .229 -> #e23c3c (same hue, ~.38 rendered). */
export const MARK_DYES: Record<number, string> = { 0: "#e23c3c" };
export const gruntMark = (team: number) => MARK_DYES[team] ?? color(team);

const imgs = new Map<string, HTMLImageElement>();
const failed = new Set<string>();
function img(url: string): HTMLImageElement | null {
  let im = imgs.get(url);
  if (!im) { im = new Image(); im.onerror = () => failed.add(url); im.src = artUrl(url); imgs.set(url, im); }
  return im.complete && im.naturalWidth ? im : null;
}
const GRASS = "/art-textures/ice/grass_color.jpg";
const ATLAS = "/art-textures/bling/ground-dressing.webp", FRAMES = "/art-textures/bling/ground-dressing.json";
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

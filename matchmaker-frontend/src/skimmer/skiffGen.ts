// The generated rune skiff on a canvas (docs/art/skimmer-skirmish.md "Skiff generator"): skiffGenLogic renders every
// layer into pixels once at load; this packs them into one atlas canvas (<= 2048^2, A1) and draws a skiff with
// transforms and drawImage only (C4, C5: no paths, gradients, filters, colour strings or allocations per frame).
// Every look number is in skiffGenLogic's SKIFF_LOOK. Shared with the Menagerie (matchmaker-frontend src/skimmer: an
// identical copy, scripts/tests/test_shared_art.sh).
import {
  SKIFF_LOOK, frameKeys, packAtlas, renderSkiffLayers, wreckPiece,
  type Frame, type SkiffLook, type SkiffPose, type SkiffTextures, type Tex,
} from "./skiffGenLogic";

export interface SkiffAtlas { canvas: HTMLCanvasElement; frames: Record<string, Frame>; look: SkiffLook; teams: number; ms: number }

/** Where the skiff's textures are served (public/art-textures/skimmer). */
export const SKIFF_TEX_DIR = "/art-textures/skimmer/";

function decode(url: string): Promise<Tex> {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => {
      const cv = document.createElement("canvas");
      cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const g = cv.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height);
      ok({ w: d.width, h: d.height, data: d.data });
    };
    im.onerror = () => fail(new Error("skiff texture failed: " + url));
    im.src = url;
  });
}

/** Loads the look's three material textures (wood, bronze, canvas) as pixels. */
export async function loadSkiffTextures(look: SkiffLook = SKIFF_LOOK, dir = SKIFF_TEX_DIR): Promise<SkiffTextures> {
  const [wood, bronze, canvas] = await Promise.all([decode(dir + look.textures.wood), decode(dir + look.textures.bronze), decode(dir + look.textures.canvas)]);
  return { wood, bronze, canvas };
}

/** Renders every layer for these team dyes and packs them into one atlas canvas. */
export function buildSkiffAtlas(look: SkiffLook, dyes: string[], textures: SkiffTextures): SkiffAtlas {
  const t0 = performance.now();
  const layers = renderSkiffLayers(look, dyes, textures);
  const packed = packAtlas(layers);
  const canvas = document.createElement("canvas");
  canvas.width = packed.w; canvas.height = packed.h;
  const g = canvas.getContext("2d")!;
  for (const [key, l] of layers) {
    const f = packed.frames[key];
    g.putImageData(new ImageData(l.data as unknown as ConstructorParameters<typeof ImageData>[0], l.w, l.h), f.x, f.y); // (newer TS wants an ArrayBuffer-backed array, older TS has no generic)
  }
  return { canvas, frames: packed.frames, look, teams: dyes.length, ms: performance.now() - t0 };
}

/** The camera: screen = k * world + (ox, oy) in canvas pixels (the game's dpr * zoom and view offset). */
export interface SkiffCam { k: number; ox: number; oy: number }

function put(g: CanvasRenderingContext2D, at: SkiffAtlas, f: Frame, a: number, b: number, c: number, d: number, e: number, ff: number) {
  const S = at.look.scale;
  g.setTransform(a, b, c, d, e, ff);
  g.drawImage(at.canvas, f.x, f.y, f.w, f.h, -f.ax / S, -f.ay / S, f.w / S, f.h / S);
}

/** Draws one skiff (team 0..n-1) at world (x, y) in `pose`: shadow, keel glow, hull, sail and trim, the fall's
 *  darkening, the hit flash, the prow crystal on its own aim, and the ward shell. Only setTransform, drawImage and
 *  globalAlpha; ends with the camera transform and alpha 1. */
export function drawSkiffSprite(g: CanvasRenderingContext2D, at: SkiffAtlas, team: number, p: SkiffPose, x: number, y: number, cam: SkiffCam): void {
  const fr = at.frames, look = at.look, k = cam.k;
  const tm = team < 0 || team >= at.teams ? 0 : team;
  const co = Math.cos(p.rot), si = Math.sin(p.rot);
  const a = k * co * p.sx, b = k * si * p.sx, c = -k * si * p.sy, d = k * co * p.sy;
  const e = k * (x + p.dx) + cam.ox, f = k * (y + p.dy) + cam.oy;
  if (p.shadowAlpha > 0) {
    g.globalAlpha = p.shadowAlpha * p.alpha;
    put(g, at, fr.shadow, a, b, c, d, e + k * p.shadowDx, f + k * p.shadowDy);
  }
  if (p.glow > 0) {
    g.globalAlpha = p.glow;
    put(g, at, fr.glow, a * p.glowStretch, b * p.glowStretch, c, d, e + a * p.glowDx, f + b * p.glowDx);
  }
  g.globalAlpha = p.alpha;
  put(g, at, fr.hull, a, b, c, d, e, f);
  const sf = p.sailFrame;
  put(g, at, fr[TRIM[tm][sf]], a, b, c, d, e, f);
  put(g, at, fr[SAIL[tm][sf]], a, b, c, d, e + c * p.sailDy, f + d * p.sailDy);
  if (p.dark > 0) { g.globalAlpha = p.alpha * p.dark * look.motion.darkAlpha; put(g, at, fr.dark, a, b, c, d, e, f); }
  if (p.flash > 0) { g.globalAlpha = p.flash; put(g, at, fr.flash, a, b, c, d, e, f); }
  if (p.dark < 1) { // the prow crystal: at its seat, turned to the aim
    const cx = e + a * look.hull.crystalAt, cy = f + b * look.hull.crystalAt;
    const cc = Math.cos(p.crystalRot) * k * p.scale, cs = Math.sin(p.crystalRot) * k * p.scale;
    g.globalAlpha = p.alpha * (1 - p.dark);
    put(g, at, fr.crystal, cc, cs, -cs, cc, cx, cy);
  }
  if (p.shieldAlpha > 0) {
    const sc = Math.cos(p.shieldRot) * k, ss = Math.sin(p.shieldRot) * k;
    g.globalAlpha = p.shieldAlpha;
    put(g, at, fr.shield, sc, ss, -ss, sc, k * x + cam.ox, k * y + cam.oy);
  }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}

// frame keys per team and flutter frame, built once (no string building per frame)
const SAIL: string[][] = [], TRIM: string[][] = [];
for (let t = 0; t < 8; t++) {
  SAIL.push(SKIFF_LOOK.sail.flutter.map((_, f) => `sail${t}_${f}`));
  TRIM.push(SKIFF_LOOK.sail.flutter.map((_, f) => `trim${t}_${f}`));
}

const PIECE = { x: 0, y: 0, rot: 0, alpha: 1, scale: 1 };
const PIECES = ["wreckBow", "wreckStern"];

/** Draws a wreck wreckT seconds after it broke: bow, stern and sail drifting apart and fading. */
export function drawSkiffWreck(g: CanvasRenderingContext2D, at: SkiffAtlas, team: number, wreckT: number, x: number, y: number, heading: number, cam: SkiffCam): void {
  const k = cam.k, tm = team < 0 || team >= at.teams ? 0 : team;
  const ch = Math.cos(heading), sh = Math.sin(heading);
  for (let i = 0; i < 3; i++) {
    wreckPiece(at.look, i, wreckT, PIECE);
    if (PIECE.alpha <= 0) continue;
    const wx = x + ch * PIECE.x - sh * PIECE.y, wy = y + sh * PIECE.x + ch * PIECE.y;
    const r = heading + PIECE.rot, co = Math.cos(r) * k * PIECE.scale, si = Math.sin(r) * k * PIECE.scale;
    const ox = k * wx + cam.ox, oy = k * wy + cam.oy;
    const w = at.look.wreck, ws = w.shadowScale;
    g.globalAlpha = PIECE.alpha * w.shadowAlpha;
    put(g, at, at.frames.shadow, co * ws, si * ws, -si * ws, co * ws, ox + k * at.look.shadow.dx * w.shadowLift, oy + k * at.look.shadow.dy * w.shadowLift);
    g.globalAlpha = PIECE.alpha;
    put(g, at, at.frames[i < 2 ? PIECES[i] : SAIL[tm][0]], co, si, -si, co, ox, oy);
  }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}

/** Draws a small atlas sprite (mote, ember, splinter, mist, scorch) at world (x, y), turned and scaled. */
export function drawSkiffBit(g: CanvasRenderingContext2D, at: SkiffAtlas, key: string, x: number, y: number, rot: number, scale: number, alpha: number, cam: SkiffCam): void {
  const k = cam.k, co = Math.cos(rot) * k * scale, si = Math.sin(rot) * k * scale;
  g.globalAlpha = alpha;
  put(g, at, at.frames[key], co, si, -si, co, k * x + cam.ox, k * y + cam.oy);
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}

export { frameKeys };

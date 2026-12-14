// Castle Squabble's ground (owner's reference shots: green grass build fields, a cobblestone battlefield between the
// castles). Grass is a seamless tile made once in code; the paving a graded CC0 photo scan. Drawn as canvas patterns.

/** A tiny repeatable hash, 0..1. */
export const hash = (a: number, b: number) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

let grass: HTMLCanvasElement | null = null;
const grassPats = new WeakMap<CanvasRenderingContext2D, CanvasPattern | string>();

/** The grass fill for a context, made once (M6: no `createPattern` a frame). */
export function grassFill(g: CanvasRenderingContext2D): CanvasPattern | string {
  let p = grassPats.get(g);
  if (p == null) grassPats.set(g, p = g.createPattern(grassTile(), "repeat") ?? "#4f772d");
  return p;
}

/** The grass rect for the visible world x range [x0, x1] on an H-tall map: the whole view, past the map's ends too (the
 *  landscape border, castleLandmarksLogic BORDER: the same grass with no seam, so the world's edge never shows). */
export function grassRect(x0: number, x1: number, H: number): { x: number; y: number; w: number; h: number } {
  return { x: x0 - 1, y: 0, w: x1 - x0 + 2, h: H };
}

/** The battlefield's paving runs castle pad to castle pad: PAVE_PAD round each castle, corners PAVE_R (owner's
 *  reference shots: a cobblestone battlefield between the castles). */
export const PAVE_PAD = 170, PAVE_R = 80;
/** Its baked edge shadow (M6: no per-frame shadowBlur over the 10 340 u lane): rings grown by these, this dark each. */
export const PAVE_SHADOW = [{ grow: 7, alpha: 0.14 }, { grow: 3.5, alpha: 0.2 }];

/** M6 (docs/tech/castle-squabble.md): the part of the paving to draw for the visible world x range [x0, x1] (grown by
 *  `margin`): its rect and corner radii [tl, tr, br, bl], a rounded end only where the paving's real end is drawn, so
 *  the cost doesn't grow with the map's length. null when none of it is on screen. */
export function pavingRect(cx0: number, cx1: number, cy: number, x0: number, x1: number, margin = 40):
  { x: number; y: number; w: number; h: number; r: [number, number, number, number] } | null {
  const X0 = cx0 - PAVE_PAD, X1 = cx1 + PAVE_PAD;
  const a = Math.max(X0, x0 - margin), b = Math.min(X1, x1 + margin);
  if (!(b > a)) return null;
  const l = a === X0 ? PAVE_R : 0, r = b === X1 ? PAVE_R : 0;
  return { x: a, y: cy - PAVE_PAD, w: b - a, h: 2 * PAVE_PAD, r: [l, r, r, l] };
}

/** The grass tile's blades: [x0, y0, x1, y1, lightness %, hue] in tile pixels. A blade that crosses an edge is drawn
 *  again one tile over on the other side, so the tile is seamless: without the copies the bottom rows (blades grow up
 *  out of them and none came in from the tile below) were half as grassy, a faint line across the grass every tile (art-director,
 *  2026-12-13: every ~135 px at game zoom). */
export function grassBlades(size = 128, wrap = true): [number, number, number, number, number, number][] {
  const out: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < 900; i++) {
    const x = hash(i, 1) * size, y = hash(i, 2) * size, l = 34 + hash(i, 3) * 22, hue = 88 + hash(i, 4) * 22;
    const x1 = x + (hash(i, 5) - 0.5) * 3, y1 = y - 2 - hash(i, 6) * 4;
    for (const dx of wrap ? [0, -size, size] : [0]) for (const dy of wrap ? [0, -size, size] : [0]) {
      const xs = [x + dx, x1 + dx], ys = [y + dy, y1 + dy];
      if ((dx || dy) && (Math.max(...xs) < 0 || Math.min(...xs) > size || Math.max(...ys) < 0 || Math.min(...ys) > size)) continue;
      out.push([x + dx, y + dy, x1 + dx, y1 + dy, l, hue]);
    }
  }
  return out;
}

/** Grass: a mottled green with short blades (seamless: grassBlades). */
export function grassTile(size = 128): HTMLCanvasElement {
  if (grass) return grass;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4a7a2c"; g.fillRect(0, 0, size, size);
  g.lineWidth = 1;
  for (const [x0, y0, x1, y1, l, hue] of grassBlades(size)) {
    g.strokeStyle = `hsl(${hue}, 48%, ${l}%)`;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  grass = c;
  return c;
}

/** Paving (owner: rectangular stones, "way smaller and grey, not brown"): the Poly Haven `cobblestone_floor_08`
 *  scan (Rob Tuytel, CC0), graded grey offline. One repeat of the texture covers PAVING_UNITS game units: ~7 setts
 *  across, so a sett is ~8 units, about a fifth of a tower. */
export const PAVING_URL = "/art-textures/paving/cobblestone_floor_08_diff_1k.jpg";
export const PAVING_UNITS = 56;
/** Mip levels (px) built once at load: canvas patterns don't mipmap, so the frame picks the level by zoom. */
export const PAVING_LEVELS = [1024, 512, 256, 128, 64];
/** While the texture loads (or if it fails): the paving's mean grey. */
export const PAVING_FALLBACK = "#76746f";

/** The smallest mip level at least as big as the tile on screen (`tilePx` device pixels), so the pattern is only
 *  ever scaled down a little (no shimmer) and never blown up past the source. */
export function pavingLevel(tilePx: number): number {
  let best = PAVING_LEVELS[0];
  for (const l of PAVING_LEVELS) if (l >= tilePx) best = l;
  return best;
}

/** Scale that maps a level of `levelPx` pixels onto one PAVING_UNITS repeat in game units. */
export const pavingScale = (levelPx: number) => PAVING_UNITS / levelPx;

let levels: HTMLCanvasElement[] | null = null, pavingTried = false;
const patterns = new WeakMap<CanvasRenderingContext2D, Map<number, CanvasPattern>>();

function loadPaving() {
  if (pavingTried || typeof Image === "undefined") return;
  pavingTried = true;
  const img = new Image();
  img.onload = () => {
    const out: HTMLCanvasElement[] = [];
    let src: CanvasImageSource = img;
    for (const l of PAVING_LEVELS) { // halve step by step with good filtering: a proper box-ish mip chain
      const c = document.createElement("canvas"); c.width = c.height = l;
      const g = c.getContext("2d")!;
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, l, l);
      out.push(c); src = c;
    }
    levels = out;
  };
  img.onerror = () => { levels = []; };
  img.src = PAVING_URL;
}

/** True once the paving has loaded (or failed, then the flat fallback grey is used). */
export function pavingReady(): boolean { loadPaving(); return levels !== null; }

/** The paving fill for a context drawn at `pxPerUnit` device pixels per game unit (the pattern is in game units). */
export function pavingFill(g: CanvasRenderingContext2D, pxPerUnit: number): CanvasPattern | string {
  loadPaving();
  if (!levels?.length) return PAVING_FALLBACK;
  const level = pavingLevel(PAVING_UNITS * pxPerUnit);
  let byLevel = patterns.get(g);
  if (!byLevel) patterns.set(g, byLevel = new Map());
  let pat = byLevel.get(level);
  if (!pat) {
    const p = g.createPattern(levels[PAVING_LEVELS.indexOf(level)], "repeat");
    if (!p) return PAVING_FALLBACK;
    p.setTransform(new DOMMatrix().scale(pavingScale(level)));
    byLevel.set(level, pat = p);
  }
  return pat;
}

/** The paving's tile repeat hidden (art-director, step 8 review): a low-frequency tone variation laid over it, one
 *  repeat every TONE_UNITS game units (not a multiple of PAVING_UNITS, so the two never line up), soft-light blended:
 *  patches of the paving a little lighter or darker, a few setts to several tiles across. */
export const TONE_UNITS = 1010;
export const TONE_PX = 64;
/** How far the tone moves the paving's grey (soft-light around mid grey 128: ±TONE_AMP). */
export const TONE_AMP = 70;

/** Seamless value noise in 0..1 at (x, y) of an n x n tile: three octaves (4, 8, 16 cells across), smoothstepped. */
export function toneAt(x: number, y: number, n = TONE_PX): number {
  let v = 0, wsum = 0;
  for (const [cells, w] of [[4, 0.55], [8, 0.3], [16, 0.15]] as const) {
    const fx = x / n * cells, fy = y / n * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (a: number, b: number) => hash(((a % cells) + cells) % cells + cells * 17, ((b % cells) + cells) % cells + cells * 31);
    const top = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx, bot = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
    v += (top * (1 - sy) + bot * sy) * w; wsum += w;
  }
  return v / wsum;
}

let tone: HTMLCanvasElement | null = null;
/** The tone tile: grey around 128 (soft-light neutral). */
export function toneTile(): HTMLCanvasElement {
  if (tone) return tone;
  const c = document.createElement("canvas"); c.width = c.height = TONE_PX;
  const g = c.getContext("2d")!, img = g.createImageData(TONE_PX, TONE_PX);
  for (let y = 0; y < TONE_PX; y++) for (let x = 0; x < TONE_PX; x++) {
    const v = Math.round(128 + (toneAt(x, y) - 0.5) * 2 * TONE_AMP), i = (y * TONE_PX + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tone = c;
}

const tones = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();
/** Lays the tone over the current path (the paving's shape): call right after filling the paving. One draw op. */
export function pavingTone(g: CanvasRenderingContext2D) {
  if (!tones.has(g)) {
    const p = g.createPattern(toneTile(), "repeat");
    p?.setTransform(new DOMMatrix().translate(-137, -291).scale(TONE_UNITS / TONE_PX));
    tones.set(g, p);
  }
  const p = tones.get(g);
  if (!p) return;
  g.save();
  g.shadowColor = "transparent"; g.globalCompositeOperation = "soft-light"; g.imageSmoothingEnabled = true;
  g.fillStyle = p; g.fill();
  g.restore();
}

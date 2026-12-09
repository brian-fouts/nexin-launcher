// Castle Squabble's ground (owner's reference shots: green grass build fields, a cobblestone battlefield between the
// castles). Grass is a seamless tile made once in code; the paving a graded CC0 photo scan. Drawn as canvas patterns.

/** A tiny repeatable hash, 0..1. */
export const hash = (a: number, b: number) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

let grass: HTMLCanvasElement | null = null;

/** Grass: a mottled green with short blades. */
export function grassTile(size = 128): HTMLCanvasElement {
  if (grass) return grass;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4a7a2c"; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = hash(i, 1) * size, y = hash(i, 2) * size, l = 34 + hash(i, 3) * 22;
    g.strokeStyle = `hsl(${88 + hash(i, 4) * 22}, 48%, ${l}%)`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hash(i, 5) - 0.5) * 3, y - 2 - hash(i, 6) * 4); g.stroke();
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

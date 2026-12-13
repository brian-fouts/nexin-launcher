// Skimmer Skirmish's space backdrop (v2 step 5, tech V6): the procedural galaxy behind the floating platform. Each
// layer of GALAXY_LAYERS is painted once into its own canvas (seeded: the same sky every load) and turned into a
// repeating pattern on the game's context; a frame then fills the screen once per layer, offset by layerOffset()
// (parallax). Nothing here runs per frame except drawGalaxy, which allocates nothing and makes no gradient, blur or
// filter. Placeholder look until the owner's screenshots arrive: a dark starfield, a soft nebula, a few near stars.
import { GALAXY_LAYERS, layerOffset, seeded } from "./skimmerLogic";

export interface GalaxyLayer { cv: HTMLCanvasElement; pat: CanvasPattern | null; f: number; size: number }

function paintStars(g: CanvasRenderingContext2D, size: number, rnd: () => number, n: number, big: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * size, y = rnd() * size, b = rnd();
    const r = b > 1 - big ? 1.2 + rnd() * 1.3 : 0.4 + rnd() * 0.7;
    const tint = rnd();
    g.fillStyle = tint < 0.15 ? `rgba(255,214,170,${0.5 + b * 0.5})` : tint < 0.3 ? `rgba(170,200,255,${0.5 + b * 0.5})`
      : `rgba(235,240,255,${0.35 + b * 0.65})`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    if (r > 1.8) { // a glint on the brightest
      g.fillStyle = "rgba(220,235,255,.35)";
      g.fillRect(x - r * 3, y - 0.4, r * 6, 0.8); g.fillRect(x - 0.4, y - r * 3, 0.8, r * 6);
    }
  }
}

/** Paints one layer (load time only). Every blob is drawn 9 times (offset by +-size) so the tile wraps seamlessly. */
export function paintLayer(g: CanvasRenderingContext2D, kind: string, size: number, seed: number) {
  const rnd = seeded(seed);
  if (kind === "stars") {
    g.fillStyle = "#04050b"; g.fillRect(0, 0, size, size);
    paintStars(g, size, rnd, 900, 0.02);
    return;
  }
  if (kind === "nebula") {
    g.clearRect(0, 0, size, size);
    const hues = [[120, 70, 200], [40, 110, 210], [200, 60, 140], [60, 160, 190]];
    for (let i = 0; i < 9; i++) {
      const x = rnd() * size, y = rnd() * size, r = size * (0.12 + rnd() * 0.22), [cr, cg, cb] = hues[i % hues.length];
      for (let ox = -size; ox <= size; ox += size) for (let oy = -size; oy <= size; oy += size) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, `rgba(${cr},${cg},${cb},${0.16 + rnd() * 0.06})`);
        gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
        g.fillStyle = gr;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    // the galaxy core: a bright tilted smear
    const cx = size * 0.62, cy = size * 0.38;
    g.save(); g.translate(cx, cy); g.rotate(-0.5); g.scale(1, 0.32);
    const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.2);
    core.addColorStop(0, "rgba(255,240,215,.55)"); core.addColorStop(0.25, "rgba(220,190,255,.22)"); core.addColorStop(1, "rgba(120,90,200,0)");
    g.fillStyle = core; g.fillRect(-size * 0.2, -size * 0.2, size * 0.4, size * 0.4);
    g.restore();
    return;
  }
  g.clearRect(0, 0, size, size); // "near": a few brighter stars that move fastest
  paintStars(g, size, rnd, 60, 0.3);
}

/** Builds the layers once (at load): canvases + patterns on the game's context `g2`. */
export function buildGalaxy(g2: CanvasRenderingContext2D, make: () => HTMLCanvasElement): GalaxyLayer[] {
  return GALAXY_LAYERS.map((l) => {
    const cv = make();
    cv.width = l.size; cv.height = l.size;
    const g = cv.getContext("2d");
    if (g) paintLayer(g, l.kind, l.size, l.seed);
    return { cv, pat: g2.createPattern(cv, "repeat") ?? null, f: l.f, size: l.size };
  });
}

const off = { x: 0, y: 0 };
/** One fill per layer per frame (no drawImage, no allocation): the pattern shifted by the layer's parallax offset.
 *  `w`, `h`: the canvas in CSS px; (cx, cy): the camera centre in world px. */
export function drawGalaxy(g2: CanvasRenderingContext2D, layers: GalaxyLayer[], cx: number, cy: number, zoom: number,
  w: number, h: number) {
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.pat) continue;
    layerOffset(cx, cy, zoom, l.f, l.size, off);
    g2.save();
    g2.translate(off.x, off.y);
    g2.fillStyle = l.pat;
    g2.fillRect(-off.x, -off.y, w, h);
    g2.restore();
  }
}

// Chonk Sticks' look (owner: "all of the terrain is dev graphics. the grass should look good. the water should look
// good. the walls should look good. and the hook needs to be cool and scary looking ... a meat hook on a chain and when
// you hit someone with it, blood should erupt out of the target"). After the owner's Pudge Wars shots: sunlit grass,
// ragged mud banks, a deep violet-blue river, rocky outcrops. CC0 textures are the ice games' (public/art-textures/ice).
import { HOOK_BACK_BARB, HOOK_CURVE, HOOK_EDGE, HOOK_EYE, HOOK_SWEEP, bloodBurst, hookHalfWidth, flowerSpots, hookScale, stepDrops, type Drop } from "./chonkArtLogic";
import { hash } from "./castleGround";

const TEX = "/art-textures/ice/";
const imgs = new Map<string, HTMLImageElement>();
function img(name: string): HTMLImageElement | null {
  let im = imgs.get(name);
  if (!im) { im = new Image(); im.src = TEX + name; imgs.set(name, im); }
  return im.complete && im.naturalWidth ? im : null;
}

/** The CC0 rock photo (Rock035), once loaded. */
export const rockImage = () => img("rock_color.jpg");

let bed: HTMLImageElement | null = null;
/** The ford's pebble bed (ambientCG Rocks022, CC0; inventory plan step 3c), once loaded. */
export function bedImage(): HTMLImageElement | null {
  if (!bed) { bed = new Image(); bed.src = "/art-textures/chonk/riverbed_rocks022_256.jpg"; }
  return bed.complete && bed.naturalWidth ? bed : null;
}
/** The pebble bed tile's size in metres (Rocks022 is a 50 cm sample): true world scale. */
export const BED_TILE_M = 0.5;

let grass: HTMLCanvasElement | null = null;
/** A 256 px grass tile: the CC0 grass, brightened toward the references' green, with tufts and a few clusters of
 *  little yellow flowers. */
function grassTile(): HTMLCanvasElement | null {
  if (grass) return grass;
  const base = img("grass_color.jpg");
  if (!base) return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.drawImage(base, 0, 0, 256, 256);
  g.globalCompositeOperation = "overlay"; g.fillStyle = "rgba(70,160,40,.55)"; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 70; i++) { // tufts
    const x = hash(i, 1) * 256, y = hash(i, 2) * 256;
    g.strokeStyle = `rgba(${40 + hash(i, 3) * 40},${110 + hash(i, 4) * 60},30,.8)`; g.lineWidth = 1;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + k * 2.5, y - 5 - hash(i, 5) * 3); g.stroke(); }
  }
  for (const f of flowerSpots(hash)) { // step 8: yellow flowers in loose clusters, no white specks (they read as snow)
    g.fillStyle = f.color; g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill();
  }
  return (grass = c);
}

const dirts: (HTMLCanvasElement | null)[] = [null, null]; // [with stones, without]
/** Seamless value noise on a `period`-cell lattice, sampled at (x, y) in cells (wraps, so the tile repeats cleanly). */
function vnoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a: number, b: number) => hash(((a % period) + period) % period + seed * 31, ((b % period) + period) % period + seed * 17);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx, bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}
/** A 256 px tile of trampled earth (owner: "the dirt looks really bad"): five octaves of seamless noise through a warm
 *  brown ramp (dark loam to dry, sun-bleached dust), fine grit, a few small stones with shadows. */
function dirtTile(stones = true): HTMLCanvasElement | null {
  const have = dirts[stones ? 0 : 1];
  if (have) return have;
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!;
  const im = g.createImageData(S, S);
  const ramp = [[74, 52, 33], [104, 76, 48], [132, 101, 66], [158, 128, 90]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let n = 0, amp = 0.55, tot = 0;
    for (let o = 0; o < 5; o++) { const p = 4 << o; n += vnoise((x / S) * p, (y / S) * p, p, o + 3) * amp; tot += amp; amp *= 0.5; }
    n = Math.min(0.999, Math.max(0, (n / tot - 0.5) * 1.6 + 0.5));
    const k = n * (ramp.length - 1), i = Math.floor(k), f = k - i, a = ramp[i], b = ramp[Math.min(ramp.length - 1, i + 1)];
    const grit = (hash(x * 3.1, y * 7.7) - 0.5) * 14;
    const o = (y * S + x) * 4;
    im.data[o] = a[0] + (b[0] - a[0]) * f + grit; im.data[o + 1] = a[1] + (b[1] - a[1]) * f + grit; im.data[o + 2] = a[2] + (b[2] - a[2]) * f + grit * 0.8; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < (stones ? 22 : 0); i++) { // small stones
    const x = hash(i, 21) * S, y = hash(i, 22) * S, r = 1.2 + hash(i, 23) * 2.6;
    g.fillStyle = "rgba(35,24,14,.5)"; g.beginPath(); g.ellipse(x + 1, y + 1.2, r * 1.2, r, 0, 0, Math.PI * 2); g.fill();
    const v = 150 + hash(i, 24) * 50;
    g.fillStyle = `rgb(${v},${v - 10},${v - 25})`; g.beginPath(); g.ellipse(x, y, r * 1.2, r, hash(i, 25) * 3, 0, Math.PI * 2); g.fill();
  }
  return (dirts[stones ? 0 : 1] = c);
}

/** Trampled earth as a fill. `stones` false: the bare ramp (Bling My Grunt step 6: its stones are clustered dressing,
 *  the tile's even pale specks read as snow). */
export function dirtFill(g2: CanvasRenderingContext2D, stones = true): CanvasPattern | string {
  const t = dirtTile(stones);
  return (t && g2.createPattern(t, "repeat")) || "#86603a";
}

/** True once the grass and earth textures have loaded (bake terrain after this). */
export const groundReady = () => !!grassTile() && !!dirtTile();


/** The grass as a fill (the pattern once its texture has loaded): Chonk Sticks' banks, Bling My Grunt's corridors. */
export function grassFill(g2: CanvasRenderingContext2D): CanvasPattern | string {
  const t = grassTile();
  return (t && g2.createPattern(t, "repeat")) || "#3d7a2a";
}

/** The two banks: textured grass, a touch darker toward the edges, each side its own shade. Covers the world rect
 *  [x0, x1] x [y0, y1] (wider than the map where the scenery continues past its edges); the river bed goes on top. */
export function drawBanks(g2: CanvasRenderingContext2D, w: number, h: number, river: [number, number],
  [x0, y0, x1, y1]: [number, number, number, number] = [0, 0, w, h]) {
  const t = grassTile();
  const pat = t ? g2.createPattern(t, "repeat") : null;
  const mid = (river[0] + river[1]) / 2;
  g2.fillStyle = pat ?? "#3d7a2a";
  g2.fillRect(x0, y0, x1 - x0, y1 - y0);
  g2.fillStyle = "rgba(0,30,0,.12)"; g2.fillRect(mid, y0, x1 - mid, y1 - y0); // the far bank a shade darker (under the mud: no seam)
  const vg = g2.createLinearGradient(0, 0, 0, h);
  vg.addColorStop(0, "rgba(0,0,0,.18)"); vg.addColorStop(0.15, "rgba(0,0,0,0)"); vg.addColorStop(0.85, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.18)");
  g2.fillStyle = vg; g2.fillRect(x0, 0, x1 - x0, h);
}

/** The river's mud strip width either side: scales with the width (owner 2026-12-12: "the river should be wider"; art
 *  brief: ~0.2 x RIVER_W, no fixed cap). */
export function riverMud(rw: number) { return 0.2 * rw; }

/** Smooth 1D value noise in [-1, 1]: several octaves, so an edge wanders irregularly instead of one sine (art review
 *  1: "ragged ... varied along the length"). Deterministic per `seed`. */
export function edgeNoise(t: number, seed: number): number {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < 4; o++) {
    const x = t * f, i = Math.floor(x), u = x - i, s = u * u * (3 - 2 * u);
    const a = hash(i, seed + 17 * o) * 2 - 1, b = hash(i + 1, seed + 17 * o) * 2 - 1;
    sum += amp * (a + (b - a) * s); norm += amp; amp *= 0.5; f *= 2.3;
  }
  return sum / norm;
}

/** World units per metre for the river's sizes (chonkOrcsLogic.M; duplicated here to keep the art module standalone). */
const MU = 45;
/** The grass-to-mud edge x on `side` (0 left, 1 right) at height y: ragged, mostly a little into the river. */
export function mudEdge(river: [number, number], side: number, y: number) {
  const j = 0.22 * MU * edgeNoise(y / 70, side ? 301 : 101) + 0.12 * MU * edgeNoise(y / 13, side ? 302 : 102);
  return side === 0 ? river[0] + 0.1 * MU + j : river[1] - 0.1 * MU - j;
}
/** The mud-to-water edge x on `side` at height y: wanders between 0.35 and 1.0 of the mud width, coarse and fine. */
export function waterEdge(river: [number, number], side: number, y: number) {
  const mud = riverMud(river[1] - river[0]);
  const k = 0.675 + 0.27 * edgeNoise(y / 120, side ? 303 : 103) + 0.055 * edgeNoise(y / 16, side ? 304 : 104);
  return side === 0 ? river[0] + mud * k : river[1] - mud * k;
}
const STEP = 6;
function edgePath(g2: CanvasRenderingContext2D, y0: number, y1: number, l: (y: number) => number, r: (y: number) => number) {
  g2.beginPath();
  g2.moveTo(l(y0), y0);
  for (let y = y0; y <= y1 + STEP; y += STEP) g2.lineTo(l(Math.min(y, y1)), Math.min(y, y1));
  for (let y = y1; y >= y0 - STEP; y -= STEP) g2.lineTo(r(Math.max(y, y0)), Math.max(y, y0));
  g2.closePath();
}
const waterPath = (g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number]) =>
  edgePath(g2, y0, y1, (y) => waterEdge(river, 0, y), (y) => waterEdge(river, 1, y));

/** The mud tile's size in metres (dirtTile: procedural grain and 1-4 cm pebbles), so its grain sits at true world scale. */
export const MUD_TILE_M = 2.5;

/** The still part of the river (drawn once into the cached terrain), from y0 to y1 (past the map's edges where the
 *  scenery continues): mud with true-scale grain inside a ragged grass edge, a darker wet band ~0.4 m wide where it
 *  meets the water, then deep water, darkest down the channel. */
export function drawRiverBed(g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number], ford = false) {
  const [x0, x1] = river, rw = x1 - x0;
  const dirt = dirtTile(true); // the trampled-earth tile (noise grain + pebbles), wet and darker here
  edgePath(g2, y0, y1, (y) => mudEdge(river, 0, y), (y) => mudEdge(river, 1, y));
  g2.fillStyle = "#6e4a26"; g2.fill();
  if (dirt) {
    const pat = g2.createPattern(dirt, "repeat")!;
    const k = (MUD_TILE_M * MU) / dirt.width; // true world scale: the tile is MUD_TILE_M metres across
    pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    g2.save(); g2.clip(); g2.fillStyle = pat; g2.fillRect(x0 - MU, y0, rw + 2 * MU, y1 - y0);
    g2.globalCompositeOperation = "multiply"; g2.fillStyle = "#9a7a5c"; g2.fillRect(x0 - MU, y0, rw + 2 * MU, y1 - y0); g2.restore();
  }
  g2.save(); // the grass lip: a soft dark line where the turf breaks onto the mud
  g2.strokeStyle = "rgba(25,30,8,.35)"; g2.lineWidth = 0.08 * MU; g2.lineJoin = "round";
  for (const side of [0, 1]) { g2.beginPath(); for (let y = y0; y <= y1; y += STEP) { const x = mudEdge(river, side, y); if (y === y0) g2.moveTo(x, y); else g2.lineTo(x, y); } g2.stroke(); }
  g2.restore();
  g2.save(); // the wet band (0.3-0.5 m) on the mud side of the waterline: two soft strokes, the water covers the inner half
  g2.lineJoin = "round";
  for (const [wd, a] of [[1.0, 0.22], [0.6, 0.3]] as const) {
    g2.strokeStyle = `rgba(35,22,10,${a})`; g2.lineWidth = wd * MU;
    for (const side of [0, 1]) { g2.beginPath(); for (let y = y0; y <= y1; y += STEP) { const x = waterEdge(river, side, y); if (y === y0) g2.moveTo(x, y); else g2.lineTo(x, y); } g2.stroke(); }
  }
  g2.restore();
  if (ford) { drawFord(g2, y0, y1, river); return; }
  g2.save();
  waterPath(g2, y0, y1, river);
  g2.clip();
  const deep = g2.createLinearGradient(x0, 0, x1, 0);
  deep.addColorStop(0, "#3d4a72"); deep.addColorStop(0.16, "#373f78"); deep.addColorStop(0.5, "#1f2258");
  deep.addColorStop(0.84, "#373f78"); deep.addColorStop(1, "#3d4a72");
  g2.fillStyle = deep; g2.fillRect(x0, y0, rw, y1 - y0);
  for (let i = 0; i < Math.round((y1 - y0) / 90); i++) { // slow dark eddies so the deep water isn't flat
    const y = y0 + hash(i, 61) * (y1 - y0), x = x0 + rw * (0.3 + 0.4 * hash(i, 62)), r = MU * (2 + 3 * hash(i, 63));
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(10,12,40,.18)"); gr.addColorStop(1, "rgba(10,12,40,0)");
    g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g2.restore();
}

/** The ford's colours (inventory plan step 3c): the water over the bed at no depth and at full depth, rgba 0-255/0-1.
 *  Lighter and more see-through than the old deep channel, the same violet-blue family. */
export const FORD_SHALLOW: [number, number, number, number] = [120, 140, 210, 0.06];
export const FORD_DEEP: [number, number, number, number] = [62, 74, 150, 0.6];
/** The water's colour over the bed at depth `dm` (m, 0..DEPTH_MAX 0.55): a straight mix by depth. */
export function fordColor(dm: number): [number, number, number, number] {
  const u = Math.min(1, Math.max(0, dm / FORD_DEPTH));
  return FORD_SHALLOW.map((v, i) => v + (FORD_DEEP[i] - v) * u) as [number, number, number, number];
}
/** The ford's depth mid-channel (m: knee-to-thigh on a chonk-0 orc) and the edge ramp (units: ~1.5 m from the water's
 *  edge to nearly full depth). chonkWadeLogic re-exports them as DEPTH_MAX and RAMP. */
export const FORD_DEPTH = 0.55, FORD_RAMP = 68;
/** The ford's depth (m) d units into the water (chonkWadeLogic depthAt): 0 at the edge, rising smoothly over the ramp,
 *  then a last tenth of the depth over the next two ramps (the middle isn't a dead plateau). Monotonic, continuous. */
export function fordDepth(d: number): number {
  if (d <= 0) return 0;
  const sm = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
  return FORD_DEPTH * (0.9 * sm(d / FORD_RAMP) + 0.1 * sm(d / (3 * FORD_RAMP)));
}

/** The ford (switch on, drawn once into the cached terrain): a narrow wet-gravel shelf on the mud side of the
 *  waterline, the pebble bed (Rocks022 at true scale) with flat stones lying on it, softened and blue-tinted under the
 *  water, and the water itself, its colour and opacity following the depth: the bed shows clearly near the edges and
 *  faintly mid-channel. Nothing on the bed has a shadow above the water: it is all flat, under the surface. */
function drawFord(g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number]) {
  const [x0, x1] = river, rw = x1 - x0, shelf = 0.3 * MU;
  const bedPath = () => edgePath(g2, y0, y1, (y) => waterEdge(river, 0, y) - shelf, (y) => waterEdge(river, 1, y) + shelf);
  g2.save();
  bedPath(); g2.clip();
  g2.fillStyle = "#8f887a"; g2.fillRect(x0, y0, rw, y1 - y0);
  const peb = bedImage();
  if (peb) {
    const pat = g2.createPattern(peb, "repeat")!, k = (BED_TILE_M * MU) / peb.naturalWidth;
    pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    g2.globalAlpha = 0.7; g2.fillStyle = pat; g2.fillRect(x0, y0, rw, y1 - y0); g2.globalAlpha = 1;
  }
  for (let i = 0; i < Math.round((y1 - y0) / 14); i++) { // large soft patches: sandier and darker, so the tile never reads as a grid
    const y = y0 + hash(i, 81) * (y1 - y0), x = x0 + rw * hash(i, 82), r = MU * (0.6 + 1.4 * hash(i, 83)), dark = hash(i, 84) < 0.5;
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark ? "rgba(40,36,30,.22)" : "rgba(196,180,140,.16)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const rock = rockImage(), rp = rock ? g2.createPattern(rock, "repeat") : null;
  if (rp && rock) { const sc = (2 * MU) / rock.naturalWidth; rp.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); }
  for (let i = 0; i < Math.round((y1 - y0) / 7); i++) { // flat stones lying on the bed (more near the edges), 0.15-0.45 m
    const side = hash(i, 91) < 0.5 ? 0 : 1, y = y0 + hash(i, 92) * (y1 - y0);
    const d = (hash(i, 93) ** 1.8) * (rw * 0.42), x = side ? waterEdge(river, 1, y) + shelf * 0.4 - d : waterEdge(river, 0, y) - shelf * 0.4 + d;
    const a = MU * (0.08 + 0.15 * hash(i, 94)), b = a * (0.55 + 0.3 * hash(i, 95)), rot = hash(i, 96) * Math.PI;
    const tone = 150 + Math.round(hash(i, 97) * 45);
    g2.beginPath(); g2.ellipse(x, y, a, b, rot, 0, Math.PI * 2);
    g2.globalAlpha = 0.55; g2.fillStyle = `rgb(${tone},${tone - 4},${tone - 12})`; g2.fill();
    if (rp) { g2.save(); g2.globalAlpha = 0.4; g2.globalCompositeOperation = "overlay"; g2.fillStyle = rp; g2.fill(); g2.restore(); }
    g2.globalAlpha = 1; // (flat, lying on the bed: no rim, no shadow)
  }
  g2.globalCompositeOperation = "multiply"; // the shelf wet and darker; the bed under the water blue-tinted
  g2.fillStyle = "rgb(178,170,156)"; g2.fillRect(x0, y0, rw, y1 - y0);
  waterPath(g2, y0, y1, river);
  g2.fillStyle = "rgb(215,222,248)"; g2.fill();
  g2.globalCompositeOperation = "source-over";
  // the water over it: a small world-space image (2 units a pixel) of colour and opacity by depth, smoothed up
  const S = 2, ww = Math.ceil(rw / S), hh = Math.ceil((y1 - y0) / S) + 1, cv = document.createElement("canvas");
  cv.width = ww; cv.height = hh;
  const c2 = cv.getContext("2d")!, im = c2.createImageData(ww, hh);
  for (let j = 0; j < hh; j++) {
    const y = y0 + j * S, l = waterEdge(river, 0, y), r = waterEdge(river, 1, y);
    for (let i = 0; i < ww; i++) {
      const x = x0 + (i + 0.5) * S, d = Math.min(x - l, r - x);
      const [cr, cg, cb, ca] = fordColor(fordDepth(d)), o = (j * ww + i) * 4;
      im.data[o] = cr; im.data[o + 1] = cg; im.data[o + 2] = cb; im.data[o + 3] = d > -S ? Math.round(255 * ca) : 0;
    }
  }
  c2.putImageData(im, 0, 0);
  waterPath(g2, y0, y1, river); g2.clip();
  g2.imageSmoothingEnabled = true;
  g2.drawImage(cv, x0, y0, ww * S, hh * S);
  for (let i = 0; i < Math.round((y1 - y0) / 90); i++) { // faint bed shapes mid-channel (deeper hollows), never cover
    const y = y0 + hash(i, 61) * (y1 - y0), x = x0 + rw * (0.3 + 0.4 * hash(i, 62)), r = MU * (2 + 3 * hash(i, 63));
    const gr = g2.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(20,24,70,.1)"); gr.addColorStop(1, "rgba(20,24,70,0)");
    g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g2.restore();
  g2.save(); // the shelf's outer edge: a soft wet-mud line so the gravel starts without a step
  g2.strokeStyle = "rgba(60,40,22,.35)"; g2.lineWidth = 0.18 * MU; g2.lineJoin = "round";
  for (const side of [0, 1]) { g2.beginPath(); for (let y = y0; y <= y1; y += STEP) { const x = waterEdge(river, side, y) + (side ? 1 : -1) * shelf; if (y === y0) g2.moveTo(x, y); else g2.lineTo(x, y); } g2.stroke(); }
  g2.restore();
}

/** Foam pieces along one waterline: uneven lengths and gaps, each its own alpha and width (art review 1: "broken uneven
 *  pieces, soft edge, varying gaps/alpha, not even dashes"). [y start, length, alpha, width] in world units. */
export function foamPieces(y0: number, y1: number, seed: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  let y = y0 - hash(seed, 9) * 40, i = 0;
  while (y < y1) {
    const len = 8 + hash(i, seed) * 46, gap = 4 + hash(i, seed + 1) ** 2 * 60;
    out.push([y, len, 0.18 + hash(i, seed + 2) * 0.32, 1.2 + hash(i, seed + 3) * 2.6]);
    y += len + gap; i++;
  }
  return out;
}

/** The moving part of the river, every frame over the cached bed: glints drifting downstream across the whole width
 *  (faster mid-channel, count scaled with the area) and soft broken foam at the waterline. */
/** The per-frame river's fixed parts, made once per map and view rows (the flow was ~2.7 ms at 4x, mostly rebuilding
 *  these): the water's clip path, its edges per world unit of y, the foam pieces. */
const flowCache = { kx0: NaN, kx1: NaN, ky0: NaN, ky1: NaN, clip: null as Path2D | null, y0: 0, edges: [new Float32Array(0), new Float32Array(0)], foam: [[], []] as [number, number, number, number][][] };
function flowParts(y0: number, y1: number, river: [number, number]) {
  // (numeric key: no per-frame string)
  if (river[0] === flowCache.kx0 && river[1] === flowCache.kx1 && Math.round(y0 * 10) === flowCache.ky0 && Math.round(y1 * 10) === flowCache.ky1) return flowCache;
  const clip = new Path2D(), l = (y: number) => waterEdge(river, 0, y), r = (y: number) => waterEdge(river, 1, y);
  clip.moveTo(l(y0), y0); // (as edgePath)
  for (let y = y0; y <= y1 + STEP; y += STEP) clip.lineTo(l(Math.min(y, y1)), Math.min(y, y1));
  for (let y = y1; y >= y0 - STEP; y -= STEP) clip.lineTo(r(Math.max(y, y0)), Math.max(y, y0));
  clip.closePath();
  const ya = Math.floor(y0) - 8, n = Math.ceil(y1) + 8 - ya;
  const edges = [0, 1].map((side) => { const a = new Float32Array(n + 1); for (let i = 0; i <= n; i++) a[i] = waterEdge(river, side, ya + i); return a; });
  Object.assign(flowCache, { kx0: river[0], kx1: river[1], ky0: Math.round(y0 * 10), ky1: Math.round(y1 * 10), clip, y0: ya, edges, foam: [foamPieces(y0 - 400, y1, 33), foamPieces(y0 - 400, y1, 77)] });
  return flowCache;
}
/** The water's edge at y from the cached table (linear between whole units; the exact waterEdge outside it). */
function edgeAt(side: number, y: number, river: [number, number]): number {
  const a = flowCache.edges[side], u = y - flowCache.y0, i = Math.floor(u);
  if (i < 0 || i + 1 >= a.length) return waterEdge(river, side, y);
  return a[i] + (a[i + 1] - a[i]) * (u - i);
}

/** The last frame's river flow cost (ms), for the CTO budget check (tools/wade-review). */
export const riverCost = { flow: 0 };
export function drawRiverFlow(g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number], now: number, ford = false) {
  const tc = performance.now();
  const [x0, x1] = river, rw = x1 - x0, mud = riverMud(rw), h = y1 - y0;
  const parts = flowParts(y0, y1, river);
  g2.save();
  g2.clip(parts.clip!);
  const n = Math.round(26 * (rw * h) / (120 * 900)), span = rw - 1.2 * mud;
  g2.lineWidth = 1.5;
  for (let i = 0; i < n; i++) { // glints drifting downstream
    const u = hash(i, 2), x = x0 + 0.6 * mud + u * span;
    const lane = 1 - Math.abs(u - 0.5) * 2; // 0 at the mud, 1 mid-channel
    const sp = 25 + 40 * lane + 10 * hash(i, 5); // u/s
    const y = y0 + (((now / 1000) * sp + hash(i, 1) * h * 1.3) % (h + 60)) - 30;
    g2.strokeStyle = "rgb(190,200,255)"; g2.globalAlpha = 0.12 + hash(i, 3) * 0.18;
    g2.beginPath(); g2.moveTo(x, y); g2.quadraticCurveTo(x + 6, y + 9, x + 2, y + 20 + hash(i, 4) * 14); g2.stroke();
  }
  g2.globalAlpha = 1;
  if (ford) { // the ford: long faint flow lines across the whole width, faster mid-channel (each its own speed: no loop)
    g2.lineWidth = 1;
    for (let i = 0; i < Math.round(n * 0.25); i++) {
      const u = hash(i, 22), x = x0 + 0.5 * mud + u * (rw - mud), lane = 1 - Math.abs(u - 0.5) * 2;
      const sp = 25 + 40 * lane + 8 * hash(i, 25), len = 30 + 40 * hash(i, 24);
      const y = y0 + (((now / 1000) * sp + hash(i, 21) * h * 1.7) % (h + 2 * len)) - len;
      g2.strokeStyle = "rgb(200,210,255)"; g2.globalAlpha = 0.04 + 0.05 * hash(i, 23);
      g2.beginPath(); g2.moveTo(x, y); g2.bezierCurveTo(x + 3, y + len * 0.3, x - 3, y + len * 0.6, x + 1, y + len); g2.stroke();
    }
    g2.globalAlpha = 1;
  }
  g2.restore();
  g2.save();
  g2.lineCap = "round"; g2.lineJoin = "round";
  g2.strokeStyle = "rgb(232,238,255)";
  const drift = ((now / 1000) * 6) % 400; // the foam creeps downstream
  for (let side = 0; side < 2; side++) {
    const sg = side ? -1 : 1;
    for (const [ys, len, a, wd] of parts.foam[side]) {
      const pa = ys + drift; if (pa + len < y0 || pa > y1) continue;
      for (let pass = 0; pass < 2; pass++) { // a soft halo, then the bright core
        g2.globalAlpha = pass ? a : a * 0.35; g2.lineWidth = pass ? wd : wd * 2.6;
        g2.beginPath(); g2.moveTo(edgeAt(side, pa, river) + sg * (1.5 + Math.sin(now / 500 + pa * 0.07) * 1.2), pa);
        for (let y = pa + 4; y <= pa + len; y += 4) g2.lineTo(edgeAt(side, y, river) + sg * (1.5 + Math.sin(now / 500 + y * 0.07) * 1.2), y);
        g2.stroke();
      }
    }
  }
  g2.restore();
  riverCost.flow = performance.now() - tc;
}

/** The river: bed and flow in one go (no cache). */
export function drawRiver(g2: CanvasRenderingContext2D, h: number, river: [number, number], now: number) {
  drawRiverBed(g2, 0, h, river);
  drawRiverFlow(g2, 0, h, river, now);
}

/** A rock's cast shadow offset, down-right like the stall's and the orcs' (sun top-left), scaled with the rock (art
 *  brief: not a fixed [7, 9]; a ~60 u rock casts about that). */
export function rockShadow(w: number, h: number): [number, number] {
  const k = 0.14 * Math.min(w, h);
  return [0.78 * k, k];
}

/** A rock wall: textured stone with a rounded top, lit from the top left, a dark base and a cast shadow offset by
 *  `shadow` (Chonk Sticks: down-right; Bling My Grunt passes the building bake sun's up-right). */
export function drawRock(g2: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, shadow: [number, number] = rockShadow(w, h)) {
  const rock = img("rock_color.jpg");
  const r = Math.min(12, w / 3, h / 3);
  g2.fillStyle = "rgba(0,0,0,.35)"; g2.beginPath(); g2.roundRect(x + shadow[0], y + shadow[1], w, h, r); g2.fill();
  g2.fillStyle = "#aaa294"; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill(); // weathered grey-brown stone
  if (rock) { g2.save(); g2.globalCompositeOperation = "overlay"; g2.fillStyle = g2.createPattern(rock, "repeat")!; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill(); g2.restore(); }
  const lit = g2.createLinearGradient(x, y, x + w * 0.4, y + h);
  lit.addColorStop(0, "rgba(255,255,255,.28)"); lit.addColorStop(0.5, "rgba(0,0,0,0)"); lit.addColorStop(1, "rgba(0,0,0,.4)");
  g2.fillStyle = lit; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill();
  g2.strokeStyle = "rgba(20,20,20,.6)"; g2.lineWidth = 2; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.stroke();
  g2.fillStyle = "rgba(60,110,40,.5)"; // moss on the top edge
  for (let k = 0; k < w / 10; k++) { g2.beginPath(); g2.arc(x + 6 + k * 10 + hash(k, x) * 4, y + 3, 2.5 + hash(k, y) * 2, 0, Math.PI * 2); g2.fill(); }
}

/** The chain colours (step 8, brief B) and its draw: chonkChain.ts (one batch for every chain, HL5). */
export { CHAIN_IRON } from "./chonkChain";

/** The hook's curve as a closed outline (hook-local units, flying toward +x): from the top of the curve round to a
 *  needle point (owner: "they should be sharp, and stained with blood"). The shank is drawn apart (drawMeatHook). */
export function hookOutline(steps = 18): [number, number][] {
  const { cx, cy, R } = HOOK_CURVE, sweep = HOOK_SWEEP;
  const outer: [number, number][] = [], inner: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, th = -Math.PI / 2 + t * sweep, w = hookHalfWidth(t); // heavy through the bend, then to nothing
    outer.push([cx + Math.cos(th) * (R + w), cy + Math.sin(th) * (R + w)]);
    inner.push([cx + Math.cos(th) * (R - w), cy + Math.sin(th) * (R - w)]);
  }
  return [...outer, ...inner.reverse().slice(1)]; // the last outer point is the tip (width 0)
}

/** The hook's iron (step 8, brief B): dark worn matte iron, a softer lighter edge on the outside of the curve. */
export const HOOK_IRON = { dark: "#3d3a36", mid: "#524d47", light: "#6a645c", edge: "rgba(150,142,130,.55)", blood: "#5a0e0e" };

/** hookOutline(18)'s tip: the last outer point. */
export const HOOK_TIP_INDEX = 18;

/** The hook's fixed pieces in hook-local units, built once per page (CTO HL5: no outline, arrays or closures per draw):
 *  the blade (hookOutline), shank, eye ring, the eye's highlight, the lit edge, scratches, barb and blood. */
type HookPaths = { blade: Path2D; shank: Path2D; eye: Path2D; eyeLit: Path2D; edge: Path2D; scratch: Path2D; barb: Path2D; blood: Path2D; back: Path2D; backLit: Path2D };
let hookPaths: HookPaths | null = null;
/** How many times the hook's paths were built (tests: once for any number of draws). */
export let hookPathBuilds = 0;
function buildHookPaths(): HookPaths {
  hookPathBuilds++;
  const { cx, cy, R } = HOOK_CURVE, pts = hookOutline();
  const blade = new Path2D();
  pts.forEach(([px, py], k) => (k ? blade.lineTo(px, py) : blade.moveTo(px, py)));
  blade.closePath();
  const shank = new Path2D(); shank.moveTo(HOOK_EYE.x + HOOK_EYE.r - 0.5, 0); shank.lineTo(cx + 0.5, cy - R);
  const eye = new Path2D(); eye.arc(HOOK_EYE.x, 0, HOOK_EYE.r, 0, Math.PI * 2);
  const eyeLit = new Path2D(); eyeLit.arc(HOOK_EYE.x, 0, HOOK_EYE.r, -2.4, -0.7);
  const edge = new Path2D(); edge.arc(cx, cy, HOOK_EDGE.rr, HOOK_EDGE.a0, HOOK_EDGE.a1);
  const scratch = new Path2D();
  scratch.moveTo(cx + 2, cy - R - 1.2); scratch.lineTo(cx + 5, cy - R - 0.4); scratch.moveTo(cx + R + 1, cy - 2); scratch.lineTo(cx + R + 1.6, cy + 1.5);
  // the barb behind the point, raking backwards (iron)
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = cx + Math.cos(th) * 8, by = cy + Math.sin(th) * 8;
  const barb = new Path2D(); barb.moveTo(bx + 1.5, by - 1.5); barb.lineTo(bx - 6, by + 4.5); barb.lineTo(bx + 2.5, by + 1.5); barb.closePath();
  // blood near the point only: a dark smear and a few drips (one colour: one fill, each drop its own subpath)
  const tip = pts[HOOK_TIP_INDEX], blood = new Path2D();
  for (const [dx, dy, rr] of [[tip[0], tip[1] + 1.4, 1.3], [tip[0] + 0.5, tip[1] + 3.8, 0.9], [bx - 1.5, by + 2.5, 1.1]] as const) {
    blood.moveTo(dx + rr, dy); blood.arc(dx, dy, rr, 0, Math.PI * 2);
  }
  // the Backhook's reverse barb on the shank (only drawn for an owner's hook), its upper edge catching the light
  const [f, q, b] = HOOK_BACK_BARB, back = new Path2D();
  back.moveTo(f[0], f[1] + 0.6); back.lineTo(q[0], q[1]); back.lineTo(b[0], b[1] + 0.6); back.lineTo((f[0] + b[0]) / 2, -1.6); back.closePath(); // (its root sunk into the shank)
  const backLit = new Path2D(); backLit.moveTo(f[0] - 0.6, f[1] - 0.2); backLit.lineTo(q[0] + 0.6, q[1] + 0.5);
  return { blade, shank, eye, eyeLit, edge, scratch, barb, blood, back, backLit };
}
/** The curve's iron gradient (hook-local units, so one per context serves every hook). */
const ironOf = new WeakMap<CanvasRenderingContext2D, CanvasGradient>();
function hookIron(g2: CanvasRenderingContext2D): CanvasGradient {
  let iron = ironOf.get(g2);
  if (!iron) {
    const { cx, cy, R } = HOOK_CURVE;
    iron = g2.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    iron.addColorStop(0, HOOK_IRON.light); iron.addColorStop(0.45, HOOK_IRON.mid); iron.addColorStop(1, HOOK_IRON.dark);
    ironOf.set(g2, iron);
  }
  return iron;
}
/** The soft drop shadow's two passes (screen down-right): offset per unit scale, alpha as a ready colour. */
const HOOK_SHADOW = [[2.6, 3.2, 0.16], [1.6, 2, 0.2]] as const;

/** The hook's pieces in hook-local units (the curve's centre at (cx, cy)), no shadow: what the sprite is painted from. */
function paintHookBody(g2: CanvasRenderingContext2D, P: HookPaths, back = false) {
  g2.lineCap = "round"; g2.lineJoin = "round";
  if (back) { // the Backhook's reverse barb: the same dark worn iron, under the shank
    g2.fillStyle = HOOK_IRON.mid; g2.fill(P.back);
    g2.strokeStyle = HOOK_IRON.edge; g2.lineWidth = 0.7; g2.stroke(P.backLit);
  }
  // shank and eye: secondary, thinner and darker than the curve
  g2.strokeStyle = "#2e2b28"; g2.lineWidth = 2.6; g2.stroke(P.shank);
  g2.lineWidth = 2.2; g2.stroke(P.eye);
  g2.strokeStyle = "rgba(120,113,104,.6)"; g2.lineWidth = 0.8; g2.stroke(P.eyeLit);
  // the curve: matte iron, darker toward the point
  g2.fillStyle = hookIron(g2); g2.fill(P.blade);
  // a soft lighter edge on the outside of the curve's upper part (facing the top-left light), clipped to the blade so it
  // ends where the blade ends (art-director r1: it ran past the blade as a floating arc)
  g2.save(); g2.clip(P.blade);
  g2.strokeStyle = HOOK_IRON.edge; g2.lineWidth = HOOK_EDGE.lw; g2.stroke(P.edge);
  g2.restore();
  // two faint scratches
  g2.strokeStyle = "rgba(160,152,140,.35)"; g2.lineWidth = 0.5; g2.stroke(P.scratch);
  g2.fillStyle = HOOK_IRON.dark; g2.fill(P.barb);
  g2.fillStyle = HOOK_IRON.blood; g2.fill(P.blood);
}
/** The drop shadow's shape (blade, shank, eye) in solid black: drawn twice at the shadow's alphas. */
function paintHookShadow(g2: CanvasRenderingContext2D, P: HookPaths, back = false) {
  g2.lineCap = "round"; g2.lineJoin = "round";
  g2.fillStyle = "#000"; g2.strokeStyle = "#000";
  if (back) g2.fill(P.back);
  g2.fill(P.blade); g2.lineWidth = 3; g2.stroke(P.shank); g2.lineWidth = 2.4; g2.stroke(P.eye);
}

/** The hook's box in hook-local units (outline, eye ring and strokes, a margin for smoothing). */
const HOOK_BOX = (() => {
  const pts = hookOutline(), m = 2.5;
  let x0 = HOOK_EYE.x - HOOK_EYE.r, x1 = -Infinity, y0 = -HOOK_EYE.r, y1 = HOOK_EYE.r;
  for (const [px, py] of [...pts, ...HOOK_BACK_BARB]) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
  return { x0: x0 - m, y0: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
})();

/** One pre-rendered hook at a pixel scale: the body and the shadow shape (verifier fix round 1: per-hook path fills,
 *  gradients and strokes cost 1.7-2.3 ms a frame for ~10 hooks at 4x; one drawImage each is a fraction of that). */
type HookSprite = { body: CanvasImageSource; shadow: CanvasImageSource };
const hookSprites = new Map<string, HookSprite>();
/** How many sprites were painted (tests: one per scale bucket, never per draw). */
export let hookSpriteBuilds = 0;
/** Pixel scales are bucketed in 1/12-octave steps (6%): a sprite drawn at up to 3% off its size looks the same. */
export const hookSpriteBucket = (px: number) => 2 ** (Math.round(Math.log2(Math.max(px, 1 / 64)) * 12) / 12);
function newCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
}
function hookSprite(q: number, back = false): HookSprite {
  const key = back ? `${q}b` : `${q}`;
  let sp = hookSprites.get(key);
  if (sp) return sp;
  hookSpriteBuilds++;
  if (hookSprites.size >= 24) hookSprites.clear(); // zooms and dpr changes: a handful of buckets at a time
  const P = hookPaths ??= buildHookPaths(), B = HOOK_BOX;
  const w = Math.max(1, Math.ceil(B.w * q)), h = Math.max(1, Math.ceil(B.h * q));
  const paint = (fn: (g: CanvasRenderingContext2D, P: HookPaths, back: boolean) => void) => {
    const c = newCanvas(w, h), g = c.getContext("2d") as CanvasRenderingContext2D;
    g.scale(q, q); g.translate(-B.x0, -B.y0); fn(g, P, back);
    return c;
  };
  sp = { body: paint(paintHookBody), shadow: paint(paintHookShadow) };
  hookSprites.set(key, sp);
  return sp;
}

/** The meat hook, sized to its hitbox (step 8): the curve's outer diameter is 2r and is centred on the hook's hit point;
 *  the shank and eye trail back toward the thrower (thinner, darker: not part of the hit test), about 3r eye to curve.
 *  Dark worn matte iron, blood only near the point, no outline: a soft drop shadow down-right separates it from
 *  water and grass. Points the way it flies (`a`). Drawn from a sprite painted once per pixel scale: two shadow passes
 *  and the body, one setTransform + drawImage each, no save/restore (verifier fix round 1). `M` = the context's
 *  transform (put back at the end), `k` = its pixels per world unit. */
export function drawMeatHook(g2: CanvasRenderingContext2D, x: number, y: number, a: number, r: number,
  M: DOMMatrix = g2.getTransform(), k = Math.hypot(M.a, M.b), back = false) {
  const s = hookScale(r), sp = hookSprite(hookSpriteBucket(s * k), back), B = HOOK_BOX, { cx, cy } = HOOK_CURVE;
  const bx = (B.x0 - cx) * s, by = (B.y0 - cy) * s, bw = B.w * s, bh = B.h * s, al = g2.globalAlpha;
  // each pass is one numeric setTransform (M x translate x rotate, composed here): translate/rotate/setTransform(M)
  // calls were most of the hooks' cost in the verifier's trace (fix round 1)
  const co = Math.cos(a), si = Math.sin(a), A = M.a * co + M.c * si, Bm = M.b * co + M.d * si, C = M.c * co - M.a * si, D = M.d * co - M.b * si;
  for (let i = 0; i < 3; i++) { // the soft drop shadow twice (screen down-right, so not rotated with the hook), the body
    const tx = i < 2 ? x + HOOK_SHADOW[i][0] * s : x, ty = i < 2 ? y + HOOK_SHADOW[i][1] * s : y;
    g2.globalAlpha = i < 2 ? al * HOOK_SHADOW[i][2] : al;
    g2.setTransform(A, Bm, C, D, M.a * tx + M.c * ty + M.e, M.b * tx + M.d * ty + M.f);
    g2.drawImage(i < 2 ? sp.shadow : sp.body, bx, by, bw, bh);
  }
  g2.setTransform(M.a, M.b, M.c, M.d, M.e, M.f);
}

/** Every flying hook whose head is near the view (`rect` = the visible world [x0, y0, x1, y1]; a hook reaches about 3r
 *  from its head, eye to curve, so a head farther than 3r outside draws nothing: HL5). */
export function drawMeatHooks(g2: CanvasRenderingContext2D, hooks: readonly { x: number; y: number; r: number; o: any; al?: number; bh?: number; hx?: number; hy?: number }[],
  angles: ReadonlyMap<any, number>, rect: readonly number[]) {
  let M: DOMMatrix | null = null, k = 1;
  for (const hk of hooks) {
    const al = hk.al ?? 1; // 3f round 2: an enemy head fading out at the fog's edge (0: not drawn)
    if (al <= 0.01 || !hookNearView(hk.x, hk.y, hk.r, rect)) continue;
    if (!M) { M = g2.getTransform(); k = Math.hypot(M.a, M.b); } // once a frame, only when a hook shows
    const x = hk.hx ?? hk.x, y = hk.hy ?? hk.y; // (hx, hy: the head seated on its drawn chain, art review round 1)
    if (al < 1) { g2.globalAlpha = al; drawMeatHook(g2, x, y, angles.get(hk.o) ?? 0, hk.r, M, k, !!hk.bh); g2.globalAlpha = 1; }
    else drawMeatHook(g2, x, y, angles.get(hk.o) ?? 0, hk.r, M, k, !!hk.bh); // bh: the Backhook's reverse barb
  }
}

/** Is a hook with its head at (x, y) and hitbox r within 3r of the view rect [x0, y0, x1, y1]? */
export function hookNearView(x: number, y: number, r: number, rect: readonly number[]): boolean {
  const m = 3 * r;
  return x >= rect[0] - m && x <= rect[2] + m && y >= rect[1] - m && y <= rect[3] + m;
}

/** Blood: eruptions that fly and land as splatter, which fades after a while. */
export class Blood {
  private bursts: { drops: Drop[]; t0: number }[] = [];
  private last = 0;
  erupt(x: number, y: number, dir: number, now: number, n = 28) { this.bursts.push({ drops: bloodBurst(x, y, dir, n), t0: now }); }
  draw(g2: CanvasRenderingContext2D, now: number) {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.bursts = this.bursts.filter((b) => now - b.t0 < 9000);
    for (const b of this.bursts) {
      stepDrops(b.drops, dt);
      const fade = Math.max(0, Math.min(1, (9000 - (now - b.t0)) / 3000));
      for (const d of b.drops) {
        g2.fillStyle = d.landed ? `rgba(110,8,8,${0.75 * fade})` : "rgba(185,12,12,.95)";
        g2.beginPath();
        if (d.landed) g2.ellipse(d.x, d.y, d.r * 1.3, d.r, Math.atan2(d.vy, d.vx), 0, Math.PI * 2);
        else g2.arc(d.x, d.y - d.h, d.r, 0, Math.PI * 2);
        g2.fill();
        if (!d.landed) { g2.fillStyle = "rgba(0,0,0,.25)"; g2.beginPath(); g2.arc(d.x, d.y, d.r * 0.8, 0, Math.PI * 2); g2.fill(); }
      }
    }
  }
}

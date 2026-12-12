// Chonk Sticks' look (owner: "all of the terrain is dev graphics. the grass should look good. the water should look
// good. the walls should look good. and the hook needs to be cool and scary looking ... a meat hook on a chain and when
// you hit someone with it, blood should erupt out of the target"). After the owner's Pudge Wars shots: sunlit grass,
// ragged mud banks, a deep violet-blue river, rocky outcrops. CC0 textures are the ice games' (public/art-textures/ice).
import { HOOK_CURVE, HOOK_EDGE, HOOK_EYE, HOOK_SWEEP, bloodBurst, hookHalfWidth, chainLinks, flowerSpots, hookScale, stepDrops, type Drop } from "./chonkArtLogic";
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
export function drawRiverBed(g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number]) {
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
export function drawRiverFlow(g2: CanvasRenderingContext2D, y0: number, y1: number, river: [number, number], now: number) {
  const [x0, x1] = river, rw = x1 - x0, mud = riverMud(rw), h = y1 - y0;
  g2.save();
  waterPath(g2, y0, y1, river);
  g2.clip();
  const n = Math.round(26 * (rw * h) / (120 * 900)), span = rw - 1.2 * mud;
  g2.lineWidth = 1.5;
  for (let i = 0; i < n; i++) { // glints drifting downstream
    const u = hash(i, 2), x = x0 + 0.6 * mud + u * span;
    const lane = 1 - Math.abs(u - 0.5) * 2; // 0 at the mud, 1 mid-channel
    const sp = 25 + 40 * lane + 10 * hash(i, 5); // u/s
    const y = y0 + (((now / 1000) * sp + hash(i, 1) * h * 1.3) % (h + 60)) - 30;
    g2.strokeStyle = `rgba(190,200,255,${0.12 + hash(i, 3) * 0.18})`;
    g2.beginPath(); g2.moveTo(x, y); g2.quadraticCurveTo(x + 6, y + 9, x + 2, y + 20 + hash(i, 4) * 14); g2.stroke();
  }
  g2.restore();
  g2.save();
  g2.lineCap = "round"; g2.lineJoin = "round";
  for (const side of [0, 1]) {
    const drift = ((now / 1000) * 6) % 400; // the foam creeps downstream
    for (const [ys, len, a, wd] of foamPieces(y0 - 400, y1, side ? 77 : 33)) {
      const pa = ys + drift; if (pa + len < y0 || pa > y1) continue;
      const wob = (y: number) => waterEdge(river, side, y) + (side ? -1 : 1) * (1.5 + Math.sin(now / 500 + y * 0.07) * 1.2);
      for (const [lw, al] of [[wd * 2.6, a * 0.35], [wd, a]]) { // a soft halo, then the bright core
        g2.strokeStyle = `rgba(232,238,255,${al})`; g2.lineWidth = lw;
        g2.beginPath(); g2.moveTo(wob(pa), pa);
        for (let y = pa + 4; y <= pa + len; y += 4) g2.lineTo(wob(y), y);
        g2.stroke();
      }
    }
  }
  g2.restore();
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

/** The chain colours (step 8, brief B): dark worn iron, a touch lighter than the hook so it reads over the river. */
export const CHAIN_IRON = { body: "#403c37", lit: "#5f5a53" };

/** The chain from the thrower to the hook: dark iron links, alternating flat and edge-on. */
export function drawChain(g2: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  for (const l of chainLinks(x0, y0, x1, y1, 9)) {
    g2.save(); g2.translate(l.x, l.y); g2.rotate(l.a);
    g2.strokeStyle = CHAIN_IRON.body; g2.lineWidth = 3.5;
    if (l.edge) { g2.beginPath(); g2.moveTo(-6, 0); g2.lineTo(6, 0); g2.stroke(); g2.strokeStyle = CHAIN_IRON.lit; g2.lineWidth = 1; g2.stroke(); }
    else { g2.beginPath(); g2.ellipse(0, 0, 6.5, 3.5, 0, 0, Math.PI * 2); g2.stroke(); g2.strokeStyle = CHAIN_IRON.lit; g2.lineWidth = 1; g2.stroke(); }
    g2.restore();
  }
}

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

/** The meat hook, sized to its hitbox (step 8): the curve's outer diameter is 2r and is centred on the hook's hit point;
 *  the shank and eye trail back toward the thrower (thinner, darker: not part of the hit test), about 3r eye to curve.
 *  Dark worn matte iron, blood only near the point, no outline: a soft drop shadow down-right separates it from
 *  water and grass. Points the way it flies (`a`). */
export function drawMeatHook(g2: CanvasRenderingContext2D, x: number, y: number, a: number, r: number) {
  const s = hookScale(r), { cx, cy, R } = HOOK_CURVE;
  const pts = hookOutline();
  const blade = () => { g2.beginPath(); pts.forEach(([px, py], k) => (k ? g2.lineTo(px, py) : g2.moveTo(px, py))); g2.closePath(); };
  const shank = () => { g2.beginPath(); g2.moveTo(HOOK_EYE.x + HOOK_EYE.r - 0.5, 0); g2.lineTo(cx + 0.5, cy - R); };
  g2.save(); g2.translate(x, y);
  for (const [dx, dy, al] of [[2.6, 3.2, 0.16], [1.6, 2, 0.2]] as const) { // the soft drop shadow (screen down-right)
    g2.save(); g2.translate(dx * s, dy * s); g2.rotate(a); g2.scale(s, s); g2.translate(-cx, -cy);
    g2.fillStyle = `rgba(0,0,0,${al})`; g2.strokeStyle = `rgba(0,0,0,${al})`; g2.lineCap = "round";
    blade(); g2.fill(); g2.lineWidth = 3; shank(); g2.stroke();
    g2.lineWidth = 2.4; g2.beginPath(); g2.arc(HOOK_EYE.x, 0, HOOK_EYE.r, 0, Math.PI * 2); g2.stroke();
    g2.restore();
  }
  g2.rotate(a); g2.scale(s, s); g2.translate(-cx, -cy); // the curve's centre on the hit point
  g2.lineCap = "round"; g2.lineJoin = "round";
  // shank and eye: secondary, thinner and darker than the curve
  g2.strokeStyle = "#2e2b28"; g2.lineWidth = 2.6; shank(); g2.stroke();
  g2.strokeStyle = "#2e2b28"; g2.lineWidth = 2.2; g2.beginPath(); g2.arc(HOOK_EYE.x, 0, HOOK_EYE.r, 0, Math.PI * 2); g2.stroke();
  g2.strokeStyle = "rgba(120,113,104,.6)"; g2.lineWidth = 0.8; g2.beginPath(); g2.arc(HOOK_EYE.x, 0, HOOK_EYE.r, -2.4, -0.7); g2.stroke();
  // the curve: matte iron, darker toward the point
  const iron = g2.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  iron.addColorStop(0, HOOK_IRON.light); iron.addColorStop(0.45, HOOK_IRON.mid); iron.addColorStop(1, HOOK_IRON.dark);
  g2.fillStyle = iron; blade(); g2.fill();
  // a soft lighter edge on the outside of the curve's upper part (facing the top-left light), clipped to the blade so it
  // ends where the blade ends (art-director r1: it ran past the blade as a floating arc)
  g2.save(); blade(); g2.clip();
  g2.strokeStyle = HOOK_IRON.edge; g2.lineWidth = HOOK_EDGE.lw;
  g2.beginPath(); g2.arc(cx, cy, HOOK_EDGE.rr, HOOK_EDGE.a0, HOOK_EDGE.a1); g2.stroke();
  g2.restore();
  // two faint scratches
  g2.strokeStyle = "rgba(160,152,140,.35)"; g2.lineWidth = 0.5;
  g2.beginPath(); g2.moveTo(cx + 2, cy - R - 1.2); g2.lineTo(cx + 5, cy - R - 0.4); g2.moveTo(cx + R + 1, cy - 2); g2.lineTo(cx + R + 1.6, cy + 1.5); g2.stroke();
  // the barb behind the point, raking backwards (iron)
  const tip = pts[HOOK_TIP_INDEX];
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = cx + Math.cos(th) * 8, by = cy + Math.sin(th) * 8;
  g2.fillStyle = HOOK_IRON.dark;
  g2.beginPath(); g2.moveTo(bx + 1.5, by - 1.5); g2.lineTo(bx - 6, by + 4.5); g2.lineTo(bx + 2.5, by + 1.5); g2.closePath(); g2.fill();
  // blood near the point only: a dark smear and a few drips
  g2.fillStyle = HOOK_IRON.blood;
  for (const [dx, dy, rr] of [[tip[0], tip[1] + 1.4, 1.3], [tip[0] + 0.5, tip[1] + 3.8, 0.9], [bx - 1.5, by + 2.5, 1.1]] as const) {
    g2.beginPath(); g2.arc(dx, dy, rr, 0, Math.PI * 2); g2.fill();
  }
  g2.restore();
}

/** hookOutline(18)'s tip: the last outer point. */
export const HOOK_TIP_INDEX = 18;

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

// Shroom World's ground damage and hazard tells on the 2D ground pass (brief docs/art/shroom-world.md step 10): holes,
// craters with scorch, ember cracks, and the in-world tells (an archer's falling shadow, a dragon's heat glow), all
// drawn from one code-drawn sprite atlas built once (no CC0 texture needed). Palette: the path's dark purple (#3a1552)
// and its glitter; embers orange-magenta; no grey-brown battlefield, no gore. No rings, strokes or dashes anywhere.
import { FRESH, heat, heatTell, KIND, markAlpha, shadowTell, type Mark, type MarkPool } from "./groundMarksLogic";

/** Atlas layout (px): 4 hole variants (32 px cells), 4 craters and 4 ember-crack overlays (256 px cells), glows (128). */
export const ATLAS = 1024;
const HOLE = 32, CR = 256, GL = 128;
const holeCell = (v: number) => [v * HOLE, 0] as const;
const craterCell = (v: number) => [v * CR, 256] as const;
const emberCell = (v: number) => [v * CR, 512] as const;
const GLOW = { heat: [0, 768], shadow: [GL, 768], flash: [2 * GL, 768], smoke: [3 * GL, 768] } as const;
/** A hole's sprite is this much wider than the hole (its lip of kicked-up grit). */
const HOLE_LIP = 2.4;

type Ctx = CanvasRenderingContext2D;

function rand(seed: number) { // small deterministic generator, so the art is the same every load
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** An irregular closed blob (radius r +- jitter) as a path. */
function blob(g: Ctx, cx: number, cy: number, r: number, jitter: number, rnd: () => number, n = 18) {
  g.beginPath();
  const ph = rnd() * 6;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + jitter * (Math.sin(a * 3 + ph) * 0.5 + (rnd() - 0.5));
    const x = cx + Math.cos(a) * r * k, y = cy + Math.sin(a) * r * k * 0.96;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

function drawHole(g: Ctx, ox: number, oy: number, rnd: () => number) {
  const c = HOLE / 2, r = HOLE / (2 * HOLE_LIP);
  for (let k = 0; k < 26; k++) { // the lip: grit kicked out of the path, lighter purple specks, a few glitter
    const a = rnd() * Math.PI * 2, d = r * (1.05 + rnd() * 1.1);
    g.fillStyle = k % 7 === 0 ? "rgba(255,140,255,.55)" : `rgba(${110 + rnd() * 40 | 0},${50 + rnd() * 25 | 0},${150 + rnd() * 40 | 0},${0.35 + rnd() * 0.4})`;
    const s = 0.8 + rnd() * 1.3;
    g.fillRect(ox + c + Math.cos(a) * d - s / 2, oy + c + Math.sin(a) * d * 0.9 - s / 2, s, s);
  }
  const grad = g.createRadialGradient(ox + c, oy + c + r * 0.15, 0, ox + c, oy + c, r * 1.25);
  grad.addColorStop(0, "rgba(6,1,10,1)"); grad.addColorStop(0.55, "rgba(14,3,22,.95)"); grad.addColorStop(1, "rgba(40,12,58,0)");
  g.fillStyle = grad; blob(g, ox + c, oy + c, r * 1.15, 0.25, rnd, 10); g.fill();
}

/** An irregular outline: radius factor by angle (lobes plus noise), the same for a crater's bowl, rim and scorch. */
function outline(rnd: () => number) {
  const p1 = rnd() * 6, p2 = rnd() * 6, p3 = rnd() * 6, a2 = 0.12 + rnd() * 0.12, a3 = 0.08 + rnd() * 0.1;
  return (a: number) => 1 + a2 * Math.sin(2 * a + p1) + a3 * Math.sin(3 * a + p2) + 0.07 * Math.sin(7 * a + p3);
}

function shape(g: Ctx, cx: number, cy: number, r: number, f: (a: number) => number, rnd: () => number, jitter = 0.05, n = 40) {
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, k = f(a) * (1 + (rnd() - 0.5) * jitter);
    if (i === 0) g.moveTo(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k); else g.lineTo(cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k);
  }
  g.closePath();
}

function soft(g: Ctx, x: number, y: number, r: number, col: string, a: number) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, `rgba(${col},${a})`); grad.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = grad; g.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function drawCrater(g: Ctx, ox: number, oy: number, rnd: () => number) {
  const c = CR / 2, R = CR / 2 - 4; // R = the scorch's reach (1.2 x the blast radius); the bowl is half of it
  const cx = ox + c, cy = oy + c, f = outline(rnd);
  g.save(); g.beginPath(); g.rect(ox, oy, CR, CR); g.clip();
  // the scorch: soot blotches thrown out unevenly (more along the outline's lobes), charcoal with a purple undertone
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2, d = R * f(a) * Math.pow(rnd(), 0.7) * 0.78;
    soft(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, R * (0.1 + rnd() * 0.2), "18,5,28", 0.22 + rnd() * 0.2);
  }
  for (let k = 0; k < 14; k++) { // soot streaks reaching out, some long
    const a = rnd() * Math.PI * 2, len = R * f(a) * (0.6 + rnd() * 0.4), wdt = 0.04 + rnd() * 0.08;
    const grad = g.createRadialGradient(cx, cy, R * 0.35, cx, cy, len);
    grad.addColorStop(0, "rgba(16,4,26,.5)"); grad.addColorStop(1, "rgba(16,4,26,0)");
    g.fillStyle = grad; g.beginPath();
    g.moveTo(cx + Math.cos(a - wdt) * R * 0.35, cy + Math.sin(a - wdt) * R * 0.35);
    g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    g.lineTo(cx + Math.cos(a + wdt) * R * 0.35, cy + Math.sin(a + wdt) * R * 0.35);
    g.closePath(); g.fill();
  }
  // the bowl: shallow, its far (upper) wall in shadow, its near wall catching a little light
  const b = R * 0.5;
  const bowl = g.createLinearGradient(cx, cy - b, cx, cy + b);
  bowl.addColorStop(0, "rgba(4,1,8,.97)"); bowl.addColorStop(0.6, "rgba(15,4,22,.95)"); bowl.addColorStop(1, "rgba(44,16,60,.9)");
  g.fillStyle = bowl; shape(g, cx, cy, b, f, rnd, 0.12); g.fill();
  // the raised rim, broken: clumps of churned path in a few arcs (not all round), lit on top; ejecta further out
  const arcs = Array.from({ length: 3 + (rnd() * 2 | 0) }, () => [rnd() * Math.PI * 2, 0.5 + rnd() * 0.9] as const);
  for (let k = 0; k < 70; k++) {
    const [a0, span] = arcs[k % arcs.length], a = a0 + (rnd() - 0.5) * span;
    const d = b * f(a) * (0.92 + rnd() * 0.28), s = 1.5 + rnd() * rnd() * 7;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    g.fillStyle = `rgba(${52 + rnd() * 34 | 0},${20 + rnd() * 16 | 0},${76 + rnd() * 36 | 0},.95)`;
    blob(g, x, y, s, 0.45, rnd, 6); g.fill();
    g.fillStyle = "rgba(140,84,190,.5)";
    g.fillRect(x - s * 0.5, y - s * 0.8, s, Math.max(0.8, s * 0.3));
  }
  for (let k = 0; k < 26; k++) { // ejecta: small clumps flung past the rim
    const a = rnd() * Math.PI * 2, d = b * f(a) * (1.25 + rnd() * 0.8), s = 1 + rnd() * 2.5;
    g.fillStyle = `rgba(${46 + rnd() * 30 | 0},${18 + rnd() * 12 | 0},${66 + rnd() * 30 | 0},.85)`;
    blob(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, s, 0.5, rnd, 5); g.fill();
  }
  for (let k = 0; k < 34; k++) { // path glitter thrown into the rim and ejecta (the charred centre doesn't glitter)
    const a = rnd() * Math.PI * 2, d = b * f(a) * (0.95 + rnd() * 0.9);
    g.fillStyle = k % 3 ? "rgba(170,80,230,.75)" : "rgba(255,140,255,.8)";
    g.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.6, 1.6);
  }
  g.restore();
}

function drawEmbers(g: Ctx, ox: number, oy: number, rnd: () => number) {
  const c = CR / 2, b = (CR / 2 - 4) * 0.5, cx = ox + c, cy = oy + c, f = outline(rnd);
  g.save(); g.beginPath(); g.rect(ox, oy, CR, CR); g.clip();
  for (let k = 0; k < 10; k++) { // a hot, uneven bed in the bowl
    const a = rnd() * Math.PI * 2, d = b * f(a) * rnd() * 0.6;
    soft(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, b * (0.3 + rnd() * 0.3), k % 3 ? "255,120,40" : "255,60,150", 0.35 + rnd() * 0.25);
  }
  soft(g, cx, cy, b * 0.35, "255,210,120", 0.6);
  g.lineCap = "round"; g.lineJoin = "round";
  for (let k = 0; k < 7; k++) { // glowing cracks, jagged and branching, out of the bowl into the scorch
    const pts: [number, number][] = [];
    let x = cx + (rnd() - 0.5) * b * 0.4, y = cy + (rnd() - 0.5) * b * 0.4, a = rnd() * Math.PI * 2;
    const steps = 4 + (rnd() * 5 | 0);
    pts.push([x, y]);
    for (let s = 0; s < steps; s++) { x += Math.cos(a) * b * (0.15 + rnd() * 0.15); y += Math.sin(a) * b * (0.15 + rnd() * 0.15); a += (rnd() - 0.5) * 1.2; pts.push([x, y]); }
    for (const [w, col] of [[6, "rgba(255,70,140,.28)"], [3.2, "rgba(255,120,50,.7)"], [1.3, "rgba(255,225,150,.95)"]] as const) {
      g.strokeStyle = col; g.lineWidth = w;
      g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
    }
  }
  g.restore();
}

function drawGlow(g: Ctx, ox: number, oy: number, stops: [number, string][]) {
  const c = GL / 2;
  const grad = g.createRadialGradient(ox + c, oy + c, 0, ox + c, oy + c, c);
  for (const [k, col] of stops) grad.addColorStop(k, col);
  g.fillStyle = grad; g.fillRect(ox, oy, GL, GL);
}

/** Builds the atlas once (warm-up); `make` gives a canvas (document's, or a test's). */
export function buildAtlas(make: (w: number, h: number) => HTMLCanvasElement = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h })) {
  const cv = make(ATLAS, ATLAS);
  const g = cv.getContext("2d")!;
  const rnd = rand(1208);
  for (let v = 0; v < 4; v++) { drawHole(g, ...holeCell(v), rnd); drawCrater(g, ...craterCell(v), rnd); drawEmbers(g, ...emberCell(v), rnd); }
  g.save(); g.beginPath(); g.rect(GLOW.heat[0], GLOW.heat[1], GL, GL); g.clip(); // heat: an uneven glow, hot core
  for (let k = 0; k < 16; k++) {
    const a = rnd() * Math.PI * 2, d = GL * 0.26 * Math.sqrt(rnd());
    soft(g, GLOW.heat[0] + GL / 2 + Math.cos(a) * d, GLOW.heat[1] + GL / 2 + Math.sin(a) * d, GL * (0.16 + rnd() * 0.12), k % 3 ? "255,110,40" : "255,50,150", 0.45);
  }
  soft(g, GLOW.heat[0] + GL / 2, GLOW.heat[1] + GL / 2, GL * 0.3, "255,200,110", 0.7);
  g.restore();
  drawGlow(g, ...GLOW.shadow, [[0, "rgba(8,2,14,.75)"], [0.5, "rgba(8,2,14,.5)"], [1, "rgba(8,2,14,0)"]]);
  drawGlow(g, ...GLOW.flash, [[0, "rgba(255,245,210,1)"], [0.35, "rgba(255,214,138,.7)"], [1, "rgba(255,180,90,0)"]]);
  drawGlow(g, ...GLOW.smoke, [[0, "rgba(150,118,170,.42)"], [0.6, "rgba(120,92,140,.18)"], [1, "rgba(110,84,130,0)"]]);
  return cv;
}

/** Draws a sprite cell centred on x, y at `size` world units across, turned by `rot`. */
function stamp(g: Ctx, atlas: CanvasImageSource, sx: number, sy: number, sw: number, x: number, y: number, size: number, rot: number) {
  if (rot) { g.translate(x, y); g.rotate(rot); g.drawImage(atlas, sx, sy, sw, sw, -size / 2, -size / 2, size, size); g.rotate(-rot); g.translate(-x, -y); }
  else g.drawImage(atlas, sx, sy, sw, sw, x - size / 2, y - size / 2, size, size);
}

/** Rising embers (orange-magenta specks) and smoke wisps over a hot spot of radius r; k 0..1 how hot. */
function fire(g: Ctx, atlas: CanvasImageSource, x: number, y: number, r: number, k: number, now: number, seed: number) {
  if (k <= 0) return;
  for (let i = 0; i < 3; i++) { // smoke wisps rising and spreading
    const p = ((now / 2200) + i / 3 + seed * 0.13) % 1;
    const ox = Math.sin(seed * 3.1 + i * 2.2 + p * 2) * r * 0.35;
    g.globalAlpha = k * (1 - p) * 0.8;
    stamp(g, atlas, GLOW.smoke[0], GLOW.smoke[1], GL, x + ox, y - p * r * 1.4, r * (0.5 + p * 0.7), 0);
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 7; i++) { // embers drifting up
    const p = ((now / 1300) + i * 0.37 + seed * 0.29) % 1;
    const ox = Math.cos(seed * 1.7 + i * 2.4) * r * 0.55 * (1 - p * 0.3);
    const fl = 0.6 + 0.4 * Math.sin(now / 70 + i * 5);
    g.fillStyle = i % 2 ? `rgba(255,150,60,${k * (1 - p) * fl})` : `rgba(255,70,170,${k * (1 - p) * fl})`;
    g.fillRect(x + ox, y - p * r * 1.2, 1.6, 1.6);
  }
}

/** The ground pass (right after the path, clipped to it): holes, craters with their scorch, fresh craters' glowing
 *  cracks. `arrows2d`: also draw stuck arrows flat (only until the 3D layer is up). `view` culls ([x0, y0, x1, y1]). */
export function drawMarks(g: Ctx, atlas: CanvasImageSource, pool: MarkPool, now: number, view: readonly number[], arrows2d: boolean) {
  const pad = 80;
  for (const m of pool.marks) {
    if (!m.live || m.x < view[0] - pad || m.x > view[2] + pad || m.y < view[1] - pad || m.y > view[3] + pad) continue;
    const a = markAlpha(m, now);
    if (a <= 0) continue;
    g.globalAlpha = a;
    if (m.kind === KIND.hole) stamp(g, atlas, ...holeCell(m.v), HOLE, m.x, m.y, m.size * HOLE_LIP, m.rot);
    else if (m.kind === KIND.crater) stamp(g, atlas, ...craterCell(m.v), CR, m.x, m.y, m.size * 2 * (CR / (CR - 8)), m.rot);
    else if (arrows2d) flatArrow(g, m);
  }
  g.globalCompositeOperation = "lighter";
  for (const m of pool.marks) { // the glowing cracks of fresh craters, cooling
    if (!m.live || m.kind !== KIND.crater) continue;
    const k = heat(m, now);
    if (k <= 0) continue;
    g.globalAlpha = k * (0.75 + 0.25 * Math.sin(now / 90 + m.seq));
    stamp(g, atlas, ...emberCell(m.v), CR, m.x, m.y, m.size * 2 * (CR / (CR - 8)), m.rot);
  }
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
}

/** Over the ground (not clipped to the path: it rises): smoke wisps and embers from fresh craters and from the spots
 *  a dragon is heating. */
export function drawFires(g: Ctx, atlas: CanvasImageSource, pool: MarkPool, en: any[], now: number) {
  for (const m of pool.marks) if (m.live && m.kind === KIND.crater && now - m.born < FRESH + 1500)
    fire(g, atlas, m.x, m.y, m.size * 0.5, Math.min(1, 1.5 * (1 - (now - m.born) / (FRESH + 1500))), now, m.seq);
  for (let i = 0; i < en.length; i++) {
    const e = en[i];
    if (e.k === "boom" && e.h && e.by === "fire-dragon") { const k = heatTell(e.fz ?? 0, !!e.bl); fire(g, atlas, e.h[0], e.h[1], e.r * (0.4 + 0.6 * k), k, now, i); }
  }
}

/** A stuck arrow as a 2D stroke (only while the 3D layer isn't up). */
function flatArrow(g: Ctx, m: Mark) {
  const len = m.size * (1 - m.bury) * Math.cos(m.tilt), up = m.size * (1 - m.bury) * Math.sin(m.tilt);
  const bx = m.x - Math.cos(m.ang) * len, by = m.y - Math.sin(m.ang) * len - up;
  g.strokeStyle = "#a07a4e"; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(bx, by); g.stroke();
  g.fillStyle = "#8a7a66"; g.fillRect(bx - 1.5, by - 1.5, 3, 3); // the drab feather tuft (step 8: no red)
}

/** The tells on the ground before impact (no UI shapes): an archer's soft falling shadow over the last part of its
 *  fuse, a dragon's heat glow spreading to the blast radius (its smoke and embers: drawFires). `en`: the snapshot's hazards. */
export function drawTells(g: Ctx, atlas: CanvasImageSource, en: any[], now: number) {
  for (let i = 0; i < en.length; i++) {
    const e = en[i];
    if (e.k !== "boom" || !e.h) continue;
    const [x, y] = e.h;
    if (e.by === "fire-dragon") {
      const k = heatTell(e.fz ?? 0, !!e.bl);
      if (k <= 0) continue;
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, 0.25 + 0.75 * k) * (0.85 + 0.15 * Math.sin(now / 110 + i));
      stamp(g, atlas, GLOW.heat[0], GLOW.heat[1], GL, x, y, 2 * e.r * (0.35 + 0.65 * k) * 1.1, 0);
      if (k > 0.4) { g.globalAlpha = (k - 0.4) / 0.6; stamp(g, atlas, GLOW.heat[0], GLOW.heat[1], GL, x, y, 2 * e.r * 0.8 * k, 1.3); } // hotter
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
    } else {
      const k = shadowTell(e.fz ?? 0, !!e.bl);
      if (k <= 0) continue;
      g.globalAlpha = 0.35 + 0.65 * k;
      stamp(g, atlas, GLOW.shadow[0], GLOW.shadow[1], GL, x, y, 2 * e.r * (0.45 + 0.55 * k), 0);
      g.globalAlpha = 1;
    }
  }
}

/** A soft flash (a release at the bow, the spark where an arrow hits): the atlas's glow, never a drawn circle. */
export function drawFlash(g: Ctx, atlas: CanvasImageSource, x: number, y: number, size: number, alpha: number) {
  if (alpha <= 0) return;
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = Math.min(1, alpha);
  stamp(g, atlas, GLOW.flash[0], GLOW.flash[1], GL, x, y, size, 0);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
}

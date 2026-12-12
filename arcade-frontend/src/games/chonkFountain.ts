// Chonk Sticks' river fountain in the game (inventory plan step 3b, docs/art/chonk-sticks.md): the baked stone sprite
// (tools/fountain-bake) plus a light animated overlay (the water round it and in it), and the hook-bounce / grapple-bite
// effects. Numbers and particle starts are in chonkFountainLogic.ts. Built behind BANK_SWITCH.rockless (live in step 4).
// Draw order each frame: water() under the sprite (the stone hides the rings and the bow wave behind it), sprite(),
// top() (spout, basin water, overflow), then FountainFx.draw() after the hooks.
import { drawMeatHook } from "./chonkArt";
import {
  BASIN, FOUNTAIN_R, RIM_H, TAN, WAKE_LEN, biteBurst, bitAt, bowWidth, contactPoint, fountainPlace, ripple, sparkBurst,
  spoutArc, wakePoint, type Bit,
} from "./chonkFountainLogic";

const SPRITE = "/sprites/chonk-sticks/fountain.png";
let sprite: HTMLImageElement | null = null;
const FOAM = "232,238,255", GLINT = "190,200,255"; // the river's foam and glint (chonkArt drawRiverFlow)
const hsh = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

let puffC: HTMLCanvasElement | null = null;
let sheetGrad: CanvasGradient | null = null, sheetAt = NaN;
/** A soft foam puff (white, feathered): foam is drawn from many of these, never from hard strokes or dashes. */
function puff(): HTMLCanvasElement {
  if (puffC) return puffC;
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d")!, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, `rgba(${FOAM},1)`); gr.addColorStop(0.45, `rgba(${FOAM},.55)`); gr.addColorStop(1, `rgba(${FOAM},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return (puffC = c);
}
const blot = (g2: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) => {
  if (a <= 0.004) return;
  g2.globalAlpha = Math.min(1, a); g2.drawImage(puff(), x - r, y - r, 2 * r, 2 * r);
};

/** The water round the stone, drawn before the sprite: slow broken ripple rings drifting downstream, the bow wave
 *  hugging the upstream half, the soft foam V wake and white water below the overflow, a wet contact line at the
 *  waterline, glints sliding past. Foam is soft puffs (the river's foam colour), moving with the current. */
export function drawFountainWater(g2: CanvasRenderingContext2D, fx: number, fy: number, now: number) {
  const t = now / 1000;
  g2.save();
  g2.lineCap = "round";
  // ripple rings: broken arcs, faint, out of step (several alive at once: no loop is seen)
  const i0 = Math.floor(t / 1.3) - 3;
  g2.lineWidth = 1.1; g2.strokeStyle = `rgb(${FOAM})`;
  for (let i = i0; i <= i0 + 4; i++) {
    const r = ripple(t, i);
    if (!r) continue;
    g2.globalAlpha = 0.75 * r.a;
    g2.beginPath();
    for (let k = 0; k < 4; k++) {
      const a0 = hsh(i, k + 1) * 6.283 + k * 1.571, len = 0.5 + 0.7 * hsh(i, k + 5);
      const rr = r.r + (hsh(i, k + 9) - 0.5) * 2, cy = fy + r.dy * 0.5;
      g2.moveTo(fx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr); g2.arc(fx, cy, rr, a0, a0 + len);
    }
    g2.stroke();
  }
  g2.globalAlpha = 1;
  // the wet dark contact line and a thin wobbling foam line at the waterline
  g2.strokeStyle = "rgba(10,14,32,.3)"; g2.lineWidth = 3.5;
  g2.beginPath(); g2.arc(fx, fy, FOUNTAIN_R + 1.2, 0, Math.PI * 2); g2.stroke();
  g2.strokeStyle = `rgba(${FOAM},.4)`; g2.lineWidth = 1.1;
  g2.beginPath();
  for (let k = 0; k <= 40; k++) {
    const a = (k / 40) * Math.PI * 2, r = FOUNTAIN_R + 2.5 + 1 * Math.sin(a * 5 + t * 2.3) + 0.7 * Math.sin(a * 9 - t * 3.1);
    k ? g2.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r) : g2.moveTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r);
  }
  g2.stroke();
  // the bow wave: foam piled against the upstream half, thick head-on, thinning round the flanks, churning
  for (let k = 0; k < 16; k++) {
    const a = -Math.PI + (k + 0.5) * (Math.PI / 16) + 0.03 * Math.sin(t * 1.9 + k), up = Math.max(0, -Math.sin(a));
    const w = bowWidth(a), r = FOUNTAIN_R + 3 + w * (0.5 + 0.25 * Math.sin(t * 2.7 + k * 1.3));
    blot(g2, fx + Math.cos(a) * r, fy + Math.sin(a) * r, 3.5 + w * 1.1, 0.18 + 0.32 * up);
  }
  // the V wake: soft foam puffs carried down each arm, spreading and thinning with distance, never in step
  for (const s of [-1, 1]) {
    for (let k = 0; k < 14; k++) {
      const u = (((t * (0.26 + 0.05 * hsh(k, s + 2)) + hsh(k, s + 7)) % 1) + 1) % 1;
      const [x, y] = wakePoint(fx, fy, s, u), wob = (hsh(k, s + 4) - 0.5) * (3 + 10 * u) + Math.sin(t * 1.4 + k * 2.3) * 1.5;
      blot(g2, x + wob * s, y + (hsh(k, 19) - 0.5) * 6, 3.5 + 8 * u, 0.32 * (1 - u) ** 1.3 * (0.6 + 0.4 * hsh(k, s + 11)));
    }
  }
  // white water below the overflow: puffs born at the lip's foot, drifting off downstream and fanning out
  for (let k = 0; k < 12; k++) {
    const life = 2.4 + 1.4 * hsh(k, 9), u = (((t + hsh(k, 7) * life) / life) % 1 + 1) % 1;
    const x = fx + (hsh(k, 11) - 0.5) * 18 * (1 + u * 2.2) + Math.sin(t * 1.3 + k) * 2, y = fy + FOUNTAIN_R + 1 + u * WAKE_LEN * 0.5;
    blot(g2, x, y, 4 + 8 * u, 0.4 * (1 - u) ** 1.5);
  }
  g2.globalAlpha = 1;
  // glints sliding past
  g2.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) {
    const sp = 32 + 18 * hsh(k, 13), y = fy - 70 + ((t * sp + hsh(k, 14) * 200) % 220), side = k % 2 ? 1 : -1;
    const x = fx + side * (FOUNTAIN_R + 10 + 30 * hsh(k, 15)) * (y > fy ? 1 + (y - fy) / 260 : 1);
    g2.strokeStyle = `rgba(${GLINT},${0.25 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - fy + 70) / 220)))})`;
    g2.beginPath(); g2.moveTo(x, y); g2.quadraticCurveTo(x + 4, y + 6, x + 1, y + 14); g2.stroke();
  }
  g2.restore();
}

/** The baked stone (once loaded; nothing until then: the water round it still shows where it is). */
export function drawFountainSprite(g2: CanvasRenderingContext2D, fx: number, fy: number) {
  if (!sprite) { sprite = new Image(); sprite.src = SPRITE; }
  if (!sprite.complete || !sprite.naturalWidth) return;
  const [x, y, w, h] = fountainPlace(fx, fy);
  g2.drawImage(sprite, x, y, w, h);
}

/** Over the sprite: rings where the spout lands and a slow glint on the basin water, the spout stream, the thin
 *  glinting overflow strands down the downstream lip. */
export function drawFountainTop(g2: CanvasRenderingContext2D, fx: number, fy: number, now: number) {
  const t = now / 1000, wy = fy - BASIN.water * TAN, rIn = BASIN.rTop - BASIN.wall;
  g2.save();
  // the basin's visible water: inside the far wall's circle and below the near rim
  g2.beginPath(); g2.arc(fx, wy, rIn, 0, Math.PI * 2); g2.clip();
  g2.beginPath(); g2.arc(fx, fy - RIM_H * TAN, rIn + 0.5, 0, Math.PI * 2); g2.clip();
  const [lx, ly] = spoutArc(fx, fy).at(-1)!;
  for (let k = 0; k < 3; k++) { // rings from the spout's splash, spreading over the basin
    const u = ((t / 1.15 + k / 3 + 0.05 * Math.sin(t * 0.7 + k)) % 1);
    g2.strokeStyle = `rgba(${FOAM},${0.28 * (1 - u)})`; g2.lineWidth = 0.9;
    g2.beginPath(); g2.arc(lx, ly, 2 + u * 24, 0, Math.PI * 2); g2.stroke();
  }
  const gx = fx - 10 + 6 * Math.sin(t * 0.7), gy = wy - 8 + 4 * Math.sin(t * 0.53 + 1); // sky glint, drifting
  blot(g2, gx, gy, 16, 0.16); g2.globalAlpha = 1;
  g2.restore();
  // the spout: a thin stream, thicker at the mouth and thinning as it falls, light running down it, drops shaken off
  // it and a little splash crown where it lands
  const pts = spoutArc(fx, fy, 8);
  g2.save();
  g2.lineCap = "round";
  for (let k = 0; k < pts.length - 1; k++) {
    const u = k / (pts.length - 1), [x0, y0] = pts[k], [x1, y1] = pts[k + 1], wob = Math.sin(t * 9 + k * 1.7) * 0.25;
    g2.strokeStyle = `rgba(175,192,240,${0.6 - 0.25 * u})`; g2.lineWidth = 2.6 - 1.3 * u;
    g2.beginPath(); g2.moveTo(x0 + wob, y0); g2.lineTo(x1 + wob, y1); g2.stroke();
    const glint = 0.5 + 0.5 * Math.sin(t * 14 - k * 1.9 + Math.sin(t * 3.1));
    g2.strokeStyle = `rgba(${FOAM},${0.35 + 0.55 * glint * (1 - 0.4 * u)})`; g2.lineWidth = 0.8;
    g2.beginPath(); g2.moveTo(x0 + wob, y0); g2.lineTo(x1 + wob, y1); g2.stroke();
  }
  for (let k = 0; k < 4; k++) {
    const u = (t * 1.9 + k / 4 + 0.13 * Math.sin(t + k)) % 1, j = Math.min(pts.length - 1, Math.floor((0.35 + 0.65 * u) * pts.length));
    const [x, y] = pts[j];
    g2.fillStyle = `rgba(${FOAM},${0.6 * (1 - u)})`; g2.beginPath(); g2.arc(x + (hsh(k, 5) - 0.5) * 6 * u, y + 1.5 * u, 0.7, 0, Math.PI * 2); g2.fill();
    const v = (t * 2.6 + k / 4 + 0.2 * hsh(k, 8)) % 1, a = hsh(k, 6) * 6.28 + Math.floor(t * 2.6) * 2.1;
    g2.beginPath(); g2.arc(lx + Math.cos(a) * 4 * v, ly + Math.sin(a) * 2.5 * v - 5 * v * (1 - v), 0.65, 0, Math.PI * 2);
    g2.fillStyle = `rgba(${FOAM},${0.7 * (1 - v)})`; g2.fill();
  }
  // the overflow: a few thin strands of water over the notch and down the lip's face, light sliding down them
  const top = fy + 42 - (RIM_H - 3.5) * TAN, bot = fy + FOUNTAIN_R;
  for (let k = 0; k < 4; k++) {
    const x0 = fx + (k - 1.5) * 2.6 + (hsh(k, 21) - 0.5) * 1.4;
    if (!sheetGrad || sheetAt !== top) { sheetGrad = g2.createLinearGradient(0, top, 0, bot); sheetAt = top;
      sheetGrad.addColorStop(0, "rgba(205,218,255,.4)"); sheetGrad.addColorStop(1, "rgba(205,218,255,.08)"); }
    g2.globalAlpha = 0.8 + 0.25 * hsh(k, 22); g2.strokeStyle = sheetGrad; g2.lineWidth = 1.1 + 0.8 * hsh(k, 23);
    g2.beginPath(); g2.moveTo(x0, top);
    for (let j = 1; j <= 6; j++) { const y = top + ((bot - top) * j) / 6; g2.lineTo(x0 + Math.sin(t * 5 + j * 1.3 + k) * 0.35 + (x0 - fx) * 0.08 * j / 6, y); }
    g2.stroke();
    const u = (t * (1.1 + 0.3 * hsh(k, 24)) + hsh(k, 25)) % 1, y = top + (bot - top) * u;
    g2.globalAlpha = 1; g2.strokeStyle = `rgba(${FOAM},${0.75 * Math.sin(Math.PI * u)})`; g2.lineWidth = 0.9;
    g2.beginPath(); g2.moveTo(x0, y); g2.lineTo(x0, y + 3); g2.stroke();
  }
  g2.restore();
}

/** The last frame's fountain cost (ms; water + sprite + top), for the CTO budget check (tools/fountain-review). */
export const fountainCost = { ms: 0, water: 0, sprite: 0, top: 0 };
/** The whole fountain in its order: the water round it, the stone, the water on and over it. */
export function drawFountain(g2: CanvasRenderingContext2D, fx: number, fy: number, now: number) {
  const t0 = performance.now();
  drawFountainWater(g2, fx, fy, now);
  const t1 = performance.now();
  drawFountainSprite(g2, fx, fy);
  const t2 = performance.now();
  drawFountainTop(g2, fx, fy, now);
  const t3 = performance.now();
  fountainCost.ms = t3 - t0; fountainCost.water = t1 - t0; fountainCost.sprite = t2 - t1; fountainCost.top = t3 - t2;
}

// ---------------------------------------------------------------- bounce sparks and grapple bites

type Live = Bit & { t0: number; on: boolean };
type Lodged = { x: number; y: number; a: number; r: number; o: string; from: number; until: number; on: boolean };

/** The hits on the stone: sparks, chips, droplets and dust from one pooled list (cap 64, no allocation once grown), and
 *  the grapple hooks lodged on the rim until their pull ends. */
export class FountainFx {
  private bits: Live[] = [];
  private lodged: Lodged[] = [];
  private seed = 1;
  constructor(private fx = 0, private fy = 0) {}

  /** Where the fountain is (the map's river middle). */
  at(fx: number, fy: number) { this.fx = fx; this.fy = fy; }

  private add(list: Bit[], now: number) {
    for (const b of list) {
      let slot = this.bits.find((x) => !x.on);
      if (!slot) { if (this.bits.length >= 64) slot = this.bits.reduce((a, x) => (x.t0 < a.t0 ? x : a)); else this.bits.push((slot = { ...b, t0: now, on: true })); }
      Object.assign(slot, b, { t0: now, on: true });
    }
  }

  /** A hook bounced off the stone: centre (hx, hy) at the touch, flying off along (dx, dy). `now`: when the burst starts
   *  (the caller passes the event's arrival plus the draw delay, so the sparks fly when the drawn hook touches). */
  spark(hx: number, hy: number, dx: number, dy: number, now: number) {
    const [cx, cy] = contactPoint(hx, hy, this.fx, this.fy), l = Math.hypot(hx - this.fx, hy - this.fy) || 1;
    this.add(sparkBurst(cx, cy, dx, dy, (hx - this.fx) / l, (hy - this.fy) / l, this.seed++), now);
  }

  /** A grapple of owner `o` bit the rim: dust and chips at the touch, the hook lodged on the rim for `secs` (the pull). */
  bite(hx: number, hy: number, r: number, secs: number, o: string, now: number) {
    const l = Math.hypot(hx - this.fx, hy - this.fy) || 1, nx = (hx - this.fx) / l, ny = (hy - this.fy) / l;
    const [cx, cy] = contactPoint(hx, hy, this.fx, this.fy);
    this.add(biteBurst(cx, cy, nx, ny, this.seed++), now);
    const rr = BASIN.rTop - 2, lod = this.lodged.find((x) => !x.on) ?? (this.lodged[this.lodged.length] = { x: 0, y: 0, a: 0, r: 0, o: "", from: 0, until: 0, on: false });
    // on the rim top, its point bitten into the stone: flying inward (toward the centre)
    Object.assign(lod, { x: this.fx + nx * rr, y: this.fy + ny * rr - (RIM_H - 2) * TAN, a: Math.atan2(-ny, -nx), r, o, from: now, until: now + secs * 1000, on: true });
  }

  /** The lodged hooks (their chains run to these points) still holding. */
  holds(now: number): readonly Lodged[] { return this.lodged.filter((l) => l.on && now >= l.from && now < l.until); }

  draw(g2: CanvasRenderingContext2D, now: number) {
    for (const l of this.lodged) {
      if (!l.on) continue;
      if (now >= l.until) { l.on = false; continue; }
      if (now < l.from) continue;
      drawMeatHook(g2, l.x, l.y, l.a, l.r);
    }
    g2.save();
    g2.lineCap = "round";
    for (const b of this.bits) {
      if (!b.on || now < b.t0) continue; // (not yet: hits are stamped when the drawn hook gets there)
      const t = (now - b.t0) / 1000, p = bitAt(b, t);
      if (p.left <= 0) { b.on = false; continue; }
      const sy = p.y - p.h * TAN;
      if (b.k === 0) { // a spark: a hot streak, white at first, cooling to orange
        const q = bitAt(b, Math.max(0, t - 0.025)), qy = q.y - q.h * TAN, hot = p.left;
        g2.globalCompositeOperation = "lighter";
        g2.strokeStyle = `rgba(255,${Math.round(150 + 100 * hot)},${Math.round(60 + 160 * hot * hot)},${0.9 * Math.min(1, p.left * 1.6)})`;
        g2.lineWidth = 0.35 * b.size;
        g2.beginPath(); g2.moveTo(q.x, qy); g2.lineTo(p.x, sy); g2.stroke();
        g2.globalCompositeOperation = "source-over";
      } else if (b.k === 1) { // a stone chip: grey, tumbling, a speck of shadow under it
        g2.fillStyle = `rgba(0,0,0,${0.25 * p.left})`; g2.fillRect(p.x - b.size / 2 + 1, p.y - b.size / 3 + 1, b.size, b.size * 0.6);
        g2.save(); g2.translate(p.x, sy); g2.rotate(t * 14 + b.seed);
        g2.fillStyle = `rgba(118,110,96,${Math.min(1, p.left * 2)})`; g2.fillRect(-b.size / 2, -b.size / 2, b.size, b.size * 0.75);
        g2.restore();
      } else if (b.k === 2) { // a droplet
        g2.fillStyle = `rgba(${FOAM},${0.8 * p.left})`;
        g2.beginPath(); g2.arc(p.x, sy, b.size, 0, Math.PI * 2); g2.fill();
      } else { // stone dust: soft, spreading, fading
        const u = 1 - p.left, r = b.size * (1 + 1.6 * u);
        const gr = g2.createRadialGradient(p.x, sy, 0, p.x, sy, r);
        gr.addColorStop(0, `rgba(176,166,146,${0.45 * p.left})`); gr.addColorStop(1, "rgba(176,166,146,0)");
        g2.fillStyle = gr; g2.fillRect(p.x - r, sy - r, 2 * r, 2 * r);
      }
    }
    g2.restore();
  }
}

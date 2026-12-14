// Chonk Sticks' river fountain in the game (inventory plan step 3b, docs/art/chonk-sticks.md): the baked stone sprite
// (tools/fountain-bake) plus a light animated overlay (the water round it and in it), and the hook-bounce / grapple-bite
// effects. Numbers and particle starts are in chonkFountainLogic.ts. Built behind BANK_SWITCH.rockless (live in step 4).
// Draw order each frame: water() under the sprite (the stone hides the rings and the bow wave behind it), sprite(),
// top() (spout, basin water, overflow), then FountainFx.draw() after the hooks.
import { drawGrapnel } from "./chonkGrapple";
import {
  BASIN, FOUNTAIN_R, RIM_H, TAN, WAKE_LEN, biteBurst, bitAt, bowWidth, contactPoint, fountainPlace, fountainScale, ripple, sparkBurst,
  spoutArc, wakePoint, type Bit,
} from "./chonkFountainLogic";

const SPRITE = "/sprites/chonk-sticks/fountain.png";
let sprite: HTMLImageElement | null = null;
export const FOAM = "232,238,255"; // the river's foam (chonkArt drawRiverFlow)
// colours fixed once; alpha goes through globalAlpha (no colour strings built per frame)
export const C_FOAM = `rgb(${FOAM})`;
const C_GLINT = "rgb(190,200,255)", C_WET = "rgba(10,14,32,.3)", C_STREAM = "rgb(175,192,240)";
const C_HOT = "rgb(255,244,196)", C_WARM = "rgb(255,196,92)", C_COOL = "rgb(240,120,40)", C_CHIP = "rgb(112,100,84)", C_CHIP_DK = "rgb(70,62,52)";
const C_SHADE = "rgb(0,0,0)";
const SIDES = [-1, 1] as const;
const WAKE_DASH = [26, 4, 11, 9, 34, 5, 7, 12, 19, 6]; // the wake's foam streaks: uneven, broken (never a regular dash)
const WAKE_DASH2 = [12, 9, 22, 5, 5, 15, 16, 7];
const hsh = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

const P: [number, number] = [0, 0]; // scratch point (wakePoint's out)
let puffC: HTMLCanvasElement | null = null, dustC: HTMLCanvasElement | null = null;
let sheetGrad: CanvasGradient | null = null, sheetAt = NaN;
let spout: [number, number][] = [], spoutAt = "";
/** A feathered round sprite (32 px) of one colour, for soft puffs (made once by its users). */
export function softDot(rgb: string): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d")!, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return c;
}
/** A soft foam puff (feathered), made once. */
const puff = () => (puffC ??= softDot(FOAM));
/** A soft puff of stone dust, made once. */
const dust = () => (dustC ??= softDot("176,166,146"));
/** A soft foam puff of radius r at alpha a (shared by the fountain and the wading chonks: one foam look). */
export const blot = (g2: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, img = puff()) => {
  if (a <= 0.004) return;
  g2.globalAlpha = Math.min(1, a); g2.drawImage(img, x - r, y - r, 2 * r, 2 * r);
};
/** The spout's points (fixed for a fountain place: computed once). */
function spoutPts(fx: number, fy: number) {
  const k = fx + "," + fy;
  if (k !== spoutAt) { spout = spoutArc(fx, fy, 8); spoutAt = k; }
  return spout;
}

/** The water round the stone, drawn before the sprite: slow broken ripple rings drifting downstream, the pale bow-wave
 *  crescent piled up on the upstream side, two broken streaky foam lines in a V widening downstream and drifting with
 *  the flow, churned white water below the overflow, a wet contact line at the waterline, glints sliding past. */
export function drawFountainWater(g2: CanvasRenderingContext2D, fx: number, fy: number, now: number) {
  const t = now / 1000;
  g2.save();
  g2.lineCap = "round";
  // ripple rings: broken arcs, faint, out of step (several alive at once: no loop is seen)
  const i0 = Math.floor(t / 1.3) - 3;
  g2.lineWidth = 1.1; g2.strokeStyle = C_FOAM;
  for (let i = i0; i <= i0 + 4; i++) {
    const r = ripple(t, i);
    if (!r) continue;
    g2.globalAlpha = 0.6 * r.a;
    g2.beginPath();
    for (let k = 0; k < 4; k++) {
      const a0 = hsh(i, k + 1) * 6.283 + k * 1.571, len = 0.5 + 0.7 * hsh(i, k + 5);
      const rr = r.r + (hsh(i, k + 9) - 0.5) * 2, cy = fy + r.dy * 0.5;
      g2.moveTo(fx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr); g2.arc(fx, cy, rr, a0, a0 + len);
    }
    g2.stroke();
  }
  // the wet dark contact line
  g2.globalAlpha = 1; g2.strokeStyle = C_WET; g2.lineWidth = 3.5;
  g2.beginPath(); g2.arc(fx, fy, FOUNTAIN_R + 1.2, 0, Math.PI * 2); g2.stroke();
  // the cast shadow on the water, down-right like the stall's (sun top left): one soft cached image
  g2.globalAlpha = 1; g2.drawImage(shadow(), fx - SH_R, fy - SH_R, 2 * SH_R, 2 * SH_R);
  // the bow wave: a pale crescent of water piled up against the upstream side, standing well out ahead head-on (so it
  // shows past the stone's top) and thinning to a narrow band round the flanks; its front churning, a foam lip along it
  g2.fillStyle = C_FOAM; g2.strokeStyle = C_FOAM;
  g2.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = -Math.PI - 0.3 + (k / 24) * (Math.PI + 0.6);
    g2.lineTo(fx + Math.cos(a) * bowR(a, t, k), fy + Math.sin(a) * bowR(a, t, k));
  }
  g2.arc(fx, fy, FOUNTAIN_R, 0.3, -Math.PI - 0.3, true);
  g2.closePath();
  g2.globalAlpha = 0.16; g2.fill();
  g2.globalAlpha = 0.4; g2.lineWidth = 1.4; // the foam lip: broken, its pieces sliding round the front with the flow
  g2.setLineDash(WAKE_DASH2); g2.lineDashOffset = -t * 14;
  g2.beginPath();
  for (let k = 2; k <= 22; k++) {
    const a = -Math.PI - 0.3 + (k / 24) * (Math.PI + 0.6), r = bowR(a, t, k) - 0.5;
    k > 2 ? g2.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r) : g2.moveTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r);
  }
  g2.stroke();
  g2.setLineDash([]);
  // the V wake: on each side a broken streaky foam line (a soft wide streak and a thin bright one, uneven gaps), the
  // streaks drifting downstream with the flow, wavering, fading out down the arm
  if (!wakeGrad || wakeAt !== fy) {
    wakeGrad = g2.createLinearGradient(0, fy, 0, fy + WAKE_LEN); wakeAt = fy;
    wakeGrad.addColorStop(0, `rgba(${FOAM},1)`); wakeGrad.addColorStop(0.55, `rgba(${FOAM},.45)`); wakeGrad.addColorStop(1, `rgba(${FOAM},0)`);
  }
  g2.strokeStyle = wakeGrad;
  for (const s of SIDES) {
    g2.beginPath();
    for (let k = 0; k <= 8; k++) {
      const u = k / 8; wakePoint(fx, fy, s, u, P);
      const x = P[0] + s * Math.sin(t * 1.3 + k * 1.1 + s) * (0.8 + 3 * u);
      k ? g2.lineTo(x, P[1]) : g2.moveTo(x, P[1]);
    }
    g2.setLineDash(WAKE_DASH); g2.lineDashOffset = -t * 26 + (s > 0 ? 40 : 0);
    g2.globalAlpha = 0.2; g2.lineWidth = 4.5; g2.stroke();
    g2.setLineDash(WAKE_DASH2); g2.lineDashOffset = -t * 26 + (s > 0 ? 13 : 0);
    g2.globalAlpha = 0.3; g2.lineWidth = 1.1; g2.stroke();
  }
  g2.setLineDash([]);
  // turbulence just below the overflow: churned white water boiling up and carried off
  for (let k = 0; k < 7; k++) {
    const life = 1.6 + 0.9 * hsh(k, 9), u = (((t + hsh(k, 7) * life) / life) % 1 + 1) % 1;
    const x = fx + (hsh(k, 11) - 0.5) * 18 * (1 + u * 1.8) + Math.sin(t * 2.3 + k) * 2, y = fy + FOUNTAIN_R + 3 + u * 40;
    blot(g2, x, y, 4 + 6 * u, 0.5 * (1 - u) ** 1.3);
  }
  // glints sliding past
  g2.lineWidth = 1.2; g2.strokeStyle = C_GLINT;
  for (let k = 0; k < 8; k++) {
    const sp = 32 + 18 * hsh(k, 13), y = fy - 70 + ((t * sp + hsh(k, 14) * 200) % 220), side = k % 2 ? 1 : -1;
    const x = fx + side * (FOUNTAIN_R + 10 + 30 * hsh(k, 15)) * (y > fy ? 1 + (y - fy) / 260 : 1);
    g2.globalAlpha = 0.25 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y - fy + 70) / 220)));
    g2.beginPath(); g2.moveTo(x, y); g2.quadraticCurveTo(x + 4, y + 6, x + 1, y + 14); g2.stroke();
  }
  g2.restore();
}
let wakeGrad: CanvasGradient | null = null, wakeAt = NaN;

/** The bow wave's front at angle a (upstream half): out ahead head-on, a narrow band at the flanks, churning. */
function bowR(a: number, t: number, k: number) {
  const up = Math.max(0, -Math.sin(a));
  return FOUNTAIN_R + 3 + bowWidth(a) * 0.4 + 20 * up ** 2 + (1 + 1.5 * up) * Math.sin(t * 2.6 + k * 1.7);
}

/** The fountain's cast shadow: the basin's footprint pushed down-right by its height (the stall's sun: -50, 230, -62),
 *  blurred soft; made once at 3 px per unit. */
const SH_R = FOUNTAIN_R + 30;
let shadowC: HTMLCanvasElement | null = null;
function shadow(): HTMLCanvasElement {
  if (shadowC) return shadowC;
  const k = 3, c = document.createElement("canvas"); c.width = c.height = Math.round(2 * SH_R * k);
  const g = c.getContext("2d")!, ox = (50 / 230) * RIM_H, oy = (62 / 230) * RIM_H;
  g.filter = `blur(${4 * k}px)`; g.fillStyle = C_SHADE; g.globalAlpha = 0.42;
  g.beginPath(); g.arc(SH_R * k + ox * k, SH_R * k + oy * k, FOUNTAIN_R * k, 0, Math.PI * 2); g.fill();
  return (shadowC = c);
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
  const t = now / 1000, wy = fy - BASIN.water * TAN, rIn = BASIN.rTop - BASIN.wall, pts = spoutPts(fx, fy);
  const [lx, ly] = pts[pts.length - 1];
  g2.save();
  // the basin's visible water: inside the far wall's circle and below the near rim
  g2.beginPath(); g2.arc(fx, wy, rIn, 0, Math.PI * 2); g2.clip();
  g2.beginPath(); g2.arc(fx, fy - RIM_H * TAN, rIn + 0.5, 0, Math.PI * 2); g2.clip();
  g2.strokeStyle = C_FOAM; g2.lineWidth = 0.9;
  for (let k = 0; k < 3; k++) { // rings from the spout's splash, spreading over the basin
    const u = ((t / 1.15 + k / 3 + 0.05 * Math.sin(t * 0.7 + k)) % 1);
    g2.globalAlpha = 0.28 * (1 - u);
    g2.beginPath(); g2.arc(lx, ly, 2 + u * 24, 0, Math.PI * 2); g2.stroke();
  }
  const gx = fx - 10 + 6 * Math.sin(t * 0.7), gy = wy - 8 + 4 * Math.sin(t * 0.53 + 1); // sky glint, drifting
  blot(g2, gx, gy, 16, 0.16);
  g2.restore();
  // the spout: a thin stream, thicker at the mouth and thinning as it falls, light running down it, drops shaken off
  // it and a little splash crown where it lands
  g2.save();
  g2.lineCap = "round";
  for (let k = 0; k < pts.length - 1; k++) {
    const u = k / (pts.length - 1), [x0, y0] = pts[k], [x1, y1] = pts[k + 1], wob = Math.sin(t * 9 + k * 1.7) * 0.25;
    g2.strokeStyle = C_STREAM; g2.globalAlpha = 0.6 - 0.25 * u; g2.lineWidth = 2.6 - 1.3 * u;
    g2.beginPath(); g2.moveTo(x0 + wob, y0); g2.lineTo(x1 + wob, y1); g2.stroke();
    const glint = 0.5 + 0.5 * Math.sin(t * 14 - k * 1.9 + Math.sin(t * 3.1));
    g2.strokeStyle = C_FOAM; g2.globalAlpha = 0.35 + 0.55 * glint * (1 - 0.4 * u); g2.lineWidth = 0.8;
    g2.beginPath(); g2.moveTo(x0 + wob, y0); g2.lineTo(x1 + wob, y1); g2.stroke();
  }
  g2.fillStyle = C_FOAM;
  for (let k = 0; k < 4; k++) {
    const u = (t * 1.9 + k / 4 + 0.13 * Math.sin(t + k)) % 1, j = Math.min(pts.length - 1, Math.floor((0.35 + 0.65 * u) * pts.length));
    const x = pts[j][0], y = pts[j][1];
    g2.globalAlpha = 0.6 * (1 - u); g2.beginPath(); g2.arc(x + (hsh(k, 5) - 0.5) * 6 * u, y + 1.5 * u, 0.7, 0, Math.PI * 2); g2.fill();
    const v = (t * 2.6 + k / 4 + 0.2 * hsh(k, 8)) % 1, a = hsh(k, 6) * 6.28 + Math.floor(t * 2.6) * 2.1;
    g2.globalAlpha = 0.7 * (1 - v);
    g2.beginPath(); g2.arc(lx + Math.cos(a) * 4 * v, ly + Math.sin(a) * 2.5 * v - 5 * v * (1 - v), 0.65, 0, Math.PI * 2); g2.fill();
  }
  // the overflow: a few thin strands of water over the notch and down the lip's face, light sliding down them
  const top = fy + 42 - (RIM_H - 3.5) * TAN, bot = fy + FOUNTAIN_R;
  if (!sheetGrad || sheetAt !== top) { sheetGrad = g2.createLinearGradient(0, top, 0, bot); sheetAt = top;
    sheetGrad.addColorStop(0, "rgba(205,218,255,.4)"); sheetGrad.addColorStop(1, "rgba(205,218,255,.08)"); }
  for (let k = 0; k < 4; k++) {
    const x0 = fx + (k - 1.5) * 2.6 + (hsh(k, 21) - 0.5) * 1.4;
    g2.globalAlpha = 0.8 + 0.2 * hsh(k, 22); g2.strokeStyle = sheetGrad; g2.lineWidth = 1.1 + 0.8 * hsh(k, 23);
    g2.beginPath(); g2.moveTo(x0, top);
    for (let j = 1; j <= 6; j++) { const y = top + ((bot - top) * j) / 6; g2.lineTo(x0 + Math.sin(t * 5 + j * 1.3 + k) * 0.35 + (x0 - fx) * 0.08 * j / 6, y); }
    g2.stroke();
    const u = (t * (1.1 + 0.3 * hsh(k, 24)) + hsh(k, 25)) % 1, y = top + (bot - top) * u;
    g2.globalAlpha = 0.75 * Math.sin(Math.PI * u); g2.strokeStyle = C_FOAM; g2.lineWidth = 0.9;
    g2.beginPath(); g2.moveTo(x0, y); g2.lineTo(x0, y + 3); g2.stroke();
  }
  g2.restore();
}

/** The last frame's fountain cost (ms; water + sprite + top), for the CTO budget check (tools/fountain-review). */
export const fountainCost = { ms: 0, water: 0, sprite: 0, top: 0 };
/** The whole fountain in its order: the water round it, the stone, the water on and over it. Step 3a (HC11): drawn
 *  at the server's radius `r` (map block `fountain` [x, y, r]: what hooks reflect off), the art scaled about its
 *  centre from its FOUNTAIN_R design size, so the drawn waterline is the collision circle. */
export function drawFountain(g2: CanvasRenderingContext2D, fx: number, fy: number, now: number, r = FOUNTAIN_R) {
  const t0 = performance.now();
  const k = fountainScale(r);
  if (k !== 1) { g2.save(); g2.translate(fx, fy); g2.scale(k, k); g2.translate(-fx, -fy); }
  drawFountainWater(g2, fx, fy, now);
  const t1 = performance.now();
  drawFountainSprite(g2, fx, fy);
  const t2 = performance.now();
  drawFountainTop(g2, fx, fy, now);
  if (k !== 1) g2.restore();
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
  constructor(private fx = 0, private fy = 0, private r = FOUNTAIN_R) {}

  /** Where the fountain is (the map's river middle) and its radius (the server's, step 3a). */
  at(fx: number, fy: number, r = FOUNTAIN_R) { this.fx = fx; this.fy = fy; this.r = r; }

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
    const [cx, cy] = contactPoint(hx, hy, this.fx, this.fy, this.r), l = Math.hypot(hx - this.fx, hy - this.fy) || 1;
    this.add(sparkBurst(cx, cy, dx, dy, (hx - this.fx) / l, (hy - this.fy) / l, this.seed++), now);
  }

  /** A grapple of owner `o` bit the rim: dust and chips at the touch, the hook lodged on the rim for `secs` (the pull). */
  bite(hx: number, hy: number, r: number, secs: number, o: string, now: number) {
    const l = Math.hypot(hx - this.fx, hy - this.fy) || 1, nx = (hx - this.fx) / l, ny = (hy - this.fy) / l;
    const [cx, cy] = contactPoint(hx, hy, this.fx, this.fy, this.r);
    this.add(biteBurst(cx, cy, nx, ny, this.seed++), now);
    const rr = (BASIN.rTop - 2) * fountainScale(this.r), lod = this.lodged.find((x) => !x.on) ?? (this.lodged[this.lodged.length] = { x: 0, y: 0, a: 0, r: 0, o: "", from: 0, until: 0, on: false });
    // on the rim top, its point bitten into the stone: flying inward (toward the centre)
    Object.assign(lod, { x: this.fx + nx * rr, y: this.fy + ny * rr - (RIM_H - 2) * TAN, a: Math.atan2(-ny, -nx), r, o, from: now, until: now + secs * 1000, on: true });
  }

  /** The lodged hooks (their chains run to these points) still holding. */
  /** Owner `o`'s pull ended: its grapnel lets go of the rim now (it's reeled in, chonkGrapple). */
  release(o: string) { for (const l of this.lodged) if (l.on && l.o === o) l.on = false; }

  holds(now: number): readonly Lodged[] { return this.lodged.filter((l) => l.on && now >= l.from && now < l.until); }

  draw(g2: CanvasRenderingContext2D, now: number) {
    for (const l of this.lodged) {
      if (!l.on) continue;
      if (now >= l.until) { l.on = false; continue; }
      if (now < l.from) continue;
      drawGrapnel(g2, l.x, l.y, l.a); // the grapnel's prongs over the rim (step 7 F)
    }
    g2.save();
    g2.lineCap = "round";
    for (const b of this.bits) {
      if (!b.on || now < b.t0) continue; // (not yet: hits are stamped when the drawn hook gets there)
      const t = (now - b.t0) / 1000, p = bitAt(b, t);
      if (p.left <= 0) { b.on = false; continue; }
      const sy = p.y - p.h * TAN, left = p.left;
      if (b.k === 0) { // a spark: a short bright point with a short tapered trail, hot core, shrinking and dimming out
        const q = bitAt(b, Math.max(0, t - 0.014)), qy = q.y - q.h * TAN, w = 0.32 * b.size * (0.35 + 0.65 * left);
        g2.globalCompositeOperation = "lighter";
        g2.globalAlpha = 0.35 * left; g2.fillStyle = C_COOL; // the glow
        g2.beginPath(); g2.arc(p.x, sy, w * 2.2, 0, Math.PI * 2); g2.fill();
        g2.globalAlpha = Math.min(1, 1.4 * left); g2.strokeStyle = left > 0.45 ? C_WARM : C_COOL; g2.lineWidth = w; // the trail
        g2.beginPath(); g2.moveTo(q.x, qy); g2.lineTo(p.x, sy); g2.stroke();
        g2.fillStyle = left > 0.3 ? C_HOT : C_WARM; // the hot point
        g2.beginPath(); g2.arc(p.x, sy, w * 0.75, 0, Math.PI * 2); g2.fill();
        g2.globalCompositeOperation = "source-over";
      } else if (b.k === 1) { // a stone chip: a grey-brown speck tumbling up and falling back, a speck of shadow under it
        g2.globalAlpha = 0.3; g2.fillStyle = C_SHADE; g2.fillRect(p.x - b.size / 2 + 1, p.y - b.size / 3 + 1, b.size, b.size * 0.6);
        g2.globalAlpha = 1; g2.save(); g2.translate(p.x, sy); g2.rotate(t * 16 + b.seed);
        g2.fillStyle = C_CHIP; g2.fillRect(-b.size / 2, -b.size / 2, b.size, b.size * 0.75);
        g2.fillStyle = C_CHIP_DK; g2.fillRect(-b.size / 2, b.size * 0.1, b.size, b.size * 0.15);
        g2.restore();
      } else if (b.k === 2) { // a droplet
        g2.globalAlpha = 0.8 * left; g2.fillStyle = C_FOAM;
        g2.beginPath(); g2.arc(p.x, sy, b.size, 0, Math.PI * 2); g2.fill();
      } else { // stone dust: soft, spreading, fading
        blot(g2, p.x, sy, b.size * (1 + 1.6 * (1 - left)), 0.45 * left, dust());
      }
    }
    g2.globalAlpha = 1;
    g2.restore();
  }
}

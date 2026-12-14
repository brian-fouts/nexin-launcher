// Chonk Sticks' Flare drawn (inventory plan step 5; owner's word "flare": a hand-held burning flare stick): a short
// wooden stick with a pitch-wrapped tip, burning, and one thin smoke wisp. Thrown from the hand in a tumbling arc over
// the 0.4 s flight, it lies still on grass or bobs in place on the river, burns 10 s, gutters out over the last second
// and the burnt stick is gone half a second later. Both teams see the same. Nothing else is drawn: no glow, light pool,
// tint, ring, disc, outline, countdown, sparks or marker (owner 2026-12-13 rule). The fog's cutout is chonkBank's.
// Numbers in chonkFlareLogic.ts. Code-drawn (no assets); at most a handful at once (2 per team), no per-frame allocation
// once a flare is tracked.
import { TAN } from "./chonkFountainLogic";
import { intoWater } from "./chonkWadeLogic";
import {
  FLAME_H, FLIGHT, LIFE, OUT_LINGER, STICK_LEN, STICK_W, bob, elapsedOf, flameSize, flareSeed, flightAt, originFor,
} from "./chonkFlareLogic";

type Lit = { tm: number; x: number; y: number; ox: number; oy: number; t0: number; seen: boolean; seed: number; water: boolean };

const C_WOOD = "#6e4a2a", C_WOOD_DARK = "#3e2a18", C_WRAP = "#2b1d14", C_BURNT = "#1d1712", C_EMBER = "#ff8a2a";
const C_OUTER = "rgba(255,104,28,0.85)", C_MID = "rgba(255,176,56,0.92)", C_CORE = "rgba(255,244,196,0.97)";
const C_SMOKE = "rgb(58,54,50)";
const WISP = 9; // smoke wisp points

/** The flares the client is showing, by landing point and team (rows carry no id), on its own smooth clock. */
export class FlareFx {
  private lit: Lit[] = [];
  /** Last frame's cost (ms), for the CTO budget. */
  static lastMs = 0;

  /** Per frame: follow the server's flare rows (fx_on) and draw every flare (after the fog: the enemy sees the same). */
  draw(g2: CanvasRenderingContext2D, rows: readonly any[] | null | undefined, now: number, river: [number, number]) {
    const t0 = performance.now();
    for (const f of this.lit) f.seen = false;
    if (rows) for (const r of rows) {
      if (r[0] !== "flare") continue;
      let f: Lit | undefined;
      for (const e of this.lit) if (e.tm === r[1] && e.x === r[2] && e.y === r[3]) { f = e; break; }
      if (!f) {
        const [ox, oy] = originFor(r, river);
        f = { tm: r[1], x: r[2], y: r[3], ox, oy, t0: now - 1000 * elapsedOf(r[5]), seen: true, seed: flareSeed(r[2], r[3]), water: intoWater(r[2], r[3], river) > 0 };
        this.lit.push(f);
      } else if (r.length >= 8 && (f.ox !== r[6] || f.oy !== r[7]) && (now - f.t0) / 1000 < FLIGHT) { f.ox = r[6]; f.oy = r[7]; }
      f.seen = true;
    }
    for (let i = this.lit.length - 1; i >= 0; i--) { // a row gone: burnt out (lingers a moment) or replaced (gone now)
      const f = this.lit[i], el = (now - f.t0) / 1000;
      if (f.seen ? el > LIFE + OUT_LINGER : el < LIFE - 0.3 || el > LIFE + OUT_LINGER) this.lit.splice(i, 1);
    }
    g2.save();
    g2.lineCap = "round"; g2.lineJoin = "round";
    for (const f of this.lit) drawFlare(g2, f, (now - f.t0) / 1000, now / 1000);
    g2.restore();
    FlareFx.lastMs = performance.now() - t0;
  }
}

/** One flare `el` s after its throw (t = clock s, for the flame's flicker and the bob). */
function drawFlare(g2: CanvasRenderingContext2D, f: Lit, el: number, t: number) {
  let x: number, y: number, ang: number, vx = 0, vy = 0;
  if (el < FLIGHT) { // the throw: a tumbling arc from the hand (height shows TAN higher on screen)
    const p = flightAt(f.ox, f.oy, f.x, f.y, el / FLIGHT), q = flightAt(f.ox, f.oy, f.x, f.y, (el + 0.02) / FLIGHT);
    x = p.x; y = p.y - p.h * TAN; ang = p.spin + f.seed * 6;
    vx = q.x - p.x; vy = (q.y - q.h * TAN) - y;
  } else { // down: lying at its own angle on the grass, or floating and bobbing in place on the river
    const b = bob(f.water, t, f.seed * 6);
    x = f.x; y = f.y - b.dy; ang = (f.seed - 0.5) * 1.4 + b.roll;
  }
  const out = el >= LIFE, fade = out ? Math.max(0, 1 - (el - LIFE) / OUT_LINGER) : 1;
  // the stick: lying flat, seen from the tilted camera (its length along the ground foreshortens across the screen's y)
  const c = Math.cos(ang), s = Math.sin(ang) * (el < FLIGHT ? 1 : 0.62), hl = STICK_LEN / 2;
  const tx = x + c * hl, ty = y + s * hl, bx = x - c * hl, by = y - s * hl; // tip (burning end) and butt
  g2.globalAlpha = fade;
  g2.strokeStyle = out ? C_BURNT : C_WOOD_DARK; g2.lineWidth = STICK_W + 1;
  g2.beginPath(); g2.moveTo(bx, by); g2.lineTo(tx, ty); g2.stroke();
  if (!out) {
    g2.strokeStyle = C_WOOD; g2.lineWidth = STICK_W - 0.6;
    g2.beginPath(); g2.moveTo(bx, by); g2.lineTo(x + c * hl * 0.3, y + s * hl * 0.3); g2.stroke();
  }
  g2.strokeStyle = out ? C_BURNT : C_WRAP; g2.lineWidth = STICK_W + 1.4; // the pitch-wrapped head
  g2.beginPath(); g2.moveTo(x + c * hl * 0.4, y + s * hl * 0.4); g2.lineTo(tx, ty); g2.stroke();
  const size = flameSize(el);
  if (size > 0.02) {
    g2.fillStyle = C_EMBER; g2.globalAlpha = 0.9; // the burning tip itself
    g2.beginPath(); g2.ellipse(tx, ty, 1.9, 1.4, 0, 0, Math.PI * 2); g2.fill();
    flame(g2, tx, ty, size, t, f.seed, vx, vy);
  }
  smoke(g2, tx, ty - FLAME_H * size * 0.9, t, f.seed, out ? 0.5 * fade : el < FLIGHT ? 0 : Math.min(1, (el - FLIGHT) / 0.4));
  g2.globalAlpha = 1;
}

/** Non-repeating-looking flicker (-1..1): three incommensurate waves. */
const nz = (t: number, p: number) => 0.55 * Math.sin(t * 7.3 + p) + 0.3 * Math.sin(t * 11.9 + 2.1 * p) + 0.15 * Math.sin(t * 17.3 + 3.7 * p);

/** The flame: three tongues (outer orange, mid amber, white-yellow core), each its own height and sway; trailing
 *  against the motion in flight. */
function flame(g2: CanvasRenderingContext2D, x: number, y: number, size: number, t: number, seed: number, vx: number, vy: number) {
  const l = Math.hypot(vx, vy), lean = l > 0.01 ? -vx / l : 0, drop = l > 0.01 ? -vy / l : 0;
  const layers: [string, number, number][] = LAYERS;
  for (let i = 0; i < 3; i++) {
    const [col, hk, wk] = layers[i], p = seed * 9 + i * 1.7;
    const H = FLAME_H * size * hk * (0.85 + 0.2 * nz(t, p)), w = (2.3 + 1.2 * size) * wk * (0.9 + 0.12 * nz(t * 1.3, p + 5));
    const ax = x + 2.2 * nz(t * 0.9, p + 2) * size + lean * H * 0.6, ay = y - H + drop * H * 0.4;
    g2.fillStyle = col; g2.globalAlpha = 1;
    g2.beginPath();
    g2.moveTo(x - w, y);
    g2.quadraticCurveTo(x - w * 0.9 + (ax - x) * 0.3, y - H * 0.5, ax, ay);
    g2.quadraticCurveTo(x + w * 0.9 + (ax - x) * 0.3, y - H * 0.5, x + w, y);
    g2.arc(x, y, w, 0, Math.PI);
    g2.fill();
  }
}
const LAYERS: [string, number, number][] = [[C_OUTER, 1, 1], [C_MID, 0.72, 0.7], [C_CORE, 0.42, 0.42]];

/** The single thin smoke wisp: rising from the flame, curling and drifting, thinning out (alpha `a`). */
function smoke(g2: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number, a: number) {
  if (a <= 0.01) return;
  g2.strokeStyle = C_SMOKE;
  let px = x, py = y;
  for (let i = 1; i < WISP; i++) {
    const k = i / WISP, nx = x + 2.2 * i * nz(t * 0.6 - i * 0.35, seed * 7) + 1.4 * i, ny = y - 6.5 * i;
    g2.globalAlpha = a * 0.55 * (1 - k); g2.lineWidth = 2.4 - 1.4 * k;
    g2.beginPath(); g2.moveTo(px, py); g2.lineTo(nx, ny); g2.stroke();
    px = nx; py = ny;
  }
}

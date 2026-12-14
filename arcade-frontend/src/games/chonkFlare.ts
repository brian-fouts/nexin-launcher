// Chonk Sticks' Flare drawn (inventory plan step 5; owner's word "flare": a hand-held burning flare stick): a short
// wooden stick (grain, grime) with a rag-wrapped head charred black where it burns, a soft translucent flame of
// several irregular tongues (white-yellow core to orange-red tips, no outline, a new shape every frame) and one soft
// grey smoke wisp that widens and fades as it rises (art-director round 1). Thrown from the hand in a tumbling arc over
// the 0.4 s flight, it lies still on grass or bobs in place on the river, burns 10 s, gutters out over the last second
// and the burnt stick is gone half a second later. Both teams see the same. Nothing else is drawn: no glow, light pool,
// tint, ring, disc, outline, countdown, sparks or marker (owner 2026-12-13 rule). The fog's cutout is chonkBank's.
// Numbers in chonkFlareLogic.ts. Code-drawn (no assets); at most a handful at once (2 per team), no per-frame allocation
// once a flare is tracked.
import { blot, softDot } from "./chonkFountain";
import { TAN } from "./chonkFountainLogic";
import { intoWater } from "./chonkWadeLogic";
import {
  FLAME_H, FLIGHT, LIFE, OUT_LINGER, STICK_LEN, STICK_W, bob, elapsedOf, flameSize, flareSeed, flightAt, originFor,
} from "./chonkFlareLogic";

type Lit = { tm: number; x: number; y: number; ox: number; oy: number; t0: number; seen: boolean; seed: number; water: boolean };

const C_WOOD = "#7a5532", C_WOOD_DARK = "#3a2716", C_WOOD_LIT = "#a77a4c", C_GRAIN = "rgba(48,30,16,0.75)", C_GRIME = "rgba(30,24,18,0.55)";
const C_RAG = "#6b5a44", C_RAG_DARK = "#3b3026", C_CHAR = "#151110", C_BURNT = "#1d1712";
const SMOKE_PUFFS = 11; // the wisp: soft puffs along one rising, drifting line
let smokeDot: HTMLCanvasElement | null = null;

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
  let x: number, y: number, ang: number, vx = 0, vy = 0, foreshort = 0.62;
  if (el < FLIGHT) { // the throw: a tumbling arc from the hand (height shows TAN higher on screen)
    const p = flightAt(f.ox, f.oy, f.x, f.y, el / FLIGHT), q = flightAt(f.ox, f.oy, f.x, f.y, (el + 0.02) / FLIGHT);
    x = p.x; y = p.y - p.h * TAN; ang = p.spin + f.seed * 6; foreshort = 1;
    vx = q.x - p.x; vy = (q.y - q.h * TAN) - y;
  } else { // down: lying at its own angle on the grass, or floating and bobbing in place on the river
    const b = bob(f.water, t, f.seed * 6);
    x = f.x; y = f.y - b.dy; ang = (f.seed - 0.5) * 1.4 + b.roll;
  }
  const out = el >= LIFE, fade = out ? Math.max(0, 1 - (el - LIFE) / OUT_LINGER) : 1;
  const c = Math.cos(ang), s = Math.sin(ang) * foreshort, hl = STICK_LEN / 2, l = Math.hypot(c, s) || 1;
  const nx = -s / l, ny = c / l; // across the stick
  const at = (u: number, o = 0): [number, number] => [x + c * hl * u + nx * o, y + s * hl * u + ny * o]; // u -1 butt .. 1 tip
  const seg = (u0: number, u1: number, o: number, w: number, col: string) => {
    const [a0, a1] = at(u0, o), [b0, b1] = at(u1, o);
    g2.strokeStyle = col; g2.lineWidth = w; g2.beginPath(); g2.moveTo(a0, a1); g2.lineTo(b0, b1); g2.stroke();
  };
  g2.globalAlpha = fade;
  // the wooden shaft: dark edge, the wood, a lit side, grain lines and a little grime
  seg(-1, 0.2, 0, STICK_W + 0.9, out ? C_BURNT : C_WOOD_DARK);
  if (!out) {
    seg(-0.97, 0.2, 0, STICK_W - 0.4, C_WOOD);
    seg(-0.9, 0.15, -STICK_W * 0.22, 0.8, C_WOOD_LIT);
    g2.lineWidth = 0.45; g2.strokeStyle = C_GRAIN;
    for (const [u0, u1, o] of GRAIN) { const [a0, a1] = at(u0, o * STICK_W), [b0, b1] = at(u1, o * STICK_W); g2.beginPath(); g2.moveTo(a0, a1); g2.lineTo(b0, b1); g2.stroke(); }
    g2.fillStyle = C_GRIME;
    for (const [u, o, r] of GRIME) { const [gx, gy] = at(u, o * STICK_W); g2.beginPath(); g2.arc(gx, gy, r, 0, Math.PI * 2); g2.fill(); }
  }
  // the rag-wrapped head: cloth, its wraps, charred black toward the burning end
  seg(0.15, 1, 0, STICK_W + 1.8, out ? C_BURNT : C_RAG_DARK);
  if (!out) {
    seg(0.18, 0.62, 0, STICK_W + 0.9, C_RAG);
    for (const u of WRAPS) seg(u, u + 0.05, 0, STICK_W + 1.7, C_RAG_DARK);
  }
  seg(0.55, 1, 0, STICK_W + 1.5, C_CHAR);
  const size = flameSize(el), [tx, ty] = at(0.82);
  if (size > 0.02) {
    for (let i = 0; i < 3; i++) { // glowing embers in the charred cloth, flickering
      const k = 0.5 + 0.5 * nz(t * 3 + i * 2.3, f.seed * 11 + i), [ex, ey] = at(0.62 + 0.13 * i, (i - 1) * 0.9);
      g2.fillStyle = EMBER[i]; g2.globalAlpha = (0.45 + 0.55 * k) * Math.min(1, size * 1.5);
      g2.beginPath(); g2.arc(ex, ey, 0.55 + 0.35 * k, 0, Math.PI * 2); g2.fill();
    }
    flame(g2, tx, ty, size, t, f.seed, vx, vy);
  }
  smoke(g2, tx, ty - FLAME_H * size * 0.8, t, f.seed, out ? 0.6 * fade : el < FLIGHT ? 0 : Math.min(1, (el - FLIGHT) / 0.5) * (0.5 + 0.5 * size));
  g2.globalAlpha = 1;
}
/** Grain lines [from, to, across] and grime spots [along, across, radius] on the shaft (fixed: the same stick each frame). */
const GRAIN: [number, number, number][] = [[-0.92, -0.35, 0.18], [-0.6, 0.05, -0.05], [-0.3, 0.12, 0.24], [-0.85, -0.55, -0.2]];
const GRIME: [number, number, number][] = [[-0.7, 0.1, 0.7], [-0.15, -0.15, 0.55], [0.05, 0.2, 0.5]];
const WRAPS = [0.24, 0.38, 0.5];
const EMBER = ["#ff7a1c", "#ffb040", "#ff5a14"];

/** Non-repeating-looking flicker (-1..1): three incommensurate waves. */
const nz = (t: number, p: number) => 0.55 * Math.sin(t * 7.3 + p) + 0.3 * Math.sin(t * 11.9 + 2.1 * p) + 0.15 * Math.sin(t * 17.3 + 3.7 * p);

/** The flame: TONGUES soft translucent tongues of fire, each its own height, lean and ripple from noise (a new shape
 *  every frame), filled with a hot white-yellow base fading through orange to a red tip that thins to nothing; each
 *  drawn twice (a wide faint pass under a narrower one) so the edges are soft. No outline, nothing on the ground. */
function flame(g2: CanvasRenderingContext2D, x: number, y: number, size: number, t: number, seed: number, vx: number, vy: number) {
  const l = Math.hypot(vx, vy), lean = l > 0.01 ? -vx / l : 0, drop = l > 0.01 ? -vy / l : 0;
  for (let i = 0; i < TONGUES; i++) {
    const p = seed * 17 + i * 2.39, core = i >= TONGUES - 2; // the last two: the short white-hot core
    const hk = core ? 0.38 + 0.08 * nz(t * 2.1, p) : 0.62 + 0.38 * (0.5 + 0.5 * nz(t * 1.6, p)), H = FLAME_H * size * hk;
    const bx = x + (core ? 0 : (i - (TONGUES - 3) / 2) * 1.1 * size), w = (core ? 1.5 : 2.3) * (0.75 + 0.35 * size) * (0.85 + 0.2 * nz(t * 2.7, p + 4));
    const sway = 3.2 * size * nz(t * 1.3, p + 1) + lean * H * 0.7, rise = drop * H * 0.35;
    const g = g2.createLinearGradient(bx, y, bx + sway, y - H + rise);
    if (core) { g.addColorStop(0, "rgba(255,252,236,0.95)"); g.addColorStop(0.6, "rgba(255,230,140,0.75)"); g.addColorStop(1, "rgba(255,190,80,0)"); }
    else { g.addColorStop(0, "rgba(255,240,190,0.8)"); g.addColorStop(0.3, "rgba(255,186,70,0.7)"); g.addColorStop(0.65, "rgba(250,110,30,0.5)"); g.addColorStop(1, "rgba(200,40,12,0)"); }
    g2.fillStyle = g;
    for (const [wk, a] of PASSES) {
      g2.globalAlpha = a;
      g2.beginPath();
      for (let k = 0; k <= 6; k++) { // up the left side
        const u = k / 6, cx = bx + sway * u ** 1.6 + 0.9 * u * nz(t * 4.1 + u * 5, p + 2), cy = y - H * u + rise * u;
        const hw = w * wk * (u < 0.18 ? Math.sqrt(u / 0.18) * 0.5 + 0.5 : (1 - u) ** 0.75 * 1.1) * (1 + 0.18 * nz(t * 5 + u * 7, p + 3));
        k === 0 ? g2.moveTo(cx - hw, cy) : g2.lineTo(cx - hw, cy);
      }
      for (let k = 6; k >= 0; k--) { // and down the right
        const u = k / 6, cx = bx + sway * u ** 1.6 + 0.9 * u * nz(t * 4.1 + u * 5, p + 2), cy = y - H * u + rise * u;
        const hw = w * wk * (u < 0.18 ? Math.sqrt(u / 0.18) * 0.5 + 0.5 : (1 - u) ** 0.75 * 1.1) * (1 + 0.18 * nz(t * 4.6 + u * 6, p + 6));
        g2.lineTo(cx + hw, cy);
      }
      g2.closePath(); g2.fill();
    }
  }
  g2.globalAlpha = 1;
}
const TONGUES = 6;
/** Each tongue: a wide faint pass, then the body. */
const PASSES: [number, number][] = [[1.45, 0.35], [1, 0.75]];

/** The single smoke wisp: soft grey puffs riding up one curling line, each widening and fading as it rises and drifts
 *  off (alpha `a`), so it reads as one soft wisp, never a hard line. */
function smoke(g2: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number, a: number) {
  if (a <= 0.01) return;
  const img = (smokeDot ??= softDot("92,88,84"));
  for (let j = 0; j < SMOKE_PUFFS; j++) {
    const u = (t * 0.45 + j / SMOKE_PUFFS + seed) % 1; // 0 at the flame .. 1 gone
    const px = x + 7 * u * u + 2.4 * u * nz(t * 0.7 - u * 3, seed * 7), py = y - 52 * u;
    blot(g2, px, py, 1.6 + 7.5 * u, a * 0.34 * (1 - u) * Math.min(1, u * 6), img);
  }
}

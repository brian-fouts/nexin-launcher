// Chonk Sticks' chonks wading the ford (inventory plan step 3c, docs/art/chonk-sticks.md "River: a wadeable ford" B):
// ripples from each footfall and while idling (made in the world, drifting downstream), the wake along the path a chonk
// really took, the bow wave, the foam ring where the body meets the surface, splashes on a hard arrival and the spray of
// a drag. Numbers in chonkWadeLogic.ts; foam is the fountain's soft puff (chonkFountain blot), so both read as one water.
// The orc itself is cut at the water line by chonkOrcs (its `water` depth function). Built behind BANK_SWITCH.rockless.
// Draw order each frame: drawUnder() before the orc layer (rings, wakes, the back half of each foam ring), drawOver()
// after it (the front half, splash droplets and foam, drag spray).
import { C_FOAM, blot } from "./chonkFountain";
import { TAN, bitAt, type Bit } from "./chonkFountainLogic";
import {
  IDLE_EVERY, TRAIL_N, TRAIL_STEP, arrived, flowSpeed, ringAt, speedK, splashSize, stepRing, surfaceLift, wakeArm,
  type Ring, type TrailPt,
} from "./chonkWadeLogic";
import type { Step } from "./chonkOrcs";

export type Wader = { id: string; x: number; y: number; r: number; dr?: boolean; z?: number };

/** One pooled effect: 0 a ring, 1 a droplet (a fountain Bit), 2 a foam burst. */
type Fx = Ring & { k: number; bit: Bit };
type W = { wet: boolean; air: boolean; dragged: boolean; speed: number; x: number; y: number; r: number; seen: boolean;
  trail: TrailPt[]; n: number; head: number; idleAt: number; splashAt: number; sprayAt: number; dirX: number; dirY: number };

const CAP = 64;
const SIDES = [-1, 1] as const, RING_PASSES = [[3.2, 0.16], [1.3, 0.55]] as const; // (fixed: no per-frame arrays or colour strings)
const hsh = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

/** The last frame's wading cost (ms; update + both draws), for the CTO budget check (tools/wade-review). */
export const wadeCost = { ms: 0, under: 0, over: 0, update: 0 };

export class WadeFx {
  private fx: Fx[] = [];
  private ws = new Map<string, W>();
  private seed = 1;
  private dir: [number, number] = [0, 0];

  private slot(now: number): Fx {
    let s = this.fx.find((x) => !x.on);
    if (!s) {
      if (this.fx.length < CAP) { s = { x: 0, y: 0, t0: 0, life: 0, r0: 0, r1: 0, a: 0, on: false, k: 0, bit: { k: 2, x: 0, y: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, seed: 0 } }; this.fx.push(s); }
      else s = this.fx.reduce((a, x) => (x.t0 < a.t0 ? x : a)); // full: the oldest goes
    }
    s.on = true; s.t0 = now;
    return s;
  }
  private ring(g: Omit<Ring, "on">, k = 0) { const s = this.slot(g.t0); Object.assign(s, g); s.k = k; s.on = true; }

  /** A splash where chonk radius r landed at (x, y): a crown of droplets, a white foam burst and a ring. */
  splash(x: number, y: number, r: number, now: number) {
    const z = splashSize(r), sd = this.seed++;
    this.ring({ x, y, t0: now, life: z.life * 2, r0: 0.5 * r, r1: z.ring, a: 0.55 });
    this.ring({ x, y, t0: now, life: z.life, r0: 0.4 * z.foam, r1: z.foam, a: 0.75 }, 2);
    for (let i = 0; i < z.drops; i++) {
      const s = this.slot(now), a = (i / z.drops) * Math.PI * 2 + hsh(i, sd) * 0.5, sp = z.reach * (0.6 + 0.6 * hsh(i + 9, sd)) / z.life;
      s.k = 1; s.life = z.life;
      Object.assign(s.bit, { k: 2, x: x + Math.cos(a) * 0.5 * r, y: y + Math.sin(a) * 0.3 * r, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6,
        vz: z.up * (0.7 + 0.5 * hsh(i + 20, sd)), life: z.life, size: 0.9 + 0.9 * hsh(i + 30, sd), seed: sd * 100 + i });
    }
  }

  /** Per frame, after the orc layer has rendered (its planted feet in `steps`): who is in the water, rings from the
   *  steps and from idling, the trail points, splashes on a hard arrival, a dragged chonk's spray. `depth` = waterDepth. */
  update(list: readonly Wader[], steps: readonly Step[], now: number, dt: number, river: [number, number], depth: (x: number, y: number) => number) {
    const t0 = performance.now();
    for (const w of this.ws.values()) w.seen = false;
    for (const c of list) {
      let w = this.ws.get(c.id);
      const d = depth(c.x, c.y), air = (c.z ?? 0) > 1, wet = d > 0.02;
      if (!w) {
        w = { wet, air, dragged: !!c.dr, speed: 0, x: c.x, y: c.y, r: c.r, seen: true, trail: Array.from({ length: TRAIL_N }, () => ({ x: 0, y: 0, t: -1e9 })), n: 0, head: 0,
          idleAt: now + 1000 * IDLE_EVERY * hsh(this.seed++, 3), splashAt: 0, sprayAt: 0, dirX: 0, dirY: 1 };
        this.ws.set(c.id, w);
        continue;
      }
      w.seen = true;
      const mv = Math.hypot(c.x - w.x, c.y - w.y), v = dt > 0 ? mv / dt : w.speed;
      const speed = mv > 120 ? v : w.speed + (v - w.speed) * Math.min(1, dt * 10); // a jump (thrown, respawn) counts at once
      if (mv > 0.01) { w.dirX = (c.x - w.x) / mv; w.dirY = (c.y - w.y) / mv; }
      const cur = { wet, air, dragged: !!c.dr, speed };
      if (now - w.splashAt > 500 && arrived(w, cur, c.r)) { this.splash(c.x, c.y, c.r, now); w.splashAt = now; }
      if (wet && !air) {
        // the trail: a point every TRAIL_STEP units along the path actually taken (a turn bends the wake)
        const last = w.trail[(w.head + TRAIL_N - 1) % TRAIL_N];
        if (w.n === 0 || Math.hypot(c.x - last.x, c.y - last.y) >= TRAIL_STEP) {
          const p = w.trail[w.head]; p.x = c.x; p.y = c.y; p.t = now; w.head = (w.head + 1) % TRAIL_N; w.n = Math.min(TRAIL_N, w.n + 1);
        }
        if (speed < 0.1 * c.r * 4.5 && now >= w.idleAt) { // idling: slow small rings
          this.ring(stepRing(c.x, c.y, c.r, d, now, this.seed++, true));
          w.idleAt = now + 1000 * IDLE_EVERY * (0.85 + 0.3 * hsh(this.seed, 5));
        }
        if (c.dr && now - w.sprayAt > 70) { // dragged through the water: spray thrown up at the front
          w.sprayAt = now;
          const sd = this.seed++;
          for (let i = 0; i < 3; i++) {
            const s = this.slot(now), a = Math.atan2(w.dirY, w.dirX) + (hsh(i, sd) - 0.5) * 1.6, sp = 60 + 90 * hsh(i + 5, sd);
            s.k = 1; s.life = 0.45;
            Object.assign(s.bit, { k: 2, x: c.x + w.dirX * 0.8 * c.r, y: c.y + w.dirY * 0.5 * c.r, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6,
              vz: 90 + 110 * hsh(i + 9, sd), life: 0.45, size: 0.8 + 0.8 * hsh(i + 13, sd), seed: sd * 10 + i });
          }
        }
      } else { w.n = 0; w.idleAt = Math.max(w.idleAt, now + 400); }
      w.wet = wet; w.air = air; w.dragged = !!c.dr; w.speed = speed; w.x = c.x; w.y = c.y; w.r = c.r;
    }
    for (const [id, w] of this.ws) if (!w.seen) this.ws.delete(id);
    for (const s of steps) { // a foot planted in the water: a ring where it went in
      const d = depth(s.x, s.y), w = this.ws.get(s.id);
      if (d > 0.02 && w && !w.air) this.ring(stepRing(s.x, s.y, s.r, d, now, this.seed++));
    }
    void river;
    wadeCost.update = performance.now() - t0;
  }

  /** Under the orcs: the rings (each drifting downstream from where it was made), each wader's wake along its trail and
   *  bow wave, and the back half of its foam ring. `line(id)` = the orc's water line (units), so the ring sits on it. */
  drawUnder(g2: CanvasRenderingContext2D, now: number, river: [number, number], line: (id: string) => number) {
    const t0 = performance.now();
    g2.save();
    g2.lineCap = "round";
    g2.strokeStyle = C_FOAM;
    for (const f of this.fx) {
      if (!f.on || f.k === 1) continue;
      const p = ringAt(f, now, river);
      if (!p) { if (now - f.t0 > f.life * 1000) f.on = false; continue; }
      if (f.k === 2) { // the splash's foam burst: a soft white bloom spreading and thinning
        blot(g2, p.x, p.y - 2, p.r, p.a); g2.globalAlpha = 1; continue;
      }
      g2.globalAlpha = p.a; g2.lineWidth = 1.2;
      g2.beginPath(); g2.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, Math.PI * 2); g2.stroke(); // (seen through the tilt: flattened)
    }
    g2.globalAlpha = 1;
    const t = now / 1000;
    for (const [id, w] of this.ws) {
      if (!w.wet || w.air) continue;
      const k = speedK(w.speed, w.r);
      if (k > 0.04 && w.n > 1) { // the wake: soft foam down each side of the path taken, spreading and drifting downstream
        for (let i = 0; i < w.n; i++) {
          const idx = (w.head + TRAIL_N - 1 - i) % TRAIL_N, p = w.trail[idx], q = w.trail[(idx + TRAIL_N - 1) % TRAIL_N];
          const nx = i < w.n - 1 ? p.x - q.x : w.dirX, ny = i < w.n - 1 ? p.y - q.y : w.dirY, l = Math.hypot(nx, ny) || 1;
          this.dir[0] = nx / l; this.dir[1] = ny / l;
          for (const s of SIDES) {
            const a = wakeArm(p, this.dir, s, w.r, k, now, river);
            if (a) blot(g2, a[0], a[1], 3 + 0.12 * w.r + 5 * (now - p.t) / 1000, a[2] * (w.dragged ? 1.6 : 1));
          }
          if (w.dragged) { const a = wakeArm(p, this.dir, 0, w.r, 1, now, river); if (a) blot(g2, a[0], a[1], 0.4 * w.r, a[2]); } // a dragged body's foam trail
        }
        // the bow wave: foam piled up in front, wider and stronger with speed, leaning downstream with the current
        const fx = w.x + w.dirX * 0.75 * w.r, fy = w.y + w.dirY * 0.45 * w.r + 0.06 * flowSpeed(w.x, river) * k;
        for (let j = -2; j <= 2; j++) {
          const sx = -w.dirY * j * 0.28 * w.r, sy = w.dirX * j * 0.18 * w.r, back = Math.abs(j) * 0.15 * w.r;
          blot(g2, fx + sx - w.dirX * back, fy + sy - w.dirY * back + 0.2 * Math.sin(t * 7 + j), 2.5 + 0.1 * w.r * (0.6 + k), (0.2 + 0.3 * k) * (1 - 0.18 * Math.abs(j)));
        }
      }
      this.foamRing(g2, id, w, line(id), t, true);
    }
    g2.restore();
    wadeCost.under = performance.now() - t0;
  }

  /** The foam ring where the body meets the surface (on the water line, lifted on screen with it), wobbling: the back
   *  half (`back`) before the orc, the front half after it. */
  private foamRing(g2: CanvasRenderingContext2D, id: string, w: W, ln: number, t: number, back: boolean) {
    if (ln < 1) return;
    const cx = w.x, cy = w.y - surfaceLift(ln), rx = 0.42 * w.r + 3, ry = 0.24 * w.r + 2, ph = hsh(id.length, w.r);
    g2.strokeStyle = C_FOAM;
    for (const [lw, a] of RING_PASSES) {
      g2.globalAlpha = a; g2.lineWidth = lw;
      g2.beginPath();
      for (let i = 0; i <= 12; i++) {
        const ang = (back ? Math.PI : 0) + (i / 12) * Math.PI, wob = 1 + 0.08 * Math.sin(ang * 3 + t * 4 + ph * 6) + 0.05 * Math.sin(ang * 5 - t * 5.3);
        const x = cx + Math.cos(ang) * rx * wob, y = cy + Math.sin(ang) * ry * wob;
        i ? g2.lineTo(x, y) : g2.moveTo(x, y);
      }
      g2.stroke();
    }
    g2.globalAlpha = 1;
  }

  /** Over the orcs: the front half of each foam ring, splash and spray droplets (falling back into the water). */
  drawOver(g2: CanvasRenderingContext2D, now: number, line: (id: string) => number) {
    const t0 = performance.now(), t = now / 1000;
    g2.save();
    g2.lineCap = "round";
    for (const [id, w] of this.ws) if (w.wet && !w.air) this.foamRing(g2, id, w, line(id), t, false);
    g2.fillStyle = C_FOAM;
    for (const f of this.fx) {
      if (!f.on || f.k !== 1) continue;
      const age = (now - f.t0) / 1000, p = bitAt(f.bit, age);
      if (p.left <= 0) { f.on = false; continue; }
      g2.globalAlpha = 0.85 * Math.min(1, p.left * 2);
      g2.beginPath(); g2.arc(p.x, p.y - p.h * TAN, f.bit.size, 0, Math.PI * 2); g2.fill();
    }
    g2.restore();
    wadeCost.over = performance.now() - t0;
    wadeCost.ms = wadeCost.update + wadeCost.under + wadeCost.over;
  }
}

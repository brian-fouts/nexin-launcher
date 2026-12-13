// Chonk Sticks' chonks wading the ford (inventory plan step 3c, docs/art/chonk-sticks.md "River: a wadeable ford" B):
// ripples and droplets from each footfall (at the planted foot, from the walk clip's contacts) and while idling (made in
// the world, drifting downstream), the wake (a foam V along the path a chonk really took) and the bow wave, the foam ring
// where the body meets the surface, splashes on a hard arrival and the spray of a drag. Numbers in chonkWadeLogic.ts;
// foam is the fountain's soft puff (chonkFountain blot), so both read as one water. The orc itself is cut at the water
// line by chonkOrcs (its `water` depth function). Built behind BANK_SWITCH.rockless.
// Draw order each frame: drawUnder() before the orc layer (rings, wakes, bow waves, the back half of each foam ring),
// drawOver() after it (the front half, foam bursts, splash/footfall/spray droplets).
// Per frame it allocates nothing: one pooled effect list, fixed trail rings per wader, no Map-entry arrays.
import { C_FOAM, blot } from "./chonkFountain";
import { TAN, bitAt, type Bit } from "./chonkFountainLogic";
import {
  IDLE_EVERY, TRAIL_N, TRAIL_STEP, arrived, bowWave, ringAt, speedK, splashSize, stepDrops, stepRing, surfaceLift, wakeArm,
  type Ring, type TrailPt,
} from "./chonkWadeLogic";
import type { Step } from "./chonkOrcs";

export type Wader = { id: string; x: number; y: number; r: number; dr?: boolean; z?: number };

/** One pooled effect: k 0 a ring, 1 a droplet (a fountain Bit), 2 a foam burst, 3 a splash's crown ring (thick, white). */
type Fx = Ring & { k: number; bit: Bit };
type W = { id: string; wet: boolean; air: boolean; dragged: boolean; speed: number; x: number; y: number; r: number; seen: boolean;
  trail: TrailPt[]; n: number; head: number; idleAt: number; splashAt: number; sprayAt: number; dirX: number; dirY: number };

const CAP = 96;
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
    let s: Fx | undefined, old = 0;
    for (let i = 0; i < this.fx.length; i++) {
      const x = this.fx[i];
      if (!x.on) { s = x; break; }
      if (x.t0 < this.fx[old].t0) old = i;
    }
    if (!s) {
      if (this.fx.length < CAP) { s = { x: 0, y: 0, t0: 0, life: 0, r0: 0, r1: 0, a: 0, on: false, k: 0, bit: { k: 2, x: 0, y: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, seed: 0 } }; this.fx.push(s); }
      else s = this.fx[old]; // full: the oldest goes
    }
    s.on = true; s.t0 = now;
    return s;
  }
  private ring(g: Omit<Ring, "on">, k = 0) { const s = this.slot(g.t0); s.x = g.x; s.y = g.y; s.life = g.life; s.r0 = g.r0; s.r1 = g.r1; s.a = g.a; s.k = k; }
  /** One droplet thrown from (x, y) at map angle a (rad), speed sp (units/s), up vz, for `life` s. */
  private drop(x: number, y: number, a: number, sp: number, vz: number, life: number, size: number, seed: number, now: number) {
    const s = this.slot(now), b = s.bit;
    s.k = 1; s.life = life;
    b.k = 2; b.x = x; b.y = y; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp * 0.6; b.vz = vz; b.life = life; b.size = size; b.seed = seed;
  }

  /** A splash where chonk radius r landed at (x, y): a crown of droplets, a white foam burst, a thick crown ring and a
   *  wide ring running out, all scaled with the chonk (splashSize). */
  splash(x: number, y: number, r: number, now: number) {
    const z = splashSize(r), sd = this.seed++;
    this.ring({ x, y, t0: now, life: z.life * 2.2, r0: 0.5 * r, r1: z.ring, a: 0.7 });
    this.ring({ x, y, t0: now, life: z.life * 0.8, r0: 0.45 * r, r1: 0.75 * z.ring, a: 0.95 }, 3);
    this.ring({ x, y, t0: now, life: z.life, r0: 0.5 * z.foam, r1: z.foam, a: 0.95 }, 2);
    for (let i = 0; i < z.drops; i++) {
      const a = (i / z.drops) * Math.PI * 2 + hsh(i, sd) * 0.5, sp = z.reach * (0.6 + 0.6 * hsh(i + 9, sd)) / z.life;
      this.drop(x + Math.cos(a) * 0.5 * r, y + Math.sin(a) * 0.3 * r, a, sp, z.up * (0.7 + 0.5 * hsh(i + 20, sd)), z.life, z.drop * (0.8 + 0.6 * hsh(i + 30, sd)), sd * 100 + i, now);
    }
  }

  /** Per frame, after the orc layer has rendered (its planted feet in `steps`): who is in the water, rings + droplets
   *  from the steps and rings from idling, the trail points, splashes on a hard arrival, a dragged chonk's spray.
   *  `depth` = waterDepth. */
  update(list: readonly Wader[], steps: readonly Step[], now: number, dt: number, river: [number, number], depth: (x: number, y: number) => number) {
    const t0 = performance.now();
    void river;
    for (const w of this.ws.values()) w.seen = false;
    for (const c of list) {
      let w = this.ws.get(c.id);
      const d = depth(c.x, c.y), air = (c.z ?? 0) > 1, wet = d > 0.02;
      if (!w) {
        w = { id: c.id, wet, air, dragged: !!c.dr, speed: 0, x: c.x, y: c.y, r: c.r, seen: true, trail: Array.from({ length: TRAIL_N }, () => ({ x: 0, y: 0, t: -1e9, k: 0 })), n: 0, head: 0,
          idleAt: now + 1000 * IDLE_EVERY * hsh(this.seed++, 3), splashAt: 0, sprayAt: 0, dirX: 0, dirY: 1 };
        this.ws.set(c.id, w);
        continue;
      }
      w.seen = true;
      const mv = Math.hypot(c.x - w.x, c.y - w.y), v = dt > 0 ? mv / dt : w.speed;
      const speed = mv > 120 ? v : w.speed + (v - w.speed) * Math.min(1, dt * 10); // a jump (thrown, respawn) counts at once
      if (mv > 0.01) { w.dirX = (c.x - w.x) / mv; w.dirY = (c.y - w.y) / mv; }
      if (now - w.splashAt > 500 && arrived(w, { wet, air, dragged: !!c.dr, speed }, c.r)) { this.splash(c.x, c.y, c.r, now); w.splashAt = now; }
      if (wet && !air) {
        // the trail: a point every TRAIL_STEP units along the path actually taken (a turn bends the wake), with its speed
        const last = w.trail[(w.head + TRAIL_N - 1) % TRAIL_N];
        if (w.n === 0 || Math.hypot(c.x - last.x, c.y - last.y) >= TRAIL_STEP) {
          const p = w.trail[w.head]; p.x = c.x; p.y = c.y; p.t = now; p.k = c.dr ? 1 : speedK(speed, c.r);
          w.head = (w.head + 1) % TRAIL_N; w.n = Math.min(TRAIL_N, w.n + 1);
        }
        if (speed < 0.1 * c.r * 4.5 && now >= w.idleAt) { // idling: slow small rings
          this.ring(stepRing(c.x, c.y, c.r, d, now, this.seed++, true));
          w.idleAt = now + 1000 * IDLE_EVERY * (0.85 + 0.3 * hsh(this.seed, 5));
        }
        if (c.dr && mv > 0.01 && now - w.sprayAt > 50) { // dragged through the water: spray and foam at the leading edge
          w.sprayAt = now;
          const sd = this.seed++, fx = c.x + w.dirX * 0.7 * c.r, fy = c.y + w.dirY * 0.45 * c.r, h = Math.atan2(w.dirY, w.dirX);
          for (let i = 0; i < 4; i++) this.drop(fx, fy, h + (hsh(i, sd) - 0.5) * 2.2, 70 + 110 * hsh(i + 5, sd), 100 + 120 * hsh(i + 9, sd), 0.45, 1.2 + hsh(i + 13, sd), sd * 10 + i, now);
          this.ring({ x: fx, y: fy, t0: now, life: 0.35, r0: 0.2 * c.r, r1: 0.45 * c.r, a: 0.6 }, 2);
        }
      } else { w.n = 0; w.idleAt = Math.max(w.idleAt, now + 400); }
      w.wet = wet; w.air = air; w.dragged = !!c.dr; w.speed = speed; w.x = c.x; w.y = c.y; w.r = c.r;
    }
    for (const w of this.ws.values()) if (!w.seen) this.ws.delete(w.id);
    for (const s of steps) { // a foot planted in the water: a ring where that foot went in and a few droplets off it
      const d = depth(s.x, s.y), w = this.ws.get(s.id);
      if (!(d > 0.02) || !w || w.air) continue;
      const sd = this.seed++;
      this.ring(stepRing(s.x, s.y, s.r, d, now, sd));
      const n = stepDrops(sd, d), h = Math.atan2(w.dirY, w.dirX);
      for (let i = 0; i < n; i++) this.drop(s.x, s.y, h + Math.PI + (hsh(i, sd) - 0.5) * 3, 25 + 45 * hsh(i + 3, sd), 70 + 60 * hsh(i + 7, sd), 0.4, 0.9 + 0.6 * hsh(i + 11, sd), sd * 10 + i, now);
    }
    wadeCost.update = performance.now() - t0;
  }

  /** Under the orcs: the rings (each drifting downstream from where it was made), each wader's wake (a foam V along its
   *  trail) and bow wave, and the back half of its foam ring. `line(id)` = the orc's water line (units). */
  drawUnder(g2: CanvasRenderingContext2D, now: number, river: [number, number], line: (id: string) => number) {
    const t0 = performance.now();
    g2.save();
    g2.lineCap = "round"; g2.lineJoin = "round";
    g2.strokeStyle = C_FOAM;
    for (const f of this.fx) {
      if (!f.on || f.k === 1 || f.k === 2) continue;
      const p = ringAt(f, now, river);
      if (!p) { if (now - f.t0 > f.life * 1000) f.on = false; continue; }
      g2.globalAlpha = p.a; g2.lineWidth = f.k === 3 ? 2 + 0.12 * f.r0 : 1.6;
      g2.beginPath(); g2.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, Math.PI * 2); g2.stroke(); // (seen through the tilt: flattened)
    }
    g2.globalAlpha = 1;
    const t = now / 1000;
    for (const w of this.ws.values()) {
      if (!w.wet || w.air) continue;
      if (w.n > 1) this.wake(g2, w, now, river);
      const ln = line(w.id), b = bowWave(w.dragged ? 1 : speedK(w.speed, w.r), w.r);
      if (b) { // the bow wave: a pale crescent in front round the heading, on the surface
        const h = Math.atan2(w.dirY, w.dirX), cy = w.y - surfaceLift(ln);
        g2.strokeStyle = C_FOAM;
        g2.globalAlpha = b.a * 0.35; g2.lineWidth = b.w * 2.6;
        g2.beginPath(); g2.ellipse(w.x, cy, b.rad, b.rad * 0.62, 0, h - b.half, h + b.half); g2.stroke();
        g2.globalAlpha = b.a; g2.lineWidth = b.w;
        g2.beginPath(); g2.ellipse(w.x, cy, b.rad * (1 + 0.03 * Math.sin(t * 9)), b.rad * 0.62, 0, h - b.half, h + b.half); g2.stroke();
      }
      this.foamRing(g2, w, ln, t, true);
    }
    g2.restore();
    wadeCost.under = performance.now() - t0;
  }

  /** The wake: two foam arms from the body's sides back along the trail (a V that bends with the path, spreading and
   *  drifting downstream), each a stroked line in segments fading with age; a dragged body adds a foam trail down the middle. */
  private wake(g2: CanvasRenderingContext2D, w: W, now: number, river: [number, number]) {
    for (const s of SIDES) {
      let px = 0, py = 0, has = false;
      for (let i = 0; i < w.n; i++) {
        const idx = (w.head + TRAIL_N - 1 - i) % TRAIL_N, p = w.trail[idx], q = w.trail[(idx + TRAIL_N - 1) % TRAIL_N];
        const nx = i < w.n - 1 ? p.x - q.x : w.dirX, ny = i < w.n - 1 ? p.y - q.y : w.dirY, l = Math.hypot(nx, ny) || 1;
        this.dir[0] = nx / l; this.dir[1] = ny / l;
        const a = wakeArm(p, this.dir, s, w.r, now, river);
        if (!a) { has = false; continue; }
        if (has) {
          g2.strokeStyle = C_FOAM;
          g2.globalAlpha = a[2] * 0.4; g2.lineWidth = 5 + 0.15 * w.r;
          g2.beginPath(); g2.moveTo(px, py); g2.lineTo(a[0], a[1]); g2.stroke();
          g2.globalAlpha = a[2]; g2.lineWidth = 1.6 + 0.04 * w.r;
          g2.beginPath(); g2.moveTo(px, py); g2.lineTo(a[0], a[1]); g2.stroke();
        }
        px = a[0]; py = a[1]; has = true;
        if (w.dragged && s === 1) { const m = wakeArm(p, this.dir, 0, w.r, now, river); if (m) blot(g2, m[0], m[1], 0.35 * w.r, m[2] * 0.8); }
      }
    }
    g2.globalAlpha = 1;
  }

  /** The foam ring where the body meets the surface (on the water line, lifted on screen with it), wobbling: the back
   *  half (`back`) before the orc, the front half after it. */
  private foamRing(g2: CanvasRenderingContext2D, w: W, ln: number, t: number, back: boolean) {
    if (ln < 1) return;
    const cx = w.x, cy = w.y - surfaceLift(ln), rx = 0.42 * w.r + 3, ry = 0.24 * w.r + 2, ph = hsh(w.id.length, w.r);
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

  /** Over the orcs: the front half of each foam ring, splash, footfall and spray droplets (falling back into the water). */
  drawOver(g2: CanvasRenderingContext2D, now: number, line: (id: string) => number, river: [number, number]) {
    const t0 = performance.now(), t = now / 1000;
    g2.save();
    g2.lineCap = "round";
    for (const w of this.ws.values()) if (w.wet && !w.air) this.foamRing(g2, w, line(w.id), t, false);
    for (const f of this.fx) { // foam bursts (a splash, a drag's leading edge): a white bloom thrown up round the body, over it
      if (!f.on || f.k !== 2) continue;
      const p = ringAt(f, now, river);
      if (!p) { if (now - f.t0 > f.life * 1000) f.on = false; continue; }
      blot(g2, p.x, p.y - 2, p.r, p.a); blot(g2, p.x, p.y - 2 - 0.15 * p.r, 0.55 * p.r, p.a);
    }
    g2.globalAlpha = 1;
    g2.fillStyle = C_FOAM;
    for (const f of this.fx) {
      if (!f.on || f.k !== 1) continue;
      const age = (now - f.t0) / 1000, p = bitAt(f.bit, age);
      if (p.left <= 0) { f.on = false; continue; }
      g2.globalAlpha = 0.9 * Math.min(1, p.left * 2);
      g2.beginPath(); g2.arc(p.x, p.y - p.h * TAN, f.bit.size, 0, Math.PI * 2); g2.fill();
    }
    g2.restore();
    wadeCost.over = performance.now() - t0;
    wadeCost.ms = wadeCost.update + wadeCost.under + wadeCost.over;
  }
}

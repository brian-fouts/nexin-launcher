// Flintlock Flags explosions, DOM-free (tested in flintlockFxLogic.test.ts). Owner 2026-12-11: "explosions ... has to
// look like an explosion. ideally it should leave a decal on the ground that fades with time". One blast is a white
// flash, a cluster of billowing fireballs that cool from yellow-white through orange to dark red, sooty smoke that
// rises and spreads after them, sparks thrown out on arcs, and a fast shockwave ring on the ground; the scorch mark
// it leaves fades away over SCORCH_MS.

export type PartKind = "flash" | "fire" | "smoke" | "spark";

/** One particle of a blast, relative to its centre (world units: x/y on the ground, z up; ms). */
export interface Part {
  kind: PartKind;
  x: number; y: number; z: number; // start offset
  vx: number; vy: number; vz: number; // units / s
  s0: number; s1: number; // size at birth and at death
  delay: number; life: number; // ms
  grav: number; // units / s^2 pulling down (sparks); negative rises (smoke)
  drag: number; // 1/s velocity decay
}

export const SCORCH_HOLD = 8000; // ms a scorch mark stays dark
export const SCORCH_MS = 25000; // ms until it is gone
export const RING_MS = 320; // the ground shockwave

/** The parts of one blast of radius r (the server's damage radius). rand: 0..1 (seeded in tests). */
export function explosionParts(r: number, rand: () => number = Math.random): Part[] {
  const out: Part[] = [];
  const k = Math.max(0.5, Math.min(2.2, r / 90)); // a bomb's 90 is the reference size
  const around = (sp: number) => {
    const a = rand() * Math.PI * 2;
    const m = sp * (0.4 + 0.6 * rand());
    return [Math.cos(a) * m, Math.sin(a) * m] as const;
  };
  out.push({ kind: "flash", x: 0, y: 0, z: 20, vx: 0, vy: 0, vz: 0, s0: 140 * k, s1: 260 * k, delay: 0, life: 140, grav: 0, drag: 0 });
  const fires = Math.round(9 + 5 * k);
  for (let i = 0; i < fires; i++) {
    const [vx, vy] = around(260 * k);
    out.push({ kind: "fire", x: vx * 0.04, y: vy * 0.04, z: 10 + rand() * 20 * k, vx, vy, vz: 60 + rand() * 180 * k,
      s0: (24 + rand() * 20) * k, s1: (70 + rand() * 50) * k, delay: rand() * 70, life: 380 + rand() * 260, grav: 0, drag: 4.5 });
  }
  const smokes = Math.round(8 + 4 * k);
  for (let i = 0; i < smokes; i++) {
    const [vx, vy] = around(120 * k);
    out.push({ kind: "smoke", x: vx * 0.1, y: vy * 0.1, z: 20 + rand() * 30 * k, vx, vy, vz: 40 + rand() * 50,
      s0: (40 + rand() * 30) * k, s1: (130 + rand() * 90) * k, delay: 120 + rand() * 200, life: 1500 + rand() * 1000,
      grav: -20, drag: 1.6 });
  }
  const sparks = Math.round(14 + 8 * k);
  for (let i = 0; i < sparks; i++) {
    const [vx, vy] = around(520 * k);
    out.push({ kind: "spark", x: 0, y: 0, z: 14, vx, vy, vz: 160 + rand() * 340, s0: 9, s1: 4, delay: rand() * 40,
      life: 420 + rand() * 380, grav: 900, drag: 1.2 });
  }
  return out;
}

/** Where a part is `t` ms after the blast (null before its delay or after its life), with its size and 0..1 age. */
export function partAt(p: Part, t: number): { x: number; y: number; z: number; size: number; age: number } | null {
  const u = t - p.delay;
  if (u < 0 || u >= p.life) return null;
  const s = u / 1000;
  // velocity v0 * e^(-drag t): distance v0 (1 - e^(-drag t)) / drag
  const f = p.drag ? (1 - Math.exp(-p.drag * s)) / p.drag : s;
  const age = u / p.life;
  return {
    x: p.x + p.vx * f, y: p.y + p.vy * f, z: Math.max(2, p.z + p.vz * f - 0.5 * p.grav * s * s),
    size: p.s0 + (p.s1 - p.s0) * Math.sqrt(age), age,
  };
}

/** Fire cools: white-yellow -> orange -> deep red -> soot, by age 0..1. [r, g, b] 0..1. */
export function fireColor(age: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [0, [1, 0.97, 0.8]], [0.2, [1, 0.78, 0.3]], [0.5, [1, 0.42, 0.08]], [0.8, [0.6, 0.12, 0.04]], [1, [0.18, 0.12, 0.1]],
  ];
  const a = Math.max(0, Math.min(1, age));
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i], [t0, c0] = stops[i - 1];
    if (a <= t1) {
      const f = (a - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return stops[stops.length - 1][1];
}

/** A part's opacity by kind and age. */
export function partAlpha(kind: PartKind, age: number): number {
  if (kind === "flash") return 1 - age;
  if (kind === "fire") return age < 0.1 ? age / 0.1 : 1 - Math.pow((age - 0.1) / 0.9, 1.6);
  if (kind === "smoke") return 0.55 * (age < 0.15 ? age / 0.15 : 1 - (age - 0.15) / 0.85);
  return 1 - age * age; // spark
}

/** A scorch mark's opacity `age` ms after the blast: dark for SCORCH_HOLD, then fading to nothing at SCORCH_MS. */
export function scorchAlpha(age: number): number {
  if (age <= SCORCH_HOLD) return 1;
  if (age >= SCORCH_MS) return 0;
  return 1 - (age - SCORCH_HOLD) / (SCORCH_MS - SCORCH_HOLD);
}

// ---------------------------------------------------------------- balls leave the muzzle (89006b01, art AD8)
// The server fires a shot from a point in front of the Gunner's chest (GUN_Z); the drawn gun's muzzle anchor rides the
// animated hands (the run's stride, the attack's kick). A ball is first seen a tick or two down its path (the view is
// one snapshot behind the events): it is drawn from the muzzle flash that fired it, and that offset eases out over
// BALL_EASE, so the ball leaves the barrel and joins the server's flight path (feedback 2026-12-17 AD5).
export const LAUNCH_SLOTS = 16; // shots remembered (a ring: a crank is 5 a second, a full match of 12 far fewer)
export const LAUNCH_AGE = 400; // ms a shot waits for its balls (the view is one snapshot behind the events)
export const LAUNCH_MATCH = 300; // world units: a ball first seen this near a shot's origin is one of its balls
export const LAUNCH_SIDE = 60; // world units: ... and its path passes this close to the origin (not someone else's ball)
export const BALL_EASE = 150; // ms for a ball to ease from the muzzle onto its server path

/** Shots' muzzle offsets and which ball came from which shot (fixed arrays; one map entry per ball in flight). */
export class BallLaunches {
  private x = new Float64Array(LAUNCH_SLOTS);
  private y = new Float64Array(LAUNCH_SLOTS);
  private d = new Float64Array(LAUNCH_SLOTS * 3);
  private t = new Float64Array(LAUNCH_SLOTS).fill(-1e12);
  private next = 0;
  private slot = new Map<number, number>(); // ball id -> launch slot (-1: none)
  private born = new Map<number, number>(); // ball id -> first drawn (ms)
  private back = new Map<number, number>(); // ball id -> how far down its path it was first seen, x (origin - seen)
  private backY = new Map<number, number>(); // ... and y

  /** A shot fired from (x, y) whose muzzle flash sat (dx, dy, dz) off the server's origin (dz up). */
  add(x: number, y: number, dx: number, dy: number, dz: number, now: number) {
    const i = this.next;
    this.next = (i + 1) % LAUNCH_SLOTS;
    this.x[i] = x; this.y[i] = y; this.t[i] = now;
    this.d[i * 3] = dx; this.d[i * 3 + 1] = dy; this.d[i * 3 + 2] = dz;
  }

  /** The draw offset of ball `id` at (x, y) now, moving (vx, vy), into out (x, y on the ground, z up): on its first
   *  frame the ball sits on the muzzle; false when none (no allocation past a ball's first frame). */
  offset(id: number, x: number, y: number, now: number, out: { x: number; y: number; z: number }, vx = 0, vy = 0): boolean {
    let i = this.slot.get(id);
    if (i === undefined) {
      i = -1;
      let best = LAUNCH_MATCH;
      const sp = Math.hypot(vx, vy);
      for (let k = 0; k < LAUNCH_SLOTS; k++) {
        if (now - this.t[k] > LAUNCH_AGE) continue;
        const ex = x - this.x[k], ey = y - this.y[k], r = Math.hypot(ex, ey);
        // a moving ball must be on its way out from this origin: ahead of it and on (near) its line
        if (sp > 0 && r > LAUNCH_SIDE && ((ex * vx + ey * vy) / sp < 0 || Math.abs(ex * vy - ey * vx) / sp > LAUNCH_SIDE)) continue;
        if (r < best) { best = r; i = k; }
      }
      this.slot.set(id, i);
      this.born.set(id, now);
      this.back.set(id, i < 0 ? 0 : this.x[i] - x);
      this.backY.set(id, i < 0 ? 0 : this.y[i] - y);
    }
    const k = 1 - (now - (this.born.get(id) ?? now)) / BALL_EASE;
    if (i < 0 || k <= 0) return false;
    out.x = (this.d[i * 3] + (this.back.get(id) ?? 0)) * k;
    out.y = (this.d[i * 3 + 1] + (this.backY.get(id) ?? 0)) * k;
    out.z = this.d[i * 3 + 2] * k;
    return true;
  }

  /** Forget balls first drawn over 5 s ago (every ball has landed by then). */
  prune(now: number) {
    for (const [id, t] of this.born) if (now - t > 5000) { this.born.delete(id); this.slot.delete(id); this.back.delete(id); this.backY.delete(id); }
  }

  get tracked() { return this.slot.size; }
}

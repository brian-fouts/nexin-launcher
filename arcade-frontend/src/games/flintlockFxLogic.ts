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

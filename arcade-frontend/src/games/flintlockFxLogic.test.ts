import { describe, expect, it } from "vitest";
import { BALL_EASE, BallLaunches, LAUNCH_AGE, LAUNCH_SLOTS, SCORCH_HOLD, SCORCH_MS, explosionParts, fireColor, partAlpha, partAt, scorchAlpha } from "./flintlockFxLogic";

const seeded = () => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

describe("explosions (owner: it has to look like an explosion)", () => {
  it("a blast is a flash, fireballs, smoke and sparks, and grows with the radius", () => {
    const small = explosionParts(90, seeded()), big = explosionParts(190, seeded());
    const count = (ps: ReturnType<typeof explosionParts>, k: string) => ps.filter((p) => p.kind === k).length;
    expect(count(small, "flash")).toBe(1);
    expect(count(small, "fire")).toBeGreaterThanOrEqual(10);
    expect(count(small, "smoke")).toBeGreaterThanOrEqual(8);
    expect(count(small, "spark")).toBeGreaterThanOrEqual(14);
    expect(big.length).toBeGreaterThan(small.length);
    expect(Math.max(...big.map((p) => p.s1))).toBeGreaterThan(Math.max(...small.map((p) => p.s1)));
  });

  it("fire bursts out and slows, smoke rises after it and lingers, sparks fall back", () => {
    const ps = explosionParts(90, seeded());
    const fire = ps.find((p) => p.kind === "fire")!, smoke = ps.find((p) => p.kind === "smoke")!, spark = ps.find((p) => p.kind === "spark")!;
    const f1 = partAt(fire, fire.delay + 100)!, f2 = partAt(fire, fire.delay + 300)!;
    const d1 = Math.hypot(f1.x, f1.y), d2 = Math.hypot(f2.x, f2.y);
    expect(d2).toBeGreaterThan(d1);
    expect(d2 - d1).toBeLessThan(d1); // slowing down
    expect(f2.size).toBeGreaterThan(f1.size); // billowing
    expect(smoke.delay).toBeGreaterThan(fire.delay - 1);
    expect(smoke.life).toBeGreaterThan(fire.life * 2);
    expect(partAt(smoke, smoke.delay + 1200)!.z).toBeGreaterThan(partAt(smoke, smoke.delay + 10)!.z);
    const top = partAt(spark, spark.delay + 150)!.z, later = partAt(spark, spark.delay + spark.life - 1)!.z;
    expect(later).toBeLessThan(top + 1);
    expect(partAt(fire, -1)).toBeNull();
    expect(partAt(fire, fire.delay + fire.life)).toBeNull();
  });

  it("fire cools from white-yellow to dark red; parts fade out", () => {
    const [, g0, b0] = fireColor(0), [r1, g1] = fireColor(0.6), end = fireColor(1);
    expect(g0).toBeGreaterThan(0.9);
    expect(b0).toBeGreaterThan(0.5);
    expect(r1).toBeGreaterThan(g1 * 2);
    expect(end[0]).toBeLessThan(0.3);
    for (const k of ["flash", "fire", "smoke", "spark"] as const) expect(partAlpha(k, 0.999)).toBeLessThan(0.05);
    expect(partAlpha("fire", 0.2)).toBeGreaterThan(0.8);
  });

  it("scorch marks stay dark a while, then fade to nothing", () => {
    expect(scorchAlpha(0)).toBe(1);
    expect(scorchAlpha(SCORCH_HOLD)).toBe(1);
    expect(scorchAlpha((SCORCH_HOLD + SCORCH_MS) / 2)).toBeCloseTo(0.5);
    expect(scorchAlpha(SCORCH_MS)).toBe(0);
  });
});

describe("balls leave the muzzle (89006b01, AD8)", () => {
  it("a new ball near a fresh shot starts on its muzzle offset and eases onto the server path in BALL_EASE", () => {
    const b = new BallLaunches(), o = { x: 0, y: 0, z: 0 };
    b.add(100, 100, 12, -6, 9, 1000);
    // first seen 30 units down its path: drawn on the muzzle (origin + offset), not where the server has it
    expect(b.offset(7, 130, 100, 1050, o, 2600, 0)).toBe(true);
    expect([130 + o.x, 100 + o.y, o.z]).toEqual([112, 94, 9]);
    expect(b.offset(7, 160, 100, 1050 + BALL_EASE / 2, o)).toBe(true);
    expect(o.x).toBeCloseTo(-9);
    expect(b.offset(7, 200, 100, 1050 + BALL_EASE, o)).toBe(false);
  });

  it("matches the nearest fresh shot; old shots, far balls and gadgets far away get none", () => {
    const b = new BallLaunches(), o = { x: 0, y: 0, z: 0 };
    b.add(0, 0, 1, 0, 0, 0);
    b.add(1000, 0, 2, 0, 0, 0);
    expect(b.offset(1, 990, 10, 100, o) && o.x).toBe(2 + 10); // the muzzle offset plus the way back to its origin
    expect(b.offset(2, 5000, 0, 100, o)).toBe(false);
    expect(b.offset(3, 0, 0, LAUNCH_AGE + 1, o)).toBe(false);
  });

  it("a ball flying toward or past a shot's origin is not that shot's ball", () => {
    const b = new BallLaunches(), o = { x: 0, y: 0, z: 0 };
    b.add(0, 0, 1, 0, 0, 0);
    expect(b.offset(1, 200, 0, 50, o, -2600, 0)).toBe(false); // incoming, not leaving
    expect(b.offset(2, 200, 150, 50, o, 2600, 0)).toBe(false); // its line passes 150 units off the origin
    expect(b.offset(3, 200, 10, 50, o, 2600, 0)).toBe(true); // on its way out
  });

  it("forgets balls after 5 s; the ring holds LAUNCH_SLOTS shots", () => {
    const b = new BallLaunches(), o = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < LAUNCH_SLOTS + 4; i++) b.add(i * 1000, 0, i, 0, 0, 0);
    expect(b.offset(1, (LAUNCH_SLOTS + 3) * 1000, 0, 10, o) && o.x).toBe(LAUNCH_SLOTS + 3);
    expect(b.offset(2, 0, 0, 10, o)).toBe(false); // slot 0 was reused by shot 16
    b.prune(6000);
    expect(b.tracked).toBe(0);
  });
});

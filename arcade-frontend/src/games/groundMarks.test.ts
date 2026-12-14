import { describe, expect, it } from "vitest";
import { archerShot, ARROW_LEN, arrowPose, CAP, dragonBlast, FADE, FRESH, heat, heatTell, HEADROOM, KIND, LIFE, markAlpha, MarkPool, shadowTell, STICK } from "./groundMarksLogic";

const seeded = (seed = 7) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const anywhere = () => true;

describe("Shroom World ground marks (tech D4)", () => {
  it("live for their lifetime, fade out over FADE, then free their slot", () => {
    const pool = new MarkPool(CAP, seeded());
    const hole = pool.spawn(KIND.hole, 10, 10, 0);
    const crater = pool.spawn(KIND.crater, 50, 50, 0);
    expect(markAlpha(hole, LIFE[KIND.hole] - 1)).toBe(1);
    expect(markAlpha(hole, LIFE[KIND.hole] + FADE / 2)).toBeCloseTo(0.5);
    expect(LIFE[KIND.hole]).toBe(45_000);
    expect(LIFE[KIND.arrow]).toBe(45_000);
    expect(LIFE[KIND.crater]).toBe(60_000);
    pool.update(LIFE[KIND.hole] + FADE);
    expect(hole.live).toBe(false);
    expect(crater.live).toBe(true);
    pool.update(LIFE[KIND.crater] + FADE);
    expect(pool.count()).toBe(0);
  });

  it("never holds more than 150; the oldest fade first", () => {
    const pool = new MarkPool(CAP, seeded());
    expect(CAP).toBe(150);
    for (let i = 0; i < 1000; i++) {
      pool.spawn(KIND.hole, i, 0, i * 10);
      expect(pool.count()).toBeLessThanOrEqual(150);
    }
    // the newest are fully visible; anything fading is older than everything still at full strength
    const now = 9990;
    const live = pool.marks.filter((m) => m.live).sort((a, b) => a.seq - b.seq);
    const fading = live.filter((m) => m.die - FADE <= now), solid = live.filter((m) => m.die - FADE > now);
    expect(solid.length).toBe(CAP - HEADROOM);
    expect(Math.max(...fading.map((m) => m.seq))).toBeLessThan(Math.min(...solid.map((m) => m.seq)));
    expect(markAlpha(live[live.length - 1], now)).toBe(1);
  });

  it("reuses its slots: no new mark objects after warm-up", () => {
    const pool = new MarkPool(CAP, seeded());
    const before = new Set(pool.marks);
    for (let i = 0; i < 2000; i++) archerShot(pool, seeded(i), i * 100, 0, 0, 64, 64, 22.4, 32, anywhere);
    for (let i = 0; i < 300; i++) dragonBlast(pool, seeded(i), i * 100, 128, 128, 44.8);
    expect(pool.marks.length).toBe(CAP);
    for (const m of pool.marks) expect(before.has(m)).toBe(true);
    for (const m of pool.marks) for (const v of Object.values(m)) expect(typeof v === "object").toBe(false);
  });

  it("an archer's shots: holes inside the blast circle, a few arrows leaning back toward the archer", () => {
    const pool = new MarkPool(CAP, seeded(3));
    const rng = seeded(11);
    const T = 32, r = 0.7 * T, post = [64, -64], spot = [64, 64];
    for (let i = 0; i < 100; i++) archerShot(pool, rng, i * 10, post[0], post[1], spot[0], spot[1], r, T, anywhere);
    const holes = pool.marks.filter((m) => m.live && m.kind === KIND.hole);
    const arrows = pool.marks.filter((m) => m.live && m.kind === KIND.arrow);
    expect(holes.length).toBe(100);
    for (const h of holes) {
      expect(Math.hypot(h.x - spot[0], h.y - spot[1])).toBeLessThanOrEqual(r);
      expect(h.size).toBeGreaterThanOrEqual(0.08 * T); expect(h.size).toBeLessThanOrEqual(0.12 * T);
    }
    expect(arrows.length / 100).toBeGreaterThan(STICK - 0.15); expect(arrows.length / 100).toBeLessThan(STICK + 0.15);
    const o = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
    for (const a of arrows) {
      // steep and mostly buried (step 8: a stick with a tuft, not a flag)
      expect(a.tilt * 180 / Math.PI).toBeGreaterThanOrEqual(60); expect(a.tilt * 180 / Math.PI).toBeLessThanOrEqual(75);
      expect(a.size).toBe(ARROW_LEN * T); // the same scale as in flight
      arrowPose(a, a.born, o);
      expect(o.y).toBeGreaterThan(0); // the nock stands above the ground ...
      expect(o.y + o.dy * a.size).toBeLessThan(0); // ... the head is in it
      expect(Math.hypot(o.x - post[0], o.z - post[1])).toBeLessThan(Math.hypot(a.x - post[0], a.y - post[1])); // leans toward the archer
      const shown = a.size * (1 - a.bury);
      expect(shown).toBeGreaterThanOrEqual(0.17 * T - 1e-9); expect(shown).toBeLessThanOrEqual(0.23 * T + 1e-9);
      expect(o.y).toBeGreaterThan(0.15 * T); // the nock's height: most of the short shaft stands up
    }
  });

  it("stuck arrows sink into the ground as they fade", () => {
    const pool = new MarkPool(CAP, seeded());
    let a = null;
    for (let i = 0; i < 50 && !a; i++) { archerShot(pool, seeded(i), 0, 0, 0, 64, 64, 22, 32, anywhere); a = pool.marks.find((m) => m.live && m.kind === KIND.arrow) ?? null; }
    const o = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
    const up = arrowPose(a!, 0, o).y;
    expect(arrowPose(a!, a!.die - FADE / 2, o).y).toBeLessThan(up);
    expect(arrowPose(a!, a!.die, o).y).toBeCloseTo(0);
  });

  it("marks stay off the void and the checkpoint bands", () => {
    const pool = new MarkPool(CAP, seeded());
    for (let i = 0; i < 200; i++) archerShot(pool, seeded(i), 0, 0, 0, 64, 64, 22, 32, (x) => x < 64);
    expect(pool.marks.filter((m) => m.live).every((m) => m.x < 64)).toBe(true);
    expect(archerShot(pool, seeded(), 0, 0, 0, 64, 64, 22, 32, () => false)).toBeNull();
  });

  it("a dragon blast leaves one crater, its scorch past the blast radius, glowing hot for FRESH ms", () => {
    const pool = new MarkPool(CAP, seeded());
    dragonBlast(pool, seeded(), 1000, 100, 100, 44.8);
    const c = pool.marks.find((m) => m.live)!;
    expect(c.kind).toBe(KIND.crater);
    expect(c.size).toBeCloseTo(44.8 * 1.2);
    expect(heat(c, 1000)).toBe(1);
    expect(heat(c, 1000 + FRESH)).toBe(0);
  });

  it("tells: the archer's shadow only near the end of the fuse; the dragon's heat spreads over the whole fuse", () => {
    expect(shadowTell(0.3, false)).toBe(0);
    expect(shadowTell(0.8, false)).toBeGreaterThan(0);
    expect(shadowTell(1, false)).toBe(1);
    expect(shadowTell(1, true)).toBe(0); // the arrow has landed
    expect(heatTell(0.5, false)).toBeGreaterThan(0); // a soft glow well before (its hot core: breathFxLogic.test.ts)
    expect(heatTell(0.5, false)).toBeLessThan(heatTell(0.95, false));
    expect(heatTell(0, true)).toBe(1);
  });
});

describe("the path's area (marks are clipped to it)", () => {
  it("is every non-void tile, one run per stretch of a row", async () => {
    const { pathRuns } = await import("./groundMarksLogic");
    expect(pathRuns(["##__#", "_C__#", "#####"])).toEqual([[0, 2, 2], [1, 0, 4]]);
  });
});

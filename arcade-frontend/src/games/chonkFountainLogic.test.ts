import { describe, expect, it } from "vitest";
import {
  BASIN, FOUNTAIN_FRAME, FOUNTAIN_R, FOUNTAIN_SCALE, OCCLUDER, RIM_H, RIPPLE_EVERY, TAN, WAKE_ANGLE, biteBurst, bitAt, bowWidth,
  contactPoint, fountainAt, fountainPlace, hitDistance, reflectOff, ripple, sparkBurst, spoutArc, toScreen, wakePoint,
} from "./chonkFountainLogic";
import { MU } from "./chonkBankLogic";
import { BANK_SWITCH } from "./chonkBankLogic";
import { FX, FY, GRAPPLE, HOOK, WADERS, eventsBetween, grappleAt, grapplePlan, hookAt, hookPlan, waderAt } from "./chonkFountainScene";

const RIVER: [number, number] = [540, 1088];

describe("the fountain's place and size (chonk.py FOUNTAIN = (MID, H / 2, 45))", () => {
  it("stands at the river's middle with the server's radius, behind the step 3 switch (off live)", () => {
    expect(fountainAt(RIVER, 612)).toEqual([814, 306]);
    expect(FOUNTAIN_R).toBe(45);
    expect([FX, FY]).toEqual([814, 306]);
    expect(BANK_SWITCH.rockless).toBe(false);
  });
  it("the stone's bottom course is the collision circle (the drawn waterline matches it)", () => {
    expect(BASIN.rOut).toBe(FOUNTAIN_R);
    expect(BASIN.rTop).toBeLessThanOrEqual(FOUNTAIN_R);
    expect(Math.abs(BASIN.rTop - FOUNTAIN_R)).toBeLessThanOrEqual(6);
  });
  it("is 2 m across and at most ~1.6 m tall, the rim an orc's thigh", () => {
    expect((2 * FOUNTAIN_R) / MU).toBeCloseTo(2, 5);
    expect(BASIN.head.top / MU).toBeLessThanOrEqual(1.6);
    expect(RIM_H / MU).toBeGreaterThan(0.6);
    expect(RIM_H / MU).toBeLessThan(0.85);
    expect(BASIN.water).toBeLessThan(RIM_H);
  });
  it("the sprite frame holds the stone, the head and the shadow down-right", () => {
    const { x0, y0, w, h } = FOUNTAIN_FRAME;
    expect(x0).toBeLessThan(-FOUNTAIN_R);
    expect(x0 + w).toBeGreaterThan(FOUNTAIN_R + 15); // the cast shadow
    expect(y0).toBeLessThan(BASIN.head.z - BASIN.head.top * TAN);
    expect(y0 + h).toBeGreaterThan(FOUNTAIN_R + 8);
    expect(fountainPlace(814, 306)).toEqual([814 + x0, 306 + y0, w, h]);
  });
  it("the sprite is sharp at 1920x1080 (>= 2.3 px per unit: dpr 2) and within 512 px", () => {
    expect(FOUNTAIN_SCALE).toBeGreaterThanOrEqual(2.3);
    expect(Math.max(FOUNTAIN_FRAME.w, FOUNTAIN_FRAME.h) * FOUNTAIN_SCALE).toBeLessThanOrEqual(512);
    // (the 250 KB budget: tools/fountain-bake/save.mjs refuses to write a bigger sprite)
  });
  it("a height shows TAN higher on screen (the orcs' camera)", () => {
    expect(toScreen(814, 306, 10, 0, 5)).toEqual([824, 311]);
    expect(toScreen(814, 306, 0, 10, 0)[1]).toBeCloseTo(306 - 10 * TAN, 9);
  });
  it("the orcs' occluder sits inside the stone (no orc pixel cut where the sprite has none)", () => {
    expect(OCCLUDER.r).toBeLessThan(FOUNTAIN_R);
    expect(OCCLUDER.h).toBeLessThan(RIM_H);
    expect(OCCLUDER.head.h).toBeLessThan(BASIN.head.top);
  });
});

describe("hooks off the stone", () => {
  it("hit distance: head-on, glancing and a miss", () => {
    expect(hitDistance(600, 306, 1, 0, 814, 306, 13)).toBeCloseTo(814 - 45 - 13 - 600, 9);
    expect(hitDistance(600, 306 + 50, 1, 0, 814, 306, 13)).toBeLessThan(Infinity);
    expect(hitDistance(600, 306 + 59, 1, 0, 814, 306, 13)).toBe(Infinity);
    expect(hitDistance(900, 306, 1, 0, 814, 306, 13)).toBe(Infinity); // flying away
  });
  it("reflects with the circle-normal mirror: head-on comes straight back, the speed is kept", () => {
    const [rx, ry] = reflectOff(1, 0, 814 - 58, 306, 814, 306);
    expect(rx).toBeCloseTo(-1, 9); expect(ry).toBeCloseTo(0, 9);
    for (const a of [0.2, 0.7, 1.1, -0.9]) {
      const hx = 814 - 58 * Math.cos(a), hy = 306 - 58 * Math.sin(a), [dx, dy] = [1, 0];
      const [qx, qy] = reflectOff(dx, dy, hx, hy, 814, 306), nx = (hx - 814) / 58, ny = (hy - 306) / 58;
      expect(Math.hypot(qx, qy)).toBeCloseTo(1, 9);
      expect(qx * nx + qy * ny).toBeCloseTo(-(dx * nx + dy * ny), 9); // normal part flips
      expect(qx * -ny + qy * nx).toBeCloseTo(dx * -ny + dy * nx, 9); // tangent part kept
    }
  });
  it("the touch is on the stone, toward the hook", () => {
    const [cx, cy] = contactPoint(814 - 58, 306, 814, 306);
    expect(cx).toBeCloseTo(769, 9); expect(cy).toBeCloseTo(306, 9);
  });
});

describe("sparks, chips and dust (brief D)", () => {
  const n: [number, number] = [-1, 0];
  it("a bounce: 6-10 sparks for 0.2-0.25 s in a narrow cone off the reflection, never into the stone; 2-3 chips down within 0.3 s; droplets", () => {
    for (let seed = 1; seed < 40; seed++) {
      const bits = sparkBurst(769, 306, -0.8, 0.6, n[0], n[1], seed);
      const sp = bits.filter((b) => b.k === 0), ch = bits.filter((b) => b.k === 1);
      expect(sp.length).toBeGreaterThanOrEqual(6); expect(sp.length).toBeLessThanOrEqual(10);
      for (const c of ch) expect(c.life).toBeLessThanOrEqual(0.3);
      expect(ch.length).toBeGreaterThanOrEqual(2); expect(ch.length).toBeLessThanOrEqual(3);
      expect(bits.some((b) => b.k === 2)).toBe(true);
      for (const b of sp) {
        expect(b.life).toBeGreaterThanOrEqual(0.2); expect(b.life).toBeLessThanOrEqual(0.25);
        expect(Math.hypot(b.vx, b.vy)).toBeGreaterThanOrEqual(420); // fast
        expect((b.vx * -0.8 + b.vy * 0.6) / Math.hypot(b.vx, b.vy)).toBeGreaterThan(Math.cos(0.5)); // no wide fan
        expect((b.vx * n[0] + b.vy * n[1]) / Math.hypot(b.vx, b.vy)).toBeGreaterThan(0.1);
      }
    }
    expect(sparkBurst(769, 306, -0.8, 0.6, -1, 0, 7)).toEqual(sparkBurst(769, 306, -0.8, 0.6, -1, 0, 7));
  });
  it("a grapple bite: a dust puff (0.6 s) and 2-3 chips, no sparks", () => {
    const bits = biteBurst(769, 306, -1, 0, 3);
    expect(bits.filter((b) => b.k === 3).length).toBeGreaterThanOrEqual(3);
    expect(bits.filter((b) => b.k === 3).every((b) => b.life === 0.6)).toBe(true);
    const ch = bits.filter((b) => b.k === 1).length;
    expect(ch).toBeGreaterThanOrEqual(2); expect(ch).toBeLessThanOrEqual(3);
    expect(bits.some((b) => b.k === 0)).toBe(false);
  });
  it("a particle fades out over its life and never goes under the water", () => {
    const b = sparkBurst(769, 306, -1, 0, -1, 0, 5).find((x) => x.k === 1)!;
    expect(bitAt(b, 0).left).toBe(1);
    expect(bitAt(b, b.life).left).toBe(0);
    for (let t = 0; t <= b.life; t += 0.01) expect(bitAt(b, t).h).toBeGreaterThanOrEqual(0);
    expect(bitAt(b, 0.05).h).toBeGreaterThan(0); // chips fly up first
  });
});

describe("the water round it (brief C)", () => {
  it("ripples grow from the stone, drift downstream and fade; more than one alive, out of step (no loop seen)", () => {
    for (let t = 5; t < 12; t += 0.37) {
      const live = [...Array(12).keys()].map((i) => ripple(t, i)).filter(Boolean);
      expect(live.length).toBeGreaterThanOrEqual(2);
    }
    const a = ripple(4, 2)!, b = ripple(5, 2)!;
    expect(b.r).toBeGreaterThan(a.r); expect(b.dy).toBeGreaterThan(a.dy); expect(b.a).toBeLessThan(a.a);
    expect(a.r).toBeGreaterThan(FOUNTAIN_R);
    const gaps = [1, 2, 3, 4].map((i) => ripple(i * RIPPLE_EVERY + 1, i)!.r - ripple(i * RIPPLE_EVERY + 1, i - 1)!.r);
    expect(new Set(gaps.map((g) => g.toFixed(3))).size).toBeGreaterThan(1);
  });
  it("the V wake runs downstream from abeam on both sides, spreading at the wake angle", () => {
    const [lx0, ly0] = wakePoint(814, 306, -1, 0), [rx0, ry0] = wakePoint(814, 306, 1, 0);
    expect(814 - lx0).toBeCloseTo(rx0 - 814, 9); expect(ly0).toBe(ry0);
    const [lx1, ly1] = wakePoint(814, 306, -1, 1);
    expect(ly1).toBeGreaterThan(ly0); expect(lx1).toBeLessThan(lx0);
    expect(Math.atan2(lx0 - lx1, ly1 - ly0)).toBeCloseTo(WAKE_ANGLE, 9);
  });
  it("the bow wave is thickest head-on upstream, thin abeam", () => {
    expect(bowWidth(-Math.PI / 2)).toBeGreaterThan(bowWidth(-0.1));
    expect(bowWidth(-Math.PI / 2)).toBeGreaterThan(5);
  });
  it("the spout runs from the head's mouth down into the basin's water", () => {
    const pts = spoutArc(814, 306);
    expect(pts[0]).toEqual(toScreen(814, 306, ...BASIN.head.mouth));
    const [ex, ey] = pts.at(-1)!, wy = 306 - BASIN.water * TAN;
    expect(Math.hypot(ex - 814, ey - wy)).toBeLessThan(BASIN.rTop - BASIN.wall);
    expect(ey).toBeGreaterThan(pts[0][1]); // it falls toward the camera's side of the basin
  });
});

describe("the preview scene (Menagerie: Chonk fountain)", () => {
  it("the thrown hook flies to the stone, bounces off by the mirror rule and comes home", () => {
    const p = hookPlan();
    expect(Math.hypot(p.hx - FX, p.hy - FY)).toBeCloseTo(FOUNTAIN_R + HOOK.r, 6);
    const at = hookAt(p.tHit)!;
    expect(at[0]).toBeCloseTo(p.hx, 6); expect(at[1]).toBeCloseTo(p.hy, 6);
    expect(hookAt(p.tBack + 0.1)).toBeNull();
    const after = hookAt(p.tHit + 0.05)!;
    expect(Math.hypot(after[0] - FX, after[1] - FY)).toBeGreaterThan(FOUNTAIN_R + HOOK.r); // off the stone, never through it
  });
  it("the grapple bites the rim and its pull ends just outside the stone, in the water", () => {
    const g = grapplePlan();
    expect(Math.hypot(g.bx - FX, g.by - FY)).toBeCloseTo(FOUNTAIN_R + GRAPPLE.r, 6);
    expect(Math.hypot(g.px - FX, g.py - FY)).toBeGreaterThanOrEqual(FOUNTAIN_R + GRAPPLE.me);
    expect(g.px).toBeGreaterThan(RIVER[0]); expect(g.px).toBeLessThan(RIVER[1]);
    expect(grappleAt(g.tBite + 0.01).hook).toBeNull();
  });
  it("one spark and one bite per loop, at their times", () => {
    const p = hookPlan(), g = grapplePlan();
    let sparks = 0, bites = 0;
    for (let t = 0; t < 20; t += 1 / 30) for (const e of eventsBetween(t, t + 1 / 30)) e.k === "spark" ? sparks++ : bites++;
    expect(sparks).toBe(Math.floor((20 - p.tHit) / p.period) + 1);
    expect(bites).toBe(Math.floor((20 - g.tBite) / g.period) + 1);
  });
  it("the waders stay in the water and never walk into the stone", () => {
    for (const w of WADERS) for (let t = 0; t < 40; t += 0.1) {
      const [x, y] = waderAt(w, t);
      expect(Math.hypot(x - FX, y - FY)).toBeGreaterThan(FOUNTAIN_R + w.r);
      expect(x - w.r).toBeGreaterThan(RIVER[0]); expect(x + w.r).toBeLessThan(RIVER[1]);
      expect(y - w.r).toBeGreaterThanOrEqual(0); expect(y + w.r).toBeLessThanOrEqual(612);
    }
  });
});

describe("hits are shown when the drawn hook gets there (the client draws 100 ms behind the server)", () => {
  it("a bite stamped for later holds from then until its pull ends", async () => {
    const { FountainFx } = await import("./chonkFountain");
    const fx = new FountainFx(814, 306);
    fx.bite(814 - 58, 306, 13, 0.5, "grap", 1100); // the event came at 1000, stamped at 1000 + the 100 ms delay
    expect(fx.holds(1050)).toHaveLength(0);
    const h = fx.holds(1100);
    expect(h).toHaveLength(1); expect(h[0].o).toBe("grap");
    expect(Math.hypot(h[0].x - 814, h[0].y + (RIM_H - 2) * TAN - 306)).toBeCloseTo(BASIN.rTop - 2, 6); // on the rim top
    expect(fx.holds(1599)).toHaveLength(1);
    expect(fx.holds(1600)).toHaveLength(0);
  });
});

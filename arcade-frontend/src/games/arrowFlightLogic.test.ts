import { describe, expect, it } from "vitest";
import { ARCHER_HEIGHT, DRAW, FLIGHT, flightPose, flightTime, HOLD, MIN_LAND, nockedPose, PEAK, planArc, settleTime, SHOOT, shootClip,
  TURN, type FlightPath, type Pose } from "./arrowFlightLogic";
import { arrowPose, ARROW_LEN, KIND, MarkPool, TILT } from "./groundMarksLogic";
import { SHROOM_ROSTER } from "./modelLayerLogic";

const T = 32, DEG = Math.PI / 180;
const pose = (): Pose => ({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 });
const head = (p: Pose, size: number) => [p.x + p.dx * size, p.y + p.dy * size, p.z + p.dz * size];

/** A flight from a head at (0, h0, 0) to the spot (D, 0, 0) that sticks at the landing angle (as archerLoose does). */
function path(D: number, h0: number, tilt: number, stick = true): FlightPath {
  const arc = planArc(D, h0, tilt, { H: 0, land: 0 });
  const st = Math.min(TILT[1], Math.max(TILT[0], arc.land / DEG)) * DEG;
  return { sx: 0, sy: h0, sz: 0, d0x: 1, d0y: -0.1, d0z: 0, ex: D, ez: 0, H: arc.H, t0: 1000, dur: 1000 * flightTime(D, T),
    size: ARROW_LEN * T, stick, bury: 1 - 0.2 / ARROW_LEN, sdx: Math.cos(st), sdy: -Math.sin(st), sdz: 0 };
}

describe("the archer's shoot clip (brief step 8: the draw is held until the release frame)", () => {
  it("is off until the draw, holds the full draw, lands on RELEASE at the release, then follows through to its end", () => {
    expect(shootClip(DRAW + HOLD + 0.01)).toBe(-1);
    expect(shootClip(DRAW + HOLD)).toBeCloseTo(SHOOT.start, 6);
    expect(shootClip(HOLD)).toBeCloseTo(SHOOT.full, 6);
    expect(shootClip(0)).toBeCloseTo(SHOOT.release, 6);
    expect(shootClip(-(SHOOT.end - SHOOT.release))).toBeCloseTo(SHOOT.end, 6);
    expect(shootClip(-(SHOOT.end - SHOOT.release) - 0.01)).toBe(-1);
    let prev = -1;
    for (let u = DRAW + HOLD; u >= -(SHOOT.end - SHOOT.release); u -= 0.01) { const c = shootClip(u); expect(c).toBeGreaterThanOrEqual(prev); prev = c; }
    // the hold covers the clip's full-draw stretch: the hands barely move there (HAND data), so stretching it holds the aim
    expect(SHOOT.full).toBeLessThan(SHOOT.release);
  });
});

describe("arrow flight (SW18, brief step 8)", () => {
  it("lasts 0.3-0.5 s", () => {
    for (let d = 0; d < 10 * T; d += 3) { const f = flightTime(d, T); expect(f).toBeGreaterThanOrEqual(FLIGHT[0]); expect(f).toBeLessThanOrEqual(FLIGHT[1]); }
  });

  it("peaks 0.3-0.45 x the shot distance over the straight line and comes down at 55 deg or steeper", () => {
    for (let D = 1.2 * T; D <= 7 * T; D += 4) for (const h0 of [0.6, 0.75, 0.9].map((k) => k * ARCHER_HEIGHT)) for (let t = TILT[0]; t <= TILT[1]; t += 5) {
      const a = planArc(D, h0, t * DEG, { H: 0, land: 0 }), C = Math.hypot(D, h0);
      expect(a.H / C).toBeGreaterThanOrEqual(PEAK[0] - 1e-9);
      expect(a.H / C).toBeLessThanOrEqual(PEAK[1] + 1e-9);
      expect(a.land / DEG).toBeGreaterThanOrEqual(MIN_LAND - 1e-9);
      expect(Math.abs(Math.min(TILT[1], Math.max(TILT[0], a.land / DEG)) - a.land / DEG)).toBeLessThanOrEqual(10); // stuck within ~10 deg
    }
  });

  it("starts at the bow, lands on the spot at blast time, nose on the arc's tangent", () => {
    const f = path(3 * T, 40, 68 * DEG), o = pose();
    expect(head(flightPose(f, f.t0, o), f.size).map((v) => +v.toFixed(6))).toEqual([0, 40, 0]);
    const end = head(flightPose(f, f.t0 + f.dur - 1e-6, o), f.size);
    expect(end[0]).toBeCloseTo(f.ex, 3); expect(end[1]).toBeCloseTo(0, 3); expect(end[2]).toBeCloseTo(f.ez, 3);
    for (let t = f.t0 + TURN; t < f.t0 + f.dur - 2; t += 5) { // the nose along the head's motion
      const a = head(flightPose(f, t, o), f.size), b = head(flightPose(f, t + 1, o), f.size);
      const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...v);
      flightPose(f, t, o);
      expect(o.dx * v[0] / n + o.dy * v[1] / n + o.dz * v[2] / n).toBeGreaterThan(0.999);
      expect(o.dz).toBeCloseTo(0, 9); // no sideways yaw, no roll out of the flight's plane
    }
    flightPose(f, f.t0 + f.dur - 1, o);
    expect(Math.asin(-o.dy) / DEG).toBeGreaterThanOrEqual(MIN_LAND - 0.5); // coming down steeply
  });

  it("leaves the bow along the nocked arrow (no jump at release) and turns onto the tangent within TURN", () => {
    const f = path(3 * T, 40, 68 * DEG), o = pose();
    flightPose(f, f.t0, o);
    const n = Math.hypot(f.d0x, f.d0y, f.d0z);
    expect(o.dx).toBeCloseTo(f.d0x / n, 6); expect(o.dy).toBeCloseTo(f.d0y / n, 6);
  });

  it("settles into the stuck pose within 2 frames with no snap, and ends exactly where the stuck arrow stands", () => {
    for (const D of [2 * T, 3 * T, 4.5 * T]) {
      const f = path(D, 40, 70 * DEG), o = pose();
      const st = settleTime(f);
      expect(st).toBeLessThanOrEqual(34);
      let prev = head(flightPose(f, f.t0, o), f.size), maxStep = 0;
      for (let t = f.t0; t <= f.t0 + f.dur + st; t += 1) { // per-ms steps of the nock: bounded by the flight's own speed
        flightPose(f, t, o);
        const p = [o.x, o.y, o.z];
        if (t > f.t0) maxStep = Math.max(maxStep, Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]));
        prev = p;
      }
      const speed = Math.hypot(D, 40 + 4 * f.H) / f.dur; // world units per ms at landing (the fastest point)
      expect(maxStep).toBeLessThan(speed * 1.6);
      const pool = new MarkPool(8, () => 0.5), m = pool.spawn(KIND.arrow, f.ex, f.ez, 0);
      m.ang = 0; m.tilt = Math.asin(-f.sdy); m.bury = f.bury; m.size = f.size;
      const stuck = arrowPose(m, 0, pose()), last = flightPose(f, f.t0 + f.dur + st, o);
      for (const k of ["x", "y", "z", "dx", "dy", "dz"] as const) expect(last[k]).toBeCloseTo(stuck[k], 4);
    }
  });

  it("an arrow that doesn't stick drives fully into the ground (the ground clip hides it), never snapping out", () => {
    const f = path(3 * T, 40, 68 * DEG, false), o = pose();
    flightPose(f, f.t0 + f.dur + settleTime(f), o);
    expect(o.y).toBeLessThanOrEqual(1e-6); // the nock is at or below the ground
  });
});

describe("the arrow on the string (nockedPose)", () => {
  it("sits in the archer's hands at full draw, aimed along her heading, bow-hand height", () => {
    const o = pose();
    for (const hd of [0, Math.PI / 2, 2.2]) {
      nockedPose(100, 200, hd, SHOOT.release, o);
      expect(o.dx * Math.cos(hd) + o.dz * Math.sin(hd)).toBeGreaterThan(0.9); // pointing where she faces
      expect(o.y / ARCHER_HEIGHT).toBeGreaterThan(0.75); // at the shoulders, not the feet
      expect(Math.hypot(o.x - 100, o.z - 200)).toBeLessThan(0.2 * ARCHER_HEIGHT); // in her hands
    }
  });

  it("uses the archer's height in Shroom World", () => expect(ARCHER_HEIGHT).toBe(SHROOM_ROSTER.archer.height));
});

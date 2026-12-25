// Chonk Sticks feedback 2026-12-19 (b) step 14, art review round 1 (docs/feedback-2026-12-19-b.md): the hook head
// turns with the chain (no kink at its ring), nothing curls before a bounce, and the chain leaves a walking thrower's
// hand on a wide arc. Snapshots at 30 Hz are made here (a hook flying at 1500 u/s into the top edge and off it), then
// drawn at 60 fps through HookMotion and ChainPath exactly as the game draws them.
import { describe, expect, it } from "vitest";
import { HOOK_CURVE, HOOK_EYE, hookScale } from "./chonkArtLogic";
import { ChainPath, HEAD_JOIN, OUT_LEAD, SMOOTH_R } from "./chonkChainPath";
import { HookMotion, TURN_MAX } from "./chonkHookMotion";

const R = 9, SPEED = 1500, TICK = 1 / 30, PITCH = 9;
const SC = hookScale(R);

/** The thrown path (thrower, bounces..., far end) and the tip `d` along it: the snapshot row's b (bounces passed). */
function rowAt(P: number[][], d: number) {
  let k = 0, s = 0;
  while (k + 1 < P.length - 1 && s + Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) <= d) { s += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); k++; }
  const L = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]), u = Math.min(1, (d - s) / L);
  const x = P[k][0] + (P[k + 1][0] - P[k][0]) * u, y = P[k][1] + (P[k + 1][1] - P[k][1]) * u;
  return { o: "a", x, y, r: R, b: P.slice(1, k + 1).flat() };
}

type Frame = { pts: number[]; a: number; hx: number; hy: number; ex: number; ey: number; dx: number; dy: number };
/** Draws `ticks` snapshots at 60 fps: per frame the emitted chain (thrower .. eye), the head's angle and its spot. */
function play(snaps: any[]): Frame[] {
  const m = new HookMotion(), out: Frame[] = [];
  for (let k = 0; k + 1 < snaps.length; k++) for (const t of [0, 0.5]) {
    const a = snaps[k], b = snaps[k + 1];
    m.update(a, b, t, 1 / 60);
    const pts: number[] = [];
    const rec = { start(x: number, y: number) { pts.push(x, y); }, add(x: number, y: number) { pts.push(x, y); }, fadeEnd() {} };
    const pos = new Map<any, any>(b.chonks.map((c: any) => [c.id, c]));
    m.emit(rec as any, pos);
    const r = m.list[0], ang = m.angles.get("a")!;
    out.push({ pts, a: ang, hx: r.x, hy: r.y, ex: pts[pts.length - 2], ey: pts[pts.length - 1], dx: r.hx, dy: r.hy });
  }
  return out;
}

/** Points every PITCH along a polyline (the drawn links' joints). */
function joints(p: number[]): number[][] {
  const out = [[p[0], p[1]]];
  let carry = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3], L = Math.hypot(bx - ax, by - ay);
    let s = PITCH - carry;
    while (s <= L) { out.push([ax + ((bx - ax) * s) / L, ay + ((by - ay) * s) / L]); s += PITCH; }
    carry = L - (s - PITCH);
  }
  return out;
}
const turnDeg = (a: number[], b: number[], c: number[]) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180) / Math.PI;
};
/** The largest turn between neighbouring links over the chain's last `len` u and on along the shank (the head). */
function ringTurn(f: Frame, len = 60): number {
  const shank = [f.ex + Math.cos(f.a) * PITCH, f.ey + Math.sin(f.a) * PITCH, f.ex + Math.cos(f.a) * 2 * PITCH, f.ey + Math.sin(f.a) * 2 * PITCH];
  const j = joints([...f.pts, ...shank]);
  let worst = 0;
  for (let k = Math.max(0, j.length - 3 - Math.ceil(len / PITCH)); k + 2 < j.length; k++) worst = Math.max(worst, turnDeg(j[k], j[k + 1], j[k + 2]));
  return worst;
}

// a throw up-right off the top edge (y = 0) at 45 deg, then on down-right: the bounce the review saw (f012-015)
const T0 = [300, 500], BOUNCE = [800, 0], FAR = [1200, 400];
const OUT_PATH = [T0, BOUNCE, FAR];
const outSnaps = Array.from({ length: 30 }, (_, k) => ({ chonks: [{ id: "a", x: T0[0], y: T0[1], r: 20 }], hooks: [rowAt(OUT_PATH, 120 + SPEED * TICK * k)] }));

describe("art review round 1: the hook head turns with the chain", () => {
  it("no kink at the ring: the last 4 links of chain and the shank turn at most 20 deg between links, bounce included", () => {
    const frames = play(outSnaps);
    // (the ring: the join into the eye and the shank. Farther back a bounce 1-2 frames old is a tight arc of 15 deg
    // pieces, which chonkChainSmooth.test.ts holds to its own 30 deg bound; the whole chain is printed here too)
    console.log(`whole chain: worst turn between links ${Math.max(...frames.map((f) => ringTurn(f, 1e9))).toFixed(1)} deg`);
    const worst = Math.max(...frames.map((f) => ringTurn(f, 36)));
    console.log(`ring: worst turn between links ${worst.toFixed(1)} deg over ${frames.length} frames`);
    const at = frames.findIndex((f) => ringTurn(f, 36) === worst);
    console.log(`ring worst at frame ${at}: tip ${frames[at].hx.toFixed(0)},${frames[at].hy.toFixed(0)} head ${(frames[at].a * 180 / Math.PI).toFixed(0)} deg`);
    expect(worst).toBeLessThanOrEqual(20);
  });
  it("the head is seated on its chain: the drawn head's eye is the chain's end, the head stays on the server's tip", () => {
    const lx = (HOOK_EYE.x - HOOK_CURVE.cx) * SC, ly = -HOOK_CURVE.cy * SC;
    for (const f of play(outSnaps)) {
      const c = Math.cos(f.a), s = Math.sin(f.a);
      expect(Math.hypot(f.dx + c * lx - s * ly - f.ex, f.dy + s * lx + c * ly - f.ey)).toBeLessThan(1e-6);
      expect(Math.hypot(f.dx - f.hx, f.dy - f.hy)).toBeLessThan(2 * R); // (the hitbox: the head is drawn over it)
    }
  });
  it("the chain comes into the eye along the shank (its last link within 6 deg of the head)", () => {
    for (const f of play(outSnaps)) {
      const n = f.pts.length, dx = f.pts[n - 2] - f.pts[n - 4], dy = f.pts[n - 1] - f.pts[n - 3];
      const d = Math.abs(((Math.atan2(dy, dx) - f.a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      expect((d * 180) / Math.PI).toBeLessThan(6);
    }
  });
  it("through the bounce the head pivots over several frames, never more than TURN_MAX a frame, and ends on the new leg", () => {
    const frames = play(outSnaps);
    let most = 0, turning = 0;
    for (let k = 1; k < frames.length; k++) {
      const d = Math.abs(((frames[k].a - frames[k - 1].a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      most = Math.max(most, d);
      if (d > 1e-3) turning++;
    }
    expect(most).toBeLessThanOrEqual(TURN_MAX + 1e-9);
    expect(turning).toBeGreaterThanOrEqual(2); // (a pivot, not a snap)
    const last = frames[frames.length - 1].a, leg = Math.atan2(FAR[1] - BOUNCE[1], FAR[0] - BOUNCE[0]);
    expect(Math.abs(last - leg)).toBeLessThan(1e-6);
  });
});

describe("art review round 1: nothing curls before the bounce", () => {
  it("going out, every drawn point short of the bounce lies on the way in (straight into the edge)", () => {
    const frames = play(outSnaps);
    const ux = (BOUNCE[0] - T0[0]) / Math.hypot(BOUNCE[0] - T0[0], BOUNCE[1] - T0[1]), uy = (BOUNCE[1] - T0[1]) / Math.hypot(BOUNCE[0] - T0[0], BOUNCE[1] - T0[1]);
    let checked = 0;
    for (const f of frames) {
      // the head not yet at the bounce: the tip (curve centre) still short of the edge by more than the head's reach
      const along = (f.hx - T0[0]) * ux + (f.hy - T0[1]) * uy, toBounce = Math.hypot(BOUNCE[0] - T0[0], BOUNCE[1] - T0[1]);
      if (along > toBounce - 2 * R) continue;
      checked++;
      for (let k = 0; k + 1 < f.pts.length; k += 2) {
        const off = Math.abs((f.pts[k] - T0[0]) * uy - (f.pts[k + 1] - T0[1]) * ux);
        expect(off, `frame at ${along.toFixed(0)} u`).toBeLessThan(HOOK_CURVE.cy * SC + 0.5); // (the eye sits beside the line by its offset)
      }
    }
    expect(checked).toBeGreaterThan(4);
  });
  it("ChainPath.leadTo: a bend d behind the outgoing tip is rounded at most OUT_LEAD x d; coming home the full arc", () => {
    const c = new ChainPath();
    c.set({}, 0, 0, [600, 0], 600, -200);
    const firstOff = () => { for (let k = 0; k < c.dn; k++) if (Math.abs(c.dp[2 * k + 1]) > 1e-3) return c.dp[2 * k - 2]; return NaN; };
    const full = firstOff();
    for (const d of [0, 10, 40, 100]) {
      c.leadTo(600 + d);
      expect(firstOff()).toBeGreaterThanOrEqual(600 - OUT_LEAD * d - 1e-3);
    }
    c.leadTo(Infinity);
    expect(firstOff()).toBeCloseTo(full, 6);
  });
});

describe("art review round 1: the thrower's hand", () => {
  it("walking off the throw line the chain leaves the hand on a wide arc (no link turns over 16 deg near the hand: 15 deg pieces)", () => {
    let worst = 0;
    for (let l = 1; l <= 200; l += 3) {
      const c = new ChainPath();
      c.set({}, 300, 500 + l, [300, 500], 1200, 500); // the hand l below the throw point, the chain off to the right
      const pts = Array.from({ length: c.dn * 2 }, (_, k) => c.dp[k]);
      const j = joints(pts);
      for (let k = 0; k + 2 < Math.min(j.length, 40); k++) worst = Math.max(worst, turnDeg(j[k], j[k + 1], j[k + 2]));
    }
    console.log(`hand: worst turn between links ${worst.toFixed(1)} deg`);
    expect(worst).toBeLessThanOrEqual(16);
  });
  it("the hand's arc is never tighter than SMOOTH_R and moves smoothly as the hand walks", () => {
    let prev: number[] | null = null;
    for (let l = 1; l <= 200; l++) {
      const c = new ChainPath();
      c.set({}, 300, 500 + l, [300, 500], 1200, 500);
      const p = Array.from({ length: c.dn * 2 }, (_, k) => c.dp[k]);
      for (let k = 0; k + 5 < p.length && p[k + 4] < 300 + SMOOTH_R; k += 2) {
        const [ax, ay, bx, by, cx, cy] = p.slice(k, k + 6), cr = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
        if (cr > 1e-6) expect(Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) * Math.hypot(cx - ax, cy - ay) / (2 * cr)).toBeGreaterThanOrEqual(SMOOTH_R - 0.5);
      }
      if (prev) { // the point 60 u along the chain moves at most a few u per unit walked
        const at = (q: number[]) => { // the point 60 u along the polyline q
          let left = 60;
          for (let k = 0; k + 3 < q.length; k += 2) {
            const L = Math.hypot(q[k + 2] - q[k], q[k + 3] - q[k + 1]);
            if (L >= left) return [q[k] + ((q[k + 2] - q[k]) * left) / L, q[k + 1] + ((q[k + 3] - q[k + 1]) * left) / L];
            left -= L;
          }
          return [q[q.length - 2], q[q.length - 1]];
        };
        const a = at(prev), b = at(p);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(3);
      }
      prev = p;
    }
  });
  it(`the cubic into the eye spans at least HEAD_JOIN (${HEAD_JOIN} u)`, () => { expect(HEAD_JOIN).toBeGreaterThanOrEqual(3 * PITCH); });
});

// Feedback 94dd9664 (owner): "on the return, the hook should be pointed in the same direction as it went when it went
// out. so for no bounces, there is no hook rotation. when it bounces, the hook turns to be oriented like it was first
// thrown from the bounce point". The server sends each hook's thrown direction (row `ha`, degrees).
describe("feedback 94dd9664: the head points as thrown along its leg, out and home", () => {
  const deg = (f: Frame) => (f.a * 180) / Math.PI;
  const LEG0 = (Math.atan2(BOUNCE[1] - T0[1], BOUNCE[0] - T0[0]) * 180) / Math.PI, LEG1 = (Math.atan2(FAR[1] - BOUNCE[1], FAR[0] - BOUNCE[0]) * 180) / Math.PI;
  const D = Math.hypot(BOUNCE[0] - T0[0], BOUNCE[1] - T0[1]);
  const there = Array.from({ length: 24 }, (_, k) => 120 + SPEED * TICK * k), ds = [...there, ...there.slice(0, -1).reverse()];
  const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  it("no bounce: no rotation at all, however the thrower walks meanwhile", () => {
    const P = [T0, BOUNCE], short = ds.filter((d) => d < D - 60);
    const snaps = short.map((d, k) => ({ chonks: [{ id: "a", x: T0[0] - 6 * k, y: T0[1] + 4 * k, r: 20 }], hooks: [{ ...rowAt(P, d), b: k ? T0 : [], hw: 1, ha: LEG0 }] }));
    for (const f of play(snaps)) expect(off(deg(f), LEG0)).toBeLessThan(1e-6);
  });
  it("a bounce: turns there going out, turns back there coming home, and holds each leg's thrown direction between", () => {
    const snaps = ds.map((d) => ({ chonks: [{ id: "a", x: T0[0], y: T0[1], r: 20 }], hooks: [{ ...rowAt(OUT_PATH, d), ...(d >= D ? { bn: [0, 1] } : {}), bg: undefined, ha: d >= D ? LEG1 : LEG0 }] }));
    const frames = play(snaps);
    const turns = frames.filter((f, k) => k > 0 && off(deg(f), deg(frames[k - 1])) > 1e-6);
    expect(turns.length).toBeGreaterThan(0);
    expect(turns.length).toBeLessThanOrEqual(2 * Math.ceil(off(LEG0, LEG1) / 30)); // (TURN_MAX a frame, twice)
    for (const f of turns) expect(Math.hypot(f.hx - BOUNCE[0], f.hy - BOUNCE[1])).toBeLessThan(150);
    for (const f of frames) if (Math.hypot(f.hx - BOUNCE[0], f.hy - BOUNCE[1]) > 150) expect(off(deg(f), f.hx > BOUNCE[0] ? LEG1 : LEG0)).toBeLessThan(1e-6);
    expect(off(deg(frames.at(-1)!), LEG0)).toBeLessThan(1e-6);
  });
  it("the chain still ends at the hook's eye", () => {
    const lx = (HOOK_EYE.x - HOOK_CURVE.cx) * SC, ly = -HOOK_CURVE.cy * SC;
    for (const f of play(outSnaps.map((s) => ({ ...s, hooks: [{ ...s.hooks[0], ha: LEG0 }] })))) {
      const c = Math.cos(f.a), n = Math.sin(f.a);
      expect(Math.hypot(f.dx + c * lx - n * ly - f.ex, f.dy + n * lx + c * ly - f.ey)).toBeLessThan(1e-6);
      expect(Math.hypot(f.dx - f.hx, f.dy - f.hy)).toBeLessThan(2 * R);
    }
  });
});

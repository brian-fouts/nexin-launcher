// Chonk Sticks feedback 2026-12-19 step 18 (owner 9f9e2e5c "hook chains look tangled. they should never cross over
// itself. it needs to arc with a spline"; docs/arcade/chonk-sticks.md, CTO CK4): loops cut (the server's
// cut_loops, same points), then the smooth curve, which never crosses itself and (step 14) stays within SMOOTH_GAP of
// the cut path; links evenly spaced, alternating 90 deg, none stretched, none through each other.
import { describe, expect, it } from "vitest";
import { CHAIN_PITCH } from "./chonkChain";
import { CHAIN_ROUND_PTS, ChainPath, EYE_STEPS, SMOOTH_GAP, SMOOTH_R, cutLoops, segProper } from "./chonkChainPath";
import { HookMotion } from "./chonkHookMotion";
import fixture from "./chonkChainCut.fixture.json";

const W = 1628, H = 612;
/** Seeded (mulberry32): the same 600 bent paths every run. */
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A thrower, n - 2 bends and a tip: int points on the map, each leg turning hard (loops galore). */
function bentPath(r: () => number, n: number): number[] {
  const p = [Math.floor(r() * W), Math.floor(r() * H)];
  let a = r() * 6.3;
  while (p.length < 2 * n) {
    a += (1.2 + 1.8 * r()) * (r() < 0.5 ? -1 : 1);
    const d = 40 + 460 * r(), x = Math.round(p[p.length - 2] + d * Math.cos(a)), y = Math.round(p[p.length - 1] + d * Math.sin(a));
    if (x >= 0 && x <= W && y >= 0 && y <= H && (x !== p[p.length - 2] || y !== p[p.length - 1])) p.push(x, y);
  }
  return p;
}
const CASES = (() => { const r = rng(1219), out: number[][] = []; for (let i = 0; i < 600; i++) out.push(bentPath(r, 3 + Math.floor(r() * 37))); return out; })();
/** The path as ChainPath.set takes it: thrower, b (the bends), tip. */
function build(p: number[], hr = 18) {
  const c = new ChainPath(), n = p.length >> 1;
  c.set({ r: hr }, p[0], p[1], p.slice(2, 2 * n - 2), p[2 * n - 2], p[2 * n - 1]);
  return c;
}
/** What is drawn: the chain to the tip's running length, then the eye (ChainBatch's input). */
function emitted(c: ChainPath, p: number[]): number[] {
  const out: number[] = [], n = p.length >> 1;
  const rec = { start(x: number, y: number) { out.push(x, y); }, add(x: number, y: number) { out.push(x, y); }, fadeEnd() {} };
  c.emit(rec as any, c.len, p[0], p[1], p[2 * n - 2], p[2 * n - 1]);
  return out;
}
function crossings(P: ArrayLike<number>, n: number): number {
  let k = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 2; j < n - 1; j++)
    if (segProper(P[2 * i], P[2 * i + 1], P[2 * i + 2], P[2 * i + 3], P[2 * j], P[2 * j + 1], P[2 * j + 2], P[2 * j + 3])) k++;
  return k;
}
function gap(P: ArrayLike<number>, n: number, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < n - 1; i++) {
    const ax = P[2 * i], ay = P[2 * i + 1], ux = P[2 * i + 2] - ax, uy = P[2 * i + 3] - ay, l2 = ux * ux + uy * uy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ux * t - x, ay + uy * t - y));
  }
  return best;
}

describe("step 18: the loop cut, shared with the server", () => {
  it("cutLoops gives chonk.py cut_loops' points exactly (chonkChainCut.fixture.json, 150 tangled paths)", () => {
    expect(fixture.length).toBe(150);
    for (const { in: pin, out } of fixture as { in: number[][]; out: number[][] }[]) {
      const P = new Float64Array(pin.flat()), n = cutLoops(P, pin.length);
      expect(Array.from({ length: n }, (_, i) => [P[2 * i], P[2 * i + 1]])).toEqual(out);
    }
  });
  it("hidden links follow the links kept", () => {
    const P = new Float64Array([0, 0, 100, 0, 100, 100, 50, -50, 200, -50]); // link 2 crosses link 0 at (50, 0)
    const hid = new Uint8Array([0, 1, 0, 1]);
    const n = cutLoops(P, 5, hid);
    expect(n).toBe(4);
    [0, 0, 200 / 3, 0, 50, -50, 200, -50].forEach((v, i) => expect(P[i]).toBeCloseTo(v, 9));
    expect(Array.from(hid.slice(0, n - 1))).toEqual([0, 0, 1]);
  });
});

describe("step 18 (CK4): 600 random bent paths", () => {
  it("the drawn chain never crosses itself, starts at the hand and ends at the tip", () => {
    let tangled = 0;
    for (const p of CASES) {
      const n0 = p.length >> 1;
      tangled += crossings(p, n0) > 0 ? 1 : 0;
      for (const hr of [18, 43]) {
        const c = build(p, hr);
        expect(crossings(c.pts, c.n), `${p}`).toBe(0);
        const e = emitted(c, p), m = e.length >> 1;
        expect(crossings(e, m), `${p} hr ${hr}`).toBe(0);
        expect([e[0], e[1]]).toEqual([p[0], p[1]]); // at the hand
        expect([e[2 * m - 2], e[2 * m - 1]]).toEqual([p[2 * n0 - 2], p[2 * n0 - 1]]); // at the tip
        expect(c.dn - c.n).toBeLessThanOrEqual(CHAIN_ROUND_PTS);
      }
    }
    expect(tangled).toBeGreaterThan(300);
  });
  it("step 14: it stays within SMOOTH_GAP of the cut path (each arc's middle at most that far inside its corner)", () => {
    for (const p of CASES) {
      const c = build(p), e = emitted(c, p);
      let capped = false; // (over the CHAIN_ROUND_PTS cap a bend may be one chord, under its reach off its links)
      for (let i = 1; i < c.n - 1; i++) capped = capped || c.got[i] < c.want[i];
      for (let k = 0; k + 1 < e.length >> 1; k++) for (let f = 0; f <= 4; f++) {
        const x = e[2 * k] + ((e[2 * k + 2] - e[2 * k]) * f) / 4, y = e[2 * k + 1] + ((e[2 * k + 3] - e[2 * k + 1]) * f) / 4;
        expect(gap(c.pts, c.n, x, y)).toBeLessThanOrEqual(capped ? SMOOTH_R : SMOOTH_GAP + 0.01);
      }
    }
  });
  it("links: evenly spaced (one pitch along the chain, 99% >= 0.85 pitch apart), none stretched, none through another", () => {
    const FOLD = 8;
    let closest = Infinity, all = 0, even = 0, minAdj = Infinity;
    for (const p of CASES.slice(0, 200)) {
      const e = emitted(build(p), p), cs: number[] = [];
      let D = 0;
      for (let k = 0; k + 1 < e.length >> 1; k++) { // ChainBatch's placement: link j at (j + 0.5) pitch along the drawn chain
        const x0 = e[2 * k], y0 = e[2 * k + 1], sl = Math.hypot(e[2 * k + 2] - x0, e[2 * k + 3] - y0);
        for (let j = Math.max(0, Math.ceil(D / CHAIN_PITCH - 0.5)); (j + 0.5) * CHAIN_PITCH <= D + sl; j++) {
          const d = (j + 0.5) * CHAIN_PITCH - D;
          if (d >= 0 && sl > 0) cs.push(x0 + ((e[2 * k + 2] - x0) * d) / sl, y0 + ((e[2 * k + 3] - y0) * d) / sl);
        }
        D += sl;
      }
      const m = cs.length >> 1;
      for (let j = 1; j < m; j++) {
        const g = Math.hypot(cs[2 * j] - cs[2 * j - 2], cs[2 * j + 1] - cs[2 * j - 1]);
        all++; if (g >= 0.85 * CHAIN_PITCH) even++; minAdj = Math.min(minAdj, g);
        expect(g).toBeLessThanOrEqual(CHAIN_PITCH + 1e-3); // (fixed-size links one pitch apart along the chain: never stretched)
      }
      // none passes through another: the line from link to link never crosses itself (two strands the server path
      // runs side by side can lie close, as the real chain does; logged)
      expect(crossings(cs, m), `${p}`).toBe(0);
      for (let j = 0; j < m; j++) for (let k = j + FOLD; k < m; k++) closest = Math.min(closest, Math.hypot(cs[2 * j] - cs[2 * k], cs[2 * j + 1] - cs[2 * k + 1]));
    }
    console.log(`links ${all}: ${((100 * even) / all).toFixed(2)}% >= 0.85 pitch apart, nearest neighbours ${minAdj.toFixed(2)} u, nearest ${FOLD}+ apart ${closest.toFixed(2)} u`);
    expect(even / all).toBeGreaterThan(0.99); // (the rest sit astride a plain kink)
  });
});

describe("step 18 (CK4): the cut and the curve run only when the path changes", () => {
  it("frames between snapshots rebuild nothing", () => {
    const proto = ChainPath.prototype as any, set = proto.set;
    let n = 0;
    proto.set = function (...a: any[]) { n++; return set.apply(this, a); };
    try {
      const chonks = [{ id: "me", x: 100, y: 300, r: 20, a: 0 }];
      const snaps = [0, 1, 2].map((s) => ({ chonks, hooks: [{ o: "me", r: 20, x: 900 + 30 * s, y: 300, b: [400, 0, 700, 612, 800, 100] }] }));
      const m = new HookMotion();
      m.update(snaps[0] as any, snaps[1] as any, 0, 1 / 60);
      const after = n;
      for (let f = 1; f < 10; f++) m.update(snaps[0] as any, snaps[1] as any, f / 10, 1 / 60);
      expect(n).toBe(after);
      m.update(snaps[1] as any, snaps[2] as any, 0, 1 / 60);
      expect(n).toBeGreaterThan(after);
    } finally { proto.set = set; }
  });
});

// ---- step 18 fix round 1 (art director): attached to the hook, no bulge past a corner, even U-turns, inside budget
import { ChainBatch, LINK_HALF } from "./chonkChain";
import { hookEye } from "./chonkArtLogic";
import { outsideCorners } from "./chonkChainCorners.testutil";

/** Link directions (rad) as ChainBatch draws them: a flat link is two parallel strokes, an edge-on one a single stroke,
 *  in turn from the thrower. */
function linkAngles(c: ChainPath, p: number[]): number[] {
  const b = new ChainBatch(), n = p.length >> 1, pairs: number[] = [];
  let mx = 0, my = 0;
  const g = { beginPath() {}, moveTo(x: number, y: number) { mx = x; my = y; }, lineTo(x: number, y: number) { pairs.push(Math.atan2(y - my, x - mx)); },
    stroke() {}, strokeStyle: "", lineWidth: 1, lineCap: "butt" as CanvasLineCap, globalAlpha: 1 };
  b.reset(); c.emit(b, c.len, p[0], p[1], p[2 * n - 2], p[2 * n - 1]); b.draw(g, [-1e4, -1e4, 1e4, 1e4]);
  const out: number[] = [];
  for (let k = 0, j = 0; k < pairs.length; j++) { out.push(pairs[k]); k += j % 2 ? 1 : 2; }
  return out;
}
const turn = (a: number, b: number) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

describe("step 18 fix round 1: loop cuts follow the chord, never bulging out past a corner", () => {
  it("600 random paths: every bend's curve lies inside its corner (between its two links)", () => {
    for (const p of CASES) for (const hr of [18, 43]) expect(outsideCorners(build(p, hr)), `${p} hr ${hr}`).toEqual([]);
  });
  it("a tangled loop (the review's cases 02, 03): the drawn chain stays within SMOOTH_GAP of the path the server sent", () => {
    const loops = [
      [250, 350, 500, 350, 750, 350, 750, 130, 500, 130, 500, 570, 900, 570, 1250, 350], // 02: out round a box, back across
      [850, 350, 1050, 350, 1150, 430, 1130, 545, 1000, 605, 870, 570, 810, 470, 860, 330, 1300, 370], // 03: walked round in a ring
    ];
    for (const p of loops) for (const hr of [18, 43]) {
      const c = build(p, hr), e = emitted(c, p), P = new Float64Array(p);
      for (let k = 0; k + 1 < e.length >> 1; k++) for (let f = 0; f <= 4; f++) {
        const x = e[2 * k] + ((e[2 * k + 2] - e[2 * k]) * f) / 4, y = e[2 * k + 1] + ((e[2 * k + 3] - e[2 * k + 1]) * f) / 4;
        expect(gap(P, p.length >> 1, x, y), `${p} hr ${hr}`).toBeLessThanOrEqual(SMOOTH_GAP + 0.01);
      }
      expect(outsideCorners(c)).toEqual([]);
    }
  });
});

describe("step 18 fix round 1: a U-turn (two bends a short link apart) is one smooth, even bend", () => {
  // the review's case 05: three strands 40 u apart, turned round at each end
  const p = [150, 300, 1050, 300, 1050, 340, 350, 340, 350, 380, 1350, 380];
  it("its drawn points lie on one half circle (radius ~ half the gap) and turn the same way, evenly", () => {
    const c = build(p);
    for (const [ux, uy, sx] of [[1050, 320, 1], [350, 360, -1]]) { // the U's middle, the side it bulges to
      const pts: number[][] = [];
      for (let k = 0; k < c.dn; k++) { const x = c.dp[2 * k], y = c.dp[2 * k + 1]; if ((x - ux) * sx > -20 && Math.abs(y - uy) <= 20 + 1e-3) pts.push([x, y]); }
      // two arcs of radius 19.6 (just under half the 40 u gap: CK4's clearance), centres 0.8 u apart on the U's middle
      // line: every point of the U within 0.5 u of one half circle round (bend - 19.6, middle), no kink
      const cx = ux - sx * 19.6;
      for (const [x, y] of pts) if ((x - cx) * sx >= 0) expect(Math.abs(Math.hypot(x - cx, y - uy) - 19.8), `${x},${y}`).toBeLessThanOrEqual(0.5);
      expect(pts.length).toBeGreaterThanOrEqual(2 * 6); // (step 14: 90 deg in 15 deg pieces, each bend)
    }
  });
  it("the links round it turn one way, by even steps (no link tipped at an odd angle)", () => {
    const a = linkAngles(build(p), p);
    let inU = 0;
    for (let j = 1; j < a.length; j++) {
      const d = turn(a[j - 1], a[j]);
      if (Math.abs(d) < 1e-6) continue; // (on a straight strand)
      inU++;
      expect(Math.abs(d), `link ${j}`).toBeLessThanOrEqual((40 * Math.PI) / 180); // a 9 u pitch on a 20 u radius: ~26 deg
    }
    expect(inU).toBeGreaterThanOrEqual(8);
    // each U turns 180 deg one way: the links' turns within it all share its sign
    const signs = a.slice(1).map((x, j) => Math.sign(Math.round(turn(a[j], x) * 1e6))).filter((s) => s !== 0);
    const flips = signs.slice(1).filter((s, j) => s !== signs[j]).length;
    expect(flips).toBe(1); // (the first U turns right, the second left: one change of hand, none within a U)
    expect(LINK_HALF).toBe(4.5);
  });
});

describe("step 18 fix round 1: the chain is attached to the hook", () => {
  it("its last point is the drawn hook's eye (where drawMeatHook puts the ring), every frame", () => {
    for (const r of [18, 43]) {
      const chonks = [{ id: "me", x: 100, y: 300, r: 20, a: 0 }];
      const snaps = [0, 1, 2, 3].map((s) => ({ chonks, hooks: [{ o: "me", r, x: 700 + 40 * s, y: 380 - 10 * s, b: [400, 0] }] }));
      const m = new HookMotion(), pos = new Map<any, any>([["me", chonks[0]]]);
      for (let f = 0; f < 6; f++) {
        m.update(snaps[f >> 1] as any, snaps[(f >> 1) + 1] as any, (f % 2) / 2, 1 / 60);
        const out: number[] = [];
        const rec = { start(x: number, y: number) { out.push(x, y); }, add(x: number, y: number) { out.push(x, y); }, fadeEnd() {} };
        m.emit(rec as any, pos);
        const row = m.list[0], eye = hookEye(row.x, row.y, m.angles.get("me")!, row.r);
        expect(out[out.length - 2]).toBeCloseTo(eye[0], 9);
        expect(out[out.length - 1]).toBeCloseTo(eye[1], 9);
        // and eased onto it: no sideways jog at the end (the last segments turn <= 35 deg each)
        for (let k = out.length - 2 * EYE_STEPS - 2; k + 5 < out.length; k += 2) {
          const a0 = Math.atan2(out[k + 3] - out[k + 1], out[k + 2] - out[k]), a1 = Math.atan2(out[k + 5] - out[k + 3], out[k + 4] - out[k + 2]);
          expect(Math.abs(turn(a0, a1)), `r ${r} frame ${f}`).toBeLessThanOrEqual((35 * Math.PI) / 180);
        }
      }
    }
  });
});

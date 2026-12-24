// Chonk Sticks feedback 2026-12-19 (b) step 14 (owner f4232132: "the spline is doing ok but it needs to be more
// aggressive. its still allowing right angles and the hooks should smooth out more"; docs/arcade/chonk-sticks.md):
// every bend of the chain is a circular arc (radius SMOOTH_R, at least 2 link pitches wherever its links allow it),
// the same points as the server's smooth_chain (chonkChainSmooth.fixture.json), which the tip comes home along and an
// enemy Wall cuts. CTO G14: <= 64 added points, nothing allocated per frame, 12 chains drawn in <= 1 ms at 4x throttle.
import { describe, expect, it } from "vitest";
import { CHAIN_PITCH, ChainBatch, type ChainCtx, type Rect } from "./chonkChain";
import { CHAIN_ROUND_PTS, ChainPath, SMOOTH_GAP, SMOOTH_MIN_R, SMOOTH_R, SMOOTH_STEP, bendPieces, bendReach, bendTan, cutLoops, segProper, smoothChain } from "./chonkChainPath";
import { HookMotion } from "./chonkHookMotion";
import { outsideCorners } from "./chonkChainCorners.testutil";
import fixture from "./chonkChainSmooth.fixture.json";

const DEG = Math.PI / 180;
/** Seeded (mulberry32). */
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A path the game makes: legs lmin..lmax u, each bend up to tmax deg either way, loops cut (as the server does). */
function bent(r: () => number, lmin = 60, lmax = 500, tmax = 150): Float64Array {
  const n = 3 + Math.floor(r() * 8), P = new Float64Array(2 * n);
  let x = r() * 1628, y = r() * 612, a = r() * 2 * Math.PI;
  P[0] = x; P[1] = y;
  for (let k = 1; k < n; k++) {
    const d = lmin + (lmax - lmin) * r();
    x += Math.cos(a) * d; y += Math.sin(a) * d; P[2 * k] = x; P[2 * k + 1] = y;
    a += (r() < 0.5 ? -1 : 1) * tmax * DEG * r();
  }
  return P.subarray(0, 2 * cutLoops(P, n));
}
/** Bend i's links leave room for the minimum radius (a fold never does). */
function fits(P: Float64Array, n: number, i: number): boolean {
  const ux = P[2 * i] - P[2 * i - 2], uy = P[2 * i + 1] - P[2 * i - 1], qx = P[2 * i + 2] - P[2 * i], qy = P[2 * i + 3] - P[2 * i + 1];
  const c = (ux * qx + uy * qy) / (Math.hypot(ux, uy) * Math.hypot(qx, qy));
  if (c >= Math.cos(10 * DEG)) return true;
  if (c <= Math.cos(178 * DEG)) return false;
  const tq = new Float64Array(n);
  for (let k = 0; k < n; k++) tq[k] = bendTan(P, n, k);
  return bendReach(P, n, i, tq) >= SMOOTH_MIN_R * Math.sqrt((1 - c) / (1 + c)) - 1e-9;
}
/** The pieces P's bends ask for (over CHAIN_ROUND_PTS: the cap coarsens some). */
function wanted(P: Float64Array, n: number): number {
  const tq = new Float64Array(n);
  for (let k = 0; k < n; k++) tq[k] = bendTan(P, n, k);
  let w = 0;
  for (let i = 1; i < n - 1; i++) if (tq[i] > 0 && bendReach(P, n, i, tq) > 0) w += bendPieces(P, i);
  return w;
}
/** Joints every pitch along the polyline Q (m points). */
function joints(Q: ArrayLike<number>, m: number, pitch = CHAIN_PITCH): number[] {
  const out = [Q[0], Q[1]];
  let carry = 0;
  for (let k = 0; k + 1 < m; k++) {
    const ax = Q[2 * k], ay = Q[2 * k + 1], bx = Q[2 * k + 2], by = Q[2 * k + 3], L = Math.hypot(bx - ax, by - ay);
    let s = pitch - carry;
    for (; s <= L; s += pitch) out.push(ax + ((bx - ax) * s) / L, ay + ((by - ay) * s) / L);
    carry = L - (s - pitch);
  }
  return out;
}
/** The largest turn (deg) between neighbouring links of the polyline Q. */
function linkTurn(Q: ArrayLike<number>, m: number): number {
  const J = joints(Q, m);
  let worst = 0;
  for (let k = 0; k + 2 < J.length >> 1; k++) {
    const a = Math.atan2(J[2 * k + 3] - J[2 * k + 1], J[2 * k + 2] - J[2 * k]), b = Math.atan2(J[2 * k + 5] - J[2 * k + 3], J[2 * k + 4] - J[2 * k + 2]);
    let d = Math.abs(b - a) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    worst = Math.max(worst, d / DEG);
  }
  return worst;
}
function crossings(P: ArrayLike<number>, n: number): number {
  let k = 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + 2; j < n - 1; j++)
    if (segProper(P[2 * i], P[2 * i + 1], P[2 * i + 2], P[2 * i + 3], P[2 * j], P[2 * j + 1], P[2 * j + 2], P[2 * j + 3])) k++;
  return k;
}
/** The path as ChainPath.set takes it: thrower, b (the bends), tip. */
function build(P: ArrayLike<number>, hand = false, bg?: number[]): ChainPath {
  const c = new ChainPath(), n = P.length >> 1;
  c.set({}, P[0], P[1], Array.from(P).slice(2, 2 * n - 2), P[2 * n - 2], P[2 * n - 1], bg, hand);
  return c;
}
const OUT = new Float64Array(2 * 400);
type Row = { in: number[][]; out: number[][]; go?: number; hand?: number; bg?: number[] };

describe("step 14: the server's arcs, drawn", () => {
  it("smoothChain gives chonk.py smooth_chain's points (chonkChainSmooth.fixture.json, 440 paths, hand arcs, walked back, outgoing tips and 20 long chains over the 64-point cap, to 1e-6 u)", () => {
    let long = 0;
    for (const { in: pin, out: want, go, hand, bg } of fixture as Row[]) {
      if (bg) continue; // (fog cut rows: ChainPath, below)
      if (pin.length >= 42) long++;
      const P = new Float64Array(pin.flat()), m = smoothChain(P, pin.length, OUT, !!go, !!hand);
      expect(m, `${pin}`).toBe(want.length);
      for (let k = 0; k < m; k++) {
        expect(Math.abs(OUT[2 * k] - want[k][0])).toBeLessThan(1e-6);
        expect(Math.abs(OUT[2 * k + 1] - want[k][1])).toBeLessThan(1e-6);
      }
    }
    expect(long).toBeGreaterThanOrEqual(40); // (CTO: 20 chains of 40-80 bends, home and going out)
  });
  it("ChainPath draws those same points, fog cut enemy rows too (bg: the thrower's link hidden (cut0), one in the middle; row hw)", () => {
    let fog = 0, cut0 = 0;
    for (const { in: pin, out: want, go, hand, bg } of fixture as Row[]) {
      const c = build(pin.flat(), !!hand, bg);
      if (bg) { fog++; cut0 += c.cut0; }
      if (go) c.leadTo(c.len); // (an outgoing tip at the end: the server's lead)
      expect(c.n).toBe(pin.length); // (nothing more cut: the server's input had no loops)
      const near = (x: number, y: number, pts: number[][]) => pts.some(([a, b]) => Math.abs(a - x) < 1e-3 && Math.abs(b - y) < 1e-3);
      const drawn = Array.from({ length: c.dn }, (_, k) => [c.dp[2 * k], c.dp[2 * k + 1]]);
      for (const [x, y] of drawn) expect(near(x, y, want), `${pin}`).toBe(true);
      for (const [x, y] of want) expect(near(x, y, drawn), `${pin}`).toBe(true);
    }
    expect(fog).toBe(40);
    expect(cut0).toBeGreaterThanOrEqual(20);
  });
  it("600 random bent paths: no turn over 30 deg between neighbouring links, no crossing, ends kept, <= 64 points added", () => {
    const r = rng(14);
    let done = 0, skipped = 0, worst = 0;
    while (done < 600) {
      const P = bent(r), n = P.length >> 1;
      let ok = true;
      for (let i = 1; i < n - 1; i++) ok = ok && fits(P, n, i);
      if (!ok) { skipped++; continue; }
      const m = smoothChain(P, n, OUT);
      worst = Math.max(worst, linkTurn(OUT, m));
      expect(crossings(OUT, m)).toBe(0);
      expect([OUT[0], OUT[1], OUT[2 * m - 2], OUT[2 * m - 1]]).toEqual([P[0], P[1], P[2 * n - 2], P[2 * n - 1]]);
      expect(m - n).toBeLessThanOrEqual(CHAIN_ROUND_PTS);
      const c = build(P); // and as the game draws it: the same, each bend inside its corner
      expect(crossings(c.dp, c.dn)).toBe(0);
      expect(outsideCorners(c)).toEqual([]);
      done++;
    }
    console.log(`600 bent paths: worst turn between links ${worst.toFixed(1)} deg (${skipped} with a too-tight bend skipped)`);
    expect(worst).toBeLessThanOrEqual(30);
  });
  it("tight and tangled paths: no crossing, every bend between 10 and 178 deg an arc (no joint over 15 deg)", () => {
    const r = rng(1214);
    for (let k = 0; k < 600; k++) {
      const P = bent(r, 15, 400, 179), n = P.length >> 1, m = smoothChain(P, n, OUT);
      expect(crossings(OUT, m)).toBe(0);
      if (wanted(P, n) > CHAIN_ROUND_PTS) continue; // (the cap coarsens the pieces)
      for (let j = 1; j + 1 < m; j++) {
        let fold = false;
        for (let i = 1; i < n - 1; i++) fold = fold || (OUT[2 * j] === P[2 * i] && OUT[2 * j + 1] === P[2 * i + 1] && bendTan(P, n, i) === 0);
        if (fold) continue;
        const a = Math.atan2(OUT[2 * j + 1] - OUT[2 * j - 1], OUT[2 * j] - OUT[2 * j - 2]), b = Math.atan2(OUT[2 * j + 3] - OUT[2 * j + 1], OUT[2 * j + 2] - OUT[2 * j]);
        let d = Math.abs(b - a) % (2 * Math.PI);
        if (d > Math.PI) d = 2 * Math.PI - d;
        expect(d).toBeLessThanOrEqual(SMOOTH_STEP + 1e-6);
      }
    }
  });
  it("the owner's right angle: a 90 deg bend between long links is one arc of radius SMOOTH_R, (sqrt 2 - 1) x SMOOTH_R inside the corner", () => {
    const c = build([100, 500, 600, 500, 600, 100]);
    expect(c.reachOf[1]).toBeCloseTo(SMOOTH_R, 9); // tangent length = radius at 90 deg
    expect(c.got[1]).toBe(6); // 90 / 15 deg pieces
    const pts = Array.from({ length: c.dn }, (_, k) => [c.dp[2 * k], c.dp[2 * k + 1]]);
    const cx = 600 - SMOOTH_R, cy = 500 - SMOOTH_R; // the arc's centre
    for (const [x, y] of pts) if (x > cx && y > cy) expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(SMOOTH_R, 2);
    const mid = Math.min(...pts.map(([x, y]) => Math.hypot(x - 600, y - 500)));
    expect(mid).toBeCloseTo(SMOOTH_R * (Math.SQRT2 - 1), 1);
    expect(pts.some(([x, y]) => x === 600 && y === 500)).toBe(false); // no corner left
  });
  it("a bounce off a Wall: round at every turn, at least 2 pitches wherever the turn allows it, never past SMOOTH_GAP", () => {
    for (let turn = 15; turn <= 175; turn += 5) {
      const th = (turn / 2) * DEG, c = build([500 - 300 * Math.cos(th), 300 - 300 * Math.sin(th), 500, 300, 500 + 300 * Math.cos(th), 300 - 300 * Math.sin(th)]);
      const tq = c.tq[1], t = c.reachOf[1], radius = t / tq;
      expect(c.got[1], `turn ${turn}`).toBeGreaterThan(0);
      const gap = t * Math.tan((turn / 4) * DEG); // its middle's distance inside the corner
      expect(gap, `turn ${turn}`).toBeLessThanOrEqual(SMOOTH_GAP + 1e-6);
      if (turn <= 150) expect(radius, `turn ${turn}`).toBeGreaterThanOrEqual(SMOOTH_MIN_R);
      expect(linkTurn(c.dp, c.dn), `turn ${turn}`).toBeLessThanOrEqual(turn <= 150 ? 30 : 180);
    }
  });
  it(`G14: <= ${CHAIN_ROUND_PTS} added points; every bend a chord first, the bends nearest the ends get their pieces first`, () => {
    const b: number[] = [];
    for (let i = 0; i < 40; i++) b.push(200 * (i + 1), i % 2 ? 300 : 0); // 40 bounces, ~112 deg each
    const c = new ChainPath();
    c.set({}, 0, 0, b, 200 * 41, 0);
    expect(c.dn - c.n).toBeLessThanOrEqual(CHAIN_ROUND_PTS);
    expect(c.dn - c.n).toBeGreaterThan(CHAIN_ROUND_PTS - 8);
    for (let i = 1; i < c.n - 1; i++) expect(c.got[i], `bend ${i}`).toBeGreaterThan(0); // no bend left sharp
    expect(c.got[c.n - 2]).toBe(c.want[c.n - 2]); // next to the tip: all its pieces
    expect(c.got[1]).toBe(c.want[1]); // next to the thrower
    expect(c.got[20]).toBe(1); // the middle of a 40-bounce chain: a chord
  });
});

describe("step 14 (G14): drawing allocates nothing and stays inside the frame budget", () => {
  const light = (): ChainCtx => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, strokeStyle: "", lineWidth: 1, lineCap: "butt", globalAlpha: 1 });
  const pos12 = new Map<any, any>(Array.from({ length: 12 }, (_, k) => [k, { id: k, x: 100 + 40 * k, y: 300 }]));
  /** 12 hooks round bounces and walk bends, 8 bends each, their tips moving along: 4 coming home, 4 going out (CTO:
   *  their bends led, leadTo every frame) and 4 whose chain changes shape every snapshot (a Wall cut: the reshape). */
  const bends = (k: number, dy: number) => Array.from({ length: 8 }, (_, i) => [180 + 160 * i + 3 * k, (i % 2 ? 560 - 10 * k : 40 + 10 * k) + dy]).flat();
  const snaps = Array.from({ length: 6 }, (_, s) => ({
    chonks: [...pos12.values()],
    hooks: Array.from({ length: 12 }, (_, k) => k % 3 === 1
      ? { o: k, r: 38, x: 1320 + 3 * k + 15 * s, y: 520 - 10 * k, b: bends(k, 0) } // (just past its last bounce)
      : { o: k, r: 38, x: 1500 - 20 * s, y: 300, b: bends(k, k % 3 === 2 ? (s % 2 ? 40 : -40) : 0) }),
  }));
  it("those 12 chains: 4 going out (led), 4 reshaping", () => {
    const m = new HookMotion(), b = new ChainBatch(), g = light(), view: Rect = [0, 0, 1280, 612];
    let led = 0, reshaping = 0;
    for (let i = 0; i < 40; i++) {
      const k = (i >> 1) % (snaps.length - 1);
      m.update(snaps[k] as any, snaps[k + 1] as any, (i % 2) / 2, 1 / 60);
      b.reset(); m.emit(b, pos12); b.draw(g, view);
      for (const [o, tr] of m.tracks) {
        if ((o as number) % 3 === 1 && tr.mode === 1 && tr.path!.lead !== Infinity) led++;
        if ((o as number) % 3 === 2 && tr.k < 1) reshaping++;
      }
    }
    expect(led).toBeGreaterThan(40);
    expect(reshaping).toBeGreaterThan(40);
  });
  function frames(m: HookMotion, b: ChainBatch, g: ChainCtx, n: number, view: Rect) {
    for (let i = 0; i < n; i++) { // a new snapshot pair every other frame (30 Hz state, 60 fps), as in the game
      const k = (i >> 1) % (snaps.length - 1);
      m.update(snaps[k] as any, snaps[k + 1] as any, (i % 2) / 2, 1 / 60);
      b.reset(); m.emit(b, pos12); b.draw(g, view);
    }
  }
  it("no typed array is made in 600 frames of 12 chains, rebuilds included (a counter on every constructor)", () => {
    const m = new HookMotion(), b = new ChainBatch(), g = light(), view: Rect = [0, 0, 1280, 612];
    frames(m, b, g, 60, view); // (the buffers grow to their longest chain first)
    const G = globalThis as any, names = ["Float64Array", "Float32Array", "Uint8Array", "Int32Array", "Uint16Array"];
    const real = names.map((nm) => G[nm]);
    let made = 0;
    names.forEach((nm, i) => { G[nm] = new Proxy(real[i], { construct(T, args) { made++; return Reflect.construct(T, args); } }); });
    try { frames(m, b, g, 600, view); } finally { names.forEach((nm, i) => { G[nm] = real[i]; }); }
    expect(made).toBe(0);
  });
  it("12 chains placed, rounded and drawn in <= 1 ms a frame at 4x throttle", () => {
    const m = new HookMotion(), b = new ChainBatch(), g = light(), view: Rect = [0, 0, 1280, 612];
    frames(m, b, g, 50, view);
    const cpu = (globalThis as any).process.cpuUsage;
    let ms = Infinity;
    for (let r = 0; r < 30; r++) { // CPU time, best of 30 batches (load on the shared Mac only slows a batch)
      const t0 = cpu();
      frames(m, b, g, 20, view);
      const d = cpu(t0);
      ms = Math.min(ms, (d.user + d.system) / 1000 / 20);
    }
    console.log(`step 14: 12 chains ${ms.toFixed(3)} ms/frame (x4 = ${(4 * ms).toFixed(2)} ms, budget 1 ms), ${b.links} links`);
    expect(4 * ms).toBeLessThanOrEqual(1);
  });
});

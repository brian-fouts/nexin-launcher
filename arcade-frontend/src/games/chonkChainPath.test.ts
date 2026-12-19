// Step 3e (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"): the chain drawn from
// the server's polyline. HC9 (tip along the chain), HC10 (rounded corners), AD-A1..A5, and the meat-hook fix (HL5).
import { describe, expect, it } from "vitest";
import { CHAIN_FADE, CHAIN_FADE_STEPS, CHAIN_MAX_LINKS, ChainBatch, chainFade, type ChainCtx, type Rect } from "./chonkChain";
import { BOUNCE_FRAC, BOUNCE_R, CHAIN_ROUND_PTS, CORNER_R, CORNER_SUBS, ChainPath, EYE_JOIN, EYE_STEPS, angleDiff, setChainReflector } from "./chonkChainPath";
import { EASE_S, EASE_STEP, Ease, HookMotion, RESHAPE_S, TURN_MAX } from "./chonkHookMotion";
import { outsideCorners } from "./chonkChainCorners.testutil";

/** A batch that records what a path emits: pieces of points with their fade flags. */
class Rec {
  pieces: { pts: number[][]; fin: boolean; fout: boolean }[] = [];
  start(x: number, y: number, fadeIn = false) { this.pieces.push({ pts: [[x, y]], fin: fadeIn, fout: false }); }
  add(x: number, y: number) { this.pieces[this.pieces.length - 1].pts.push([x, y]); }
  fadeEnd() { this.pieces[this.pieces.length - 1].fout = true; }
  get all() { return this.pieces.flatMap((p) => p.pts); }
}
const asBatch = (r: Rec) => r as unknown as ChainBatch;
const len = (pts: number[][]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
/** Distance from point p to the polyline. */
function distTo(pts: number[][], x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const u = l2 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x0 + dx * u - x, y0 + dy * u - y));
  }
  return best;
}

class Count implements ChainCtx {
  strokes = 0; alphas: number[] = []; strokeStyle: any = ""; lineWidth = 1; lineCap: CanvasLineCap = "butt"; globalAlpha = 1;
  moves: number[][] = [];
  beginPath() {}
  moveTo(x: number, y: number) { this.moves.push([x, y, this.globalAlpha]); }
  lineTo() {}
  stroke() { this.strokes++; this.alphas.push(this.globalAlpha); }
}

describe("chain path: the server's polyline (step 3d format)", () => {
  it("is [thrower] + b + [tip], with running lengths", () => {
    const p = new ChainPath();
    p.set({}, 0, 0, [100, 0, 100, 100], 0, 100);
    expect(p.n).toBe(4);
    expect(p.len).toBeCloseTo(300);
    const out = new Float64Array(2);
    expect(p.at(150, out)[1]).toBeCloseTo(50);
    expect(p.project(100, 60, out)).toBeCloseTo(0);
    expect(out[0]).toBeCloseTo(160);
  });
  it("bg: hidden links are left out and each cut is faded (the thrower end hidden, a gap mid-chain)", () => {
    const p = new ChainPath(), r = new Rec();
    // links: 0 thrower->A (hidden), 1 A->B, 2 B->C (hidden), 3 C->tip
    p.set({}, 0, 0, [100, 0, 200, 0, 300, 0], 400, 0, [0, 2]);
    p.emit(asBatch(r), p.len, 0, 0, 400, 0);
    expect(r.pieces).toHaveLength(2);
    expect(r.pieces[0]).toMatchObject({ fin: true, fout: true });
    expect(r.pieces[0].pts[0]).toEqual([100, 0]);
    expect(r.pieces[1]).toMatchObject({ fin: true, fout: false });
    expect(r.pieces[1].pts[0]).toEqual([300, 0]);
  });
});

/** The drawn chain's points (D6). */
const drawn = (p: ChainPath) => Array.from({ length: p.dn }, (_, k) => [p.dp[2 * k], p.dp[2 * k + 1]]);
/** The largest turn (rad) between consecutive segments of a polyline. */
function sharpest(pts: number[][]) {
  let m = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    const b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
    m = Math.max(m, Math.abs(angleDiff(a, b)));
  }
  return m;
}
const DEG = Math.PI / 180;
/** A bounce off the Wall face y = 300 (the Wall below, y > 300) at (500, 300), turning `turn` deg: in and out 300 u. */
function bounce(turn: number) {
  const th = (turn / 2) * DEG, p = new ChainPath();
  p.set({}, 500 - 300 * Math.cos(th), 300 - 300 * Math.sin(th), [500, 300], 500 + 300 * Math.cos(th), 300 - 300 * Math.sin(th));
  return p;
}

describe("D6 (feedback d3ff0928): chain corners round out into curves", () => {
  it("a bounce is drawn through (touching the Wall); a walk bend (step 18 fix round 1) rounds inside its corner", () => {
    const p = new ChainPath();
    p.set({}, 0, 0, [300, 0, 300, 300, 340, 300, 340, 320], 600, 320); // four walk bends
    const pts = drawn(p);
    for (const [vx, vy] of [[300, 0], [300, 300], [340, 300], [340, 320]]) expect(pts.some(([x, y]) => x === vx && y === vy)).toBe(false);
    expect(outsideCorners(p)).toEqual([]); // each corner's curve inside its corner: never out past a bend
    expect(pts.length).toBeGreaterThan(p.n + 8); // (rounded, not a plain polyline)
    expect(drawn(bounce(90)).some(([x, y]) => x === 500 && y === 300)).toBe(true);
  });
  it("never into what it bends on: at every turn the curve stays on the open side of the Wall face", () => {
    for (let turn = 20; turn <= 180; turn += 10) {
      const pts = drawn(bounce(turn));
      expect(Math.max(...pts.map(([, y]) => y))).toBeLessThanOrEqual(300 + 1e-3);
      expect(pts.some(([x, y]) => Math.hypot(x - 500, y - 300) < 1e-3)).toBe(true);
    }
  });
  it("off the fountain: never inside the stone (the bounce point is the hook's centre on it)", () => {
    const F = [1000, 600], R = 59; // FOUNTAIN_R 41 + HOOK_R 18
    for (const [ux0, uy0] of [[1, 0.3], [1, -0.8], [0.4, 1], [1, 0.05]]) {
      const l = Math.hypot(ux0, uy0), ux = ux0 / l, uy = uy0 / l, vx = F[0] - R, vy = F[1]; // hits the west side, normal (-1, 0)
      const qx = -ux, qy = uy; // v' = v - 2 (v.n) n
      const p = new ChainPath();
      p.set({}, vx - ux * 400, vy - uy * 400, [vx, vy], vx + qx * 400, vy + qy * 400);
      for (const [x, y] of drawn(p)) expect(Math.hypot(x - F[0], y - F[1])).toBeGreaterThanOrEqual(R - 1e-3);
    }
  });
  it("no drawn joint sharper than 40 deg at any turn (a kink of <= 15 deg stays as it is)", () => {
    for (let turn = 5; turn <= 180; turn += 5) {
      const s = sharpest(drawn(bounce(turn)));
      if (turn <= 15) expect(s).toBeCloseTo(turn * DEG, 3);
      else expect(s).toBeLessThanOrEqual(40 * DEG);
    }
  });
  it(`K7: <= ${2 * CORNER_SUBS} points per corner, <= ${CHAIN_ROUND_PTS} per chain, the corners at both ends first`, () => {
    const b: number[] = [];
    for (let i = 0; i < 40; i++) b.push(200 * (i + 1), i % 2 ? 300 : 0); // 40 bounces, ~112 deg each
    const p = new ChainPath();
    p.set({}, 0, 0, b, 200 * 41, 0);
    const pts = drawn(p);
    expect(p.dn - p.n).toBeLessThanOrEqual(CHAIN_ROUND_PTS);
    expect(p.dn - p.n).toBeGreaterThan(CHAIN_ROUND_PTS - 2 * CORNER_SUBS);
    for (let i = 1; i < p.n - 1; i++) {
      const vx = p.pts[2 * i], vy = p.pts[2 * i + 1];
      const near = pts.filter(([x, y]) => Math.hypot(x - vx, y - vy) <= CORNER_R + 1e-3 && !(x === vx && y === vy));
      expect(near.length).toBeLessThanOrEqual(2 * CORNER_SUBS);
    }
    // AD fix round 1: every corner gets 4 points before any gets 8: 16 corners rounded, from both ends
    expect(p.subs[1]).toBe(CORNER_SUBS >> 1); // next to the thrower
    expect(p.subs[p.n - 2]).toBe(CORNER_SUBS >> 1); // next to the tip
    expect(p.subs[8]).toBe(CORNER_SUBS >> 1);
    expect(p.subs[20]).toBe(0); // the middle of a 40-bounce chain (past any Bouncy level) stays a kink
  });
  it("AD fix round 1: a Bouncy chain (6 bounces) with walk bends between has every corner rounded, none left sharp", () => {
    const b: number[] = [];
    for (let i = 0; i < 6; i++) { // a bounce off alternate Walls, then 3 gentle walk bends (20-30 deg) on the way
      const x = 400 * (i + 1), y = i % 2 ? 600 : 0;
      b.push(x, y);
      for (let w = 1; w <= 3; w++) b.push(x + 100 * w, i % 2 ? 600 - 150 * w + (w === 2 ? 40 : 0) : 150 * w - (w === 2 ? 40 : 0));
    }
    const p = new ChainPath();
    p.set({}, 0, 300, b, 2800, 300);
    expect(p.dn - p.n).toBeLessThanOrEqual(CHAIN_ROUND_PTS);
    for (let i = 1; i < p.n - 1; i++) {
      const a = Math.atan2(p.pts[2 * i + 1] - p.pts[2 * i - 1], p.pts[2 * i] - p.pts[2 * i - 2]);
      const c = Math.atan2(p.pts[2 * i + 3] - p.pts[2 * i + 1], p.pts[2 * i + 2] - p.pts[2 * i]);
      if (Math.abs(angleDiff(a, c)) > 15 * DEG) expect(p.subs[i], `corner ${i}`).toBeGreaterThan(0);
    }
    for (let i = 4; i < p.n - 1; i += 4) expect(p.subs[i - 3], `bounce ${i - 3}`).toBe(CORNER_SUBS); // bounces: full curves
  });
  it("AD fix round 2: a bounce is one round U with its apex on the contact, 100-150 u along each leg (<= 40% of the shorter)", () => {
    expect(BOUNCE_R).toBeGreaterThanOrEqual(100);
    expect(BOUNCE_R).toBeLessThanOrEqual(150);
    expect(BOUNCE_FRAC).toBe(0.4);
    for (let turn = 20; turn <= 180; turn += 5) {
      const p = bounce(turn), pts = drawn(p), reach = Math.min(BOUNCE_R, BOUNCE_FRAC * 300);
      expect(p.bnc[1], `turn ${turn}`).toBe(1);
      const on = pts.filter(([x, y]) => Math.abs(Math.hypot(x - 500, y - 300) - reach) < 1e-3); // the two leg joins
      expect(on.length, `turn ${turn}`).toBe(2);
      expect(pts.some(([x, y]) => x === 500 && y === 300)).toBe(true); // the apex on the contact
      // no flat run along the Wall: no drawn segment within 12 deg of the Wall face longer than 12 u
      for (let k = 0; k + 1 < pts.length && turn >= 90; k++) { // (a shallower bounce runs near the Wall anyway: its legs do)
        if (Math.hypot(pts[k][0] - 500, pts[k][1] - 300) > reach + 1e-3 || Math.hypot(pts[k + 1][0] - 500, pts[k + 1][1] - 300) > reach + 1e-3) continue;
        const dx = pts[k + 1][0] - pts[k][0], dy = pts[k + 1][1] - pts[k][1], l = Math.hypot(dx, dy);
        if (Math.abs(dy) < Math.sin(12 * DEG) * l) expect(l, `turn ${turn}`).toBeLessThanOrEqual(12);
      }
      if (turn >= 150) { // the sharpest bounces: a round U >= 14 u across 15 u off the Wall (~12 px at 1280x720), not a point
        const xs = pts.filter(([, y]) => 300 - y <= 15).map(([x]) => x);
        expect(Math.max(...xs) - Math.min(...xs), `turn ${turn}`).toBeGreaterThanOrEqual(14);
      }
    }
  });
  it("step 18 fix round 1: two walk bends split the link between them by need (same arc radius), never more than the link", () => {
    const p = new ChainPath(), a = (30 * Math.PI) / 180;
    // a 30 deg bend, 60 u on, a 90 deg one (the other way): a gentle bend no longer takes half a short link from a sharp one
    const x1 = 200 + 60 * Math.cos(a), y1 = 60 * Math.sin(a);
    p.set({ r: 43 }, 0, 0, [200, 0, x1, y1], x1 + 300 * Math.sin(a), y1 - 300 * Math.cos(a));
    const share = (i: number, j: number) => (p as any).share(i, j) as number;
    expect(p.bnc[1] + p.bnc[2]).toBe(0);
    expect(share(1, 2) + share(2, 1)).toBeCloseTo(60, 9);
    expect(share(2, 1) / share(1, 2)).toBeCloseTo(Math.tan(Math.PI / 4) / Math.tan(a / 2), 9); // equal radii
    expect(share(2, 1)).toBeGreaterThan(45);
    expect(share(1, 0)).toBe(200); // (the thrower needs none of its link)
    // next to a bounce (or a plain kink's mirror look-alike) a walk bend keeps half
    const q = new ChainPath();
    q.set({}, 0, 300, [300, 300, 500, 0, 700, 300], 1000, 600);
    expect(q.bnc[2]).toBe(1);
    expect((q as any).share(1, 2)).toBeCloseTo(0.5 * Math.hypot(200, 300), 9);
  });
  it("step 18 fix round 1: a walk bend is a circular arc tangent to both links, inside the corner; a bend on the fountain's rim is a bounce", () => {
    const p = new ChainPath();
    p.set({}, 0, 0, [300, 0], 300, 300); // a 90 deg walk bend (no mirror: the thrower turned)
    expect(p.bnc[1]).toBe(0);
    // CK4: its middle at most one hook radius (18) off the path: tangent length t, radius t, off by t (1 - cos 45)
    const reach = Math.min(CORNER_R, p.rcap[1]), pts = drawn(p);
    expect(reach).toBeGreaterThan(50);
    expect(reach * (1 - Math.SQRT1_2)).toBeLessThanOrEqual(18);
    const arc = pts.filter(([x, y]) => x > 300 - reach - 1e-6 && y < reach + 1e-6); // the arc: centre (300 - t, t), radius t
    expect(arc.length).toBe(2 * CORNER_SUBS + 1);
    for (const [x, y] of arc) expect(Math.hypot(x - (300 - reach), y - reach)).toBeCloseTo(reach, 3);
    expect(pts.every(([x, y]) => x <= 300 && y >= 0)).toBe(true); // never out past the bend
    expect(CORNER_R).toBeGreaterThanOrEqual(100);
    setChainReflector(1000, 600, 41);
    const q = new ChainPath(); // the same turn, its bend on the rim (41 + hook 18 + 0.5 off the centre)
    q.set({ r: 18 }, 700, 300, [1000 - 59.5, 600], 700, 900);
    expect(q.bnc[1]).toBe(1);
    setChainReflector(0, 0, -1e9);
  });
  it("AD fix round 1: no kink where the curve meets the legs (<= 10 deg there), at any turn", () => {
    for (let turn = 20; turn <= 180; turn += 5) {
      const pts = drawn(bounce(turn));
      for (let i = 1; i + 1 < pts.length; i++) {
        if (Math.abs(Math.hypot(pts[i][0] - 500, pts[i][1] - 300) - Math.min(BOUNCE_R, BOUNCE_FRAC * 300)) > 1e-3) continue; // a leg join
        const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
        const b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
        expect(Math.abs(angleDiff(a, b)), `turn ${turn}`).toBeLessThanOrEqual(10 * DEG);
      }
    }
  });
  it("AD4: links evenly spaced along the curve: consecutive links 0.85-1 pitch apart, none stretched or overlapping", () => {
    for (let turn = 30; turn <= 180; turn += 30) {
      const p = bounce(turn), r = new Rec();
      p.emit(asBatch(r), p.len, p.pts[0], p.pts[1], p.pts[2 * p.n - 2], p.pts[2 * p.n - 1]);
      const pts = r.all.slice(0, -1);
      // link centres every 9 u along the drawn chain (ChainBatch's placement)
      const c: number[][] = [];
      let D = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const sl = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        for (let j = Math.ceil(D / 9 - 0.5); (j + 0.5) * 9 <= D + sl; j++) {
          const d = (j + 0.5) * 9 - D;
          if (d >= 0) c.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * d / sl, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * d / sl]);
        }
        D += sl;
      }
      for (let k = 1; k < c.length; k++) {
        const g = Math.hypot(c[k][0] - c[k - 1][0], c[k][1] - c[k - 1][1]);
        expect(g).toBeGreaterThanOrEqual(0.85 * 9);
        expect(g).toBeLessThanOrEqual(9 + 1e-6);
      }
    }
  });
  it("the tip stays on the drawn chain at every running length, and the chain ends exactly at the eye, eased onto it", () => {
    const p = new ChainPath(), at = new Float64Array(2), j = new Float64Array(2);
    p.set({}, 0, 0, [300, 0, 300, 300, 340, 300, 340, 320], 600, 320);
    const pts = drawn(p);
    for (let s = 0; s <= p.len; s += 3) {
      p.at(s, at);
      expect(distTo(pts, at[0], at[1])).toBeLessThan(1e-3);
      for (const [ox, oy] of [[0, 0], [0, 12], [-9, -30]]) { // the eye on the chain's line, beside it (a hook's shank)
        const r = new Rec(), off = Math.hypot(ox, oy);
        p.emit(asBatch(r), s, 0, 0, at[0] + ox, at[1] + oy);
        const all = r.all, end = all[all.length - 1];
        expect(end).toEqual([at[0] + ox, at[1] + oy]); // attached: the last point is the eye
        if (off === 0 || s === 0) { expect(Math.hypot(all[all.length - 2][0] - at[0], all[all.length - 2][1] - at[1])).toBeLessThan(1e-3); continue; }
        const s0 = Math.max(0, s - EYE_JOIN * off), k = all.length - 1 - EYE_STEPS; // the join starts on the drawn chain at s0
        p.at(s0, j);
        expect(Math.hypot(all[k][0] - j[0], all[k][1] - j[1]), `s ${s}`).toBeLessThan(1e-3);
        for (let m = k + 1; m < all.length; m++) expect(distTo(pts, all[m][0], all[m][1])).toBeLessThanOrEqual(off + 1e-6); // no detour
      }
    }
  });
  it("the drawn tangent turns smoothly through a corner (no step over 10 deg per 2 u)", () => {
    const p = new ChainPath();
    p.set({}, 0, 0, [300, 0], 300, 300);
    const a0 = 300 - CORNER_R - 20, a1 = 300 + CORNER_R + 20; // (on the straight links either side of the corner)
    let last = p.tangent(a0);
    for (let s = a0 + 2; s <= a1; s += 2) {
      const a = p.tangent(s);
      expect(Math.abs(angleDiff(last, a))).toBeLessThan(10 * DEG);
      last = a;
    }
    expect(p.tangent(a0)).toBeCloseTo(0);
    expect(p.tangent(300)).toBeCloseTo(Math.PI / 4, 1); // at the bend: along the bend's tangent (the Wall)
    expect(p.tangent(a1)).toBeCloseTo(Math.PI / 2);
  });
});

describe("AD-A3: chain only between the thrower and the tip", () => {
  it("the paid-out end comes off the thrower where it is drawn (not the snapshot's spot)", () => {
    const p = new ChainPath(), r = new Rec();
    p.set({}, 0, 0, [50, 0, 100, 0], 300, 0); // b: paid-out point, throw point
    p.emit(asBatch(r), p.len, 12, 3, 300, 0);
    expect(r.all[0]).toEqual([12, 3]);
  });
  it("coming home: nothing past the tip (no tail), the chain ends at the eye", () => {
    const p = new ChainPath(), r = new Rec();
    p.set({}, 0, 0, [400, 0, 400, 400], 0, 400); // out 400, down 400, back 400: 1200 u
    p.emit(asBatch(r), 500, 0, 0, 400, 100); // the tip has come back to s = 500 (at 400, 100)
    const pts = r.all, tip = p.at(500, new Float64Array(2)); // (D6: on the rounded chain)
    expect(pts[pts.length - 2][0]).toBeCloseTo(tip[0], 3); expect(pts[pts.length - 2][1]).toBeCloseTo(tip[1], 3);
    expect(Math.max(...pts.map(([, y]) => y))).toBeLessThanOrEqual(100 + 1e-5);
    expect(pts[pts.length - 1]).toEqual([400, 100]);
  });
});

describe("AD-A5: the chain fades out where it enters the fog", () => {
  it("alpha 0 at the cut, 1 from the fog's soft edge on", () => {
    expect(chainFade(0)).toBe(0);
    expect(chainFade(CHAIN_FADE)).toBe(1);
    expect(chainFade(CHAIN_FADE / 2)).toBeCloseTo(0.5);
  });
  it("no link near a cut is drawn brighter than its fade; at the cut nothing is drawn; still few strokes", () => {
    const b = new ChainBatch(), g = new Count();
    b.reset(); b.start(0, 100); b.add(300, 100); b.fadeEnd(); // a cut at x = 300
    b.start(500, 100, true); b.add(800, 100); // coming out of the fog at x = 500
    b.draw(g, [0, 0, 1000, 600]);
    expect(b.faded).toBeGreaterThan(0);
    for (const [x, , a] of g.moves) {
      const d = x <= 300 ? 300 - x : x - 500; // (a link's ends reach 6 u from its centre)
      expect(a).toBeLessThanOrEqual(chainFade(d + 6) + 1e-9);
    }
    expect(g.moves.every(([x]) => x < 300 - 2 || x > 500 + 2)).toBe(true);
    expect(g.strokes).toBeLessThanOrEqual(2 * CHAIN_FADE_STEPS);
    expect(g.alphas[0]).toBe(1);
  });
  it("AD-A1: under the cap there is no bare line; links keep their pitch through rounded corners", () => {
    const b = new ChainBatch(), g = new Count(), p = new ChainPath();
    p.set({}, 0, 0, [300, 0, 300, 300], 0, 300);
    b.reset(); p.emit(b, p.len, 0, 0, 0, 300);
    b.draw(g, [-50, -50, 1000, 1000]);
    expect(b.lines).toBe(0);
    const r = new Rec(); p.emit(asBatch(r), p.len, 0, 0, 0, 300);
    const L = len(r.all); // (D6: the drawn chain, a little longer than the server's round its curve)
    expect(b.links).toBeGreaterThan(Math.floor(L / 9) - 4);
    expect(b.links).toBeLessThanOrEqual(Math.ceil(L / 9));
    expect(b.links).toBeLessThan(CHAIN_MAX_LINKS);
  });
});

/** A snapshot: the thrower at (0, 0) and its hook row. */
const snap = (hook: any, chonks: any[] = []) => ({ hooks: [{ o: "me", r: 20, ...hook }], chonks: [{ id: "me", x: 0, y: 0, r: 20, a: 0 }, ...chonks] });
const pos = new Map<any, any>([["me", { id: "me", x: 0, y: 0 }]]);

describe("HC9: the tip moves along the chain between snapshots", () => {
  it("going out round a bounce: at mid-blend the tip is on the newer chain, not on the straight line", () => {
    const m = new HookMotion();
    const a = snap({ x: 280, y: 0 }), b = snap({ x: 400, y: 80, b: [400, 0] }); // bounced at (400, 0) in between
    m.update(a, b, 0.5, 1 / 60);
    const tip = m.list[0];
    expect(distTo(drawn(m.tracks.get("me")!.pb), tip.x, tip.y)).toBeLessThan(0.01); // (D6: the drawn, rounded chain)
    expect(Math.hypot(tip.x - 340, tip.y - 40)).toBeGreaterThan(30); // (the straight lerp's spot)
  });
  it("coming home: the tip retraces the older chain, which ends at the tip (AD-A3)", () => {
    const m = new HookMotion(), r = new Rec();
    const a = snap({ x: 400, y: 40, b: [400, 0] }), b = snap({ x: 360, y: 0 }); // passed back round (400, 0)
    m.update(a, b, 0.5, 1 / 60);
    const tip = m.list[0];
    expect(distTo(drawn(m.tracks.get("me")!.pa), tip.x, tip.y)).toBeLessThan(0.01);
    m.emit(asBatch(r), pos);
    const pts = r.all;
    expect(Math.max(...pts.map(([, y]) => y))).toBeLessThanOrEqual(tip.y + 1e-6 + 30); // up to the eye, no tail
    expect(len(pts.slice(0, -1))).toBeLessThanOrEqual(400 + 20 + 1e-6);
  });
});

describe("AD-A2: the head along the chain's tangent, smooth, never flipped for home", () => {
  /** A hook flying (0,0) -> (600, 0) -> bounce -> (600, 600), then home the same way, at `v` u/s, 30 snapshots a
   *  second, drawn at 60 fps: the angle every frame. */
  function fly(v: number) {
    const path = new ChainPath();
    path.set({}, 0, 0, [600, 0], 600, 600);
    const at = new Float64Array(2), rows: any[] = [];
    const L = path.len, T = (2 * L) / v;
    for (let k = 0; k * (1 / 30) <= T; k++) {
      const d = v * k / 30, s = d <= L ? d : 2 * L - d;
      path.at(s, at);
      rows.push(snap({ x: at[0], y: at[1], ...(s > 600 ? { b: [600, 0] } : {}) }));
    }
    const m = new HookMotion(), out: { a: number; tan: number; back: boolean }[] = [];
    for (let k = 0; k + 1 < rows.length; k++) {
      for (const t of [0, 0.5]) {
        m.update(rows[k], rows[k + 1], t, 1 / 60);
        const tr = m.tracks.get("me")!;
        out.push({ a: m.angles.get("me")!, tan: tr.tangent(), back: (k + t) / 30 * v > L });
      }
    }
    return out;
  }
  for (const v of [600, 1230, 2500]) {
    it(`at ${v} u/s: within 10 deg of the tangent, <= 30 deg a frame, pointing away from the thrower all the way home`, () => {
      const fr = fly(v);
      let off = 0;
      for (let i = 1; i < fr.length; i++) {
        expect(Math.abs(angleDiff(fr[i - 1].a, fr[i].a))).toBeLessThanOrEqual(TURN_MAX + 1e-9);
        if (Math.abs(angleDiff(fr[i].a, fr[i].tan)) > (10 * Math.PI) / 180) off++;
      }
      // a 90 deg bend passed in under 3 frames: <= 2 frames catching up (30 deg a frame) each way through it (D6: plus
      // one at the fastest, the drawn curve turns more than the bend: it runs flat along the Wall at the bounce)
      expect(off).toBeLessThanOrEqual(5);
      const home = fr.filter((f) => f.back); // coming home: still along the chain, away from the thrower
      expect(home.length).toBeGreaterThan(0);
      for (const f of home) expect(Math.abs(angleDiff(f.a, f.tan))).toBeLessThan(Math.PI / 2); // never flipped (eye-first)
    });
  }
});

describe("AD-A4 + HC9: a dragged chonk rides the drawn tip and turns <= 30 deg a frame", () => {
  it("rides the tip (with the server's offset) and its turn is limited", () => {
    const m = new HookMotion();
    const foe = (x: number, y: number, a: number) => ({ id: "foe", x, y, r: 20, a, dr: true });
    const a = snap({ x: 280, y: 0 }, [foe(280, 0, 0)]), b = snap({ x: 400, y: 80, b: [400, 0] }, [foe(400, 80, Math.PI)]);
    m.update(a, b, 0.5, 1 / 60);
    const drawn = [{ id: "foe", x: 340, y: 40, a: 0 }];
    m.drags(a, b, 0.5, 1 / 60, drawn, 1000);
    expect(drawn[0].x).toBeCloseTo(m.list[0].x); expect(drawn[0].y).toBeCloseTo(m.list[0].y);
    const d2 = [{ id: "foe", x: 340, y: 40, a: Math.PI }];
    m.drags(a, b, 0.6, 1 / 60, d2, 1016);
    expect(Math.abs(angleDiff(0, d2[0].a))).toBeLessThanOrEqual(TURN_MAX + 1e-9); // asked to turn 180 deg
  });
});

describe("art-director 3f motion fix round 1: a Wall cut never snaps the chain", () => {
  /** The drawn chain resampled at n fractions of its length (thrower to eye). */
  const resample = (pts: number[][], n = 60) => {
    const L = len(pts), out: number[][] = [];
    let i = 0, acc = 0;
    for (let k = 0; k <= n; k++) {
      const want = (k / n) * L;
      while (i + 1 < pts.length - 1 && acc + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) < want) {
        acc += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); i++;
      }
      const [x0, y0] = pts[i], [x1, y1] = pts[Math.min(i + 1, pts.length - 1)], l = Math.hypot(x1 - x0, y1 - y0);
      const u = l ? Math.min(1, (want - acc) / l) : 0;
      out.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]);
    }
    return out;
  };
  /** wall_cut's shape: out round a bounce at (600, 200) to (300, 500) (hook speeds under 40 u a frame, so any bigger
   *  step is the chain's own jump), cut, then straight home at 600 u/s. 30 Hz
   *  snapshots, 60 fps frames: the drawn chain each frame. */
  function run() {
    const snaps: any[] = [];
    for (let k = 0; k <= 15; k++) snaps.push(snap({ x: 600 - 20 * k, y: 200 + 20 * k, b: [600, 200] })); // out past the bounce (850 u/s)
    const cut = [300, 500], d = Math.hypot(cut[0], cut[1]);
    for (let k = 1; k <= 20; k++) snaps.push(snap({ x: cut[0] * (1 - (20 * k) / d), y: cut[1] * (1 - (20 * k) / d), st: 1 })); // no b: straight home
    const m = new HookMotion(), frames: number[][][] = [];
    for (let f = 0; f + 2 < 2 * snaps.length; f++) {
      const k = f >> 1;
      m.update(snaps[k], snaps[k + 1], (f % 2) / 2, 1 / 60);
      const r = new Rec();
      m.emit(asBatch(r), pos);
      frames.push(r.all);
    }
    return frames;
  }
  it("no drawn chain point moves more than 40 u in one frame across the cut", () => {
    const fr = run().map((p) => resample(p));
    let worst = 0;
    for (let f = 1; f < fr.length; f++) for (let i = 0; i < fr[f].length; i++)
      worst = Math.max(worst, Math.hypot(fr[f][i][0] - fr[f - 1][i][0], fr[f][i][1] - fr[f - 1][i][1]));
    expect(worst).toBeLessThanOrEqual(EASE_STEP);
  });
  it(`the bent chain is pulled straight over at least ${RESHAPE_S} s (>= 0.1 s), then it is the straight line home`, () => {
    const fr = run();
    // (the last EYE_STEPS points ease onto the hook's eye, beside the line: not the chain's bend)
    const bent = (pts: number[][]) => Math.max(...pts.slice(0, -EYE_STEPS).map(([x, y]) => Math.abs(x * 500 - y * 300) / Math.hypot(300, 500)));
    const cutFrame = 30; // snapshot 15 -> 16 (the first without b)
    let f = cutFrame;
    while (f < fr.length && bent(fr[f]) > 2) f++;
    expect((f - cutFrame) / 60).toBeGreaterThanOrEqual(0.1);
    expect(f).toBeLessThan(fr.length - 4); // and it does end
    expect(RESHAPE_S).toBeGreaterThanOrEqual(0.1);
  });
});

describe("server corrections are eased: <= 0.1 s, <= 40 u a frame", () => {
  it("a 200 u jump of a still target: no frame moves over 40 u, settled within 0.1 s at 60 fps", () => {
    const e = new Ease();
    e.step(0, 0, 1 / 60);
    let x = e.x, frames = 0;
    e.step(200, 0, 1 / 60);
    expect(Math.abs(e.x - x)).toBeLessThanOrEqual(EASE_STEP);
    while (e.off > 0 && frames < 60) { x = e.x; e.step(200, 0, 1 / 60); expect(Math.abs(e.x - x)).toBeLessThanOrEqual(EASE_STEP); frames++; }
    expect((frames + 1) / 60).toBeLessThanOrEqual(EASE_S + 1e-9);
  });
  it("ordinary motion passes straight through (a 2500 u/s hook, 60 fps)", () => {
    const e = new Ease();
    for (let i = 0; i < 30; i++) { e.step(i * 2500 / 60, 0, 1 / 60); expect(e.x).toBeCloseTo(i * 2500 / 60); }
  });
});

describe("step 3e: zero allocations, inside the frame budget", () => {
  /** A context that records nothing (the recording one above allocates per call). */
  const light = (): ChainCtx => ({ beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, strokeStyle: "", lineWidth: 1, lineCap: "butt", globalAlpha: 1 });
  /** 10 L20 Bouncy hooks: 32 bounces each, their tips moving along. */
  function frames(m: HookMotion, b: ChainBatch, g: ChainCtx, n: number, view: Rect, snaps: any[]) {
    for (let i = 0; i < n; i++) { // as in the game: a new snapshot pair every other frame (30 Hz state, 60 fps)
      const k = (i >> 1) % (snaps.length - 1);
      m.update(snaps[k], snaps[k + 1], (i % 2) / 2, 1 / 60);
      b.reset(); m.emit(b, pos10); b.draw(g, view);
    }
  }
  const pos10 = new Map<any, any>(Array.from({ length: 10 }, (_, k) => [k, { id: k, x: 100 + 40 * k, y: 300 }]));
  const snaps = Array.from({ length: 6 }, (_, s) => ({
    chonks: [...pos10.values()],
    hooks: Array.from({ length: 10 }, (_, k) => ({ o: k, r: 38, x: 1600 + 20 * s, y: 300,
      b: Array.from({ length: 32 }, (_, i) => [150 + 45 * i + 3 * k, i % 2 ? 612 : 0]).flat() })),
  }));
  it("heap stays flat over 2000 frames of 10 L20 chains (paths rebuilt once per snapshot)", () => {
    const m = new HookMotion(), b = new ChainBatch(), g = light();
    frames(m, b, g, 300, [0, 0, 1280, 612], snaps);
    const buf = b.pts, path = m.tracks.get(0)!.pa.pts;
    const gc = (globalThis as any).gc;
    gc?.();
    let grew = Infinity; // best of 3 (no --expose-gc: the heap figure carries other tests' garbage)
    for (let r = 0; r < 3; r++) {
      const before = (globalThis as any).process.memoryUsage().heapUsed;
      frames(m, b, g, 2000, [0, 0, 1280, 612], snaps);
      grew = Math.min(grew, (globalThis as any).process.memoryUsage().heapUsed - before);
    }
    expect(b.pts).toBe(buf); // the same buffers
    expect([m.tracks.get(0)!.pa.pts, m.tracks.get(0)!.pb.pts]).toContain(path);
    // one object per link or point a frame would be > 100 MB over 2000 frames
    expect(grew).toBeLessThan(4 * 1024 * 1024);
  }, 30_000); // 2.3 s quiet, past vitest's 5 s default when other Docker jobs load the shared Mac (heap, not time, is checked)
  it("K7 (D6): 10 L20 Bouncy hooks' chains rounded and tips placed on them in <= 0.3 ms a frame (x4 throttle)", () => {
    const m = new HookMotion(), b = new ChainBatch();
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        const k = (i >> 1) % (snaps.length - 1);
        m.update(snaps[k], snaps[k + 1], (i % 2) / 2, 1 / 60); // (rebuilds + rounds each new snapshot's chains, places tips)
      }
    };
    // (drawing the links into the batch is the next test's budget: emit predates D6)
    b.reset(); m.emit(b, pos10);
    run(100);
    const cpu = (globalThis as any).process.cpuUsage;
    let ms = Infinity;
    for (let r = 0; r < 30; r++) { const t0 = cpu(); run(20); const d = cpu(t0); ms = Math.min(ms, (d.user + d.system) / 1000 / 20); }
    console.log(`D6 chains rounded + tips placed: ${ms.toFixed(3)} ms/frame (x4 = ${(4 * ms).toFixed(2)} ms, budget 0.3 ms)`);
    // cto I2b: the budget is 0.3 ms (warned when over); the test fails at 2x, so queue load on the shared Mac never
    // fails it while a real regression (every batch slower) still does
    if (4 * ms > 0.3) console.warn(`D6 over its 0.3 ms budget: ${(4 * ms).toFixed(2)} ms (fails at 0.6 ms)`);
    expect(4 * ms).toBeLessThanOrEqual(0.6);
  });
  it("10 L20 Bouncy hooks: chains placed, rounded and drawn well under 2 ms a frame (x4 throttle)", () => {
    const m = new HookMotion(), b = new ChainBatch(), g = light();
    for (const view of [[0, 0, 1280, 612], [0, 0, 1628, 612]] as Rect[]) {
      frames(m, b, g, 50, view, snaps);
      // CPU time of this test process, best of 30 batches: load from other jobs on the shared Mac only ever slows a
      // batch, while a real slowdown of the chain code is in every batch (the budget is unchanged)
      const cpu = (globalThis as any).process.cpuUsage;
      let ms = Infinity;
      for (let r = 0; r < 30; r++) {
        const t0 = cpu();
        frames(m, b, g, 20, view, snaps);
        const d = cpu(t0);
        ms = Math.min(ms, (d.user + d.system) / 1000 / 20);
      }
      console.log(`step 3e chains, view ${view[2]}: ${ms.toFixed(3)} ms/frame (x4 = ${(4 * ms).toFixed(2)} ms), ${b.links} links`);
      expect(4 * ms).toBeLessThan(2);
    }
  });
});

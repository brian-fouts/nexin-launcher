// Chonk Sticks feedback e35ee13e art review (step 1 pair look): while a mutual pair is on, one clean chain runs between
// the two chonks along the shared path, and nothing is drawn past either of them. The server flags the hook whose
// chain lies on its dragger's (row `ov`: the pair's second half, or a dragged thrower's hook flying back along its
// dragger's chain); HookMotion draws that hook's head only, from the first row that says so.
import { describe, expect, it } from "vitest";
import { HookMotion } from "./chonkHookMotion";

const R = 18;

/** A pair on a straight path: A at ax drags B at bx (A's hook tip on B), B's hook tip on A, both at y 200. */
function pairSnap(ax: number, bx: number, ov = 1, bTrail?: number) {
  return {
    hooks: [
      { o: "a", x: bx, y: 200, r: R },
      { o: "b", x: ax, y: 200, r: R, ...(ov ? { ov: 1 } : {}), ...(bTrail !== undefined ? { b: [bTrail, 200], hw: 1 } : {}) },
    ],
    chonks: [{ id: "a", x: ax, y: 200, r: 22, a: 0 }, { id: "b", x: bx, y: 200, r: 22, a: Math.PI, dr: true }],
  };
}

/** Per drawn frame: the chains emitted (each a flat point list, thrower .. eye). */
function play(snaps: any[]) {
  const m = new HookMotion(), out: number[][][] = [];
  for (let k = 0; k + 1 < snaps.length; k++) for (const t of [0, 0.5]) {
    const a = snaps[k], b = snaps[k + 1];
    m.update(a, b, t, 1 / 60);
    const chains: number[][] = [];
    const rec = { start(x: number, y: number) { chains.push([x, y]); }, add(x: number, y: number) { chains[chains.length - 1].push(x, y); }, fadeEnd() {} };
    m.emit(rec as any, new Map<any, any>(b.chonks.map((c: any) => [c.id, c])));
    expect(m.list.length).toBe(2); // both hook heads are still drawn
    out.push(chains);
  }
  return out;
}

const len = (p: number[]) => { let s = 0; for (let i = 0; i + 3 < p.length; i += 2) s += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return s; };

describe("e35ee13e art review: a mutual pair draws one clean chain", () => {
  it("one chain, as long as the path between the two chonks (to the hook's eye), never past either", () => {
    const snaps = [];
    for (let k = 0; k <= 12; k++) snaps.push(pairSnap(100 + 14 * k, 1000 - 14 * k));
    for (const [f, chains] of play(snaps).entries()) {
      expect(chains.length, `frame ${f}`).toBe(1); // one set of links
      const c = chains[0], k = f >> 1, ax = 100 + 14 * k, bx = 1000 - 14 * k;
      expect(len(c), `frame ${f}`).toBeLessThanOrEqual(bx - ax + 30); // |P| between them (+ the eye's offset)
      expect(len(c), `frame ${f}`).toBeGreaterThanOrEqual(bx - ax - 60);
      for (let i = 0; i < c.length; i += 2) expect(c[i]).toBeGreaterThanOrEqual(ax - 1); // nothing behind A ...
      for (let i = 0; i < c.length; i += 2) expect(c[i]).toBeLessThanOrEqual(bx + 30); // ... nor trailing past B
    }
  });

  it("the trailing chain behind B is gone from the tick the pair forms", () => {
    // before: B is dragged, its own chain trails back to its throw spot (x 1500) and comes back (no ov yet)
    const snaps = [pairSnap(100, 1000, 0, 1500), pairSnap(100, 986, 0, 1500), pairSnap(114, 972), pairSnap(128, 958)];
    const frames = play(snaps);
    expect(Math.max(...frames[0].flat().filter((_, i) => i % 2 === 0))).toBeGreaterThan(1400); // (the trail is drawn)
    for (const chains of frames.slice(2)) { // from the row that flags the pair
      expect(chains.length).toBe(1);
      expect(Math.max(...chains[0].filter((_, i) => i % 2 === 0))).toBeLessThanOrEqual(1000);
    }
  });
});

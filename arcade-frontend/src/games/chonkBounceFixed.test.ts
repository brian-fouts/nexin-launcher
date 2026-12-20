// Feedback 3100ff6d (owner: a Wall bounce must never be deleted from the hook's history; the bounces are the fixed
// control points; only small tangles iron out, over ~2 s relative to hook speed, a sharp bend smooths over ~20 frames).
// Client half (server: test_chonk_fb3100ff.py): cutLoops never drops a bounce (the shared fixture), the row's `bn`
// marks them, and a cut tangle reshapes the drawn chain over the row's `ir` seconds, a bounded step a frame, moving
// only what lies past the last bounce both chains share.
import { describe, expect, it } from "vitest";
import fixture from "./chonkChainCutFixed.fixture.json";
import { ChainPath, cutLoops } from "./chonkChainPath";
import { EASE_STEP, HookMotion, LEAD_OPEN, SHARP_FRAMES } from "./chonkHookMotion";

describe("feedback 3100ff6d: bounces are fixed points of the loop cut", () => {
  it("cutLoops with bounces gives chonk.py cut_loops(pts, fixed) exactly (150 shared cases), every bounce kept", () => {
    expect(fixture.length).toBe(150);
    for (const { in: pin, fix, out } of fixture as { in: number[][]; fix: number[]; out: number[][] }[]) {
      const P = new Float64Array(pin.flat()), F = new Uint8Array(pin.length);
      for (const k of fix) F[k] = 1;
      const n = cutLoops(P, pin.length, undefined, F);
      const got = Array.from({ length: n }, (_, i) => [P[2 * i], P[2 * i + 1]]);
      expect(got).toEqual(out);
      // the flags follow the points kept: exactly the bounces, in order
      const kept = got.filter((_, i) => F[i]).map((p) => p.join());
      expect(kept).toEqual(fix.map((k) => pin[k].join()));
    }
  });

  it("ChainPath.set marks the row's bn points (runs of b indices) and its loop cut keeps them", () => {
    const c = new ChainPath(); // the loop (400, 0) .. (600, 150) holds the bounce: kept; without bn it is cut
    const b = [400, 0, 400, 300, 600, 300, 600, 150, 300, 150];
    c.set({ bn: [1, 1] }, 0, 0, b, 300, 400); // (bn: runs [first, count] of b point indices: b point 1)
    const pts = (p: ChainPath) => Array.from({ length: p.n }, (_, i) => `${p.pts[2 * i]},${p.pts[2 * i + 1]}`);
    expect(pts(c)).toContain("400,300");
    expect(Array.from(c.fix.slice(0, c.n)).filter(Boolean).length).toBe(1);
    const d = new ChainPath();
    d.set({}, 0, 0, b, 300, 400);
    expect(pts(d)).not.toContain("400,300");
  });

  it(`a sharp bend opens over ${SHARP_FRAMES} frames (LEAD_OPEN: 300 u at 60 fps)`, () => {
    expect(300 / (LEAD_OPEN / 60)).toBeCloseTo(SHARP_FRAMES, 5);
  });
});

describe("feedback 3100ff6d: a cut tangle irons out gradually, near where it was", () => {
  const me = { id: "me", x: 0, y: 0, r: 20, a: 0 };
  // thrower (0, 0), bounce (400, 0), the chain looping out through (600, 300) and back to its tip (450, 140); next
  // tick the tip crosses the chain at (400, 150) and the server cuts the loop: bounce, (400, 150), tip (300, 150)
  const A = [400, 0, 400, 300, 600, 300, 600, 150, 450, 150];
  const B = [400, 0, 400, 150]; // cut_loops: the loop is gone, the bounce stays
  const row = (b: number[], ir?: number) => ({ o: "me", r: 20, x: b === A ? 450 : 300, y: b === A ? 140 : 150, b, bn: [0, 1], ...(ir ? { ir } : {}) });
  const snap = (h: any) => ({ hooks: [h], chonks: [me] });

  function play(ir: number) {
    const snaps = [...Array(6).fill(0).map(() => snap(row(A))), snap(row(B, ir)), snap(row(B, ir)), ...Array(80).fill(0).map(() => snap(row(B)))];
    const m = new HookMotion(), frames: { k: number; pts: number[] }[] = [];
    for (let k = 1; k < snaps.length; k++) for (let f = 1; f <= 3; f++) { // snapshots 1/20 s apart, 60 fps
      m.update(snaps[k - 1], snaps[k], f / 3, 1 / 60);
      const tr = m.tracks.get("me")!;
      frames.push({ k: tr.k, pts: tr.k < 1 ? Array.from(tr.pm.pts.slice(0, 2 * tr.pm.n)) : [] });
    }
    return frames;
  }

  it("takes the row's ir (2 s) to iron out, each drawn point moving a bounded step a frame", () => {
    const fr = play(2);
    const shaping = fr.filter((f) => f.k < 1);
    expect(shaping.length / 60).toBeGreaterThanOrEqual(2 - 0.1);
    let worst = 0; // (the drawn points but the tip, which moves as the server's tip does)
    for (let i = 1; i < fr.length; i++) {
      const a = fr[i - 1].pts, b = fr[i].pts;
      if (!a.length || a.length !== b.length) continue;
      for (let j = 0; j + 2 < a.length; j += 2) worst = Math.max(worst, Math.hypot(b[j] - a[j], b[j + 1] - a[j + 1]));
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThanOrEqual(EASE_STEP);
    expect(worst).toBeLessThan(10); // (2 s: ~250 u spread over 120 frames, a few u a frame)
  });

  it("a faster hook's shorter ir irons out sooner", () => {
    const slow = play(2).filter((f) => f.k < 1).length, fast = play(1).filter((f) => f.k < 1).length;
    expect(fast).toBeLessThan(slow);
    expect(fast / 60).toBeGreaterThanOrEqual(1 - 0.1);
  });

  it("the bounce and the chain before it never move during the reshape (only the tangle past it does)", () => {
    const fr = play(2).filter((f) => f.k < 1 && f.pts.length);
    expect(fr.length).toBeGreaterThan(60);
    for (const f of fr) {
      expect([f.pts[0], f.pts[1]]).toEqual([0, 0]);
      expect([f.pts[2], f.pts[3]]).toEqual([400, 0]);
    }
  });
});

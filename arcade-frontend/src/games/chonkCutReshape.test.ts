// Chonk Sticks feedback 2026-12-19 (b) step 14, art review round 2 (docs/arcade/chonk-sticks.md): a Wall cut mid-drag.
// The snapshots are the real server's (arcade-frontend/scripts/chonk-chain-review/record.py "cut", ticks 20-61: the
// thrower walks back up beside its laid line while the hook flies and drags, then the enemy Wall cuts the drag's
// S-curve and the empty hook comes home on the straight line). Drawn at 60 fps through HookMotion as the game draws
// them, looked at every 1/15 s (the review's captures).
import { describe, expect, it } from "vitest";
import fx from "./chonkCutDrag.fixture.json";
import { HookMotion, RESHAPE_S } from "./chonkHookMotion";

type Cap = { hx: number; hy: number; a: number; tx: number; ty: number; k: number; pts: number[]; ox: number; oy: number };
function play(): Cap[] {
  const m = new HookMotion(), out: Cap[] = [], T = fx.ticks as any[];
  let f = 0;
  for (let k = 0; k + 1 < T.length; k++) for (const t of [0, 0.5]) {
    m.update(T[k], T[k + 1], t, 1 / 60);
    const pos = new Map<any, any>(T[k + 1].chonks.map((c: any) => [c.id, c]));
    const pts: number[] = [];
    m.emit({ start(x: number, y: number) { pts.push(x, y); }, add(x: number, y: number) { pts.push(x, y); }, fadeEnd() {} } as any, pos);
    const r = m.list[0], tr = m.tracks.get(fx.me)!, o = T[k + 1].chonks[0];
    if (f++ % 4 === 0) out.push({ hx: r.hx, hy: r.hy, a: m.angles.get(fx.me)!, tx: r.x, ty: r.y, k: tr.k, pts, ox: o.x, oy: o.y });
  }
  return out;
}
const deg = (a: number, b: number) => Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180 / Math.PI;

describe("art review round 2: the thrower walked back beside its laid line", () => {
  it("the chain leaves the hand on a wide arc (no J under the thrower): no turn over 16 deg between links near the hand, never back past the hand", () => {
    const c = play().filter((x) => x.k >= 1 && x.pts.length > 6);
    let worst = 0, below = 0;
    for (const x of c) {
      // joints every 9 u (a drawn link) over the first 150 u from the hand
      const j: number[][] = [[x.pts[0], x.pts[1]]];
      let carry = 0, run = 0;
      for (let i = 0; i + 3 < x.pts.length && run < 150; i += 2) {
        const ax = x.pts[i], ay = x.pts[i + 1], bx = x.pts[i + 2], by = x.pts[i + 3], L = Math.hypot(bx - ax, by - ay);
        let s = 9 - carry;
        while (s <= L) { j.push([ax + ((bx - ax) * s) / L, ay + ((by - ay) * s) / L]); s += 9; }
        carry = L - (s - 9); run += L;
      }
      for (let i = 0; i + 2 < j.length; i++) {
        const ux = j[i + 1][0] - j[i][0], uy = j[i + 1][1] - j[i][1], vx = j[i + 2][0] - j[i + 1][0], vy = j[i + 2][1] - j[i + 1][1];
        worst = Math.max(worst, Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI);
      }
      for (let i = 0; i < x.pts.length; i += 2) below = Math.max(below, x.pts[i + 1] - x.oy); // (the J dipped under it)
    }
    console.log(`hand: worst turn between links ${worst.toFixed(1)} deg, deepest point under the thrower ${below.toFixed(1)} u`);
    expect(c.length).toBeGreaterThan(5);
    expect(worst).toBeLessThanOrEqual(16);
    expect(below).toBeLessThan(10);
  });
});

describe("art review round 2: a Wall cut eases into the straight way home", () => {
  it("the head turns at most 25 deg and moves at most 20 u past its tip's own motion per 1/15 s", () => {
    const c = play();
    // from two captures before the cut (the first snapshot whose chain is straight: no b) to the end (the bounce
    // earlier on is a bounce, which the review passed at 30-40 deg on its one frame)
    const cutAt = (fx.ticks as any[]).findIndex((t, k) => k > 0 && !t.hooks[0]?.b && (fx.ticks as any[])[k - 1].hooks[0]?.b);
    expect(cutAt).toBeGreaterThan(0);
    let turn = 0, jump = 0;
    for (let i = Math.max(1, Math.floor((cutAt * 2) / 4) - 2); i < c.length; i++) {
      const own = Math.hypot(c[i].tx - c[i - 1].tx, c[i].ty - c[i - 1].ty);
      const moved = Math.hypot(c[i].hx - c[i - 1].hx, c[i].hy - c[i - 1].hy);
      console.log(`cap ${i}: head moved ${moved.toFixed(1)} (tip ${own.toFixed(1)}) turned ${deg(c[i - 1].a, c[i].a).toFixed(1)} k ${c[i].k.toFixed(2)}`);
      turn = Math.max(turn, deg(c[i - 1].a, c[i].a));
      jump = Math.max(jump, moved - own);
    }
    console.log(`cut: worst head turn ${turn.toFixed(1)} deg, worst jump past the tip's motion ${jump.toFixed(1)} u per 1/15 s`);
    expect(turn).toBeLessThanOrEqual(25);
    expect(jump).toBeLessThanOrEqual(20);
  });
  it("the reshape runs at least 0.25 s", () => {
    expect(RESHAPE_S).toBeGreaterThanOrEqual(0.25);
    const c = play();
    const shaping = c.filter((x) => x.k < 1).length;
    expect(shaping * 4 / 60).toBeGreaterThanOrEqual(0.25 - 1 / 15);
  });
});

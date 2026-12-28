// Owner feedback 8872185d: "it feels like the game is hitching but it says 60 fps". The motion you see, frame by frame, on
// made-up networks (scripts/skimmer-hitch.mjs measures the same in a real browser).
import { describe, expect, it } from "vitest";
import { DT, OwnPredictor, PHYS, TileGrid, coast, moveSkiff } from "./skimmerLogic";

const FRAME = 1000 / 60;
const field = (cols: number) => new TileGrid(Array.from({ length: 9 }, (_, y) => (y % 8 ? "#" + ".".repeat(cols - 2) + "#" : "#".repeat(cols))));
interface Net { rtt: number; jitter?: number; late?: number; phase?: number }

/** 60 fps frames against a 30 Hz server with 15 Hz views, inputs every 50 ms; packets never overtake each other. Per
 *  frame: the drawn place, the server's at that moment, and the speed drawn over the speed flown. */
function fly(net: Net, secs: number, script: (ms: number) => [number, number], grid: TileGrid, x = 400) {
  const p = new OwnPredictor(), srv = { x, y: 4.5 * 32, vx: 0, vy: 0, seq: 0, mx: 0, my: 0 };
  const up: any[] = [], down: any[] = [], out: { t: number; x: number; y: number; far: number; step: number }[] = [];
  let seed = 3, seq = 0, tick = 0, last = -1e9, lmx = 0, lmy = 0, upAt = 0, downAt = 0, px = x, py = srv.y;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const lag = () => net.rtt / 2 + rnd() * (net.jitter ?? 0);
  p.reconcile(srv, 0, 0, grid, PHYS.speed);
  for (let t = 0; t < secs * 1000; t += FRAME) {
    const [mx, my] = script(t);
    if (mx !== lmx || my !== lmy || t - last >= 50) {
      lmx = mx; lmy = my; last = t; p.input(++seq, mx, my, t);
      upAt = Math.max(upAt, t + lag()); up.push({ at: upAt, seq, mx, my });
    }
    for (; tick * DT * 1000 + (net.phase ?? 0) <= t; tick++) {
      const at = tick * DT * 1000 + (net.phase ?? 0);
      while (up.length && up[0].at <= at) { const u = up.shift(); srv.seq = u.seq; srv.mx = u.mx; srv.my = u.my; }
      moveSkiff(srv, srv.mx, srv.my, PHYS.speed, grid);
      if (tick % 2) continue;
      downAt = Math.max(downAt, at + lag() + (net.late && tick % 60 === 0 ? net.late : 0));
      down.push({ at: downAt, me: { ...srv, x: Math.round(srv.x * 10) / 10, y: Math.round(srv.y * 10) / 10 } });
    }
    while (down.length && down[0].at <= t) p.reconcile(down.shift().me, p.hd, t, grid, PHYS.speed);
    p.advance(FRAME / 1000, grid, PHYS.speed);
    const dx = p.drawX(), dy = p.drawY();
    out.push({ t, x: dx, y: dy, far: Math.hypot(dx - srv.x, dy - srv.y), step: Math.hypot(dx - px, dy - py) / ((PHYS.speed * FRAME) / 1000) });
    px = dx; py = dy;
  }
  return out;
}

describe("your own ship flies evenly: no one-tick corrections (hitching, cause 1)", () => {
  const grid = field(260), right = (): [number, number] => [1, 0];
  const nets: [string, Net][] = [["100 ms", { rtt: 100 }], ["180 ms", { rtt: 180 }], ["100 ms + 0-30 ms jitter", { rtt: 100, jitter: 30 }],
    ["100 ms, a view 80 ms late", { rtt: 100, late: 80 }], ["40 ms", { rtt: 40 }]];
  for (const [name, net] of nets) it(`${name}: under 2% of frames off by more than a quarter, whatever the clocks' offset`, () => {
    let worst = 0;
    for (const phase of [0, 5, 11, 17, 23, 29]) {
      const f = fly({ ...net, phase }, 60, right, grid).filter((q) => q.t > 1500);
      worst = Math.max(worst, f.filter((q) => Math.abs(q.step - 1) > 0.25).length / f.length);
      expect(Math.max(...f.map((q) => q.far))).toBeLessThan(64);
    }
    expect(worst * 100).toBeLessThan(2);
  });

  it("a wall still stops it: never drawn more than a tick's travel into it, and on its face within 0.3 s", () => {
    const g = field(30), face = 29 * 32 + 13 - PHYS.radius; // the right wall's bar
    for (const phase of [0, 11, 23]) for (const jitter of [0, 30]) {
      const f = fly({ rtt: 100, jitter, phase }, 9, right, g);
      expect(Math.max(...f.map((q) => q.x))).toBeLessThan(face + PHYS.speed * DT + 0.2);
      const hit = f.find((q) => q.x > face - 1)!;
      for (const q of f) if (q.t > hit.t + 300) expect(Math.abs(q.x - face)).toBeLessThan(0.5);
    }
  });

  it("a tick's gap that lasts is given back, too gently to see", () => {
    const p = new OwnPredictor(), one = PHYS.speed * DT, off: number[] = [];
    p.reconcile({ x: 400, y: 144, vx: PHYS.speed, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.input(1, 1, 0, 66);
    let x = p.drawX();
    for (let k = 1; k <= 60; k++) { // 4 s of views on a short round trip (nothing replayed)
      for (let i = 0; i < 4; i++) {
        p.advance(FRAME / 1000, grid, PHYS.speed);
        if (k > 2) expect(Math.abs(p.drawX() - x - one / 2)).toBeLessThan((one / 2) * 0.25);
        x = p.drawX();
      }
      // from the 3rd view on the server has it one tick behind where it is drawn
      p.reconcile({ x: p.x - (k === 3 ? one : 0), y: 144, vx: PHYS.speed, vy: 0, seq: 1 }, 0, k * 67, grid, PHYS.speed);
      off.push(p.ox);
    }
    expect(off[2]).toBeCloseTo(one, 6);
    expect(off[5]).toBeCloseTo(one, 6); // four views: not yet
    expect(off[59]).toBeLessThan(0.51);
  });
});

describe("others fly on while a view is late (hitching, cause 2)", () => {
  const g = field(30);
  it("along their last velocity, 50 ms at most, and stop at a wall", () => {
    const s = { x: 400, y: 144, vx: 96, vy: 0 };
    coast(s, 30, g);
    expect(s.x).toBeCloseTo(400 + 96 * 0.03, 6);
    const far = { x: 400, y: 144, vx: 96, vy: 0 };
    coast(far, 400, g);
    expect(far.x).toBeCloseTo(400 + 96 * 0.05, 6);
    const face = 29 * 32 + 13 - PHYS.radius, w = { x: face - 1, y: 144, vx: 96, vy: 0 };
    coast(w, 50, g);
    expect(w.x).toBeCloseTo(face, 6);
    expect(w.vx).toBe(96); // the ship's own numbers stay the server's
    const still = { x: 400, y: 144, vx: 0, vy: 0 };
    coast(still, 50, g);
    expect(still.x).toBe(400);
    coast(s, -20, g);
    expect(s.x).toBeCloseTo(400 + 96 * 0.03, 6);
  });
});

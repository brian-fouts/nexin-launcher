// Owner feedback 8872185d: "it feels like the game is hitching but it says 60 fps". The motion you see, frame by frame, on
// made-up networks (scripts/skimmer-hitch.mjs measures the same in a real browser).
import { describe, expect, it } from "vitest";
import { DT, OwnPredictor, PHYS, TileGrid, Wells, coast, moveSkiff } from "./skimmerLogic";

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

/** Power-ups mode: 60 fps frames against a 30 Hz server with 15 Hz views, at 40-180 ms (tech PW7). `at` runs before the
 *  server's tick and may start a boost or a well there. Per view: the tick it was made after, and the gap it opened. */
interface Srv { x: number; y: number; vx: number; vy: number; seq: number; mx: number; my: number; tm: number; boost: number; shield: number; wells: number[][] }
function power(rtt: number, phase: number, ticks: number, script: (tick: number) => [number, number], at: (tick: number, s: Srv) => void, x = 700, late = false) {
  const grid = field(260), p = new OwnPredictor(), sent = new Wells();
  const s: Srv = { x, y: 4.5 * 32, vx: 0, vy: 0, seq: 0, mx: 0, my: 0, tm: 0, boost: 0, shield: 0, wells: [] };
  const up: any[] = [], down: any[] = [], gaps: { tick: number; gap: number }[] = [], drawn: { tick: number; x: number; ox: number; sx: number }[] = [];
  let seq = 0, tick = 0, last = -1e9, lmx = 0, lmy = 0, downAt = 0;
  p.reconcile(s, 0, 0, grid, PHYS.speed, []);
  for (let t = 0; tick < ticks; t += FRAME) {
    const [mx, my] = script(tick);
    if (mx !== lmx || my !== lmy || t - last >= 50) { lmx = mx; lmy = my; last = t; p.input(++seq, mx, my, t); up.push({ at: t + rtt / 2, seq, mx, my }); }
    for (; tick * DT * 1000 + phase <= t; tick++) {
      const now = tick * DT * 1000 + phase;
      while (up.length && up[0].at <= now) { const u = up.shift(); s.seq = u.seq; s.mx = u.mx; s.my = u.my; }
      sent.set(s.wells, s.tm);
      moveSkiff(s, s.mx, s.my, PHYS.speed * (s.boost > 0 ? PHYS.boost : 1), grid, s.shield > 0 ? null : sent, 0);
      s.boost = Math.max(0, s.boost - 1); s.shield = Math.max(0, s.shield - 1);
      for (const w of s.wells) if (w[4] > 0) w[4]--; else w[5]--;
      s.wells = s.wells.filter((w) => w[5] > 0);
      at(tick, s); // pick-ups and landings come after the move, as in Game.step
      if (tick % 2) continue;
      downAt = Math.max(downAt, now + rtt / 2 + (late && tick % 24 === 0 ? 90 : 0));
      down.push({ at: downAt, tick, gw: s.wells.map((w) => [...w]), me: { seq: s.seq, tm: 0, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, vx: s.vx, vy: s.vy, pw: { b: s.boost, sh: s.shield } } });
    }
    while (down.length && down[0].at <= t) { const d = down.shift(); p.reconcile(d.me, p.hd, t, grid, PHYS.speed, d.gw); gaps.push({ tick: d.tick, gap: p.gap }); }
    p.advance(FRAME / 1000, grid, PHYS.speed);
    drawn.push({ tick, x: p.drawX(), ox: p.ox, sx: s.x });
  }
  return { p, s, gaps, drawn };
}
const worst = (g: { tick: number; gap: number }[], from: number, to: number) => Math.max(0, ...g.filter((q) => q.tick >= from && q.tick < to).map((q) => q.gap));

describe("power-ups: your ship is where the server has it (tech PW3-PW7)", () => {
  const still = (): [number, number] => [0, 0], right = (): [number, number] => [1, 0];
  const well = (x: number, arm = 8, left = 90) => [1, x, 144, 1, arm, left];
  for (const rtt of [40, 100, 180]) for (const phase of [0, 11, 23]) {
    const name = `${rtt} ms, clocks ${phase} ms apart`;
    it(`${name}: a well under an idle ship starts and ends without a jolt`, () => {
      const r = power(rtt, phase, 260, still, (k, s) => { if (k === 60) s.wells = [well(560)]; });
      expect(r.s.x).toBeCloseTo(560, 6);
      expect(worst(r.gaps, 0, 60)).toBeLessThan(1);
      expect(worst(r.gaps, 60, 175)).toBeLessThan(6);
      expect(worst(r.gaps, 175, 260)).toBeLessThan(1);
      const end = r.drawn[r.drawn.length - 1];
      expect(Math.abs(end.x - 560)).toBeLessThan(0.5);
    });
    it(`${name}: flying out of one from 110 px`, () => {
      const r = power(rtt, phase, 260, (k) => (k >= 60 ? [1, 0] : [0, 0]), (k, s) => { if (k === 60) s.wells = [well(700 - 100)]; });
      expect(r.s.x).toBeGreaterThan(780);
      expect(worst(r.gaps, 60, 260)).toBeLessThan(6);
    });
    it(`${name}: a boost picked up: 12 px at most, and none where it ends`, () => {
      const r = power(rtt, phase, 220, right, (k, s) => { if (k === 60) s.boost = 90; }, 400);
      expect(worst(r.gaps, 60, 75)).toBeLessThan(12);
      expect(worst(r.gaps, 90, 220)).toBeLessThan(6); // a tick's travel (5.12) when the replay count flips, as ever (3.2)
      expect(r.s.boost).toBe(0);
    });
  }

  it("a late view stretches nothing: a boost and a pull that ended before it came are over on the page too", () => {
    const g = field(260), p = new OwnPredictor();
    p.reconcile({ x: 400, y: 144, vx: 0, vy: 0, seq: 0, tm: 0, pw: { b: 10 } }, 0, 0, g, PHYS.speed, []);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 30; i++) p.advance(DT + 1e-9, g, PHYS.speed);
    expect(p.x).toBeCloseTo(400 + (10 * 1.6 + 20) * 3.2, 6);
    const q = new OwnPredictor();
    q.reconcile({ x: 440, y: 144, vx: 0, vy: 0, seq: 0, tm: 0, pw: { sh: 6 } }, 0, 0, g, PHYS.speed, [well(400, 4, 5)]);
    const xs: number[] = [];
    for (let i = 0; i < 14; i++) { q.advance(DT + 1e-9, g, PHYS.speed); xs.push(q.x); }
    expect(xs.map((x, i) => (i ? x !== xs[i - 1] : x !== 440))).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0].map(Boolean)); // pulled iff 4 <= i < 9 and i >= 6
  });

  it("letting go inside a well doesn't stop the drawn ship; outside one it does, and again on the first tick after", () => {
    const g = field(260);
    const go = (gw: number[][]) => {
      const p = new OwnPredictor();
      p.reconcile({ x: 800, y: 144, vx: 0, vy: 0, seq: 0, tm: 0 }, 0, 0, g, PHYS.speed, gw);
      p.input(1, 1, 0, 0);
      p.advance(DT * 1.5, g, PHYS.speed);
      const x = p.drawX();
      p.input(2, 0, 0, 20);
      expect(p.drawX()).toBeCloseTo(x, 9); // never a jump
      p.advance(DT * 0.4, g, PHYS.speed);
      return p.drawX() - x;
    };
    expect(go([])).toBe(0);
    expect(go([well(700, 0)])).not.toBe(0);
    expect(go([well(700, 0, 1)])).not.toBe(0); // its last tick is still being drawn
    expect(go([[1, 700, 144, 0, 0, 90]])).toBe(0); // your own side's
  });

  it("an offset held since you let go fades once a well pulls", () => {
    const g = field(260), p = new OwnPredictor();
    p.reconcile({ x: 800, y: 144, vx: 0, vy: 0, seq: 0, tm: 0 }, 0, 0, g, PHYS.speed, []);
    p.input(1, 1, 0, 0);
    p.advance(DT * 1.5, g, PHYS.speed);
    p.input(2, 0, 0, 50);
    p.advance(DT, g, PHYS.speed);
    const held = p.ox;
    expect(Math.abs(held)).toBeGreaterThan(1);
    p.reconcile({ x: 803.2, y: 144, vx: 0, vy: 0, seq: 2, tm: 0 }, 0, 60, g, PHYS.speed, [well(700, 0)]);
    for (let i = 0; i < 9; i++) p.advance(FRAME / 1000, g, PHYS.speed);
    expect(Math.abs(p.ox)).toBeLessThan(0.05);
  });

  it("views without any of it (the option off, or an old room) predict as ever", () => {
    const g = field(260), a = new OwnPredictor(), b = new OwnPredictor();
    for (const p of [a, b]) {
      p.reconcile({ x: 400, y: 144, vx: 0, vy: 0, seq: 0 }, 0, 0, g, PHYS.speed, ...(p === a ? [] : [undefined]) as []);
      p.input(1, 1, 0, 0);
      p.advance(0.1, g, PHYS.speed);
    }
    expect(a.x).toBe(b.x);
    expect(a.x).toBeCloseTo(400 + 3 * 3.2, 6);
  });

  it("a view with 8 wells and 30 ticks to replay costs at most 0.3 ms", () => {
    const g = field(260), p = new OwnPredictor(), gw = Array.from({ length: 8 }, (_, i) => [i, 640 + 9 * i, 144, 1, 0, 90]);
    const me = { x: 700, y: 144, vx: 0, vy: 0, seq: 0, tm: 0, pw: { b: 900 } };
    p.reconcile(me, 0, 0, g, PHYS.speed, gw);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 40; i++) p.advance(DT, g, PHYS.speed);
    let best = Infinity;
    for (let k = 0; k < 20; k++) { const t0 = performance.now(); for (let i = 0; i < 20; i++) p.reconcile(me, 0, 0, g, PHYS.speed, gw); best = Math.min(best, (performance.now() - t0) / 20); }
    expect(p.replayed).toBe(30);
    expect(best).toBeLessThan(0.3);
  });
});

// Bounty Hunters feedback 30c1ef55 step 4: your own hunter is predicted with the server's rules (BH6-BH9).
import { describe, expect, it } from "vitest";
import rules from "./bountyRules.fixture.json";
import trace from "./bountyPredict.fixture.json";
import { BR, DT, OwnPredictor, PREDICT, stepMover, type MeEcho, type Mover } from "./bountyPredict";

const mover = (x: number, y: number, cloak = 0): Mover => ({ x, y, root: 0, fcd: 0, cloak, a: 0 });
const r1 = (v: number) => Math.round(v * 10) / 10;

describe("one source for the rules (BH8)", () => {
  it("the prediction reads bounty.py's constants (bountyRules.fixture.json, kept equal by a pytest)", () => {
    expect(BR).toBe(rules);
    expect(BR.SPEED).toBe(130);
    expect(BR.CLOAK_SPEED).toBe(1.15);
    expect(BR.STAB_ROOT).toBe(0.4);
    expect(BR.WALLS.length).toBeGreaterThan(5);
    expect(DT).toBeCloseTo(1 / 30, 12);
  });
});

describe("the client step equals the server's step() (BH8 parity, within 0.5 u)", () => {
  const names = trace.cases.map((c) => c.name);
  it("covers open floor, wall slide, corner, root, cloak and the map edge", () => {
    expect(names).toEqual(expect.arrayContaining(["open floor", "wall slide", "corner", "root", "cloak", "cloak stab", "map edge"]));
  });
  for (const c of trace.cases) {
    it(c.name, () => {
      const m = mover(c.start[0], c.start[1], c.start[2]);
      let n = 0;
      for (const [ticks, mx, my, fire] of c.script) {
        for (let i = 0; i < ticks; i++) {
          stepMover(m, mx, my, m.x + 100, m.y, !!fire && i === 0, trace.dt);
          const [x, y, root, fcd, cloak] = c.ticks[n++];
          expect(Math.abs(m.x - x)).toBeLessThan(0.5);
          expect(Math.abs(m.y - y)).toBeLessThan(0.5);
          expect(m.root).toBeCloseTo(root, 6);
          expect(m.fcd).toBeCloseTo(fcd, 6);
          expect(m.cloak).toBeCloseTo(cloak, 6);
        }
      }
      expect(n).toBe(c.ticks.length);
    });
  }
});

// ------------------------------------------------------------------------------------------- a client + server on a wire
type Keys = (t: number) => [number, number];
interface SimOpts { rtt: number; keys: Keys; fires?: number[]; ms: number; start?: [number, number]; phase?: number; lateView?: [number, number] }
/** A server ticking the same step at 30 Hz with views every 2 ticks, a wire of rtt/2 each way, and a client that sends
 *  on change and every 50 ms (input.ts) and predicts. Returns the predictor, the server mover and the drawn path. */
function sim(o: SimOpts) {
  const p = new OwnPredictor();
  const srv = mover(...(o.start ?? [500, 600]) as [number, number]);
  let sMx = 0, sMy = 0, sAx = 0, sAy = 0, want = false, sSeq = -1, sSeqT = 0, gameT = 0, tick = 0;
  const up: { at: number; m: any }[] = [], down: { at: number; me: MeEcho }[] = [];
  const fires = new Set(o.fires ?? []);
  let seq = 0, last = -1e9, lastMx = 0, lastMy = 0;
  const errs: number[] = [];
  let prevDraw: { x: number; y: number } | null = null, maxJump = 0;
  const phase = o.phase ?? 7;
  for (let t = 0; t <= o.ms; t++) {
    // client: send on change, a fire, or every 50 ms
    const [mx, my] = o.keys(t);
    const fire = fires.has(t);
    if (fire || mx !== lastMx || my !== lastMy || t - last >= 50) {
      const m: any = { mx, my, ax: 2000, ay: 600, seq: ++seq, ...(fire ? { act: "fire" } : {}) };
      p.sent(m, t);
      up.push({ at: t + o.rtt / 2, m });
      last = t; lastMx = mx; lastMy = my;
    }
    // server: inputs that arrived are applied on the next tick; a view every 2 ticks
    while (up.length && up[0].at <= t) {
      const m = up.shift()!.m;
      if (m.seq > sSeq) { sSeq = m.seq; sSeqT = gameT; }
      sMx = m.mx; sMy = m.my; sAx = m.ax; sAy = m.ay;
      if (m.act === "fire") want = true;
    }
    if (t >= phase + tick * 1000 / 30) {
      tick++; gameT += DT;
      stepMover(srv, sMx, sMy, sAx, sAy, want, DT);
      want = false;
      if (tick % 2 === 0) {
        let delay = o.rtt / 2;
        if (o.lateView && t >= o.lateView[0] && t < o.lateView[0] + 67) delay += o.lateView[1];
        down.push({ at: t + delay, me: { x: r1(srv.x), y: r1(srv.y), seq: sSeq, sa: Math.round((gameT - sSeqT) * 1e4) / 1e4,
          root: Math.round(srv.root * 1e4) / 1e4, fcd: Math.round(srv.fcd * 1e4) / 1e4, cl: srv.cloak, alive: true } });
        down.sort((a, b) => a.at - b.at);
      }
    }
    while (down.length && down[0].at <= t) {
      if (sSeq >= 0) { p.view(down.shift()!.me, t, false); if (p.active) errs.push(p.err); }
      else down.shift();
    }
    if (p.active) {
      const d = p.display(t);
      if (prevDraw) maxJump = Math.max(maxJump, Math.hypot(d.x - prevDraw.x, d.y - prevDraw.y));
      prevDraw = prevDraw ?? { x: 0, y: 0 };
      prevDraw.x = d.x; prevDraw.y = d.y;
    }
  }
  return { p, srv, errs, maxJump };
}

describe("prediction + replay (BH6, BH7)", () => {
  it("your hunter moves the moment you press, not a round trip later", () => {
    const { p } = sim({ rtt: 184, keys: (t) => (t >= 500 ? [1, 0] : [0, 0]), ms: 520 });
    const before = sim({ rtt: 184, keys: () => [0, 0], ms: 520 }).p.display(520).x;
    expect(p.display(520).x - before).toBeGreaterThan(BR.SPEED * 0.015); // moved within 20 ms
  });

  it("walking, turning and stopping at 184 ms: small corrections, no snaps, and it ends on the server's spot", () => {
    const keys: Keys = (t) => (t < 300 ? [0, 0] : t < 900 ? [1, 0] : t < 1400 ? [0, -1] : t < 1700 ? [-1, 1] : [0, 0]);
    const { p, srv, errs, maxJump } = sim({ rtt: 184, keys, ms: 2600 });
    expect(p.snaps).toBe(0);
    expect(Math.max(...errs)).toBeLessThan(10);
    expect(maxJump).toBeLessThan(BR.SPEED * 1.15 / 1000 * 1 + 1.5); // never a jump: a 1 ms frame moves ~0.13 u
    const d = p.display(2600);
    expect(Math.hypot(d.x - srv.x, d.y - srv.y)).toBeLessThan(0.11); // r1 rounding of the server's view
  });

  it("BH7: a stab while walking at 100 ms RTT ends with an error under 10 u and no snap", () => {
    for (const phase of [0, 9, 17, 26]) {
      const { p, srv, errs } = sim({ rtt: 100, keys: (t) => (t >= 200 && t < 2000 ? [1, 0] : [0, 0]), fires: [800, 1500], ms: 2600, phase });
      expect(p.snaps).toBe(0);
      expect(Math.max(...errs)).toBeLessThan(10);
      const d = p.display(2600);
      expect(Math.hypot(d.x - srv.x, d.y - srv.y)).toBeLessThan(0.11);
    }
  });

  it("the stab root starts at once on a fire the local cooldown allows, and not on one it refuses", () => {
    const { p } = sim({ rtt: 184, keys: (t) => (t >= 100 ? [1, 0] : [0, 0]), fires: [1000, 1200], ms: 1010 });
    const a = p.display(1010).x, b = p.display(1200).x;
    expect(b - a).toBeLessThan(1); // rooted 0.4 s from 1000 (the view at 1010 hasn't seen the fire yet)
    const q = sim({ rtt: 184, keys: (t) => (t >= 100 ? [1, 0] : [0, 0]), fires: [1000, 1200], ms: 1600 }).p;
    expect(q.display(1600).x - q.display(1450).x).toBeGreaterThan(BR.SPEED * 0.12); // the 2nd fire (on cooldown) didn't root
  });

  it("a late view (200 ms stuck on the wire) still replays onto the server's result", () => {
    const keys: Keys = (t) => (t >= 100 && t < 1200 ? [0, 1] : [0, 0]);
    const { p, srv } = sim({ rtt: 120, keys, ms: 2000, lateView: [600, 200] });
    expect(p.snaps).toBe(0);
    const d = p.display(2000);
    expect(Math.hypot(d.x - srv.x, d.y - srv.y)).toBeLessThan(0.11);
  });

  it("the server's position wins: an error over 40 u snaps, a smaller one blends away over ~100 ms", () => {
    const p = new OwnPredictor();
    p.sent({ seq: 1, mx: 0, my: 0 }, 0);
    p.view({ x: 500, y: 500, seq: 1, sa: 0 }, 10, false);
    p.view({ x: 530, y: 500, seq: 1, sa: 0 }, 20, false); // 30 u: blends
    expect(p.snaps).toBe(0);
    expect(p.err).toBeCloseTo(30, 6);
    expect(p.display(20).x).toBeCloseTo(500, 6);
    expect(p.display(70).x).toBeCloseTo(515, 6);
    expect(p.display(120).x).toBeCloseTo(530, 6);
    p.view({ x: 530 + PREDICT.snap + 1, y: 500, seq: 1, sa: 0 }, 200, false); // a dash: snaps
    expect(p.snaps).toBe(1);
    expect(p.display(200).x).toBeCloseTo(571, 6);
  });

  it("dead, routing (click-to-move) or no echo: the server's position is drawn", () => {
    const p = new OwnPredictor();
    p.sent({ seq: 1, mx: 1, my: 0 }, 0);
    expect(p.view({ x: 1, y: 1, seq: 1, sa: 0, alive: false }, 10, false)).toBe(false);
    expect(p.view({ x: 1, y: 1, seq: 1, sa: 0 }, 10, true)).toBe(false);
    expect(p.view({ x: 1, y: 1 }, 10, false)).toBe(false);
    expect(p.view({ x: 100, y: 100, seq: 1, sa: 0 }, 10, false)).toBe(true);
    expect(p.err).toBe(0); // the first predicted view after drawing the server's: no blend, no snap counted
  });

  it("replay is capped at 30 steps of 1/30 s and the ring keeps 64 inputs", () => {
    const p = new OwnPredictor();
    for (let i = 1; i <= 100; i++) p.sent({ seq: i, mx: 1, my: 0 }, i * 50);
    expect(p.view({ x: 100, y: 500, seq: 10, sa: 0 }, 5000, false)).toBe(false); // seq 10 left the ring
    expect(p.view({ x: 100, y: 500, seq: 40, sa: 0 }, 5000, false)).toBe(true);
    p.predict(5000);
    expect(p.steps).toBe(PREDICT.maxSteps);
    expect(p.predict(5000).x).toBeCloseTo(100 + BR.SPEED, 6);
  });
});

describe("frame cost (BH9)", () => {
  it("prediction + replay of 30 steps x the wall push: <= 0.3 ms a frame, and the same object every frame", () => {
    const p = new OwnPredictor();
    for (let i = 1; i <= 64; i++) p.sent({ seq: i, mx: i % 3 - 1, my: (i >> 2) % 3 - 1, ...(i % 15 ? {} : { act: "fire" }) }, i * 20);
    p.view({ x: 400, y: 450, seq: 20, sa: 0.01 }, 1300, false);
    const first = p.display(1300);
    for (let i = 0; i < 200; i++) p.display(1400 + i); // warm up
    const n = 2000, t0 = performance.now();
    for (let i = 0; i < n; i++) expect(p.display(1400 + (i % 600))).toBe(first);
    const per = (performance.now() - t0) / n;
    expect(p.steps).toBe(PREDICT.maxSteps);
    if ((per) > 0.3) console.warn(`WARNING: predict display ms ${(per).toFixed(3)} over its 0.3 budget (cto I2b)`);
    expect(per).toBeLessThan(0.6); // cto I2b: budget 0.3, CI ceiling 2x (a loaded Mac never blocks a deploy)
  });
});

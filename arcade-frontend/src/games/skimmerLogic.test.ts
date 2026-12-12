// Skimmer Skirmish's client logic (docs/arcade/skimmer-skirmish.md step 3; tech doc T7, N4, C1, C2, C4).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./skimmerPhys.fixture.json";
import trace from "./skimmerTrace.fixture.json";
import {
  DT, OwnPredictor, PREDICT, TileGrid, chunkPad, moveSkiff,
  CAMERA_KEY, CHUNK, DYES, InputSeq, PHYS, SkiffBlender, VIEW_TILES_H, boltAt, chunkRects, chunkScale, clampCamera,
  clockText, deathText, fallLook, flagLine, gameZoom, manaFrac, scoreText, shotsLeft, tileHash, viewRect,
} from "./skimmerLogic";

const sk = (id: string, x: number, y: number, o: Record<string, number> = {}) =>
  ({ id, tm: 0, x, y, vx: 0, vy: 0, hd: 0, a: 0, hp: 100, ...o });

describe("physics constants (T7)", () => {
  it("equal the server's SKIMMER_PHYS fixture exactly", () => {
    expect({ ...PHYS }).toEqual(fixture);
  });
});

describe("game zoom and camera", () => {
  it("shows 24 tiles top to bottom at every canvas height", () => {
    for (const h of [600, 800, 1080, 1440]) expect(h / gameZoom(h) / PHYS.tile).toBeCloseTo(VIEW_TILES_H, 6);
  });
  it("the arena (48 x 30 tiles) covers the whole canvas at 16:9 and wider: no unused screen space", () => {
    const W = 48 * PHYS.tile, H = 30 * PHYS.tile;
    for (const [cw, ch] of [[1280, 720], [1920, 1080], [2560, 1080], [1280, 560], [1920, 900], [2560, 900], [3440, 1300]]) {
      const z = gameZoom(ch, cw, W, H);
      const v = viewRect(...clampCamera(W / 2, H / 2, W, H, cw / z, ch / z), cw, ch, z);
      expect(v.x, `${cw}x${ch}`).toBeGreaterThanOrEqual(-1e-6);
      expect(v.y).toBeGreaterThanOrEqual(-1e-6);
      expect(v.x + v.w).toBeLessThanOrEqual(W + 1e-6);
      expect(v.y + v.h).toBeLessThanOrEqual(H + 1e-6);
      expect(W * z).toBeGreaterThanOrEqual(cw - 1e-6);
    }
  });
  it("a 1920x1080 window (canvas about 1920x900 under the HUD): tile 40 px, hull 37.5 px (plan's Built notes)", () => {
    const z = gameZoom(900, 1920, 48 * PHYS.tile, 30 * PHYS.tile);
    expect(PHYS.tile * z).toBeCloseTo(40, 1);
    expect(30 * z).toBeCloseTo(37.5, 1);
  });
  it("1920x1080: a tile is 45 px and the 30 px hull is about 42 px (recorded in the plan's Built notes)", () => {
    const z = gameZoom(1080);
    expect(PHYS.tile * z).toBeCloseTo(45, 0);
    expect(30 * z).toBeCloseTo(42.2, 0);
  });
  it("the view covers the whole canvas (no letterbox) and the camera stays in the arena", () => {
    const z = gameZoom(1080), v = viewRect(500, 400, 1920, 1080, z);
    expect(v.w * z).toBeCloseTo(1920); expect(v.h * z).toBeCloseTo(1080);
    expect(clampCamera(0, 0, 1536, 960, 900, 500)).toEqual([450, 250]);
    expect(clampCamera(5000, 5000, 1536, 960, 900, 500)).toEqual([1536 - 450, 960 - 250]);
    expect(clampCamera(10, 10, 800, 400, 900, 500)).toEqual([400, 200]); // a small arena is centred
  });
  it("the camera key is V (C is the Loadout), never a WASD key", () => {
    expect(CAMERA_KEY).toBe("v");
    expect(["w", "a", "s", "d", "c"]).not.toContain(CAMERA_KEY);
  });
});

describe("input (N4)", () => {
  it("normalises diagonal thrust, rounds the aim and counts seq up", () => {
    const inp = new InputSeq();
    const a = inp.command(new Set(["w", "d"]), 100.4, 50.6, true);
    expect(a.mx).toBeCloseTo(0.71, 2); expect(a.my).toBeCloseTo(-0.71, 2);
    expect([a.ax, a.ay, a.fire, a.seq]).toEqual([100, 51, 1, 1]);
    const b = inp.command(new Set(), 0, 0, false);
    expect([b.mx, b.my, b.fire, b.seq]).toEqual([0, 0, 0, 2]);
  });
  it("seq wraps below 2^31 (the server clamps to 0..2^31-1)", () => {
    const inp = new InputSeq();
    inp.seq = 2 ** 31 - 1;
    expect(inp.command(new Set(), 0, 0, false).seq).toBe(1);
  });
});

describe("interpolation (C4)", () => {
  it("blends positions and angles the short way round, reusing the same objects", () => {
    const bl = new SkiffBlender();
    const r1 = bl.blend([sk("a", 0, 0, { hd: 3.1 })], [sk("a", 10, 20, { hd: -3.1 })], 0.5);
    expect(r1[0].x).toBe(5); expect(r1[0].y).toBe(10);
    expect(Math.abs(Math.abs(r1[0].hd) - Math.PI)).toBeLessThan(0.05);
    const obj = r1[0];
    const r2 = bl.blend([sk("a", 0, 0)], [sk("a", 4, 0)], 0.25);
    expect(r2[0]).toBe(obj);
    expect(r2[0].x).toBe(1);
  });
  it("a skiff new in the newer snapshot appears there; one gone is dropped", () => {
    const bl = new SkiffBlender();
    const r = bl.blend([sk("gone", 0, 0)], [sk("new", 7, 8)], 0.3);
    expect(r.map((s) => [s.id, s.x, s.y])).toEqual([["new", 7, 8]]);
  });
  it("a bolt is extrapolated along its velocity", () => {
    const out = { x: 0, y: 0 };
    expect(boltAt([1, 100, 200, 600, -300, 0], 0.1, out)).toBe(out); // C4: written into a scratch object
    expect(out).toEqual({ x: 160, y: 170 });
  });
});

describe("the chasm fall", () => {
  it("tips to 30 degrees, shrinks to 0.4x, darkens, and the shadow is gone first", () => {
    expect(fallLook(0)).toMatchObject({ scale: 1, tilt: 0, dark: 0, shadow: 1, alpha: 1 });
    const end = fallLook(1);
    expect(end.scale).toBeCloseTo(0.4); expect(end.tilt).toBeCloseTo(Math.PI / 6); expect(end.dark).toBe(1);
    expect(fallLook(0.5).shadow).toBe(0);
    expect(fallLook(0.5).scale).toBeGreaterThan(0.4);
  });
});

describe("death screen and HUD text", () => {
  const causes = { bolt: { name: "arcane bolt", counter: "Strafe across its line" }, chasm: { name: "chasm", counter: "Thrust away early" } };
  it("names the killer and the cause, with the counter line", () => {
    expect(deathText({ by: "Ann", bt: 1, w: "bolt" }, causes)).toEqual({ title: "Sunk by Ann's arcane bolt", counter: "Strafe across its line" });
    expect(deathText({ by: null, bt: -1, w: "chasm" }, causes).title).toBe("You fell into a chasm");
    expect(deathText({ by: "Me", bt: 0, w: "bolt", own: true }, causes).title).toBe("Sunk by your own arcane bolt");
    expect(deathText(null, causes).title).toBe("Your skiff went down");
  });
  it("mana bar, clock, score and banner news", () => {
    expect(manaFrac(50, 100)).toBe(0.5); expect(manaFrac(150, 100)).toBe(1); expect(shotsLeft(39, 10)).toBe(3);
    expect(clockText(61.2, false)).toBe("1:02"); expect(clockText(0, true)).toBe("Sudden death");
    expect(scoreText([2, 1])).toBe("Ember 2  ·  Verdigris 1");
    expect(flagLine({ e: "taken", tm: 1, who: "Ann" })).toBe("Ann took the Verdigris banner");
    expect(flagLine({ e: "returned", tm: 0, who: null })).toBe("The Ember banner went home");
  });
  it("team dyes are the art brief's Ember and Verdigris", () => {
    expect(DYES.slice(0, 2)).toEqual(["#a83a2a", "#93c07a"]);
  });
});

describe("arena chunks (C1, C2)", () => {
  it("cover the arena exactly, each <= 1024 canvas px at the top scale", () => {
    const rs = chunkRects(1536, 960);
    expect(rs.reduce((a, r) => a + r.w * r.h, 0)).toBe(1536 * 960);
    const s = chunkScale(1536, 960, 4);
    expect(s).toBe(2);
    for (const r of rs) { expect(Math.ceil(r.w * s)).toBeLessThanOrEqual(1024); expect(r.w).toBeLessThanOrEqual(CHUNK); }
  });
  it("stay under 48 MB in all, shrinking the scale on a big arena", () => {
    for (const [w, h] of [[1536, 960], [4096, 4096], [8192, 6000]]) {
      const s = chunkScale(w, h, 2);
      expect(w * h * s * s * 4).toBeLessThanOrEqual(48e6 + 1);
    }
  });
  it("tile variation is stable and in 0..1", () => {
    expect(tileHash(3, 4)).toBe(tileHash(3, 4));
    for (let i = 0; i < 50; i++) { const v = tileHash(i, i * 7, 2); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe("no fog (owner 2026-12-12)", () => {
  it("the client has no fog layer", () => {
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/fog/i);
  });
});

// ------------------------------------------------------------------------------------------------ prediction (step 6)

describe("own-skiff prediction: the server's movement (T7)", () => {
  const grid = new TileGrid(trace.grid);
  it("the trace fixture is the default arena with its walls and chasms", () => {
    expect(grid.cols).toBe(48);
    expect(grid.wall(0, 0) && grid.wall(-1, 5) && grid.wall(48, 5)).toBe(true);
    expect(grid.wall(1, 1)).toBe(false);
    expect(grid.chasmAt(19.5 * 32, 3.5 * 32)).toBe(true);
  });
  it("moveSkiff reproduces the server's Game.move tick for tick (accel, coast, wall slide, corner, carrier, clamp)", () => {
    for (const cs of trace.cases) {
      const b = { x: cs.start[0], y: cs.start[1], vx: cs.start[2], vy: cs.start[3] };
      const thrust = PHYS.thrust * (cs.carrier ? PHYS.carrier_thrust : 1);
      let k = 0;
      for (const [n, mx, my] of cs.script) for (let i = 0; i < n; i++) {
        moveSkiff(b, mx, my, thrust, grid);
        const w = cs.ticks[k++];
        expect(Math.abs(b.x - w[0]) + Math.abs(b.y - w[1]) + Math.abs(b.vx - w[2]) + Math.abs(b.vy - w[3]), `${cs.start} tick ${k}`).toBeLessThan(1e-6);
      }
    }
  });
  it("step 9: currents and a warded rampart replay the server tick for tick (ride, against, carrier pushed back, bounce)", () => {
    const pg = new TileGrid(trace.pieces.grid);
    expect(pg.currentAt(14.5 * 32, 8.5 * 32)).toBe(0); // ">"
    expect(pg.wardAt(11, 3) && pg.wall(11, 3)).toBe(true);
    let bounced = false;
    for (const cs of trace.pieces.cases) {
      const b = { x: cs.start[0], y: cs.start[1], vx: cs.start[2], vy: cs.start[3] };
      const thrust = PHYS.thrust * (cs.carrier ? PHYS.carrier_thrust : 1);
      let k = 0;
      for (const [n, mx, my] of cs.script) for (let i = 0; i < n; i++) {
        moveSkiff(b, mx, my, thrust, pg);
        const w = cs.ticks[k++];
        expect(Math.abs(b.x - w[0]) + Math.abs(b.y - w[1]) + Math.abs(b.vx - w[2]) + Math.abs(b.vy - w[3]), `${cs.start} tick ${k}`).toBeLessThan(1e-6);
        if (cs.start[3] < 0 && b.vy > 0) bounced = true;
      }
    }
    expect(bounced).toBe(true);
    const carrier = trace.pieces.cases[1].ticks;
    expect(carrier[carrier.length - 1][2]).toBeGreaterThan(0); // thrusting left, pushed right
  });
  it("the fixed tick is the server's (1/30 s)", () => expect(DT).toBeCloseTo(1 / 30, 12));
});

/** A server that runs the same physics and applies each input when it arrives (RTT/2 later); its snapshots go back
 *  RTT/2 later still, every second tick (15 Hz), echoing the last seq it processed. */
function lockstep(rttMs: number, script: (tick: number) => [number, number], ticks: number, opts: { errAt?: number; err?: number } = {}) {
  const grid = new TileGrid(trace.grid);
  const p = new OwnPredictor();
  const srv = { x: 24 * 32, y: 9.5 * 32, vx: 0, vy: 0, seq: 0, mx: 0, my: 0 };
  const up: { at: number; seq: number; mx: number; my: number }[] = [];
  const down: { at: number; me: any }[] = [];
  const gaps: number[] = [];
  let seq = 0, lmx = NaN, lmy = NaN;
  p.reconcile(srv, 0, 0, grid, PHYS.thrust); // spawn
  for (let k = 0; k < ticks; k++) {
    const now = k * DT * 1000;
    const [mx, my] = script(k);
    if (k % 2 === 0 || mx !== lmx || my !== lmy) { lmx = mx; lmy = my; seq++; p.input(seq, mx, my, now); up.push({ at: now + rttMs / 2, seq, mx, my }); }
    while (up.length && up[0].at <= now) { const u = up.shift()!; srv.mx = u.mx; srv.my = u.my; srv.seq = u.seq; }
    moveSkiff(srv, srv.mx, srv.my, PHYS.thrust, grid);
    if (opts.errAt === k) srv.x += opts.err!;
    if (k % 2 === 1) down.push({ at: now + rttMs / 2, me: { ...srv } });
    while (down.length && down[0].at <= now) { p.reconcile(down.shift()!.me, p.hd, now, grid, PHYS.thrust); gaps.push(p.gap); }
    p.advance(DT, grid, PHYS.thrust);
  }
  return { p, srv, gaps, grid };
}

describe("own-skiff prediction: reconcile (C6)", () => {
  const zigzag = (k: number): [number, number] => (Math.floor(k / 20) % 2 ? [1, 0] : [0, 1]);
  it("at the live ping (~185 ms) the prediction agrees with the server: gaps stay a few px, never a snap", () => {
    const { p, gaps } = lockstep(185, zigzag, 300);
    expect(p.rttMs()).toBeGreaterThan(150);
    expect(p.rttMs()).toBeLessThan(260);
    const late = gaps.slice(20);
    expect(Math.max(...late)).toBeLessThan(PREDICT.snapPx);
    expect(late.reduce((a, b) => a + b, 0) / late.length).toBeLessThan(6);
    expect(p.replayed).toBeLessThanOrEqual(PREDICT.maxReplay);
  });
  it("replays at most 10 ticks however long the round trip", () => {
    const { p } = lockstep(600, zigzag, 200);
    expect(p.replayed).toBe(PREDICT.maxReplay);
  });
  it("a gap under 20 px never snaps: the drawn skiff stays put and the gap fades out within 100 ms", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.thrust);
    const x0 = p.drawX();
    p.reconcile({ x: 415, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 10, grid, PHYS.thrust); // the server says 15 px right
    expect(p.gap).toBeCloseTo(15, 6);
    expect(p.drawX()).toBeCloseTo(x0, 6); // no jump this frame
    for (let t = 0; t < 100; t += 1000 / 60) p.advance(1 / 60, grid, PHYS.thrust);
    expect(Math.abs(p.drawX() - 415)).toBeLessThan(15 * 0.05); // converged
    expect(Math.abs(p.ox)).toBeLessThan(0.75);
  });
  it("a gap of 64 px or more snaps at once", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.thrust);
    p.reconcile({ x: 480, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 10, grid, PHYS.thrust);
    expect(p.drawX()).toBe(480);
  });
  it("a server correction mid-run (a 30 px knock) converges back to the server", () => {
    // 90 ticks: the run ends before it reaches the chasm at x 1056 (this test server has no fall)
    const { p, gaps } = lockstep(185, (k) => (k < 60 ? [0, 1] : [1, 0]), 90, { errAt: 40, err: -30 });
    expect(Math.max(...gaps.slice(15))).toBeGreaterThan(20); // the knock arrives as a gap...
    expect(Math.max(...gaps.slice(15))).toBeLessThan(PREDICT.snapPx); // ...smoothed, not snapped
    expect(Math.max(...gaps.slice(-10))).toBeLessThan(6); // and the prediction agrees again
    expect(Math.abs(p.ox) + Math.abs(p.oy)).toBeLessThan(6);
  });
  it("the round trip is the smallest send -> first-echo time", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.input(1, 0, 0, 0); p.input(2, 0, 0, 50); p.input(3, 0, 0, 100);
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 1 }, 0, 240, grid, PHYS.thrust);
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 2 }, 0, 230, grid, PHYS.thrust);
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 2 }, 0, 999, grid, PHYS.thrust); // same echo: no sample
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 3 }, 0, 300, grid, PHYS.thrust);
    expect(p.rttMs()).toBe(180);
  });
  it("a reconcile costs well under 0.3 ms (C6)", () => {
    const { p, grid } = lockstep(300, zigzag, 60);
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) p.reconcile({ x: 400 + (i % 7), y: 300, vx: 120, vy: -40, seq: 0 }, 0, 0, grid, PHYS.thrust);
    expect((performance.now() - t0) / 1000).toBeLessThan(0.3);
  });
  it("stops at a chasm's edge and waits for the server's fall", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 17.5 * 32, y: 3.5 * 32, vx: 240, vy: 0, seq: 0 }, 0, 0, grid, PHYS.thrust); // chasm at x 19-20
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 30; i++) p.advance(DT, grid, PHYS.thrust);
    expect(grid.chasmAt(p.x, p.y)).toBe(true);
    expect(p.x).toBeLessThan(20 * 32);
    expect(p.vx).toBe(0);
  });
});

describe("arena chunk seams", () => {
  it("chunks overlap their neighbours by at least 2 device px at every chunk scale", () => {
    for (const s of [0.25, 0.5, 1, 1.17, 1.5, 2]) expect(chunkPad(s) * s).toBeGreaterThanOrEqual(2 - 1e-9);
  });
});

// Skimmer Skirmish's client logic (docs/arcade/skimmer-skirmish.md step 3; tech doc T7, N4, C1, C2, C4).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./skimmerPhys.fixture.json";
import { TEAMS } from "./skimmerArt/ships";
import trace from "./skimmerTrace.fixture.json";
import {
  DT, FreeCam, grenadeAt, penText, penTitle, OwnPredictor, PREDICT, TileGrid, chunkPad, moveSkiff,
  SELECT_KEY, DYES, InputSeq, PHYS, SkiffBlender, predicts, ownCamera, shipSpeed, VIEW_AREA, STREAK, boltAt, chunkRects, chunkScale,
  GALAXY_LAYERS, layerBytes, layerOffset, seeded,
  SETTLE_PXS, clockText, deathText, flagLine, gameZoom, manaFrac, scoreText, shotsLeft, tileHash, viewRect,
} from "./skimmerLogic";

const sk = (id: string, x: number, y: number, o: Record<string, number> = {}) =>
  ({ id, tm: 0, x, y, vx: 0, vy: 0, hd: 0, a: 0, hp: 100, ...o });

describe("physics constants (T7)", () => {
  it("equal the server's SKIMMER_PHYS fixture exactly", () => {
    expect({ ...PHYS }).toEqual(fixture);
  });
});

describe("game zoom and camera", () => {
  it("owner rule 17: every map canvas shows 270,000 world px² at any size or shape", () => {
    for (const [w, h] of [[1920, 1000], [1280, 620], [800, 1000], [2560, 1300], [3440, 1300]])
      expect((w / gameZoom(w, h)) * (h / gameZoom(w, h))).toBeCloseTo(VIEW_AREA, 3);
  });
  it("feedback 2dfc95d4: a canvas past the aspect clamp shows only the server's clamped box, still filling it", () => {
    for (const [w, h] of [[1280, 435.25], [1920, 795.25], [2560, 795.25], [4000, 800], [400, 1000], [3440, 1300]]) {
      const z = gameZoom(w, h);
      const a = Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, w / h));
      const bw = Math.sqrt(VIEW_AREA * a), bh = Math.sqrt(VIEW_AREA / a);
      expect(w / z).toBeLessThanOrEqual(bw + 1e-6); expect(h / z).toBeLessThanOrEqual(bh + 1e-6);
      // it fills the canvas: one side of the drawn map is exactly the box's side
      expect(Math.min(bw - w / z, bh - h / z)).toBeCloseTo(0, 6);
      // the box the client sends (clampAspect, rounded) covers it within a pixel (VIEW_MARGIN covers the rest)
      const ra = clampAspect(w, h);
      expect(w / z).toBeLessThanOrEqual(Math.sqrt(VIEW_AREA * ra) + 1);
      expect(h / z).toBeLessThanOrEqual(Math.sqrt(VIEW_AREA / ra) + 1);
    }
    // 2560 x 1080 window: map canvas aspect 3.22 > 3.0, so it shows the 3.0 box: 900 wide, cropped top and bottom
    const z = gameZoom(2560, 795.25);
    expect(2560 / z).toBeCloseTo(900, 3); expect(795.25 / z).toBeLessThan(300);
  });
  it("1920 x 1080 canvas: 693 x 390 world px (the bots' BOT_SCREEN), a tile 88.7 px", () => {
    const z = gameZoom(1920, 1080);
    expect(1920 / z).toBeCloseTo(692.8, 1); expect(1080 / z).toBeCloseTo(389.7, 1);
    expect(PHYS.tile * z).toBeCloseTo(88.7, 1);
    expect(STREAK).toBe(38);
  });
  it("v2: the view is centred on the camera and covers the whole canvas, at any spot, even past the platform", () => {
    const z = gameZoom(1920, 1080);
    for (const [cx, cy] of [[0, 0], [1536, 960], [500, 400], [-40, 1000]]) {
      const v = viewRect(cx, cy, 1920, 1080, z);
      expect(v.w * z).toBeCloseTo(1920); expect(v.h * z).toBeCloseTo(1080);
      expect(v.x + v.w / 2).toBeCloseTo(cx, 9); expect(v.y + v.h / 2).toBeCloseTo(cy, 9);
    }
  });
  it("owner rule 22: no free camera at all (no camera key, no pan)", async () => {
    const L: any = await import("./skimmerLogic");
    expect(L.CAMERA_KEY).toBeUndefined();
    expect(L.panCamera).toBeUndefined();
    expect(["w", "a", "s", "d"]).not.toContain(SELECT_KEY);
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
  it("FB2: a move into or out of the pen snaps, however short (never smoothed)", () => {
    const bl = new SkiffBlender();
    expect(bl.blend([sk("a", 0, 0, { pn: 1 })], [sk("a", 20, 0)], 0.25)[0].x).toBe(20); // pen -> spawn
    expect(bl.blend([sk("a", 0, 0)], [sk("a", 20, 0, { pn: 1 })], 0.25)[0].x).toBe(20); // -> pen
    expect(bl.blend([sk("a", 0, 0, { pn: 1 })], [sk("a", 20, 0, { pn: 1 })], 0.25)[0].x).toBe(5); // inside it: smooth
  });
  it("FB2: the prediction runs only alive and not down; the camera holds the death spot while down", () => {
    const me = { alive: true, x: 10, y: 20 };
    expect(predicts(me, true)).toBe(true);
    expect(predicts(me, false)).toBe(false);
    expect(predicts({ ...me, alive: false }, true)).toBe(false);
    expect(predicts({ ...me, alive: false, dn: 1 }, true)).toBe(false);
    expect(predicts(null, true)).toBe(false);
    const out = { x: 0, y: 0 };
    expect(ownCamera({ alive: false, dn: 1, x: 150, y: 90 }, { x: 40, y: 40 }, out)).toBe(out); // C4: scratch object
    expect(out).toEqual({ x: 150, y: 90 });
    expect(ownCamera({ alive: false, x: 150, y: 90 }, { x: 40, y: 40 }, out)).toEqual({ x: 40, y: 40 }); // in the pen
    expect(ownCamera({ alive: true, x: 150, y: 90 }, undefined, out)).toEqual({ x: 150, y: 90 });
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

describe("death screen and HUD text", () => {
  const causes = { bolt: { name: "laser", counter: "Strafe across its line" } };
  it("names the killer and the cause, with the counter line", () => {
    expect(deathText({ by: "Ann", bt: 1, w: "bolt" }, causes)).toEqual({ title: "Destroyed by Ann's laser", counter: "Strafe across its line" });
    // step 8 Done 5: a laser through a firing slit names the slit and its counter (pen line in the bottom HUD)
    expect(deathText({ by: "Ann", bt: 1, w: "bolt", sl: 1 }, causes))
      .toEqual({ title: "Killed by Ann's laser through a firing slit: lob a grenade just past the slit", counter: "" });
    expect(penTitle({ by: "Ann", bt: 1, w: "seeker", sl: 1 }, { seeker: { name: "missile", counter: "x" } }).title)
      .toBe("Killed by Ann's missile through a firing slit: lob a grenade just past the slit");
    expect(deathText({ by: "Me", bt: 0, w: "bolt", own: true }, causes).title).toBe("Destroyed by your own laser");
    expect(deathText(null, causes).title).toBe("Your ship was destroyed");
  });
  it("mana bar, clock, score and banner news", () => {
    expect(manaFrac(50, 100)).toBe(0.5); expect(manaFrac(150, 100)).toBe(1); expect(shotsLeft(39, 10)).toBe(3);
    expect(clockText(61.2)).toBe("1:02"); expect(clockText(0)).toBe("0:00");
    expect(scoreText([2, 1])).toBe("Red 2  ·  Green 1");
    expect(flagLine({ e: "taken", tm: 1, who: "Ann" })).toBe("Ann took the Green flag");
    expect(flagLine({ e: "returned", tm: 0, who: null })).toBe("The Red flag went home");
  });
  it("team colours: red vs green (owner 2026-12-13)", () => {
    expect(DYES.slice(0, 2)).toEqual(["#e8343a", "#39e46a"]);
    expect(DYES).toEqual(TEAMS.map((t) => t.body)); // step 9: the HUD and the ships use one dye set
  });
});

describe("space backdrop (v2 step 5, V6)", () => {
  it("at most 3 galaxy layers, each <= 1024 x 1024, far ones moving least", () => {
    expect(GALAXY_LAYERS.length).toBeLessThanOrEqual(3);
    for (const l of GALAXY_LAYERS) expect(l.size).toBeLessThanOrEqual(1024);
    for (let i = 1; i < GALAXY_LAYERS.length; i++) expect(GALAXY_LAYERS[i].f).toBeGreaterThan(GALAXY_LAYERS[i - 1].f);
    for (const l of GALAXY_LAYERS) expect(l.f).toBeLessThan(1); // behind the platform: slower than the world
  });
  it("each layer's offset slides f x the camera's screen motion, wrapped into one tile", () => {
    const z = 1.4;
    for (const l of GALAXY_LAYERS) {
      const a = layerOffset(100, 50, z, l.f, l.size, { x: 0, y: 0 }), b = layerOffset(110, 50, z, l.f, l.size, { x: 0, y: 0 });
      expect(a.x).toBeLessThanOrEqual(0); expect(a.x).toBeGreaterThan(-l.size);
      expect(a.x - b.x).toBeCloseTo(10 * z * l.f, 9); // 10 world px right: the layer moves f x as far left on screen
      expect(b.y).toBeCloseTo(a.y, 9);
      for (const c of [-5000, 0, 12345.6]) { const o = layerOffset(c, c, z, l.f, l.size); expect(o.x).toBeLessThanOrEqual(0); expect(o.x).toBeGreaterThan(-l.size); }
    }
  });
  it("the sky is seeded: the same every load", () => {
    const a = seeded(7), b = seeded(7);
    for (let i = 0; i < 10; i++) { const v = a(); expect(v).toBe(b()); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe("arena chunks (C1, C2)", () => {
  it("cover the arena exactly, each <= 1024 canvas px at the top scale", () => {
    const s = chunkScale(1536, 960, 4);
    expect(s).toBe(3); // V6b: 1536 x 960 bakes at 3x (53 MB) on a >= 4 GB device
    const rs = chunkRects(1536, 960, chunkSize(s));
    expect(rs.reduce((a, r) => a + r.w * r.h, 0)).toBe(1536 * 960);
    for (const r of rs) expect(Math.ceil((r.w + 2 / s) * s)).toBeLessThanOrEqual(CHUNK_PX);
  });
  // every arena's platform + its margin (Orbital Yards, Relay Station 2048 x 1120; Ley Crossing / the bench 1536 x 960;
  // the dev Courtyard 1536 x 960), and a huge one
  const arenas: [string, number, number][] = [["Orbital Yards", 2048, 1120], ["Relay Station", 2048, 1120],
    ["Ley Crossing", 1536, 960], ["Sunken Courtyard", 1536, 960], ["huge", 8192, 6000]];
  for (const [mem, tier] of [[8, "high"], [undefined, "unknown"], [2, "low"]] as const) {
    it(`V6b ${tier} memory tier: chunks within their budget, chunks + the rest within the total, every arena`, () => {
      const b = offscreenBudget(mem);
      expect(b.total).toBe(mem === 2 ? 64e6 : 96e6);
      expect(b.chunks + b.rest).toBe(b.total);
      expect(layerBytes()).toBeLessThan(b.rest);
      for (const [name, w, h] of arenas) {
        const W = w + 2 * PLATFORM_MARGIN, H = h + 2 * PLATFORM_MARGIN;
        const s = chunkScale(W, H, 3 * 2, b.chunks);
        const bytes = chunkBytes(W, H, s);
        expect(bytes, name).toBeLessThanOrEqual(b.chunks);
        expect(bytes + b.rest, name).toBeLessThanOrEqual(b.total);
        expect(s, name).toBeLessThanOrEqual(3);
      }
      expect(chunkScale(2048 + 96, 1120 + 96, 6, b.chunks)).toBeLessThan(3); // a bigger arena lowers its own scale
    });
  }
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
  it("the trace fixture is the default arena with its walls and low walls (V3 masks)", () => {
    expect(grid.cols).toBe(48);
    expect(grid.wall(0, 0) && grid.wall(-1, 5) && grid.wall(48, 5)).toBe(true);
    expect(grid.wall(1, 1)).toBe(false);
    expect(grid.lowAt(12.5 * 32, 10.5 * 32)).toBe(true);
    expect(grid.blocksShip(12, 10) && !grid.wall(12, 10)).toBe(true); // ships no, shots yes
  });
  it("moveSkiff reproduces the server's Game.move tick for tick (start/stop, wall slide, corner, carrier, low wall)", () => {
    for (const cs of trace.cases) {
      const b = { x: cs.start[0], y: cs.start[1], vx: cs.start[2], vy: cs.start[3] };
      let k = 0;
      for (const [n, mx, my] of cs.script) for (let i = 0; i < n; i++) {
        moveSkiff(b, mx, my, shipSpeed(cs.carrier), grid);
        const w = cs.ticks[k++];
        expect(Math.abs(b.x - w[0]) + Math.abs(b.y - w[1]) + Math.abs(b.vx - w[2]) + Math.abs(b.vy - w[3]), `${cs.start} tick ${k}`).toBeLessThan(1e-6);
      }
    }
  });
  it("holding pens (v2 step 3) are a wall to the living ship, like the server's mask, and nothing for shots", () => {
    expect(grid.pen[27 * grid.cols + 2]).toBe(1); // the Courtyard's left pen
    expect(grid.pen[27 * grid.cols + 45]).toBe(2);
    expect(grid.blocksShip(2, 27) && !grid.wall(2, 27)).toBe(true);
    const open = new TileGrid(["#########", "#...[...#", "#########"]);
    const b = { x: 1.5 * 32, y: 1.5 * 32, vx: 0, vy: 0 };
    for (let i = 0; i < 30; i++) moveSkiff(b, 1, 0, PHYS.speed, open);
    expect(b.x).toBeCloseTo(4 * 32 - PHYS.radius, 9);
  });
  it("no momentum: full speed the first tick, stopped the tick after release, diagonals normalised", () => {
    const b = { x: 112, y: 176, vx: 0, vy: 0 };
    moveSkiff(b, 1, 0, PHYS.speed, grid);
    expect(b.vx).toBe(PHYS.speed);
    expect(b.x).toBeCloseTo(112 + PHYS.speed * DT, 9);
    const x = b.x;
    moveSkiff(b, 0, 0, PHYS.speed, grid);
    expect([b.x, b.vx, b.vy]).toEqual([x, 0, 0]);
    moveSkiff(b, Math.SQRT1_2, Math.SQRT1_2, shipSpeed(true), grid);
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(PHYS.speed * PHYS.carrier, 9);
  });
  it("conveyors and a bounce wall replay the server tick for tick (carried, against it, carrier carried back, wall)", () => {
    const pg = new TileGrid(trace.pieces.grid);
    expect(pg.currentAt(14.5 * 32, 8.5 * 32)).toBe(0); // ">"
    expect(pg.wardAt(11, 3) && pg.wall(11, 3)).toBe(true);
    for (const cs of trace.pieces.cases) {
      const b = { x: cs.start[0], y: cs.start[1], vx: cs.start[2], vy: cs.start[3] };
      let k = 0;
      for (const [n, mx, my] of cs.script) for (let i = 0; i < n; i++) {
        moveSkiff(b, mx, my, shipSpeed(cs.carrier), pg);
        const w = cs.ticks[k++];
        expect(Math.abs(b.x - w[0]) + Math.abs(b.y - w[1]) + Math.abs(b.vx - w[2]) + Math.abs(b.vy - w[3]), `${cs.start} tick ${k}`).toBeLessThan(1e-6);
      }
    }
    const still = trace.pieces.cases[0].ticks, carrier = trace.pieces.cases[1].ticks, wall = trace.pieces.cases[2].ticks;
    expect(still[0][2]).toBeCloseTo(PHYS.carry, 9); // a still ship is carried
    expect(still[still.length - 1][2]).toBeCloseTo(-(PHYS.speed - PHYS.carry), 9); // against it: 40 px/s
    expect(carrier[carrier.length - 1][2]).toBeGreaterThan(0); // a carrier driving left is carried right
    expect(wall[wall.length - 1][3]).toBe(0); // the bounce wall stops a ship like any wall
    expect(wall[wall.length - 1][1]).toBeCloseTo(3 * 32 + 16 + WALL_W / 2 + PHYS.radius, 6); // the bar's face (rule 37)
  });
  it("speed + carry never exceeds the cap (480 px/s)", () => {
    expect(PHYS.speed + PHYS.carry).toBeLessThanOrEqual(PHYS.cap);
    const pg = new TileGrid(trace.pieces.grid);
    const b = { x: 14.5 * 32, y: 8.5 * 32, vx: 0, vy: 0 };
    moveSkiff(b, 1, 0, PHYS.speed, pg);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(PHYS.cap);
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
  p.reconcile(srv, 0, 0, grid, PHYS.speed); // spawn
  for (let k = 0; k < ticks; k++) {
    const now = k * DT * 1000;
    const [mx, my] = script(k);
    if (k % 2 === 0 || mx !== lmx || my !== lmy) { lmx = mx; lmy = my; seq++; p.input(seq, mx, my, now); up.push({ at: now + rttMs / 2, seq, mx, my }); }
    while (up.length && up[0].at <= now) { const u = up.shift()!; srv.mx = u.mx; srv.my = u.my; srv.seq = u.seq; }
    moveSkiff(srv, srv.mx, srv.my, PHYS.speed, grid);
    if (opts.errAt === k) srv.x += opts.err!;
    if (k % 2 === 1) down.push({ at: now + rttMs / 2, me: { ...srv } });
    while (down.length && down[0].at <= now) { p.reconcile(down.shift()!.me, p.hd, now, grid, PHYS.speed); gaps.push(p.gap); }
    p.advance(DT, grid, PHYS.speed);
  }
  return { p, srv, gaps, grid };
}

/** 60 fps frames against a 30 Hz server at `rttMs`: drawn and server positions every frame. */
function framed(rttMs: number, script: (ms: number) => [number, number], ms: number) {
  const grid = new TileGrid(trace.grid);
  const p = new OwnPredictor();
  const srv = { x: 24 * 32, y: 9.5 * 32, vx: 0, vy: 0, seq: 0, mx: 0, my: 0 };
  const up: { at: number; seq: number; mx: number; my: number }[] = [];
  const down: { at: number; me: any }[] = [];
  const out: { t: number; dx: number; dy: number; sx: number; sy: number; mx: number; my: number; still: boolean }[] = [];
  let seq = 0, lmx = 0, lmy = 0, lastSend = -1e9, tick = 0, stillSince = 0;
  p.reconcile(srv, 0, 0, grid, PHYS.speed);
  for (let t = 0; t <= ms; t += 1000 / 60) {
    const [mx, my] = script(t);
    if (mx !== lmx || my !== lmy || t - lastSend >= 50) {
      lmx = mx; lmy = my; lastSend = t; seq++;
      p.input(seq, mx, my, t); up.push({ at: t + rttMs / 2, seq, mx, my });
    }
    while (tick * DT * 1000 <= t) { // server ticks up to now
      const tt = tick * DT * 1000;
      while (up.length && up[0].at <= tt) { const u = up.shift()!; srv.mx = u.mx; srv.my = u.my; srv.seq = u.seq; }
      moveSkiff(srv, srv.mx, srv.my, PHYS.speed, grid);
      if (tick % 2 === 1) down.push({ at: tt + rttMs / 2, me: { ...srv } });
      tick++;
    }
    while (down.length && down[0].at <= t) p.reconcile(down.shift()!.me, p.hd, t, grid, PHYS.speed);
    p.advance(1 / 60, grid, PHYS.speed);
    if (mx || my || srv.vx || srv.vy) stillSince = t;
    out.push({ t, dx: p.drawX(), dy: p.drawY(), sx: srv.x, sy: srv.y, mx, my, still: t - stillSince > rttMs + 300 });
  }
  return out;
}

describe("a turn during a network hiccup (feedback bb7292bd)", () => {
  for (const hiccup of [300, 500, 800]) it(`uplink stalls ${hiccup} ms on a 200 ms round trip: the drawn ship keeps going the new way`, () => {
    const W = 80, rows = Array.from({ length: W }, (_, y) => (y % (W - 1) ? "#" + ".".repeat(W - 2) + "#" : "#".repeat(W)));
    const grid = new TileGrid(rows), p = new OwnPredictor();
    const srv = { x: 1280, y: 1280, vx: 0, vy: 0, seq: 0, mx: 0, my: 0 };
    const up: any[] = [], down: any[] = [], turn = 2000;
    let seq = 0, last = -1e9, was = 0, arrive = 0, tick = 0, heard = 0, y0 = 0;
    for (let f = 0; f <= Math.round((turn + hiccup) * 0.06); f++) {
      const t = (f * 1000) / 60, [mx, my] = t < turn ? [1, 0] : [0, -1];
      if (mx !== was || t - last >= 50) {
        was = mx; last = t; p.input(++seq, mx, my, t);
        arrive = Math.max(arrive, 100 + (t >= turn - 50 ? turn - 50 + hiccup : t)); // TCP: nothing overtakes the stall
        up.push({ at: arrive, seq, mx, my });
      }
      for (; tick * DT * 1000 <= t; tick++) {
        const tt = tick * DT * 1000;
        while (up.length && up[0].at <= tt) { const { seq, mx, my } = up.shift(); Object.assign(srv, { seq, mx, my }); heard = tt; }
        if (tt - heard > 350) srv.mx = srv.my = 0; // INPUT_STALE
        moveSkiff(srv, srv.mx, srv.my, PHYS.speed, grid);
        if (tick % 2) down.push({ at: tt + 100, me: { ...srv } });
      }
      while (down.length && down[0].at <= t) p.reconcile(down.shift().me, p.hd, t, grid, PHYS.speed);
      p.advance(1 / 60, grid, PHYS.speed);
      if (f === 120) y0 = p.drawY();
    }
    expect(y0 - p.drawY()).toBeGreaterThan((PHYS.speed * hiccup) / 1000 * 0.9); // it stopped after ~22 px
  });
});

describe("release gap (v2 step 7: the verifier's 'out of sync' note)", () => {
  const check = (name: string, script: (ms: number) => [number, number], ms: number) => {
    it(name, () => {
      const f = framed(200, script, ms);
      let stills = 0, maxStep = 0;
      for (let i = 1; i < f.length; i++) {
        const a = f[i - 1], b = f[i];
        if (b.still) { stills++; expect(Math.hypot(b.dx - b.sx, b.dy - b.sy)).toBeLessThan(1); } // drawn = server while stopped
        // no lurch: a frame's drawn step never beats full speed plus the settle speed (the old fold-in was ~6 px/frame extra)
        const stp = Math.hypot(b.dx - a.dx, b.dy - a.dy);
        maxStep = Math.max(maxStep, stp);
      }
      expect(stills).toBeGreaterThan(10);
      // + 1 px of frame jitter (owner rule 25's 96 px/s left v2's 0.5 px too tight by 0.06; the lurch was ~6 px)
      expect(maxStep).toBeLessThanOrEqual((PHYS.speed + SETTLE_PXS) / 60 + 1);
    });
  };
  // idle 500 ms (the round trip is known, as in play: inputs go out every 50 ms), move 600 ms, stand 1 s, move, stand
  check("one press: stopped ship sits on the server within 1 px, and the next start doesn't lurch (200 ms RTT)",
    (t) => (t < 500 ? [0, 0] : t < 1100 ? [1, 0] : t < 2100 ? [0, 0] : t < 2500 ? [0, 1] : [0, 0]), 3700);
  check("rapid taps (80 ms taps, 60 ms gaps) then a stop: still within 1 px, no lurch",
    (t) => (t < 500 ? [0, 0] : t < 1900 ? (t % 140 < 80 ? [1, 0] : [0, 0]) : t < 3100 ? [0, 0] : t < 3400 ? [-1, 0] : [0, 0]), 4500);
});

/** FB3: a life, a death and a respawn at `rttMs`, 60 fps frames against a 30 Hz server, inputs every 50 ms (sent
 *  while down and in the pen too, as the client does). Snapshots of a dead ship stop() the predictor (skimmer.ts
 *  reconcile: `predicts` is false while down and in the pen); the first alive one after the spawn restarts it. */
function respawn(rttMs: number, grid: TileGrid, start: [number, number], spawn: [number, number],
  script: (t: number) => [number, number], dieAt: number, spawnAt: number, ms: number) {
  const p = new OwnPredictor();
  const srv = { x: start[0], y: start[1], vx: 0, vy: 0, seq: 0, mx: 0, my: 0, alive: true };
  const up: { at: number; seq: number; mx: number; my: number }[] = [], down: { at: number; me: typeof srv }[] = [];
  let seq = 0, lastSend = -1e9, lmx = 0, lmy = 0, tick = 0, first = -1, replayed = -1, firstErr = -1;
  const drawn: [number, number, number][] = [], life: [number, number, number][] = [], gaps: number[] = [];
  p.reconcile(srv, 0, 0, grid, PHYS.speed);
  for (let t = 0; t <= ms; t += 1000 / 60) {
    const [mx, my] = script(t);
    if (mx !== lmx || my !== lmy || t - lastSend >= 50) { lmx = mx; lmy = my; lastSend = t; seq++; p.input(seq, mx, my, t); up.push({ at: t + rttMs / 2, seq, mx, my }); }
    while (tick * DT * 1000 <= t) {
      const tt = tick * DT * 1000;
      while (up.length && up[0].at <= tt) { const u = up.shift()!; srv.mx = u.mx; srv.my = u.my; srv.seq = u.seq; }
      if (srv.alive && tt >= dieAt && tt < spawnAt) { srv.alive = false; srv.vx = srv.vy = 0; }
      if (!srv.alive && tt >= spawnAt) { srv.alive = true; srv.x = spawn[0]; srv.y = spawn[1]; srv.vx = srv.vy = 0; } // _spawn
      else if (srv.alive) moveSkiff(srv, srv.mx, srv.my, PHYS.speed, grid);
      if (tick % 2 === 1) down.push({ at: tt + rttMs / 2, me: { ...srv } });
      tick++;
    }
    while (down.length && down[0].at <= t) {
      const me = down.shift()!.me;
      if (!me.alive) { p.stop(); continue; }
      const was = p.active;
      p.reconcile(me, p.hd, t, grid, PHYS.speed);
      if (!was && t > spawnAt) { first = t; replayed = p.replayed; firstErr = Math.hypot(p.x - me.x, p.y - me.y); }
      else if (first >= 0) gaps.push(p.gap);
    }
    p.advance(1 / 60, grid, PHYS.speed);
    if (first >= 0) drawn.push([t - first, p.drawX(), p.drawY()]);
    else if (t >= 500 && t < dieAt) life.push([t, p.drawX(), p.drawY()]);
  }
  // the fastest the drawn ship goes over any 0.5 s: from the first snapshot after the spawn, and in the life before
  // (the round trip's own reconcile jitter, the same before this fix: e.g. 102 px/s at 300 ms)
  const fastest = (d: [number, number, number][]) => {
    let f = 0;
    for (let i = 0, j = 0; i < d.length; i++) {
      while (j < d.length && d[j][0] - d[i][0] < 500) j++;
      if (j >= d.length) break;
      f = Math.max(f, Math.hypot(d[j][1] - d[i][1], d[j][2] - d[i][2]) / ((d[j][0] - d[i][0]) / 1000));
    }
    return f;
  };
  return { replayed, firstErr, fastest: fastest(drawn), steady: fastest(life), gap: Math.max(0, ...gaps) };
}

describe("FB3: the first move after a respawn (feedback 004cd114)", () => {
  const home: [number, number] = [24 * 32, 9.5 * 32];
  const W = (): [number, number] => [0, -1];
  for (const rtt of [50, 185, 300]) {
    it(`D/W held at death, let go in the pen: no pre-death tick is replayed, the ship stays on the spawn (${rtt} ms)`, () => {
      const r = respawn(rtt, new TileGrid(trace.grid), home, home, (t) => (t < 2500 ? W() : [0, 0]), 2000, 4000, 5500);
      expect(r.firstErr).toBeLessThan(1e-9); // replayed ticks (if any) carry the pen's empty input, never the old W
      expect(r.fastest).toBeLessThan(1e-6);
      expect(r.gap).toBeLessThan(8);
    });
    it(`W held at death, let go in the pen, pressed after the spawn: never faster than SPEED (${rtt} ms)`, () => {
      const r = respawn(rtt, new TileGrid(trace.grid), home, home, (t) => (t < 2500 ? W() : t < 4400 ? [0, 0] : W()), 2000, 4000, 6000);
      expect(r.firstErr).toBeLessThan(1e-9);
      expect(r.fastest).toBeLessThanOrEqual(PHYS.speed * 1.07); // no more than a round trip's jitter (below)
      expect(r.steady).toBeLessThanOrEqual(PHYS.speed * 1.07); // the life before: the round trip's own jitter only
      expect(r.gap).toBeLessThan(8);
    });
    it(`W held through death, the pen and the spawn: SPEED from the first snapshot, no catch-up burst (${rtt} ms)`, () => {
      const r = respawn(rtt, new TileGrid(trace.grid), home, home, W, 2000, 4000, 5500);
      expect(r.replayed).toBeLessThanOrEqual(Math.round((rtt / 1000) * PHYS.tick)); // only the pen's unapplied W
      expect(r.fastest).toBeLessThanOrEqual(PHYS.speed * 1.07); // no more than a round trip's jitter (below)
      expect(r.steady).toBeLessThanOrEqual(PHYS.speed * 1.07);
      expect(r.gap).toBeLessThan(8);
    });
  }
  it("stop() clears the history: the first reconcile after it replays 0 ticks, though the round trip says 6", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 24 * 32, y: 9.5 * 32, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    for (let k = 1; k <= 12; k++) { p.input(k, 0, -1, k * 50); p.advance(0.05, grid, PHYS.speed); }
    p.reconcile({ x: p.x, y: p.y, vx: 0, vy: -PHYS.speed, seq: 8 }, 0, 8 * 50 + 200, grid, PHYS.speed);
    expect(p.rttMs()).toBe(200);
    expect(p.replayed).toBeGreaterThan(0);
    p.stop(); // killed: the held W is still in the ring
    p.reconcile({ x: 100, y: 100, vx: 0, vy: 0, seq: 12 }, 0, 1000, grid, PHYS.speed); // the spawn, straight after
    expect(p.replayed).toBe(0);
    expect([p.drawX(), p.drawY()]).toEqual([100, 100]);
  });
  it("on a conveyor: held across the respawn, never faster than SPEED + CARRY; let go, only the carry", () => {
    const rows = ["#".repeat(30), "#" + ">".repeat(28) + "#", "#" + ">".repeat(28) + "#", "#" + ">".repeat(28) + "#", "#".repeat(30)];
    const grid = new TileGrid(rows);
    const at: [number, number] = [2.5 * 32, 2.5 * 32];
    expect(grid.currentAt(at[0], at[1])).toBe(0);
    const held = respawn(185, grid, at, at, () => [1, 0], 500, 2500, 4000);
    expect(held.fastest).toBeLessThanOrEqual(PHYS.speed + PHYS.carry + 1e-6); // 152 px/s, no burst on top
    expect(held.fastest).toBeGreaterThan(PHYS.speed + PHYS.carry - 1);
    const let_go = respawn(185, grid, at, at, (t) => (t < 1000 ? [1, 0] : [0, 0]), 500, 2500, 4000);
    expect(let_go.fastest).toBeLessThanOrEqual(PHYS.carry + 1e-6); // carried (predicted, as the server will), never driven
    expect(let_go.gap).toBeLessThan(8);
  });
});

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
  it("replays the whole round trip (600 ms = 18 ticks), at most maxReplay however long it is", () => {
    expect(lockstep(600, zigzag, 200).p.replayed).toBe(18);
    const { p } = lockstep(1400, zigzag, 200);
    expect(p.replayed).toBe(PREDICT.maxReplay);
  });
  it("a gap under 20 px never snaps: the drawn skiff stays put and the gap fades out within 100 ms", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    const x0 = p.drawX();
    p.reconcile({ x: 415, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 10, grid, PHYS.speed); // the server says 15 px right
    expect(p.gap).toBeCloseTo(15, 6);
    expect(p.drawX()).toBeCloseTo(x0, 6); // no jump this frame
    for (let t = 0; t < 100; t += 1000 / 60) p.advance(1 / 60, grid, PHYS.speed);
    expect(Math.abs(p.drawX() - 415)).toBeLessThan(15 * 0.05); // converged
    expect(Math.abs(p.ox)).toBeLessThan(0.75);
  });
  it("a gap of 64 px or more snaps at once", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.reconcile({ x: 480, y: 300, vx: 0, vy: 0, seq: 0 }, 0, 10, grid, PHYS.speed);
    expect(p.drawX()).toBe(480);
  });
  it("a server correction mid-run (a 30 px knock) converges back to the server", () => {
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
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 1 }, 0, 240, grid, PHYS.speed);
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 2 }, 0, 230, grid, PHYS.speed);
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 2 }, 0, 999, grid, PHYS.speed); // same echo: no sample
    p.reconcile({ x: 400, y: 300, vx: 0, vy: 0, seq: 3 }, 0, 300, grid, PHYS.speed);
    expect(p.rttMs()).toBe(180);
  });
  it("a reconcile costs well under 0.3 ms (C6)", () => {
    const { p, grid } = lockstep(300, zigzag, 60);
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) p.reconcile({ x: 400 + (i % 7), y: 300, vx: 120, vy: -40, seq: 0 }, 0, 0, grid, PHYS.speed);
    const perMs = (performance.now() - t0) / 1000;
    if ((perMs) > 0.3) console.warn(`WARNING: reconcile ms ${(perMs).toFixed(3)} over its 0.3 budget (cto I2b)`);
    expect(perMs).toBeLessThan(0.6); // cto I2b: budget 0.3, CI ceiling 2x (a loaded Mac never blocks a deploy)
  });
  it("the drawn ship stops on the frame the key is released (V2) and stays there while still", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 24 * 32, y: 9.5 * 32, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 20; i++) p.advance(1 / 60, grid, PHYS.speed);
    p.advance(0.4 * DT, grid, PHYS.speed); // part-way through a tick
    const x = p.drawX();
    expect(x).toBeGreaterThan(24 * 32 + 30);
    p.input(2, 0, 0, 400); // released
    expect(p.drawX()).toBeCloseTo(x, 9); // this frame
    for (let i = 0; i < 30; i++) p.advance(1 / 60, grid, PHYS.speed);
    expect(p.drawX()).toBeCloseTo(x, 9); // and every frame after
    // the server's own stop (a few px further, tick-aligned): the drawn ship settles onto it gently (v2 step 7)
    const sx = p.x + 5;
    p.reconcile({ x: sx, y: p.y, vx: 0, vy: 0, seq: 2 }, 0, 600, grid, PHYS.speed);
    let last = p.drawX();
    for (let i = 0; i < 30; i++) {
      p.advance(1 / 60, grid, PHYS.speed);
      expect(Math.abs(p.drawX() - last)).toBeLessThanOrEqual(SETTLE_PXS / 60 + 1e-9); // never a lurch
      last = p.drawX();
    }
    expect(Math.abs(p.drawX() - sx)).toBeLessThan(1);
    // moving again: the residue fades out
    p.input(3, 0, 1, 900);
    for (let i = 0; i < 12; i++) p.advance(1 / 60, grid, PHYS.speed);
    expect(Math.abs(p.ox)).toBeLessThan(0.5);
  });
  it("a teleporter jump snaps the drawn ship to the far stone, never smoothed across the map (V2)", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 5 * 32, y: 5 * 32, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 6; i++) p.advance(DT, grid, PHYS.speed);
    p.reconcile({ x: 40 * 32, y: 20 * 32, vx: PHYS.speed, vy: 0, seq: 1 }, 0, 200, grid, PHYS.speed);
    expect(p.ox).toBe(0);
    expect(Math.abs(p.drawX() - 40 * 32)).toBeLessThan(PHYS.cap * DT * (PREDICT.maxReplay + 1));
    // a remote ship's jump snaps too
    const bl = new SkiffBlender();
    const v = { id: "x", tm: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 100 };
    const d = bl.blend([{ ...v, x: 160, y: 160 }], [{ ...v, x: 1280, y: 640 }], 0.3)[0];
    expect([d.x, d.y]).toEqual([1280, 640]);
    const e = bl.blend([{ ...v, x: 160, y: 160 }], [{ ...v, x: 176, y: 160 }], 0.5)[0];
    expect(e.x).toBe(168); // an ordinary step still blends
  });
  it("a low wall stops the predicted ship like a wall", () => {
    const grid = new TileGrid(trace.grid);
    const p = new OwnPredictor();
    p.reconcile({ x: 10.5 * 32, y: 10.5 * 32, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 30; i++) p.advance(DT, grid, PHYS.speed);
    expect(p.x).toBeCloseTo(12 * 32 - PHYS.radius, 6);
    expect(p.vx).toBe(0);
  });
  it("space (~) stops the predicted ship and lets shots through (v2 step 4: the low-wall masks)", () => {
    const grid = new TileGrid(["#####", "#.~.#", "#####"]);
    expect(grid.blocksShip(2, 1)).toBe(true);
    expect(grid.wall(2, 1)).toBe(false);
    expect(grid.lowAt(2.5 * 32, 1.5 * 32)).toBe(true);
    const p = new OwnPredictor();
    p.reconcile({ x: 1.5 * 32, y: 1.5 * 32, vx: 0, vy: 0, seq: 0 }, 0, 0, grid, PHYS.speed);
    p.input(1, 1, 0, 0);
    for (let i = 0; i < 30; i++) p.advance(DT, grid, PHYS.speed);
    expect(p.x).toBeCloseTo(2 * 32 - PHYS.radius, 6);
  });
});

describe("arena chunk seams", () => {
  it("chunks overlap their neighbours by at least 2 device px at every chunk scale", () => {
    for (const s of [0.25, 0.5, 1, 1.17, 1.5, 2]) expect(chunkPad(s) * s).toBeGreaterThanOrEqual(2 - 1e-9);
  });
});

import { WheelSteps, nextSpecial, shrapnelLines, specialRows, stripTile } from "./skimmerLogic";

describe("specials strip (owner rules 18-21)", () => {
  const sp = { ricochet: { name: "ricochet", cd: 0.4, regen: 5, max: 3, strength: "s", weak: "w" },
    seeker: { name: "missile", cd: 0.6, regen: 9, max: 3, strength: "s", weak: "w" },
    grenade: { name: "grenade", cd: 1, regen: 14.5, max: 2, strength: "s", weak: "w" } };
  const ids = ["ricochet", "seeker", "grenade"];
  it("rows carry n/max and the refill bar; a full stack shows a full bar; no mines", () => {
    const rows = specialRows(ids, sp, "seeker", [3, 0, 1], [0, 0.4, 0.9]);
    expect(rows.map((r) => [r.id, r.n, r.max, r.fill, r.held])).toEqual([
      ["ricochet", 3, 3, 1, false], ["seeker", 0, 3, 0.4, true], ["grenade", 1, 2, 0.9, false]]);
    expect(rows.map(stripTile)).toEqual([
      { cost: "3/3", on: false, dim: false, fill: 1 }, { cost: "0/3", on: true, dim: true, fill: 0.4 },
      { cost: "1/2", on: false, dim: false, fill: 0.9 }]);
    expect(specialRows(["mine", ...ids], sp, "x").map((r) => r.id)).toEqual(ids);
  });
  it("Q / wheel down steps forward, wheel up back, both wrap", () => {
    expect(nextSpecial(ids, "grenade")).toBe("ricochet");
    expect(nextSpecial(ids, "ricochet", -1)).toBe("grenade");
    expect(nextSpecial(ids, undefined, -1)).toBe("grenade");
  });
  it("the wheel: one step per notch; trackpad deltas add up; a flick moves one tile", () => {
    const w = new WheelSteps();
    expect(w.feed(120, 1)).toBe(1);
    expect(w.feed(-1, 1)).toBe(-1);
    expect([w.feed(60), w.feed(30), w.feed(30)]).toEqual([0, 0, 1]);
    expect(w.feed(-250)).toBe(-1);
    expect(w.feed(900)).toBe(1);
  });
  it("shrapnel: 16 streaks, the first along the throw", () => {
    const r = Array.from({ length: 16 }, () => 100);
    const l = shrapnelLines(10, 20, 0, r);
    expect(l.length).toBe(64);
    expect(l.slice(0, 4).map((v) => Math.round(v))).toEqual([10, 20, 110, 20]);
    expect(l.slice(16, 20).map((v) => Math.round(v))).toEqual([10, 20, 10, 120]);
    expect(shrapnelLines(10, 20, 0, [0]).map((v) => Math.round(v))).toEqual([10, 20, 138, 20]); // 0: the full reach
  });
});

import { ASPECT_MAX, ASPECT_MIN, clampAspect, influenceBox, mapCanvas, minimapCell, minimapFit } from "./skimmerLogic";

describe("view boxes and the minimap (owner rules 22-23)", () => {
  it("step 6: the clamp is 0.5 .. 3.0; desktop map canvases are sent as they are", () => {
    expect(ASPECT_MAX).toBe(3.0); expect(ASPECT_MIN).toBe(0.5);
    expect(clampAspect(1366, 483.25)).toBe(2.83);
    expect(clampAspect(1280, 435.25)).toBe(2.94);
    expect(clampAspect(844, 105.25)).toBe(3.0); // a landscape phone
    expect(clampAspect(1366, 0)).toBeCloseTo(16 / 9);
    expect(clampAspect(NaN, 500)).toBeCloseTo(16 / 9);
  });
  it("step 6: the map canvas is the window less 284.75 px of site header + HUD", () => {
    expect(mapCanvas(1366, 768)).toEqual([1366, 483.25]);
    expect(clampAspect(...mapCanvas(1366, 768))).toBe(2.83);
    expect(mapCanvas(1920, 1080)).toEqual([1920, 795.25]);
  });
  it("the aspect sent is the map canvas's, clamped to 0.5 .. 3.0 like the server", () => {
    expect(clampAspect(1920, 1000)).toBe(1.92);
    expect(clampAspect(4000, 500)).toBe(ASPECT_MAX);
    expect(clampAspect(300, 1000)).toBe(ASPECT_MIN);
    expect(clampAspect(0, 0)).toBeCloseTo(16 / 9);
  });
  it("the influence box is 2 x the screen each way, centred on you", () => {
    const b = influenceBox(500, 300, 16 / 9);
    expect(b.w).toBeCloseTo(2 * 692.8, 0); expect(b.h).toBeCloseTo(2 * 389.7, 0);
    expect(b.x + b.w / 2).toBeCloseTo(500); expect(b.y + b.h / 2).toBeCloseTo(300);
  });
  it("the box fits inside the minimap, centred", () => {
    const b = { x: 100, y: 50, w: 400, h: 200 };
    const f = minimapFit(b, 160, 100);
    expect(f.s).toBeCloseTo(0.4);
    expect(f.ox + b.x * f.s).toBeCloseTo(0); expect(f.oy + b.y * f.s).toBeCloseTo(10);
    expect(f.ox + (b.x + b.w) * f.s).toBeCloseTo(160);
  });
  it("space is left empty; walls, bounce walls, low walls and floor differ", () => {
    expect(minimapCell("~")).toBeNull();
    expect(new Set(["#", "%", "o", "."].map(minimapCell)).size).toBe(4);
  });
  it("a ship that comes into view starts where it is (no slide in); one that leaves is dropped, not frozen", () => {
    const bl = new SkiffBlender();
    const s = (id: string, x: number) => ({ id, tm: 1, x, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 100 });
    const d = bl.blend([s("a", 0)], [s("a", 10), s("b", 400)], 0.5);
    expect(d.map((x) => [x.id, x.x])).toEqual([["a", 5], ["b", 400]]);
    expect(bl.blend([s("a", 10), s("b", 400)], [s("a", 20)], 0.5).map((x) => x.id)).toEqual(["a"]);
  });
});

import { TileGrid as TG, clipShot, WALL_W } from "./skimmerLogic";

describe("walls are thin bars (owner rule 37: \"only be a few piels wide\")", () => {
  const g = new TG(["#####", "#...#", "#.#.#", "#...#", "#####"], 32);
  it("a lone wall tile is a 6 px post at its centre", () => {
    const i = 2 * 5 + 2;
    expect(g.nbars[i]).toBe(1);
    expect(Array.from(g.bars.slice(8 * i, 8 * i + 4))).toEqual([77, 77, 6, 6]);
    expect(g.inWall(80, 80) && !g.inWall(70, 80) && !g.inWall(80, 90)).toBe(true);
  });
  it("wall tiles join into continuous lines; a corner gets both arms", () => {
    expect(Array.from(g.bars.slice(8 * 2, 8 * 2 + 4))).toEqual([64, 13, 32, 6]); // top row middle: across, edge to edge
    expect(g.nbars[0]).toBe(2); // the top-left corner: one bar each way
    expect(g.inWall(16, 16) && g.inWall(16, 25) && !g.inWall(5, 5) && !g.inWall(25, 25)).toBe(true);
  });
  it("a ship stops at the bar's face, not the tile's edge", () => {
    const b = { x: 48, y: 80, vx: 0, vy: 0 };
    for (let i = 0; i < 60; i++) moveSkiff(b, 1, 0, 96, g);
    expect(b.x).toBeCloseTo(77 - PHYS.radius, 6);
  });
});

describe("a shot's head never draws inside a wall (art round 1 c; thin bars, owner rule 37)", () => {
  // the % over the # at column 4 join into one 6 px down bar: x 141..147, y 77..115
  const g = new TG(["......", "......", "....%.", "....#.", "......"], 32);
  it("stops at a wall bar's face", () => {
    const o = clipShot(g, 16, 112, 200, 112);
    expect(o.hit).toBe(1); expect(o.x).toBeCloseTo(141, 1); expect(o.y).toBe(112);
  });
  it("passes the empty part of a wall's tile", () => {
    expect(clipShot(g, 16, 120, 180, 120).hit).toBe(0); // under the bar's end (y 115)
  });
  it("reflects at a bounce wall face at the angle of incidence and flies on", () => {
    const o = clipShot(g, 16, 80, 168, 80); // 125 to the face, 27 more back
    expect(o.hit).toBe(2); expect(o.x).toBeCloseTo(141 - 27, 1); expect(o.dx).toBe(-1);
    const d = clipShot(g, 100, 50, 160, 110); // diagonal into the % bar's left face at (141, 91)
    expect(d.hit).toBe(2); expect(d.dx).toBeCloseTo(-Math.SQRT1_2); expect(d.dy).toBeCloseTo(Math.SQRT1_2);
    expect(d.x).toBeLessThan(141);
  });
  it("open floor: untouched", () => {
    const o = clipShot(g, 10, 10, 100, 20);
    expect([o.hit, o.x, o.y]).toEqual([0, 100, 20]);
  });
});

import { sparkKey, hullLevel, offscreenBudget, chunkSize, chunkBytes, CHUNK_PX, PLATFORM_MARGIN } from "./skimmerLogic";
describe("CTO fix 3: others' hulls are a 0-4 level", () => {
  it("hp * 4 // max, and the blender carries the server's level", () => {
    expect([100, 99, 60, 30, 24, 0].map((h) => hullLevel(h))).toEqual([4, 3, 2, 1, 0, 0]);
    const bl = new SkiffBlender();
    const o = { id: "b", tm: 1, x: 0, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hl: 1 };
    expect(bl.blend([o], [o], 0.5)[0].hl).toBe(1);
  });
});

describe("live hits use the artist's FX-atlas sparks", () => {
  it("team spark if the atlas has it, else neutral; fire for kills; none without an atlas", () => {
    const frames = { "spark.red": 1, "spark.green": 1, "spark.neutral": 1, "spark.fire": 1 };
    expect(sparkKey(frames, 0)).toBe("spark.red");
    expect(sparkKey(frames, 1)).toBe("spark.green");
    expect(sparkKey(frames, 3)).toBe("spark.neutral");
    expect(sparkKey(frames, undefined)).toBe("spark.neutral");
    expect(sparkKey(frames, "fire")).toBe("spark.fire");
    expect(sparkKey(undefined, 0)).toBe("");
  });
  it("the particle loop draws atlas sparks with drawParticle and squares only without one", () => {
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8") as string;
    expect(src).toMatch(/burst\(e\.x, e\.y, FRINGE\[e\.tm\][^\n]*sparkKey\(fx\?\.frames, e\.tm\)/);
    expect(src).toMatch(/if \(fx && p\.key\) \{[^}]*drawParticle\(g2, fx, p\.key/);
  });
});

describe("watcher camera (owner 2026-12-13: free camera, whole map)", () => {
  const cam = () => { const c = new FreeCam(); c.frame(3000, 2000, 1200, 700, 1.4); return c; };
  it("starts centred with the whole map on screen", () => {
    const c = cam();
    expect(c.x).toBe(1500); expect(c.y).toBe(1000);
    expect(3000 * c.zoom).toBeLessThanOrEqual(1200 + 1e-9);
    expect(2000 * c.zoom).toBeLessThanOrEqual(700 + 1e-9);
  });
  it("zooms in no closer than the players, out no further than the whole map, about the cursor", () => {
    const c = cam();
    for (let i = 0; i < 40; i++) c.wheel(-1, 600, 350);
    expect(c.zoom).toBe(1.4);
    const wx = c.x + (900 - 600) / c.zoom;
    c.wheel(1, 900, 350);
    expect(c.x + (900 - 600) / c.zoom).toBeCloseTo(wx, 6); // the point under the cursor stays put
    for (let i = 0; i < 40; i++) c.wheel(1, 600, 350);
    expect(c.zoom).toBeCloseTo(0.35, 6); // 700 / 2000
  });
  it("pans a screen width a second with the keys, follows a drag, and keeps its centre on the platform", () => {
    const c = cam();
    for (let i = 0; i < 40; i++) c.wheel(-1, 600, 350);
    const x0 = c.x;
    c.pan(1, 0, 0.5);
    expect(c.x - x0).toBeCloseTo(0.5 * 1200 / 1.4, 6);
    c.drag(140, 0);
    expect(c.x - x0).toBeCloseTo(0.5 * 1200 / 1.4 - 100, 6);
    c.pan(-1, -1, 60);
    expect(c.x).toBe(0); expect(c.y).toBe(0);
    c.look(2900, 1900);
    expect([c.x, c.y]).toEqual([2900, 1900]);
  });
});

describe("grenade drawing (owner 2026-12-13: no snap back before impact)", () => {
  it("flies on from the snapshot but stops at its landing point", () => {
    const o = { x: 0, y: 0 };
    const f = [1, 100, 100, 120, 0, 0, 160, 100]; // 60 px to go at 120 px/s
    expect(grenadeAt(f, 0.25, o)).toEqual({ x: 130, y: 100 });
    expect(grenadeAt(f, 2, o)).toEqual({ x: 160, y: 100 }); // never past it
    expect(grenadeAt([1, 0, 0, 0, 120, 0], 0.5, o)).toEqual({ x: 0, y: 60 }); // an old row: plain extrapolation
  });
});

describe("holding pen countdown (owner 2026-12-13)", () => {
  it("counts whole seconds down to Go!", () => {
    expect(penText(5)).toBe("Released in 5");
    expect(penText(4.1)).toBe("Released in 5");
    expect(penText(0.2)).toBe("Released in 1");
    expect(penText(0)).toBe("Move to launch"); // owner 2026-12-26: you spawn when you move
  });
  it("a fresh start says you are in your pen, not destroyed", () => {
    expect(penTitle(undefined, undefined).title).toBe("In your holding pen");
    expect(penTitle({ by: "Bot", bt: 1, w: "bolt" }, undefined).title).toBe("Destroyed by Bot's bolt");
  });
});

import { SFX, armorCritical, beltEntered, pickSfx, sfxOpts } from "./skimmerLogic";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync } from "node:fs";
describe("space sounds (owner What's next, 2026-12-13)", () => {
  it("every event's clip is a loaded sk2_ file (or the owner's skimmer_ recording) that exists in public/sfx (step 18: soft harmonic set)", () => {
    for (const v of Object.values(SFX)) for (const n of v.split("|")) {
      expect(n).toMatch(/^(sk2|skimmer)_/);
      expect(readFileSync(new URL("../audio.ts", import.meta.url), "utf8")).toContain(`"${n}"`); // loaded by audio.ts
      // or an Epidemic Sound file (never in git; deploy.sh copies it in, the catalogue check makes sure it is there)
      const epi = readFileSync(new URL("../../public/sfx/CREDITS.txt", import.meta.url), "utf8").includes(`\n  ${n}.mp3: Epidemic Sound (subscription)\n`);
      expect(existsSync(new URL(`../../public/sfx/${n}.mp3`, import.meta.url)) || epi, n).toBe(true);
    }
  });
  it("a special's own sound plays only when the selection changes, and a new pick cuts off the last", () => {
    expect(SFX[pickSfx("ricochet", "seeker")!]).toBe("skimmer_missile");
    expect(SFX[pickSfx("seeker", "grenade")!]).toBe("skimmer_grenade");
    expect(SFX[pickSfx("grenade", "ricochet")!]).toBe("skimmer_bouncy");
    expect(pickSfx("grenade", "grenade")).toBeNull();
    expect(pickSfx("grenade", "unknown")).toBeNull();
    for (const k of ["pickRicochet", "pickSeeker", "pickGrenade"] as const) expect(sfxOpts(k, true).group).toBe("sk-pick");
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8");
    expect(src).toMatch(/const cue = pickSfx\(held\(\), id\);\n\s+if \(cue\) sfx\(cue, true\);/);
    expect(src).toMatch(/armorCritical\(lastMe, g\.me, st\?\.hp \?\? 100\)\) sfx\("armor", true\);[^\n]*\n\s+lastMe = g\.me;/);
  });
  it("armor critical plays once as the hull falls below 25%, never on death, respawn or joining", () => {
    const at = (hp: number, alive = true) => ({ hp, alive });
    expect(armorCritical(at(130), at(124), 500)).toBe(true);
    expect(armorCritical(at(130), at(125), 500)).toBe(false); // exactly 25% is not below
    expect(armorCritical(at(124), at(60), 500)).toBe(false); // already critical
    expect(armorCritical(at(130), at(500, false), 500)).toBe(false); // killed (the pen shows a full hull)
    expect(armorCritical(at(130), at(0, false), 500)).toBe(false);
    expect(armorCritical(at(500, false), at(500), 500)).toBe(false);
    expect(armorCritical(null, at(50), 500)).toBe(false);
    expect(armorCritical(at(50), null, 500)).toBe(false);
  });
  it("the belt hum plays once, as you get on", () => {
    expect(beltEntered(false, true)).toBe(true);
    expect(beltEntered(true, true)).toBe(false);
    expect(beltEntered(true, false)).toBe(false);
  });
});

import { GATE_CHARS } from "./skimmerLogic";
describe("one-way walls (owner What's next 2026-12-13): as skimmer.py's E/W/N/S", () => {
  // a wall column at x = 4 with an east-only gate at row 2
  const rows = ["#########", "#...#...#", "#...E...#", "#...#...#", "#########"];
  const g = new TileGrid(rows, 32);
  it("the gate is a full-tile bar across its way, joined by the walls", () => {
    const i = 2 * 9 + 4;
    expect(GATE_CHARS).toBe("ENSW");
    expect(g.gate[i]).toBe(1);
    expect(Array.from(g.bars.slice(8 * i, 8 * i + 4))).toEqual([141, 64, 6, 32]);
    expect(g.bars[8 * (9 + 4) + 1] + g.bars[8 * (9 + 4) + 3]).toBe(64); // the wall above reaches the gate's edge
  });
  it("ships never cross it, either way (owner rule 40)", () => {
    const b = { x: 80, y: 80, vx: 0, vy: 0 };
    for (let k = 0; k < 60; k++) moveSkiff(b, 1, 0, 96, g);
    expect(b.x).toBeCloseTo(144 - 3 - PHYS.radius, 6);
    const c = { x: 208, y: 80, vx: 0, vy: 0 };
    for (let k = 0; k < 60; k++) moveSkiff(c, -1, 0, 96, g);
    expect(c.x).toBeCloseTo(144 + 3 + PHYS.radius, 6);
  });
  it("shots pass its way only", () => {
    expect(clipShot(g, 80, 80, 200, 80).hit).toBe(0);
    const o = clipShot(g, 200, 80, 80, 80);
    expect(o.hit).toBe(1); expect(o.x).toBeCloseTo(147, 1);
  });
});

import { dmScoreText, DEATHMATCH } from "./skimmerLogic";
describe("Deathmatch HUD text (owner What's next 2026-12-13)", () => {
  it("shows your kills, the leader's and the limit; a watcher sees the top two", () => {
    expect(DEATHMATCH).toBe("deathmatch");
    expect(dmScoreText([3, 7], 30, false)).toBe("You 3  ·  Leader 7  ·  first to 30");
    expect(dmScoreText([9, 4], 30, true)).toBe("Top 9  ·  Next 4  ·  first to 30");
  });
});

import { BoltTracker as BT } from "./skimmerLogic";

describe("owner 2026-12-13: a drawn laser never goes through a wall", () => {
  // column 4, rows 2-3: one 6 px down bar, x 141..147, y 77..115; the % half reflects
  const g = new TG(["......", "......", "....#.", "....#.", "......"], 32);
  const gb = new TG(["......", "......", "....%.", "....%.", "......"], 32);
  const none = () => false;
  it("a remote bolt extrapolated past a wall since its snapshot stops at the wall's face", () => {
    const t = new BT();
    t.sync([[3, 130, 100, 400, 0, 1]], 0, 0, none, g);
    t.sync([[3, 130, 100, 400, 0, 1]], 0.05, 50, none, g); // 150: past the bar if not clipped
    expect(t.list[0].x).toBeLessThanOrEqual(141);
    expect(t.list[0].y).toBe(100);
  });
  it("your predicted bolt from a hull pressed against a wall (muzzle past it) stops at the face", () => {
    const t = new BT();
    t.fire(1, 150, 100, 1, 0, 400, 0, 0, 136, 100); // centre 5 px from the face, muzzle (R + 2 out) beyond the bar
    t.sync([], 0, 50, none, g);
    expect(t.list[0].x).toBeLessThanOrEqual(141);
  });
  it("a remote bolt reflects at a bounce wall face before the server says", () => {
    const t = new BT();
    t.sync([[4, 130, 100, 400, 0, 1]], 0, 0, none, gb);
    t.sync([[4, 130, 100, 400, 0, 1]], 0.05, 50, none, gb);
    expect(t.list[0].x).toBeLessThan(141);
    expect(t.list[0].dx).toBe(-1);
  });
  it("in the open the head flies on untouched", () => {
    const t = new BT();
    t.sync([[5, 20, 20, 400, 0, 1]], 0.05, 0, none, g);
    expect(t.list[0].x).toBeCloseTo(40, 6);
    expect(t.list[0].dx).toBe(1);
  });
});

describe("status numbers are whole (verifier 2026-12-14: 'Hull 71.42065852155536/500')", () => {
  it("hull rounds up, energy rounds down", async () => {
    const { hullText, energyText } = await import("./skimmerLogic");
    expect(hullText(71.42065852155536, 500)).toBe("Hull 72/500");
    expect(hullText(0.2, 500)).toBe("Hull 1/500");
    expect(hullText(-3, 500)).toBe("Hull 0/500");
    expect(energyText(39.9, 100)).toBe("Energy 39/100");
  });
});

// ------------------------------------------------------------------ bottom panel v3 (feedback batch 1 step 5)
import { BOARD_ROW_H, FEED_ROWS, FEED_ROW_H, KillFeed, PEN_H, PEN_LINES, SK_CENTRE_ROWS, SK_ROW_H, boardHeight, skBarLayout } from "./skimmerLogic";
import { BAR_H, GAP as TILE_GAP, HINT_H, PAD as BAR_PAD, ROW_H, TILE_W, barLayout } from "./commandBarLogic";

describe("bottom panel layout v3 (docs/art/skimmer-skirmish.md; FB7)", () => {
  const span = (b: { x: number; w: number }) => [b.x, b.x + b.w];
  it("the brief's table at 1280 and 1920", () => {
    const a = skBarLayout(1280), b = skBarLayout(1920);
    expect([a.left, a.centre, a.mini, a.board].map(span)).toEqual([[10, 498], [508, 772], [782, 992], [1002, 1270]]);
    expect([b.left, b.centre, b.mini, b.board].map(span)).toEqual([[10, 530], [828, 1092], [1320, 1600], [1610, 1910]]);
  });
  it("hull, energy and the 3 tiles: one 264 px box whose centre is within 8 px of the panel centre", () => {
    for (const w of [1280, 1440, 1500, 1920, 2560]) {
      const c = skBarLayout(w).centre;
      expect(Math.abs(c.x + c.w / 2 - w / 2)).toBeLessThanOrEqual(8);
      const t = barLayout(3, w); // the 3 special tiles fill the centre column exactly
      expect(t.rows).toBe(1);
      expect(3 * t.tileW + 2 * TILE_GAP).toBe(c.w);
    }
  });
  it("no two boxes overlap and all stay inside the panel's padding, 1024 to 2560 px", () => {
    for (let w = 1024; w <= 2560; w += 16) {
      const l = skBarLayout(w);
      const boxes = [l.left, l.centre, l.mini, l.board].map(span);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i][0] - boxes[i - 1][1], `${w} ${i}`).toBeGreaterThanOrEqual(10);
      expect(boxes[0][0]).toBe(10);
      expect(boxes[3][1]).toBeLessThanOrEqual(w - 10);
      expect(l.mini.w).toBeGreaterThanOrEqual(120);
    }
  });
  it("H1/C7: the panel height never changes; the centre column's tracks and the left column fill the 146 px row", () => {
    expect([BAR_H, HINT_H, ROW_H, BAR_PAD]).toEqual([194, 22, 146, 10]);
    expect(SK_ROW_H).toBe(ROW_H);
    expect(SK_CENTRE_ROWS.reduce((a, b) => a + b, 0)).toBe(ROW_H);
    expect(SK_CENTRE_ROWS[5]).toBe(TILE_W); // full-size tiles
    expect(FEED_ROWS * FEED_ROW_H + 6 + PEN_H).toBe(ROW_H); // feed 90 + 6 + pen 50
    expect(PEN_LINES * 16).toBeLessThanOrEqual(PEN_H - 2);
  });
  it("hud.css: the grid is scoped to .sk-bar; the shared .cmdbar rule is untouched", () => {
    const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
    const rule = /\.cmdbar\.sk-bar \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(rule).toContain("grid-template-columns: minmax(0, 1fr) 264px minmax(0, 1fr)");
    expect(rule).toContain(`grid-template-rows: ${SK_CENTRE_ROWS.map((r) => `${r}px`).join(" ")}`);
    expect(css).toMatch(/\n\.cmdbar \{ --tile-w: 84px; position: absolute; left: 0; right: 0; bottom: 0; display: flex;/);
    expect(css).toMatch(/\.sk-fn \{[^}]*max-width: 42%;[^}]*text-overflow: ellipsis/);
    expect(css).toMatch(/\.sk-fa, \.sk-ft \{ flex: none;/); // the arrow and "(cause)" never shrink
    expect(css).toMatch(/\.sk-feed-row\.sk-k-mine \{ color: var\(--hud-brass-hi\); \}/);
    expect(css).toMatch(/\.sk-feed-row\.sk-k-death \{ color: var\(--hud-danger-text\); \}/);
    expect(css).toMatch(/\.sk-pen \{[^}]*-webkit-line-clamp: 3/);
    expect(css).toMatch(/\.sk-bs \{ flex: none;/); // board stats never cut
  });
  it("12 players at 1280: every board row fits (6 a column; 24 ships at 4 teams also 6 a column)", () => {
    expect(boardHeight(6)).toBe(16 + 2 + 6 * BOARD_ROW_H);
    expect(boardHeight(6)).toBeLessThanOrEqual(SK_ROW_H);
    // a 2-team row at 1280 (2 columns of 129 px): the widest stats ("99 · 99/99", 11 px, ~6.6 px a char) leave a name
    const col = (skBarLayout(1280).board.w - 10) / 2;
    expect(col).toBe(129);
    expect("99 · 99/99".length * 6.6 + 6).toBeLessThan(col - 30);
  });
  it("12-character names at 1280: the feed's arrow and (cause) stay whole, the pen countdown is on its first line", () => {
    const inner = skBarLayout(1280).left.w - 16; // the feed's padding
    const charW = 7.3; // 600 12px system-ui, generous
    for (const w of ["bolt", "ricochet", "seeker", "grenade"]) {
      const f = new KillFeed();
      f.push({ by: "Maximilian12", v: "Bartholomew9", w }, "x", { bolt: { name: "laser", counter: "" },
        ricochet: { name: "bouncing laser", counter: "" }, seeker: { name: "missile", counter: "" }, grenade: { name: "grenade", counter: "" } });
      const r = f.rows[0];
      const fixed = (" → ".length + r.tail.length) * charW;
      expect(fixed + 2 * 3 * charW, w).toBeLessThan(inner); // the names keep >= 3 characters + "…" each
      expect(r.tail).toMatch(/^ \((laser|bouncing laser|missile|grenade)\)$/);
    }
    const pen = `${penText(29)} · Destroyed by Maximilian12's bouncing laser. Counter: Keep reversing and stay out of corridors: it banks round corners but has travel time.`;
    expect(pen.startsWith("Released in 29")).toBe(true);
    expect("Released in 29 · ".length * charW).toBeLessThan(inner); // the countdown is whole on line 1 (3 lines, cut at the end)
  });
  it("KillFeed: no killer reads 'V destroyed (cause)'; bot suffixes dropped; your own death is rust", () => {
    const f = new KillFeed();
    f.push({ by: null, v: "Hugo (bot)", vid: "h", w: "seeker" }, "me");
    f.push({ by: "Me", kid: "me", v: "Me", vid: "me", w: "grenade" }, "me");
    expect(f.rows.map((r) => [r.by, r.v, r.tail, r.kind])).toEqual([["Me", "Me", " (grenade)", "death"], ["", "Hugo", " destroyed (missile)", "other"]]);
    expect(f.push({ i: 5, by: "A", v: "B", w: "bolt" }, "me")).toBe(true);
    expect(f.push({ i: 5, by: "A", v: "B", w: "bolt" }, "me")).toBe(false);
    expect(f.version).toBe(3);
  });
});

// ------------------------------------------------------------------------------------------------ power-ups (feedback 140fa5ba, step 4)
import { BoltTracker, Canisters, MSG_CHARS, SFX_VOL, TIMED, POWER_TILE, WELL_COUNTER, cycleIds, lobAt, powerHint, takenLines, tickSecs, timedRow, timedRows, type PowerStatic } from "./skimmerLogic";
describe("power-ups: cycle, tiles and texts", () => {
  const ids = ["ricochet", "seeker", "grenade"];
  const pw: PowerStatic = { spots: [[100, 60, 24]], ids: ["speed", "armor", "health", "emp", "gas", "gravity"], n: {
    speed: { time: 900, factor: 1.6 }, armor: { time: 900, hull: 50 }, health: { time: 900, hull: 50 },
    emp: { time: 900, max: 1, off: 150, speed: 400 }, gas: { time: 900, max: 2, life: 150 }, gravity: { time: 900, max: 2, life: 90 } } };

  it("the cycle takes in the timed weapons you have, in their fixed places, and only those", () => {
    expect(cycleIds(ids, undefined, undefined)).toBe(ids); // the option off: today's list, the same object
    expect(cycleIds(ids, pw, {})).toBe(ids);
    for (const [w, want] of [[[[3, 1, 0, 900]], ["emp"]], [[[5, 2, 0, 9], [3, 0, 0.5, 9]], ["emp", "gravity"]], [[[4, 1, 0, 1]], ["gas"]]] as [number[][], string[]][])
      expect(cycleIds(ids, pw, { w })).toEqual([...ids, ...want]);
    const c = cycleIds(ids, pw, { w: [[4, 1, 0, 1]] });
    expect(nextSpecial(c, "grenade")).toBe("gas");
    expect(nextSpecial(c, "gas")).toBe("ricochet");
    expect(nextSpecial(c, "ricochet", -1)).toBe("gas");
    expect(nextSpecial(ids, "gas")).toBe("ricochet"); // it ran out before the press
  });
  it("a timed weapon's row: charges, refill bar, whole seconds left (rounded up)", () => {
    expect(timedRows(pw, { w: [[5, 1, 0.4, 701], [3, 1, 0, 1]] }, "gravity").map((r) => [r.id, r.name, r.n, r.max, r.fill, r.secs, r.held]))
      .toEqual([["emp", "EMP", 1, 1, 1, 1, false], ["gravity", "Gravity", 1, 2, 0.4, 24, true]]);
    expect(timedRows(pw, undefined, undefined)).toEqual([]);
    expect(timedRow("emp", undefined, { w: [[3, 1, 0, 1]] })).toBeUndefined();
    expect(tickSecs(150)).toBe(5);
    expect(Object.keys(POWER_TILE)).toEqual([...ids, ...TIMED]);
  });
  it("the hint row: disabled first, then the boosts' seconds; nothing without any", () => {
    expect(powerHint(undefined)).toBe("");
    expect(powerHint({ sh: 40, w: [[3, 1, 0, 5]] })).toBe("");
    expect(powerHint({ b: 700, a: [50, 60], h: [10, 31], ds: 120 })).toBe("Weapons disabled 4 s \u00b7 Speed 24 s \u00b7 Armor 2 s \u00b7 Health 2 s");
  });
  it("every pick-up line fits the message line of a 1280 px window; a weapon's second line names the real keys", () => {
    for (const id of pw.ids) {
      const l = takenLines(id, pw);
      expect(l.length, id).toBe((TIMED as readonly string[]).includes(id) ? 2 : 1);
      // (the EMP's line is one character over the rule of thumb: measured in Chrome it is 154 of the 180 px)
      for (const t of l) expect(t.length, t).toBeLessThanOrEqual(MSG_CHARS + (id === "emp" ? 1 : 0));
    }
    expect(takenLines("health", pw)).toEqual(["Health: repairs 50 hull"]);
    expect(takenLines("speed", pw)).toEqual(["Speed: 60% faster, 30 s"]);
    expect(takenLines("emp", pw)).toEqual(["EMP: disables weapons 5 s", "Wheel or Q to select it"]);
    expect(takenLines("next year's", pw)).toEqual([]); // a newer room's power-up
  });
  it("the two new death texts", () => {
    const causes = { gas: { name: "gas", counter: "Leave the cloud: it lasts 5\u00a0s and stops at walls." }, grenade: { name: "grenade", counter: "Move." } };
    expect(deathText({ by: "Ann", bt: 1, w: "gas" }, causes)).toEqual({ title: "Destroyed by Ann's gas", counter: "Leave the cloud: it lasts 5\u00a0s and stops at walls." });
    expect(deathText({ by: null, bt: 1, w: "gas" }, causes).title).toBe("Destroyed by gas");
    expect(deathText({ by: "Ann", bt: 1, w: "grenade", gv: 1 }, causes)).toEqual({ title: `Destroyed by Ann's grenade. ${WELL_COUNTER}`, counter: "" });
    expect(deathText({ by: "Ann", bt: 1, w: "grenade" }, causes).counter).toBe("Move.");
  });
  it("sounds: others' gas and wells nearly as loud as yours", () => {
    for (const k of ["gas", "well"] as const) expect(sfxOpts(k, false).vol / SFX_VOL[k][0]).toBeGreaterThan(0.7);
  });
});

describe("power-ups: what the drawing works out", () => {
  it("a canister flies from where it was first seen to its landing point, on one clock, and never past it", () => {
    const c = new Canisters();
    c.feed([[7, 0, 0, 300, 0, 1, 300, 0, 1]], 10);
    const k = c.list.find((o) => o.id === 7)!;
    expect(lobAt(k, 10)).toBe(0);
    expect(lobAt(k, 10.5)).toBeCloseTo(0.5);
    c.feed([[7, 60, 0, 300, 0, 1, 300, 0, 1]], 10.23); // 30 ms late: it doesn't jump
    expect(lobAt(k, 10.5)).toBeCloseTo(0.5);
    c.feed([[7, 120, 0, 300, 0, 1, 300, 0, 1]], 10.6); // 0.2 s late: back in step
    expect(lobAt(k, 10.6)).toBeCloseTo(0.4);
    expect(lobAt(k, 99)).toBe(1);
    c.feed([], 11);
    expect(c.list.every((o) => o.id < 0)).toBe(true);
    c.feed(Array.from({ length: 40 }, (_, i) => [i, 0, 0, 1, 0, 0, 9, 9, 0]), 12); // more than the pool: no throw
    expect(c.list.every((o) => o.id >= 0)).toBe(true);
  });
  it("armor and disabled reach the drawing; the armor's end is stamped once, and never by a death or a ship out of sight", () => {
    const b = new SkiffBlender(), A = [sk("a", 0, 0, { ar: 1, ds: 1 })], N = [sk("a", 0, 0)];
    expect(b.blend(A, A, 1, 1000)[0]).toMatchObject({ ar: true, ds: true });
    expect(b.list[0].arEnd).toBeUndefined();
    expect(b.blend(A, N, 0.5, 2000)[0]).toMatchObject({ ar: false, ds: false, arEnd: 2000 });
    expect(b.blend(A, N, 0.9, 2016)[0].arEnd).toBe(2000);
    b.blend(A, A, 1, 3000);
    expect(b.blend(A, [sk("a", 0, 0, { pn: 1 })], 1, 4000)[0].arEnd).toBe(2000); // died with it
    b.blend(A, A, 1, 5000);
    b.blend([], [], 1, 6000);
    expect(b.blend(N, N, 1, 7000)[0].arEnd).toBe(2000); // it ran out off screen
  });
  it("disabled: the lasers drawn here that the server never fired go, the ones it fired stay", () => {
    const t = new BoltTracker(); t.marks = true;
    t.fire(5, 0, 0, 1, 0, 400, 0, 0); t.fire(6, 0, 0, 1, 0, 400, 0, 200);
    t.disable([[90, 10, 0, 400, 0, 0, 5], [91, 0, 0, 400, 0, 1]]);
    expect(t.list.map((b) => b.seq)).toEqual([5]);
    t.disable([]);
    expect(t.list).toEqual([]);
  });
});

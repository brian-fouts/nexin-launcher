// Step 6a (cto SH7 + CL1): the client's shade and light agree with the server's. The server's answers come from
// scripts/fang-map-export.py (fangShadeSamples.json); the points are drawn by the shared PRNG, not stored.
import { describe, expect, it } from "vitest";
import map from "./fangMap.json";
import samples from "./fangShadeSamples.json";
import maskFx from "./fangShadeMask.json";
import { CONE, SHADE_MARGIN, rayHits } from "./fangCrowns";
import { ClientShade, COVER_R, DOOR_DEPTH, DOOR_LIP, DOOR_W, LIFT, ROOFED, doorRects, maskBand, maskCompare, mulberry32, unpackBits, type Box, type ShadeMap } from "./fangShade";
import { BUCKETS, DEEP_LIGHT, MOON_LIGHT, MOON_SHADE_LIGHT, POOL_EDGE, SHADE_LIGHT, SUN_LIGHT, T_DETECT, light, pool, sunOf } from "./fangSun";

const m = map as unknown as ShadeMap & { play: number[]; village: { x: number; y: number } };
const { x: vx, y: vy } = m.village;

function points(seed: number, n: number, [x0, y0, x1, y1]: number[]): [number, number][] {
  const r = mulberry32(seed);
  return Array.from({ length: n }, () => { const x = x0 + (x1 - x0) * r(); return [x, y0 + (y1 - y0) * r()] as [number, number]; });
}

describe("fangShade mirrors fang_shade.py (SH7)", () => {
  it("shares the constants and the point PRNG with the Python", () => {
    expect([samples.lift, samples.cover_r, samples.roofed, samples.buckets]).toEqual([LIFT, COVER_R, ROOFED, BUCKETS]);
    const r = mulberry32(1);
    expect([r(), r(), r()].map((v) => Math.round(v * 1e9))).toEqual([627073941, 2735721, 527447040]); // the Python's
  });

  it("raycasting the client's casters toward fangSun gives the server's shade at >= 99% of 3 000 points", () => {
    expect(samples.sh7.length).toBe(6);
    let agree = 0, total = 0;
    samples.sh7.forEach((c, i) => {
      const sun = sunOf(c.u);
      expect(sun[0]).toBeCloseTo(c.sun[0], 4); expect(sun[1]).toBeCloseTo(c.sun[1], 4);
      const boxes = c.boxes as Box[];
      const s = new ClientShade(m, boxes);
      const area = boxes.length ? [vx - 45, vy - 45, vx + 45, vy + 45] : m.play;
      const pts = points(1000 + i, 500, area);
      expect(c.depth.length).toBe(500);
      let mine = 0;
      pts.forEach(([x, y], k) => {
        const server = Number(c.depth[k]);
        if (s.depth(x, y, sun, 2) === server) mine++;
      });
      expect(mine / 500, `share ${c.u}${boxes.length ? " + 20 built" : ""}`).toBeGreaterThanOrEqual(0.99);
      agree += mine; total += 500;
    });
    expect(agree / total).toBeGreaterThanOrEqual(0.99);
    // the cases hold sun, shade and deep shade, and the built case's boxes do shade
    const all = samples.sh7.map((c) => c.depth).join("");
    for (const d of "012") expect(all).toContain(d);
    expect(new ClientShade(m, samples.sh7[5].boxes as Box[]).depth(0, 0, [180, 50]) >= 0).toBe(true);
  });
});

describe("light (CL1): the same model as fang_sun.py", () => {
  it("N13 constants, and the pool's edge is the detection threshold", () => {
    expect(samples.light).toEqual({ SUN_LIGHT, SHADE_LIGHT, DEEP_LIGHT, MOON_LIGHT, MOON_SHADE_LIGHT, T_DETECT });
    expect(samples.pool_edge).toBe(POOL_EDGE);
    for (const r of [10, 18]) { expect(pool(r, r)).toBeCloseTo(0.4, 6); expect(pool(r + 0.01, r)).toBe(0); expect(pool(0, r)).toBe(1); }
    expect(light(false, 0)).toBe(1); expect(light(false, 1)).toBe(0.3); expect(light(false, 2)).toBe(0.15);
    expect(light(true, 0, [pool(5, 10)])).toBeCloseTo(0.85, 6);
  });

  it("client light within 0.02 of the server's at 2 000 points x 6 day / night shares", () => {
    expect(samples.cl1.length).toBe(6);
    const s = new ClientShade(m);
    samples.cl1.forEach((c, i) => {
      const area = c.night || c.torches ? [vx - 60, vy - 60, vx + 60, vy + 60] : m.play;
      const pts = points(2000 + i, 2000, area);
      let off = 0;
      pts.forEach(([x, y], k) => {
        const pools = c.torches ? samples.lights.map(([lx, ly, r]) => pool(Math.hypot(lx - x, ly - y), r)) : [];
        const mine = light(c.night, c.night ? 0 : s.depth(x, y, sunOf(c.u), 2), pools);
        if (Math.abs(mine - c.v[k] / 1000) > 0.02) off++;
      });
      expect(off / 2000, `${c.night ? "night" : "day"} ${c.u}`).toBeLessThanOrEqual(0.01); // the SH7 1% shade allowance
    });
    const night = samples.cl1.filter((c) => c.night).flatMap((c) => c.v);
    expect(Math.min(...night)).toBe(MOON_LIGHT * 1000); // moonlight away from the torches
    expect(Math.max(...night)).toBeGreaterThan(T_DETECT * 1000); // and pools near them
  });
});

describe("the SH7 harness verdict (scripts/fang-shade-mask.mjs)", () => {
  it("counts agreement and flags only mismatches away from a shadow edge; skipped cells don't count", () => {
    const w = 6, h = 4, server = new Uint8Array(w * h), client = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < 3; i++) server[j * w + i] = 1; // shade on the west half
    client.set(server);
    expect(maskCompare(server, client, w, h)).toMatchObject({ cells: 24, agree: 24, far: 0, pass: true });
    client[1 * w + 3] = 1; // the shadow one cell longer: at the edge
    expect(maskCompare(server, client, w, h)).toMatchObject({ agree: 23, far: 0, pass: true });
    client[2 * w + 5] = 1; // a shaded speck 3 cells into the sun: away from any edge
    const r = maskCompare(server, client, w, h);
    expect(r).toMatchObject({ far: 1, pass: false, farAt: [2 * w + 5] });
    expect(r.depth).toEqual([0, 0, 0, 1, 0, 0, 0]); // the speck's distance to the server's shadow: 3 cells
    const skip = new Uint8Array(w * h); skip[2 * w + 5] = 1;
    expect(maskCompare(server, client, w, h, skip)).toMatchObject({ cells: 23, far: 0, pass: true });
  });
  it("below 20 degrees of sun only isolated specks may stand off an edge: < 12 deg <= 3 cells, <= 40; 12-20 deg <= 2, <= 20 (cto rulings)", () => {
    const w = 20, h = 20, server = new Uint8Array(w * h), client = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < 5; i++) server[j * w + i] = 1;
    client.set(server);
    client[5 * w + 15] = 1; client[5 * w + 16] = 1; // one 2-cell speck deep in the sun
    expect(maskCompare(server, client, w, h, undefined, 12)).toMatchObject({ far: 2, biggest: 2, lowSun: true, pass: true });
    expect(maskCompare(server, client, w, h, undefined, 30)).toMatchObject({ far: 2, pass: false }); // >= 20 degrees: 1-cell rule
    client[5 * w + 17] = 1; // the speck grows to 3 cells: fails at 12-20 degrees ...
    expect(maskCompare(server, client, w, h, undefined, 12)).toMatchObject({ biggest: 3, pass: false });
    expect(maskCompare(server, client, w, h, undefined, 11)).toMatchObject({ biggest: 3, pass: true }); // ... allowed below 12 (ruling 2)
    client[5 * w + 18] = 1; // 4 cells: fails in every band
    expect(maskCompare(server, client, w, h, undefined, 11)).toMatchObject({ biggest: 4, pass: false });
    expect(maskBand(11)?.far).toBe(40); expect(maskBand(15)?.far).toBe(20); expect(maskBand(20)).toBeNull();
  });
  it("unpacks the export's bit layers", () => {
    expect([...unpackBits(btoa(String.fromCharCode(0b101, 0b1)), 10)]).toEqual([1, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  });
});

describe("SH7 mask readout samples where the server does (verifier 6a)", () => {
  it("the mask reads one pixel centred on each cell centre (odd pixels per cell)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    const px = Number(/export const MASK_PX = (\d+);/.exec(src)?.[1]);
    expect(px % 2).toBe(1);
    expect(src).toContain("px = MASK_PX");
    // the cell centre (i + 0.5) * px floors to the pixel whose centre it is
    for (let i = 0; i < 20; i++) expect(Math.floor((i + 0.5) * px) + 0.5).toBeCloseTo((i + 0.5) * px, 9);
  });
  it("boulders cast and shade from the smooth BOULDER ellipsoid on the client (live 6a: no 20-face corners)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const scene: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    const shade: string = readFileSync(new URL("./fangShade.ts", import.meta.url), "utf8");
    expect(scene).toContain("const ball = boulderGeometry();"); // the rocks' shadow proxy
    expect(shade).toContain("shape: BOULDER, c: [cx, cy, cz], rh: rx, rv: rz, ry"); // the client's shade test
  });
  it("a centimetre graze is sun on the client too (SHADE_MARGIN, the server's)", () => {
    const rb = 2 / Math.sqrt(Math.cos(Math.PI / 12)), hh = 5, tip = hh - (SHADE_MARGIN * Math.hypot(hh, rb)) / rb;
    expect(rayHits(CONE, 0, 0, 0, 2, hh, -9, 0, tip + 0.005, 1, 0, 0)).toBe(false);
    expect(rayHits(CONE, 0, 0, 0, 2, hh, -9, 0, tip - 0.05, 1, 0, 0)).toBe(true);
  });
});

describe("the Hollow's roofed doorway (owner 2026-12-18)", () => {
  it("shares the server's numbers and rects (fang_shade.DOOR_*, doors)", () => {
    expect([samples.door.lip, samples.door.depth, samples.door.lane_w]).toEqual([DOOR_LIP, DOOR_DEPTH, DOOR_W]);
    expect(doorRects(m).map((r) => r.map((v) => Math.round(v * 1e6) / 1e6))).toEqual(samples.door.rects.map((r) => r.map((v) => Math.round(v * 1e6) / 1e6)));
    expect(doorRects(m).length).toBe(2);
  });

  it("is deep shade at all 72 buckets on the client too", () => {
    const shade = new ClientShade(m);
    // sample points clamped into the rect (a summed 0.7 step can overshoot its edge by a float ulp)
    for (const [x0, y0, x1, y1] of doorRects(m)) for (let x = x0; x <= x1 + 1e-9; x += 0.7) for (let y = y0; y <= y1 + 1e-9; y += 0.5)
      for (let b = 0; b < BUCKETS; b++) {
        const px = Math.min(x, x1), py = Math.min(y, y1);
        expect(shade.depth(px, py, sunOf((b + 0.5) / BUCKETS)), `${px},${py} bucket ${b}`).toBe(2);
      }
  });

  it("the SH7 harness skip mask holds every doorway cell (roofed covers stay out of the mask compare)", () => {
    const { x0, y0, w, h, c } = maskFx.grid;
    const skip = unpackBits(maskFx.covers, w * h);
    let n = 0;
    for (const [dx0, dy0, dx1, dy1] of doorRects(m)) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const px = x0 + (i + 0.5) * c, py = y0 + (j + 0.5) * c;
      if (px < dx0 || px > dx1 || py < dy0 || py > dy1) continue;
      n++;
      expect(skip[j * w + i], `${px},${py}`).toBe(1);
    }
    expect(n).toBeGreaterThan(2);
  });
});

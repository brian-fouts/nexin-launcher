// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import maps from "./blingMaps.fixture.json";
import atlasJson from "../../public/art-textures/bling/ground-dressing.json";
import {
  buildMask, DRESS_CELL, type DressStatic, forkAprons, GARAGE_H, GARAGE_W, GRASS, hashCell, MAX_STAMP_R,
  type Atlas, plotGates, stampRadius, stampsIn, TILE_STAMPS_MAX, YARD, CLEAR, RUT_GAUGE, RUT_LEAD, RUT_PIVOT, RUT_R, cellStamps, DRESS_MIN_LOD, FORK_GAP,
} from "./blingDressing";
import { polyArea, roadCentre, roadPolys, ROAD_HW, TILE_PX } from "./blingMap";

const atlas = atlasJson as unknown as Atlas;
const layouts = maps as unknown as Record<string, DressStatic>;
const DIR = new URL("../../public/art-textures/bling/", import.meta.url);

describe("dressing atlas (brief check f)", () => {
  it("is one atlas <= 1024 x 1024 and all new ground art is <= 1 MB", () => {
    const png = readFileSync(new URL("ground-dressing.webp", DIR)) as Uint8Array;
    // WebP VP8X header: canvas width/height - 1 as 24-bit little endian at bytes 24 and 27
    const w = 1 + (png[24] | (png[25] << 8) | (png[26] << 16)), h = 1 + (png[27] | (png[28] << 8) | (png[29] << 16));
    expect([w, h]).toEqual([atlas.w, atlas.h]);
    expect(w).toBeLessThanOrEqual(1024);
    expect(h).toBeLessThanOrEqual(1024);
    const total = (readdirSync(DIR) as string[]).reduce((s, f) => s + (statSync(new URL(f, DIR)).size as number), 0);
    expect(total).toBeLessThanOrEqual(1024 * 1024);
    expect(readdirSync(DIR)).toContain("CREDITS.txt");
  });
  it("every frame lies inside the atlas", () => {
    for (const [name, [x, y, fw, fh]] of Object.entries(atlas.frames)) {
      expect(x >= 0 && y >= 0 && x + fw <= atlas.w && y + fh <= atlas.h, name).toBe(true);
    }
  });
});

describe("dressing placement", () => {
  for (const [name, st] of Object.entries(layouts)) {
    const m = buildMask(st), all = stampsIn(m, atlas, [0, 0, st.size, st.size], 2);
    it(`${name}: dresses the ground at all`, () => {
      expect(all.length).toBeGreaterThan(st.size / 40);
      expect(all.some((s) => m.at(s.x, s.y) === YARD)).toBe(true);
    });
    it(`${name}: every yard reads as trampled earth (art review 2026-12-14 fix 3: scuffs, straw, paired ruts, debris)`, () => {
      for (const [x, y, w, h] of st.plots) {
        const inYard = all.filter((s) => s.x >= x && s.y >= y && s.x < x + w && s.y < y + h);
        const n = (re: RegExp) => inYard.filter((s) => re.test(s.f)).length;
        expect(n(/^sf/), `scuffs ${x},${y}`).toBeGreaterThanOrEqual(6);
        expect(n(/^st/), `straw ${x},${y}`).toBeGreaterThanOrEqual(1);
        expect(n(/^ra/), `ruts ${x},${y}`).toBeGreaterThanOrEqual(1);
        expect(n(/^ra/), `ruts ${x},${y}`).toBeLessThanOrEqual(2); // one or two curving pairs, never a frame
        expect(n(/^(pl|de)/), `debris ${x},${y}`).toBeLessThanOrEqual(8); // a little debris, not a junkyard
      }
    });
    it(`${name}: nothing on a road, gate apron, wall or the Garage, or off the map`, () => {
      const centre = (st.roads ?? []).flatMap((road) => roadCentre(road));
      const bad: string[] = [];
      for (const s of all) {
        const r = stampRadius(atlas, s) * 0.8, at = `${s.f}@${Math.round(s.x)},${Math.round(s.y)}`;
        if (!(s.x - r >= 0 && s.y - r >= 0 && s.x + r <= st.size && s.y + r <= st.size)) bad.push(`off map ${at}`);
        for (const [x, y, w, h] of st.walls) { // walls (plus their stone): the stamp's disc stays off
          const dx = Math.max(x - s.x, 0, s.x - x - w), dy = Math.max(y - s.y, 0, s.y - y - h);
          if (Math.hypot(dx, dy) <= r * 0.5) bad.push(`wall ${at}`);
        }
        for (const p of st.plots) { // the Garage and the gate aprons
          const cx = p[0] + p[2] / 2, cy = p[1] + p[3] / 2;
          if (Math.abs(s.x - cx) <= GARAGE_W / 2 && Math.abs(s.y - cy) <= GARAGE_H / 2) bad.push(`garage ${at}`);
          for (const [gx, gy] of plotGates(p)) if (Math.hypot(s.x - gx, s.y - gy) <= 85) bad.push(`gate ${at}`);
        }
        for (const [x, y] of centre) if (Math.abs(s.x - x) <= ROAD_HW && Math.abs(s.y - y) <= ROAD_HW && Math.hypot(s.x - x, s.y - y) <= ROAD_HW) bad.push(`road ${at}`);
        const v = m.at(s.x, s.y), flat = /^(sf|st|ra)/.test(s.f); // flat yard decals may lie on CLEAR trodden ground
        if (v !== GRASS && v !== YARD && !(flat && v === CLEAR)) bad.push(`mask ${v} ${at}`);
        if (!flat && v === CLEAR) bad.push(`not flat on CLEAR ${at}`);
        if (s.f.startsWith("ra")) { // a rut's whole body (both grooves, berms, lead-ins): off walls, the Garage and gates
          const f = atlas.frames[s.f], c = Math.cos(s.rot), sn = Math.sin(s.rot), o = (RUT_PIVOT - f[2] / 2) * f[4];
          const pts: [number, number][] = [];
          for (const side of [-RUT_GAUGE / 2 - 8, 0, RUT_GAUGE / 2 + 8]) {
            const R = RUT_R + side;
            for (let k = 0; k <= 24; k++) { const th = Math.PI * (1 + k / 48); pts.push([o + R * Math.cos(th), o + R * Math.sin(th)]); }
            for (let l = 0; l <= RUT_LEAD; l += 7) { pts.push([o - R, o + l]); pts.push([o + l, o - R]); }
          }
          for (const [fx, fy] of pts) {
            const x = s.x + (fx * c - fy * sn) * s.s, y = s.y + (fx * sn + fy * c) * s.s;
            for (const [wx, wy, ww, wh] of st.walls) if (x > wx - 10 && x < wx + ww + 10 && y > wy - 10 && y < wy + wh + 10) bad.push(`rut on wall ${at}`);
            for (const p of st.plots) {
              const cx = p[0] + p[2] / 2, cy = p[1] + p[3] / 2;
              if (Math.abs(x - cx) <= GARAGE_W / 2 && Math.abs(y - cy) <= GARAGE_H / 2) bad.push(`rut under garage ${at}`);
              for (const [gx, gy] of plotGates(p)) if (Math.hypot(x - gx, y - gy) <= 85) bad.push(`rut on gate ${at}`);
            }
          }
          if (RUT_R * s.s < 150) bad.push(`rut turn too tight ${at}`);
        }
      }
      expect(bad.slice(0, 5)).toEqual([]);
    });
    it(`${name}: <= ${TILE_STAMPS_MAX} stamps a tile at every LOD`, () => {
      for (const lod of [0.5, 0.707, 1, 1.414, 2]) {
        const side = TILE_PX / lod;
        for (let y = 0; y < st.size; y += side) for (let x = 0; x < st.size; x += side) {
          expect(stampsIn(m, atlas, [x, y, x + side, y + side], lod).length).toBeLessThanOrEqual(TILE_STAMPS_MAX);
        }
      }
      expect(stampsIn(m, atlas, [0, 0, st.size, st.size], DRESS_MIN_LOD / 2)).toEqual([]); // overview, minimap
    });
  }
});

describe("dressing seams (brief check e)", () => {
  const st = layouts.ring8, m = buildMask(st);
  const key = (s: { f: string; x: number; y: number }) => `${s.f}@${s.x.toFixed(3)},${s.y.toFixed(3)}`;
  it("the hash is deterministic and spread", () => {
    expect(hashCell(3, 4, 5)).toBe(hashCell(3, 4, 5));
    const v = Array.from({ length: 4000 }, (_, k) => hashCell(k % 63, k >> 6, 7));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...v)).toBeLessThan(1);
    expect(v.reduce((s, x) => s + x, 0) / v.length).toBeCloseTo(0.5, 1);
  });
  it("a stamp across a tile edge is drawn by both tiles, identically, at every LOD", () => {
    for (const lod of [0.5, 1, 2]) {
      const side = TILE_PX / lod;
      for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx + 1 < st.size / side && tx < 4; tx++) {
        const A = [tx * side, ty * side, (tx + 1) * side, (ty + 1) * side] as [number, number, number, number];
        const B = [A[2], A[1], A[2] + side, A[3]] as [number, number, number, number];
        const a = new Set(stampsIn(m, atlas, A, lod).map(key)), b = new Set(stampsIn(m, atlas, B, lod).map(key));
        for (const s of stampsIn(m, atlas, [A[2] - 0.01, A[1], A[2] + 0.01, A[3]], lod)) {
          if (Math.abs(s.x - A[2]) < stampRadius(atlas, s)) { expect(a.has(key(s))).toBe(true); expect(b.has(key(s))).toBe(true); }
        }
      }
    }
  });
  it("the stamps of a place do not depend on the tile or the LOD asking", () => {
    const box: [number, number, number, number] = [2000, 2000, 3000, 3000];
    const one = stampsIn(m, atlas, box, 2).filter((s) => stampRadius(atlas, s) * 0.5 * 2 >= 3).map(key);
    const two = stampsIn(m, atlas, [1000, 1000, 4000, 4000], 2).filter((s) => one.includes(key(s))).map(key);
    expect(two.sort()).toEqual([...one].sort());
    expect(cellStamps(m, atlas, 20, 20)).toEqual(cellStamps(buildMask(st), atlas, 20, 20));
    for (const lay of Object.values(layouts)) { // the query margin covers the farthest-reaching stamp
      const all = stampsIn(buildMask(lay), atlas, [0, 0, lay.size, lay.size], 2);
      expect(Math.max(...all.map((x) => stampRadius(atlas, x)))).toBeLessThanOrEqual(MAX_STAMP_R);
    }
    expect(DRESS_CELL).toBe(128);
  });
});

describe("fork aprons (brief check k: no grass wedge in a split)", () => {
  it("fill between routes out of one gate, with the road polygons' winding", () => {
    for (const [name, st] of Object.entries(layouts)) {
      const roads = st.roads ?? [], sign = polyArea(roadPolys(roads[0]).dirt[0].pts);
      const aprons = forkAprons(roads, sign);
      if (name === "ring8") expect(aprons.length, name).toBeGreaterThan(4);
      for (const a of aprons) expect(Math.sign(polyArea(a.pts)), name).toBe(Math.sign(sign));
    }
  });
  it("stop where the two paths are FORK_GAP apart", () => {
    const st = layouts.ring8, roads = st.roads ?? [];
    const aprons = forkAprons(roads, 1);
    for (const a of aprons) {
      const [, , w, h] = a.box;
      expect(Math.max(w, h)).toBeLessThanOrEqual(600 + 2 * ROAD_HW + FORK_GAP);
    }
  });
});

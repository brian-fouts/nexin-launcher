import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { flareOpen, BANK_SWITCH, COUNTS, FOG_ALLY_R, FOG_FEATHER, FOG_SPILL, FOG_ADD, FOG_TINT, FOG_TIP_R, addAt, fogged, KEEP_CLEAR, MU, SIZES, bankDressing, baseFog, defaultShops,
  dressArea, enemyRange, flareSig, fogAt, mapDressing, rectGap, revealClear, revealSet, revealSources, revealStops, unionClear, type Reveal } from "./chonkBankLogic";
import { mudEdge, waterEdge } from "./chonkArt";
import { terrainKey, type View } from "./chonkTerrain";
import { FLARE, hookAt, walkerAt } from "./chonkBankScene";

const MAP = { w: 1628, h: 612, river: [540, 1088] as [number, number] };
const V: View = { cw: 1280, ch: 435.25, s: 0.711, ox: 61, oy: 0, dpr: 2 };

describe("the switch (plan step 4: live play is rockless, the same deploy as the server's ROCKS = [])", () => {
  it("is on by default and the terrain cache tells the two looks apart", () => {
    expect(BANK_SWITCH.rockless).toBe(true);
    const m = { ...MAP, rocks: [[400, 0, 46, 119]] as [number, number, number, number][] };
    expect(terrainKey(m, V, true, true)).not.toBe(terrainKey(m, V, true, false));
    expect(terrainKey(m, V, true)).toBe(terrainKey(m, V, true, false));
  });
});

describe("step 4 reveal sources from the server", () => {
  const ex = enemyRange(0, MAP.river, MAP.w);
  it("a thrower the server shows (rv, owner Q4) gets an ally-sized hole; an unflagged enemy none", () => {
    const g: any = { me: { id: "me", tm: 0 }, chonks: [{ id: "me", tm: 0, x: 300, y: 200 }, { id: "e", tm: 1, x: 1400, y: 300, rv: 1 },
      { id: "f", tm: 1, x: 1300, y: 500 }] };
    const set = revealSources(g, 0, ex, revealSet());
    expect(set.nm).toBe(1);
    expect(set.moving[0]).toMatchObject({ x: 1400, y: 300, r: FOG_ALLY_R });
  });
  it("my team's grapple tips reveal like hook tips; the enemy's don't", () => {
    const g: any = { me: { id: "me", tm: 0 }, chonks: [{ id: "me", tm: 0, x: 300, y: 200 }, { id: "a", tm: 0, x: 600, y: 200 },
      { id: "e", tm: 1, x: 1400, y: 300 }], grapples: [["me", 1200, 100, "f"], ["a", 1000, 300, "p"], ["e", 1300, 300, "f"], ["me", 300, 50, "b"]] };
    const set = revealSources(g, 0, ex, revealSet());
    expect(set.nm).toBe(2); // (the last one is far from the enemy bank)
    expect(set.moving.slice(0, 2).map((r) => [r.x, r.y, r.r])).toEqual([[1200, 100, FOG_TIP_R], [1000, 300, FOG_TIP_R]]);
  });
});

describe("rockless bank dressing (brief A)", () => {
  const items = mapDressing(MAP);
  const shops = defaultShops(MAP.w, MAP.h);
  it("both banks get the same kinds and counts, not a mirror copy", () => {
    const [l, r] = [bankDressing(MAP, 0), bankDressing(MAP, 1)];
    for (const k of Object.keys(COUNTS) as (keyof typeof COUNTS)[]) {
      expect(l.filter((d) => d.kind === k).length).toBe(COUNTS[k]);
      expect(r.filter((d) => d.kind === k).length).toBe(COUNTS[k]);
    }
    const mirrored = l.filter((d) => r.some((e) => e.kind === d.kind && Math.abs(MAP.w - e.x - d.x) < 20 && Math.abs(MAP.h - e.y - d.y) < 20)).length;
    expect(mirrored).toBeLessThan(3);
  });
  it("is deterministic", () => {
    expect(mapDressing(MAP)).toEqual(items);
  });
  it("stays on the grass: off the stall's keep-clear ring (spawn slots), the mud and the map edges", () => {
    for (const d of items) {
      const tm = d.x < MAP.river[0] ? 0 : 1;
      expect(d.x < MAP.river[0] || d.x > MAP.river[1]).toBe(true);
      expect(rectGap(d.x, d.y, shops[tm])).toBeGreaterThanOrEqual(KEEP_CLEAR);
      const e = mudEdge(MAP.river, tm, d.y);
      expect(tm === 0 ? d.x < e : d.x > e).toBe(true);
      expect(d.y).toBeGreaterThan(0); expect(d.y).toBeLessThan(MAP.h);
    }
  });
  it("nothing raised or bigger than the brief's sizes: pebbles a fist at most, bones 20-40 cm, one skull a bank", () => {
    for (const d of items) {
      const [lo, hi] = SIZES[d.kind];
      expect(d.size).toBeGreaterThanOrEqual(lo * MU - 1e-9);
      expect(d.size).toBeLessThanOrEqual(hi * MU + 1e-9);
      if (d.kind === "pebbles") { expect(d.n).toBeGreaterThanOrEqual(3); expect(d.n).toBeLessThanOrEqual(7); }
      if (d.kind === "drag") expect(d.n === 2 || d.n === 3).toBe(true);
    }
    expect(SIZES.bone).toEqual([0.2, 0.4]);
    for (const tm of [0, 1]) expect(bankDressing(MAP, tm).filter((d) => d.kind === "skull").length).toBeLessThanOrEqual(1);
  });
  it("drag marks run roughly toward the river", () => {
    for (const d of items.filter((x) => x.kind === "drag")) {
      const toRiver = d.x < MAP.river[0] ? 0 : Math.PI;
      expect(Math.abs(Math.atan2(Math.sin(d.a - toRiver), Math.cos(d.a - toRiver)))).toBeLessThan(0.36);
    }
  });
  it("covers about 10-20% of each bank", () => {
    for (const tm of [0, 1]) {
      const area = bankDressing(MAP, tm).reduce((s, d) => s + dressArea(d), 0);
      const bank = (MAP.river[0]) * MAP.h;
      expect(area / bank).toBeGreaterThan(0.1);
      expect(area / bank).toBeLessThan(0.2);
    }
  });
});

describe("whole-bank fog (brief B)", () => {
  it("reveal circles are feathered with half fog exactly at the gameplay radius", () => {
    for (const R of [FOG_ALLY_R, FOG_TIP_R, 200]) {
      expect(revealClear(R, R)).toBeCloseTo(0.5, 6);
      expect(revealClear(R - FOG_FEATHER / 2, R)).toBe(1);
      expect(revealClear(R + FOG_FEATHER / 2, R)).toBe(0);
      expect(revealClear(0, R)).toBe(1);
    }
    expect(FOG_FEATHER).toBeGreaterThanOrEqual(24); expect(FOG_FEATHER).toBeLessThanOrEqual(32);
  });
  it("the falloff is smooth and monotone: no ring, no rim, no halo", () => {
    let prev = 2;
    for (let d = 0; d <= 200; d += 0.5) { const c = revealClear(d, 160); expect(c).toBeLessThanOrEqual(prev + 1e-12); expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); prev = c; }
    const stops = revealStops(160);
    for (let i = 1; i < stops.length; i++) { expect(stops[i][0]).toBeGreaterThan(stops[i - 1][0]); expect(stops[i][1]).toBeLessThanOrEqual(stops[i - 1][1]); }
    expect(stops[stops.length - 1][0]).toBeCloseTo(1, 9);
  });
  it("overlapping circles merge as a union: never clearer than the clearest one", () => {
    const a: Reveal = { x: 0, y: 0, r: 160 }, b: Reveal = { x: 300, y: 0, r: 140 };
    for (let x = -200; x <= 500; x += 5) {
      const u = unionClear(x, 0, [a, b]);
      expect(u).toBe(Math.max(unionClear(x, 0, [a]), unionClear(x, 0, [b])));
    }
    expect(unionClear(150, 0, [a, b])).toBeLessThan(1); // the seam region is not over-cleared
  });
  it("fogged ground is 25-35% darker and ~30% less saturated on grass and earth, a touch cooler", () => {
    const lum = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2], sat = (c: number[]) => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
    for (const ground of [[45, 105, 30], [62, 112, 42], [116, 88, 57]]) {
      const f = fogged(ground);
      const dark = 1 - lum(f) / lum(ground), desat = 1 - sat(f) / sat(ground);
      expect(dark).toBeGreaterThan(0.25); expect(dark).toBeLessThan(0.36);
      expect(desat).toBeGreaterThan(0.2); expect(desat).toBeLessThan(0.45);
    }
    expect(FOG_TINT[2] + FOG_ADD[2]).toBeGreaterThan(FOG_TINT[0] + FOG_ADD[0]); // blue-grey, never warm
    expect(fogAt(1)).toEqual([255, 255, 255]); expect(fogAt(0)).toEqual(FOG_TINT);
    expect(addAt(1)).toEqual([0, 0, 0]); expect(addAt(0)).toEqual(FOG_ADD);
    expect(fogged([80, 90, 70], 1)).toEqual([80, 90, 70]); // clear ground untouched
  });
  it("covers only the enemy bank: the river and own bank stay clear, the edge spills at most FOG_SPILL onto the mud", () => {
    for (let y = 0; y <= MAP.h; y += 17) {
      for (const tm of [0, 1]) {
        const side = tm === 0 ? 1 : 0, e = mudEdge(MAP.river, side, y), toRiver = side === 1 ? -1 : 1;
        expect(baseFog(e + toRiver * (FOG_SPILL + 0.01), y, tm, MAP.river)).toBe(0);
        expect(baseFog(waterEdge(MAP.river, side, y), y, tm, MAP.river)).toBe(0); // never over the water
        expect(baseFog(e - toRiver * 40, y, tm, MAP.river)).toBe(1);
        const own = tm === 0 ? 100 : MAP.w - 100;
        expect(baseFog(own, y, tm, MAP.river)).toBe(0);
      }
    }
  });
  it("gathers allies on the enemy bank, my team's hook tips and my team's landed Flares (reused, no allocation)", () => {
    const g: any = {
      me: { id: "me", tm: 0 },
      chonks: [{ id: "me", tm: 0, x: 300, y: 200 }, { id: "a", tm: 0, x: 1300, y: 300 }, { id: "e", tm: 1, x: 1400, y: 300 }],
      hooks: [{ o: "me", x: 1000, y: 300 }, { o: "e", x: 900, y: 300 }, { o: "me", x: 600, y: 300 }],
      fx_on: [["flare", 0, 1200, 200, 200, 95], ["flare", 1, 300, 200, 200, 50], ["flare", 0, 1200, 400, 0, 100], ["wall", 0, 1, 1, 1, 1]],
    };
    const set = revealSet();
    revealSources(g, 0, enemyRange(0, MAP.river, MAP.w), set);
    expect(set.nm).toBe(2); // the ally on their bank + my hook within FOG_TIP_R of it (not mine by the river edge, not theirs)
    expect(set.moving.slice(0, 2).map((r) => r.r)).toEqual([FOG_ALLY_R, FOG_TIP_R]);
    expect(set.nf).toBe(1); // the landed Flare of my team only
    expect(set.flares[0]).toEqual({ x: 1200, y: 200, r: 200, a: 1 }); // (no tint field: brief step 5)
    const first = set.moving[0];
    revealSources(g, 0, enemyRange(0, MAP.river, MAP.w), set);
    expect(set.moving[0]).toBe(first);
    g.fx_on = [["flare", 0, 1200, 200, 200, 4]]; // its last second: the reveal fades in 0.1 s steps
    revealSources(g, 0, enemyRange(0, MAP.river, MAP.w), set);
    expect(set.flares[0].a).toBeCloseTo(0.4, 9);
  });
  it("the base fog is rebuilt only when a Flare starts, ends or steps its fade (C41)", () => {
    const f = (x: number, a = 1): Reveal[] => [{ x, y: 200, r: 200, a }];
    expect(flareSig(f(1200), 1)).toBe(flareSig(f(1201), 1)); // within FOG_SNAP
    expect(flareSig(f(1200), 1)).not.toBe(flareSig(f(1240), 1));
    expect(flareSig(f(1200), 0)).not.toBe(flareSig(f(1200), 1));
    expect(flareSig(f(1200, 0.4), 1)).not.toBe(flareSig(f(1200, 0.5), 1));
  });
});

describe("the preview scene (Menagerie)", () => {
  it("the hook flies across the river and back, then rests", () => {
    expect(hookAt(0)).toEqual([330, 250]);
    const far = hookAt(1.0)!;
    expect(far[0]).toBeGreaterThan(MAP.river[1]);
    expect(hookAt(2.6)).toBeNull();
  });
  it("the walker loops on the enemy bank, the Flare lands there", () => {
    for (let t = 0; t < 14; t += 0.5) expect(walkerAt(t)[0]).toBeGreaterThan(mudEdge(MAP.river, 1, walkerAt(t)[1]) + 40);
    expect(FLARE.x - FLARE.r).toBeGreaterThan(MAP.river[1] - 100);
  });
});

describe("Flare cutout (brief step 5): opens over ~0.3 s, closes over the last 1 s, no tint", () => {
  it("opens as it lands, full in between, closes over the last second", () => {
    expect(flareOpen(100)).toBe(0); // just landed
    expect(flareOpen(99)).toBeCloseTo(1 / 3, 9); expect(flareOpen(98)).toBeCloseTo(2 / 3, 9); expect(flareOpen(97)).toBe(1);
    expect(flareOpen(50)).toBe(1); expect(flareOpen(10)).toBe(1);
    expect(flareOpen(5)).toBeCloseTo(0.5, 9); expect(flareOpen(0)).toBe(0);
  });
  it("draws no warm tint or glow: the fog code has no soft-light or amber (a Flare's cutout looks like an ally's)", () => {
    const src = readFileSync(new URL("./chonkBank.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/soft-light|FLARE_WARM|warmSprite/);
  });
});

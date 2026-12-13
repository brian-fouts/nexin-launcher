// Skimmer Skirmish art (step 9): symmetry (owner: "4 symmetrical quadrants"), no aim cue, the team template, budgets,
// seamless tiling, belt speed. Pure pixels: no canvas needed.
import { describe, expect, it } from "vitest";
import { type Img } from "./px";
import { HULL_PX, TEAMS, eyeGeometry, geoGeometry, shadeGeometry, shipLayers } from "./ships";
import { fxLayers, CURSOR_COLORS, LASER_LEN } from "./fx";
import { BELT_PERIOD, CARRY, beltOffset, grainTexture, lipSprite, platesIn, railBody, railShadow, TILE, E, W } from "./platform";
import { GALAXY, maxLuminance, paintGalaxyLayer } from "./galaxy";
import { chunkScaleFor, GRENADE_SCALE, hpFromHullLevel, MISSILE_SCALE, pack, shrapnelReach, SHRAPNEL_DIRS } from "./atlas";
import { runJob } from "./jobs";
import { HULL_LEN, PHYS } from "../skimmerLogic";

const px = (o: Img, x: number, y: number, c: number) => o.d[(y * o.w + x) * 4 + c];
/** Largest difference between an image and itself turned 90° / mirrored on the diagonal. */
function asym(o: Img, map: (x: number, y: number) => [number, number], chans = [0, 1, 2, 3]) {
  let m = 0;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const [u, v] = map(x, y);
    for (const c of chans) m = Math.max(m, Math.abs(px(o, x, y, c) * px(o, x, y, 3) - px(o, u, v, c) * px(o, u, v, 3)));
  }
  return m;
}
const eye = eyeGeometry(), geo = geoGeometry();

describe("ships", () => {
  for (const [name, g, team] of [["eye", eye, TEAMS[1]], ["geo", geo, TEAMS[0]]] as const) {
    it(`${name}: 4 quadrants, symmetric to the eye (unlit: 90° turns and the diagonal mirror)`, () => {
      const o = shadeGeometry(g, team, false), N = o.w;
      expect(o.w).toBe(HULL_PX);
      expect(asym(o, (x, y) => [N - 1 - y, x])).toBeLessThan(0.06); // sub-pixel sampling only
      expect(asym(o, (x, y) => [y, x])).toBeLessThan(0.06);
    });
    it(`${name}: the lit silhouette is symmetric too (only the baked light differs)`, () => {
      const o = shadeGeometry(g, team, true), N = o.w;
      expect(asym(o, (x, y) => [N - 1 - y, x], [3])).toBeLessThan(0.02);
    });
  }
  it("the eye and the geometric ship are different designs (not a recolour)", () => {
    const a = shadeGeometry(eye, TEAMS[1], false), b = shadeGeometry(geo, TEAMS[1], false);
    let d = 0;
    for (let i = 0; i < a.d.length; i += 4) d += Math.abs((a.d[i] + a.d[i + 1] + a.d[i + 2]) - (b.d[i] + b.d[i + 1] + b.d[i + 2]));
    expect(d / (a.w * a.h)).toBeGreaterThan(0.1);
  });
  it("red, blue and yellow are one template: same shape, different colour", () => {
    const [r, b, y] = [0, 2, 3].map((t) => shadeGeometry(geo, TEAMS[t], true));
    for (let i = 3; i < r.d.length; i += 4) { expect(b.d[i]).toBeCloseTo(r.d[i], 5); expect(y.d[i]).toBeCloseTo(r.d[i], 5); }
    let d = 0;
    for (let i = 0; i < r.d.length; i += 4) d += Math.abs(r.d[i] - b.d[i]);
    expect(d).toBeGreaterThan(100);
  });
  it("hull is the game's ship radius; every layer packs into one <= 2048² atlas", () => {
    expect(PHYS.radius).toBe(12);
    const L = shipLayers([0, 1, 2, 3], { eye, geo });
    const p = pack([...L].map(([k, l]) => [k, l.im.w, l.im.h]));
    expect(p.w).toBeLessThanOrEqual(2048); expect(p.h).toBeLessThanOrEqual(2048);
    // no aim cue: nothing in the ship set is keyed to an aim (owner 2026-12-13)
    expect([...L.keys()].some((k) => /aim|turret|barrel/.test(k))).toBe(false);
  });
});

describe("fx", () => {
  it("packs into <= 1024², laser about 1.5-2x the ship's diameter (owner rule 17), cursor colours", () => {
    const L = fxLayers([0, 1]);
    const p = pack([...L].map(([k, l]) => [k, l.im.w, l.im.h]), 1024);
    expect(p.w).toBeLessThanOrEqual(1024); expect(p.h).toBeLessThanOrEqual(1024);
    expect(LASER_LEN / (2 * PHYS.radius)).toBeGreaterThanOrEqual(1.5);
    expect(LASER_LEN / (2 * PHYS.radius)).toBeLessThanOrEqual(2);
    expect(L.has("cursor") && L.has("cursor.enemy")).toBe(true);
    expect(CURSOR_COLORS.enemy).not.toBe(CURSOR_COLORS.neutral);
  });
});

describe("platform", () => {
  it("deck plates don't follow the 32 px tile grid and cover the area", () => {
    const ps = platesIn(0, 0, 512, 512);
    const onGrid = ps.filter((p) => p.x % TILE === 0 && p.y % TILE === 0 && p.w % TILE === 0 && p.h % TILE === 0);
    expect(onGrid.length).toBeLessThan(ps.length / 2);
    const area = ps.reduce((a, p) => a + Math.max(0, Math.min(512, p.x + p.w) - Math.max(0, p.x)) * Math.max(0, Math.min(512, p.y + p.h) - Math.max(0, p.y)), 0);
    expect(area).toBeGreaterThanOrEqual(512 * 512 * 0.99);
  });
  it("the belt scrolls at exactly the conveyor's carry speed", () => {
    expect(CARRY).toBe(PHYS.carry);
    const a = beltOffset(0.01), b = beltOffset(0.02);
    expect((b - a + BELT_PERIOD) % BELT_PERIOD).toBeCloseTo(CARRY * 0.01, 5);
  });
  it("rails reach the tile edge wherever they have a neighbour (every mask joins)", () => {
    for (let m = 0; m < 16; m++) {
      const s = railBody(m, "rail"), o = s.im;
      // edge midpoints in sprite px: tile (0..32) -> sprite via the sprite origin
      const k = o.w / (TILE - 2 * s.ox); // px per world px
      const at = (wx: number, wy: number) => px(o, Math.min(o.w - 1, Math.floor((wx - s.ox) * k)), Math.min(o.h - 1, Math.floor((wy - s.oy) * k)), 3);
      if (m & 1) expect(at(16, 0.2)).toBeGreaterThan(0.9);
      if (m & 2) expect(at(31.8, 16)).toBeGreaterThan(0.9);
      if (m & 4) expect(at(16, 31.8)).toBeGreaterThan(0.9);
      if (m & 8) expect(at(0.2, 16)).toBeGreaterThan(0.9);
    }
  });
  it("the deck grain tiles seamlessly", () => {
    const o = grainTexture();
    let edge = 0, inner = 0;
    for (let y = 0; y < o.h; y++) { edge += Math.abs(px(o, 0, y, 0) - px(o, o.w - 1, y, 0)); inner += Math.abs(px(o, 10, y, 0) - px(o, 11, y, 0)); }
    expect(edge).toBeLessThan(inner * 2.5 + 1);
  });
});

describe("weapons and budgets (fix round 1)", () => {
  it("no mine art anywhere (owner rule 21)", () => {
    expect([...fxLayers([0, 1]).keys()].filter((k) => /mine/.test(k))).toEqual([]);
  });
  it("grenade shrapnel stops at walls (rule 14): reach is cut on the walled side only", () => {
    const wallRight = (x: number) => x >= 20; // a wall 20 px to the right of the blast
    const r = shrapnelReach(0, 0, 64, wallRight);
    expect(r.length).toBe(SHRAPNEL_DIRS);
    expect(r[0]).toBeLessThanOrEqual(20); // straight right: stopped by the wall
    expect(r[SHRAPNEL_DIRS / 2]).toBe(64); // straight left: the full splash
  });
  it("chunks bake at 3x when they fit the 64 MB budget, less when not", () => {
    expect(chunkScaleFor(1536, 960, 8 << 20)).toBe(3); // the v2 arena: 53 MB baked + atlases
    expect(chunkScaleFor(1536, 960, 16 << 20)).toBe(2.5);
    expect(chunkScaleFor(1024, 768, 8 << 20)).toBe(3);
    expect(chunkScaleFor(4000, 4000, 8 << 20)).toBeLessThan(2);
  });
  it("the worker's jobs return ready RGBA pixels with anchors", () => {
    const p = runJob({ kind: "fx", teams: [0] });
    expect(p["laser.red"].px.length).toBe(p["laser.red"].w * p["laser.red"].h * 4);
    expect(p.streak.ax).toBeGreaterThan(0);
  });
});

describe("galaxy", () => {
  it("three layers, parallax far to near; the nebula stays under 35% luminance; layers tile", () => {
    expect(GALAXY.map((l) => l.f)).toEqual([0.1, 0.25, 0.45]);
    const neb = paintGalaxyLayer("nebula", 64, 23);
    expect(maxLuminance(neb)).toBeLessThanOrEqual(0.35);
    let edge = 0, inner = 0;
    for (let y = 0; y < neb.h; y++) { edge += Math.abs(px(neb, 0, y, 2) - px(neb, neb.w - 1, y, 2)); inner += Math.abs(px(neb, 30, y, 2) - px(neb, 31, y, 2)); }
    expect(edge).toBeLessThan(inner * 2.5 + 0.5);
    for (const l of GALAXY) expect(l.size).toBeLessThanOrEqual(1024);
  });
});

describe("fix round 2: hull levels, continuous walls, clean edges", () => {
  it("hull levels 4..0 map to full, scuffed, damaged (< 50), critical (< 25)", () => {
    expect([4, 3, 2, 1, 0].map(hpFromHullLevel)).toEqual([100, 70, 40, 20, 8]);
    expect(hpFromHullLevel(2)).toBeLessThan(50); expect(hpFromHullLevel(1)).toBeLessThan(25);
  });
  const a = (sp: { im: Img; ox: number; oy: number }, x: number, y: number) => {
    const px = Math.floor((x - sp.ox) * 4), py = Math.floor((y - sp.oy) * 4);
    return sp.im.d[(py * sp.im.w + px) * 4 + 3];
  };
  it("a straight run's tiles agree where their sprites overlap (no per-tile end bevels)", () => {
    const sp = railBody(E | W, "rail");
    for (const y of [10, 13, 16, 19, 22]) for (const ch of [0, 1, 2]) {
      const i = (x: number) => { const px = Math.floor((x - sp.ox) * 4), py = Math.floor((y - sp.oy) * 4); return sp.im.d[(py * sp.im.w + px) * 4 + ch]; };
      expect(Math.abs(i(TILE + 1.5) - i(1.5))).toBeLessThan(0.08); // the same spot of the run, seen from either tile
    }
  });
  it("a rail is the thin wall bar (owner rule 37): solid on its 6 px, clear 2 px past it", () => {
    const sp = railBody(E | W, "rail");
    expect(a(sp, 8, TILE / 2 + 2.5)).toBeGreaterThan(0.99);
    expect(a(sp, 8, TILE / 2 + 5)).toBe(0);
  });
  it("a one-way wall is a red rail (owner What's next: the 1-way-wall reference)", () => {
    const red = (sp: { im: Img }) => { // mean (red - blue) over the opaque pixels
      let d = 0, n = 0;
      for (let k = 0; k < sp.im.d.length; k += 4) if (sp.im.d[k + 3] > 0.5) { d += sp.im.d[k] - sp.im.d[k + 2]; n++; }
      return d / n;
    };
    const sp = railBody(E | W, "gate");
    expect(a(sp, 8, TILE / 2)).toBeGreaterThan(0.99);
    expect(red(sp) - red(railBody(E | W, "rail"))).toBeGreaterThan(0.1);
  });
  it("a rail's shadow never falls into a wall neighbour (no doubled dark blocks)", () => {
    const sp = railShadow(E | W);
    expect(a(sp, TILE + 4, TILE / 2 + 9)).toBe(0);
    expect(a(sp, TILE / 2, TILE / 2 + 9)).toBeGreaterThan(0);
  });
  it("the hole side of a lip is shaded once: only by its nearest deck tile", () => {
    const sp = lipSprite([0, 2, 2, 2, 0, 0, 0, 0]); // space to the east
    expect(a(sp, TILE + 5, TILE - 1)).toBeGreaterThan(0); // its own stretch of the edge
    expect(a(sp, TILE + 5, TILE + 3)).toBe(0); // the next tile's stretch: left to that tile
  });
});

describe("missile size (owner 2026-12-13: \"about 25-30% as wide as the ship\")", () => {
  it("draws the 4 px wide body at 25-30% of the 30 px hull", () => {
    const w = 4 * MISSILE_SCALE;
    expect(w / HULL_LEN).toBeGreaterThanOrEqual(0.25);
    expect(w / HULL_LEN).toBeLessThanOrEqual(0.3);
  });
});

describe("grenade size (owner 2026-12-13: \"grenades need to be a lot bigger\")", () => {
  it("draws the 5.9 px canister at 4x: most of a hull, far longer than the 24 px missile is wide", () => {
    const len = (2 * (5.5 + 6.2)) / 4 * GRENADE_SCALE;
    expect(len / HULL_LEN).toBeGreaterThanOrEqual(0.75);
    expect(len / HULL_LEN).toBeLessThanOrEqual(1);
    expect(GRENADE_SCALE).toBeGreaterThan(MISSILE_SCALE);
  });
});

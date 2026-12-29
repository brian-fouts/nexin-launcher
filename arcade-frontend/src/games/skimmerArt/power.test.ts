// Skimmer power-ups' art (docs/art/skimmer-skirmish.md "Power-ups"): the drawn zones are the server's zones, the streaks
// run at the pull's speed, the budgets, and nothing changes with the option off.
import { describe, expect, it } from "vitest";
import {
  ARMOR, EMP_DIRS, GAS_RAYS, POWER_IDS, POWER_R, PULL, STREAK_T, SCRATCHES, STREAK_SETS, WELL_DARK, WELL_PX, armorPlates, darkHull, empArc, empReach, gasCut, inCut, outlineIn, powerLayers, powerUp, scratch,
  streakR, wellGround, type Sight,
} from "./power";
import { ARMOR_OFF, pack } from "./atlas";
import { runJob } from "./jobs";
import { TEAMS, eyeGeometry, geoGeometry, shadeGeometry } from "./ships";
import { PHYS, TileGrid } from "../skimmerLogic";

const GRID = [
  "....................",
  "..#.....#...........",
  "..#.....#....####...",
  "..#.....#.......#...",
  "........#.......#...",
  "...%%......#........",
  "...........E....o...",
  "...........E........",
  "..####.....#....#...",
  ".......NN...........",
  "....................",
  "~~~~~~~~~~~~~~~~~~~~",
  "....................",
].map((r) => r.padEnd(20, "."));
const grid = new TileGrid(GRID), hit = { t: 1, nx: 0, ny: 0 };
const sight: Sight = (a, b, c, d) => (grid.trace(a, b, c, d, hit, false) ? hit.t : 1);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const alpha = (o: { w: number; d: ArrayLike<number> }, x: number, y: number) => o.d[(y * o.w + x) * 4 + 3];

describe("the gas is drawn where it hurts (PU6)", () => {
  const free = (): [number, number] => { for (;;) { const x = 90 + rnd() * 460, y = 90 + rnd() * 236; if (!grid.inWall(x, y)) return [x, y]; } };
  it("200 random points a cloud: drawn or not as the server's sight rule says, within 3 px of an edge", () => {
    let wrong = 0, checked = 0;
    for (let c = 0; c < 60; c++) {
      const [x, y] = free(), cut = gasCut(x, y, sight);
      expect(cut.n).toBeLessThanOrEqual(GAS_RAYS);
      const rule = (dx: number, dy: number) => Math.hypot(dx, dy) <= POWER_R.gas && sight(x, y, x + dx, y + dy) === 1;
      for (let i = 0; i < 200; i++) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 90, dx = Math.cos(a) * r, dy = Math.sin(a) * r, want = rule(dx, dy);
        checked++;
        if (inCut(cut, dx, dy) === want) continue;
        let edge = false; // fine if the rule changes within 3 px
        for (let k = 0; k < 24 && !edge; k++) { const q = k / 24 * Math.PI * 2, m = k % 2 ? 3 : 1.5; edge = rule(dx + Math.cos(q) * m, dy + Math.sin(q) * m) !== want; }
        if (!edge) wrong++;
      }
    }
    expect(checked).toBe(12000);
    expect(wrong).toBe(0);
  });
  it("the drawn outline comes in by 0 to 3 px, unevenly", () => {
    const v = Array.from({ length: 360 }, (_, i) => outlineIn(i * Math.PI / 180, 4));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThanOrEqual(3);
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(1.5);
  });
  it("in the open it is the whole circle", () => {
    const cut = gasCut(300, 200, () => 1);
    expect(Math.min(...cut.r.slice(0, cut.n))).toBe(80);
  });
});

describe("the EMP's burst (PU5)", () => {
  it("12 arcs reach 64 px, or stop at a wall's face, on either side of a one-way wall", () => {
    expect([...empReach(300, 200, () => 1)]).toEqual(Array(EMP_DIRS).fill(64));
    const wall = 11.5 * 32, y = 7 * 32;
    expect(empReach(wall - 30, y, sight)[0]).toBeCloseTo(27, 0); // from the west (the way shots pass): blocked as well
    expect(empReach(wall + 30, y, sight)[6]).toBeCloseTo(27, 0);
  });
  it("the arc's picture is 64 px long, its tip at the right end, thin", () => {
    const o = empArc([1, 0, 0], false);
    expect(o.w).toBe(64 * 3);
    let last = 0;
    for (let x = 0; x < o.w; x++) for (let y = 0; y < o.h; y++) if (alpha(o, x, y) > 0.3) last = x;
    expect(last).toBeGreaterThan(o.w - 9);
  });
});

describe("the gravity well (PU7)", () => {
  it("the numbers are the server's", () => expect([POWER_R.well, PULL.centre, PULL.rim]).toEqual([PHYS.pull_radius, PHYS.pull_centre, PHYS.pull_rim]));
  it("a streak runs from 160 to the middle at 200 - r px/s: an idle ship lies still against it", () => {
    expect(streakR(0)).toBe(160);
    expect(streakR(STREAK_T)).toBeCloseTo(0, 6);
    for (let t = 0.05; t < STREAK_T; t += 0.1) expect((streakR(t - 1e-4) - streakR(t + 1e-4)) / 2e-4).toBeCloseTo(200 - streakR(t), 2);
    expect(STREAK_T / STREAK_SETS).toBeCloseTo(0.54, 2);
  });
  it("the ground ends at 160 with a step (0.16), 0.45 at the core; an enemy's has separate radial scratches, no ring", () => {
    const o = wellGround(TEAMS[1]), own = wellGround(null), N = WELL_PX, at = (im: typeof o, r: number, a: number) => alpha(im, Math.floor(im.w / 2 + Math.cos(a) * r * im.w / 320), Math.floor(im.h / 2 + Math.sin(a) * r * im.w / 320));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) * 320 / N >= 160) expect(alpha(o, x, y)).toBe(0);
    for (const im of [o, own]) expect(at(im, 1, 0)).toBeCloseTo(WELL_DARK, 1);
    let bare = 0, marks = 0, was = false;
    for (let i = 0; i < 1440; i++) {
      const a = i / 1440 * Math.PI * 2, v = at(o, 155.5, a);
      expect(at(own, 153, a)).toBeGreaterThan(0.1); expect(at(own, 153, a)).toBeLessThan(0.2);
      if (v < 0.22) bare++;
      if (v > 0.3 && !was) marks++;
      was = v > 0.3;
    }
    expect(bare / 1440).toBeGreaterThan(0.5); // most of the edge is plain ground
    expect(marks).toBeGreaterThan(30);
    for (let i = 0; i < SCRATCHES; i++) { const [, len, w] = scratch(i); expect(len).toBeGreaterThanOrEqual(8); expect(len).toBeLessThanOrEqual(26); expect(w).toBeGreaterThanOrEqual(1.5); expect(w).toBeLessThanOrEqual(2.5); }
  });
});

describe("on the ships (PU9)", () => {
  it("armor: four opaque plates between r 12.5 and 15.5 on the axes, open on the diagonals", () => {
    const o = armorPlates(), S = 8, at = (r: number, a: number) => alpha(o, Math.floor(o.w / 2 + Math.cos(a) * r * S), Math.floor(o.h / 2 + Math.sin(a) * r * S));
    for (let q = 0; q < 4; q++) {
      expect(at((ARMOR.r0 + ARMOR.r1) / 2, q * Math.PI / 2)).toBe(1);
      expect(at(11, q * Math.PI / 2)).toBeLessThan(0.1);
    }
    expect(at(14, -3 * Math.PI / 4)).toBe(0);
    expect(at(14, Math.PI / 4)).toBeLessThan(0.55); // only shadow
    expect(ARMOR_OFF).toBe(0.25);
  });
  it("disabled: the lights are out, the shape is the same, red's enamel still reads red", () => {
    for (const [t, g] of [[TEAMS[1], eyeGeometry()], [TEAMS[0], geoGeometry()]] as const) {
      const on = shadeGeometry(g, t), off = darkHull(t, g);
      expect(g.emT.some((v) => v > 0)).toBe(true); // the shared geometry was not changed
      const lum = (o: typeof on, r: number) => { let s = 0, n = 0; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const i = ((o.h / 2 + y) * o.w + o.w / 2 + x) * 4; s += o.d[i] * 0.3 + o.d[i + 1] * 0.6 + o.d[i + 2] * 0.1; n++; } return s / n; };
      if (t.design === "eye") expect(lum(off, 36)).toBeLessThan(0.5 * lum(on, 36));
      expect(lum(off, 6)).toBeLessThan(0.12);
      for (let i = 3; i < on.d.length; i += 4 * 97) expect(off.d[i]).toBeCloseTo(on.d[i], 2);
    }
    for (const t of [0, 2, 3]) { // art review 1: the template's whole hull is dark, no bright glints left
      const on = shadeGeometry(geoGeometry(), TEAMS[t]), off = darkHull(TEAMS[t], geoGeometry()); let a = 0, b = 0, top = 0;
      for (let i = 0; i < on.d.length; i += 4) if (on.d[i + 3] > 0.9) { a += on.d[i] + on.d[i + 1] + on.d[i + 2]; b += off.d[i] + off.d[i + 1] + off.d[i + 2]; top = Math.max(top, Math.min(off.d[i], off.d[i + 1], off.d[i + 2])); }
      expect(b / a).toBeLessThan(0.65); expect(top).toBeLessThan(0.42);
    }
    const red = darkHull(TEAMS[0], geoGeometry());
    let r = 0, g2 = 0;
    for (let i = 0; i < red.d.length; i += 4) { r += red.d[i] * red.d[i + 3]; g2 += red.d[i + 1] * red.d[i + 3]; }
    expect(r / g2).toBeGreaterThan(1.5);
  });
});

describe("the six power-ups and the budgets (PU2, PU13)", () => {
  it("six different outlines, 20 to 24 px across", () => {
    const sets = POWER_IDS.map((id) => {
      const o = powerUp(id), m = new Uint8Array(o.w * o.h);
      let x0 = o.w, x1 = 0, y0 = o.h, y1 = 0;
      for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (alpha(o, x, y) > 0.5) { m[y * o.w + x] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const size = Math.max(x1 - x0, y1 - y0) / 4;
      expect(size, id).toBeGreaterThan(19.5); expect(size, id).toBeLessThan(24.5);
      return m;
    });
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) {
      let both = 0, any = 0;
      for (let k = 0; k < sets[i].length; k++) { both += sets[i][k] & sets[j][k]; any += sets[i][k] | sets[j][k]; }
      expect(both / any, `${POWER_IDS[i]} vs ${POWER_IDS[j]}`).toBeLessThan(0.8);
    }
  });
  it("its own atlas <= 1024 x 1024 for four teams, at most 0.45 Mpx besides the ship layers", () => {
    const L = [...powerLayers([0, 1, 2, 3])], p = pack(L.map(([k, l]) => [k, l.im.w, l.im.h]), 1024);
    expect(p.w).toBeLessThanOrEqual(1024); expect(p.h).toBeLessThanOrEqual(1024);
    const fx = L.filter(([k]) => !/^(off\.|armor|plate)/.test(k)).reduce((a, [, l]) => a + l.im.w * l.im.h, 0);
    expect(fx).toBeLessThanOrEqual(450000);
  });
  it("only its own job builds it: the ship and FX jobs hold none of its layers (option off = nothing)", () => {
    const names = Object.keys(runJob({ kind: "power", teams: [0] }));
    expect(names).toContain("off.red"); expect(names).not.toContain("off.green");
    const others = new Set([...Object.keys(runJob({ kind: "ships", teams: [0] })), ...Object.keys(runJob({ kind: "fx", teams: [0] })), ...Object.keys(runJob({ kind: "platform" }))]);
    expect(names.filter((n) => others.has(n))).toEqual([]);
  });
});

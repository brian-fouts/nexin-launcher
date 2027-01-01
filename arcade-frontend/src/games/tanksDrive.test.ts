import { describe, expect, it } from "vitest";
import mapFile from "./tanksMap.json";
import fixture from "./tanksDrive.fixture.json";
import { drive, rockAhead, TankMap, walk, cellBox, FWD, LEFT, type Body, type Box, type Site } from "./tanksDrive";
import { Clock, Other, Own } from "./tanksPredict";

const map = new TankMap(mapFile);
const body = (s: number[]): Body => ({ x: s[0], y: s[1], a: s[2], v: s[3] });
const CELL: Box = [-2.5, -2.5, 3, 3];
const near = (s: Body, want: number[]) => [s.x, s.y, s.a, s.v].forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThan(2e-6));

describe("Nexin Tanks: the page drives as the server does", () => {
  it("reproduces every recorded drive", () => {
    for (const d of fixture.drives) {
      const s = body(d.start);
      d.keys.forEach((k, i) => { drive(map, s, k, d.walls as unknown as Box[], (d as { pace?: number }).pace); if (i % 10 === 9) near(s, d.at[(i - 9) / 10]); });
    }
  });
  it("reproduces every recorded walk in the holding cell", () => {
    for (const w of fixture.walks) {
      const s = body(w.start), yard = cellBox(w.site as unknown as Site, CELL);
      w.keys.forEach((k, i) => { walk(yard, s, k); if (i % 10 === 9) near(s, w.at[(i - 9) / 10]); });
    }
  });
  it("stops shots where the server does", () => {
    for (const [x, y, a, d] of fixture.rays) expect(rockAhead(map, x, y, Math.cos(a), Math.sin(a), 13.5, [])).toBeCloseTo(d, 5);
  });
  it("keeps the cell inside the command centre, the same on every site", () => {
    for (const site of [[76, 76, 1, 1], [436, 436, -1, -1]] as Site[]) {
      const [x, y, w, h] = cellBox(site, CELL);
      expect(x).toBeGreaterThan(site[0] - 3); expect(x + w).toBeLessThan(site[0] + 3); expect(y).toBeGreaterThan(site[1] - 3); expect(y + h).toBeLessThan(site[1] + 1);
    }
  });
});

/** A server that uses one step per step, `lag` steps after the page took it. */
function play(steps: number, lag: number, keys: (i: number) => number, bump?: number) {
  const own = new Own(), step = (s: Body, k: number) => drive(map, s, k, []);
  const srv: Body = { x: 60, y: 90, a: 0, v: 0 }, wire: { n: number; k: number[] }[] = [], seen: Body[] = [];
  own.view({ ...srv }, -1, step, true);
  for (let i = 0; i < steps; i++) {
    own.run(1 / 30 + 1e-9, () => keys(i), step, () => {});
    const m = own.pack(); if (m) wire.push(m);
    const due = wire[i - lag];
    if (due) { for (const k of due.k) step(srv, k); if (i === bump) srv.y += 0.5; if (i % 2 === 0) own.view({ ...srv }, due.n + due.k.length - 1, step, false); }
    seen.push(own.draw());
  }
  return { own, srv, seen };
}

describe("Nexin Tanks: your own tank ahead of the server", () => {
  it("never needs correcting while nothing else touches it", () => {
    const { seen } = play(120, 5, (i) => FWD | (i % 40 < 12 ? LEFT : 0));
    const alone: Body = { x: 60, y: 90, a: 0, v: 0 }, own = new Own(), step = (s: Body, k: number) => drive(map, s, k, []);
    own.view(alone, -1, step, true);
    seen.forEach((s, i) => { own.run(1 / 30 + 1e-9, () => FWD | (i % 40 < 12 ? LEFT : 0), step, () => {}); const d = own.draw(); expect(Math.hypot(s.x - d.x, s.y - d.y)).toBeLessThan(1e-6); });
  });
  it("slides to where a push from outside put it, without a jump", () => {
    const { seen, srv, own } = play(120, 5, () => 0, 40);
    for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i].y - seen[i - 1].y)).toBeLessThan(0.2);
    expect(own.draw().y).toBeCloseTo(srv.y, 1);
  });
  it("sends every step once", () => {
    const own = new Own(); own.view({ x: 60, y: 90, a: 0, v: 0 }, -1, () => {}, true);
    const got: number[] = [];
    for (let i = 0; i < 50; i++) { own.run(0.021, () => i & 15, () => {}, () => {}); if (i % 3 === 0) { const m = own.pack(); m?.k.forEach((_, j) => got.push(m.n + j)); } }
    expect(got).toEqual(got.map((_, i) => i)); expect(got.length).toBeGreaterThan(25);
  });
});

describe("Nexin Tanks: the others", () => {
  it("move smoothly between views, and turn the short way round", () => {
    const o = new Other(); o.view(0, 0, 0, 3.1, 6); o.view(2, 0.4, 0, -3.1, 6);
    expect(o.draw(1).x).toBeCloseTo(0.2); expect(Math.abs(o.draw(1).a)).toBeGreaterThan(3.1);
  });
  it("don't slide across the map when they come back as a new tank", () => {
    const o = new Other(); o.view(0, 0, 0, 0, 0); o.view(2, 50, 0, 0, 0);
    expect(o.draw(1).x).toBe(50);
  });
  it("are shown a little late, whatever the page's clock says", () => {
    const c = new Clock(4); for (let i = 0; i < 100; i++) c.view(i * 2, 5000 + i * 66.667 + (i % 3) * 8);
    expect(c.at(5000 + 100 * 66.667)).toBeGreaterThan(194.9); expect(c.at(5000 + 100 * 66.667)).toBeLessThan(196.6);
  });
});

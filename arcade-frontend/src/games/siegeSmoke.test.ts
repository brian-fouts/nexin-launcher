// Smoke, grenades and the repelling pulse on the page: alike on both sides, shown ahead of the server, put right when it says otherwise.
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./siegeMove.fixture.json";
import { WEAPONS } from "./siegeGear";
import { SiegeMap } from "./siegeMapLogic";
import { LOB_FLY, LOB_FUSE, PULSE_V, lob, thrown, type Lob } from "./siegeMoveLogic";
import { Fog } from "./siegeSight";
import { Cloud, SMOKE_FUSE, SMOKE_STEPS, Smokes, hidden } from "./siegeSmoke";
import { Flights } from "./siegeWorld";

const M = new SiegeMap(JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8"))), none = () => {};
const X = 48, Y = 56.5; // open floor

describe("smoke", () => {
  it("is where the server has it, and hides what it hides there", () => {
    let held = 0, hid = 0;
    for (const f of fixture.smoke as any[]) {
      const c = new Cloud(M, f.at[0], f.at[1], f.age); expect(c.r).toBeCloseTo(f.r, 5); c.ways.forEach((w, i) => expect(w).toBeCloseTo(f.ways[i], 5));
      for (const [p, holds, between, hides] of f.lines) {
        expect(Number(c.holds(p[0], p[1]))).toBe(holds); expect(c.between(p[0], p[1], p[2], p[3])).toBeCloseTo(between, 5); expect(Number(hidden([c], p[0], p[1], p[2], p[3]))).toBe(hides); held += holds; hid += hides;
      }
    }
    expect(held).toBeGreaterThan(10); expect(hid).toBeGreaterThan(10);
  });
  it("lies in shade behind it and beyond 2 m in it, while what flies is seen through it", () => {
    const f = new Fog(M); f.stand(X - 6, Y); expect(f.sees(X + 4, Y)).toBe(true);
    f.clouds = [new Cloud(M, X, Y, 60)]; expect(f.sees(X + 4, Y)).toBe(false); expect(f.open(X + 4, Y)).toBe(true); expect(f.sees(X - 3, Y)).toBe(true); expect(f.sees(X, Y)).toBe(false);
    for (let i = 0; i < 90; i++) f.update(1 / 60, 20, 12); expect(f.shade(X + 4, Math.floor(Y))).toBeGreaterThan(0.95); expect(f.shade(X - 5, Math.floor(Y))).toBeLessThan(0.05);
    f.clouds = []; for (let i = 0; i < 90; i++) f.update(1 / 60, 20, 12); expect(f.shade(X + 4, Math.floor(Y))).toBeLessThan(0.05);
  });
  it("of your own grenade opens here at once, and takes the server's word when it comes", () => {
    const f = new Flights(M), s = new Smokes(M), opened: number[] = []; f.throws(5, X, Y, 0, 4, WEAPONS.smoke); f.told([[9, X * 100, Y * 100, 400, 0, 9, 9, 30, SMOKE_FUSE, 1, 5, 0]].map((r) => [...r.slice(0, 5), 17, ...r.slice(6)]), [], 5, 0);
    expect(f.list.length).toBe(1); expect(f.list[0].id).toBe(9);
    for (let i = 1; i <= SMOKE_FUSE; i++) { f.step([], null, none, (q) => { opened.push(i); s.mine(q.n, q.q.x, q.q.y); }); s.step(); }
    expect(opened).toEqual([SMOKE_FUSE]); expect(s.list.length).toBe(1); expect(s.list[0].c.x).toBeCloseTo(X + 4, 5); expect(f.list.length).toBe(0);
    expect(s.told([[3, (X + 4) * 100, Y * 100, 1, 5]], 40, 6)).toEqual([]); expect(s.list.length).toBe(1);
    for (let i = 0; i < 40; i++) s.step(); expect(s.at(X + 4, Y)).toBe(true); expect(s.at(X - 4, Y)).toBe(false);
    for (let i = 0; i < SMOKE_STEPS; i++) s.step(); expect(s.list.length).toBe(0);
  });
  it("drifts apart early when it makes room for another", () => {
    const s = new Smokes(M); s.told([[3, X * 100, Y * 100, 50]], 0, 4); expect(s.told([[3, X * 100, Y * 100, SMOKE_STEPS - 30]], 0, 4)).toEqual([]);
    expect(s.list.length).toBe(1); for (let i = 0; i < 20; i++) s.step(); expect(s.list.length).toBe(1); for (let i = 0; i < 10; i++) s.step(); expect(s.list.length).toBe(0);
  });
  it("that the server never had goes again", () => { const s = new Smokes(M); s.mine(5, X, Y); s.told([], 30, 6); expect(s.list.length).toBe(1); s.told([], 60, 6); expect(s.list.length).toBe(0); });
});

/** The row a server tells of this grenade. */
const row = (id: number, q: Lob, ours: number, n = -1): number[] => [id, q.x * 100, q.y * 100, q.vx * 100, q.vy * 100, 9, q.bounces, q.over, q.left, ours, ...(n >= 0 ? [n, 0] : [])];
describe("grenades", () => {
  it("of yours fly at once, land where the server's lands, and lie there until it says they went off", () => {
    const f = new Flights(M), real = thrown(X, Y, 0.3, 6); f.throws(7, X, Y, 0.3, 6, WEAPONS.grenade);
    for (let i = 0; i < 5; i++) f.step([], null, none); lob(M, real);
    f.told([row(4, real, 1, 7)], [], 7, 4); expect(f.list.length).toBe(1); expect(f.list[0].id).toBe(4);
    for (let i = 0; i < LOB_FUSE; i++) f.step([], null, none); while (lob(M, real));
    expect(Math.hypot(f.list[0].q.x - real.x, f.list[0].q.y - real.y)).toBeLessThan(0.01);
    f.boomed(real.x, real.y); expect(f.list.length).toBe(0);
  });
  it("go on as the server says when it saw them start elsewhere", () => {
    const f = new Flights(M), real = thrown(X + 1, Y, 0, 6); f.throws(7, X, Y, 0, 6, WEAPONS.grenade); for (let i = 0; i < 5; i++) f.step([], null, none); lob(M, real); f.told([row(4, real, 1, 7)], [], 7, 4);
    for (let i = 0; i < 4; i++) lob(M, real); expect(f.list[0].q.x).toBeCloseTo(real.x, 5);
  });
  it("of the release before fly as they do on that server: shorter, and slower off a wall", () => {
    const f = new Flights(M); f.old = true; f.told([[3, 4400, 5650, 500, 0, 9, 9, 45, 45, 1, 12, 0]], [], 12, 0);
    for (let i = 0; i < 40; i++) f.step([], null, none); expect(f.list[0].q.x).toBeCloseTo(48, 5); // 24 steps
  });
});

describe("your pulse", () => {
  const at = () => { const f = new Flights(M), q = thrown(X + 6, Y, Math.PI, 5); for (let i = 0; i < LOB_FLY; i++) lob(M, q); f.told([row(4, q, 0)], [], 0, 0); return { f, q }; }; // an enemy's grenade, 1 m from you
  it("turns an enemy's grenade round at once, and the server's word changes nothing when it agrees", () => {
    const { f } = at(); f.pulse(X, Y, 0.4, 0); const out = f.push(11); expect(out.length).toBe(1); expect(out[0].q.vx).toBeCloseTo(PULSE_V); expect(out[0]).toMatchObject({ ours: true });
    f.step([], null, none); const q = { ...f.list[0].q }; for (let i = 0; i < 5; i++) { f.push(12 + i); f.step([], null, none); }
    const here = f.list[0].q.x; expect(f.turned([[4, q.x * 100, q.y * 100, q.vx * 100, q.vy * 100, q.bounces, q.over, f.list[0].left + 5, 1]], 5)).toEqual([]); expect(f.list[0].q.x).toBeCloseTo(here, 1);
    f.told([], [], 20, 5); expect(f.list[0].ours).toBe(true); expect(f.list[0].q.vx).toBeGreaterThan(0);
  });
  it("is taken back when the server knows of none", () => {
    const { f, q } = at(); f.pulse(X, Y, 0.4, 0); f.push(11); for (let i = 0; i < 5; i++) f.step([], null, none); expect(f.list[0].q.x).toBeGreaterThan(q.x + 1);
    f.told([], [], 15, 5); expect(f.list[0].q.x).toBeCloseTo(q.x, 5); expect(f.list[0].ours).toBe(false); expect(f.list[0].left).toBe(q.left - 5);
  });
  it("catches shots near you for a fifth of a second, none behind a wall, none of your own side's", () => {
    const f = new Flights(M), shot = (id: number, x: number, ours: number) => [id, x * 100, Y * 100, -1100, 0, 1, 1, 5, 20, ours];
    f.told([shot(1, X + 3, 0), shot(2, X + 3, 1), shot(3, X + 5, 0), shot(4, X + 8, 0)], [], 0, 0); f.pulse(X, Y, 0.4, 0); const got: number[] = [];
    for (let i = 0; i < 8; i++) { got.push(...f.push(i).map((q) => q.id)); f.step([], null, none); } expect(got).toEqual([1, 3]);
  });
  it("of somebody else turns a shot round where the server says", () => {
    const f = new Flights(M); f.told([[1, X * 100, Y * 100, 1100, 0, 1, 1, 5, 20, 1]], [], 0, 0); f.list[0].hidden = 9;
    expect(f.turned([[1, (X + 1) * 100, Y * 100, -1100, 0, 1, 5, 30, 0], [99, 0, 0, 0, 0, 0, 0, 0, 0]], 3).length).toBe(1); expect(f.list[0]).toMatchObject({ ours: false, hidden: 0, left: 27 }); expect(f.list[0].q.x).toBeCloseTo(X + 1 - 1.1, 5);
  });
});

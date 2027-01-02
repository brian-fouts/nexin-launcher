// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Cars } from "./siegeCars";
import { CAR, CAR_GUN, weaponOf } from "./siegeGear";
import { killLine, payLine, statusOf, whyNot, type Self } from "./siegeHudLogic";
import { SiegeMap } from "./siegeMapLogic";
import { FIRE, FIRED, FWD, LEFT, RIGHT, gap, roll } from "./siegeMoveLogic";
import { man, row } from "./siegeStock.fixture";
import { Flights, Me } from "./siegeWorld";

const file = JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8")), BAYS = [[6.5, 50.5], [90.5, 50.5]];
const map = () => new SiegeMap(file);
const told = (id: number, x: number, y: number, o: { a?: number; ours?: number; done?: number; paid?: number; health?: number; seats?: [number, number] } = {}): number[] =>
  [id, 1, Math.round(x * 100), Math.round(y * 100), Math.round((o.a ?? 0) * 1000), 0, o.ours ?? 1, o.done ?? 100, o.paid ?? 800, o.health ?? 100, ...(o.seats ?? [0, 0])];

describe("the car you steer", () => {
  /** You at the wheel, the server hearing of each input `late` steps later; now and then a message is late. */
  const ride = (late: number, other = false) => {
    const m = map(), srv = map(), me = new Me(), s = man(30, 34), c = { x: 30, y: 33.8, a: 0, v: 0 }, line: [number, number][] = [], r = () => [5, 0, Math.round(c.x * 1000), Math.round(c.y * 1000), Math.round(c.a * 10000), Math.round(c.v * 1000)];
    if (other) { srv.cars = [{ x: 44, y: 34, a: 0.4 }]; m.cars = [{ x: 44, y: 34, a: 0.4 }]; }
    me.told(m, -1, row(s), undefined, r()); let ack = -1, most = 0, turn = 0, moved = -1, was = me.wheel(1);
    for (let i = 0; i < 400; i++) {
      const k = (i % 90 < 70 ? FWD : 2) | (i % 50 < 20 ? LEFT : i % 50 > 35 ? RIGHT : 0); me.step(m, k, 0); line.push([me.n, k]);
      if (me.wheel(1).x !== 30 && moved < 0) moved = i;
      if (line.length > late) { const [n, key] = line.shift()!; roll(srv, c, key); ack = n; s.x = c.x; s.y = c.y; }
      const now = me.wheel(1); most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y)); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(now.a - was.a), Math.cos(now.a - was.a)))); was = now;
      if (i % 2) me.told(m, ack, row(s), undefined, r());
      const then = me.wheel(1); most = Math.max(most, Math.hypot(then.x - was.x, then.y - was.y)); was = then;
    }
    return { most, turn, moved, off: Math.max(...me.off), me };
  };
  it("answers at once at 180 ms, never jumps and agrees with the server", () => {
    for (const other of [false, true]) { const r = ride(8, other); expect(r.moved).toBe(0); expect(r.most).toBeLessThan(0.3); expect(r.turn).toBeLessThan(0.07); expect(r.off).toBeLessThan(0.1); }
  });
  it("starts from where you got in without a jump and ends when you get out", () => {
    const m = map(), me = new Me(), s = man(30, 32); me.told(m, -1, row(s)); const was = me.at(1); s.x = 30; s.y = 33.8;
    me.told(m, -1, row(s), undefined, [5, 0, 30000, 33800, 0, 0]); expect(Math.hypot(me.wheel(1).x - was.x, me.wheel(1).y - was.y)).toBeLessThan(0.01);
    expect(me.ride).toMatchObject({ id: 5, seat: 0 }); me.told(m, -1, row(s)); expect(me.ride).toBeNull();
  });
  it("lets only the gunner shoot, six times a second", () => {
    const m = map(), s = man(30, 33.8);
    for (const seat of [0, 1]) { const me = new Me(); me.told(m, -1, row(s), undefined, [5, seat, 30000, 33800, 0, 0]); let n = 0; for (let i = 0; i < 60; i++) if (me.step(m, FIRE, 0) === FIRED) n++; expect(n).toBe(seat ? 12 : 0); }
  });
});

describe("the other cars", () => {
  it("move as people do: on the way they went, evenly, round bends too", () => {
    const cars = new Cars(map()); let clock = -3, most = 0, turn = 0; let was: { x: number; y: number; a: number } | null = null;
    for (let s = 0; s < 200; s++) {
      if (s % 2 === 0 && s % 14) { const t = s / 30; cars.told(s, [told(3, 50 + 5 * Math.cos(t * 1.6), 50 + 5 * Math.sin(t * 1.6), { a: t * 1.6 + Math.PI / 2 })], -1, clock); }
      clock++; cars.step(clock); const c = cars.all.get(3); if (!c || clock < 1) continue;
      const p = cars.at(c, clock); if (was) { most = Math.max(most, Math.hypot(p.x - was.x, p.y - was.y)); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(p.a - was.a), Math.cos(p.a - was.a)))); } was = p;
    }
    expect(most).toBeLessThan(0.45); expect(most).toBeGreaterThan(0.2); expect(turn).toBeLessThan(0.1);
  });
  it("are remembered where they were seen last, yours are gone when nobody tells of them, and all stop your feet but the one you sit in", () => {
    const m = map(), cars = new Cars(m); cars.told(0, [told(1, 30, 33.8), told(2, 40, 34, { ours: 0, seats: [4, 0] })], 1, -3); expect(m.cars.map((c) => c.x)).toEqual([40]);
    expect(cars.told(2, [], -1, 2)).toEqual([1]); for (let t = 3; t < 9; t++) cars.step(t); const c = cars.all.get(2)!; expect(c.ghost).toBe(true); expect(c.seats).toEqual([0, 0]);
    expect(cars.look(() => false)).toEqual([]); expect(cars.look(() => true)).toEqual([2]); expect(m.cars).toEqual([]);
  });
  it("end shots that fly against their sides, yours and theirs", () => {
    const f = new Flights(map()); f.mine(1, 30, 30, Math.PI / 2, CAR_GUN); const foe = { x: 31.5, y: 34, a: 0, r: 0, thing: true };
    for (let i = 0; i < 9; i++) f.step([{ ...foe, ours: true }], null, () => {}); expect(f.list[0].hidden).toBe(0);
    for (let i = 0; i < 3; i++) f.step([foe], null, () => {}); expect(f.list[0].hidden).toBeGreaterThan(0); expect(gap(foe, f.list[0].q.x, f.list[0].q.y)).toBeLessThan(0.6); expect(weaponOf(15)).toBe(CAR_GUN);
  });
});

describe("what V does", () => {
  const offer = (rows: number[][], x: number, y: number) => { const c = new Cars(map(), BAYS); c.told(0, rows, -1, 0); return c.offer(x, y); };
  it("starts one in an empty bay, pays for one, gets in, and not among enemies", () => {
    expect(offer([], 8.6, 50)).toEqual({ what: "start" }); expect(offer([], 20, 50)).toBeNull();
    expect(offer([told(1, 6.5, 50.5, { a: -Math.PI / 2, done: 12, paid: 200 })], 8.6, 50)).toEqual({ what: "pay", paid: 200, done: 0.12 });
    expect(offer([told(1, 30, 33.8)], 30, 32)).toMatchObject({ what: "board", seat: 0 }); expect(offer([told(1, 30, 33.8, { ours: 0, seats: [0, 9] })], 30, 32)).toEqual({ what: "taken" });
    expect(offer([told(1, 30, 33.8, { seats: [9, 0] })], 30, 32)).toMatchObject({ what: "board", seat: 1 });
  });
  it("leaves an enemy's unfinished one alone until they do", () => {
    const at = (ours: number) => { const c = new Cars(map(), BAYS); c.told(0, [told(1, 6.5, 50.5, { a: -Math.PI / 2, done: 12, paid: 200, ours })], -1, 0); return [c.offer(8.6, 50)?.what, !!c.job(8.6, 50)]; };
    expect(at(1)).toEqual(["pay", true]); expect(at(0)).toEqual(["owned", false]); expect(at(-1)).toEqual(["pay", true]);
  });
  it("says so in the status box, for who builds and who doesn't", () => {
    const s: Self = { player: true, alive: true, back: 0, pad: 0, haven: false, carries: 0, health: 100, ammo: 30, reload: 0, cls: "Engineer", most: 100, kg: 20, limit: 35, money: 400, set: 0, heal: 0, builds: true };
    const say = (o: Partial<Self>) => { const t = statusOf({ ...s, ...o }, 30); expect(t.title.length, t.title).toBeLessThan(38); expect(t.text.length, t.text).toBeLessThan(76); return `${t.title}. ${t.text}`; };
    for (const free of [true, false]) { const t = statusOf({ ...s, ride: { seat: 0, free } } as Self, 30).text; expect(t).toMatch(/V: get out$/); expect(t.length, "the way out must fit at 1280").toBeLessThan(50); }
    expect(say({ car: { what: "start" } })).toBe("Workshop. V starts an armoured car. It costs 800, paid in parts"); expect(say({ car: { what: "start" }, builds: false })).toContain("An engineer can build");
    expect(say({ car: { what: "pay", paid: 200, done: 0.1 }, job: { name: CAR.name, done: 0.1, health: 0.5 } })).toBe("Hold E to build: armoured car 10%. V pays 200 of the 600 left. It is built as far as it is paid");
    expect(say({ car: { what: "owned", done: 0.1 } })).toBe("An enemy's armoured car: 10%. Left alone for 10 s, an engineer can take it over");
    expect(say({ car: { what: "pay", paid: 200, done: 0.25 } })).toContain("200 of 800 paid"); expect(say({ car: { what: "pay", paid: 800, done: 0.5 }, builds: false })).toBe("Armoured car: 50% built. An engineer has to build it");
    expect(say({ car: { what: "board", seat: 0, health: 1 } })).toContain("V: get in and drive"); expect(say({ ride: { seat: 0, health: 1, free: true } })).toContain("Q: to the gun"); expect(say({ ride: { seat: 1, health: 1, free: false } })).not.toContain("Q:");
    for (const w of ["engineer", "cars", "car", "bay", "money", "paid", "owned", "full", "theirs", "flag", "far", "lane"]) expect(whyNot(w)).not.toBe(whyNot("?"));
    expect(payLine("car", 150)).toBe("Built a car: +150"); const p = (n: number) => ({ n, name: `P${n}`, team: n, bot: false, kills: 0, deaths: 0 }); expect(killLine(p(1), p(2), 1, 1, "ran")!.text).toBe("You ran over P2");
  });
});

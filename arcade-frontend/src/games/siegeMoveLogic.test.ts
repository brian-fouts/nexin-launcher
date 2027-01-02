// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./siegeMove.fixture.json";
import { JOBS, WEAPONS, jobOf } from "./siegeGear";
import { man } from "./siegeStock.fixture";
import { SiegeMap, type MapFile } from "./siegeMapLogic";
import { FIRE, SCOPE_STEPS, FWD, SPRINT, SWAP, THROW, LEFT, LOB_FLY, LOB_FUSE, RIGHT, aims, drive, flung, fly, gap, loadFactor, lob, lobHeight, move, roll, shot, sprints, type Body, type Driven, type Lob, type Shot } from "./siegeMoveLogic";

const map = new SiegeMap(JSON.parse(readFileSync("public/siege/twin-ridge.json", "utf8")));
const basin = new SiegeMap(JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8")));
const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThan(3e-6));

describe("Nexin Siege: the page moves as the server does", () => {
  it("reproduces every recorded run of a soldier", () => {
    for (const run of fixture.runs) {
      const s: Body = { x: run.start[0], y: run.start[1], vx: 0, vy: 0 };
      run.keys.forEach((k, i) => {
        move(map, s, k, run.faces[i], run.top, run.load, run.r);
        if (i % 10 === 9) near([s.x, s.y, s.vx, s.vy], run.at[(i - 9) / 10]);
      });
    }
  });
  it("stops feet at a kerb and lets a shot over it, as the server does", () => {
    expect(fixture.kerbs.length).toBeGreaterThan(4);
    for (const run of fixture.kerbs) {
      const s: Body = { x: run.start[0], y: run.start[1], vx: 0, vy: 0 }, edge = Math.floor(run.start[1]) + 1;
      run.keys.forEach((k, i) => {
        move(basin, s, k, run.faces[i], run.top, run.load, run.r);
        if (i % 10 === 9) near([s.x, s.y, s.vx, s.vy], run.at[(i - 9) / 10]);
        if (Math.floor(s.x) === Math.floor(run.start[0])) expect(s.y).toBeLessThanOrEqual(edge - run.r + 1e-6);
      });
      const q: Shot = { x: run.start[0], y: run.start[1], vx: 0, vy: 11, bounces: 0, over: 0 };
      let flew = 0;
      while (flew < 6 && fly(basin, q)) flew++;
      expect([Math.round(q.y * 1e6) / 1e6, flew]).toEqual(run.shot);
      expect(q.y).toBeGreaterThan(edge + 0.9); // over the kerb
    }
  });
  it("reproduces every recorded shot, bounces included", () => {
    let bounced = 0;
    for (const shot of fixture.shots) {
      const [x, y, vx, vy, bounces, over] = shot.start, s: Shot = { x, y, vx, vy, bounces, over };
      let k = 0;
      for (let step = 0; step < 33; step++) {
        const lives = fly(map, s);
        if (step % 4 === 3 || !lives) { near([s.x, s.y, s.vx, s.vy], shot.at[k]); expect([s.bounces, lives ? 1 : 0]).toEqual(shot.at[k].slice(4)); k++; }
        if (!lives) break;
      }
      expect(k).toBe(shot.at.length);
      if (s.bounces < bounces) bounced++;
    }
    expect(bounced).toBeGreaterThan(40);
  });
  it("knows that he sprints, and doesn't take a gun change or a throw for it", () => {
    const go = (keys: (i: number) => number) => { const s = man(50, 50, "rifleman", { grenades: 2 }); return Array.from({ length: 30 }, (_, i) => { drive(basin, s, keys(i), 0); return sprints(s); }); };
    expect(go(() => FWD | SPRINT)).toEqual(Array(30).fill(true));
    expect(go((i) => FWD | (i < 10 ? SPRINT : 0))).toEqual(Array.from({ length: 30 }, (_, i) => i < 10));
    for (const k of [SWAP, THROW, FIRE]) expect(go((i) => FWD | (i ? 0 : k))).toEqual(Array(30).fill(false));
  });
  it("reproduces whole inputs: energy, sprint, reload, every shot fired", () => {
    expect(fixture.drives.length).toBe(4);
    for (const run of fixture.drives) {
      const s = man(run.start[0], run.start[1], "rifleman", { cap: run.cap });
      const fired: number[] = [];
      run.keys.forEach((k, i) => {
        if (drive(basin, s, k, run.faces[i])) fired.push(i);
        if (i % 10 === 9) {
          const want = run.at[(i - 9) / 10];
          near([s.x, s.y, s.vx, s.vy, s.energy, s.cool], want.slice(0, 6));
          expect([s.rest, s.tired ? 1 : 0, s.up, s.reload, s.ammo]).toEqual(want.slice(6));
        }
      });
      expect(fired).toEqual(run.fired);
    }
  });
  it("reproduces whole packs: every gun, changing them, grenades, healing and too much weight", () => {
    expect(fixture.hands.length).toBe(8); let heavy = 0; const arts = [0, 0, 0, 0];
    for (const run of fixture.hands) {
      const w = Object.values(WEAPONS).find((q) => q.n === run.guns[0][0])!, j = JOBS[jobOf(run.job)];
      const s: Driven = man(run.start[0], run.start[1], jobOf(run.job), { cap: run.cap, load: run.load, w, ammo: run.guns[0][1], spare: run.guns[0][2], guns: run.guns.map((g) => [...g]), grenades: run.grenades, smokes: run.smokes, pulses: run.pulses, top: j.top });
      if (run.load < 1) heavy++;
      const did: number[][] = [];
      run.keys.forEach((k, i) => {
        s.heal = run.heal[i]; if (i === 400 || i === 900) { s.guns[1][1] = s.guns[1][2] = 0; }
        const r = drive(basin, s, k, run.faces[i]); if (r) did.push([i, r]);
        if (i % 10 === 9) { const want = run.at[(i - 9) / 10]; near([s.x, s.y, s.vx, s.vy, s.energy, s.cool], want.slice(0, 6)); expect([s.rest, s.tired ? 1 : 0, s.up, s.reload, s.ammo, s.spare, s.hold, s.grenades, s.smokes, s.pulses, s.pushed, s.thrown, s.firing, s.scope, s.veil, s.shown, s.aim], `job ${run.job} step ${i}`).toEqual(want.slice(6)); [s.scope, s.veil, s.shown, s.aim].forEach((v, q) => { arts[q] = Math.max(arts[q], v); }); }
      });
      expect(did).toEqual(run.did);
    }
    expect(heavy).toBeGreaterThan(0); expect(arts[0]).toBe(SCOPE_STEPS); expect(arts[1]).toBeGreaterThan(0); expect(arts[2]).toBeGreaterThan(50); expect(arts[3]).toBeGreaterThan(17);
  });
  it("walks and shoots round turrets and barricades as the server does", () => {
    const run = fixture.works, m = new SiegeMap(JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8"))), s: Body = { x: run.start[0], y: run.start[1], vx: 0, vy: 0 };
    for (const [x, y, c] of run.cells) m.put(x, y, c);
    run.keys.forEach((k, i) => { move(m, s, k, run.faces[i], run.top, 1, run.r); if (i % 10 === 9) near([s.x, s.y, s.vx, s.vy], run.at[(i - 9) / 10]); });
    for (const [[x, y, vx, vy, bounces, over], end, steps] of run.shots as [number[], number[], number, number][]) { const q: Shot = { x, y, vx, vy, bounces, over }; let n = 0; while (n < 33 && fly(m, q)) n++; expect(n).toBe(steps); near([q.x, q.y], end); }
  });
  it("throws grenades the way the server does, off walls too", () => {
    for (const run of fixture.lobs) { const [x, y, vx, vy] = run.start, q: Lob = { x, y, vx, vy, bounces: 9, over: LOB_FLY, left: LOB_FUSE }; let k = 0; while (lob(basin, q)) if (q.left % 4 === 0) near([q.x, q.y, q.vx, q.vy], run.at[k++]); expect(k).toBe(run.at.length); }
    expect(lobHeight(LOB_FLY)).toBeCloseTo(1.3); expect(lobHeight(15)).toBeGreaterThan(1.8); expect(lobHeight(0)).toBe(0); expect(lobHeight(8, 15)).toBeLessThan(lobHeight(15));
    for (const [v, d, a, speed, want] of fixture.flung as [number[], number[], number, number, number[]][]) near(flung(v[0], v[1], d[0], d[1], a, speed), want); // what a pulse turns round
  });
  it("knows where each shot of a pull of the trigger goes", () => { for (const [k, n, want] of fixture.aims as [keyof typeof WEAPONS, number, number[]][]) near(aims(WEAPONS[k], 0.5, n), want); });
  it("lets a shot fly as far as the server does", () => {
    expect(shot(0, 0, 0).left).toBe(32); // 12 m sideways
    expect(shot(0, 0, Math.PI / 2).left).toBe(21); // 8 m down the screen
  });
  it("slows for weight as the server does", () => {
    for (const [weight, limit, want] of fixture.loads) expect(loadFactor(weight, limit)).toBeCloseTo(want, 9);
  });
  it("stops in a second without keys, and turns round six times sooner", () => {
    const s: Body = { x: 50, y: 32, vx: 0, vy: 0 };
    for (let i = 0; i < 10; i++) move(map, s, FWD, 0, 6, 1, 0.4);
    expect(s.vx).toBeCloseTo(6);
    for (let i = 0; i < 29; i++) move(map, s, 0, 0, 6, 1, 0.4);
    expect(s.vx).toBeGreaterThan(0);
    move(map, s, 0, 0, 6, 1, 0.4);
    expect(s.vx).toBe(0);
    for (let i = 0; i < 10; i++) move(map, s, LEFT, 0, 6, 1, 0.4);
    expect(s.vy).toBeCloseTo(-6);
    for (let i = 0; i < 10; i++) move(map, s, RIGHT, 0, 6, 1, 0.4);
    expect(s.vy).toBeCloseTo(6);
  });
});

describe("a vehicle", () => {
  const file = JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8")) as MapFile;
  it("drives as the server drives it: out of both gates, against walls and other vehicles", () => {
    expect(fixture.cars.rolls.length).toBe(4);
    for (const run of fixture.cars.rolls) {
      const m = new SiegeMap(file), [x, y, a] = run.start, c = { x, y, a, v: 0 }; m.cars = run.others.map(([x, y, a]) => ({ x, y, a }));
      run.keys.forEach((k, i) => { roll(m, c, k); if (i % 10 === 9) [c.x, c.y, c.a, c.v].forEach((v, j) => expect(v, `step ${i}`).toBeCloseTo(run.at[(i - 9) / 10][j], 4)); });
    }
  });
  it("is walked round as on the server", () => {
    const run = fixture.cars.walk, m = new SiegeMap(file), s = { x: run.start[0], y: run.start[1], vx: 0, vy: 0 }; m.cars = run.cars.map(([x, y, a]) => ({ x, y, a }));
    run.keys.forEach((k, i) => { move(m, s, k, run.faces[i], run.top, 1, run.r); if (i % 10 === 9) [s.x, s.y, s.vx, s.vy].forEach((v, j) => expect(v, `step ${i}`).toBeCloseTo(run.at[(i - 9) / 10][j], 4)); });
    expect(m.cars.every((c) => gap(c, s.x, s.y) > run.r - 0.01)).toBe(true);
  });
});

// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./siegeMove.fixture.json";
import { SiegeMap } from "./siegeMapLogic";
import { FWD, LEFT, RIGHT, drive, fly, loadFactor, move, shot, type Body, type Driven, type Shot } from "./siegeMoveLogic";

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
  it("reproduces whole inputs: energy, sprint, reload, every shot fired", () => {
    expect(fixture.drives.length).toBe(4);
    for (const run of fixture.drives) {
      const s: Driven = { x: run.start[0], y: run.start[1], vx: 0, vy: 0, energy: 100, rest: 0, tired: false, up: 0, cool: 0, reload: 0, ammo: 30, cap: run.cap };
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

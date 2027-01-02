// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./siegeMove.fixture.json";
import { SiegeMap } from "./siegeMapLogic";
import { FWD, LEFT, RIGHT, fly, loadFactor, move, type Body, type Shot } from "./siegeMoveLogic";

const map = new SiegeMap(JSON.parse(readFileSync("public/siege/twin-ridge.json", "utf8")));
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

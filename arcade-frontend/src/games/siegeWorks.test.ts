// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { KERB, OPEN, SiegeMap, WORKS } from "./siegeMapLogic";
import { Works } from "./siegeWorks";

const file = JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8"));
let m: SiegeMap, w: Works;
beforeEach(() => { m = new SiegeMap(file); w = new Works(m); });
const row = (id: number, kind: number, x: number, y: number, o: { a?: number; ours?: number; done?: number; health?: number } = {}) => [id, kind, x * 100, y * 100, (o.a ?? 0) * 100, o.ours ?? 1, o.done ?? 100, o.health ?? 100];

describe("what stands on the map", () => {
  it("stops feet here at once: a turret on one cell, a barricade on two, either way round", () => {
    w.told([row(1, 1, 50.5, 60.5), row(2, 3, 46, 61.5), row(3, 3, 53.5, 60)], 0);
    expect([m.at(50, 60), m.at(45, 61), m.at(46, 61), m.at(53, 59), m.at(53, 60)]).toEqual([KERB, WORKS, WORKS, WORKS, WORKS]);
    expect([m.at(44, 61), m.at(47, 61), m.at(53, 61)]).toEqual([OPEN, OPEN, OPEN]);
    for (const i of [1, 2, 3]) expect(w.gone(i)?.id).toBe(i);
    expect(m.cells).toEqual(new SiegeMap(file).cells); expect(w.gone(1)).toBeUndefined();
  });
  it("leaves nothing behind where something was rebuilt while you weren't looking: the new one is told of before the old one goes", () => {
    w.told([row(1, 1, 50.5, 60.5), row(3, 3, 46, 61.5)], 0); w.told([row(2, 1, 50.5, 60.5), row(4, 3, 47, 61.5)], 1);
    w.gone(1); w.gone(3);
    expect([m.at(50, 60), m.at(45, 61), m.at(46, 61), m.at(47, 61)]).toEqual([KERB, OPEN, WORKS, WORKS]);
    w.gone(2); w.gone(4); expect(m.cells).toEqual(new SiegeMap(file).cells);
  });
  it("starts anew with a new connection", () => { w.told([row(1, 1, 46.5, 61.5)], 0); expect(w.clear()).toEqual([1]); expect(m.at(46, 61)).toBe(OPEN); });
  it("tells what an engineer's tool would work on: his side's, unfinished or damaged, in reach", () => {
    w.told([row(1, 1, 50.5, 60.5), row(2, 1, 52.5, 60.5, { ours: 0, done: 40 }), row(3, 1, 53.5, 61.5, { done: 40 })], 0);
    expect(w.job(51.5, 61.5)?.id).toBe(3); w.told([row(1, 1, 50.5, 60.5, { health: 60 })], 1); expect(w.job(51.5, 61.5)?.id).toBe(1); expect(w.job(44, 61.5)).toBeUndefined();
  });
  it("hears a turret lock on after a quiet moment, and swing round", () => {
    w.told([row(1, 1, 50.5, 60.5)], 0);
    expect(w.told([row(1, 1, 50.5, 60.5, { a: 0.2 })], 5)).toEqual([{ k: "lock", x: 50.5, y: 60.5 }]); expect(w.told([row(1, 1, 50.5, 60.5, { a: 0.3 })], 5.2)).toEqual([]);
    expect(w.told([row(1, 1, 50.5, 60.5, { a: 2 })], 5.4)).toEqual([{ k: "turn", x: 50.5, y: 60.5 }]);
    for (let i = 0; i < 60; i++) w.step(1 / 60); expect(w.all.get(1)!.a).toBeCloseTo(2, 2); expect(w.from(50.6, 60.4)?.id).toBe(1);
  });
});

// Bug Hunt on the page, on a piece of a real match that the server recorded (arcade-backend/arcade/tools/siege_hunt_record.py).
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import rec from "./siegeHunt.fixture.json";
import { Beasts, CLIMB, CLIMBS, CRATE_M, CREATURE_KINDS, DIG_S, GHOSTS, Places, Purse, QUIET, STRIKES, WARNS, beastLine, crew, huntHint, huntRules, lay, shutOf, stageLine, stageOf, stands, type Beast } from "./siegeHunt";
import type { Person } from "./siegeHudLogic";
import { KERB, SiegeMap, type MapFile } from "./siegeMapLogic";
import { DT } from "./siegeMoveLogic";

const file = JSON.parse(readFileSync(new URL("../../public/siege/the-diggings.json", import.meta.url), "utf8")) as MapFile, rules = huntRules(rec.rules)!;
const updates = rec.updates as { s: number; n?: number[][]; q?: number[][]; f?: any[][] }[], really = rec.really as unknown as Record<string, number[][]>;
const st = (i: number) => stageOf(rec.stages[i], rules, file);

describe("Bug Hunt, as the server tells it", () => {
  it("knows the server's creatures and times", () => {
    for (const [n, k] of Object.entries(rec.kinds)) expect(CREATURE_KINDS[Number(n)]).toMatchObject(k);
    expect([CLIMB, DIG_S, CRATE_M]).toEqual([rec.climb, rec.dig, rec.crate]); expect(huntRules({ time: 1200, unlock: 20 })).toBeNull(); expect(huntRules(undefined)).toBeNull();
  });
  it("stops feet where the server does", () => {
    const sorted = (c: number[][]) => c.map(String).sort(), got = stands(file); expect(Object.keys(got).sort()).toEqual(Object.keys(rec.stands).sort());
    for (const [name, cells] of Object.entries(rec.stands)) expect(sorted(got[name]), name).toEqual(sorted(cells));
    const m = new SiegeMap(file); lay(m, file); for (const cells of Object.values(rec.stands)) for (const [x, y] of cells) expect(m.at(x, y)).toBe(KERB);
  });
  it("reads every stage", () => {
    expect(rec.stages.map((_, i) => st(i)).map((s) => [s.name, s.nest, shutOf(s.shut), s.open, s.holes.join()])).toEqual([["Ready", null, 0, false, ""], ["Push 1", "west", 0, false, ""], ["Push 1", "west", 1, false, ""], ["Push 1", "west", 2, false, ""],
      ["Push 1", "west", 3, true, ""], ["Surge 1", null, 0, false, "west"], ["Surge 1", null, 0, false, "west"]]);
    const say = (i: number, t: number) => stageLine(st(i), rules, file, t).text;
    expect([say(0, 20), say(1, 30), say(3, 30), say(4, 30), say(5, 12), say(6, 30)]).toEqual(["West nest in 5 s", "West nest: 0 of 3 holes shut", "West nest: 2 of 3 holes shut", "The core is open: destroy it", "Surge in 11 s: west", "Surge 1, west: 100% left"]);
    expect(stageLine(st(0), { ...rules, stages: rules.stages.map(([k, n]) => [k, n]) }, file, 20).text).toBe("Push 1 in 5 s"); // a server from before
    const quiet = { ...st(6), at: 4, kind: QUIET, name: "Quiet", holes: [], ends: 900 }; expect(stageLine(quiet, rules, file, 10).text).toBe("Surge 2 in 20 s"); expect(huntHint(quiet, "Medic").text).toMatch(/Fill up in the camp/);
    const two = { ...st(6), holes: ["west", "north"], left: 100 }, all = { ...two, holes: ["west", "north", "east"] }; expect(stageLine(two, rules, file, 30).text).toBe("Surge 1, west and north: 100%"); expect(stageLine(all, rules, file, 30).text).toBe("Surge 1, all sides: 100%");
    for (let i = 0; i < 7; i++) { expect(say(i, 0).length).toBeLessThan(29); const h = huntHint(st(i), "Rifleman").text; expect(h.length).toBeGreaterThan(10); expect(h.length).toBeLessThan(50); expect(h).not.toMatch(/flag/i); }
  });
  it("knows how whole everything is that stands there", () => {
    const p = new Places(file), at = (n: string) => p.all.get(n)!; for (const u of updates) p.told(u.q);
    for (const u of updates) for (const r of u.q ?? []) expect([...p.all.values()].some((q) => Math.abs(q.x * 100 - r[2]) < 1 && Math.abs(q.y * 100 - r[3]) < 1), String(r)).toBe(true);
    p.stage(st(2), rules); expect([at("west mouth 1").health, at("west mouth 2").health, at("west core").open]).toEqual([0, 1, false]);
    expect(p.foes(st(2)).length).toBe(3); p.stage(st(4), rules); expect(at("west core").open).toBe(true); expect(p.foes(st(4)).length).toBe(1);
    const late = new Places(file); late.stage(st(6), rules); expect([late.all.get("west core")!.health, late.all.get("west mouth 2")!.health, late.all.get("east core")!.health]).toEqual([0, 0, 1]); // who comes late sees the same
    p.told([[1, 20, 5000, 8150, 0, 1, 100, 40]]); expect(p.generator.health).toBe(0.4); expect(p.job(50, 79)).toMatchObject({ name: "Generator", health: 0.4 }); expect(p.job(50, 70)).toBeUndefined();
    expect(p.crate(28.5, 46)).toBe(true); expect(p.crate(28.5, 45)).toBe(false); expect([p.camp(50, 79), p.camp(44, 97), p.camp(21, 50)]).toEqual([true, true, false]);
    expect(p.dug(st(5), 690 * DT - 5)).toEqual({ holes: ["west"], dug: 10, open: false }); expect(p.dug(st(6), 30).open).toBe(true); expect(p.dug(st(1), 30).holes).toEqual([]);
  });
});

/** Plays the recording at 60 pictures a second; updates come as they were sent. */
const play = (each: (b: Beast[], t: number, all: Beasts) => void, seen = () => false): Beasts => {
  const m = new SiegeMap(file); lay(m, file); const b = new Beasts(m, new Places(file)); let i = 0;
  for (let step = 2; step < 240; step++) { while (i < updates.length && updates[i].s <= step) { const u = updates[i++]; for (const f of u.f ?? []) if (f[0] === "dead") b.gone(f[3]); b.told(u.s, u.n, seen); } b.step(); for (const part of [0, 0.5]) each(b.shown(part), b.others.clock + part, b); }
  return b;
};
describe("the creatures, as they are shown", () => {
  it("go the way they really went, three steps behind, and do what they did there", () => {
    let checked = 0, states = 0;
    play((all, t) => { for (const q of all) { if (q.ghost) continue; const r = really[q.n], i = r.findIndex(([s]) => s >= t); if (i < 1) continue; const a = r[i - 1], c = r[i], k = (t - a[0]) / (c[0] - a[0]);
      expect(Math.hypot(a[1] + (c[1] - a[1]) * k - q.x, a[2] + (c[2] - a[2]) * k - q.y), `${q.n} at ${t}`).toBeLessThan(0.2); checked++; if ([a[3], c[3], r[Math.max(0, i - 2)][3]].includes(q.state)) states++; } });
    expect(checked).toBeGreaterThan(300); expect(states / checked).toBeGreaterThan(0.97);
  });
  it("are told once that they warn and once that they leap, the warning never after it", () => {
    const warned: number[] = [], leapt: number[] = []; play((all, t) => { for (const q of all) { if (q.strikes) warned.push(t); if (q.leaps) leapt.push(t); } });
    const r = Object.values(really).find((x) => x.some(([, , , s]) => s === WARNS))!, at = (s: number) => r.find((x) => x[3] === s)![0];
    expect(warned.length).toBe(1); expect(leapt.length).toBe(1); expect(Math.abs(leapt[0] - at(STRIKES))).toBeLessThan(2.1); expect(warned[0]).toBeGreaterThan(at(WARNS) - 4); expect(warned[0]).toBeLessThan(at(WARNS) + 2.1);
  });
  it("climb out of the hole they really come out of", () => {
    const from = new Map<number, number[]>(); play((all) => { for (const q of all) if (q.state === CLIMBS) { expect(q.hole?.name).toMatch(/^west mouth/); expect([q.vx, q.vy]).toEqual([0, 0]); from.set(q.n, [...(from.get(q.n) ?? []), q.climbed]); } });
    expect(from.size).toBeGreaterThanOrEqual(3); for (const c of from.values()) { expect(c.at(-1)!).toBeGreaterThan(c[0]); expect(c.at(-1)!).toBeLessThanOrEqual(CLIMB); }
  });
  it("stay where they were seen last until that place is seen to be empty, a few of them at most", () => {
    const b = play(() => {}), n = b.size, last = updates.at(-1)!.s; expect(n).toBeGreaterThan(0);
    b.told(last + 2, [], () => false); for (let i = 0; i < 12; i++) b.step(); expect(b.shown(0).every((q) => q.ghost && q.vx === 0)).toBe(true); expect(b.size).toBe(n); expect(b.foes()).toEqual([]); expect(b.dots()).toEqual([]);
    b.told(last + 4, [], () => true); expect(b.size).toBe(0);
    for (let i = 0; i < 30; i++) b.told(last + 10 + i * 2, [[1000 + i, 5000, 6000, 0, 8]], () => false); for (let i = 0; i < 30; i++) b.step(); b.told(last + 99, [], () => false); expect(b.size).toBeLessThanOrEqual(GHOSTS); b.clear(); expect(b.size).toBe(0);
  });
});

describe("the words", () => {
  const p = (n: number, kills: number): Person => ({ n, name: `Ann ${n}`, team: n, bot: false, kills, deaths: 0 });
  it("say whom a creature got, and nothing for other weapons", () => { expect(beastLine(32, p(1, 0), 1)?.text).toBe("A Scuttler got you"); expect(beastLine(32, p(2, 0), 1)?.text).toBe("A Scuttler got Ann 2"); expect(beastLine(1, p(2, 0), 1)).toBeNull(); });
  it("show everybody on one side, always with you", () => {
    expect(crew([p(1, 2)], 1, 5).map((c) => c.name)).toEqual(["You"]); const c = crew(Array.from({ length: 24 }, (_, i) => p(i + 1, 24 - i)), 24, 5); expect(c.map((q) => q.rows.length)).toEqual([5, 5]); expect(c[1].rows.at(-1)!.me).toBe(true); expect(c[0].rows[0].name).toBe("Ann 1");
  });
  it("add up the money for creatures for five seconds", () => { const q = new Purse(); q.add(4, 1); q.add(4, 2); expect(q.take(5.5)).toBe(0); expect(q.take(6)).toBe(8); expect(q.take(9)).toBe(0); });
});

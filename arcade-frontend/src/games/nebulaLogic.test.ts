import { describe, expect, it } from "vitest";
import { boardRows, BREAK_OFF, Careful, clock, Cover, deathHint, gunOf, Log, LOG_ROWS, penLine, Sender, stationLine, stationNews, stationParts, thrustOf, turn, viewBox, type Part } from "./nebulaLogic";

const st = (o: number, a: number[], b: number, c: [number, number, number] = [-1, 0, 0]) => ({ o, a, b, c });
const facts = { gun: "light", nearStation: false, theirStation: false, leftStation: 99, foes: 1, friends: 0, life: 10, fromDock: 0 };

describe("Nexin Nebula, worked out without drawing", () => {
  it("the view fills any canvas without stretching and shows no more than the server sends", () => {
    for (const [w, h] of [[1280, 440], [1920, 800], [800, 700], [3440, 900], [500, 900]]) {
      const b = viewBox(w, h, 800000, 1.3, 2.4, { w: 0, h: 0, k: 0 });
      expect(b.w / b.h).toBeCloseTo(w / h, 6); expect(b.k).toBeCloseTo(w / b.w, 6); expect(b.w * b.h).toBeLessThanOrEqual(800001);
    }
  });
  it("the station's parts: clean at the start, stumps where arms stood, burnt and open once broken", () => {
    const out: Part[] = ["none", "none", "none", "none"];
    expect(stationParts(st(-1, [0, 0, 0, 0], 0), false, [], out)).toEqual({ orb: "none", burnt: false, open: false }); expect(out).toEqual(["none", "none", "none", "none"]);
    expect(stationParts(st(1, [10, 4, 0, 0], 10), true, [true, true, true, false], out)).toEqual({ orb: "whole", burnt: false, open: false }); expect(out).toEqual(["whole", "worn", "gone", "none"]);
    expect(stationParts(st(1, [0, 0, 0, 0], 5), true, [true, true, true, true], out)).toEqual({ orb: "worn", burnt: false, open: true });
    expect(stationParts(st(-1, [0, 0, 0, 0], 0), true, [], out)).toEqual({ orb: "none", burnt: true, open: true }); expect(out).toEqual(["gone", "gone", "gone", "gone"]);
  });
  it("the station's line says who has it, who is taking it, and when it is contested", () => {
    expect(stationLine(null, 15)).toMatchObject({ kind: "open", share: 0 });
    expect(stationLine(st(-1, [0, 0, 0, 0], 0), 15).text).toBe("Open");
    expect(stationLine(st(-1, [0, 0, 0, 0], 0, [0, 7.5, 0]), 15)).toEqual({ text: "Blue capturing 7 / 15 s", share: 0.5, kind: "taking", team: 0 });
    expect(stationLine(st(-1, [0, 0, 0, 0], 0, [0, 7.5, 1]), 15).kind).toBe("contested");
    expect(stationLine(st(1, [10, 10, 0, 0], 10), 15)).toEqual({ text: "Orange holds it", share: 0.5, kind: "held", team: 1 });
    expect(stationLine(st(1, [0, 0, 0, 0], 4), 15)).toMatchObject({ text: "Orange's orb is bare", share: 0.4 });
  });
  it("leaving the station's cover: only by flying off it while your team still has it", () => {
    const c = new Cover(); c.see(true, false, true, 1); expect(c.left).toBeLessThan(-1e8); // flying past
    c.see(true, true, true, 2); c.see(true, true, true, 3); expect(c.left).toBeLessThan(-1e8); // still on it
    c.see(false, true, true, 4); c.see(false, false, true, 5); expect(c.left).toBeLessThan(-1e8); // the orb broke first, then you left
    c.see(true, true, true, 6); c.see(false, false, true, 7); expect(c.left).toBeLessThan(-1e8); // both in one message
    c.see(true, true, true, 8); c.see(true, false, false, 9); c.see(true, false, true, 14); expect(c.left).toBeLessThan(-1e8); // down on the deck, then out of the dock
    c.see(true, true, true, 20); c.see(true, false, true, 21); c.see(false, false, true, 22); expect(c.left).toBe(21); // left, and it fell later
  });
  it("the log keeps six rows, newest first, and marks your kills and deaths", () => {
    const l = new Log(), name = (i: number) => `n${i}`;
    for (let i = 0; i < 9; i++) l.kill({ v: 3, by: 0, tm: 0, w: "light" }, 0, name);
    expect(l.rows).toHaveLength(LOG_ROWS); expect(l.rows[0]).toMatchObject({ by: "n0", v: "n3", end: " (light guns)", kind: "mine" });
    l.kill({ v: 0, by: -1, tm: 1, w: "arm" }, 0, name); expect(l.rows[0]).toMatchObject({ by: "Orange station", end: " (arm guns)", kind: "death" });
    l.news(stationNews({ k: "take", o: 1 }), false); expect(l.rows[0]).toMatchObject({ by: "Orange took the station", v: "" });
    expect(stationNews({ k: "orb", o: 0, tm: 1 })).toBe("Orange broke Blue's orb"); expect(stationNews({ k: "arm", o: 0 })).toBe("Blue lost a station arm");
  });
  it("one hint per death, about what just happened, and only about what the game has now", () => {
    const cases = [facts, { ...facts, gun: "arm" }, { ...facts, leftStation: 2 }, { ...facts, foes: 4 }, { ...facts, nearStation: true }, { ...facts, nearStation: true, theirStation: true }, { ...facts, life: 90 }];
    const said = cases.map(deathHint);
    expect(new Set(said).size).toBe(cases.length);
    for (const h of said) { expect(h.length).toBeLessThan(120); expect(h).not.toMatch(/gold|shop|buy|upgrade|bount|hull class|cruiser|laser|rocket/i); }
  });
  it("the line under the log: watching, dock, death with who and how long, a bot flying for you", () => {
    const n = (i: number) => `n${i}`;
    expect(penLine(null, n, "")).toMatch(/watching/); expect(penLine({ st: "docked" }, n, "")).toMatch(/launches/); expect(penLine({ st: "flying" }, n, "old hint")).toBe("");
    expect(penLine({ st: "dead", back: 3.2, by: [2, "light"] }, n, "H.")).toBe("Back in 4 s. n2's light guns got you. H.");
    expect(penLine({ st: "dead", back: 1, by: [-1, "arm"] }, n, "")).toMatch(/The station's arm guns got you/); expect(penLine({ st: "flying", auto: 1 }, n, "")).toMatch(/bot/);
  });
  it("while the docks are shut: how long, what to press, and that your press counted", () => {
    const say = (d: [number, number, number], m: any = { st: "docked", gold: 900 }) => penLine(m, () => "", "", undefined, 900, d);
    expect(say([52, 1, 0])).toBe("Docks open in 52 s. Press W, A, S or D to start now"); // alone, or the others are ready
    expect(say([12, 3, 0])).toBe("Docks open in 12 s. Ready? Press W, A, S or D");
    expect(say([12, 1, 1])).toBe("You're ready, waiting for 1 more. Docks open in 12 s"); expect(say([9, 2, 1])).toMatch(/waiting for 2 more/);
    expect(say([9, 2, 0], null)).toBe("You are watching this match. Docks open in 9 s");
  });
  it("two deaths within 30 s: when to go home, until you have flown for a minute", () => {
    const c = new Careful(); c.died(100); expect(c.on).toBe(false); c.died(131); expect(c.on).toBe(false); c.died(160); expect(c.on).toBe(true);
    c.lives(59); expect(c.on).toBe(true); c.lives(60); expect(c.on).toBe(false); c.died(300); expect(c.on).toBe(false);
    const say = (m: any, spend = 0) => penLine(m, () => "n", "Old hint.", undefined, spend, undefined, true);
    expect(say({ st: "flying" })).toBe(BREAK_OFF); expect(say({ st: "dead", back: 3, by: [1, "light"] })).toBe(`Back in 3 s. n's light guns got you. ${BREAK_OFF}`);
    expect(say({ st: "docked" })).toMatch(/launches you/); expect(say({ st: "docked" }, 500)).toMatch(/500 gold/); expect(BREAK_OFF.length).toBeLessThan(80);
  });
  it("the board: a column per team, best first", () => {
    const rows = boardRows([[0, "a", 0, 1, 0], [1, "b", 1, 5, 2], [2, "c", 1, 0, 0], [3, "d", 1, 0, 3]], 2, 2);
    expect(rows.map((r) => r.n)).toEqual(["b", "c", "a", "d"]);
  });
  it("only WASD thrusts, diagonals no faster", () => {
    const o = { x: 0, y: 0 };
    expect(thrustOf(new Set(["KeyW", "KeyD"]), o)).toEqual({ x: 0.707, y: -0.707 }); expect(thrustOf(new Set(["ArrowUp", "KeyQ", "Space"]), o)).toEqual({ x: 0, y: 0 }); expect(thrustOf(new Set(["KeyA", "KeyD"]), o)).toEqual({ x: 0, y: 0 });
  });
  it("sends keys at once, aim at most 20 a second, never over 25, and stays alive when still", () => {
    const s = new Sender(); let n = 0;
    for (let t = 0; t < 1000; t += 5) if (s.due(t, false, t)) { s.sent(t, t); n++; }
    expect(n).toBeLessThanOrEqual(20); expect(n).toBeGreaterThan(15);
    for (let t = 1000; t < 2000; t += 5) if (s.due(t, true, 0)) { s.sent(t, 0); n++; }
    expect(n).toBeLessThanOrEqual(50);
    const q = new Sender(); let k = 0; for (let t = 0; t < 2000; t += 16) if (q.due(t, false, 0)) { q.sent(t, 0); k++; }
    expect(k).toBeGreaterThanOrEqual(4); expect(k).toBeLessThanOrEqual(6);
  });
  it("noses turn the short way; a shot near an arm belongs to its gun; the clock counts up its last second", () => {
    expect(turn(3, -3, 0.1)).toBeCloseTo(3.1); expect(turn(0, 0.05, 0.1)).toBe(0.05);
    expect(gunOf(150, 150, [Math.PI / 4, -Math.PI / 4], 212)).toBe(0); expect(gunOf(0, 0, [0], 212)).toBe(-1);
    expect(clock(61)).toBe("1:01"); expect(clock(0.2)).toBe("0:01"); expect(clock(-4)).toBe("0:00");
  });
});

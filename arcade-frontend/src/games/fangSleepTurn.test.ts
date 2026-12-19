// The vampire's sleep turns (art 6.1: no snap from / to idle): entering sleep plays lie-down once then loops sleep,
// leaving it plays get-up once then the next clip; a move cuts get-up short; a model without the turns keeps
// today's blend. Client-only (no wire change), no allocation a frame.
import { describe, expect, it } from "vitest";
import { SLEEP_ONCE, sleepTurn, type SleepTurn } from "./fangLogic";

const CLIPS = new Map([["idle", { duration: 2 }], ["sleep", { duration: 6.9 }], ["lie-down", { duration: 2.73 }], ["get-up", { duration: 2.73 }],
  ["run", { duration: 1 }]]);
/** Runs `states` (one clipFor name a frame, 100 ms apart) through sleepTurn and returns the clips played. */
function frames(states: string[], clips: ReadonlyMap<string, { duration: number }> = CLIPS, msPerS = 1000) {
  const s: SleepTurn = { sp: 0, spEnd: 0 };
  return states.map((c, i) => sleepTurn(s, c, clips, i * 100, msPerS));
}
const rep = (c: string, n: number) => Array<string>(n).fill(c);
const runs = (xs: string[]) => xs.reduce<[string, number][]>((r, x) => (r.length && r[r.length - 1][0] === x ? r[r.length - 1][1]++ : r.push([x, 1]), r), []);

describe("vampire sleep turns", () => {
  it("entry: idle -> lie-down once (its 2.73 s) -> sleep loop", () => {
    expect(runs(frames([...rep("idle", 3), ...rep("sleep", 40)]))).toEqual([["idle", 3], ["lie-down", 28], ["sleep", 12]]);
  });

  it("exit: sleep -> get-up once -> the next state's clip (idle, or a ritual: it waits for get-up)", () => {
    expect(runs(frames([...rep("sleep", 40), ...rep("idle", 35)]))).toEqual([["lie-down", 28], ["sleep", 12], ["get-up", 28], ["idle", 7]]);
    expect(runs(frames([...rep("sleep", 30), ...rep("ritual", 30)])).slice(-2)).toEqual([["get-up", 28], ["ritual", 2]]);
  });

  it("cut short: a move during get-up (or on waking) plays the move at once, so the body never lags the server", () => {
    expect(runs(frames([...rep("sleep", 30), ...rep("idle", 5), ...rep("run", 5)])).slice(-2)).toEqual([["get-up", 5], ["run", 5]]);
    expect(runs(frames([...rep("sleep", 30), ...rep("run", 5)])).slice(-1)).toEqual([["run", 5]]);
    expect(runs(frames([...rep("sleep", 30), "die"])).slice(-1)).toEqual([["die", 1]]);
  });

  it("woken during lie-down: get-up straight away; slow speed stretches both turns", () => {
    expect(runs(frames([...rep("sleep", 10), ...rep("idle", 30)]))).toEqual([["lie-down", 10], ["get-up", 28], ["idle", 2]]);
    expect(runs(frames(rep("sleep", 60), CLIPS, 2000))).toEqual([["lie-down", 55], ["sleep", 5]]);
  });

  it("a model without lie-down / get-up keeps today's blend (sleep in, idle out)", () => {
    const bare = new Map([["idle", { duration: 2 }], ["sleep", { duration: 6.9 }]]);
    expect(runs(frames([...rep("idle", 2), ...rep("sleep", 5), ...rep("idle", 2)], bare))).toEqual([["idle", 2], ["sleep", 5], ["idle", 2]]);
  });

  it("both turns play once (clamped), not looped", () => {
    expect([...SLEEP_ONCE].sort()).toEqual(["get-up", "lie-down"]);
  });

  it("no allocation a frame: sleepTurn only mutates its state and returns names it was given", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangLogic.ts", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("export function sleepTurn"), src.indexOf("\n}\n", src.indexOf("export function sleepTurn")));
    expect(body.length).toBeGreaterThan(100);
    expect(body.replace(/^export function[^\n]*\n/, "")).not.toMatch(/new |=>|\[|`|\{ *\w+:/); // no objects, arrays, closures or template strings
    const s: SleepTurn = { sp: 0, spEnd: 0 };
    for (let i = 0; i < 100; i++) sleepTurn(s, i < 50 ? "sleep" : "idle", CLIPS, i * 100);
    expect(Object.keys(s)).toEqual(["sp", "spEnd"]);
  });
});

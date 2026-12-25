import { describe, expect, it } from "vitest";
import { ARM_ANGLES, ARM_OFF_S, type StationLook, type StationModel } from "./nebulaModels";
import type { NebulaFx } from "./nebulaFx";
import { ORB_S, StationShow } from "./nebulaShow";

type Seen = { team: number; open: number; burnt: number; scar: number; power: number; out: number[] };
/** Plays a station's story at 30 frames a second and keeps what was shown: the look, effects by name, arms flying off. */
function play(at: (t: number) => Partial<StationLook>, seconds: number, from = 0) {
  const looks: Seen[] = [], fx: Record<string, number>[] = [], off: number[] = [], show = new StationShow();
  const st = { look: (l: Seen) => looks.push({ ...l, out: [...l.out] }), breakOff: (i: number, age: number, _t: number, o: { x: number; y: number }[]) => { if (age >= 0 && age < ARM_OFF_S) off.push(i); for (const q of o) q.x = q.y = 0; } } as unknown as StationModel;
  for (let n = 0; n <= seconds * 30; n++) {
    const calls: Record<string, number> = {}, t = from + n / 30;
    const rec = new Proxy({}, { get: (_, k: string) => () => { calls[k] = (calls[k] ?? 0) + 1; } }) as NebulaFx;
    show.draw(st, { team: 1, arms: ["whole", "whole", "whole", "whole"], orb: "whole", open: 0, burnt: 0, aim: ARM_ANGLES, ...at(t) }, 0, 0, t, rec); fx.push(calls);
  }
  return { looks, fx, off };
}
const GONE = ["gone", "gone", "gone", "gone"] as const, DEAD: Partial<StationLook> = { team: -1, arms: [...GONE], orb: "none", open: 1, burnt: 1 };

describe("the station between its states", () => {
  it("an arm that breaks off blows, flies and then leaves only a smoking stump", () => {
    const r = play((t) => ({ arms: [t < 0.5 ? "hurt" : "gone", "whole", "whole", "whole"] }), 3.5);
    expect(new Set(r.off)).toEqual(new Set([0])); expect(r.off.length).toBeGreaterThan(70); expect(r.off.length).toBeLessThan(78);
    expect(r.fx[5].blast).toBeUndefined(); expect(r.fx[17].blast).toBeGreaterThan(0); expect(r.fx[100]).toEqual({ smoulder: 1 });
  });
  it("the orb blows up once, and the deck chars outwards instead of switching", () => {
    const r = play((t) => t < 0.5 ? { arms: [...GONE], open: 1 } : DEAD, 3);
    expect(r.fx[16].flash).toBe(1); expect(r.fx[Math.ceil((0.6 + ORB_S) * 30)].blast).toBeUndefined();
    const mid = r.looks[25].burnt; expect(mid).toBeGreaterThan(0.1); expect(mid).toBeLessThan(0.9); expect(r.looks[80].burnt).toBe(1); expect(r.off).toEqual([]);
  });
  it("the petals take half a second, and a new arm slides out", () => {
    const r = play((t) => t < 0.5 ? { arms: ["gone", "whole", "whole", "whole"], open: 1 } : { open: 0 }, 2);
    expect(r.looks[10].open).toBe(1); expect(r.looks[22].open).toBeGreaterThan(0.1); expect(r.looks[22].open).toBeLessThan(0.9); expect(r.looks[40].open).toBe(0);
    expect(r.looks[25].out[0]).toBeGreaterThan(0.05); expect(r.looks[25].out[0]).toBeLessThan(0.95); expect(r.looks[25].out[1]).toBe(1); expect(r.looks[45].out[0]).toBe(1);
  });
  it("a capture brings the lamps up on a whole deck", () => {
    const r = play((t) => t < 0.5 ? DEAD : { arms: [...GONE], orb: "hurt", open: 1 }, 2);
    expect(r.looks[17].power).toBeLessThan(1); expect(r.looks[17].scar).toBeGreaterThan(0.5); expect(r.looks[40]).toMatchObject({ power: 1, burnt: 0, team: 1 });
  });
  it("the station's fires and blasts are drawn under the ships, and nothing else is", () => {
    let under = false; const at: boolean[] = [], show = new StationShow(), st = { look() {}, breakOff() {} } as unknown as StationModel;
    const rec = new Proxy({}, { get: () => () => { at.push(under); }, set: (_, k, v) => { if (k === "below") under = v; return true; } }) as NebulaFx;
    for (let n = 0; n < 60; n++) { const t = n / 30; show.draw(st, { team: 1, arms: t < 0.5 ? ["hurt", "gone", "gone", "gone"] : [...GONE], orb: t < 1 ? "hurt" : "none", open: 1, burnt: t < 1 ? 0 : 1, aim: ARM_ANGLES }, 0, 0, t, rec); expect(under).toBe(false); }
    expect(at.length).toBeGreaterThan(100); expect(at.every((x) => x)).toBe(true);
  });
  it("what happened while it was off the screen isn't played", () => {
    const show = play(() => DEAD, 0.2, 50); expect(show.looks[0].burnt).toBe(1); expect(show.fx[0].flash).toBeUndefined();
  });
});

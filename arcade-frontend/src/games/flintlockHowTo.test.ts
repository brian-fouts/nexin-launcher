// The first instructions' clock (plan flintlock-flags.md 2026-12-28 step 3 f).
import { describe, expect, it } from "vitest";
import { HOWTO, HOWTO_KEY, HowTo, MATCHES, MAX_S, MIN_S } from "./flintlockHowTo";

const store = () => { const m: Record<string, string> = {}; return { m, getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } }; };
const run = (h: HowTo, from: number, s: number, paused = false) => { for (let i = 0; i <= s * 10; i++) h.tick(from + i * 100, paused); return from + s * 1000; };

describe("HowTo", () => {
  it("says it in order: fire, move, jump, the flag (yours must be home), Supplies, the Armory", () => {
    expect(HOWTO.map((s) => s.key)).toEqual(["fire", "move", "jump", "flag", "supplies", "armory"]);
    expect(HOWTO[0].text).toMatch(/left mouse button/);
    expect(HOWTO[3].text).toMatch(/must be home/);
    for (const s of HOWTO) expect(s.text.length * 7, s.text).toBeLessThanOrEqual(1280 - 36); // the hint row at 1280 px, uncut
  });
  it("a line stays MIN_S though done, until done, and at most MAX_S", () => {
    expect([MIN_S, MAX_S]).toEqual([8, 30]);
    const h = new HowTo(store());
    h.did("fire");
    let t = run(h, 0, 7.9);
    expect(h.line).toBe(HOWTO[0].text);
    t = run(h, t, 0.3);
    expect(h.line).toBe(HOWTO[1].text);
    t = run(h, t, 29);
    expect(h.line).toBe(HOWTO[1].text);
    run(h, t, 1.5);
    expect(h.line).toBe(HOWTO[2].text);
  });
  it("waits while you are dead, and a stalled tab eats no line", () => {
    const h = new HowTo(store());
    let t = run(h, 0, 5);
    t = run(h, t, 60, true);
    expect(h.line).toBe(HOWTO[0].text);
    h.tick(t + 600_000, false);
    expect(h.line).toBe(HOWTO[0].text);
  });
  it("shows in the first 3 matches, counted once play starts; junk in storage counts as none", () => {
    const s = store();
    for (let i = 0; i < MATCHES; i++) {
      const h = new HowTo(s);
      expect(h.line, `match ${i}`).toBe(HOWTO[0].text);
      h.tick(0, true); // left while loading: not counted
      expect(s.m[HOWTO_KEY] ?? "0").toBe(String(i));
      h.tick(100, false);
    }
    expect(s.m[HOWTO_KEY]).toBe("3");
    expect(new HowTo(s).line).toBeNull();
    s.m[HOWTO_KEY] = "x-1";
    expect(new HowTo(s).line).toBe(HOWTO[0].text);
  });
});

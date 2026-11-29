import { describe, expect, it } from "vitest";
import type { Snapshot } from "../game/protocol";
import { soundCues } from "./cues";
import { Limiter, loopLevel, tickDue } from "./limits";

const snap = (over: Partial<Snapshot>): Snapshot => ({
  type: "snap", t: 0, phase: "wave", paused: false, pausedBy: null, level: 1, endless: false, countdown: null,
  nextWaveSize: null, remaining: 0, lives: 20, gold: 0, result: null, player: [0, 0], towers: [], monsters: [],
  projectiles: [], puddles: [], beams: [], events: [], spectators: [], ...over,
});

describe("sounds", () => {
  it("each attack has its own sound", () => {
    const towers: Snapshot["towers"] = [
      [1, "machine_gun", 10, 0, 1, 0, 1, null, 0], [2, "tesla", -10, 0, 1, 0, 1, null, 0], [3, "oil", 0, 5, 1, 0, 1, null, 0],
    ];
    const prev = snap({ towers, projectiles: [[9, "ice", 0, 0]] });
    const now = snap({
      towers,
      puddles: [[40, 0, 0, 14, 5, 1]],
      projectiles: [[9, "ice", 1, 0], [10, "shell", 0, 0], [11, "rocket", 0, 0], [12, "slime", 0, 0], [13, "plague", 0, 0]],
      events: [["shot", 1, 5], ["chain", 2, [], []], ["lob", 3, 0, 0], ["boom", 1, 2, 3], ["frost", 1, 2, 3], ["shatter", 1, 2, 18], ["leak", 5, 19], ["kill", 6, 1, 2, 10], ["built", 1], ["blaze", 40]],
    });
    const sounds = soundCues(prev, now).cues.map((c) => c.sound).sort();
    expect(sounds).toEqual(["blaze", "boom", "build", "cannon", "die", "frost", "gun", "oil", "plague", "rocket", "scream", "shatter", "slime", "zap"]);
  });

  it("ticks on 3, 2, 1 and blows the trumpet when the wave starts", () => {
    expect(tickDue(3.4, 2.95)).toBe(3);
    expect(tickDue(2.95, 2.9)).toBeNull();
    expect(tickDue(1.02, 0.98)).toBe(1);
    expect(tickDue(5.1, 4.9)).toBeNull();
    const counting = snap({ phase: "countdown", countdown: 0.05 });
    expect(soundCues(counting, snap({ phase: "wave" })).trumpet).toBe(true);
    expect(soundCues(snap({}), snap({})).trumpet).toBe(false);
  });

  it("many towers firing at once don't pile up", () => {
    const lim = new Limiter();
    let played = 0;
    for (let i = 0; i < 100; i++) if (lim.allow("gun", i * 0.01, 0.05)) played++; // 100 shots in one second
    expect(played).toBeLessThanOrEqual(15);
    expect(played).toBeGreaterThan(5);
    expect(loopLevel(0)).toBe(0);
    expect(loopLevel(1)).toBe(1);
    expect(loopLevel(50)).toBe(2);
  });
});

describe("key", () => {
  it("every pitched sound is a C-major note (they harmonize)", async () => {
    const { note, inCMajor, randomNote } = await import("./limits");
    expect(note("A4")).toBeCloseTo(440);
    expect(note("C4")).toBeCloseTo(261.63, 1);
    expect(() => note("F#3")).toThrow();
    for (let i = 0; i < 50; i++) expect(inCMajor(randomNote(4, 6))).toBe(true);
    // No raw frequencies left in the synth's oscillators: they all go through note()/randomNote().
    const src = (await import("./sound.ts?raw")).default as string;
    const oscCalls = [...src.matchAll(/this\.osc\([^,]+,\s*"\w+",\s*([^,]+),\s*([^,]+),/g)];
    expect(oscCalls.length).toBeGreaterThan(15);
    for (const [, f0, f1] of oscCalls) {
      for (const f of [f0, f1]) expect(f.trim()).toMatch(/^(note\("[A-G]-?\d"\)|f0( \/ 2)?|f)$/);
    }
  });
});

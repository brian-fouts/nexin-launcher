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

describe("recorded sounds", () => {
  it("every sound the game plays is made of recorded clips that exist, with sane pitch and gain", async () => {
    const { RECIPES, LOOPS, CLIP_LENGTHS, voicesFor, soundLength } = await import("./recipes");
    const { SOUND_LIMITS } = await import("./limits");
    const files = Object.keys(import.meta.glob("../../public/sfx/*.mp3")).map((f) => f.split("/").pop()!.replace(".mp3", ""));
    // + the Epidemic Sound files: never in git, deploy.sh copies them in (the catalogue check makes sure they are there)
    const credits = (await import("../../public/sfx/CREDITS.txt?raw")).default as string;
    for (const m of credits.matchAll(/^ {2}([\w-]+)\.mp3: Epidemic Sound \(subscription\)$/gm)) files.push(m[1]);
    for (const kind of Object.keys(SOUND_LIMITS)) expect(RECIPES[kind], kind).toBeTruthy();
    const used = new Set<string>();
    for (const layers of [...Object.values(RECIPES), ...Object.values(LOOPS)]) {
      for (const l of layers) {
        expect(l.rate[0]).toBeGreaterThan(0.2);
        expect(l.rate[1]).toBeGreaterThanOrEqual(l.rate[0]);
        expect(l.gain).toBeGreaterThan(0);
        for (const c of l.clips) used.add(c);
      }
    }
    for (const c of used) {
      expect(files, c).toContain(c);
      expect(CLIP_LENGTHS[c], c).toBeGreaterThan(0);
    }
    const v = voicesFor("cannon", () => 0);
    expect(v.map((x) => x.clip)).toEqual(["cannon1", "lowboom1"]);
    // pass B: cannon1 is now a recorded low cannon (Epidemic), played near its own pitch, not a slowed shotgun
    expect(v[0].rate).toBeGreaterThanOrEqual(0.9);
    expect(v[0].rate).toBeLessThanOrEqual(1.05);
    expect(soundLength(v)).toBeGreaterThan(1); // the boom has its tail
  });

  it("loops skip mp3 end padding, so the laser loop has no gap at its seam (art review, pass B)", async () => {
    const { loopEndFor, CLIP_LENGTHS } = await import("./recipes");
    const n = CLIP_LENGTHS.saucer;
    expect(loopEndFor("saucer", n + 0.023)).toBe(n); // decoder kept 23 ms of padding: loop at the real length
    expect(loopEndFor("saucer", n)).toBe(n);
    expect(loopEndFor("saucer", n + 1)).toBe(n + 1); // much longer: not padding, play it all
    expect(loopEndFor("nope", 2)).toBe(2);
    const src = (await import("./sound.ts?raw")).default as string;
    expect(src).toMatch(/src\.loopEnd = loopEndFor\(/);
  });

  it("monsters die with a gasp, not water; the laser sounds sci-fi, not like a buzzing transformer (owner)", async () => {
    const { RECIPES, LOOPS, voicesFor, soundLength } = await import("./recipes");
    const die = RECIPES.die.flatMap((l) => l.clips);
    expect(die).toEqual(expect.arrayContaining(["groan1", "groan2", "sigh"]));
    for (const c of die) expect(c).not.toMatch(/slime|splash|bubbles|thud/);
    // owner 9826b80d: the thud layer is gone; one voice carries the whole death, a little louder than the 0.5 it had over the thud
    expect(RECIPES.die).toHaveLength(1);
    expect(RECIPES.die[0].gain).toBeCloseTo(0.55);
    const v = voicesFor("die", () => 0.99);
    expect(v.map((x) => x.clip)).toEqual(["sigh"]);
    expect(soundLength(v)).toBeGreaterThan(1);
    const laser = LOOPS.laser.flatMap((l) => l.clips);
    expect(laser).toContain("saucer");
    for (const c of ["hum", "drone"]) expect(laser).not.toContain(c); // buzzing, vacuum-cleaner rumble
    for (const l of LOOPS.laser) expect(l.highpass).toBeGreaterThan(0); // no low rumble
    expect(RECIPES.trumpet.flatMap((l) => l.clips)).toEqual(["wardrum"]); // one drum hit, not a bugle call, never a gong
    // the owner's arc laser: one shot (owner 2026-12-20: arc4 rejected, one approved take kept), a small rate spread;
    // no crackle, no weld, never zap1
    expect(RECIPES.zap).toHaveLength(1);
    expect(RECIPES.zap[0].clips).toEqual(["arc1"]);
    // owner 2026-12-20: where several takes were approved, one is kept
    expect(RECIPES.cannon[0].clips).toEqual(["cannon1"]);
    expect(RECIPES.frost[0].clips).toEqual(["ice1"]);
    expect(RECIPES.oil[0].clips).toEqual(["splash1"]);
    expect(RECIPES.zap[0].rate[0]).toBeLessThan(RECIPES.zap[0].rate[1]);
    expect(RECIPES.zap[0].rate[1] / RECIPES.zap[0].rate[0]).toBeLessThan(1.15);
    const anvil = RECIPES.build.find((l) => l.clips.includes("anvil"))!;
    // owner: the anvil was still a bit too high. The file now rings at 1.68 kHz (last 2.0, before that 2.56); played
    // at 0.7-0.8 it is heard at ~1.18-1.35 kHz, ~3 semitones below the last build clang (2.0 kHz x 0.7-0.8)
    const RING = 1684, OLD_HEARD = [2004 * 0.7, 2004 * 0.8];
    expect(anvil.rate[1]).toBeLessThanOrEqual(0.8);
    expect(anvil.rate[0]).toBeGreaterThanOrEqual(0.7);
    for (const i of [0, 1]) expect(12 * Math.log2(OLD_HEARD[i] / (RING * anvil.rate[i]))).toBeGreaterThanOrEqual(2.9);
  });

  it("nothing is synthesized any more (owner: real sounds, not 8-bit)", async () => {
    const src = (await import("./sound.ts?raw")).default as string;
    expect(src).not.toMatch(/createOscillator|this\.osc\(/);
  });
});

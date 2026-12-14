// @ts-expect-error: node built-ins have no types in this browser tsconfig (the test runs in Node)
import { statSync } from "node:fs";
import credits from "../../public/sfx/CREDITS.txt?raw";
import src from "./castle.ts?raw";
import { describe, expect, it } from "vitest";
import { SHRIEK_SCREAM_MS } from "./castleShriek";
import { SHRIEK_VOICE, SHRIEK_VOICE_GAP_MS, SHRIEK_VOICE_MAX, SHRIEK_VOICE_MS, SHRIEK_VOICE_VOL, ShriekVoice } from "./castleShriekVoice";

describe("the Harpy's shriek voice (art step 11, OW15)", () => {
  it("plays for an on-screen Harpy, never for an off-screen one", () => {
    const v = new ShriekVoice();
    expect(v.allow(0, false)).toBe(false);
    expect(v.allow(0, true)).toBe(true);
    expect(v.allow(10_000, false)).toBe(false);
  });

  it("at most one start per 0.5 s across all Harpies (fake clock)", () => {
    const v = new ShriekVoice();
    let n = 0;
    for (let t = 0; t < 10_000; t += 20) if (v.allow(t, true)) n++; // a shriek event every 20 ms for 10 s
    expect(n).toBeLessThanOrEqual(10_000 / SHRIEK_VOICE_GAP_MS + 1);
    expect(n).toBeGreaterThanOrEqual(10_000 / SHRIEK_VOICE_GAP_MS - 1);
    const w = new ShriekVoice();
    expect(w.allow(0, true)).toBe(true);
    expect(w.allow(SHRIEK_VOICE_GAP_MS - 1, true)).toBe(false);
    expect(w.allow(SHRIEK_VOICE_GAP_MS, true)).toBe(true);
  });

  it("never more than 2 playing at once, even with a shorter gap", () => {
    const v = new ShriekVoice();
    let max = 0;
    for (let t = 0; t < 5000; t += 7) { v.allow(t, true); max = Math.max(max, v.playing(t + SHRIEK_SCREAM_MS)); }
    expect(SHRIEK_VOICE_MAX).toBe(2);
    expect(max).toBeLessThanOrEqual(2);
    // a later start than the gap would allow is still refused while 2 play (delayMs moves the start)
    const w = new ShriekVoice();
    expect(w.allow(0, true, 0)).toBe(true);
    expect(w.allow(0, true, SHRIEK_VOICE_GAP_MS)).toBe(true);
    expect(w.playing(SHRIEK_VOICE_GAP_MS + 10)).toBe(2);
    expect(SHRIEK_VOICE_MS).toBeGreaterThan(SHRIEK_VOICE_GAP_MS);
  });

  it("starts on the scream frame (the event + SHRIEK_SCREAM_MS), volume ≤ 0.5", () => {
    const v = new ShriekVoice();
    v.allow(1000, true);
    expect(v.playing(1000 + SHRIEK_SCREAM_MS - 1)).toBe(1); // counted from its scheduled start
    expect(v.playing(1000 + SHRIEK_SCREAM_MS + SHRIEK_VOICE_MS + 1)).toBe(0);
    expect(SHRIEK_VOICE_VOL).toBeLessThanOrEqual(0.5);
  });

  it("the file is one CC0 mp3 ≤ 60 KB, credited, and castle.ts plays it only through the gate on the scream frame", () => {
    const url = new URL(`../../public/sfx/${SHRIEK_VOICE}.mp3`, import.meta.url);
    expect(statSync(url).size).toBeLessThanOrEqual(60 * 1024);
    expect(credits).toMatch(/harpy_shriek.*\n.*freesound\.org\/people\/Yacob_l\/sounds\/397690/);
    expect(src).toMatch(/voice\.allow\(now, !!\(f && view && onScreen\(f, view, e\.x, e\.y - HARPY_HEAD\)\)\)\)\s*\n\s*play\(SHRIEK_VOICE, \{ vol: SHRIEK_VOICE_VOL, gap: 0, delay: SHRIEK_SCREAM_MS \/ 1000, exact: true \}\)/);
    expect(src.match(/play\(SHRIEK_VOICE/g)).toHaveLength(1);
  });
});

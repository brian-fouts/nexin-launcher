import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// audio.ts under a fake Web Audio: every clip is fetched and decoded once at unlock, never per play (OW15); CTO A2:
// >= 60 ms between plays of the same clip, at most 8 sounds at once (step 18)
const started: { when: number; rate: number; buf: string }[] = [];
const sources: any[] = [];
const fetched: string[] = [];
let decodes = 0;
let fake: FakeCtx;
class FakeCtx {
  currentTime = 5;
  state = "running";
  destination = {};
  constructor() { fake = this; }
  createGain() { return { gain: { value: 1 }, connect: (x: any) => x }; }
  createBufferSource() {
    const s: any = { buffer: null, playbackRate: { value: 1 }, connect: (x: any) => x, onended: null,
      start: (when = 0) => started.push({ when, rate: s.playbackRate.value, buf: s.buffer.name }) };
    sources.push(s);
    return s;
  }
  decodeAudioData(b: any) { decodes++; return Promise.resolve({ name: b.name }); }
  resume() {}
}

beforeAll(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("AudioContext", FakeCtx);
  vi.stubGlobal("fetch", (u: string) => {
    fetched.push(u);
    const name = u.slice("/sfx/".length, -".mp3".length);
    return Promise.resolve({ arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8), { name })) });
  });
});
beforeEach(() => {
  for (const s of sources.splice(0)) s.onended?.(); // every earlier sound has ended
  started.length = 0;
  if (fake) fake.currentTime += 10;
});

const ready = async () => {
  const a = await import("./audio");
  a.unlock(); a.unlock();
  await new Promise((r) => setTimeout(r, 0));
  return a;
};

describe("audio.ts (Harpy shriek, OW15)", () => {
  it("decodes harpy_shriek once at unlock; plays reuse the buffer, delayed, never pitched up", async () => {
    const a = await ready();
    expect(fetched.filter((u) => u === "/sfx/harpy_shriek.mp3")).toHaveLength(1);
    const n = fetched.length, d = decodes, t = fake.currentTime;
    a.play("harpy_shriek", { vol: 0.45, gap: 0, delay: 0.4, exact: true });
    fake.currentTime += 0.1;
    a.play("harpy_shriek", { vol: 0.45, gap: 0, delay: 0.4, exact: true });
    expect(fetched.length).toBe(n);
    expect(decodes).toBe(d);
    expect(started.map((s) => [s.when, s.rate])).toEqual([[t + 0.4, 1], [t + 0.5, 1]]);
  });
});

describe("the throttle and the voice cap (CTO A2)", () => {
  it("the same clip never plays twice within 60 ms, even asked with gap 0; 60 ms later it plays again", async () => {
    const a = await ready();
    expect(a.MIN_GAP).toBe(0.06);
    a.play("sk2_ric", { gap: 0, exact: true });
    a.play("sk2_ric", { gap: 0, exact: true });
    fake.currentTime += 0.05;
    a.play("sk2_ric", { gap: 0, exact: true });
    expect(started).toHaveLength(1);
    fake.currentTime += 0.011;
    a.play("sk2_ric", { gap: 0, exact: true });
    expect(started).toHaveLength(2);
  });

  it("a clip picked from a group is held 60 ms on its own too (another group naming it can't double it)", async () => {
    const a = await ready();
    a.play("sk2_hit1", { exact: true });
    a.play("sk2_hit1|sk2_hit1", { exact: true });
    expect(started).toHaveLength(1);
  });

  it("at most 8 sounds at once: the 9th is dropped; when one ends a new one plays", async () => {
    const a = await ready();
    expect(a.MAX_VOICES).toBe(8);
    const names = ["sk2_laser1", "sk2_laser2", "sk2_laser3", "sk2_ric", "sk2_seeker", "sk2_toss", "sk2_burst", "sk2_kill", "sk2_portal", "sk2_pen"];
    for (const n of names) a.play(n, { exact: true });
    expect(started).toHaveLength(8);
    expect(a.playing()).toBe(8);
    sources[0].onended();
    expect(a.playing()).toBe(7);
    a.play("sk2_belt", { exact: true });
    expect(started).toHaveLength(9);
    expect(started.at(-1)!.buf).toBe("sk2_belt");
  });

  it("exact plays at rate 1; without it the old +-6% variety stays (non-tonal clips)", async () => {
    const a = await ready();
    a.play("sk2_capture", { exact: true });
    a.play("thud1");
    expect(started[0].rate).toBe(1);
    expect(started[1].rate).toBeGreaterThanOrEqual(0.94);
    expect(started[1].rate).toBeLessThanOrEqual(1.06);
  });
});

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
  gains: any[] = [];
  /** a node whose connect() records where it goes (a chain to master is followed with `reaches`) */
  node(extra: any) { const n: any = { ...extra, to: null, connect: (x: any) => { n.to = x; return x; }, disconnect: () => { n.to = null; } }; return n; }
  createGain() { const g = this.node({ gain: { value: 1 } }); this.gains.push(g); return g; }
  createStereoPanner() { return this.node({ pan: { value: 0 } }); }
  createBufferSource() {
    const s: any = this.node({ buffer: null, loop: false, playbackRate: { value: 1 }, onended: null, stopped: 0,
      start: (when = 0) => started.push({ when, rate: s.playbackRate.value, buf: s.buffer.name }), stop: () => { s.stopped++; } });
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
    a.play("sk2_ric1", { gap: 0, exact: true });
    a.play("sk2_ric1", { gap: 0, exact: true });
    fake.currentTime += 0.05;
    a.play("sk2_ric1", { gap: 0, exact: true });
    expect(started).toHaveLength(1);
    fake.currentTime += 0.011;
    a.play("sk2_ric1", { gap: 0, exact: true });
    expect(started).toHaveLength(2);
  });

  it("a clip picked from a group is held 60 ms on its own too (another group naming it can't double it)", async () => {
    const a = await ready();
    a.play("sk2_hit", { exact: true });
    a.play("sk2_hit|sk2_hit", { exact: true });
    expect(started).toHaveLength(1);
  });

  it("at most 8 sounds at once: when full the oldest is stopped and the newest plays; one ending frees a slot", async () => {
    const a = await ready();
    expect(a.MAX_VOICES).toBe(8);
    const names = ["sk2_laser1", "sk2_laser2", "sk2_laser3", "sk2_ric1", "sk2_seeker", "sk2_toss", "sk2_burst", "sk2_kill", "sk2_portal", "sk2_pen"];
    for (const n of names) a.play(n, { exact: true });
    expect(started).toHaveLength(10); // the 9th and 10th still sound
    expect(started.at(-1)!.buf).toBe("sk2_pen");
    expect(a.playing()).toBe(8);
    expect(sources.map((s) => s.stopped)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0]); // the two oldest made room
    sources[0].onended?.(); // a stopped sound's late end changes nothing
    expect(a.playing()).toBe(8);
    sources[9].onended();
    expect(a.playing()).toBe(7);
    a.play("sk2_belt", { exact: true });
    expect(started).toHaveLength(11);
    expect(sources.filter((s) => s.stopped)).toHaveLength(2); // a free slot: nothing else stopped
  });

  it("exact plays at rate 1; without it the old +-6% variety stays (non-tonal clips)", async () => {
    const a = await ready();
    a.play("sk2_capture", { exact: true });
    a.play("groan1");
    expect(started[0].rate).toBe(1);
    expect(started[1].rate).toBeGreaterThanOrEqual(0.94);
    expect(started[1].rate).toBeLessThanOrEqual(1.06);
  });
});

describe("loops and pan (CTO SW8, Of Fire and Fang step 11 task 3)", () => {
  const reaches = (n: any, to: any) => { for (let i = 0; n && i < 6; i++, n = n.to) if (n === to) return true; return false; };
  const shots = ["sk2_laser1", "sk2_laser2", "sk2_laser3", "sk2_ric1", "sk2_seeker", "sk2_toss", "sk2_burst", "sk2_kill"];
  const oneShots = () => started.filter((s) => s.buf !== "sk2_obelisk").length;
  const endAll = () => { for (const s of sources.splice(0)) if (!s.loop) s.onended?.(); };

  it("(a) with one audible loop 7 one-shots sound at once (the oldest makes room); after set(0) or stop() 8 do", async () => {
    const a = await ready();
    const loop = a.loopVoice("sk2_obelisk")!;
    loop.set(0.1);
    for (const n of shots) a.play(n, { exact: true });
    expect(a.playing()).toBe(7);
    expect(sources.filter((s) => !s.loop && s.stopped)).toHaveLength(1);
    endAll(); started.length = 0; fake.currentTime += 1;
    loop.set(0);
    for (const n of shots) a.play(n, { exact: true });
    expect(a.playing()).toBe(8);
    expect(oneShots()).toBe(8);
    endAll(); started.length = 0; fake.currentTime += 1;
    loop.set(0.1);
    loop.stop();
    for (const n of shots) a.play(n, { exact: true });
    expect(a.playing()).toBe(8);
    endAll();
  });

  it("(b) a loop and a panned play reach master, which is gain 0 when muted; pan is clamped to +-1", async () => {
    const a = await ready();
    const master = fake.gains[0];
    const loop = a.loopVoice("sk2_obelisk")!;
    loop.set(0.2, 0.5);
    const loopSrc = sources.find((s) => s.loop);
    expect(reaches(loopSrc, master)).toBe(true);
    a.play("sk2_toss", { exact: true, pan: 3 });
    a.play("sk2_ric1", { exact: true, pan: -3 });
    const [p1, p2] = sources.filter((s) => !s.loop).map((s) => s.to.to); // source -> gain -> panner
    expect([p1.pan.value, p2.pan.value]).toEqual([1, -1]);
    expect(reaches(p1, master) && reaches(p2, master)).toBe(true);
    a.setMuted(true);
    expect(master.gain.value).toBe(0);
    a.setMuted(false);
    expect(master.gain.value).toBeGreaterThan(0);
    loop.stop();
    endAll();
  });

  it("(c) stop() twice leaves the loop slot count at 0", async () => {
    const a = await ready();
    const loop = a.loopVoice("sk2_obelisk")!;
    loop.set(0.3);
    expect(a.loopSlots()).toBe(1);
    loop.stop(); loop.stop();
    expect(a.loopSlots()).toBe(0);
    loop.set(0.3); // a stopped loop stays silent and holds no slot
    expect(a.loopSlots()).toBe(0);
    endAll();
  });
});

describe("audio.ts groups (Skimmer weapon picks)", () => {
  it("a new sound of a group stops the one still playing, and nothing else", async () => {
    const a = await ready();
    a.play("skimmer_armor_critical");
    a.play("skimmer_missile", { group: "g" });
    fake.currentTime += 0.2;
    a.play("skimmer_grenade", { group: "g" });
    expect(sources.map((s) => s.stopped)).toEqual([0, 1, 0]);
    expect(a.playing()).toBe(2);
  });
});

describe("prepare(): the sound output built behind a loading screen (Nexin Nebula)", () => {
  it("costs the first key nothing, stays silent until unlock(), and changes nothing for a game that never asks", async () => {
    vi.resetModules(); const a = await import("./audio"), n = fetched.length;
    expect(a.audioCtx()).toBeNull(); a.prepare(); const built = fake; expect(a.audioCtx()).toBe(built); a.prepare(); expect(a.audioCtx()).toBe(built);
    expect(fetched.length).toBe(n); await a.loadClips(["neb_shot1"]); a.play("neb_shot1"); expect(started).toHaveLength(0); // the shared set waits for unlock
    a.unlock(); expect(a.audioCtx()).toBe(built); expect(fetched.length).toBeGreaterThan(n + 1); a.play("neb_shot1"); expect(started).toHaveLength(1);
    vi.resetModules(); const b = await import("./audio"), m = fetched.length; b.unlock(); expect(b.audioCtx()).not.toBeNull(); expect(fetched.length).toBeGreaterThan(m);
  });
});

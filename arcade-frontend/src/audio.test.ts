import { beforeAll, describe, expect, it, vi } from "vitest";

// audio.ts under a fake Web Audio: every clip is fetched and decoded once at unlock, never per play (OW15)
const started: { when: number; rate: number }[] = [];
const fetched: string[] = [];
let decodes = 0;
class FakeCtx {
  currentTime = 5;
  state = "running";
  destination = {};
  createGain() { return { gain: { value: 1 }, connect: (x: any) => x }; }
  createBufferSource() {
    const s: any = { buffer: null, playbackRate: { value: 1 }, connect: (x: any) => x,
      start: (when = 0) => started.push({ when, rate: s.playbackRate.value }) };
    return s;
  }
  decodeAudioData() { decodes++; return Promise.resolve({}); }
  resume() {}
}

beforeAll(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("AudioContext", FakeCtx);
  vi.stubGlobal("fetch", (u: string) => { fetched.push(u); return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
});

describe("audio.ts (Harpy shriek, OW15)", () => {
  it("decodes harpy_shriek once at unlock; plays reuse the buffer, delayed, never pitched up", async () => {
    const a = await import("./audio");
    a.unlock(); a.unlock();
    await new Promise((r) => setTimeout(r, 0));
    expect(fetched.filter((u) => u === "/sfx/harpy_shriek.mp3")).toHaveLength(1);
    const n = fetched.length, d = decodes;
    a.play("harpy_shriek", { vol: 0.45, gap: 0, delay: 0.4, exact: true });
    a.play("harpy_shriek", { vol: 0.45, gap: 0, delay: 0.4, exact: true });
    expect(fetched.length).toBe(n);
    expect(decodes).toBe(d);
    expect(started).toEqual([{ when: 5.4, rate: 1 }, { when: 5.4, rate: 1 }]);
  });
});

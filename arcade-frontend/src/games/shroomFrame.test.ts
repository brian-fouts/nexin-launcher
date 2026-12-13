// Shroom World framerate (plan docs/feedback-2026-12-13.md step 1, CTO SW1-SW2): the per-frame path draws the
// patchwork from pre-baked hue tiles and the giant mushrooms from cached sprites. A spy canvas context counts the
// slow calls over 3 frames after the caches have filled: no canvas filter, no createPattern, no gradients, no new
// DOMMatrix. The caches stay bounded (<= 36 hue tiles, <= 16 mushroom sprites) and bake at most one tile a frame.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./shroomFrame.fixture.json"; // one L1 view from the real server game (tools/shroom-perf/record.py)

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { ready = false; add() {} has() { return false; } dispose() {} } }));
vi.mock("./groundMarks3d", () => ({ StuckArrows: class { group = {}; }, ThroatGlows: class { group = {}; } }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    bar = { update() {} };
    constructor() { return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : () => {}) }); }
  },
}));

/** Counts every method call and `filter` write on a fake 2D context (and on every canvas made through it). */
function spyWorld() {
  const calls: Record<string, number> = {};
  const count = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
  const ctx = (): any => {
    const state: any = { globalAlpha: 1 };
    return new Proxy(state, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === "getImageData") return (_x: number, _y: number, w: number, h: number) => { count(k); const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 40; d[i + 2] = 10; d[i + 3] = 255; } return { data: d, width: w, height: h }; };
        if (k === "createImageData") return (w: number, h: number) => { count(k); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; };
        if (k === "createPattern") return () => { count(k); return { setTransform: () => count("setTransform") }; };
        if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient") return () => { count(k); return { addColorStop: () => {} }; };
        if (k === "getTransform") return () => { count(k); return new (globalThis as any).DOMMatrix(); };
        if (k === "measureText") return () => ({ width: 10 });
        return (...a: unknown[]) => { count(k); return a.length < 0 ? null : undefined; };
      },
      set(t, k: string, v) { if (k === "filter") count("filter"); t[k] = v; return true; },
    });
  };
  const made: string[] = [];
  const canvas = (tag: string) => ({ tagName: tag.toUpperCase(), width: 0, height: 0, style: {}, getContext: () => ctx(), toDataURL: () => "data:," });
  class SpyMatrix { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; constructor() { count("new DOMMatrix"); } }
  vi.stubGlobal("DOMMatrix", SpyMatrix);
  vi.stubGlobal("document", { createElement: (tag: string) => { made.push(tag); return canvas(tag); } });
  vi.stubGlobal("window", { devicePixelRatio: 2, addEventListener() {}, removeEventListener() {}, setInterval: () => 0 });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("Path2D", class { rect() {} });
  return { calls, ctx, made, reset: () => { for (const k of Object.keys(calls)) delete calls[k]; made.length = 0; } };
}

const SLOW = ["filter", "createPattern", "createLinearGradient", "createRadialGradient", "createConicGradient", "new DOMMatrix", "getTransform"];

describe("Shroom World frame path (SW1, SW2)", () => {
  let w: ReturnType<typeof spyWorld>;
  beforeEach(() => { vi.resetModules(); w = spyWorld(); });
  afterEach(() => vi.unstubAllGlobals());

  it("the patchwork: pre-baked hue tiles, at most one baked a frame, none of the slow calls once baked", async () => {
    const { drawPatchwork, hueTilesBuilt, HUE_TILES } = await import("./shroomTheme");
    const g2 = w.ctx();
    const rect: [number, number, number, number] = [-100, -100, 2000, 1200];
    let prev = 0;
    for (let f = 0; f < 60; f++) {
      drawPatchwork(g2, rect, 1000 + f * 16);
      expect(hueTilesBuilt() - prev).toBeLessThanOrEqual(1); // never more than one bake a frame (no hitch)
      prev = hueTilesBuilt();
    }
    expect(hueTilesBuilt()).toBe(HUE_TILES); // 36 tiles of 256x256 = 9.4 MB: the whole wheel, nothing more
    expect(HUE_TILES * 256 * 256 * 4).toBeLessThanOrEqual(9.5e6);
    w.reset();
    for (let f = 0; f < 3; f++) drawPatchwork(g2, rect, 7000 + f * 16700); // 3 frames, the wheel turning
    for (const k of SLOW) expect(w.calls[k] ?? 0, k).toBe(0);
    expect(w.made).toEqual([]); // no new canvases either
    expect(w.calls.fillRect).toBeGreaterThanOrEqual(3);
  });

  it("the hue tiles come from the blurred base by the hue-rotate matrix (no re-blur, no canvas filter)", async () => {
    const { drawPatchwork, hueMatrix, patchworkTile } = await import("./shroomTheme");
    patchworkTile();
    w.reset();
    drawPatchwork(w.ctx(), [0, 0, 10, 10], 0);
    expect(w.calls.getImageData).toBe(1); // the base's pixels, read once
    expect(w.calls.filter ?? 0).toBe(0);
    const id = hueMatrix(0), full = hueMatrix(360);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => { expect(id[i]).toBeCloseTo(v, 3); expect(full[i]).toBeCloseTo(v, 3); });
    for (const deg of [10, 120, 250]) { // greys stay grey: every row sums to 1
      const m = hueMatrix(deg);
      for (let r = 0; r < 3; r++) expect(m[r * 3] + m[r * 3 + 1] + m[r * 3 + 2]).toBeCloseTo(1, 3);
    }
  });

  it("giant mushrooms: at most 16 cached sprites, drawn with drawImage only once baked", async () => {
    const { drawGiantShroom, mushroomSpots, shroomSpritesCached, MAX_SHROOM_SPRITES } = await import("./shroomTheme");
    const map = Array.from({ length: 80 }, (_, r) => (r === 40 ? "#" + "_".repeat(78) + "#" : "#".repeat(80)));
    const spots = mushroomSpots(map, 2, 23, 8);
    expect(spots.length).toBeGreaterThan(20);
    const g2 = w.ctx();
    for (const m of spots) drawGiantShroom(g2, m.col * 32, m.row * 32, 32, m.big, m.teal, 1.3);
    expect(shroomSpritesCached()).toBeLessThanOrEqual(MAX_SHROOM_SPRITES);
    w.reset();
    for (let f = 0; f < 3; f++) for (const m of spots) drawGiantShroom(g2, m.col * 32, m.row * 32, 32, m.big, m.teal, 1.3 * (1 + 0.02 * f));
    for (const k of SLOW) expect(w.calls[k] ?? 0, k).toBe(0);
    expect(w.made).toEqual([]);
    expect(w.calls.drawImage).toBe(3 * spots.length);
    expect(Object.keys(w.calls).sort()).toEqual(["drawImage"]); // nothing but the sprite blit
  });

  it("a whole Shroom World frame (escape.ts): none of the slow calls over 3 frames once the caches are warm", async () => {
    const escape = (await import("./escape")).default;
    const canvas: any = { clientWidth: 1920, clientHeight: 1080, width: 0, height: 0, style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }) };
    const g2 = w.ctx();
    const client = escape({ canvas, g2, hud: {}, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
    const at = (k: number) => 100_000 + k * 16.7;
    const state = (k: number) => { const g = structuredClone(fixture.g) as any; g.pl[0].su = 2; client.state(g, [], k === 0 ? fixture.static : undefined, at(k)); };
    for (let k = 0; k < 60; k++) { if (k % 2 === 0) state(k); client.frame(at(k) + 5); } // the caches fill
    w.reset();
    for (let k = 60; k < 63; k++) { state(k); client.frame(at(k) + 5); }
    for (const k of SLOW) expect(w.calls[k] ?? 0, k).toBe(0);
    expect(w.made).toEqual([]);
    expect(w.calls.drawImage).toBeGreaterThan(3); // the frames did draw (tiles, mushroom sprites)
    client.destroy();
  });
});

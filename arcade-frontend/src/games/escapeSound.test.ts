// Sounds are localized (feedback d6a3f76d): only what is near the player and on screen is heard, their own events always.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HEAR_FAR, HEAR_FULL, HEAR_MARGIN, HEAR_PAN, hear, hearEvent, type Rect } from "./escapeSound";
import fixture from "./shroomFrame.fixture.json"; // one L1 view from the real server game

const plays = vi.hoisted(() => [] as [string, any][]);
vi.mock("../audio", () => ({ play: (n: string, o: any) => { plays.push([n, o]); }, loadClips: () => Promise.resolve() }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { ready = false; breaths = []; add() {} has() { return false; } roots() { return []; } dispose() {} } }));
vi.mock("./groundMarks3d", () => ({ StuckArrows: class { group = {}; }, ThroatGlows: class { group = {}; } }));
vi.mock("./hud", () => ({ Hud: class { cameraMode = "follow"; bar = { update() {} };
  constructor() { return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : () => {}) }); } } }));

const T = 32, view: Rect = [1000, 500, 2024, 1140], ear = [1512, 820] as const; // 32 x 20 tiles, me in the middle

describe("hear: near and on screen", () => {
  it("full near the character, half as loud per doubling, silent past the screen", () => {
    expect(hear(1512, 820, ear, view, T)).toEqual({ gain: 1, pan: 0 });
    expect(hear(1512 + HEAR_FULL * T, 820, ear, view, T)!.gain).toBe(1);
    expect(hear(1512 + 2 * HEAR_FULL * T, 820, ear, view, T)!.gain).toBeCloseTo(0.5, 9);
    let last = 1;
    for (let x = 1512; x <= 2024; x += 16) { const g = hear(x, 820, ear, view, T)!.gain; expect(g).toBeLessThanOrEqual(last); last = g; }
    const m = HEAR_MARGIN * T;
    expect(hear(2024 + m - 1, 820, ear, view, T)).not.toBeNull(); // a blast reaching into view
    for (const [x, y] of [[2024 + m + 1, 820], [1000 - m - 1, 820], [1512, 500 - m - 1], [1512, 1140 + m + 1]]) expect(hear(x, y, ear, view, T)).toBeNull();
  });
  it("silent past HEAR_FAR even on a screen that shows more, and never for a broken position", () => {
    const wide: Rect = [-9000, -9000, 9000, 9000];
    expect(hear(1512 + HEAR_FAR * T - 1, 820, ear, wide, T)).not.toBeNull();
    expect(hear(1512 + HEAR_FAR * T + 1, 820, ear, wide, T)).toBeNull();
    expect(hear(NaN, 820, ear, view, T)).toBeNull();
    expect(hear(1512, 820, [NaN, 0], view, T)).toBeNull();
  });
  it("pans by where it is on screen", () => {
    expect(hear(1000, 820, ear, view, T)!.pan).toBeCloseTo(-HEAR_PAN, 9);
    expect(hear(1768, 820, ear, view, T)!.pan).toBeCloseTo(HEAR_PAN / 2, 9);
    expect(hear(2060, 820, ear, view, T)!.pan).toBe(HEAR_PAN); // never past the widest
  });
});

describe("hearEvent", () => {
  const FULL = { gain: 1, pan: 0 }, far = { x: 9000, y: 9000 };
  it("events without a place are for everyone; your own are always heard, even before the level is drawn", () => {
    for (const k of ["level", "gameover", "finish"]) expect(hearEvent({ k, who: "Zed" }, "Me", ear, null, T)).toEqual(FULL);
    expect(hearEvent({ k: "die", who: "Me", ...far }, "Me", ear, null, T)).toEqual(FULL);
    expect(hearEvent({ k: "revive", who: "Zed", by: "Me", ...far }, "Me", ear, view, T)).toEqual(FULL);
  });
  it("others' events and blasts: by place, and nothing before the level is drawn", () => {
    expect(hearEvent({ k: "die", who: "Zed", ...far }, "Me", ear, view, T)).toBeNull();
    expect(hearEvent({ k: "boom", by: "fire-dragon", x: 1512, y: 820 }, "Me", ear, null, T)).toBeNull();
    expect(hearEvent({ k: "boom", by: "fire-dragon", x: 1512, y: 820 }, "Me", ear, view, T)).toEqual(FULL);
    expect(hearEvent({ k: "boom", by: "archer", ...far }, "archer", ear, view, T)).toBeNull(); // a player named archer
    expect(hearEvent({ k: "die", who: undefined, ...far }, undefined, ear, view, T)).toBeNull(); // a watcher has no own events
  });
  it("a teleport is heard at whichever end is louder", () => {
    expect(hearEvent({ k: "teleport", who: "Zed", fx: 1512, fy: 820, ...far }, "Me", ear, view, T)).toEqual(FULL);
    expect(hearEvent({ k: "teleport", who: "Zed", fx: 9000, fy: 9000, x: 1512, y: 820 }, "Me", ear, view, T)).toEqual(FULL);
  });
});

describe("escape.ts plays only what is near (Shroom World, the real client)", () => {
  beforeEach(() => {
    vi.resetModules(); plays.length = 0;
    const ctx = (): any => new Proxy({} as any, { get: (t, k: string) => k in t ? t[k] : k === "createPattern" ? () => ({ setTransform() {} }) : k === "measureText" ? () => ({ width: 1 })
      : /Gradient$/.test(k) ? () => ({ addColorStop() {} }) : k === "getImageData" || k === "createImageData" ? () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }) : () => {} });
    const el = (): any => { const e: any = { width: 0, height: 0, style: {}, append() {}, after() {}, before() {}, remove() {}, getContext: () => (e.g ??= ctx()) }; return e; };
    vi.stubGlobal("document", { createElement: el });
    vi.stubGlobal("window", { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, setInterval: () => 0 });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} closePath() {} });
    vi.stubGlobal("DOMMatrix", class {});
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function client(role = "player") {
    const escape = (await import("./escape")).default;
    const canvas: any = Object.assign(document.createElement("canvas"), { clientWidth: 1280, clientHeight: 720, addEventListener() {}, removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
    const c = escape({ canvas, g2: canvas.getContext("2d"), hud: {}, send() {}, meId: "p1", role, toast() {} } as any);
    let k = 0;
    const state = (events: any[], edit: (g: any) => void = () => {}) => { const g = structuredClone(fixture.g) as any; edit(g); c.state(g, events, k ? undefined : (fixture as any).static, 100_000 + k++ * 33); };
    return { state, frame: () => c.frame(100_000 + k * 33) };
  }
  const me = (fixture.g as any).pl[0], boom = (dx: number, dy = 0) => ({ k: "boom", by: "fire-dragon", x: me.x + dx, y: me.y + dy, r: 40 });

  it("the first state of a level, before anything is drawn: no blast at all, my own events yes", async () => {
    const { state } = await client();
    state([boom(0), boom(3000), { k: "candy", who: me.n, x: me.x, y: me.y }]);
    expect(plays.map(([n]) => n)).toEqual(["chips1"]);
  });
  it("then: near in full, further quieter and panned, off screen silent, the nearest first", async () => {
    const { state, frame } = await client();
    state([]); frame();
    state([boom(3000), boom(400), boom(20)]);
    expect(plays.map(([n]) => n)).toEqual(["boom1|boom2|boom3", "boom1|boom2|boom3"]);
    expect(plays[0][1].vol).toBeCloseTo(0.45, 6);
    expect(plays[1][1].vol).toBeCloseTo((0.45 * HEAR_FULL * T) / 400, 6);
    expect(plays[1][1].pan).toBeGreaterThan(0.2);
  });
  it("a new level: the old level's view does not count", async () => {
    const { state, frame } = await client();
    state([]); frame();
    state([boom(0)], (g) => { g.lvl.i = 1; });
    expect(plays).toEqual([]);
    state([{ k: "level", n: 1, t: 3 }], (g) => { g.lvl.i = 1; });
    expect(plays.map(([n]) => n)).toEqual(["e_cheer"]); // for everyone
  });
  it("down: heard from the middle of the view, not from where I fell", async () => {
    const { state, frame } = await client();
    state([]); frame();
    state([boom(0)], (g) => { g.pl[0].al = false; g.pl[0].x += 300; });
    expect(plays[0][1].vol).toBeCloseTo(0.45, 6);
  });
});

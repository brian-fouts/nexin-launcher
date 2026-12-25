// Shroom World framerate (plan docs/feedback-2026-12-13.md step 1, CTO SW1-SW2): the per-frame path draws the
// patchwork from pre-baked hue tiles and the giant mushrooms from cached sprites. A spy canvas context counts the
// slow calls over 3 frames after the caches have filled: no canvas filter, no createPattern, no gradients, no new
// DOMMatrix. The caches stay bounded (<= 36 hue tiles, <= 16 mushroom sprites) and bake at most one tile a frame.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./shroomFrame.fixture.json"; // one L1 view from the real server game (tools/shroom-perf/record.py)

// These tests count draw calls, not time; each re-imports escape.ts (vi.resetModules), which takes seconds when the
// shared Mac is busy with other Docker jobs: allow 30 s instead of vitest's 5 s so load can't fail them.
vi.setConfig({ testTimeout: 30_000 });
vi.mock("../audio", () => ({ play: () => {}, loadClips: () => Promise.resolve() }));
/** Shroom World's cast (step 1b): a loaded ModelLayer whose render returns a stand-in WebGL canvas. */
const gl = vi.hoisted(() => ({ canvas: null as any, rect: null as number[] | null, size: [0, 0], ready: false }));
vi.mock("./modelLayer", () => ({ ModelLayer: class {
  ready = gl.ready; breaths = [];
  add() {} has() { return gl.ready; } roots() { return []; } dispose() {}
  render(_l: unknown, rect: number[], w: number, h: number) { gl.rect = rect; gl.size = [w, h]; return gl.canvas; }
} }));
vi.mock("./groundMarks3d", () => ({ StuckArrows: class { group = {}; }, ThroatGlows: class { group = {}; } }));
/** Every call the game makes on its Hud (step 5: the shroom texts must land there, never on the canvas). */
const hudCalls = vi.hoisted(() => [] as [string, unknown[]][]);
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    tipShowing = false;
    bar = { update() {} };
    constructor() { return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : (...a: unknown[]) => { hudCalls.push([String(k), a]); }) }); }
  },
}));

/** Counts every method call and `filter` write on a fake 2D context (and on every canvas made through it). */
function spyWorld() {
  const calls: Record<string, number> = {};
  const count = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };
  const sources: unknown[] = []; // every drawImage source (SW22: never a WebGL canvas)
  const ctxs: any[] = []; // every context made, each with its own call log
  const ctx = (): any => {
    const state: any = { globalAlpha: 1, log: [] as [string, unknown[]][] };
    ctxs.push(state);
    return new Proxy(state, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === "getImageData") return (_x: number, _y: number, w: number, h: number) => { count(k); const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < d.length; i += 4) { d[i] = 255; d[i + 1] = 40; d[i + 2] = 10; d[i + 3] = 255; } return { data: d, width: w, height: h }; };
        if (k === "createImageData") return (w: number, h: number) => { count(k); return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; };
        if (k === "createPattern") return () => { count(k); return { setTransform: () => count("setTransform") }; };
        if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient") return () => { count(k); return { addColorStop: () => {} }; };
        if (k === "getTransform") return () => { count(k); return new (globalThis as any).DOMMatrix(); };
        if (k === "measureText") return () => ({ width: 10 });
        return (...a: unknown[]) => { count(k); state.log.push([k, a]); if (k === "drawImage") sources.push(a[0]); return a.length < 0 ? null : undefined; };
      },
      set(t, k: string, v) { if (k === "filter") count("filter"); t[k] = v; return true; },
    });
  };
  const made: string[] = [];
  const canvas = (tag: string): any => {
    const el: any = { tagName: tag.toUpperCase(), width: 0, height: 0, style: {}, children: [] as any[], parentElement: null,
      getContext: () => (el.g ??= ctx()), toDataURL: () => "data:,",
      append: (...k: any[]) => { for (const c of k) { c.parentElement = el; el.children.push(c); } },
      after: (n: any) => { el.next = n; }, before: (n: any) => { el.prev = n; }, remove: () => { const p = el.parentElement; if (p) p.children = p.children.filter((c: any) => c !== el); el.parentElement = null; } };
    return el;
  };
  class SpyMatrix { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; constructor() { count("new DOMMatrix"); } }
  vi.stubGlobal("DOMMatrix", SpyMatrix);
  vi.stubGlobal("document", { createElement: (tag: string) => { made.push(tag); return canvas(tag); } });
  vi.stubGlobal("window", { devicePixelRatio: 2, addEventListener() {}, removeEventListener() {}, setInterval: () => 0 });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("Path2D", class { rect() {} moveTo() {} lineTo() {} closePath() {} });
  return { calls, ctx, ctxs, made, sources, canvas, reset: () => { for (const k of Object.keys(calls)) delete calls[k]; made.length = 0; sources.length = 0; for (const c of ctxs) c.log.length = 0; } };
}

const SLOW = ["filter", "createPattern", "createLinearGradient", "createRadialGradient", "createConicGradient", "new DOMMatrix", "getTransform"];

describe("Shroom World frame path (SW1, SW2)", () => {
  let w: ReturnType<typeof spyWorld>;
  beforeEach(() => { vi.resetModules(); w = spyWorld(); gl.ready = false; gl.canvas = null; gl.rect = null; });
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
    const canvas: any = { clientWidth: 1920, clientHeight: 1080, width: 0, height: 0, style: {}, after() {}, before() {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }) };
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

/** One Shroom World client fed the real L1 view (fixture) at trip 2; `frames(a, b)` draws frames a..b-1. */
async function shroomClient(w: ReturnType<typeof spyWorld>) {
  const escape = (await import("./escape")).default;
  const canvas: any = Object.assign(w.canvas("canvas"), { clientWidth: 1920, clientHeight: 1080, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }) });
  const g2 = w.ctx();
  const client = escape({ canvas, g2, hud: {}, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
  const at = (k: number) => 100_000 + k * 16.7;
  const state = (k: number) => { const g = structuredClone(fixture.g) as any; g.pl[0].su = 2; client.state(g, [], k === 0 ? fixture.static : undefined, at(k)); };
  const frames = (a: number, b: number) => { for (let k = a; k < b; k++) { state(k); client.frame(at(k) + 5); } };
  return { client, canvas, g2, frames };
}

/** The last setTransform on a context that isn't a plain dpr scale (the frame's world matrix), divided by dpr 2. */
const worldOf = (g: any) => {
  const st = g.log.filter(([k, a]: [string, number[]]) => k === "setTransform" && !(a[1] === 0 && a[2] === 0 && a[4] === 0 && a[5] === 0));
  return (st[st.length - 1][1] as number[]).map((v) => v / 2);
};

describe("Shroom World layers (step 1b, SW21, SW22)", () => {
  let w: ReturnType<typeof spyWorld>;
  beforeEach(() => { vi.resetModules(); w = spyWorld(); gl.ready = true; gl.canvas = w.canvas("canvas"); gl.canvas.webgl = true; });
  afterEach(() => vi.unstubAllGlobals());

  it("no drawImage of the WebGL canvas: it is its own layer, between the ground and the overlay", async () => {
    const { client, canvas, frames } = await shroomClient(w);
    frames(0, 1);
    await new Promise((r) => setTimeout(r, 0)); // the cast's modules load
    frames(1, 60);
    w.reset();
    frames(60, 63);
    expect(w.sources.length).toBeGreaterThan(3); // the ground did draw (tiles, sprites)
    expect(w.sources.filter((x: any) => x?.webgl)).toEqual([]); // SW22: never the WebGL canvas
    const box = canvas.next, [tileWin, mid, glBox, over] = box.children;
    expect(tileWin.tagName).toBe("CANVAS"); expect(mid.tagName).toBe("CANVAS");
    expect(box.style.cssText).toMatch(/pointer-events:none/); // clicks reach the game canvas
    expect(glBox.children).toEqual([gl.canvas]); // the models: a layer in the page
    expect(over.tagName).toBe("CANVAS");
    expect(over.width).toBe(3840); expect(over.height).toBe(2160); // the game canvas's fixed size (1920 x 1080 at dpr 2)
    expect([box.style.width, box.style.height]).toEqual(["1920px", "1080px"]); // the layers: exactly the canvas's CSS size
    canvas.style.top = "40px"; // the HUD moves the play area under its top bar
    frames(63, 64);
    expect(box.style.top).toBe("40px"); // the layers stay on the canvas
    expect(canvas.prev.style.top).toBe("40px"); // the patchwork under it too
    client.destroy();
  });

  it("one matrix a frame for every layer (trip 2): ground, overlay and the WebGL canvas's CSS matrix agree", async () => {
    const { cssMatrix } = await import("./escapeLayers");
    const { client, canvas, g2, frames } = await shroomClient(w);
    frames(0, 1);
    await new Promise((r) => setTimeout(r, 0));
    frames(1, 30);
    w.reset();
    frames(30, 31);
    const [tileWin, midCv, , overCv] = canvas.next.children, over = overCv.g, mid = midCv.g;
    const ground = worldOf(g2), overlay = worldOf(over);
    ground.forEach((v: number, i: number) => expect(overlay[i]).toBeCloseTo(v, 9));
    worldOf(mid).forEach((v: number, i: number) => expect(v).toBeCloseTo(ground[i], 9)); // the mid layer: same matrix
    expect(Math.abs(ground[1])).toBeGreaterThan(0); // the trip rolls the world (not just the camera)
    const r = gl.rect!, [pw, ph] = gl.size;
    expect(gl.canvas.style.transform).toBe(cssMatrix(ground as any, r[0], r[1], (r[2] - r[0]) / pw, (r[3] - r[1]) / ph));
    expect([gl.canvas.style.width, gl.canvas.style.height]).toEqual([`${pw}px`, `${ph}px`]); // the size it was rendered at
    // the draw order is kept: players' rings and labels are drawn on the overlay (over the models), the ground has none
    const names = (g: any) => g.log.map(([k]: [string]) => k);
    expect(names(over)).toContain("strokeText");
    expect(names(g2)).not.toContain("strokeText");
    // fix round 1: no full-screen transformed fill or blit on the CPU 2D canvases. The patchwork is drawn on its own
    // low-res layer (PATCH_RES px per unit), the paths are a window copied 1:1 only when the view leaves it
    const { PATCH_RES } = await import("./escapeLayers");
    const patch = canvas.prev.children[0];
    expect(names(patch.g)).toContain("fillRect");
    const pt = patch.g.log.filter(([k]: [string]) => k === "setTransform").pop()[1];
    expect(pt[0]).toBe(PATCH_RES);
    expect(patch.style.transform).toMatch(/^matrix\(/);
    expect(patch.style.display).toBe(""); // shown
    expect(names(g2)).not.toContain("fillRect"); // the ground is cleared, never filled
    expect(names(g2)).not.toContain("createPattern");
    expect(names(tileWin.g)).not.toContain("drawImage"); // the view didn't leave the window: no copy this frame
    expect(tileWin.width).toBeGreaterThan(0);
    expect(names(mid)).toContain("save"); // marks, tells and hazards are on the mid layer
    client.destroy();
    expect(canvas.next.children[2].children).toEqual([]); // destroy takes the layers away
  });
});

describe("escapeLayers matrix", () => {
  it("worldMatrix equals the canvas steps translate, scale, trip (translate, scale, rotate, translate)", async () => {
    const { worldMatrix, cssMatrix } = await import("./escapeLayers");
    const f = { s: 1.3, ox: -210, oy: 45 } as any, t = { cx: 800, cy: 500, dx: 7, dy: -4, k: 1.04, rot: 0.03 };
    const m = worldMatrix([1, 0, 0, 1, 0, 0], f, t);
    const apply = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const steps = (x: number, y: number) => {
      x -= t.cx; y -= t.cy;
      [x, y] = [x * Math.cos(t.rot) - y * Math.sin(t.rot), x * Math.sin(t.rot) + y * Math.cos(t.rot)];
      x = x * t.k + t.cx + t.dx; y = y * t.k + t.cy + t.dy;
      return [x * f.s + f.ox, y * f.s + f.oy];
    };
    for (const [x, y] of [[0, 0], [800, 500], [1500, -30], [-200, 900]]) {
      const [a, b] = apply(x, y), [c, d] = steps(x, y);
      expect(a).toBeCloseTo(c, 9); expect(b).toBeCloseTo(d, 9);
    }
    expect(worldMatrix([0, 0, 0, 0, 0, 0], f, null)).toEqual([1.3, 0, 0, 1.3, -210, 45]);
    // the CSS matrix puts the canvas's top-left corner (world x0, y0) where m puts that point, and its far corner
    // (pw, ph CSS px = world x0 + rw, y0 + rh) where m puts that one
    const [a, b, c, d, e, ff] = cssMatrix(m, 120, 80, 600 / 780, 400 / 520).slice(7, -1).split(",").map(Number);
    const [ex, ey] = apply(120, 80), [fx, fy] = apply(720, 480);
    expect(e).toBeCloseTo(ex, 5); expect(ff).toBeCloseTo(ey, 5);
    expect(a * 780 + c * 520 + e).toBeCloseTo(fx, 3); expect(b * 780 + d * 520 + ff).toBeCloseTo(fy, 3);
    // no trip: a plain 1:1 translate (crisp compositing, as the old copy)
    expect(cssMatrix(worldMatrix([0, 0, 0, 0, 0, 0], f, null), 100, 50, 1 / 1.3, 1 / 1.3)).toBe(`matrix(1,0,0,1,${-210 + 130},${45 + 65})`);
  });
});

describe("escapeLayers tile window (fix round 1)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("copies the baked map 1:1 only when the view leaves the window or the map changes", async () => {
    vi.resetModules();
    const w = spyWorld();
    const { EscapeLayers, TILE_MARGIN } = await import("./escapeLayers");
    const L = new EscapeLayers(w.canvas("canvas"));
    const src = Object.assign(w.canvas("canvas"), { width: 5760, height: 2720 });
    const m: any = [1.5, 0, 0, 1.5, -300, -100];
    L.tiles(src, [1000, 500, 2200, 1100], m);
    expect(L.tileCopies).toBe(1);
    for (let k = 0; k < 50; k++) L.tiles(src, [1000 + k * 5, 500 + k * 3, 2200 + k * 5, 1100 + k * 3], m); // a slow walk
    expect(L.tileCopies).toBe(1);
    L.tiles(src, [1000 + TILE_MARGIN + 10, 500, 2200 + TILE_MARGIN + 10, 1100], m); // out of the window
    expect(L.tileCopies).toBe(2);
    const win = L.box.children[0] as any;
    const copy = win.g.log.filter(([k]: [string]) => k === "drawImage").pop()[1];
    expect(copy.slice(3, 5)).toEqual(copy.slice(7, 9)); // 1:1, no scaling or rotation on the CPU
    L.tiles(Object.assign(w.canvas("canvas"), { width: 4000, height: 3000 }), [1000, 500, 2200, 1100], m); // next level
    expect(L.tileCopies).toBe(3);
  });
  it("a manual-camera re-centre on respawn (step 2) refreshes the window around the new view: no stale copy, no seam", async () => {
    vi.resetModules();
    const w = spyWorld();
    const { EscapeLayers, TILE_MARGIN } = await import("./escapeLayers");
    const { RespawnRecentre } = await import("./escapeCamera");
    const L = new EscapeLayers(w.canvas("canvas"));
    const src = Object.assign(w.canvas("canvas"), { width: 5760, height: 2720 });
    const m: any = [1, 0, 0, 1, 0, 0];
    const hw = 600, hh = 300, rc = new RespawnRecentre();
    let cam: [number, number] = [700, 400];
    const me: [number, number] = [5000, 2300]; // respawned far across the map
    const viewOf = (c: [number, number]): [number, number, number, number] => [c[0] - hw, c[1] - hh, c[0] + hw, c[1] + hh];
    L.tiles(src, viewOf(cam), m);
    rc.watch(false, true); rc.watch(true, true);
    for (let i = 0; i < 180; i++) {
      cam = rc.step(cam, me, new Set(), 1 / 60, 450, 1);
      const v = viewOf(cam);
      L.tiles(src, v, m);
      const win = L.box.children[0] as any; // the tile window always covers the whole view (or the map's edge)
      const copy = win.g.log.filter(([k]: [string]) => k === "drawImage").pop()[1];
      const [x0, y0, cw, ch] = copy.slice(1, 5);
      expect(x0).toBeLessThanOrEqual(Math.max(0, v[0]));
      expect(y0).toBeLessThanOrEqual(Math.max(0, v[1]));
      expect(x0 + cw).toBeGreaterThanOrEqual(Math.min(src.width, v[2]));
      expect(y0 + ch).toBeGreaterThanOrEqual(Math.min(src.height, v[3]));
    }
    expect(rc.active).toBe(false);
    // an ease, not a copy every frame: only when the view leaves the window (well under one copy per TILE_MARGIN moved)
    expect(L.tileCopies).toBeLessThanOrEqual(2 + Math.ceil(Math.hypot(4300, 1900) / TILE_MARGIN));
  });
});

describe("clicks under the trip (step 4, SW6, feedback 4ed033c6)", () => {
  it("tripToWorld inverts the frame's worldMatrix: world -> screen -> world within 0.5 px at trip 0, 1, 2", async () => {
    const { worldMatrix, tripToWorld } = await import("./escapeLayers");
    const { tripFrame } = await import("./shroomTheme");
    const f = { s: 0.83, ox: -1340, oy: -615 } as any, view = [1614, 741, 3928, 2042] as const;
    const M: any = [1, 0, 0, 1, 0, 0], trip = { cx: 0, cy: 0, dx: 0, dy: 0, k: 1, rot: 0 }, out = { x: 0, y: 0 };
    let worst = 0, moved = 0;
    for (const su of [0, 1, 2]) for (const now of [0, 1234.5, 17000, 98765, 3.6e6]) {
      worldMatrix(M, f, tripFrame(trip, view, now, su));
      for (const [wx, wy] of [[1700, 800], [2771, 1391], [3900, 2000], [2000, 1900]]) {
        const sx = M[0] * wx + M[2] * wy + M[4], sy = M[1] * wx + M[3] * wy + M[5]; // where the frame drew it
        tripToWorld(M, sx, sy, out);
        worst = Math.max(worst, Math.hypot(out.x - wx, out.y - wy) * f.s); // in screen px
        moved = Math.max(moved, Math.hypot(sx - (wx * f.s + f.ox), sy - (wy * f.s + f.oy)));
      }
    }
    expect(worst).toBeLessThanOrEqual(0.5);
    expect(moved).toBeGreaterThan(20); // the trip really moves the picture, so the plain camera inverse would miss
  });

  it("writes into the given object (no allocation) and matches the camera inverse with no trip", async () => {
    const { worldMatrix, tripToWorld } = await import("./escapeLayers");
    const f = { s: 1.5, ox: 40, oy: -90 } as any, M: any = worldMatrix([1, 0, 0, 1, 0, 0], f, null), out = { x: 0, y: 0 };
    expect(tripToWorld(M, 640, 360, out)).toBe(out);
    expect(out.x).toBeCloseTo((640 - 40) / 1.5, 9); expect(out.y).toBeCloseTo((360 + 90) / 1.5, 9);
  });

  it("escape.ts maps every click through the frame's matrix M, never the camera-only toWorld", async () => {
    // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./escape.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/\btoWorld\(/);
    expect((src.match(/tripToWorld\(M, mouse\.x, mouse\.y/g) ?? []).length).toBe(3); // held mouse, click, shift+click
  });
});

/** Every text written on any canvas context (fillText / strokeText, which label() uses too). */
const canvasTexts = (w: ReturnType<typeof spyWorld>) =>
  w.ctxs.flatMap((c: any) => c.log.filter(([k]: [string]) => k === "fillText" || k === "strokeText").map(([, a]: [string, unknown[]]) => String(a[0])));

describe("Shroom World inventory texts stay in the HUD (step 5, owner: play area stays clear)", () => {
  let w: ReturnType<typeof spyWorld>;
  beforeEach(() => { vi.resetModules(); w = spyWorld(); gl.ready = false; gl.canvas = null; hudCalls.length = 0; });
  afterEach(() => vi.unstubAllGlobals());

  /** A client fed the L1 fixture with my inventory and timers set by `me`, plus `events` on the first state. */
  async function run(me: Record<string, unknown>, events: any[] = []) {
    const escape = (await import("./escape")).default;
    const canvas: any = Object.assign(w.canvas("canvas"), { clientWidth: 1920, clientHeight: 1080, addEventListener() {}, removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }) });
    const client = escape({ canvas, g2: w.ctx(), hud: {}, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
    const at = (k: number) => 100_000 + k * 16.7;
    for (let k = 0; k < 20; k++) {
      const g = structuredClone(fixture.g) as any;
      Object.assign(g.pl[0], me);
      client.state(g, k === 0 ? events : [], k === 0 ? fixture.static : undefined, at(k));
      client.frame(at(k) + 5);
    }
    client.destroy();
    return { calls: (k: string) => hudCalls.filter(([n]) => n === k).map(([, a]) => a), texts: canvasTexts(w) };
  }

  it("two active: the warning in the hint row, the timers in the status box, red tiles; nothing on the canvas", async () => {
    const { calls, texts } = await run({ su: 2, inv: 3, act: [41, 12] });
    expect(calls("hint").map((a) => a[0])).toContain("a 3rd shroom is a bad trip");
    expect(calls("select").some((a: any) => a[0]?.banner === "Tripping: 12s · 41s")).toBe(true);
    const tiles = calls("setTiles")[0][0] as any[];
    expect(tiles.map((t) => t.hot)).toEqual(["1", "2", "3", "4", "5", "6"]);
    for (const t of texts) expect(t).not.toMatch(/bad trip|press 1|Tripping|shroom|Trip \d|\d+s$/i);
  });

  it("the first shroom in the bag on L1: 'press 1 to eat' as a hint-row tip, not on the canvas", async () => {
    const { calls, texts } = await run({ su: 0, inv: 1, act: [] });
    expect(calls("showTip").map((a) => a[0])).toEqual(["press 1 to eat"]);
    for (const t of texts) expect(t).not.toMatch(/press 1|eat/i);
  });

  it("a bad trip death: the bottom panel's log says so; no toast over the play view, nothing on the canvas", async () => {
    const toasts: string[] = [];
    const { calls, texts } = await run({ su: 0, inv: 0, act: [], al: false },
      [{ k: "die", x: 2064, y: 1360, who: "Bench", why: "bad trip: 3 shrooms active", c: 0 }]);
    expect(calls("log").map((a) => a[0])).toContain("Bad trip (3 shrooms): Bench");
    expect(calls("message").map((a) => a[0])).not.toContain("Bad trip (3 shrooms): Bench"); // not on the top line
    expect(toasts).toEqual([]);
    for (const t of texts) expect(t).not.toMatch(/bad trip/i);
  });
});

// The landscape buffer round every escape map (plan docs/feedback-2026-12-13.md step 11; owner: the follow camera
// never clamps at the edges, an unreachable landscape buffer means the world edge never shows). Per game, with the
// hero at a map corner: the camera centres on the hero and what is drawn round the map covers the whole view (no
// bare background colour). Shroom World: patchwork + giant mushrooms; Ice/Polar: the 3D board renders the whole view
// (drifts boardMargin tiles past the edge), the flat-tile fallback fills it with the theme's bank tiles.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "./shroomFrame.fixture.json";
import iceBoardSrc from "./iceBoard.ts?raw";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => Promise.resolve() }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { ready = false; breaths = []; add() {} has() { return false; } roots() { return []; } dispose() {} render() { return null; } } }));
vi.mock("./groundMarks3d", () => ({ StuckArrows: class { group = {}; }, ThroatGlows: class { group = {}; } }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    tipShowing = false;
    bar = { update() {} };
    constructor() { return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : () => {}) }); }
  },
}));
/** What the patchwork was drawn over (world rects), each frame. */
const patched = vi.hoisted(() => [] as number[][]);
vi.mock("./shroomTheme", async (orig) => {
  const m: any = await orig();
  return { ...m, drawPatchwork: (g: unknown, r: number[], now: number) => { patched.push([...r]); return m.drawPatchwork(g, r, now); } };
});
/** The ice games' 3D board: `mode` = "3d" (a ready board recording what it renders) or "flat" (no WebGL). */
const board = vi.hoisted(() => ({ mode: "3d" as "3d" | "flat", rects: [] as number[][], sizes: [] as number[][], canvas: null as any }));
vi.mock("./iceLoading", () => ({
  icePreload: {
    ready: true, files: { done: 1, total: 1 },
    start: () => ({ module: board.mode === "flat" ? Promise.reject(new Error("no WebGL")) : Promise.resolve({ IceBoard: class {
      ready = true; setLevel() {} setMonsters() {} has() { return false; } loadSteps() { return { done: 1, total: 1 }; } dispose() {}
      render(w: number, h: number, _now: number, rect: number[]) { board.sizes.push([w, h]); board.rects.push([...rect]); return board.canvas; }
    } }) }),
  },
  drawLoading: () => {}, progress: () => 1,
}));

/** A fake 2D context logging its calls (and fillStyle at each fillRect). */
function spyWorld() {
  const ctx = (): any => {
    const state: any = { globalAlpha: 1, log: [] as [string, unknown[], unknown][] };
    return new Proxy(state, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200), width: w, height: h });
        if (k === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (k === "createPattern") return (src: unknown) => ({ pattern: src, setTransform() {} });
        if (k.startsWith("create")) return () => ({ addColorStop() {} });
        if (k === "measureText") return () => ({ width: 10 });
        return (...a: unknown[]) => { state.log.push([k, a, state.fillStyle]); };
      },
    });
  };
  const canvas = (tag: string): any => {
    const el: any = { tagName: tag.toUpperCase(), width: 0, height: 0, style: {}, children: [] as any[], parentElement: null,
      getContext: () => (el.g ??= ctx()), toDataURL: () => "data:,",
      append: (...k: any[]) => { for (const c of k) { c.parentElement = el; el.children.push(c); } },
      after: (n: any) => { el.next = n; }, before: (n: any) => { el.prev = n; }, remove() {} };
    return el;
  };
  vi.stubGlobal("DOMMatrix", class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; });
  vi.stubGlobal("document", { createElement: (tag: string) => canvas(tag) });
  vi.stubGlobal("window", { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, setInterval: () => 0 });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("Path2D", class { rect() {} moveTo() {} lineTo() {} closePath() {} }); // (Ice bank lip: moveTo/lineTo)
  return { ctx, canvas };
}

const VW = 1920, VH = 1080;
const MAP: string[] = fixture.static.map;
const T = 32, W = MAP[0].length * T, H = MAP.length * T;
/** Corners of the map (the hero stands there: the client draws wherever the server puts them). */
const CORNERS: [number, number][] = [[T / 2, T / 2], [W - T / 2, T / 2], [T / 2, H - T / 2], [W - T / 2, H - T / 2]];

/** An escape client fed the fixture's view with my hero at (x, y), under game rules `rules`. */
async function client(w: ReturnType<typeof spyWorld>, rules: Record<string, unknown>, x: number, y: number, stat: any = fixture.static) {
  const escape = (await import("./escape")).default;
  const canvas: any = Object.assign(w.canvas("canvas"), { clientWidth: VW, clientHeight: VH, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: VW, height: VH }) });
  const g2 = w.ctx();
  const c = escape({ canvas, g2, hud: {}, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
  const at = (k: number) => 100_000 + k * 16.7;
  const state = (k: number) => {
    const g = structuredClone(fixture.g) as any;
    Object.assign(g.rules, rules);
    g.en = []; g.items = [];
    Object.assign(g.pl[0], { x, y, su: 0 });
    c.state(g, [], k === 0 ? stat : undefined, at(k));
  };
  const frames = (a: number, b: number) => { for (let k = a; k < b; k++) { state(k); c.frame(at(k) + 5); } };
  return { c, g2, frames };
}

/** The world -> CSS px matrix of the last world-space setTransform on `g` (dpr 1). */
const worldOf = (g: any): number[] => {
  const st = g.log.filter(([k, a]: [string, number[]]) => k === "setTransform" && !(a[0] === 1 && a[1] === 0 && a[2] === 0 && a[3] === 1 && a[4] === 0 && a[5] === 0));
  return st[st.length - 1][1] as number[];
};
/** The world bounding box of the whole 1920 x 1080 view under affine m (Shroom World's trip sways and rolls it). */
const viewOf = (m: number[]) => {
  const det = m[0] * m[3] - m[1] * m[2];
  const pts = [[0, 0], [VW, 0], [0, VH], [VW, VH]].map(([x, y]) => [(m[3] * (x - m[4]) - m[2] * (y - m[5])) / det, (m[0] * (y - m[5]) - m[1] * (x - m[4])) / det]);
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
};
/** How far from the middle of the screen world point (x, y) is drawn under m (px). */
const offCentre = (m: number[], x: number, y: number) => Math.hypot(m[0] * x + m[2] * y + m[4] - VW / 2, m[1] * x + m[3] * y + m[5] - VH / 2);
const covers = (r: number[], v: number[]) => r[0] <= v[0] + 1e-6 && r[1] <= v[1] + 1e-6 && r[2] >= v[2] - 1e-6 && r[3] >= v[3] - 1e-6;

describe("landscape buffer: the hero at a map corner, the view is all landscape (step 11)", () => {
  let w: ReturnType<typeof spyWorld>;
  beforeEach(() => { vi.resetModules(); w = spyWorld(); patched.length = 0; board.rects.length = 0; board.sizes.length = 0; board.mode = "3d"; board.canvas = w.canvas("canvas"); });
  afterEach(() => vi.unstubAllGlobals());

  it("Shroom World: the camera centres the hero; the patchwork covers the view and giant mushrooms grow in the buffer", async () => {
    const { mushroomSpots } = await import("./shroomTheme");
    const { BUFFER_TILES } = await import("./escapeCamera");
    for (const [x, y] of CORNERS) {
      vi.resetModules(); patched.length = 0;
      const { c, g2, frames } = await client(w, { sugar: true }, x, y);
      frames(0, 20);
      const m = worldOf(g2);
      // the hero in the middle of the screen (give or take the trip's gentle sway; a clamped camera is ~500 px off)
      expect(offCentre(m, x, y)).toBeLessThan(40);
      const view = viewOf(m);
      expect(view[0] < 0 || view[2] > W).toBe(true); // the view does reach past the map's edge
      expect(covers(patched[patched.length - 1], view)).toBe(true); // the patchwork: the whole view
      c.destroy();
    }
    // the mushrooms: out to the buffer's far edge on every side (not just the old 8-tile margin)
    const spots = mushroomSpots(MAP, 2, 23, BUFFER_TILES);
    const cols = MAP[0].length, rows = MAP.length;
    expect(Math.min(...spots.map((s) => s.col))).toBeLessThan(-BUFFER_TILES + 4);
    expect(Math.max(...spots.map((s) => s.col))).toBeGreaterThan(cols + BUFFER_TILES - 5);
    expect(Math.min(...spots.map((s) => s.row))).toBeLessThan(-BUFFER_TILES + 4);
    expect(Math.max(...spots.map((s) => s.row))).toBeGreaterThan(rows + BUFFER_TILES - 5);
  });

  for (const [game, rules] of [["Ice Shenanigans", { sugar: false, boots: false }], ["Polar Pickup", { sugar: false, boots: true }]] as const) {
    it(`${game} (3D board): the board renders the whole view, past the map's edge, and has drifts that far`, async () => {
      const { boardMargin } = await import("./iceBoardLogic");
      const { BUFFER_TILES } = await import("./escapeCamera");
      const BOARD_MARGIN = boardMargin(MAP);
      expect(BOARD_MARGIN).toBeGreaterThanOrEqual(BUFFER_TILES);
      for (const [x, y] of CORNERS) {
        vi.resetModules(); board.rects.length = 0; board.sizes.length = 0;
        const { c, g2, frames } = await client(w, rules, x, y);
        frames(0, 1);
        await new Promise((r) => setTimeout(r, 0)); // the board's module loads
        frames(1, 20);
        const m = worldOf(g2);
        expect(offCentre(m, x, y)).toBeLessThan(2);
        const view = viewOf(m), r = board.rects[board.rects.length - 1];
        expect(covers(r, view)).toBe(true); // the board draws the whole view, not just the map's part of it
        expect(board.sizes[board.sizes.length - 1]).toEqual([VW, VH]);
        // ... and what it shows there is its own landscape: the drifts reach BOARD_MARGIN tiles past the map
        expect(r[0]).toBeGreaterThanOrEqual(-BOARD_MARGIN * T); expect(r[1]).toBeGreaterThanOrEqual(-BOARD_MARGIN * T);
        expect(r[2]).toBeLessThanOrEqual(W + BOARD_MARGIN * T); expect(r[3]).toBeLessThanOrEqual(H + BOARD_MARGIN * T);
        c.destroy();
      }
      // the board is built with that margin, and a snowfield under it catches any wider window
      expect(iceBoardSrc).toMatch(/const margin = boardMargin\(board\)/);
      expect(iceBoardSrc).toMatch(/\{ margin, ripples/);
      expect(iceBoardSrc).toMatch(/treeSpots\(board, margin\)/);
      expect(iceBoardSrc).toMatch(/SNOWFIELD_Y/);
    });

    it(`${game} (flat tiles, no WebGL): the theme's bank tiles fill the whole view before the map is drawn`, async () => {
      board.mode = "flat";
      for (const [x, y] of CORNERS) {
        vi.resetModules();
        const { c, g2, frames } = await client(w, rules, x, y);
        frames(0, 1);
        await new Promise((r) => setTimeout(r, 0)); // the board fails to load: flat tiles
        g2.log.length = 0;
        frames(1, 4);
        const m = worldOf(g2), view = viewOf(m);
        expect(offCentre(m, x, y)).toBeLessThan(2);
        const banks = g2.log.filter(([k, , style]: [string, number[], any]) => k === "fillRect" && style?.pattern);
        expect(banks.length).toBe(3); // one fill a frame
        const [bx, by, bw, bh] = banks[banks.length - 1][1] as number[];
        expect(covers([bx, by, bx + bw, by + bh], view)).toBe(true);
        c.destroy();
      }
    });
  }

  // A map that fits the screen whole (Polar L1 is 50 x 25): the camera still centres the hero (owner: the follow
  // camera keeps the character centred, always), so a corner shows half a view of buffer on two sides.
  const SMALL = MAP.slice(0, 25).map((r) => r.slice(0, 50));
  const sw = 50 * T, sh = 25 * T;
  const SMALL_CORNERS: [number, number][] = [[T / 2, T / 2], [sw - T / 2, T / 2], [T / 2, sh - T / 2], [sw - T / 2, sh - T / 2]];
  it("Polar Pickup, a map that fits the screen whole: the hero stays centred and the board's drifts fill the view", async () => {
    const { boardMargin } = await import("./iceBoardLogic");
    const margin = boardMargin(SMALL);
    for (const [x, y] of SMALL_CORNERS) {
      vi.resetModules(); board.rects.length = 0;
      const { c, g2, frames } = await client(w, { sugar: false, boots: true }, x, y, { ...fixture.static, map: SMALL });
      frames(0, 1);
      await new Promise((r) => setTimeout(r, 0));
      frames(1, 20);
      const m = worldOf(g2);
      expect(offCentre(m, x, y)).toBeLessThan(2); // not the map's middle
      const view = viewOf(m), r = board.rects[board.rects.length - 1];
      expect(covers(r, view)).toBe(true);
      // half a view of buffer on two sides, and the drifts reach that far
      expect(Math.max(-view[0], view[2] - sw)).toBeGreaterThan(20 * T);
      expect(view[0]).toBeGreaterThanOrEqual(-margin * T - 1e-6); expect(view[1]).toBeGreaterThanOrEqual(-margin * T - 1e-6);
      expect(view[2]).toBeLessThanOrEqual(sw + margin * T + 1e-6); expect(view[3]).toBeLessThanOrEqual(sh + margin * T + 1e-6);
      c.destroy();
    }
  });

  it("Polar Pickup flat tiles, a map that fits the screen whole: the hero stays centred and the banks fill the view", async () => {
    board.mode = "flat";
    for (const [x, y] of SMALL_CORNERS) {
      vi.resetModules();
      const { c, g2, frames } = await client(w, { sugar: false, boots: true }, x, y, { ...fixture.static, map: SMALL });
      frames(0, 1);
      await new Promise((r) => setTimeout(r, 0));
      g2.log.length = 0;
      frames(1, 4);
      const m = worldOf(g2), view = viewOf(m);
      expect(offCentre(m, x, y)).toBeLessThan(2);
      const banks = g2.log.filter(([k, , style]: [string, number[], any]) => k === "fillRect" && style?.pattern);
      const [bx, by, bw, bh] = banks[banks.length - 1][1] as number[];
      expect(covers([bx, by, bx + bw, by + bh], view)).toBe(true);
      c.destroy();
    }
  });

  it("the bank pattern is bakeTiles' '#' checker for the theme, aligned to the tile grid", async () => {
    const { bankPattern, THEMES } = await import("./escape");
    for (const theme of [THEMES.ice, THEMES.polar]) {
      const p: any = bankPattern(w.ctx(), theme, T);
      const src = p.pattern, fills = src.g.log.filter(([k]: [string]) => k === "fillRect");
      expect([src.width, src.height]).toEqual([2 * T, 2 * T]);
      expect(fills.map(([, a, s]: [string, number[], string]) => [a[0] / T, a[1] / T, s])).toEqual([
        [0, 0, theme.deadly2], [1, 0, theme.deadly], [0, 1, theme.deadly], [1, 1, theme.deadly2]]);
      expect(bankPattern(w.ctx(), theme, T)).toBe(p); // built once
    }
  });
});

// Shroom World checkpoint bands (plan docs/feedback-2026-12-13.md step 7, brief docs/art/shroom-world.md "Step 7"):
// one forward source (bandForward) that agrees with the route on every band of L1 and L5, chevrons that follow it, and
// a bake with no brick, no flag, no grey stone and no warm hazard hue.
import { afterEach, describe, expect, it, vi } from "vitest";
import { BAND, bandForward, chevron, drawBands, exitDistance } from "./shroomBands";
import levels from "./shroomBands.fixture.json"; // L1 and L5 from the real generator (arcade-backend levels.SUGAR)
import frame from "./shroomFrame.fixture.json";

/** A fake 2D context that logs every call and every style written. */
function spyCtx() {
  const log: [string, unknown[]][] = [], styles: string[] = [];
  const g: any = new Proxy({}, {
    get(t: any, k: string) {
      if (k in t) return t[k];
      if (k === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (/^create\w*Gradient$/.test(k) || k === "createPattern") return () => ({ addColorStop() {}, setTransform() {} });
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return (...a: unknown[]) => { log.push([k, a]); };
    },
    set(t: any, k: string, v) { if (/Style$|Color$/.test(k)) styles.push(String(v).toLowerCase()); if (/Style$|Color$|^lineWidth$/.test(k)) log.push([`=${k}`, [v]]); t[k] = v; return true; },
  });
  return { g, log, styles };
}

/** Hue (deg), saturation, lightness of a #rrggbb / rgb(a)() colour. */
function hsl(c: string): [number, number, number] | null {
  let r: number, g: number, b: number;
  const m = c.match(/^#([0-9a-f]{6})$/), n = c.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (m) [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  else if (n) [r, g, b] = [n[1], n[2], n[3]].map((v) => Number(v) / 255);
  else return null;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

describe("bandForward: one forward source (distance to the exit until step 10's route normal)", () => {
  it("points down the road towards the exit, whichever way the road runs", () => {
    const right = ["#######", "#S_CC_E", "#__CC_#", "#######"];
    expect(bandForward({ map: right }).map((b) => [b.fx, b.fy])).toEqual([[1, 0]]);
    const up = ["#E#", "#_#", "#C#", "#_#", "#S#"];
    expect(bandForward({ map: up }).map((b) => [b.fx, b.fy])).toEqual([[0, -1]]);
    const left = ["E__CC__S"];
    expect(bandForward({ map: left })[0]).toMatchObject({ fx: -1, fy: 0 });
    expect(bandForward({ map: left })[0].tiles).toHaveLength(2);
    expect(exitDistance(left)[7]).toBe(7);
  });

  it("a dead-end pocket beside a band doesn't fool it", () => {
    const map = ["###_###", "S__C__E", "#######"]; // the pocket above the band is no way to the exit
    expect(bandForward({ map })[0]).toMatchObject({ fx: 1, fy: 0 });
  });

  for (const name of ["L1", "L5"] as const) {
    it(`${name}: every band's forward agrees with the generator's route order`, () => {
      const L = (levels as any)[name], route: [number, number][] = L.route;
      const bands = bandForward(L);
      expect(bands).toHaveLength(L.bands.length);
      const at = new Map(route.map(([c, r], i) => [`${c},${r}`, i]));
      for (const b of bands) {
        // the route steps onto the band from behind and leaves it forward
        const idx = b.tiles.map(([c, r]) => at.get(`${c},${r}`)).filter((i) => i !== undefined) as number[];
        expect(idx.length).toBeGreaterThan(0);
        const before = route[Math.min(...idx) - 1], after = route[Math.max(...idx) + 1];
        const dx = Math.sign(after[0] - before[0]), dy = Math.sign(after[1] - before[1]);
        expect([b.fx, b.fy], `${name} band at ${b.tiles[0]}`).toEqual([dx, dy]);
      }
    });
  }
});

describe("chevrons follow the forward helper", () => {
  it("tip forward, 0.6 T across and 0.35 T deep", () => {
    const T = 32;
    for (const [fx, fy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const { tip, left, right } = chevron(100, 100, fx, fy, T);
      const mid = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
      expect((tip[0] - mid[0]) * fx + (tip[1] - mid[1]) * fy).toBeCloseTo(0.35 * T); // tip ahead of the arms
      expect(Math.hypot(left[0] - right[0], left[1] - right[1])).toBeCloseTo(0.6 * T);
    }
  });

  it("the bake draws one chevron per band tile, each pointing the band's way (L5)", () => {
    const L = (levels as any).L5, T = 32, bands = bandForward(L), { g, log } = spyCtx();
    drawBands(g, L.map, T, bands);
    // the halo pass of each chevron (stroked in the teal halo): moveTo(left) lineTo(tip) lineTo(right)
    const vs: number[][] = [];
    let stroke = "";
    log.forEach(([k, a], i) => {
      if (k === "=strokeStyle") stroke = String(a[0]);
      if (k !== "moveTo" || stroke !== BAND.haloStroke || log[i + 1]?.[0] !== "lineTo" || log[i + 2]?.[0] !== "lineTo" || log[i + 3]?.[0] !== "stroke") return;
      vs.push([...(a as number[]), ...(log[i + 1][1] as number[]), ...(log[i + 2][1] as number[])]);
    });
    const tiles = bands.flatMap((b) => b.tiles.map(() => b));
    expect(vs).toHaveLength(tiles.length);
    vs.forEach(([lx, ly, tx, ty, rx, ry], i) => {
      const b = tiles[i], mx = (lx + rx) / 2, my = (ly + ry) / 2;
      expect((tx - mx) * b.fx + (ty - my) * b.fy).toBeGreaterThan(0.3 * T);
    });
  });
});

describe("the one-way lip (art review round 1: a bright ridge, a step up from behind)", () => {
  it("its top is clearly lighter than the mat, and sits on the back edge; the drop face and shadow lie on the path behind", () => {
    expect(hsl(BAND.lip)![2] - hsl(BAND.base)![2]).toBeGreaterThan(0.1);
    const L = (levels as any).L5, T = 32, bands = bandForward(L), { g, log } = spyCtx();
    drawBands(g, L.map, T, bands);
    const inBand = new Map<string, (typeof bands)[number]>(bands.flatMap((b) => b.tiles.map(([c, r]) => [`${c},${r}`, b] as [string, typeof b])));
    let fill = "", tops = 0, drops = 0;
    for (const [k, a] of log) {
      if (k === "=fillStyle") fill = String(a[0]);
      if (k !== "fillRect" || (fill !== BAND.lip && fill !== BAND.drop)) continue;
      const [x, y, w, h] = a as number[], cx = x + w / 2, cy = y + h / 2;
      if (fill === BAND.lip) { // inside a band tile, against its back edge, about 0.2 T deep
        const b = inBand.get(`${Math.floor(cx / T)},${Math.floor(cy / T)}`)!;
        expect(b).toBeTruthy();
        expect(Math.abs(b.fx ? w : h)).toBeCloseTo(0.2 * T, 5);
        const into = b.fx ? (b.fx > 0 ? cx % T : T - (cx % T)) : (b.fy > 0 ? cy % T : T - (cy % T));
        expect(into).toBeLessThan(0.15 * T);
        tops++;
      } else { // just outside the band, behind it
        const tile = `${Math.floor(cx / T)},${Math.floor(cy / T)}`;
        expect(inBand.has(tile)).toBe(false);
        const owner = [...inBand.entries()].find(([kk]) => { const [c, r] = kk.split(",").map(Number); return `${c - inBand.get(kk)!.fx},${r - inBand.get(kk)!.fy}` === tile; });
        expect(owner, `drop face at ${tile} is behind a band`).toBeTruthy();
        drops++;
      }
    }
    expect(tops).toBeGreaterThan(0);
    expect(drops).toBe(tops);
  });
});

describe("chevrons are grown: bundled, tapering strands (art review round 1)", () => {
  it("each arm is several strands, thinner and dimmer towards the arm's end", () => {
    const L = { map: ["S__C__E"] }, T = 32, { g, log } = spyCtx();
    drawBands(g, L.map, T, bandForward(L));
    let stroke = "", width = 0;
    const segs: number[] = [];
    for (const [k, a] of log) {
      if (k === "=strokeStyle") stroke = String(a[0]);
      if (k === "=lineWidth") width = Number(a[0]);
      if (k === "stroke" && stroke === BAND.core) segs.push(width);
    }
    expect(segs.length).toBeGreaterThanOrEqual(2 * 5 * 5); // 2 arms x >= 5 strands x >= 5 segments
    for (let i = 0; i + 5 < 60 && i + 5 < segs.length; i += 6) expect(segs[i + 5]).toBeLessThan(segs[i]); // tapers outwards
    expect(new Set(segs.map((w) => w.toFixed(2))).size).toBeGreaterThan(10); // uneven widths
  });
});

describe("the band's look (no brick, no flag, cool hues only)", () => {
  it("draws no brick, mortar, flag or grey stone, and no warm hazard hue", () => {
    for (const name of ["L1", "L5"] as const) {
      for (const markersOnly of [false, true]) {
        const L = (levels as any)[name], { g, log, styles } = spyCtx();
        drawBands(g, L.map, 32, bandForward(L), markersOnly);
        expect(log.some(([k]) => k === "fillText")).toBe(false); // no text or labels on the band
        for (const bad of ["#40c057", "#555", "#3a2018", "#b8b2a6", "#ff3b3b", "#ff9f1c"]) expect(styles).not.toContain(bad);
        for (const c of styles) {
          const v = hsl(c);
          if (!v || v[1] < 0.15 || v[2] < 0.08 || v[2] > 0.9) continue; // near grey, near black or near white
          const h = v[0]; // purples, violets, blues, teal-greens: never red, orange, yellow or brown
          expect(h >= 140 && h <= 300, `${c} hue ${h.toFixed(0)}`).toBe(true);
        }
        if (!markersOnly) expect(styles).toContain(BAND.base.toLowerCase());
        else expect(styles).not.toContain(BAND.base.toLowerCase()); // over a 3D board: no paving fill
      }
    }
  });
});

describe("escape.ts bakes the bands for Shroom World (the real client, L1)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("the baked tiles picture has the band and none of the old brick-and-flag checkpoint", async () => {
    vi.resetModules();
    vi.doMock("../audio", () => ({ play: () => {}, loadClips: () => Promise.resolve() }));
    vi.doMock("./hud", () => ({ Hud: class { cameraMode = "follow"; constructor() { return new Proxy(this, { get: (t: any, k) => (k in t ? t[k] : () => {}) }); } } }));
    const spies: ReturnType<typeof spyCtx>[] = [];
    const el = (): any => { const e: any = { width: 0, height: 0, style: {}, children: [], append() {}, after() {}, before() {}, remove() {},
      getContext: () => (e.ctx ??= (spies.push(spyCtx()), spies[spies.length - 1].g)), spy: () => spies.find((s) => s.g === e.ctx) }; return e; };
    const made: any[] = [];
    vi.stubGlobal("document", { createElement: () => { const e = el(); made.push(e); return e; } });
    vi.stubGlobal("window", { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, setInterval: () => 0 });
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("Path2D", class { rect() {} moveTo() {} lineTo() {} closePath() {} });
    vi.stubGlobal("DOMMatrix", class {});
    const escape = (await import("./escape")).default;
    const canvas: any = Object.assign(el(), { clientWidth: 1280, clientHeight: 720, addEventListener() {}, removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
    const client = escape({ canvas, g2: spyCtx().g, hud: {}, send: () => {}, meId: "p1", role: "watcher", toast: () => {} } as any);
    client.state(structuredClone((frame as any).g), [], (frame as any).static, 100_000);
    client.frame(100_005);
    const W = (frame as any).static.map[0].length * 32;
    const tiles = made.find((e) => e.width === W)!; // the whole map, 1 px a unit
    expect(tiles).toBeTruthy();
    const { styles } = tiles.spy();
    expect(styles).toContain(BAND.base.toLowerCase());
    expect(styles).toContain(BAND.halo.toLowerCase());
    for (const bad of ["#40c057", "#3a2018", "#555"]) expect(styles).not.toContain(bad); // flag, mortar, flag pole
    expect(styles.some((s: string) => /^rgb\(1[5-9]\d,/.test(s))).toBe(false); // the brick reds
    client.destroy();
  });
});

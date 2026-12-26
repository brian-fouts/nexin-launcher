// Of Fire and Fang on an OLDER server (docs/tech N1a): a match runs on under the release it began with, so a freshly loaded
// page also reads the old form: a view and static recorded before step 28 (fangOldForm.fixture.json, never regenerated),
// through the real page and HUD; only the 3D scene and the sound are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { FANG_MAP_HASH } from "./fangLogic";
import old from "./fangOldForm.fixture.json";

vi.mock("../audio", () => ({ play: () => {} }));
const S = vi.hoisted(() => ({ berries: [] as number[][], added: [] as any[] }));
vi.mock("./fangScene", async () => {
  const { PerspectiveCamera } = await import("three");
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const village = new Proxy({ setBerries: (b: number[]) => S.berries.push(b) } as any, { get: (t, k) => (k in t ? t[k] : noop) });
      const base: Record<string, unknown> = { scene: { add: (o: any) => S.added.push(o), remove: noop }, camera: new PerspectiveCamera(), status: "ready", renderer: { domElement: {} }, village,
        pick: () => [100, 70], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}), drags: new Map(), modelStates: () => ({}) };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 100, y: 70 }, nest_areas: [], cell: 2, play: [0, 0, 200, 200] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

let dom: MiniDom, client: any, now = 1000, who: "human" | "vampire" = "human";
const view = (o: object = {}) => ({ ...structuredClone(old[who].view), map_hash: FANG_MAP_HASH, ...o }) as any;
const stat = (o: object = {}) => ({ ...structuredClone(old[who].static), map_hash: FANG_MAP_HASH, ...o }) as any;
const tick = (v: any, st?: any) => { now += 100; client.state(v, [], st, now); client.frame(now); };
const text = () => { const t = (n: any): string => (n.textContent ?? "") + (n.innerHTML ?? "") + (n.title ?? "") + (n.children ?? []).map(t).join(" "); return t(dom.hud); };
const start = async () => {
  dom = miniDom();
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
  const fang = (await import("./fang")).default, g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "h0", role: "player", toast: () => {} } as any);
};
beforeEach(() => { who = "human"; S.berries.length = S.added.length = 0; });
afterEach(() => { client?.destroy(); client = undefined; vi.unstubAllGlobals(); vi.resetModules(); });

describe("a fresh page on an older server", () => {
  it("the recording is the old form", () => {
    for (const w of ["human", "vampire"] as const) {
      expect(Object.keys(old[w].view)).toEqual(expect.arrayContaining(["map_id", "map_hash", "speed", "t_phase_left"]));
      expect(Object.keys(old[w].static)).not.toContain("plan");
    }
    expect(Object.keys(old.human.view)).toEqual(expect.arrayContaining(["ev", "bush"]));
  });
  it("the clock runs at the view's speed, the stock shows, berries follow every view", async () => {
    await start();
    tick(view({ speed: "fast" }), stat({ speed: undefined })); tick(view({ speed: "fast" }));
    expect(text()).toContain("fast day"); expect(text()).toContain(`Wood: ${old.human.view.r[2]}`);
    const bush = old.human.view.bush.map((n) => n - 1); tick(view({ bush }));
    expect(S.berries).toEqual([old.human.view.bush, bush]);
  });
  it("says a page of another map is out of date, from the view alone; the right map says nothing", async () => {
    await start(); tick(view(), stat()); expect(text()).not.toContain("out of date");
    tick(view({ map_hash: "other" }), stat({ map_hash: undefined })); expect(text()).toContain("This page is out of date");
  });
  for (const w of ["human", "vampire"] as const) it(`no town plan for a ${w}: no panel, ghost, tip or tile`, async () => {
    who = w; await start(); tick(view(), stat()); for (let i = 0; i < 20; i++) tick(view());
    expect(text()).not.toMatch(/town plan|the plan|Stone Ring|Firelight|Watchposts/i);
    expect(dom.hud.all("fang-vote").every((e) => e.hidden)).toBe(true);
    expect(S.added.filter((o) => o.geometry?.attributes?.aNext || o.isMesh && o.visible && o.material?.uniforms?.fNight)).toEqual([]);
  });
});

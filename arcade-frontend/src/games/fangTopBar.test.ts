// Of Fire and Fang's top bar on phones (docs/art/of-fire-and-fang-topbar.md): its form by width, the short values, and the
// road of its messages to the message column, through the real page and HUD; only the 3D scene and the sound stand in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FANG_MAP_HASH, hudClock } from "./fangLogic";
import { FangHud, narrowStatus } from "./fangHud";
import { OLD_PAGE_SHORT, PhoneNotes, barForm, shortWarning, upright1k } from "./fangTopBar";
import { FANG_GRID } from "./fangSelect";
import { GAP, PAD } from "./commandBarLogic";
import { TOP_H } from "./hud";
import type { Resource, Selection } from "./hudLogic";
import type { HintTier, SlotLine } from "./fangHintSlot";
import css from "./hud.css?raw";
import old from "./fangOldForm.fixture.json";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./fangScene", async () => {
  const { PerspectiveCamera } = await import("three");
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const village = new Proxy({} as any, { get: () => noop });
      const base: Record<string, unknown> = { scene: { add: noop, remove: noop }, camera: new PerspectiveCamera(), status: "ready", renderer: { domElement: {} }, village,
        pick: () => [100, 70], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}), drags: new Map(), modelStates: () => ({}) };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 100, y: 70 }, nest_areas: [], cell: 2, play: [0, 0, 200, 200] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

const TEAMS = ["Humans", "Vampires"];
const line = (tier: HintTier, text = tier as string): SlotLine => ({ tier, text, look: null });

describe("the bar's form and its short values", () => {
  it("wide from 900 px, sideways from 700, upright below", () => {
    expect([1280, 900, 899, 844, 700, 699, 390, 360].map(barForm)).toEqual(["wide", "wide", "sideways", "sideways", "sideways", "upright", "upright", "upright"]);
  });
  it("stock takes at most three figures, then 1k", () => {
    expect([0, 20, 99.6, 999, 1000, 1999, 12500].map(upright1k)).toEqual(["0", "20", "99", "999", "1k", "1k", "12k"]);
  });

  const bar = (upright: boolean, me: any, village: any = null) => {
    const out: { list: Resource[]; sel: Selection | null } = { list: [], sel: null };
    const ui = new FangHud({ resources: (l: Resource[]) => { out.list = l; }, message: () => {}, select: (s: Selection | null) => { out.sel = s; }, hint: () => {}, bar: { narrow: upright } } as any);
    ui.upright = upright;
    ui.top(170, "normal", me, TEAMS, village);
    ui.status("ready", "ready", me, TEAMS, village);
    return { v: Object.fromEntries(out.list.map((r) => [r.key, r.value])), title: out.sel?.title };
  };
  const stock = { stock: { food: 40, water: 999, wood: 1600, stone: 0 }, alive: 8, cap: 20, hungry: 0, bushes: 0 };
  it("a human: time, health and the four stocks; the day stands in the status box's title", () => {
    const me = { side: 0, hp: 80, max: 100, alive: true }, time = hudClock(170, "normal").short;
    expect(time).toMatch(/^\d:\d\d$/);
    expect(bar(true, me, stock)).toEqual({ v: { clock: time, hp: "80", food: "40", water: "999", "fang-wood": "1k", "fang-stone": "0" }, title: "Humans, day 1" });
    expect(bar(false, me, stock)).toMatchObject({ v: { clock: `Day 1 · Day ${time}`, hp: "80/100", "fang-wood": 1600 }, title: "You: Humans" }); // wider: as it was
  });
  it("fallen: a grey dash; a vampire: blood and level; a watcher: the clock alone", () => {
    expect(bar(true, { side: 0, hp: 0, max: 80, alive: false }, stock)).toMatchObject({ v: { "hp-fallen": "–" }, title: "Fallen, day 1" });
    expect(css).toMatch(/\.fang-upright \.hud-res-hp-fallen b \{ color: var\(--hud-dim\)/);
    const v = bar(true, { side: 1, hp: 80, max: 80, alive: true, level: 3, xp: 1, xp_need: 2 });
    expect(v).toMatchObject({ v: { hp: "80", level: "L3" }, title: "Vampires, day 1" });
    expect(Object.keys(bar(true, null).v)).toEqual(["clock"]);
    expect(bar(false, { side: 0, hp: 0, max: 80, alive: false }, stock).v.hp).toBe("fallen");
  });
  it("the hero's wait and the channel's warning are short enough for the narrow box, the seconds first", () => {
    const wait = narrowStatus({ title: "Your hero is on the way", text: "Loading the hero model" }, {});
    expect(wait).toEqual({ title: "Hero on the way" });
    for (const w of ["Breaking the bar: 3 s. Stand still, one hit stops you.", "Tearing the brazier down: 3 s. Stand still, one hit stops you."])
      expect(shortWarning(w)).toBe("3 s. Stand still: a hit stops it");
    const s = narrowStatus({ title: "Vampires, day 1", rows: [] }, { me: { side: 1, hp: 80, max: 80, alive: true }, work: "Breaking the bar: 2 s. Stand still, one hit stops you." });
    expect(s.text).toBe("2 s. Stand still: a hit stops it");
  });
});

describe("the look is this game's alone", () => {
  const block = css.slice(css.indexOf("/* ---- Of Fire and Fang's top bar on phones"), css.indexOf("/* narrow tiles (phones, no keyboard):"));
  it("every rule is under .fang-hud and a phone form; no other rule names them; the bar's height is untouched", () => {
    const heads = block.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media [^{]*\{/g, "").match(/[^{}]+(?=\{)/g)!.flatMap((h) => h.split(/,(?![^(]*\))/)).map((h) => h.trim()).filter(Boolean);
    expect(heads.length).toBeGreaterThan(15);
    for (const h of heads) expect(h).toMatch(/^\.fang-hud(\.fang-(sideways|upright)|:is\(\.fang-sideways, \.fang-upright\)) /);
    expect(css.replace(block, "")).not.toMatch(/fang-(hud|sideways|upright)\b/);
    expect(block).not.toMatch(/hud-top-h|\.hud-top \{[^}]*height/);
    expect(TOP_H).toBe(40);
  });
  it("the upright row fits a 360 px phone, every slot of a fixed width", () => {
    const n = (re: RegExp) => Number(block.match(re)![1]);
    const slot = n(/fang-upright \.hud-res-slot \{ width: (\d+)px/), clock = n(/hud-res-clock \{ width: (\d+)px/), gap = n(/\.hud-res \{ gap: (\d+)px/), pad = n(/\.hud-top \{ padding: 0 (\d+)px/);
    expect(clock + 5 * slot + 5 * gap + 2 * pad).toBeLessThanOrEqual(360);
    expect(block).toMatch(/fang-upright \.hud-box\.fps \{ display: none/);
    expect(block).toMatch(/\.hud-box\.msg \{ display: none/);
  });
  it("sideways the message column keeps about 100 px at every width from 700 px, whatever the tiles take", () => {
    const [, max, less] = block.match(/fang-sideways \.cmdbar-left \{ width: min\((\d+)px, 100vw - (\d+)px\)/)!.map(Number);
    const tiles = FANG_GRID.cols * FANG_GRID.tile + (FANG_GRID.cols - 1) * GAP;
    for (const w of [700, 740, 799, 834, 844, 899]) expect(w - 2 * PAD - Math.min(max, w - less) - 2 * PAD - tiles, String(w)).toBeGreaterThanOrEqual(99);
  });
});

describe("messages below 900 px (PhoneNotes)", () => {
  const run = (n: PhoneNotes, from: number, ms: number, l: SlotLine | null = null, voting = false) => { let out: SlotLine | null = null; for (let t = from; t <= from + ms; t += 50) out = n.pick(t, l, voting); return out; };
  it("a warning is a danger line, good news brass, each for its time and once", () => {
    const n = new PhoneNotes();
    n.post("Night: stay in the light", "warn", "phase");
    expect(n.pick(0, line("tip"), false)).toEqual({ tier: "danger", text: "Night: stay in the light", look: { tone: "danger" } });
    expect(run(n, 50, 6000, line("tip"))).toEqual(line("tip"));
    n.post("Dawn: the vampires hide", "good", "phase");
    expect(n.pick(7000, null, false)).toEqual({ tier: "news", text: "Dawn: the vampires hide", look: { tone: "brass" } });
  });
  it("it waits, unaged, under a line as urgent; then it is said", () => {
    const n = new PhoneNotes();
    n.post("Night: stay in the light", "warn");
    expect(run(n, 0, 9000, line("danger"))).toEqual(line("danger"));
    expect(n.pick(9100, line("report"), false)?.text).toBe("Night: stay in the light");
  });
  it("during a vote warnings show and news waits, and waiting news never holds up a warning", () => {
    const n = new PhoneNotes();
    n.post("Dawn: all 8 fed", "good", "dawn");
    expect(run(n, 0, 9000, null, true)).toBeNull();
    n.post("2 lights dark tonight: not enough wood", "warn", "burn");
    expect(n.pick(9100, null, true)?.tier).toBe("danger");
    run(n, 9150, 6000, null, true);
    expect(n.pick(16000, null, false)?.text).toBe("Dawn: all 8 fed");
  });
  it("dawn takes the night warning's place; a cleared line goes; a loading screen holds the time", () => {
    const n = new PhoneNotes();
    n.post("Night: stay in the light", "warn", "phase"); n.post("Dawn: the vampires hide", "good", "phase");
    expect(n.pick(0, null, false)?.text).toBe("Dawn: the vampires hide");
    n.clear("phase");
    expect(n.pick(50, null, false)).toBeNull();
    n.post("Hello", "normal");
    for (let t = 100; t < 9000; t += 50) n.pick(t, null, false, true);
    expect(n.pick(9000, null, false)?.text).toBe("Hello");
  });
  it("the old page's line stays, gives way to what is more urgent and comes back", () => {
    const n = new PhoneNotes();
    n.post("This page is out of date: reload to get the current map", "warn", "map");
    expect(run(n, 0, 20000, line("tip"))?.text).toBe(OLD_PAGE_SHORT);
    expect(n.pick(20100, line("answer"), false)).toEqual(line("answer"));
    n.post("Night: stay in the light", "warn");
    expect(n.pick(20200, null, false)?.text).toBe("Night: stay in the light");
    expect(run(n, 20250, 9000, null, true)?.text).toBe(OLD_PAGE_SHORT);
  });
});

describe("the real page", () => {
  let dom: MiniDom, client: any, now = 1000;
  const view = (o: object = {}) => ({ ...structuredClone(old.human.view), map_hash: FANG_MAP_HASH, ...o }) as any;
  const stat = (o: object = {}) => ({ ...structuredClone(old.human.static), map_hash: FANG_MAP_HASH, ...o }) as any;
  const tick = (v: any, fx: any[] = [], st?: any) => { now += 100; client.state(v, fx, st, now); client.frame(now); };
  const words = (n: MiniEl): string => (n.textContent ?? "") + (n.children ?? []).map(words).join(" ");
  const hint = () => words(dom.hud.all("hud-hint")[0]), top = () => dom.hud.all("hud-msg-text").map(words).join("|");
  const turn = (w: number) => { dom.stage.clientWidth = w; dom.dispatch(dom.window as any, "resize"); now += 100; client.frame(now); };
  const start = async (w: number, role = "player") => {
    dom = miniDom();
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    dom.stage.clientWidth = w;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: w, devicePixelRatio: 1 }));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
    const fang = (await import("./fang")).default, g2 = new Proxy({}, { get: () => () => undefined });
    client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "h0", role, toast: () => {} } as any);
  };
  beforeEach(() => { now = 1000; });
  afterEach(() => { client?.destroy(); client = undefined; vi.unstubAllGlobals(); vi.resetModules(); });
  const NIGHT = [{ k: "phase", p: "night" }];

  it.each([390, 844])("%i px: a message to the top bar reaches the message column in the bottom panel, never the bar or the view", async (w) => {
    await start(w); tick(view(), [], stat()); tick(view(), NIGHT);
    expect(dom.hud.className).toContain(w === 390 ? "fang-upright" : "fang-sideways");
    expect(hint()).toContain("Night: stay in the light");
    expect(top()).toBe("");
    for (let e: MiniEl | null = dom.hud.all("hud-hint")[0]; e; e = e.parent) if (e.classList.contains("hud-bottom")) return;
    throw new Error("the line is outside the bottom panel");
  });
  it("the dark lights' line is short enough for a vote's two or three short lines there, whole on a wider window", async () => {
    await start(844); tick(view(), [], stat()); tick(view(), [{ k: "burn", dark: 2 }]);
    expect(hint()).toContain("2 lights dark tonight: little wood");
    client.destroy(); await start(1280); tick(view(), [], stat()); tick(view(), [{ k: "burn", dark: 2 }]);
    expect(top()).toContain("2 lights dark tonight: not enough wood");
  });
  it("from 900 px up it stays in the bar", async () => {
    await start(900); tick(view(), [], stat()); tick(view(), NIGHT);
    expect(top()).toContain("Night: stay in the light");
    expect(hint()).not.toContain("Night: stay");
    expect(dom.hud.className).not.toMatch(/sideways|upright/);
  });
  it("a server's notice goes the same way, for a watcher too", async () => {
    await start(390, "watcher"); tick(view({ me: null, r: undefined }), [], stat());
    client.notice("The server is restarting", { color: "warn" }); client.frame(now += 100);
    expect(hint()).toContain("The server is restarting");
  });
  it("the old page's line stands in the column", async () => {
    await start(390); tick(view({ map_hash: "other" }), [], stat({ map_hash: undefined })); client.frame(now += 100);
    expect(hint()).toContain("This page is out of date");
  });
  it("turning the phone loses no message, either way", async () => {
    await start(1000); tick(view(), [], stat()); tick(view(), NIGHT);
    turn(390);
    expect(hint()).toContain("Night: stay in the light");
    turn(1000);
    expect(top()).toContain("Night: stay in the light");
    expect(hint()).not.toContain("Night: stay");
  });
});

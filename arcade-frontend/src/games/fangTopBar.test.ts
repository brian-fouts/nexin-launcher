// Of Fire and Fang's top bar on phones (docs/art/of-fire-and-fang-topbar.md): its form by width, the short values, and the
// road of its messages to the message column, through the real page and HUD; only the 3D scene and the sound stand in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FANG_MAP_HASH, hudClock } from "./fangLogic";
import { FangHud, narrowStatus } from "./fangHud";
import { duskLine, torchLine, VampireGoals } from "./fangTeach";
import { DAY_S } from "./fangSun";
import { firstHint } from "./fangVillage";
import { dayTwoHint } from "./fangCreatures";
import { PLAQUE_MEANING } from "./fangKnow";
import { OLD_PAGE_SHORT, PhoneNotes, barForm, shortWarning, upright1k, uprightTip } from "./fangTopBar";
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
        pick: () => [100, 70], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}), drags: new Map(), modelStates: () => ({}),
        shadowAt: () => !!(globalThis as any).__shadow };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 100, y: 70 }, nest_areas: [], cell: 2, play: [0, 0, 200, 200] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

const TEAMS = ["Humans", "Vampires"];
const line = (tier: HintTier, text = tier as string): SlotLine => ({ tier, text, look: null });

describe("the bar's form and its short values", () => {
  it("wide from 1100 px, sideways from 700, upright below", () => {
    expect([1280, 1100, 1099, 956, 932, 915, 900, 844, 700, 699, 390, 360].map(barForm)).toEqual(["wide", "wide", ...Array(7).fill("sideways"), "upright", "upright", "upright"]);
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

describe("the longest tips on a phone held upright", () => {
  const me = { u: 9, shade: true, hp: 90, max: 105 };
  const v = { people: 30, stock: { food: 40, water: 60, wood: 0, stone: 0 } } as any;
  const cases: [string | null, string][] = [
    [duskLine(DAY_S - 60, "normal", 0, null), "Night in 60 s: workers head for the light at 45 s. Bring your hero in."],
    [duskLine(DAY_S - 30, "normal", 0, null), "Night in 30 s: workers are heading for the light. Bring your hero in."],
    [torchLine(2), "Torchlight ahead, 2 towers watch it: archers see you there."],
    [torchLine(1), "Torchlight ahead, 1 tower watches it: archers see you there."],
    [firstHint({ day: 1, phase: "day", v, built: {}, litTorches: 0 }), "Day 1: 40/60 food for dawn. Pick berries or hunt deer."],
    [dayTwoHint("humans", 2, "day", ["west", "north-east"]), "The evidence points north-east: raid the nest by day, in pairs."],
    [dayTwoHint("humans", 2, "day", []), "Day 2: bodies outside point the way to the vampire's nest."],
    [dayTwoHint("vampires", 2, "day", []), "Day 2: hide your kills, or the humans find your nest."],
    [PLAQUE_MEANING, "The iron plaque points to the vampire: filled = seen now, grey = seen last."],
    [new VampireGoals().update(0, { day: 1, phase: "day", nightIn: 126, me, units: [], towers: [], dens: [], village: { x: 91, y: 72.5 }, litR: 19 } as any), "You are the vampire. Sun burns: stay in the shade. Night in 2:06."],
  ];
  it.each(cases)("%s", (long, short) => {
    expect(uprightTip(long!)).toBe(short);
    expect(short.length).toBeLessThanOrEqual(90);
  });
  it("the page's words: short upright, whole when wider; turned round, the same tip is drawn again without or with its keys", () => {
    const said: string[] = [], hud = { hint: (t: string) => said.push(t), bar: { narrow: true } };
    const ui = new FangHud(hud as any), tip = "Day 1: chop wood (G by the trees), then build walls (B)";
    ui.hint(tip); ui.hint(tip); hud.bar.narrow = false; ui.hint(tip); hud.bar.narrow = true; ui.hint(tip);
    expect(said).toEqual(["Day 1: chop wood (by the trees), then build walls", tip, "Day 1: chop wood (by the trees), then build walls"]);
    ui.hint(torchLine(2)); hud.bar.narrow = false; ui.hint(torchLine(2));
    expect(said.slice(3)).toEqual(["Torchlight ahead, 2 towers watch it: archers see you there.", torchLine(2)]);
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
    for (const w of [700, 740, 799, 834, 844, 899, 932, 1099]) expect(w - 2 * PAD - Math.min(max, w - less) - 2 * PAD - tiles, String(w)).toBeGreaterThanOrEqual(99);
  });
});

describe("messages below 1100 px (PhoneNotes)", () => {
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
    expect(n.pick(9100, line("news"), false)?.text).toBe("Night: stay in the light");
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
  it("a warning never takes a sighting's place: it waits, unaged, then has its whole time", () => {
    const n = new PhoneNotes(), seen = line("report", "Ada saw the vampire to the north");
    n.post("Night: stay in the light", "warn", "phase"); n.post("2 lights dark tonight: little wood", "warn", "burn");
    for (let t = 0; t <= 8000; t += 50) expect(n.pick(t, seen, false)).toEqual(seen);
    for (const tier of ["command", "answer", "danger"] as const) expect(n.pick(8050, line(tier), false)).toEqual(line(tier));
    expect(n.pick(8100, line("news"), false)?.text).toBe("Night: stay in the light");
    expect(n.pick(9900, line("dusk"), false)?.text).toBe("Night: stay in the light");
  });
  it("the old page's line covers only tips and learned facts: sightings, news and the dusk warning come before it", () => {
    const n = new PhoneNotes();
    n.post("This page is out of date: reload to get the current map", "warn", "map");
    for (const tier of ["command", "answer", "danger", "report", "news", "dusk"] as const) expect(n.pick(0, line(tier), false)).toEqual(line(tier));
    for (const tier of ["tip", "knowledge"] as const) expect(n.pick(50, line(tier), false)?.text).toBe(OLD_PAGE_SHORT);
    n.post("Dawn: all 8 fed", "good", "dawn");
    expect(n.pick(100, line("tip"), false)?.text).toBe("Dawn: all 8 fed");
    expect(run(n, 150, 9000, line("tip"))?.text).toBe(OLD_PAGE_SHORT);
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

  it.each([390, 844, 932, 1099])("%i px: a message to the top bar reaches the message column in the bottom panel, never the bar or the view", async (w) => {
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
  it("from 1100 px up it stays in the bar", async () => {
    await start(1100); tick(view(), [], stat()); tick(view(), NIGHT);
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
  it("the dark lights' line still waiting at dawn is dropped: the night it speaks of is over", async () => {
    const dark = [...NIGHT, { k: "burn", dark: 2 }];
    const said = async (then: any[]) => { // what the column says over the next 20 s
      await start(390); tick(view(), [], stat()); tick(view(), dark); tick(view(), then);
      const all = new Set<string>();
      for (let i = 0; i < 200; i++) { client.frame(now += 100); all.add(hint()); }
      client.destroy(); client = undefined;
      return [...all].join("|");
    };
    expect(await said([])).toContain("2 lights dark tonight");
    const dawn = await said([{ k: "phase", p: "dawn" }]);
    expect(dawn).toContain("Dawn");
    expect(dawn).not.toContain("lights dark");
  });
  it("turning the phone loses no message, either way", async () => {
    await start(1200); tick(view(), [], stat()); tick(view(), NIGHT);
    turn(390);
    expect(hint()).toContain("Night: stay in the light");
    turn(1200);
    expect(top()).toContain("Night: stay in the light");
    expect(hint()).not.toContain("Night: stay");
  });

  // LS step 39 (art brief "shadows" 3 and 4)
  const CORA = "Cora was killed in the shadow of the storehouse.", SUM = "Bear broke the east wall at night";
  const FELL = { k: "inshadow", n: "Cora", b: 6 }, NEXT = [{ k: "phase", p: "dawn" }, { k: "nightsum", lines: ["bear broke the east wall at night"] }, FELL];
  const inBottom = (cls: string) => { for (let e: MiniEl | null = dom.hud.all(cls)[0]; e; e = e.parent) if (e.classList.contains("hud-bottom")) return true; return false; };
  /** What the column says over `s` seconds, each line once, in order. */
  const listen = (s: number, v: any) => { const all: string[] = []; for (let i = 0; i < s * 10; i++) { tick(v); const l = hint(); if (l && l !== all.at(-1)) all.push(l); } return all.join("|"); };
  it.each([360, 740, 844, 1280])("%i px: the shadow's line comes after the night's summary, then the torch tip, each in the bottom panel; the next morning the line alone", async (w) => {
    await start(w); const dawn = view({ phase: "dawn" });
    tick(dawn, [], stat()); tick(dawn, NEXT);
    expect(hint()).toContain(SUM);
    const said = listen(60, dawn);
    expect(said.indexOf(SUM)).toBeLessThan(said.indexOf(CORA));
    expect(said.indexOf(CORA)).toBeLessThan(said.indexOf("A torch within 7 m closes a shadow."));
    expect(inBottom("hud-hint")).toBe(true);
    tick(dawn, NEXT);
    const again = listen(60, dawn);
    expect(again).toContain(CORA); expect(again).not.toContain("A torch within 7 m");
  });
  it.each([390, 1280])("%i px: the shadow's line is news in bone, the tip after it dim", async (w) => {
    await start(w); const dawn = view({ phase: "dawn" }), tone: Record<string, string | undefined> = {}; tick(dawn, [], stat()); tick(dawn, [FELL]);
    for (let i = 0; i < 300; i++) { tick(dawn); const h = dom.hud.all("hud-hint")[0]; if (h?.textContent) tone[h.textContent] = h.attrs["data-tone"]; }
    expect(tone[CORA]).toBe("bone"); expect(Object.keys(tone)).toContain("A torch within 7 m closes a shadow."); expect(tone["A torch within 7 m closes a shadow."] || undefined).toBeUndefined();
  });
  it.each([390, 1280])("%i px: not while a plan vote is open, its full 8 s once the vote closes", async (w) => {
    await start(w); const dawn = view({ phase: "dawn" }); tick(dawn, [], stat());
    const T0 = (dawn as any).t ?? 0, open = view({ phase: "dawn", pv: [3, Math.round((T0 + 600) * 10), 0, 0, -1, -1, [0, 0, 0], [1, 0, 0]] });
    tick(open, [FELL]); expect(listen(15, open)).not.toContain("Cora");
    const shut = view({ phase: "dawn", pv: [3, Math.round((T0 - 1) * 10), 0, 0, -1, -1, [0, 0, 0], [1, 0, 0]] });
    let shown = 0; for (let i = 0; i < 300; i++) { tick(shut); if (hint().includes(CORA)) shown++; }
    expect(shown).toBeGreaterThanOrEqual(75); expect(shown).toBeLessThanOrEqual(90);
  });
  it("dropped at dusk, never at night; an unknown building says nothing; not to a vampire or a watcher", async () => {
    await start(1280); tick(view({ phase: "dawn" }), [], stat()); tick(view({ phase: "dawn" }), NEXT);
    expect(listen(5, view({ phase: "dusk" })) + listen(60, view({ phase: "night" })) + listen(60, view({ phase: "dawn" }))).not.toContain("Cora");
    tick(view({ phase: "dawn" }), [{ ...FELL, b: 0 }]);
    expect(listen(20, view({ phase: "dawn" }))).not.toContain("Cora");
    client.destroy(); await start(1280, "watcher"); tick(view({ phase: "dawn", me: null }), [], stat()); tick(view({ phase: "dawn", me: null }), [FELL]);
    expect(listen(20, view({ phase: "dawn", me: null }))).not.toContain("Cora");
    client.destroy(); await start(1280); const v = view({ phase: "dawn", me: { u: 1, side: 1, hp: 80, max: 80, alive: true } });
    tick(v, [], stat()); tick(v, [FELL]);
    expect(listen(20, v)).not.toContain("Cora");
  });
  it("while a vote is open the line and the tip wait, then each has its whole time", async () => {
    await start(844); const vote = view({ phase: "dawn", clock: 5, pv: [1, 300, 0, 0, -1, 1, [0, 0, 0], [1, 1, 0], [2, 0, 0]] }), done = view({ phase: "dawn", clock: 31, pv: null });
    tick(vote, [], stat()); tick(vote, [FELL]);
    let during = ""; for (let i = 0; i < 200; i++) { client.state({ ...vote, clock: 5 + i / 10 }, [], undefined, now += 100); client.frame(now); during += hint(); }
    expect(during).not.toContain("Cora");
    let shown = 0, tip = 0; for (let i = 0; i < 400; i++) { client.state({ ...done, clock: 31 + i / 10 }, [], undefined, now += 100); client.frame(now); if (hint().includes(CORA)) shown++; if (hint().includes("A torch within 7 m")) tip++; }
    expect(shown).toBeGreaterThanOrEqual(78); expect(shown).toBeLessThanOrEqual(82);
    expect(tip).toBeGreaterThanOrEqual(78); expect(tip).toBeLessThanOrEqual(82);
  });
  it("a vampire hidden in a shadow its own page draws reads once that shadows hide it; no shadow drawn, or seen there: no tip", async () => {
    const TIP = "Torch shadows hide you, inside the town too.", me = { u: 1, side: 1, hp: 80, max: 80, alive: true, shade: null, hidden: true };
    const v = view({ phase: "night", me });
    await start(844); tick(v, [], stat());
    expect(listen(10, v)).not.toContain(TIP);
    (globalThis as any).__shadow = true;
    try {
      expect(listen(10, { ...v, me: { ...me, hidden: false } })).not.toContain(TIP);
      expect(listen(30, v)).toContain(TIP);
      expect(inBottom("hud-hint")).toBe(true);
      expect(listen(30, v)).not.toContain(TIP);
    } finally { delete (globalThis as any).__shadow; }
  });
  it.each([[360, "Lit and seen"], [740, "Lit and seen"], [844, "Seen (in the light)"], [1280, "Seen (in the light)"]] as const)("%i px: the vampire's plate stands in the status box and says %s", async (w, word) => {
    await start(w); const v = view({ phase: "night", me: { u: 1, side: 1, hp: 80, max: 80, alive: true, shade: null, hidden: false, seen_by: "light" } });
    tick(v, [], stat()); tick(v);
    expect(inBottom("cmdbar-status")).toBe(true);
    expect(dom.hud.all("cmdbar-status")[0].innerHTML).toContain(`<b>${word}</b>`);
  });
});

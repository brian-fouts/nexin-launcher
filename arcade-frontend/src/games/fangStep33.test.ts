// ST step 33: the Village popover through the real page and HUD; only the 3D scene and the sound are stood in for.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { DAY_S } from "./fangSun";
import T from "./fangTown.fixture.json";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./fangScene", async () => {
  const { PerspectiveCamera } = await import("three");
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = { scene: { add: noop, remove: noop }, camera: new PerspectiveCamera(), status: "ready", renderer: { domElement: {} },
        village: new Proxy({}, { get: () => noop }), pick: () => [100, 70], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}), drags: new Map(), modelStates: () => ({}) };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 100, y: 70 }, nest_areas: [], cell: 2, play: [0, 0, 200, 200] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

let dom: MiniDom, client: any, sent: any[], now = 1000, clock = 0;
const STORE = [1, 6, 97, 73, 103, 77, 0, 3, 100, 0, 0, 1, 0], FORGE = [2, 9, 107, 73, 111, 77, 0, 3, 100, 0, 0, 1, 0];
const base = { kinds: ["wall"], speed: "normal", teams: ["Humans", "Vampires"], players: [[1, "Ann", 0, 0], [20, "Ben", 0, 1], [30, "Vlad", 1, 0]], buildings: [STORE, FORGE], cost: { wall: { wood: 10 } }, command_r: 25, lights: [] };
const inForce = { ...base, plan: [1, 1, [[4, 94, 76, 0]]], offer: [[0, 1], [1, 0], [2, 0]], ring_n: 2 };
const u = (uid: number, kind: number, x: number, y: number) => [uid, kind, x * 10, y * 10, 0, 0, 100];
const start = async (role = "player", width = 1280, height = 560) => {
  dom = miniDom(); sent = []; clock = 0;
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  Object.assign(dom.canvas, { clientWidth: width, clientHeight: height }); (dom.stage as any).clientWidth = width;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: width, devicePixelRatio: 1 }));
  const fang = (await import("./fang")).default, g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "h0", role, toast: () => {} } as any);
};
const me = { id: "h0", u: 1, side: 0, hp: 80, max: 80, alive: true }, fallen = { me: { ...me, hp: 0, alive: false } };
const vampire = { me: { ...me, side: 1 }, r: undefined };
const TG = { tg: [] as number[], vc: [5, 3, 0, 0, 2, 5] };
const tick = (o: any = {}, st?: any, fx: any[] = [], dt = 0.1) => {
  now += dt * 1000; clock += dt;
  client.state({ phase: "day", clock, day: 1, u: [...u(1, 0, 100, 70), ...u(40, 2, 101, 70)], r: [90, 90, 200, 20, 5, 12, 0, 0, 6], me, ...o }, fx, st, now);
  client.frame(now); client.frame(now + 1);
};
const pop = () => dom.hud.all("fang-village")[0] as MiniEl | undefined, open = () => !!pop() && !pop()!.hidden;
const btn = () => dom.hud.all("fang-village-btn")[0], tab = () => dom.hud.all("fang-village-tab")[0], tile = (name: string) => dom.hud.all("cmdtile").find((t) => t.innerHTML.includes(`>${name}<`));
const rows = () => pop()!.all("fv-row"), text = (i: number) => ["nm", "now", "want", "why"].map((c) => rows()[i].all(c)[0].textContent).join("|");
const hint = () => dom.hud.all("hud-hint")[0].textContent, key = (k: string, o: any = {}) => dom.dispatch(dom.document.body, "keydown", { key: k, ...o });
const others = () => dom.hud.all("shop").filter((s) => !s.className.includes("fang-village") && !s.hidden).length, votes = () => dom.hud.all("fang-vote")[0];
const targets = () => sent.filter((m) => m.t === "target"), click = (e: MiniEl) => e.onclick!({ detail: 1 } as any);

beforeEach(() => { vi.spyOn(performance, "now").mockImplementation(() => now); vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests"))); });
afterEach(() => { client.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

describe("the way in", () => {
  it("U and the button open and shut it, Esc and the close button shut it", async () => {
    await start(); tick(TG, base); expect(open()).toBe(false); expect(btn().hidden).toBe(false); expect(dom.hud.className).toContain("fang-has-village");
    key("u"); expect(open()).toBe(true); expect(btn().className).toContain("on"); key("u", { repeat: true }); expect(open()).toBe(true); key("u"); expect(open()).toBe(false); expect(btn().className).not.toMatch(/\bon\b/);
    click(btn()); expect(open()).toBe(true); key("Escape"); expect(open()).toBe(false); click(btn()); click(pop()!.all("shop-close")[0]); expect(open()).toBe(false);
    key("u", { target: { tagName: "INPUT" } }); expect(open()).toBe(false); // typing
  });
  it("it stands in the status box, whose text ends above it; the panel keeps its size", async () => {
    await start(); tick({}, base); const h = dom.hud.all("cmdbar")[0].style.height; tick(TG); tick(TG);
    expect(btn().parent!.className).toContain("cmdbar-status-box"); expect(dom.hud.all("cmdbar")[0].style.height).toBe(h);
    expect(readFileSync("src/games/hud.css", "utf8")).toMatch(/\.fang-has-village \.cmdbar-status \{ bottom: 40px;/);
  });
  it("on a phone 740 px wide the status box has the short lines while the button is there", async () => {
    await start("player", 740, 126); (dom.hud.all("cmdbar")[0] as any).clientWidth = 740; tick({ vc: TG.vc }, base); dom.dispatch(dom.window, "resize"); tick();
    expect(dom.hud.className).not.toContain("fang-tight"); tick(TG); tick(); expect(dom.hud.className).toContain("fang-tight"); expect(dom.hud.all("cmdbar-status")[0].innerHTML).toContain(">Humans<"); tick(vampire); expect(dom.hud.className).not.toContain("fang-tight");
  });
  it("an older server sends no tg: no button, no popover, U does nothing; `tg: []` is ten rows off", async () => {
    await start(); for (let i = 0; i < 5; i++) tick({ vc: TG.vc }, i ? undefined : base); key("u");
    expect(btn()).toBeUndefined(); expect(tab()).toBeUndefined(); expect(pop()).toBeUndefined(); expect(dom.hud.className).not.toContain("fang-has-village");
    tick(TG); key("u"); expect(rows()).toHaveLength(10); expect(rows().every((r) => r.className.includes("off"))).toBe(true);
  });
  it.each(["vampire", "watcher"])("a %s never has it, whatever the view holds", async (who) => {
    await start(who === "watcher" ? "spectator" : "player"); const o = who === "watcher" ? { me: undefined } : vampire;
    tick({ ...o, ...TG }, base, [{ k: "tgset", n: "Ann", i: 1, a: 0, b: 3 }]); key("u"); tick({ ...o, ...TG });
    expect(btn()).toBeUndefined(); expect(pop()).toBeUndefined(); expect(hint()).not.toContain("Ann"); expect(targets()).toEqual([]);
  });
  it("a fallen player opens it with U and with the button, and the edit is sent; no other popover opens for them", async () => {
    await start(); tick({ ...TG, ...fallen }, base); expect(btn().hidden).toBe(false); expect(tile("Build")).toBeDefined(); expect(tile("Village")).toBeUndefined();
    key("u"); expect(open()).toBe(true); click(rows()[2].all("plus")[0]); key("Escape"); expect(targets()).toEqual([{ t: "target", k: 2, n: 1 }]);
    click(btn()); expect(open()).toBe(true); key("b"); expect(others()).toBe(0);
  });
  it("held upright: the Build popover's head has the way in; a fallen player's Build tile is Village", async () => {
    await start("player", 390); tick(TG, base); expect(btn().hidden).toBe(true); expect(dom.hud.className).not.toContain("fang-has-village"); expect(tab().hidden).toBe(false);
    const head = tab().parent!; expect(head.className).toContain("shop-head"); expect(head.children.at(-1)!.className).toContain("shop-close"); expect(head.children.at(-2)).toBe(tab());
    key("b"); expect(others()).toBe(1); click(tab()); expect(others()).toBe(0); expect(open()).toBe(true); expect(tile("Build")).toBeDefined();
    tick({ ...TG, ...fallen }); expect(open()).toBe(true); expect(tile("Build")).toBeUndefined(); const n = dom.hud.all("cmdtile").length;
    const v = tile("Village")!; expect(v).toBeDefined(); dom.dispatch(v, "pointerdown"); dom.dispatch(v, "click"); tick({ ...TG, ...fallen }); 
    tick(TG); expect(tile("Build")).toBeDefined(); expect(dom.hud.all("cmdtile")).toHaveLength(n);
  });
});

describe("one at a time", () => {
  it("Village and Build, the forge, Change plan are never open together", async () => {
    await start(); tick({ ...TG, fg: [5, 0, 0, 0, 0, 0, 0] }, inForce);
    key("b"); expect(others()).toBe(1); key("u"); expect(others()).toBe(0); expect(open()).toBe(true); key("b"); expect(others()).toBe(1); expect(open()).toBe(false);
    key("u"); key("c"); expect(others() + (open() ? 1 : 0)).toBeLessThanOrEqual(1);
    if (!open()) key("u"); key("p"); tick(TG); expect(open()).toBe(false); expect(votes().hidden).toBe(false); key("u"); tick(TG); expect(open()).toBe(true); expect(votes().hidden).toBe(true);
  });
  it("a new vote shuts it; opened during a vote it hides the vote, which is back when it shuts", async () => {
    await start(); tick(TG, base); key("u"); tick({ ...TG, pv: T.pv }); expect(open()).toBe(false); expect(votes().hidden).toBe(false);
    key("u"); tick(TG); expect(votes().hidden).toBe(true); expect(open()).toBe(true); tick(TG); expect(open()).toBe(true); key("u"); tick(TG); expect(votes().hidden).toBe(false);
  });
  it("a click where it stands is not a click on the ground", async () => {
    await start(); tick(TG, base); key("u"); pop()!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 500, height: 500 }) as any; key("Escape");
    const n = sent.length; dom.dispatch(dom.canvas, "pointerdown", { clientX: 100, clientY: 100 }); dom.dispatch(dom.canvas, "pointerup", { clientX: 100, clientY: 100 }); tick(TG);
    expect(sent.slice(n).filter((m) => m.t !== "move")).toEqual([]); expect(dom.hud.all("cmdtile").some((t) => t.innerHTML.includes(">Free<"))).toBe(false); // nobody picked
  });
});

describe("the rows", () => {
  it("show there are, wanted and why; a row that is met says nothing; the head has the free villagers", async () => {
    await start(); key("u"); tick({ ...TG, tg: [0, 1, 1, 1, 4, 2, 4, 2, 0, 8, 100, 10] }, base); key("u"); tick();
    expect([0, 1, 2, 4, 8].map(text)).toEqual(["Lights||5 lit|", "Bows|3 of |4|busy on other targets", "Swords||–|0 now", "Pikes|2 of |2|", "Stone|20 of |100|nothing left to gather"].map((x, i) => (i ? x : "Lights||5 lit|on it")));
    expect(pop()!.all("free")[0].textContent).toBe("Free villagers: 5"); expect(rows()[1].all("why")[0].className).not.toContain("calm"); expect(rows()[0].all("why")[0].className).toContain("calm");
    expect(rows()[0].all("fv-switch")[0].attrs).toMatchObject({ role: "switch", "aria-checked": "true" }); expect(rows()[2].all("minus")[0].className).toContain("dead"); expect(rows()[1].all("minus")[0].attrs["aria-label"]).toBe("Bows: less");
    expect(pop()!.all("foot")[0].textContent).toBe("Lights first, then soldiers, stores, village size"); tick({ ...TG, tg: [] }); expect(pop()!.all("foot")[0].textContent).toBe("Set a number, the village keeps it");
  });
  it("one who comes back sees the targets with the first view that has them", async () => {
    await start(); tick({ ...TG, tg: [1, 4, 2] }, base); key("u"); expect(text(1)).toBe("Bows|3 of |4|busy on other targets"); for (let i = 0; i < 9; i++) tick(); expect(text(1)).toContain("4");
  });
  it("a click is one press; held it goes on 8 times a second; one act, 0.4 s after the last", async () => {
    await start(); tick(TG, base); key("u"); const plus = rows()[2].all("plus")[0];
    dom.dispatch(plus, "pointerdown"); dom.dispatch(plus, "pointerup"); click(plus); expect(text(2)).toContain("|1|");
    dom.dispatch(plus, "pointerdown"); for (let i = 0; i < 140; i++) { now += 10; client.frame(now); } dom.dispatch(plus, "pointerup"); click(plus);
    expect(text(2)).toContain("|9|"); expect(targets()).toEqual([]); // 400 ms, then one each 125 ms: 8 in 1 s
    for (let i = 0; i < 50; i++) { now += 10; client.frame(now); } expect(targets()).toEqual([{ t: "target", k: 2, n: 9 }]);
    dom.dispatch(plus, "pointerdown"); dom.dispatch(plus, "pointercancel"); for (let i = 0; i < 80; i++) { now += 10; client.frame(now); } expect(targets()).toHaveLength(1); // a swipe that began on it
  });
  it("the foot says what a soldier costs once a plus of theirs was pressed, until it shuts", async () => {
    await start(); tick(TG, base); key("u"); const foot = () => pop()!.all("foot")[0].textContent, cost = "Each soldier is one worker less, for good";
    click(rows()[5].all("plus")[0]); expect(foot()).not.toBe(cost);
    for (const k of [1, 2, 3, 4]) { click(rows()[k].all("plus")[0]); expect(foot()).toBe(cost); expect(pop()!.all("note")[0].textContent).toBe(cost); key("u"); key("u"); expect(foot()).not.toBe(cost); }
    click(rows()[1].all("minus")[0]); expect(foot()).not.toBe(cost);
  });
  it("shutting it sends what waits", async () => {
    await start(); tick(TG, base); key("u"); click(rows()[5].all("plus")[0]); expect(targets()).toEqual([]); key("u"); expect(targets()).toHaveLength(1);
  });
  it("writes nothing when nothing changed, and nothing at all while it is shut", async () => {
    await start(); tick({ ...TG, tg: [1, 4, 2] }, base); key("u"); tick();
    const seen = () => pop()!.all("fv-row").concat(pop()!); let n = 0;
    for (const e of [...seen(), ...pop()!.all("want"), ...pop()!.all("why"), ...pop()!.all("now"), ...pop()!.all("free")]) { let v = e.textContent; Object.defineProperty(e, "textContent", { get: () => v, set: (x) => { n++; v = x; }, configurable: true }); }
    for (let i = 0; i < 20; i++) tick({ ...TG, tg: [1, 4, 2] }); expect(n).toBe(0); key("u"); n = 0; for (let i = 0; i < 20; i++) tick({ tg: [1, i + 1, 2], vc: [i, i, i, i, i, i] }); expect(n).toBe(0);
  });
});

describe("the message column", () => {
  it("says who changed a target, a name as text; nothing stands over the play view", async () => {
    await start(); tick(TG, base); const before = dom.hud.children.length, name = "<img src=x>";
    tick(TG, undefined, [{ k: "tgset", n: name, i: 1, a: 4, b: 6 }]); expect(hint()).toBe(`${name} set bows 4 → 6`);
    expect(dom.hud.all("hud-hint")[0].innerHTML).not.toContain("<img"); expect(dom.hud.children.length).toBe(before);
    let at: MiniEl | null = dom.hud.all("hud-hint")[0]; while (at && !at.className.includes("cmdbar")) at = at.parent; expect(at).not.toBeNull();
  });
  it("several lines come one after the other; a fallen player reads them too", async () => {
    await start(); tick({ ...TG, ...fallen }, base, [{ k: "tgset", n: "Ann", i: 1, a: 0, b: 3 }, { k: "tgset", n: "Ben", i: 5, a: 60, b: 0 }, { k: "tgwait", i: 1, a: 1, b: 3, c: 2 }]);
    expect(hint()).toBe("Ann set bows to 3"); for (let i = 0; i < 18; i++) tick(fallen); expect(hint()).toBe("Ben stopped food"); for (let i = 0; i < 18; i++) tick(fallen); expect(hint()).toBe("Bows 1 of 3: busy on other targets. Set Village size higher.");
  });
  it("upright there are no keys: the line names the tile", async () => {
    await start("player", 390); tick({ ...TG, vc: [0, 3, 0, 0, 2, 5] }, base, [{ k: "tgwait", i: 1, a: 1, b: 3, c: 2 }]); expect(hint()).toBe("Bows 1 of 3: no free villager. Pick one you gave a job, then Free.");
  });
  it("the tip comes once from day 2, and not to one who has been there", async () => {
    const wait = async (first: () => void) => { await start(); tick(TG, base); first(); let n = 0, was = "";
      for (let i = 0; i < 260; i++) { tick({ ...TG, day: 3, clock: 2 * T_DAY + 60 + clock }, undefined, [], 0.5); if (hint() !== was && hint().startsWith("Village (U)")) n++; was = hint(); } return n; };
    expect(await wait(() => {})).toBe(1); client.destroy(); vi.resetModules(); expect(await wait(() => { key("u"); key("u"); })).toBe(0);
  });
});
const T_DAY = 2 * DAY_S;

it("no key of the game is used twice, and none is W, A, S or D", async () => {
  await start(); tick(TG, base);
  const { ORDER_KEYS, PICK_KEYS, BUILD_SHOP } = await import("./fangVillage"), { CMD_KEYS } = await import("./fangSelect"), { FORGE_SHOP } = await import("./fangSkills"), { PLAN_KEY } = await import("./fangPlan"), { ACT_KEYS } = await import("./fangLogic"), { VILLAGE_KEY } = await import("./fangTargets");
  const one = (o: string) => ({ unfollow: "hold", plan: "plan" })[o] ?? o, use = new Map<string, Set<string>>();
  const put = (k: string, what: string) => use.set(k, (use.get(k) ?? new Set()).add(one(what)));
  for (const m of [ORDER_KEYS, CMD_KEYS, PICK_KEYS]) for (const [k, what] of Object.entries(m)) put(k, what);
  put(BUILD_SHOP.key, "the Build popover"); put(FORGE_SHOP.key, "forge"); put(PLAN_KEY, "plan"); put(VILLAGE_KEY, "village"); put("r", "turn"); put("escape", "shut"); put(Object.entries(ACT_KEYS).find(([, a]) => a === "strike")![0], "strike");
  for (const [k, what] of use) { expect([...what], k).toHaveLength(1); expect("wasd").not.toContain(k); }
  expect(Object.keys(ACT_KEYS)).not.toContain(VILLAGE_KEY);
});

it("a picked villager's five bars, the plan's row and a line all fit above the button (128 px)", async () => {
  await start(); const { FangHud } = await import("./fangHud");
  const said: any[] = [], ui = new FangHud({ select: (s: any) => said.push(s), bar: { narrow: false } } as any);
  const crew = { title: "1 worker", bars: [], byHand: false, count: null } as any, go = () => ui.status("ready", "ready", { ...me } as any, ["Humans", "Vampires"], null, null, "1 worker", null, crew, null, ["Stone Ring", "6 of 23"]);
  go(); expect(said.at(-1).text.length).toBeGreaterThan(40); ui.button = true; go(); expect(said.at(-1).text).toBe("No skill yet"); crew.byHand = true; go(); expect(said.at(-1).text).toBe("Keeps the job you gave");
  expect(readFileSync("src/games/hud.css", "utf8")).toContain(".fang-has-village .hud-sel-bar { height: 15px; }");
});

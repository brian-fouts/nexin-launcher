// TP step 28 (docs/arcade "Numbers (TP)" item 9, docs/tech TP-R8, R23): the vote, "Change plan", "Build the plan" and the ghosts
// through the real page and HUD; only the 3D scene and the sound are stood in for.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { DAY_S } from "./fangSun";
import T from "./fangTown.fixture.json";
import refusals from "./fangRefusals.fixture.json";

vi.mock("../audio", () => ({ play: () => {} }));
const S = vi.hoisted(() => ({ added: [] as any[] }));
vi.mock("./fangScene", async () => {
  const { PerspectiveCamera } = await import("three");
  const noop = () => undefined;
  class FangScene {
    constructor() {
      const base: Record<string, unknown> = { scene: { add: (o: any) => S.added.push(o), remove: noop }, camera: new PerspectiveCamera(), status: "ready", renderer: { domElement: {} },
        village: new Proxy({}, { get: () => noop }), pick: () => [100, 70], screenOf: () => [100, 100], onScreen: () => true, drawnOffset: () => null, heroModel: () => "ready", info: () => ({}), drags: new Map(), modelStates: () => ({}) };
      return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : noop) }) as any;
    }
  }
  return { FangScene, MAP: { village: { x: 100, y: 70 }, nest_areas: [], cell: 2, play: [0, 0, 200, 200] }, ground: () => 0 };
});
vi.mock("./fangSound", () => ({ FangSound: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } } }));

let dom: MiniDom, client: any, sent: any[], now = 1000, clock = 0, fetched: string[];
const PLAN = [1, 1, [[4, 94, 76, 0], [0, 100, 60, 0], [1, 104, 60, 0]]];
const STORE = [1, 6, 97, 73, 103, 77, 0, 3, 100, 0, 0, 1, 0];
const base = { kinds: ["wall"], speed: "normal", teams: ["Humans", "Vampires"], players: [[1, "Ann", 0, 0], [20, "Ben", 0, 1], [30, "Vlad", 1, 0]], buildings: [STORE], cost: { wall: { wood: 10 } }, command_r: 25, lights: [] };
const inForce = { ...base, plan: PLAN, offer: [[0, 1], [1, 0], [2, 0]], ring_n: 2 };
const u = (uid: number, kind: number, x: number, y: number) => [uid, kind, x * 10, y * 10, 0, 0, 100];
const row = (k: number, bid: number, x: number, y: number, stage = 3) => (k < 2 ? [bid, k, x - 2, y - 1, x + 2, y + 1, 0, stage, 100, 0, 0, 1, 0] : [bid, k, x - 1, y - 1, x + 1, y + 1, 0, stage, 100, 0, 0, 1, 0]);
const start = async (role = "player") => {
  dom = miniDom(); sent = []; S.added.length = 0; clock = 0;
  (dom.document as any).querySelector = () => null;
  (dom.canvas as any).parentElement = dom.stage;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, devicePixelRatio: 1 }));
  const fang = (await import("./fang")).default, g2 = new Proxy({}, { get: () => () => undefined });
  client = fang({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "h0", role, toast: () => {} } as any);
};
/** One view `dt` s on: a living human hero by the storehouse, one worker beside. */
const tick = (o: any = {}, st?: any, fx: any[] = [], dt = 0.1) => {
  now += dt * 1000; clock += dt;
  client.state({ phase: "day", clock, day: 1, u: [...u(1, 0, 100, 70), ...u(40, 2, 101, 70)], r: [90, 90, 200, 20, 5, 12, 0, 0, 6], me: { id: "h0", u: 1, side: 0, hp: 80, max: 80, alive: true }, ...o }, fx, st, now);
  client.frame(now); client.frame(now + 1);
};
const vampire = { me: { id: "h0", u: 1, side: 1, hp: 80, max: 80, alive: true }, r: undefined };
// (the panel is not on the page before its first time)
const panel = () => dom.hud.all("fang-vote")[0] ?? ({ hidden: true } as MiniEl), rows = () => panel().all("fang-vote-row"), hint = () => dom.hud.all("hud-hint")[0].textContent;
const left = () => panel().all("left")[0].textContent, say = (e: MiniEl) => (e.children.length ? e.children.map((c): string => say(c)).join(" ") : e.textContent);
const tile = (name: string) => dom.hud.all("cmdtile").find((t) => t.innerHTML.includes(`>${name}<`));
const status = () => dom.hud.all("cmdbar-status")[0].innerHTML;
const key = (k: string) => dom.dispatch(dom.document.body, "keydown", { key: k });
const pickWorker = () => { const at = { clientX: 100, clientY: 100, button: 0 }; dom.dispatch(dom.canvas, "pointerdown", at); dom.dispatch(dom.canvas, "pointerup", at); };
const settle = () => { for (let i = 0; i < 4; i++) tick(); }; // a tap counts 400 ms after the rows moved (fangVote SETTLE_MS)
const ghosts = () => S.added.find((o) => o.material?.uniforms?.fNight);
const PV = T.pv;

beforeEach(() => { vi.spyOn(performance, "now").mockImplementation(() => now); fetched = []; vi.stubGlobal("fetch", (url: string) => { fetched.push(url); return Promise.reject(new Error("no network in tests")); }); });
afterEach(() => { client.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });
const pictures = () => fetched.filter((f) => f.includes("fang-plans"));

describe("the first vote", () => {
  it("shows in the HUD's message column, never over the view; one click votes; the pictures load only now", async () => {
    await start();
    expect(panel().hidden).toBe(true); expect(pictures()).toEqual([]);
    tick({}, base); expect(panel().hidden).toBe(true); expect(pictures()).toEqual([]);
    tick({ pv: PV });
    expect(panel().hidden).toBe(false); expect(panel().parent!.className).toContain("hud-news"); expect(pictures()).toHaveLength(1);
    let at: MiniEl | null = panel(); while (at && !at.className.includes("cmdbar")) at = at.parent;
    expect(at).not.toBeNull(); // the bottom panel
    expect(rows().map((r) => say(r.all("nm")[0]))).toEqual(["Stone Ring", "Firelight", "Watchposts"]);
    expect(rows().map((r) => r.all("stands")[0].hidden)).toEqual([false, true, true]); // what stands if nobody votes
    settle(); rows()[1].onclick!({} as any);
    expect(sent.at(-1)).toEqual({ ...T.vote, p: 1, r: 1 });
    tick({ pv: [1, 300, 0, 0, -1, 1, [0, 0, 0], [1, 1, 0], [2, 0, 0]] });
    expect(rows().every((r) => r.all("stands")[0].hidden)).toBe(true); // somebody voted
    expect(rows()[1].className).toContain("on"); expect(rows()[1].all("votes")[0].textContent).toBe("1");
  });
  for (const speed of ["slow", "fast"]) it(`counts 30 real seconds down on ${speed}, writes once a second, and shuts at the end`, async () => {
    await start(); tick({ pv: PV }, { ...base, speed });
    expect(left()).toBe("0:30");
    for (let i = 0; i < 100; i++) tick();
    expect(left()).toBe("0:20");
    for (let i = 0; i < 197; i++) tick();
    expect(panel().hidden).toBe(false); for (let i = 0; i < 6; i++) tick();
    expect(panel().hidden).toBe(true);
  });
  it("the event names the plan at once and shuts the panel; a stale pv doesn't bring it back", async () => {
    await start(); tick({ pv: PV }, base); for (let i = 0; i < 3; i++) tick();
    tick({}, inForce, [{ k: "plan", p: 1, h: 1 }]);
    expect(panel().hidden).toBe(true); expect(hint()).toBe("Plan: Firelight. Pick a villager, then Build the plan (P).");
    expect(status()).toContain("Firelight"); expect(status()).toContain("0 of 3"); expect(ghosts().visible).toBe(true);
    tick({ pv: PV }); expect(panel().hidden).toBe(true);
  });
  it("a danger line keeps the column's top during a vote; a tip doesn't show under it", async () => {
    await start(); tick({ pv: PV }, base); tick();
    expect(hint()).toBe(""); expect(panel().parent!.className).not.toMatch(/\bline\b/);
    tick({}, undefined, [{ k: "taken", n: "Ada", at: "at the gate" }]);
    expect(hint()).toBe("Ada was taken at the gate"); expect(panel().hidden).toBe(false); expect(panel().parent!.className).toMatch(/\bline\b/);
    expect(readFileSync("src/games/hud.css", "utf8")).toMatch(/\.voting\.line \.fang-vote-head \.left \{ visibility: visible;/); // on a phone the time left stays
    const css = readFileSync("src/games/hud.css", "utf8");
    expect(css).toMatch(/\.hud-news\.voting \.hud-hint \{ inset: 0 0 auto 0; height: 22px;/); expect(css).toMatch(/\.fang-vote-row \{[^}]*height: 44px;/);
  });
  it("on a phone a danger line is whole: it takes the height it needs and the three rows share the rest (verifier 2026-12-26)", async () => {
    await start();
    const css = readFileSync("src/games/hud.css", "utf8"), line = (what: string) => css.match(new RegExp(`\\.voting\\.line ${what} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(css).toMatch(/\.voting\.line \{ display: flex; flex-direction: column; \}/);
    expect(line("\\.hud-hint")).toContain("height: auto; max-height: 105px;"); // eight lines of 13 px: "Night in 60 s: ...", the longest line there is
    expect(line("\\.fang-vote-row")).toContain("flex: 0 1 44px; height: auto; min-height: 23px;"); // 105 + 3 x 23 = 174, the column's height
    expect(css).toMatch(/@container \(max-height: 36px\) \{[^@]*\.brief \{ display: none; \}/);
  });
  it("from 1100 to 1279 px a long line wraps, the heading stays and the rows keep at least 32 px; from 1280 px nothing changes", async () => {
    await start();
    const css = readFileSync("src/games/hud.css", "utf8"), from = css.indexOf("@media (min-width: 1100px) and (max-width: 1279px)"), mid = css.slice(from, css.indexOf(".hud-hint.show", from));
    expect(from).toBeGreaterThan(0);
    expect(mid).toMatch(/\.voting\.line \.hud-hint \{[^}]*height: auto; min-height: 22px; max-height: 54px;[^}]*white-space: normal;/);
    expect(mid).toMatch(/\.fang-vote-row \{ flex: 0 1 44px; height: auto; min-height: 32px; \}/); // 54 + 20 + 3 x 33 = 173 of the column's 174
    // "if nobody votes" leaves its row about 150 px: the short words on one line (18 + 16 of a row of 38), with a message or without
    expect(mid).toContain(".fang-vote-row:has(.stands:not([hidden])) .line { display: none; }");
    expect(mid).toContain(".fang-vote-row:has(.stands:not([hidden])) .brief { display: block; white-space: nowrap; }");
    expect(mid).not.toContain("fang-vote-head");
  });
  it("the phone's rows reach 1099 px: a name and two short lines fit a row of 44 (932 px wide cut the names)", async () => {
    await start();
    const css = readFileSync("src/games/hud.css", "utf8"), from = css.indexOf("@media (max-width: 1099px)"), phone = css.slice(from, css.indexOf(".hud-hint.show", from));
    expect(from).toBeGreaterThan(0);
    expect(phone).toMatch(/\.fang-vote-row \.line \{ display: none; \}/); expect(phone).toMatch(/\.brief \{ display: -webkit-box; -webkit-line-clamp: 2;[^}]*line-height: 12px;/);
    expect(phone.match(/\.fang-vote-row \.nm \{ font: 700 \d+px\/13px/g)).toHaveLength(2); // 13 + 2 x 12 = 37 of 40
  });
  it("the dawn line names one place while the panel is open, all of them once it shuts", async () => {
    await start(); tick({ pv: PV }, base);
    const lost = (n: string, at: string) => ({ k: "taken", n, at });
    tick({}, undefined, [lost("Ada", "in the village"), lost("Bram", "south-east of the village"), lost("Cora", "south-east of the village"), lost("Dirk", "near the Hollow")]);
    tick({}, undefined, [{ k: "phase", p: "day" }]);
    expect(hint()).toBe("Last night: 4 villagers lost, 2 south-east of the village, 2 elsewhere");
    tick({}, inForce, [{ k: "plan", p: 1, h: 1 }]); for (let i = 0; i < 45; i++) tick();
    expect(hint()).toBe("Last night: 4 villagers lost, 2 south-east of the village, 1 in the village, 1 near the Hollow");
  });
  it("a tap within 400 ms of the rows moving sends nothing: it was meant for the row that stood there", async () => {
    await start(); tick({ pv: PV }, base);
    const votes = () => sent.filter((m) => m.t === "plan").length, tap = (p: number, e: any = { detail: 1 }) => rows()[p].onclick!(e);
    let high = 44, reads = 0;
    rows().forEach((r, i) => { (r as any).getBoundingClientRect = () => { reads++; return { left: 0, top: 174 - (3 - i) * high, width: 94, height: high }; }; });
    tap(1); expect(votes()).toBe(0); // the panel has only just opened
    for (let i = 0; i < 9; i++) tick();
    const line = (n: string, h: number) => { high = h; tick({}, undefined, [{ k: "taken", n, at: "at the gate" }]); };
    line("Ada", 28); now += 99; tap(1); expect(votes()).toBe(0); // 100 ms after the line came
    now += 350; tap(1); expect(sent.at(-1)).toEqual({ ...T.vote, p: 1, r: 1 }); expect(votes()).toBe(1); // 450 ms
    line("Bram", 28); tap(2); expect(votes()).toBe(2); // another line, the rows stay put
    line("Cora", 32); tap(0); expect(votes()).toBe(2); // a shorter one: they moved
    tap(0, { detail: 0 }); expect(votes()).toBe(3); // Enter on a row
    settle(); const n = reads; for (let i = 0; i < 5; i++) tick(); expect(reads).toBe(n); // nothing changed: no layout read
    high = 44; for (let i = 0; i < 55; i++) tick(); expect(reads).toBeGreaterThan(n); tap(0); expect(votes()).toBe(4); // gone for long
  });
  it.each([844, 1280])("the open panel has the short dusk line at %i px: the long one is cut there", async (width) => {
    await start(); (dom.stage as any).clientWidth = width; dom.dispatch(dom.window, "resize");
    clock = DAY_S - 50; tick({ pv: [1, Math.round((DAY_S - 20) * 10), 0, 0, -1, -1, [0, 0, 0], [1, 0, 0], [2, 0, 0]] }, base); tick();
    expect(panel().hidden).toBe(false); expect(hint()).toMatch(/^Night in \d+ s: workers head for the light at \d+ s\. Bring your hero in\.$/);
  });
  it("a greyed plan says why and sends nothing", async () => {
    await start(); tick({ pv: [1, 300, 0, 0, -1, -1, [0, 0, 1], [1, 0, 2], [2, 0, 0]] }, base);
    expect(rows()[0].className).toContain("off"); expect(rows()[0].all("line")[0].textContent).toBe("No stone in reach"); expect(rows()[1].all("line")[0].textContent).toBe("Not enough wood");
    settle(); const n = sent.length; rows()[0].onclick!({} as any); tick();
    expect(sent.slice(n).filter((m) => m.t === "plan")).toEqual([]); expect(hint()).toBe("No stone in reach");
  });
  it("one who joins or comes back in the middle has it with the next pv; a dead hero sees it and can't vote", async () => {
    await start(); clock = 12; tick({ pv: PV, me: { id: "h0", u: 1, side: 0, hp: 0, max: 80, alive: false } }, base);
    expect(left()).toBe("0:18"); now += 400; const n = sent.length;
    rows()[1].onclick!({} as any); expect(sent.length).toBe(n);
  });
});

describe("a plan in force", () => {
  it("one who joins later has the plan, its count and its ghosts, and is not told it stands", async () => {
    await start(); tick({}, { ...inForce, buildings: [STORE, row(4, 2, 94, 76), row(0, 3, 100, 60), row(1, 4, 104, 60)] });
    expect(status()).toContain("3 of 3"); expect(hint()).not.toContain("stands"); expect(ghosts().visible).toBe(false);
    tick({}, { ...inForce, buildings: [STORE, row(4, 2, 94, 76), row(0, 3, 100, 60)] }); expect(status()).toContain("2 of 3"); expect(ghosts().visible).toBe(true);
    tick({}, { ...inForce, buildings: [STORE, row(4, 2, 94, 76), row(0, 3, 100, 60), row(1, 4, 104, 60)] }); expect(hint()).toBe("Firelight stands.");
  });
  it("villagers picked: P or the tile orders the plan, with its label; X stays Strike's; the tip then goes on", async () => {
    await start(); tick({}, inForce); tick();
    expect(tile("Build the plan")).toBeUndefined();
    pickWorker(); tick();
    expect(tile("Build the plan")).toBeDefined(); expect(tile("Strike")).toBeUndefined();
    key("p"); expect(sent.at(-1)).toEqual({ t: "cmd", c: "plan", v: [40] });
    tick(); expect(hint()).toBe("Building the town plan: 1 villager");
    const n = sent.length; tile("Build the plan")!.onclick!({} as any); expect(sent[n]).toEqual({ t: "cmd", c: "plan", v: [40] });
    tick({ pb: [40] }); expect(tile("Build the plan")!.className).toContain("on");
    expect(status()).toContain("0 of 3"); // stays, whoever is picked
    key("x"); expect(sent.at(-1).t).toBe("attack");
    for (let i = 0; i < 60; i++) tick();
    expect(hint()).toBe("Light the corners: 0 of 1 braziers");
  });
  it("nobody picked by a storehouse: Change plan opens the same rows and proposes; walking off or Escape shuts it", async () => {
    await start(); tick({}, inForce); tick(); tick();
    expect(tile("Change plan")).toBeDefined(); expect(tile("Burn nest")).toBeUndefined();
    key("p"); tick(); expect(panel().hidden).toBe(false); expect(panel().all("what")[0].textContent).toBe("Change plan"); expect(left()).toBe("");
    settle(); rows()[1].onclick!({} as any); expect(sent.filter((m) => m.t === "plan")).toEqual([]); // the plan in force
    rows()[2].onclick!({} as any); expect(sent.at(-1)).toEqual({ ...T.propose, p: 2 }); tick(); expect(panel().hidden).toBe(true);
    tile("Change plan")!.onclick!({} as any); tick(); expect(panel().hidden).toBe(false); key("Escape"); tick(); expect(panel().hidden).toBe(true);
    key("p"); tick(); const far = { u: [...u(1, 0, 130, 70), ...u(40, 2, 101, 70)] };
    tick(far); tick(far); tick(far); expect(panel().hidden).toBe(true); expect(tile("Change plan")).toBeUndefined(); expect(tile("Burn nest")).toBeDefined();
    key("p"); tick(far); expect(hint()).toBe("Pick a villager to build the plan, or stand by a storehouse to change it");
  });
  it("another's proposal names them as text, not markup", async () => {
    await start(); tick({ pv: [2, 220, 1, 20, 0, -1, [0, 1, 0], [1, 0, 0], [2, 0, 0]] }, { ...inForce, players: [[1, "Ann", 0, 0], [20, "<b>Ben</b>", 0, 1]] });
    expect(panel().all("who")[0].textContent).toBe("<b>Ben</b>:"); expect(panel().all("what")[0].textContent).toBe("Stone Ring?"); expect(left()).toBe("0:22");
  });
  it("why the plan waits fits a phone held upright: four lines of about 20 letters", async () => {
    await start();
    for (const c of ["plan_wood", "plan_stone", "some_ok", "some_arming", "some_mixed", "arming"] as const) expect(refusals[c].length + 2).toBeLessThanOrEqual(76); // + 2: "128" for "4"
  });
  it("every refusal lands in the message column", async () => {
    await start(); tick({}, inForce);
    for (const why of ["The plan waits: 14 wood stay for lights, repairs. Nearest trees: north-east", "Stand by a storehouse to change the plan"]) { tick({}, undefined, [{ k: "noorder", c: "plan_wood", why }]); expect(hint()).toBe(why); }
  });
  it("a right-click cancels a site of the plan, whoever put it up", async () => {
    await start(); tick({}, { ...inForce, plan: [1, 1, [[0, 100, 70, 0]]], buildings: [[9, 0, 98, 69, 102, 71, 0, 1, 100, 0, 0, 1, 0]] });
    dom.dispatch(dom.canvas, "pointerdown", { clientX: 100, clientY: 100, button: 2 }); expect(sent.at(-1)).toEqual({ t: "cancel", b: 9 });
  });
  it.each(["Delete", "Backspace"])("%s over the site does the same (no action needs the right button); off every site it sends nothing", async (k) => {
    await start(); tick({}, { ...inForce, plan: [1, 1, [[0, 100, 70, 0]]], buildings: [[9, 0, 98, 69, 102, 71, 0, 1, 100, 0, 0, 1, 0]] });
    dom.dispatch(dom.canvas, "pointermove", { clientX: 100, clientY: 100 }); key(k); expect(sent.at(-1)).toEqual({ t: "cancel", b: 9 });
    const n = sent.filter((m) => m.t === "cancel").length;
    tick({}, { ...inForce, buildings: [STORE] }); key(k); expect(sent.filter((m) => m.t === "cancel").length).toBe(n);
  });
});

describe("a phone held upright", () => {
  const upright = async () => { await start(); (dom.stage as any).clientWidth = 390; dom.dispatch(dom.window, "resize"); };
  const lines = () => (status().match(/hud-sel-(row|bar|hint)|hud-sel-text/g) ?? []).length;
  it("the status box has a title and at most four whole lines, without keys", async () => {
    await upright();
    tick({ r: [90, 90, 200, 20, 12, 20, 0, 5, 24], rep: 50, me: { id: "h0", u: 1, side: 0, hp: 80, max: 80, alive: true, fol: 3 } }, inForce);
    expect(dom.hud.all("cmdbar")[0].className).toContain("narrow");
    expect(status()).toContain("Humans, day 1"); expect(status()).toContain("0 of 3"); expect(status()).toContain("<b>12/20, 50 to repair</b>"); expect(status()).toContain("5, feed them");
    expect(status()).not.toMatch(/WASD|Villagers/); expect(lines()).toBe(4);
    pickWorker(); tick();
    expect(status()).toContain('hud-sel-title">1 worker<'); expect(status()).not.toMatch(/Selected|F follow|Esc/); expect(lines()).toBeLessThanOrEqual(4);
  });
  it("tips name no key", async () => {
    await upright(); tick({ pv: PV }, base); tick({}, inForce, [{ k: "plan", p: 1, h: 1 }]);
    expect(hint()).toBe("Plan: Firelight. Pick a villager, then Build the plan.");
  });
});

describe("item 11: the next step stands in the status box, and the page counts who takes an order", () => {
  const alarm = [{ k: "taken", n: "Ada", at: "at the gate" }], night = { phase: "night" };
  it("from the end of the vote, whatever is sighted, until the first builder has the order; then never again", async () => {
    await start(); tick({ pv: PV }, base); expect(status()).toContain("WASD to walk");
    tick({}, inForce, [{ k: "plan", p: 1, h: 1 }]);
    for (let i = 0; i < 30; i++) { tick({}, undefined, alarm, 1); expect(status()).toContain("Pick a villager, then Build the plan (P)."); }
    pickWorker(); tick(); expect(status()).toContain("Now Build the plan (P)."); expect(status()).not.toContain("Pick a villager");
    key("Escape"); tick(); expect(status()).toContain("Pick a villager, then");
    tick({ pb: [40] }); expect(status()).toContain("WASD to walk");
    tick({ pb: [] }); expect(status()).toContain("WASD to walk"); pickWorker(); tick(); expect(status()).not.toContain("Now Build");
  });
  it.each([1280, 844, 740, 700, 390])("%i px: not while bots beside them build the plan; its progress stays, and the step is back when they stop", async (width) => {
    await start(); (dom.stage as any).clientWidth = width; dom.dispatch(dom.window, "resize");
    const narrow = width < 700, pick = narrow ? "Pick a villager, then Build the plan." : "Pick a villager, then Build the plan (P).", now = narrow ? "Now Build the plan." : "Now Build the plan (P).";
    tick({ pb: [] }, inForce); expect(status()).toContain(pick); // Easy, or only people: no `bb`
    tick({ pb: [], bb: 1 });
    for (let i = 0; i < 60; i++) { tick(); expect(status()).not.toMatch(/Build the plan/); } // between two `pb`
    expect(status()).toContain("0 of 3"); if (width === 1280) expect(status()).toContain("WASD to walk. Stay in the light at night.");
    pickWorker(); tick(); expect(status()).not.toMatch(/Build the plan/); key("Escape");
    tick({ pb: [] }); expect(status()).toContain(pick); pickWorker(); tick(); expect(status()).toContain(now); key("Escape");
    tick({ pb: [], bb: 1 }); expect(status()).not.toMatch(/Build the plan/);
    tick({ pb: [40] }); tick({ pb: [] }); expect(status()).not.toMatch(/Build the plan/); // a person's builder: over for good, as before
  });
  it("one who joins later sees it once the server has said that nobody builds; not at night, not for a fallen hero", async () => {
    await start(); tick({}, inForce); expect(status()).toContain("WASD to walk");
    tick({ pb: [] }); expect(status()).toContain("Pick a villager, then");
    tick(night); expect(status()).toContain("WASD to walk"); tick(); expect(status()).toContain("Pick a villager, then");
    tick({ me: { id: "h0", u: 1, side: 0, hp: 0, max: 80, alive: false } }); expect(status()).not.toContain("Build the plan");
  });
  it("the message column doesn't say it a second time as a tip", async () => {
    await start(); tick({}, inForce, [{ k: "plan", p: 1, h: 1 }]);
    for (let i = 0; i < 40; i++) tick({}, undefined, [], 0.5);
    expect(status()).toContain("Pick a villager, then"); expect(hint()).not.toContain("Pick a villager"); expect(hint()).not.toBe("");
  });
  it("a death nobody knows of neither takes it away nor brings it back (UD1): a follower without a row counts, `pb` keeps the fallen", async () => {
    const me = (fl: number[][]) => ({ id: "h0", u: 1, side: 0, hp: 80, max: 80, alive: true, fol: fl.length, fw: fl.length, fl }), far = { u: u(1, 0, 100, 70) };
    await start(); tick({ pb: [], me: me([[40, 0, 2]]) }, inForce); pickWorker(); tick({ me: me([[40, 0, 2]]) }); expect(status()).toContain("Now Build the plan (P).");
    for (let i = 0; i < 20; i++) { tick({ ...far, me: me([[40, 0, 2]]) }); expect(status()).toContain("Now Build the plan (P)."); } // out of earshot, living or fallen
    key("p"); expect(sent.at(-1)).toEqual({ t: "cmd", v: [40], c: "plan" }); tick({ ...far, me: me([[40, 0, 2]]) }); expect(hint()).toBe("Building the town plan: 1 villager");
    tick({ ...far, pb: [40] }); expect(status()).not.toContain("Build the plan");
    tick({ ...far, pb: [] }, undefined, [{ k: "empty", w: "plan" }]); tick({ ...far, pb: [] }, undefined, [], 5); // known now: the column says it, the box stays as it is
    expect(hint()).toBe("Nobody builds the plan now. Any villager can (P)."); expect(status()).not.toContain("Build the plan");
  });
  it("a wall before your forge, a gap at your building (TP 13): the message column says it, nothing over the view", async () => {
    await start(); tick({}, base); const over = dom.hud.children.length;
    for (const line of ["The wall stands before your forge: work goes on at its side.", "Gap in the south wall: your storehouse is in its place."]) {
      tick({}, undefined, [{ k: "word", line }]); tick({}, undefined, [], 5);
      expect(hint()).toBe(line); expect(dom.hud.children.length).toBe(over);
      tick({}, undefined, [], 12000);
    }
  });
  it("only soldiers without a row: no \"Now Build\", and the page's line counts them out", async () => {
    const me = { id: "h0", u: 1, side: 0, hp: 80, max: 80, alive: true, fl: [[40, 0, 6]] };
    await start(); tick({ pb: [], me, u: [...u(1, 0, 100, 70), ...u(40, 6, 101, 70)] }, inForce); pickWorker(); tick({ me, u: u(1, 0, 100, 70) });
    expect(status()).toContain("1 soldier"); expect(status()).not.toContain("Now Build");
  });
  it("on a phone held upright: without the key, in at most four lines; the hungry go first", async () => {
    await start(); (dom.stage as any).clientWidth = 390; dom.dispatch(dom.window, "resize");
    tick({ pb: [] }, inForce); expect(status()).toContain("Pick a villager, then Build the plan."); expect(status()).not.toContain("(P)");
    expect(status().indexOf("Pick a villager")).toBeGreaterThan(status().indexOf("5/12")); // under the rows: none moves
    pickWorker(); tick(); expect(status()).toContain("Now Build the plan.");
    key("Escape"); tick({ r: [90, 90, 200, 20, 5, 12, 0, 3, 6] }); expect(status()).toContain("3, feed them"); expect(status()).not.toContain("Build the plan");
  });
  it("the page's own line counts workers only for a worker's job, and the server's answer takes its place", async () => {
    await start(); const u2 = { u: [...u(1, 0, 100, 70), ...u(40, 2, 101, 70), ...u(41, 6, 101, 71)] };
    tick({ ...u2, pb: [] }, inForce);
    dom.dispatch(dom.canvas, "pointerdown", { clientX: 40, clientY: 40, button: 0 }); dom.dispatch(dom.canvas, "pointermove", { clientX: 160, clientY: 160, button: 0 }); dom.dispatch(dom.canvas, "pointerup", { clientX: 160, clientY: 160, button: 0 });
    tick(u2); key("p"); expect(sent.at(-1)).toEqual({ t: "cmd", v: [40, 41], c: "plan" });
    tick(u2); expect(hint()).toBe("Building the town plan: 1 villager");
    const why = refusals.some_ok; tick(u2, undefined, [{ k: "noorder", c: "some_ok", why }]);
    expect(hint()).toBe(why);
  });
  it("a mixed order while the plan waits: who takes it first, then why it waits; two lines at most", async () => {
    await start(); const wood = "The plan waits: 45 wood stay for lights, repairs. Nearest trees: north-east", stone = "The plan waits: 9 stone stay for repairs";
    const some = { k: "noorder", c: "some_ok", why: refusals.some_ok }, waits = [{ k: "noorder", c: "plan_wood", why: wood }];
    tick({ pb: [] }, inForce); pickWorker(); key("p");
    tick({}, undefined, [some, ...waits]); expect(hint()).toBe(refusals.some_ok);
    tick({}, undefined, [], 3.5); expect(hint()).toBe(refusals.some_ok);
    tick({}, undefined, [], 1); expect(hint()).toBe(wood); tick({}, undefined, [], 3); expect(hint()).toBe(wood);
    tick({}, undefined, [], 1.5); expect([refusals.some_ok, wood]).not.toContain(hint());
    key("p"); tick({}, undefined, [some]); tick({}, undefined, [...waits, { k: "noorder", c: "plan_stone", why: stone }]); expect(hint()).toBe(refusals.some_ok); // a view later, and two goods short
    tick({}, undefined, [], 4.2); expect(hint()).toBe(stone); tick({}, undefined, [], 4.2); expect([refusals.some_ok, wood, stone]).not.toContain(hint());
    key("p"); tick({}, undefined, [some, ...waits]); key("p"); tick({}, undefined, [], 0.1); expect(hint()).toBe("Building the town plan: 1 villager"); // the next order drops both
    tick({}, undefined, [], 4.5); expect(hint()).not.toBe(wood);
    for (const c of ["some_arming", "some_mixed"] as const) { // the other reasons not all take it: read first as well
      key("p"); tick({}, undefined, [{ k: "noorder", c, why: refusals[c] }, ...waits]); expect(hint()).toBe(refusals[c]);
      tick({}, undefined, [], 4.2); expect(hint()).toBe(wood);
    }
    key("p"); tick({}, undefined, waits); expect(hint()).toBe(wood); // everybody takes it: at once, as before
  });
});

describe("nobody else", () => {
  for (const [who, role, o] of [["a vampire", "player", vampire], ["a watcher", "spectator", { me: null }]] as const) it(`${who} fed all of it shows no trace, and asks for no picture`, async () => {
    await start(role); tick({ ...o, pv: PV, pb: [40] }, inForce, [{ k: "plan", p: 1, h: 0 }]); tick({ ...o, pv: PV });
    key("p"); tick(o);
    expect(dom.hud.all("fang-vote")).toEqual([]); expect(pictures()).toEqual([]);
    expect(ghosts()?.visible ?? false).toBe(false); expect(sent.filter((m) => m.t === "plan" || m.c === "plan")).toEqual([]);
    for (const t of [status(), hint(), dom.hud.all("cmdtile").map((x) => x.innerHTML).join()]) expect(t).not.toMatch(/Firelight|Stone Ring|Watchposts|plan/i);
  });
});

describe("a building in hand over the plan's line (TP 13 b)", () => {
  const ON_LINE = [1, 1, [[0, 100, 70, 0], [1, 104, 70, 0]]]; // the pointer is at (100, 70)
  const pick = () => { key("b"); key("3"); };
  it("the hint slot says what the server answered, in the HUD", async () => {
    await start();
    tick({}, { ...inForce, plan: ON_LINE });
    dom.dispatch(dom.canvas, "pointermove", { clientX: 100, clientY: 100 });
    pick(); tick();
    const asked = sent.filter((m) => m.a === "ask");
    expect(asked).toHaveLength(1);
    const { k, f, x, y } = asked[0];
    const w = k === "wall" || k === "gate" ? [2, 1] : k === "tower" || k === "forge" ? [2, 2] : [1, 1];
    const e = { k: "wallask", kd: k, f, x: x - w[0], y: y - w[1] };
    expect(hint()).toContain("turn");
    tick({}, undefined, [{ ...e, r: 1 }]); expect(hint()).toBe("The wall goes here: this leaves a gap.");
    tick({}, undefined, [{ ...e, r: 2 }]); expect(hint()).toBe("The wall will go round this.");
    key("escape"); tick(); expect(hint()).not.toContain("wall will go");
  });
  it("a vampire's page never asks and never says it", async () => {
    await start();
    tick(vampire, { ...inForce, plan: ON_LINE });
    pick(); tick(vampire, undefined, [{ k: "wallask", kd: "tower", f: 0, x: 98, y: 68, r: 1 }]);
    expect(sent.filter((m) => m.a === "ask")).toEqual([]); expect(hint() ?? "").not.toContain("The wall");
  });
});

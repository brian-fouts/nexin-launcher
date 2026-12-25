// Nexin Nebula with the garage on (plan step 8): the shop's behavior, bounties and the gold a kill paid, with the real page,
// HUD and shop; only the 3D scene and the shop's picture sheet are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, MiniEl, type MiniDom } from "./miniDom.fixture";
import full from "./nebulaFullRules.json";
import rules from "./nebulaGarageRules.json";
import { garageItems, itemId } from "./nebulaGarage";
import { boardWidth, showsBounty } from "./nebulaHud";
import { MiniMap, NEBULA_SHEET, nebulaShopAtlas } from "../art/nebulaHudArt";
import { infoFor } from "../info";
import { garageLine } from "./nebulaLogic";
import { groupFrames, shopDefLayout, SHOPS, tooltip } from "./shopLogic";
import { SK_CENTRE_W, SK_GAP, SK_PAD } from "./skimmerLogic";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";

const S = vi.hoisted(() => ({ art: true, drawn: [] as any[] }));
const heard = vi.hoisted(() => [] as string[]);
vi.mock("../audio", () => ({ play: (c: string) => { heard.push(c); }, audioCtx: () => null, loopVoice: () => null, loadClips: async () => {} }));
vi.mock("./shopLogic", async (real) => { const m = await real<typeof import("./shopLogic")>(); return { ...m, hasAtlas: (g: string) => (g.startsWith("nexin-nebula") ? S.art : m.hasAtlas(g)) }; });
vi.mock("./nebulaScene", () => ({ NebulaScene: { load: async () => ({ calls: { draw: 0, triangles: 0 }, size() {}, follow() {}, destroy() {}, muzzle: (_i: number, _s: number, x: number, y: number, a: number, o: any) => Object.assign(o, { x, y, a }),
  draw: (f: any) => { S.drawn.push(f.ships.map((s: any) => ({ x: s.x, y: s.y, hurt: s.hurt, fit: { ...s.fit }, mend: s.mend, struck: { ...s.struck } }))); } }) } }));
Object.defineProperty(MiniEl.prototype, "parentElement", { get(this: MiniEl) { return this.parent; }, configurable: true });
Object.defineProperty(MiniEl.prototype, "dataset", { get(this: any) { return (this.data ??= {}); }, configurable: true });

const DEF = SHOPS["nexin-nebula"], FRAMES = DEF.groups!.flatMap(groupFrames);
const atlas = { image: "shop.webp", width: 960, height: 640, frames: Object.fromEntries(FRAMES.map((k, i) => [k, { x: (i % 6) * 160, y: Math.floor(i / 6) * 160, w: 160, h: 160 }])) };
const stat = () => ({ ...rules, nteams: 2, perTeam: 6, killLimit: 100, minutes: 30 }) as any;
let dom: MiniDom, client: any, sent: any[], now: number, t: number, asked: number, files: "ok" | "gone";
const row = (i: number, x: number, y: number, vx = 0, engine = 0) => [i, x, y, vx, 0, vx ? 0 : null, 4, 1, 0, 0, engine, 0, 0, 0, 0];
const me = (o: any = {}) => ({ id: 0, st: "docked", x: 1500, y: 3000, vx: 0, vy: 0, th: 400, top: 300, hp: 150, max: 150, life: 1, gun: "light", seq: 0, at: 0, cd: 0, gold: 260, sh: 0, shMax: 0, cls: "scout", own: ["scout"], up: [], parts: [0, 0, 0], shop: true, ...o });
const board = (worth = 50) => Array.from({ length: 12 }, (_, i) => [i, i ? `B${i}` : "Ann", i ? 1 : 0, 2, 1, worth + i]);
const view = (m: any = {}, o: any = {}) => ({ t, sc: [0, 0], ships: [row(0, 1500, 3000)], shots: [], st: { o: -1, a: [0, 0, 0, 0], b: 0, c: [-1, 0, 0] }, me: me(m), mates: [], bv: 1, board: board(), ...o });
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const step = (v: any, fx: any[] = []) => { client.state(v, fx, undefined, now); for (let i = 0; i < 4; i++) { client.frame(now); now += 1000 / 60; } t += 4 / 60; };
const words = (e: any): string => [e.textContent, ...e.children.map(words)].filter(Boolean).join(" ");
const key = (code: string, o: any = {}) => dom.dispatch(dom.canvas, "keydown", { code, key: code.replace("Key", "").toLowerCase(), ...o }), up = (code: string) => dom.dispatch(dom.canvas, "keyup", { code });
const pop = () => dom.hud.all("shop")[0] as any, open = () => !!pop() && !pop().hidden;
const cell = (i: number) => dom.hud.all("shop-cell")[i] as any, hint = () => dom.hud.all("neb-shop-hint")[0] as any, hinted = () => hint().style.display !== "none";

async function begin(m: any = {}) {
  const make = (await import("./nebula")).default;
  client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: (x: any) => sent.push(x), meId: "ann", role: "player", toast: () => {} } as any);
  client.state(view(m), [], stat(), now); await settle(); step(view(m)); sent.length = 0;
}
beforeEach(() => {
  dom = miniDom(); vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window); vi.useFakeTimers();
  sent = []; now = 1000; t = 0; asked = 0; files = "ok"; S.art = true; S.drawn.length = 0;
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("fetch", async () => { asked++; if (files === "gone") throw new Error("offline"); return { ok: true, headers: { get: () => "application/json" }, json: async () => atlas }; });
});
afterEach(() => { client?.destroy(); client = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Nexin Nebula's shop", () => {
  it("opens by B or a click on the hint while you may shop, and never by itself", async () => {
    await begin(); expect(open()).toBe(false); expect(hinted()).toBe(true); expect(words(hint()).replace(/\s+/g, " ")).toBe("Press B to shop"); expect(dom.hud.all("sk-pen")[0].all("neb-shop-hint")).toHaveLength(1);
    for (let i = 0; i < 60; i++) step(view()); expect(open()).toBe(false);
    for (const k of ["KeyQ", "KeyE", "KeyU", "Space", "Digit1", "Enter", "Escape"]) key(k); expect(open()).toBe(false);
    key("KeyB", { repeat: true }); expect(open()).toBe(false); key("KeyB", { ctrlKey: true }); expect(open()).toBe(false);
    key("KeyB"); expect(open()).toBe(true); key("KeyB"); expect(open()).toBe(false);
    dom.dispatch(hint(), "click", {}); expect(open()).toBe(true); key("Escape"); expect(open()).toBe(false);
  });
  it("stays shut away from the dock and the quiet station, and shows no hint there", async () => {
    await begin({ st: "flying", shop: false }); expect(hinted()).toBe(false); key("KeyB"); dom.dispatch(hint(), "click", {}); expect(open()).toBe(false);
    step(view({ st: "flying", x: 3000, y: 3000, shop: true })); key("KeyB"); expect(open()).toBe(true); // on your quiet station
  });
  it("closes when you launch, when the station is hit under you and when you die, and doesn't come back by itself", async () => {
    await begin();
    for (const k of ["KeyW", "KeyA", "KeyS", "KeyD"]) { key("KeyB"); expect(open()).toBe(true); key(k); expect(open()).toBe(false); key("KeyB"); expect(open()).toBe(false); up(k); step(view()); expect(open()).toBe(false); }
    const deck = { st: "flying", x: 3000, y: 3000 };
    step(view(deck)); key("KeyB"); expect(open()).toBe(true); step(view({ ...deck, shop: false })); expect(open()).toBe(false); step(view(deck)); expect(open()).toBe(false);
    key("KeyB"); step(view({ st: "dead", shop: false, back: 5 }, { ships: [] })); expect(open()).toBe(false); step(view({ life: 2 })); expect(open()).toBe(false);
  });
  it("a key still down from your last flight doesn't keep the shop shut: the hint and B work until you press it again", async () => {
    await begin({ st: "flying", shop: false }); key("KeyW"); step(view({ st: "dead", shop: false, back: 5 }, { ships: [] })); expect(hinted()).toBe(false);
    step(view({ life: 2 })); expect(hinted()).toBe(true); key("KeyW", { repeat: true }); key("KeyB"); expect(open()).toBe(true); for (let i = 0; i < 30; i++) step(view({ life: 2 })); expect(open()).toBe(true);
    up("KeyW"); expect(open()).toBe(true); key("KeyW"); expect(open()).toBe(false); // a new press: off it goes
  });
  it("flown home with the key still down, B lets go of it and opens", async () => {
    await begin({ st: "flying", shop: true }); key("KeyD"); expect(hinted()).toBe(false); key("KeyB"); expect(open()).toBe(true); expect(sent[sent.length - 1]).toMatchObject({ mx: 0, my: 0 });
    step(view({ st: "flying" })); expect(open()).toBe(true); key("KeyD", { repeat: true }); expect(open()).toBe(true); up("KeyD"); key("KeyD"); expect(open()).toBe(false);
  });
  it("a click buys the next step by the name the server knows, and nothing you have already", async () => {
    await begin({ gold: 5000, parts: [1, 0, 3] }); key("KeyB"); step(view({ gold: 5000, parts: [1, 0, 3] }));
    const buys = () => sent.filter((m) => m.act).map((m) => m.item);
    [0, 1, 2, 3].forEach((i) => { dom.dispatch(cell(i), "pointerdown", { button: 0 }); dom.dispatch(cell(i), "pointerup", { button: 0 }); }); expect(buys()).toEqual(["needle", "engine2", "shield1"]);
    expect(sent.filter((m) => m.act).every((m) => m.act === "buy" && Object.keys(m).length === 2)).toBe(true); expect(sent.some((m) => m.fire)).toBe(false);
    step(view({ gold: 5000, up: ["scout"], parts: [2, 0, 3] })); sent.length = 0; [0, 1].forEach((i) => dom.dispatch(cell(i), "pointerdown", { button: 0 })); expect(buys()).toEqual(["engine3"]);
  });
  it("the picture on a tile is the step you would get", async () => {
    await begin({ gold: 5000 }); key("KeyB"); step(view({ gold: 5000 })); const at = () => (dom.hud.all("pic")[1] as any).style.backgroundPosition, one = at();
    expect(one).toBeTruthy(); step(view({ gold: 5000, parts: [1, 0, 0] })); expect(at()).not.toBe(one);
  });
  it("a click beside it puts it away and never fires; the next one does", async () => {
    await begin(); key("KeyB"); const press = () => dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 900, clientY: 300 });
    press(); expect(open()).toBe(false); expect(sent.filter((m) => m.fire)).toHaveLength(0); now += 1000; step(view()); step(view()); press(); expect(sent.filter((m) => m.fire).length).toBeGreaterThan(0);
  });
  it("without its pictures it never opens and nothing stands in for them", async () => {
    S.art = false; await begin(); key("KeyB"); expect(open()).toBe(false); expect(hinted()).toBe(false); expect(words(dom.hud)).not.toMatch(/\p{Extended_Pictographic}/u);
    client.destroy(); S.art = true; files = "gone"; await begin(); key("KeyB"); expect(open()).toBe(false); const n = asked;
    files = "ok"; await vi.advanceTimersByTimeAsync(2100); await settle(); expect(asked).toBeGreaterThan(n); step(view()); key("KeyB"); expect(open()).toBe(true);
  });
  it("is no tile of the bottom panel, and names nothing that isn't for sale", async () => {
    await begin(); expect(dom.hud.all("cmdtile")).toHaveLength(0); key("KeyB"); step(view()); expect(dom.hud.all("shop-cell")).toHaveLength(4);
    expect(words(pop())).not.toMatch(/hull(?!\/s)|coming soon|locked|fighter|frigate/i); expect(dom.hud.all("cmdbar")[0].all("shop")).toHaveLength(0);
  });
  it("the tooltip compares what you have with what you would get", () => {
    const items = garageItems(me({ parts: [1, 0, 2], up: [] }), stat()), line = (i: number) => tooltip(items[i], 9999).lines.join(" | ");
    expect(line(0)).toContain("40 damage/s → 48, up to 163 on one ship"); expect(line(1)).toContain("374 speed, 504 thrust → 408 speed, 588 thrust");
    expect(line(2)).toContain("no shield → 33 shield, refills when not hit"); expect(line(3)).toContain("3.3 hull/s → 5 hull/s when not hit");
    expect(items.map((i) => i.cost)).toEqual([500, 500, 200, 1000]); expect(tooltip(garageItems(me({ parts: [3, 3, 3], up: ["scout"] }), stat())[0], 0).lines[0]).toBe("MAX");
    expect(["needle", "engine", "shield", "repair"].map((k) => itemId(k, { parts: [1, 0, 2] }))).toEqual(["needle", "engine2", "shield1", "repair3"]);
  });
  it("each comparison says what it means, in the server's numbers, at every step, on one line of the popover at 1024 px", () => {
    const at = (parts: number[], up: string[], s = stat()) => garageItems(me({ parts, up }), s).map((i) => { const l = tooltip(i, 9999).lines; return l.find((x) => /^(Next level|Now): /.test(x))!.replace(/^[^:]*: /, ""); });
    expect(at([0, 0, 0], [])).toEqual(["40 damage/s → 48, up to 163 on one ship", "340 speed, 420 thrust → 374 speed, 504 thrust", "no shield → 33 shield, refills when not hit", "no repairs → 1.7 hull/s when not hit"]);
    expect(at([1, 1, 1], []).slice(2)).toEqual(["33 shield → 66 shield, refills when not hit", "1.7 hull/s → 3.3 hull/s when not hit"]);
    expect(at([2, 2, 2], []).slice(2)).toEqual(["66 shield → 99 shield, refills when not hit", "3.3 hull/s → 5 hull/s when not hit"]);
    expect(at([3, 3, 3], ["scout"])).toEqual(["48 damage/s, up to 163 on one ship", "442 speed, 672 thrust", "99 shield, refills when not hit", "5 hull/s when not hit"]);
    const other = JSON.parse(JSON.stringify(stat())); other.weapons.needle.dmg = 10; other.weapons.needle.streak_max = 2; other.parts.shield[1] = 0.5; other.parts.repair[1] = 0.1; // the balance changes: so do the lines
    expect([0, 2, 3].map((i) => at([0, 0, 0], [], other)[i])).toEqual(["40 damage/s → 80, up to 160 on one ship", "no shield → 83 shield, refills when not hit", "no repairs → 16.5 hull/s when not hit"]);
    // 392 px of text at 1024 x 640 (measured in a browser); the longest line takes 5.9 px a letter there
    const room = shopDefLayout(DEF, 1024, 358).width - 48;
    for (const p of [0, 1, 2, 3]) for (const i of garageItems(me({ parts: [p, p, p], up: p === 3 ? ["scout"] : [] }), stat())) for (const l of tooltip(i, 0).lines) expect(l.length * 6.5, l).toBeLessThanOrEqual(room);
  });
  it("gold round a tile means you are on it, in this game's shop only", async () => {
    await begin(); expect(pop().classList.contains("neb-shop")).toBe(true); const css = readFileSync("src/art/nebulaHud.css", "utf8");
    expect(css).toMatch(/\.shop\.neb-shop \.shop-cell\.max \{ border-color: var\(--hud-iron-hi\)/); expect(css).toMatch(/\.shop\.neb-shop \.shop-cell\.max:hover \{ border-color: var\(--hud-brass-hi\)/); expect(css).not.toMatch(/(^|\n)\.shop-cell/);
  });
  it("every team's sheet has every picture, and none too many", () => {
    for (let team = 0; team < 4; team++) { const a = JSON.parse(readFileSync(`public/sprites/${nebulaShopAtlas(team)}/shop.json`, "utf8")); expect(Object.keys(a.frames).sort()).toEqual([...NEBULA_SHEET].sort()); for (const k of FRAMES) expect(a.frames, k).toHaveProperty(k); }
  });
});

describe("with gold on", () => {
  it("each ship's bounty stands in the scoreboard, and the log says what a kill paid; neither is over the play view", async () => {
    await begin(); step(view({}, { bv: 2, board: board(400) }), [{ k: "kill", v: 3, by: 0, tm: 0, w: "needle", g: 165 }, { k: "kill", v: 4, by: -1, tm: 1, w: "arm" }]);
    const bar = dom.hud.all("cmdbar")[0]; expect(dom.hud.all("neb-worth").map((e: any) => e.textContent)).toContain("411"); expect(words(bar)).toContain("(needle gun) +165g"); expect(words(bar)).toMatch(/\(arm guns\)(?! \+)/);
    for (const e of dom.hud.children) if (e !== bar) expect(words(e)).not.toMatch(/165|411/);
  });
  it("the bounty column has a gold heading, and leaves before a name is cut (1024 px); three teams stand two by two", async () => {
    await begin(); expect(dom.hud.all("neb-bounty")).toHaveLength(2); expect((dom.hud.all("neb-bounty")[0] as any).title).toMatch(/^Bounty.*pays less from your third time in 3 minutes/); client.destroy();
    expect(showsBounty(boardWidth(1024))).toBe(false); for (const w of [1152, 1280, 1920]) expect(showsBounty(boardWidth(w)), `${w}`).toBe(true);
    dom.hud.children.length = 0; const make = (await import("./nebula")).default, st = { ...stat(), nteams: 3, perTeam: 4 };
    client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: () => {}, meId: "ann", role: "player", toast: () => {} } as any); const v = view({}, { sc: [0, 0, 0] }); client.state(v, [], st, now); await settle(); step(v);
    expect((dom.hud.all("neb-grid")[0] as any).style).toMatchObject({ gridTemplateColumns: "repeat(2,minmax(0,1fr))", gridAutoRows: "15px 13px 13px 13px 13px" }); expect(dom.hud.all("neb-bounty")).toHaveLength(3);
  });
  it("your kill's gold, your purchase and your docking are heard; someone else's gold is not", async () => {
    await begin(); step(view({})); heard.length = 0;
    step(view({}), [{ k: "kill", v: 4, by: 7, tm: 1, w: "light", g: 90 }]); expect(heard).toEqual([]);
    step(view({}), [{ k: "kill", v: 7, by: 0, tm: 0, w: "light", g: 90 }]); expect(heard).toEqual(["neb_gold"]);
    step(view({}), [{ k: "bought", item: "engine" }]); expect(heard[1]).toBe("neb_buy");
    step(view({ st: "flying", x: 1700 })); step(view({ st: "docked" })); step(view({ st: "docked" })); expect(heard.filter((c) => c === "neb_dock")).toHaveLength(1);
  });
  it("another ship with a better engine is drawn where that engine takes it", async () => {
    const far = async (engine: number) => {
      await begin(); const v = (x: number) => view({}, { ships: [row(0, 1500, 3000), row(7, x, 3000, 290, engine)] }); step(v(1700)); step(v(1719)); S.drawn.length = 0;
      for (let i = 0; i < 24; i++) client.frame((now += 1000 / 60)); const x = S.drawn[S.drawn.length - 1][7].x; client.destroy(); return x;
    };
    expect(await far(3)).toBeGreaterThan((await far(0)) + 1); client = null;
  });
});

describe("what is bolted on shows", () => {
  const foe = (level: number, flag = 0, fit = [0, 0, 0, 0]) => [7, 1700, 3000, 0, 0, null, level, 1, flag, 0, ...fit, 0], last = () => S.drawn[S.drawn.length - 1];
  it("parts, the gun and a welding repair bot, on every ship", async () => {
    await begin(); step(view({}, { ships: [row(0, 1500, 3000), foe(6, 4, [2, 1, 3, 1])] }));
    expect(last()[7]).toMatchObject({ fit: { engine: 2, shield: 1, bot: 3, gun: "needle" }, mend: true, hurt: 0 }); expect(last()[0]).toMatchObject({ fit: { engine: 0, shield: 0, bot: 0, gun: "base" }, mend: false });
  });
  it("a shield shimmers for a moment where a shot landed", async () => {
    await begin(); const v = () => view({}, { ships: [row(0, 1500, 3000), foe(6, 0, [0, 1, 0, 0])] }); step(v()); expect(last()[7].struck.k).toBe(1);
    step(v(), [{ k: "hit", x: 1700, y: 3012, w: "light", sh: 1 }]); expect(last()[7].struck.a).toBeCloseTo(Math.PI / 2, 1); expect(last()[7].struck.k).toBeLessThan(0.5); expect(last()[0].struck.k).toBe(1);
    now += 300; step(v()); expect(last()[7].struck.k).toBe(1); step(v(), [{ k: "hit", x: 1700, y: 3012, w: "light" }]); expect(last()[7].struck.k).toBe(1);
  });
  it("damage is told apart in six levels, and in four from a match begun on the release before", async () => {
    for (const [levels, looks] of [[6, [2, 2, 1, 1, 0, 0]], [undefined, [2, 1, 0, 0]]] as const) {
      const make = (await import("./nebula")).default; client?.destroy();
      client = make({ canvas: dom.canvas, g2: null, hud: dom.hud, send: () => {}, meId: "ann", role: "player", toast: () => {} } as any);
      const st = stat(); if (levels) expect(st.hpLevels).toBe(levels); else delete st.hpLevels;
      client.state(view(), [], st, now); await settle();
      looks.forEach((h, i) => { step(view({}, { ships: [row(0, 1500, 3000), foe(i + 1)] })); expect(last()[7].hurt, `${levels} ${i + 1}`).toBe(h); });
    }
  });
});

describe("the loading card", () => {
  it("tells of gold, the shop's key and what the station pays, of the ships, their guns and paying in", () => {
    const g = infoFor("nexin-nebula")!, all = [g.tagline, g.fun, ...g.controls].join(" ");
    for (const w of [/B opens the shop/, /engine, shield and repair bot/, /five bigger ships and a better gun for each/, /pays in what you have\. That stays paid, also when you die/, /Shells burst at your crosshair, charged guns fire when you let go, and a second click sets off a remote warhead/, /half of what you haven't spent/, /While your team holds it, it guards your ships and pays each of you extra gold/]) expect(all).toMatch(w);
    expect(g.tagline).toMatch(/^Six kinds of ship/); expect(Object.keys(full.classes)).toHaveLength(6);
  });
});

describe("the message box while you fly", () => {
  const line = (o: any) => garageLine(me({ st: "flying", shop: false, ...o }), stat());
  it("names what your gold is for, and nothing without the garage", () => {
    expect(line({ gold: 100 })).toBe("Next: Engine step 1, 200 gold"); expect(line({ gold: 260 })).toMatch(/^Engine step 1 is within reach: shop in your dock/); expect(line({ gold: 260, shop: true })).toBe("");
    expect(line({ gold: 0, parts: [1, 1, 1] })).toBe("Next: Engine step 2, 500 gold"); expect(line({ gold: 0, parts: [2, 2, 2] })).toBe("Next: Needle gun, 500 gold");
    expect(line({ parts: [3, 3, 3], up: ["scout"] })).toBe("Your ship carries everything there is"); expect(garageLine({ st: "flying" }, {})).toBe("");
  });
  it("tells a newcomer with catch-up gold to spend it before the first launch, and they can", async () => {
    await begin({ gold: 1350 }); const pen = () => words(dom.hud.all("sk-pen")[0]).replace(/\s+/g, " ");
    expect(hinted()).toBe(true); expect(pen()).toContain("Press B to shop"); expect(pen()).toContain("1350 gold to spend first");
    key("KeyB"); expect(open()).toBe(true); step(view({ gold: 1350 })); dom.dispatch(cell(0), "pointerdown", { button: 0 }); expect(sent.filter((m) => m.act)).toEqual([{ act: "buy", item: "needle" }]); expect(sent.some((m) => m.mx || m.my)).toBe(false);
    step(view({ gold: 50, up: ["scout"] })); expect(pen()).not.toContain("to spend"); expect(pen()).toContain("launches you where you aim");
  });
  it("in a narrow window the plaques drop the teams' names before a score is cut off (measured in a browser: 573 px with 4 teams, 452 with 3)", () => {
    const css = readFileSync("src/art/nebulaHud.css", "utf8"), from = (sel: string) => Number(css.match(new RegExp(`@media \\(max-width: (\\d+)px\\) \\{[^@]*${sel.replace(/[.()]/g, "\\$&")} \\.hud-res-slot\\[class\\*="hud-res-team"\\] small[^@]*display: none`))?.[1]);
    expect(from(".hud-res:has(.hud-res-gold):has(.hud-res-team3)")).toBeGreaterThanOrEqual(573 + 592); expect(from(".hud-res:has(.hud-res-gold):has(.hud-res-team2)")).toBeGreaterThanOrEqual(452 + 592); expect(from(".hud-res:has(.hud-res-team3)")).toBeGreaterThanOrEqual(477 + 592);
  });
  it("shows in the box beside the parts", async () => { await begin({ st: "flying", shop: false, gold: 100 }); expect(words(dom.hud.all("sk-pen")[0])).toContain("Next: Engine step 1"); });
});

describe("the bottom panel in narrow windows", () => {
  it("the minimap never reaches into the hull and station column", () => {
    for (let w = 760; w <= 2560; w += 7) {
      const left = w - SK_PAD - boardWidth(w) - SK_GAP - MiniMap.SIZE, middle = w / 2 + SK_CENTRE_W / 2;
      expect(left, `${w} px wide`).toBeGreaterThanOrEqual(middle + SK_GAP - 0.5);
    }
    expect(boardWidth(1280)).toBe(268); expect(boardWidth(1920)).toBe(300);
  });
});

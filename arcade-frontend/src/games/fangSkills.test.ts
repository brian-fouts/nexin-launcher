// Of Fire and Fang villager skills on the client (VS step 20): the kept view fields and who may have them, titles, bars,
// the forge's words and stock, the ghost's smith check, item 9's lines. The shared fixtures keep it equal to the server.
import { describe, expect, it } from "vitest";
import forgeFix from "./fangForge.fixture.json";
import refusals from "./fangRefusals.fixture.json";
import { takenLine, noticeLine } from "./fangKnow";
import { ABOUT, BUILD_SHOP, KINDS, PICKED_ORDERS, armLine, briefly, tightShop, buildItems, forgeStand, villageOf, type BuildingRow } from "./fangVillage";
import { shopDefLayout, tooltip } from "./shopLogic";
import { BY_HAND, Crew, FORGE_COST, FORGE_FRONT, FORGE_HINT, FORGE_ORDER, FORGE_SHOP, FORGE_YARD, FirstMeetings, SKILLS, SMITH_FIRST, LAMP_BURN, choiceLine, crewPanel, firstTitle, firstTitleLine, forgeAt, forgeItems,
  forgeRow, freeLine, freeTile, lampWood, smithLine, smithTrouble, titleCount, titleIndex, titleText, type FirstTitle } from "./fangSkills";

const full = { sk: [7, 0b000001001, 34, 12, 9, 0b100000000, 81], ti: [7, 4, 9, 19], bh: [9], fo: [2, 1, 0, 2, 0, 2, 2, 40, 7] };
const forge = (x = 300, y = 200, o: Partial<BuildingRow> = {}): BuildingRow => ({ bid: 5, kind: "forge", x0: x - 2, y0: y - 2, x1: x + 2, y1: y + 2, stone: false, stage: 3, hp: 100, f: 0, ...o });

it("no text calls anybody a smith: any villager works the forge (owner 2026-12-26)", () => {
  for (const t of [FORGE_HINT, FORGE_FRONT, FORGE_YARD, SMITH_FIRST, ABOUT.forge, ...PICKED_ORDERS.map((o) => o.desc), smithLine({ n: "Anna", o: "Ben" })!]) expect(t).not.toMatch(/\bsmith\b/i);
});

describe("the kept fields (humans only)", () => {
  it("skills by mask, titles, jobs by hand and the forge; each keeps its last until it comes again", () => {
    const c = new Crew();
    c.take(full, true);
    expect(c.skills.get(7)).toEqual([34, 0, 0, 12, 0, 0, 0, 0, 0]);
    expect(c.skills.get(9)![8]).toBe(81);
    expect([...c.titles]).toEqual([[7, 4], [9, 19]]);
    expect(c.forge).toEqual({ make: "axe", rack: { bow: 1, sword: 0, axe: 2, pike: 0 }, cap: 2, begun: "axe", pct: 40, smith: 7 });
    c.take({}, true);
    expect([c.skills.size, c.titles.size, c.byHand.size, !!c.forge]).toEqual([2, 2, 1, true]);
    c.take({ bh: [], fo: [0, 0, 0, 0, 0, 2, -1, 0, 0] }, true);
    expect([c.byHand.size, c.forge!.begun, c.titles.size]).toEqual([0, null, 2]);
  });
  it("a vampire or a watcher keeps nothing, even when fed a human's view, and loses what it had", () => {
    const c = new Crew();
    c.take(full, false);
    expect([c.skills.size, c.titles.size, c.byHand.size, c.forge]).toEqual([0, 0, 0, null]);
    c.take(full, true); c.take(full, false);
    expect([c.skills.size, c.titles.size, c.byHand.size, c.forge]).toEqual([0, 0, 0, null]);
  });
  it("skills, weapons and costs are the server's", () => {
    expect([...SKILLS]).toEqual(forgeFix.skills);
    expect([...FORGE_ORDER]).toEqual(forgeFix.weapons);
    expect(FORGE_COST).toEqual(forgeFix.make);
    expect(KINDS).toEqual(forgeFix.kinds);
    for (let f = 0; f < 4; f++) { const s = forgeStand(0, 0, f), w = forgeFix.stand[f]; expect(s.x).toBeCloseTo(w[0], 2); expect(s.y).toBeCloseTo(w[1], 2); expect((s.a + 360) % 360).toBeCloseTo(w[2], 0); }
  });
});

describe("titles and bars", () => {
  it("codes 1-9 and 11-19, nothing else", () => {
    expect([1, 9, 11, 19].map(titleIndex)).toEqual([0, 8, 9, 17]);
    expect([0, 10, 20, -1, 2.5].map((c) => titleText(c))).toEqual(["", "", "", "", ""]);
    expect([titleText(4), titleText(14)]).toEqual(["Carpenter", "Master Carpenter"]);
  });
  it("one villager: title and bars, highest first, none at 0, five at most; several: the titles counted", () => {
    const c = new Crew();
    c.take({ sk: [7, 511, 5, 10, 15, 20, 25, 30, 35, 40, 45], ti: [7, 9, 8, 4, 9, 4], bh: [7] }, true);
    const p = crewPanel(new Set([7]), c)!;
    expect([p.title, p.byHand, p.count]).toEqual(["Pike fighter", true, null]);
    expect(p.bars!.map((b) => [b.label, b.pct])).toEqual([["Pike", 45], ["Axe", 40], ["Sword", 35], ["Bow", 30], ["Blacksmith", 25]]);
    expect(crewPanel(new Set([1]), c)).toEqual({ title: null, bars: [], count: null, byHand: false });
    expect(crewPanel(new Set([7, 8, 9]), c)!.count).toBe("2 Carpenters, 1 Pike fighter");
    expect(titleCount([1, 2], c.titles)).toBeNull();
    expect(crewPanel(new Set(), c)).toBeNull();
  });
  it("losses name the trade; without a code the lines are as before", () => {
    expect(noticeLine({ k: "missing", n: "Anna", c: 4 } as any)?.text ?? noticeLine({ k: "missing", n: "Anna", c: 4 } as any)).toMatch(/Anna the carpenter hasn't come back/);
    expect(JSON.stringify(noticeLine({ k: "missing", n: "Anna" } as any))).not.toContain(" the ");
    expect(typeof takenLine).toBe("function");
  });
});

describe("Free", () => {
  it("counts who the server says it frees; dim at none", () => {
    expect(freeTile(new Set([1, 2, 3]), new Set([2, 3, 9]))).toEqual({ n: 2, cost: "2", dim: false });
    expect(freeTile(new Set([1]), new Set())).toEqual({ n: 0, cost: "", dim: true });
    expect(freeLine(1)).toContain("1 villager"); expect(freeLine(0)).toContain("Nobody");
    const c = new Crew(); c.take({ me: { fr: [2, 3] } }, true); c.take({ bh: [1], me: {} }, true); expect([...c.frees]).toEqual([2, 3]); // kept between its beats
    c.take({ me: { fr: [] } }, true); expect(c.frees.size).toBe(0); c.take({ me: { fr: [2] } }, true); c.take({ me: { fr: [2] } }, false); expect(c.frees.size).toBe(0);
    expect(BY_HAND).toContain("Free");
  });
});

describe("the forge", () => {
  const st = { cost: { forge: forgeFix.cost }, arms: { bow: { wood: 20 }, sword: { wood: 10, stone: 5 }, axe: { wood: 10, stone: 5 }, pike: { wood: 20 } } } as any;
  it("is the last Build tile (0), with its price; short of stone it says so", () => {
    expect(BUILD_SHOP.items.at(-1)).toMatchObject({ key: "forge", hot: "0" });
    const poor = buildItems(st, villageOf([100, 4, 0, 0, 5, 20, 0, 0, 5])!).find((i) => i.key === "forge")!;
    expect(poor.about).toBe("Pick a villager: weapons for less, faster with practice. Within 12 m of the centre: weapons 25% faster. Keep the front clear (R turns it).");
    expect(poor.about).toContain(`Within ${forgeFix.near[0]} m of the centre: weapons ${(forgeFix.near[1] - 1) * 100}% faster.`); // LS-R16: the server's numbers
    const phone = briefly([poor])[0]; expect(phone).toEqual({ ...poor, about: "Weapons cost less; 25% faster near the centre." });
    expect(phone.about).toContain(`${(forgeFix.near[1] - 1) * 100}% faster near the centre`); // the server's number, before it is placed
    const px = [...phone.about!].reduce((w, c) => w + 12 * (/[ijlt.,;:' f]/.test(c) ? 0.28 : /[mwMW%]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.72 : 0.56), 0); // 12 px sans, no letter narrower than Arial's
    expect(px * 1.05).toBeLessThanOrEqual(360 - 68); // one whole line at 360 wide: the popover's frame and the tooltip's own padding take 68
    expect(ABOUT.forge.length).toBeLessThanOrEqual(142); // cut on the page at 1280 x 800 from the 144th letter (step 39's shots)
    const full = shopDefLayout(BUILD_SHOP, 1280, 550).width, side = shopDefLayout(BUILD_SHOP, 844, 230).width; // the play view at 1280 x 800, and a phone's sideways
    expect([tightShop(0), tightShop(full), tightShop(side)]).toEqual([false, false, true]);
    expect(poor.poor).toBe(true); expect(poor.price).toMatch(/25.*10/);
    expect(JSON.stringify(poor)).toMatch(/6 stone|stone/);
  });
  it("arming from the rack: the tile says how many lie ready and is never short; the line names no price", () => {
    const rack = { bow: 0, sword: 0, axe: 2, pike: 0 }, items = buildItems(st, villageOf([0, 0, 0, 0, 5, 20, 0, 0, 5])!, null, rack);
    expect(items.find((i) => i.key === "arm-axe")).toMatchObject({ mark: "2 ready", poor: false });
    expect(items.find((i) => i.key === "arm-bow")!.poor).toBe(true);
    expect(armLine({ k: "arm", n: "Anna", w: "axe", r: 1 } as any)).toMatch(/rack/);
  });
  it("its popover: four weapons, how many ready, the choice marked, no key of their own", () => {
    const c = new Crew(); c.take(full, true);
    const t = forgeItems(c.forge, villageOf([100, 100, 0, 0, 5, 20, 0, 0, 5]));
    expect(t.map((i) => [i.key, i.badge, i.mark])).toEqual([["arm-bow", "1 ready", ""], ["arm-sword", "0 ready", ""], ["arm-axe", "2 ready", "making"], ["arm-pike", "0 ready", ""]]);
    expect(tooltip(t[2], 0).lines[0]).toBe("Making this: 4 wood + 2 stone. The next: too little");
    expect(FORGE_SHOP.items.some((i) => "hot" in i)).toBe(false);
    expect(forgeRow(c.forge!)).toEqual(["Forge: axe 40%", "ready: 1 bow, 2 axes"]);
    expect(forgeRow({ ...c.forge!, begun: null, smith: 0 })[0]).toBe("Forge: nobody works it"); // no villager is "the smith" (owner 2026-12-26)
  });
  it("a new choice while another weapon is on the anvil: that one stays 'making', the chosen one says 'next' and its price; the panel and the line agree", () => {
    const f = { make: "sword", rack: { bow: 0, sword: 0, axe: 0, pike: 0 }, cap: 2, begun: "bow", pct: 40, smith: 7 } as const, v = villageOf([0, 0, 100, 100, 5, 20, 0, 0, 5]);
    const t = forgeItems(f, v), tip = (i: number, items = t) => tooltip(items[i], 0).lines;
    expect(t.map((i) => i.mark)).toEqual(["making", "next", "", ""]); expect(t.map((i) => !!i.held)).toEqual([false, true, false, false]);
    expect(tip(1)[0]).toBe("Next: 4 wood + 2 stone"); expect(tip(0).at(-1)).toMatch(/On the anvil/);
    expect(forgeRow(f)[0]).toBe("Forge: bow 40%"); expect(choiceLine("sword", "bow")).toBe("The forge makes swords from the next one on."); expect(choiceLine("bow", "bow")).toBe("The forge goes on making bows.");
    expect(forgeItems({ ...f, make: "bow" }, v).map((i) => i.mark)).toEqual(["making", "", "", ""]);
    expect(forgeItems({ ...f, begun: null }, v).map((i) => i.mark)).toEqual(["", "next", "", ""]); // at rest
  });
  it("no price looks payable while the smith refuses it: short stock, or wood kept for tonight's lights; the choice stays open", () => {
    const f = { make: "bow", rack: { bow: 0, sword: 0, axe: 0, pike: 0 }, cap: 2, begun: null, pct: 0, smith: 7 } as const, at = (wood: number, stone: number, lamps: number) => forgeItems(f, villageOf([0, 0, wood, stone, 5, 20, 0, 0, 5]), lamps);
    const lamps = at(20, 9, 14); // 6 wood beyond the lights: a sword, no bow
    expect(lamps.map((i) => i.poor)).toEqual([true, false, false, true]); expect(tooltip(lamps[0], 0)).toMatchObject({ can: false, lines: ["Next: 8 wood, wood kept for the lights", expect.any(String)] });
    expect(tooltip(lamps[3], 0)).toMatchObject({ can: false }); expect(tooltip(lamps[3], 0).lines.at(-1)).toBe("Now: wood kept for the lights. Click: make this next");
    expect(at(3, 1, 0)[1]).toMatchObject({ poor: true, fullText: "Now: not enough wood and stone. Click: make this next" }); expect(at(22, 9, 14).every((i) => !i.poor)).toBe(true);
    expect(LAMP_BURN).toEqual(forgeFix.burn);
    const light = (kind: string, o = {}) => ({ ...forge(), kind, ...o }) as BuildingRow;
    const rows = [light("torch"), light("brazier"), light("brazier", { hp: 0 }), light("torch", { stage: 1 }), forge()];
    expect(lampWood(rows, "day")).toBe(10); expect(lampWood(rows, "dusk")).toBe(0); expect(lampWood(rows, "night")).toBe(0); // paid at dusk
  });
  it("the Build popover's phone texts: the Arm heading in one line, where it is done in the tooltip; the forge saves stone too", () => {
    expect(BUILD_SHOP.groups![0].title).toBe("Arm your newest follower"); expect(ABOUT.forge).not.toMatch(/less wood/); expect(ABOUT.forge).toMatch(/weapons for less,/);
    const arm = buildItems(st, villageOf([0, 0, 99, 99, 5, 20, 0, 0, 5])!).find((i) => i.key === "arm-axe")!; expect(tooltip(arm, 0).lines.at(-1)).toMatch(/follower.*storehouse/);
  });
  it("a click on a finished forge finds it, on a site or rubble not", () => {
    expect(forgeAt([forge()], 301, 201)).toBe(5); expect(forgeAt([forge()], 306, 200)).toBeNull();
    expect(forgeAt([forge(300, 200, { stage: 1 })], 300, 200)).toBeNull(); expect(forgeAt([forge(300, 200, { hp: 0 })], 300, 200)).toBeNull();
  });
  it("the ghost: the smith's spot must be open, nothing may be built on one; the server's words", () => {
    expect([FORGE_FRONT, FORGE_YARD]).toEqual([(refusals as any).forge_front, (refusals as any).forge_yard]);
    const map = { cell: 2, play: [0, 0, 600, 600] }, at = (x: number, y: number, r = 2) => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
    expect(smithTrouble("forge", at(300, 200), 0, [], map)).toBeNull();
    const wall: BuildingRow = { ...forge(300, 196), bid: 6, kind: "wall", y0: 196, y1: 198 }; // on the south side
    expect(smithTrouble("forge", at(300, 200), 0, [wall], map)).toBe(FORGE_FRONT);
    expect(smithTrouble("forge", at(300, 200), 2, [wall], map)).toBeNull(); // turned round
    expect(smithTrouble("forge", at(300, 200), 0, [], { ...map, occluders: [at(301, 197, 1)] })).toBe(FORGE_FRONT);
    expect(smithTrouble("forge", at(300, 200), 0, [], { ...map, trees: [[301, 197, 1]] })).toBe(FORGE_FRONT);
    expect(smithTrouble("wall", at(300, 197, 1), 0, [forge()], map)).toBe(FORGE_YARD);
    expect(smithTrouble("wall", at(300, 206, 1), 0, [forge()], map)).toBeNull();
  });
  it("fx smith names both; without an old smith no line", () => {
    expect(smithLine({ n: "Anna", o: "Ben" })).toBe("Anna takes the forge from Ben.");
    expect(smithLine({ n: "Anna" })).toBeNull();
  });
});

describe("item 9: each line once, never two within 20 s", () => {
  const T1 = { n: "Anna", c: 1 };
  const base = { title: null as FirstTitle | null, day: 2, phase: "day", sinceDawn: 0, f: 1, forges: 0, sites: 0, smith: false, wood: 100, stone: 100 };
  /** Runs seconds of play at 10 Hz; the line given is shown. */
  const run = (m: FirstMeetings, h: typeof base, s: number, other: string | null = null) => {
    const out: string[] = []; let shown: string | null = other;
    for (let i = 0; i < s * 10; i++) { const l = m.tick({ ...h, sinceDawn: h.sinceDawn + i / 10 }, shown, 100); shown = l ?? other; if (l && out.at(-1) !== l) out.push(l); }
    return out;
  };
  it("the first title, the forge's hint on day 2, the smith's order: once each", () => {
    const m = new FirstMeetings();
    expect(run(m, { ...base, title: T1 }, 200)).toEqual([firstTitleLine(T1), FORGE_HINT]);
    expect(run(m, { ...base, title: T1, forges: 1 }, 100)).toEqual([SMITH_FIRST]);
    expect(run(m, { ...base, title: { n: "Ben", c: 2 }, forges: 1 }, 300)).toEqual([]);
  });
  it("the first title names the villager; a broken event is none", () => {
    expect(firstTitleLine(T1)).toBe("Anna is a lumberjack now. The longer one job, the faster."); expect(firstTitleLine({ n: "Ben", c: 8 })).toMatch(/^Ben is an axe/);
    expect(firstTitle({ n: "Anna", c: 1 })).toEqual(T1); for (const e of [{}, { n: "Anna" }, { n: "", c: 1 }, { n: "Anna", c: 99 }, { n: 4, c: 1 }]) expect(firstTitle(e)).toBeNull();
  });
  it("20 s between two of them, and the forge's waits for 20 s without anything new said", () => {
    const m = new FirstMeetings();
    let t = 0, shown: string | null = null; const at: Record<string, number> = {}, ends: Record<string, number> = {};
    for (; t < 1000; t++) { const l = m.tick({ ...base, title: T1, forges: 1, sinceDawn: t / 10 }, shown, 100); if (l) { at[l] ??= t / 10; ends[l] = t / 10; } shown = l; }
    expect(at[SMITH_FIRST] - ends[firstTitleLine(T1)]).toBeGreaterThanOrEqual(20);
  });
  it("not without the price in the stores, on day 1, at night, or with a forge begun", () => {
    for (const o of [{ wood: 10 }, { stone: 0 }, { day: 1 }, { phase: "night" }, { sites: 1 }]) expect(run(new FirstMeetings(), { ...base, ...o }, 150)).toEqual([]);
  });
  it("a village that already has a smith needs no order line", () => {
    expect(run(new FirstMeetings(), { ...base, forges: 1, smith: true }, 100)).toEqual([]);
  });
  it("fits the hint slot of a phone", () => { for (const l of [FORGE_HINT, SMITH_FIRST, firstTitleLine(T1), firstTitleLine({ n: "Margaretha", c: 18 })]) expect(l.length).toBeLessThanOrEqual(80); });
});

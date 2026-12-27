// Play area stays clear (owner 2026-12-13): Of Fire and Fang's clock and health land in the top bar (.hud-top), its
// night/dawn line in the top bar's message slot, its loading and hero-model wait in the bottom panel's status box;
// nothing is added to the stage over the 3D view.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FangHud, burnLine, dragHint, dragKey, dragStatus, narrowStatus, noKeys, ACT_ICON_BOX, vampireInfo, plateOf, vampireRows } from "./fangHud";
import { ACT_KEYS } from "./fangLogic";
import { bellLine, noticeLine, reportLine } from "./fangKnow";
import { selectionHtml } from "./hudLogic";
import { buildHint } from "./fangBuildMode";
import { DAY_S } from "./fangSun";
import { STOCK_ICON, STOCK_KEYS, villageOf } from "./fangVillage";
import { controlLine, dayTwoHint, enchantLine, vampireHint } from "./fangCreatures";
import { COVER_TIP } from "./fangTeach";
import { ACT_FRAME, EYE_ICON, FANG_ICON, ORDER_ICON, PHASE_FRAME, VAMPIRE_ICON, bloodTube, compassGlyph, xpPips } from "./fangIcons";

describe("Of Fire and Fang's HUD slots", () => {
  let dom: MiniDom, hud: any, clock: number;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  beforeEach(async () => {
    dom = miniDom();
    clock = 1000;
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => clock });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("first 10 minutes: the teaching lines (goal, torchlight, arrow, dusk, coach) land in the bottom panel's hint slot", async () => {
    const { torchLine, shotLine, duskLine, NIGHT1_TIP } = await import("./fangTeach");
    const ui = new FangHud(hud);
    for (const line of [torchLine(2), shotLine(8, "north"), duskLine(DAY_S - 50, "normal", 1, { hp: 90, max: 105 })!, NIGHT1_TIP, "Starved: 0 blood at dawn."]) {
      ui.hint(line);
      const el = dom.hud.all("hud-hint")[0];
      expect(el.textContent).toBe(line);
      expect(within(el, "hud-bottom")).toBe(true);
    }
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("UD1: a death that empties the forge or the plan is said in the hint slot, without the key on a phone held upright", async () => {
    const { emptyLine } = await import("./fangPlan");
    const { HintSlot } = await import("./fangHintSlot");
    const ui = new FangHud(hud), slot = new HintSlot();
    slot.post("news", emptyLine({ w: "plan" })!, 0);
    ui.hint(slot.pick(1)!.text);
    const el = dom.hud.all("hud-hint")[0];
    expect(el.textContent).toBe("Nobody builds the plan now. Any villager can (P).");
    expect(within(el, "hud-bottom")).toBe(true);
    const upright = new FangHud(Object.create(hud, { bar: { value: { narrow: true } } }));
    upright.hint(emptyLine({ w: "plan" })!);
    expect(el.textContent).toBe("Nobody builds the plan now. Any villager can.");
    upright.hint(emptyLine({ w: "forge" })!);
    expect(el.textContent).toBe("The forge stands idle. Any villager can work it.");
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("N16: the drag lines go in the status box and the hint slot, never over the view", () => {
    const ui = new FangHud(hud);
    const v = { side: 1, hp: 80, max: 105, alive: true, act: "drag", drag: [7, 12] as [number, number] };
    ui.status("ready", "ready", v, ["Humans", "Vampires"]);
    expect(within(dom.hud.all("cmdbar-status")[0], "hud-bottom")).toBe(true);
    expect((hud.bar as any).statusHtml).toContain("Dragging: H cover, V drop");
    ui.hint(dragHint(v));
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toBe("Drag it further (3 m)");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("the clock and your health are top-bar counters; the night line is the top bar's message", () => {
    const ui = new FangHud(hud);
    ui.top(DAY_S + 1, "normal", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    ui.phase("night", 0);
    const clockEl = dom.hud.all("hud-res-clock")[0];
    expect(clockEl.children.map((c) => c.textContent).join(" ")).toContain("Night 3:59");
    expect(within(clockEl, "hud-top")).toBe(true);
    expect(within(dom.hud.all("hud-res-hp")[0], "hud-top")).toBe(true);
    hud.fit(); // the message line shows on the next frame
    const text = dom.hud.all("hud-msg-text")[0];
    expect(within(text, "hud-top")).toBe(true);
    expect(text.textContent).toContain("Night: stay in the light");
    ui.phase("dawn", 0); // day 2 morning: the night line goes at once (verifier 6a)
    hud.fit();
    const dawn = dom.hud.all("hud-msg-text")[0];
    expect(within(dawn, "hud-top")).toBe(true);
    expect(dawn.textContent).toContain("Dawn");
    expect(dawn.textContent).not.toContain("Night");
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("loading and the hero-model wait go to the bottom panel's status box, written only on change", () => {
    const ui = new FangHud(hud);
    const spy = vi.spyOn(hud, "select");
    ui.status("loading", "loading", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    ui.status("loading", "loading", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(within(dom.hud.all("cmdbar-status")[0], "hud-bottom")).toBe(true);
    expect((hud.bar as any).statusHtml).toContain("Loading Fang Vale");
    ui.status("ready", "missing", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    expect((hud.bar as any).statusHtml).toContain("hero");
    ui.status("ready", "missing", { side: 1, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    expect((hud.bar as any).statusHtml).toContain("Vampires");
  });

  it("step 6a: the vampire's shade, hidden and shade-ends warning land in the bottom panel's status box, nothing over the view", () => {
    const ui = new FangHud(hud);
    const spy = vi.spyOn(hud, "select");
    const teams = ["Humans", "Vampires"];
    const v = { side: 1, hp: 80, max: 80, alive: true, level: 2, light: 0.15, seen_by: null };
    ui.status("ready", "ready", { ...v, shade: true, hidden: true }, teams);
    expect(within(dom.hud.all("cmdbar-status")[0], "hud-bottom")).toBe(true);
    let html = (hud.bar as any).statusHtml as string;
    expect(html).toContain("In shade"); expect(html).toContain("Hidden");
    ui.status("ready", "ready", { ...v, shade: false, hidden: false, light: 1 }, teams);
    html = (hud.bar as any).statusHtml;
    expect(html).toContain("In the sun"); expect(html).toContain("In the light: not seen yet");
    ui.status("ready", "ready", { ...v, shade: null, hidden: false, light: 1, seen_by: "light" }, teams);
    expect((hud.bar as any).statusHtml).toContain('<b>Seen (in the light)</b></div>'); // first 10 minutes item 2
    ui.status("ready", "ready", { ...v, shade: true, hidden: false, seen_by: "touch" }, teams);
    expect((hud.bar as any).statusHtml).toContain("touched or struck");
    // SH5: the countdown, whole seconds, written once a second (not every tick)
    const calls = spy.mock.calls.length;
    ui.status("ready", "ready", { ...v, shade: true, hidden: true, shade_end: 7.4 }, teams);
    ui.status("ready", "ready", { ...v, shade: true, hidden: true, shade_end: 7.1 }, teams);
    expect(spy.mock.calls.length).toBe(calls + 1);
    expect((hud.bar as any).statusHtml).toContain("The sun is coming: get to shade (8 s)");
    ui.status("ready", "ready", { ...v, shade: true, hidden: true, shade_end: 1.6 }, teams);
    expect((hud.bar as any).statusHtml).toContain("The sun is coming: get to shade (2 s)");
    ui.status("ready", "ready", { ...v, shade: null, hidden: true }, teams);
    expect((hud.bar as any).statusHtml).toContain("Night: no sun");
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
    // humans never get the vampire rows
    ui.status("ready", "ready", { side: 0, hp: 80, max: 80, alive: true }, teams);
    expect((hud.bar as any).statusHtml).not.toContain("In shade");
  });

  it("step 5: food, water, wood, stone are top-bar counters (humans only); hints and notes land in the HUD slots", () => {
    const ui = new FangHud(hud);
    const v = villageOf([12, 34, 56, 7, 8, 20, 0, 0, 9]);
    ui.top(100, "normal", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"], v);
    for (const k of ["food", "water", "fang-wood", "fang-stone"]) {
      const el = dom.hud.all(`hud-res-${k}`)[0];
      expect(el, k).toBeTruthy();
      expect(within(el, "hud-top")).toBe(true);
    }
    expect(dom.hud.all("hud-res-food")[0].children.map((c) => c.textContent).join(" ")).toContain("12");
    ui.hint("Day 1: send workers to the river (G by the water): 4/18 water for dawn");
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toContain("river");
    expect(within(hint, "hud-bottom")).toBe(true); // the bottom panel's hint slot, never over the view
    ui.hint("E: enchant the bear for 25 blood, 90% if you stand still 3 s"); // step 8: the N7 odds line
    expect(dom.hud.all("hud-hint")[0].textContent).toContain("90%");
    expect(within(dom.hud.all("hud-hint")[0], "hud-bottom")).toBe(true);
    ui.note("2 lights dark tonight: not enough wood", "warn", "burn");
    hud.fit();
    const text = dom.hud.all("hud-msg-text")[0];
    expect(text.textContent).toContain("dark tonight");
    expect(within(text, "hud-top")).toBe(true);
    ui.status("ready", "ready", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"], v, "Watchtower");
    expect((hud.bar as any).statusHtml).toContain("Placing: Watchtower");
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
    ui.top(100, "normal", { side: 1, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"], v); // vampires: no village stock
  });

  it("step 6c: the follower count lands in the status slot, no-follower in the hint slot (step 7), the dusk warning in the hint slot", () => {
    const ui = new FangHud(hud);
    const v = villageOf([12, 34, 56, 7, 8, 20, 0, 0, 9]);
    ui.status("ready", "ready", { side: 0, hp: 80, max: 80, alive: true, fol: 3 }, ["Humans", "Vampires"], v, null);
    expect((hud.bar as any).statusHtml).toContain("Following you");
    expect((hud.bar as any).statusHtml).toContain(">3<");
    ui.hint(ui.answer({ k: "noorder", why: "No one is following you: F near a villager" }));
    expect(dom.hud.all("hud-hint")[0].textContent).toContain("No one is following you");
    expect(within(dom.hud.all("hud-hint")[0], "hud-bottom")).toBe(true);
    const t = ui.dark({ k: "dark", n: 2 });
    expect(t).toBe("2 of your followers are outside the light");
    ui.hint(buildHint(t, null, null));
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toBe("2 of your followers are outside the light");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("step 11 item 7: the night-sent count and the dawn night summary land in the bottom panel's hint slot, never over the view", () => {
    const ui = new FangHud(hud);
    const t = ui.dark({ k: "dark", n: 0, o: 2 });
    expect(t).toBe("2 sent out at night are outside the light");
    ui.hint(buildHint(t, null, null));
    let hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toBe("2 sent out at night are outside the light");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(ui.dark({ k: "dark", n: 0, o: 0 })).toBeNull();
    const sum = ui.nightSummary({ k: "nightsum", lines: ["2 sent to the quarry at night were killed", "bear broke the east wall at night (wood)", 5] },
      "Last night: 2 villagers lost, 2 at the quarry");
    expect(sum).toBe("Last night: 2 villagers lost, 2 at the quarry. 2 sent to the quarry at night were killed. Bear broke the east wall at night (wood)");
    expect(ui.nightSummary({ k: "nightsum", lines: ["bear lost at the south wall"] })).toBe("Bear lost at the south wall");
    expect(ui.nightSummary({ k: "nightsum", lines: ["2 walls were damaged", "3 to repair, nobody on it. Pick a villager, Repair (V)."] }, "Last night: 1 villager lost, 1 at the quarry"))
      .toBe("3 to repair, nobody on it. Pick a villager, Repair (V). Last night: 1 villager lost, 1 at the quarry. 2 walls were damaged"); // what to do first
    expect(ui.nightSummary({ k: "nightsum", lines: "x" })).toBeNull();
    expect(ui.nightSummary({ k: "other", lines: ["a"] })).toBeNull();
    ui.hint(sum, { tone: "danger" });
    hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toContain("Bear broke the east wall at night (wood)");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && /wall|night/i.test(c.textContent ?? "")).length).toBe(0);
  });

  it("step 6b: while a piece is picked the turn keys land in the bottom panel's hint slot, never over the view", () => {
    const ui = new FangHud(hud);
    ui.hint(buildHint(null, "wall", null));
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toBe("R / wheel: turn, Esc: drop");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && /hint|turn/i.test(c.textContent ?? "")).length).toBe(0);
  });
  it("verifier 5-local #3/#4 + step 7: a refused placement's reason and an idle T / G both land in the hint slot", () => {
    const ui = new FangHud(hud);
    const t = ui.answer({ k: "refused", why: "Blocked: pick open ground" });
    expect(t).toBe("Can't build there: Blocked: pick open ground");
    ui.hint(t);
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toContain("pick open ground");
    expect(within(hint, "hud-bottom")).toBe(true);
    ui.hint(ui.answer({ k: "noorder", why: "No herd near here to hunt" }));
    expect(dom.hud.all("hud-hint")[0].textContent).toBe("No herd near here to hunt");
    expect(within(dom.hud.all("hud-hint")[0], "hud-bottom")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("DM14: no emoji in any Fang HUD text; the clock and health are bone SVGs, the clock takes the baked disc once in", async () => {
    const emoji = /\p{Extended_Pictographic}/u;
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    for (const f of ["fang.ts", "fangHud.ts", "fangVillage.ts", "fangLogic.ts", "fangIcons.ts"]) // every Fang HUD string
      expect(emoji.test(readFileSync(new URL(`./${f}`, import.meta.url), "utf8")), f).toBe(false);
    for (const [k, svg] of Object.entries(FANG_ICON)) {
      expect(svg, k).toMatch(/^<svg viewBox="0 0 18 18" width="18" height="18"/);
      expect(svg, k).toContain('fill="#e4dac4" opacity=".9"'); // one colour: bone at 90%
    }
    for (const k of ["build", "follow", "gather", "hunt", "hold", "ring", "burn"]) expect(ORDER_ICON[k], k).toMatch(/^<svg/);
    const ui = new FangHud(hud);
    const v = villageOf([12, 34, 56, 7, 8, 20, 0, 0, 9]);
    ui.top(100, "normal", { side: 0, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"], v);
    const clock = dom.hud.all("hud-res-clock")[0].children[0], hp = dom.hud.all("hud-res-hp")[0].children[0];
    expect(clock.innerHTML).toBe(FANG_ICON.sun);
    expect(hp.innerHTML).toBe(FANG_ICON.shield);
    expect(within(clock, "hud-top")).toBe(true);
    const text = (n: MiniEl): string => n.textContent + n.children.map(text).join("");
    expect(emoji.test(text(dom.hud))).toBe(false);
    ui.top(DAY_S + 1, "normal", { side: 1, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    expect(dom.hud.all("hud-res-clock")[0].children[0].innerHTML).toBe(FANG_ICON.moon);
    expect(dom.hud.all("hud-res-hp")[0].children[0].innerHTML).toBe(FANG_ICON.blood);
    // the artist's phase-sun / phase-moon frames, wired by name: the disc replaces the SVG
    ui.atlas = { image: "/sprites/x.png", width: 64, height: 32, frames: { [PHASE_FRAME.day]: { x: 0, y: 0, w: 32, h: 32 }, [PHASE_FRAME.night]: { x: 32, y: 0, w: 32, h: 32 } } } as any;
    ui.top(DAY_S + 1, "normal", { side: 1, hp: 80, max: 80, alive: true }, ["Humans", "Vampires"]);
    const disc = dom.hud.all("hud-res-clock")[0].children[0];
    expect(disc.classList.contains("sprite")).toBe(true);
    expect(disc.style.backgroundImage).toContain("/sprites/x.png");
  });

  it("artist swap (c): the stock counters show the Build atlas's frames in the top bar, never emoji", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const fs = await import("node:fs");
    const atlas = JSON.parse(fs.readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/shop.json", import.meta.url), "utf8"));
    for (const k of STOCK_KEYS) expect(atlas.frames[k], k).toBeTruthy();
    const ui = new FangHud(hud);
    const v = villageOf([12, 34, 56, 7, 8, 20, 0, 0, 9]);
    const me = { side: 0, hp: 80, max: 80, alive: true };
    ui.top(100, "normal", me, ["Humans", "Vampires"], v);
    const emoji = /\p{Extended_Pictographic}/u;
    for (const k of STOCK_KEYS) expect(emoji.test(dom.hud.all(`hud-res-${k}`)[0].children[0].textContent), k).toBe(false); // no icon yet, no emoji
    ui.atlas = { ...atlas, image: "/sprites/of-fire-and-fang-build/" + atlas.image };
    ui.top(100, "normal", me, ["Humans", "Vampires"], v);
    for (const k of STOCK_KEYS) {
      const el = dom.hud.all(`hud-res-${k}`)[0], ic = el.children[0];
      expect(within(el, "hud-top"), k).toBe(true);
      expect(ic.classList.contains("sprite"), k).toBe(true);
      expect(ic.style.backgroundImage, k).toContain("of-fire-and-fang-build/shop-");
      const f = atlas.frames[k], s = STOCK_ICON / Math.max(f.w, f.h);
      expect(ic.style.backgroundPosition, k).toBe(`${-f.x * s}px ${-f.y * s}px`);
      expect(emoji.test(ic.textContent), k).toBe(false);
    }
  });

  it("step 6: the blood meter and the level with XP pips are top-bar counters; the sun warning lands in the status slot", () => {
    const ui = new FangHud(hud);
    const teams = ["Humans", "Vampires"];
    const v = { side: 1, hp: 60, max: 120, alive: true, level: 4, xp: 1, xp_need: 2, shade: false, sun_t: 1.84, hidden: false };
    const stage = dom.stage.children.length;
    ui.top(100, "normal", v, teams);
    const hp = dom.hud.all("hud-res-hp")[0], lv = dom.hud.all("hud-res-level")[0];
    expect(within(hp, "hud-top") && within(lv, "hud-top")).toBe(true);
    expect(hp.children[0].innerHTML).toBe(bloodTube(0.5));
    expect(hp.children[1].textContent).toBe("60/120");
    expect(lv.children[0].innerHTML).toBe(xpPips(1, 2));
    expect(lv.children[1].textContent).toBe("L4");
    ui.status("ready", "ready", v, teams);
    expect(within(dom.hud.all("cmdbar-status")[0], "hud-bottom")).toBe(true);
    expect((hud.bar as any).statusHtml).toContain("Burning 1.8 s");
    ui.status("ready", "ready", { ...v, shade: true, starving: true }, teams);
    expect((hud.bar as any).statusHtml).toContain("Starving");
    expect(dom.stage.children.length).toBe(stage); // nothing over the 3D view
  });

  it("step 6: fed, kill hidden, level and the nest bearing land in the bottom panel's info slot", () => {
    const ui = new FangHud(hud);
    const me = { side: 1, hp: 60, max: 120, alive: true, level: 4, nest: [217, 265, "Hollow"] as [number, number, string] };
    const stage = dom.stage.children.length;
    ui.info(vampireInfo({ k: "fed", g: 60, h: 1, lv: 4 }, me, 3));
    const slot = dom.hud.all("hud-hint")[0];
    expect(slot.textContent).toBe("Fed on a townsperson: +60 blood. Level 4");
    expect(within(slot, "hud-bottom")).toBe(true);
    ui.info(vampireInfo({ k: "hidden" }, me, 4));
    expect(slot.textContent).toBe("Kill hidden: no trace left");
    ui.info(vampireInfo({ k: "nest", n: "Hollow" }, me, 4, 175, 223));
    expect(slot.textContent).toBe("Nest: the Hollow, 59 m NE");
    expect(vampireInfo({ k: "fed", g: 30, h: 0, lv: 4 }, me, 4)).toBe("Fed on an animal: +30 blood");
    expect(dom.stage.children.length).toBe(stage);
  });

  it("step 6: burnLine needs the sun now; the vampire icons are bone SVGs, never emoji", () => {
    expect(burnLine({ side: 1, hp: 1, max: 1, alive: true, shade: true, sun_t: 1.2 })).toBe(null);
    expect(burnLine({ side: 1, hp: 1, max: 1, alive: true, shade: null })).toBe(null);
    const emoji = /\p{Extended_Pictographic}/u;
    for (const [k, svg] of Object.entries(VAMPIRE_ICON)) {
      expect(svg.startsWith("<svg"), k).toBe(true);
      expect(emoji.test(svg), k).toBe(false);
    }
    expect(bloodTube(0)).not.toContain("fang-blood)\""); // empty: no fill rect
    expect(bloodTube(0.51)).toBe(bloodTube(0.5)); // quantised: few rebuilds
  });

  it("step 7: bell, report and missing / back lines land in the bottom panel's hint slot with their tone and glyph", () => {
    const ui = new FangHud(hud);
    const bell = bellLine({ d: 2 });
    ui.hint(bell.text, bell.look);
    const hint = dom.hud.all("hud-hint")[0];
    expect(within(hint, "hud-bottom")).toBe(true); // never over the view
    expect(hint.attrs["data-tone"]).toBe("danger");
    expect(hint.all("hud-hint-glyph")[0].innerHTML).toBe(compassGlyph("e"));
    expect(hint.children.map((c) => c.textContent).join("")).toBe("Bell: vampire seen to the east");
    for (const [line, tone] of [[noticeLine({ k: "missing", n: "Greta" }), "danger"], [noticeLine({ k: "back", n: "Greta" }), "brass"],
      [reportLine({ n: "Finn", kind: 1, ago: 30, at: "near the Hollow" }), "bone"]] as const) {
      ui.hint(line!.text, line!.look);
      expect(hint.textContent).toBe(line!.text);
      expect(hint.attrs["data-tone"]).toBe(tone);
      expect(hint.all("hud-hint-glyph").length).toBe(0);
    }
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("step 8: evidence found, the ritual's end, a nest raid and the day 2 hints land in the bottom panel's hint slot", async () => {
    const { evidenceLine, enchantLine, raidLine, dayTwoHint } = await import("./fangCreatures");
    const ui = new FangHud(hud);
    const hint = () => dom.hud.all("hud-hint")[0];
    for (const line of [evidenceLine({ kd: "body", w: "north", p: "near the Hollow" }), enchantLine({ ok: 1, s: "bear" }), raidLine()]) {
      ui.hint(line.text, line.look);
      expect(hint().textContent).toBe(line.text);
      expect(within(hint(), "hud-bottom")).toBe(true); // never over the view
    }
    expect(hint().attrs["data-tone"]).toBe("danger");
    ui.hint(dayTwoHint("humans", 2, "day", ["north"]));
    expect(hint().textContent).toContain("the evidence points north");
    expect(within(hint(), "hud-bottom")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("LS step 39: the vampire's plate, the server's four states to icon, wide and short word and tone; the old row is gone", () => {
    const me = (o: object) => ({ side: 1, hp: 80, max: 80, alive: true, shade: null, ...o }) as any;
    const states: [any, keyof typeof EYE_ICON, string, string, string][] = [
      [me({ hidden: true }), "shut", "Hidden", "Hidden", "moss"],
      [me({ hidden: false }), "open", "In the light: not seen yet", "Lit, not seen", "rust"],
      [me({ hidden: false, seen_by: "light" }), "seen", "Seen (in the light)", "Lit and seen", "rust"],
      [me({ hidden: false, seen_by: "touch" }), "seen", "Visible: touched or struck", "Visible", "rust"],
    ];
    for (const [m, icon, wide, short, tone] of states) {
      expect(plateOf(m)).toEqual({ svg: EYE_ICON[icon], word: wide, tone });
      expect(plateOf(m, true)).toEqual({ svg: EYE_ICON[icon], word: short, tone });
      expect(vampireRows(m)).toEqual([["Sun", "Night: no sun"]]);
      expect(selectionHtml({ title: "v", rows: vampireRows(m), plate: plateOf(m) })).toBe(`<div class="hud-sel-title">v</div><div class="hud-sel-plate" data-tone="${tone}">${EYE_ICON[icon]}<b>${wide}</b></div>`
        + '<div class="hud-sel-row"><span>Sun</span><b>Night: no sun</b></div>');
    }
    expect(new Set(Object.values(EYE_ICON)).size).toBe(3);
    for (const svg of Object.values(EYE_ICON)) { expect(svg).toMatch(/^<svg viewBox="0 0 24 24".*stroke="currentColor" stroke-width="2" stroke-linecap="round"/); expect(svg).not.toMatch(/#[0-9a-f]{3}|<text/); }
  });
  it("LS step 39: no plate for a person, a fallen vampire, a watcher, or from an older server", () => {
    for (const me of [null, { side: 0, hp: 80, max: 80, alive: true, hidden: true }, { side: 1, hp: 0, max: 80, alive: false, hidden: true }, { side: 1, hp: 80, max: 80, alive: true }] as any[]) {
      const ui = new FangHud(hud);
      ui.status("ready", "ready", me, ["Humans", "Vampires"]);
      expect((hud.bar as any).statusHtml).not.toContain("hud-sel-plate");
    }
  });
  it("LS step 39: the plate's place and size are fixed: on the box's bottom edge, a phone held upright right under the title", async () => {
    // @ts-ignore: a Node builtin
    const css = (await import("node:fs")).readFileSync("src/games/hud.css", "utf8").replace(/\/\*[^]*?\*\//g, "") as string, rule = css.match(/\.hud-sel-plate \{[^}]*\}/)![0];
    expect(rule).toMatch(/position: absolute; left: 0; right: 0; bottom: 0; height: 38px;/);
    expect(rule).toMatch(/white-space: nowrap/);
    expect(css.match(/\.cmdbar\.news\.narrow \.cmdbar-status > \.hud-sel-plate \{[^}]*\}/)![0]).toMatch(/position: static; height: 20px;/);
    for (const r of css.match(/[^}]*hud-sel-plate[^{]*\{[^}]*\}/g)!) expect(r).not.toMatch(/transition|animation|:hover|cursor/);
  });
});

describe("the vampire's action tiles wear the Build atlas frames (art 6.4)", () => {
  // @ts-ignore: a Node builtin (vitest runs in Node)
  const read = async (u: string) => (await import("node:fs")).readFileSync(new URL(u, import.meta.url), "utf8") as string;
  it("each tile icon is its act-* frame once the atlas holds it, else the bone SVG; never emoji", async () => {
    const { actIcon, ACT_ICON_BOX } = await import("./fangHud");
    const { VAMPIRE_FRAME, VAMPIRE_ICON } = await import("./fangIcons");
    const atlas = JSON.parse(await read("../../public/sprites/of-fire-and-fang-build/shop.json"));
    atlas.image = "/sprites/of-fire-and-fang-build/" + atlas.image;
    for (const k of ["strike", "feed", "hide", "nest"] as const) {
      const html = actIcon(k, atlas);
      expect(html).toContain(`data-frame="${VAMPIRE_FRAME[k]}"`);
      expect(html).toContain(`url('${atlas.image}')`);
      const f = atlas.frames[VAMPIRE_FRAME[k]], s = ACT_ICON_BOX / Math.max(f.w, f.h);
      expect(html).toContain(`background-position:${-f.x * s}px ${-f.y * s}px`);
      expect(actIcon(k, null)).toBe(VAMPIRE_ICON[k]);
      expect(actIcon(k, { ...atlas, frames: {} })).toBe(VAMPIRE_ICON[k]);
      expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
  it("fang.ts builds the vampire tiles with them and rebuilds once the atlas lands", async () => {
    const src = await read("./fang.ts");
    expect(src).toContain("icon: actIcon(a.key, ui.atlas)");
    expect(src).toMatch(/ui\.atlas = a;\s*\n\s*if \(tiles && me\) \{ tiles = ""; dimmed = ""; setTiles\(\); \}/);
  });
});

describe("N16 steerable drag keys", () => {
  it("vampire keys X F H N E C Q G V B: no duplicates, none of WASD, arrows, R, Esc or 1-9 (B is Build for humans only: free here, RP)", () => {
    const vamp = Object.keys(ACT_KEYS); // Q / G: the N15 wings (W4)
    expect([ACT_KEYS.q, ACT_KEYS.g]).toEqual(["wing", "sweep"]);
    expect(vamp.sort()).toEqual(["b", "c", "e", "f", "g", "h", "n", "q", "v", "x"]);
    expect(ACT_KEYS.b).toBe("sabotage");
    expect(new Set(vamp).size).toBe(vamp.length);
    const banned = ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "r", "escape", ..."123456789"];
    for (const k of vamp) expect(banned).not.toContain(k);
    expect(ACT_KEYS.v).toBe("drop");
  });

  it("while dragging: E and N wait for the drop, H under 3 m says drag further, V drops; idle V sends nothing", () => {
    const drag = { side: 1, hp: 80, max: 105, alive: true, act: "drag", drag: [7, 12] as [number, number] };
    expect(dragKey(drag, "nest")).toEqual({ send: false, hint: "Drop the body first (V)" });
    expect(dragKey(drag, "ritual")).toEqual({ send: false, hint: "Drop the body first (V)" });
    expect(dragKey(drag, "hide")).toEqual({ send: true, hint: "Drag it further (3 m)" });
    expect(dragKey({ ...drag, drag: [7, 31] as [number, number] }, "hide")).toEqual({ send: true, hint: null });
    expect(dragKey(drag, "drop")).toEqual({ send: true, hint: null });
    expect(dragKey(drag, "feed")).toEqual({ send: true, hint: null }); // the server drops and feeds
    expect(dragKey({ side: 1, hp: 80, max: 105, alive: true }, "drop").send).toBe(false);
    expect(dragKey({ side: 1, hp: 80, max: 105, alive: true }, "nest").send).toBe(true);
    expect(dragStatus({ ...drag, act: "cover" })).toContain("a move key drags it again");
    expect(dragHint({ ...drag, drag: [7, 30] as [number, number] })).toBeNull();
  });
});

describe("the status box on a phone held upright", () => {
  const v = villageOf([12, 34, 56, 7, 12, 20, 0, 5, 24])!, me = { side: 0, hp: 80, max: 80, alive: true, fol: 2 };
  const plan: [string, string] = ["Firelight", "6 of 27"], forge = { begun: "axe", pct: 40, smith: 1, rack: {} } as any;
  const many = "2 Carpenters, 1 Swordfighter, 1 Mason";
  it("the first ones first, the forge left out when four lines are full; it shows whole when there is room", () => {
    const full = narrowStatus({ title: "You: Humans", text: "WASD to walk." }, { me, village: v, forge, plan });
    expect(full).toEqual({ title: "You: Humans", lead: plan, rows: [["Villagers", "12/20"], ["Hungry", "5, feed them"], ["Following", "2"]] });
    const room = narrowStatus({ title: "You: Humans" }, { me: { ...me, fol: 0 }, village: { ...v, hungry: 0, rep: 50, mend: 4 }, forge, plan });
    expect(room.rows).toEqual([["", "12/20, 50 to repair"], ["Forge", "axe 40%"]]);
  });
  it("several picked: their titles take two lines at most, one picked: only bars that fit whole", () => {
    const s = narrowStatus({ title: "Selected: 4 workers" }, { me, village: v, plan, crew: { title: null, bars: null, count: many, byHand: false } });
    expect(s.title).toBe("4 workers"); expect(s.text).toBe(many); expect(s.rows).toHaveLength(1);
    const bars = [80, 70, 60, 50, 40].map((pct) => ({ icon: "axe", label: "Woodcutting", pct })) as any;
    const one = narrowStatus({ title: "Selected: Mason" }, { me, village: v, plan, crew: { title: "Mason", bars, count: null, byHand: false } });
    expect(one.bars!.rows).toBe(3); expect(one.text).toBeUndefined();
    expect(narrowStatus({ title: "Selected: Mason" }, { me, village: v, plan, crew: { title: "Mason", bars, count: null, byHand: true } }).bars!.rows).toBe(1);
  });
  it("a vampire: the plate, then the warning, else the sun by day and nothing at night", () => {
    const at = (o: object) => { const m = { ...me, side: 1, hidden: false, seen_by: "light", ...o } as any; return narrowStatus({ title: "You: Vampires", text: "WASD to move.", rows: vampireRows(m), plate: plateOf(m, true) }, { me: m }); };
    const plate = { svg: EYE_ICON.seen, word: "Lit and seen", tone: "rust" }, title = "You: Vampires";
    expect(at({ shade: null })).toEqual({ title, plate });
    expect(at({ shade: true })).toEqual({ title, plate, rows: [["Sun", "In shade"]] });
    expect(at({ shade: true, shade_end: 7.4 })).toEqual({ title, plate, text: "The sun is coming: get to shade (8 s)" });
  });
  it("no key in a hint", () => {
    expect(noKeys("Pick a villager, then Build the plan (P).")).toBe("Pick a villager, then Build the plan.");
    expect(noKeys("Day 1: chop wood (G by the trees), then build walls (B)")).toBe("Day 1: chop wood (by the trees), then build walls");
    expect(noKeys("An alarm bell (B, 6) calls everyone")).toBe("An alarm bell calls everyone");
    expect(noKeys(vampireHint(1, "night", 0)!)).toBe("Night: Enchant works by a bear or boar (a wolf from level 2): blood and 3 s standing still");
    const tips = [vampireHint(1, "night", 0), vampireHint(1, "day", 1), dayTwoHint("vampires", 2, "day", []), controlLine(7), controlLine(9), enchantLine({ ok: 1, s: "bear" }).text, COVER_TIP,
      dragStatus({ act: "drag" } as any), "Drop the body first (V): F drops it and feeds", "Night: Q by the bell rings the alarm"];
    for (const t of tips) { expect(t).toBeTruthy(); expect(noKeys(t!)).not.toMatch(/\b[B-Z]\b|WASD/); }
  });
  it("the round pictures stay clear of the names on the 4 x 3 tiles: 28 px, 22 over two lines", () => {
    const css = readFileSync("src/games/hud.css", "utf8"), zoom = (re: RegExp) => Number(css.match(re)![1]);
    expect(zoom(/narrow \.cmdtile \.act-ic \{ zoom: ([.\d]+)/) * ACT_ICON_BOX).toBeCloseTo(28, 0);
    const two = css.match(/narrow \.cmdtile \.act-ic:is\(([^)]*act-bar[^)]*)\) \{ zoom: ([.\d]+)/)!;
    expect(Number(two[2]) * ACT_ICON_BOX).toBeCloseTo(22, 0);
    for (const k of ["sabotage", "spill", "wing", "sweep", "guard"] as const) expect(two[1]).toContain(`"${ACT_FRAME[k]}"`); // the names of two words
    expect(zoom(/ord-propose"\]\) \{ zoom: ([.\d]+)/) * 28).toBeCloseTo(22, 0);
  });
});

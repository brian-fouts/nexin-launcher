// Play area stays clear (owner 2026-12-13): Of Fire and Fang's clock and health land in the top bar (.hud-top), its
// night/dawn line in the top bar's message slot, its loading and hero-model wait in the bottom panel's status box;
// nothing is added to the stage over the 3D view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FangHud } from "./fangHud";
import { DAY_S } from "./fangSun";
import { STOCK_ICON, STOCK_KEYS, villageOf } from "./fangVillage";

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
    expect(text.textContent).toContain("Night falls");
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

  it("verifier 5-local #3/#4: a refused placement's reason lands in the hint slot, an idle T / G in the message line", () => {
    const ui = new FangHud(hud);
    const t = ui.answer({ k: "refused", why: "Blocked: pick open ground" });
    expect(t).toBe("Can't build there: Blocked: pick open ground");
    ui.hint(t);
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toContain("pick open ground");
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(ui.answer({ k: "noorder", why: "No herd near here to hunt" })).toBe(null);
    hud.fit();
    const text = dom.hud.all("hud-msg-text")[0];
    expect(text.textContent).toContain("No herd near here");
    expect(within(text, "hud-top")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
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
});

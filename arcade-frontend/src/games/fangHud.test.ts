// Play area stays clear (owner 2026-12-13): Of Fire and Fang's clock and health land in the top bar (.hud-top), its
// night/dawn line in the top bar's message slot, its loading and hero-model wait in the bottom panel's status box;
// nothing is added to the stage over the 3D view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FangHud } from "./fangHud";
import { DAY_S } from "./fangSun";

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
});

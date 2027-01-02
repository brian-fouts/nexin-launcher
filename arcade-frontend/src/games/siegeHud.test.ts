// Nexin Siege's HUD on a tiny DOM: every word has its place in the bars, and nothing stands over the play view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import type { Match, Person, Self } from "./siegeHudLogic";

const people: Person[] = [{ n: 1, name: "Ann", team: 0, bot: false, kills: 2, deaths: 1 }, { n: 2, name: "Turbo (bot)", team: 1, bot: true, kills: 3, deaths: 0 }];
const self: Self = { player: true, alive: true, back: 0, pad: -1, haven: false, carries: false, health: 100, ammo: 30, reload: 0 };
const match: Match = { flags: [[50, 50, 1, 2]], holder: 1, count: 3, need: 33 };
const words = (e: MiniEl): string => [e.textContent, e.innerHTML, ...e.children.map(words)].join(" ");

describe("Nexin Siege's HUD", () => {
  let dom: MiniDom, h: any; const picked: number[] = [];
  const show = (s: Partial<Self> = {}) => { h.view({ people, teams: new Map([[0, "Ann"], [1, "Turbo"]]), match, me: 1, mine: 0, t: 60, time: 1200, unlock: 20, self: { ...self, ...s }, energy: 40, tired: false, need: 33 }); h.shell.fit(); };
  beforeEach(async () => {
    dom = miniDom(); picked.length = 0;
    (dom.document as any).querySelector = () => null; (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document); vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    const { SiegeHud } = await import("./siegeHud");
    h = new SiegeHud({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, (p) => picked.push(p), () => {});
    h.bases = [{ name: "Keystone", x: 33, y: 36, w: 34, h: 28 }];
  });
  afterEach(() => { h.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("has the count-down in the top bar, kills in the log and the respawn time in the status box: nothing over the play view", () => {
    show(); h.kill(people[1], people[0], 1, 0); show({ alive: false, back: 7, health: 0 });
    const [top, bar] = dom.hud.children; expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
    expect(words(top)).toMatch(/Turbo wins in 30 s/); expect(words(top)).toMatch(/19:00/); expect(words(bar)).toMatch(/Turbo shot you/); expect(words(bar)).toMatch(/Back in 7 s/);
    h.shell.notice("Connection lost"); show(); expect(dom.hud.children.length).toBe(2);
  });
  it("shows health, energy and ammo, and a click on a safe area picks it", () => {
    show({ health: 20, ammo: 12 });
    const [hp, en] = dom.hud.all("sg-meter"); expect([hp.children[1].textContent, en.children[1].textContent]).toEqual(["20", "40"]); expect(hp.classList.contains("low")).toBe(true);
    expect(words(dom.hud)).toMatch(/12 \/ 30/);
    const tiles = dom.hud.all("cmdtile"); expect(tiles.length).toBe(6); dom.dispatch(tiles[3], "click"); expect(picked).toEqual([1]);
    expect(words(dom.hud)).not.toMatch(/share|invite/i);
  });
  it("has no command on the keys you walk with", () => { expect(words(dom.hud)).not.toMatch(/class="k">[WASD]</); });
});

// Shroom World's one-way checkpoint bands, client side (plan docs/feedback-2026-12-13.md step 10). Owner 2026-12-13:
// "Checkpoint k/n: no way back" sits in the hint row and revive messages in the top bar's message line, never over
// the play area.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { type BandGeom, bandForwardAt, checkpointMoment, noWayBackText, reviveText } from "./shroomOneWay";
import { bandForward } from "./shroomBands";
import { ShroomTeach, shroomTiles } from "./shroomInventory";

const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;

// two bands as the server sends them: one heading +x (tiles 10-12), one heading -y (rows 20-18)
const BD: BandGeom[] = [[1, 0, 320, 416, 64, 128], [0, -1, -672, -576, 96, 192]];

describe("band geometry from the server", () => {
  it("the forward normal of the band under a point (for the step 7 chevrons), null off the bands", () => {
    expect(bandForwardAt(BD, 11.5 * 32, 2.5 * 32)).toEqual([1, 0]);
    expect(bandForwardAt(BD, 4.5 * 32, 19.5 * 32)).toEqual([0, -1]);
    expect(bandForwardAt(BD, 30 * 32, 30 * 32)).toBeNull();
    expect(bandForwardAt(undefined, 0, 0)).toBeNull();
  });

  it("the step 7 art's bandForward takes the server's normal when the level carries `bd`", () => {
    const map = ["#####", "_CCC_", "_CCC_", "#####"]; // no exit: the distance fallback says +x
    expect(bandForward({ map })[0]).toMatchObject({ fx: 1, fy: 0 });
    expect(bandForward({ map, t: 32, bd: [[-1, 0, -128, -32, -96, -32]] })[0]).toMatchObject({ fx: -1, fy: 0 });
  });

  it("the teaching moment comes once you have crossed a band: 'Checkpoint k/n: no way back'", () => {
    expect(checkpointMoment(0, BD)).toBeNull();
    expect(checkpointMoment(undefined, BD)).toBeNull();
    expect(checkpointMoment(1, undefined)).toBeNull();
    expect(checkpointMoment(1, BD)).toBe("Checkpoint 1/2: no way back");
    expect(noWayBackText(3, 5)).toBe("Checkpoint 3/5: no way back");
    const t = new ShroomTeach();
    t.shown("warn");
    expect(t.next({ inv: 0, eaten: false, active: 0, checkpoint: checkpointMoment(1, BD) })?.id).toBe("checkpoint");
    t.shown("checkpoint");
    expect(t.next({ inv: 0, eaten: false, active: 0, checkpoint: checkpointMoment(2, BD) })).toBeNull(); // once
  });

  it("revive texts: a band names the checkpoint, a touch names the saver", () => {
    expect(reviveText({ who: "Ann", by: "Bo", band: 2 })).toBe("Ann is back at checkpoint 2 (Bo crossed it)");
    expect(reviveText({ who: "Ann", by: "Bo" })).toBe("Bo saved Ann!");
  });

  it("escape.ts keeps the band geometry per level and wires the moment and the revive line to the HUD", () => {
    const escape = src("escape.ts");
    expect(escape).toMatch(/bandsOf\.set\(stat\.v, stat\.bd\)/);
    expect(escape).toMatch(/checkpoint: checkpointMoment\(me\.cr, g\.lvl\.bd\)/);
    expect(escape).toMatch(/hud\.message\(reviveText\(e\), "good"\)/);
    expect(escape).not.toMatch(/c\.toast\(`\$\{e\.by\} saved/);
  });
});

describe("in the real HUD: nothing over the play area", () => {
  let dom: MiniDom, hud: any;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const texts = (e: MiniEl): string[] => [e.textContent, e.innerHTML, ...e.children.flatMap(texts)];

  beforeEach(async () => {
    dom = miniDom();
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => 1000 });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "sugar-rush", camera: "follow", onStop: () => {} });
    hud.setTiles(shroomTiles(() => {}));
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("'Checkpoint k/n: no way back' lands in the hint row (.hud-bottom), the revive in the top bar's message line", () => {
    hud.showTip(checkpointMoment(1, BD)!, "shroom-checkpoint");
    const hint = dom.hud.all("hud-hint")[0];
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(hint.textContent).toBe("Checkpoint 1/2: no way back");
    hud.message(reviveText({ who: "Ann", by: "Bo", band: 1 }), "good");
    const line = dom.hud.all("hud-msg-line").find((l) => l.classList.contains("on"))!;
    expect(within(line, "hud-top")).toBe(true);
    expect(texts(line).join(" ")).toContain("Ann is back at checkpoint 1");
    // the HUD has exactly its two bars and nothing else sits on the stage over the canvas
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
    expect(dom.stage.children.filter((c) => c !== dom.canvas && c !== dom.hud)).toEqual([]);
  });
});

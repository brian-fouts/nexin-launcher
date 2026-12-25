// Of Fire and Fang feedback 2026-12-19 step 7 (owner b110cd7a "it needs to tell my why its a no. it cant just be no
// with no feedback"; cto FC5): every refusal code the server can send (fangRefusals.fixture.json, written by
// arcade-backend test_fang_1219 from fang_village.REFUSALS) lands its text in the bottom panel's hint slot, also while
// a piece is picked (the build keys line used to sit there), never over the view; the client's own refusals too.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import { FangHud, REFUSAL_KINDS } from "./fangHud";
import { NO_GROUND, buildHint, tileAction, tileRefusal } from "./fangBuildMode";
import { HintSlot } from "./fangHintSlot";
import { buildItems, followLine, villageOf, villageRows } from "./fangVillage";
import { sabotageTile } from "./fangRepair";
import refusals from "./fangRefusals.fixture.json";

describe("step 7: every refusal says why in the HUD hint slot", () => {
  let dom: MiniDom, hud: any;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const hint = () => dom.hud.all("hud-hint")[0];
  beforeEach(async () => {
    dom = miniDom();
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => 1000 });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("FC5: each server refusal code, as each refusal fx, lands in the hint slot ahead of the build keys", () => {
    const codes = Object.entries(refusals as Record<string, string>);
    expect(codes.length).toBeGreaterThanOrEqual(30);
    const ui = new FangHud(hud);
    for (const [c, why] of codes) {
      expect(why.length, c).toBeGreaterThan(0);
      for (const k of ["refused", "noorder", "armno", "sabno"]) {
        const t = ui.answer({ k, c, why });
        expect(t, `${k} ${c}`).toBeTruthy();
        ui.hint(buildHint(t, "wall", null)); // fang.ts: say(t) holds it 4 s, even while a piece is picked
        expect(hint().textContent, `${k} ${c}`).toContain(why);
        expect(within(hint(), "hud-bottom")).toBe(true);
      }
    }
    expect(REFUSAL_KINDS).toEqual(expect.arrayContaining(["refused", "noorder", "armno", "wingno"]));
    hud.fit();
    expect(dom.hud.all("hud-msg-text").map((e) => e.textContent).join("")).toBe(""); // not the top bar's short line
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // nothing over the view
  });

  it("RP: the greyed sabotage tile says it in the server's words", () => {
    const g = { bid: 1, kind: "gate", x0: 298, y0: 229, x1: 302, y1: 231, stone: false, stage: 3, hp: 100 } as any;
    expect(sabotageTile([g], { x: 300, y: 232 }, false).why).toBe(refusals.sab_day);
    expect(sabotageTile([g], { x: 300, y: 237 }, true).why).toBe(refusals.sab_far);
  });

  it("client side: a greyed Build tile and a click off the ground say why in the hint slot", () => {
    const ui = new FangHud(hud);
    const st = { cost: { wall: { wood: 10 }, tower: { wood: 30, stone: 10 } }, settler: { food: 20 }, upgrade: { wall: [15] }, arms: {} };
    const poor = villageOf([5, 5, 4, 2, 8, 20, 0, 0, 0]); // food, water, wood, stone, alive, cap, ...
    const items = buildItems(st, poor);
    expect(tileAction("tower", items, ["wall", "tower"])).toBe("none");
    const t = tileRefusal("tower", items)!;
    expect(t).toBe("Not enough wood (26 more) and stone (8 more)");
    // verifier item 9: short of stone, the static's quarry place and walk time, worded as the server's refusal
    const shape = /^Not enough (.+): the quarry is (.+), about (\d+) s away$/;
    expect((refusals as Record<string, string>).short_stone).toMatch(shape); // the server's line (fixture) has this shape
    expect(tileRefusal("tower", buildItems({ ...st, cost: { tower: { stone: 10 } } }, poor), ["east of the village", 14]))
      .toBe("Not enough stone (8 more): the quarry is east of the village, about 14 s away");
    expect(tileRefusal("tower", items, ["east of the village", 14])).toBe("Not enough wood (26 more) and stone (8 more): the quarry is east of the village, about 14 s away");
    expect(tileRefusal("wall", buildItems(st, villageOf([0, 0, 0, 0, 8, 20, 0, 0, 0])), ["east of the village", 14])).toBe("Not enough wood (10 more)"); // no stone short: no quarry
    // through the hint slot (fang.ts say: tier "answer"): it holds 4 s over a sighting refreshed every second and a
    // danger line, then the sighting shows again
    const slot = new HintSlot(), line = tileRefusal("tower", items, ["east of the village", 14])!;
    slot.post("knowledge", "Ada saw a creature to the north 0 s ago", 0, null, undefined, "c1");
    slot.post("answer", line, 100);
    for (let t = 1000; t <= 4000; t += 1000) {
      slot.post("knowledge", `Ada saw a creature to the north ${t / 1000} s ago`, t, null, undefined, "c1");
      if (t === 2000) slot.post("danger", "The bell rings", t);
      expect(slot.pick(t)?.text).toBe(line); // a greyed tile picks nothing: no placement prompt over it
    }
    expect(slot.pick(4200)?.text).toBe("The bell rings");
    ui.hint(buildHint(t, null, null));
    expect(hint().textContent).toBe(t);
    expect(within(hint(), "hud-bottom")).toBe(true);
    const full = buildItems(st, villageOf([50, 50, 50, 20, 20, 20, 0, 0, 0]));
    expect(tileRefusal("settler", full)).toBe("The village is full (villager cap)");
    expect(tileRefusal("wall", buildItems(st, villageOf([50, 50, 50, 20, 8, 20, 0, 0, 0])))).toBe(null); // payable: no refusal
    ui.hint(buildHint(NO_GROUND, "wall", null));
    expect(hint().textContent).toBe(NO_GROUND);
  });
});

describe("step 7 (5da1c411): the follower count names its workers and soldiers", () => {
  it("followLine", () => {
    expect(followLine(4, 4)).toBe("4 workers");
    expect(followLine(4, 0)).toBe("4 soldiers");
    expect(followLine(3, 1)).toBe("1 worker, 2 soldiers");
    expect(followLine(1, 1)).toBe("1 worker");
    expect(followLine(0, 0)).toBe("0");
    expect(followLine(2)).toBe("2"); // an older server without fw
  });
  it("the status rows use it", () => {
    const rows = villageRows(villageOf([1, 1, 1, 1, 8, 20, 0, 0, 0])!, 4, 2);
    expect(rows).toContainEqual(["Following you", "2 workers, 2 soldiers"]);
  });
});

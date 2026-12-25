import { describe, expect, it } from "vitest";
import { HULL_OUTLINES } from "../art/nebulaOutlines";
import full from "./nebulaFullRules.json";
import live from "./nebulaGarageRules.json";
import first from "./nebulaRules.json";
import { garageDef, garageItems, order } from "./nebulaGarage";
import { blastOf, offered, reloadOf, shellFlight, shotAt, showable } from "./nebulaGuns";
import { hullEdge, toSpend } from "./nebulaLogic";
import { groupFrames, shopDefLayout, SHOPS, tooltip } from "./shopLogic";

const F = full as any, ALL = Object.keys(F.classes), ART = new Set(["scout", "dreadnought"]), PICS = ["scout", "dreadnought", "needle", "shock"];
const me = (o: any = {}) => ({ id: 0, st: "docked", gun: "light", gold: 9000, cls: "scout", own: ["scout"], up: [], parts: [0, 0, 0], shop: true, ...o });

describe("a hull without finished art (owner: no dev graphics)", () => {
  it("is not shown, and neither is what its guns fire", () => {
    const can = showable(F, ART); expect([...can.hulls]).toEqual(["scout", "dreadnought"]); expect([...can.guns].sort()).toEqual(["arm", "light", "needle", "shock", "siege"]); expect(can.all).toBe(false);
    expect(showable(F, new Set(ALL)).all).toBe(true); for (const s of [live, first]) { const c = showable(s, new Set(["scout"])); expect(c.all).toBe(true); expect(c.guns.has("light")).toBe(true); }
  });
  it("is not offered either, nor one whose pictures or gun's pictures aren't there; the Scout alone is no row", () => {
    expect(offered(F, ART, PICS)).toEqual(["scout", "dreadnought"]); expect(offered(F, ART, PICS.filter((k) => k !== "shock"))).toEqual([]); expect(offered(F, new Set(["scout"]), PICS)).toEqual([]); expect(offered(F, ART, ["scout", "needle"])).toEqual([]);
    expect(offered(live, new Set(ALL), [...ALL, "needle"])).toEqual([]); // the switch is off: nothing but the Scout
  });
});

describe("what a gun fires", () => {
  it("charged plasma grows from the plasma cannon's shot to its own; its size tells its blast", () => {
    const w = F.weapons, half = shotAt(F, "gunship", "charged", 0.5);
    expect(shotAt(F, "gunship", "charged", 0)).toEqual({ speed: w.plasma.speed, range: w.plasma.range, r: w.plasma.r, blast: w.plasma.blast });
    expect(half.r).toBe((w.plasma.r + w.charged.r) / 2); expect(half.blast).toBe((w.plasma.blast + w.charged.blast) / 2); expect(blastOf(F, "charged", half.r)).toBeCloseTo(half.blast, 9);
    expect(shotAt(F, "dreadnought", "siege").speed).toBe(w.siege.speed); expect(blastOf(F, "siege", 0)).toBe(w.siege.blast); expect(blastOf(F, "light", 0)).toBe(0); expect(blastOf(F, "arm", 0)).toBe(0);
  });
  it("the reload starts after the charge, and a shell flies from the ship's edge to its range", () => {
    expect(reloadOf(F.weapons.rail)).toBeCloseTo(0.5, 9); expect(reloadOf(F.weapons.light)).toBe(0.125);
    expect([10, 300, 900].map((d) => shellFlight(d, 32, 520))).toEqual([32, 300, 520]); expect(shellFlight(null, 32, 520)).toBe(520);
  });
  it("a hit shows on the hull it struck, never past its circle", () => {
    for (const c of ALL) for (let a = 0; a < 6.3; a += 0.1) { const r = hullEdge(a, c); expect(r, c).toBeGreaterThanOrEqual(c === "interceptor" ? 0 : 3); /* its nose is a deep gap */ expect(r).toBeLessThanOrEqual(HULL_OUTLINES[c].r); expect(HULL_OUTLINES[c].r).toBe(F.classes[c].r); }
    expect(hullEdge(Math.PI / 2, "dreadnought")).toBeLessThan(hullEdge(2.2, "dreadnought")); // its waist
  });
});

describe("the row of ships in the shop", () => {
  const row = ["scout", "dreadnought"], items = (o: any) => garageItems(me(o), F, row), tip = (o: any, i: number, gold = 9000) => tooltip(items(o)[i], gold);
  it("without it the shop is the live one", () => { expect(garageDef(live)).toBe(SHOPS["nexin-nebula"]); expect(garageDef(F, [])).toBe(SHOPS["nexin-nebula"]); expect(garageItems(me(), F, []).map((i) => i.key)).toEqual(["needle", "engine", "shield", "repair"]); });
  it("compares the whole ships, your parts on both, before you pay", () => {
    const big = tip({}, 1); expect(big.can).toBe(true); expect(big.lines[0]).toBe("Cost: 2200g");
    expect(big.lines[1]).toBe("Hull and shield 165 to 708, armor 0 to 25%, speed 340 to 205, damage/s 40 to 60");
    expect(tip({ parts: [1, 3, 0] }, 1).lines[1]).toBe("Hull and shield 264 to 1133, armor 0 to 25%, speed 374 to 226, damage/s 40 to 60"); expect(tip({}, 1).lines).toHaveLength(2);
  });
  it("says which one you fly and which are yours, and asks the server for a purchase or a swap", () => {
    const o = { cls: "dreadnought", own: ["scout", "dreadnought"] }; expect(items(o).slice(0, 2).map((i) => i.mark)).toEqual(["yours", "flying"]); expect(items(o)[1].full).toBe(true); expect(tip(o, 0).lines[0]).toBe("Yours: click to swap to it"); expect(tip(o, 1).lines[0]).toBe("You fly this ship");
    expect(order("dreadnought", me(), F)).toEqual({ act: "buy", item: "dreadnought" }); expect(order("scout", me(o), F)).toEqual({ act: "swap", cls: "scout" }); expect(order("dreadnought", me(o), F)).toBeNull();
    expect(order("gun", me(o), F)).toEqual({ act: "buy", item: "shock" }); expect(order("gun", me(), F)).toEqual({ act: "buy", item: "needle" }); expect(order("engine", me(), F)).toEqual({ act: "buy", item: "engine1" });
    expect(items(o)[2]).toMatchObject({ key: "gun", frame: "shock", label: "Shockwave shell" });
  });
  it("what you can't pay whole takes what you carry, and says what is left", () => {
    const o = { gold: 340, paid: { dreadnought: 860 } }, big = tip(o, 1, 340); expect(items(o)[1].cost).toBe(1340); expect(big).toMatchObject({ can: true }); expect(big.lines[0]).toBe("Left to pay: 1340g. Click to pay in your 340g");
    expect(order("dreadnought", me(o), F)).toEqual({ act: "pay", item: "dreadnought" }); expect(order("dreadnought", me({ ...o, gold: 1340 }), F)).toEqual({ act: "buy", item: "dreadnought" }); expect(tip({ ...o, gold: 1340 }, 1, 1340).lines[0]).toBe("Left to pay: 1340g");
    expect(order("dreadnought", me({ ...o, gold: 0 }), F)).toBeNull(); expect(tip({ ...o, gold: 0 }, 1, 0)).toMatchObject({ can: false });
    const gun = { gold: 100, paid: { needle: 150 } }, t = tip(gun, 2, 100); expect(order("gun", me(gun), F)).toEqual({ act: "pay", item: "needle" }); expect(t.lines[0]).toBe("Left to pay: 350g. Click to pay in your 100g"); expect(t.lines).toHaveLength(3); expect(t.lines[2]).toContain("safe when you die");
    expect(order("engine", me({ gold: 5 }), F)).toEqual({ act: "buy", item: "engine1" }); // parts are paid whole
    expect(garageItems(me({ gold: 100 }), live)[0]).toMatchObject({ key: "needle", cost: 500 }); expect(garageItems(me({ gold: 100 }), live)[0].head).toBeUndefined();
  });
  it("every tile fits without scrolling, all six ships too, and the row needs only pictures that are asked for", () => {
    for (const r of [row, ALL]) for (const [w, h] of [[1024, 520], [1280, 540]]) { const d = garageDef(F, r); expect(shopDefLayout(d, w, h).fits, `${r.length} at ${w}`).toBe(true); expect(garageItems(me(), F, r).map((i) => i.key)).toEqual(d.groups!.flatMap((g) => g.items.map((i) => i.key))); }
    expect(garageDef(F, row).groups!.flatMap(groupFrames).slice(0, 4)).toEqual(["scout", "dreadnought", "needle", "shock"]);
  });
  it("a better gun that wants more than a held button says how to use it, before and after you buy it, in the server's numbers", () => {
    const gun = (cls: string, o: any = {}, rules = F) => tooltip(garageItems(me({ cls, own: ["scout", cls], ...o }), rules, ALL).find((i) => i.key === "gun")!, o.gold ?? 9000), last = (...a: Parameters<typeof gun>) => gun(...a).lines.at(-1);
    const want: Record<string, string> = { gunship: "Hold up to 1.2 s to charge, let go to fire", fighter: "Hold 1 s until full, then let go: sooner, it won't fire", frigate: "Click again while it flies to set it off", interceptor: "Hold it on one target: up to 2x as strong after 4 s" };
    for (const [cls, line] of Object.entries(want)) { expect(last(cls)).toBe(line); expect(last(cls, { up: [cls] })).toBe(line); expect(last(cls, { gold: 100 })).toBe(line); expect(gun(cls, { gold: 100 }).lines[0]).toContain("Click to pay in your 100g"); expect(gun(cls, { gold: 0 }).can).toBe(false); }
    for (const cls of ["scout", "dreadnought"]) expect(last(cls)).toBe("Click to buy"); // nothing to learn: hold and fire
    const other = JSON.parse(JSON.stringify(F)), w = other.weapons; w.charged.charge = 0.8; w.rail.charge = 1.5; w.focus.heat = 0.5; w.focus.heat_max = 2.5;
    expect([last("gunship", {}, other), last("fighter", {}, other), last("interceptor", {}, other)]).toEqual(["Hold up to 0.8 s to charge, let go to fire", "Hold 1.5 s until full, then let go: sooner, it won't fire", "Hold it on one target: up to 2.5x as strong after 3 s"]);
  });
  it("the message box names only what is on offer", () => expect(toSpend(me({ gold: 1e4, parts: [3, 3, 3], up: ["scout"] }), live)).toBe(0));
});

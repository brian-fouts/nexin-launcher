import { describe, expect, it } from "vitest";
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { TOPS } from "../art/siegeSoldierMotion";
import { JOBS, JOB_NAMES, SETS, cards, inWords, looks, priceOf, slowWord, weightLine } from "./siegeGear";
import { stock } from "./siegeStock.fixture";

describe("what you have and what the shop sells", () => {
  it("runs as fast as the animation thinks: a sprint is what goes beyond it", () => { for (const k of JOB_NAMES) expect(TOPS[k], k).toBe(JOBS[k].top); });
  it("weighs the start kits as the numbers say", () => { expect(JOB_NAMES.map((k) => stock(k).kg)).toEqual([16, 31, 17, 25, 10]); });
  it("sets everybody up with one click and the money of the start, and never over the limit", () => {
    for (const k of JOB_NAMES) { const p = stock(k), r = p.ready()!; expect(r.name).toBe("Ready to go"); expect(r.price, k).toBeLessThanOrEqual(p.money); expect(r.price).toBe(r.keys.reduce((s, q) => s + priceOf(q), 0)); expect(SETS[k][0][0]).toBe(r.name); }
    expect(inWords(stock().ready()!.keys)).toBe("Combat armour, 2 grenades, medkit");
  });
  it("leaves out what you have or wear better", () => {
    expect(stock("rifleman", { armour: "plate", bought: ["plate"] }).ready()!.keys).toEqual(["grenade"]); // with plate there is 1 kg left
  });
  it("offers a class its own guns, ammo for those on him, and says what each would weigh", () => {
    const [guns, more] = cards(stock("heavy")); expect(guns.map((c) => c.key)).toEqual(["smg", "hmg", "launcher", "vest", "combat", "plate"]); expect(more.map((c) => c.key)).toEqual(["ammo-hmg", "grenade", "medkit"]);
    expect(guns.find((c) => c.key === "launcher")).toMatchObject({ state: "buy", tag: "400", adds: 14, heavy: false }); expect(guns.find((c) => c.key === "hmg")).toMatchObject({ state: "on", put: true });
    expect(cards(stock("heavy", { money: 10 }))[0].find((c) => c.key === "plate")).toMatchObject({ state: "poor" });
    expect(cards(stock("rifleman", { bought: ["battle"] }))[0].find((c) => c.key === "battle")).toMatchObject({ state: "yours", adds: 0.5 }); // the other large gun stays behind
  });
  it("sells an engineer what he builds, and nobody else", () => {
    const more = cards(stock("engineer"))[1]; expect(more.slice(-4).map((c) => [c.key, c.name, c.tag, c.adds])).toEqual([["turret-gun", "Gun turret x1", "120", 10], ["turret-rocket", "Rocket turret x0", "200", 14], ["barricade", "Barricade x0", "30", 4], ["sensor", "Sensor x0", "100", 6]]);
    for (const k of ["rifleman", "heavy", "medic", "infiltrator"] as const) expect(cards(stock(k)).flat().some((c) => /turret|barricade|sensor/.test(c.key))).toBe(false);
    expect(inWords(stock("engineer").ready()!.keys)).toBe("Combat armour, barricade");
  });
  it("gives an infiltrator his blade, which is never for sale, and the plasma sniper within his limit", () => {
    const p = stock("infiltrator"), [guns] = cards(p); expect(guns.map((c) => [c.key, c.state])).toEqual([["smg", "on"], ["shotgun", "buy"], ["plasma", "poor"], ["blade", "on"], ["vest", "buy"], ["combat", "buy"], ["plate", "buy"]].map(([k, s]) => [k, p.money >= priceOf(k) || s !== "buy" ? s : "poor"]));
    expect(p.ready()!.price).toBe(100); p.grenades = 2; p.kits = 1; p.kg += 3; expect(p.ready()).toMatchObject({ name: "Shoot from afar", keys: ["plasma"], price: 500 }); expect(p.kg + p.adds("plasma")).toBe(22);
    for (const k of ["rifleman", "heavy", "medic", "engineer"] as const) expect(cards(stock(k))[0].some((c) => c.key === "plasma" || c.key === "blade")).toBe(false);
  });
  it("says how slow you would be", () => {
    expect([slowWord(0), slowWord(0.1), slowWord(0.5)]).toEqual(["", "Slow: 40% speed", "Can't move"]);
    expect(weightLine(stock(), 20)).toMatchObject({ text: "Weight 16 + 20 = 36 of 35 kg. Slow: 47% speed" }); expect(weightLine(stock(), 0).text).toBe("Weight 16 of 35 kg. Full speed");
  });
  it("reads class, gun and armour from one number", () => { expect(looks(2 | (7 << 3) | (3 << 7))).toEqual({ cls: "heavy", gun: "launcher", armour: 2 }); expect(looks(3 | (5 << 3))).toEqual({ cls: "medic", gun: "smg", armour: 0 }); });
  it("has a picture for everything", () => { for (const k of JOB_NAMES) for (const c of cards(stock(k)).flat()) expect(readFileSync(`public/siege/items/${c.pic}.webp`).length).toBeGreaterThan(500); });
});

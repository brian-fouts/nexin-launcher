import { describe, expect, it } from "vitest";
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { TOPS } from "../art/siegeSoldierMotion";
import { AMMO, BUILD_KEYS, GUN_KEYS, JOBS, JOB_NAMES, OFF, Pack, SETS, WEAPONS, cards, inWords, looks, priceOf, slowWord, weightLine } from "./siegeGear";
import fixture from "./siegeMove.fixture.json";
import { pictureOf } from "./siegeShop";
import { stock } from "./siegeStock.fixture";

describe("what you have and what the shop sells", () => {
  it("runs as fast as the animation thinks: a sprint is what goes beyond it", () => { for (const k of JOB_NAMES) expect(TOPS[k], k).toBe(JOBS[k].top); });
  it("weighs the start kits as the numbers say", () => { expect(JOB_NAMES.map((k) => stock(k).kg)).toEqual([17, 33, 19, 27, 12]); });
  it("sets everybody up with one click and the money of the start, and never over the limit", () => {
    for (const k of JOB_NAMES) { const p = stock(k), r = p.ready()!; expect(r.name).toBe("Ready to go"); expect(r.price, k).toBeLessThanOrEqual(p.money); expect(r.price).toBe(r.keys.reduce((s, q) => s + priceOf(q), 0)); expect(SETS[k][0][0]).toBe(r.name); }
    expect(inWords(stock().ready()!.keys)).toBe("Combat armour, 2 frag grenades, medkit");
  });
  it("offers what the server would sell, at its price and its weight, ammo first", () => {
    let ammo = 0, cores = 0;
    for (const f of fixture.packs as any[]) {
      const p = new Pack(); p.told(f.w); Object.assign(p, { money: f.money, grenades: f.grenades, smokes: f.smokes, kits: f.kits, kg: f.kg });
      expect(p.lacks()).toEqual(f.lacks); expect(p.offers().map((o) => [o.name, o.keys, o.price])).toEqual(f.offers); expect(p.refill().price).toBe(f.fill); ammo += f.lacks.length; cores += Number(p.cored);
      const sold = [...GUN_KEYS, "vest", "combat", "plate", ...Object.keys(AMMO), "grenade", "smoke", "medkit", ...BUILD_KEYS].filter((k) => p.sells(k)); expect(sold.sort()).toEqual(Object.keys(f.adds).sort()); for (const k of sold) expect(p.adds(k), k).toBeCloseTo(f.adds[k], 4);
    }
    expect(ammo).toBeGreaterThan(50); expect(cores).toBeGreaterThan(3);
  });
  it("sells the energy core with the first energy gun and shows it while you carry one", () => {
    const p = stock("infiltrator", { money: 1000 }), card = (q: Pack, k: string) => cards(q).flat().find((c) => c.key === k);
    expect(card(p, "plasma")).toMatchObject({ tag: "500", line: "With energy core", adds: 13 }); expect(card(p, "energy-core")).toBeUndefined();
    const q = stock("infiltrator", { guns: ["plasma", "blade", "pistol"], bought: ["energy-core", "plasma"] }); expect(q.kg).toBe(20); expect(card(q, "energy-core")).toMatchObject({ name: "Energy core", tag: "On you", put: false }); expect(q.drops("plasma")).toBe(13); expect(Object.keys(AMMO)).not.toContain("ammo-plasma");
  });
  it("sells each class its plasma gun, and has all they need", () => {
    expect(OFF).toEqual([]); expect(JOB_NAMES.map((k) => cards(stock(k))[0].map((c) => c.key).filter((n) => n.startsWith("plasma-")))).toEqual([["plasma-rifle"], [], ["plasma-carbine"], ["plasma-carbine"], ["plasma-carbine"]]);
    expect(looks(1 | (13 << 3) | (1 << 7))).toEqual({ cls: "rifleman", gun: "plasma-rifle", armour: 0 }); expect(WEAPONS["plasma-carbine"]).toMatchObject({ n: 14, energy: true, magazine: 25, reload: 2.5 });
  });
  it("reads the server of the release before, where ammo is free and nobody has a core", () => {
    const p = stock("infiltrator", { guns: ["plasma", "blade", "pistol"], old: true }); expect([p.auto, p.cored, p.lacks()]).toEqual([null, false, []]); expect(cards(stock("infiltrator", { old: true, money: 900 }))[0].find((c) => c.key === "plasma")).toMatchObject({ tag: "500", adds: 8 });
  });
  it("shows only what this server sells", () => {
    const keys = (p: ReturnType<typeof stock>) => cards(p).flat().map((c) => c.key), old = stock("rifleman", { old: true, money: 2000, bought: ["combat", "shotgun"], armour: "combat" });
    expect(keys(old)).not.toContain("plasma-rifle"); expect(old.sells("plasma-rifle")).toBe(false); expect(old.offers().some((o) => o.keys.includes("plasma-rifle"))).toBe(false);
    const p = stock("rifleman", { money: 2000 }); expect(keys(p)).toContain("plasma-rifle"); p.shop = new Set(["pistol", "rifle", "battle", "vest", "combat", "grenade"]);
    expect(keys(p).sort()).toEqual(["ammo-rifle", "battle", "combat", "grenade", "rifle", "vest"]); expect(p.sells("medkit")).toBe(false); expect(p.offers().flatMap((o) => o.keys)).not.toContain("plasma-rifle");
  });
  it("fills in one click all that fits, for rounds in a gun weigh nothing", () => {
    const p = stock("infiltrator", { guns: ["smg", "plasma", "blade", "pistol"], money: 2000 }); p.guns[0] = [WEAPONS.smg.n, 0, 0]; p.kg = 21.5;
    expect(p.lacks()).toEqual(["ammo-smg", "ammo-smg"]); p.kg = 22; expect(p.lacks()).toEqual(["ammo-smg"]);
  });
  it("leaves out what you have or wear better", () => {
    expect(stock("rifleman", { armour: "plate", bought: ["plate"], grenades: 2 }).ready()!.keys).toEqual(["grenade"]); // with plate there is 1 kg left
  });
  it("offers a class its own guns, ammo for those on him, and says what each would weigh", () => {
    const [guns, more] = cards(stock("heavy")); expect(guns.map((c) => c.key)).toEqual(["smg", "hmg", "launcher", "vest", "combat", "plate"]); expect(more.map((c) => c.key)).toEqual(["ammo-hmg", "grenade", "smoke", "medkit"]);
    expect(guns.find((c) => c.key === "launcher")).toMatchObject({ state: "buy", tag: "400", adds: 14, heavy: false }); expect(guns.find((c) => c.key === "hmg")).toMatchObject({ state: "on", put: true });
    expect(cards(stock("heavy", { money: 10 }))[0].find((c) => c.key === "plate")).toMatchObject({ state: "poor" });
    expect(cards(stock("rifleman", { bought: ["battle"], left: ["battle"] }))[0].find((c) => c.key === "battle")).toMatchObject({ state: "yours", adds: -1 }); // the other large gun stays behind
  });
  it("sells an engineer what he builds, and nobody else", () => {
    const more = cards(stock("engineer"))[1]; expect(more.slice(-4).map((c) => [c.key, c.name, c.tag, c.adds])).toEqual([["turret-gun", "Gun turret x1", "120", 10], ["turret-rocket", "Rocket turret x0", "200", 14], ["barricade", "Barricade x0", "30", 4], ["sensor", "Sensor x0", "100", 6]]);
    for (const k of ["rifleman", "heavy", "medic", "infiltrator"] as const) expect(cards(stock(k)).flat().some((c) => /turret|barricade|sensor/.test(c.key))).toBe(false);
    expect(inWords(stock("engineer").ready()!.keys)).toBe("Combat armour"); // with two free grenades on him the barricade would put him over his limit
  });
  it("gives an infiltrator his blade, which is never for sale, and the plasma sniper within his limit", () => {
    const p = stock("infiltrator"), [guns] = cards(p); expect(guns.map((c) => [c.key, c.state])).toEqual([["smg", "on"], ["shotgun", "buy"], ["plasma", "poor"], ["blade", "on"], ["plasma-carbine", "buy"], ["vest", "buy"], ["combat", "buy"], ["plate", "buy"]].map(([k, s]) => [k, p.money >= priceOf(k) || s !== "buy" ? s : "poor"]));
    expect(p.ready()!.price).toBe(70); p.smokes = 1; p.kits = 1; p.kg += 2; expect(p.ready()).toMatchObject({ name: "Shoot from afar", keys: ["-smg", "plasma"], price: 500, words: "Plasma sniper with energy core. Leaves your submachine gun" });
    for (const k of ["rifleman", "heavy", "medic", "engineer"] as const) expect(cards(stock(k))[0].some((c) => c.key === "plasma" || c.key === "blade")).toBe(false);
  });
  it("says how slow you would be", () => {
    expect([slowWord(0), slowWord(0.1), slowWord(0.5)]).toEqual(["", "Slow: 40% speed", "Can't move"]);
    expect(weightLine(stock(), 20)).toMatchObject({ text: "Weight 17 + 20 = 37 of 35 kg. Slow: 44% speed" }); expect(weightLine(stock(), 0).text).toBe("Weight 17 of 35 kg. Full speed");
  });
  it("reads class, gun and armour from one number", () => { expect(looks(2 | (7 << 3) | (3 << 7))).toEqual({ cls: "heavy", gun: "launcher", armour: 2 }); expect(looks(3 | (5 << 3))).toEqual({ cls: "medic", gun: "smg", armour: 0 }); });
  it("has a picture for everything", () => { for (const k of JOB_NAMES) for (const c of cards(stock(k)).flat()) expect(readFileSync(`public${pictureOf(c.pic)}`).length).toBeGreaterThan(500); });
  it("sells six of each grenade at most, and no smoke on a server that hasn't any", () => {
    const p = stock("heavy", { grenades: 6, smokes: 5, money: 900 }); expect([p.sells("grenade"), p.sells("smoke")]).toEqual([false, true]); p.smokes = 6; expect(p.sells("smoke")).toBe(false); expect(cards(p)[1].find((c) => c.key === "smoke")).toMatchObject({ name: "Smoke grenade x6", state: "full" });
    expect(stock("heavy", { old: true }).stocks("smoke")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { SHOP, chonkShopItems, goldPopups, hotkeySlot, onStall, reachTick, respawnY, roundTrip, type ChonkStatic } from "./chonkShopLogic";
import { stallPlace } from "./chonkStallLogic";
import { shopLayout, tooltip } from "./shopLogic";
import { playArea } from "./chonkFitLogic";

// what the server's Game.static() sends (arcade-backend chonk.py stat_text), trimmed to two levels of text per stat
const levels = (k: string) => Array.from({ length: 21 }, (_, lv) => `${k} ${lv}`);
const STAT: ChonkStatic = {
  shops: [[0, 420, 36, 60], [444, 420, 36, 60]], price: 100, max: 20,
  stats: Object.fromEntries(SHOP.items.map((i) => [i.key, { label: i.key.toUpperCase(), levels: levels(i.key) }])),
};

describe("Chonk shop (plan 2026-12-08 step 5)", () => {
  it("has the seven server stats, hot keys 1-7 (round 2 step 6: hook length is 7th)", () => {
    expect(SHOP.items.map((i) => i.key)).toEqual(["hook_speed", "hitbox", "run_speed", "health", "damage", "armor", "hook_length"]);
    expect(SHOP.items.map((i) => i.hot)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    expect(hotkeySlot("7", true)).toBe("hook_length");
  });
  it("C27: the 7-item popover fits 1280 x 720 (and 1920 x 1080) between the HUD bars, no scrolling", () => {
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      const [aw, ah] = playArea(w, h); // the window minus the site header and both HUD bars
      const L = shopLayout(SHOP.items.length, aw, ah);
      expect(L.fits).toBe(true);
      expect(L.cols * L.rows).toBeGreaterThanOrEqual(7);
      expect(L.height).toBeLessThanOrEqual(ah);
    }
  });
  it("tooltip for hook length: 818 -> 824 from the server's text", () => {
    const st: ChonkStatic = { ...STAT, stats: { ...STAT.stats, hook_length: { label: "Hook length",
      levels: Array.from({ length: 21 }, (_, lv) => `${818 + 6 * lv}`) } } };
    const it = chonkShopItems(st, {}).find((i) => i.key === "hook_length")!;
    const t = tooltip(it, 100);
    expect(t.title).toBe("Hook length · level 0/20");
    expect(t.lines).toContain("Next level: 818 → 824");
  });
  it("a level's price rises with the stat's own level (owner 2026-12-25); a server without `prices`: the flat one", () => {
    const st: ChonkStatic = { ...STAT, price: 250, prices: Array.from({ length: 20 }, (_, lv) => 250 + 18 * lv) };
    const cost = (s: ChonkStatic, up: Record<string, number>, k: string) => chonkShopItems(s, up).find((i) => i.key === k)!.cost;
    expect(cost(st, { armor: 19 }, "armor")).toBe(592);
    expect(cost(st, { armor: 19 }, "damage")).toBe(250);
    expect(cost(STAT, { armor: 19 }, "armor")).toBe(100);
  });
  // chonk.py static "hook" (speed and length brief, step 3b); test_chonk_hook_length.py checks the same cells server side
  const HOOK = { len: [882, 1035, 1206, 1386, 1584, 1809, 2043, 2304, 2592, 2907, 3249, 3627, 4041, 4491, 4986, 5517, 6111, 6759, 7461, 8235, 9081], sp: Array.from({ length: 21 }, (_, lv) => Math.round(6000 * 1.06876 ** lv) / 10), w: 1628 };
  it("round trip mirrors chonk.py round_trip (2 x range / speed): the brief's columns", () => {
    const at0 = [2.9, 3.5, 4.0, 4.6, 5.3, 6.0, 6.8, 7.7, 8.6, 9.7, 10.8, 12.1, 13.5, 15.0, 16.6, 18.4, 20.4, 22.5, 24.9, 27.4, 30.3];
    const at20 = [0.78, 0.91, 1.06, 1.22, 1.4, 1.59, 1.8, 2.03, 2.29, 2.56, 2.86, 3.2, 3.56, 3.96, 4.4, 4.86, 5.39, 5.96, 6.58, 7.26, 8.01];
    at0.forEach((t, lv) => expect(Math.abs(roundTrip(HOOK, lv, 0) - t)).toBeLessThanOrEqual(0.1));
    at20.forEach((t, lv) => expect(Math.abs(roundTrip(HOOK, lv, 20) - t)).toBeLessThanOrEqual(0.1));
    expect(roundTrip(HOOK, 10, 10)).toBeCloseTo(5.57, 1);
  });
  it("hook length and hook speed tooltips show the round trip at your other level", () => {
    const st: ChonkStatic = { ...STAT, hook: HOOK, stats: { ...STAT.stats,
      hook_length: { label: "Hook length", levels: ["882 (0.5 map widths)", ...Array.from({ length: 19 }, (_, i) => `L${i + 1}`), "9081 (5.6 map widths)"] } } };
    let it = chonkShopItems(st, { hook_length: 19, hook_speed: 20 }).find((i) => i.key === "hook_length")!;
    expect(it.next).toBe("9081 (5.6 map widths), 8.0 s out and back + chain you walk");
    it = chonkShopItems(st, { hook_length: 19, hook_speed: 0 }).find((i) => i.key === "hook_length")!;
    expect(it.next).toBe("9081 (5.6 map widths), 30.3 s out and back + chain you walk");
    const sp = chonkShopItems(st, { hook_length: 20, hook_speed: 19 }).find((i) => i.key === "hook_speed")!;
    expect(sp.next).toBe("hook_speed 20, 8.0 s out and back + chain you walk");
    expect(chonkShopItems(STAT, {}).find((i) => i.key === "hook_length")!.now).toBe("hook_length 0"); // no hook block: as before
  });
  it("the aim line's reach tick grows with hook length (7 at level 0, 14 at 20)", () => {
    expect(reachTick(0)).toBe(7);
    expect(reachTick(20)).toBeCloseTo(14);
    for (let lv = 1; lv <= 20; lv++) expect(reachTick(lv)).toBeGreaterThan(reachTick(lv - 1));
    expect(reachTick(99)).toBeCloseTo(14);
  });
  it("items carry the flat price and the server's now -> next text; tooltips show cost + next level, or MAX", () => {
    const items = chonkShopItems(STAT, { hook_speed: 3, armor: 20 });
    const hs = items.find((i) => i.key === "hook_speed")!;
    expect(hs).toMatchObject({ level: 3, max: 20, cost: 100, now: "hook_speed 3", next: "hook_speed 4", label: "HOOK_SPEED" });
    const t = tooltip(hs, 250);
    expect(t.lines[0]).toBe("Cost: 100g");
    expect(t.lines).toContain("Next level: hook_speed 3 → hook_speed 4");
    const armor = items.find((i) => i.key === "armor")!;
    expect(tooltip(armor, 1000).lines[0]).toBe("MAX");
    expect(items.find((i) => i.key === "hitbox")!.level).toBe(0); // not bought yet
  });
  it("a click on your stall (its whole drawn frame) is a shop click; anywhere else is a hook throw", () => {
    const r = STAT.shops[0];
    const [x, y, w, h] = stallPlace(r);
    expect(onStall(r[0] + r[2] / 2, r[1] + r[3] / 2, r)).toBe(true); // the counter
    expect(onStall(x + w / 2, y + 2, r)).toBe(true); // the awning
    expect(onStall(x + w + 1, y + h / 2, r)).toBe(false);
    expect(onStall(x - 1, y + h / 2, r)).toBe(false);
    expect(onStall(x + w / 2, y + h + 1, r)).toBe(false);
    expect(onStall(222, 420, r)).toBe(false); // the river
  });
  it("number keys buy only at the stall", () => {
    expect(hotkeySlot("4", true)).toBe("health");
    expect(hotkeySlot("4", false)).toBe(null);
    expect(hotkeySlot("9", true)).toBe(null);
  });
  it("gold popups: team share for my bank, comeback when it applies, bounty only for the killer", () => {
    const e = { tm: 0, share: 130, cb: 1.3, bounty: 40, kid: "me" };
    expect(goldPopups(e, "me", 0).map((p) => p.text)).toEqual(["+130g team", "Comeback x1.3", "Bounty +40g"]);
    expect(goldPopups({ ...e, cb: 1, share: 100, kid: "mate" }, "me", 0).map((p) => p.text)).toEqual(["+100g team"]);
    expect(goldPopups(e, "me", 1)).toEqual([]); // the other bank's kill
    expect(goldPopups(e, undefined, undefined)).toEqual([]); // watchers
  });
});

describe("shopping while dead (owner 2026-12-11)", () => {
  it("the respawn countdown sits mid-screen, or just above the open shop popover", () => {
    expect(respawnY(720, 60, 0)).toBe(360);
    expect(respawnY(720, 60, 200)).toBe(360); // popover well below the middle
    const y = respawnY(720, 60, 400);
    expect(y).toBe(720 - 60 - 400 - 24);
    expect(y + 4).toBeLessThan(720 - 60 - 400); // the text's baseline clears the popover's top
  });
});

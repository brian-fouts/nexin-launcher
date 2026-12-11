import { describe, expect, it } from "vitest";
import { SHOP, chonkShopItems, goldPopups, hotkeySlot, onStall, respawnY, type ChonkStatic } from "./chonkShopLogic";
import { stallPlace } from "./chonkStallLogic";
import { tooltip } from "./shopLogic";

// what the server's Game.static() sends (arcade-backend chonk.py stat_text), trimmed to two levels of text per stat
const levels = (k: string) => Array.from({ length: 21 }, (_, lv) => `${k} ${lv}`);
const STAT: ChonkStatic = {
  shops: [[0, 420, 36, 60], [444, 420, 36, 60]], price: 100, max: 20,
  stats: Object.fromEntries(SHOP.items.map((i) => [i.key, { label: i.key.toUpperCase(), levels: levels(i.key) }])),
};

describe("Chonk shop (plan 2026-12-08 step 5)", () => {
  it("has the six server stats, hot keys 1-6", () => {
    expect(SHOP.items.map((i) => i.key)).toEqual(["hook_speed", "hitbox", "run_speed", "health", "damage", "armor"]);
    expect(SHOP.items.map((i) => i.hot)).toEqual(["1", "2", "3", "4", "5", "6"]);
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

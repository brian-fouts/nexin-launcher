import { describe, expect, it } from "vitest";
import { isSiegeFile } from "./siegeFiles";
import { GUNS } from "./siegeArtGuns";
import { SIEGE_ITEMS, siegeItemUrl } from "./siegeItems";

describe("Nexin Siege's shop pictures", () => {
  it("has one small picture for every item and none left over, and no other game fetches them", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import("node:fs");
    const dir = new URL("../../public/siege/items/", import.meta.url), have = fs.readdirSync(dir) as string[];
    expect(have.sort()).toEqual(SIEGE_ITEMS.map((i) => `${i}.webp`).sort());
    for (const f of have) expect(fs.statSync(new URL(f, dir)).size, f).toBeLessThan(20000);
    for (const i of SIEGE_ITEMS) expect(isSiegeFile(siegeItemUrl(i, "/")), i).toBe(true);
    for (const g of GUNS) expect(SIEGE_ITEMS).toContain(g);
  });
});

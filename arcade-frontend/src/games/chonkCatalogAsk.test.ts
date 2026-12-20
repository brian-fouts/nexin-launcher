import { describe, expect, it } from "vitest";
import { CATALOG_RETRY_MS, CatalogAsk, chonkItemShopItems, type ItemCatalog } from "./chonkShopLogic";

// Verifier 2026-12-20: a fresh browser (no cached catalog) asked once, while the match was loading; that ask was
// dropped and the shop showed every item "free", greyed out, "Loading" for the whole match. The client asks again.
describe("Chonk item catalog: a fresh client keeps asking until it arrives", () => {
  it("asks at once, retries while missing, and asks at once when the shop opens", () => {
    const ask = new CatalogAsk();
    expect(ask.due(true, 0)).toBe(true); // first view: ask
    expect(ask.due(true, 100)).toBe(false); // not every frame
    expect(ask.due(true, CATALOG_RETRY_MS)).toBe(true); // the first ask was dropped: ask again
    expect(ask.due(true, CATALOG_RETRY_MS + 10, true)).toBe(true); // opening the shop asks at once
    expect(ask.due(false, 1e6)).toBe(false); // arrived: never again
    expect(ask.due(false, 2e6, true)).toBe(false);
  });

  it("with no catalog the cells are Loading; once it arrives they are buyable at their price", () => {
    const empty: [0, 0, 0, 0, 0, 0] = [0, 0, 0, 0, 0, 0];
    expect(chonkItemShopItems(null, empty).every((i) => i.full && i.fullText === "Loading" && i.cost === 0)).toBe(true);
    const cat = { flare: { name: "Flare", kind: "consumable", price: 75, charges: 1, cap: 3, cd: 1, text: "Light" } } as unknown as ItemCatalog;
    const flare = chonkItemShopItems(cat, empty).find((i) => i.key === "flare")!;
    expect(flare.full).toBe(false);
    expect(flare.cost).toBe(75);
  });
});

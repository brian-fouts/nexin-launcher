import { describe, expect, it } from "vitest";
import { SHOPS } from "./shopLogic";
import { SHORT_LABEL } from "./chonkInventoryLogic";
import atlas from "../../public/sprites/chonk-sticks/items.json";

// Every item the server sells (arcade-backend chonk.py ITEMS) has a cell in the Chonk shop popover (verifier
// 2026-12-17: the Bloodletter shipped server-side with no cell, so it could not be bought). The backend source is read
// when present (a glob: absent in the Docker test, where the list below stands in) and must agree with it.
const SERVER_ITEMS = ["flare", "wall", "totem", "backhook", "bouncy", "bloodletter", "grapple", "arm", "mines"];
const backendPy = import.meta.glob<string>(["../../../arcade-backend/arcade/games/chonk.py"],
  { query: "?raw", import: "default", eager: true })["../../../arcade-backend/arcade/games/chonk.py"];

function itemKeys(py: string): string[] {
  const block = py.slice(py.indexOf("\nITEMS = {"), py.indexOf("\n}\n", py.indexOf("\nITEMS = {")));
  return [...block.matchAll(/^ {4}"([a-z_]+)": \{$/gm)].map((m) => m[1]);
}

describe("Chonk shop: every server item has a cell", () => {
  const cells = SHOPS["chonk-sticks"].groups!.flatMap((g) => g.items.map((i) => i.key));
  it("the list matches the server's ITEMS", () => {
    if (backendPy) expect(itemKeys(backendPy).sort()).toEqual([...SERVER_ITEMS].sort());
  });
  it("each server item is a shop cell with an atlas frame", () => {
    for (const k of SERVER_ITEMS) {
      expect(cells).toContain(k);
      expect((atlas as unknown as { frames: Record<string, unknown> }).frames[k], k).toBeTruthy();
    }
    expect(cells).toHaveLength(SERVER_ITEMS.length);
  });
  it("the Bloodletter's tile reads Bleed", () => {
    expect(SHORT_LABEL.Bloodletter).toBe("Bleed");
  });
});

// A bowman posted on a watchtower is drawn on its platform, not under it (owner 2026-12-31).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildingModel, type FangBuild, type FangState, type FangTier, type PartKey } from "../art/fangBuildings";
import { VillageView, type Kit } from "./fangBuildings";
import { DECK_M, deckAt, pickShift } from "./fangTowers";
import type { BuildingRow, Kind } from "./fangVillage";

const PARTS: PartKey[] = ["bark", "plank", "stone", "roof", "iron", "bronze", "pitch", "flame"];
const kit: Kit = { mats: Object.fromEntries(PARTS.map((k) => [k, new THREE.MeshBasicMaterial()])) as unknown as Record<PartKey, THREE.Material>,
  model: (k: FangBuild, t: FangTier, s: FangState, sab = false) => buildingModel(k, t, s, sab) };
const row = (bid: number, kind: Kind, x: number, y: number, stage = 3, stone = false): BuildingRow =>
  ({ bid, kind, x0: x - 2, y0: y - 2, x1: x + 2, y1: y + 2, stone, stage, hp: 100, f: 0 });
const boxes = (...rows: BuildingRow[]) => { const v = new VillageView(kit, () => 2); v.setBuildings(rows); return v.cutBoxes(); };

describe("who stands on a watchtower", () => {
  it("is as high as the platform the model has, over the tower's foot, wood and stone", () => {
    for (const stone of [false, true]) {
      expect(deckAt(boxes(row(1, "tower", 300, 200, 3, stone)), 300, -200)).toBeCloseTo(2 + DECK_M);
      const p = buildingModel("watchtower", stone ? "stone" : "wood", "whole" as FangState).parts.plank!.getAttribute("position");
      let deck = -Infinity; // the highest plank near the middle: the platform, not the parapet
      for (let i = 0; i < p.count; i++) if (p.getY(i) < DECK_M + 0.3) deck = Math.max(deck, p.getY(i));
      expect(deck).toBeCloseTo(DECK_M, 1);
    }
  });
  it("only there: not beside it, not on another building, not on a site", () => {
    expect(deckAt(boxes(row(1, "tower", 300, 200)), 302.5, -200)).toBe(null);
    expect(deckAt(boxes(row(1, "storehouse", 300, 200)), 300, -200)).toBe(null);
    expect(deckAt(boxes(row(1, "tower", 300, 200, 0)), 300, -200)).toBe(null);
    expect(deckAt([], 300, -200)).toBe(null);
  });
  it("the cursor on him points at the ground behind the tower", () => {
    expect(pickShift(5.8, { up: 13.5, back: 11.9 })).toBeCloseTo(5.11, 2);
    expect(pickShift(0, { up: 13.5, back: 11.9 })).toBe(0);
  });
});

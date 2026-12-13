import { describe, expect, it } from "vitest";
import { HEADER, HEADER_BOTTOM, headerBox } from "./chonkHudLogic";
import { TOP_H } from "./hud";

describe("Chonk Sticks score header", () => {
  it("sits under the HUD's top bar and its lowest line ends at HEADER_BOTTOM", () => {
    const head = headerBox(1280, TOP_H);
    expect(head.y0).toBeGreaterThanOrEqual(TOP_H);
    expect(head.y1).toBe(TOP_H + HEADER_BOTTOM);
    expect(HEADER_BOTTOM).toBeGreaterThan(HEADER.limitY);
  });
});

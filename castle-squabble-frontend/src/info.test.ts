import { describe, expect, it } from "vitest";
import { INFO } from "./info";

describe("lobby info", () => {
  it("is this game's, with controls and fun text", () => {
    expect(INFO.slug).toBe("castle-squabble");
    expect(INFO.controls.length).toBeGreaterThan(0);
    expect(INFO.fun.length).toBeGreaterThan(40);
    expect(INFO.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

import { describe, expect, it } from "vitest";
import { INFO } from "./info";

describe("lobby info", () => {
  it("is this game's, with controls and fun text", () => {
    expect(INFO.slug).toBe("sugar-rush");
    expect(INFO.controls.length).toBeGreaterThan(0);
    expect(INFO.fun.length).toBeGreaterThan(40);
    expect(INFO.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("is Shroom World, about mushrooms, with no candy left (owner: not candy; everything psychedelic)", () => {
    expect(INFO.name).toBe("Shroom World");
    const text = JSON.stringify({ ...INFO, slug: "" }).toLowerCase(); // (the slug stays: links keep working)
    for (const w of ["candy", "sugar", "lollipop", "clown"]) expect(text).not.toContain(w);
    expect(text).toContain("shroom");
  });
});

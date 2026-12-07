import { describe, expect, it } from "vitest";
import { ICE_TEXTURES, progress } from "./iceLoading";

describe("ice games load everything first (owner: loading with a progress bar, no partly loaded game)", () => {
  it("adds up progress over every part, and an empty part is done", () => {
    expect(progress({ done: 0, total: 10 }, { done: 0, total: 0 })).toBe(0);
    expect(progress({ done: 5, total: 10 }, { done: 5, total: 10 })).toBe(0.5);
    expect(progress({ done: 13, total: 13 }, { done: 2, total: 2 })).toBe(1);
    expect(progress()).toBe(1);
  });

  it("preloads every ice texture there is", () => {
    const files = Object.keys(import.meta.glob("../../public/art-textures/ice/*.jpg")).map((f) => f.split("/").pop()!);
    expect([...ICE_TEXTURES].sort()).toEqual(files.sort());
  });
});

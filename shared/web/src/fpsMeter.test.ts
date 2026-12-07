import { describe, expect, it } from "vitest";
import { FpsCounter, fpsLabel } from "./fpsMeter";

describe("framerate badge (owner: every game shows its framerate at all times)", () => {
  it("counts frames over the last second", () => {
    const c = new FpsCounter();
    for (let i = 0; i <= 60; i++) c.tick(i * (1000 / 60));
    expect(c.fps).toBeCloseTo(60, 0);
    for (let i = 1; i <= 30; i++) c.tick(1000 + i * (1000 / 30)); // drops to 30
    expect(c.fps).toBeLessThan(45);
  });

  it("reads green, amber or red", () => {
    expect(fpsLabel(59.6)).toEqual({ text: "60 FPS", color: "#69db7c" });
    expect(fpsLabel(40).color).toBe("#ffd43b");
    expect(fpsLabel(12).color).toBe("#ff6b6b");
  });
});

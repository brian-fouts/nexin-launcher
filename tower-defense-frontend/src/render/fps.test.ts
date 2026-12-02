import { describe, expect, it } from "vitest";
import { FpsMeter } from "./fps";

describe("framerate meter", () => {
  it("reports frames per second every half second", () => {
    const m = new FpsMeter();
    let changed = false;
    for (let i = 0; i <= 30; i++) changed = m.tick(10 + i / 60) || changed; // 60 fps for half a second
    expect(changed).toBe(true);
    expect(m.fps).toBe(60);
    expect(m.tick(10.51)).toBe(false); // mid-window: no new value
  });
});

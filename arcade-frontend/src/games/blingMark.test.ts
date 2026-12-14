// Grunts' team mark dyes (art brief docs/art/bling-my-grunt.md check d, fix round 2): a dye shift keeps the team's hue
// and only moves its lightness, and every mark's flat grey sits >= 0.10 above the yard earth measured live (.229).
import { describe, expect, it } from "vitest";
import { COLORS } from "../util";
import { gruntMark, MARK_DYES } from "./blingGround";

const rgb = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
const grey = (h: string) => { const [r, g, b] = rgb(h); return 0.299 * r + 0.587 * g + 0.114 * b; };
const hue = (h: string) => {
  const [r, g, b] = rgb(h), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((x * 60) + 360) % 360;
};

describe("grunt team marks", () => {
  it("a shifted dye keeps its team's hue and is lighter", () => {
    for (const [k, dye] of Object.entries(MARK_DYES)) {
      const base = COLORS[Number(k)];
      expect(Math.abs(hue(dye) - hue(base))).toBeLessThan(3);
      expect(grey(dye)).toBeGreaterThan(grey(base));
    }
  });
  it("every team's mark is >= 0.10 + a 0.04 render margin above the yard earth (.229; red lost .046 to anti-aliasing)", () => {
    for (let t = 0; t < COLORS.length; t++) expect(grey(gruntMark(t)), String(t)).toBeGreaterThanOrEqual(0.229 + 0.14);
    expect(gruntMark(3)).toBe(COLORS[3]); // teams that passed keep their colour
  });
});

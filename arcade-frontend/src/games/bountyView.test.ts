// Owner rule: no unused screen space (game views fill the screen); the HUD never resizes. Bounty Hunters' arena was
// pillarboxed at 1400x900: now the whole arena fits, and the canvas past it is courtyard scenery, not blank bars.
import { describe, expect, it } from "vitest";
import css from "./hud.css?raw";
import { bountyView } from "./bountyView";
import { HUD_BOTTOM_H, HUD_TOP_H, SITE_HEADER_H } from "./chonkFitLogic";

// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
const { readFileSync } = await import("node:fs");
const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;

describe("Bounty Hunters view fills the play area (no pillarbox)", () => {
  const W = 1600, H = 1000; // arena size; any aspect works
  for (const [ww, wh] of [[1400, 900], [1920, 1080], [1280, 720], [1000, 1200], [2560, 1440]]) {
    it(`window ${ww}x${wh}: arena whole and centred, the shown world rect covers every canvas pixel`, () => {
      const cw = ww, ch = wh - SITE_HEADER_H - HUD_TOP_H - HUD_BOTTOM_H;
      const f = bountyView(cw, ch, W, H);
      // the arena is fully in view and touches two opposite canvas edges (as large as fits, no margin)
      expect(f.ox).toBeGreaterThanOrEqual(-1e-9); expect(f.oy).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.min(f.ox, f.oy)).toBeCloseTo(0, 6);
      // the drawn world rect maps exactly onto the canvas: every pixel is floor or scenery
      const v = f.view;
      expect(v.x * f.s + f.ox).toBeCloseTo(0, 6); expect(v.y * f.s + f.oy).toBeCloseTo(0, 6);
      expect((v.x + v.w) * f.s + f.ox).toBeCloseTo(cw, 6); expect((v.y + v.h) * f.s + f.oy).toBeCloseTo(ch, 6);
      expect(v.x).toBeLessThanOrEqual(0); expect(v.y).toBeLessThanOrEqual(0);
      expect(v.x + v.w).toBeGreaterThanOrEqual(W - 1e-6); expect(v.y + v.h).toBeGreaterThanOrEqual(H - 1e-6);
    });
  }

  it("bounty.ts draws the surround over the view rect and the fog past the arena too; no margin fit", () => {
    const b = src("./bounty.ts");
    expect(b).toMatch(/bountyView\(w, h, g\.w, g\.h\)/);
    expect(b).toMatch(/drawSurround\(g2, fv\.view, g\.w, g\.h\)/);
    expect(b).not.toMatch(/\bfit\(w, h/);
    expect(b).toMatch(/fillRect\(fv\.view\.x, fv\.view\.y, fv\.view\.w, fv\.view\.h\)/);
  });
});

// WCAG relative luminance / contrast (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio)
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((u) => (u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("HUD warn message is readable (WCAG AA)", () => {
  it("warn text colour has >= 4.5:1 against the message recess", () => {
    expect(css).toMatch(/\.hud-msg-line\.warn \{ color: var\(--hud-danger-text\)/);
    const warn = css.match(/--hud-danger-text: (#[0-9a-f]{6})/i)![1];
    // the recess is rgba(20,19,18,.88) over the stone bar; worst case: a light stone (#6b6e72) under it
    const recess = css.match(/--hud-recess: rgba\((\d+),(\d+),(\d+),([.\d]+)\)/)!.slice(1).map(Number);
    const under = [0x6b, 0x6e, 0x72];
    const hex = "#" + [0, 1, 2].map((i) => Math.round(recess[i] * recess[3] + under[i] * (1 - recess[3])).toString(16).padStart(2, "0")).join("");
    expect(contrast(warn, hex)).toBeGreaterThanOrEqual(4.5);
  });
});

import { describe, expect, it } from "vitest";
import { HEADER, HEADER_BOTTOM, TOAST_GAP, headerBox, toastTop } from "./chonkHudLogic";
import { TOP_H } from "./hud";

// a toast (style.css .toast): 5 px padding + 1 px border around a ~19 px line; up to 4 stacked 6 px apart (main.ts)
const TOAST_H = 31, TOASTS = 4, GAP = 6;

describe("Chonk Sticks kill feed vs the score header (owner: kill toasts covered Left bank / Right bank)", () => {
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    it(`never overlaps at ${w}x${h}`, () => {
      const head = headerBox(w, TOP_H);
      const top = toastTop(TOP_H);
      const feed = { x0: w / 2 - 300, y0: top, x1: w / 2 + 300, y1: top + TOASTS * TOAST_H + (TOASTS - 1) * GAP };
      const overlap = feed.x0 < head.x1 && head.x0 < feed.x1 && feed.y0 < head.y1 && head.y0 < feed.y1;
      expect(overlap).toBe(false);
      expect(feed.y1).toBeLessThan(h / 2); // the feed stays in the top half, off the middle of the fight
      expect(head.y0).toBeGreaterThanOrEqual(TOP_H); // the header is under the HUD's top bar
    });
  }
  it("the header's lowest line ends above the feed", () => {
    expect(HEADER_BOTTOM).toBeGreaterThan(HEADER.limitY);
    expect(toastTop(TOP_H) - (TOP_H + HEADER_BOTTOM)).toBe(TOAST_GAP);
  });
});

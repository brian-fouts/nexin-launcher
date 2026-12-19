import { describe, expect, it } from "vitest";
import motion from "./games/flintlockMotionPreview.ts?raw";
import arena from "./games/flintlockArenaPreview.ts?raw";
import main from "./main.ts?raw";
import { FROM_PAGE, embedMode, pressedFrom } from "./previewEmbed";

// Previews framed in the Terrain page (?embed=1) draw nothing over the view: caption, buttons and framerate go to the
// page (owner rule, verifier 2026-12-19: the Gunner motion caption, move buttons and FPS badge covered the view).
describe("preview embedding", () => {
  it("is embedded only when asked and framed", () => {
    expect(embedMode("?preview=motion&embed=1", true)).toBe(true);
    expect(embedMode("?preview=motion&embed=1", false)).toBe(false); // opened on its own: its own caption and buttons
    expect(embedMode("?preview=motion", true)).toBe(false);
  });
  it("takes button presses only from the framing page, well formed", () => {
    const parent = {};
    expect(pressedFrom({ source: parent, data: { source: FROM_PAGE, press: "run" } }, parent)).toBe("run");
    expect(pressedFrom({ source: parent, data: { source: FROM_PAGE, press: "" } }, parent)).toBe(""); // Cycle all
    expect(pressedFrom({ source: {}, data: { source: FROM_PAGE, press: "run" } }, parent)).toBeNull();
    expect(pressedFrom({ source: parent, data: { source: "other", press: "run" } }, parent)).toBeNull();
    expect(pressedFrom({ source: parent, data: { source: FROM_PAGE, press: 3 } }, parent)).toBeNull();
    expect(pressedFrom({ source: parent, data: null }, parent)).toBeNull();
  });
  it("the Gunner motion and arena previews draw their caption and buttons only through it; the FPS badge too", () => {
    for (const src of [motion, arena]) {
      expect(src).not.toMatch(/position: "fixed"/);
      expect(src).toMatch(/previewCaption\(app\)/);
    }
    expect(motion).toMatch(/previewButtons\(app,/);
    expect(main).toMatch(/if \(embedded\(\)\) postFps\(\); else mountFps\(\);/);
  });
});

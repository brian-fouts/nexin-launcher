import { describe, expect, it } from "vitest";
import { manifest } from "./preloadManifest";

describe("preload manifest", () => {
  const m = manifest([
    { path: "index.html", bytes: 500 }, { path: "preload.json", bytes: 50 }, { path: "textures/CREDITS.txt", bytes: 9 },
    { path: "assets/index-abc.js.map", bytes: 900 }, { path: ".DS_Store", bytes: 6 },
    { path: "textures/grass.jpg", bytes: 300 }, { path: "assets/index-abc.js", bytes: 200 }, { path: "sfx/a.mp3", bytes: 400 },
  ]);
  it("lists the assets with absolute URLs, code first, then biggest", () => {
    expect(m.files.map((f) => f.url)).toEqual(["/assets/index-abc.js", "/sfx/a.mp3", "/textures/grass.jpg"]);
  });
  it("skips the page, the manifest, maps, notes and dotfiles", () => {
    expect(m.files.some((f) => /index\.html|preload|\.map|\.txt|DS_Store/.test(f.url))).toBe(false);
  });
  it("adds up the bytes", () => expect(m.bytes).toBe(900));
});

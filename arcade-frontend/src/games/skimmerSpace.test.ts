// v2 step 5 (tech V6): the galaxy layers are built once and each costs one pattern fill per frame (<= 4 draws).
import { describe, expect, it } from "vitest";
import { GALAXY_LAYERS } from "./skimmerLogic";
import { buildGalaxy, drawGalaxy } from "./skimmerSpace";

const rec = () => {
  const calls: string[] = [];
  const g: any = new Proxy({}, {
    get: (t: any, k: string) => (k in t ? t[k] : k === "createPattern" ? () => { calls.push(k); return {}; }
      : k.startsWith("create") ? () => { calls.push(k); return { addColorStop() {} }; } : () => { calls.push(k); }),
    set: (t: any, k, v) => { t[k] = v; return true; },
  });
  return { g, calls };
};

describe("galaxy layers", () => {
  it("builds <= 3 canvases of <= 1024 x 1024, one pattern each", () => {
    const main = rec(), sizes: number[] = [];
    const layers = buildGalaxy(main.g, () => {
      const cv: any = { getContext: () => rec().g };
      Object.defineProperty(cv, "width", { set: (v: number) => sizes.push(v), get: () => 0 });
      cv.height = 0;
      return cv;
    });
    expect(layers.length).toBe(GALAXY_LAYERS.length);
    expect(layers.length).toBeLessThanOrEqual(3);
    for (const s of sizes) expect(s).toBeLessThanOrEqual(1024);
    expect(main.calls.filter((c) => c === "createPattern").length).toBe(layers.length);
  });
  it("a frame fills each layer once: no drawImage, pattern, gradient or canvas made", () => {
    const main = rec();
    const layers = buildGalaxy(main.g, () => ({ getContext: () => rec().g } as any));
    main.calls.length = 0;
    drawGalaxy(main.g, layers, 700, 300, 1.4, 1920, 1080);
    expect(main.calls.filter((c) => c === "fillRect").length).toBe(layers.length);
    expect(main.calls.filter((c) => c === "drawImage").length).toBeLessThanOrEqual(4 * layers.length);
    expect(main.calls.some((c) => c.startsWith("create"))).toBe(false);
  });
});

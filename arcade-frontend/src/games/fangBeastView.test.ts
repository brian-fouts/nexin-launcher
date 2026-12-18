// Step 8 verify round 1: creatures load only assets that exist in the build (no .glb 404s for bear, boar, wolf).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beastUrl } from "../art/fangBeasts";
import { beastLook, beastOf } from "./fangBeastView";
import { KIND, MODELS, STATE } from "./fangLogic";

const pub = (url: string) => new URL("../../public" + url, import.meta.url);

describe("Of Fire and Fang creatures' assets", () => {
  it("every creature asset path is a file in the build (public/)", () => {
    for (const kind of [KIND.bear, KIND.boar, KIND.wolf]) {
      const b = beastOf(kind);
      expect(b, String(kind)).not.toBeNull();
      expect(existsSync(pub(beastUrl(b!))), beastUrl(b!)).toBe(true);
    }
  });

  it("no creature is requested as a private-art .glb", () => {
    for (const name of MODELS) expect(["fang-bear", "fang-boar", "fang-wolf"]).not.toContain(name);
    expect(beastOf(KIND.hero)).toBeNull();
    expect(beastOf(KIND.stag)).toBeNull();
  });

  it("a creature's look: drained carcass, enchanted (the view's en), else plain", () => {
    const u = { uid: 4, kind: KIND.bear, x: 0, y: 0, a: 0, state: 0, hp: 100 };
    expect(beastLook(u, new Set())).toBe("plain");
    expect(beastLook(u, new Set([4]))).toBe("enchanted");
    expect(beastLook({ ...u, state: STATE.drained }, new Set([4]))).toBe("drained");
  });
});

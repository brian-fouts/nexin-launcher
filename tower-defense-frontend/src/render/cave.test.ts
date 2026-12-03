import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CAVE, faceZ, mouthShape, noise3, roughen } from "./cave";

describe("monster cave", () => {
  it("noise is deterministic and in 0..1", () => {
    for (let i = 0; i < 200; i++) {
      const v = noise3(i * 0.37, i * 0.11, i * 0.73);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(noise3(i * 0.37, i * 0.11, i * 0.73)).toBe(v);
    }
  });

  it("roughened rock stays roughly its size and keeps its base on the ground", () => {
    const geo = new THREE.SphereGeometry(10, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    roughen(geo, 2, 0.12, 3);
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    expect(b.min.y).toBeGreaterThan(-1.5);
    expect(b.max.x).toBeGreaterThan(8);
    expect(b.max.x).toBeLessThan(12.5);
  });

  it("the mouth is an arch wide and tall enough for the biggest monsters, standing on the ground", () => {
    const pts = mouthShape().getPoints(24);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(0);
    expect(Math.max(...ys)).toBeCloseTo(CAVE.mouthH, 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(CAVE.mouthW, 0);
    expect(CAVE.mouthW).toBeGreaterThan(12); // the road is 14 wide; bosses must fit
    // The cliff face leans back: the mouth's top is behind its foot, so the top-down camera sees into it.
    expect(faceZ(0)).toBeCloseTo(0);
    expect(faceZ(CAVE.mouthH)).toBeLessThan(-2);
  });

  it("uses the photo rock texture (credited) instead of the old purple portal", async () => {
    const credits = (await import("../../public/textures/CREDITS.txt?raw")).default as string;
    expect(credits).toMatch(/^rock: mossy_rock .*CC0/m);
    const scenery = (await import("./scenery.ts?raw")).default as string;
    expect(scenery).toContain("buildCave(maxAnisotropy)");
    expect(scenery).not.toContain("portalSwirl");
  });
});

describe("realistic props", () => {
  it("rocks use the photo rock, bushes are leaf-only real foliage in the tree palette, and fewer of them", async () => {
    const scenery = (await import("./scenery.ts?raw")).default as string;
    expect(scenery).toContain("rockMaterial(maxAnisotropy");
    expect(scenery).not.toContain("DodecahedronGeometry(1, 0)");
    expect(scenery).toContain("LEAF_PALETTE.broadleaf");
    const { BUSHES } = await import("./scenery");
    expect(BUSHES).toBeLessThanOrEqual(400); // ~1.4k triangles each: framerate
    const trees = (await import("./realTrees.ts?raw")).default as string;
    expect(trees).toMatch(/parts: \[\{ geometry: t\.leavesMesh\.geometry/); // no branch mesh for bushes
  });
});

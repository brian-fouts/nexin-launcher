// Capture the Flag's art redo (docs/art/flintlock-flags.md, docs/tech/flintlock-flags.md): the load gate, the scan for
// banned stand-in shapes, the four shared Gunner materials, pooled effects.
import sceneSrc from "./flintlockScene.ts?raw";
import assetsSrc from "./flintlockAssets.ts?raw";
import propsSrc from "./flintlockProps.ts?raw";
import gunnerSrc from "./flintlockGunner.ts?raw";
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { withTimeout } from "./flintlockLogic";
import { DYES, gunnerMaterials } from "./flintlockGunner";
import { Batch, MAX_BLASTS, Props, SCORCH_SLOTS, TAR_SLOTS, dotTexture } from "./flintlockProps";

describe("load gate", () => {
  it("passes a value through and clears its timer", async () => {
    await expect(withTimeout(Promise.resolve(7), 1000, "x")).resolves.toBe(7);
  });
  it("passes a failure through", async () => {
    await expect(withTimeout(Promise.reject(new Error("404")), 1000, "x")).rejects.toThrow("404");
  });
  it("gives up after the timeout (20 s for the Gunner art)", async () => {
    vi.useFakeTimers();
    const p = withTimeout(new Promise(() => {}), 20000, "Gunner art");
    const check = expect(p).rejects.toThrow("timed out after 20 s");
    vi.advanceTimersByTime(20001);
    await check;
    vi.useRealTimers();
  });
});

describe("no stand-in shapes (brief: replacement table)", () => {
  const files = [["flintlockScene.ts", sceneSrc], ["flintlockAssets.ts", assetsSrc], ["flintlockProps.ts", propsSrc],
    ["flintlockGunner.ts", gunnerSrc]] as const;
  it.each(files)("%s creates no capsule/cone/icosahedron/ring/circle/box/cylinder/plane, canvas texture or gradient", (_, src) => {
    expect(src).not.toMatch(/new THREE\.(Capsule|Cone|Icosahedron|Ring|Circle|Box|Cylinder|Plane)Geometry/);
    expect(src).not.toMatch(/CanvasTexture|createRadialGradient|getContext\(/);
  });
  it.each(files)("%s adds no runtime lights beyond the sun and sky, and no shadows (R5)", (_, src) => {
    expect(src).not.toMatch(/PointLight|SpotLight|RectAreaLight|castShadow = true/);
  });
  it("the old placeholder Gunner and team rings are gone", () => {
    const scene = files[0][1];
    expect(scene).not.toMatch(/placeholderGunner|RingGeometry|CircleGeometry|bob\(/);
  });
});

describe("Gunner materials", () => {
  it("exactly four shared materials: two teams, with and without the shield sheen; dark Red, light Green", () => {
    const mats = gunnerMaterials(new THREE.MeshStandardMaterial(), new THREE.Texture());
    expect(mats.flat().length).toBe(4);
    expect(new Set(mats.flat()).size).toBe(4);
    const l = DYES.map((d) => { const c = new THREE.Color(d); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; });
    expect(l[0]).toBeLessThan(l[1] / 3); // the teams separate in greyscale
  });
});

describe("pooled effects (A1-A3)", () => {
  it("blasts, puffs and shots allocate nothing new: the same objects, at most 8 live blasts", () => {
    const p = new Props();
    const before = p.group.children.length;
    const g = { pr: [[1, 10, 10, 40, 300, 0, 0, "ball"], [2, 20, 20, 60, 100, 0, 80, "shell"]] };
    for (let i = 0; i < 200; i++) {
      p.blast(i, i, 0, 120, i * 10);
      p.puff(i, i, 0);
      p.update(i * 10, 0.016, g, () => 0, []);
    }
    expect(p.group.children.length).toBe(before);
    expect((p as any).blasts.length).toBeLessThanOrEqual(MAX_BLASTS);
    expect(SCORCH_SLOTS).toBe(60);
    expect(TAR_SLOTS).toBe(32);
  });
  it("a batch never grows past its slots", () => {
    const b = new Batch(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 3, "t");
    b.begin();
    for (let i = 0; i < 10; i++) b.add(new THREE.Matrix4());
    b.end();
    expect(b.mesh.count).toBe(3);
  });
  it("the particle sprite is computed (soft edge, opaque centre)", () => {
    const t = dotTexture(16), d = t.image.data as Uint8Array;
    expect(d[(8 * 16 + 8) * 4 + 3]).toBeGreaterThan(200);
    expect(d[3]).toBe(0);
  });
});

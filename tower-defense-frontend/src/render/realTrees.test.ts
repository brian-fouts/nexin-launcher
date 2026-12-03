import { describe, expect, it } from "vitest";
import { lighten, TREE_PRESETS } from "./realTrees";

describe("leaf brightness", () => {
  it("a dark leaf photo still gives a mid-bright leaf (no black forest)", async () => {
    const { LEAF_SHADE } = await import("./realTrees");
    expect(LEAF_SHADE.base).toBeGreaterThanOrEqual(0.5);
    const src = (await import("./realTrees.ts?raw")).default as string;
    expect(src).toContain("#define LEAF_SHADE_BASE");
  });
});

describe("realistic trees", () => {
  it("lighten halves branch detail and trims leaf cards, never below a visible minimum", () => {
    const o = { seed: 1, branch: { sections: { 0: 12, 1: 4 }, segments: { 0: 8, 1: 3 } }, leaves: { count: 30, size: 2 } };
    lighten(o);
    expect(o.branch.sections).toEqual({ 0: 6, 1: 3 });
    expect(o.branch.segments).toEqual({ 0: 4, 1: 3 });
    expect(o.leaves).toEqual({ count: 21, size: 2 });
    const pine = { seed: 1, branch: { sections: { 0: 12 }, segments: { 0: 8 } }, leaves: { count: 30, size: 2 } };
    lighten(pine, true); // conifers: denser, bigger needle clusters so they read as trees from above
    expect(pine.leaves).toEqual({ count: 30, size: 4 });
  });

  it("every preset exists in ez-tree and the lightened trees stay within the triangle budget", async () => {
    // ez-tree loads its textures through the DOM; geometry doesn't need it, so give it inert stand-ins.
    const g = globalThis as Record<string, unknown>;
    g.document ??= { createElementNS: () => ({ style: {}, addEventListener() {}, setAttribute() {} }),
      createElement: () => ({ style: {}, getContext: () => null, addEventListener() {} }) };
    g.Image ??= class { addEventListener() {} set src(_v: string) {} };
    const { Tree } = await import("@dgreenheck/ez-tree");
    const tris = (m: { geometry: { index: { count: number } | null; attributes: { position: { count: number } } } }) =>
      (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    let total = 0;
    for (const [preset, seed] of [...TREE_PRESETS.pine, ...TREE_PRESETS.round]) {
      const t = new Tree();
      t.loadPreset(preset);
      const o = t.options as never as Parameters<typeof lighten>[0];
      o.seed = seed;
      lighten(o, preset.startsWith("Pine"));
      t.generate();
      const n = tris(t.branchesMesh as never) + tris(t.leavesMesh as never);
      expect(n, preset).toBeGreaterThan(1000);
      expect(n, preset).toBeLessThan(16000); // ~250 trees on the map: keep the forest near 2M triangles
      total += n;
    }
    expect(total / 6).toBeLessThan(12000);
  });
});

describe("leaves", () => {
  it("use our own instancing-safe material with a shared palette, not ez-tree's (it drew every tree at the origin)", async () => {
    const THREE = await import("three");
    const { leafMaterial, LEAF_PALETTE } = await import("./realTrees");
    const tex = new THREE.Texture();
    const m = leafMaterial(tex);
    expect(m).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(m.map).toBe(tex);
    expect(m.alphaTest).toBe(0.5);
    expect(m.envMapIntensity).toBeLessThan(0.5); // sky reflection must not grey out the forest
    const shader = { fragmentShader: "#include <map_fragment>", vertexShader: "", uniforms: {} };
    m.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain("dot(diffuseColor.rgb"); // greyscale: hue comes from the palette
    // Far away the leaves must not vanish (bare trunks from the game camera, 2026-12-03).
    expect(shader.fragmentShader).toContain("diffuseColor.a *= 1.0 + leafLod * LEAF_LOD_BOOST;");
    expect(shader.fragmentShader).toMatch(/^#define LEAF_LOD_BOOST 0\.\d+/);
    for (const pair of Object.values(LEAF_PALETTE)) for (const c of pair) {
      const col = new THREE.Color(c);
      expect(col.g).toBeGreaterThan(col.r);
      expect(col.g).toBeGreaterThan(0.15); // linear: bright enough that lighting, not reflection, dominates
    }
    const src = (await import("./realTrees.ts?raw")).default as string;
    expect(src).toContain('name === "leaf" ? leafMaterial(');
    // scenery.ts finds leaf parts with /leaf/i: "leaves" doesn't match, so the palette never applied (grey forest).
    expect(/leaf/i.test("leaf")).toBe(true);
    expect(src).toContain('[t.leavesMesh, "leaf"]');
    const scenery = (await import("./scenery.ts?raw")).default as string;
    expect(scenery).toContain("inst.castShadow = !real;"); // framerate: realistic trees cast no dynamic shadow
  });
});

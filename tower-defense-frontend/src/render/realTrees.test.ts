import { describe, expect, it } from "vitest";
import { lighten, TREE_PRESETS } from "./realTrees";

describe("realistic trees", () => {
  it("lighten halves branch detail and trims leaf cards, never below a visible minimum", () => {
    const o = { seed: 1, branch: { sections: { 0: 12, 1: 4 }, segments: { 0: 8, 1: 3 } }, leaves: { count: 30 } };
    lighten(o);
    expect(o.branch.sections).toEqual({ 0: 6, 1: 3 });
    expect(o.branch.segments).toEqual({ 0: 4, 1: 3 });
    expect(o.leaves.count).toBe(18);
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
      lighten(o);
      t.generate();
      const n = tris(t.branchesMesh as never) + tris(t.leavesMesh as never);
      expect(n, preset).toBeGreaterThan(1000);
      expect(n, preset).toBeLessThan(12000); // ~250 trees on the map: keep the forest near 2M triangles
      total += n;
    }
    expect(total / 6).toBeLessThan(9000);
  });
});

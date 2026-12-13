import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SHRIEK, bakeVat } from "./castleVat";
import { VAT_FPS } from "./castleVatLogic";

// The Harpy's shriek (docs/art/castle-squabble.md step 9) is a fourth clip in her VAT: row SHRIEK, after move, attack, die.
describe("the VAT bakes a flier's shriek at row SHRIEK", () => {
  const model = () => {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    m.name = "body"; g.add(m);
    return g;
  };
  const rise = (name: string, d: number, y: number) => new THREE.AnimationClip(name, d, [new THREE.VectorKeyframeTrack("body.position", [0, d], [0, 0, 0, 0, y, 0])]);
  it("four clips: the shriek's rows follow the death's, 1.2 s at VAT_FPS, and carry its own poses", () => {
    const clips = [rise("fly", 2.63, 0), rise("attack", 1.2, 0), rise("die", 2, 0), rise("shriek", 1.2, 1)];
    const b = bakeVat(model(), clips, 1, [true, true, false, true], 4096);
    expect(SHRIEK).toBe(3);
    expect(b.clips).toHaveLength(4);
    const s = b.clips[SHRIEK];
    expect(s.duration).toBeCloseTo(1.2);
    expect(s.frames).toBe(Math.round(1.2 * VAT_FPS));
    expect(s.start).toBe(b.clips[2].start + b.clips[2].frames + 1);
    // halfway through the shriek the box has risen 0.5 (half floats): its rows are the shriek's, not a stand-in's
    const data = b.pos.image.data as Uint16Array;
    const y = (row: number, v = 0) => THREE.DataUtils.fromHalfFloat(data[(row * b.verts + v) * 4 + 1]);
    expect(y(s.start + Math.round(s.frames / 2)) - y(b.clips[2].start), "risen halfway (its own poses, not a stand-in)").toBeCloseTo(0.5, 2);
  });
});

// PERF-1 (docs/tech/castle-squabble.md): packed half-float VAT, shared columns for seam vertices, merged materials.
describe("PERF-1 bake: smaller VAT, fewer draws, same poses", () => {
  // a quad split at a uv seam: 6 vertices, 4 spots (vertices 3, 4 repeat 1, 2 with other uvs)
  const seamQuad = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(Array(18).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0.5, 0, 0, 1, 0.5, 0, 0.5, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 3, 5, 4]);
    return g;
  };
  const kit = (mats: THREE.Material[]) => {
    const g = new THREE.Group();
    mats.forEach((mat, i) => { const m = new THREE.Mesh(seamQuad(), mat); m.name = `p${i}`; m.position.x = i * 2; g.add(m); });
    return g;
  };
  const walk = new THREE.AnimationClip("walk", 1, [new THREE.VectorKeyframeTrack("p0.position", [0, 1], [0, 0, 0, 0, 2, 0])]);
  const clips = [walk, walk, walk];
  it("a quad's 6 seam-split vertices bake as 4 shared columns (same position every frame)", () => {
    const b = bakeVat(kit([new THREE.MeshStandardMaterial()]), clips, 1, [true, true, false], 4096);
    expect(b.verts).toBe(4);
    expect(b.bytes).toBe((b.pos.image.width * b.pos.image.height) * 4 * 2); // RGBA16UI
    expect(b.pos.image.width * b.pos.image.height).toBeGreaterThanOrEqual(b.verts * (b.clips[2].start + b.clips[2].frames + 1));
  });
  it("materials that differ only in colour share one draw; aMat tells each vertex its member", () => {
    const b = bakeVat(kit([new THREE.MeshStandardMaterial({ color: 0xff0000 }), new THREE.MeshStandardMaterial({ color: 0x00ff00 })]), clips, 1, [true, true, false], 4096);
    expect(b.draws).toHaveLength(1);
    expect(b.draws[0].members).toHaveLength(2);
    expect(b.geometry.groups).toHaveLength(1);
    const am = Array.from(b.geometry.attributes.aMat.array as Float32Array);
    expect(new Set(am)).toEqual(new Set([0, 1]));
    expect(b.verts).toBe(8); // two quads, 4 columns each (never shared across meshes)
  });
  it("merge=false keeps one draw per material (the old path), with identical baked poses", () => {
    const mats = () => [new THREE.MeshStandardMaterial({ color: 0xff0000 }), new THREE.MeshStandardMaterial({ color: 0x00ff00 })];
    const a = bakeVat(kit(mats()), clips, 1, [true, true, false], 4096), b = bakeVat(kit(mats()), clips, 1, [true, true, false], 4096, "", [], false);
    expect(b.draws).toHaveLength(2);
    expect(Array.from(b.pos.image.data as Uint16Array)).toEqual(Array.from(a.pos.image.data as Uint16Array));
  });
  it("a textured material and a plain one keep separate draws (Orc Grunt's body and axe)", () => {
    const b = bakeVat(kit([new THREE.MeshStandardMaterial({ map: new THREE.Texture() }), new THREE.MeshStandardMaterial()]), clips, 1, [true, true, false], 4096);
    expect(b.draws).toHaveLength(2);
  });
});

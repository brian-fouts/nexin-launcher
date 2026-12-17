// Art 6.5: the Terrain page's nest pieces on the game's flat ground (fangLand nestParts, game = true): the crypt's
// floor at the ground (no steps or pit below it), the root hollow lifted onto the ground, and a sleeper's place deep in
// each mouth with room to lie (no rock through the body).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { TexCache } from "./fangMaterials";
import { DEEPWOOD_LIFT, nestParts, rockPile, type NestKind } from "./fangLand";

const tex = { get: () => new THREE.Texture() } as unknown as TexCache; // no image loads in Node

function build(kind: NestKind, game: boolean) {
  const meshes: THREE.Mesh[] = [];
  const shape = nestParts(kind, tex, {
    mesh: (g, m) => meshes.push(new THREE.Mesh(g, m)),
    rocks: (l, m, d) => meshes.push(new THREE.Mesh(rockPile(l, d), m ?? new THREE.MeshStandardMaterial())),
  }, () => 0.5, game);
  return { meshes, shape };
}
const solid = (ms: THREE.Mesh[]) => ms.filter((m) => (m.material as THREE.Material).side !== THREE.BackSide);

describe("nest pieces in the game (art 6.5)", () => {
  for (const kind of ["hollow", "crypt", "deepwood"] as const) {
    it(`${kind}: the sleeper's place has room to lie (no solid within 0.45 m of it below 0.6 m)`, () => {
      const { meshes, shape } = build(kind, true);
      expect(meshes.length).toBeGreaterThan(0);
      const p = new THREE.Vector3();
      for (const m of solid(meshes)) {
        const pos = m.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i);
          if (p.y < 0.6 && p.y > -0.1) expect(Math.hypot(p.x - shape.sleep.x, p.z - shape.sleep.z), `${kind} vertex ${i}`).toBeGreaterThan(0.45);
        }
      }
      expect(Math.hypot(shape.mouth.x, shape.mouth.y)).toBeCloseTo(1, 5);
    });
  }
  it("the crypt in the game has no steps or pit below the ground; on the Terrain page it keeps them", () => {
    const low = (ms: THREE.Mesh[]) => Math.min(...solid(ms).map((m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.min.y; }));
    expect(low(build("crypt", true).meshes)).toBeGreaterThan(-0.6);
    expect(low(build("crypt", false).meshes)).toBeLessThan(-1.9);
  });
  it("the root hollow is lifted onto flat ground", () => {
    const g = build("deepwood", true).shape, t = build("deepwood", false).shape;
    expect(g.plateC.y - t.plateC.y).toBeCloseTo(DEEPWOOD_LIFT, 5);
  });
});

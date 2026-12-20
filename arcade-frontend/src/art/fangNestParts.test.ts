// Art 6.5: the Terrain page's nest pieces on the game's flat ground (fangLand nestParts, game = true): the crypt's
// floor at the ground (no steps or pit below it), the root hollow lifted onto the ground, and a sleeper's place deep in
// each mouth with room to lie (no rock through the body).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { TexCache } from "./fangMaterials";
import { DEEPWOOD_LIFT, NEST_BOXES, nestParts, rockPile, type NestKind } from "./fangLand";

const tex = { get: () => new THREE.Texture() } as unknown as TexCache; // no image loads in Node

function build(kind: NestKind, game: boolean) {
  const meshes: THREE.Mesh[] = [];
  const shape = nestParts(kind, tex, {
    mesh: (g, m) => meshes.push(new THREE.Mesh(g, m)),
    rocks: (l, m, d) => meshes.push(new THREE.Mesh(rockPile(l, d), m ?? new THREE.MeshStandardMaterial())),
  }, () => 0.5, game);
  return { meshes, shape };
}
// floors (fangLand.drape: flat on the ground, nothing to bump into) and the dark inner shells are not solid
const solid = (ms: THREE.Mesh[]) => ms.filter((m) => (m.material as THREE.Material).side !== THREE.BackSide && m.geometry.userData.drape === undefined);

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
  for (const kind of ["hollow", "crypt"] as const) {
    it(`${kind}: a 4.2 m way in from the mouth to the sleeper (N12), and what stands low is inside its boxes + 0.3 m`, () => {
      const { meshes, shape } = build(kind, true);
      const p = new THREE.Vector3(), boxes = kind === "crypt" ? NEST_BOXES.crypt : null; // the Hollow: fangNests.test.ts
      for (const m of solid(meshes)) {
        const pos = m.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          p.fromBufferAttribute(pos, i);
          if (p.y > 2.1 || p.y < 0.05) continue; // overhead (roof, the wall over the breach: 2.2 m head room) / buried
          // the lane: 2.1 m either side of the middle, from the sleeper out past the mouth
          if (p.z > shape.sleep.z - 0.5 && p.z < 3) expect(Math.abs(p.x), `${kind} vertex in the way in at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`).toBeGreaterThanOrEqual(2.1);
          // blocking geometry near the lane sits in a box (strays farther out are decoration)
          if (boxes && Math.abs(p.x) < 6.0 && p.z > -11.6 && p.z < 0.4 && p.y > 0.5) {
            const inBox = boxes.some(([x0, z0, x1, z1]) => p.x > x0 - 0.3 && p.x < x1 + 0.3 && p.z > z0 - 0.3 && p.z < z1 + 0.3);
            expect(inBox, `${kind} vertex ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} outside its boxes`).toBe(true);
          }
        }
      }
      expect(-shape.sleep.z).toBeGreaterThanOrEqual(1.5); // the mouth is at z = 0
    });
  }
  for (const kind of ["hollow", "crypt"] as const) {
    it(`${kind}: the noon sun (due south, 50 deg) stops >= 2 m short of the sleeper's feet (art 6.5 ruling: shade wins)`, () => {
      const { meshes, shape } = build(kind, true);
      const ss = solid(meshes);
      ss.forEach((m) => { (m.material as THREE.Material).side = THREE.DoubleSide; m.updateMatrixWorld(); });
      const rc = new THREE.Raycaster(), sun = new THREE.Vector3(0, Math.sin((50 * Math.PI) / 180), Math.cos((50 * Math.PI) / 180));
      for (let z = shape.sleep.z + 0.9 + 2.0; z >= shape.sleep.z - 0.9; z -= 0.2)
        for (const x of [-0.4, 0, 0.4]) {
          rc.set(new THREE.Vector3(x, 0.3, z), sun);
          expect(rc.intersectObjects(ss).length, `${kind} lit at x ${x} z ${z.toFixed(1)}`).toBeGreaterThan(0);
        }
    });
  }
  it("hollow: the front reads as a doorway >= 1.6 m tall at the lip, its dark floor out to under the lip (6.5 item 3)", () => {
    const { meshes } = build("hollow", true);
    const ss = solid(meshes);
    ss.forEach((m) => { (m.material as THREE.Material).side = THREE.DoubleSide; m.updateMatrixWorld(); });
    const rc = new THREE.Raycaster();
    let lipZ = 0, lipY = 0; // the capstone's front edge: the most southern z with rock overhead in the middle
    for (let z = 2; z > -1; z -= 0.05) { rc.set(new THREE.Vector3(0, 0.06, z), new THREE.Vector3(0, 1, 0)); const h = rc.intersectObjects(ss)[0]; if (h) { lipZ = z; lipY = h.point.y; break; } }
    expect(lipY).toBeGreaterThanOrEqual(1.6);
    const floor = meshes.find((m) => m.geometry.userData.drape !== undefined)!; // the lit floor (section 18: soft-edged)
    const pos = floor.geometry.attributes.position as THREE.BufferAttribute, col = floor.geometry.attributes.color as THREE.BufferAttribute;
    let solidZ = -Infinity, anyZ = -Infinity, topY = -Infinity;
    for (let i = 0; i < pos.count; i++) { anyZ = Math.max(anyZ, pos.getZ(i)); topY = Math.max(topY, pos.getY(i)); if (col.getW(i) === 1) solidZ = Math.max(solidZ, pos.getZ(i)); }
    expect(solidZ).toBeGreaterThan(lipZ - 0.5); // runs out to under the lip
    expect(solidZ).toBeLessThan(lipZ + 0.35); // its ragged edge, not out on the meadow in front
    expect(anyZ).toBeLessThan(lipZ + 1.1); // the soft skirt thins out within a metre
    expect(topY).toBeLessThan(0.05);
  });
});

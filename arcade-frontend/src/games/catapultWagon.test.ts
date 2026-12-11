// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { sameGeometry } from "./catapultWagon";
import { WAGON_FILE, WAGON_NODES } from "./catapultWagonLogic";

const geo = (pos: number[], idx: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
};

describe("Catapult Wagon batches (P7: one draw per kit mesh for all wagons)", () => {
  it("sameGeometry finds identical meshes (one batch) and tells different ones apart", () => {
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]))).toBe(true);
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 2, 0], [0, 1, 2]))).toBe(false);
    expect(sameGeometry(geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2]), geo([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 2, 1]))).toBe(false);
  });
  it("the kit's four wheels are two shapes (so wagons draw in ≤ 6 calls: frame, arm, 2 wheels, rock, flag)", () => {
    const b = readFileSync(fileURLToPath(new URL(`../../public/models/castle/${WAGON_FILE}.glb`, import.meta.url)));
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8"));
    const wheels = j.nodes.filter((n: { name: string }) => n.name === WAGON_NODES.wheel).map((n: { mesh: number }) => j.meshes[n.mesh].primitives[0]);
    const binAt = 20 + b.readUInt32LE(12) + 8;
    const read = (acc: number, size: number) => { // an accessor's values (floats, or uint16/uint32 indices)
      const a = j.accessors[acc], v = j.bufferViews[a.bufferView], at = binAt + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const out: number[] = [];
      for (let i = 0; i < a.count * size; i++) {
        out.push(a.componentType === 5126 ? b.readFloatLE(at + i * 4) : a.componentType === 5123 ? b.readUInt16LE(at + i * 2)
          : a.componentType === 5121 ? b.readUInt8(at + i) : b.readUInt32LE(at + i * 4));
      }
      return out;
    };
    const geoOf = (p: any) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(read(p.attributes.POSITION, 3), 3));
      if (p.attributes.TEXCOORD_0 != null) g.setAttribute("uv", new THREE.Float32BufferAttribute(read(p.attributes.TEXCOORD_0, 2), 2));
      g.setIndex(read(p.indices, 1));
      return g;
    };
    expect(wheels).toHaveLength(4);
    // the near pair is one shape, the far pair (mirrored in the kit) another: 2 wheel batches
    const gs = wheels.map(geoOf);
    const kinds: THREE.BufferGeometry[] = [];
    for (const g of gs) if (!kinds.some((k) => sameGeometry(k, g))) kinds.push(g);
    expect(kinds).toHaveLength(2);
    expect(sameGeometry(gs[0], gs[1])).toBe(true);
    expect(sameGeometry(gs[2], gs[3])).toBe(true);
    expect(sameGeometry(geoOf(j.meshes[j.nodes.find((n: { name: string }) => n.name === WAGON_NODES.arm).mesh].primitives[0]), gs[0])).toBe(false);
    // frame + arm + 2 wheels + rock + flag
    expect(2 + kinds.length + 2).toBeLessThanOrEqual(6);
  });
});

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FLIGHT_CAP, SHOOT } from "./arrowFlightLogic";
import { GROUND_CLIP, StuckArrows } from "./groundMarks3d";
import { archerLoose, CAP, KIND, MarkPool } from "./groundMarksLogic";

describe("stuck arrows (docs/art/shroom-world.md step 8)", () => {
  it("drop the buried part of the shaft: the 2D ground can't hide it, so it would read twice as long", () => {
    const arrows = new StuckArrows(4);
    const parts = arrows.group.children as THREE.InstancedMesh[];
    expect(parts.length).toBe(5); // shaft, head, three vanes
    for (const im of parts) {
      const sh = { vertexShader: "void main() {\n#include <project_vertex>\n}", fragmentShader: "void main() {\n}" } as any;
      (im.material as THREE.Material).onBeforeCompile(sh, {} as any);
      expect(sh.vertexShader).toContain("vGroundY = (modelMatrix * instanceMatrix");
      expect(sh.fragmentShader).toContain(GROUND_CLIP);
    }
  });
});

describe("flying arrows (SW18): the stuck arrows' instanced parts, one model in flight and stuck", () => {
  it("room for every stuck arrow plus FLIGHT_CAP nocked or flying; drawn with the same parts and scale", () => {
    const arrows = new StuckArrows();
    const parts = arrows.group.children as THREE.InstancedMesh[];
    expect(parts[0].instanceMatrix.count).toBe(CAP + FLIGHT_CAP);
    const pool = new MarkPool(CAP, () => 0.3);
    const stuck = pool.spawn(KIND.arrow, 100, 100, 0);
    stuck.size = 22.4; stuck.tilt = 1.2; stuck.bury = 0.7;
    const a = pool.flights.nock(0, 0, 0, SHOOT.release, 22.4);
    const b = pool.flights.nock(50, 0, 0, SHOOT.release, 22.4);
    archerLoose(pool, b, () => 0.3, 0, 400, 150, 0, 10, 32, () => true);
    arrows.update(pool, 100);
    expect(parts[0].count).toBe(3); // stuck + nocked + flying
    const s = new THREE.Vector3(), m = new THREE.Matrix4();
    const scales = [0, 1, 2].map((i) => { parts[0].getMatrixAt(i, m); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); return s.z; });
    expect(new Set(scales.map((v) => v.toFixed(6))).size).toBe(1); // the same arrow, the same scale, flying or stuck
    pool.flights.free(a);
    arrows.update(pool, 100);
    expect(parts[0].count).toBe(2);
  });
});

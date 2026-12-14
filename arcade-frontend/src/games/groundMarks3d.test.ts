import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GROUND_CLIP, StuckArrows } from "./groundMarks3d";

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

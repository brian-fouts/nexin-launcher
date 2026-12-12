import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WagonFleet } from "./catapultWagon";

// the Menagerie's copy of the arcade's catapultWagon.ts (same shader fix, verifier 2026-12-12)
describe("the wagons' instanced shader compiles with or without the grain texture", () => {
  for (const grain of [null, new THREE.Texture()]) {
    it(`declares and sets vPlayerC / vFadeC wherever it reads them (grain ${grain ? "loaded" : "missing"})`, () => {
      const fleet = new WagonFleet(1) as unknown as { kit: unknown; grain: THREE.Texture | null; instancedStone(): THREE.MeshStandardMaterial };
      const wagon = new THREE.Group();
      wagon.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
      fleet.kit = { wagon, rock: new THREE.Group(), flag: new THREE.Group() };
      fleet.grain = grain;
      const m = fleet.instancedStone();
      const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      m.onBeforeCompile(sh as never, {} as never);
      expect(sh.fragmentShader).toMatch(/discard/);
      for (const v of ["vPlayerC", "vFadeC"]) {
        expect(sh.fragmentShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`${v} = a(Player|Fade);`));
      }
    });
  }
});

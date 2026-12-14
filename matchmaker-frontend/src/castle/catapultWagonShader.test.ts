import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { WagonFleet, WAGON_SLOTS } from "./catapultWagon";
import { WAGON_PARTS } from "./catapultWagonLogic";

// the Menagerie's copy of the arcade's catapultWagon.ts: the merged battle-LOD wagon (OW14, CTO 6d24f582)
type Fleet = { kit: unknown; grain: THREE.Texture | null; instancedStone(merged?: boolean): THREE.MeshStandardMaterial };
const fleetWith = (grain: THREE.Texture | null): Fleet => {
  const fleet = new WagonFleet(1) as unknown as Fleet;
  const wagon = new THREE.Group();
  wagon.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  fleet.kit = { wagon, rock: new THREE.Group(), flag: new THREE.Group() };
  fleet.grain = grain;
  return fleet;
};
const compile = (m: THREE.Material) => {
  const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as never, {} as never);
  return sh;
};

describe("the Menagerie wagon's merged shader (one geometry, part matrices per instance)", () => {
  for (const grain of [null, new THREE.Texture()]) {
    it(`declares and sets vPlayerC / vFadeC wherever it reads them (grain ${grain ? "loaded" : "missing"})`, () => {
      const sh = compile(fleetWith(grain).instancedStone(true));
      expect(sh.fragmentShader).toMatch(/discard/);
      for (const v of ["vPlayerC", "vFadeC"]) {
        expect(sh.fragmentShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`varying (vec3|float) ${v};`));
        expect(sh.vertexShader).toMatch(new RegExp(`${v} = a(Player|Fade);`));
      }
    });
  }
  it("each vertex's part index picks its instance's part matrix (texelFetch by gl_InstanceID); normals move with it", () => {
    const sh = compile(fleetWith(null).instancedStone(true));
    expect(sh.vertexShader).toMatch(/attribute float aPart;/);
    expect(sh.vertexShader).toMatch(/wagonPart\(int\(aPart \+ 0\.5\)\)/);
    expect(sh.vertexShader).toMatch(/texelFetch\(uParts, ivec2\(x, y\), 0\)/);
    expect(sh.vertexShader).toMatch(/gl_InstanceID/);
    expect(sh.vertexShader).toMatch(/objectNormal = mat3\(partM\) \* objectNormal;/);
    expect(sh.vertexShader).toMatch(/transformed = \(partM \* vec4\(transformed, 1\.0\)\)\.xyz;/);
    expect(sh.uniforms.uParts).toBeTruthy();
  });
  it("the part slots are the wagon's parts plus the frame", () => {
    expect(WAGON_SLOTS).toEqual([...WAGON_PARTS, "frame"]);
  });
});

// Verifier 6a: in the human view the torch pool is drawn on the ground in the server's shape and ends at R, the
// detection edge (N13 pool 1 - 0.6 (d/R)^2; seen where light >= T_detect, i.e. inside R).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GROUND_POOLS, GROUND_POOL_EDGE, groundMaterial, groundPoolShape, type GroundPools } from "./fangMaterials";
import { POOL_EDGE, T_DETECT } from "../games/fangSun";

const compiled = () => {
  const m = groundMaterial({ get: () => new THREE.Texture() } as any);
  const lib = THREE.ShaderLib.physical;
  const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
  m.onBeforeCompile(sh, undefined as any);
  return { m, sh };
};

describe("ground torch pools (human view)", () => {
  it("follow the server's pool shape and are clearly lit at 0.95 R, gone at 1.05 R", () => {
    for (const x of [0, 0.3, 0.6, 0.9]) expect(groundPoolShape(x)).toBeCloseTo(1 - 0.6 * x * x, 9);
    const server = (x: number) => (x <= 1 ? 1 - POOL_EDGE * x * x : 0);
    expect(server(0.95)).toBeGreaterThanOrEqual(T_DETECT); // the vampire is seen at 0.95 R ...
    expect(groundPoolShape(0.95)).toBeGreaterThan(0.6 * server(0.95)); // ... where the ground clearly looks lit
    expect(groundPoolShape(0.95)).toBeGreaterThan(0.25); // at least a quarter of the centre's light added
    expect(groundPoolShape(1.0)).toBe(0);
    expect(groundPoolShape(1.05)).toBe(0); // ... and not at 1.05 R, where the ground is unlit moonlight
    let prev = 1;
    for (let i = 0; i <= 1000; i++) { const v = groundPoolShape(i / 1000); expect(v).toBeLessThanOrEqual(prev + 1e-12); prev = v; } // no ring
    expect(GROUND_POOL_EDGE).toBeGreaterThanOrEqual(0.9);
  });
  it("the shader runs that shape for every pool and takes the point lights off the ground", () => {
    const { m, sh } = compiled();
    expect(sh.fragmentShader).toContain("directLight.color *= gPointScale;");
    expect(sh.fragmentShader).toContain(`uniform vec4 gPoolPos[${GROUND_POOLS}]`);
    expect(sh.fragmentShader).toContain("max(0.0, 1.0 - 0.6 * x * x)");
    expect(sh.fragmentShader).toContain(`clamp((x - ${GROUND_POOL_EDGE.toFixed(2)})`);
    expect(sh.fragmentShader).toContain("reflectedLight.directDiffuse += fangPool");
    expect(sh.fragmentShader).not.toContain("#include <lights_fragment_begin>");
    const u = m.userData.pools as GroundPools;
    expect(sh.uniforms.gPoolPos).toBe(u.gPoolPos);
    expect(u.gPointScale.value).toBe(1); // the vampire view's approved point-light pools stay until the scene says human
    expect(u.gPoolPos.value.every((p) => p.w === 0)).toBe(true);
  });
});

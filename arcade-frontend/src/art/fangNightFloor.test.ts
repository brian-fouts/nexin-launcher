// Step 11 task 2 (art-director 2026-12-19): in the vampire's night vision a vampire in moonlight read as a black figure
// (0.06 on screen): its cloth's albedo is ~0.006. Night vision lifts dark albedo on vampires only (no glow, rim or
// fresnel); skin is untouched, so the cloth stays darker than the pale hands; the human view is unchanged (uNvLift 0).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { NV_FLOOR, addNvFloor, nvLifted } from "./fangMaterials";
import { HIDE } from "../games/fangLogic";
import { ROOF_LIFT, roofMaterial } from "./fangBuildings";

describe("night vision's albedo floor on vampires", () => {
  it("cloth lifts to ~0.03, skin stays, nothing changes without night vision", () => {
    expect(nvLifted(0.006, 1)).toBeCloseTo(0.006 * NV_FLOOR.keep + NV_FLOOR.add, 9);
    expect(nvLifted(0.006, 1)).toBeGreaterThan(0.03);
    expect(nvLifted(0.15, 1)).toBe(0.15);
    expect(nvLifted(0.006, 0)).toBe(0.006);
    expect(nvLifted(0.006, 1)).toBeLessThan(nvLifted(0.15, 1) / 3); // cloth darker than skin
    for (let d = 0; d <= 1; d += 0.01) expect(nvLifted(d, 1)).toBeGreaterThanOrEqual(d); // never darker
  });
  it("the own vampire's hidden look (x HIDE.lum after the floor) still differs >= 30% from exposed", () => {
    const exposed = nvLifted(0.006, 1), hidden = exposed * HIDE.lum;
    expect(1 - hidden / exposed).toBeGreaterThanOrEqual(0.3);
  });
  it("shader: albedo only, after the map, by uNvLift; no emissive or rim", () => {
    const m = addNvFloor(new THREE.MeshStandardMaterial(), { uNvLift: { value: 0 } });
    const lib = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
    m.onBeforeCompile(sh, undefined as any);
    expect(sh.fragmentShader).toContain("uniform float uNvLift;");
    expect(sh.fragmentShader).toContain("diffuseColor.rgb = max(diffuseColor.rgb, mix(diffuseColor.rgb, diffuseColor.rgb * 0.500 + vec3(0.0300), uNvLift));");
    expect(sh.fragmentShader).not.toMatch(/totalEmissiveRadiance \+=|fresnel/i);
    expect(m.customProgramCacheKey()).toContain("fang-nvfloor");
    expect(addNvFloor(m, { uNvLift: { value: 0 } })).toBe(m); // once
  });
});

describe("storehouse roof: no black slab at night", () => {
  it("the compressed bark is lifted uniformly (flecks stay compressed)", () => {
    expect(ROOF_LIFT).toBe(2.9); // art 20: textured, the roof read paler than the walls (15 fix 2 had 3.35, was 2.4)
    const m = roofMaterial(new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
    m.onBeforeCompile(sh, undefined as any);
    expect(sh.fragmentShader).toContain("#define ROOF_LIFT 2.90");
    expect(sh.fragmentShader).toContain("ROOF_LIFT * min( sampledDiffuseColor.rgb, vec3( 0.07 ) + 0.25 * max(");
  });
});

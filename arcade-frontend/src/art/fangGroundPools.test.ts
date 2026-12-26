// Verifier + art-director 6a: in the human view the torch pool is firelight drawn on the ground (and on the actors
// standing in it), brightness (1 - 0.6 x^2)^2.2, gone at R, the detection edge (N13; seen where light >= T_detect,
// i.e. inside R). Flicker moves the brightness only, never the radius; overlapping pools take the brighter, capped.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  GROUND_POOLS, POOL_CAP, POOL_COLORS, POOL_FADE, POOL_FIRM, addPools, groundMaterial, makePools, poolBrightness, poolBrightnessFirm, poolHueAt, poolColor, poolCombine,
  poolFlicker, poolFlickerAt, poolLight, poolPhase, type GroundPools,
} from "./fangMaterials";

const physical = () => {
  const lib = THREE.ShaderLib.physical;
  return { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
};
const compiled = () => {
  const m = groundMaterial({ get: () => new THREE.Texture() } as any);
  const sh = physical();
  m.onBeforeCompile(sh, undefined as any);
  return { m, sh };
};

describe("torch pools as firelight (human view)", () => {
  it("brightness is (1 - 0.6 x^2)^2.2 inside the fade, monotone, and nothing at or past R", () => {
    for (const x of [0, 0.3, 0.5, 0.7, 0.9]) expect(poolBrightness(x)).toBeCloseTo((1 - 0.6 * x * x) ** 2.2, 12);
    expect(POOL_FADE).toBe(0.92);
    expect(poolBrightness(0.96)).toBeCloseTo((1 - 0.6 * 0.96 ** 2) ** 2.2 * 0.5, 12); // halfway down the smoothstep
    expect(poolBrightness(1)).toBe(0);
    expect(poolBrightness(1.0001)).toBe(0);
    expect(poolBrightness(1.5)).toBe(0);
    let prev = 1;
    for (let i = 0; i <= 2000; i++) { const v = poolBrightness(i / 1000); expect(v).toBeLessThanOrEqual(prev + 1e-12); prev = v; } // no ring
    // the targets' shape: 0.5 R about 70% of the centre, 0.9 R about a quarter
    expect(poolBrightness(0.5)).toBeCloseTo(0.699, 3);
    expect(poolBrightness(0.9)).toBeCloseTo(0.231, 3);
  });
  it("flicker changes brightness only: the lit radius is the same at every instant, the rim is steady", () => {
    for (let t = 0; t < 10; t += 0.037) {
      const phi = poolPhase(3);
      const f = poolFlicker(t, phi);
      expect(Math.abs(f - 1)).toBeLessThanOrEqual(0.065 + 1e-12);
      for (const x of [0.9, 0.95, 0.99]) expect(poolFlickerAt(x, t, phi)).toBe(1); // the rim never moves
      expect(poolFlickerAt(0.5, t, phi)).toBe(f);
      // lit exactly up to R and never past it, whatever the flicker
      expect(poolBrightness(0.999) * poolFlickerAt(0.999, t, phi)).toBeGreaterThan(0);
      expect(poolBrightness(1) * poolFlickerAt(1, t, phi)).toBe(0);
    }
    expect(poolPhase(0)).not.toBeCloseTo(poolPhase(1), 1); // neighbours don't pulse together
  });
  it("the light added rises with f, from 0 to 1 (the bench-fitted display -> light map)", () => {
    expect(poolLight(0)).toBe(0);
    expect(poolLight(1)).toBeCloseTo(1, 12);
    let prev = 0;
    for (let i = 1; i <= 100; i++) { const v = poolLight(i / 100); expect(v).toBeGreaterThan(prev); prev = v; }
    // relative to the hot spot: 0.5 R ~0.40, 0.9 R ~0.07 (screen luma 0.43 and 0.18 on the bench)
    expect(poolLight(poolBrightness(0.5)) / poolLight(poolBrightness(0.125))).toBeCloseTo(0.396, 2);
    expect(poolLight(poolBrightness(0.9)) / poolLight(poolBrightness(0.125))).toBeCloseTo(0.07, 2);
  });
  it("overlapping pools combine by max, capped", () => {
    expect(poolCombine([0.4, 0.7])).toBe(0.7);
    expect(poolCombine([0.4, 0.4])).toBe(0.4); // never summed
    expect(poolCombine([1.2, 0.3])).toBe(POOL_CAP);
    expect(POOL_CAP).toBeGreaterThan(1); // a lone torch's centre itself is never clipped, only its flicker peaks
    expect(POOL_CAP).toBeLessThan(1.065);
    expect(poolCombine([])).toBe(0);
  });
  it("the colour runs centre -> mid at 0.5 R -> rim from 0.9 R", () => {
    const hex = (x: number) => "#" + poolColor(x).getHexString();
    expect(hex(0)).toBe(POOL_COLORS.centre);
    expect(hex(0.5)).toBe(POOL_COLORS.mid);
    expect(hex(0.9)).toBe(POOL_COLORS.rim);
    expect(hex(1)).toBe(POOL_COLORS.rim);
  });
  it("the colour is taken from the brightness: where two lights are as bright there is one colour, and none is paler than firelight", () => {
    for (let x = 0; x <= 0.9; x += 0.01) { expect(poolHueAt(poolBrightness(x))).toBeCloseTo(Math.max(0.6, x), 6); const a = poolColor(Math.max(0.6, x)), b = poolColor(poolHueAt(poolBrightness(x))); for (const k of ["r", "g", "b"] as const) expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(0.05 * a[k]); }
    expect([poolHueAt(0), poolHueAt(POOL_CAP)]).toEqual([1, 0.6]); expect([1, 0.5, 0.25, 0].map((v) => poolHueAt(v, true))).toEqual([0.5, 0.5, 0.7, 0.9]);
    for (const m of [compiled().sh.fragmentShader as string]) { expect(m.match(/float bx/g)).toHaveLength(1); expect(m).not.toContain("bx = x"); expect(m).toContain("max(0.6, min(1.0, sqrt(max(0.0, 1.0 - pow(min(best, 1.0), 0.45455)"); }
  });
  it("night vision caps a light before it flickers, in both loops, so a brazier's ground breathes as a torch's; the people's view doesn't", () => {
    const m = compiled().sh.fragmentShader as string;
    expect(m).toContain("if (gPoolFirm >= 1.0) return min(1.0, k.x * (1.0 - smoothstep(0.680, 1.000, x))) * mix("); expect(m).toContain("v = mix(v, min(1.0, v), gPoolFirm) * mix(fl, 1.0, smoothstep(0.8, 0.9, x));");
  });
  it("the ground shader runs that maths for every pool and multiplies the ground colour; point lights off the ground", () => {
    const { m, sh } = compiled();
    expect(sh.fragmentShader).toContain("directLight.color *= gPointScale;");
    expect(sh.fragmentShader).toContain(`uniform vec4 gPoolPos[${GROUND_POOLS}]`);
    expect(sh.fragmentShader).toContain("pow(max(0.0, 1.0 - 0.6 * x * x), 2.200)");
    expect(sh.fragmentShader).toContain("smoothstep(0.920, 1.0, x)");
    expect(sh.fragmentShader).toContain("if (x >= 1.0) continue;");
    expect(sh.fragmentShader).toContain("if (v > best)"); // max, not a sum
    expect(sh.fragmentShader).toContain("min(best, 1.030)");
    expect(sh.fragmentShader).toContain("col = mix(col, vec3(1.0), gPoolWhite)"); // saturation <= 0.50 inside (white share per view)
    expect(sh.fragmentShader).toContain("(best * best * best * best + 0.4 * best) / 1.4"); // poolLight
    expect(sh.fragmentShader).toContain("mix(fl, 1.0, smoothstep(0.8, 0.9, x))"); // flicker inside 0.9 R only
    expect(sh.fragmentShader).toContain("vec3 fangPl = fangPoolLight(vFangWp);");
    expect(sh.fragmentShader).toContain("reflectedLight.directDiffuse += fangPl * BRDF_Lambert(material.diffuseColor)"); // x the ground colour
    expect(sh.fragmentShader).not.toContain("#include <lights_fragment_begin>");
    const u = m.userData.pools as GroundPools;
    expect(sh.uniforms.gPoolPos).toBe(u.gPoolPos);
    expect(u.gPointScale.value).toBe(1); // the vampire view's approved point-light pools stay until the scene says human
    expect(u.gPoolPos.value.every((p) => p.w === 0)).toBe(true);
  });
  it("actors get the same pool light, on top of their own patch (the dye), sharing the ground's uniforms", () => {
    const pools = makePools();
    const mat = new THREE.MeshStandardMaterial();
    let dyed = false;
    mat.onBeforeCompile = () => { dyed = true; };
    mat.customProgramCacheKey = () => "dye-x";
    addPools(mat, pools);
    addPools(mat, pools); // once
    const sh = physical();
    mat.onBeforeCompile(sh, undefined as any);
    expect(dyed).toBe(true);
    expect(sh.fragmentShader.match(/fangPoolLight\(vFangPw\)/g)?.length).toBe(1);
    expect(sh.fragmentShader).toContain("directLight.color *= gPointScale;");
    expect(sh.uniforms.gPoolK).toBe(pools.gPoolK);
    expect(mat.customProgramCacheKey()).toBe("dye-x|pools");
    expect(addPools(new THREE.MeshBasicMaterial(), pools).userData.fangPools).toBeUndefined(); // unlit: left alone
  });
});

// Step 11 task 1: one truth in both views. Night vision draws the same ground pools (same places, same R) with the
// firmer edge of art 1.4b; before, it showed only the 4 point lights nearest the camera's focus.
describe("torch pools: night vision's firm edge on the same pools", () => {
  it("flat to POOL_FIRM[0], down to 0 at R, monotone (no ring)", () => {
    expect(POOL_FIRM).toEqual([0.68, 1.0]);
    for (const x of [0, 0.3, 0.6, 0.68]) expect(poolBrightnessFirm(x)).toBe(1);
    expect(poolBrightnessFirm(0.78)).toBeGreaterThan(0.75);
    expect(poolBrightnessFirm(0.92)).toBeLessThan(0.2);
    expect(poolBrightnessFirm(1)).toBe(0);
    let prev = 1;
    for (let i = 0; i <= 1100; i++) { const v = poolBrightnessFirm(i / 1000); expect(v).toBeLessThanOrEqual(prev + 1e-12); prev = v; }
  });
  it("the shader mixes the soft and the firm pool by gPoolFirm; both views share the pool uniforms", () => {
    const { m, sh } = compiled();
    expect(sh.fragmentShader).toContain("1.0 - smoothstep(0.680, 1.000, x), gPoolFirm);");
    const u = m.userData.pools as GroundPools;
    expect(u.gPoolFirm.value).toBe(0);
    expect(sh.uniforms.gPoolFirm).toBe(u.gPoolFirm);
    expect(sh.uniforms.gPoolWhite).toBe(u.gPoolWhite);
  });
});

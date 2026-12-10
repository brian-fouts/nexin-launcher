import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { isStoneable, stone, stoneAll } from "./stoneShader";

const rock = new THREE.Texture();
/** Runs a material's onBeforeCompile on its own ShaderLib program; returns the patched sources. */
function compiled(m: THREE.Material, lib: keyof typeof THREE.ShaderLib) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib[lib].vertexShader, fragmentShader: THREE.ShaderLib[lib].fragmentShader };
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
  return sh;
}

describe("stone shader (verifier 2026-12-10: castle crack material failed to compile)", () => {
  it("a lit material gets the stone patch", () => {
    const m = stone(new THREE.MeshStandardMaterial(), rock);
    expect(compiled(m, "standard").vertexShader).toContain("vGNorm");
  });

  it("a MeshBasicMaterial is left as is: its program never uses objectNormal", () => {
    const basic = new THREE.MeshBasicMaterial({ color: "#2a2520" });
    expect(isStoneable(basic)).toBe(false);
    const sh = compiled(stone(basic, rock), "basic");
    expect(sh.vertexShader).not.toContain("objectNormal)");
    expect(sh.vertexShader).not.toContain("vGNorm");
    expect(sh.fragmentShader).not.toContain("roughnessFactor");
  });

  it("stoneAll stones the walls and leaves the cracks' basic material alone", () => {
    const root = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const crackMat = new THREE.MeshBasicMaterial();
    const crack = new THREE.Mesh(new THREE.BoxGeometry(), crackMat);
    root.add(wall, crack);
    stoneAll(root, rock, 0.08);
    expect((wall.material as THREE.Material).customProgramCacheKey()).toBe("stone-paint");
    expect(crack.material).toBe(crackMat);
    expect(crack.geometry.getAttribute("aPaint")).toBeUndefined();
  });
});

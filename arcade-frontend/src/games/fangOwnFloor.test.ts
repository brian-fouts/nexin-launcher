import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LIGHT_KEYS } from "../art/fangLogic";
import { NV, SCREEN, VAMP_FLOOR, lightAt, onScreen, vampireFloor } from "./fangLogic";
import { OWN_FLOOR, applyOwnFloor, ownFloor, ownFloorMaterial, type OwnFloorU } from "./fangOwnFloor";

const compile = (m: THREE.Material) => {
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, unknown> };
  m.onBeforeCompile(sh as any, {} as any);
  return sh;
};

describe("own-unit light floor (art 17 step B)", () => {
  it("in every light key, your unit in shade reads at least VAMP_FLOOR.sep above the shaded ground", () => {
    for (const [name, k0] of Object.entries(LIGHT_KEYS)) for (const k of [k0, vampireFloor(k0, 30)]) {
      const g = onScreen(lightAt(k, 0).shade), s = ownFloor(k);
      expect(s, name).toBeGreaterThanOrEqual(1);
      const body = g * s ** NV.screenGamma * (OWN_FLOOR.albedo / SCREEN.groundAlbedo);
      if (s < OWN_FLOOR.max) expect(body - g, name).toBeGreaterThanOrEqual(VAMP_FLOOR.sep - 1e-9);
      expect(body - g, name).toBeLessThan(VAMP_FLOOR.sep + 0.02); // a small step, not a glow
    }
  });
  it("is a floor in the mesh's own lighting: only its own pixels, after its own patches, no rim, halo or extra pass", () => {
    const u: OwnFloorU = { uOwnFloor: { value: 2 } };
    const base = new THREE.MeshStandardMaterial({ name: "body" });
    let prevRan = false;
    base.onBeforeCompile = () => { prevRan = true; };
    const m = ownFloorMaterial(base, u);
    const sh = compile(m);
    expect(prevRan).toBe(true);
    expect(sh.uniforms.uOwnFloor).toBe(u.uOwnFloor);
    const f = sh.fragmentShader;
    expect(f).toContain("max(fangSky - reflectedLight.indirectDiffuse - reflectedLight.directDiffuse, vec3(0.0))");
    expect(f.indexOf("fangSky")).toBeLessThan(f.indexOf("#include <aomap_fragment>")); // inside the lighting, before AO
    expect(sh.vertexShader).toBe(THREE.ShaderLib.standard.vertexShader); // nothing moves past the silhouette
    expect(m.customProgramCacheKey()).toMatch(/^fang-own-body-/);
    expect(m.transparent).toBe(false);
    expect(m.side).toBe(base.side);
  });
  it("is applied to the given unit's materials only (your unit; another player's copy of it never gets it)", () => {
    const u: OwnFloorU = { uOwnFloor: { value: 1 } }, shared = new THREE.MeshStandardMaterial();
    const mine = new THREE.Group(), theirs = new THREE.Group();
    mine.add(new THREE.Mesh(new THREE.BoxGeometry(), shared), new THREE.Mesh(new THREE.BoxGeometry(), shared));
    theirs.add(new THREE.Mesh(new THREE.BoxGeometry(), shared));
    const made: THREE.Material[] = [];
    applyOwnFloor(mine, u, made);
    expect(made.length).toBe(1); // one copy per material
    mine.children.forEach((c) => expect((c as THREE.Mesh).material).toBe(made[0]));
    expect((theirs.children[0] as THREE.Mesh).material).toBe(shared);
    expect(shared.customProgramCacheKey()).not.toMatch(/fang-own/);
  });
});

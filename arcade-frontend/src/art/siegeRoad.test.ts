import { expect, it } from "vitest";
import * as THREE from "three";
import { FINE, roadPicture, roads, showRoads } from "./siegeRoad";

const R = [[[2, 5], [18, 5]]] as const;

it("knows how far the road is, half metre by half metre", () => {
  const a = roadPicture(R, 20), at = (x: number, y: number) => a[y * FINE * 20 * FINE + x * FINE];
  expect(a.length).toBe((20 * FINE) ** 2);
  expect(at(10, 5)).toBeGreaterThan(230); expect(at(10, 7)).toBeLessThan(at(10, 6)); expect(at(10, 7)).toBeGreaterThan(80); expect(at(10, 12)).toBe(0);
});

it("is painted by the ground's own shader, and a map without roads shows none", () => {
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  roads(s);
  expect(s.vertexShader).toContain("vRoadW = "); expect(s.fragmentShader).toContain("texture2D(uRoad, rP"); expect(s.fragmentShader).toContain("uniform sampler2D uRoad");
  showRoads(R, 20); expect(s.uniforms.uRoad.value.image.width).toBe(40); expect(s.uniforms.uRoadM.value).toBe(20);
  showRoads(undefined, 100); expect([...s.uniforms.uRoad.value.image.data]).toEqual([0]);
});

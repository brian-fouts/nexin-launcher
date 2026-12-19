import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CUT_FADE_S, CUT_MAX, Fades, PropCut, capsuleHits, cutAttribute, cutawayMaterial, cylOf } from "./fangCutaway";
import { SCENERY_KINDS, buildScenery, type SceneryRow } from "./fangScenery";

const feet = new THREE.Vector3(0, 0, 0);
const cam = new THREE.Vector3(0, 17, 15); // fangScene CAM: up and back from the hero

describe("the canopy-cut capsule (art 13.10)", () => {
  it("hits what stands between the camera and the hero, within 1.5 m of the line, from the feet to 0.5 m above the head", () => {
    const at = (x: number, z: number, y0: number, y1: number, r = 0.5) => capsuleHits({ x, z, r, y0, y1 }, feet, cam);
    expect(at(0, 7, 6, 10)).toBe(true); // on the line half way up
    expect(at(1.9, 0, 0, 3)).toBe(true); // a slab 1.9 m to the side (0.5 + 1.5 reach)
    expect(at(2.1, 0, 0, 3)).toBe(false);
    expect(at(0, 0, 3.5, 6)).toBe(true); // a crown just over the head
    expect(at(0, -3, 3.5, 6)).toBe(false); // the same crown behind the hero: not between us
    expect(at(0, 0, 20, 24)).toBe(false); // far overhead, above the camera's line
    expect(at(0, -6, 0, 3)).toBe(false); // behind the hero
    expect(at(8, 7, 6, 10)).toBe(false); // well beside the line
    expect(at(0, 7, 0, 1)).toBe(false); // a low thing under the line
  });
  it("agrees with a dense sampled sweep on random cylinders", () => {
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 400; n++) {
      const c = { x: r() * 16 - 8, z: r() * 22 - 6, r: 0.2 + r() * 3, y0: r() * 10, y1: 0 };
      c.y1 = c.y0 + 0.3 + r() * 6;
      let sampled = false;
      for (let h = 0; h <= 2.4 && !sampled; h += 0.1)
        for (let k = 0; k <= 1 && !sampled; k += 0.0025) {
          const x = cam.x * k, y = h * (1 - k) + cam.y * k, z = cam.z * k;
          // distance from the point to the (grown) cylinder: within 1.5 m
          const dr = Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r), dyy = Math.max(0, c.y0 - y, y - c.y1);
          if (dr <= 1.5 - 0.06 && dyy <= 1.5 - 0.06) sampled = true;
        }
      if (sampled) expect(capsuleHits(c, feet, cam)).toBe(true); // never misses what the sweep touches
    }
  });
});

describe("fades: 0.25 s both ways, never a jump", () => {
  it("moves at most CUT_MAX per 0.25 s and stops at its goal", () => {
    const f = new Fades();
    const i = f.add();
    f.aim(i, true);
    const seen: number[] = [];
    for (let k = 0; k < 20; k++) f.step(1 / 60, (_, v) => seen.push(v));
    expect(seen.at(-1)).toBeCloseTo(CUT_MAX);
    expect(seen.length).toBeGreaterThanOrEqual(Math.round(CUT_FADE_S * 60)); // 15 frames (16 with rounding)
    expect(seen.length).toBeLessThanOrEqual(Math.round(CUT_FADE_S * 60) + 1);
    for (let k = 1; k < seen.length; k++) expect(seen[k] - seen[k - 1]).toBeLessThanOrEqual(CUT_MAX / (CUT_FADE_S * 60) + 1e-9);
    f.aim(i, false);
    f.step(0.1, () => {});
    expect(f.cut[i]).toBeGreaterThan(0); // half way back, not popped
    expect(f.moving).toBe(1);
  });
});

describe("the cut shader", () => {
  it("reads aCut, keeps the tree below 2.2 m, screen-door discards, and chains the material's own patch", () => {
    const m = new THREE.MeshStandardMaterial();
    let own = false;
    m.onBeforeCompile = () => { own = true; };
    cutawayMaterial(cutawayMaterial(m)); // twice: patched once
    const shader = { vertexShader: "void main(){\n#include <project_vertex>\n}", fragmentShader: "void main(){\n#include <clipping_planes_fragment>\n}", uniforms: {} } as any;
    m.onBeforeCompile(shader, null as any);
    expect(own).toBe(true);
    expect(shader.vertexShader.match(/attribute float aCut/g)).toHaveLength(1);
    expect(shader.vertexShader).toContain("instanceMatrix[3].y");
    expect(shader.fragmentShader).toContain("smoothstep(2.10, 2.30, vFangCutY)");
    expect(shader.fragmentShader).toContain("discard");
    expect(shader.fragmentShader).not.toContain("gl_FragColor.a"); // no blending: dithered, so no draw-order flicker
    expect(m.customProgramCacheKey()).toContain("|fang-cut");
  });
  it("an unbound aCut reads 0 (solid): the far-LOD bake and anything without the attribute is untouched", () => {
    expect(CUT_MAX).toBeCloseTo(0.85); // stored as the share cut away
    const g = new THREE.BoxGeometry();
    expect(Array.from(cutAttribute(g).array).every((v) => v === 0)).toBe(true);
  });
});

describe("tall props fade whole, short ones never", () => {
  it("PropCut fades the span of a tall rock on the line and leaves a low one", () => {
    const tall = new THREE.BoxGeometry(2, 3, 2).translate(0, 1.5, 2.5).toNonIndexed();
    const low = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 4).toNonIndexed();
    const merged = new THREE.BufferGeometry();
    const pos = new Float32Array([...(tall.attributes.position.array as Float32Array), ...(low.attributes.position.array as Float32Array)]);
    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const cut = new PropCut();
    cut.addMerged([tall, low], merged, [cylOf(tall), cylOf(low)]);
    expect(cut.count).toBe(1); // the low one is not a candidate at all
    let t = 1000;
    cut.update(cam, feet, t);
    for (let k = 0; k < 20; k++) cut.update(cam, feet, (t += 16));
    const a = merged.getAttribute("aCut").array as Float32Array, n = tall.attributes.position.count;
    expect(a[0]).toBeCloseTo(CUT_MAX);
    expect(a[n - 1]).toBeCloseTo(CUT_MAX);
    expect(a[n]).toBe(0);
    expect(cut.cut).toBe(1);
    cut.update(cam, new THREE.Vector3(40, 0, 0), (t += 16));
    expect(cut.cut).toBe(0);
  });
  it("the s3 outcrop: the slab between the camera and the hero fades, the one behind the hero does not", () => {
    const front = cylOf(new THREE.BoxGeometry(4, 2.6, 4).translate(0, 1.3, 4.1)); // 4 m south (toward the camera)
    const back = cylOf(new THREE.BoxGeometry(4, 2.2, 3.5).translate(0, 1.1, -4.2)); // 4.2 m north
    expect(capsuleHits(front, feet, cam)).toBe(true);
    expect(capsuleHits(back, feet, cam)).toBe(false);
  });
  it("buildScenery registers rows over 2 m (all their materials) and the drawn meshes still cast nothing", () => {
    expect(SCENERY_KINDS.boulder.h[0] * 1.6).toBeGreaterThan(2);
    const rows: SceneryRow[] = [["boulder", 0, -7, 0, 0, 1.6], ["boulder", 6, -3, 0, 0, 1], ["stump", 3, -3, 0, 0, 1]];
    const mats = { bark: new THREE.MeshBasicMaterial(), planks: new THREE.MeshBasicMaterial(), rock: new THREE.MeshBasicMaterial(), crypt: new THREE.MeshBasicMaterial(), cards: new THREE.MeshBasicMaterial() };
    const cut = new PropCut();
    const { meshes } = buildScenery(rows, () => 0, mats, new THREE.MeshBasicMaterial(), cut);
    expect(cut.count).toBe(1);
    for (const m of meshes) if (m.name !== "scenery-caster") { expect(m.castShadow).toBe(false); expect(m.geometry.getAttribute("aCut")).toBeTruthy(); }
  });
});

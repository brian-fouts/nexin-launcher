import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CUT_FADE_S, CUT_HOLD_M, CUT_MAX, CUT_R_M, Fades, ROCK_MIN_M, RoofCut, roofCells, TREE_KEEP_M, PropCut, capsuleHits, cutAttribute, cutawayMaterial, cylOf } from "./fangCutaway";
import { CAM } from "../games/fangScene";
import { SCENERY_KINDS, buildScenery, type SceneryRow } from "./fangScenery";

const feet = new THREE.Vector3(0, 0, 0);
const cam = new THREE.Vector3(0, CAM.up, CAM.back); // the game camera: up and back from the hero

describe("the canopy-cut capsule (art 13.10)", () => {
  it("hits what stands between the camera and the hero, within 0.75 m of the line (1.5 m thick), from the feet to 0.5 m above the head", () => {
    const at = (x: number, z: number, y0: number, y1: number, r = 0.5) => capsuleHits({ x, z, r, y0, y1 }, feet, cam);
    expect(at(0, 7, 6, 10)).toBe(true); // on the line half way up
    expect(at(1.2, 0, 0, 3)).toBe(true); // a slab 1.2 m to the side (0.5 + 0.75 reach)
    expect(at(1.3, 0, 0, 3)).toBe(false);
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
          // distance from the point to the (grown) cylinder: within CUT_R_M
          const dr = Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r), dyy = Math.max(0, c.y0 - y, y - c.y1);
          if (dr <= CUT_R_M - 0.06 && dyy <= CUT_R_M - 0.06) sampled = true;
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
  it("reads aCut, keeps the tree below 2.2 m (hard: no dithered band), screen-door discards, and chains the material's own patch", () => {
    const m = new THREE.MeshStandardMaterial();
    let own = false;
    m.onBeforeCompile = () => { own = true; };
    cutawayMaterial(cutawayMaterial(m)); // twice: patched once
    const shader = { vertexShader: "void main(){\n#include <project_vertex>\n}", fragmentShader: "void main(){\n#include <clipping_planes_fragment>\n}", uniforms: {} } as any;
    m.onBeforeCompile(shader, null as any);
    expect(own).toBe(true);
    expect(shader.vertexShader.match(/attribute float aCut/g)).toHaveLength(1);
    expect(shader.vertexShader).toContain("instanceMatrix[3].y");
    expect(shader.fragmentShader).toContain("step(2.20, vFangCutY)");
    expect(shader.fragmentShader).not.toContain("smoothstep"); // a band would stay dithered at rest
    expect(shader.fragmentShader).toContain("if (fangKeep < 0.004) discard;"); // the rule the next test mirrors
    expect(shader.fragmentShader).toContain("if (fangKeep < 0.996) {");
    expect(shader.fragmentShader).toContain("discard");
    expect(shader.fragmentShader).not.toContain("gl_FragColor.a"); // no blending: dithered, so no draw-order flicker
    expect(m.customProgramCacheKey()).toContain("|fang-cut");
  });
  it("a tree material reads its forest's cut texture per piece and instance row", () => {
    const tex = new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat);
    const m = cutawayMaterial(new THREE.MeshStandardMaterial(), { tex });
    const shader = { vertexShader: "void main(){\n#include <project_vertex>\n}", fragmentShader: "void main(){\n#include <clipping_planes_fragment>\n}", uniforms: {} } as any;
    m.onBeforeCompile(shader, null as any);
    expect(shader.uniforms.fangCutTex.value).toBe(tex);
    expect(shader.vertexShader).toContain("texelFetch(fangCutTex, ivec2(int(aPiece + 0.5), int(aTreeRow + 0.5)), 0).r");
    expect(shader.vertexShader).not.toContain("attribute float aCut");
    expect(m.customProgramCacheKey()).toContain("|fang-cut-tree");
  });
  it("at rest nothing is dithered: gone keeps no pixel, solid keeps all (round 2: no dot grid on screen)", () => {
    // the fragment rule, in JS: keep = 1 - cut above TREE_KEEP_M; discard when keep < 0.004, dither when < 0.996
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const kept = (cut: number, y: number) => {
      const keep = 1 - cut * (y >= TREE_KEEP_M ? 1 : 0);
      if (keep < 0.004) return 0;
      if (keep >= 0.996) return 16;
      return BAYER.filter((b) => (b + 0.5) / 16 < keep).length;
    };
    expect(kept(CUT_MAX, 5)).toBe(0); // faded: every pixel gone
    expect(kept(Math.round(CUT_MAX * 255) / 255, 2.21)).toBe(0); // as stored in the R8 texture, right above the line
    expect(kept(CUT_MAX, 2.19)).toBe(16); // the trunk below 2.2 m: whole
    expect(kept(0, 5)).toBe(16); // solid
    expect(kept(0.5, 5)).toBe(8); // mid-fade only: half the screen door
  });
  it("an unbound aCut reads 0 (solid): the far-LOD bake and anything without the attribute is untouched", () => {
    expect(CUT_MAX).toBe(1); // a finished fade is gone, not a 15 % screen door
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
  it("art 17 B: a rock joins at any height: a low boulder hiding a lying vampire fades, one off the line does not", () => {
    const lowFront = cylOf(new THREE.BoxGeometry(1.6, 0.9, 1.2).translate(0, 0.45, 1.1)); // just south of a lying body
    const lowAside = cylOf(new THREE.BoxGeometry(1.6, 0.9, 1.2).translate(4, 0.45, 1.1));
    const g = [lowFront, lowAside].map((c) => new THREE.BoxGeometry(1, 1, 1).toNonIndexed().translate(c!.x, 0.45, c!.z));
    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(new Float32Array([...(g[0].attributes.position.array as Float32Array), ...(g[1].attributes.position.array as Float32Array)]), 3));
    const cut = new PropCut();
    cut.addMerged(g, merged, [lowFront, lowAside], ROCK_MIN_M);
    expect(cut.count).toBe(2);
    const lying = new THREE.Vector3(0, 0, 0);
    let t = 1000;
    for (let k = 0; k < 20; k++) cut.update(cam, lying, (t += 16));
    expect(cut.cut).toBe(1);
    const a = merged.getAttribute("aCut").array as Float32Array;
    expect(a[0]).toBeCloseTo(CUT_MAX);
    expect(a[a.length - 1]).toBe(0);
  });
  it("buildScenery registers rows over 2 m and rocks at any height (all their materials); the drawn meshes still cast nothing", () => {
    expect(SCENERY_KINDS.boulder.h[0] * 1.6).toBeGreaterThan(2);
    const rows: SceneryRow[] = [["boulder", 0, -7, 0, 0, 1.6], ["boulder", 6, -3, 0, 0, 1], ["stump", 3, -3, 0, 0, 1]];
    const mats = { bark: new THREE.MeshBasicMaterial(), planks: new THREE.MeshBasicMaterial(), rock: new THREE.MeshBasicMaterial(), crypt: new THREE.MeshBasicMaterial(), cards: new THREE.MeshBasicMaterial() };
    const cut = new PropCut();
    const { meshes } = buildScenery(rows, () => 0, mats, new THREE.MeshBasicMaterial(), cut);
    expect(cut.count).toBe(2); // both boulders (art 17 B: rocks at any height), not the stump
    for (const m of meshes) if (m.name !== "scenery-caster") { expect(m.castShadow).toBe(false); expect(m.geometry.getAttribute("aCut")).toBeTruthy(); }
  });
});

describe("the bench's &walk (canopy-cut motion review)", () => {
  it("walks the leg at 1.4 m/s out and back, facing the way it goes", async () => {
    const { walkPos } = await import("../games/fangBenchPage");
    expect(walkPos(0, 14)).toEqual({ f: 0, dir: 1 });
    expect(walkPos(5, 14)).toEqual({ f: 0.5, dir: 1 }); // 7 m in 5 s
    expect(walkPos(15, 14).dir).toBe(-1);
    expect(walkPos(15, 14).f).toBeCloseTo(0.5);
    expect(walkPos(20, 14).f).toBeCloseTo(0); // back at the start
    expect(walkPos(3, 0)).toEqual({ f: 0, dir: 1 }); // no walk: stands
  });
});

describe("no dither left at rest (live 2026-12-20: a dot pattern stayed with the hero standing still)", () => {
  // a 3 m rock whose edge the capsule just reaches: the hero jitters 1 cm across that edge every frame
  const edge = (cut: PropCut | RoofCut, a: THREE.BufferAttribute, from: number) => {
    let t = 1000;
    const seen: number[] = [];
    for (let k = 0; k < 240; k++) { // 4 s at 60 fps
      const f = new THREE.Vector3(from + (k % 2 ? 0.01 : -0.01), 0, 0);
      cut.update(new THREE.Vector3(f.x, CAM.up, CAM.back), f, (t += 1000 / 60));
      if (k >= 180) seen.push(a.getX(0));
    }
    return seen;
  };
  it("a prop on the capsule's edge settles gone or solid and stays (hysteresis CUT_HOLD_M), never left mid-fade", () => {
    const g = new THREE.BoxGeometry(1, 3, 1).translate(0, 1.5, 3).toNonIndexed(), cut = new PropCut();
    const a = cutAttribute(g), c = cylOf(g);
    cut.add(c, [{ a, start: 0, count: g.attributes.position.count }]);
    const seen = edge(cut, a, c.x - c.r - CUT_R_M); // the hero's line runs past the rock's side at the capsule radius
    expect(seen.every((v) => v === 0 || v === CUT_MAX)).toBe(true);
    expect(new Set(seen).size).toBe(1);
  });
  it("the same for a nest roof", () => {
    const g = new THREE.BoxGeometry(4, 0.5, 4).translate(0, 2.5, 0).toNonIndexed(), cut = new RoofCut();
    const a = cutAttribute(g), cells = roofCells(g, 0, g.attributes.position.count, new THREE.Matrix4());
    cut.addNest([{ cells, spans: [{ a, start: 0, count: g.attributes.position.count }] }], 0);
    const xs = cells.map((c) => c.x + c.r);
    const seen = edge(cut, a, Math.max(...xs) + 1.5); // on the gate's edge (ROOF_PAD_M)
    expect(seen.every((v) => v === 0 || v === CUT_MAX)).toBe(true);
    expect(new Set(seen).size).toBe(1);
    expect(CUT_HOLD_M).toBeGreaterThanOrEqual(0.25);
  });
});

describe("roof cells cover the whole surface", () => {
  it("a long box face with only corner vertices still gives a cell every 2 m along it", () => {
    const g = new THREE.BoxGeometry(4.6, 3, 7.6); // indexed: faces +x, -x, +y are vertices 0-11
    const cells = roofCells(g, 0, 4, new THREE.Matrix4()); // the +x side alone
    const zs = cells.map((c) => c.z).sort((p, q) => p - q);
    expect(zs[0]).toBeLessThan(-2.8);
    expect(zs[zs.length - 1]).toBeGreaterThan(2.8);
    for (let i = 1; i < zs.length; i++) expect(zs[i] - zs[i - 1]).toBeLessThanOrEqual(2.5);
    for (const c of cells) expect(c.x).toBeCloseTo(2.3);
  });
});

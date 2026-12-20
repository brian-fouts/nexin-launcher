// Section 18 wishes (art-director 2026-12-20): the Hollow's lit floor reads as a cave floor (irregular, soft edge,
// stone variation, following the ground), and the root hollow reads as a den from outside (a root mound).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CAVE_EDGE, DEN_KEEP_M, DEN_MOUND, HOLLOW_DARK_FLOOR, HOLLOW_LIT_FLOOR, caveFloor, nestParts, rand, splitLong } from "../art/fangLand";
import { STONES_GLSL, triplanarMaterial, type TexCache } from "../art/fangMaterials";
import { drapeFloors, nestSink, placeNest } from "./fangNestModels";
import { nestPlaces } from "./fangNests";

const tex = { get: () => new THREE.Texture() } as unknown as TexCache;
const inside = (poly: [number, number][], x: number, z: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const edgeDist = (poly: [number, number][], x: number, z: number) => {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};
const area = (g: THREE.BufferGeometry, solidOnly: boolean) => {
  const p = g.attributes.position as THREE.BufferAttribute, c = g.attributes.color as THREE.BufferAttribute;
  let a = 0;
  for (let i = 0; i < p.count; i += 3) {
    if (solidOnly && [0, 1, 2].some((k) => c.getW(i + k) < 1)) continue;
    const ax = p.getX(i + 1) - p.getX(i), az = p.getZ(i + 1) - p.getZ(i), bx = p.getX(i + 2) - p.getX(i), bz = p.getZ(i + 2) - p.getZ(i);
    a += (ax * bz - az * bx) / 2;
  }
  return a;
};
const polyArea = (poly: [number, number][]) => Math.abs(poly.reduce((s, [x, z], i) => { const [x2, z2] = poly[(i + 1) % poly.length]; return s + x * z2 - x2 * z; }, 0) / 2);

describe("section 18 a: the Hollow's floor reads as a cave floor", () => {
  it("its edge is ragged (no straight run over 0.6 m), soft (alpha 1 -> 0 over the skirt) and every face points up", () => {
    const g = caveFloor(HOLLOW_LIT_FLOOR, 5), p = g.attributes.position as THREE.BufferAttribute, c = g.attributes.color as THREE.BufferAttribute;
    expect(c.itemSize).toBe(4);
    let rim = 0, solid = 0;
    for (let i = 0; i < p.count; i++) { if (c.getW(i) === 0) rim++; else if (c.getW(i) === 1) solid++; }
    expect(rim).toBeGreaterThan(100);
    expect(solid).toBeGreaterThan(rim);
    expect(area(g, false)).toBeLessThan(0); // x-z cross product < 0: the face points +y (three's +z is south)
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i + 1) - p.getX(i), az = p.getZ(i + 1) - p.getZ(i), bx = p.getX(i + 2) - p.getX(i), bz = p.getZ(i + 2) - p.getZ(i);
      expect(ax * bz - az * bx).toBeLessThanOrEqual(1e-9);
    }
    // the ragged front: the solid edge's distance from the old straight-ish outline varies along it
    const offs: number[] = [];
    for (let x = -2; x <= 2; x += 0.1) {
      let best = -Infinity;
      for (let i = 0; i < p.count; i++) if (c.getW(i) === 1 && Math.abs(p.getX(i) - x) < 0.05) best = Math.max(best, p.getZ(i));
      offs.push(best);
    }
    const d = offs.slice(1).map((v, i) => v - offs[i]);
    expect(Math.max(...offs) - Math.min(...offs)).toBeGreaterThan(0.2);
    let run = 0, longest = 0;
    for (const s of d) { run = Math.abs(s) < 0.005 ? run + 0.1 : 0; longest = Math.max(longest, run); }
    expect(longest).toBeLessThan(0.6);
  });
  it("the solid floor still covers the outline's area (+-15%: no hole, no garbage triangulation)", () => {
    for (const [poly, inner] of [[HOLLOW_LIT_FLOOR, false], [HOLLOW_DARK_FLOOR, true]] as const) {
      const a = Math.abs(area(caveFloor(poly, 5, inner), true)), want = polyArea(poly);
      expect(a / want).toBeGreaterThan(inner ? 0.6 : 0.85);
      expect(a / want).toBeLessThan(inner ? 1.0 : 1.15);
    }
  });
  it("the dark floor, skirt included, stays inside its outline (SH7: only on ground in server shade)", () => {
    const g = caveFloor(HOLLOW_DARK_FLOOR, 9, true), p = g.attributes.position as THREE.BufferAttribute;
    let out = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      if (!inside(HOLLOW_DARK_FLOOR, x, z) && edgeDist(HOLLOW_DARK_FLOOR, x, z) > 0.02) out++; // on the outline is in
    }
    expect(out).toBe(0);
  });
  it("splitLong leaves no edge over the cell size, so the floor can follow the ground inside", () => {
    const g = splitLong(new THREE.PlaneGeometry(6, 4).toNonIndexed().deleteAttribute("uv").deleteAttribute("normal"), CAVE_EDGE.cell);
    const p = g.attributes.position as THREE.BufferAttribute;
    let a = 0;
    for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) {
      const j = i + ((k + 1) % 3);
      expect(Math.hypot(p.getX(i + k) - p.getX(j), p.getY(i + k) - p.getY(j))).toBeLessThanOrEqual(CAVE_EDGE.cell + 1e-6);
    }
    for (let i = 0; i < p.count; i += 3) a += Math.abs(((p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) - (p.getY(i + 1) - p.getY(i)) * (p.getX(i + 2) - p.getX(i))) / 2);
    expect(a).toBeCloseTo(24, 5);
  });
  it("drapeFloors lays the floors on the ground (every vertex lift over it), on a clone without touching the original", () => {
    const p = nestPlaces().find((q) => q.model === "hollow" && q.mirror)!;
    const group = new THREE.Group();
    const shape = nestParts("hollow", tex, nestSink(group, () => new THREE.MeshStandardMaterial()), rand(9), true);
    const slope = (x: number, y: number) => 0.3 * Math.sin(x * 0.7) + 0.2 * Math.cos(y * 0.9);
    placeNest(group, p, shape, slope(p.x, p.y));
    const clone = group.clone();
    drapeFloors(clone, slope, true);
    clone.updateMatrixWorld(true);
    const floors = (g: THREE.Object3D) => { const o: THREE.Mesh[] = []; g.traverse((m) => { if ((m as THREE.Mesh).isMesh && (m as THREE.Mesh).geometry.userData.drape !== undefined) o.push(m as THREE.Mesh); }); return o; };
    expect(floors(clone).length).toBe(2);
    for (const m of floors(clone)) {
      const pos = m.geometry.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += 7) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); expect(v.y).toBeCloseTo(slope(v.x, -v.z) + m.geometry.userData.drape, 4); }
    }
    floors(group).forEach((m, i) => expect(m.geometry).not.toBe(floors(clone)[i].geometry));
  });
  it("the floor material takes the stone variation and soft vertex alpha; nothing writes depth over the actors", () => {
    const m = triplanarMaterial(tex, "rock_diff.jpg", "rock_nor.jpg", 3, { stones: true, key: "rock-floor" });
    const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, unknown> };
    m.onBeforeCompile(sh as any, {} as any);
    expect(sh.fragmentShader).toContain(STONES_GLSL);
    expect(m.customProgramCacheKey()).toBe("fang-tri-rock-floor-stones");
    const g = new THREE.Group();
    nestParts("hollow", tex, nestSink(g, () => new THREE.MeshStandardMaterial()), rand(9), true);
    const floors = g.children.filter((c) => (c as THREE.Mesh).geometry.userData.drape !== undefined) as THREE.Mesh[];
    for (const f of floors) {
      const mat = f.material as THREE.MeshStandardMaterial;
      expect(mat.vertexColors && mat.transparent && !mat.depthWrite).toBe(true);
    }
  });
});

describe("section 18 b: the root hollow reads as a den from outside (a root mound)", () => {
  it("a lighter earth mound rings the den's back and sides, open at the way in, low enough to stay with the roof cut", () => {
    const g = new THREE.Group();
    const shape = nestParts("deepwood", tex, nestSink(g, () => new THREE.MeshStandardMaterial()), rand(8 * 31 + 7), true);
    const mound = g.children.find((c) => ((c as THREE.Mesh).material as THREE.Material).customProgramCacheKey?.() === "fang-tri-soil-mound") as THREE.Mesh;
    expect(mound).toBeTruthy();
    expect(mound.userData.roof).toBeUndefined(); // a wall: never cut
    expect(mound.userData.noCast).toBe(true); // SH7: the shade stays the plate's and trunk's (fangScene.buildNests)
    expect((mound.material as THREE.MeshStandardMaterial).color.r).toBe(DEN_MOUND.light);
    const p = mound.geometry.attributes.position as THREE.BufferAttribute, s = shape.sleep, mouth = shape.mouth;
    let top = 0;
    const dirs = new Set<number>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) - s.x, z = p.getZ(i) - s.z, y = p.getY(i);
      top = Math.max(top, y);
      if (y < 0.4) continue;
      const toward = (x * mouth.x + z * mouth.y) / Math.hypot(x, z);
      expect(toward).toBeLessThan(0.7); // nothing high across the way in
      dirs.add(Math.round((Math.atan2(z, x) / Math.PI) * 6));
    }
    expect(top).toBeGreaterThan(0.9); // reads at the game camera
    expect(top).toBeLessThanOrEqual(DEN_KEEP_M + 0.2);
    expect(dirs.size).toBeGreaterThanOrEqual(7); // round the back and both sides
  });
});

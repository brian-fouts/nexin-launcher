// CR: the shorter triangle list of a far body.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { shrink, type Points } from "./fangShrink";

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
const V: Tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], T = new THREE.Triangle();
/** The area, volume and box of a list, and how many of its sides have one triangle only (points at one place taken as one). */
function shape(idx: ArrayLike<number>, g: THREE.BufferGeometry) {
  const p = g.getAttribute("position"), box = new THREE.Box3(), n = new Map<string, number>(), key = (v: THREE.Vector3) => [v.x, v.y, v.z].map((x) => Math.round(x * 1e5) + 0).join();
  let area = 0, volume = 0;
  for (let i = 0; i < idx.length; i += 3) {
    V.forEach((q, k) => box.expandByPoint(q.fromBufferAttribute(p, idx[i + k])));
    area += T.set(...V).getArea(); volume += V[0].dot(V[1].clone().cross(V[2])) / 6;
    for (let k = 0; k < 3; k++) { const s = [key(V[k]), key(V[(k + 1) % 3])].sort().join("|"); n.set(s, (n.get(s) ?? 0) + 1); }
  }
  return { area, volume, box, open: [...n.values()].filter((x) => x === 1).length };
}
const run = (g: THREE.BufferGeometry, target: number, more: Partial<Points> = {}) =>
  shrink(g.index!.array, { position: g.getAttribute("position").array, uv: g.getAttribute("uv").array, normal: g.getAttribute("normal").array, ...more }, target);

describe("a shorter triangle list (CR)", () => {
  it("a closed shape with a texture seam keeps its size and stays closed", () => {
    const g = new THREE.SphereGeometry(0.5, 40, 30), was = shape(g.index!.array, g), out = run(g, 500), is = shape(out, g);
    expect(out.length / 3).toBeLessThanOrEqual(500); expect(out.length / 3).toBeGreaterThan(400);
    expect(is.volume / was.volume).toBeGreaterThan(0.95); expect(is.volume / was.volume).toBeLessThan(1.02);
    expect(is.area / was.area).toBeGreaterThan(0.95);
    expect(is.box.min.distanceTo(was.box.min)).toBeLessThan(0.05); expect(is.box.max.distanceTo(was.box.max)).toBeLessThan(0.05);
    expect(is.open).toBe(0);
    const uv = g.getAttribute("uv"); // nothing is smeared across the texture's seam
    for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) if (![0, 1].includes(uv.getY(out[i + k]))) expect(Math.abs(uv.getX(out[i + k]) - uv.getX(out[i + (k + 1) % 3]))).toBeLessThan(0.5);
  });

  it("a flat cloth comes down to little, its outline whole and no triangle turned over", () => {
    const g = new THREE.PlaneGeometry(2, 1, 20, 10), out = run(g, 10);
    expect(out.length / 3).toBeLessThan(40); expect(shape(out, g).area).toBeCloseTo(2, 5);
    for (let i = 0; i < out.length; i += 3) { V.forEach((v, k) => v.fromBufferAttribute(g.getAttribute("position"), out[i + k])); expect(T.set(...V).getNormal(new THREE.Vector3()).z).toBeCloseTo(1, 5); }
  });

  it("a joint keeps more points than the straight limb beside it", () => {
    const g = new THREE.CylinderGeometry(0.1, 0.1, 2, 12, 40), p = g.getAttribute("position"), index: number[] = [], weight: number[] = [];
    for (let v = 0; v < p.count; v++) { const w = Math.min(1, Math.max(0, (p.getY(v) + 0.2) / 0.4)); index.push(0, 1, 2, 2); weight.push(1 - w, w, 0, 0); }
    const ys = [...new Set([...run(g, 200, { skinIndex: index, skinWeight: weight })].map((v) => p.getY(v)))], n = (a: number, b: number) => ys.filter((y) => y > a && y < b).length;
    expect(n(-0.3, 0.3)).toBeGreaterThan(0); expect(n(-0.3, 0.3)).toBeGreaterThan(n(0.31, 0.91));
  });

  it("what is cared for keeps more, and no corner is left lit from behind", () => {
    const g = new THREE.SphereGeometry(0.5, 40, 30), p = g.getAttribute("position"), n = g.getAttribute("normal");
    const north = (out: Uint32Array) => new Set([...out].filter((v) => p.getY(v) > 0.05).map((v) => [p.getX(v).toFixed(4), p.getY(v).toFixed(4), p.getZ(v).toFixed(4)].join())).size;
    const care = Float32Array.from({ length: p.count }, (_, v) => (p.getY(v) > 0 ? 16 : 1)), out = run(g, 400, { care });
    expect(north(out)).toBeGreaterThan(1.4 * north(run(g, 400)));
    for (let i = 0; i < out.length; i += 3) {
      V.forEach((v, k) => v.fromBufferAttribute(p, out[i + k])); const f = T.set(...V).getNormal(new THREE.Vector3());
      for (let k = 0; k < 3; k++) expect(f.dot(new THREE.Vector3().fromBufferAttribute(n, out[i + k]))).toBeGreaterThan(0.19);
    }
  });

  it("only points of the list itself, short lists as they are, and the same list every time", () => {
    const g = new THREE.SphereGeometry(1, 16, 12), full = new Set(g.index!.array);
    expect([...run(g, 100)].every((v) => full.has(v))).toBe(true);
    expect([...run(g, 9999)]).toEqual([...g.index!.array]);
    expect([...run(g, 100)]).toEqual([...run(g, 100)]);
  });
});

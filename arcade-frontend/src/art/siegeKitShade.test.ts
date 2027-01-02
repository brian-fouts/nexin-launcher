import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SHADE_CELL, castPlain, plainBody, withPlain } from "./siegeKitShade";

/** two limbs of a made-up creature: fine tubes, one to a bone, and a plate of armour on the first */
function creature(): THREE.BufferGeometry {
  const pos: number[] = [], bone: number[] = [], worn: number[] = [], index: number[] = [];
  const put = (g: THREE.BufferGeometry, b: number, w: number) => { const p = g.getAttribute("position"), n = pos.length / 3; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); bone.push(b, 0, 0, 0); worn.push(w, 1); } for (let i = 0; i < g.index!.count; i++) index.push(n + g.index!.getX(i)); };
  put(new THREE.CylinderGeometry(0.2, 0.2, 1, 32, 20).translate(0, 0.5, 0), 3, 0); put(new THREE.CylinderGeometry(0.12, 0.12, 0.8, 32, 20).translate(0, 1.4, 0), 7, 0); put(new THREE.BoxGeometry(0.5, 0.5, 0.03).translate(0, 0.5, 0.25), 3, 2);
  const g = new THREE.BufferGeometry(), n = pos.length / 3; g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv1", new THREE.Float32BufferAttribute(worn, 2));
  g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(bone, 4)); g.setAttribute("skinWeight", new THREE.Uint8BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 255)), 4, true)); g.setIndex(index); return g;
}

describe("the plain body a shadow is drawn from", () => {
  const g = creature(), p = plainBody(g), bone = (i: number) => g.getAttribute("skinIndex").getX(p.from[i]);
  it("keeps the shape within half a shadow square or so, with a small part of the triangles, and leaves the plates out", () => {
    expect(p.index.length).toBeLessThan(g.index!.count * 0.2); expect(p.index.length).toBeGreaterThan(100);
    const b = new THREE.Box3().setFromArray(p.at); expect(b.max.y).toBeCloseTo(1.8, 1); expect(b.min.y).toBeCloseTo(0, 1); expect(b.max.x).toBeGreaterThan(0.2 - SHADE_CELL / 3); expect(b.max.z).toBeLessThan(0.21);
  });
  it("never ties two bones together, so it bends where the body bends", () => {
    for (let i = 0; i < p.index.length; i += 3) expect(new Set([0, 1, 2].map((k) => bone(p.index[i + k]))).size).toBe(1);
    expect(new Set(p.from.map((_, i) => bone(i)))).toEqual(new Set([3, 7]));
  });
  it("lies behind the body in the same lists: the eye gets the one, the sun the other, and then the eye its own again", () => {
    const out = new THREE.InstancedBufferGeometry(), names = ["position", "uv1", "skinIndex", "skinWeight"], body = withPlain(g, out, names, p), m = new THREE.Mesh(out); castPlain(m, body);
    const n = g.getAttribute("position").count, go = (f: unknown) => (f as () => void).call(m); expect(body).toBe(g.index!.count); expect(out.index!.count).toBe(body + p.index.length);
    for (const k of names) { expect(out.getAttribute(k).count).toBe(n + p.from.length); expect(out.getAttribute(k).array.constructor).toBe(g.getAttribute(k).array.constructor); }
    expect(out.getAttribute("skinWeight").getX(n)).toBe(1); expect(out.getAttribute("skinIndex").getX(n)).toBe(bone(0));
    expect(out.drawRange).toMatchObject({ start: 0, count: body }); go(m.onBeforeShadow); expect(out.drawRange.start).toBe(body); expect(Math.min(...Array.from(out.index!.array.slice(body)))).toBe(n); go(m.onAfterShadow); expect(out.drawRange).toMatchObject({ start: 0, count: body });
  });
});

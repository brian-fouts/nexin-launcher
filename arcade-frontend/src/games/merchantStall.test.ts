import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { STALL_H, buildMerchantStall } from "./merchantStall";

// docs/art/shop-stall.md: the shared shop building (geometry only here: the textures need a DOM)
const W = 36, D = 60;
const bounds = (o: THREE.Object3D) => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
const count = (o: THREE.Object3D, f: (x: THREE.Object3D) => boolean) => { let n = 0; o.traverse((x) => { if (f(x)) n++; }); return n; };

describe("merchant stall (docs/art/shop-stall.md)", () => {
  it("stands on its footprint (within 6 px) so players see what they bump into", () => {
    const b = bounds(buildMerchantStall({ w: W, d: D }));
    expect(b.min.x).toBeGreaterThanOrEqual(-6);
    expect(b.max.x).toBeLessThanOrEqual(W + 6);
    expect(b.min.z).toBeGreaterThanOrEqual(-6);
    expect(b.max.z).toBeLessThanOrEqual(D + 6);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.5);
  });
  it("is orc-sized: counter at the waist, roof a little above the head, nothing towering", () => {
    expect(STALL_H.counter).toBeGreaterThan(30);
    expect(STALL_H.counter).toBeLessThan(50);
    expect(STALL_H.eave).toBeLessThan(STALL_H.ridge);
    const b = bounds(buildMerchantStall({ w: W, d: D }));
    expect(b.max.y).toBeLessThanOrEqual(STALL_H.finial + 8);
    expect(b.max.y).toBeGreaterThan(STALL_H.ridge);
  });
  it("lights its lanterns only when lit (the in-reach tell), and lit changes nothing else", () => {
    const off = buildMerchantStall({ w: W, d: D }), on = buildMerchantStall({ w: W, d: D, lit: true });
    expect(count(off, (o) => (o as THREE.Light).isLight === true)).toBe(0);
    expect(count(on, (o) => (o as THREE.PointLight).isPointLight === true)).toBe(2);
    expect(count(on, (o) => (o as THREE.Mesh).isMesh === true)).toBe(count(off, (o) => (o as THREE.Mesh).isMesh === true));
    expect(count(on, (o) => o.userData.lantern === true)).toBe(2);
  });
  it("carries no team colour: the same stall for every side (owner: no stripes or dots for ownership)", () => {
    const a = buildMerchantStall({ w: W, d: D }), b = buildMerchantStall({ w: W, d: D });
    const colours = (o: THREE.Object3D) => { const c: string[] = []; o.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.color) c.push(m.color.getHexString()); }); return c.join(); };
    expect(colours(a)).toBe(colours(b));
    expect(buildMerchantStall.length).toBe(0); // options only: w, d, lit; no colour argument
  });
  it("stays light enough to show live (Menagerie) and to bake: < 40k triangles, < 400 meshes", () => {
    const s = buildMerchantStall({ w: W, d: D, lit: true });
    let tris = 0;
    s.traverse((o) => { const g = (o as THREE.Mesh).geometry; if ((o as THREE.Mesh).isMesh && g) tris += (g.index ? g.index.count : g.attributes.position.count) / 3; });
    expect(tris).toBeLessThan(40000);
    expect(count(s, (o) => (o as THREE.Mesh).isMesh === true)).toBeLessThan(400);
  });
  it("scales to other footprints (other games' shop rects)", () => {
    const b = bounds(buildMerchantStall({ w: 48, d: 48 }));
    expect(b.max.x).toBeLessThanOrEqual(48 + 6);
    expect(b.max.z).toBeLessThanOrEqual(48 + 6);
  });
});

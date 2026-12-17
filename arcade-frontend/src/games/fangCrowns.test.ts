import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Forest, buildBirch, buildOak, buildSpruce, crownHides, crownOf as leafCrown } from "../art/fangTrees";
import MAP from "./fangMap.json";
import SAMPLES from "./fangCrownSamples.json";
import { CONE, CONE_SEGMENTS, ELLIPSOID, KINDS, SPHERE, buildProxies, outside, proxyGeometries, rayHits, type Crown } from "./fangCrowns";

const TABLE = (MAP as any).crown_table;
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** The crown proxy a tree of `kind` at `scale` gets, unturned (rot 0), as fang_crowns.crown builds it. */
function crownOf(kind: string, s: number): Crown {
  const t = TABLE[kind], h = t.base_h * s;
  const [lx, lz] = kind === "birch" ? TABLE.birch_lean : [0, 0];
  return [KINDS.indexOf(kind as any), t.shape, lx * s, -lz * s, t.z * h - TABLE.sink, t.r_h * h + t.r_h_add * s, t.r_v * h];
}
const KITS: Record<string, THREE.BufferGeometry> = { spruce: buildSpruce(7, 17).leaves, oak: buildOak(11, 14).leaves, birch: buildBirch(5, 12).leaves };

/** Worst distance (m) of a visible leaf vertex outside its proxy, tree at scale s (kit scaled, sunk 0.2 m). */
function worst(kind: string, s: number, q = 1): number {
  const c = crownOf(kind, s), a = KITS[kind].attributes.position, d: number[] = [];
  for (let i = 0; i + 3 < a.count; i += 4) { // one leaf card = 4 vertices: its centre (the alpha-cut corners are mostly empty)
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 4; j++) { x += a.getX(i + j) / 4; y += a.getY(i + j) / 4; z += a.getZ(i + j) / 4; }
    d.push(outside(c, x * s, y * s - TABLE.sink, z * s));
  }
  d.sort((x, y) => x - y);
  return d[Math.min(d.length - 1, Math.floor(q * (d.length - 1)))];
}

describe("crown proxies: server/client test pair (cto d1670d5f)", () => {
  it("rayHits gives the server's answer on every sample: hit, miss and grazing, all three shapes", () => {
    const s = SAMPLES as { shape: number; c: number[]; p: number[]; d: number[]; kind: string; hit: boolean }[];
    for (const shape of [SPHERE, ELLIPSOID, CONE]) for (const kind of ["random", "graze-in", "graze-out"]) expect(s.some((x) => x.shape === shape && x.kind === kind)).toBe(true);
    const bad = s.filter((x) => rayHits(x.shape, x.c[0], x.c[1], x.c[2], x.c[3], x.c[4], x.p[0], x.p[1], x.p[2], x.d[0], x.d[1], x.d[2]) !== x.hit);
    expect(bad).toEqual([]);
  });
});

describe("crown proxies in the map export (SH2, art 1.4c)", () => {
  it("one crown per tree, kinds and shapes per the table", () => {
    const crowns = (MAP as any).crowns as Crown[];
    expect(crowns.length).toBe((MAP as any).trees.length);
    for (const c of crowns) expect(c[1]).toBe(TABLE[KINDS[c[0]]].shape);
    expect(TABLE.spruce.shape).toBe(CONE);
    expect(TABLE.oak.shape).toBe(ELLIPSOID);
    expect(TABLE.birch.shape).toBe(ELLIPSOID);
  });
  it("the birch lean in the table is the kit's (buildBirch(5, 12): centre += lean x 1.6)", () => {
    const rand = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return (s >>> 8) / 16777216; }; };
    const r = rand(5), lx = (r() - 0.5) * 0.5, lz = (r() - 0.5) * 0.5;
    expect(TABLE.birch_lean[0]).toBeCloseTo(lx * 1.6, 3);
    expect(TABLE.birch_lean[1]).toBeCloseTo(lz * 1.6, 3);
    expect(Math.hypot(lx, lz) * 1.6).toBeGreaterThan(0.3); // 1.4c: only a lean over 0.3 m moves the proxy
  });
});

describe("crown proxy meshes (SH7, cto d1670d5f)", () => {
  it("<= 3 instanced draw calls, colorWrite and depthWrite off, cone 24 triangles, ellipsoid <= 30", () => {
    const crowns = (MAP as any).crowns as Crown[];
    const p = buildProxies(crowns, () => [0, 0, 0]);
    expect(p.meshes.length).toBeLessThanOrEqual(3);
    expect(p.meshes.reduce((n, m) => n + m.count, 0)).toBe(crowns.length);
    for (const m of p.meshes) {
      expect(m.castShadow).toBe(true);
      expect((m.material as THREE.Material).colorWrite).toBe(false);
      expect((m.material as THREE.Material).depthWrite).toBe(false);
    }
    const g = proxyGeometries();
    expect(tris(g[CONE])).toBe(2 * CONE_SEGMENTS);
    expect(tris(g[ELLIPSOID])).toBeLessThanOrEqual(30);
    expect(tris(g[SPHERE])).toBeLessThanOrEqual(30);
    p.dispose();
  });
});

/** Art 1.4c: every leaf card within 0.5 m of its proxy (the kits pull overshooting cards in: fangTrees trimToProxy). */
const TARGET = 0.5;
const CEILING: Record<string, number> = { spruce: TARGET, oak: TARGET, birch: TARGET };

describe("visible crown vs proxy (art 1.4c: within ± 0.5 m; the wireframe check's numbers)", () => {
  for (const kind of ["spruce", "oak", "birch"]) {
    it(`${kind}: no leaf card further outside its proxy than the ceiling (target 0.5 m) at scale 0.8, 1.0, 1.2`, () => {
      for (const s of [0.8, 1.0, 1.2]) {
        const w = worst(kind, s, 0.98), max = worst(kind, s);
        console.log(`crown ${kind} x${s}: 98% within ${w.toFixed(2)} m, worst ${max.toFixed(2)} m`);
        expect(max).toBeLessThanOrEqual(CEILING[kind]);
        expect(CEILING[kind]).toBeGreaterThanOrEqual(TARGET);
      }
    });
  }
});

/** Verifier 5-local #6: the crowns between the camera and your hero are left out of the drawn forest (trunks stay);
 *  the shadow map is untouched because the drawn trees cast nothing, their proxies do (fangScene, SH7). */
describe("crowns never hide your hero", () => {
  const oak = buildOak(11, 14);
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.MeshBasicMaterial();
  const kit = { parts: oak, bark: mat, foliage: mat, far: geo, farMat: new THREE.MeshStandardMaterial(), farTarget: null } as any;
  const kits = { spruce: kit, oak: { ...kit, kind: "oak" }, birch: kit } as any;
  const hero = new THREE.Vector3(0, 0, 0);
  const cam = new THREE.Vector3(0, 20, 18); // fangScene CAM: up and back from the hero
  const crown = leafCrown(oak.leaves);
  it("a crown on the hero-camera line is cut, one beside it is not, and the trunks all stay", () => {
    const over = { kind: "oak" as const, x: 0, y: 0, z: 0, scale: 1, rot: 0 }; // the hero stands under it
    const between = { kind: "oak" as const, x: 0, y: 0, z: 6, scale: 1, rot: 0 };
    const aside = { kind: "oak" as const, x: 25, y: 0, z: 0, scale: 1, rot: 0 };
    expect(crownHides(crown, over, hero, cam)).toBe(true);
    expect(crownHides(crown, aside, hero, cam)).toBe(false);
    const forest = new Forest(kits, [over, between, aside]);
    const [trunk, leaves] = forest.group.children as THREE.InstancedMesh[];
    expect(leaves.count).toBe(3); // no focus: every crown drawn
    forest.update({ position: cam } as any, hero, true);
    expect(forest.cut).toBeGreaterThanOrEqual(1);
    expect(leaves.count).toBe(3 - forest.cut);
    expect(trunk.count).toBe(3);
    forest.update({ position: cam } as any, new THREE.Vector3(60, 0, 0), true); // walked off: the crowns come back
    expect(leaves.count).toBe(3);
  });
  it("only the colour pass changes: fangScene keeps the drawn forest out of the shadow map and passes the hero", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("this.forest.group.traverse((o) => { o.castShadow = false; })");
    expect(src).toContain("this.forest?.update(this.camera, this.look)");
  });
});

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CUT_MAX } from "../art/fangCutaway";
import { Forest, buildBirch, buildOak, buildSpruce, crownHides, crownOf as leafCrown } from "../art/fangTrees";
import MAP from "./fangMap.json";
import SAMPLES from "./fangCrownSamples.json";
import { BOULDER, BOULDER_DETAIL, BOULDER_SCALE, CONE, CONE_SEGMENTS, ELLIPSOID, ICO_AXIS, SHADE_MARGIN, boulderGeometry, KINDS, ROCK_FIT, ROCK_SEED, SPHERE, buildProxies, outside, proxyGeometries, proxyPlanes, rayHits, rockProxy, smoothHits, type Crown } from "./fangCrowns";
import SHADE from "./fangShadeSamples.json";
import { rockGeometry } from "../art/fangLand";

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
  it("a crown on the hero-camera line fades (above 2.2 m), one beside it does not; every tree stays drawn", () => {
    const over = { kind: "oak" as const, x: 0, y: 0, z: 0, scale: 1, rot: 0 }; // the hero stands under it
    const between = { kind: "oak" as const, x: 0, y: 0, z: 6, scale: 1, rot: 0 };
    const aside = { kind: "oak" as const, x: 25, y: 0, z: 0, scale: 1, rot: 0 };
    expect(crownHides(crown, over, hero, cam)).toBe(true);
    expect(crownHides(crown, aside, hero, cam)).toBe(false);
    const forest = new Forest(kits, [over, between, aside]);
    const [trunk, leaves] = forest.group.children as THREE.InstancedMesh[];
    const cutOf = (m: THREE.InstancedMesh) => Array.from((m.geometry.getAttribute("aCut") as THREE.BufferAttribute).array as Float32Array).slice(0, m.count);
    expect(leaves.count).toBe(3); // no focus: every crown drawn, solid
    expect(cutOf(leaves)).toEqual([0, 0, 0]);
    let t = 1000;
    forest.update({ position: cam } as any, hero, true, t);
    expect(forest.cut).toBe(2); // over and between
    expect(leaves.count).toBe(3); // nothing is dropped (no pop): it fades
    expect(trunk.count).toBe(3);
    forest.update({ position: cam } as any, hero, false, (t += 100)); // 0.1 s: part way
    const mid = cutOf(leaves);
    expect(mid[2]).toBe(0);
    expect(mid[0]).toBeGreaterThan(0.2);
    expect(mid[0]).toBeLessThan(CUT_MAX);
    expect(cutOf(trunk)).toEqual(mid); // branches (in the trunk mesh) fade with the leaves; the shader keeps < 2.2 m
    for (let i = 0; i < 3; i++) forest.update({ position: cam } as any, hero, false, (t += 100));
    expect(cutOf(leaves)[0]).toBeCloseTo(CUT_MAX); // 85 % gone: 15 % of the pixels kept
    forest.update({ position: cam } as any, new THREE.Vector3(60, 0, 0), false, (t += 16)); // walked off: they come back
    expect(forest.cut).toBe(0);
    for (let i = 0; i < 20; i++) forest.update({ position: cam } as any, new THREE.Vector3(60, 0, 0), false, (t += 16));
    expect(cutOf(leaves)).toEqual([0, 0, 0]);
  });
  it("in a dense stand nothing the camera sees of the hero (feet to head, both sides) is left solid", () => {
    // oaks every 3 m round the hero; rays from the camera to points on the hero's body: every crown cylinder above
    // 2.2 m a ray passes through must be cut (an independent sampled test, the code's is exact)
    const spots = [] as { kind: "oak"; x: number; y: number; z: number; scale: number; rot: number }[];
    for (let x = -15; x <= 15; x += 3) for (let z = -15; z <= 21; z += 3) spots.push({ kind: "oak", x: x + 0.7, y: 0, z: z + 0.4, scale: 0.8 + ((x * 7 + z * 3) & 3) * 0.1, rot: 0 });
    for (const heading of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const h = new THREE.Vector3(Math.sin(heading) * 1.3, 0, Math.cos(heading) * 1.3); // the hero walks about the stand
      const c = h.clone().add(new THREE.Vector3(0, 17, 15)); // fangScene CAM
      const forest = new Forest(kits, spots);
      forest.update({ position: c } as any, h, true, 1);
      const hidden = spots.filter((s) => crownHides(crown, s, h, c));
      const body: THREE.Vector3[] = [];
      for (const y of [0, 0.9, 1.9]) for (const side of [-0.4, 0, 0.4]) body.push(h.clone().add(new THREE.Vector3(side, y, 0)));
      for (const s of spots) {
        const cx = s.x + crown.x * s.scale, cz = s.z + crown.z * s.scale, r = crown.r * s.scale, y0 = s.y + 2.2, y1 = s.y + crown.y1 * s.scale;
        const blocks = body.some((b) => {
          for (let k = 0; k <= 200; k++) {
            const p = b.clone().lerp(c, k / 200);
            if (p.y >= y0 && p.y <= y1 && (p.x - cx) ** 2 + (p.z - cz) ** 2 < r * r) return true;
          }
          return false;
        });
        if (blocks) expect(hidden).toContain(s);
      }
      expect(forest.cut).toBe(hidden.length);
      expect(hidden.length).toBeLessThan(spots.length / 2); // the forest stays a forest: only the capsule is cut
    }
  });
  it("only the colour pass changes: fangScene keeps the drawn forest out of the shadow map and passes the hero", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("this.forest.group.traverse((o) => { o.castShadow = false; })");
    expect(src).toContain("this.forest?.update(this.camera, this.look)");
  });
});

describe("the drawn proxies are the casters (verifier 6a: no hiding spot the eye can't see)", () => {
  it("rayHits tests the faceted polyhedra the renderer instances, not the smooth shapes", () => {
    expect(proxyPlanes()[ELLIPSOID].length).toBe(20); // the detail-0 icosahedron
    expect(proxyPlanes()[CONE].length).toBe(CONE_SEGMENTS + 1); // 12 sides + the base
    // straight up through the ellipsoid's equator at 0.97 r: inside the smooth ellipsoid, outside the drawn facets
    // in some direction, and the two answers differ somewhere on a ring there (the server's old 1-cell mismatches)
    let differ = 0;
    for (let a = 0; a < 360; a += 3) {
      const x = 0.97 * Math.sin((a * Math.PI) / 180), y = 0.97 * Math.cos((a * Math.PI) / 180);
      if (rayHits(ELLIPSOID, 0, 0, 0, 1, 1, x, y, -5, 0, 0, 1) !== smoothHits(ELLIPSOID, 0, 0, 0, 1, 1, x, y, -5, 0, 0, 1)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });
});

describe("boulders cast from a fitted ellipsoid (art 1.4c, art-director 6a)", () => {
  it("ROCK_FIT is the server's table", () => {
    const s = SHADE as any;
    expect(ROCK_FIT).toEqual(s.rock_fit);
    expect(ICO_AXIS).toBeCloseTo(s.ico_axis, 12);
  });
  it("ROCK_FIT[i] is the bounding box of the rock the scene draws for occluder i (map axes)", () => {
    (MAP as any).occluders.forEach((o: any, i: number) => {
      if (o.kind !== "rock") return;
      const p = rockGeometry(ROCK_SEED + i, 3).attributes.position;
      const mx = [-9, -9, -9], mn = [9, 9, 9];
      for (let k = 0; k < p.count; k++) [p.getX(k), -p.getZ(k), p.getY(k)].forEach((v, j) => { mx[j] = Math.max(mx[j], v); mn[j] = Math.min(mn[j], v); });
      const fit = [0, 1, 2].map((j) => (mx[j] + mn[j]) / 2).concat([0, 1, 2].map((j) => (mx[j] - mn[j]) / 2));
      fit.forEach((v, j) => expect(Math.abs(v - ROCK_FIT[i][j]), `rock ${i} field ${j}`).toBeLessThan(6e-4));
    });
  });
  it("the proxy's radii are the rock's box half extents; the drawn boulder straddles the smooth ellipsoid within the margin", () => {
    const o = { x0: 0, y0: 0, x1: 10, y1: 6, h: 4, kind: "rock" };
    const [cx, cy, cz, rx, ry, rz] = rockProxy(0, o, 2);
    const [fx, fy, fz, hx, hy, hz] = ROCK_FIT[0];
    expect(cx).toBeCloseTo(5 + fx * 5); expect(cy).toBeCloseTo(3 + fy * 3); expect(cz).toBeCloseTo(2 + 0.12 * 4 + (fz * 4) / 1.1);
    expect(rx).toBeCloseTo(hx * 5); expect(ry).toBeCloseTo(hy * 3); expect(rz).toBeCloseTo((hz * 4) / 1.1);
    expect([BOULDER_DETAIL, BOULDER_SCALE]).toEqual([SHADE.boulder_detail, SHADE.boulder_scale]);
    // live 6a: the 20-face polyhedron cast corners. The drawn boulder: every vertex out by <= 0.23%, every face in by
    // <= 0.23% (1.7 cm on the biggest rock, 7.2 m: under SHADE_MARGIN, so server shade is always drawn shade)
    const g = boulderGeometry(), p = g.attributes.position;
    expect(p.count / 3).toBe(1280);
    const big = Math.max(...(MAP as any).occluders.map((q: any, i: number) => q.kind === "rock" ? Math.max(...rockProxy(i, q, 0).slice(3)) : 0));
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    let vOut = 0, fIn = 0;
    for (let f = 0; f < p.count; f += 3) {
      A.fromBufferAttribute(p, f); B.fromBufferAttribute(p, f + 1); C.fromBufferAttribute(p, f + 2);
      vOut = Math.max(vOut, A.length() - 1);
      const n = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
      fIn = Math.max(fIn, 1 - Math.abs(n.dot(A)));
    }
    expect(vOut).toBeLessThan(0.0023); expect(fIn).toBeLessThan(0.0023);
    expect(big * Math.max(vOut, fIn)).toBeLessThan(SHADE_MARGIN);
    g.dispose();
  });
  it("the server's boulder answers (smooth, margin) match the client's", () => {
    const hits = (SHADE as any).boulder_hits as number[][];
    expect(hits.length).toBeGreaterThan(50);
    for (const [cx, cy, cz, rx, ry, rz, px, py, pz, dx, dy, dz, hit] of hits) expect(rayHits(BOULDER, cx, cy, cz, rx, rz, px, py, pz, dx, dy, dz, ry)).toBe(hit === 1);
  });
  it("a round rock casts a round shadow: the old box's corner shade is gone, its middle stays", () => {
    const o = { x0: 0, y0: 0, x1: 10, y1: 6, h: 4, kind: "rock" };
    const [cx, cy, cz, rx, ry, rz] = rockProxy(0, o, 0);
    const up: [number, number, number] = [0, 0, 1];
    expect(rayHits(BOULDER, cx, cy, cz, rx, rz, 5, 3, 0.05, ...up, ry)).toBe(true); // under its middle
    expect(rayHits(BOULDER, cx, cy, cz, rx, rz, 0.3, 0.3, 0.05, ...up, ry)).toBe(false); // the box's corner
  });
});

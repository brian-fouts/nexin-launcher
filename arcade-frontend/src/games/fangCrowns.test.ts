import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CUT_FADE_S, CUT_MAX, TREE_KEEP_M, TREE_PIECES } from "../art/fangCutaway";
import { Forest, buildBirch, buildOak, buildSpruce, pieceCyl, treePieces, type TreeSpot } from "../art/fangTrees";
import MAP from "./fangMap.json";
import SAMPLES from "./fangCrownSamples.json";
import { CAM } from "./fangScene";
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

/** Verifier 5-local #6, art 13.10 round 2: the tree pieces (leaf clusters, branches, limbs) between the camera and
 *  your hero fade out of the drawn forest, the rest of each tree stays; the shadow map is untouched because the drawn
 *  trees cast nothing, their proxies do (fangScene, SH7). */
describe("crowns never hide your hero", () => {
  const oak = buildOak(11, 14);
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.MeshBasicMaterial();
  const kit = { parts: oak, bark: mat, foliage: mat, far: geo, farMat: new THREE.MeshStandardMaterial(), farTarget: null } as any;
  const kits = { spruce: kit, oak: { ...kit, kind: "oak" }, birch: kit } as any;
  const hero = new THREE.Vector3(0, 0, 0);
  const cam = new THREE.Vector3(0, CAM.up, CAM.back); // the game camera (fangScene CAM): up and back from the hero
  const pieces = treePieces(oak);
  it("every kit is cut in pieces: leaf clusters / needle branches and limbs, at most TREE_PIECES", () => {
    for (const [parts, min] of [[buildSpruce(7, 17), 60], [oak, 60], [buildBirch(5, 12), 50]] as const) {
      const n = treePieces(parts).length;
      expect(n).toBeGreaterThanOrEqual(min);
      expect(n).toBeLessThanOrEqual(TREE_PIECES);
    }
  });
  it("only the pieces on the hero-camera line fade (above 2.2 m), fully, in 0.25 s, and come back; every tree stays drawn", () => {
    const over = { kind: "oak" as const, x: 0, y: 0, z: 0, scale: 1, rot: 0 }; // the hero stands under it
    const between = { kind: "oak" as const, x: 0, y: 0, z: 6, scale: 1, rot: 0.7 };
    const aside = { kind: "oak" as const, x: 25, y: 0, z: 0, scale: 1, rot: 0 };
    // built 100 ms of clock before the first frame (a young test worker: performance.now() under 1 s): the first
    // frame must not count that as fade time (it did, and the 0.1 s check saw 0.8 on a fast machine)
    const clock = vi.spyOn(performance, "now").mockReturnValue(900);
    const forest = new Forest(kits, [over, between, aside]);
    clock.mockRestore();
    const [trunk, leaves] = forest.group.children as THREE.InstancedMesh[];
    expect(leaves.count).toBe(3); // no focus: every crown drawn, solid
    expect([0, 1, 2].every((n) => forest.cutOf("oak", n).every((v) => v === 0))).toBe(true);
    let t = 1000;
    forest.update({ position: cam } as any, hero, true, t);
    expect(forest.cut).toBe(2); // over and between
    expect(leaves.count).toBe(3); // nothing is dropped (no pop): it fades
    expect(trunk.count).toBe(3);
    forest.update({ position: cam } as any, hero, false, (t += 100)); // 0.1 s: part way
    const mid = forest.cutOf("oak", 0);
    const moving = mid.filter((v) => v > 0);
    expect(moving.length).toBeGreaterThan(0);
    expect(moving.every((v) => v > 0.3 && v < 0.5)).toBe(true); // 0.1 / 0.25 of the way: dithered only now
    expect(forest.cutOf("oak", 2).every((v) => v === 0)).toBe(true);
    for (let i = 0; i < 3; i++) forest.update({ position: cam } as any, hero, false, (t += 100));
    const done = forest.cutOf("oak", 0);
    expect(done.every((v) => v === 0 || v === CUT_MAX)).toBe(true); // at rest: gone or solid, never in between
    const gone = done.filter((v) => v === CUT_MAX).length;
    expect(gone).toBeGreaterThan(0);
    expect(gone).toBeLessThan(pieces.length * 0.6); // the tree overhead keeps most of itself: only what is in the way goes
    const off = new THREE.Vector3(60, 0, 0), offCam = off.clone().add(cam); // walked off, the camera following: they come back
    forest.update({ position: offCam } as any, off, false, (t += 16));
    expect(forest.cut).toBe(0);
    for (let i = 0; i < 20; i++) forest.update({ position: offCam } as any, off, false, (t += 16));
    expect([0, 1].every((n) => forest.cutOf("oak", n).every((v) => v === 0))).toBe(true);
  });
  it("in a dense stand no leaf card or limb the camera sees of the hero stays, and the hole is a window round the hero", () => {
    // oaks every 3 m round the hero; rays from the camera to points on the hero's body hit the real triangles of the
    // kit (an independent test: the code tests boxes against a capsule); each triangle hit above 2.2 m must be gone
    const spots: TreeSpot[] = [];
    for (let x = -15; x <= 15; x += 3) for (let z = -15; z <= 21; z += 3) spots.push({ kind: "oak", x: x + 0.7, y: 0, z: z + 0.4, scale: 0.8 + ((x * 7 + z * 3) & 3) * 0.1, rot: ((x * 5 + z) % 7) * 0.9 });
    const tri: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; piece: number }[] = [];
    for (const g of [oak.leaves, oak.trunk]) {
      const p = g.attributes.position, id = g.getAttribute("aPiece"), ix = g.index;
      const n = ix ? ix.count : p.count, at = (k: number) => (ix ? ix.getX(k) : k);
      for (let k = 0; k < n; k += 3) {
        const v = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(p, at(k + j)));
        tri.push({ a: v[0], b: v[1], c: v[2], piece: id.getX(at(k)) });
      }
    }
    let worstOff = 0, worstShare = 0, checked = 0;
    for (const heading of [0, 1, 2, 3, 4, 5, 6, 7]) {
      const h = new THREE.Vector3(Math.sin(heading) * 1.3, 0, Math.cos(heading) * 1.3); // the hero walks about the stand
      const c = h.clone().add(new THREE.Vector3(0, CAM.up, CAM.back)); // fangScene CAM
      const forest = new Forest(kits, spots);
      let t = 1;
      forest.update({ position: c } as any, h, true, t);
      for (let i = 0; i < 4; i++) forest.update({ position: c } as any, h, false, (t += 100));
      const body: THREE.Vector3[] = [];
      for (const y of [0.1, 0.9, 1.9]) for (const side of [-0.4, 0, 0.4]) body.push(h.clone().add(new THREE.Vector3(side, y, 0)));
      const ray = new THREE.Ray(), hit = new THREE.Vector3(), m = new THREE.Matrix4(), inv = new THREE.Matrix4();
      spots.forEach((s, n) => {
        m.compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot), new THREE.Vector3().setScalar(s.scale));
        inv.copy(m).invert();
        const cut = forest.cutOf("oak", n);
        for (const b of body) {
          const o = b.clone().applyMatrix4(inv), e = c.clone().applyMatrix4(inv); // the ray in the kit's own space
          const len = e.distanceTo(o);
          ray.set(o, e.sub(o).normalize());
          for (const q of tri) {
            if (!ray.intersectTriangle(q.a, q.b, q.c, false, hit) || hit.distanceTo(o) > len) continue;
            if (hit.y * s.scale < TREE_KEEP_M + 0.01) continue; // the trunk below 2.2 m stays (it is below the view line)
            expect(cut[q.piece], `oak ${n} piece ${q.piece} hides the hero`).toBe(CUT_MAX);
            checked++;
          }
        }
        // the window: every gone piece is near the hero-camera line (within 5 m: a hole about 10 m across)
        const line = new THREE.Line3(h.clone().setY(1.2), c);
        pieces.forEach((p, j) => {
          if (cut[j] === 0) return;
          const cyl = pieceCyl(p, s)!, centre = new THREE.Vector3(cyl.x, (cyl.y0 + cyl.y1) / 2, cyl.z);
          worstOff = Math.max(worstOff, line.closestPointToPoint(centre, true, new THREE.Vector3()).distanceTo(centre));
        });
      });
      // the forest stays a forest: under 5 % of the stand's pieces (round 1 cut whole crowns: about a third)
      expect(forest.piecesCut).toBeLessThan(spots.length * pieces.length * 0.05);
      worstShare = Math.max(worstShare, forest.piecesCut / (forest.cut * pieces.length));
    }
    expect(checked).toBeGreaterThan(500); // the stand really is in the way
    expect(worstOff).toBeLessThan(5);
    expect(worstShare).toBeLessThan(0.3); // a touched tree loses a few pieces, not its crown
    expect(CUT_FADE_S).toBe(0.25);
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

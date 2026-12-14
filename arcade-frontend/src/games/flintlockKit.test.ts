// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  WALL_DRAW, arenaBudget, arenaLayout, arenaMeshes, kitMeshes, place, stair, stairY, wallPiece, type Layout,
} from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { ARENA_TEXTURES, arenaTextureUrls } from "./flintlockArenaTextures";
import { ArenaView, STONE_GRAIN_VS, kitMaterial } from "./flintlockArenaView";
import {
  KIT_BODY, KIT_CAP_Y, KIT_PIECES, KIT_WALL_H, PARAPET_DEPTH, closeSlits, PARAPET_H, bakeParapet, bakeStairs, bakeWall, merlonDims, tris,
} from "./flintlockKit";
import { brazierFromDisk, kitFromDisk } from "./flintlockKit.fixture";
import { Heights } from "./flintlockLogic";

const KIT = kitFromDisk(), BRAZIER = brazierFromDisk();
const fort = () => arenaLayout(ARENA_FIXTURES["Old Fort"]);
const T = 64, LH = 64;
const verts = (m: { pos: number[] }) => Array.from({ length: m.pos.length / 3 }, (_, i) => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]] as [number, number, number]);
const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;
const draws = (L: Layout = fort()) => Object.fromEntries(kitMeshes(L, KIT).map((d) => [d.kind, d]));

describe("kit pieces as shipped (L1/L2)", () => {
  it("each piece used is single-material, with the kit's triangle counts", () => {
    expect([...KIT_PIECES]).toEqual(["wall", "wall-pillar", "wall-half", "stairs-stone"]);
    const want = { wall: 178, "wall-pillar": 186, "wall-half": 126, "stairs-stone": 104 };
    for (const n of KIT_PIECES) {
      expect(KIT[n].materials, n).toBe(1);
      expect(tris(KIT[n]), n).toBe(want[n]);
    }
  });
  it("per-piece caps after baking: wall/pillar ≤ 300, stairs ≤ 200, parapet ≤ 100", () => {
    expect(tris(bakeWall(KIT.wall, T, WALL_DRAW))).toBeLessThanOrEqual(300);
    expect(tris(bakeWall(KIT["wall-pillar"], T, WALL_DRAW))).toBeLessThanOrEqual(300);
    expect(tris(bakeStairs(KIT["stairs-stone"], T, LH))).toBeLessThanOrEqual(200);
    expect(tris(bakeParapet(KIT["wall-half"], T, PARAPET_DEPTH, PARAPET_H))).toBeLessThanOrEqual(100);
  });
  it("the budget counts one draw call per material of each kit piece", () => {
    const L = fort(), K = kitMeshes(L, KIT), b = arenaBudget(L, arenaMeshes(L), K);
    for (const d of K) expect(b.pieces[d.kind]).toEqual({ calls: d.materials, tris: d.at.length * tris(d.mesh) });
  });
});

describe("walls: merlons keep the kit's proportions (±25%), WALL_DRAW tall, inside their tile", () => {
  const kitM = merlonDims(KIT.wall);
  it("the kit's merlon: 0.25 along the run, 0.045 above the crenel", () => {
    expect(kitM.len).toBeCloseTo(0.25, 3);
    expect(kitM.height).toBeCloseTo(0.045, 3);
  });
  for (const n of ["wall", "wall-pillar"] as const) {
    it(`${n}: merlon aspect after the transform within ±25% of the kit's; body only stretched`, () => {
      const m = bakeWall(KIT[n], T, WALL_DRAW), d = merlonDims(m), k = merlonDims(KIT[n]);
      expect(Math.abs(d.aspect / k.aspect - 1)).toBeLessThanOrEqual(0.25);
      expect(d.len).toBeCloseTo(k.len * T, 6); // the cap is scaled uniformly at the tile's scale
      const ys = verts(m).map((v) => v[1]);
      expect(Math.max(...ys)).toBeCloseTo(WALL_DRAW, 4);
      expect(Math.min(...ys)).toBeCloseTo(0, 6);
      // the cap (walkway + merlons) is exactly (KIT_WALL_H - KIT_CAP_Y) * T tall
      expect(Math.max(...ys) - (WALL_DRAW - (KIT_WALL_H - KIT_CAP_Y) * T)).toBeCloseTo((KIT_WALL_H - KIT_CAP_Y) * T, 3);
    });
  }
  it("instances are rigid (rotation about y + translation): proportions hold in the world", () => {
    for (const d of kitMeshes(fort(), KIT)) for (const a of d.at) expect(Object.keys(a).sort()).toEqual(["rotY", "x", "y", "z"]);
    const v = new ArenaView(fort(), new Map(arenaTextureUrls("Old Fort").map((u) => [u, new THREE.Texture()])), 4, KIT, BRAZIER);
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const im of v.kit) for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m); m.decompose(p, q, s);
      expect(s.x).toBeCloseTo(1, 6); expect(s.y).toBeCloseTo(1, 6); expect(s.z).toBeCloseTo(1, 6);
    }
  });
  it("every wall tile gets a piece whose world footprint is exactly its tile (no overhang, C2)", () => {
    const L = fort(), D = draws(L);
    expect(D.wall.at.length + D.pillar.at.length).toBe(L.walls.length);
    for (const d of [D.wall, D.pillar]) for (const a of d.at) {
      const cx = Math.floor(a.x / T), cy = Math.floor(a.z / T);
      expect(L.heights.levelAt(cx, cy)).toBeNull();
      for (const [x, y, z] of verts(d.mesh).map((v) => place(v, a))) {
        expect(x).toBeGreaterThanOrEqual(cx * T - 1e-6); expect(x).toBeLessThanOrEqual((cx + 1) * T + 1e-6);
        expect(z).toBeGreaterThanOrEqual(cy * T - 1e-6); expect(z).toBeLessThanOrEqual((cy + 1) * T + 1e-6);
        expect(y).toBeLessThanOrEqual(WALL_DRAW + 1e-6);
      }
    }
  });
});

describe("piece choice per wall tile", () => {
  const hs = (g: string[]) => new Heights(g, T, LH, 256);
  it("wall mid-run, pillar at ends, corners, junctions and lone tiles; runs along the wall", () => {
    const h = hs([
      "00000000",
      "0####000",
      "0#000#00",
      "0#000000",
      "00000000",
    ]);
    expect(wallPiece(h, 2, 1)).toEqual({ cx: 2, cy: 1, piece: "wall", alongX: true });
    expect(wallPiece(h, 1, 2)).toEqual({ cx: 1, cy: 2, piece: "wall", alongX: false });
    expect(wallPiece(h, 1, 1).piece).toBe("wall-pillar"); // corner
    expect(wallPiece(h, 4, 1)).toMatchObject({ piece: "wall-pillar", alongX: true }); // end of a run along x
    expect(wallPiece(h, 1, 3)).toMatchObject({ piece: "wall-pillar", alongX: false }); // end of a run along z
    expect(wallPiece(h, 5, 2).piece).toBe("wall-pillar"); // lone
  });
  it("Old Fort: the outer ring is straight wall except its corners and junctions", () => {
    const L = fort(), at = (cx: number, cy: number) => L.wallPieces.find((w) => w.cx === cx && w.cy === cy)!;
    expect(at(0, 0).piece).toBe("wall-pillar");
    expect(at(5, 0)).toMatchObject({ piece: "wall", alongX: true });
    expect(at(0, 5)).toMatchObject({ piece: "wall", alongX: false });
    expect(at(3, 10).piece).toBe("wall-pillar"); // the wall end at the gate's stairs
    expect(L.wallPieces.filter((w) => w.piece === "wall").length).toBeGreaterThan(L.wallPieces.length / 2);
  });
});

describe("stairs climb toward the upper level", () => {
  it("every Old Fort ramp tile has a flight from its foot level to its top level, turned uphill", () => {
    const L = fort(), hs = L.heights, D = draws(L);
    expect(D.stairs.at.length).toBe(L.ramps.length);
    expect(L.stairs.length).toBeGreaterThan(0);
    L.stairs.forEach((s, i) => {
      expect(hs.levelAt(s.cx + s.dx, s.cy + s.dy)).toBe(s.top); // uphill neighbour is the upper level
      const w = verts(D.stairs.mesh).map((v) => place(v, D.stairs.at[i]));
      const cx = (s.cx + 0.5) * T, cz = (s.cy + 0.5) * T;
      for (const [x, , z] of w) { // inside the tile
        expect(Math.abs(x - cx)).toBeLessThanOrEqual(T / 2 + 1e-6);
        expect(Math.abs(z - cz)).toBeLessThanOrEqual(T / 2 + 1e-6);
      }
      expect(Math.min(...w.map((v) => v[1]))).toBeCloseTo(s.foot * LH, 6);
      expect(Math.max(...w.map((v) => v[1]))).toBeCloseTo(s.top * LH, 6);
      // the top vertices lie on the uphill side, the lowest tread on the downhill side
      const along = (v: number[]) => (v[0] - cx) * s.dx + (v[2] - cz) * s.dy;
      const top = w.filter((v) => Math.abs(v[1] - s.top * LH) < 1e-6);
      for (const v of top) expect(along(v)).toBeGreaterThan(T / 4);
      // tread at the tile centre equals the ramp's ground (C1 at the centre) within one step
      const treads = w.filter((v) => Math.abs(along(v)) < T / 12 + 1e-6).map((v) => v[1]);
      const steps = 12, near = treads.filter((y) => Math.abs(y - hs.ground(cx, cz)) <= (LH / steps) + 0.5);
      expect(near.length).toBeGreaterThan(0);
    });
  });
  it("stair() picks the upper neighbour", () => {
    const h = new Heights(["#####", "#0a1#", "#####"], T, LH, 256);
    expect(stair(h, 2, 1, 0.5)).toEqual({ cx: 2, cy: 1, lv: 0.5, foot: 0, top: 1, dx: 1, dy: 0 });
    const v = new Heights(["#1#", "#a#", "#0#"], T, LH, 256);
    expect(stair(v, 1, 1, 0.5)).toMatchObject({ dx: 0, dy: -1 });
  });
});

describe("coping parapets on cliff edges (C2)", () => {
  it("one per cliff edge of a level 1+ top: ≤ 20 tall, inside its tile, ≤ 0.08 T in from the edge, no merlons", () => {
    const L = fort(), D = draws(L);
    expect(D.parapet.at.length).toBe(L.rails.length);
    expect(L.rails.length).toBeGreaterThan(0);
    const local = verts(D.parapet.mesh);
    expect(Math.max(...local.map((v) => v[1]))).toBeLessThanOrEqual(20);
    L.rails.forEach((f, i) => {
      const w = local.map((v) => place(v, D.parapet.at[i]));
      const ex = (f.cx + 0.5 + f.dx * 0.5) * T, ez = (f.cy + 0.5 + f.dy * 0.5) * T;
      for (const [x, y, z] of w) {
        expect(y).toBeGreaterThanOrEqual(f.top - 0.5 - 1e-6);
        expect(y - f.top).toBeLessThanOrEqual(20);
        if (f.dx) {
          const inward = (ex - x) * f.dx; // 0 at the edge, positive into the tile
          expect(inward).toBeGreaterThanOrEqual(-1e-6);
          expect(inward).toBeLessThanOrEqual(0.08 * T + 1e-6);
          expect(z).toBeGreaterThanOrEqual(f.cy * T - 1e-6); expect(z).toBeLessThanOrEqual((f.cy + 1) * T + 1e-6);
        } else {
          const inward = (ez - z) * f.dy;
          expect(inward).toBeGreaterThanOrEqual(-1e-6);
          expect(inward).toBeLessThanOrEqual(0.08 * T + 1e-6);
          expect(x).toBeGreaterThanOrEqual(f.cx * T - 1e-6); expect(x).toBeLessThanOrEqual((f.cx + 1) * T + 1e-6);
        }
      }
    });
  });
  it("the profile is wall-half's plinth + coping with a flat top: a single flat top level, no merlon notches", () => {
    const m = bakeParapet(KIT["wall-half"], T, PARAPET_DEPTH, PARAPET_H);
    const ys = [...new Set(verts(m).map((v) => +v[1].toFixed(4)))].sort((a, b) => a - b);
    expect(ys[ys.length - 1]).toBeCloseTo(PARAPET_H, 4);
    expect(ys.length).toBeLessThanOrEqual(4); // 0, plinth step, plinth top, top
  });
});

describe("no Kenney colour, Old Fort boxes gone, Quarry untouched until step 5", () => {
  it("kit materials: no map, neutral grey, instance-aware world grain from the arena's dressed stone", () => {
    const grain = new THREE.Texture(), m = kitMaterial(0.8, grain, 103);
    expect(m.map).toBeNull();
    expect(m.vertexColors).toBe(false);
    expect(m.color.r).toBe(m.color.g); expect(m.color.g).toBe(m.color.b);
    const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    expect(sh.vertexShader).toContain("modelMatrix * instanceMatrix * vec4(transformed, 1.0)");
    expect(sh.vertexShader).toMatch(/\n#ifdef USE_INSTANCING\n/); // a directive must start its own line
    expect(sh.vertexShader).toContain(STONE_GRAIN_VS); // the non-instanced branch keeps the shared look
    expect(sh.uniforms.uRock.value).toBe(grain);
    expect(sh.uniforms.uScale.value).toBeCloseTo(1 / 103, 9);
    expect(m.customProgramCacheKey()).not.toBe("stone-paint");
  });
  it("every kit mesh in the view: stone only (aPaint 0), no colour attribute, the Old Fort stone set's diffuse as grain", () => {
    const tex = new Map(arenaTextureUrls("Old Fort").map((u) => [u, new THREE.Texture()]));
    const v = new ArenaView(fort(), tex, 4, KIT, BRAZIER);
    expect(v.kit.map((m) => m.name).sort()).toEqual(["kit:parapet", "kit:pillar", "kit:stairs", "kit:wall"]);
    for (const im of v.kit) {
      const p = im.geometry.getAttribute("aPaint");
      expect(Array.from(p.array as Float32Array).every((x) => x === 0)).toBe(true);
      expect(im.geometry.getAttribute("color")).toBeUndefined();
      const mat = im.material as THREE.MeshStandardMaterial;
      expect(mat.map).toBeNull();
      expect(im.matrixAutoUpdate).toBe(false);
      expect(im.boundingSphere).not.toBeNull();
    }
    // the kit's colormap is never fetched: GLBs are read raw
    const s = src("flintlockScene.ts");
    expect(s).toMatch(/files\.loadAsync\(kitUrl\(n, base\(\)\)\)\.then\(\(b\) => parseGlb\(/);
    expect(ARENA_TEXTURES["Old Fort"].sets[1].id).toBe("stone_brick_wall_001");
  });
  it("no arena draws box walls, box ramps or railings (plus the step 7 skirt beyond the edge); the Quarry draws rock pieces, not the kit", () => {
    for (const L of [fort(), arenaLayout(ARENA_FIXTURES.Quarry)]) expect(Object.keys(arenaMeshes(L)).sort()).toEqual(["cliffs", "floors", "shelf", "skirt"]);
    expect(kitMeshes(arenaLayout(ARENA_FIXTURES.Quarry), KIT)).toEqual([]);
  });
  it("Old Fort budget with the kit: ≤ 24 calls, ≤ 150k triangles", () => {
    const L = fort(), b = arenaBudget(L, arenaMeshes(L), kitMeshes(L, KIT));
    console.log(`Old Fort with kit: ${b.calls} calls, ${b.tris} tris`, JSON.stringify(b.pieces));
    expect(b.calls).toBeLessThanOrEqual(24);
    expect(b.tris).toBeLessThanOrEqual(150000);
  });
});

describe("arrow slits are closed (step 4 review)", () => {
  it("no stone stands proud of the wall body face: the face is the closed body plane, nothing shows through", () => {
    for (const n of ["wall", "wall-half", "wall-pillar"] as const) {
      const k = KIT[n], c = closeSlits(k);
      for (let t = 0; t < c.idx.length; t += 3) {
        const v = [c.idx[t], c.idx[t + 1], c.idx[t + 2]];
        const inBand = v.every((i) => c.pos[3 * i + 1] > KIT_BODY.lo + 1e-4 && c.pos[3 * i + 1] < KIT_BODY.hi - 1e-4);
        if (inBand) for (const i of v) expect(Math.abs(c.pos[3 * i])).toBeLessThanOrEqual(KIT_BODY.face + 1e-4);
      }
      // both body faces are still there, spanning the whole band and the whole length
      for (const side of [1, -1]) {
        const face = verts(c).filter(([x]) => Math.abs(x - side * KIT_BODY.face) < 1e-4);
        expect(Math.min(...face.map((v) => v[1]))).toBeLessThanOrEqual(KIT_BODY.lo + 1e-3);
        expect(Math.max(...face.map((v) => v[1]))).toBeGreaterThanOrEqual(KIT_BODY.hi - 1e-3);
        if (n !== "wall-pillar") expect(Math.max(...face.map((v) => Math.abs(v[2])))).toBeCloseTo(0.5, 3);
      }
    }
    expect(closeSlits(KIT.wall).idx.length / 3).toBe(148); // the 6 slit stones (5 tris each) are gone
    expect(closeSlits(KIT["wall-pillar"]).idx.length / 3).toBe(186); // pillars have none
  });
});

describe("Gunners stand on the stairs (draw-only, step 4 review)", () => {
  it("stairY runs foot to top along the flight's up direction, on the treads within one step", () => {
    const L = fort(), D = draws(L);
    L.stairs.forEach((s, i) => {
      const cx = (s.cx + 0.5) * T, cz = (s.cy + 0.5) * T;
      const at = (u: number) => [cx + (u - 0.5) * T * s.dx, cz + (u - 0.5) * T * s.dy] as const;
      expect(stairY(L, ...at(0.001))).toBeCloseTo(s.foot * LH, 0);
      expect(stairY(L, ...at(0.999))).toBeCloseTo(s.top * LH, 0);
      expect(stairY(L, cx, cz)).toBeCloseTo(L.heights.ground(cx, cz), 6); // the centre matches the server's ground
      const w = verts(D.stairs.mesh).map((v) => place(v, D.stairs.at[i]));
      const along = (v: number[]) => (v[0] - cx) * s.dx + (v[2] - cz) * s.dy;
      const levels = new Set(w.map((v) => v[1].toFixed(3))).size - 1, step = ((s.top - s.foot) * LH) / levels;
      for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) { // the tread surface under that point: the highest tread behind it
        const a = (u - 0.5) * T, tread = Math.max(...w.filter((v) => along(v) <= a + 1e-6).map((v) => v[1]));
        expect(Math.abs(stairY(L, ...at(u))! - tread)).toBeLessThanOrEqual(step + 1e-6);
      }
      // sideways across the flight the height does not change, unless a side can be walked onto (then it bends to
      // meet that side's height at the edge: flintlockStairEdges.test.ts)
      const [x, y] = at(0.5), hs = L.heights;
      const open = [1, -1].some((k) => {
        const lv = hs.levelAt(s.cx - s.dy * k, s.cy + s.dx * k);
        const same = L.stairs.some((o) => o.cx === s.cx - s.dy * k && o.cy === s.cy + s.dx * k && o.dx === s.dx && o.dy === s.dy);
        return lv !== null && Math.abs(lv - s.lv) <= 0.51 && !same;
      });
      if (!open) expect(stairY(L, x + s.dy * 20, y + s.dx * 20)).toBeCloseTo(stairY(L, x, y)!, 6);
    });
  });
  it("is null off the stairs, in both arenas (the Quarry's rock steps use it too)", () => {
    for (const L of [fort(), arenaLayout(ARENA_FIXTURES.Quarry)]) {
      const s = L.stairs[0];
      const off = L.heights.levelAt(s.cx + s.dx, s.cy + s.dy) === s.top ? [s.cx + s.dx, s.cy + s.dy] : [0, 0];
      expect(stairY(L, (off[0] + 0.5) * T, (off[1] + 0.5) * T)).toBeNull();
      expect(L.stairs.length).toBe(L.ramps.length);
    }
  });
  it("the scene draws actors with stairY but aims and picks on the server's heights", () => {
    const scene = src("flintlockScene.ts");
    expect(scene).toMatch(/stairY\(this\.layout, x, y\)\) \?\? this\.hs\.ground\(x, y\)/);
    expect(scene).toMatch(/rayGround\([^)]*\{ x: d\.x[^)]*\}, this\.hs, WALL_DRAW\)/);
  });
});

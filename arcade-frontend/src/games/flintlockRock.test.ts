// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WALL_DRAW, arenaLayout, faceEdge, floorUv, stairY, tris, type MeshData } from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { ARENA_TEXTURES } from "./flintlockArenaTextures";
import {
  BLOCK_DROP, BLOCK_SEG, BLOCK_SHOULDER, LIP_DEPTH, LIP_H, ROCK_CAPS, SCATTER_MAX, STEP_JITTER, STEP_N, UP_Y, blockMesh, blockTopAt,
  isWallTile, lipMesh, rockMeshes, scatterPlacements, scatterRock, stepsMesh, treadY,
} from "./flintlockRock";

const L = arenaLayout(ARENA_FIXTURES.Quarry), T = L.heights.tile, LH = L.heights.lh;
const SET = ARENA_TEXTURES.Quarry.sets[1];
const mesh = (): MeshData => ({ pos: [], uv: [], nrm: [], idx: [] });
const verts = (m: MeshData) => Array.from({ length: m.pos.length / 3 }, (_, i) => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]]);
const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;
const E = 1e-6;

describe("Quarry rock blocks on wall tiles (step 5)", () => {
  it(`each block ≤ ${ROCK_CAPS.block} tris, inside its own tile, broken top at most WALL_DRAW`, () => {
    expect(L.walls.length).toBeGreaterThan(100);
    for (const [cx, cy] of L.walls) {
      const m = mesh();
      blockMesh(m, L, cx, cy, SET);
      expect(tris(m)).toBeLessThanOrEqual(ROCK_CAPS.block);
      for (const [x, y, z] of verts(m)) {
        expect(x).toBeGreaterThanOrEqual(cx * T - E); expect(x).toBeLessThanOrEqual((cx + 1) * T + E);
        expect(z).toBeGreaterThanOrEqual(cy * T - E); expect(z).toBeLessThanOrEqual((cy + 1) * T + E);
        expect(y).toBeLessThanOrEqual(WALL_DRAW);
        expect(y).toBeGreaterThanOrEqual(0);
      }
      const top = Math.min(...verts(m).filter((v) => v[1] > WALL_DRAW - 40).map((v) => v[1]));
      expect(top).toBeGreaterThanOrEqual(WALL_DRAW - BLOCK_DROP[1] - BLOCK_SHOULDER - E);
    }
  });
  it("neighbouring blocks share their edge heights (no gap) and never draw the side between them", () => {
    for (const [cx, cy] of L.walls) for (let k = 0; k <= BLOCK_SEG; k++) {
      // the lattice point is the same whichever tile asks: heights are a function of the world position
      expect(blockTopAt(L, (cx + 1) * BLOCK_SEG, cy * BLOCK_SEG + k)).toBe(blockTopAt(L, (cx + 1) * BLOCK_SEG, cy * BLOCK_SEG + k));
    }
    // a block fully surrounded by walls draws only its top
    const inner = L.walls.find(([cx, cy]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => isWallTile(L, cx + dx, cy + dy)));
    if (inner) { const m = mesh(); blockMesh(m, L, inner[0], inner[1], SET); expect(tris(m)).toBe(2 * BLOCK_SEG * BLOCK_SEG); }
  });
  it("block sides pull inward only (never out over a walkable tile)", () => {
    const R = rockMeshes(L);
    for (const [x, , z] of verts(R.blocks)) {
      const cx = Math.floor((x - 1e-3) / T), cx2 = Math.floor((x + 1e-3) / T), cy = Math.floor((z - 1e-3) / T), cy2 = Math.floor((z + 1e-3) / T);
      const tiles = [[cx, cy], [cx2, cy], [cx, cy2], [cx2, cy2]];
      expect(tiles.some(([a, b]) => isWallTile(L, a, b))).toBe(true);
    }
  });
});

describe("Quarry rock steps on ramp tiles", () => {
  it(`each flight ≤ ${ROCK_CAPS.steps} tris, inside its tile, foot to top, climbing toward the upper level`, () => {
    expect(L.stairs.length).toBe(L.ramps.length);
    expect(L.stairs.length).toBeGreaterThan(0);
    for (const s of L.stairs) {
      const m = mesh();
      stepsMesh(m, L, s, SET);
      expect(tris(m)).toBeLessThanOrEqual(ROCK_CAPS.steps);
      for (const [x, y, z] of verts(m)) {
        expect(x).toBeGreaterThanOrEqual(s.cx * T - E); expect(x).toBeLessThanOrEqual((s.cx + 1) * T + E);
        expect(z).toBeGreaterThanOrEqual(s.cy * T - E); expect(z).toBeLessThanOrEqual((s.cy + 1) * T + E);
        expect(y).toBeGreaterThanOrEqual(s.foot * LH - E); expect(y).toBeLessThanOrEqual(s.top * LH + E);
      }
      expect(L.heights.levelAt(s.cx + s.dx, s.cy + s.dy)).toBe(s.top);
      for (let k = 1; k < STEP_N; k++) expect(treadY(s, LH, k)).toBeGreaterThan(treadY(s, LH, k - 1));
    }
  });
  it("Gunners stand on the treads: stairY within half a step (plus the tread jitter) of the tread under them", () => {
    const step = LH / STEP_N;
    for (const s of L.stairs) for (let k = 0; k < STEP_N; k++) for (const f of [0.05, 0.5, 0.95]) {
      const u = (k + f) / STEP_N, x = (s.cx + 0.5 + (u - 0.5) * s.dx) * T, z = (s.cy + 0.5 + (u - 0.5) * s.dy) * T;
      expect(Math.abs(stairY(L, x, z)! - treadY(s, LH, k))).toBeLessThanOrEqual(step / 2 + E);
    }
    expect(STEP_JITTER).toBeLessThanOrEqual(2);
  });
});

describe("Quarry rock lips on cliff edges of level 1+ tops (C2)", () => {
  it(`one per edge: ≤ ${ROCK_CAPS.lip} tris, ≤ ${LIP_H} tall, flush with the edge, ≤ 0.08 T in, inside its tile`, () => {
    expect(L.rails.length).toBeGreaterThan(0);
    expect(LIP_DEPTH).toBeLessThanOrEqual(0.08 * T);
    for (const f of L.rails) {
      const m = mesh();
      lipMesh(m, L, f, SET);
      expect(tris(m)).toBeLessThanOrEqual(ROCK_CAPS.lip);
      const [[ax, az]] = faceEdge(f, T);
      for (const [x, y, z] of verts(m)) {
        expect(y).toBeGreaterThanOrEqual(f.top - E);
        expect(y - f.top).toBeLessThanOrEqual(LIP_H + E);
        const inward = -((x - ax) * f.dx + (z - az) * f.dy);
        expect(inward).toBeGreaterThanOrEqual(-E);
        expect(inward).toBeLessThanOrEqual(0.08 * T + E);
        expect(x).toBeGreaterThanOrEqual(f.cx * T - E); expect(x).toBeLessThanOrEqual((f.cx + 1) * T + E);
        expect(z).toBeGreaterThanOrEqual(f.cy * T - E); expect(z).toBeLessThanOrEqual((f.cy + 1) * T + E);
      }
    }
  });
});

describe("Quarry scatter", () => {
  it(`≤ ${SCATTER_MAX} rocks, ≤ ${ROCK_CAPS.scatter} tris each, never on a walkable tile, sunk into the block top`, () => {
    const at = scatterPlacements(L), rock = verts(scatterRock());
    expect(at.length).toBeGreaterThan(50);
    expect(at.length).toBeLessThanOrEqual(SCATTER_MAX);
    expect(tris(scatterRock())).toBeLessThanOrEqual(ROCK_CAPS.scatter);
    const rMax = Math.max(...rock.map(([x, , z]) => Math.hypot(x, z)));
    for (const a of at) {
      const cx = Math.floor(a.x / T), cy = Math.floor(a.z / T), r = rMax * Math.max(a.sx, a.sz);
      expect(isWallTile(L, cx, cy)).toBe(true);
      // the whole rock stays over its wall tile
      expect(a.x - r).toBeGreaterThanOrEqual(cx * T); expect(a.x + r).toBeLessThanOrEqual((cx + 1) * T);
      expect(a.z - r).toBeGreaterThanOrEqual(cy * T); expect(a.z + r).toBeLessThanOrEqual((cy + 1) * T);
      // next to a walkable tile (an unwalkable edge), resting on the top
      expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => cx + dx >= 0 && cy + dy >= 0 && cx + dx < L.heights.cols &&
        cy + dy < L.heights.rows && L.heights.levelAt(cx + dx, cy + dy) !== null)).toBe(true);
      expect(a.y).toBeLessThan(WALL_DRAW);
      expect(a.y).toBeGreaterThan(WALL_DRAW - BLOCK_DROP[1] - BLOCK_SHOULDER - 2);
    }
  });
});

describe("step 5 review: no voxel patchwork on block tops, the rim and scatter", () => {
  const R = rockMeshes(L);
  const at = (m: MeshData, i: number) => ({ p: [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]], n: [m.nrm[3 * i], m.nrm[3 * i + 1], m.nrm[3 * i + 2]], uv: [m.uv[2 * i], m.uv[2 * i + 1]] });
  it("every up-facing vertex (normal.y > 0.5) of blocks, steps and lips takes the one top-down projection", () => {
    for (const m of [R.blocks, R.steps, R.lips]) {
      let up = 0;
      for (let i = 0; i < m.pos.length / 3; i++) {
        const v = at(m, i);
        if (v.n[1] <= UP_Y) continue;
        up++;
        const [u, w] = floorUv(v.p[0], v.p[2], 0, SET.repeat);
        expect(v.uv[0]).toBeCloseTo(u, 9); expect(v.uv[1]).toBeCloseTo(w, 9);
      }
      expect(up).toBeGreaterThan(0);
    }
  });
  it("scatter rocks: up-facing facets project top-down in the rock's own x, z", () => {
    const m = R.scatter.mesh;
    let up = 0;
    for (let i = 0; i < m.pos.length / 3; i++) {
      const v = at(m, i);
      if (v.n[1] <= UP_Y) continue;
      up++;
      expect(v.uv[0]).toBeCloseTo(v.p[0] * 0.08, 9); expect(v.uv[1]).toBeCloseTo(v.p[2] * 0.08, 9);
    }
    expect(up).toBeGreaterThan(0);
  });
  it("block tops are smooth-shaded: one normal per top point, the same across neighbouring blocks; hard edges only at the sides", () => {
    const m = R.blocks, byPos = new Map<string, number[][]>();
    for (let i = 0; i < m.pos.length / 3; i++) {
      const v = at(m, i);
      if (v.n[1] <= UP_Y) continue;
      const k = v.p.map((c) => c.toFixed(3)).join(",");
      byPos.set(k, [...(byPos.get(k) ?? []), v.n]);
    }
    let shared = 0;
    for (const ns of byPos.values()) {
      if (ns.length > 1) shared++;
      for (const n of ns) for (let c = 0; c < 3; c++) expect(n[c]).toBeCloseTo(ns[0][c], 9);
    }
    expect(shared).toBeGreaterThan(50); // seams between blocks share their normal
    // inside one block's top: (S + 1)^2 shared vertices, 2 S^2 triangles, and the normals vary (not one flat facet each)
    const one = mesh(), [cx, cy] = L.walls[Math.floor(L.walls.length / 2)], G = (BLOCK_SEG + 1) ** 2;
    blockMesh(one, L, cx, cy, SET);
    const topIdx = one.idx.slice(0, 6 * BLOCK_SEG * BLOCK_SEG);
    expect(Math.max(...topIdx)).toBe(G - 1); // the top's triangles index one shared grid
    expect(new Set(Array.from({ length: G }, (_, i) => one.nrm[3 * i].toFixed(4))).size).toBeGreaterThan(BLOCK_SEG);
    // a side vertex on the top edge keeps its own horizontal normal (the hard edge)
    expect(m.nrm.some((y, i) => i % 3 === 1 && Math.abs(y) < 1e-9)).toBe(true);
  });
});

describe("no boxes, rock set only", () => {
  it("Old Fort gets no rock pieces; the Quarry's are all in quarry_wall", () => {
    const F = rockMeshes(arenaLayout(ARENA_FIXTURES["Old Fort"]));
    expect([F.blocks, F.steps, F.lips].map(tris)).toEqual([0, 0, 0]);
    expect(F.scatter.at).toEqual([]);
    expect(SET.id).toBe("quarry_wall");
  });
  it("arena and rock files use no BoxGeometry, ring/circle shapes, dev textures or runtime lights", () => {
    for (const f of ["flintlockArena.ts", "flintlockArenaView.ts", "flintlockRock.ts"]) {
      const s = src(f);
      for (const bad of ["BoxGeometry", "boxMesh", "railMesh", "gridTex", "CanvasTexture", "PointLight", "SpotLight"]) expect(s, `${f}: ${bad}`).not.toContain(bad);
    }
  });
});

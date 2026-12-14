// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
// @ts-ignore: as above
import { createHash } from "node:crypto";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  ARENA_LOOK, FACE_SEG_U, JITTER, LEVEL_UV_OFFSET, MAX_DPR, arenaBudget, arenaLayout, arenaMeshes,
  arenaStatusLine, faceEdge, faceFrame, flintPixelRatio, loadGate, sunPosition, tris, type Layout, type MeshData,
} from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { ARENA_TEXTURES, arenaTextureUrls, type ArenaName } from "./flintlockArenaTextures";
import { ArenaView, MAX_ANISOTROPY } from "./flintlockArenaView";
import { brazierFromDisk, kitFromDisk } from "./flintlockKit.fixture";
import { ROOM_PROP_CALLS, roomLayout, roomStoneMesh } from "./flintlockRooms";
import { CAM, SHELF_SINK, SKIRT, SKIRT_TURN, WALL_DRAW, gapRim, underStairs, kitMeshes, shelfMesh, skirtColour, skirtMeshes, skirtUv, skirtY } from "./flintlockArena";
import { Heights } from "./flintlockLogic";
import { BLOCK_DROP, ROCK_CAPS, rockMeshes } from "./flintlockRock";

const KIT = kitFromDisk(), BRAZIER = brazierFromDisk();
const view = (a: ArenaName, tex = fakeTextures(a), aniso = 16) => new ArenaView(layout(a), tex, aniso, KIT, BRAZIER);
const roomStone = (L: Layout) => roomStoneMesh(roomLayout(L), BRAZIER, ARENA_TEXTURES[L.arena].sets[1]);

const ARENAS: ArenaName[] = ["Old Fort", "Quarry"];
const layout = (a: ArenaName) => arenaLayout(ARENA_FIXTURES[a]);
const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;
const verts = (m: MeshData) => Array.from({ length: m.pos.length / 3 }, (_, i) => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]]);
const uvs = (m: MeshData) => Array.from({ length: m.uv.length / 2 }, (_, i) => [m.uv[2 * i], m.uv[2 * i + 1]]);

function fakeTextures(a: ArenaName) {
  return new Map(arenaTextureUrls(a).map((u) => [u, new THREE.Texture()]));
}

describe("arena layout: tops, faces, jitter (C1, C2)", () => {
  for (const a of ARENAS) {
    const L = layout(a), hs = L.heights, T = hs.tile, M = arenaMeshes(L);
    it(`${a}: every floor top equals Heights.ground ±0.5`, () => {
      expect(tris(M.floors[0]) && tris(M.floors[1])).toBeGreaterThan(0); // Old Fort has no level 2
      M.floors.forEach((f, lv) => {
        const tiles = [...L.floors[lv], ...underStairs(L, lv)]; // the floor runs on under each stair flight
        expect(tris(f)).toBe(2 * tiles.length);
        for (const [x, y, z] of verts(f)) {
          expect(Math.abs(y - lv * hs.lh)).toBeLessThanOrEqual(0.5);
          // the vertex is a corner of a tile on this level (or under a stair starting on it)
          expect(tiles.some(([cx, cy]) => x >= cx * T && x <= (cx + 1) * T && z >= cy * T && z <= (cy + 1) * T)).toBe(true);
        }
        for (const [cx, cy] of L.floors[lv]) expect(Math.abs(hs.ground((cx + 0.5) * T, (cy + 0.5) * T) - lv * hs.lh)).toBeLessThanOrEqual(0.5);
      });
    });
    it(`${a}: cliff faces exactly where hs.cliff; risers only on part-level drops`, () => {
      const cliffs = new Set(L.faces.filter((f) => f.kind === "cliff").map((f) => `${f.cx},${f.cy},${f.dx},${f.dy}`));
      let n = 0;
      for (let cy = 0; cy < hs.rows; cy++) for (let cx = 0; cx < hs.cols; cx++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const is = hs.cliff(cx, cy, dx, dy);
        if (is) n++;
        expect(cliffs.has(`${cx},${cy},${dx},${dy}`)).toBe(is);
      }
      expect(cliffs.size).toBe(n);
      expect(n).toBeGreaterThan(10);
      const ramp = (cx: number, cy: number) => (hs.levelAt(cx, cy) ?? 0) % 1 !== 0;
      for (const f of L.faces.filter((f) => f.kind === "riser")) {
        const drop = (f.top - f.foot) / hs.lh;
        expect(drop).toBeGreaterThan(0);
        // a face toward a stair runs down to the stair's foot (a whole level)
        if (ramp(f.cx + f.dx, f.cy + f.dy)) expect(f.foot).toBe(Math.floor(hs.levelAt(f.cx + f.dx, f.cy + f.dy)!) * hs.lh);
        else expect(drop).toBeLessThan(0.99);
      }
      expect(L.faces.filter((f) => ramp(f.cx, f.cy))).toEqual([]); // the stair (kit or rock steps) draws its own sides
      for (const f of L.faces) expect(f.top).toBe(hs.levelAt(f.cx, f.cy)! * hs.lh);
    });
    it(`${a}: face jitter pushes out 0..${JITTER} into the lower tile, never over a walkable top`, () => {
      // rebuild per face to know each vertex's edge plane
      for (const f of L.faces) {
        const one = arenaMeshes({ ...L, faces: [f] } as Layout).cliffs;
        const { n } = faceFrame(f.dx, f.dy);
        const [[ax, az]] = faceEdge(f, T);
        for (const [x, y, z] of verts(one)) {
          const out = (x - ax) * n[0] + (z - az) * n[2];
          expect(out).toBeGreaterThanOrEqual(-1e-9);
          expect(out).toBeLessThanOrEqual(JITTER + 1e-9);
          expect(y).toBeGreaterThanOrEqual(f.foot - 1e-9);
          expect(y).toBeLessThanOrEqual(f.top + 1e-9);
          if (Math.abs(y - f.top) < 1e-9) expect(out).toBe(0); // the top edge meets the floor above with no gap
        }
      }
    });
  }
});

describe("jump gaps (jump plan step 3, A8): cliff faces both sides, no rail on a gap rim", () => {
  // takeoff edges of the designed gaps, left half (the server's test_flintlock_gaps.py table): tile, direction
  const TAKEOFFS: Record<ArenaName, [number, number, number, number][]> = {
    Quarry: [[12, 2, 1, 0], [14, 2, -1, 0], [12, 21, 1, 0], [15, 21, -1, 0], [10, 11, 1, 0]],
    "Old Fort": [[16, 6, 0, -1], [16, 4, 0, 1], [16, 16, 0, 1], [16, 19, 0, -1], [18, 3, 1, 0], [18, 11, 1, 0], [18, 12, 1, 0]],
  };
  for (const a of ARENAS) {
    const L = layout(a), hs = L.heights;
    const mirror = ([cx, cy, dx, dy]: number[]) => [hs.cols - 1 - cx, cy, -dx, dy];
    it(`${a}: each takeoff edge (and its mirror) has a cliff face and no parapet / lip`, () => {
      for (const t of TAKEOFFS[a].flatMap((t) => [t, mirror(t)])) {
        const [cx, cy, dx, dy] = t;
        expect(gapRim(hs, cx, cy, dx, dy)).toBe(true);
        expect(L.faces.some((f) => f.kind === "cliff" && f.cx === cx && f.cy === cy && f.dx === dx && f.dy === dy)).toBe(true);
        expect(L.rails.some((f) => f.cx === cx && f.cy === cy && f.dx === dx && f.dy === dy)).toBe(false);
        // the far side of the gap shows its cliff face too (darker, lower floor between)
        let k = 1;
        while (hs.levelAt(cx + dx * (k + 1), cy + dy * (k + 1))! <= hs.levelAt(cx + dx, cy + dy)!) k++;
        const fx = cx + dx * (k + 1), fy = cy + dy * (k + 1);
        expect(L.faces.some((f) => f.cx === fx && f.cy === fy && f.dx === -dx && f.dy === -dy)).toBe(true);
        expect(L.floors[hs.levelAt(cx + dx, cy + dy)!].some(([x, y]) => x === cx + dx && y === cy + dy)).toBe(true);
      }
    });
    it(`${a}: plain ledges keep their rail; rims are only where a gap is`, () => {
      const rims = L.faces.filter((f) => f.kind === "cliff" && hs.levelAt(f.cx, f.cy)! >= 1 && gapRim(hs, f.cx, f.cy, f.dx, f.dy));
      expect(rims.length).toBeGreaterThan(0);
      expect(L.rails.length + rims.length).toBe(L.faces.filter((f) => f.kind === "cliff" && hs.levelAt(f.cx, f.cy)! >= 1).length);
      expect(L.rails.length).toBeGreaterThan(rims.length);
    });
  }
  it("gapRim: 1-2 tiles of lower ground, then a top above that floor", () => {
    const h = (row: string) => new Heights(["#".repeat(row.length), row, "#".repeat(row.length)], 64, 64, 256);
    expect(gapRim(h("#1101#"), 2, 1, 1, 0)).toBe(true);
    expect(gapRim(h("#11001#"), 2, 1, 1, 0)).toBe(true);
    expect(gapRim(h("#110001#"), 2, 1, 1, 0)).toBe(false); // 3 tiles: no gap, a plain ledge
    expect(gapRim(h("#2101#"), 1, 1, 1, 0)).toBe(false); // a step down, not a gap
    expect(gapRim(h("#110#"), 2, 1, 1, 0)).toBe(false); // a wall beyond
    expect(gapRim(h("#110a#"), 2, 1, 1, 0)).toBe(false); // a ramp beyond
  });
});

describe("UV scale: world units per repeat match the brief's table (no stretch, no tile grid)", () => {
  for (const a of ARENAS) {
    const L = layout(a), M = arenaMeshes(L), [floor, stone] = ARENA_TEXTURES[a].sets;
    it(`${a}: floors ${floor.repeat} units per repeat, offset per level`, () => {
      expect(floor.repeat % 64).not.toBe(0);
      M.floors.forEach((f, lv) => {
        const p = verts(f), q = uvs(f);
        for (let i = 0; i < p.length; i += 4) {
          const d = Math.hypot(p[i + 2][0] - p[i][0], p[i + 2][2] - p[i][2]), du = Math.hypot(q[i + 2][0] - q[i][0], q[i + 2][1] - q[i][1]);
          expect(d / du).toBeCloseTo(floor.repeat, 6);
        }
        if (p.length) expect(q[0][0] - p[0][0] / floor.repeat).toBeCloseTo(LEVEL_UV_OFFSET * lv, 6);
      });
    });
    it(`${a}: cliff faces ${stone.repeat} units per repeat in both directions`, () => {
      const p = verts(M.cliffs), q = uvs(M.cliffs);
      for (let i = 0; i < p.length; i += 4) { // quad corners 0-1 run along the face, 1-2 up it
        const along = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][2] - p[i][2]);
        const up = p[i + 2][1] - p[i + 1][1];
        const duA = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
        const duU = Math.hypot(q[i + 2][0] - q[i + 1][0], q[i + 2][1] - q[i + 1][1]);
        // jitter moves only along the normal: the along-face length is from the edge
        if (Math.abs(p[i + 1][1] - p[i][1]) < 1e-9 && along > 0) expect(Math.abs(along / duA - stone.repeat)).toBeLessThan(stone.repeat * 0.1 + 1e-6);
        expect(up / duU).toBeCloseTo(stone.repeat, 6);
      }
    });
  }
  it("Quarry: the face's level direction runs along quarry_wall's grain (grainDeg)", () => {
    const M = arenaMeshes(layout("Quarry")), stone = ARENA_TEXTURES.Quarry.sets[1];
    const q = uvs(M.cliffs);
    for (let i = 0; i < q.length; i += 4) { // corners 0 -> 1 run level along the face
      const ang = (Math.atan2(q[i + 1][1] - q[i][1], q[i + 1][0] - q[i][0]) * 180) / Math.PI;
      const d = (((ang - stone.grainDeg!) % 180) + 180) % 180;
      expect(Math.min(d, 180 - d)).toBeLessThan(1e-6);
    }
  });
});

describe("L1/L2 budget counted from arenaLayout()", () => {
  for (const a of ARENAS) {
    it(`${a}: ≤ 24 draw calls, ≤ 150k triangles, floor + cliffs ≤ 20k, piece caps`, () => {
      const L = layout(a), b = arenaBudget(L, arenaMeshes(L), kitMeshes(L, KIT), rockMeshes(L), roomStone(L));
      console.log(`${a}: ${b.calls} calls, ${b.tris} tris (floor+cliffs ${b.floorAndCliffTris})`, JSON.stringify(b.pieces));
      expect(b.calls).toBeLessThanOrEqual(24);
      expect(b.tris).toBeLessThanOrEqual(150000);
      expect(b.floorAndCliffTris).toBeLessThanOrEqual(20000);
      expect(Object.keys(b.pieces).filter((k) => k.startsWith("floor")).length).toBeLessThanOrEqual(3);
      const R = rockMeshes(L);
      expect(R.scatter.at.length).toBeLessThanOrEqual(300);
      expect(tris(R.scatter.mesh)).toBeLessThanOrEqual(ROCK_CAPS.scatter);
      for (const d of kitMeshes(L, KIT)) expect(tris(d.mesh)).toBeLessThanOrEqual({ wall: 300, pillar: 300, stairs: 200, parapet: 100 }[d.kind]);
    });
    it(`${a}: the built view matches the counter (calls = meshes, same triangles), static meshes`, () => {
      const L = layout(a), b = arenaBudget(L, arenaMeshes(L), kitMeshes(L, KIT), rockMeshes(L), roomStone(L));
      const v = new ArenaView(L, fakeTextures(a), 16, KIT, BRAZIER);
      const meshes: THREE.Mesh[] = [];
      v.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      // the flags and banners (ROOM_PROP_CALLS, flintlockProps.ts) join the view once the props are in: counted in
      // b.pieces.rooms, checked in flintlockRooms.test.ts
      const props = b.pieces.rooms.tris - Number(meshes.find((m) => m.name === "rooms:stone")!.geometry.index!.count) / 3;
      expect(meshes.length).toBe(b.calls - ROOM_PROP_CALLS);
      const t = meshes.reduce((s, m) => s + ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1)
        * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
      expect(t).toBe(b.tris - props);
      for (const m of meshes) {
        expect(m.matrixAutoUpdate).toBe(false);
        expect(m.castShadow).toBe(false);
        expect(m.geometry.boundingSphere).not.toBeNull();
      }
    });
  }
});

describe("textures and the load gate (L3, L4, C3)", () => {
  it("diffuse sRGB, normals linear, repeat wrap, anisotropy ≤ 4", () => {
    for (const a of ARENAS) {
      const tex = fakeTextures(a);
      view(a, tex);
      for (const s of [...ARENA_TEXTURES[a].sets, ARENA_TEXTURES[a].skirt]) {
        const d = tex.get(s.diffuse)!;
        expect(d.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(d.anisotropy).toBeLessThanOrEqual(MAX_ANISOTROPY);
        expect(d.wrapS).toBe(THREE.RepeatWrapping);
        if (s.normal) expect(tex.get(s.normal)!.colorSpace).toBe(THREE.NoColorSpace);
      }
    }
  });
  it("only the selected arena's textures load", () => {
    const fort = arenaTextureUrls("Old Fort"), quarry = arenaTextureUrls("Quarry");
    expect(fort.filter((u) => quarry.includes(u))).toEqual([]);
    expect(src("flintlockScene.ts")).toMatch(/arenaTextureUrls\(layout\.arena\)/);
  });
  it("every texture is uploaded and the materials compiled before the view counts as ready", () => {
    const a: ArenaName = "Quarry", tex = fakeTextures(a);
    const v = view(a, tex, 4);
    const r = { initTexture: vi.fn(), compile: vi.fn() };
    v.prepare(r, v.group, new THREE.PerspectiveCamera());
    expect(r.initTexture).toHaveBeenCalledTimes(tex.size);
    for (const t of tex.values()) expect(r.initTexture).toHaveBeenCalledWith(t);
    expect(r.compile).toHaveBeenCalledTimes(1);
    // the scene sets "ready" only after prepare()
    const s = src("flintlockScene.ts");
    expect(s.indexOf("view.prepare(")).toBeGreaterThan(0);
    expect(s.indexOf("view.prepare(")).toBeLessThan(s.indexOf('this.arenaState = "ready"'));
    expect(s).toMatch(/arenaState !== "ready"\) return/);
  });
  it("dispose frees every geometry, material and texture", () => {
    const a: ArenaName = "Old Fort", tex = fakeTextures(a);
    const v = view(a, tex, 4);
    const spies = [...tex.values()].map((t) => vi.spyOn(t, "dispose"));
    const mats = v.materials.map((m) => vi.spyOn(m, "dispose"));
    v.dispose();
    for (const s of [...spies, ...mats]) expect(s).toHaveBeenCalled();
  });
  it("loadGate: resolves in order, fails on any failure, fails on timeout", async () => {
    await expect(loadGate([() => Promise.resolve(1), () => Promise.resolve(2)], 1000)).resolves.toEqual([1, 2]);
    await expect(loadGate([() => Promise.resolve(1), () => Promise.reject(new Error("404 /art/x.jpg"))], 1000)).rejects.toThrow();
    let fire: () => void = () => {};
    const p = loadGate([() => new Promise<number>(() => {})], 20000, (f) => { fire = f; });
    fire();
    await expect(p).rejects.toThrow(/timed out/);
  });
  it("the HUD status line names no URL, status code or stack", () => {
    for (const s of ["loading", "error"] as const) {
      const l = arenaStatusLine(s)!;
      const text = `${l.title} ${l.text}`;
      expect(text).not.toMatch(/\/|\d{3}|http|Error|at /);
    }
    expect(arenaStatusLine("ready")).toBeNull();
  });
});

describe("light, sky, pixel ratio (L5, L7)", () => {
  it("each arena: clear colour = fog colour (sky), sun from the brief", () => {
    expect(ARENA_LOOK["Old Fort"].sky).toBe("#8f9aa3");
    expect(ARENA_LOOK.Quarry.sky).toBe("#a59c8c");
    expect(ARENA_LOOK.Quarry.normalScale).toBe(1.8); // step 3 review: Quarry floor + rock relief
    expect(ARENA_LOOK["Old Fort"].normalScale).toBe(1);
    expect(ARENA_LOOK["Old Fort"].sun).toMatchObject({ color: "#ffe2bc", elevDeg: 35 });
    expect(ARENA_LOOK.Quarry.sun).toMatchObject({ color: "#fff1dc", elevDeg: 55 });
    for (const a of ARENAS) {
      const sh = ARENA_LOOK[a].floorShade;
      expect(sh[0]).toBeLessThan(sh[1]);
      expect(sh[1]).toBeLessThan(sh[2]);
    }
    // step 7: Old Fort's blue sky balanced by a warm ground bounce, so shaded stone renders neutral (sat ≤ 0.06)
    expect(ARENA_LOOK["Old Fort"].hemi).toMatchObject({ sky: "#c9d6e2", ground: "#74561e" });
    const sky = new THREE.Color("#c9d6e2"), ground = new THREE.Color("#74561e"); // linear: what a vertical face gets
    const side = [sky.r + ground.r, sky.g + ground.g, sky.b + ground.b];
    expect((Math.max(...side) - Math.min(...side)) / Math.max(...side)).toBeLessThan(0.03);
    expect(ARENA_LOOK.Quarry.hemi.ground).toBe("#4a4238");
    // step 7 (L-4): Old Fort's floors are graded, never over 1; the Quarry's sunlit top (0.70 rendered on a 0.52
    // gravel) is the one colour over 1, kept below 1.7 (level 2 p99 measured 0.86, the brief's cap 0.92)
    expect(ARENA_LOOK["Old Fort"].floorShade[1]).toBeLessThanOrEqual(1);
    // step 7 fix 1: Old Fort's two levels are clear steps (rendered 0.42/0.51; level 1 ≤ 0.52 under Green 0.62)
    const fs = ARENA_LOOK["Old Fort"].floorShade;
    expect(fs[1] / fs[0]).toBeGreaterThan(1.35);
    expect(fs[1]).toBeLessThanOrEqual(0.66);
    expect(ARENA_LOOK.Quarry.floorShade[2]).toBeLessThanOrEqual(1.7);
    for (const a of ARENAS) expect(ARENA_LOOK[a].skirtShade).toBeGreaterThan(0);
    const [x, y, z] = sunPosition(35, 247.5);
    expect(x).toBeLessThan(0); // west
    expect(z).toBeGreaterThan(0); // south (+z)
    expect(Math.atan2(y, Math.hypot(x, z)) * 180 / Math.PI).toBeCloseTo(35, 6);
  });
  it("applyLook sets the two lights, fog and clear colour", () => {
    const v = view("Quarry", fakeTextures("Quarry"), 4);
    const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), fog = new THREE.Fog("#000", 1400, 2600);
    const r = { setClearColor: vi.fn(), toneMappingExposure: 0 };
    v.applyLook(sun, hemi, fog, r);
    expect(`#${fog.color.getHexString()}`).toBe("#a59c8c");
    expect(r.setClearColor).toHaveBeenCalledWith("#a59c8c");
    expect([fog.near, fog.far]).toEqual([1400, 2600]); // fog range untouched
    expect(`#${sun.color.getHexString()}`).toBe("#fff1dc");
  });
  it("pixel ratio capped at 1.5, CSS size untouched", () => {
    expect(MAX_DPR).toBe(1.5);
    expect(flintPixelRatio(2)).toBe(1.5);
    expect(flintPixelRatio(3)).toBe(1.5);
    expect(flintPixelRatio(1)).toBe(1);
    expect(flintPixelRatio(0)).toBe(1);
    const f = src("flintlock.ts");
    expect(f).toMatch(/const dpr = flintPixelRatio\(/);
    expect(f).toMatch(/scene\.resize\(w, h, dpr\)/);
    expect(f).toMatch(/sizeCanvas\(c\.canvas, c\.g2\)/); // the 2D canvas (and the HUD over it) keep their size
  });
});

describe("scans (L5, no dev textures) and the C1 diff check vs 8915094", () => {
  const arenaFiles = ["flintlockArena.ts", "flintlockArenaView.ts"];
  it("arena files have no dev textures, runtime lights or shadows", () => {
    for (const f of arenaFiles) {
      const s = src(f);
      for (const bad of ["gridTex", "canvasTex", "CanvasTexture", "PointLight", "SpotLight", "shadowMap.enabled"]) expect(s, `${f}: ${bad}`).not.toContain(bad);
      expect(s).not.toMatch(/castShadow\s*=\s*true/);
    }
    const scene = src("flintlockScene.ts");
    for (const bad of ["gridTex", "rampTex", "PointLight", "SpotLight", "shadowMap.enabled"]) expect(scene).not.toContain(bad);
    expect(scene).not.toMatch(/castShadow\s*=\s*true/);
  });
  it("still exactly two lights: one sun, one hemisphere", () => {
    const all = [...arenaFiles, "flintlockScene.ts"].map(src).join("\n");
    expect(all.match(/new THREE\.DirectionalLight\(/g)?.length).toBe(1);
    expect(all.match(/new THREE\.HemisphereLight\(/g)?.length).toBe(1);
  });
  it("rayGround, Heights and tileBox are byte-identical to 8915094; fog range unchanged", () => {
    const s = src("flintlockLogic.ts");
    const hash = (start: string) => {
      const a = s.indexOf(start), b = s.indexOf("\n}\n", a) + 3;
      return createHash("sha256").update(s.slice(a, b)).digest("hex");
    };
    expect(hash("export function rayGround")).toBe("d2ecd398e8d1664764384c986f86ee34c6ba8d5cb96662cf864c26c93a868221");
    expect(hash("export class Heights")).toBe("4fd2e8277826f74116029631505652a4060cbfe6054b4e951131792bb303a099");
    expect(hash("export function tileBox")).toBe("56218322ff1d3814cc48b9a7b5da943f430b68d72ddc6870b30269b4298f9522");
    expect(src("flintlockScene.ts")).toContain('this.scene.fog = new THREE.Fog("#14171a", 1400, 2600);');
    expect(src("flintlockScene.ts")).toContain("rayGround({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, this.hs, WALL_DRAW)");
  });
  it("faces: FACE_SEG_U segments along each 64-unit edge", () => {
    expect(64 / FACE_SEG_U).toBe(16);
  });
});

describe("step 7: the ground beyond the edge (no void, the camera stays centred)", () => {
  /** Where the four frustum corner rays of the game camera looking at (lx, ly, lz) meet the plane y = gy (null: the
   *  ray never gets there within the far plane, so nothing is drawn there anyway). */
  function footprint(lx: number, lz: number, ly: number, k: number, aspect: number, gy: number) {
    const cam = new THREE.PerspectiveCamera(CAM.fov, aspect, 10, CAM.far);
    cam.position.set(lx, ly + CAM.up * k, lz + CAM.back * k);
    cam.lookAt(lx, ly, lz);
    cam.updateMatrixWorld(true);
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => {
      const d = new THREE.Vector3(u, v, 0.5).unproject(cam).sub(cam.position).normalize();
      const t = (gy - cam.position.y) / d.y;
      return t > 0 && t <= CAM.far ? { x: cam.position.x + d.x * t, z: cam.position.z + d.z * t } : null;
    });
  }
  for (const a of ARENAS) {
    const L = layout(a), T = L.heights.tile, w = L.heights.cols * T, h = L.heights.rows * T, y = skirtY(L);
    const S = skirtMeshes(L, ARENA_TEXTURES[a].skirt);
    const inside = (p: { x: number; z: number } | null) => p === null || (p.x >= -SKIRT && p.x <= w + SKIRT && p.z >= -SKIRT && p.z <= h + SKIRT);
    it(`${a}: the player camera at every corner and edge (up to 32:9) and the watcher at the middle see only ground`, () => {
      for (const aspect of [4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
        for (const [lx, lz] of [[T, T], [w - T, T], [T, h - T], [w - T, h - T], [w / 2, T], [w / 2, h - T], [T, h / 2], [w - T, h / 2]])
          for (const ly of [0, 2 * L.heights.lh]) footprint(lx, lz, ly, 1, aspect, y).forEach((p) => expect(inside(p)).toBe(true));
        footprint(w / 2, h / 2, 0, CAM.farK, aspect, y).forEach((p) => expect(inside(p)).toBe(true));
      }
    });
    it(`${a}: 4 flat pieces at y ${y} that meet the arena edge with no gap and cover the whole ring`, () => {
      expect(S.length).toBe(4);
      const box = S.map((m) => {
        const xs = m.pos.filter((_, i) => i % 3 === 0), ys = m.pos.filter((_, i) => i % 3 === 1), zs = m.pos.filter((_, i) => i % 3 === 2);
        expect(new Set(ys)).toEqual(new Set([y]));
        expect(m.nrm.filter((_, i) => i % 3 === 1).every((n) => n === 1)).toBe(true); // facing up
        return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      });
      // area: the ring around the arena exactly, so no gap and no overlap (pieces only touch along edges)
      const area = box.reduce((s, b) => s + (b.x1 - b.x0) * (b.z1 - b.z0), 0);
      expect(area).toBe((w + 2 * SKIRT) * (h + 2 * SKIRT) - w * h);
      for (const b of box) expect(b.x1 <= 0 || b.x0 >= w || b.z1 <= 0 || b.z0 >= h).toBe(true); // none over the arena
      // every arena edge point has skirt right outside it
      const covered = (x: number, z: number) => box.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
      for (let i = 0; i <= 20; i++) {
        expect(covered((w * i) / 20, -1) && covered((w * i) / 20, h + 1)).toBe(true);
        expect(covered(-1, (h * i) / 20) && covered(w + 1, (h * i) / 20)).toBe(true);
      }
    });
    it(`${a}: the skirt texture is turned off the arena grid (not a multiple of 90 deg), one turn so pieces join seamlessly`, () => {
      expect(SKIRT_TURN % 90).not.toBe(0);
      const rep = ARENA_TEXTURES[a].skirt.repeat;
      const [u0, v0] = skirtUv(0, 0, rep), [u1, v1] = skirtUv(rep, 0, rep);
      expect(Math.hypot(u1 - u0, v1 - v0)).toBeCloseTo(1, 9); // a turn only: still `repeat` world units per UV
      const uvAt = (m: { pos: number[]; uv: number[] }, x: number, z: number) => {
        for (let i = 0; i < m.pos.length / 3; i++) if (m.pos[3 * i] === x && m.pos[3 * i + 2] === z) return [m.uv[2 * i], m.uv[2 * i + 1]];
        return null;
      };
      const uvN = uvAt(S[0], -SKIRT, 0), uvW = uvAt(S[2], -SKIRT, 0); // where two pieces meet they give the same UV
      expect(uvN).not.toBeNull();
      expect(uvN).toEqual(uvW);
    });
    it(`${a}: the skirt material breaks the tiling up with a large-scale blend of its own diffuse`, () => {
      const v = new ArenaView(L, fakeTextures(a), 16, KIT, BRAZIER);
      let m: THREE.MeshStandardMaterial | null = null;
      v.group.traverse((o) => { if (o.name === "skirt0") m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; });
      expect(m!.customProgramCacheKey()).toBe("skirt-macro");
      const sh = { fragmentShader: "#include <map_fragment>\n", vertexShader: "", uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
      m!.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
      expect(sh.fragmentShader).toContain("texture2D(map, muv");
    });
    it(`${a}: ≤ 2k skirt triangles; big vertex-colour patches (never one flat colour); 1 UV = repeat world units`, () => {
      expect(S.reduce((n, m) => n + tris(m), 0)).toBeLessThanOrEqual(2000);
      for (const m of S) {
        expect(m.col.length).toBe(m.pos.length);
        expect(Math.min(...m.col)).toBeGreaterThanOrEqual(0.4);
        expect(Math.max(...m.col)).toBeLessThanOrEqual(1.2);
        const k = m.col.filter((_, i) => i % 3 === 1);
        expect(Math.max(...k) - Math.min(...k)).toBeGreaterThan(0.15); // patches, not flat
      }
      if (!L.kit) for (let x = -2000; x < 2000; x += 97) { const c = skirtColour(x, 333, false); expect(c[0]).toBe(c[2]); } // grey patches only
      for (const m of S) { // 1 UV = repeat world units, whatever the turn
        const [p0, p1] = [verts(m)[0], verts(m)[1]], [u0, u1] = [uvs(m)[0], uvs(m)[1]];
        const dw = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), du = Math.hypot(u1[0] - u0[0], u1[1] - u0[1]);
        expect(dw / du).toBeCloseTo(ARENA_TEXTURES[a].skirt.repeat, 6);
      }
    });
    it(`${a}: ${a === "Quarry" ? "the rim shelf one level above the wall tops with a rock face down to them, no gap" : "earth at the fort's foot, no shelf face"}`, () => {
      const F = shelfMesh(L, ARENA_TEXTURES[a].sets[1]);
      if (L.kit) { expect(y).toBe(0); expect(tris(F)).toBe(0); return; }
      expect(y).toBe(WALL_DRAW + L.heights.lh);
      const V = verts(F), N = verts({ ...F, pos: F.nrm });
      // the face runs down past the border blocks' lowest broken top (hidden inside them): never an open gap
      expect(Math.min(...V.map((v) => v[1]))).toBe(WALL_DRAW - SHELF_SINK);
      expect(WALL_DRAW - SHELF_SINK).toBeLessThan(WALL_DRAW - BLOCK_DROP[1]);
      expect(Math.max(...V.map((v) => v[1]))).toBe(y);
      for (const [i, v] of V.entries()) {
        const n = N[i], into = n[0] ? (n[0] > 0 ? v[0] : w - v[0]) : n[2] > 0 ? v[2] : h - v[2];
        expect(n[1]).toBe(0);
        expect(into).toBeGreaterThanOrEqual(0); // on the edge or pushed into the arena (over the border walls only)
        expect(into).toBeLessThanOrEqual(JITTER);
        if (v[1] === y) expect(into).toBe(0); // the top edge is the skirt's inner edge
      }
      // the top edge covers every side of the arena end to end, so shelf and face meet everywhere
      const top = V.filter((v) => v[1] === y);
      for (let i = 0; i <= 20; i++) {
        const xs = (w * i) / 20, zs = (h * i) / 20;
        expect(top.some((v) => v[2] === 0 && Math.abs(v[0] - xs) <= T / FACE_SEG_U)).toBe(true);
        expect(top.some((v) => v[2] === h && Math.abs(v[0] - xs) <= T / FACE_SEG_U)).toBe(true);
        expect(top.some((v) => v[0] === 0 && Math.abs(v[2] - zs) <= T / FACE_SEG_U)).toBe(true);
        expect(top.some((v) => v[0] === w && Math.abs(v[2] - zs) <= T / FACE_SEG_U)).toBe(true);
      }
      const view = new ArenaView(L, fakeTextures(a), 16, KIT, BRAZIER);
      const shelf = view.group.children.find((o) => o.name === "shelf") as THREE.Mesh;
      const cliffs = view.group.children.find((o) => o.name === "cliffs") as THREE.Mesh;
      expect(shelf.material).toBe(cliffs.material); // quarry_wall, the arena's rock set (no new texture set)
    });
    it(`${a}: decoration only: not walkable, not hit by rayGround (Heights stays the server grid)`, () => {
      expect(L.heights.level(-10, h / 2)).toBeNull();
      expect(L.heights.level(w + 500, h / 2)).toBeNull();
    });
    it(`${a}: the built view has the 4 skirt meshes (one material, diffuse only) with bounding spheres around them`, () => {
      const v = new ArenaView(L, fakeTextures(a), 16, KIT, BRAZIER);
      const sk: THREE.Mesh[] = [];
      v.group.traverse((o) => { if (o.name.startsWith("skirt")) sk.push(o as THREE.Mesh); });
      expect(sk.length).toBe(4);
      expect(new Set(sk.map((m) => m.material)).size).toBe(1);
      expect((sk[0].material as THREE.MeshStandardMaterial).normalMap).toBeNull();
      expect((sk[0].material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
      expect(sk[0].geometry.attributes.color).toBeDefined();
      for (const m of sk) {
        const bs = m.geometry.boundingSphere!, p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) expect(bs.center.distanceTo(new THREE.Vector3().fromBufferAttribute(p, i))).toBeLessThanOrEqual(bs.radius + 1e-3);
      }
    });
  }
});

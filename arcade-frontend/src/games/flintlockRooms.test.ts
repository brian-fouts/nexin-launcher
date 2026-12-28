// Flag rooms (level art plan 2026-12-11 step 6): placements per base, the brazier in the arena's stone set (no texture
// set added, ≤ 400 tris, its own textures never shipped), the flag sway, the pooled fire (cap, fixed rates, one reused
// emit record), the L1/L2 rooms line, the scans (no RingGeometry / CircleGeometry, no runtime lights) and the hint fit.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CAM, arenaBudget, arenaLayout, arenaMeshes, kitMeshes, tris, type Layout } from "./flintlockArena";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { ARENA_TEXTURES, arenaTextureUrls, type ArenaName } from "./flintlockArenaTextures";
import { ArenaView } from "./flintlockArenaView";
import { bannerKinds, CLOTH_DESAT, CLOTH_TILE, clothUvs, DYED, flagKinds, isBannerEmblem, TRIM, WOOD, WOOL_PATH } from "./flintlockClothLogic";
import { DYES } from "./flintlockGunner";
import { parseGlb } from "./flintlockKit";
import { brazierFromDisk, kitFromDisk } from "./flintlockKit.fixture";
import { rockMeshes } from "./flintlockRock";
import {
  BANNER_SCALE, BANNER_TRIS, BrazierFire, carriedSide, carriedYaw, FIRE, FLAG_TRIS, FLAG_YAW, ROOM, ROOM_CALLS, SWAY_RAD, baseHint, boxUv, fireLive,
  flagSway, poleMesh, roomLayout, roomStoneMesh, type FireEmit,
} from "./flintlockRooms";

const ARENAS: ArenaName[] = ["Old Fort", "Quarry"];
const KIT = kitFromDisk(), BRAZIER = brazierFromDisk();
const layout = (a: ArenaName) => arenaLayout(ARENA_FIXTURES[a]);
const file = (rel: string) => { const b: Uint8Array = readFileSync(new URL(rel, import.meta.url)); return b; };
const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;
const glbJson = (b: Uint8Array) => JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true))));
const n3 = (m: { idx: number[] }) => m.idx.length / 3;
const tileOf = (L: Layout, x: number, z: number) => L.heights.levelAt(Math.floor(x / L.heights.tile), Math.floor(z / L.heights.tile));
const fake = (a: ArenaName) => new Map(arenaTextureUrls(a).map((u) => [u, new THREE.Texture()]));

describe("placements per base", () => {
  for (const a of ARENAS) {
    it(`${a}: flag on the base; banners behind it facing the camera; braziers at its front corners, all on its level`, () => {
      const L = layout(a), R = roomLayout(L);
      expect(R.flags.length).toBe(2);
      L.bases.forEach((b, t) => {
        const lv = tileOf(L, b.x, b.z);
        expect(lv).not.toBeNull();
        expect(R.flags[t]).toEqual({ x: b.x, y: b.y, z: b.z, team: t });
        expect(R.banners[t].length).toBe(2);
        for (const ban of R.banners[t]) {
          expect(ban.z).toBeLessThan(b.z); // behind the flag as the game camera sees it (it looks north)
          expect(ban.rotY).toBeCloseTo(-Math.PI / 2, 9); // the cloth's face toward +z, the camera
        }
        const mine = [...R.poles, ...R.braziers].filter((p) => Math.hypot(p.x - b.x, p.z - b.z) < 2 * b.r);
        expect(mine.length).toBe(4);
        for (const p of mine) {
          expect(tileOf(L, p.x, p.z), `${a} ${t} at ${p.x},${p.z}`).toBe(lv); // flat floor at the base's level (no wall, no stairs)
          expect(p.y).toBe(b.y);
          // the whole footprint is on that level too (brazier ring radius, pole radius)
          const rad = R.braziers.includes(p) ? ROOM.brazierD / 2 : ROOM.poleR;
          for (const [dx, dz] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) expect(tileOf(L, p.x + dx, p.z + dz)).toBe(lv);
        }
        // braziers in front (toward the camera), one each side
        const br = R.braziers.filter((p) => Math.hypot(p.x - b.x, p.z - b.z) < 2 * b.r);
        expect(br.every((p) => p.z > b.z)).toBe(true);
        expect(br.map((p) => Math.sign(p.x - b.x)).sort()).toEqual([-1, 1]);
      });
      // mirror rooms: the second base's pieces mirror the first's across the map's middle
      const W = L.heights.cols * L.heights.tile;
      const mx = (ps: { x: number; z: number }[]) => ps.map((p) => [Math.round(W - p.x), Math.round(p.z)].join()).sort();
      expect(mx(R.braziers.slice(0, 2))).toEqual(R.braziers.slice(2).map((p) => [Math.round(p.x), Math.round(p.z)].join()).sort());
      expect(R.fires.length).toBe(R.braziers.length);
    });
  }
});

describe("the brazier: stone_fire_pit geometry in the arena's stone set", () => {
  it("≤ 400 tris; the shipped GLB is geometry only (no image, texture, material or UVs)", () => {
    expect(n3(BRAZIER)).toBeLessThanOrEqual(400);
    const j = glbJson(file("../../public/art-textures/flintlock/brazier.glb"));
    expect(j.images ?? []).toEqual([]);
    expect(j.textures ?? []).toEqual([]);
    expect(j.materials ?? []).toEqual([]);
    for (const m of j.meshes) for (const p of m.primitives) expect(Object.keys(p.attributes).sort()).toEqual(["NORMAL", "POSITION"]);
  });
  it("the old textured fire pit is gone from the repo and from the props", () => {
    expect(() => file("../../public/models/flintlock/fire-pit.glb")).toThrow();
    expect(src("flintlockProps.ts")).not.toContain("fire-pit");
  });
  it("kit flag and banner triangle counts match the files (L2)", () => {
    for (const [n, want] of [["flag", FLAG_TRIS], ["flag-banner-long", BANNER_TRIS]] as const) {
      const b = file(`../../public/models/castle/${n}.glb`);
      expect(n3(parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, n))).toBe(want);
    }
    expect(2.17 * BANNER_SCALE).toBeCloseTo(ROOM.bannerH, 6);
  });
  for (const a of ARENAS) {
    it(`${a}: braziers and poles add no texture set: the room mesh uses the arena's stone set maps, vertex greys`, () => {
      const v = new ArenaView(layout(a), fake(a), 4, KIT, BRAZIER);
      const stone = ARENA_TEXTURES[a].sets[1];
      const room = v.group.getObjectByName("rooms:stone") as THREE.Mesh, cliffs = v.group.getObjectByName("cliffs") as THREE.Mesh;
      const rm = room.material as THREE.MeshStandardMaterial, cm = cliffs.material as THREE.MeshStandardMaterial;
      expect(rm.map).toBe(cm.map);
      expect(rm.normalMap).toBe(cm.normalMap);
      expect(rm.vertexColors).toBe(true);
      expect(v.textures.length).toBe(arenaTextureUrls(a).length);
      expect(room.matrixAutoUpdate).toBe(false);
      expect(room.geometry.boundingSphere).not.toBeNull();
      // world-space UVs at the stone set's repeat (box projection; tops top-down)
      const m = roomStoneMesh(v.rooms, BRAZIER, stone);
      for (let t = 0; t < m.idx.length; t += 3) {
        const i = m.idx[t];
        const p: [number, number, number] = [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]];
        const fn = faceN(m, t);
        expect(m.uv[2 * i]).toBeCloseTo(boxUv(p, fn, stone)[0], 6);
        if (fn[1] > 0.5) expect(m.uv[2 * i] * stone.repeat).toBeCloseTo(p[0], 4);
      }
      // the ash bed is dark, the stones are the set's own colour
      const greys = new Set(m.col);
      expect([...greys].sort()).toEqual([ROOM.ashShade, ROOM.stoneShade, 1]); // ash, brazier stones, poles
      v.dispose();
    });
  }
  it("pole faces wind outward (front faces lit, nothing drawn inside out)", () => {
    const p = poleMesh();
    for (let t = 0; t < p.idx.length; t += 3) {
      const fn = faceN({ pos: p.pos, idx: p.idx }, t), i = p.idx[t];
      expect(fn[0] * p.nrm[3 * i] + fn[1] * p.nrm[3 * i + 1] + fn[2] * p.nrm[3 * i + 2]).toBeGreaterThan(0.5);
    }
  });
  it("brazier triangles wind with their vertex normals after placement (no inside-out stones)", () => {
    const L = layout("Quarry"), m = roomStoneMesh(roomLayout(L), BRAZIER, ARENA_TEXTURES.Quarry.sets[1]);
    let agree = 0, n = 0;
    for (let t = 0; t < 3 * n3(BRAZIER); t += 3) {
      const fn = faceN(m, t), i = m.idx[t];
      agree += +(fn[0] * m.nrm[3 * i] + fn[1] * m.nrm[3 * i + 1] + fn[2] * m.nrm[3 * i + 2] > 0); n++;
    }
    expect(agree / n).toBeGreaterThan(0.9);
  });
});

function faceN(m: { pos: number[]; idx: number[] }, t: number): [number, number, number] {
  const P = [0, 1, 2].map((k) => { const i = m.idx[t + k]; return [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]]; });
  const e1 = P[1].map((v, k) => v - P[0][k]), e2 = P[2].map((v, k) => v - P[0][k]);
  const n: [number, number, number] = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

describe("L1/L2 with the flag rooms (no ring, no disc)", () => {
  for (const a of ARENAS) {
    it(`${a}: rooms = ${ROOM_CALLS} calls (2 flags, 2 banner sets, 1 room stone); arena ≤ 24 calls, ≤ 150k tris`, () => {
      const L = layout(a), stone = roomStoneMesh(roomLayout(L), BRAZIER, ARENA_TEXTURES[a].sets[1]);
      const b = arenaBudget(L, arenaMeshes(L), kitMeshes(L, KIT), rockMeshes(L), stone);
      expect(b.pieces.bases).toBeUndefined();
      expect(b.pieces.rooms).toEqual({ calls: 5, tris: 2 * (FLAG_TRIS + 2 * BANNER_TRIS) + tris(stone) });
      expect(tris(stone)).toBe(4 * n3(BRAZIER) + 4 * n3(poleMesh()));
      expect(b.calls).toBeLessThanOrEqual(24);
      expect(b.tris).toBeLessThanOrEqual(150000);
      console.log(`${a} with rooms: ${b.calls} calls, ${b.tris} tris`, JSON.stringify(b.pieces.rooms));
    });
  }
});

describe("flag sway: slow, never spins", () => {
  it("within ±8° of the camera-facing yaw for a whole minute; at most 0.2°/frame at 60 fps; both teams", () => {
    for (const t of [0, 1]) {
      let prev = flagSway(0, t), lo = Infinity, hi = -Infinity;
      for (let ms = 0; ms <= 60000; ms += 1000 / 60) {
        const y = flagSway(ms, t);
        expect(Math.abs(y - FLAG_YAW[t])).toBeLessThanOrEqual((8 * Math.PI) / 180 + 1e-9);
        expect(Math.abs(y - prev)).toBeLessThan((0.2 * Math.PI) / 180);
        lo = Math.min(lo, y); hi = Math.max(hi, y); prev = y;
      }
      expect(hi - lo).toBeGreaterThan(SWAY_RAD); // it does move
    }
  });
  it("the cloth faces the camera: team 0 flies west, team 1 east", () => {
    // the kit cloth hangs along local -z; rotated by the yaw it points along (-sin, -cos)
    expect(-Math.sin(FLAG_YAW[0])).toBeCloseTo(-1, 9);
    expect(-Math.sin(FLAG_YAW[1])).toBeCloseTo(1, 9);
  });
  it("the carried flag shares the base flag's geometry and team material at 0.55", () => {
    const p = src("flintlockProps.ts");
    expect(ROOM.carried).toBe(0.55);
    // pooled in load() (L9: nothing created after the load gate), with the base flag's geometry (this.flagGeo = flag)
    expect(p).toMatch(/this\.flagGeo = flag;/);
    expect(p).toMatch(/new THREE\.Mesh\(flag, this\.teamMats\[i\]\);\s*o\.scale\.setScalar\(SIZES\.flag \/ 0\.87 \* ROOM\.carried\)/);
    expect(p).toMatch(/new THREE\.Mesh\(this\.flagGeo, this\.teamMats\[f\.team\]\)/);
    expect(p).toMatch(/o\.material = this\.teamMats\[p\.carry\]/); // the carried flag's team dye
    expect(p).toMatch(/o\.rotation\.set\([^;]*carriedYaw\(side, now\)/);
  });
});

describe("the carried flag shows its team-dyed cloth at the game camera (step 6 live FAIL)", () => {
  // the kit flag as the props build it (non-indexed, scaled to the carried size), the cloth's projected area on a
  // 1280x720 game camera for carriers running every way, both teams' dyes on the same geometry
  const flag = kitFlat("../../public/models/castle/flag.glb"), kinds = flagKinds(flag.pos);
  const cam = new THREE.PerspectiveCamera(CAM.fov, 1280 / 720, 10, CAM.far);
  cam.position.set(1000, CAM.up, 1000 + CAM.back); cam.lookAt(1000, 0, 1000); cam.updateMatrixWorld();
  const clothPx = (yaw: number, tilt = 0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(1000, 0, 1000), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0)),
      new THREE.Vector3().setScalar(ROOM.flagH / 0.87 * ROOM.carried));
    let area = 0;
    for (let t = 0; t < kinds.length; t += 3) {
      if (kinds[t] !== DYED) continue;
      const q = [0, 1, 2].map((c) => new THREE.Vector3(flag.pos[3 * (t + c)], flag.pos[3 * (t + c) + 1], flag.pos[3 * (t + c) + 2]).applyMatrix4(m).project(cam))
        .map((v) => [(v.x + 1) * 640, (1 - v.y) * 360]);
      area += Math.abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) / 4; // both faces: half each
    }
    return area;
  };
  it("the flag has a dyed cloth (both teams use these vertices with their own dye)", () => {
    expect(kinds.filter((k) => k === DYED).length).toBeGreaterThan(40);
    expect(new Set(DYES).size).toBe(2);
  });
  it("whichever way the carrier runs, the cloth shows ≥ 200 px² (the old trailing-behind yaw, running north: < 100 px², a sliver)", () => {
    let side = 1;
    for (let deg = 0; deg < 360; deg += 15) {
      const a = (deg * Math.PI) / 180;
      side = carriedSide(a, side);
      for (const now of [0, 300, 900]) expect(clothPx(carriedYaw(side, now), 0.08 * Math.sin(now / 180)), `heading ${deg}°`).toBeGreaterThan(200);
    }
    expect(clothPx(Math.PI / 2 - -Math.PI / 2)).toBeLessThan(100); // the old yaw (π/2 - a) for a carrier running north (a = -90°): a sliver
  });
  it("the cloth trails away from the run along x and never flickers on a north-south run", () => {
    expect(carriedSide(0, 1)).toBe(-1); // running east: flies west
    expect(carriedSide(Math.PI, -1)).toBe(1); // running west: flies east
    expect(carriedSide(Math.PI / 2, -1)).toBe(-1); // running south: keeps its side
    expect(carriedSide(-Math.PI / 2, 1)).toBe(1);
  });
});

describe("the braziers' pooled fire", () => {
  const sink = () => { const s = { n: 0, objs: new Set<FireEmit>(), last: null as FireEmit | null, emit(e: FireEmit) { s.n++; s.objs.add(e); s.last = e; } }; return s; };
  it("pool cap: 4 braziers use ≤ 300 of the 1400 additive and ≤ 100 of the 900 smoke particles at steady state", () => {
    expect(fireLive(4, ["flame", "bed", "ember"])).toBeLessThanOrEqual(300);
    expect(fireLive(4, ["smoke"])).toBeLessThanOrEqual(100);
  });
  it("fixed rates whatever the frame rate; a long frame can't burst; one reused emit record (no allocation)", () => {
    for (const fps of [30, 60, 144]) {
      const g = sink(), s = sink(), f = new BrazierFire([[0, 0, 0], [100, 0, 0]], g, s, () => 0.5);
      for (let i = 0; i < fps * 10; i++) f.update(1 / fps);
      const per = (FIRE.flame.rate + FIRE.bed.rate + FIRE.ember.rate) * 2 * 10;
      expect(Math.abs(g.n - per)).toBeLessThanOrEqual(8);
      expect(Math.abs(s.n - FIRE.smoke.rate * 2 * 10)).toBeLessThanOrEqual(2);
      expect(g.objs.size).toBe(1);
      expect(s.objs.size).toBe(1);
      expect(g.last).toBe(s.last); // the same record for both pools
    }
    const g = sink(), s = sink(), f = new BrazierFire([[0, 0, 0]], g, s, () => 0.5);
    f.update(5); // a tab back after 5 s: at most 0.1 s worth
    expect(g.n).toBeLessThanOrEqual(Math.ceil((FIRE.flame.rate + FIRE.bed.rate + FIRE.ember.rate) * 0.1) + 3);
  });
  it("no seam: every quarter second carries the same flame count (a steady stream, nothing periodic)", () => {
    const g = sink(), f = new BrazierFire([[0, 0, 0]], g, sink());
    const counts: number[] = [];
    for (let q = 0; q < 40; q++) { const n0 = g.n; for (let i = 0; i < 15; i++) f.update(1 / 60); counts.push(g.n - n0); }
    const want = (FIRE.flame.rate + FIRE.bed.rate + FIRE.ember.rate) / 4;
    for (const c of counts) expect(Math.abs(c - want)).toBeLessThanOrEqual(2);
  });
  it("additive and emissive only: flame, bed and embers go to the additive pool; no light anywhere in the rooms", () => {
    for (const k of ["flame", "bed", "ember"] as const) expect(FIRE[k].alpha).toBeGreaterThan(0.5);
    const p = src("flintlockProps.ts");
    expect(p).toMatch(/this\.glow = new Particles\(1400, dot, true\)/); // additive
    expect(p).toMatch(/import \{ Particles \} from "\.\.\/td\/render\/particles"/); // the shared copy (test_shared_art.sh byte-compares it)
  });
});

describe("scans: no circles, no runtime lights (step 6, L5)", () => {
  it.each(["flintlockArena.ts", "flintlockArenaView.ts", "flintlockRooms.ts", "flintlockProps.ts", "flintlockScene.ts", "flintlockCloth.ts"])("%s", (f) => {
    const s = src(f);
    for (const bad of ["RingGeometry", "CircleGeometry", "PointLight", "SpotLight", "shadowMap.enabled"]) expect(s, `${f}: ${bad}`).not.toContain(bad);
    expect(s).not.toMatch(/castShadow\s*=\s*true/);
  });
});

describe("no world-space tips or labels in the flag rooms (play area stays clear; step 6 live FAIL)", () => {
  it("no \"B: shop\" sign over the base; no sprite, CSS2D or text mesh labels; only name plates, health bars, a locked flag's countdown, coin pops and Protected are drawn in the world", () => {
    const game = src("flintlock.ts");
    expect(game).not.toMatch(/shopCue|CUE\b|toScreen\(myBase/);
    for (const f of ["flintlock.ts", "flintlockScene.ts", "flintlockProps.ts", "flintlockRooms.ts", "flintlockArenaView.ts", "flintlockCloth.ts"]) {
      for (const bad of ["SpriteMaterial", "new THREE.Sprite", "CSS2DObject", "CSS3DObject", "TextGeometry"]) expect(src(f), `${f}: ${bad}`).not.toContain(bad);
    }
    const texts = [...game.matchAll(/g2\.fillText\(([^,]+),/g)].map((m) => m[1].trim());
    expect(texts).toEqual(["label", "String(left)", "f.text", '"Protected"']);
  });
});

describe("the base hint fits the fixed bar at 1280 px (H1)", () => {
  it("goes in the hint row (one line, ellipsized, fixed height), never the status box", () => {
    const css = src("hud.css");
    const rule = css.slice(css.indexOf(".hud-hint {"), css.indexOf("}", css.indexOf(".hud-hint {")));
    expect(rule).toMatch(/white-space: nowrap/);
    expect(rule).toMatch(/text-overflow: ellipsis/);
    expect(rule).toMatch(/height: 22px/);
    const g = src("flintlock.ts");
    expect(g).toContain("shell.hint(how ?? baseHint(canShop(me)),");
    expect(g).not.toMatch(/hint: canShop/);
  });
  it("both texts fit the row's width at 1280 px with no ellipsis (12 px system-ui: ≤ 7 px a character)", () => {
    const row = 1280 - 2 * 10 - 2 * 8; // the bar's inner width minus the row's padding
    for (const t of [true, false]) expect(baseHint(t).length * 7).toBeLessThanOrEqual(row);
    expect(baseHint(false)).toContain("the flag between your banners and braziers");
  });
});

/** A kit GLB's first primitive de-indexed (as flintlockAssets.kitPiece gives it): positions and uvs per corner. */
function kitFlat(rel: string) {
  const b = file(rel), j = glbJson(b), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const bin = 20 + dv.getUint32(12, true) + 8, pr = j.meshes[0].primitives[0];
  const read = (a: number) => {
    const acc = j.accessors[a], bv = j.bufferViews[acc.bufferView], n = ({ SCALAR: 1, VEC2: 2, VEC3: 3 } as Record<string, number>)[acc.type];
    const sz = acc.componentType === 5126 || acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
    const st = bv.byteStride ?? sz * n, o = bin + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    return Array.from({ length: acc.count }, (_, k) => Array.from({ length: n }, (_, c) => {
      const at = o + st * k + sz * c;
      return sz === 4 ? (acc.componentType === 5126 ? dv.getFloat32(at, true) : dv.getUint32(at, true)) : sz === 2 ? dv.getUint16(at, true) : dv.getUint8(at);
    }));
  };
  const P = read(pr.attributes.POSITION), U = read(pr.attributes.TEXCOORD_0), I = read(pr.indices).map((v) => v[0]);
  return { pos: I.flatMap((k) => P[k]), uv: I.flatMap((k) => U[k]) };
}

describe("cloth: team-dyed wool, undyed trim, no emblem, a wooden flag pole (art-director fix 1)", () => {
  const flag = kitFlat("../../public/models/castle/flag.glb"), banner = kitFlat("../../public/models/castle/flag-banner-long.glb");
  it("the flag: the sheet off the pole along -z is dyed, everything on the pole's axis is wood", () => {
    const k = flagKinds(flag.pos), n = k.length;
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(flag.pos[3 * i], flag.pos[3 * i + 2]);
      if (r > 0.065) expect(k[i]).toBe(DYED); // all the far vertices are cloth
      if (k[i] === WOOD) expect(r).toBeLessThanOrEqual(0.065);
    }
    expect(k.filter((v) => v === DYED).length).toBeGreaterThan(40);
    expect(k.filter((v) => v === WOOD).length).toBeGreaterThan(100);
  });
  it("the banner: the hexagon-nut emblem is gone (dyed like the field); the border and top bar are undyed trim", () => {
    const k = bannerKinds(banner.pos, banner.uv);
    let emblem = 0;
    for (let t = 0; t < k.length; t += 3) {
      const corners = [0, 1, 2].map((c) => banner.pos.slice(3 * (t + c), 3 * (t + c) + 3));
      if (corners.every(([x, y, z]) => isBannerEmblem(x, y, z))) { emblem++; expect(k[t]).toBe(DYED); }
      if (corners.some(([, , z]) => Math.abs(z) > 0.2)) expect(k[t]).toBe(TRIM); // the side borders
    }
    expect(emblem).toBe(16); // the kit's 12 emblem faces and the 4 painted faces inside the nut
    // the front face (x 0.04) of the field is all dyed now: no unpainted face left inside the field's width
    for (let t = 0; t < k.length; t += 3) {
      const c = [0, 1, 2].map((q) => banner.pos.slice(3 * (t + q), 3 * (t + q) + 3));
      if (c.every(([x, y, z]) => x > 0.035 && Math.abs(z) <= 0.157 && y < 2.1)) expect(k[t]).toBe(DYED);
    }
  });
  it("one weave tile (3 folds) across the banner's dyed field; the same scale on the flag", () => {
    const uv = clothUvs(banner.pos), u: number[] = [];
    for (let i = 0; i < uv.length / 2; i++) if (Math.abs(banner.pos[3 * i + 2]) <= 0.158) u.push(uv[2 * i]);
    expect(Math.min(...u)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...u)).toBeLessThanOrEqual(1);
    expect(Math.max(...u) - Math.min(...u)).toBeGreaterThan(0.85);
    expect(CLOTH_TILE).toBeCloseTo(0.36, 6);
  });
  it("the wool file: CC0 weave + folds, ≤ 512 px greyscale JPEG, credited; the cloth loads it with artUrl (loadTex)", () => {
    const b = file(`../../public/${WOOL_PATH}`);
    expect(b[0]).toBe(0xff); expect(b[1]).toBe(0xd8); // JPEG
    expect(b.length).toBeLessThan(160_000);
    expect(readFileSync(new URL("../../public/art-textures/flintlock/CREDITS.txt", import.meta.url), "utf8")).toMatch(/wool_weave_512\.jpg\s+poly_wool_herringbone/);
    expect(src("flintlockProps.ts")).toMatch(/loadTex\(WOOL_PATH\)/);
  });
  it("Gunner dye limits: the dye pulled toward grey (half, all of it on the brightest folds); Red more than Green", () => {
    // the rendered check (brightest 10% of the cloth pixels, HSV saturation p90 ≤ 0.75 Red, ≤ 0.55 Green) is in the
    // step 6 fix 1 review; here: the shader's own sRGB result at full light stays under the limits
    const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
    const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    expect(CLOTH_DESAT[0]).toBeGreaterThan(CLOTH_DESAT[1]);
    DYES.forEach((d, t) => {
      const c = new THREE.Color(d), wool = 1; // linear
      let r = c.r * wool, g = c.g * wool, bl = c.b * wool;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl, f = CLOTH_DESAT[t] * (0.5 + 0.5 * ss(0.6, 1, wool));
      r += (l - r) * f; g += (l - g) * f; bl += (l - bl) * f;
      const s = [r, g, bl].map(srgb), sat = 1 - Math.min(...s) / Math.max(...s);
      expect(sat, `team ${t}`).toBeLessThanOrEqual(t ? 0.55 : 0.75);
    });
    expect(src("flintlockCloth.ts")).toContain("uDesat * (0.5 + 0.5 * smoothstep(0.6, 1.0, wool))");
  });
  it("the props drop the stone/rock look for the cloth (no ice rock texture loaded for the flags)", () => {
    expect(src("flintlockProps.ts")).not.toMatch(/loadRock|stoneShader/);
  });
});

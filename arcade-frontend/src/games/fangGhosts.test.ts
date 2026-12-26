// Of Fire and Fang step 25 part B (cto TP-R22, TP-R23; brief of-fire-and-fang-plans.md section 3): a plan's missing pieces
// marked on the ground. One mesh, flat on the slope, no shadow or depth write, no overlaps, inside the triangle limits,
// nothing without a plan. The pieces here are made up: real plans never leave the server.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CORD, CORD_STEP, GHOST_KINDS, GHOST_TRIS, PlanGhosts, ghostOutlines, type GhostPiece } from "../art/fangGhosts";
import { MAP, ground } from "./fangScene";

const g0 = () => 0;
const tris = (o: THREE.BufferGeometry) => o.index!.count / 3;
type Tri = [number, number][];
const flat = (o: THREE.BufferGeometry): Tri[] => {
  const p = o.attributes.position, i = o.index!, out: Tri[] = [];
  for (let k = 0; k < i.count; k += 3) out.push([0, 1, 2].map((d) => [p.getX(i.getX(k + d)), p.getZ(i.getX(k + d))] as [number, number]));
  return out;
};
const inside = ([a, b, c]: Tri, x: number, z: number) => {
  const s = (p: number[], q: number[]) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]), e = 1e-6;
  const [u, v, w] = [s(a, b), s(b, c), s(c, a)];
  return (u > e && v > e && w > e) || (u < -e && v < -e && w < -e);
};
const covered = (t: Tri[], x: number, z: number) => t.filter((k) => inside(k, x, z)).length;
const one = (kind: GhostPiece["kind"], o: Partial<GhostPiece> = {}): GhostPiece => ({ kind, x: 0, z: 0, f: 0, ...o });

describe("a plan's outlines on the ground", () => {
  for (const kind of GHOST_KINDS) for (const stone of [false, true]) for (const next of [false, true]) {
    it(`${kind}${stone ? " stone" : ""}${next ? ", built next" : ""}: at most ${GHOST_TRIS.piece} triangles, nothing drawn twice, the same in all four turns`, () => {
      const at = [0, 1, 2, 3].map((f) => ghostOutlines([one(kind, { stone, next, f })], g0));
      const t = flat(at[0]), areas = at.map((o) => flat(o).reduce((n, [a, b, c]) => n + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0));
      expect(tris(at[0])).toBeLessThanOrEqual(GHOST_TRIS.piece);
      for (const a of areas) expect(a).toBeCloseTo(areas[0], 4);
      let twice = 0;
      for (let x = -2.21; x < 2.2; x += 0.0193) for (let z = -2.21; z < 2.2; z += 0.0193) if (covered(t, x, z) > 1) twice++;
      expect(twice).toBe(0); // see-through lines that cross would show a brighter spot
    });
  }
  it("a wall is the 4.0 x 0.6 m bar that will be drawn; stone has heavier lines and three cross lines", () => {
    const box = (o: THREE.BufferGeometry) => { o.computeBoundingBox(); return o.boundingBox!.getSize(new THREE.Vector3()); };
    const wood = ghostOutlines([one("wall")], g0), stone = ghostOutlines([one("wall", { stone: true })], g0);
    for (const o of [wood, stone]) { expect(box(o).x).toBeCloseTo(4, 3); expect(box(o).z).toBeCloseTo(0.6, 3); }
    expect(covered(flat(wood), 0.001, 0.001)).toBe(0); expect(covered(flat(stone), 0.001, 0.001)).toBe(1);
    expect(covered(flat(wood), 0.3, 0.3 - 0.1)).toBe(0); expect(covered(flat(stone), 0.3, 0.3 - 0.1)).toBe(1);
  });
  it("a gate is open in the middle, its leaves swing to the side it faces", () => {
    const t = flat(ghostOutlines([one("gate")], g0));
    for (let x = -0.3; x <= 0.3; x += 0.05) for (let z = -2; z <= 2; z += 0.05) expect(covered(t, x, z)).toBe(0);
    const z = t.flat().map((p) => p[1]); expect(Math.max(...z)).toBeGreaterThan(1); expect(Math.min(...z)).toBeGreaterThan(-0.31);
  });
  it("a corner's bar runs to the other bar and stops there, in every turn, also to a wall that stands", () => {
    for (const f of [0, 1, 2, 3]) for (const stands of [false, true]) {
      const c = [1, 0, -1, 0][f], s = [0, 1, 0, -1][f], turn = (x: number, z: number): [number, number] => [x * c + z * s, z * c - x * s];
      const [ax, az] = turn(0, 0), [bx, bz] = turn(3, 1);
      const a = one("wall", { x: ax, z: az, f }), b = one("wall", { x: bx, z: bz, f: (f + 1) % 4, stands });
      const t = flat(ghostOutlines([a, b], g0)), hit = (x: number, z: number) => covered(t, ...turn(x, z));
      expect(hit(2.01, 0.1), "no end line where the wall's own end was").toBe(0);
      expect(hit(2.65, 0.263)).toBe(1); // the bar goes on up to the other's face
      expect(hit(2.74, 0.001)).toBe(stands ? 0 : 1); // the other's own line, once
      expect(hit(2.9, 0.263)).toBe(0);
    }
  });
  it("two pieces in a row share one end line's width", () => {
    const t = flat(ghostOutlines([one("wall"), one("wall", { x: 4 })], g0));
    let w = 0; for (let x = 1.8; x < 2.2; x += 0.001) w += covered(t, x, 0.011) ? 0.001 : 0;
    expect(w).toBeCloseTo(CORD.wood, 2);
  });
  it("a piece that stands, or has a site on it, has no outline", () => {
    expect(tris(ghostOutlines([one("watchtower", { stands: true }), one("torch", { x: 8 })], g0))).toBe(2);
  });
  it("lies on the game's own ground: above it everywhere, never more than 10 cm up", () => {
    const h = (x: number, z: number) => ground(x, -z), vx = MAP.village.x as number, vy = MAP.village.y as number;
    const pieces: GhostPiece[] = [];
    GHOST_KINDS.forEach((kind, k) => { for (let i = 0; i < 4; i++) pieces.push(one(kind, { x: vx - 14 + i * 9.3, z: -vy - 14 + k * 5.1, f: i, stone: i % 2 === 0 })); });
    const o = ghostOutlines(pieces, h), p = o.attributes.position, ix = o.index!;
    for (let k = 0; k < ix.count; k += 3) for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
      const at = (get: (i: number) => number) => a * get(ix.getX(k)) + b * get(ix.getX(k + 1)) + c * get(ix.getX(k + 2));
      const up = at((i) => p.getY(i)) - h(at((i) => p.getX(i)), at((i) => p.getZ(i)));
      expect(up).toBeGreaterThan(0.005); expect(up).toBeLessThan(0.1);
    }
  });
});

describe("the plan's one mesh", () => {
  const many = Array.from({ length: 120 }, (_, i) => one(GHOST_KINDS[i % 7 > 2 ? i % 7 : 0], { x: (i % 12) * 6, z: Math.floor(i / 12) * 6, f: i % 4, stone: i % 2 === 0, next: i === 5 }));
  it("120 pieces: one mesh, at most 4,000 triangles, no shadow, no depth write, no light", () => {
    const s = new PlanGhosts(g0); s.set(many);
    expect(s.mesh.children).toHaveLength(0); expect(Array.isArray(s.mesh.material)).toBe(false);
    expect(s.tris).toBeLessThanOrEqual(GHOST_TRIS.plan);
    expect(s.mesh.castShadow || s.mesh.receiveShadow).toBe(false);
    const m = s.mesh.material; expect(m.depthWrite).toBe(false); expect(m.depthTest).toBe(true); expect(m.transparent).toBe(true); expect(m.lights).toBe(false); expect(m.toneMapped).toBe(false);
    s.dispose();
  });
  it("rebuilt only when the list changes, in 2 ms", () => {
    const s = new PlanGhosts(g0); s.set(many); s.set(many.map((p) => ({ ...p }))); expect(s.builds).toBe(1);
    s.set(many.map((p, i) => (i === 5 ? { ...p, next: false, stands: true } : p))); expect(s.builds).toBe(2);
    const t: number[] = []; for (let i = 0; i < 40; i++) { const a = performance.now(); ghostOutlines(many, g0); t.push(performance.now() - a); }
    expect(Math.min(...t)).toBeLessThan(2); // the fastest run: the code's own cost, not what else the machine is doing
    s.dispose();
  });
  it("without a plan it draws nothing, and a plan that goes away leaves nothing", () => {
    const s = new PlanGhosts(g0); expect(s.mesh.visible).toBe(false);
    s.set(null); expect(s.mesh.visible).toBe(false);
    s.set(many); expect(s.mesh.visible).toBe(true);
    s.set(many.map((p) => ({ ...p, stands: true }))); expect(s.mesh.visible).toBe(false);
    s.set(many); s.set(null); expect(s.mesh.visible).toBe(false); expect(s.tris).toBe(0);
    s.dispose();
  });
  it("follows the scene's night; by moon the step is less than half the day's; the next piece is stronger", () => {
    const s = new PlanGhosts(g0); s.setNight(0.5); expect(s.mesh.material.uniforms.fNight.value).toBe(0.5); s.dispose();
    for (let c = 0; c < 3; c++) {
      expect(CORD_STEP.night[0][c]).toBeLessThan(CORD_STEP.day[0][c] / 2);
      for (const k of ["day", "night"] as const) expect(CORD_STEP[k][1][c]).toBeGreaterThan(CORD_STEP[k][0][c] * 1.35);
    }
  });
});

// Of Fire and Fang step 25 part A (cto TP-R4, brief of-fire-and-fang-plans.md section 1): the short pieces that close
// the openings between neighbouring walls. Shut in every state, only where the server lets nobody through (its own
// fixture, test_fang_joins.py), from this viewer's own rows, never casting, no new batch, inside the triangle limits.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildingModel, type FangBuild, type FangState, type FangTier, type PartKey } from "../art/fangBuildings";
import { JOIN_ORDERS, JOIN_TRIS, findJoins, joinMatrix, joinParts, joinShapes, joinTris, type Join, type JoinPiece } from "../art/fangJoins";
import { STAGE_H, VillageView, joinPieces, type Kit } from "./fangBuildings";
import { buildingRows, type BuildingRow } from "./fangVillage";
import fixture from "./fangJoins.fixture.json";

type Case = { rows: number[][]; shut: number[][]; open?: boolean };
const rings = fixture.rings as unknown as Record<string, Case>, pairs = fixture.pairs as unknown as Record<string, Case>;
const PARTS: PartKey[] = ["bark", "plank", "stone", "roof", "iron", "bronze", "pitch", "flame"];
const models = new Map<string, ReturnType<typeof buildingModel>>();
const model = (kind: FangBuild, tier: FangTier, state: FangState, sab = false) => {
  const k = `${kind}:${tier}:${state}:${sab}`;
  if (!models.has(k)) models.set(k, buildingModel(kind, tier, state, sab));
  return models.get(k)!;
};
const testKit = (): Kit => ({ mats: Object.fromEntries(PARTS.map((k) => [k, new THREE.MeshBasicMaterial()])) as unknown as Record<PartKey, THREE.Material>, model });
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DIR = [[1, 0], [0, -1], [-1, 0], [0, 1]];
const piece = (id: number, x: number, z: number, f: number, o: Partial<JoinPiece> = {}): JoinPiece => ({ id, kind: "wall", tier: "wood", state: "built", x, z, f: ((f % 4) + 4) % 4, solid: true, ...o });
/** The second piece at (x, z) in the first's frame, the whole pair turned by t quarters. */
const turned = (x: number, z: number, t: number) => { const u = DIR[t % 4], w = DIR[(t + 3) % 4]; return [x * u[0] + z * w[0], x * u[1] + z * w[1]] as const; };

/** Where geometry crosses height y, as segments in (x, z), after `m`. */
function slice(g: THREE.BufferGeometry, m: THREE.Matrix4, y: number, out: number[][]) {
  const p = g.attributes.position, n = g.index ? g.index.count : p.count, t = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  for (let i = 0; i < n; i += 3) {
    for (let k = 0; k < 3; k++) t[k].fromBufferAttribute(p as THREE.BufferAttribute, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(m);
    const c: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if ((a.y - y) * (b.y - y) < 0) { const s = (y - a.y) / (b.y - a.y); c.push(a.x + (b.x - a.x) * s, a.z + (b.z - a.z) * s); }
    }
    if (c.length === 4) out.push(c);
  }
}
const CM = 0.01;
/** Whether something 1-2 cm wide gets past the join at height y: a flood on a 1 cm grid in the join's frame between the
 *  two pieces' own rows (taken as solid: their small slits are not the join's), from one side of it to the other. */
function leaks(j: Join, a: JoinPiece, b: JoinPiece, y: number): boolean {
  const inv = joinMatrix({ ...j, sy: 1 }).invert(), segs: number[][] = [];
  for (const p of [a, b]) {
    const m = inv.clone().multiply(new THREE.Matrix4().makeRotationY(p.f * Math.PI / 2).scale(V(1, p.sy ?? 1, 1)).setPosition(p.x, 0, p.z)), md = model(p.kind, p.tier, p.state);
    for (const g of Object.values(md.parts)) slice(g, m, y, segs);
  }
  for (const g of Object.values(joinParts(j.look))) slice(g, inv.clone().multiply(joinMatrix(j)), y, segs);
  const step = j.look.form === "step", mid = (p: JoinPiece) => V(p.x, 0, p.z).applyMatrix4(inv);
  const w = V(...([DIR[(b.f + 3) % 4][0], 0, DIR[(b.f + 3) % 4][1]] as [number, number, number])).transformDirection(inv);
  const face = (p: JoinPiece) => (p.kind === "gate" ? (p.tier === "stone" ? 0.29 : 0.19) : p.tier === "stone" ? 0.29 : 0); // boxes are hollow: from their face
  const row = (p: JoinPiece, across: number) => (p.kind === "wall" && p.tier === "wood" ? -0.12 * across : 0);
  const cb = mid(b).x + row(b, w.x) - face(b), wa = V(DIR[(a.f + 3) % 4][0], 0, DIR[(a.f + 3) % 4][1]).transformDirection(inv);
  const ca = step ? mid(a).x + row(a, wa.x) + face(a) : 1.0, side = step ? 1 : 1.5;
  const W = Math.round((cb - ca) / CM), H = Math.round((2 * side) / CM), grid = new Uint8Array(W * H);
  for (const [x0, z0, x1, z1] of segs) {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (CM / 4)) + 1;
    for (let k = 0; k <= n; k++) {
      const x = Math.floor((x0 + ((x1 - x0) * k) / n - ca) / CM), z = Math.floor((z0 + ((z1 - z0) * k) / n + side) / CM);
      if (x >= 0 && x < W && z >= 0 && z < H) grid[z * W + x] = 1;
    }
  }
  if (!step) { // the ending piece itself, up to its last log's middle (wood) or its end
    const z0 = row(a, wa.z), end = a.kind === "wall" && a.tier === "wood" ? 1.84 : 1.99;
    for (let x = 0; ca + x * CM < end; x++) grid[Math.floor((z0 + side) / CM) * W + x] = 1;
  }
  const todo: number[] = [];
  for (let x = 0; x < W; x++) if (!grid[x]) { grid[x] = 1; todo.push(x); }
  while (todo.length) {
    const k = todo.pop()!, x = k % W;
    if (k >= W * (H - 1)) return true;
    for (const [n, ok] of [[k + 1, x < W - 1], [k - 1, x > 0], [k + W, true], [k - W, k >= W]] as [number, boolean][]) if (ok && !grid[n]) { grid[n] = 1; todo.push(n); }
  }
  return false;
}
/** Up to where a join of this look must be shut (a wrecked one: 1.5 m; a battered one to its snapped log). */
const HEIGHTS: Record<string, number[]> = { site2: [0.05, 0.8, 1.5], built: [0.05, 0.8, 1.7, 2.6], battered: [0.05, 0.8, 1.5, 2.1], damaged: [0.05, 0.8, 1.5] };
const STATES: [FangState, number][] = [["site2", 1], ["built", 0.75], ["built", 1], ["battered", 1], ["damaged", 1]];
const KINDS2: ["wall" | "gate", "wall" | "gate"][] = [["wall", "wall"], ["gate", "wall"], ["wall", "gate"]];
const TIERS: [FangTier, FangTier][] = [["wood", "wood"], ["wood", "stone"], ["stone", "wood"], ["stone", "stone"]];

function check(a: JoinPiece, b: JoinPiece, form?: string) {
  const js = findJoins([a, b]), what = `${a.kind} ${a.tier} ${a.state} f${a.f} / ${b.kind} ${b.tier} ${b.state} f${b.f} at ${b.x},${b.z}`;
  expect(js.length, what).toBe(1);
  const j = js[0];
  if (form) expect(j.look.form, what).toBe(form);
  const [o, n] = j.id === a.id ? [a, b] : [b, a];
  for (const y of HEIGHTS[j.look.state]) expect(leaks(j, o, n, y * j.sy), `${what}: ${j.key} open at ${y} m`).toBe(false);
  expect(joinTris(j.look), what).toBeLessThanOrEqual(JOIN_TRIS[j.look.form]);
}

describe("joined walls: shut (TP-R4 a)", () => {
  // the second piece in the first's frame: at either end, either way along, facing either way
  const CORNERS = [3, -3].flatMap((x) => [1, -1].flatMap((z) => [1, 3].map((f) => [x, z, f]))), STEPS = [2, -2].flatMap((x) => [2, -2].flatMap((z) => [0, 2].map((f) => [x, z, f])));
  for (const [name, spots] of [["corner", CORNERS], ["step", STEPS]] as const) for (const [ka, kb] of KINDS2) {
    it(`${name}, ${ka} and ${kb}: no opening over 2 cm in any tier, state, order, end or facing`, () => {
      let id = 1;
      for (const [ta, tb] of TIERS) for (const [st, sy] of STATES) for (const [x, z, f] of spots) {
        check(piece(id++, 0, 0, 0, { kind: ka, tier: ta, state: st, sy }), piece(1000 + id, x, z, f, { kind: kb, tier: tb, state: st, sy }), name === "corner" && kb === "gate" ? "return" : name);
      }
    });
    it(`${name}, ${ka} and ${kb}: the same turned to all four quarters`, () => {
      for (const t of [0, 1, 2, 3]) for (const [x, z, f] of spots) for (const [ta, tb] of TIERS) {
        const [bx, bz] = turned(x, z, t);
        check(piece(1, 0, 0, t, { kind: ka, tier: ta }), piece(2, bx, bz, f + t, { kind: kb, tier: tb }));
      }
    });
  }
  it("takes the worse of the two looks, and a rising neighbour's height", () => {
    const st = (a: Partial<JoinPiece>, b: Partial<JoinPiece>) => { const j = findJoins([piece(1, 0, 0, 0, a), piece(2, 3, 1, 1, b)])[0]; check(piece(1, 0, 0, 0, a), piece(2, 3, 1, 1, b)); return [j.look.state, j.sy]; };
    expect(st({}, { state: "damaged" })).toEqual(["damaged", 1]);
    expect(st({ state: "battered" }, {})).toEqual(["battered", 1]);
    expect(st({ state: "damaged" }, { state: "site2" })).toEqual(["site2", 1]);
    expect(st({ sy: 0.75 }, { state: "damaged" })).toEqual(["damaged", 0.75]);
  });
  it("a wrecked one stays shut to 1.5 m and never lies on the ground; a stone one never sinks under 1.9 m", () => {
    for (const tier of ["wood", "stone"] as const) for (const j of [findJoins([piece(5, 0, 0, 0, { tier, state: "damaged" }), piece(6, 3, 1, 1, { tier })])[0]]) {
      const b = new THREE.Box3();
      for (const g of Object.values(joinParts(j.look))) { g.computeBoundingBox(); b.union(g.boundingBox!); }
      expect(b.max.y).toBeGreaterThan(1.9);
      if (tier === "stone") for (const x of [2.1, 2.6]) expect(new THREE.Raycaster(V(x, 5, 0.05), V(0, -1, 0)).intersectObject(new THREE.Mesh(joinParts(j.look).stone, new THREE.MeshBasicMaterial()))[0].point.y).toBeGreaterThanOrEqual(1.9);
    }
  });
});

describe("joined walls: only where the server lets nobody through (TP-R4 b)", () => {
  const rowsOf = (c: Case) => buildingRows(c.rows);
  /** Every corner point of the scene's joins stands in a shut cell, or within 0.45 m of a gate's end and off its leaves. */
  function inside(c: Case) {
    const rows = rowsOf(c), js = findJoins(joinPieces(rows)), v = V(0, 0, 0);
    const shut = (x: number, y: number) => c.shut.some(([cx, cy]) => Math.abs(cx - x) <= 1.001 && Math.abs(cy - y) <= 1.001);
    const gates = rows.filter((r) => r.kind === "gate").map((r) => { const ax = r.x1 - r.x0 > r.y1 - r.y0; return { cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, ax }; });
    for (const j of js) for (const g of Object.values(joinParts(j.look))) for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i).applyMatrix4(joinMatrix(j));
      const x = v.x, y = -v.z;
      const ends = gates.map((k) => ({ along: Math.abs(k.ax ? x - k.cx : y - k.cy), across: Math.abs(k.ax ? y - k.cy : x - k.cx) })).filter((k) => k.across < 1 && k.along < 2);
      for (const e of ends) if (e.across < 0.35) expect(e.along, `${j.key} at a leaf`).toBeGreaterThanOrEqual(1.55);
      if (!shut(x, y)) expect(ends.some((e) => e.along >= 2 - 0.45 - 1e-6), `${j.key}: ${x.toFixed(2)}, ${y.toFixed(2)}`).toBe(true);
    }
    return js;
  }
  it.each(Object.keys(rings))("the %s town plans' line: every opening joined, nothing outside the blocked cells, under 3k triangles", (name) => {
    const js = inside(rings[name]), n = (f: string) => js.filter((j) => j.look.form === f).length;
    // straight runs and four corners at every size (docs/arcade/of-fire-and-fang.md "Numbers (TP)" item 1); steps are hand-placed ones
    expect([n("step"), n("corner") + n("return")]).toEqual([0, 4]);
    expect(js.reduce((t, j) => t + joinTris(j.look), 0)).toBeLessThanOrEqual(3000);
  });
  it.each(Object.keys(pairs))("hand-placed, %s: a join when the server shuts it, none when a body passes", (name) => {
    const js = inside(pairs[name]);
    if (pairs[name].open) expect(js).toEqual([]);
    else expect(js.length).toBe(name === "end to end" ? 0 : 1); // end to end: the rows touch, nothing to close
  });
  it("none to a footing, rubble or a site that isn't solid; none for two pieces side by side", () => {
    for (const o of [{ state: "site1" }, { state: "rubble" }, { solid: false }] as Partial<JoinPiece>[]) {
      expect(findJoins([piece(1, 0, 0, 0), piece(2, 3, 1, 1, o)])).toEqual([]);
      expect(findJoins([piece(1, 0, 0, 0, o), piece(2, 2, 2, 0)])).toEqual([]);
    }
    expect(findJoins([piece(1, 0, 0, 0), piece(2, 0, 2, 0)])).toEqual([]);
  });
});

describe("joined walls: in the village view (TP-R4 c, e)", () => {
  const row = (bid: number, kind: "wall" | "gate" | "tower" | "storehouse", x0: number, y0: number, x1: number, y1: number, o: Partial<BuildingRow> = {}): BuildingRow =>
    ({ bid, kind, x0, y0, x1, y1, stone: false, stage: 3, hp: 100, f: x1 - x0 >= y1 - y0 ? 0 : 1, solid: true, ...o });
  const corner = (o: Partial<BuildingRow> = {}) => [row(1, "wall", 0, 0, 4, 2), row(2, "wall", 4, 0, 6, 4, o)];
  const batches = (v: VillageView) => (v as unknown as { batches: Map<string, { size: number; mesh: THREE.Mesh }> }).batches;
  it("follows this viewer's own rows: a neighbour lost unseen keeps it, seen as rubble or gone drops it, in the same call", () => {
    const v = new VillageView(testKit(), () => 0);
    v.setBuildings(corner()); expect(v.joinCount()).toBe(1);
    v.setBuildings(corner()); expect(v.joinCount()).toBe(1); // the row this side remembers, though the wall is gone
    v.setBuildings(corner({ hp: 0 })); expect(v.joinCount()).toBe(0);
    v.setBuildings(corner()); expect(v.joinCount()).toBe(1);
    v.setBuildings(corner().slice(0, 1)); expect(v.joinCount()).toBe(0);
    v.setBuildings(corner().slice(1)); expect(v.joinCount()).toBe(0);
    v.setBuildings(corner({ stage: 1 })); expect(v.joinCount()).toBe(1);
    v.setBuildings(corner({ stage: 0 })); expect(v.joinCount()).toBe(0);
    v.setBuildings(corner({ solid: false, stage: 0 })); expect(v.joinCount()).toBe(0);
    v.setBuildings([]); expect(v.joinCount()).toBe(0);
    for (const b of batches(v).values()) expect(b.size).toBe(0);
  });
  it("none to a watchtower or a storehouse", () => {
    const v = new VillageView(testKit(), () => 0);
    v.setBuildings([row(1, "wall", 0, 0, 4, 2), row(2, "tower", 4, 0, 8, 4), row(3, "storehouse", -6, 0, 0, 4)]);
    expect(v.joinCount()).toBe(0);
  });
  it("never casts: the casting batches hold the same with and without joins, and no batch is new where a site or gate stands", () => {
    const line = rings["6v6"].rows.map((r) => [...r]), steps = pairs.step.rows.map((r) => [r[0] + 100, r[1], r[2] + 90, r[3], r[4] + 90, ...r.slice(5)]);
    const rows = buildingRows([...line, ...steps]), v = new VillageView(testKit(), () => 0);
    rows[0].stage = 1; rows[1].stage = 1; rows[1].stone = true; // a wood and a stone site: bark:0 and stone:0 are there
    v.setBuildings(rows);
    expect(v.joinCount()).toBe(5);
    const apart = new VillageView(testKit(), () => 0);
    apart.setBuildings(rows.map((r, i) => ({ ...r, x0: r.x0 + i * 100, x1: r.x1 + i * 100 }))); // the same pieces, no neighbours
    expect(apart.joinCount()).toBe(0);
    for (const [k, b] of batches(v)) { if (b.mesh.castShadow) expect(b.size, k).toBe(batches(apart).get(k)!.size); }
    expect([...batches(v).keys()].sort()).toEqual([...batches(apart).keys()].sort());
    expect(v.calls()).toBe(apart.calls());
  });
  it("moves only what changed, shakes with its owner, and gives its box under the owner's bid", () => {
    const v = new VillageView(testKit(), () => 2);
    v.setBuildings(corner());
    const [j] = v.joinBoxes();
    expect(j.bid).toBe(1); expect(j.y0).toBe(2); expect(j.x0).toBeGreaterThan(3.9); expect(j.x1).toBeLessThan(5.2); expect(j.top).toBeGreaterThan(4.7);
    const at = () => v.matrices(1).at(-1)!.elements[12], rest = at();
    v.shake(1, 1000); v.update(1010, 0.01, () => false);
    expect(at()).not.toBe(rest);
    v.update(1200, 0.2, () => false);
    expect(at()).toBeCloseTo(rest, 9);
  });
  it("120 pieces: found in at most 1 ms; at most 4 log orders a look", () => {
    const rows: BuildingRow[] = [];
    for (let i = 0; i < 40; i++) rows.push(row(3 * i + 1, "wall", i * 8, 0, i * 8 + 4, 2), row(3 * i + 2, "wall", i * 8 + 4, 0, i * 8 + 6, 4), row(3 * i + 3, "wall", i * 8 + 2, -2, i * 8 + 6, 0));
    const ps = joinPieces(rows);
    let best = Infinity;
    for (let k = 0; k < 30; k++) { const t = performance.now(); findJoins(ps); best = Math.min(best, performance.now() - t); }
    expect(best).toBeLessThanOrEqual(1);
    const js = findJoins(ps), before = joinShapes();
    expect(js.length).toBeGreaterThanOrEqual(80);
    js.forEach((j) => joinParts(j.look, j.key));
    expect(joinShapes() - before).toBeLessThanOrEqual(3 * JOIN_ORDERS);
    expect(STAGE_H.length).toBe(4);
  });
});

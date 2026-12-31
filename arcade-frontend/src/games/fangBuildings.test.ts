// Of Fire and Fang step 5's village with the artist's kit (art 5.3-5.4, 5.7; cto I1b, R1, B1): every caster inside the
// server's shade box + 0.3 m, the triangle caps, batched per material (buildings <= 30 draw calls in the B1
// village), incremental updates (<= 4 ms for 200 changed buildings), gates and bells moving their own instances,
// berries picked per bush, arrows leaving the bow at the loose.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { BOX_SLACK, BELL, FangBuildingKit, SABOTAGE_SECONDS, SHADOW_MODE, sabotagePose, BERRY_STEPS, FANG_BOXES, buildingModel, modelBounds, type FangBuild, type FangState, type FangTier, type PartKey } from "../art/fangBuildings";
import { addPools, makePools } from "../art/fangMaterials";
import { Batch, KIT_KIND, MAX_ARROWS, SHADOW_BATCH, SHAKE_M, SHAKE_S, STICK_S, shakeOffset, batchable, STAGE_H, VillageView, arrowAt, stuckIn, arrowGeometry, berryFill, gateStep, ghostGeometry, lookOf, placeOf, type Kit } from "./fangBuildings";
import { CASTER_LAYER } from "./fangShadowCast";
import { BOX, BUILD_SHOP, KINDS, type BuildingRow, type Kind } from "./fangVillage";

const PARTS: PartKey[] = ["bark", "plank", "stone", "roof", "iron", "bronze", "pitch", "flame"];
/** The kit with plain materials (FangBuildingKit's photo materials need a browser): the same cached geometry. */
function testKit(): Kit {
  const cache = new Map<string, ReturnType<typeof buildingModel>>();
  return {
    mats: Object.fromEntries(PARTS.map((k) => [k, new THREE.MeshBasicMaterial()])) as unknown as Record<PartKey, THREE.Material>,
    model(kind: FangBuild, tier: FangTier, state: FangState, sabotaged = false) {
      const key = `${kind}:${tier}:${state}:${sabotaged}`;
      if (!cache.has(key)) cache.set(key, buildingModel(kind, tier, state, sabotaged));
      return cache.get(key)!;
    },
  };
}
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const STATES: FangState[] = ["site1", "site2", "built", "damaged", "rubble"];
let bid = 1;
const row = (kind: Kind, x: number, y: number, o: Partial<BuildingRow> = {}): BuildingRow => {
  const [w, d] = BOX[kind] ? [BOX[kind]![0], BOX[kind]![1]] : [2, 2];
  const hw = Math.max(1, Math.round(w / 2)), hd = Math.max(1, Math.round(d / 2));
  return { bid: bid++, kind, x0: x - hw, y0: y - hd, x1: x + hw, y1: y + hd, stone: false, stage: 3, hp: 100, ...o };
};
/** B1's village: ~40 walls (every 3rd stone), 2 gates, 4 watchtowers, the storehouse, 32 torches, 2 braziers, a bell. */
function b1Village(): BuildingRow[] {
  const out: BuildingRow[] = [];
  for (let i = 0; i < 40; i++) out.push(row("wall", 300 + (i % 20) * 4, 200 + Math.floor(i / 20) * 40, { stone: i % 3 === 0 }));
  out.push(row("gate", 290, 210), row("gate", 290, 230, { stone: true }));
  for (let i = 0; i < 4; i++) out.push(row("tower", 280 + i * 20, 260));
  out.push(row("storehouse", 340, 220));
  for (let i = 0; i < 32; i++) out.push(row("torch", 300 + i * 2, 250));
  out.push(row("brazier", 320, 270), row("brazier", 330, 270), row("bell", 345, 230));
  return out;
}

describe("RP step 13: a broken gate and a torn-down brazier in the village", () => {
  const near = (a: THREE.Matrix4, b: THREE.Matrix4, eps = 1e-3) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) <= eps);
  /** The moving parts' matrices the resting sabotaged look should show, in slot order. */
  const resting = (r: BuildingRow, t = Infinity) => {
    const { cx, cy, yaw } = placeOf(r), base = new THREE.Matrix4().compose(new THREE.Vector3(cx, 0, -cy), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    const lk = lookOf(r), m = buildingModel(lk.kind, lk.tier, lk.state, true);
    return m.moving.flatMap((mv) => Object.keys(mv.parts).filter((k) => k !== "flame").map(() => base.clone().multiply(sabotagePose(mv.name, lk.tier, r.f ?? 0, t, new THREE.Matrix4(), m.wreck))));
  };
  const movers = (v: VillageView, r: BuildingRow) => { // after the still parts, before the shadow proxy
    const lk = lookOf(r), still = Object.keys(buildingModel(lk.kind, lk.tier, lk.state, true).parts).filter((k) => k !== "flame").length;
    return v.matrices(r.bid).slice(still, still + resting(r).length);
  };
  for (const kind of ["gate", "brazier"] as Kind[]) for (const stone of [false, true]) {
    if (kind === "brazier" && stone) continue;
    it(`a ${stone ? "stone " : ""}${kind} seen already sabotaged rests in its broken pose at once, and stays there with a walker beside it`, () => {
      const v = new VillageView(testKit(), () => 0), r = row(kind, 300, 200, { sab: true, stone, f: 1 });
      v.setBuildings([r]);
      const want = resting(r);
      expect(want.length).toBeGreaterThan(1);
      movers(v, r).forEach((m, i) => expect(near(m, want[i]), `${kind} ${i}`).toBe(true));
      for (let i = 0; i < 20; i++) v.update(1000 + i * 100, 0.1, () => true, () => null); // a villager walks through: it never swings
      movers(v, r).forEach((m, i) => expect(near(m, want[i])).toBe(true));
    });
    it(`a ${stone ? "stone " : ""}${kind} sabotaged before our eyes falls from the fx on, whichever of fx and row comes first, casting on the way`, () => {
      for (const fxFirst of [true, false]) {
        const v = new VillageView(testKit(), () => 0), r = row(kind, 300, 200, { stone }), broken = { ...r, sab: true };
        v.setBuildings([r]);
        v.update(5000, 0.016, () => false, () => null);
        if (fxFirst) { v.sabotage(r.bid, 5000); v.setBuildings([broken]); } else { v.setBuildings([broken]); v.sabotage(r.bid, 5000); }
        const len = SABOTAGE_SECONDS[kind as "gate" | "brazier"]!, was = v.casters;
        v.update(5000 + len * 400, 0.016, () => false, () => null);
        const mid = resting(broken, len * 0.4);
        movers(v, broken).forEach((m, i) => expect(near(m, mid[i])).toBe(true));
        expect(v.casters).toBeGreaterThan(was);
        v.update(5000 + len * 1000 + 50, 0.016, () => false, () => null);
        const end = resting(broken);
        movers(v, broken).forEach((m, i) => expect(near(m, end[i])).toBe(true));
        const still = v.casters;
        v.update(9000, 0.016, () => false, () => null);
        expect(v.casters).toBe(still); // at rest: no shadow redraws
      }
    });
  }
  it("a gate being torn at is drawn shut though a villager stands by it, and opens for him again after", () => {
    const v = new VillageView(testKit(), () => 0), r = row("gate", 300, 200);
    v.setBuildings([r]); v.update(0, 0.016, () => false, () => null);
    const shut = v.matrices(r.bid);
    for (let i = 1; i <= 60; i++) { v.hold(r.bid, i * 33); v.update(i * 33, 0.033, () => true, () => null); }
    v.matrices(r.bid).forEach((m, j) => expect(near(m, shut[j])).toBe(true));
    for (let i = 61; i <= 140; i++) v.update(i * 33, 0.033, () => true, () => null);
    expect(v.matrices(r.bid).every((m, j) => near(m, shut[j]))).toBe(false);
  });
  it("locked, it opens only for somebody who goes through, not for a villager who stands near", () => {
    const v = new VillageView(testKit(), () => 0), r = row("gate", 300, 200);
    v.setBuildings([r]);
    const open = () => (v as any).gates.get(r.bid) as number, by = (d: number) => (_x: number, _y: number, reach: number) => d <= reach;
    let t = 0;
    const run = (d: number) => { for (let i = 0; i < 60; i++) v.update((t += 50), 0.05, by(d)); };
    run(3);
    expect(open()).toBe(1);
    v.locked = true;
    run(3);
    expect(open()).toBe(0);
    run(0.5);
    expect(open()).toBe(1);
  });

  it("mended, the gate's leaves swing shut from where they hung to a whole shut gate (no jump)", () => {
    const v = new VillageView(testKit(), () => 0), whole = row("gate", 300, 200), r = { ...whole, sab: true };
    const ref = new VillageView(testKit(), () => 0); ref.setBuildings([whole]); ref.update(0, 0.016, () => false, () => null);
    v.setBuildings([r]); v.update(1000, 0.016, () => false, () => null);
    v.setBuildings([whole]);
    let prev = v.matrices(r.bid), worst = 0;
    for (let i = 1; i <= 90; i++) {
      v.update(1000 + i * 16, 0.016, () => false, () => null);
      const now = v.matrices(r.bid);
      now.forEach((m, j) => { worst = Math.max(worst, ...m.elements.map((e, k) => Math.abs(e - prev[j].elements[k]))); });
      prev = now;
    }
    expect(worst).toBeLessThan(0.2);
    const shut = ref.matrices(r.bid);
    prev.forEach((m, j) => expect(near(m, shut[j]), `part ${j}`).toBe(true));
  });
  it("posing allocates nothing a frame: the moving parts are resolved once, on placing", () => {
    const src: string = readFileSync(new URL("./fangBuildings.ts", import.meta.url), "utf8");
    const body = src.slice(src.indexOf("  private pose("), src.indexOf("  /** fx \"sab\""));
    expect(body).toContain("sabotagePose(");
    expect(body).not.toMatch(/new |\.clone\(|Object\.|=> /);
  });
});

describe("the artist's kit in the game (cto I1b): box fit and triangle caps", () => {
  for (const kind of ["wall", "gate", "tower", "storehouse"] as const) for (const tier of ["wood", "stone"] as FangTier[]) {
    if (kind === "storehouse" && tier === "stone") continue;
    it(`${kind} (${tier}): inside the server box + 0.3 m and filling it to within 0.3 m of the top`, () => {
      const k = KIT_KIND[kind], [w, d, h] = BOX[kind]!, bb = modelBounds(buildingModel(k, tier, "built"));
      expect(FANG_BOXES[k]).toEqual({ w, d, h }); // the kit's box is the server's
      expect(Math.max(-bb.min.x, bb.max.x)).toBeLessThanOrEqual(w / 2 + BOX_SLACK + 1e-6);
      expect(Math.max(-bb.min.z, bb.max.z)).toBeLessThanOrEqual(d / 2 + BOX_SLACK + 1e-6);
      expect(bb.max.y).toBeLessThanOrEqual(h + BOX_SLACK + 1e-6);
      expect(bb.max.y).toBeGreaterThanOrEqual(h - 0.3);
    });
  }
  const CAP: Partial<Record<FangBuild, number>> = { wall: 300, gate: 600, watchtower: 2500, storehouse: 2500, torch: 200, brazier: 2500, bell: 2500 };
  it("triangle caps in every state and tier (cto I1b): wall <= 300, gate <= 600 (frame + both leaves), watchtower, storehouse, brazier, bell <= 2.5k, torch <= 200", () => {
    for (const [kind, cap] of Object.entries(CAP) as [FangBuild, number][]) for (const tier of ["wood", "stone"] as FangTier[]) for (const st of [...STATES, "battered"] as FangState[]) for (const sab of [false, true]) { // + the repairs brief's looks
      const m = buildingModel(kind, tier, st, sab);
      const n = Object.values(m.parts).reduce((s, g) => s + tris(g!), 0) + m.moving.reduce((s, mv) => s + Object.values(mv.parts).reduce((t, g) => t + tris(g!), 0), 0);
      expect(n, `${kind} ${tier} ${st}`).toBeLessThanOrEqual(cap);
      expect(m.tris).toBe(n);
    }
  });
  it("the gate's frame is within the wall's 300 (its leaves and bar move: their own instances)", () => {
    for (const tier of ["wood", "stone"] as FangTier[]) {
      const m = buildingModel("gate", tier, "built");
      const frame = Object.values(m.parts).reduce((s, g) => s + tris(g!), 0);
      const leaves = m.moving.reduce((s, mv) => s + Object.values(mv.parts).reduce((t, g) => t + tris(g!), 0), 0);
      console.log(`gate ${tier}: frame ${frame} tris, moving ${leaves} tris, all ${m.tris}`);
      expect(frame).toBeLessThanOrEqual(300);
      expect(m.tris).toBeLessThanOrEqual(600); // frame + both leaves + bar (cto I1b)
    }
  });
  it("rows map to the kit's looks: tower = watchtower, stages 0-1 are sites, HP < 90% battered, < 50% damaged, 0 rubble, sabotaged a flag (RP)", () => {
    expect(KINDS.map((k) => KIT_KIND[k])).toEqual(["wall", "gate", "watchtower", "torch", "brazier", "bell", "storehouse", "forge"]);
    const r = row("tower", 300, 200, { stone: true });
    expect(lookOf({ ...r, stage: 0 })).toEqual({ kind: "watchtower", tier: "stone", state: "site1", sabotaged: false });
    expect(lookOf({ ...r, stage: 3, hp: 70 }).state).toBe("battered");
    expect(lookOf({ ...row("gate", 300, 200), sab: true })).toEqual({ kind: "gate", tier: "wood", state: "built", sabotaged: true });
    expect(lookOf({ ...r, stage: 1 }).state).toBe("site2");
    expect(lookOf({ ...r, stage: 3, hp: 40 }).state).toBe("damaged");
    expect(lookOf({ ...r, stage: 3, hp: 0 }).state).toBe("rubble");
    expect(STAGE_H).toEqual([1, 1, 0.75, 1]); // the kit's site looks carry stages 0-1; stage 2 is the built look scaled
    expect(placeOf({ x0: 300, y0: 212, x1: 302, y1: 216 }).yaw).toBeCloseTo(Math.PI / 2, 9);
    expect(placeOf({ x0: 298, y0: 214, x1: 302, y1: 216 })).toEqual({ cx: 300, cy: 215, yaw: 0 });
    for (const f of [0, 1, 2, 3]) expect(placeOf({ x0: 298, y0: 214, x1: 302, y1: 216, f }).yaw).toBeCloseTo((f * Math.PI) / 2, 9); // RO1
  });
  it("step 6b (RO2): each kit model at yaw f x 90 deg fits inside the swapped server box + 0.3 m, door on the f side", () => {
    for (const kind of ["wall", "gate", "tower", "storehouse"] as const) for (const f of [0, 1, 2, 3]) {
      const [w, d, h] = BOX[kind]!, [bw, bd] = f % 2 === 0 ? [w, d] : [d, w];
      const m = buildingModel(KIT_KIND[kind], "wood", "built");
      const rot = new THREE.Matrix4().makeRotationY((f * Math.PI) / 2);
      const bb = new THREE.Box3();
      for (const g of [...Object.values(m.parts), ...m.moving.flatMap((mv) => Object.values(mv.parts))]) {
        if (!g) continue;
        const c = g.clone().applyMatrix4(rot); c.computeBoundingBox(); bb.union(c.boundingBox!); c.dispose();
      }
      expect(Math.max(-bb.min.x, bb.max.x), `${kind} f${f}`).toBeLessThanOrEqual(bw / 2 + BOX_SLACK + 1e-6);
      expect(Math.max(-bb.min.z, bb.max.z), `${kind} f${f}`).toBeLessThanOrEqual(bd / 2 + BOX_SLACK + 1e-6);
      expect(bb.max.y).toBeLessThanOrEqual(h + BOX_SLACK + 1e-6);
    }
    // the model's +z (door / ladder) face turns to map south, east, north, west (scene z = -map y)
    const door = (f: number) => new THREE.Vector3(0, 0, 1).applyMatrix4(new THREE.Matrix4().makeRotationY((f * Math.PI) / 2));
    expect([0, 1, 2, 3].map((f) => { const v = door(f); return [Math.round(v.x) || 0, Math.round(-v.z) || 0]; })).toEqual([[0, -1], [1, 0], [0, 1], [-1, 0]]);
  });
  it("LS-R13: the arrows take the torches' light from the pools, which know the buildings' shadows", () => {
    const pools = makePools(), v = new VillageView(testKit(), () => 0, null, (m) => addPools(m, pools));
    expect((v as any).arrows.material.customProgramCacheKey()).toContain("|pools");
  });
  it("step 6b: a ghost site casts nothing; a solid site casts its full server box (proxy); built casts its model", () => {
    const v = new VillageView(testKit(), () => 0);
    const casting = () => [...(v as any).batches.get(SHADOW_BATCH)?.inst.keys() ?? []].map((k: string) => k.split("|")[1]);
    const w = row("wall", 300, 215, { stage: 0, hp: 10, f: 0, owner: 3, solid: false });
    v.setBuildings([w]);
    expect(casting()).toEqual([]);
    v.setBuildings([{ ...w, solid: true }]);
    expect(casting()).toEqual(["box"]);
    v.setBuildings([{ ...w, solid: true, stage: 3, hp: 100 }]);
    expect(casting().length).toBeGreaterThan(0);
    expect(casting()).not.toContain("box");
    v.dispose();
  });
  it("no placeholder kit is left: the game's file has no geometry of its own but the arrow", () => {
    const src = readFileSync(new URL("./fangBuildings.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/kitParts|rawParts|palisadeSegment|leafGeometry|bellGeometry/);
    expect(src.match(/new THREE\.\w+Geometry\(/g)!.every((m) => /Cylinder|Cone|Plane|Box|Buffer/.test(m))).toBe(true); // arrow + shadow proxy only
  });
});

describe("one shadow batch for all buildings (cto 2026-12-26)", () => {
  type B = { size: number; mesh: THREE.BatchedMesh; inst: Map<string, number>; matrix(k: string): THREE.Matrix4 | null };
  const batches = (v: VillageView) => (v as unknown as { batches: Map<string, B> }).batches, shade = (v: VillageView) => batches(v).get(SHADOW_BATCH);
  const castTris = (v: VillageView) => { const b = shade(v); let n = 0; if (b) for (const i of b.inst.values()) n += b.mesh.getGeometryRangeAt(b.mesh.getGeometryIdAt(i))!.indexCount / 3; return n; };
  const tris = (p: Record<string, THREE.BufferGeometry>) => Object.entries(p).reduce((n, [k, g]) => n + (k === "flame" ? 0 : (g.index ? g.index.count : g.attributes.position.count) / 3), 0);
  it("the village: one drawn batch a material, none of them casts; one more casts, in the shadow pass only, with corners alone", () => {
    const v = new VillageView(testKit(), () => 0); v.setBuildings(b1Village());
    const all = [...batches(v)], seen = all.filter(([k]) => k !== SHADOW_BATCH);
    expect(all.length - seen.length).toBe(1); expect(new Set(seen.map(([, b]) => b.mesh.material)).size).toBe(seen.length);
    for (const [, b] of seen) { expect(b.mesh.castShadow).toBe(false); expect(b.mesh.layers.mask).toBe(1); }
    const s = shade(v)!; expect([s.mesh.castShadow, s.mesh.layers.mask]).toEqual([true, 1 << CASTER_LAYER]); expect(Object.keys(s.mesh.geometry.attributes).filter((k) => k !== "batchId")).toEqual(["position"]);
    v.dispose();
  });
  it("every kind, tier, state and stage casts the same triangles as before: its box, its own parts, or nothing", () => {
    const kit = testKit(); let boxes = 0, models = 0, none = 0;
    for (const kind of Object.keys(KIT_KIND) as Kind[]) for (const stone of [false, true]) for (const stage of [0, 1, 2, 3]) for (const hp of [100, 70, 30, 0]) for (const sab of [false, true]) for (const solid of [true, false]) {
      const r = row(kind, 300, 200, { stone, stage, hp, sab, solid }), v = new VillageView(kit, () => 0); v.setBuildings([r]);
      const lk = lookOf(r), m = kit.model(lk.kind, lk.tier, lk.state, lk.sabotaged), rubble = lk.state === "rubble";
      const box = solid && !rubble && !!FANG_BOXES[lk.kind] && (SHADOW_MODE[lk.kind] === "proxy" || stage < 3); // the rule before (step 6b, SH7)
      const want = !solid ? 0 : box ? 12 : tris(m.parts as any) + m.moving.reduce((n, mv) => n + tris(mv.parts as any), 0);
      expect(castTris(v), `${kind} ${JSON.stringify({ stone, stage, hp, sab, solid })}`).toBe(want);
      if (!solid) none++; else if (box) boxes++; else models++;
      v.setBuildings([]); expect(shade(v)?.size ?? 0).toBe(0); v.dispose();
    }
    expect(Math.min(boxes, models, none)).toBeGreaterThan(20);
  });
  it("moving parts move in both: a rung bell, a torn-down brazier's bowl; a gate's leaves swing while its box stands", () => {
    const v = new VillageView(testKit(), () => 0), bell = row("bell", 300, 200), bowl = row("brazier", 310, 200, { sab: true }), gate = row("gate", 320, 200);
    v.setBuildings([bell, bowl, gate]);
    /** Each casting moving part beside the drawn one of the same name. */
    const pairs = () => { const out: [string, number[], number[]][] = []; for (const key of shade(v)!.inst.keys()) { const [b, name, k] = key.split("|"); if (!name || name === "box") continue; out.push([key, shade(v)!.matrix(key)!.toArray(), batches(v).get(`${k}:0`)!.matrix(`${b}|${name}`)!.toArray()]); } return out; };
    const same = () => { for (const [k, a, b] of pairs()) expect(a, k).toEqual(b); };
    const box = () => shade(v)!.matrix(`${gate.bid}|box`)!.toArray(), rest = pairs(), box0 = box(), leaves = () => v.matrices(gate.bid).map((m) => m.toArray()), shut = leaves();
    expect(rest.some(([k]) => k.startsWith(`${bell.bid}|`))).toBe(true); expect(rest.some(([k]) => k.startsWith(`${bowl.bid}|`))).toBe(true);
    v.ring(bell.bid, 1000); v.sabotage(bowl.bid, 1000);
    let moved = new Set<string>();
    for (let t = 1000; t < 1600; t += 50) { v.update(t, 0.05, () => true); same(); pairs().forEach(([k, a], i) => { if (a.join() !== rest[i][1].join()) moved.add(k.split("|")[0]); }); }
    expect([...moved].sort()).toEqual([String(bell.bid), String(bowl.bid)].sort());
    expect(leaves()).not.toEqual(shut); expect(box()).toEqual(box0);
    v.shake(bell.bid, 1600); v.update(1610, 0.01, () => true); same(); v.dispose();
  });
  it("a faded building still casts in full, and its shadow batch holds no fade", () => {
    const v = new VillageView(testKit(), () => 0), rows = [row("wall", 300, 200), row("tower", 310, 200), row("storehouse", 320, 200)]; v.setBuildings(rows);
    const n = castTris(v), keys = [...shade(v)!.inst.keys()], c = v.casters; expect(n).toBeGreaterThan(100);
    for (const r of rows) v.setCut(r.bid, 0, 1.4);
    expect(castTris(v)).toBe(n); expect([...shade(v)!.inst.keys()]).toEqual(keys); expect(v.casters).toBe(c); expect((shade(v)!.mesh as any)._colorsTexture).toBeNull();
    expect(v.cutsOf(rows[0].bid).every((x) => x !== 1)).toBe(true); v.dispose();
  });
  it("the kit's materials cast by their back faces with nothing cut out, as the plain one does", () => {
    const mats = new FangBuildingKit({ get: () => new THREE.Texture() } as any).mats;
    for (const [k, m] of Object.entries(mats) as [string, THREE.MeshStandardMaterial][]) if (k !== "flame") expect([k, m.side, m.shadowSide, m.alphaTest, m.alphaMap ?? null, m.transparent]).toEqual([k, THREE.FrontSide, null, 0, null, false]);
  });
});

describe("VillageView: instanced, incremental (cto R1, B1)", () => {
  it("the B1 village draws its buildings in <= 30 calls; the same rows again change nothing", () => {
    const v = new VillageView(testKit(), () => 0);
    const rows = b1Village();
    expect(rows.filter((r) => r.kind === "wall")).toHaveLength(40);
    v.setBuildings(rows);
    const calls = v.calls();
    console.log(`B1 village: ${rows.length} buildings in ${calls} building draw calls`);
    expect(calls).toBeLessThanOrEqual(30);
    const c = v.casters;
    v.setBuildings(rows.map((r) => ({ ...r })));
    expect(v.casters).toBe(c);
    v.dispose();
  });
  it("200 changed buildings update in <= 4 ms (median), and only the changed ones move", () => {
    const v = new VillageView(testKit(), () => 0);
    const rows: BuildingRow[] = [];
    for (let i = 0; i < 200; i++) rows.push(row((["wall", "gate", "tower", "torch", "storehouse"] as Kind[])[i % 5], 200 + (i % 20) * 8, 200 + Math.floor(i / 20) * 8));
    const hurt = rows.map((r) => ({ ...r, hp: 40 })), healed = rows.map((r) => ({ ...r }));
    v.setBuildings(rows); v.setBuildings(hurt); v.setBuildings(healed); // every look's geometry cached
    // cto I2b: load only ever slows a round, so the cost is the best of 5 rounds' medians (9 updates a round)
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      const ms: number[] = [];
      for (let k = 0; k < 9; k++) {
        const t0 = performance.now();
        v.setBuildings(k % 2 ? healed : hurt);
        ms.push(performance.now() - t0);
      }
      ms.sort((a, b) => a - b);
      best = Math.min(best, ms[4]);
    }
    console.log(`200 buildings changed: median ${best.toFixed(2)} ms (best of 5 rounds)`);
    if (best > 4) console.warn(`WARNING 200 buildings changed: ${best.toFixed(2)} ms > 4 ms budget`);
    expect(best).toBeLessThanOrEqual(8); // cto I2b: budget 4 ms, CI ceiling ~2x (loaded Mac / Docker)
    // one row changes: one building's instances move, the others keep their slots
    const before = v.calls();
    const one = healed.map((r, i) => (i === 0 ? { ...r, hp: 40 } : r));
    let oneMs = Infinity; // best of 5 (cto I2b)
    for (let r = 0; r < 5; r++) {
      v.setBuildings(healed);
      const t0 = performance.now();
      v.setBuildings(one);
      oneMs = Math.min(oneMs, performance.now() - t0);
    }
    if (oneMs > 2) console.warn(`WARNING one building changed: ${oneMs.toFixed(2)} ms > 2 ms budget`);
    expect(oneMs).toBeLessThan(4); // cto I2b: budget 2 ms, CI ceiling ~2x
    expect(v.calls()).toBeGreaterThanOrEqual(before - 1);
    v.setBuildings([]);
    expect(v.calls()).toBe(0);
    v.dispose();
  });
  it("a gate opens its own leaves over GATE_SECONDS when your side is near, then shuts", () => {
    const v = new VillageView(testKit(), () => 0);
    const g = row("gate", 300, 200);
    v.setBuildings([g]);
    const yawOfLeaves = () => v.matrices(g.bid).map((m) => m.elements[0]);
    const shut = yawOfLeaves();
    expect(shut.every((c) => c > 0.99)).toBe(true); // everything square (shut)
    let t = 0;
    const c = v.casters;
    for (; t < 1.2; t += 0.05) v.update(t * 1000, 0.05, () => true);
    expect(v.casters).toBeGreaterThan(c);
    expect(yawOfLeaves().some((c) => Math.abs(c) < 0.05)).toBe(true); // a leaf turned 90 degrees
    for (; t < 2.6; t += 0.05) v.update(t * 1000, 0.05, () => false);
    expect(yawOfLeaves().every((c) => c > 0.99)).toBe(true);
    v.dispose();
  });
  it("a rung bell swings its own instance and comes to rest after BELL.seconds", () => {
    const v = new VillageView(testKit(), () => 0);
    const b = row("bell", 300, 200);
    v.setBuildings([b]);
    const tilt = () => Math.max(...v.matrices(b.bid).map((m) => Math.abs(m.elements[6])));
    v.update(0, 0.016, () => false);
    expect(tilt()).toBeLessThan(1e-6);
    v.ring(b.bid, 0);
    let max = 0;
    for (let t = 0.02; t < 1.5; t += 0.02) { v.update(t * 1000, 0.02, () => false); max = Math.max(max, tilt()); }
    expect(max).toBeGreaterThan(0.2);
    for (let t = 1.5; t < BELL.seconds + 0.5; t += 0.05) v.update(t * 1000, 0.05, () => false);
    expect(tilt()).toBeLessThan(1e-3);
    v.dispose();
  });
  it("step 8: a beast's blow (fx bhit) shakes the wall and the gate (leaves too) ~0.1 s, then they stand exactly where they were", () => {
    for (const kind of ["wall", "gate"] as Kind[]) {
      const v = new VillageView(testKit(), () => 0);
      const w = row(kind, 300, 200);
      v.setBuildings([w]);
      const xs = () => v.matrices(w.bid).map((m) => m.elements[12]);
      v.update(0, 0.016, () => false);
      const rest = xs();
      v.shake(w.bid, 1000);
      let moved = 0;
      for (let t = 1.005; t < 1.1; t += 0.01) {
        v.update(t * 1000, 0.01, () => false);
        moved = Math.max(moved, ...xs().map((x, i) => Math.abs(x - rest[i])));
      }
      expect(moved).toBeGreaterThan(0.01);
      expect(moved).toBeLessThanOrEqual(SHAKE_M + 1e-9);
      v.update((1 + SHAKE_S + 0.02) * 1000, 0.02, () => false);
      expect(xs()).toEqual(rest);
      v.shake(999, 2000); // an unknown building: nothing
      v.dispose();
    }
    expect(shakeOffset(0)).toBe(0);
    expect(shakeOffset(SHAKE_S)).toBe(0);
  });
  it("Batch: one mesh holds every geometry and instance, grows past its start sizes, frees removed instances", () => {
    const g = new THREE.Group(), b = new Batch(new THREE.MeshBasicMaterial(), g);
    const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0);
    const box = new THREE.BoxGeometry(), big = new THREE.SphereGeometry(1, 64, 48); // > the start vertex size
    for (let i = 0; i < 40; i++) b.set(`${i}|`, i % 2 ? box : big, at(i));
    expect(g.children).toHaveLength(1);
    expect(b.size).toBe(40);
    b.remove("3|");
    expect(b.matrix("3|")).toBe(null);
    expect(b.matrix("4|")!.elements[12]).toBe(4);
    b.set("41|", box, at(41));
    expect(b.size).toBe(40);
    expect(b.matrix("41|")!.elements[12]).toBe(41);
  });
  it("every kit part fits one batch layout (indexed; position, normal, uv, colour)", () => {
    const m = buildingModel("gate", "stone", "built");
    for (const g of [...Object.values(m.parts), ...m.moving.flatMap((mv) => Object.values(mv.parts))]) {
      const o = batchable(g!);
      expect(Object.keys(o.attributes).sort()).toEqual(["color", "normal", "position", "uv"]);
      expect(o.index).toBeTruthy();
      expect(o.attributes.color.itemSize).toBe(3);
    }
  });
  it("the ghost is the real model, moving parts at rest", () => {
    const g = ghostGeometry(buildingModel("gate", "wood", "built"));
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x - g.boundingBox!.min.x).toBeGreaterThan(3.5);
    expect(g.getAttribute("normal")).toBeTruthy();
  });
});

describe("berry bushes (art 5.4)", () => {
  it("a bush's amount 0..5 is a BERRY_STEPS fill: empty when picked, full at 5", () => {
    expect([0, 1, 2, 3, 4, 5].map(berryFill)).toEqual([0, 1 / 3, 2 / 3, 2 / 3, 1, 1]);
    expect([0, 1, 2, 3, 4, 5].map(berryFill).every((f) => BERRY_STEPS.includes(f))).toBe(true);
  });
  it("one leaf mesh and one berry mesh for every bush; picking sets that bush's aBerry", () => {
    const mats = { leaves: new THREE.MeshBasicMaterial(), berries: new THREE.MeshBasicMaterial() };
    const v = new VillageView(testKit(), () => 0, mats);
    v.setBushes([[300, 200], [310, 205], [320, 210]]);
    const meshes = v.group.children.filter((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.Mesh).material !== undefined && [mats.leaves, mats.berries].includes((o as THREE.Mesh).material as any));
    expect(meshes).toHaveLength(2);
    v.setBerries([5, 0, 2]);
    const berries = meshes.find((m) => (m as THREE.Mesh).material === mats.berries) as THREE.InstancedMesh;
    expect(Array.from((berries.geometry.getAttribute("aBerry") as THREE.InstancedBufferAttribute).array)).toEqual([1, 0, 2 / 3].map((x) => Math.fround(x)));
    v.dispose();
  });
});

describe("arrows (art 5.2, 5.7): a ballistic arc from the loose, pointing along the flight, then stuck", () => {
  const a = { x0: 0, y0: 0, z0: 1.5, x1: 30, y1: 0, z1: 1.1, fl: 1, t0: 0 };
  it("peaks about a sixth of the range up, lands on the target at fl", () => {
    const mid = arrowAt(a, 0.5).pos;
    expect(mid[2] - (a.z0 + a.z1) / 2).toBeCloseTo(30 / 6, 6);
    const end = arrowAt(a, 1.2);
    expect(end.landed).toBe(true);
    end.pos.forEach((v, i) => expect(v).toBeCloseTo([30, 0, 1.1][i], 9));
    expect(arrowAt(a, 0.1).dir[2]).toBeGreaterThan(0);
    expect(arrowAt(a, 0.9).dir[2]).toBeLessThan(0);
    expect(end.dir[2]).toBeLessThan(0);
  });
  it("no arrow is drawn before the soldier's loose (fx lo ms)", () => {
    const v = new VillageView(testKit(), () => 0);
    const pool = v.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    v.shoot({ x0: 0, y0: 0, x1: 20, y1: 0, fl: 0.6, h: 1, tw: 0, lo: 1430 }, 1000);
    v.update(1000 + 1400, 0.016, () => false);
    expect(pool.count).toBe(0);
    v.update(1000 + 1500, 0.016, () => false);
    expect(pool.count).toBe(1);
    v.dispose();
  });
  it("DM7: a hit stays in the body at the hit point and moves (and turns) with it for 3-5 s; a miss stays in the ground", () => {
    expect(STICK_S).toBeGreaterThanOrEqual(3);
    expect(STICK_S).toBeLessThanOrEqual(5);
    const v = new VillageView(testKit(), () => 0);
    const pool = v.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    const body = { x: 20, y: 0, z: 0, a: 0 };
    const bodyAt = (uid: number) => (uid === 7 ? body : null);
    v.shoot({ x0: 0, y0: 0, x1: 20, y1: 0, fl: 0.5, h: 1, tw: 0, tg: 7 }, 0); // a hit on uid 7
    v.shoot({ x0: 0, y0: 0, x1: 0, y1: 20, fl: 0.5, h: 0, tw: 0 }, 0); // a miss into the ground
    const where = (k: number) => { const m = new THREE.Matrix4(), p = new THREE.Vector3(); pool.getMatrixAt(k, m); return p.setFromMatrixPosition(m); };
    v.update(600, 0.016, () => false, bodyAt); // both landed
    const hit0 = where(0).clone(), miss0 = where(1).clone();
    body.x = 26; // the vampire runs on 6 m (scene x = map x)
    v.update(2000, 0.016, () => false, bodyAt);
    expect(where(0).x - hit0.x).toBeCloseTo(6, 5); // moved with the body
    expect(where(1).distanceTo(miss0)).toBeCloseTo(0, 9); // the miss stays put
    body.a = 90; // it turns: the arrow turns round it
    const turned = stuckIn({ dx: 1, dy: 0, dz: 1.1, dir: [1, 0, 0], a: 0 }, body);
    turned.pos.forEach((c, i) => expect(c).toBeCloseTo([26, 1, 1.1][i], 9));
    turned.dir.forEach((c, i) => expect(c).toBeCloseTo([0, 1, 0][i], 9));
    v.update(500 + 1000 * STICK_S - 100, 0.016, () => false, bodyAt);
    expect(pool.count).toBe(2); // still there just before STICK_S
    v.update(500 + 1000 * STICK_S + 100, 0.016, () => false, bodyAt);
    expect(pool.count).toBe(0); // then gone
    v.shoot({ x0: 0, y0: 0, x1: 20, y1: 0, fl: 0.5, h: 1, tw: 0, tg: 8 }, 10000); // its body out of sight: not drawn
    v.update(10600, 0.016, () => false, bodyAt);
    expect(pool.count).toBe(0);
    for (let k = 0; k < MAX_ARROWS + 10; k++) v.shoot({ x0: 0, y0: 0, x1: 10, y1: 0, fl: 0.5, h: 0, tw: 0 }, 20000);
    v.update(20600, 0.016, () => false, bodyAt);
    expect(pool.count).toBe(MAX_ARROWS); // pooled (cto R4): never more instances than the pool
    v.dispose();
  });
  it("fix 1b: a dodged arrow (fx arrowmiss) leaves the body and sticks in the ground at its aim spot; real hits stay in", () => {
    const v = new VillageView(testKit(), () => 0);
    const pool = v.group.children.find((o) => (o as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh;
    const body = { x: 25, y: 0, z: 0, a: 0 }; // the vampire stepped 5 m off the spot it was aimed at
    const other = { x: 40, y: 0, z: 0, a: 0 };
    const bodyAt = (uid: number) => (uid === 7 ? body : uid === 9 ? other : null);
    const where = (k: number) => { const m = new THREE.Matrix4(), p = new THREE.Vector3(); pool.getMatrixAt(k, m); return p.setFromMatrixPosition(m); };
    v.shoot({ x0: 0, y0: 0, x1: 20, y1: 0, fl: 0.5, h: 1, tw: 0, tg: 7 }, 0); // drawn as a hit on uid 7 at (20, 0)
    v.shoot({ x0: 0, y0: 10, x1: 40, y1: 0, fl: 0.5, h: 1, tw: 0, tg: 9 }, 0); // a real hit on uid 9
    v.update(600, 0.016, () => false, bodyAt);
    body.x = 30;
    v.update(650, 0.016, () => false, bodyAt);
    expect(where(0).x).toBeCloseTo(25, 5); // before the miss event: trailing the body 5 m off it (the bug's look)
    v.miss({ tg: 7, x: 20, y: 0 });
    v.update(700, 0.016, () => false, bodyAt);
    expect(where(0).x).toBeCloseTo(20, 5); // at the aim spot
    expect(where(0).z).toBeCloseTo(0, 5);
    expect(where(0).y).toBeCloseTo(0.05, 5); // in the ground, not at body height
    body.x = 35;
    v.update(800, 0.016, () => false, bodyAt);
    expect(where(0).x).toBeCloseTo(20, 5); // stays put while the vampire walks on
    expect(where(1).x).toBeCloseTo(40, 5); // the real hit is still in its body
    other.x = 45;
    v.update(900, 0.016, () => false, bodyAt);
    expect(where(1).x).toBeCloseTo(45, 5); // and moves with it
    v.miss({ tg: 7, x: 90, y: 90 }); // no flight near that spot: nothing changes
    expect(pool.count).toBe(2);
    v.dispose();
  });
  it("one geometry with colours (one draw call for the whole pool), ~1.1 m long (1.5x life size, live review DM7)", () => {
    const g = arrowGeometry();
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeGreaterThan(1.05);
    expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeLessThan(1.2);
    const c = g.getAttribute("color");
    expect(c).toBeTruthy();
    // pale fletching and a light shaft: no vertex darker than the iron head, most of them light
    let light = 0;
    for (let i = 0; i < c.count; i++) if (c.getX(i) + c.getY(i) + c.getZ(i) > 1.2) light++;
    expect(light / c.count).toBeGreaterThan(0.5);
    // the fletching is two-sided: vane normals point both ways round the shaft
    const n = g.getAttribute("normal"), p = g.getAttribute("position");
    let out = 0, inn = 0;
    for (let i = 0; i < n.count; i++) if (p.getZ(i) < -0.85) { const d = n.getX(i) * p.getY(i) - n.getY(i) * p.getX(i); if (d > 0.01) out++; else if (d < -0.01) inn++; }
    expect(out).toBeGreaterThan(0); expect(inn).toBeGreaterThan(0);
  });
  it("the gate opens in GATE_SECONDS and shuts again", () => {
    let k = 0, t = 0;
    while (k < 1) { k = gateStep(k, true, 0.05); t += 0.05; }
    expect(t).toBeGreaterThanOrEqual(0.8);
    expect(t).toBeLessThanOrEqual(1.2);
    expect(gateStep(1, false, 0.5)).toBe(0.5);
  });
});

describe("the Build popover and top bar use the artist's atlas (art 5.5)", () => {
  it("every Build item has a frame; the game no longer bakes its own pictures", () => {
    const atlas = JSON.parse(readFileSync(new URL("../../public/sprites/of-fire-and-fang-build/shop.json", import.meta.url), "utf8") as string);
    for (const i of BUILD_SHOP.items) expect(atlas.frames[i.key], i.key).toBeTruthy();
    const fang = readFileSync(new URL("./fang.ts", import.meta.url), "utf8") as string;
    expect(fang).toMatch(/new Shop\(c\.hud, BUILD_SHOP, "of-fire-and-fang-build"/);
    expect(fang).not.toMatch(/bakeIcons|build\.picture/);
  });
});

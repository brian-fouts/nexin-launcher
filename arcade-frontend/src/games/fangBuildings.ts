// Of Fire and Fang, the village in 3D (plan v1 step 5, art 5.2-5.4, 5.7): every building drawn with the artist's kit
// (art/fangBuildings.ts: wood and stone tiers, site1/site2/built/damaged/rubble per stage and HP, inside the server's
// shade box + 0.3 m), batched per material (cto R1/B1: one BatchedMesh per part key holds every look's geometry and
// every building's instance, gates' leaves and bells' bodies too: one draw call each; one more casts all their shadows), updated incrementally (a changed
// row moves only its own instances). Gates swing
// open for your side, the alarm bell swings when rung, berry bushes lose clusters as they are picked, arrows fly a
// ballistic arc from the bow's loose and stick where they land, and the placement ghost is the real model, see-through.
// No indicators, rings or HP bars. Flames are the scene's (only where a light is lit tonight).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BELL, BERRY_STEPS, FANG_BOXES, GATE_SECONDS, SABOTAGE_SECONDS, SHADOW_MODE, bellPose, berryBush, buildLook, gatePose, sabotagePose,
  type FangBuild, type FangModel, type FangState, type FangTier, type MovingName, type PartKey,
} from "../art/fangBuildings";
import { batchCut } from "../art/fangCutaway";
import { BUILD_KEEP_M, type CutBox } from "./fangBuildingCut";
import { findJoins, joinMatrix, joinParts, type Join, type JoinPiece } from "../art/fangJoins";
import { toScene } from "./fangLogic";
import { shadowOnly } from "./fangShadowCast";
import { BOX, facingOf, type BuildingRow, type Kind } from "./fangVillage";

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The game's building kinds (fang_village KINDS) as the kit's (the server's tower is the kit's watchtower). */
export const KIT_KIND: Record<Kind, FangBuild> = {
  wall: "wall", gate: "gate", tower: "watchtower", torch: "torch", brazier: "brazier", bell: "bell", storehouse: "storehouse", forge: "forge",
};
const KIND_OF = Object.fromEntries(Object.entries(KIT_KIND).map(([k, v]) => [v, k])) as Record<FangBuild, Kind>;
const TOPS = new WeakMap<FangModel, number>();
/** How high a model is drawn (its still parts and its moving ones at rest). */
function modelTop(m: FangModel): number {
  let t = TOPS.get(m);
  if (t !== undefined) return t;
  t = 0;
  const top = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.y; };
  for (const [k, g] of Object.entries(m.parts)) if (k !== "flame" && g) t = Math.max(t, top(g));
  for (const mv of m.moving) if (!mv.parent) for (const [k, g] of Object.entries(mv.parts)) if (k !== "flame" && g) t = Math.max(t, mv.pivot[1] + top(g));
  TOPS.set(m, t);
  return t;
}
/** Build stages 0..3 (server Building.stage): the kit has the footing (site1) and half (site2) looks; stage 2 is the
 *  built look at STAGE_H[2] of its height, stage 3 done. */
export const STAGE_H = [1, 1, 0.75, 1];
export const MAX_ARROWS = 64;
/** The placement ghost's tint: placeable, and "can't afford" (step 6b). */
export const GHOST_OK = "#d8c8a0", GHOST_POOR = "#c0504a";
export const STICK_S = 4;
export const GATE_OPEN_R = 3.5;
/** Locked (a player's order for the night), they open only for somebody who goes through. */
export const GATE_LOCKED_R = 1.8;
/** A blow on a wall or gate (fx "bhit"): the building shakes this long (s), this far (m) side to side (art ruling: the
 *  hit shows as a wall shake only, no debris, no particles). */
export const SHAKE_S = 0.1, SHAKE_M = 0.05, SHAKE_HZ = 30;
/** The shake's sideways offset (m) `age` s after the blow: a fading wobble, 0 at the start and from SHAKE_S on. */
export function shakeOffset(age: number): number {
  if (age <= 0 || age >= SHAKE_S) return 0;
  return SHAKE_M * Math.sin(2 * Math.PI * SHAKE_HZ * age) * (1 - age / SHAKE_S);
}
/** Instances an InstancedMesh starts with (it doubles when full). */
const CAP0 = 8;

/** A building row's look: kit kind, tier, state (battered 90-50% HP, damaged under it) and whether it is sabotaged
 *  (RP: the bar broken, the brazier torn down): the kit's buildLook. */
export function lookOf(b: Pick<BuildingRow, "kind" | "stone" | "stage" | "hp" | "sab">): { kind: FangBuild; tier: FangTier; state: FangState; sabotaged: boolean } {
  const kind = KIT_KIND[b.kind];
  return { kind, tier: b.stone ? "stone" : "wood", ...buildLook(kind, b.stage, b.hp, !!b.sab) };
}

/** The rows' walls and gates as the joins see them (art/fangJoins.ts, TP-R4): only what this viewer's own static says. */
export function joinPieces(rows: readonly BuildingRow[]): JoinPiece[] {
  const out: JoinPiece[] = [];
  for (const r of rows) {
    if (r.kind !== "wall" && r.kind !== "gate") continue;
    const lk = lookOf(r), [x, z] = toScene((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
    out.push({ id: r.bid, kind: r.kind, tier: lk.tier, state: lk.state, x, z, f: facingOf(r), solid: r.solid ?? true, sy: STAGE_H[Math.max(0, Math.min(3, r.stage))] });
  }
  return out;
}

/** The building's placement on the map: centre and yaw f x 90 deg (RO1: the model's +z door / ladder face turns from
 *  map south, f 0, to east, north, west). */
export function placeOf(b: Pick<BuildingRow, "x0" | "y0" | "x1" | "y1" | "f">) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { cx, cy, yaw: (facingOf(b) * Math.PI) / 2 };
}

/** Where a body is now (map x, y, feet height z, yaw a in degrees as the unit rows), or null when not shown. */
export type BodyAt = (uid: number) => { x: number; y: number; z: number; a: number } | null;
/** An arrow in the pool: its flight, its target (a hit) and, once landed in a body, where in it (art-director DM7). */
interface Flight {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; fl: number; t0: number;
  tg?: number; // the body it hit (fx h=1): it stays in that body, moving with it, for STICK_S
  at?: { dx: number; dy: number; dz: number; dir: [number, number, number]; a: number }; // offset and yaw at the hit
}

/** A stuck arrow's place now: the offset (and direction) it landed with, turned by how far the body has turned since. */
export function stuckIn(at: NonNullable<Flight["at"]>, body: { x: number; y: number; z: number; a: number }) {
  const r = ((body.a - at.a) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const turn = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  const [ox, oy] = turn(at.dx, at.dy), [dx, dy] = turn(at.dir[0], at.dir[1]);
  return { pos: [body.x + ox, body.y + oy, body.z + at.dz] as [number, number, number], dir: [dx, dy, at.dir[2]] as [number, number, number] };
}

/** One arrow's flight (fx "arrow"): from (x0, y0) at bow height to (x1, y1), `fl` s from t0, peak dist/6 (art 5.2). */
export function arrowAt(a: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; fl: number; t0: number }, t: number) {
  const k = Math.min(1, Math.max(0, (t - a.t0) / Math.max(0.05, a.fl)));
  const d = Math.hypot(a.x1 - a.x0, a.y1 - a.y0), peak = d / 6;
  const pos = (u: number): [number, number, number] => [a.x0 + (a.x1 - a.x0) * u, a.y0 + (a.y1 - a.y0) * u, a.z0 + (a.z1 - a.z0) * u + 4 * peak * u * (1 - u)];
  const p = pos(k), q = pos(Math.min(1, k + 0.01)), r = k >= 1 ? pos(0.99) : p;
  const dir: [number, number, number] = k >= 1 ? [p[0] - r[0], p[1] - r[1], p[2] - r[2]] : [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  return { pos: p, dir, landed: k >= 1 };
}

/** The gate's opening fraction toward `open` (0 shut .. 1 open), linear over GATE_SECONDS (gatePose eases it). */
export const gateStep = (cur: number, open: boolean, dt: number) => Math.max(0, Math.min(1, cur + (open ? dt : -dt) / GATE_SECONDS));

/** The berry fill (0..1, a BERRY_STEPS step) for a bush's amount 0..5 (BERRY_BUSH): picked bushes look picked. */
export function berryFill(amount: number): number {
  const f = Math.max(0, Math.min(5, amount)) / 5;
  if (f <= 0) return 0;
  return BERRY_STEPS.find((s) => s >= f - 1e-9) ?? 1;
}

/** What VillageView needs of the kit: cached models per look and one material per part key (FangBuildingKit). */
export interface Kit {
  model(kind: FangBuild, tier: FangTier, state: FangState, sabotaged?: boolean): FangModel;
  readonly mats: Record<PartKey, THREE.Material>;
}

/** A part geometry in the one attribute layout every batch uses: indexed, position, normal, uv, colour (missing ones
 *  filled neutral: uv 0, colour white). BatchedMesh needs the same attributes on every geometry it holds. */
export function batchable(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count, o = new THREE.BufferGeometry();
  o.setAttribute("position", g.attributes.position.clone());
  if (g.attributes.normal) o.setAttribute("normal", g.attributes.normal.clone()); else { o.setIndex(g.index); o.computeVertexNormals(); }
  o.setAttribute("uv", g.attributes.uv && g.attributes.uv.itemSize === 2 ? g.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const c = g.attributes.color, col = new Float32Array(n * 3).fill(1);
  if (c) for (let i = 0; i < n; i++) { col[i * 3] = c.getX(i); col[i * 3 + 1] = c.getY(i); col[i * 3 + 2] = c.getZ(i); }
  o.setAttribute("color", new THREE.BufferAttribute(col, 3));
  o.setIndex(g.index ? g.index.clone() : [...Array(n).keys()]);
  return o;
}

/** The colour of an instance that is whole. */
const UNCUT = new THREE.Vector4(1, 1, 1, 1);
/** Where a corner stands and nothing else: all a shadow needs. */
function bareGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", g.attributes.position.clone());
  o.setIndex(g.index ? g.index.clone() : [...Array(g.attributes.position.count).keys()]);
  return o;
}
/** One BatchedMesh per material, and one for every building's shadow: every look's part of that material, every
 *  building's instance, one draw call (WEBGL_multi_draw). Instances by key ("bid|pivot"), geometries added once per source; it grows. */
export class Batch {
  readonly mesh: THREE.BatchedMesh;
  private geos = new Map<THREE.BufferGeometry, number>();
  private inst = new Map<string, number>();
  private verts = 0;
  private idx = 0;
  private vcap = 4096;
  private icap = 8192;
  private cap = CAP0;
  /** `shade`: the buildings' shadow batch (it casts, no other does; corners only, nobody sees it). The others' instances can
   *  fade (VS-R28): their colour texture is made here, so no program is compiled at the first cut. */
  private readonly cuts: boolean;
  constructor(mat: THREE.Material, into: THREE.Object3D, private readonly shade = false) {
    this.cuts = !shade;
    this.mesh = new THREE.BatchedMesh(this.cap, this.vcap, this.icap, mat);
    this.mesh.castShadow = shade; this.mesh.receiveShadow = !shade;
    this.mesh.frustumCulled = false; // the batch culls per instance (perObjectFrustumCulled)
    into.add(this.mesh);
    if (this.cuts) { // three makes the texture with the first colour: a point nobody sees sets it, its instance is free again
      const dot = new THREE.BufferGeometry();
      for (const [k, n] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) dot.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), n));
      dot.setIndex([0, 1, 2]);
      const i = this.mesh.addInstance(this.mesh.addGeometry(dot));
      this.mesh.setColorAt(i, UNCUT);
      this.mesh.deleteInstance(i);
      this.verts = 3; this.idx = 3;
      dot.dispose();
    }
  }
  get size() { return this.inst.size; }
  private geometry(src: THREE.BufferGeometry): number {
    let id = this.geos.get(src);
    if (id !== undefined) return id;
    const g = this.shade ? bareGeometry(src) : batchable(src), nv = g.attributes.position.count, ni = g.index!.count;
    if (this.verts + nv > this.vcap || this.idx + ni > this.icap) {
      this.vcap = Math.max(this.vcap * 2, this.verts + nv); this.icap = Math.max(this.icap * 2, this.idx + ni);
      this.mesh.setGeometrySize(this.vcap, this.icap);
    }
    id = this.mesh.addGeometry(g);
    g.dispose();
    this.verts += nv; this.idx += ni;
    this.geos.set(src, id);
    return id;
  }
  /** `cut`: how a new instance starts (a slot used before keeps its old value otherwise, VS-R29). */
  set(key: string, src: THREE.BufferGeometry, m: THREE.Matrix4, cut: THREE.Vector4 = UNCUT) {
    const gid = this.geometry(src);
    let i = this.inst.get(key);
    if (i === undefined) {
      if (this.inst.size >= this.cap) this.mesh.setInstanceCount((this.cap *= 2));
      i = this.mesh.addInstance(gid);
      this.inst.set(key, i);
      if (this.cuts) this.mesh.setColorAt(i, cut);
    } else if (this.mesh.getGeometryIdAt(i) !== gid) this.mesh.setGeometryIdAt(i, gid);
    this.mesh.setMatrixAt(i, m);
  }
  tint(key: string, cut: THREE.Vector4) { const i = this.inst.get(key); if (this.cuts && i !== undefined) this.mesh.setColorAt(i, cut); }
  /** An instance's cut (tests). */
  cutOf(key: string): number | null { const i = this.inst.get(key); return !this.cuts || i === undefined ? null : (this.mesh.getColorAt(i, new THREE.Vector4()) as THREE.Vector4).w; }
  matrix(key: string): THREE.Matrix4 | null {
    const i = this.inst.get(key);
    return i === undefined ? null : this.mesh.getMatrixAt(i, new THREE.Matrix4());
  }
  remove(key: string) {
    const i = this.inst.get(key);
    if (i === undefined) return;
    this.mesh.deleteInstance(i);
    this.inst.delete(key);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }
}

/** The key of the one batch that casts the buildings' shadows. */
export const SHADOW_BATCH = "shadow";
/** One moving part of a placed building: its batches and instance keys, and its frame matrix (made once: posing a
 *  gate, a bell or a fall allocates nothing). */
interface Part { name: MovingName; axis: "x" | "y" | "z"; pivot: THREE.Vector3; parent: Part | null; w: THREE.Matrix4; into: { batch: Batch; key: string; geo: THREE.BufferGeometry }[] }
/** How long after its sabotage was seen a building's row may still arrive and play the fall (s). */
export const FALL_LATE_S = 1.5;
/** Scratch for posing (module scope: no allocation a frame). */
const E0 = new THREE.Euler(), P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), M0 = new THREE.Matrix4(), S0 = new THREE.Vector3(), B0 = new THREE.Box3(), J0 = new THREE.Matrix4();
const smooth = (k: number) => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };

interface Placed { tier: FangTier; f: number; sab: boolean; moves: Part[]; sig: string; model: FangModel; m: THREE.Matrix4; done: boolean; kind: FangBuild; cx: number; cy: number; casts: boolean; proxy: boolean; /** the fade in every instance, and how much of it is kept (1 whole) */ cut: THREE.Vector4; keep: number; state: FangState }

/** A join as drawn: its row, its place, the batch it is in (never a casting one) and its box in the scene. */
interface Joined extends Join { sig: string; m: THREE.Matrix4; into: { batch: string; geo: THREE.BufferGeometry }[]; /** a step's own fade: as gone as the more faded of its two walls */ cut: THREE.Vector4 }

type Ground = (x: number, y: number) => number;

export class VillageView {
  readonly group = new THREE.Group();
  private built = new THREE.Group();
  /** `${part key}:0` -> the batch of that material (what you see; none of them casts); SHADOW_BATCH -> what casts: every
   *  casting building's parts and the hidden shadow boxes, in one call (cto 2026-12-26). */
  private batches = new Map<string, Batch>();
  private shadeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private placed = new Map<number, Placed>();
  /** Owning bid -> its joins by slot (TP-R4): the short pieces to the walls beside it. */
  private joins = new Map<number, Map<string, Joined>>();
  /** Bid -> the steps at its ends, its own and its neighbours': either wall fading takes them along. */
  private steps = new Map<number, Joined[]>();
  /** The village's gates are locked: fang.ts sets it from the view. */
  locked = false;
  private gates = new Map<number, number>(); // bid -> opening 0..1
  private bells = new Map<number, number>(); // bid -> rung at (s)
  private ringing = new Set<number>();
  private shaking = new Map<number, number>(); // bid -> hit at (s)
  private fell = new Map<number, number>(); // bid -> its bar broke / it was torn down before our eyes at (s)
  private held = new Map<number, number>(); // bid -> a vampire tears at it, last seen at (s): it stays shut
  private mending = new Set<number>(); // gates just mended: the hanging leaves swing shut, coming level
  private proxies = new Map<FangBuild, THREE.BufferGeometry>();
  private bush: ReturnType<typeof berryBush> | null = null;
  private leaves: THREE.InstancedMesh | null = null;
  private berries: THREE.InstancedMesh | null = null;
  private bushAt: [number, number][] = [];
  private bushKey = "";
  private arrows: THREE.InstancedMesh;
  private flying: Flight[] = [];
  private ghost: THREE.Mesh | null = null;
  private ghostKey = "";
  private ghostMat = new THREE.MeshStandardMaterial({ color: GHOST_OK, transparent: true, opacity: 0.45, depthWrite: false });
  private m4 = new THREE.Matrix4();
  private shakeM = new THREE.Matrix4(); // the wall shake's frame matrix (batch.set copies it)
  private q = new THREE.Quaternion();
  private time = 0; // seconds, the last update()
  private boxes: CutBox[] | null = null;
  /** Bumps when a building came, went or changed its look (the cutaway's boxes). */
  version = 0;
  /** Bumps when something casting a shadow changed (the scene's ShadowGate). */
  casters = 0;

  constructor(private readonly kit: Kit, private readonly ground: Ground,
    private readonly berryMats: { leaves: THREE.Material; berries: THREE.Material } | null = null, pooled: (m: THREE.Material) => THREE.Material = (m) => m) {
    this.arrows = new THREE.InstancedMesh(arrowGeometry(), pooled(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), MAX_ARROWS);
    this.arrows.count = 0;
    this.arrows.castShadow = false;
    this.arrows.frustumCulled = false;
    this.group.add(this.built, this.arrows);
  }

  /** Draw calls the buildings take, the shadow pass's one with them (non-empty batches, one multi-draw each; B1). */
  calls(): number { let n = 0; for (const b of this.batches.values()) if (b.size) n++; return n; }

  /** The building's instance matrices (tests: the gate's leaves, the bell's swing). */
  matrices(bid: number): THREE.Matrix4[] {
    const out: THREE.Matrix4[] = [];
    const p = this.placed.get(bid);
    if (!p) return out;
    for (const [bk, key] of this.slots(bid, p)) { const m = this.batches.get(bk)?.matrix(key); if (m) out.push(m); }
    return out;
  }

  /** Every (batch, instance key) a placed building is drawn with. */
  private slots(bid: number, p: Placed): [string, string][] {
    const out: [string, string][] = [];
    for (const k of Object.keys(p.model.parts)) if (k !== "flame") out.push([`${k}:0`, `${bid}|`]);
    for (const mv of p.model.moving) for (const k of Object.keys(mv.parts)) if (k !== "flame") out.push([`${k}:0`, `${bid}|${mv.name}`]);
    for (const j of this.joins.get(bid)?.values() ?? []) for (const i of j.into) out.push([i.batch, `${bid}|${j.slot}`]);
    return out;
  }

  /** The keys of what a placed building casts with: its shadow box, or its own parts, or nothing. */
  private shades(bid: number, p: Placed): string[] {
    if (p.proxy) return [`${bid}|box`];
    if (!p.casts) return [];
    const out: string[] = [];
    for (const k of Object.keys(p.model.parts)) if (k !== "flame") out.push(`${bid}||${k}`);
    for (const mv of p.model.moving) for (const k of Object.keys(mv.parts)) if (k !== "flame") out.push(`${bid}|${mv.name}|${k}`);
    return out;
  }
  private get shade(): Batch { return this.batch(SHADOW_BATCH, this.shadeMat); }

  /** The buildings that can hide your hero (VS-R30), each its server box as wide and deep, as high as it is drawn: not rubble,
   *  footings, or anything under BUILD_KEEP_M. A wall's joins follow as boxes of their own under its bid. */
  cutBoxes(): readonly CutBox[] {
    if (this.boxes) return this.boxes;
    this.boxes = [];
    for (const [bid, p] of this.placed) {
      const b = BOX[KIND_OF[p.kind]];
      if (!b || p.state === "rubble" || p.state === "site1") continue;
      const top = modelTop(p.model) * p.m.elements[5]; // a rising one is squashed (STAGE_H)
      if (top <= BUILD_KEEP_M) continue;
      const turned = p.f % 2 === 1, hx = (turned ? b[1] : b[0]) / 2, hz = (turned ? b[0] : b[1]) / 2, [x, z] = toScene(p.cx, p.cy), y0 = p.m.elements[13];
      this.boxes.push({ bid, x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, y0, top: y0 + top, tower: p.kind === "watchtower" });
    }
    for (const j of this.joinBoxes()) if (j.top > j.y0 + BUILD_KEEP_M) this.boxes.push({ ...j, tower: false }); // its owner's bid: they fade as one
    return this.boxes;
  }

  /** Building `bid` keeps `keep` (1 whole .. 0 gone) of what is above scene height `y`: every part of it (VS-R29), and the
   *  step pieces at its ends, whichever wall owns them: they come back only when both walls are whole. */
  setCut = (bid: number, keep: number, y: number) => {
    const p = this.placed.get(bid);
    if (!p) return;
    p.keep = Math.min(1, keep); p.cut.w = keep >= 1 ? 1 : batchCut(keep, y);
    for (const [bk, key] of this.slots(bid, p)) this.batches.get(bk)?.tint(key, p.cut);
    for (const j of this.steps.get(bid) ?? []) this.cutStep(j);
  };
  private cutStep(j: Joined) {
    const keep = Math.min(this.placed.get(j.id)?.keep ?? 1, this.placed.get(j.to)?.keep ?? 1);
    j.cut.w = keep >= 1 ? 1 : batchCut(keep, j.m.elements[13] + BUILD_KEEP_M);
    for (const i of j.into) this.batches.get(i.batch)?.tint(`${j.id}|${j.slot}`, j.cut);
  }
  /** Every instance's cut of a building (tests). */
  cutsOf(bid: number): number[] {
    const p = this.placed.get(bid);
    return p ? this.slots(bid, p).map(([bk, key]) => this.batches.get(bk)?.cutOf(key) ?? null).filter((v): v is number => v !== null) : [];
  }

  /** The joins of the rows now (TP-R4): only the changed ones move. They never cast, so the shadow pass is untouched. */
  private setJoins(rows: BuildingRow[]) {
    const now = new Map<number, Set<string>>();
    for (const j of findJoins(joinPieces(rows))) {
      const p = this.placed.get(j.id)!;
      const sig = `${j.key}@${j.x},${j.z},${j.yaw},${j.sy}`;
      if (!now.has(j.id)) now.set(j.id, new Set());
      now.get(j.id)!.add(j.slot);
      let of = this.joins.get(j.id);
      if (!of) this.joins.set(j.id, (of = new Map()));
      const was = of.get(j.slot);
      if (was?.sig === sig) { was.to = j.to; continue; }
      if (was) this.dropJoin(j.id, was);
      const m = joinMatrix(j, p.m.elements[13]);
      const into = (Object.entries(joinParts(j.look, j.key)) as [PartKey, THREE.BufferGeometry][]).map(([k, geo]) => {
        this.batch(`${k}:0`, this.kit.mats[k]).set(`${j.id}|${j.slot}`, geo, m, p.cut); // as faded as its owner already is
        return { batch: `${k}:0`, geo };
      });
      const at: Joined = { ...j, sig, m, into, cut: p.cut.clone() };
      of.set(j.slot, at);
    }
    for (const [bid, of] of this.joins) {
      for (const [slot, j] of of) if (!now.get(bid)?.has(slot)) { this.dropJoin(bid, j); of.delete(slot); }
      if (!of.size) this.joins.delete(bid);
    }
    this.steps.clear();
    for (const of of this.joins.values()) for (const j of of.values()) {
      if (j.look.form !== "step") continue;
      for (const bid of [j.id, j.to]) { const at = this.steps.get(bid); if (at) at.push(j); else this.steps.set(bid, [j]); }
      this.cutStep(j);
    }
  }
  private dropJoin(bid: number, j: Joined) { for (const i of j.into) this.batches.get(i.batch)?.remove(`${bid}|${j.slot}`); }

  /** Every join's box in the scene under its owner's bid (for the cutaway: owner and joins fade as one, VS-R28). */
  joinBoxes(): { bid: number; x0: number; x1: number; z0: number; z1: number; y0: number; top: number }[] {
    const out: ReturnType<VillageView["joinBoxes"]> = [], b = new THREE.Box3();
    for (const [bid, of] of this.joins) for (const j of of.values()) {
      b.makeEmpty();
      for (const i of j.into) { if (!i.geo.boundingBox) i.geo.computeBoundingBox(); b.union(B0.copy(i.geo.boundingBox!).applyMatrix4(j.m)); }
      out.push({ bid, x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, y0: j.m.elements[13], top: b.max.y });
    }
    return out;
  }
  /** The joins by owner, neighbour and shape, and the fade in each (tests). */
  joinCuts(): { id: number; to: number; form: string; cuts: number[] }[] {
    return [...this.joins.values()].flatMap((of) => [...of.values()].map((j) => ({ id: j.id, to: j.to, form: j.look.form, cuts: j.into.map((i) => this.batches.get(i.batch)?.cutOf(`${j.id}|${j.slot}`) ?? 1) })));
  }
  /** How many joins stand (tests, the bench). */
  joinCount(): number { let n = 0; for (const of of this.joins.values()) n += of.size; return n; }

  private batch(key: string, mat: THREE.Material): Batch {
    let b = this.batches.get(key);
    if (!b) {
      const shade = key === SHADOW_BATCH;
      b = new Batch(mat, this.built, shade); this.batches.set(key, b);
      if (shade) shadowOnly(b.mesh); // cto FB2: drawn in the shadow pass only
    }
    return b;
  }

  private matrix(b: Pick<BuildingRow, "x0" | "y0" | "x1" | "y1" | "f">, sy = 1): THREE.Matrix4 {
    const { cx, cy, yaw } = placeOf(b);
    const [sx, sz] = toScene(cx, cy);
    return new THREE.Matrix4().compose(v3(sx, this.ground(cx, cy), sz), this.q.setFromAxisAngle(v3(0, 1, 0), yaw), v3(1, sy, 1));
  }

  /** Every building from the static rows, incremental: a row whose look and spot are unchanged costs nothing; a changed
   *  or new one moves only its own instances; a gone one frees its slots. */
  setBuildings(rows: BuildingRow[]) {
    const seen = new Set<number>();
    let changed = false;
    for (const r of rows) {
      seen.add(r.bid);
      const lk = lookOf(r), look = `${lk.kind}:${lk.tier}:${lk.state}${lk.sabotaged ? ":sab" : ""}`;
      const solid = r.solid ?? true;
      const sig = `${look}:${r.x0},${r.y0},${r.x1},${r.y1}:${r.stage}:${facingOf(r)}:${solid ? 1 : 0}`;
      const was = this.placed.get(r.bid);
      if (was?.sig === sig) continue;
      if (was) this.unplace(r.bid, was);
      const { cx, cy } = placeOf(r);
      // what casts matches the server's shade (step 6b): a ghost site nothing; a solid site its full server box (a
      // hidden proxy: the site model is lower than the box); a built one its model, or the proxy for gate / tower (SH7)
      const site = r.stage < 3 && lk.state !== "rubble";
      const proxy = solid && lk.state !== "rubble" && !!FANG_BOXES[lk.kind] && (SHADOW_MODE[lk.kind] === "proxy" || site);
      const p: Placed = { tier: lk.tier, f: facingOf(r), sab: lk.sabotaged, moves: [], sig, model: this.kit.model(lk.kind, lk.tier, lk.state, lk.sabotaged), m: this.matrix(r, STAGE_H[Math.max(0, Math.min(3, r.stage))]),
        done: r.stage >= 3 && lk.state !== "rubble", kind: lk.kind, cx, cy, casts: solid && !proxy, proxy, cut: was?.cut ?? new THREE.Vector4(1, 1, 1, 1), keep: was?.keep ?? 1, state: lk.state }; // the same building keeps its fade
      if (was?.sab && !p.sab && p.done && lk.kind === "gate") { this.gates.set(r.bid, 1); this.mending.add(r.bid); } // mended: it swings shut
      this.place(r.bid, p);
      changed = true;
    }
    for (const [bid, p] of this.placed) if (!seen.has(bid)) { this.unplace(bid, p, true); changed = true; }
    if (changed) { this.casters++; this.setJoins(rows); this.version++; this.boxes = null; }
  }

  private place(bid: number, p: Placed) {
    for (const [k, g] of Object.entries(p.model.parts) as [PartKey, THREE.BufferGeometry][]) {
      if (k === "flame") continue; // flames burn only where the light is lit tonight (the scene's)
      this.batch(`${k}:0`, this.kit.mats[k]).set(`${bid}|`, g, p.m, p.cut);
      if (p.casts) this.shade.set(`${bid}||${k}`, g, p.m);
    }
    if (p.proxy) {
      const px = this.proxy(p.kind);
      if (px) this.shade.set(`${bid}|box`, px, p.m);
    }
    for (const mv of p.model.moving) {
      const into = (Object.entries(mv.parts) as [PartKey, THREE.BufferGeometry][]).filter(([k]) => k !== "flame")
        .flatMap(([k, geo]) => [{ batch: this.batch(`${k}:0`, this.kit.mats[k]), key: `${bid}|${mv.name}`, geo }, ...(p.casts ? [{ batch: this.shade, key: `${bid}|${mv.name}|${k}`, geo }] : [])]);
      p.moves.push({ name: mv.name, axis: mv.axis, pivot: v3(...mv.pivot), parent: p.moves.find((o) => o.name === mv.parent) ?? null, w: new THREE.Matrix4(), into });
    }
    this.placed.set(bid, p);
    if (p.kind === "gate" && !this.gates.has(bid) && p.done && !p.sab) this.gates.set(bid, 0);
    if (p.kind === "gate" && (!p.done || p.sab)) { this.gates.delete(bid); this.mending.delete(bid); } // a site, rubble or a broken gate never swings
    if (!p.sab) this.fell.delete(bid);
    if (p.kind === "bell" && !this.bells.has(bid) && p.done) this.bells.set(bid, -1e9);
    if (p.kind === "bell" && !p.done) { this.bells.delete(bid); this.ringing.delete(bid); }
    this.pose(bid, p);
  }

  /** Frees a building's instances; `gone` (not just changing look) forgets its gate opening and bell swing too. */
  private unplace(bid: number, p: Placed, gone = false) {
    for (const [bk, key] of this.slots(bid, p)) if (!key.startsWith(`${bid}|j`)) this.batches.get(bk)?.remove(key); // the joins: setJoins
    for (const key of this.shades(bid, p)) this.shade.remove(key);
    this.placed.delete(bid);
    if (gone) { this.gates.delete(bid); this.bells.delete(bid); this.ringing.delete(bid); this.shaking.delete(bid); this.fell.delete(bid); this.mending.delete(bid); this.held.delete(bid); }
  }

  /** The hidden shadow box of a proxy-casting kind (SH7: the gate and watchtower cast their server box). */
  private proxy(kind: FangBuild) {
    let px = this.proxies.get(kind);
    if (!px) {
      const b = FANG_BOXES[kind];
      if (!b) return null;
      px = new THREE.BoxGeometry(b.w, b.h, b.d).translate(0, b.h / 2, 0);
      this.proxies.set(kind, px);
    }
    return px;
  }

  /** The moving parts' instances for the building's state now: gate leaves and bar, bell and clapper, or a sabotaged
   *  one's hanging leaves, bar halves, bowl and coals (sabotagePose). No allocation but the poses' two numbers. */
  private pose(bid: number, p: Placed) {
    const n = p.moves.length;
    if (!n) return;
    const gate = !p.sab && p.kind === "gate" ? gatePose(this.gates.get(bid) ?? 0) : null;
    const bell = p.kind === "bell" ? bellPose(this.time - (this.bells.get(bid) ?? -1e9)) : null;
    const at = p.sab ? this.fell.get(bid) : undefined, t = at === undefined ? Infinity : this.time - at;
    const hang = gate && this.mending.has(bid) ? smooth(((this.gates.get(bid) ?? 0) - 0.4) / 0.6) : 0;
    for (let i = 0; i < n; i++) { // parents come first (the kit's order)
      const mv = p.moves[i];
      if (p.sab) sabotagePose(mv.name, p.tier, p.f, t, M0, p.model.wreck);
      else {
        E0.set(0, 0, 0);
        E0[mv.axis] = mv.name === "leafL" ? -gate!.leaf : mv.name === "leafR" ? gate!.leaf : mv.name === "bar" ? gate!.bar : mv.name === "bell" ? bell!.bell : mv.name === "clapper" ? bell!.clapper : 0;
        M0.compose(mv.pivot, Q0.setFromEuler(E0), ONE);
        if (hang > 0 && (mv.name === "leafL" || mv.name === "leafR")) { // mended: from where it hung, coming level as it swings
          sabotagePose(mv.name, p.tier, p.f, Infinity, this.m4).decompose(P1, Q1, S0);
          M0.compose(P0.copy(mv.pivot).lerp(P1, hang), Q0.slerp(Q1, hang), ONE);
        }
      }
      mv.w.multiplyMatrices(mv.parent ? mv.parent.w : p.m, M0);
      for (let k = 0; k < mv.into.length; k++) mv.into[k].batch.set(mv.into[k].key, mv.into[k].geo, mv.w, p.cut);
    }
  }

  /** A vampire tears at gate `bid` this frame: it is drawn shut, though a villager stands by it (hands on the leaves). */
  hold(bid: number, now: number) { this.held.set(bid, now / 1000); }

  /** fx "sab" (only to those who see it): the bar breaks and the leaves fly open, or the bowl falls, from now on. A
   *  client that never got it shows the resting look at once. */
  sabotage(bid: number, now: number) {
    this.fell.set(bid, now / 1000);
    const p = this.placed.get(bid);
    if (p?.sab) { this.time = now / 1000; this.pose(bid, p); }
  }

  /** The bushes' spots (static nodes "b", in the view's "bush" order): one leaf mesh and one berry mesh for all. */
  setBushes(spots: [number, number][]) {
    const key = JSON.stringify(spots);
    if (key === this.bushKey || !this.berryMats) return;
    this.bushKey = key;
    this.bushAt = spots;
    for (const m of [this.leaves, this.berries]) if (m) { this.group.remove(m); m.dispose(); }
    this.leaves = this.berries = null;
    if (!spots.length) return;
    this.bush ??= berryBush();
    const n = spots.length;
    this.leaves = new THREE.InstancedMesh(this.bush.leaves, this.berryMats.leaves, n);
    const bg = this.bush.berries.clone(); // its own copy: the per-instance fill rides on it
    bg.setAttribute("aBerry", new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
    this.berries = new THREE.InstancedMesh(bg, this.berryMats.berries, n);
    spots.forEach(([x, y], i) => {
      const [sx, sz] = toScene(x, y), s = 0.9 + ((i * 7) % 5) * 0.06;
      this.m4.compose(v3(sx, this.ground(x, y), sz), this.q.setFromAxisAngle(v3(0, 1, 0), i * 2.4), v3(s, s, s));
      this.leaves!.setMatrixAt(i, this.m4); this.berries!.setMatrixAt(i, this.m4);
    });
    this.leaves.castShadow = true; this.leaves.receiveShadow = true; this.berries.castShadow = false;
    this.leaves.frustumCulled = this.berries.frustumCulled = false;
    this.group.add(this.leaves, this.berries);
    this.casters++;
  }

  /** Clusters left on each bush (amount 0..5 of BERRY_BUSH): the rest hidden (picked bushes look picked, art 5.4). */
  setBerries(amounts: readonly number[]) {
    if (!this.berries) return;
    const a = this.berries.geometry.getAttribute("aBerry") as THREE.InstancedBufferAttribute;
    this.bushAt.forEach((_, i) => a.setX(i, berryFill(amounts[i] ?? 0)));
    a.needsUpdate = true;
  }

  /** fx "arrow": a new flight from the shooter (tower platform height when manned) to the target or the miss spot,
   *  leaving the bow `lo` ms after the fx (the soldier's shoot clip looses at SOLDIER_LOOSE). */
  shoot(e: { x0: number; y0: number; x1: number; y1: number; fl: number; h: number; tw: number; lo?: number; tg?: number }, now: number) {
    if (this.flying.length >= MAX_ARROWS) this.flying.shift(); // the pool (cto R4): the oldest stuck arrow goes first
    this.flying.push({ x0: e.x0, y0: e.y0, z0: this.ground(e.x0, e.y0) + (e.tw ? 6.6 : 1.45), x1: e.x1, y1: e.y1,
      z1: this.ground(e.x1, e.y1) + (e.h ? 1.1 : 0.05), fl: e.fl, t0: now / 1000 + (e.lo ?? 0) / 1000,
      tg: e.h && e.tg !== undefined ? e.tg : undefined });
  }

  /** fx "arrowmiss" (fix 1b): the hit on `tg` was dodged in the dark. That arrow (the latest flight at `tg` ending
   *  nearest the aim spot) leaves the body and sticks in the ground at the aim spot (x, y), on every client. */
  miss(e: { tg: number; x: number; y: number }) {
    let best: Flight | undefined, bd = 1.5;
    for (const a of this.flying) {
      if (a.tg !== e.tg) continue;
      const d = Math.hypot(a.x1 - e.x, a.y1 - e.y);
      if (d <= bd) { best = a; bd = d; }
    }
    if (!best) return;
    best.tg = undefined;
    best.at = undefined;
    best.x1 = e.x;
    best.y1 = e.y;
    best.z1 = this.ground(e.x, e.y) + 0.05;
  }

  /** fx "bhit": a placed wall or gate shakes for SHAKE_S (the server sends it only to those who see the wall, K1). */
  shake(bid: number, now: number) { if (this.placed.has(bid)) this.shaking.set(bid, now / 1000); }

  /** Moves a building's instances (its parts, then its moving parts on top) to `m` (the shake; p.m puts it back). */
  private moveTo(bid: number, p: Placed, m: THREE.Matrix4) {
    for (const [k, g] of Object.entries(p.model.parts) as [PartKey, THREE.BufferGeometry][]) {
      if (k === "flame") continue;
      this.batch(`${k}:0`, this.kit.mats[k]).set(`${bid}|`, g, m);
      if (p.casts) this.shade.set(`${bid}||${k}`, g, m);
    }
    for (const j of this.joins.get(bid)?.values() ?? []) { // its joins shake with it
      J0.copy(j.m); // scratch (RV4: A1)
      for (let k = 12; k < 15; k++) J0.elements[k] += m.elements[k] - p.m.elements[k];
      for (const i of j.into) this.batches.get(i.batch)!.set(`${bid}|${j.slot}`, i.geo, J0);
    }
    const base = p.m;
    p.m = m;
    this.pose(bid, p);
    p.m = base;
  }

  /** fx "bell": the bell swings. */
  ring(bid: number, now: number) { if (this.bells.has(bid)) { this.bells.set(bid, now / 1000); this.ringing.add(bid); } }

  /** Per frame: arrows along their arcs (then stuck, then gone; none before its loose), gate leaves toward open when
   *  one of your side is near, bells swinging. `near(x, y, r)` says whether a unit of the gate's side stands within r. */
  update(now: number, dt: number, near: (x: number, y: number, r: number) => boolean, bodyAt: BodyAt = () => null) {
    const t = (this.time = now / 1000);
    this.flying = this.flying.filter((a) => t - a.t0 < a.fl + STICK_S);
    let i = 0;
    for (const a of this.flying) {
      if (t < a.t0) continue; // still on the string
      let f: { pos: [number, number, number]; dir: [number, number, number] } = arrowAt(a, t);
      if (a.tg !== undefined && (f as ReturnType<typeof arrowAt>).landed) { // DM7: in the body, moving with it
        const body = bodyAt(a.tg);
        if (!body) continue; // out of sight (or gone): not drawn, never left hanging in the air
        a.at ??= { dx: f.pos[0] - body.x, dy: f.pos[1] - body.y, dz: f.pos[2] - body.z, dir: f.dir, a: body.a };
        f = stuckIn(a.at, body);
      }
      const [sx, sz] = toScene(f.pos[0], f.pos[1]);
      const [dx, dz] = toScene(f.dir[0], f.dir[1]);
      const d = v3(dx, f.dir[2], dz);
      if (d.lengthSq() < 1e-9) d.set(0, -1, 0);
      this.q.setFromUnitVectors(v3(0, 0, 1), d.normalize());
      this.m4.compose(v3(sx, f.pos[2], sz), this.q, v3(1, 1, 1));
      this.arrows.setMatrixAt(i++, this.m4);
    }
    this.arrows.count = i;
    this.arrows.instanceMatrix.needsUpdate = true;
    for (const [bid, open] of this.gates) {
      const p = this.placed.get(bid);
      if (!p) continue;
      const next = gateStep(open, !(t - (this.held.get(bid) ?? -Infinity) < 0.3) && near(p.cx, p.cy, this.locked ? GATE_LOCKED_R : GATE_OPEN_R), dt);
      if (next !== open) { this.gates.set(bid, next); this.pose(bid, p); this.casters++; }
      if (next <= 0 && this.mending.size) this.mending.delete(bid);
    }
    for (const [bid, at] of this.fell) { // the moment itself, then at rest for good
      const p = this.placed.get(bid), len = SABOTAGE_SECONDS[p?.kind ?? "gate"] ?? 0;
      if (p?.sab) { this.pose(bid, p); this.casters++; }
      if (t - at > (p?.sab ? len : FALL_LATE_S)) this.fell.delete(bid); // its last pose was the resting look
    }
    for (const [bid, at] of this.shaking) {
      const p = this.placed.get(bid);
      const age = t - at;
      if (!p) { this.shaking.delete(bid); continue; }
      if (age >= SHAKE_S || age < 0) { this.moveTo(bid, p, p.m); this.shaking.delete(bid); continue; } // at rest again
      const [dx, dz] = toScene(1, 0); // sideways along the map's x axis
      const off = shakeOffset(age);
      this.moveTo(bid, p, this.shakeM.makeTranslation(dx * off, 0, dz * off).multiply(p.m)); // scratch (RV4: A1)
    }
    for (const bid of this.ringing) {
      const p = this.placed.get(bid);
      if (p) this.pose(bid, p);
      if (!p || t - (this.bells.get(bid) ?? 0) > BELL.seconds + BELL.clapperLag) this.ringing.delete(bid); // at rest (the clapper last)
    }
  }

  /** For the rehearsal behind the loading screen (fangRehearsal): a batch for every material and the shadows', each with one
   *  piece in it from now on, far under the map, and the placement ghost's mesh, so that the first building compiles nothing. */
  rehearse() {
    const dot = new THREE.BufferGeometry(), m = new THREE.Matrix4().makeTranslation(0, -500, 0);
    for (const [k, n] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) dot.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), n));
    dot.setIndex([0, 1, 2]);
    for (const k of Object.keys(this.kit.mats) as PartKey[]) if (k !== "flame") this.batch(`${k}:0`, this.kit.mats[k]).set("rehearsal", dot, m);
    this.shade.set("rehearsal", dot, m);
    dot.dispose();
    this.setGhost("wall", { x0: 0, y0: 0, x1: 2, y1: 2 });
    this.setGhost(null, null);
  }
  /** It is over: the pieces go, the batches stay. */
  rehearsed() { for (const b of this.batches.values()) b.remove("rehearsal"); }

  /** The placement ghost: the real model of `kind` (wood, built, moving parts at rest), see-through, on the snapped
   *  footprint at facing `face` (null hides it); `poor`: tinted "can't afford" (step 6b). */
  setGhost(kind: Kind | null, f: { x0: number; y0: number; x1: number; y1: number } | null, face = 0, poor = false) {
    if (!kind || !f) { if (this.ghost) this.ghost.visible = false; return; }
    this.ghostMat.color.set(poor ? GHOST_POOR : GHOST_OK);
    if (this.ghostKey !== kind) {
      if (this.ghost) { this.group.remove(this.ghost); this.ghost.geometry.dispose(); }
      this.ghost = new THREE.Mesh(ghostGeometry(this.kit.model(KIT_KIND[kind], "wood", "built")), this.ghostMat);
      this.ghost.matrixAutoUpdate = false;
      this.ghostKey = kind;
      this.group.add(this.ghost);
    }
    this.ghost!.visible = true;
    this.ghost!.matrix.copy(this.matrix({ ...f, f: face }));
  }

  dispose() {
    for (const b of this.batches.values()) b.dispose();
    this.batches.clear();
    for (const px of this.proxies.values()) px.dispose();
    this.shadeMat.dispose();
    this.ghostMat.dispose();
    this.ghost?.geometry.dispose();
    this.arrows.geometry.dispose(); (this.arrows.material as THREE.Material).dispose(); this.arrows.dispose();
    for (const m of [this.leaves, this.berries]) m?.dispose();
    this.berries?.geometry.dispose();
    if (this.bush) { this.bush.leaves.dispose(); this.bush.berries.dispose(); }
    if (this.berryMats) { this.berryMats.leaves.dispose(); this.berryMats.berries.dispose(); }
  }
}

/** A model's parts (flames left out) and moving parts at rest, position + normal only, as one geometry (the ghost). */
export function ghostGeometry(m: FangModel): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (p: Partial<Record<PartKey, THREE.BufferGeometry>>, off: THREE.Vector3) => {
    for (const [k, g] of Object.entries(p)) if (k !== "flame" && g) parts.push(stripTo3(g).translate(off.x, off.y, off.z));
  };
  add(m.parts, v3(0, 0, 0));
  const at = new Map<string, THREE.Vector3>();
  for (const mv of m.moving) {
    const o = (mv.parent ? at.get(mv.parent)!.clone() : v3(0, 0, 0)).add(v3(...mv.pivot));
    at.set(mv.name, o);
    add(mv.parts, o);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/** Keeps position + normal only (mixed kit parts carry different attributes: merge needs the same set). */
function stripTo3(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", src.getAttribute("position").clone());
  if (src.getAttribute("normal")) o.setAttribute("normal", src.getAttribute("normal").clone());
  else o.computeVertexNormals();
  return o;
}

/** A 0.75 m arrow along +z (art 5.2, arrowProp's look): ash shaft, iron head, barred grey-brown fletching, one
 *  geometry with vertex colours so the pool is one draw call. */
export function arrowGeometry(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, c: string) => {
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    g.deleteAttribute("uv");
    return g.index ? g.toNonIndexed() : g;
  };
  // art 5.2, live review DM7: ~1.5x life size (1.1 m) so shaft, head and fletching read at the default zoom on grass
  // and in torch light: a light ash shaft, an iron head, pale grey goose fletching (each vane two-sided)
  const vane = (k: number, flip: boolean) => {
    const v = new THREE.PlaneGeometry(0.045, 0.17).translate(0.03, 0, 0);
    if (flip) v.rotateX(Math.PI); // the back face (normal flipped, same place)
    return paint(v.rotateX(Math.PI / 2).translate(0, 0, -0.95).rotateZ((k / 3) * Math.PI * 2 + Math.PI / 2), "#d9d6cc");
  };
  const parts = [
    paint(new THREE.CylinderGeometry(0.011, 0.011, 1.04, 5).rotateX(Math.PI / 2).translate(0, 0, -0.52), "#d8c39a"),
    paint(new THREE.ConeGeometry(0.024, 0.08, 4).rotateX(Math.PI / 2).translate(0, 0, 0.04), "#6f757c"),
    ...[0, 1, 2].flatMap((k) => [vane(k, false), vane(k, true)]),
  ];
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

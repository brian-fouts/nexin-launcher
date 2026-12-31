// Of Fire and Fang F6 (docs/art/of-fire-and-fang.md "### F6", G1-G8): a vampire drags a body by the wrists (the hocks
// for deer), steered by the player. The dragged body is the victim's baked drag pose (characters/bodies/
// fang-drag-<id>.glb: one static mesh, origin at the grip, +X toward the feet / nose, the ground at -grip m), one
// InstancedMesh per kind (and one on the drained look), drawn at the vampire's hand anchor (the palms' midpoint). Its
// far end rests on the ground (one height sample a frame), so it pitches with the hands' tug and the terrain; on a
// cover or a drop it stays in the hands until the let-go (RELEASE_S), then the lying body takes its place.
// The grip follows the palms through easeGrip in the vampire's frame (feedback 2026-12-20: pinned to hide-drag's palm
// surge the body bounced once a loop). Feature-detected: until a kind's drag pose is served, that kind's body is drawn as before (the lying body at the
// server's grip point). No per-frame allocation (CA7): scratch vectors, records made once per drag.
import * as THREE from "three";
import { KIND, STATE, isDrained } from "./fangLogic";
import { biteGeometry, biteStain, drainedMaterial, setBite, type BiteEntry } from "../art/fangBodies";
import BITES from "../art/fangBiteStain.json";
import DRAG_BITE from "../art/fangDragBite.json";
import { DRAG, dragMatrix, dragPose, easeAngle, easeGrip, feetYaw, solvePitch, type DragPose } from "../art/fangDragMath";

// the anchor maths are shared with the Menagerie (../art/fangDragMath.ts, a copy of matchmaker-frontend's)
export { DRAG, DRAG_SPEED, DRAG_TURN_DPS, dragMatrix, dragPose, easeAngle, easeGrip, feetYaw, solvePitch, yawOfDir, handBones, handAnchor, type DragPose, type Hands } from "../art/fangDragMath";
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type DragId = "worker" | "girl" | "soldier" | "hero" | "hind" | "stag";
export const DRAG_IDS: readonly DragId[] = ["worker", "girl", "soldier", "hero", "hind", "stag"];
export const dragUrl = (id: DragId) => `/art/characters/bodies/fang-drag-${id}.glb`;

/** The drag pose a body of `kind` wears (workers mixed man / girl by uid, as modelName); null: never dragged. */
export function dragId(kind: number, uid: number): DragId | null {
  if (kind === KIND.villager) return uid % 2 === 1 ? "girl" : "worker";
  if (kind === KIND.soldier) return "soldier";
  if (kind === KIND.hero) return "hero";
  if (kind === KIND.hind) return "hind";
  if (kind === KIND.stag) return "stag";
  return null;
}

/** G3: what the dragging vampire plays at `speed` m/s (the view's dr speed) turning `yawDps` deg/s: hide-drag at
 *  speed / native; under DRAG.still the hold loop, or, turning on the spot, hide-drag at turnRate (the feet step round). */
export function dragClip(speed: number, yawDps: number, out: { clip: string; rate: number }) {
  if (speed >= DRAG.still) { out.clip = "hide-drag"; out.rate = speed / DRAG.native; }
  else if (yawDps > DRAG.turnDps) { out.clip = "hide-drag"; out.rate = DRAG.turnRate; }
  else { out.clip = "hide-drag-hold"; out.rate = 1; }
  return out;
}

/** G6: how the lying body is turned (dyaw, radians) and moved (scene ox, oz) about its root (rx, rz) so its footprint
 *  centre (cx, cz) and its length axis (yaw) land on the dragged pose's (tx, tz, tyaw): the swap moves nothing else. */
export function lieOffset(rx: number, rz: number, cx: number, cz: number, yaw: number, tx: number, tz: number, tyaw: number, out: { dyaw: number; ox: number; oz: number }) {
  const d = Number.isFinite(yaw) ? wrap(tyaw - yaw) : 0, c = Math.cos(d), s = Math.sin(d);
  const vx = cx - rx, vz = cz - rz; // rotation.y by d turns (x, z) into (x c + z s, -x s + z c)
  out.dyaw = d;
  out.ox = tx - (rx + vx * c + vz * s);
  out.oz = tz - (rz - vx * s + vz * c);
  return out;
}

/** One body in a vampire's hands (made once per drag). */
export interface DragRec {
  body: number; v: number; id: DragId;
  /** the view's drag speed (m/s), the vampire's last facing and its smoothed turn rate (deg/s) */
  speed: number; va: number; turn: number;
  /** the drawn feet yaw (eased), the clip and rate the vampire plays */
  yaw: number; clip: string; rate: number;
  /** -1 while held; else seconds to the let-go (cover: hide-cover plays; drop: hide-release) */
  release: number; cover: boolean; seen: boolean; done: boolean;
  /** where the pose was last drawn: the grip (scene) and its footprint centre / feet yaw (the lying body's target) */
  at: THREE.Vector3; cx: number; cz: number; drawn: boolean;
  /** last frame's pitch: where the far end reaches this frame (its ground sample) */
  pitch: number;
  /** the eased grip in the vampire's frame (easeGrip: drawn, and its first stage); grip0: no anchor eased yet */
  grip: THREE.Vector3; gripMid: THREE.Vector3; grip0: boolean;
}

/** 12.7: each drag pose's victim model (its bite strip in fangBiteStain.json). */
export const DRAG_MODEL: Record<DragId, string> = { worker: "fang-worker", girl: "fang-worker-girl", soldier: "fang-soldier", hero: "fang-hero", hind: "red-deer-hind", stag: "red-deer" };
/** 12.7: the bite strip on a drag pose, in the pose's frame, full and dried (a drained body's): fangDragBite.json, the
 *  strip as the Menagerie draws it, laid on the pose's skin (art review of 4b449e7b: placed rigidly at the fitted neck
 *  it stood off the body as a red card); null where there is none (the deer: no fit). */
export function dragStainGeometry(id: DragId): THREE.BufferGeometry | null {
  const s = (DRAG_BITE.poses as Record<string, { p: number[]; n: number[] } | undefined>)[id], e = (BITES as Record<string, BiteEntry | undefined>)[DRAG_MODEL[id]];
  if (!s || !e || s.p.length !== e.rows * e.cols * 3 || s.n.length !== s.p.length) return null;
  const g = biteGeometry(e);
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.n, 3));
  g.computeBoundingSphere();
  return g;
}

/** `stain`: the drained bodies' bite strips, one instance per drained body drawn (12.7; null: none for the pose). */
interface Kit { pose: DragPose; mesh: THREE.InstancedMesh; drained: THREE.InstancedMesh; stain: THREE.InstancedMesh | null }
/** At most this many bodies of one kind in hands at once (more are drawn the old way). */
export const DRAG_CAP = 8;

type Row = { uid: number; kind: number; state: number; x: number; y: number; a: number };
const _m = new THREE.Matrix4(), _c = new THREE.Vector3(), _f = new THREE.Matrix4(), _fi = new THREE.Matrix4();

/** The dragged bodies: loads the poses, tracks each drag from the view's dr list to the let-go, draws the instances. */
export class DragView {
  readonly group = new THREE.Group();
  private kits = new Map<DragId, Kit | "loading" | "missing">();
  readonly recs = new Map<number, DragRec>();
  private started = false;
  private disposed = false;
  private out = { clip: "", rate: 1 };

  constructor(private ground: (x: number, y: number) => number, private load: (url: string) => Promise<THREE.Object3D>,
    private compile?: (o: THREE.Object3D) => Promise<unknown>, private stainMap: () => THREE.Texture | null = () => null,
    private pooled: (m: THREE.Material) => THREE.Material = (m) => m, // LS-R13: the torches' light from the pools
    private figure: (m: THREE.Material) => THREE.Material = pooled) { // the same for a body, with every look it can have
    this.group.name = "fang-drag";
  }

  /** Starts loading every pose once (every page, once the trees are in): a missing file leaves its kind on the old way. */
  start() {
    if (this.started) return;
    this.started = true;
    for (const id of DRAG_IDS) {
      this.kits.set(id, "loading");
      this.load(dragUrl(id)).then((root) => this.add(id, root), () => this.kits.set(id, "missing"));
    }
  }

  /** A loaded pose: its one mesh baked into the root's frame, instanced twice (own look, drained look). */
  add(id: DragId, root: THREE.Object3D) {
    let mesh: THREE.Mesh | undefined;
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (!mesh) { this.kits.set(id, "missing"); return; }
    const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const mat = this.figure(Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
    const make = (m: THREE.Material, g: THREE.BufferGeometry = geo) => {
      const im = new THREE.InstancedMesh(g, m, DRAG_CAP);
      im.count = 0; im.visible = false; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
      return im;
    };
    const own = make(mat), drained = make(drainedMaterial(mat, { uDrain: { value: 1 } }));
    const sg = dragStainGeometry(id), e = (BITES as Record<string, BiteEntry>)[DRAG_MODEL[id]];
    let stain: THREE.InstancedMesh | null = null;
    if (sg) { // 12.7: a drained body keeps its one stain in the hands (full, dried), drawn with it
      const s = biteStain(e, this.stainMap());
      setBite(s, 1, 1);
      s.geometry.dispose();
      stain = make(this.pooled(s.material as THREE.Material), sg);
      stain.castShadow = false; stain.name = "fang-drag-stain";
    }
    const kit: Kit = { pose: dragPose(geo), mesh: own, drained, stain };
    const ready = () => { if (!this.disposed) this.kits.set(id, kit); };
    if (this.compile) this.compile(this.group).then(ready, ready); else ready(); // a match compiles it in the scene's rehearsal (fangRehearsal, R4)
  }

  /** Is a pose still on its way? */
  get loading() { return [...this.kits.values()].includes("loading"); }
  ready(id: DragId | null) { const k = id && this.kits.get(id); return !!k && typeof k !== "string"; }
  pose(id: DragId) { const k = this.kits.get(id); return k && typeof k !== "string" ? k.pose : null; }

  /** Frame start: the view's drags (`dr`: [vampire uid, body uid, speed x 10]) into records; a drag no longer listed
   *  starts its let-go (cover when the vampire covers, else a drop), and one past its let-go is `done` (the lying
   *  body takes over this frame). */
  begin(units: readonly Row[], dr: readonly number[][], dt: number) {
    for (const [k, r] of this.recs) { if (r.done) this.recs.delete(k); else r.seen = false; } // a let-go whose body left the view
    for (const e of dr) {
      const v = e[0], b = e[1];
      let r = this.recs.get(b);
      if (!r) {
        const row = find(units, b), id = row ? dragId(row.kind, row.uid) : null;
        if (!id || !this.ready(id)) continue; // not drawable yet: the old way
        r = { body: b, v, id, speed: 0, va: NaN, turn: 0, yaw: NaN, clip: "hide-drag-hold", rate: 1, release: -1, cover: false, seen: false, done: false, at: new THREE.Vector3(), cx: 0, cz: 0, drawn: false, pitch: 0, grip: new THREE.Vector3(), gripMid: new THREE.Vector3(), grip0: true };
        this.recs.set(b, r);
      }
      r.v = v; r.speed = (e[2] ?? 0) / 10; r.seen = true; r.release = -1; r.done = false;
    }
    for (const r of this.recs.values()) {
      if (r.seen) continue;
      if (r.release < 0) {
        const vamp = find(units, r.v);
        r.cover = !!vamp && vamp.state === STATE.covering;
        r.release = r.drawn ? DRAG.release[r.cover ? "cover" : "drop"] : 0;
      } else r.release -= dt;
      if (r.release <= 0) r.done = true;
    }
  }

  /** Whether `uid`'s body is drawn here (in the hands) this frame, not as a lying actor. */
  holds(uid: number) { const r = this.recs.get(uid); return !!r && !r.done; }
  /** A body past its let-go: its record (the lying body's target), dropped once read. */
  takeDone(uid: number): DragRec | null {
    const r = this.recs.get(uid);
    if (!r || !r.done) return null;
    this.recs.delete(uid);
    return r.drawn ? r : null;
  }

  /** The clip and rate the vampire `u` plays (null: not dragging here, it plays its own). G3 while held; the let-go:
   *  hide-cover (its own state's clip) or hide-release for a drop. `dt` is wall seconds. */
  vampire(u: Row, dt: number): { clip: string; rate: number } | null {
    let r: DragRec | null = null;
    for (const x of this.recs.values()) if (x.v === u.uid && !x.done) { r = x; break; }
    if (!r) return null;
    if (r.release >= 0) {
      if (r.cover) return null; // hide-cover from its state
      this.out.clip = "hide-release"; this.out.rate = 1;
      return this.out;
    }
    if (dt > 0 && Number.isFinite(r.va)) {
      const dps = Math.abs((((u.a - r.va) % 360) + 540) % 360 - 180) / dt;
      r.turn += (dps - r.turn) * Math.min(1, dt / 0.15);
    }
    r.va = u.a;
    dragClip(r.speed, r.turn, this.out);
    r.clip = this.out.clip; r.rate = this.out.rate;
    return this.out;
  }

  /** Frame end (every mixer updated): each held body at its vampire's hand anchor (`anchor` fills it, world, and
   *  `frame` with the vampire's world matrix, identity if left; false: the vampire isn't drawn, the body row's grip
   *  point is used), eased in the vampire's frame (easeGrip), pitched onto the ground. True if anything is drawn. */
  draw(units: readonly Row[], dt: number, anchor: (v: number, out: THREE.Vector3, frame: THREE.Matrix4) => boolean): boolean {
    for (const k of this.kits.values()) if (typeof k !== "string") {
      k.mesh.count = 0; k.drained.count = 0; k.mesh.visible = false; k.drained.visible = false;
      if (k.stain) { k.stain.count = 0; k.stain.visible = false; }
    }
    let any = false;
    for (const r of this.recs.values()) {
      if (r.done) continue;
      const k = this.kits.get(r.id);
      if (!k || typeof k === "string") continue;
      const row = find(units, r.body);
      if (anchor(r.v, r.at, _f.identity())) {
        r.at.applyMatrix4(_fi.copy(_f).invert()); // the palms in the vampire's frame: his walk and turn never lag
        if (r.grip0) { r.grip.copy(r.at); r.gripMid.copy(r.at); r.grip0 = false; }
        else easeGrip(r.grip, r.gripMid, r.at, dt, r.release < 0 ? DRAG.gripTau : DRAG.gripTauLetGo);
        r.at.copy(r.grip).applyMatrix4(_f);
      } else {
        r.grip0 = true;
        if (!row) continue;
        r.at.set(row.x, this.ground(row.x, row.y) + k.pose.grip, -row.y);
      }
      if (row) r.yaw = easeAngle(r.yaw, feetYaw(row.a), dt, DRAG.yawTau);
      if (!Number.isFinite(r.yaw)) continue;
      const fx = Math.cos(r.yaw), fz = -Math.sin(r.yaw);
      const reach = k.pose.contactX * Math.cos(r.pitch) + k.pose.grip * Math.sin(r.pitch); // the far end, as last pitched
      const gx = r.at.x + fx * reach, gz = r.at.z + fz * reach;
      _c.copy(r.at);
      const pitch = r.pitch = solvePitch(_c.y, k.pose, this.ground(gx, -gz)); // G5: one height sample per body
      const im = row && isDrained(row.state) ? k.drained : k.mesh;
      if (im.count >= DRAG_CAP) continue;
      im.setMatrixAt(im.count++, dragMatrix(_m, _c, r.yaw, pitch));
      im.visible = true; // count > 0: drawn (and cast); an empty kind is skipped by the renderer and the shadow pass
      im.instanceMatrix.needsUpdate = true;
      if (im === k.drained && k.stain) { k.stain.setMatrixAt(k.stain.count++, _m); k.stain.visible = true; k.stain.instanceMatrix.needsUpdate = true; }
      r.cx = r.at.x + fx * k.pose.midX; r.cz = r.at.z + fz * k.pose.midX;
      r.drawn = true;
      any = true;
    }
    return any;
  }

  /** The review harness's look (window.__fangDrag; allocates, never called by the frame): each pose's state and
   *  every drag in hand. */
  probe() {
    return {
      kits: Object.fromEntries([...this.kits].map(([id, k]) => [id, typeof k === "string" ? k : "ready"])),
      recs: [...this.recs.values()].map((r) => ({ body: r.body, v: r.v, id: r.id, speed: r.speed, clip: r.clip, rate: r.rate, release: r.release,
        cover: r.cover, at: r.at.toArray().map((x) => Math.round(x * 1000) / 1000), yaw: r.yaw })),
    };
  }

  dispose() {
    this.disposed = true;
    for (const k of this.kits.values()) if (typeof k !== "string") {
      k.mesh.geometry.dispose(); (k.drained.material as THREE.Material).dispose(); k.mesh.dispose(); k.drained.dispose();
      if (k.stain) { k.stain.geometry.dispose(); (k.stain.material as THREE.Material).dispose(); k.stain.dispose(); }
    }
    this.group.clear();
  }
}

function find(units: readonly Row[], uid: number): Row | null {
  for (const u of units) if (u.uid === uid) return u;
  return null;
}

// Of Fire and Fang F6 (docs/art/of-fire-and-fang.md "### F6", G1-G8): a vampire drags a body by the wrists (the hocks
// for deer), steered by the player. The dragged body is the victim's baked drag pose (characters/bodies/
// fang-drag-<id>.glb: one static mesh, origin at the grip, +X toward the feet / nose, the ground at -grip m), one
// InstancedMesh per kind (and one on the drained look), drawn at the vampire's hand anchor (the palms' midpoint). Its
// far end rests on the ground (one height sample a frame), so it pitches with the hands' tug and the terrain; on a
// cover or a drop it stays in the hands until the let-go (RELEASE_S), then the lying body takes its place.
// Feature-detected: until a kind's drag pose is served, that kind's body is drawn as before (the lying body at the
// server's grip point). No per-frame allocation (CA7): scratch vectors, records made once per drag.
import * as THREE from "three";
import { KIND, STATE, isDrained } from "./fangLogic";
import { drainedMaterial } from "../art/fangBodies";

/** The drag's numbers (A4 + G3/G4/G5). */
export const DRAG = {
  /** hide-drag's native speed (m/s backward) and its loop (s) */
  native: 1.0, loop: 1.267,
  /** below this (m/s) the hold loop plays; turning faster than turnDps (deg/s) on the spot steps round at turnRate */
  still: 0.15, turnDps: 30, turnRate: 0.85,
  /** crossfade (s) between drag and hold */
  fade: 0.2,
  /** the extra shoulder lift on each pull (m, at the step's peak) over the hands' own tug; at rest a third of it */
  lift: 0.02,
  /** how far the far end (hips / heels) sinks into the ground (m): never floats */
  sink: 0.01,
  /** the steepest pitch the ground solve may give (radians, ~57 degrees: the hands lowered to the ground at a let-go
   *  lay the body flat; a slope needs far less) */
  pitchMax: 1.0,
  /** how fast the drawn feet direction follows the body's (s): it swings out on a turn, then falls in behind */
  yawTau: 0.25,
  /** seconds into hide-cover / hide-release when the hands let go (A4 COVER_RELEASE_S, DROP_RELEASE_S) */
  release: { cover: 0.35, drop: 0.35 },
} as const;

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

/** G4: the extra shoulder lift (m) `phase` loops into the drag (two pulls a loop): 0 at the plant, DRAG.lift at each pull. */
export const stepLift = (phase: number, moving: boolean) => DRAG.lift * Math.abs(Math.sin(2 * Math.PI * phase)) * (moving ? 1 : 1 / 3);

/** A drag pose's measures (local, metres): the grip's height over the lowest point, where along +X the body rests on
 *  the ground (the mean x of its lowest 5 cm: hips and heels), and its footprint's middle along +X. */
export interface DragPose { grip: number; contactX: number; midX: number }
export function dragPose(geo: THREE.BufferGeometry): DragPose {
  const p = geo.getAttribute("position");
  let minY = Infinity, minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); minX = Math.min(minX, p.getX(i)); maxX = Math.max(maxX, p.getX(i)); }
  let sx = 0, n = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < minY + 0.05) { sx += p.getX(i); n++; }
  return { grip: -minY, contactX: Math.max(0.3, n ? sx / n : maxX * 0.6), midX: (minX + maxX) / 2 };
}

/** The four bones of the hand anchor: each hand joint and its middle finger's root (A4: the palm between them). */
export type Hands = [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
export function handBones(root: THREE.Object3D): Hands | null {
  let l: THREE.Object3D | undefined, r: THREE.Object3D | undefined, lm: THREE.Object3D | undefined, rm: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!l && /LeftHand$/.test(o.name)) l = o;
    else if (!r && /RightHand$/.test(o.name)) r = o;
    else if (!lm && /LeftHandMiddle1$/.test(o.name)) lm = o;
    else if (!rm && /RightHandMiddle1$/.test(o.name)) rm = o;
  });
  return l && r ? [l, r, lm ?? l, rm ?? r] : null;
}
const _p = new THREE.Vector3();
/** G1: the hand anchor (world) into `out`: the midpoint of both palms. The bones' matrixWorld must be current. */
export function handAnchor(h: Hands, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const b of h) out.add(_p.setFromMatrixPosition(b.matrixWorld));
  return out.multiplyScalar(0.25);
}

/** G5: the pitch (radians about the pose's local Z, at the grip) that rests its far end (contactX along +X, `grip` below
 *  the origin) on the ground at `groundY` - DRAG.sink when the grip is held at `originY`. */
export function solvePitch(originY: number, pose: DragPose, groundY: number): number {
  // the far end (contactX, -grip) turned by p sits at contactX sin p - grip cos p = R sin(p - al) under the grip
  const R = Math.hypot(pose.contactX, pose.grip), al = Math.atan2(pose.grip, pose.contactX);
  const want = groundY - DRAG.sink - originY;
  const p = al + Math.asin(Math.max(-1, Math.min(1, want / R)));
  return Math.max(-DRAG.pitchMax, Math.min(DRAG.pitchMax, p));
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Eases an angle toward `target` the short way round, with time constant `tau` (s). */
export function easeAngle(cur: number, target: number, dt: number, tau: number): number {
  if (!Number.isFinite(cur)) return target;
  return wrap(cur + wrap(target - cur) * (1 - Math.exp(-Math.max(0, dt) / tau)));
}
/** The scene yaw (rotation.y) that turns a pose's +X onto the feet of a body whose row faces `bodyA` degrees (the
 *  server: body a = vampire a + 180, head toward the hands, so the feet point along the vampire's facing). */
export const feetYaw = (bodyA: number) => wrap(((bodyA + 180) * Math.PI) / 180);
/** The scene yaw of a direction (dx, dz): rotation.y that turns +X onto it. */
export const yawOfDir = (dx: number, dz: number) => Math.atan2(-dz, dx);

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
/** The instance matrix: the grip at `at`, +X yawed onto the feet, pitched about the grip. */
export function dragMatrix(out: THREE.Matrix4, at: THREE.Vector3, yaw: number, pitch: number): THREE.Matrix4 {
  return out.compose(at, _q.setFromEuler(_e.set(0, yaw, pitch, "YZX")), ONE);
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
  /** the drawn feet yaw (eased), the step phase (loops), the clip and rate the vampire plays */
  yaw: number; phase: number; clip: string; rate: number;
  /** -1 while held; else seconds to the let-go (cover: hide-cover plays; drop: hide-release) */
  release: number; cover: boolean; seen: boolean; done: boolean;
  /** where the pose was last drawn: the grip (scene) and its footprint centre / feet yaw (the lying body's target) */
  at: THREE.Vector3; cx: number; cz: number; drawn: boolean;
  /** last frame's pitch: where the far end reaches this frame (its ground sample) */
  pitch: number;
}

interface Kit { pose: DragPose; mesh: THREE.InstancedMesh; drained: THREE.InstancedMesh }
/** At most this many bodies of one kind in hands at once (more are drawn the old way). */
export const DRAG_CAP = 8;

type Row = { uid: number; kind: number; state: number; x: number; y: number; a: number };
const _m = new THREE.Matrix4(), _c = new THREE.Vector3();

/** The dragged bodies: loads the poses, tracks each drag from the view's dr list to the let-go, draws the instances. */
export class DragView {
  readonly group = new THREE.Group();
  private kits = new Map<DragId, Kit | "loading" | "missing">();
  readonly recs = new Map<number, DragRec>();
  private started = false;
  private disposed = false;
  private out = { clip: "", rate: 1 };

  constructor(private ground: (x: number, y: number) => number, private load: (url: string) => Promise<THREE.Object3D>,
    private compile?: (o: THREE.Object3D) => Promise<unknown>) {
    this.group.name = "fang-drag";
  }

  /** Starts loading every pose once (the first vampire in view): a missing file leaves its kind on the old way. */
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
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const make = (m: THREE.Material) => {
      const im = new THREE.InstancedMesh(geo, m, DRAG_CAP);
      im.count = 0; im.visible = false; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
      return im;
    };
    const kit: Kit = { pose: dragPose(geo), mesh: make(mat), drained: make(drainedMaterial(mat, { uDrain: { value: 1 } })) };
    const ready = () => { if (!this.disposed) this.kits.set(id, kit); };
    if (this.compile) this.compile(this.group).then(ready, ready); else ready(); // compiled off the frame (R4)
  }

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
        r = { body: b, v, id, speed: 0, va: NaN, turn: 0, yaw: NaN, phase: 0, clip: "hide-drag-hold", rate: 1, release: -1, cover: false, seen: false, done: false, at: new THREE.Vector3(), cx: 0, cz: 0, drawn: false, pitch: 0 };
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

  /** Frame end (every mixer updated): each held body at its vampire's hand anchor (`anchor` fills it; false: the
   *  vampire isn't drawn, the body row's grip point is used), pitched onto the ground. True if anything is drawn. */
  draw(units: readonly Row[], dt: number, anchor: (v: number, out: THREE.Vector3) => boolean): boolean {
    for (const k of this.kits.values()) if (typeof k !== "string") { k.mesh.count = 0; k.drained.count = 0; k.mesh.visible = false; k.drained.visible = false; }
    let any = false;
    for (const r of this.recs.values()) {
      if (r.done) continue;
      const k = this.kits.get(r.id);
      if (!k || typeof k === "string") continue;
      const row = find(units, r.body);
      if (!anchor(r.v, r.at)) {
        if (!row) continue;
        r.at.set(row.x, this.ground(row.x, row.y) + k.pose.grip, -row.y);
      }
      if (row) r.yaw = easeAngle(r.yaw, feetYaw(row.a), dt, DRAG.yawTau);
      if (!Number.isFinite(r.yaw)) continue;
      const moving = r.release < 0 && r.rate > 0 && (r.clip === "hide-drag");
      r.phase = (r.phase + (moving ? dt * r.rate / DRAG.loop : dt / 2.4)) % 1;
      const fx = Math.cos(r.yaw), fz = -Math.sin(r.yaw);
      const reach = k.pose.contactX * Math.cos(r.pitch) + k.pose.grip * Math.sin(r.pitch); // the far end, as last pitched
      const gx = r.at.x + fx * reach, gz = r.at.z + fz * reach;
      _c.copy(r.at).setY(r.at.y + stepLift(r.phase, moving));
      const pitch = r.pitch = solvePitch(_c.y, k.pose, this.ground(gx, -gz)); // G5: one height sample per body
      const im = row && isDrained(row.state) ? k.drained : k.mesh;
      if (im.count >= DRAG_CAP) continue;
      im.setMatrixAt(im.count++, dragMatrix(_m, _c, r.yaw, pitch));
      im.visible = true; // count > 0: drawn (and cast); an empty kind is skipped by the renderer and the shadow pass
      im.instanceMatrix.needsUpdate = true;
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
    }
    this.group.clear();
  }
}

function find(units: readonly Row[], uid: number): Row | null {
  for (const u of units) if (u.uid === uid) return u;
  return null;
}

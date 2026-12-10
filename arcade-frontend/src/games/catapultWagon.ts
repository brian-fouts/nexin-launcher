// Castle Squabble's Catapult Wagons in the units' three.js scene (castleUnits.ts), drawn from the Kenney Castle Kit
// siege-catapult (CC0) in the castle style: the buildings' stone material (stoneShader.ts: matte grey, real grain), a
// kit flag as its banner in its side's colour. A vehicle is animated by moving its rigid parts in code
// (catapultWagonLogic.ts has the sums): wheels roll at the speed it moves, the arm throws a boulder that lobs onto the
// target, a hit shakes it, and destroyed it breaks apart and the wreck lies there, then fades.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadRock, paintAttr, stone } from "./stoneShader";
import { GRAIN_UNITS } from "./castleBuildingsLogic";
import {
  COOLDOWN, KIT, KIT_GROUND, THROW, WAGON_FILE, WAGON_LENGTH, WAGON_NODES, WAGON_SCALE, stretched, WRECK, armAngle, bob, clipOf, flightTime,
  lob, released, shake, wheelSpin, wreck, wreckOpacity, type WagonClip, type WagonPart,
} from "./catapultWagonLogic";

export type WagonDraw = { id: number; x: number; z: number; heading: number; speed: number; attacking: boolean;
  /** 0..1; a drop starts the hit shake */
  hp?: number;
  /** its side's colour (CSS) for the banner */
  color?: string };

type Wagon = {
  root: THREE.Group; shaker: THREE.Group; parts: Record<WagonPart, THREE.Object3D>; rest: Map<THREE.Object3D, THREE.Vector3>;
  mats: THREE.Material[]; dist: number; throwT: number | null; lastThrow: number; hitT: number | null; hp: number;
  dying: number | null; color: string; x: number; z: number; id: number;
};
type Shot = { mesh: THREE.Object3D; x: number; z: number; x2: number; z2: number; t: number; dur: number };

/** The wagon's wood under the units' bright light (material colour; the buildings are baked in a dimmer rig). */
const WOOD_TONE = 0.42;
/** The banner's cloth along the wagon's length, over the frame (broadside to the camera when it marches east/west). */
const BANNER_YAW = -Math.PI / 2;
const BASE = () => (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");

export class WagonFleet {
  readonly group = new THREE.Group();
  ready = false;
  private kit: { wagon: THREE.Object3D; rock: THREE.Object3D; flag: THREE.Object3D } | null = null;
  private grain: THREE.Texture | null = null;
  private mats = new Map<string, { stone: THREE.Material; col: { value: THREE.Color } }>();
  private live = new Map<number, Wagon>();
  private dead: Wagon[] = [];
  private shots: Shot[] = [];
  private clock = 0;

  constructor(private readonly cap = 60) {}

  async load(): Promise<void> {
    const loader = new GLTFLoader(), b = BASE();
    const [wagon, rock, flag, grain] = await Promise.all([
      loader.loadAsync(`${b}models/castle/${WAGON_FILE}.glb`), loader.loadAsync(`${b}models/castle/rocks-small.glb`),
      loader.loadAsync(`${b}models/castle/flag.glb`), loadRock().catch(() => null)]);
    this.kit = { wagon: wagon.scene, rock: rock.scene, flag: flag.scene };
    this.grain = grain;
    this.ready = true;
  }

  /** The wagons standing (for matching the game's shot events to a wagon). */
  positions(): { id: number; x: number; y: number }[] {
    return [...this.live.entries()].map(([id, w]) => ({ id, x: w.x, y: w.z }));
  }

  /** Wagon `id` throws at game point (x2, z2): its arm swings and a boulder lobs onto the point. */
  fire(id: number, x2: number, z2: number) {
    const w = this.live.get(id);
    if (!w || w.dying != null) return;
    w.throwT = 0;
    w.lastThrow = this.clock;
    // turn to face the target
    w.root.rotation.y = -Math.atan2(z2 - w.z, x2 - w.x);
    const d = Math.hypot(x2 - w.x, z2 - w.z);
    const mesh = this.boulder(w.color);
    mesh.scale.multiplyScalar(WAGON_SCALE);
    this.group.add(mesh);
    this.shots.push({ mesh, x: w.x, z: w.z, x2, z2, t: -THROW.up * 0.8, dur: flightTime(d) });
  }

  /** Wagon `id` was destroyed: it breaks apart where it stood. */
  kill(id: number) {
    const w = this.live.get(id);
    if (!w) return;
    this.live.delete(id);
    w.dying = 0;
    for (const m of w.mats) m.transparent = false;
    this.dead.push(w);
  }

  /** Which clip a wagon shows (review page, tests). */
  clip(id: number): WagonClip | null {
    const w = this.live.get(id) ?? this.dead.find((d) => d.id === id);
    return w ? clipOf({ dying: w.dying != null, hitT: w.hitT, throwT: w.throwT }) : null;
  }

  update(list: WagonDraw[], dt: number) {
    if (!this.kit) return;
    this.clock += dt;
    const seen = new Set<number>();
    for (const d of list) {
      seen.add(d.id);
      let w = this.live.get(d.id);
      if (!w) {
        if (this.live.size + this.dead.length >= this.cap) continue;
        w = this.make(d.color ?? "#ffffff");
        w.id = d.id;
        w.x = d.x; w.z = d.z; w.hp = d.hp ?? 1;
        w.root.rotation.y = -d.heading;
        this.live.set(d.id, w);
        this.group.add(w.root);
      }
      const moved = Math.hypot(d.x - w.x, d.z - w.z);
      w.dist += moved;
      w.x = d.x; w.z = d.z;
      w.root.position.set(d.x, 0, d.z);
      if (moved > 0.05) w.root.rotation.y = -d.heading;
      if (d.color && d.color !== w.color) this.paint(w, d.color);
      if (d.hp != null && d.hp < w.hp - 1e-4) w.hitT = 0;
      if (d.hp != null) w.hp = d.hp;
      // a fighting wagon throws every cooldown even if no shot event names it
      if (d.attacking && w.throwT == null && this.clock - w.lastThrow > COOLDOWN + 0.5) { w.throwT = 0; w.lastThrow = this.clock; }
      this.pose(w, dt, d.speed);
    }
    for (const id of [...this.live.keys()]) if (!seen.has(id)) this.kill(id);
    for (let i = this.dead.length - 1; i >= 0; i--) {
      const w = this.dead[i];
      w.dying! += dt;
      this.poseWreck(w);
      if (w.dying! > WRECK.fall + WRECK.lie + WRECK.fade) {
        this.group.remove(w.root);
        this.dead.splice(i, 1);
      }
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t += dt;
      const k = s.t / s.dur;
      s.mesh.visible = s.t > 0;
      const [x, y, z] = lob(s.x, s.z, s.x2, s.z2, k);
      s.mesh.position.set(x, y, z);
      s.mesh.rotation.x += dt * 6;
      if (k >= 1) { this.group.remove(s.mesh); this.shots.splice(i, 1); }
    }
  }

  private pose(w: Wagon, dt: number, speed: number) {
    if (w.throwT != null) {
      w.throwT += dt;
      if (w.throwT > THROW.up + THROW.hold + THROW.down) w.throwT = null;
    }
    if (w.hitT != null) { w.hitT += dt; if (w.hitT > 1) w.hitT = null; }
    const spin = wheelSpin(w.dist);
    for (const k of ["wheel0", "wheel1", "wheel2", "wheel3"] as const) w.parts[k].rotation.z = spin;
    w.parts.arm.rotation.z = armAngle(w.throwT);
    w.parts.boulder.visible = !released(w.throwT);
    const s = shake(w.hitT);
    w.shaker.position.set(s.dx, bob(w.dist, speed), s.dz);
    w.shaker.rotation.x = s.roll;
    w.parts.banner.rotation.y = BANNER_YAW + 0.15 * Math.sin(this.clock * 3 + w.dist * 0.05); // flutters
  }

  private poseWreck(w: Wagon) {
    const t = w.dying!;
    for (const [name, o] of Object.entries(w.parts) as [WagonPart, THREE.Object3D][]) {
      const r = w.rest.get(o)!, p = wreck(name, t);
      o.position.set(r.x + p.dx, r.y + p.dy, r.z + p.dz);
      o.rotation.x = p.rx;
      if (name !== "arm" && !name.startsWith("wheel")) o.rotation.z = p.rz;
      else if (name === "arm") o.rotation.z = Math.min(0, o.rotation.z) * (1 - Math.min(1, t / WRECK.fall)) + p.rz;
    }
    w.shaker.position.set(0, 0, 0);
    w.shaker.rotation.x = 0;
    const a = wreckOpacity(t);
    for (const m of w.mats) { m.transparent = a < 1; m.opacity = a; }
  }

  private materials(css: string) {
    let m = this.mats.get(css);
    if (!m) {
      // the units' scene is lit up for the dark character skins (exposure 2): the wood is darkened to the
      // buildings' grey under it
      const base = this.kitMaterial().clone() as THREE.MeshStandardMaterial;
      base.color.setScalar(WOOD_TONE);
      const col = { value: new THREE.Color(css) };
      const st = stone(base, this.grain, 1 / GRAIN_UNITS, col);
      m = { stone: st, col };
      this.mats.set(css, m);
    }
    return m;
  }

  /** The kit's own material (its colour map): the stone look is built on it, as the buildings' is. */
  private kitMaterial(): THREE.Material {
    let mat: THREE.Material | null = null;
    this.kit!.wagon.traverse((o) => { mat ??= ((o as THREE.Mesh).material as THREE.Material | undefined) ?? null; });
    return mat ?? new THREE.MeshStandardMaterial();
  }

  private boulder(css: string): THREE.Object3D {
    const g = new THREE.Group();
    const r = this.kit!.rock.clone(true);
    r.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry = m.geometry.clone();
      paintAttr(m.geometry, false); // a rock is never painted
      m.material = this.materials(css).stone;
    });
    // one rock from the heap's size: about the cup (0.2 tiles)
    r.scale.setScalar(0.24);
    r.position.set(0, -0.06, 0);
    g.add(r);
    return g;
  }

  private make(css: string): Wagon {
    const kit = this.kit!;
    const root = new THREE.Group();
    const scaled = new THREE.Group();
    scaled.scale.setScalar(WAGON_SCALE);
    scaled.position.y = -KIT_GROUND * WAGON_SCALE;
    const shaker = new THREE.Group();
    scaled.add(shaker);
    root.add(scaled);
    const wagon = kit.wagon.clone(true);
    const own = (o: THREE.Object3D, painted: boolean) => o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false;
      m.geometry = m.geometry.clone();
      paintAttr(m.geometry, painted); // the frame, arm and wheels are grey wood and iron: never painted
    });
    own(wagon, false);
    // (three.js makes repeated node names unique: wheel, wheel_1, wheel_2...)
    const find = (name: string) => { const out: THREE.Object3D[] = []; wagon.traverse((o) => { if (o.name.replace(/_\d+$/, "") === name) out.push(o); }); return out; };
    const body = find(WAGON_NODES.body)[0];
    const arm = find(WAGON_NODES.arm)[0];
    const wheels = find(WAGON_NODES.wheel).sort((a, b) => a.position.z - b.position.z || a.position.x - b.position.x);
    // the kit hangs the arm and wheels under the frame's node; lift them out so each moves (and breaks off) on its own
    shaker.add(wagon);
    for (const o of [arm, ...wheels]) shaker.attach(o);
    // longer than the kit (owner): the frame stretched along x, the axles and the arm's pivot moved out with it
    body.scale.x *= WAGON_LENGTH;
    for (const o of [arm, ...wheels]) o.position.x = stretched(o.position.x);
    const boulder = this.boulder(css);
    boulder.position.set(KIT.cupX, 0.1, 0);
    arm.add(boulder);
    const banner = kit.flag.clone(true);
    own(banner, true);
    banner.scale.setScalar(1.05);
    banner.rotation.y = BANNER_YAW;
    banner.position.set(stretched(-0.62), 0.14, 0.36); // on the rear corner, its cloth over the frame
    shaker.add(banner);
    const parts = { body, arm, wheel0: wheels[0], wheel1: wheels[1], wheel2: wheels[2], wheel3: wheels[3], boulder, banner } as Record<WagonPart, THREE.Object3D>;
    const rest = new Map<THREE.Object3D, THREE.Vector3>();
    for (const o of Object.values(parts)) rest.set(o, o.position.clone());
    const w: Wagon = { root, shaker, parts, rest, mats: [], dist: 0, throwT: null, lastThrow: -1e9, hitT: null, hp: 1,
      dying: null, color: css, x: 0, z: 0, id: -1 };
    this.paint(w, css);
    return w;
  }

  /** Gives every part of `w` its own copy of side `css`'s material (copies: the wreck fades on its own). */
  private paint(w: Wagon, css: string) {
    const st = this.materials(css).stone;
    w.mats = [];
    w.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const c = st.clone();
      c.onBeforeCompile = st.onBeforeCompile;
      c.customProgramCacheKey = st.customProgramCacheKey;
      m.material = c;
      w.mats.push(c);
    });
    w.color = css;
  }
}

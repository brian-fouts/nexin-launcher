// Tower Defense's monsters as real characters from the art package (owner: no more of the old monster models; "we have
// so many to choose from now"). One skinned, animated character per monster, from the game versions of the
// Menagerie's models (private art: /art/characters/game/<model>.glb). Each walks (or gallops) at the speed it moves,
// so its feet don't slide; it freezes when frozen, glows in its status colour and plays its death where it fell.
import { airborneClips, fallHeight, pinTail } from "./airborne";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { centaurClips, hideCentaurGear, isCentaurRig } from "../art/centaurClips";
import { clipSpeed, type FootSample } from "../art/menagerieGait";
import { attachToHand, makeAxe, makeDagger } from "../art/handWeapon";

/** Which character each monster kind is, its moving clip, its height (world units) at monster scale 1, and the weapon in
 *  its right fist (as in the Menagerie) with the character's real height in metres (to size the weapon). */
export type RosterEntry = { model: string; name: string; gait: "walk" | "run" | "fly"; height: number;
  weapon?: { kind: "axe" | "dagger"; metres: number };
  /** the clip it fights with ("attack" by default: an archer "shoot"s, a dragon breathes in its "fly") */
  attack?: string;
  /** a fixed playback rate for its gait (fliers: wings beat the same whatever the ground speed; no feet to measure) */
  rate?: number;
  /** flies this high above the ground (world units at scale 1) */
  altitude?: number;
  /** how fast it swings when fighting (attack speed; 1 = the clip's own pace) */
  attackRate?: number;
  /** the attack clip's time (s) when a fight starts: the server's first hit lands as the fight starts, so a clip whose
   *  contact is late starts part-way in (the Harpy: her strike, contact 0.15 s in, as the fade-in completes) */
  attackStart?: number;
  /** turns to a new facing smoothly, at this rate (1/s, exponential, shortest way round: 10 = 95% in 0.3 s) instead
   *  of at once (Shroom World's fire dragon); unset: faces its heading every frame (as before) */
  turn?: number;
  /** materials (name regex) that take the owner's colour as their base colour, e.g. the harpy's wing feathers */
  paint?: string;
  /** dresses the loaded model once (gear on its bones, e.g. Bling My Grunt's upgrades); `h` = its height in model units */
  dress?: (model: THREE.Object3D, h: number) => void };
export const ROSTER: Record<string, RosterEntry> = {
  grunt: { model: "warrok", name: "Orc", gait: "walk", height: 4.4, weapon: { kind: "axe", metres: 2 } },
  runner: { model: "centaur", name: "Centaur", gait: "run", height: 5 },
  brute: { model: "minotaur", name: "Minotaur", gait: "walk", height: 4.8 },
  swarm: { model: "goblin", name: "Goblin", gait: "run", height: 3.4, weapon: { kind: "dagger", metres: 1.3 } },
};

const BLACK = new THREE.Color(0, 0, 0);

export const modelUrl = (model: string) => `/art/characters/game/${model}.glb`;

/** Seconds a body lies there after its death clip (then fades out over FADE). */
export const CORPSE = { lie: 4, fade: 1 };

/** The clip's playback rate that makes feet keep pace with the ground: `speed` units/s for a character `height` tall
 *  whose clip travels `perHeight` heights a second; frozen = 0; never absurdly slow or fast. */
export function gaitRate(speed: number, height: number, perHeight: number, frozen: boolean): number {
  if (frozen || perHeight <= 0 || height <= 0) return 0;
  return Math.min(3, Math.max(0.25, speed / (perHeight * height)));
}

/** A model's heading: the models face +z; a monster's heading is the angle of its motion in x/z (0 = +x). */
export const yawFor = (heading: number) => Math.PI / 2 - heading;

export type HordeDraw = { id: number; x: number; y: number; z: number; heading: number; scale: number; speed: number; frozen: boolean;
  tint: THREE.Color | null; attacking?: boolean;
  /** the attack clip's time (s) to show while attacking, set by the game every frame (Shroom World's archer holds her
   *  draw until her arrow's release); unset: the clip plays on by itself */
  clip?: number;
  /** mid-shriek (Castle Squabble Harpy): castleVat plays the SHRIEK row once, else the attack clip */
  shrieking?: boolean;
  /** standing (or sliding on ice): its idle clip instead of the gait, if it has one; legs don't cycle */
  still?: boolean;
  /** the owner's colour (CSS) for the spec's `paint` materials */
  color?: string;
  /** outside the view (plus a margin): kept (its place, its clip) but out of the scene: no mixer, matrix or skeleton
   *  work until it comes back (plan docs/feedback-2026-12-13.md step 1c, SW23) */
  off?: boolean };

type Inst = { root: THREE.Object3D; mixer: THREE.AnimationMixer; move: THREE.AnimationAction; die?: THREE.AnimationAction;
  atk?: THREE.AnimationAction; idle?: THREE.AnimationAction; fighting: boolean; resting: boolean; mats: THREE.MeshStandardMaterial[]; paints: THREE.MeshStandardMaterial[];
  dying: number | null;
  /** the facing it is drawn at (RosterEntry.turn); NaN: not placed yet (takes its heading at once) */
  yaw: number;
  /** where a flier falls dead to: the ground under it and its height above it */
  ground: number; alt: number };

/** A loaded character ready to clone or bake: `model` (a wrapper, feet on y = 0, weapon in hand, dressed), its clips by
 *  name (the centaur's made in code, fliers' kept airborne), `unit` = its height in model units and `perHeight` = its
 *  gait clip's ground speed in heights a second. Horde clones it per monster; Castle Squabble bakes it (castleVat.ts). */
export type Character = { model: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; unit: number; perHeight: number };

export async function loadCharacter(url: string, spec?: RosterEntry): Promise<Character> {
  const g = await new GLTFLoader().loadAsync(url);
  const model = g.scene;
  const done = battleOf(model);
  if (done) return prebuilt(model, g.animations, done.unit, spec);
  let anims = g.animations;
  if (isCentaurRig(model)) hideCentaurGear(model, g.parser.json); // melee: no bow, quiver or arrows
  if (isCentaurRig(model) && !anims.some((c) => c.name === "walk")) {
    const idle = anims.find((c) => c.name.toLowerCase() === "idle");
    anims = [...(idle ? [Object.assign(idle.clone(), { name: "idle" })] : []), ...centaurClips(model, idle)];
  }
  if (spec?.gait === "fly") { anims = airborneClips(anims); pinTail(model, anims); } // fliers never land except to die
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of anims) clips.set(c.name, c);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const h = box.max.y - box.min.y || 1;
  model.position.y = -box.min.y;
  const arm = spec?.weapon;
  if (arm) attachToHand(model, "Right", arm.kind === "axe" ? makeAxe() : makeDagger(), h / arm.metres);
  spec?.dress?.(model, h);
  const wrap = new THREE.Group();
  wrap.add(model);
  const gait = clips.get(spec?.gait ?? "walk") ?? clips.get("walk");
  return { model: wrap, clips, unit: h, perHeight: gait ? measure(model, gait) / h : 0 };
}

/** A battle LOD's own record (docs/art/README.md "Battle LODs"; tools/battle-lod): the character as loadCharacter made it
 *  (gear hidden, weapon skinned in, the centaur's and fliers' code clips, the tail pinned, feet on y = 0), stored in a
 *  node's extras. `unit` = the height loadCharacter measured (before the weapon). Null: an ordinary model. */
export function battleOf(scene: THREE.Object3D): { unit: number } | null {
  let hit: { unit: number } | null = null;
  scene.traverse((o) => {
    const b = o.userData?.battle;
    if (!hit && b && typeof b.unit === "number" && b.unit > 0) hit = { unit: b.unit };
  });
  return hit;
}

/** A battle LOD is finished already: its clips as stored, nothing hidden, attached or reshaped again. */
function prebuilt(model: THREE.Object3D, anims: THREE.AnimationClip[], unit: number, spec?: RosterEntry): Character {
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of anims) clips.set(c.name, c);
  const wrap = new THREE.Group();
  wrap.add(model);
  wrap.updateMatrixWorld(true);
  const gait = clips.get(spec?.gait ?? "walk") ?? clips.get("walk");
  return { model: wrap, clips, unit, perHeight: gait ? measure(model, gait) / unit : 0 };
}

/** All monsters of one kind as characters. `ready` once the model has loaded (until then the old renderer draws). */
export class Horde {
  readonly group = new THREE.Group();
  ready = false;
  private template: THREE.Object3D | null = null;
  private clips = new Map<string, THREE.AnimationClip>();
  private unit = 1; // model units per 1 of height
  private perHeight = 0; // the gait clip's ground speed, in heights a second
  private live = new Map<number, Inst>();
  private dead: Inst[] = [];
  private pool: Inst[] = [];
  private seen = new Set<number>();
  /** the nodes the clips move (by name); every other node of a character keeps a fixed local matrix (SW23) */
  private animated = new Set<string>();
  private emissive = new THREE.Color();

  private readonly spec: RosterEntry | undefined;
  /** `roster` says which character each kind is (Tower Defense's by default; Castle Squabble passes its own). */
  constructor(readonly kind: string, private readonly cap = 400, roster: Record<string, RosterEntry> = ROSTER) {
    this.spec = roster[kind];
  }

  async load(url: string): Promise<void> {
    const c = await loadCharacter(url, this.spec);
    this.template = c.model;
    this.clips = c.clips;
    this.unit = c.unit;
    this.perHeight = c.perHeight;
    this.animated = animatedNodes(this.clips.values());
    this.ready = true;
  }

  private make(): Inst {
    const root = SkeletonUtils.clone(this.template!);
    const mats: THREE.MeshStandardMaterial[] = [];
    const paints: THREE.MeshStandardMaterial[] = [];
    const paint = this.spec?.paint ? new RegExp(this.spec.paint, "i") : null;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.frustumCulled = false;
      const own = (mat: THREE.Material) => {
        const c = mat.clone() as THREE.MeshStandardMaterial;
        c.userData.e0 = c.emissive?.clone(); // its own glow (a burning axe), kept under any tint
        if (paint?.test(c.name)) { c.userData.c0 = c.color.clone(); paints.push(c); }
        mats.push(c);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
    });
    freezeStatic(root, this.animated);
    const mixer = new THREE.AnimationMixer(root);
    const gait = this.clips.get(this.spec?.gait ?? "walk") ?? this.clips.get("walk") ?? [...this.clips.values()][0];
    const move = mixer.clipAction(gait);
    const dieClip = this.clips.get("die");
    const die = dieClip ? mixer.clipAction(dieClip) : undefined;
    if (die) { die.setLoop(THREE.LoopOnce, 1); die.clampWhenFinished = true; }
    const atkClip = this.clips.get(this.spec?.attack ?? "attack");
    const atk = atkClip ? mixer.clipAction(atkClip) : undefined;
    const idleClip = this.clips.get("idle");
    const idle = idleClip && idleClip !== gait ? mixer.clipAction(idleClip) : undefined;
    return { root, mixer, move, die, atk, idle, fighting: false, resting: false, mats, paints, dying: null, ground: 0, alt: 0, yaw: NaN };
  }

  private take(): Inst | null {
    const inst = this.pool.pop() ?? (this.live.size + this.dead.length < this.cap ? this.make() : null);
    if (!inst) return null;
    inst.dying = null;
    inst.yaw = NaN;
    inst.die?.stop();
    inst.atk?.stop();
    inst.idle?.stop();
    inst.fighting = false;
    inst.resting = false;
    inst.move.reset().play();
    inst.move.time = Math.random() * inst.move.getClip().duration; // out of step with each other
    for (const m of inst.mats) { m.transparent = false; m.opacity = 1; if (m.emissive) m.emissive.copy(m.userData.e0 ?? BLACK); }
    inst.root.visible = true;
    this.group.add(inst.root);
    return inst;
  }

  private release(inst: Inst) {
    inst.root.visible = false;
    inst.mixer.stopAllAction();
    this.group.remove(inst.root);
    this.pool.push(inst);
  }

  /** A monster was killed: it plays its death where it stands, lies there a while, then fades. */
  kill(id: number) {
    const inst = this.live.get(id);
    if (!inst) return;
    this.live.delete(id);
    inst.dying = 0;
    for (const m of inst.mats) if (m.emissive) m.emissive.copy(m.userData.e0 ?? BLACK);
    if (inst.die) {
      inst.move.fadeOut(0.15);
      if (inst.fighting) inst.atk?.fadeOut(0.15);
      if (inst.resting) inst.idle?.fadeOut(0.15);
      inst.die.reset().setEffectiveTimeScale(1).fadeIn(0.15).play();
    }
    this.dead.push(inst);
  }

  update(list: HordeDraw[], dt: number) {
    if (!this.ready) return;
    this.seen.clear();
    for (const d of list) {
      this.seen.add(d.id);
      let inst = this.live.get(d.id);
      if (!inst) {
        const got = this.take();
        if (!got) continue;
        inst = got;
        this.live.set(d.id, inst);
      }
      const height = (this.spec?.height ?? 4) * d.scale;
      inst.alt = (this.spec?.altitude ?? 0) * d.scale;
      inst.ground = d.y;
      inst.root.position.set(d.x, d.y + inst.alt, d.z);
      const want = yawFor(d.heading), turn = this.spec?.turn;
      inst.yaw = turn && Number.isFinite(inst.yaw) ? easeYaw(inst.yaw, want, turn, dt) : want;
      inst.root.rotation.y = inst.yaw;
      inst.root.scale.setScalar(height / this.unit);
      if (d.off) { // out of view: out of the scene graph (no matrices, skeleton or projection) and its clip waits
        if (inst.root.parent === this.group) this.group.remove(inst.root);
        continue;
      }
      if (inst.root.parent !== this.group) this.group.add(inst.root);
      const fight = !!d.attacking && !!inst.atk && !d.frozen; // standing and fighting: the attack clip, looped
      const rest = !fight && !!d.still && !!inst.idle && !d.frozen; // standing or sliding: idle, legs still
      if (fight !== inst.fighting || rest !== inst.resting) {
        const from = inst.fighting ? inst.atk! : inst.resting ? inst.idle! : inst.move;
        const to = fight ? inst.atk! : rest ? inst.idle! : inst.move;
        if (to === from) to.setEffectiveTimeScale(fight ? this.spec?.attackRate ?? 1 : 1); // the same clip (a dragon
        // breathes in its "fly"): it plays on. A fade out and in of the one action dropped its weight to 0 and back,
        // blending the rest pose in (the dragon snapped hunched and side-on for a frame; art-director, L5)
        else {
          from.fadeOut(0.15);
          if (rest && from === inst.move) inst.move.setEffectiveTimeScale(0); // stopped: no stride while the run fades out
          to.reset().setEffectiveTimeScale(fight ? this.spec?.attackRate ?? 1 : 1).fadeIn(0.15).play();
          if (fight) to.time = this.spec?.attackStart ?? 0;
        }
        inst.fighting = fight;
        inst.resting = rest;
      }
      if (fight && d.clip != null) { inst.atk!.setEffectiveTimeScale(0); inst.atk!.time = d.clip; }
      if (!fight && !rest) inst.move.setEffectiveTimeScale(this.spec?.rate != null ? (d.frozen ? 0 : this.spec.rate) : gaitRate(d.speed, height, this.perHeight, d.frozen));
      for (const m of inst.mats) {
        if (!m.emissive) continue;
        m.emissive.copy(m.userData.e0 ?? BLACK);
        if (d.tint) m.emissive.add(this.emissive.copy(d.tint).multiplyScalar(0.55));
      }
      for (const m of inst.paints) {
        if (d.color) m.color.set(d.color);
        else m.color.copy(m.userData.c0);
      }
      inst.mixer.update(dt);
    }
    for (const [id, inst] of this.live) if (!this.seen.has(id)) { this.live.delete(id); this.release(inst); } // gone (leaked)
    let keep = 0; // in place: no new array a frame
    for (const inst of this.dead) {
      inst.dying! += dt;
      if (inst.root.parent !== this.group) this.group.add(inst.root); // died while out of view
      inst.mixer.update(dt);
      // a flier with a death clip falls out of the air to the ground as it plays (the only time it comes down)
      if (inst.die && inst.alt > 0) inst.root.position.y = inst.ground + fallHeight(inst.alt, inst.dying!, inst.die.getClip().duration * 0.6);
      const fade = (inst.dying! - CORPSE.lie) / CORPSE.fade;
      if (fade >= 1) { this.release(inst); continue; }
      if (fade > 0) for (const m of inst.mats) { m.transparent = true; m.opacity = 1 - fade; }
      this.dead[keep++] = inst;
    }
    this.dead.length = keep;
  }

  /** How many characters are on the field (live + lying dead). */
  get count() { return this.live.size + this.dead.length; }
}

/** `yaw` eased toward `want` (radians) the shortest way round, at `rate` (1/s) over `dt` s; never overshoots. */
export function easeYaw(yaw: number, want: number, rate: number, dt: number): number {
  let d = (want - yaw) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d < -Math.PI) d += 2 * Math.PI;
  return yaw + d * Math.min(1, rate * dt);
}

/** The names of the nodes any of `clips` animates. */
export function animatedNodes(clips: Iterable<THREE.AnimationClip>): Set<string> {
  const out = new Set<string>();
  for (const c of clips) for (const t of c.tracks) out.add(THREE.PropertyBinding.parseTrackName(t.name).nodeName);
  return out;
}

/** Every node under `root` (not `root` itself: it's placed each frame) that no clip moves gets its local matrix once and
 *  `matrixAutoUpdate = false` (meshes, the wrapper, weapons and gear on bones), so a frame recomputes only the bones'
 *  (SW23). */
export function freezeStatic(root: THREE.Object3D, animated: Set<string>) {
  root.traverse((o) => {
    if (o === root || animated.has(o.name)) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
}

/** The gait clip's ground speed in model units a second, from its planted feet (as the Menagerie measures it). */
function measure(model: THREE.Object3D, clip: THREE.AnimationClip): number {
  const find = (re: RegExp) => { let hit: THREE.Object3D | undefined; model.traverse((o) => { if (!hit && re.test(o.name)) hit = o; }); return hit; };
  const foot = (side: "Left" | "Right") => find(new RegExp(`^mixamorig:?${side}ToeBase`)) ?? find(new RegExp(`^mixamorig:?${side}Foot`)) ??
    find(new RegExp(`^CATRig${side[0]}LegDigit12_`));
  const l = foot("Left"), r = foot("Right");
  if (!l || !r) return 0;
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.play();
  const L: FootSample[] = [], R: FootSample[] = [], p = new THREE.Vector3(), N = 90;
  for (let i = 0; i <= N; i++) {
    const t = (clip.duration * i) / N;
    mixer.setTime(t);
    model.updateMatrixWorld(true);
    l.getWorldPosition(p); L.push({ t, y: p.y, z: p.z });
    r.getWorldPosition(p); R.push({ t, y: p.y, z: p.z });
  }
  action.stop();
  mixer.uncacheRoot(model);
  const box = new THREE.Box3().setFromObject(model, true);
  return clipSpeed(L, R, (box.max.y - box.min.y) * 0.02); // a foot within 2% of the height of its lowest is planted
}

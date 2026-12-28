// Flintlock Flags' Gunners: the plan-18 Gunner (game LOD) with its blunderbuss held by the shared longGuns.ts, dyed
// in the team colour through the art image's mask (docs/art/flintlock-flags.md "Team colour", "Gunner in motion").
// longGuns.ts works in metres; the scene in world units. All Gunners and their guns live in one group scaled to
// UNITS_PER_M, so the shared code stays byte-identical and the conversion is here only (docs/tech C6).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { LongGun, loadGun, muzzleFx, type GunTemplate } from "../art/longGuns";
import { withTimeout } from "./flintlockLogic";
import { CloakHang, GAIT, rigidCloak } from "./flintlockCloak";
import { DERIVED, DIR_CLIPS, FADE, JumpAnim, LEGS, LegBlend, UNITS_PER_M, UPPER, baseClip, fadeFor, pickClips, upperTrack,
  type ClipPick, type ClipState, type MoveSet } from "./flintlockAnim";

export { UNITS_PER_M };
export const LOAD_TIMEOUT_MS = 20000;
export const DYES = ["#8e2a22", "#93c07a"]; // Red: deep madder (dark); Green: pale lichen (light). L* 33 vs 73
export const DESAT = [0.5, 0.6]; // the brightest folds pulled toward grey, so the dye stays wool
export const DYE_GAIN = 39.8; // 1 / mean linear luma of the cloth under the mask (artist, step 2)
export const SHEEN = { color: "#fff1d0", power: 2.5, strength: 0.6 };
import { artUrl } from "../artVersion";
const base = () => (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
export const GUNNER_URL = () => artUrl(`${base()}art/characters/game/gunner.glb`);
export const MASK_URL = () => artUrl(`${base()}art/characters/game/gunner-team-mask.png`);

export type GunnerArt = { body: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; gun: GunTemplate;
  mats: THREE.Material[][] }; // mats[team][shield ? 1 : 0]

/** The four shared Gunner materials (two teams, with and without the shield sheen): built once, never per player. */
export function gunnerMaterials(baseMat: THREE.MeshStandardMaterial, mask: THREE.Texture): THREE.Material[][] {
  return [0, 1].map((team) => [false, true].map((shield) => {
    const m = baseMat.clone();
    m.name = `gunner-${team}${shield ? "-shield" : ""}`;
    const dye = new THREE.Color(DYES[team]); // Color() holds linear values (colour management on)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.teamMask = { value: mask };
      sh.uniforms.teamDye = { value: dye };
      sh.uniforms.teamDesat = { value: DESAT[team] };
      sh.uniforms.sheenColor = { value: new THREE.Color(SHEEN.color) };
      sh.uniforms.sheenOn = { value: shield ? SHEEN.strength : 0 };
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
uniform sampler2D teamMask; uniform vec3 teamDye; uniform float teamDesat; uniform vec3 sheenColor; uniform float sheenOn;`)
        .replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
{ float w = texture2D(teamMask, vMapUv).r;
  float r = min(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${DYE_GAIN.toFixed(1)}, 1.6);
  vec3 c = mix(teamDye, vec3(dot(teamDye, vec3(0.2126, 0.7152, 0.0722))), teamDesat * smoothstep(1.0, 2.0, r));
  diffuseColor.rgb = mix(diffuseColor.rgb, r * c, w); }
#endif`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += sheenColor * sheenOn * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), ${SHEEN.power.toFixed(1)});`);
    };
    m.customProgramCacheKey = () => `gunner-team${shield ? "-sheen" : ""}`;
    return m;
  }));
}

let artPromise: Promise<GunnerArt> | null = null;
/** Loads the Gunner, its mask and the blunderbuss once (the load gate; 20 s, then an error the HUD shows). */
export function loadGunnerArt(): Promise<GunnerArt> {
  artPromise ??= withTimeout((async () => {
    const [g, mask, gun] = await Promise.all([
      new GLTFLoader().loadAsync(GUNNER_URL()),
      new THREE.TextureLoader().loadAsync(MASK_URL()),
      loadGun("blunderbuss", "game"),
    ]);
    mask.flipY = false; // glTF image order, like the model's own textures
    mask.colorSpace = THREE.NoColorSpace;
    let baseMat: THREE.MeshStandardMaterial | null = null;
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !baseMat) baseMat = m.material as THREE.MeshStandardMaterial; });
    if (!baseMat) throw new Error("gunner.glb has no mesh");
    return { body: g.scene, clips: withLayers(new Map(g.animations.map((c) => [c.name, c]))), gun, mats: gunnerMaterials(baseMat, mask) };
  })(), LOAD_TIMEOUT_MS, "Gunner art");
  artPromise.catch(() => { artPromise = null; }); // a later match may retry
  return artPromise;
}

const ONCE = new Set(["die", "hit", "attack", "jump_up", "jump_land"]);
// module scratch (nothing made per frame or per shot); longGuns copies what facing() and emit() are given at once
const _inv = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cq2 = new THREE.Quaternion(), _q = new THREE.Quaternion(), _dir = new THREE.Vector3(), _face = new THREE.Vector3();

/** The derived clips (J9, built once per load and shared by every Gunner): the jump clips without the upper body, and
 *  hit and attack with only the upper body, so a shot or hit in the air keeps the legs (and cloak) on the jump (A5). */
export function withLayers(clips: Map<string, THREE.AnimationClip>): Map<string, THREE.AnimationClip> {
  for (const name of DERIVED) {
    const src = clips.get(baseClip(name));
    if (!src) continue;
    const upper = name.endsWith(UPPER);
    clips.set(name, new THREE.AnimationClip(name, src.duration, src.tracks.filter((t) => upperTrack(t.name) === upper)));
  }
  return clips;
}

/** One loop of a move set on the mixer: which direction (DIR order) it is, its length, and its action. */
/** `chest`: the full clip's Spine, Spine1, Spine2 rotation tracks (interpolants; null: no track, the bind pose) for the
 *  cloak's pin while the upper layer leans the real chest. */
type Loop = { name: string; dir: number; dur: number; act: THREE.AnimationAction; chest: (THREE.Interpolant | null)[] };
const CHEST = ["Spine", "Spine1", "Spine2"] as const;
/** A track's own interpolant (three builds one per call; the typings leave the method out). */
const interp = (t: THREE.KeyframeTrack | undefined): THREE.Interpolant | null =>
  t ? (t as THREE.KeyframeTrack & { createInterpolant(): THREE.Interpolant }).createInterpolant() : null;

/** The state the scene hands a living Gunner each frame. rel: the move-vs-aim angle (flintlockLogic moveRel), snap:
 *  the server's `spawn` event (FD4). */
export type GunnerFrame = { x: number; y: number; z: number; a: number; speed: number; rel?: number; air: boolean;
  input: boolean; cranking: boolean; shield: boolean; shieldLeft: number; snap?: boolean };

/** One Gunner on the field: the skinned body (shared geometry, one of the four materials), clips, the gun. */
export class Gunner {
  readonly root = new THREE.Group(); // in the metres group
  private mixer: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>(); // every clip's action, made once here (J9)
  private base = new Map<string, string>(); // clip -> its base clip, for the gun ("jump_air@legs" -> "jump_air")
  private body = ""; // the full-body (or legs) clip, or a move set ("run", "walk@legs": its four loops, LegBlend)
  private upper: string | null = null; // the upper-body overlay (hit or attack in the air, attack while moving), if any
  private mesh: THREE.SkinnedMesh[] = [];
  private gun: LongGun;
  private hitUntil = 0;
  private attackUntil = 0;
  private fresh: "hit" | "attack" | null = null; // a pulse to restart on the next frame
  private jump: JumpAnim;
  private pick: ClipPick = { body: "idle", upper: null, scale: 1, fade: FADE };
  private clipState: ClipState = { dead: false, hit: false, attack: false, jump: "ground", speed: 0, cranking: false };
  private gunClip = { name: "", time: 0, duration: 0 };
  private cloak: CloakHang; // the cloak hangs and sways in the clips that leave it rigid (flintlockCloak.ts)
  private chestBind: THREE.Quaternion[] = []; // Spine, Spine1, Spine2 at bind (a loop with no track for one)
  private chest = new THREE.Quaternion(); // the legs' chest on the pelvis (Hips -> Spine2), for the cloak's pin
  private upperActs: THREE.AnimationAction[] = []; // the upper-body layer (attack, hit): its weight pins the cloak
  private bodyActs: THREE.AnimationAction[] = []; // every body (not @upper) action, and whether its clip leaves the cloak rigid
  private bodyRigid: boolean[] = [];
  // 89006b01 directional legs: the four loops of each move set (full body and @legs), one shared phase (AD5, FW1)
  private sets = new Map<string, Loop[]>(); // "run" | "walk" | "run@legs" | "walk@legs" -> its loops
  private loops: Loop[] = [];
  private legs = new LegBlend();
  private moveSet: MoveSet = "run";
  private rel = 0;
  private speed = 0;
  private durOf: (name: string) => number;
  // d09785f7 bodies: seconds since the fall began; held = the die clip is over and the pose is final (FD5)
  private deadT = 0;
  private held = false;
  private dieLen: number;
  private muzzleDue = false; // a shot this frame: the flash leaves the gun once the frame's pose is in (AD8)
  /** Where the last muzzle flash left (metres, the Gunners' group) and a count of flashes, for the ball's launch. */
  readonly muzzleAt = new THREE.Vector3();
  flashes = 0;
  private hands: [THREE.Object3D, THREE.Object3D][] = []; // [bone, its stand-in in the metres group] (AD8)
  dead = false;
  seen = 0;

  constructor(private art: GunnerArt, readonly team: number, world: THREE.Object3D) {
    const body = SkeletonUtils.clone(art.body);
    body.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) { m.material = art.mats[team][0]; m.frustumCulled = false; this.mesh.push(m); }
    });
    this.root.add(body);
    world.add(this.root);
    this.mixer = new THREE.AnimationMixer(body);
    for (const [name, c] of art.clips) {
      const a = this.mixer.clipAction(c);
      if (ONCE.has(baseClip(name))) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.acts.set(name, a);
      this.base.set(name, baseClip(name));
      if (!name.endsWith(UPPER)) { this.bodyActs.push(a); this.bodyRigid.push(rigidCloak(c)); } else this.upperActs.push(a);
    }
    for (const set of ["run", "walk"] as MoveSet[]) for (const v of ["", LEGS]) {
      const loops: Loop[] = [];
      DIR_CLIPS[set].forEach((n, dir) => {
        const act = this.acts.get(n + v);
        const full = art.clips.get(n);
        const chest = CHEST.map((b) => interp(full?.tracks.find((t) => t.name.replace(/^.*mixamorig:?/, "") === `${b}.quaternion`)));
        if (act) loops.push({ name: n, dir, dur: act.getClip().duration, act, chest });
      });
      if (loops.length) { this.sets.set(set + v, loops); this.loops.push(...loops); }
    }
    this.dieLen = art.clips.get("die")?.duration ?? 0;
    this.durOf = (name) => art.clips.get(name)?.duration ?? 0;
    this.jump = new JumpAnim(art.clips.get("jump_up")?.duration ?? 0.13, art.clips.get("jump_land")?.duration ?? 0.27);
    const names = new Map<string, THREE.Object3D>();
    body.traverse((o) => { if (o.name.startsWith("mixamorig")) names.set(o.name.replace(/^mixamorig:?/, ""), o); });
    this.cloak = new CloakHang(this.root, (n) => names.get(n) ?? null);
    this.chestBind = CHEST.map((b) => names.get(b)?.quaternion.clone() ?? new THREE.Quaternion());
    // AD8: longGuns.ts reads bone positions from matrixWorld, which here includes the metres group's scale (world
    // units), while the gun and its muzzle FX live inside that group (metres). It gets stand-ins for the bones it reads
    // (hands, Hips), set to the bones' positions in the group's frame every frame, so the gun sits in the animated
    // hands and the flash leaves its muzzle (before: 41x off, out of view).
    const proxy = (n: string) => {
      const b = names.get(n);
      if (!b) return null;
      const p = new THREE.Object3D();
      this.hands.push([b, p]);
      return p;
    };
    this.gun = new LongGun({ bone: proxy, world: () => this.root.parent, crowd: true,
      ground: () => this.root.position.y, facing: () => _face.set(0, 0, 1).applyQuaternion(this.root.quaternion) });
    this.apply(this.pick, false);
    this.mixer.update(FADE + 0.05);
    this.root.updateMatrixWorld(true);
    this.syncHands();
    this.gun.calibrate();
    this.gun.setGun(art.gun);
  }

  /** The clips this frame (pickClips' result) onto the mixer: cross-fade the body (a move set fades its four loops
   *  together), fade the upper-body overlay. snap: no fades at all (a respawn, a body first seen dead: FD4, AD7). */
  private apply(p: ClipPick, snap: boolean) {
    if (p.body !== this.body) {
      const nextSet = this.sets.get(p.body), next = nextSet ? null : this.acts.get(p.body) ?? this.acts.get("idle");
      if (nextSet || next) {
        const fade = snap ? 0 : fadeFor(this.body, p.body);
        const prevSet = this.sets.get(this.body), prev = prevSet ? null : this.acts.get(this.body);
        if (prevSet) for (const l of prevSet) end(l.act, fade);
        else if (prev) end(prev, fade);
        if (nextSet) for (const l of nextSet) start(l.act, fade);
        else if (next) {
          next.reset();
          if (prev && this.base.get(this.body) === this.base.get(p.body)) next.time = prev.time; // same clip, other layer
          start(next, fade, false);
        }
      }
      this.body = p.body;
    }
    if (!this.sets.has(this.body)) { const nb = this.acts.get(this.body); if (nb) nb.timeScale = p.scale; }
    if (p.upper !== this.upper) {
      if (this.upper) { const u = this.acts.get(this.upper); if (u) end(u, snap ? 0 : FADE); }
      if (p.upper) { const u = this.acts.get(p.upper); if (u) start(u, snap ? 0 : FADE); }
      this.upper = p.upper;
    }
    if (this.fresh) { // a new shot or hit while its clip already plays: start it over, keeping the fade
      const a = this.acts.get(this.upper ?? this.body);
      if (a && this.base.get(this.upper ?? this.body) === this.fresh) { a.paused = false; a.enabled = true; a.time = 0; }
      this.fresh = null;
    }
  }

  /** A one-shot clip (attack on a shot, hit on damage): full body when standing, upper body only in the air or while
   *  moving (A5, 89006b01). */
  pulse(name: "attack" | "hit", now: number) {
    if (this.dead) return;
    const a = this.acts.get(name);
    if (!a) return;
    const until = now + Math.min(a.getClip().duration, name === "attack" ? 0.45 : 0.35) * 1000;
    if (name === "hit") this.hitUntil = until; else this.attackUntil = until;
    this.fresh = name;
  }

  /** A shot: muzzle flash, pellets and smoke leave the gun's muzzle anchor in this frame's pose, after the mixer has
   *  run (the legs' stride and the attack's first frame included: AD8). The shared pool: no lights, no new objects. */
  muzzle() { if (!this.dead && this.root.visible) this.muzzleDue = true; }

  /** Shows or hides the Gunner: its body and its gun together (the gun is an instance beside the body, not under it).
   *  The only place that does. A shot still waiting for its flash is dropped when it goes out of sight (FG2). */
  show(on: boolean) {
    if (on === this.root.visible) return;
    this.root.visible = on;
    this.gun.setVisible(on);
    if (!on) this.muzzleDue = false;
  }

  private flash() {
    const t = this.gun.template;
    const w = this.root.parent;
    if (!t || !w || this.gun.dropped) return;
    const at = this.muzzleAt.copy(t.anchors.muzzle).applyQuaternion(this.gun.quaternion).add(this.gun.position);
    const dir = _dir.set(0, 0, 1).applyQuaternion(_q.copy(this.gun.quaternion));
    muzzleFx(w).emit(t.fire, at, dir);
    this.flashes++;
  }

  private place(s: { x: number; y: number; z: number; a: number }) {
    this.root.position.set(s.x / UNITS_PER_M, s.z / UNITS_PER_M, s.y / UNITS_PER_M);
    this.root.rotation.y = Math.PI / 2 - s.a; // the model faces +Z; world angle 0 = +x
  }

  /** Per frame: place (metres), pick the clips from what the server says the player does, step the mixer and gun. */
  update(now: number, dt: number, s: GunnerFrame) {
    this.place(s);
    const flicker = s.shield && s.shieldLeft < 0.6 && Math.floor(now / 100) % 2 === 0;
    const mat = this.art.mats[this.team][s.shield && !flicker ? 1 : 0];
    for (const m of this.mesh) if (m.material !== mat) m.material = mat;
    const snap = this.dead || !!s.snap; // FD4: a respawn starts on its spot and its clip, nothing blends in from before
    if (snap) this.revive();
    // the jump clips follow jz (hips height comes only from the root's lift, A2)
    const jump = this.jump.step(dt, s.air, s.input); // A4: move input, not the jump's own carry
    const c = this.clipState;
    c.dead = false; c.hit = now < this.hitUntil; c.attack = now < this.attackUntil; c.jump = jump;
    c.speed = s.speed; c.cranking = s.cranking;
    this.speed = s.speed; this.rel = s.rel ?? 0; this.moveSet = s.cranking ? "walk" : "run";
    this.apply(pickClips(c, this.pick), snap);
    this.step(dt);
  }

  /** Up again (respawn) or a spawn event: every clip stops, the next pick starts at full weight. */
  private revive() {
    this.dead = this.held = false;
    this.deadT = 0;
    this.hitUntil = this.attackUntil = 0;
    this.fresh = null;
    this.muzzleDue = false;
    this.mixer.stopAllAction();
    this.body = "";
    this.upper = null;
    this.jump.reset();
    this.legs.reset();
  }

  /** A body (`dead: 1` in the view, d09785f7): lies where it fell until the respawn. A Gunner seen falling plays `die`
   *  once; `instant` (first seen already dead) shows the final lying frame with the gun flat beside it, no replayed
   *  fall (AD7). Once the pose is final the body never moves, sinks or tilts. */
  lie(dt: number, s: { x: number; y: number; z: number; a: number }, instant: boolean) {
    // back in sight as a body somewhere else: it respawned and died again unseen. A new body, not the old one (whose
    // dropped gun would stay behind)
    if (instant && this.dead && Math.hypot(s.x / UNITS_PER_M - this.root.position.x, s.y / UNITS_PER_M - this.root.position.z) > 0.1) {
      this.revive();
      this.gun.update(0, null); // the gun off the ground, back in the hand
    }
    if (!this.dead) { this.place(s); this.die(instant); }
    else if (!this.held) this.place(s);
    this.step(dt);
  }

  die(instant = false) {
    if (this.dead) return;
    this.dead = true;
    this.deadT = 0;
    this.hitUntil = this.attackUntil = 0;
    this.fresh = null;
    this.muzzleDue = false;
    this.jump.reset();
    const c = this.clipState;
    c.dead = true; c.hit = c.attack = false; c.jump = "ground"; c.speed = 0;
    if (!instant) { this.apply(pickClips(c, this.pick), false); return; }
    this.mixer.stopAllAction();
    this.body = "";
    this.upper = null;
    this.apply(pickClips(c, this.pick), true);
    const d = this.acts.get("die");
    if (d) d.time = this.dieLen;
    this.cloak.restore();
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
    this.hang(0);
    this.syncHands();
    const g = this.gunClip;
    g.name = "die"; g.time = this.dieLen; g.duration = this.dieLen;
    this.gun.update(0, g, true); // leaves the hand where it lies
    this.gun.update(1, g, true); // and is already flat on the floor (the drop takes <= 0.66 s)
    this.held = true;
  }

  /** The mixer, cloak and gun for one frame. A body's pose is final once `die` has played (FD5): nothing runs. */
  step(dt: number) {
    if (this.held) return;
    const set = this.sets.get(this.body);
    if (set) this.legs.step(dt, this.moveSet, this.rel, this.speed, this.durOf);
    const w = this.legs.w;
    for (const l of this.loops) { // the loops on (or fading out): their share and their time on the shared phase
      if (!l.act.enabled || !l.act.isScheduled()) continue;
      l.act.weight = w[l.dir];
      l.act.timeScale = 0;
      l.act.time = this.legs.time(l.name, l.dur);
    }
    this.cloak.restore();
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    this.hang(dt);
    const key = this.upper ?? this.body, a = this.acts.get(key);
    if (a) { const c = this.gunClip; c.name = this.base.get(key) ?? key; c.time = a.time; c.duration = a.getClip().duration; }
    this.syncHands();
    this.gun.update(dt, a ? this.gunClip : null, this.dead);
    if (this.muzzleDue) { this.muzzleDue = false; this.flash(); }
    if (this.dead && (this.deadT += dt) >= this.dieLen + FADE) this.held = true;
  }

  /** The gun's bone stand-ins onto the bones, in the frame of the group the gun lives in (no allocation). */
  private syncHands() {
    const w = this.root.parent;
    if (!w) return;
    _inv.copy(w.matrixWorld).invert();
    for (const [b, p] of this.hands) { p.position.setFromMatrixPosition(b.matrixWorld).applyMatrix4(_inv); p.updateMatrixWorld(); }
  }

  /** The rigid-cloak clips' share of the body pose (weights of running body actions) and the upper layer's weight (the
   *  cloak's pin off the aiming chest), then the hang (no allocation). */
  private hang(dt: number) {
    let rigid = 0, all = 0;
    for (let i = 0; i < this.bodyActs.length; i++) {
      const a = this.bodyActs[i];
      if (!a.enabled || !a.isScheduled()) continue;
      const w = a.getEffectiveWeight();
      all += w;
      if (this.bodyRigid[i]) rigid += w;
    }
    let upper = 0;
    for (const a of this.upperActs) if (a.enabled && a.isScheduled()) upper += a.getEffectiveWeight();
    const b = this.acts.get(this.body), d = b ? b.getClip().duration : 0;
    this.cloak.apply(all > 0 ? rigid / all : 0, dt, GAIT[this.base.get(this.body) ?? ""] ?? null, b && d > 0 ? (b.time % d) / d : 0,
      Math.min(1, upper), upper > 1e-3 ? this.legsChest() : null);
  }

  /** The chest the legs' loops would give (Hips -> Spine2: their full clips' spine tracks at each loop's time, blended
   *  by weight), or null when no loop runs (no allocation). */
  private legsChest(): THREE.Quaternion | null {
    let acc = 0;
    for (const l of this.loops) {
      const a = l.act;
      if (!a.enabled || !a.isScheduled()) continue;
      const w = a.getEffectiveWeight();
      if (w <= 1e-4) continue;
      _cq.identity();
      for (let i = 0; i < CHEST.length; i++) {
        const ip = l.chest[i];
        if (ip) { const v = ip.evaluate(a.time); _cq2.set(v[0], v[1], v[2], v[3]); } else _cq2.copy(this.chestBind[i]);
        _cq.multiply(_cq2);
      }
      acc += w;
      if (acc === w) this.chest.copy(_cq); else this.chest.slerp(_cq, w / acc);
    }
    return acc > 0 ? this.chest : null;
  }

  /** True while the body's pose is final and nothing runs for it (FD5; tests). */
  get still() { return this.held; }

  dispose() {
    this.gun.dispose();
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}

/** Fade an action in (or start it at full weight when fade is 0). `reset`: from the clip's start. */
function start(a: THREE.AnimationAction, fade: number, reset = true) {
  if (reset) a.reset();
  else a.stopFading();
  a.enabled = true;
  if (fade > 0) a.fadeIn(fade);
  a.play();
}

/** Fade an action out (or stop it at once when fade is 0). */
function end(a: THREE.AnimationAction, fade: number) {
  if (fade > 0) a.fadeOut(fade); else a.stop();
}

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
import { DERIVED, FADE, JumpAnim, UPPER, baseClip, fadeFor, pickClips, upperTrack, type ClipPick, type ClipState } from "./flintlockAnim";

export const UNITS_PER_M = 41; // the Gunner is 1.79 m: 74 world units, the server's BODY_H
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
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _dir = new THREE.Vector3(), _face = new THREE.Vector3();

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

/** One Gunner on the field: the skinned body (shared geometry, one of the four materials), clips, the gun. */
export class Gunner {
  readonly root = new THREE.Group(); // in the metres group
  private mixer: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>(); // every clip's action, made once here (J9)
  private base = new Map<string, string>(); // clip -> its base clip, for the gun ("jump_air@legs" -> "jump_air")
  private body = ""; // the full-body (or legs) clip
  private upper: string | null = null; // the upper-body overlay in the air (hit or attack), if any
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
  private bodyActs: THREE.AnimationAction[] = []; // every body (not @upper) action, and whether its clip leaves the cloak rigid
  private bodyRigid: boolean[] = [];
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
      if (!name.endsWith(UPPER)) { this.bodyActs.push(a); this.bodyRigid.push(rigidCloak(c)); }
    }
    this.jump = new JumpAnim(art.clips.get("jump_up")?.duration ?? 0.13, art.clips.get("jump_land")?.duration ?? 0.27);
    const names = new Map<string, THREE.Object3D>();
    body.traverse((o) => { if (o.name.startsWith("mixamorig")) names.set(o.name.replace(/^mixamorig:?/, ""), o); });
    this.cloak = new CloakHang(this.root, (n) => names.get(n) ?? null);
    this.gun = new LongGun({ bone: (n) => names.get(n) ?? null, world: () => this.root.parent, crowd: true,
      ground: () => this.root.position.y, facing: () => _face.set(0, 0, 1).applyQuaternion(this.root.quaternion) });
    this.apply(this.pick);
    this.mixer.update(FADE + 0.05);
    this.root.updateMatrixWorld(true);
    this.gun.calibrate();
    this.gun.setGun(art.gun);
  }

  /** The clips this frame (pickClips' result) onto the mixer: cross-fade the body, fade the upper-body overlay. */
  private apply(p: ClipPick) {
    if (p.body !== this.body) {
      const next = this.acts.get(p.body) ?? this.acts.get("idle");
      if (next) {
        const prev = this.acts.get(this.body);
        const fade = fadeFor(this.body, p.body);
        prev?.fadeOut(fade);
        next.reset();
        if (prev && this.base.get(this.body) === this.base.get(p.body)) next.time = prev.time; // same clip, other layer
        next.fadeIn(fade).play();
      }
      this.body = p.body;
    }
    const nb = this.acts.get(this.body);
    if (nb) nb.timeScale = p.scale;
    if (p.upper !== this.upper) {
      if (this.upper) this.acts.get(this.upper)?.fadeOut(FADE);
      if (p.upper) this.acts.get(p.upper)?.reset().fadeIn(FADE).play();
      this.upper = p.upper;
    }
    if (this.fresh) { // a new shot or hit while its clip already plays: start it over, keeping the fade
      const a = this.acts.get(this.upper ?? this.body);
      if (a && this.base.get(this.upper ?? this.body) === this.fresh) { a.paused = false; a.enabled = true; a.time = 0; }
      this.fresh = null;
    }
  }

  /** A one-shot clip (attack on a shot, hit on damage): full body on the ground, upper body only in the air (A5). */
  pulse(name: "attack" | "hit", now: number) {
    if (this.dead) return;
    const a = this.acts.get(name);
    if (!a) return;
    const until = now + Math.min(a.getClip().duration, name === "attack" ? 0.45 : 0.35) * 1000;
    if (name === "hit") this.hitUntil = until; else this.attackUntil = until;
    this.fresh = name;
  }

  /** Muzzle flash, pellets and smoke at the gun's muzzle (the shared pool: no lights, no new objects). */
  muzzle() {
    const t = this.gun.template;
    const w = this.root.parent;
    if (!t || !w || this.gun.dropped) return;
    const at = _v.copy(t.anchors.muzzle).applyQuaternion(this.gun.quaternion).add(this.gun.position);
    const dir = _dir.set(0, 0, 1).applyQuaternion(_q.copy(this.gun.quaternion));
    muzzleFx(w).emit(t.fire, at, dir);
  }

  /** Per frame: place (metres), pick the clips from what the server says the player does, step the mixer and gun. */
  update(now: number, dt: number, s: { x: number; y: number; z: number; a: number; speed: number; air: boolean;
    input: boolean; cranking: boolean; shield: boolean; shieldLeft: number }) {
    this.root.position.set(s.x / UNITS_PER_M, s.z / UNITS_PER_M, s.y / UNITS_PER_M);
    this.root.rotation.y = Math.PI / 2 - s.a; // the model faces +Z; world angle 0 = +x
    const flicker = s.shield && s.shieldLeft < 0.6 && Math.floor(now / 100) % 2 === 0;
    const mat = this.art.mats[this.team][s.shield && !flicker ? 1 : 0];
    for (const m of this.mesh) if (m.material !== mat) m.material = mat;
    if (this.dead) this.dead = false; // seen alive again: respawned
    // the jump clips follow jz (hips height comes only from the root's lift, A2)
    const jump = this.jump.step(dt, s.air, s.input); // A4: move input, not the jump's own carry
    const c = this.clipState;
    c.dead = false; c.hit = now < this.hitUntil; c.attack = now < this.attackUntil; c.jump = jump;
    c.speed = s.speed; c.cranking = s.cranking;
    this.apply(pickClips(c, this.pick));
    this.step(dt);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.hitUntil = this.attackUntil = 0;
    this.fresh = null;
    this.jump.reset();
    const c = this.clipState;
    c.dead = true; c.hit = c.attack = false; c.jump = "ground"; c.speed = 0;
    this.apply(pickClips(c, this.pick));
  }

  /** While dead (not in the server's view any more): the body lies, the gun drops and settles. */
  step(dt: number) {
    this.cloak.restore();
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    this.hang(dt);
    const key = this.upper ?? this.body, a = this.acts.get(key);
    if (a) { const c = this.gunClip; c.name = this.base.get(key) ?? key; c.time = a.time; c.duration = a.getClip().duration; }
    this.gun.update(dt, a ? this.gunClip : null, this.dead);
  }

  /** The rigid-cloak clips' share of the body pose (weights of running body actions), then the hang (no allocation). */
  private hang(dt: number) {
    let rigid = 0, all = 0;
    for (let i = 0; i < this.bodyActs.length; i++) {
      const a = this.bodyActs[i];
      if (!a.enabled || !a.isScheduled()) continue;
      const w = a.getEffectiveWeight();
      all += w;
      if (this.bodyRigid[i]) rigid += w;
    }
    const b = this.acts.get(this.body), d = b ? b.getClip().duration : 0;
    this.cloak.apply(all > 0 ? rigid / all : 0, dt, GAIT[this.base.get(this.body) ?? ""] ?? null, b && d > 0 ? (b.time % d) / d : 0);
  }

  dispose() {
    this.gun.dispose();
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}

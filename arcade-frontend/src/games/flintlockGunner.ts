// Flintlock Flags' Gunners: the plan-18 Gunner (game LOD) with its blunderbuss held by the shared longGuns.ts, dyed
// in the team colour through the art image's mask (docs/art/flintlock-flags.md "Team colour", "Gunner in motion").
// longGuns.ts works in metres; the scene in world units. All Gunners and their guns live in one group scaled to
// UNITS_PER_M, so the shared code stays byte-identical and the conversion is here only (docs/tech C6).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { LongGun, loadGun, muzzleFx, type GunTemplate } from "../art/longGuns";
import { withTimeout } from "./flintlockLogic";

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
    return { body: g.scene, clips: new Map(g.animations.map((c) => [c.name, c])), gun, mats: gunnerMaterials(baseMat, mask) };
  })(), LOAD_TIMEOUT_MS, "Gunner art");
  artPromise.catch(() => { artPromise = null; }); // a later match may retry
  return artPromise;
}

const ONCE = new Set(["die", "hit", "attack"]);
const FADE = 0.15;
const RUN_SPEED = 250;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

/** One Gunner on the field: the skinned body (shared geometry, one of the four materials), clips, the gun. */
export class Gunner {
  readonly root = new THREE.Group(); // in the metres group
  private mixer: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>();
  private clip = "";
  private mesh: THREE.SkinnedMesh[] = [];
  private gun: LongGun;
  private once: { name: string; until: number } | null = null;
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
      if (ONCE.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.acts.set(name, a);
    }
    const names = new Map<string, THREE.Object3D>();
    body.traverse((o) => { if (o.name.startsWith("mixamorig")) names.set(o.name.replace(/^mixamorig:?/, ""), o); });
    this.gun = new LongGun({ bone: (n) => names.get(n) ?? null, world: () => this.root.parent, crowd: true,
      ground: () => this.root.position.y, facing: () => _v.set(0, 0, 1).applyQuaternion(this.root.quaternion).clone() });
    this.play("idle");
    this.mixer.update(FADE + 0.05);
    this.root.updateMatrixWorld(true);
    this.gun.calibrate();
    this.gun.setGun(art.gun);
  }

  private play(name: string, timeScale = 1) {
    const next = this.acts.get(name) ?? this.acts.get("idle");
    if (!next) return;
    next.timeScale = timeScale;
    if (this.clip === name) return;
    this.acts.get(this.clip)?.fadeOut(FADE);
    next.reset().fadeIn(FADE).play();
    this.clip = name;
  }

  /** A one-shot clip (attack on a shot, hit on damage), squeezed into `seconds` if given. */
  pulse(name: "attack" | "hit", now: number) {
    if (this.dead || this.once?.name === "attack" && name === "hit") return;
    const a = this.acts.get(name);
    if (!a) return;
    this.once = { name, until: now + Math.min(a.getClip().duration, name === "attack" ? 0.45 : 0.35) * 1000 };
    this.play(name, 1);
    a.reset().play();
  }

  /** Muzzle flash, pellets and smoke at the gun's muzzle (the shared pool: no lights, no new objects). */
  muzzle() {
    const t = this.gun.template;
    const w = this.root.parent;
    if (!t || !w || this.gun.dropped) return;
    const at = _v.copy(t.anchors.muzzle).applyQuaternion(this.gun.quaternion).add(this.gun.position);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(_q.copy(this.gun.quaternion));
    muzzleFx(w).emit(t.fire, at, dir);
  }

  /** Per frame: place (metres), pick the clip from what the server says the player does, step the mixer and gun. */
  update(now: number, dt: number, s: { x: number; y: number; z: number; a: number; speed: number; air: boolean;
    cranking: boolean; shield: boolean; shieldLeft: number }) {
    this.root.position.set(s.x / UNITS_PER_M, s.z / UNITS_PER_M, s.y / UNITS_PER_M);
    this.root.rotation.y = Math.PI / 2 - s.a; // the model faces +Z; world angle 0 = +x
    const flicker = s.shield && s.shieldLeft < 0.6 && Math.floor(now / 100) % 2 === 0;
    const mat = this.art.mats[this.team][s.shield && !flicker ? 1 : 0];
    for (const m of this.mesh) if (m.material !== mat) m.material = mat;
    if (this.dead) this.dead = false; // seen alive again: respawned
    if (this.once && now >= this.once.until) this.once = null;
    // in the air (a jump): hold the run frame until the jump clips land (plan step 5; A1, temporary); hips height comes
    // only from the root's lift (A2)
    if (s.air) { if (!this.once) this.play("run", 0); }
    else if (this.once) { /* the one-shot plays out */ }
    else if (s.speed > 20) {
      if (s.cranking) this.play("walk", Math.min(1.4, s.speed / (RUN_SPEED * 0.5)));
      else this.play("run", Math.min(1.4, s.speed / RUN_SPEED));
    } else this.play("aim");
    this.step(dt);
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.once = null;
    this.play("die");
  }

  /** While dead (not in the server's view any more): the body lies, the gun drops and settles. */
  step(dt: number) {
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    const a = this.acts.get(this.clip);
    this.gun.update(dt, a ? { name: this.clip, time: a.time, duration: a.getClip().duration } : null, this.dead);
  }

  dispose() {
    this.gun.dispose();
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}

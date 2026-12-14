// Castle Squabble's Catapult Wagons in the units' three.js scene (castleUnits.ts), drawn from the Kenney Castle Kit
// siege-catapult (CC0) in the castle style: the buildings' stone material (stoneShader.ts: matte grey, real grain), a
// kit flag as its banner in its side's colour. A vehicle is animated by moving its rigid parts in code
// (catapultWagonLogic.ts has the sums): wheels roll at the speed it moves, the arm throws a boulder that lobs onto the
// target, a hit shakes it, and destroyed it breaks apart and the wreck lies there, then fades.
// P7 (docs/arcade/castle-squabble.md "Performance"): each wagon keeps its node tree (the parts' poses), but no mesh of it
// is drawn. Battle LOD (OW13, CTO 623635e1; docs/art/castle-squabble.md step 10): the whole kit wagon (frame, arm, four
// wheels, boulder, banner) is ONE geometry, each vertex in its part's own space with its part index (aPart), drawn as
// one InstancedMesh for all wagons and boulders in flight: an instance's part matrices (WAGON_SLOTS mat4s) sit in a
// float texture row and the vertex shader moves each part by its own (wheels roll, the arm throws, the banner swings,
// a wreck breaks apart). One draw for every wagon (the wheels' spin blur is an effect: its own draw). Boulders in
// flight come from a fixed pool (an instance with only the boulder shown); a wrecked wagon's node tree is reused.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadRock, paintAttr, stone } from "./stoneShader";
import { GRAIN_UNITS } from "./castleBuildingsLogic";
import {
  BLUR, COOLDOWN, FixedPool, WAGON_FIT, WAGON_PARTS, fitBox, fitMask, KIT, KIT_GROUND, SHOTS_PER_WAGON, THROW, WAGON_FILE, WAGON_LENGTH, WAGON_NODES, WAGON_RIG, WAGON_SCALE, stretched, WRECK, armAngle,
  bannerSwing, blurWeight, bob, clipOf, flightTime, jolt, lob, marchK, released, shake, wheelSpin, wreck, wreckOpacity, type WagonClip, type WagonPart,
} from "./catapultWagonLogic";

export type WagonDraw = { id: number; x: number; z: number; heading: number; speed: number; attacking: boolean;
  /** 0..1; a drop starts the hit shake */
  hp?: number;
  /** its side's colour (CSS) for the banner */
  color?: string;
  /** drawn this much bigger (Castle Squabble levels: castleUnitTier.ts levelScale) */
  scale?: number;
  /** its level's tier 0-3 (castleUnitTier.ts): iron, brass, gilt fittings */
  tier?: number };

type Wagon = {
  root: THREE.Group; shaker: THREE.Group; parts: Record<WagonPart, THREE.Object3D>; rest: Map<THREE.Object3D, THREE.Vector3>;
  /** the parts' rotations as made (a reused wagon starts from them) */
  restRot: Map<THREE.Object3D, THREE.Euler>;
  /** its meshes (never drawn themselves: their world matrices go into the batches) */
  meshes: THREE.Mesh[]; dist: number; throwT: number | null; lastThrow: number; hitT: number | null; hp: number;
  dying: number | null; color: string; x: number; z: number; id: number;
  /** its level's tier 0-3: its fittings (fitMask) */
  tier: number;
  /** a spin-blur disc on each side of each wheel (not drawn themselves: their matrices go into the blur batch) */
  discs: THREE.Object3D[];
  /** the spin blur's weight now (0..1) */
  blur: number;
};
type Shot = { mesh: THREE.Object3D; x: number; z: number; x2: number; z2: number; t: number; dur: number; color: THREE.Color };

/** Every wagon and boulder: one InstancedMesh (the merged kit wagon) with per-instance side colour, fade and tier, and
 *  the instances' part matrices in `parts` (row = instance, WAGON_SLOTS x 4 texels = the slots' mat4 columns). */
type Batch = { mesh: THREE.InstancedMesh; player: THREE.InstancedBufferAttribute; fade: THREE.InstancedBufferAttribute;
  tier: THREE.InstancedBufferAttribute; parts: THREE.DataTexture; n: number };

/** The merged wagon's part slots: the WAGON_PARTS, then the frame's own node (shaker: kit meshes under no part). */
export const WAGON_SLOTS = [...WAGON_PARTS, "frame"] as const;
const FRAME_SLOT = WAGON_SLOTS.length - 1, BOULDER_SLOT = WAGON_PARTS.indexOf("boulder");

/** The banner's cloth along the wagon's length, over the frame (broadside to the camera when it marches east/west). */
const BANNER_YAW = -Math.PI / 2;
const BASE = () => (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");

export class WagonFleet {
  readonly group = new THREE.Group();
  ready = false;
  private kit: { wagon: THREE.Object3D; rock: THREE.Object3D; flag: THREE.Object3D } | null = null;
  private grain: THREE.Texture | null = null;
  private batch: Batch | null = null;
  private colors = new Map<string, THREE.Color>();
  private live = new Map<number, Wagon>();
  private dead: Wagon[] = [];
  private spare: Wagon[] = [];
  private shots: Shot[] = [];
  private shotPool: FixedPool<Shot> | null = null;
  private seen = new Map<number, number>();
  private frame = 0;
  private clock = 0;
  /** The wheels' spin-blur discs, all wagons: one instanced draw (BLUR), alpha per instance. */
  private blurBatch: { mesh: THREE.InstancedMesh; alpha: THREE.InstancedBufferAttribute; n: number } | null = null;

  constructor(private readonly cap = 60) {}

  async load(): Promise<void> {
    const loader = new GLTFLoader(), b = BASE();
    const [wagon, rock, flag, grain] = await Promise.all([
      loader.loadAsync(`${b}models/castle/${WAGON_FILE}.glb`), loader.loadAsync(`${b}models/castle/rocks-small.glb`),
      loader.loadAsync(`${b}models/castle/flag.glb`), loadRock().catch(() => null)]);
    this.kit = { wagon: wagon.scene, rock: rock.scene, flag: flag.scene };
    this.grain = grain;
    // the kit's meshes get their paint attribute once (frame, arm, wheels and rocks never painted; the flag is)
    const mark = (o: THREE.Object3D, painted: boolean) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) paintAttr(m.geometry, painted); });
    mark(wagon.scene, false); mark(rock.scene, false); mark(flag.scene, true);
    const material = this.instancedStone(true);
    // one geometry for the whole wagon (mergeWagon), one instance per wagon and per boulder in flight
    const proto = this.make("#ffffff");
    const g = mergeWagon(proto.root, proto.parts, proto.shaker);
    const size = this.cap * (1 + SHOTS_PER_WAGON);
    const player = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(size), 1);
    const tier = new THREE.InstancedBufferAttribute(new Float32Array(size), 1);
    player.setUsage(THREE.DynamicDrawUsage); fade.setUsage(THREE.DynamicDrawUsage); tier.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aPlayer", player);
    g.setAttribute("aFade", fade);
    g.setAttribute("aTierW", tier);
    const parts = new THREE.DataTexture(new Float32Array(WAGON_SLOTS.length * 16 * size), WAGON_SLOTS.length * 4, size, THREE.RGBAFormat, THREE.FloatType);
    parts.needsUpdate = true;
    (material as THREE.Material & { userData: { parts?: THREE.DataTexture } }).userData.parts = parts;
    const mesh = new THREE.InstancedMesh(g, material, size);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // (identity: the part matrices carry each instance's place)
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.batch = { mesh, player, fade, tier, parts, n: 0 };
    this.group.add(mesh);
    this.spare.push(proto);
    this.blurBatch = blurDiscs(this.cap * 8);
    this.group.add(this.blurBatch.mesh);
    this.shotPool = new FixedPool<Shot>(this.cap * SHOTS_PER_WAGON, () => {
      const mesh = this.boulder();
      mesh.scale.multiplyScalar(WAGON_SCALE);
      return { mesh, x: 0, z: 0, x2: 0, z2: 0, t: 0, dur: 1, color: new THREE.Color() };
    });
    this.ready = true;
  }

  /** How many boulder objects were ever made (P7: a fixed pool, none per shot). */
  get bouldersMade() { return this.shotPool?.made ?? 0; }
  /** Draw calls for all wagons and boulders (one: the merged wagon) and the wheels' spin blur (an effect). */
  get batchCount() { return (this.batch ? 1 : 0) + (this.blurBatch ? 1 : 0); }
  /** The wheels' spin blur (an effect: perf counts its draw as fx, OW13). */
  get fxRoot(): THREE.Object3D | null { return this.blurBatch?.mesh ?? null; }
  /** The spin blur's weight on wagon `id` (review page, tests). */
  blurOf(id: number): number { return this.live.get(id)?.blur ?? 0; }
  /** A wagon's wheel spin (radians, review page and tests). */
  spinOf(id: number): number { return this.live.get(id)?.parts.wheel0.rotation.z ?? 0; }

  /** The stone look (stoneShader.ts) on instances: world grain through the instance matrix, the banner's colour and the
   *  wreck's fade per instance (a dissolve: the batches stay opaque). */
  private instancedStone(merged = false): THREE.Material {
    // the kit's own colour (no tone-down): the wagons are seen under WAGON_RIG, the Menagerie's light (wagonLights)
    const base = this.kitMaterial().clone() as THREE.MeshStandardMaterial;
    base.color.setScalar(1);
    const st = stone(base, this.grain, 1 / GRAIN_UNITS, { value: new THREE.Color(1, 1, 1) });
    const inner = st.onBeforeCompile.bind(st);
    st.onBeforeCompile = (sh, r) => {
      inner(sh, r);
      // the varyings are declared and set on their own, not inside the stone patch's lines: without the grain texture
      // (loadRock failed) stone() adds no patch, and the fade's discard then read an undeclared vFadeC (verifier
      // 2026-12-12: "'vFadeC' : undeclared identifier", the wagons' program failed to compile)
      sh.uniforms.uFit = { value: WAGON_FIT.fitting.map((c) => new THREE.Color(c)) };
      sh.uniforms.uFitTip = { value: WAGON_FIT.tip.map((c) => new THREE.Color(c)) };
      sh.uniforms.uFitRivet = { value: WAGON_FIT.rivet.map((c) => new THREE.Color(c)) };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + (merged ? WAGON_PART_DECL : "") + "attribute vec3 aPlayer; attribute float aFade; attribute float aTierW; attribute float aFit; attribute vec4 aFitBox; attribute float aFitKind; varying vec3 vPlayerC; varying float vFadeC; varying float vTierW; varying float vFit; varying vec3 vFitP; varying vec4 vFitBox; varying float vFitKind;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlayerC = aPlayer; vFadeC = aFade; vTierW = aTierW; vFit = aFit; vFitP = " + (merged ? "aKitP" : "position") + "; vFitBox = aFitBox; vFitKind = aFitKind;")
        .replace("vGPos = (modelMatrix * vec4(transformed, 1.0)).xyz;", "vGPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;")
        .replace("vGNorm = normalize(mat3(modelMatrix) * objectNormal);", "vGNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);");
      if (merged) {
        // each part moved by its own matrix (the instance's row of the parts texture), normals with it
        sh.uniforms.uParts = { value: (st.userData as { parts?: THREE.Texture }).parts ?? null };
        sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nmat4 partM = wagonPart(int(aPart + 0.5));\nobjectNormal = mat3(partM) * objectNormal;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = (partM * vec4(transformed, 1.0)).xyz;");
      }
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vPlayerC; varying float vFadeC; varying float vTierW; varying float vFit; varying vec3 vFitP; varying vec4 vFitBox; varying float vFitKind; uniform vec3 uFit[4]; uniform vec3 uFitTip[4]; uniform vec3 uFitRivet[4];")
        // the level's fittings (castleUnitTier.ts tiers; fitMask): iron, then brass, then a gilt tip; the grain kept as detail
        .replace("#include <emissivemap_fragment>", `float fitV = vFit;
if (vFitKind > 1.5) { // the arm: finial, two bands (fitBox)
  float f = (vFitP.x - vFitBox.x) / vFitBox.y;
  fitV = f < 0.2 ? 1.0 : ((f > 0.42 && f < 0.5) || (f > 0.72 && f < 0.8)) ? 0.5 : 0.0;
} else if (vFitKind > 0.5) { // the frame's corner plates
  float fx = abs(vFitP.x - vFitBox.x) / vFitBox.z, fz = abs(vFitP.z - vFitBox.y) / vFitBox.w;
  fitV = fx > 0.86 && fz > 0.7 ? 1.0 : 0.0;
}
if (vTierW > 0.5 && fitV > 0.25) {
  int ft = int(clamp(vTierW + 0.5, 0.0, 3.0));
  float fl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = (fitV > 0.75 ? uFitTip[ft] : uFit[ft]) * (0.6 + 0.4 * smoothstep(0.0, 0.4, fl));
  // the tyre's rivet row: 14 round heads round the wheel (it turns about z)
  if (vFitKind < 0.5 && vFit < 0.45) {
    float ra = atan(vFitP.y, vFitP.x) * 2.2282; // 14 / (2 pi)
    float rv = 1.0 - smoothstep(0.07, 0.12, abs(fract(ra) - 0.5));
    diffuseColor.rgb = mix(diffuseColor.rgb, uFitRivet[ft], rv);
  }
}
#include <emissivemap_fragment>`)
        .replace("vec3 paintC = uPlayer *", "vec3 paintC = vPlayerC *")
        .replace("#include <map_fragment>", `if (vFadeC < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFadeC) discard;
#include <map_fragment>`);
    };
    st.customProgramCacheKey = () => (merged ? "stone-paint-instanced-merged" : "stone-paint-instanced");
    return st;
  }

  private color(css: string): THREE.Color {
    let c = this.colors.get(css);
    if (!c) this.colors.set(css, (c = new THREE.Color(css)));
    return c;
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
    const s = this.shotPool?.take();
    if (!s) return; // (all boulders in the air: the arm still swings)
    s.x = w.x; s.z = w.z; s.x2 = x2; s.z2 = z2; s.t = -THROW.up * 0.8; s.dur = flightTime(d); s.color.copy(this.color(w.color));
    s.mesh.rotation.set(0, 0, 0);
    this.shots.push(s);
  }

  /** Wagon `id` was destroyed: it breaks apart where it stood. */
  kill(id: number) {
    const w = this.live.get(id);
    if (!w) return;
    this.live.delete(id);
    w.dying = 0;
    this.dead.push(w);
  }

  /** Which clip a wagon shows (review page, tests). */
  clip(id: number): WagonClip | null {
    const w = this.live.get(id) ?? this.dead.find((d) => d.id === id);
    return w ? clipOf({ dying: w.dying != null, hitT: w.hitT, throwT: w.throwT }) : null;
  }

  /** This frame's wagons. `view` (game units, grown by `pad`): only wagons on it are drawn (PERF-1: posing a wagon's
   *  node tree is the units' biggest CPU cost); the others still roll, throw and break, unseen. No view: all drawn. */
  update(list: WagonDraw[], dt: number, view?: { x0: number; y0: number; x1: number; y1: number }, pad = 0) {
    if (!this.kit) return;
    const seen = (x: number, z: number) => !view || (x >= view.x0 - pad && x <= view.x1 + pad && z >= view.y0 - pad && z <= view.y1 + pad);
    this.clock += dt;
    const f = ++this.frame;
    for (const d of list) {
      this.seen.set(d.id, f);
      let w = this.live.get(d.id);
      if (!w) {
        if (this.live.size + this.dead.length >= this.cap) continue;
        w = this.spare.pop() ?? this.make(d.color ?? "#ffffff");
        this.reset(w, d.color ?? "#ffffff");
        w.id = d.id;
        w.x = d.x; w.z = d.z; w.hp = d.hp ?? 1;
        w.root.rotation.y = -d.heading;
        this.live.set(d.id, w);
      }
      const moved = Math.hypot(d.x - w.x, d.z - w.z);
      w.dist += moved;
      w.x = d.x; w.z = d.z;
      w.root.position.set(d.x, 0, d.z);
      w.root.scale.setScalar(d.scale ?? 1);
      if (moved > 0.05) w.root.rotation.y = -d.heading;
      if (d.color && d.color !== w.color) w.color = d.color;
      w.tier = d.tier ?? 0;
      if (d.hp != null && d.hp < w.hp - 1e-4) w.hitT = 0;
      if (d.hp != null) w.hp = d.hp;
      // a fighting wagon throws every cooldown even if no shot event names it
      if (d.attacking && w.throwT == null && this.clock - w.lastThrow > COOLDOWN + 0.5) { w.throwT = 0; w.lastThrow = this.clock; }
      this.pose(w, dt, d.speed);
    }
    for (const [id, w] of this.live) if (this.seen.get(id) !== f) { this.seen.delete(id); this.kill(w.id); }
    if (this.batch) this.batch.n = 0;
    const bb = this.blurBatch;
    if (bb) bb.n = 0;
    for (const w of this.live.values()) {
      if (!seen(w.x, w.z)) continue;
      this.draw(w.root, w, this.color(w.color), 1, w.tier);
      if (bb && w.blur > 0.001) for (const d of w.discs) {
        if (bb.n >= bb.alpha.count) break;
        d.matrixWorld.toArray(bb.mesh.instanceMatrix.array as Float32Array, bb.n * 16);
        (bb.alpha.array as Float32Array)[bb.n++] = w.blur;
      }
    }
    if (bb) {
      bb.mesh.count = bb.n;
      if (bb.n) {
        bb.mesh.instanceMatrix.clearUpdateRanges(); bb.mesh.instanceMatrix.addUpdateRange(0, bb.n * 16); bb.mesh.instanceMatrix.needsUpdate = true;
        bb.alpha.clearUpdateRanges(); bb.alpha.addUpdateRange(0, bb.n); bb.alpha.needsUpdate = true;
      }
    }
    let k = 0;
    for (let i = 0; i < this.dead.length; i++) {
      const w = this.dead[i];
      w.dying! += dt;
      if (w.dying! > WRECK.fall + WRECK.lie + WRECK.fade) { this.spare.push(w); continue; }
      this.dead[k++] = w;
      this.poseWreck(w); // (always: the arm's fall builds on its last pose)
      if (!seen(w.x, w.z)) continue;
      this.draw(w.root, w, this.color(w.color), wreckOpacity(w.dying!), w.tier);
    }
    this.dead.length = k;
    k = 0;
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      s.t += dt;
      const p = s.t / s.dur;
      if (p >= 1) { this.shotPool!.free(s); continue; }
      this.shots[k++] = s;
      if (s.t <= 0) continue; // still in the cup
      const [x, y, z] = lob(s.x, s.z, s.x2, s.z2, p);
      s.mesh.position.set(x, y, z);
      s.mesh.rotation.x += dt * 6;
      this.draw(s.mesh, null, s.color, 1, 0);
    }
    this.shots.length = k;
    const b = this.batch;
    if (b) {
      b.mesh.count = b.n;
      if (b.n) {
        b.player.clearUpdateRanges(); b.player.addUpdateRange(0, b.n * 3); b.player.needsUpdate = true;
        b.fade.clearUpdateRanges(); b.fade.addUpdateRange(0, b.n); b.fade.needsUpdate = true;
        b.tier.clearUpdateRanges(); b.tier.addUpdateRange(0, b.n); b.tier.needsUpdate = true;
        liveRows(b.parts, b.n); // only the drawn rows go to the GPU (CTO 6d24f582 note)
      }
    }
  }

  /** A posed wagon (or, `w` null, a boulder in flight: `root` is the boulder) into the batch: one instance, its part
   *  matrices (a hidden part: scale 0) into its row of the parts texture. */
  private draw(root: THREE.Object3D, w: Wagon | null, color: THREE.Color, fade: number, tier: number) {
    const b = this.batch;
    if (!b || b.n >= b.mesh.instanceMatrix.count) return;
    root.updateMatrixWorld(true);
    const i = b.n++;
    const row = b.parts.image.data as Float32Array, at = i * WAGON_SLOTS.length * 16;
    for (let k = 0; k < WAGON_SLOTS.length; k++) {
      const o = !w ? (k === BOULDER_SLOT ? root : null) : k === FRAME_SLOT ? w.shaker : w.parts[WAGON_SLOTS[k] as WagonPart];
      if (o && isShown(o)) o.matrixWorld.toArray(row, at + k * 16);
      else HIDDEN.toArray(row, at + k * 16);
    }
    color.toArray(b.player.array as Float32Array, i * 3);
    (b.fade.array as Float32Array)[i] = fade;
    (b.tier.array as Float32Array)[i] = tier;
  }

  /** A wagon from the spare pile made new: parts back at rest, nothing thrown, no hit. */
  private reset(w: Wagon, css: string) {
    for (const [o, r] of w.rest) { o.position.copy(r); o.rotation.copy(w.restRot.get(o)!); }
    w.parts.boulder.visible = true;
    w.dist = 0; w.throwT = null; w.lastThrow = -1e9; w.hitT = null; w.hp = 1; w.dying = null; w.color = css; w.blur = 0;
    w.shaker.position.set(0, 0, 0); w.shaker.rotation.x = 0;
  }

  private pose(w: Wagon, dt: number, speed: number) {
    if (w.throwT != null) {
      w.throwT += dt;
      if (w.throwT > THROW.up + THROW.hold + THROW.down) w.throwT = null;
    }
    if (w.hitT != null) { w.hitT += dt; if (w.hitT > 1) w.hitT = null; }
    // wheels turn by the distance rolled (never by time: they stop when it stops); fast, the spokes blur (BLUR)
    const spin = wheelSpin(w.dist);
    for (const k of ["wheel0", "wheel1", "wheel2", "wheel3"] as const) w.parts[k].rotation.z = spin;
    w.blur = blurWeight(speed);
    const k = marchK(speed), j = jolt(this.clock, k);
    // at march the frame jolts over the cobbles and the arm and boulder rock with it
    w.parts.arm.rotation.z = armAngle(w.throwT) + (w.throwT == null ? -1.2 * j : 0);
    w.parts.boulder.visible = !released(w.throwT);
    const s = shake(w.hitT);
    w.shaker.position.set(s.dx, bob(w.dist, speed) + j, s.dz);
    w.shaker.rotation.x = s.roll + 0.6 * j * Math.sin(this.clock * 23);
    w.parts.banner.rotation.y = BANNER_YAW + bannerSwing(this.clock, w.dist, k); // flutters; streams back at speed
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
  }

  /** The kit's own material (its colour map): the stone look is built on it, as the buildings' is. */
  private kitMaterial(): THREE.Material {
    let mat: THREE.Material | null = null;
    this.kit!.wagon.traverse((o) => { mat ??= ((o as THREE.Mesh).material as THREE.Material | undefined) ?? null; });
    return mat ?? new THREE.MeshStandardMaterial();
  }

  private boulder(): THREE.Object3D {
    const g = new THREE.Group();
    const r = this.kit!.rock.clone(true); // (shares the kit's geometry: its batch)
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
    // (the frame, arm and wheels are grey wood and iron, never painted; the flag is: load() marked the kit once)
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
    const boulder = this.boulder();
    boulder.position.set(KIT.cupX, 0.1, 0);
    arm.add(boulder);
    const banner = kit.flag.clone(true);
    banner.scale.setScalar(1.05);
    banner.rotation.y = BANNER_YAW;
    banner.position.set(stretched(-0.62), 0.14, 0.36); // on the rear corner, its cloth over the frame
    shaker.add(banner);
    const parts = { body, arm, wheel0: wheels[0], wheel1: wheels[1], wheel2: wheels[2], wheel3: wheels[3], boulder, banner } as Record<WagonPart, THREE.Object3D>;
    // the spin-blur discs: one on each face of each wheel, just outside it, in the wheel's plane (its axle is z)
    const discs: THREE.Object3D[] = [];
    for (const wh of wheels) {
      const box = new THREE.Box3();
      wh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); } });
      const half = Math.max(0.01, (box.max.z - box.min.z) / 2), mid = (box.max.z + box.min.z) / 2;
      for (const sgn of [-1, 1]) {
        const d = new THREE.Object3D();
        d.position.set((box.max.x + box.min.x) / 2, (box.max.y + box.min.y) / 2, mid + sgn * (half + 0.004));
        d.scale.setScalar(KIT.wheelR * 0.96);
        if (sgn < 0) d.rotation.y = Math.PI;
        wh.add(d);
        discs.push(d);
      }
    }
    const rest = new Map<THREE.Object3D, THREE.Vector3>();
    const restRot = new Map<THREE.Object3D, THREE.Euler>();
    for (const o of Object.values(parts)) { rest.set(o, o.position.clone()); restRot.set(o, o.rotation.clone()); }
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    return { root, shaker, parts, rest, restRot, meshes, dist: 0, throwT: null, lastThrow: -1e9, hitT: null, hp: 1,
      dying: null, color: css, tier: 0, x: 0, z: 0, id: -1, discs, blur: 0 };
  }
}

/** The wheels' spin blur (BLUR): a unit disc (scaled to the wheel) of the wheel's wood colour, darker toward the hub,
 *  smeared in rings; its alpha per instance (the blur weight x BLUR.alpha). Unlit, tone-mapped like the kit. */
function blurDiscs(count: number): { mesh: THREE.InstancedMesh; alpha: THREE.InstancedBufferAttribute; n: number } {
  const g = new THREE.CircleGeometry(1, 28);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  alpha.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aBlur", alpha);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uWood: { value: new THREE.Color(BLUR.color) }, uHub: { value: new THREE.Color(BLUR.hubColor) },
      uAlpha: { value: BLUR.alpha }, uHubAlpha: { value: BLUR.hub } },
    vertexShader: `attribute float aBlur; varying float vBlur; varying vec2 vP;
void main() { vBlur = aBlur; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uWood; uniform vec3 uHub; uniform float uAlpha; uniform float uHubAlpha; varying float vBlur; varying vec2 vP;
void main() {
  float r = length(vP);
  float ring = 0.92 + 0.08 * sin(r * 40.0); // the smear: faint concentric streaks
  vec3 c = mix(uHub, uWood, smoothstep(0.12, 0.55, r)) * ring;
  float a = vBlur * mix(uHubAlpha, uAlpha, smoothstep(0.12, 0.55, r)) * (1.0 - smoothstep(0.9, 1.0, r));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.InstancedMesh(g, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.count = 0;
  return { mesh, alpha, n: 0 };
}

/** The lights of WAGON_RIG (the Menagerie's sun and sky), for a scene that draws only the wagons (castleUnits.ts). */
export function wagonLights(): THREE.Light[] {
  const sun = new THREE.DirectionalLight(WAGON_RIG.sun.color, WAGON_RIG.sun.intensity);
  sun.position.set(...WAGON_RIG.sun.from);
  return [sun, new THREE.HemisphereLight(WAGON_RIG.sky.color, WAGON_RIG.sky.ground, WAGON_RIG.sky.intensity)];
}

/** A mesh is drawn when it and every node above it are visible (the boulder leaves the cup when thrown). */
function isShown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Two geometries with the same vertices, uvs and triangles (the kit's four wheel meshes). */
/** The kit stores them with their vertices in different orders: compared as a set of triangles (corners by position
 *  and uv, winding kept). */
export function sameGeometry(a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean {
  if (a.attributes.position.count !== b.attributes.position.count || (a.index?.count ?? 0) !== (b.index?.count ?? 0)) return false;
  return shapeKey(a) === shapeKey(b);
}

function shapeKey(g: THREE.BufferGeometry): string {
  const p = g.attributes.position, uv = g.attributes.uv, idx = g.index;
  const n = idx ? idx.count : p.count;
  const corner = (i: number) => {
    const v = idx ? idx.getX(i) : i;
    return [p.getX(v), p.getY(v), p.getZ(v), uv ? uv.getX(v) : 0, uv ? uv.getY(v) : 0].map((x) => x.toFixed(5)).join(",");
  };
  const tris: string[] = [];
  for (let i = 0; i + 2 < n; i += 3) {
    const c = [corner(i), corner(i + 1), corner(i + 2)];
    const k = c.indexOf([...c].sort()[0]); // start at the smallest corner: same triangle, same winding, same key
    tris.push([c[k], c[(k + 1) % 3], c[(k + 2) % 3]].join("|"));
  }
  return tris.sort().join(";");
}

/** A hidden part: every vertex to its part's origin (no area, nothing drawn). */
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** The merged wagon's vertex shader head: the part index, the kit position (the fittings' mask reads it) and the
 *  instance's part matrix from the parts texture (WebGL 2: texelFetch, gl_InstanceID). */
/** Marks only rows 0..n-1 of a part-matrix texture for upload (one range per row: three's texSubImage ranges may not
 *  span rows), instead of the whole texture every frame. */
export function liveRows(t: THREE.DataTexture, n: number) {
  const row = t.image.width * 4;
  t.clearUpdateRanges();
  for (let r = 0; r < Math.min(n, t.image.height); r++) t.addUpdateRange(r * row, row);
  t.needsUpdate = true;
}

const WAGON_PART_DECL = `attribute float aPart; attribute vec3 aKitP; uniform highp sampler2D uParts;
mat4 wagonPart(int k) {
  int x = k * 4, y = gl_InstanceID;
  return mat4(texelFetch(uParts, ivec2(x, y), 0), texelFetch(uParts, ivec2(x + 1, y), 0), texelFetch(uParts, ivec2(x + 2, y), 0), texelFetch(uParts, ivec2(x + 3, y), 0));
}
`;

/** The kit wagon (`root` at rest, its parts as made) as ONE geometry: every mesh's vertices in its part's space (the
 *  nearest part node above it, else the frame's `shaker`) with `aPart` = its WAGON_SLOTS index; uv (the kit colormap),
 *  `aPaint` (the banner), the fittings (aFit / aFitBox / aFitKind from the kit geometry, as the per-mesh batches had)
 *  and `aKitP` (the kit position the fittings' shader reads) kept. */
export function mergeWagon(root: THREE.Object3D, parts: Record<WagonPart, THREE.Object3D>, shaker: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const slotOf = new Map<THREE.Object3D, number>();
  WAGON_PARTS.forEach((p, k) => slotOf.set(parts[p], k));
  slotOf.set(shaker, FRAME_SLOT);
  const P: number[] = [], N: number[] = [], UV: number[] = [], PAINT: number[] = [], FIT: number[] = [], FB: number[] = [], FK: number[] = [],
    KP: number[] = [], PART: number[] = [], I: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), local = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let holder: THREE.Object3D | null = m;
    while (holder && !slotOf.has(holder)) holder = holder.parent;
    if (!holder) return; // (not the wagon's)
    const slot = slotOf.get(holder)!, part = slot < WAGON_PARTS.length ? WAGON_PARTS[slot] : null;
    local.copy(holder.matrixWorld).invert().multiply(m.matrixWorld);
    nm.setFromMatrix4(local); // (the matrix itself, as the per-mesh batches' mat3(instanceMatrix) did: same shading)
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const paint = paintAttr(g, false);
    const fit = fitMask(part, pos.array), box = fitBox(part, pos.array);
    const base = P.length / 3;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i); KP.push(v.x, v.y, v.z);
      v.applyMatrix4(local); P.push(v.x, v.y, v.z);
      if (nor) { n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.push(n.x, n.y, n.z); } else N.push(0, 1, 0);
      UV.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      PAINT.push(paint.getX(i)); FIT.push(fit[i]); FB.push(box[1], box[2], box[3], box[4]); FK.push(box[0]); PART.push(slot);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) I.push(base + g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) I.push(base + k);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2));
  g.setAttribute("aPaint", new THREE.Float32BufferAttribute(PAINT, 1));
  g.setAttribute("aFit", new THREE.Float32BufferAttribute(FIT, 1));
  g.setAttribute("aFitBox", new THREE.Float32BufferAttribute(FB, 4));
  g.setAttribute("aFitKind", new THREE.Float32BufferAttribute(FK, 1));
  g.setAttribute("aKitP", new THREE.Float32BufferAttribute(KP, 3));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(PART, 1));
  g.setIndex(I);
  return g;
}

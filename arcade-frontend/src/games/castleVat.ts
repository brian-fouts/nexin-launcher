// P5 (docs/arcade/castle-squabble.md "Performance"): every unit of one creature kind in one InstancedMesh, animated on
// the GPU from a vertex animation texture (VAT). At load the character (the Horde's loadCharacter: same model, clips,
// weapon, centaur/flier clips) is posed at 15 fps through its gait, attack and die clips and every vertex's position
// and normal is written to two textures; each frame the CPU only writes per-instance data (matrix, the two clip frames
// being blended, fade, side colour). One draw per material of the model (1 for a one-material battle LOD, P6): swapping
// a model is a file change. Units off screen are not written (CPU culling, castleVatLogic onRect).
import * as THREE from "three";
import { fallHeight } from "../td/render/airborne";
import { CORPSE, gaitRate, loadCharacter, yawFor, type RosterEntry } from "../td/render/horde";
import { FLIER_PITCH, MARCH_STRIDE, castleGaitRate, easePitch, flierBob, flierPitchTarget, flierRate, marchShare, marching } from "./castleUnitsLogic";
import type { CastleDraw } from "./castleUnitLists";
import { TIER_FRAG, TIER_FRAG_DECL, TIER_PAINT_FRAG, armourMask, flierRate as levelFlierRate, tierUniforms } from "./castleUnitTier";
import { MARCH_FPS, UnitRoster, VAT_FPS, bakeTime, layoutClips, onRect, resetAnim, startClip, stepAnim, switchGait, vatFrame, vatRows,
  vatShape, type Rect, type UnitAnim, type VatClip } from "./castleVatLogic";
import { MARCH_LOOKS, gaitProfile, marchClip, stowSpareArrow } from "./marchClips";

const MOVE = 0, ATK = 1, DIE = 2;
/** The tier colours under the units' rig (castleUnits.ts UNITS_EXPOSURE 2). */
const TIER_GAIN = 0.45;
/** The VAT row of a walking kind's march clip (art step 3: marchClips.ts, the Centaur's GALLOP), after die; walking
 *  kinds have no shriek. */
export const MARCH = 3;
/** The VAT row of a flier's "shriek" clip (airborne.ts: the Harpy's 1.2 s rear / scream / recover, scream frame at
 *  SHRIEK_AT 0.4 s; starts and ends on the hover's first frame, so play it once, then go back to MOVE). Baked only for a
 *  kind whose model has the clip (hasShriek): others bake no extra rows. */
export const SHRIEK = 3;

/** What a bake makes: the merged geometry (one group per material), its materials and the two textures. */
type Baked = { geometry: THREE.BufferGeometry; materials: THREE.Material[]; pos: THREE.DataTexture; nrm: THREE.DataTexture;
  width: number; rowsPerFrame: number; clips: VatClip[]; bytes: number };

/** Poses `model` through `clips` (null: not in this model: the move clip stands in) and bakes the VAT. Positions are in
 *  heights (divided by `unit`), so an instance's scale is its height. `file`: the model's name, for its armour mask
 *  (castleUnitTier.ts ARMOUR; the `aArmor` vertex attribute). `fps`: a clip's own bake rate (the march clip's 30). */
export function bakeVat(model: THREE.Object3D, clips: (THREE.AnimationClip | null)[], unit: number, loops: boolean[], maxSize: number, file = "",
  fps: (number | undefined)[] = []): Baked {
  model.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) meshes.push(m); });
  const armor = armourMask(file, meshes); // (from the rest pose, before any clip is posed)
  // the merged vertex list: per mesh its offset; attributes uv / color filled where a mesh has none
  let V = 0;
  const offs: number[] = [];
  let anyUv = false, anyColor = false;
  for (const m of meshes) {
    offs.push(V); V += m.geometry.attributes.position.count;
    anyUv ||= !!m.geometry.attributes.uv; anyColor ||= !!m.geometry.attributes.color;
  }
  const layout = layoutClips(clips.map((c, i) => ({ duration: (c ?? clips[0])!.duration, loop: loops[i], fps: fps[i] })), VAT_FPS);
  const F = vatRows(layout);
  const [W, R, H] = vatShape(V, F, maxSize);
  const posData = new Uint16Array(W * H * 4);
  const nrmData = new Uint8Array(W * H * 4);
  // rest attributes, bind-space positions/normals (bindMatrix applied once) for the skinned meshes
  const restPos = new Float32Array(V * 3), uv = new Float32Array(V * 2), col = new Float32Array(V * 3).fill(1), vid = new Float32Array(V);
  const bindP: Float32Array[] = [], bindN: Float32Array[] = [];
  meshes.forEach((m, mi) => {
    const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, o = offs[mi];
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const bp = new Float32Array(p.count * 3), bn = new Float32Array(p.count * 3);
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    const nb = sk ? new THREE.Matrix3().setFromMatrix4(sk.bindMatrix) : null;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      restPos[(o + i) * 3] = v.x / unit; restPos[(o + i) * 3 + 1] = v.y / unit; restPos[(o + i) * 3 + 2] = v.z / unit;
      if (sk) v.applyMatrix4(sk.bindMatrix);
      bp[i * 3] = v.x; bp[i * 3 + 1] = v.y; bp[i * 3 + 2] = v.z;
      if (n) w.fromBufferAttribute(n, i); else w.set(0, 1, 0);
      if (nb) w.applyMatrix3(nb);
      bn[i * 3] = w.x; bn[i * 3 + 1] = w.y; bn[i * 3 + 2] = w.z;
      vid[o + i] = o + i;
      if (g.attributes.uv) { uv[(o + i) * 2] = g.attributes.uv.getX(i); uv[(o + i) * 2 + 1] = g.attributes.uv.getY(i); }
      if (g.attributes.color) { const c = g.attributes.color; col[(o + i) * 3] = c.getX(i); col[(o + i) * 3 + 1] = c.getY(i); col[(o + i) * 3 + 2] = c.getZ(i); }
    }
    bindP.push(bp); bindN.push(bn);
  });
  // pose every frame of every clip and write the skinned vertices
  const mixer = new THREE.AnimationMixer(model);
  const S = new Float32Array(16), A = new THREE.Matrix4(), An = new THREE.Matrix3();
  const writeFrame = (row: number) => {
    model.updateMatrixWorld(true);
    meshes.forEach((m, mi) => {
      const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
      if (sk) { sk.skeleton.update(); A.multiplyMatrices(m.matrixWorld, sk.bindMatrixInverse); } else A.copy(m.matrixWorld);
      An.getNormalMatrix(A);
      const a = A.elements, an = An.elements, bm = sk?.skeleton.boneMatrices;
      const si = sk?.geometry.attributes.skinIndex, sw = sk?.geometry.attributes.skinWeight;
      const bp = bindP[mi], bn = bindN[mi], o = offs[mi], cnt = bp.length / 3;
      for (let i = 0; i < cnt; i++) {
        let px = bp[i * 3], py = bp[i * 3 + 1], pz = bp[i * 3 + 2], nx = bn[i * 3], ny = bn[i * 3 + 1], nz = bn[i * 3 + 2];
        if (sk && bm && si && sw) {
          S.fill(0);
          for (let k = 0; k < 4; k++) {
            const wt = sw.getComponent(i, k);
            if (!wt) continue;
            const b = si.getComponent(i, k) * 16;
            for (let e = 0; e < 16; e++) S[e] += wt * bm[b + e];
          }
          const x = px, y = py, z = pz;
          px = S[0] * x + S[4] * y + S[8] * z + S[12]; py = S[1] * x + S[5] * y + S[9] * z + S[13]; pz = S[2] * x + S[6] * y + S[10] * z + S[14];
          const u = nx, v = ny, w = nz;
          nx = S[0] * u + S[4] * v + S[8] * w; ny = S[1] * u + S[5] * v + S[9] * w; nz = S[2] * u + S[6] * v + S[10] * w;
        }
        const X = (a[0] * px + a[4] * py + a[8] * pz + a[12]) / unit, Y = (a[1] * px + a[5] * py + a[9] * pz + a[13]) / unit,
          Z = (a[2] * px + a[6] * py + a[10] * pz + a[14]) / unit;
        let NX = an[0] * nx + an[3] * ny + an[6] * nz, NY = an[1] * nx + an[4] * ny + an[7] * nz, NZ = an[2] * nx + an[5] * ny + an[8] * nz;
        const l = Math.hypot(NX, NY, NZ) || 1; NX /= l; NY /= l; NZ /= l;
        const vtx = o + i, t = ((row * R + Math.floor(vtx / W)) * W + (vtx % W)) * 4;
        posData[t] = THREE.DataUtils.toHalfFloat(X); posData[t + 1] = THREE.DataUtils.toHalfFloat(Y); posData[t + 2] = THREE.DataUtils.toHalfFloat(Z);
        posData[t + 3] = THREE.DataUtils.toHalfFloat(1);
        nrmData[t] = Math.round((NX * 0.5 + 0.5) * 255); nrmData[t + 1] = Math.round((NY * 0.5 + 0.5) * 255); nrmData[t + 2] = Math.round((NZ * 0.5 + 0.5) * 255);
        nrmData[t + 3] = 255;
      }
    });
  };
  layout.forEach((lc, ci) => {
    const clip = clips[ci] ?? clips[0];
    if (!clip) { for (let f = 0; f <= lc.frames; f++) writeFrame(lc.start + f); return; }
    const act = mixer.clipAction(clip);
    if (!lc.loop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    act.play();
    for (let f = 0; f <= lc.frames; f++) {
      mixer.setTime(Math.min(bakeTime(clip.duration, f, lc.frames), lc.loop ? clip.duration : clip.duration - 1e-4));
      writeFrame(lc.start + f);
    }
    act.stop();
  });
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  // one index buffer, grouped by material (a material shared by several meshes is one group)
  const byMat = new Map<THREE.Material, number[]>();
  meshes.forEach((m, mi) => {
    const g = m.geometry, o = offs[mi], idx = g.index, count = idx ? idx.count : g.attributes.position.count;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex ?? 0] ?? mats[0];
      let list = byMat.get(mat);
      if (!list) byMat.set(mat, (list = []));
      for (let i = gr.start; i < Math.min(count, gr.start + gr.count); i++) list.push(o + (idx ? idx.getX(i) : i));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(restPos, 3));
  geometry.setAttribute("aVid", new THREE.BufferAttribute(vid, 1));
  geometry.setAttribute("aArmor", new THREE.BufferAttribute(armor, 1));
  if (anyUv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (anyColor) geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const index: number[] = [];
  const materials: THREE.Material[] = [];
  for (const [mat, list] of byMat) {
    geometry.addGroup(index.length, list.length, materials.length);
    for (const i of list) index.push(i);
    materials.push(mat);
  }
  geometry.setIndex(index);
  const tex = (data: Uint16Array | Uint8Array, type: THREE.TextureDataType) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, type);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  return { geometry, materials, pos: tex(posData, THREE.HalfFloatType), nrm: tex(nrmData, THREE.UnsignedByteType), width: W, rowsPerFrame: R,
    clips: layout, bytes: posData.byteLength + nrmData.byteLength };
}

/** The model's material made to read the VAT (and, for `paint` materials, the instance's side colour). */
function vatMaterial(src: THREE.Material, b: Baked, paint: boolean, hasColor: boolean, file: string): THREE.Material {
  const m = src.clone();
  (m as THREE.MeshStandardMaterial).vertexColors = hasColor && (src as THREE.MeshStandardMaterial).vertexColors;
  const rows = b.rowsPerFrame * vatRows(b.clips);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.vatPos = { value: b.pos };
    sh.uniforms.vatNrm = { value: b.nrm };
    sh.uniforms.vatW = { value: b.width };
    sh.uniforms.vatR = { value: b.rowsPerFrame };
    sh.uniforms.vatLast = { value: rows / b.rowsPerFrame - 1 };
    Object.assign(sh.uniforms, tierUniforms(file, TIER_GAIN));
    const vs = sh.vertexShader;
    sh.vertexShader = vs.replace("#include <common>", `#include <common>
uniform highp sampler2D vatPos; uniform sampler2D vatNrm; uniform int vatW; uniform int vatR; uniform int vatLast;
attribute float aVid; attribute vec4 aAnim; attribute vec4 aPaint; attribute float aArmor; varying vec3 vPaint; varying float vFade;
varying float vArmor; varying float vTier;
ivec2 vatAt(int f) { int v = int(aVid + 0.5); return ivec2(v - (v / vatW) * vatW, min(f, vatLast) * vatR + v / vatW); }
vec3 vatP(float r) { int f = int(floor(r)); return mix(texelFetch(vatPos, vatAt(f), 0).xyz, texelFetch(vatPos, vatAt(f + 1), 0).xyz, fract(r)); }
vec3 vatN(float r) { int f = int(floor(r)); return mix(texelFetch(vatNrm, vatAt(f), 0).xyz, texelFetch(vatNrm, vatAt(f + 1), 0).xyz, fract(r)) * 2.0 - 1.0; }`)
      .replace("#include <beginnormal_vertex>", `vec3 objectNormal = normalize(mix(vatN(aAnim.x), vatN(aAnim.y), aAnim.z));
vec3 vatPosition = mix(vatP(aAnim.x), vatP(aAnim.y), aAnim.z);
vPaint = aPaint.rgb; vFade = aAnim.w; vTier = aPaint.w; vArmor = aArmor;`)
      .replace("#include <begin_vertex>", "vec3 transformed = vatPosition;");
    if (sh.vertexShader === vs || !sh.vertexShader.includes("vatPosition;")) throw new Error("castleVat: shader chunks not found");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vPaint; varying float vFade;
${TIER_FRAG_DECL}`)
      .replace("#include <map_fragment>", `if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;
${paint ? "diffuseColor.rgb = vPaint;" : ""}
#include <map_fragment>
${paint ? TIER_PAINT_FRAG : TIER_FRAG}`);
  };
  m.customProgramCacheKey = () => `castle-vat-${paint ? 1 : 0}`;
  return m;
}

/** All units of one creature kind, one InstancedMesh (Horde's API: kill / update / ready / count). */
export class VatHorde {
  readonly group = new THREE.Group();
  ready = false;
  /** VAT texture bytes (P5: ≤ 2 MB a kind with the battle LODs). */
  bytes = 0;
  private mesh: THREE.InstancedMesh | null = null;
  private baked: Baked | null = null;
  private book: UnitRoster;
  private seen = new Map<number, number>();
  private frame = 0;
  private perHeight = 0;
  private colors: THREE.Color[] = [];
  private colorOf = new Map<string, number>();
  private aAnim!: THREE.InstancedBufferAttribute;
  private aPaint!: THREE.InstancedBufferAttribute;
  private readonly spec: RosterEntry | undefined;
  private q = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private side = new THREE.Vector3(1, 0, 0);
  private pq = new THREE.Quaternion();
  private off = new THREE.Vector3();

  constructor(readonly kind: string, readonly cap: number, roster: Record<string, RosterEntry>) {
    this.spec = roster[kind];
    this.book = new UnitRoster(cap);
  }

  async load(url: string, maxTextureSize = 4096): Promise<void> {
    const c = await loadCharacter(url, this.spec);
    stowSpareArrow(c.model); // the Archer's spare arrow off the ground (live review r1)
    const gait = c.clips.get(this.spec?.gait ?? "walk") ?? c.clips.get("walk") ?? [...c.clips.values()][0] ?? null;
    const atk = c.clips.get(this.spec?.attack ?? "attack") ?? null;
    const die = c.clips.get("die") ?? null;
    const shriek = c.clips.get("shriek") ?? null;
    const file = url.replace(/^.*\//, "").replace(/\.glb$/, "");
    // walking kinds: the march clip (the Centaur's code gallop, else the Mixamo run reshaped to the march stride)
    const look = this.spec ? MARCH_LOOKS[this.spec.model] : undefined, stride = MARCH_STRIDE[this.kind], run = c.clips.get("run");
    const march = stride == null ? null : c.clips.get("gallop") ?? (look && run ? marchClip(c.model, run, c.unit, look) : null);
    const b = this.baked = bakeVat(c.model, [gait, atk ?? gait, die ?? gait, ...(shriek ? [shriek] : march ? [march] : [])], c.unit,
      [true, true, !die, ...(shriek || march ? [true] : [])], maxTextureSize, file, [, , , march && !shriek ? MARCH_FPS : undefined]);
    this.hasAtk = !!atk; this.hasDie = !!die; this.hasShriek = !!shriek;
    this.hasMarch = !!march && !shriek;
    // each gait clip's own stride (heights a cycle) and left contact, measured once on its planted feet
    if (stride != null) for (const [row, clip] of [[MOVE, gait], [MARCH, this.hasMarch ? march : null]] as const) {
      const p = clip ? gaitProfile(c.model, clip, c.unit) : null;
      if (clip && p && p.strideH > 0) this.gaits[row] = { duration: clip.duration, contact: p.contact, strideH: p.strideH };
    }
    this.bytes = b.bytes;
    this.perHeight = c.perHeight;
    const paint = this.spec?.paint ? new RegExp(this.spec.paint, "i") : null;
    const hasColor = !!b.geometry.attributes.color;
    const mats = b.materials.map((m) => vatMaterial(m, b, !!paint?.test(m.name), hasColor, file));
    this.aAnim = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
    this.aPaint = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4); // side colour, tier
    this.aAnim.setUsage(THREE.DynamicDrawUsage); this.aPaint.setUsage(THREE.DynamicDrawUsage);
    b.geometry.setAttribute("aAnim", this.aAnim);
    b.geometry.setAttribute("aPaint", this.aPaint);
    const mesh = this.mesh = new THREE.InstancedMesh(b.geometry, mats, this.cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // culled per instance on the CPU
    mesh.count = 0;
    this.group.add(mesh);
    this.ready = true;
  }
  private hasAtk = false;
  private hasDie = false;
  /** A walking kind with a march clip at row MARCH. */
  hasMarch = false;
  /** The gait clips' measures by row (MOVE, MARCH): length (s), left contact (0..1), stride (heights a cycle). */
  readonly gaits: Record<number, { duration: number; contact: number; strideH: number }> = {};
  /** The model has a shriek clip, baked at row SHRIEK. */
  hasShriek = false;
  /** A corpse still lies or fades (not yet gone). */
  private lying = (u: UnitAnim) => (u.dying - CORPSE.lie) / CORPSE.fade < 1;

  private paintIndex(css: string | undefined): number {
    const k = css ?? "";
    let i = this.colorOf.get(k);
    if (i == null) {
      i = this.colors.length;
      this.colors.push(css ? new THREE.Color(css) : new THREE.Color(1, 1, 1));
      this.colorOf.set(k, i);
    }
    return i;
  }

  /** A unit was killed: it plays its death where it stands, lies there a while, then fades. */
  kill(id: number) {
    const u = this.book.kill(id);
    if (!u) return;
    this.seen.delete(id);
    u.dying = 0;
    if (this.hasDie) startClip(u, DIE, 0, 1);
  }

  /** This frame's units (`list`, as the Horde takes them); only those in `view` (grown by `pad`) are drawn. */
  update(list: readonly CastleDraw[], dt: number, view: Rect, pad: number) {
    const b = this.baked, mesh = this.mesh;
    if (!b || !mesh) return;
    const f = ++this.frame, spec = this.spec;
    for (const d of list) {
      const e = this.book.enter(d.id); // null while its corpse lies (a killed id still listed) or when full
      if (!e) continue;
      const u = e.u;
      if (e.fresh) resetAnim(u, d.id, MOVE, Math.random() * b.clips[MOVE].duration, 1);
      this.seen.set(d.id, f);
      u.height = (spec?.height ?? 4) * d.scale;
      u.alt = (spec?.altitude ?? 0) * d.scale;
      u.ground = d.y; u.x = d.x; u.z = d.z; u.heading = d.heading;
      u.paint = this.paintIndex(d.color);
      u.tier = d.tier ?? 0;
      const shriek = !!d.shrieking && this.hasShriek && !d.frozen; // the shriek clip, once (ShriekClips holds it 1.2 s)
      const fight = !shriek && (!!d.attacking || !!d.shrieking) && this.hasAtk && !d.frozen; // no shriek clip: attack clip
      // walking kinds: the march clip above 0.45 x march speed, the fight gait below 0.30 x (blended speed, art step 3)
      // walkers follow `pace` (barely smoothed): the server ends a march at once, the run clip goes with it
      const pace = d.pace ?? d.speed;
      const march = this.hasMarch && !fight && !shriek && marching(this.kind, pace, u.marching);
      if (shriek !== u.shrieking || fight !== u.fighting) {
        if (shriek) startClip(u, SHRIEK, 0, 1);
        else if (fight) startClip(u, ATK, spec?.attackStart ?? 0, spec?.attackRate ?? 1);
        else startClip(u, march ? MARCH : MOVE, 0, 1);
        u.shrieking = shriek; u.fighting = fight;
      } else if (march !== u.marching && !fight && !shriek) switchGait(u, march ? MARCH : MOVE, 1, this.gaits); // phase-matched, 0.2 s
      u.marching = march;
      // walking kinds: cadence = speed / the shown clip's own stride (feet planted at any speed, plan step 2 A2 + art
      // step 3); fliers beat faster toward march (4.5-5 beats/s) and pitch forward
      if (!fight && !shriek) {
        const g = this.gaits[u.b.clip];
        u.b.rate = spec?.rate != null ? flierRate(this.kind, d.speed, d.frozen, levelFlierRate(spec.rate, d.scale))
          : g ? castleGaitRate(pace, g.strideH * u.height, g.duration, d.frozen)
          : gaitRate(d.speed, u.height, this.perHeight, d.frozen);
      }
      if (FLIER_PITCH[this.kind]) {
        u.pitch = easePitch(this.kind, u.pitch, fight || shriek || d.frozen ? 0 : flierPitchTarget(this.kind, d.speed), dt);
        u.share = fight || shriek ? 0 : marchShare(this.kind, d.speed);
      }
      stepAnim(u, dt);
    }
    const live = this.book.live;
    for (const id of live.keys()) if (this.seen.get(id) !== f) { this.book.leave(id); this.seen.delete(id); }
    let n = 0;
    for (const u of live.values()) if (onRect(view, u.x, u.z, pad)) this.write(n++, u, 1, u.ground + u.alt);
    const dead = this.book.dead;
    for (const u of dead) { u.dying += dt; stepAnim(u, dt); }
    this.book.sweep(this.lying);
    const dieDur = b.clips[DIE].duration;
    for (const u of dead) {
      const fade = (u.dying - CORPSE.lie) / CORPSE.fade;
      // a flier with a death clip falls out of the air to the ground as it plays (the only time it comes down)
      const y = this.hasDie && u.alt > 0 ? u.ground + fallHeight(u.alt, u.dying, dieDur * 0.6) : u.ground + u.alt;
      if (onRect(view, u.x, u.z, pad)) this.write(n++, u, fade > 0 ? 1 - fade : 1, y);
    }
    mesh.count = n;
    if (n) {
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
      this.aAnim.clearUpdateRanges(); this.aAnim.addUpdateRange(0, n * 4); this.aAnim.needsUpdate = true;
      this.aPaint.clearUpdateRanges(); this.aPaint.addUpdateRange(0, n * 4); this.aPaint.needsUpdate = true;
    }
  }

  private write(i: number, u: UnitAnim, alpha: number, y: number) {
    const b = this.baked!;
    this.q.setFromAxisAngle(this.up, yawFor(u.heading));
    this.v.set(u.x, y, u.z);
    if (u.pitch !== 0 && u.dying < 0) {
      // a flier at march: nose down about its middle (instance rotation, no new mesh), rising with each downstroke
      this.pq.setFromAxisAngle(this.side, u.pitch);
      this.q.multiply(this.pq);
      const mid = u.height * 0.5;
      this.off.set(0, mid, 0).applyQuaternion(this.q);
      this.v.y += mid - this.off.y; this.v.x -= this.off.x; this.v.z -= this.off.z;
      const fly = b.clips[MOVE];
      this.v.y += flierBob(this.kind, (((u.b.t % fly.duration) + fly.duration) % fly.duration) / fly.duration, u.share) * u.height;
    }
    this.m.compose(this.v, this.q, this.s.setScalar(u.height));
    this.m.toArray(this.mesh!.instanceMatrix.array as Float32Array, i * 16);
    const A = this.aAnim.array as Float32Array, P = this.aPaint.array as Float32Array, c = this.colors[u.paint];
    A[i * 4] = vatFrame(b.clips[u.a.clip], u.a.t);
    A[i * 4 + 1] = vatFrame(b.clips[u.b.clip], u.b.t);
    A[i * 4 + 2] = u.w;
    A[i * 4 + 3] = alpha;
    P[i * 4] = c.r; P[i * 4 + 1] = c.g; P[i * 4 + 2] = c.b; P[i * 4 + 3] = u.tier;
  }

  /** How many units are on the field (live + lying dead). */
  get count() { return this.book.live.size + this.book.dead.length; }
  /** How many were drawn last frame. */
  get drawn() { return this.mesh?.count ?? 0; }
}

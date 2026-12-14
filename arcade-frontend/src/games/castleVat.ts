// P5 (docs/arcade/castle-squabble.md "Performance"): every unit of one creature kind in one InstancedMesh, animated on
// the GPU from a vertex animation texture (VAT). At load the character (the Horde's loadCharacter: same model, clips,
// weapon, centaur/flier clips) is posed through its gait (12 fps), attack and die (15 fps) clips, a few rows a frame
// (BakeSlicer, OW13c-d), and every vertex's position and normal is written to one texture; each frame the CPU only writes per-instance data (matrix, the two clip frames
// being blended, fade, side colour). One draw per material of the model (1 for a one-material battle LOD, P6): swapping
// a model is a file change. Units off screen are not written (CPU culling, castleVatLogic onRect).
import * as THREE from "three";
import { fallHeight } from "../td/render/airborne";
import { CORPSE, gaitRate, loadCharacter, yawFor, type RosterEntry } from "../td/render/horde";
import { FLIER_PITCH, MARCH_STRIDE, castleGaitRate, easePitch, flierBob, flierPitchTarget, flierRate, marchShare, marching } from "./castleUnitsLogic";
import type { CastleDraw } from "./castleUnitLists";
import { TIER_FRAG, TIER_FRAG_DECL, TIER_PAINT_FRAG, armourMask, flierRate as levelFlierRate, tierUniforms } from "./castleUnitTier";
import { BakeSlicer, GAIT_FPS, MARCH_FPS, OCT_GLSL, UnitRoster, VAT_FPS, bakeTime, layoutClips, octEncode, onRect, resetAnim, shareColumnsSteps, startClip, stepAnim,
  switchGait, vatFrame, vatPacked, vatRows, type Rect, type UnitAnim, type VatClip } from "./castleVatLogic";
import { MAP_KINDS, mapSlots, matDesc, mergeGroups, pickGlsl, slotUniform, texId, type MapKind } from "./castleVatMerge";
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

/** One draw of a kind: its materials (one, or several merged: castleVatMerge.ts; the geometry's `aMat` says which a
 *  vertex is) and, merged, each map kind's textures and every member's slot in them. */
export type VatDraw = { members: THREE.Material[]; slots: Record<MapKind, { textures: THREE.Texture[]; slot: number[] }> };

/** What a bake makes: the merged geometry (one group per draw), its draws and the VAT (PERF-1: one RGBA16UI texture,
 *  texel = position as three half floats + the normal octahedral in 16 bits; `verts` columns a frame, vertices that
 *  always share a spot share a column). */
type Baked = { geometry: THREE.BufferGeometry; draws: VatDraw[]; pos: THREE.DataTexture; width: number; verts: number;
  clips: VatClip[]; bytes: number };

/** Poses `model` through `clips` (null: not in this model: the move clip stands in) and bakes the VAT. Positions are in
 *  heights (divided by `unit`), so an instance's scale is its height. `file`: the model's name, for its armour mask
 *  (castleUnitTier.ts ARMOUR; the `aArmor` vertex attribute). `fps`: a clip's own bake rate (the march clip's 30).
 *  `merge`: materials that can share a draw do (PERF-1; false: one draw per material, as before). */
export function bakeVat(...a: Parameters<typeof bakeVatSteps>): Baked {
  return drain(bakeVatSteps(...a));
}

/** Vertices posed per bake step (the Harpy's ~5k columns: a row in a few steps). */
const ROW_CHUNK = 1200;

/** Runs a stepped bake to its end at once. */
function drain<T>(it: Iterator<unknown, T>): T {
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

/** Each VAT row's bake rate (frames a second; undefined: VAT_FPS): the gait (row MOVE) and a walking kind's march
 *  (row MARCH) at GAIT_FPS, attack, die and shriek at VAT_FPS (OW13c). */
export function bakeRates(hasMarch: boolean): (number | undefined)[] {
  return [GAIT_FPS, undefined, undefined, hasMarch ? MARCH_FPS : undefined];
}

/** bakeVat in steps (OW13d): each `yield` is a place the bake can stop until the next frame (BakeSlicer), one VAT row
 *  a step, so a big kind bakes over more frames, never in one long one. */
export function* bakeVatSteps(model: THREE.Object3D, clips: (THREE.AnimationClip | null)[], unit: number, loops: boolean[], maxSize: number, file = "",
  fps: (number | undefined)[] = [], merge = true): Generator<string, Baked, unknown> {
  model.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) meshes.push(m); });
  // (from the rest pose, before any clip is posed); a battle LOD carries its own (`_mask`.x, baked by tools/battle-lod)
  const bm = battleMask(meshes);
  const armor = bm?.x ?? armourMask(file, meshes);
  yield "mask";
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
  // rest attributes, bind-space positions/normals (bindMatrix applied once) for the skinned meshes
  const restPos = new Float32Array(V * 3), uv = new Float32Array(V * 2), col3 = new Float32Array(V * 3).fill(1), vid = new Float32Array(V);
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
      if (g.attributes.uv) { uv[(o + i) * 2] = g.attributes.uv.getX(i); uv[(o + i) * 2 + 1] = g.attributes.uv.getY(i); }
      if (g.attributes.color) { const c = g.attributes.color; col3[(o + i) * 3] = c.getX(i); col3[(o + i) * 3 + 1] = c.getY(i); col3[(o + i) * 3 + 2] = c.getZ(i); }
    }
    bindP.push(bp); bindN.push(bn);
  });
  yield "bind";
  // vertices split only by uv or material (same mesh, bind position, normal and skin) always land on the same spot:
  // one VAT column (PERF-1: the bake is the same, the texture smaller)
  const meshOf = new Int32Array(V);
  meshes.forEach((m, mi) => meshOf.fill(mi, offs[mi], offs[mi] + m.geometry.attributes.position.count));
  const { col, n: U } = yield* shareColumnsSteps(V, (vtx) => {
    const mi = meshOf[vtx], i = vtx - offs[mi], g = meshes[mi].geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bp = bindP[mi], bn = bindN[mi];
    let k = `${mi}|${bp[i * 3]},${bp[i * 3 + 1]},${bp[i * 3 + 2]}|${bn[i * 3]},${bn[i * 3 + 1]},${bn[i * 3 + 2]}`;
    if (si && sw) for (let c = 0; c < 4; c++) k += `|${si.getComponent(i, c)}:${sw.getComponent(i, c)}`;
    return k;
  });
  for (let v = 0; v < V; v++) vid[v] = col[v];
  yield "columns";
  const first = new Uint8Array(V); // the vertex that writes its column
  { const done = new Uint8Array(U); for (let v = 0; v < V; v++) if (!done[col[v]]) { done[col[v]] = 1; first[v] = 1; } }
  const [W, H] = vatPacked(U, F, maxSize);
  const posData = new Uint16Array(W * H * 4);
  // pose every frame of every clip and write the skinned vertices
  const mixer = new THREE.AnimationMixer(model);
  const S = new Float32Array(16), A = new THREE.Matrix4(), An = new THREE.Matrix3();
  // one row: the pose, then its vertices in chunks (a step each: OW13d, the big kinds' rows took > 10 ms at 4x)
  const writeFrame = function* (row: number): Generator<string, void, unknown> {
    model.updateMatrixWorld(true);
    yield "pose";
    for (let mi = 0; mi < meshes.length; mi++) {
      const m = meshes[mi];
      const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
      if (sk) { sk.skeleton.update(); A.multiplyMatrices(m.matrixWorld, sk.bindMatrixInverse); } else A.copy(m.matrixWorld);
      An.getNormalMatrix(A);
      const a = A.elements, an = An.elements, bm = sk?.skeleton.boneMatrices;
      const si = sk?.geometry.attributes.skinIndex, sw = sk?.geometry.attributes.skinWeight;
      const bp = bindP[mi], bn = bindN[mi], o = offs[mi], cnt = bp.length / 3;
      for (let i = 0; i < cnt; i++) {
        if (i > 0 && i % ROW_CHUNK === 0) yield "row";
        if (!first[o + i]) continue;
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
        const t = (row * U + col[o + i]) * 4;
        posData[t] = THREE.DataUtils.toHalfFloat(X); posData[t + 1] = THREE.DataUtils.toHalfFloat(Y); posData[t + 2] = THREE.DataUtils.toHalfFloat(Z);
        posData[t + 3] = octEncode(NX, NY, NZ);
      }
    }
  };
  for (let ci = 0; ci < layout.length; ci++) {
    const lc = layout[ci], clip = clips[ci] ?? clips[0];
    if (!clip) { for (let f = 0; f <= lc.frames; f++) { yield* writeFrame(lc.start + f); yield "row"; } continue; }
    const act = mixer.clipAction(clip);
    if (!lc.loop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    act.play(); // (binds the clip's tracks to the bones: its own step)
    yield "action";
    for (let f = 0; f <= lc.frames; f++) {
      // (posed again after a pause: another kind's bake may have run in between, on its own model)
      mixer.setTime(Math.min(bakeTime(clip.duration, f, lc.frames), lc.loop ? clip.duration : clip.duration - 1e-4));
      yield* writeFrame(lc.start + f);
      yield "row";
    }
    act.stop();
    yield "action";
  }
  // (no uncacheRoot: 20-30 ms in one go at 4x, and the mixer and its bindings are dropped with this bake anyway)
  mixer.stopAllAction();
  yield "mixer";
  // one index list per material (a material shared by several meshes is one), then one group per draw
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
  const mats = [...byMat.keys()];
  yield "index";
  // a material whose vertices are all white (no colour attribute, or all 1) shades the same with or without colours
  const white = (m: THREE.Material) => byMat.get(m)!.every((v) => col3[v * 3] === 1 && col3[v * 3 + 1] === 1 && col3[v * 3 + 2] === 1);
  const descs = mats.map((m) => matDesc(m, white(m)));
  let groups = merge ? mergeGroups(descs) : mats.map((_, i) => [i]);
  // each vertex's member index in its draw; a vertex two members of one draw use (none in glTF: a primitive has its
  // own vertices) would need two: then nothing merges
  const aMat = new Float32Array(V).fill(-1);
  const assign = () => {
    for (const g of groups) for (let k = 0; k < g.length; k++) for (const v of byMat.get(mats[g[k]])!) {
      if (aMat[v] >= 0 && aMat[v] !== k) return false;
      aMat[v] = k;
    }
    return true;
  };
  if (!assign()) { groups = mats.map((_, i) => [i]); aMat.fill(0); }
  yield "members";
  const texOf = new Map<string, THREE.Texture>();
  for (const m of mats) for (const k of MAP_KINDS) { const t = (m as THREE.MeshStandardMaterial)[k] as THREE.Texture | null; if (t) texOf.set(texId(t), t); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(restPos, 3));
  geometry.setAttribute("aVid", new THREE.BufferAttribute(vid, 1));
  geometry.setAttribute("aArmor", new THREE.BufferAttribute(armor, 1));
  geometry.setAttribute("aMat", new THREE.BufferAttribute(aMat.map((x) => Math.max(0, x)), 1));
  if (bm) {
    const mk = new Float32Array(V * 4);
    for (let v = 0; v < V; v++) { mk[v * 4] = bm.x[v]; mk[v * 4 + 1] = bm.y[v]; mk[v * 4 + 2] = bm.z[v]; mk[v * 4 + 3] = bm.w[v]; }
    geometry.setAttribute("aMask", new THREE.BufferAttribute(mk, 4));
  }
  if (anyUv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (anyColor) geometry.setAttribute("color", new THREE.BufferAttribute(col3, 3));
  yield "attributes";
  const index: number[] = [];
  const draws: VatDraw[] = [];
  for (const g of groups) {
    const start = index.length;
    for (const mi of g) for (const i of byMat.get(mats[mi])!) index.push(i);
    geometry.addGroup(start, index.length - start, draws.length);
    const sl = mapSlots(descs, g);
    const slots = {} as VatDraw["slots"];
    for (const k of MAP_KINDS) slots[k] = { textures: sl[k].textures.map((id) => texOf.get(id)!), slot: sl[k].slot };
    draws.push({ members: g.map((mi) => mats[mi]), slots });
  }
  geometry.setIndex(index);
  yield "draws";
  const pos = new THREE.DataTexture(posData, W, H, THREE.RGBAIntegerFormat, THREE.UnsignedShortType);
  pos.internalFormat = "RGBA16UI";
  pos.minFilter = pos.magFilter = THREE.NearestFilter;
  pos.generateMipmaps = false;
  pos.needsUpdate = true;
  return { geometry, draws, pos, width: W, verts: U, clips: layout, bytes: posData.byteLength };
}

/** A battle LOD's per-vertex mask (docs/art/README.md "Battle LODs": x armour, y owner paint, z metalness, w roughness),
 *  split by channel, or null when any of `meshes` has none (an ordinary model: armour from its rules, paint by material). */
export function battleMask(meshes: THREE.Mesh[]): { x: Float32Array; y: Float32Array; z: Float32Array; w: Float32Array } | null {
  if (!meshes.length || meshes.some((m) => !m.geometry.attributes._mask)) return null;
  let n = 0;
  for (const m of meshes) n += m.geometry.attributes.position.count;
  const out = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), w: new Float32Array(n) };
  let o = 0;
  for (const m of meshes) {
    const a = m.geometry.attributes._mask, c = m.geometry.attributes.position.count;
    for (let i = 0; i < c; i++, o++) { out.x[o] = a.getX(i); out.y[o] = a.getY(i); out.z[o] = a.getZ(i); out.w[o] = a.getW(i); }
  }
  return out;
}

/** The VAT read in the vertex shader (PERF-1: one RGBA16UI texture; position = three half floats, normal octahedral). */
const VAT_VERT_DECL = `uniform highp usampler2D vatPos; uniform int vatW; uniform int vatU; uniform int vatLast;
attribute float aVid; attribute vec4 aAnim; attribute vec4 aPaint; attribute float aArmor; varying vec3 vPaint; varying float vFade;
varying float vArmor; varying float vTier;
uvec4 vatAt(int f) { int i = min(f, vatLast) * vatU + int(aVid + 0.5); return texelFetch(vatPos, ivec2(i - (i / vatW) * vatW, i / vatW), 0); }
vec3 vatHalf(uvec4 t) { return vec3(unpackHalf2x16(t.r).x, unpackHalf2x16(t.g).x, unpackHalf2x16(t.b).x); }
${OCT_GLSL}
vec3 vatP(float r) { int f = int(floor(r)); return mix(vatHalf(vatAt(f)), vatHalf(vatAt(f + 1)), fract(r)); }
vec3 vatN(float r) { int f = int(floor(r)); return mix(vatOct(vatAt(f).a), vatOct(vatAt(f + 1).a), fract(r)); }`;

/** Replaces every `a` by `b` in `src`, which must hold it (a three.js chunk changed: fail loudly, never draw wrong). */
function must(src: string, a: string, b: string): string {
  if (!src.includes(a)) throw new Error(`castleVat: shader text not found: ${a}`);
  return src.split(a).join(b);
}

/** A kind's draw made to read the VAT (and, for `paint` members, the instance's side colour). One member: its own
 *  material. Several (castleVatMerge.ts): one material, each fragment shaded with its vertex's member's colour, roughness,
 *  metalness, emissive, normal scale, paint and textures. */
function vatMaterial(draw: VatDraw, b: Baked, paintOf: (m: THREE.Material) => boolean, hasColor: boolean, file: string): THREE.Material {
  const members = draw.members, N = members.length, merged = N > 1;
  const src = members[0];
  const m = src.clone();
  const paints = members.map(paintOf);
  (m as THREE.MeshStandardMaterial).vertexColors = hasColor && members.some((x) => x.vertexColors);
  const counts = MAP_KINDS.map((k) => draw.slots[k].textures.length);
  if (merged) for (const k of MAP_KINDS) (m as any)[k] = draw.slots[k].textures[0] ?? null;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.vatPos = { value: b.pos };
    sh.uniforms.vatW = { value: b.width };
    sh.uniforms.vatU = { value: b.verts };
    sh.uniforms.vatLast = { value: vatRows(b.clips) - 1 };
    Object.assign(sh.uniforms, tierUniforms(file, TIER_GAIN));
    const vs = sh.vertexShader;
    sh.vertexShader = vs.replace("#include <common>", `#include <common>
${VAT_VERT_DECL}${merged ? "\nattribute float aMat; flat varying int vMat;" : ""}`)
      .replace("#include <beginnormal_vertex>", `vec3 objectNormal = normalize(mix(vatN(aAnim.x), vatN(aAnim.y), aAnim.z));
vec3 vatPosition = mix(vatP(aAnim.x), vatP(aAnim.y), aAnim.z);
vPaint = aPaint.rgb; vFade = aAnim.w; vTier = aPaint.w; vArmor = aArmor;${merged ? " vMat = int(aMat + 0.5);" : ""}`)
      .replace("#include <begin_vertex>", "vec3 transformed = vatPosition;");
    if (sh.vertexShader === vs || !sh.vertexShader.includes("vatPosition;")) throw new Error("castleVat: shader chunks not found");
    const dissolve = "if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;";
    let fs = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vPaint; varying float vFade;
${TIER_FRAG_DECL}`);
    if (!merged) {
      const paint = paints[0];
      sh.fragmentShader = must(fs, "#include <map_fragment>", `${dissolve}
${paint ? "diffuseColor.rgb = vPaint;" : ""}
#include <map_fragment>
${paint ? TIER_PAINT_FRAG : TIER_FRAG}`);
      return;
    }
    // merged: per-member values by the vertex's member index
    const S = members as THREE.MeshStandardMaterial[];
    sh.uniforms.vatMDiffuse = { value: S.map((x) => x.color.clone()) };
    sh.uniforms.vatMRough = { value: S.map((x) => x.roughness) };
    sh.uniforms.vatMMetal = { value: S.map((x) => x.metalness) };
    sh.uniforms.vatMEmissive = { value: S.map((x) => x.emissive.clone().multiplyScalar(x.emissiveIntensity)) };
    sh.uniforms.vatMNScale = { value: S.map((x) => x.normalScale.clone()) };
    sh.uniforms.vatMPaint = { value: paints.map((p) => (p ? 1 : 0)) };
    let decl = `flat varying int vMat;
uniform vec3 vatMDiffuse[${N}]; uniform float vatMRough[${N}]; uniform float vatMMetal[${N}]; uniform vec3 vatMEmissive[${N}];
uniform vec2 vatMNScale[${N}]; uniform float vatMPaint[${N}];`;
    const chunk = (name: string) => (THREE.ShaderChunk as Record<string, string>)[name];
    const uvOf: Record<MapKind, string> = { map: "vMapUv", normalMap: "vNormalMapUv", roughnessMap: "vRoughnessMapUv", metalnessMap: "vMetalnessMapUv", emissiveMap: "vEmissiveMapUv" };
    const picked: Partial<Record<MapKind, (c: string) => string>> = {};
    for (const k of MAP_KINDS) {
      const { textures, slot } = draw.slots[k];
      if (!textures.length) continue;
      sh.uniforms[`vatMSlot_${k}`] = { value: slot.slice() };
      for (let t = 1; t < textures.length; t++) { sh.uniforms[slotUniform(k, t)] = { value: textures[t] }; decl += `\nuniform sampler2D ${slotUniform(k, t)};`; }
      decl += `\nuniform int vatMSlot_${k}[${N}];\n${pickGlsl(k, textures.length)}`;
      picked[k] = (c) => must(c, `texture2D( ${k}, ${uvOf[k]} )`, `vatPick_${k}( ${uvOf[k]} )`);
    }
    const id = (c: string) => c;
    fs = must(fs, "void main() {", `${decl}
void main() {`);
    fs = must(fs, "vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( vatMDiffuse[vMat], opacity );");
    fs = must(fs, "vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = vatMEmissive[vMat];");
    fs = must(fs, "#include <map_fragment>", `${dissolve}
if (vatMPaint[vMat] > 0.5) diffuseColor.rgb = vPaint;
${(picked.map ?? id)(chunk("map_fragment"))}
if (vatMPaint[vMat] > 0.5) {
${TIER_PAINT_FRAG}
} else {
${TIER_FRAG}
}`);
    fs = must(fs, "#include <roughnessmap_fragment>", must((picked.roughnessMap ?? id)(chunk("roughnessmap_fragment")),
      "float roughnessFactor = roughness;", "float roughnessFactor = vatMRough[vMat];"));
    fs = must(fs, "#include <metalnessmap_fragment>", must((picked.metalnessMap ?? id)(chunk("metalnessmap_fragment")),
      "float metalnessFactor = metalness;", "float metalnessFactor = vatMMetal[vMat];"));
    fs = must(fs, "#include <emissivemap_fragment>", (picked.emissiveMap ?? id)(chunk("emissivemap_fragment")));
    // a member without a normal map keeps its own normal (not the flat map's tbn * (0, 0, 1): its rounding shows)
    const nm = must((picked.normalMap ?? id)(chunk("normal_fragment_maps")), "mapN.xy *= normalScale;", "mapN.xy *= vatMNScale[vMat];");
    fs = must(fs, "#include <normal_fragment_maps>", picked.normalMap
      ? must(nm, "normal = normalize( tbn * mapN );", "if (vatMSlot_normalMap[vMat] >= 0) normal = normalize( tbn * mapN );") : nm);
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => (merged ? `castle-vat2-m${N}-${counts.join(".")}` : `castle-vat2-${paints[0] ? 1 : 0}`);
  return m;
}

/** A battle LOD's one draw (docs/art/README.md "Battle LODs"): its one material (the colour atlas) reading the VAT, with
 *  what the merged materials used to say per vertex (`aMask`): y = 1 takes the instance's side colour (as a `paint`
 *  member did: the colour, times the atlas), x the tier armour (as aArmor), z metalness, w roughness. */
/** What a battle LOD's normal atlas carries in its blue channel (tools/battle-lod merge.ts: material extras). */
export function battleBlue(src: THREE.Material, hasNormalMap: boolean): "rough" | null {
  if (!hasNormalMap) return null;
  return src.userData?.battleRough ? "rough" : null;
}

export function battleMaterial(src: THREE.Material, b: Baked, hasColor: boolean, file: string): THREE.Material {
  const m = src.clone() as THREE.MeshStandardMaterial;
  m.vertexColors = hasColor && (src as THREE.MeshStandardMaterial).vertexColors;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.vatPos = { value: b.pos };
    sh.uniforms.vatW = { value: b.width };
    sh.uniforms.vatU = { value: b.verts };
    sh.uniforms.vatLast = { value: vatRows(b.clips) - 1 };
    Object.assign(sh.uniforms, tierUniforms(file, TIER_GAIN));
    const vs = sh.vertexShader;
    sh.vertexShader = must(must(must(vs, "#include <common>", `#include <common>
${VAT_VERT_DECL}
attribute vec4 aMask; varying vec4 vMask;`), "#include <beginnormal_vertex>", `vec3 objectNormal = normalize(mix(vatN(aAnim.x), vatN(aAnim.y), aAnim.z));
vec3 vatPosition = mix(vatP(aAnim.x), vatP(aAnim.y), aAnim.z);
vPaint = aPaint.rgb; vFade = aAnim.w; vTier = aPaint.w; vArmor = aArmor; vMask = aMask;`), "#include <begin_vertex>", "vec3 transformed = vatPosition;");
    const dissolve = "if (vFade < 0.999 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;";
    let fs = must(sh.fragmentShader, "#include <common>", `#include <common>
varying vec3 vPaint; varying float vFade; varying vec4 vMask;
${TIER_FRAG_DECL}`);
    fs = must(fs, "#include <map_fragment>", `${dissolve}
if (vMask.w < 0.0 && !gl_FrontFacing) discard; // (a one-sided part of a two-sided merge: tools/battle-lod)
if (vMask.y > 0.5) diffuseColor.rgb = vPaint;
#include <map_fragment>
if (vMask.y > 0.5) {
${TIER_PAINT_FRAG}
} else {
${TIER_FRAG}
}`);
    // roughness: the normal atlas' blue per texel (its normal's z rebuilt from x, y), or an ORM atlas (glTF metallicRoughness:
    // G roughness, B metalness, Minotaur), else the vertex's _MASK (tools/battle-lod)
    const blue = battleBlue(src, !!m.normalMap), rough = blue === "rough", orm = !!m.roughnessMap;
    fs = must(fs, "#include <roughnessmap_fragment>", must(THREE.ShaderChunk.roughnessmap_fragment, "float roughnessFactor = roughness;",
      rough ? "float roughnessFactor = texture2D( normalMap, vNormalMapUv ).b;" : orm ? "float roughnessFactor = roughness;" : "float roughnessFactor = abs(vMask.w);"));
    if (blue) fs = must(fs, "#include <normal_fragment_maps>", must(THREE.ShaderChunk.normal_fragment_maps,
      "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
      "vec3 mapN = vec3( texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0 ); mapN.z = sqrt( max( 0.0, 1.0 - dot( mapN.xy, mapN.xy ) ) );"));
    fs = must(fs, "#include <metalnessmap_fragment>", must(THREE.ShaderChunk.metalnessmap_fragment, "float metalnessFactor = metalness;",
      orm ? "float metalnessFactor = metalness;" : "float metalnessFactor = vMask.z;"));
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => `castle-vat2-battle-${battleBlue(src, !!m.normalMap) ?? "none"}-${m.roughnessMap ? "orm" : "mask"}`;
  return m;
}

/** All units of one creature kind, one InstancedMesh (Horde's API: kill / update / ready / count). */
export class VatHorde {
  readonly group = new THREE.Group();
  ready = false;
  /** VAT texture bytes (OW13a: ≤ 6 MB a kind, ≤ 24 MB all kinds, with the battle LODs). */
  bytes = 0;
  /** The VAT texture's longer side (px; OW13a ≤ 4096). */
  vatSide = 0;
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

  /** Each row's bake rate (bakeRates; review pages may set the rates of before OW13c for an A/B). */
  rates: (hasMarch: boolean) => (number | undefined)[] = bakeRates;

  /** `slicer`: bake a few rows a frame (the game, OW13d); none: all at once (tests, review pages). */
  async load(url: string, maxTextureSize = 4096, slicer: BakeSlicer | null = null): Promise<void> {
    const c = await loadCharacter(url, this.spec);
    stowSpareArrow(c.model); // the Archer's spare arrow off the ground (live review r1)
    const gait = c.clips.get(this.spec?.gait ?? "walk") ?? c.clips.get("walk") ?? [...c.clips.values()][0] ?? null;
    const atk = c.clips.get(this.spec?.attack ?? "attack") ?? null;
    const die = c.clips.get("die") ?? null;
    const shriek = c.clips.get("shriek") ?? null;
    const file = url.replace(/^.*\//, "").replace(/(-battle)?\.glb$/, "");
    // walking kinds: the march clip (the Centaur's code gallop, else the Mixamo run reshaped to the march stride)
    const look = this.spec ? MARCH_LOOKS[this.spec.model] : undefined, stride = MARCH_STRIDE[this.kind], run = c.clips.get("run");
    const march = stride == null ? null : c.clips.get("gallop") ?? (look && run ? marchClip(c.model, run, c.unit, look) : null);
    // gait and march at GAIT_FPS, attack / die / shriek at VAT_FPS (OW13c); baked a slice a frame (OW13d)
    const steps = bakeVatSteps(c.model, [gait, atk ?? gait, die ?? gait, ...(shriek ? [shriek] : march ? [march] : [])], c.unit,
      [true, true, !die, ...(shriek || march ? [true] : [])], maxTextureSize, file, this.rates(!!march && !shriek));
    const b = this.baked = slicer ? await slicer.run(steps) : drain(steps);
    this.hasAtk = !!atk; this.hasDie = !!die; this.hasShriek = !!shriek;
    this.hasMarch = !!march && !shriek;
    // each gait clip's own stride (heights a cycle) and left contact, measured once on its planted feet
    if (stride != null) for (const [row, clip] of [[MOVE, gait], [MARCH, this.hasMarch ? march : null]] as const) {
      const p = clip ? gaitProfile(c.model, clip, c.unit) : null;
      if (clip && p && p.strideH > 0) this.gaits[row] = { duration: clip.duration, contact: p.contact, strideH: p.strideH };
    }
    this.bytes = b.bytes;
    this.vatSide = Math.max(b.width, b.pos.image.height);
    this.perHeight = c.perHeight;
    const paint = this.spec?.paint ? new RegExp(this.spec.paint, "i") : null;
    const hasColor = !!b.geometry.attributes.color;
    // a battle LOD (its `aMask`): one material, the mask says paint, armour, metal and roughness per vertex
    const battle = !!b.geometry.attributes.aMask && b.draws.length === 1 && b.draws[0].members.length === 1;
    const mats = battle ? [battleMaterial(b.draws[0].members[0], b, hasColor, file)]
      : b.draws.map((d) => vatMaterial(d, b, (m) => !!paint?.test(m.name), hasColor, file));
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

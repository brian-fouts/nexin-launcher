// Castle Squabble battle LODs (docs/art/castle-squabble.md "Step 10 brief", docs/art/README.md "Battle LODs"): builds
// one kind's `<model>-battle.glb` from its game LOD, and renders the review (old vs battle LOD through the game's own
// CastleUnits / VatHorde, at the same pose). Runs in a browser on the dev server, never in the game.
//   ?mode=build&kind=<CASTLE_ROSTER key>   -> window.__out = { glb (base64), stats }
//   ?mode=ab&kind=<key>&zoom=<px a unit>   -> window.__out = { png (base64), numbers }
//   ?mode=motion&kind=<key>&clip=<row>     -> window.__out = { frames: [png base64...] }
// Driven by save.mjs (headless Chrome, muted).
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { loadCharacter, modelUrl } from "../../src/td/render/horde";
import { armourMask } from "../../src/games/castleUnitTier";
import { makeArrow } from "../../src/art/arrowProp";
import { handBones } from "../../src/td/art/handWeapon";
import { SHOOT } from "../../src/games/arrowFlightLogic";
import { AO, mergeCharacter, simplifyGeo, vatColumns } from "./merge";
import { VatHorde } from "../../src/games/castleVat";
import { MeshoptSimplifier } from "meshoptimizer";
import { review, motion } from "./review";

const q = new URLSearchParams(location.search);
if (q.get("ao")) AO.share = Number(q.get("ao"));
const out: Record<string, unknown> = {};
(window as any).__out = null;

const b64 = (buf: ArrayBuffer) => {
  const u = new Uint8Array(buf); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The archer's nocked arrow: a bone under the model root that sits on the string (nock at the drawing hand, 70 % to
 *  its index knuckle; pointing at the bow hand, 40 % to its middle knuckle: arrowFlightLogic HANDS' rule), scale 1 from
 *  SHOOT.nocked to SHOOT.release in `shoot`, 0 everywhere else (rest scale 0: every other clip leaves it hidden). */
function nockArrow(root: THREE.Object3D, inner: THREE.Object3D, clips: Map<string, THREE.AnimationClip>, unit: number) {
  const shoot = clips.get("shoot");
  if (!shoot) throw new Error("archer: no shoot clip");
  const bone = new THREE.Bone(); bone.name = "battleNock";
  inner.add(bone);
  const arrow = makeArrow(); // metres, nock at 0, along +z
  arrow.scale.setScalar(unit / 1.7); // Erika ~1.7 m
  arrow.traverse((o) => { const m = (o as THREE.Mesh); if (m.isMesh) (m.material as THREE.MeshStandardMaterial).side = THREE.FrontSide; });
  bone.add(arrow);
  const R = handBones(root, "Right"), L = handBones(root, "Left");
  const mixer = new THREE.AnimationMixer(root);
  const act = mixer.clipAction(shoot); act.play();
  const fps = 30, n = Math.round(shoot.duration * fps);
  const times: number[] = [], pos: number[] = [], quat: number[] = [], sc: number[] = [], st: number[] = [];
  const p = (o: THREE.Object3D | null) => o!.getWorldPosition(new THREE.Vector3());
  const invInner = new THREE.Matrix4();
  const zf = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= n; i++) {
    const t = Math.min(shoot.duration, i / fps);
    mixer.setTime(t); root.updateMatrixWorld(true);
    const nock = p(R.wrist).lerp(p(R.index), 0.7), grip = p(L.wrist).lerp(p(L.middle), 0.4);
    invInner.copy(inner.matrixWorld).invert();
    nock.applyMatrix4(invInner); grip.applyMatrix4(invInner);
    const d = grip.sub(nock).normalize();
    const qq = new THREE.Quaternion().setFromUnitVectors(zf, d);
    times.push(t); pos.push(nock.x, nock.y, nock.z); quat.push(qq.x, qq.y, qq.z, qq.w);
  }
  act.stop(); mixer.stopAllAction(); mixer.uncacheRoot(root); root.updateMatrixWorld(true); // back to the rest pose
  // visible from the nock to the loose (a step: no shrinking arrow)
  for (const [t, s] of [[0, 0], [SHOOT.nocked, 1], [SHOOT.release + 1e-3, 0]] as const) { st.push(t); sc.push(s, s, s); }
  shoot.tracks.push(new THREE.VectorKeyframeTrack("battleNock.position", times, pos),
    new THREE.QuaternionKeyframeTrack("battleNock.quaternion", times, quat),
    new THREE.VectorKeyframeTrack("battleNock.scale", st, sc, THREE.InterpolateDiscrete));
  // rest: at the model root, scale 1 while the mesh is merged (its inverse is taken there), then hidden (scale 0)
  return { bone, hide: () => bone.scale.setScalar(0) };
}

async function build(kind: string) {
  const spec = CASTLE_ROSTER[kind];
  const c = await loadCharacter(modelUrl(spec.model), spec);
  const root = c.model, inner = root.children[0];
  root.updateMatrixWorld(true);
  const nock = spec.model === "archer" ? nockArrow(root, inner, c.clips, c.unit) : null;
  if (nock) { nock.bone.updateMatrixWorld(true); }
  // the meshes castleVat bakes, in its order (visible, traverse order)
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible) meshes.push(m); });
  // the armour mask as castleVat computes it today: at rest, before the nocked arrow (it is not in today's game)
  const armour = armourMask(spec.model, meshes);
  const paint = spec.paint ? new RegExp(spec.paint, "i") : null;
  const merged = mergeCharacter(root, meshes, armour, (m) => !!paint?.test(m.name), spec.model === "archer" ? /^mixamorigarrow/ : null, inner);
  // swap every mesh (shown or hidden, the weapon's too) for the merged one
  const all: THREE.Object3D[] = [];
  inner.traverse((o) => { if ((o as THREE.Mesh).isMesh) all.push(o); });
  for (const o of all) o.parent?.remove(o);
  const bones = merged.mesh.userData.bindBones as THREE.Bone[], inv = merged.mesh.userData.bindInverses as THREE.Matrix4[];
  delete merged.mesh.userData.bindBones; delete merged.mesh.userData.bindInverses;
  inner.add(merged.mesh);
  inner.updateMatrixWorld(true);
  merged.mesh.bind(new THREE.Skeleton(bones, inv), merged.mesh.matrixWorld);
  nock?.hide();
  // clean empty groups left by the weapon (attachToHand's group under the wrist)
  const empty: THREE.Object3D[] = [];
  inner.traverse((o) => { if (o.type === "Group" && o !== inner && !o.children.length) empty.push(o); });
  for (const o of empty) o.parent?.remove(o);
  inner.userData.battle = { unit: c.unit, model: spec.model, kind };
  const clips = [...c.clips.values()];
  const exportGlb = async () => await new GLTFExporter().parseAsync(inner, { binary: true, animations: clips, onlyVisible: false }) as ArrayBuffer;
  // the VAT this file bakes (castleVat, the game's own code, from the file as written)
  const vatBytes = async (buf: ArrayBuffer) => {
    const url = URL.createObjectURL(new Blob([buf], { type: "model/gltf-binary" }));
    try { const h = new VatHorde(kind, 1, CASTLE_ROSTER); await h.load(url); return h.bytes; } finally { URL.revokeObjectURL(url); }
  };
  const CAP = 2 * 1048576;
  const full = merged.mesh.geometry;
  let glb = await exportGlb(), bytes = await vatBytes(glb), ratio = 1;
  let best = full;
  const forced = q.get("ratio") ? Number(q.get("ratio")) : null;
  // over the cap (OW13 <= 2 MB): simplify (meshoptimizer; props locked; the Harpy's open edges, i.e. its feather and
  // wing outline, locked) only as far as needed, whole-mesh by error so the smallest detail goes first
  if (forced != null || bytes > CAP) {
    await MeshoptSimplifier.ready;
    let lo = 0.2, hi = 1;
    if (forced != null) { lo = hi = forced; }
    for (let it = 0; it < (forced != null ? 1 : 8); it++) {
      const r = forced ?? (lo + hi) / 2;
      merged.mesh.geometry = simplifyGeo(full, MeshoptSimplifier, r, spec.model === "harpy", Number(q.get("err") ?? 0.05));
      const g2 = await exportGlb(), b2 = await vatBytes(g2);
      if (b2 <= CAP || forced != null) { glb = g2; bytes = b2; ratio = r; lo = r; best = merged.mesh.geometry; } else hi = r;
      if (forced == null && hi - lo < 0.01) break;
    }
  }
  const geo = (merged.mesh.geometry = best);
  return { glb: b64(glb), stats: { ...merged.stats, ratio: +ratio.toFixed(3), trisOut: geo.index!.count / 3, vertsOut: geo.attributes.position.count,
    vatColumns: vatColumns(geo), vatMB: +(bytes / 1048576).toFixed(3), clips: clips.map((k) => `${k.name}:${k.duration.toFixed(2)}`), unit: c.unit, glbKB: Math.round(glb.byteLength / 1024) },
    atlas: merged.atlas.toDataURL("image/png").split(",")[1] };
}

(async () => {
  try {
    const mode = q.get("mode") ?? "build", kind = q.get("kind") ?? "footman";
    if (mode === "build") Object.assign(out, await build(kind));
    else if (mode === "ab") Object.assign(out, await review(kind, q));
    else if (mode === "motion") Object.assign(out, await motion(kind, q));
  } catch (e) {
    out.error = String((e as Error)?.stack ?? e);
  }
  (window as any).__out = out;
})();

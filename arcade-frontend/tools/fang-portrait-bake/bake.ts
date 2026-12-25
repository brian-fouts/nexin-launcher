// Offline bake of Of Fire and Fang's follower portraits (art brief 14, "Portrait frames"): the Ready tiles' head-and-
// shoulders busts, rendered from the game's own models as they are (fang-worker, fang-worker-girl, fang-soldier with
// each weapon's prop bone shown, exactly as setWeapon shows it in the game; no dye: villagers wear no player colour).
// One rig for all: three-quarter front (35 degrees off the face, the other side for the axe and pike; 6 above), a long lens, a warm key from the upper left,
// a cool moon rim from behind, on dark iron #1d1b19 with a faint vignette. A soldier stands in a picked moment of his
// own clips (PORTRAITS) and his frame widens just enough that his weapon's tip shows. Output: 128 px frames portrait-worker, portrait-worker-girl, portrait-soldier-<weapon>,
// in a column beside the Build atlas's cells (public/sprites/of-fire-and-fang-build), saved by save.py. Runs in a browser, never in the game.
// Run: arcade-frontend dev server with the private art reachable at /art, then
// tools/fang-portrait-bake/save.py <base url> public/sprites/of-fire-and-fang-build (after any Build re-bake too).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PROP_BONES, PROP_KIT, WEAPONS, type Weapon } from "../../src/games/fangLogic";
import { REPAIR_FRAME } from "../../src/games/fangIcons";

export const PORTRAIT = 128;
const SS = 4; // rendered at 4x, downsampled into the frame
const BG = "#1d1b19";
/** The frames, in atlas order. The soldier's four weapons (N17) each get one: the Ready tile shows his weapon. */
export interface Portrait {
  key: string; model: string; w?: Weapon; clip: string; t: number;
  /** the camera: degrees round to the model's left (negative: his right), and above */
  az: number; el?: number;
  /** the chest line under the neck, as a share of the body's height (default 0.13) */
  chest?: number;
  /** crop to the crown-to-chest height with the face centred (shoulders may leave the frame) */
  face?: boolean;
  /** turn the prop about his grip so its tip sits at this frame point, `near` m in front of the grip */
  aim?: { to: [number, number]; near: number };
}
export const PORTRAITS: Portrait[] = [
  { key: "portrait-worker", model: "fang-worker", clip: "idle", t: 0.6, az: 35 },
  { key: "portrait-worker-girl", model: "fang-worker-girl", clip: "idle", t: 0.6, az: 35, chest: 0.035, face: true },
  // three-quarter front, face shown, the weapon crossing the frame with its tip inside (art 14 rounds 1-2): the bow
  // turned in front of him, upper limb at the top; the sword level in guard, from a little below the brim; the axe
  // drawn back by his head; the pike turned about his grip until the leaf head sits in the top corner (a 3.4 m pike
  // never fits a bust in any of his clips)
  { key: "portrait-soldier-bow", model: "fang-soldier", w: "bow", clip: "idle_bow", t: 6.75, az: -35, aim: { to: [0.68, 0.04], near: 0.4 } },
  { key: "portrait-soldier-sword", model: "fang-soldier", w: "sword", clip: "guard_sword", t: 1.0, az: -25, el: -6 },
  { key: "portrait-soldier-axe", model: "fang-soldier", w: "axe", clip: "attack_axe", t: 0.47, az: -35 },
  { key: "portrait-soldier-pike", model: "fang-soldier", w: "pike", clip: "idle_pike", t: 3.0, az: -35, aim: { to: [0.88, 0.1], near: 0 } },
];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(PORTRAIT * SS, PORTRAIT * SS);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0x8a96aa, 0x2a2420, 0.8)); // low fill: the iron dark stays dark
const key = new THREE.DirectionalLight(0xffd6a0, 4.6); scene.add(key); // warm key, upper left of the frame
const rim = new THREE.DirectionalLight(0x9db4e6, 3.4); scene.add(rim); // cool moon rim from behind, right
const rim2 = new THREE.DirectionalLight(0x9db4e6, 1.4); scene.add(rim2); // and a weaker one behind, left
const cam = new THREE.PerspectiveCamera(14, 1, 0.1, 100);

/** Where the camera stands for a model facing +Z: `az` degrees round to the model's left (its face turns toward the
 *  frame's left, into the key), `el` above. The lights ride with the camera. */
function place(target: THREE.Vector3, dist: number, az = 35, el = 6) {
  const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  cam.position.copy(target).addScaledVector(dir, dist); cam.lookAt(target);
  cam.near = dist / 20; cam.far = dist * 20; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  const fwd = dir.clone(); // from the subject toward the camera
  key.position.copy(target).addScaledVector(right, -5).addScaledVector(up, 6).addScaledVector(fwd, 4); key.target.position.copy(target);
  rim.position.copy(target).addScaledVector(right, 4).addScaledVector(up, 3).addScaledVector(fwd, -6); rim.target.position.copy(target);
  rim2.position.copy(target).addScaledVector(right, -4).addScaledVector(up, 2).addScaledVector(fwd, -6); rim2.target.position.copy(target);
  key.target.updateMatrixWorld(); rim.target.updateMatrixWorld(); rim2.target.updateMatrixWorld();
}

/** Skinned vertices in world space, with the bone that weighs most on each. */
function skinnedPoints(root: THREE.Object3D, every = 1): { p: THREE.Vector3; bone: string }[] {
  const out: { p: THREE.Vector3; bone: string }[] = [];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || !m.visible) return;
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += every) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const p = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld);
      out.push({ p, bone: m.skeleton.bones[best]?.name ?? "" });
    }
  });
  return out;
}

/** The weapon's metal as forged iron (art 14 round 1: the axe blade read pale, like cloth). The soldier's one material
 *  paints his blades a rough, non-metal mid grey with the cloth's normal map, which a warm key lights to a pale
 *  tan. For the portrait only, the weapon's grey triangles (the albedo under them: grey, not the haft's brown) move
 *  to their own skinned mesh on the same skeleton: dark iron, a little metal, smooth, no normal map, and the cutting
 *  edge (the metal farthest from the haft's line) painted bright. The GLB is untouched. */
function forgeIron(root: THREE.Object3D, w: Weapon) {
  let mesh: THREE.SkinnedMesh | null = null;
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  const m = mesh as THREE.SkinnedMesh | null;
  if (!m || !m.geometry.index) return undefined;
  const geo = m.geometry, mat = m.material as THREE.MeshStandardMaterial, map = mat.map?.image as CanvasImageSource & { width: number; height: number };
  if (!map) return undefined;
  const cv = document.createElement("canvas"); cv.width = map.width; cv.height = map.height;
  const cg = cv.getContext("2d", { willReadFrequently: true })!; cg.drawImage(map, 0, 0);
  const tex = cg.getImageData(0, 0, cv.width, cv.height).data;
  const boneI = m.skeleton.bones.findIndex((b) => b.name === THREE.PropertyBinding.sanitizeNodeName(PROP_BONES[w]));
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, uv = geo.attributes.uv, pos = geo.attributes.position, idx = geo.index!;
  const dom = (i: number) => { let b = 0, bw = -1; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > bw) { bw = x; b = si.getComponent(i, k); } } return b; };
  const albedo = (u: number, v: number) => {
    const x = Math.min(cv.width - 1, Math.floor((u - Math.floor(u)) * cv.width)), y = Math.min(cv.height - 1, Math.floor((v - Math.floor(v)) * cv.height)), o = (y * cv.width + x) * 4;
    return [tex[o], tex[o + 1], tex[o + 2]];
  };
  const keep: number[] = [], iron: number[] = [], wood: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    if (dom(a) !== boneI || dom(b) !== boneI || dom(c) !== boneI) { keep.push(a, b, c); continue; }
    const [r, , bl] = albedo((uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3);
    const grey = Math.abs(r - bl) < 14 && r > 85;
    (grey ? iron : keep).push(a, b, c);
    if (!grey) wood.push(a, b, c);
  }
  if (!iron.length) return undefined;
  // the haft's line in bind space: the grip (the prop bone at rest) to its farthest wood vertex
  const grip = new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[boneI].clone().invert());
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  let far = -1; const end = new THREE.Vector3();
  for (const i of wood.length ? wood : iron) { p.fromBufferAttribute(pos, i); const d = p.distanceTo(grip); if (d > far) { far = d; end.copy(p); } }
  const axis = end.clone().sub(grip).normalize();
  const off = (i: number) => { p.fromBufferAttribute(pos, i).sub(grip); return q.copy(p).addScaledVector(axis, -p.dot(axis)).length(); };
  // the cutting edge: the iron vertices farthest from the haft's line, in order along the haft
  const ids = [...new Set(iron)], offs = ids.map(off), hi = Math.max(...offs);
  const along = (i: number) => p.fromBufferAttribute(pos, i).sub(grip).dot(axis);
  const al = ids.map(along), a0 = Math.min(...al), a1 = Math.max(...al), bins = new Map<number, number>();
  ids.forEach((i, k) => { // per slice along the haft, its outermost vertex: the edge's curve, not the bit's top and bottom
    if (offs[k] < hi * 0.3) return;
    const bin = Math.round((al[k] - a0) / Math.max(1e-6, a1 - a0) * 10), o = bins.get(bin);
    if (o === undefined || offs[k] > offs[ids.indexOf(o)]) bins.set(bin, i);
  });
  const edgeIds = [...bins.entries()].sort((x, y) => x[0] - y[0]).map((e) => e[1]);
  const ig = geo.clone(); ig.setIndex(iron);
  const im = new THREE.SkinnedMesh(ig, new THREE.MeshStandardMaterial({ color: "#3a3b3e", metalness: 0.55, roughness: 0.34, side: THREE.DoubleSide }));
  im.bind(m.skeleton, m.bindMatrix); m.parent!.add(im);
  const kg = geo.clone(); kg.setIndex(keep); m.geometry = kg;
  return { mesh: im, edgeIds };
}

/** The bright cutting edge, once posed: a thin tube along the edge vertices in world space (portrait only). */
function edgeTube(f: { mesh: THREE.SkinnedMesh; edgeIds: number[] } | undefined): THREE.Mesh | null {
  if (!f || f.edgeIds.length < 2) return null;
  f.mesh.updateMatrixWorld(true);
  const pts: THREE.Vector3[] = [];
  for (const i of f.edgeIds) { const v = f.mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(f.mesh.matrixWorld); if (!pts.some((o) => o.distanceTo(v) < 0.004)) pts.push(v); } // split normals: one point per corner
  if (pts.length < 2) return null;
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, 0.007, 5, false);
  return new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color: "#e4e1d8", metalness: 0.3, roughness: 0.25 }));
}

/** A weapon turned for the portrait (art 14 round 1): its prop bone is turned about his grip and slid along its own
 *  line until the tip sits at `to` (frame fractions of the bust crop), `near` m in front of the grip, so it crosses
 *  the frame with its tip inside and still runs through his hand. The pike needs it: a 3.4 m pike's head never fits a
 *  head-and-shoulders frame in any of his clips. The bow: in front of him rather than hanging at his side. */
function aimProp(root: THREE.Object3D, w: Weapon, pts: { p: THREE.Vector3; bone: string }[], to: [number, number], crop: { left: number; top: number; side: number }, near = 0) {
  const bone = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(PROP_BONES[w]))!;
  const grip = bone.getWorldPosition(new THREE.Vector3());
  let tip = grip.clone(), far = -1;
  for (const q of pts) if (q.bone === bone.name) { const d = q.p.distanceTo(grip); if (d > far) { far = d; tip = q.p.clone(); } }
  // the target: that frame point, at the grip's depth
  const sx = (crop.left + to[0] * crop.side) / F * 2 - 1, sy = 1 - (crop.top + to[1] * crop.side) / F * 2;
  const toCam = cam.position.clone().sub(grip).normalize(), depth = grip.clone().addScaledVector(toCam, near).project(cam).z;
  const target = new THREE.Vector3(sx, sy, depth).unproject(cam); // `near` m nearer the camera than the grip: in front of the body
  const d0 = tip.clone().sub(grip).normalize(), d1 = target.clone().sub(grip).normalize();
  const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(d0, d1));
  const slide = target.clone().sub(grip).length() - far; // along the new line: the tip onto the target
  const world = new THREE.Matrix4().makeTranslation(grip.x, grip.y, grip.z).multiply(rot).multiply(new THREE.Matrix4().makeTranslation(-grip.x, -grip.y, -grip.z));
  world.premultiply(new THREE.Matrix4().makeTranslation(d1.x * slide, d1.y * slide, d1.z * slide)).multiply(bone.matrixWorld);
  const local = bone.parent!.matrixWorld.clone().invert().multiply(world);
  local.decompose(bone.position, bone.quaternion, bone.scale);
  root.updateMatrixWorld(true);
}

const F = 1000; // the crop is worked out in pixels of a 1000 px view
const v = new THREE.Vector3(), px = (p: THREE.Vector3) => { v.copy(p).project(cam); return [(v.x + 1) / 2 * F, (1 - v.y) / 2 * F]; };
const byName = (root: THREE.Object3D, n: string) => root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));

/** One pose of a model, measured from the fixed rig: the bust's box (crown to a chest line, shoulder to shoulder, in
 *  view pixels) widened to the weapon's tip, the square crop round it and how much of the weapon is in it. */
function measure(root: THREE.Object3D, w?: Weapon, az = 35, el = 6, pts = skinnedPoints(root), chestK = 0.13, face = false) {
  const bone = (n: string) => { const o = byName(root, n); if (!o) throw new Error(`no ${n}`); return o.getWorldPosition(new THREE.Vector3()); };
  const head = bone("mixamorig:Head"), neck = bone("mixamorig:Neck");
  const body = pts.filter((q) => !q.bone.startsWith("prop_") || q.bone === "prop_helmet");
  const tall = Math.max(...body.map((q) => q.p.y));
  const chest = neck.y - chestK * tall; // head and shoulders: the chest line a little under the collarbones
  const bust = body.filter((q) => q.p.y >= chest);
  place(new THREE.Vector3(head.x, (head.y + chest) / 2, head.z), 6, az, el);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of bust) { const [x, y] = px(q.p); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // the weapon tip: of the prop's vertices, the one farthest from its grip
  let tip: number[] | null = null, weapon: number[][] = [];
  if (w) {
    const at = bone(PROP_BONES[w]); let far = -1, tp: THREE.Vector3 | null = null;
    for (const q of pts) if (q.bone === PROP_BONES[w]) { const d = q.p.distanceTo(at); if (d > far) { far = d; tp = q.p; } }
    weapon = pts.filter((q) => q.bone === PROP_BONES[w]).map((q) => px(q.p));
    if (tp) { tip = px(tp); x0 = Math.min(x0, tip[0] - 8); x1 = Math.max(x1, tip[0] + 8); y0 = Math.min(y0, tip[1] - 8); y1 = Math.max(y1, tip[1] + 8); }
  }
  let side = Math.max(x1 - x0, y1 - y0) * 1.06, left = (x0 + x1) / 2 - side / 2;
  if (face) { side = (y1 - y0) * 1.08; left = px(head)[0] - side / 2; } // crown to chest line, the face in the middle
  const top = y0 - side * 0.03;
  const shown = weapon.length ? weapon.filter(([x, y]) => x >= left && x <= left + side && y >= top && y <= top + side).length / weapon.length : 1;
  return { shown, left, top, side };
}

async function shoot(spec: (typeof PORTRAITS)[number]): Promise<HTMLCanvasElement> {
  const gltf = await new GLTFLoader().loadAsync(`/art/characters/${spec.model}.glb`);
  const root = gltf.scene;
  // setWeapon, as the game does it: his weapon's prop bone (and its kit) at 1, the others at 0
  if (spec.w) for (const w of WEAPONS) for (const b of [PROP_BONES[w], PROP_KIT[w]]) {
    const o = b ? byName(root, b) : undefined;
    if (o) o.scale.setScalar(w === spec.w ? 1 : 0);
  }
  const forged = spec.w ? forgeIron(root, spec.w) : undefined;
  scene.add(root);
  const mixer = new THREE.AnimationMixer(root);
  const pose = (name: string, t: number) => {
    const clip = gltf.animations.find((a) => a.name === name);
    if (!clip) return false;
    mixer.stopAllAction(); mixer.clipAction(clip).play(); mixer.setTime(Math.min(t, clip.duration));
    return true;
  };
  if (!pose(spec.clip, spec.t)) throw new Error(`${spec.model}: no clip ${spec.clip}`);
  root.updateMatrixWorld(true);
  const el = spec.el ?? 6, chest = spec.chest ?? 0.13;
  if (spec.w && spec.aim) {
    const bust = measure(root, undefined, spec.az, el, undefined, chest, spec.face);
    aimProp(root, spec.w, skinnedPoints(root), spec.aim.to, bust, spec.aim.near);
  }
  const m = measure(root, spec.w, spec.az, el, undefined, chest, spec.face);
  if (spec.w && m.shown < 0.25) throw new Error(`${spec.key}: too little of the weapon in frame`);
  cam.setViewOffset(F, F, m.left, m.top, m.side, m.side); cam.updateProjectionMatrix();
  const tube = spec.w === "axe" ? edgeTube(forged) : null; // the axe's bit: a bright edge (the sword and pike heads read as iron already)
  if (tube) scene.add(tube);
  renderer.render(scene, cam);
  scene.remove(root); if (tube) scene.remove(tube);
  // composite: dark iron, a faint vignette, the bust over it
  const c = document.createElement("canvas"); c.width = c.height = PORTRAIT;
  const g = c.getContext("2d")!;
  g.fillStyle = BG; g.fillRect(0, 0, PORTRAIT, PORTRAIT);
  const vg = g.createRadialGradient(PORTRAIT * 0.45, PORTRAIT * 0.4, PORTRAIT * 0.2, PORTRAIT / 2, PORTRAIT / 2, PORTRAIT * 0.75);
  vg.addColorStop(0, "rgba(58,50,42,0.35)"); vg.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = vg; g.fillRect(0, 0, PORTRAIT, PORTRAIT);
  g.imageSmoothingQuality = "high"; g.drawImage(renderer.domElement, 0, 0, PORTRAIT, PORTRAIT);
  return c;
}

const REPAIRS = new Set<string>(Object.values(REPAIR_FRAME)); // their column is right of the portraits: add them again after (fang-icon-bake/save.py --add=repair)

/** The Build atlas with the portraits in a 128 px column on its right (any earlier portrait-* frames dropped): the
 *  Build bake keeps its own cells and the atlas stays <= 1024 on both sides (6 x 128 fits beside its 960 px). */
async function main() {
  const json = await (await fetch("/sprites/of-fire-and-fang-build/shop.json")).json();
  const img = new Image(); img.src = `/sprites/of-fire-and-fang-build/${json.image}`; await img.decode();
  const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const [k, f] of Object.entries(json.frames as typeof frames)) if (!k.startsWith("portrait-") && !REPAIRS.has(k)) frames[k] = f;
  const w0 = Math.max(...Object.values(frames).map((f) => f.x + f.w)), h0 = Math.max(...Object.values(frames).map((f) => f.y + f.h));
  const rows = Math.max(1, Math.floor(h0 / PORTRAIT)), cols = Math.ceil(PORTRAITS.length / rows);
  const atlas = document.createElement("canvas");
  atlas.width = w0 + cols * PORTRAIT; atlas.height = Math.max(h0, Math.min(PORTRAITS.length, rows) * PORTRAIT);
  const g = atlas.getContext("2d")!;
  g.drawImage(img, 0, 0, w0, h0, 0, 0, w0, h0);
  // ?only=<key,key>: re-bake just these portraits and copy the rest from the current atlas (a worker recolour must
  // not re-shoot the soldiers: art §17 Step C2)
  const only = new URLSearchParams(location.search).get("only")?.split(",");
  const old = json.frames as typeof frames;
  for (const [i, p] of PORTRAITS.entries()) {
    const x = w0 + Math.floor(i / rows) * PORTRAIT, y = (i % rows) * PORTRAIT, o = old[p.key];
    if (only && !only.includes(p.key) && o) g.drawImage(img, o.x, o.y, o.w, o.h, x, y, PORTRAIT, PORTRAIT);
    else g.drawImage(await shoot(p), x, y);
    frames[p.key] = { x, y, w: PORTRAIT, h: PORTRAIT };
  }
  document.body.append(atlas);
  (window as any).__bake = { png: atlas.toDataURL("image/png"), json: { width: atlas.width, height: atlas.height, frames } };
}
main().catch((e) => { console.error(e); (window as any).__bake = { error: String(e?.stack ?? e) }; });

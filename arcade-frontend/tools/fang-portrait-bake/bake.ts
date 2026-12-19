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

export const PORTRAIT = 128;
const SS = 4; // rendered at 4x, downsampled into the frame
const BG = "#1d1b19";
/** The frames, in atlas order. The soldier's four weapons (N17) each get one: the Ready tile shows his weapon. */
export const PORTRAITS: { key: string; model: string; w?: Weapon; clip: string; t: number; az: number }[] = [
  { key: "portrait-worker", model: "fang-worker", clip: "idle", t: 0.6, az: 35 },
  { key: "portrait-worker-girl", model: "fang-worker-girl", clip: "idle", t: 0.6, az: 35 },
  // a soldier's moment is picked from his own clips so the weapon's tip shows next to his face (art 14): the bow's
  // upper limb across his shoulder, the sword held level in guard, the axe drawn back by his head, the pike levelled
  // (the pike is 3.4 m: no bust takes its head while it stands upright, so the frame is a little wider)
  { key: "portrait-soldier-bow", model: "fang-soldier", w: "bow", clip: "idle_bow", t: 5.6, az: 35 },
  { key: "portrait-soldier-sword", model: "fang-soldier", w: "sword", clip: "guard_sword", t: 1.0, az: 35 },
  { key: "portrait-soldier-axe", model: "fang-soldier", w: "axe", clip: "attack_axe", t: 0.47, az: -35 },
  { key: "portrait-soldier-pike", model: "fang-soldier", w: "pike", clip: "attack_pike", t: 1.0, az: -20 },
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

const F = 1000; // the crop is worked out in pixels of a 1000 px view
const v = new THREE.Vector3(), px = (p: THREE.Vector3) => { v.copy(p).project(cam); return [(v.x + 1) / 2 * F, (1 - v.y) / 2 * F]; };
const byName = (root: THREE.Object3D, n: string) => root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));

/** One pose of a model, measured from the fixed rig: the bust's box (crown to a chest line, shoulder to shoulder, in
 *  view pixels) widened to the weapon's tip, the square crop round it and how much of the weapon is in it. */
function measure(root: THREE.Object3D, w?: Weapon, az = 35, el = 6, pts = skinnedPoints(root)) {
  const bone = (n: string) => { const o = byName(root, n); if (!o) throw new Error(`no ${n}`); return o.getWorldPosition(new THREE.Vector3()); };
  const head = bone("mixamorig:Head"), neck = bone("mixamorig:Neck");
  const body = pts.filter((q) => !q.bone.startsWith("prop_") || q.bone === "prop_helmet");
  const tall = Math.max(...body.map((q) => q.p.y));
  const chest = neck.y - 0.13 * tall; // head and shoulders: the chest line a little under the collarbones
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
  const side = Math.max(x1 - x0, y1 - y0) * 1.06;
  const left = (x0 + x1) / 2 - side / 2, top = y0 - side * 0.03;
  const shown = weapon.length ? weapon.filter(([x, y]) => x >= left && x <= left + side && y >= top && y <= top + side).length / weapon.length : 1;
  return { shown, crop: [x0, x1, y0, y1], side };
}

async function shoot(spec: (typeof PORTRAITS)[number]): Promise<HTMLCanvasElement> {
  const gltf = await new GLTFLoader().loadAsync(`/art/characters/${spec.model}.glb`);
  const root = gltf.scene;
  // setWeapon, as the game does it: his weapon's prop bone (and its kit) at 1, the others at 0
  if (spec.w) for (const w of WEAPONS) for (const b of [PROP_BONES[w], PROP_KIT[w]]) {
    const o = b ? byName(root, b) : undefined;
    if (o) o.scale.setScalar(w === spec.w ? 1 : 0);
  }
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
  const m = measure(root, spec.w, spec.az);
  if (spec.w && m.shown < 0.25) throw new Error(`${spec.key}: too little of the weapon in frame`);
  const [x0, x1, y0] = m.crop, left = (x0 + x1) / 2 - m.side / 2, top = y0 - m.side * 0.03;
  cam.setViewOffset(F, F, left, top, m.side, m.side); cam.updateProjectionMatrix();
  renderer.render(scene, cam);
  scene.remove(root);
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

/** The Build atlas with the portraits in a 128 px column on its right (any earlier portrait-* frames dropped): the
 *  Build bake keeps its own cells and the atlas stays <= 1024 on both sides (6 x 128 fits beside its 960 px). */
async function main() {
  const json = await (await fetch("/sprites/of-fire-and-fang-build/shop.json")).json();
  const img = new Image(); img.src = `/sprites/of-fire-and-fang-build/${json.image}`; await img.decode();
  const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const [k, f] of Object.entries(json.frames as typeof frames)) if (!k.startsWith("portrait-")) frames[k] = f;
  const w0 = Math.max(...Object.values(frames).map((f) => f.x + f.w)), h0 = Math.max(...Object.values(frames).map((f) => f.y + f.h));
  const rows = Math.max(1, Math.floor(h0 / PORTRAIT)), cols = Math.ceil(PORTRAITS.length / rows);
  const atlas = document.createElement("canvas");
  atlas.width = w0 + cols * PORTRAIT; atlas.height = Math.max(h0, Math.min(PORTRAITS.length, rows) * PORTRAIT);
  const g = atlas.getContext("2d")!;
  g.drawImage(img, 0, 0, w0, h0, 0, 0, w0, h0);
  for (const [i, p] of PORTRAITS.entries()) {
    const c = await shoot(p), x = w0 + Math.floor(i / rows) * PORTRAIT, y = (i % rows) * PORTRAIT;
    g.drawImage(c, x, y); frames[p.key] = { x, y, w: PORTRAIT, h: PORTRAIT };
  }
  document.body.append(atlas);
  (window as any).__bake = { png: atlas.toDataURL("image/png"), json: { width: atlas.width, height: atlas.height, frames } };
}
main().catch((e) => { console.error(e); (window as any).__bake = { error: String(e?.stack ?? e) }; });

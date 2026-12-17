// Offline bake of Chonk Sticks' item icons (inventory plan step 7, docs/art/chonk-sticks.md "Inventory plan step 7" G):
// the same rig and contract as the shop icons (docs/art/chonk-shop.md Part B, tools/shop-bake): three-quarter camera 25°
// above from the front right, warm key upper left, cool fill, rim light; transparent, no text, the subject ~70% of the
// frame. 160 px frames in a 3 x 3 atlas (480 x 480, the ninth cell empty) = public/sprites/chonk-sticks/items.json +
// items-<hash>.png, at most 256 KB. The ninth cell (2, 2) is the Bloodletter (docs/art/chonk-shop.md Part E). Subjects: the game's own builds (models.ts, the Wall's tools/wall-bake, the meat
// hook's outline in chonkArt) and Warrok (private art: /art/characters/game/warrok.glb must be served by the dev server).
// Run: node tools/items-bake/save.mjs http://localhost:<port> public/sprites/chonk-sticks icons
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { hookOutline } from "../../src/games/chonkArt";
import { HOOK_CURVE, HOOK_SWEEP, hookHalfWidth } from "../../src/games/chonkArtLogic";
import { mats as wallMats, stake, wall, weather } from "../wall-bake/wall";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { blob, fireCol, grapnel, itemMats, pot, ropeAlong, totem, type ItemMats } from "./models";

const FRAME = 160, SS = 3, FILL = 0.7, LOW = 0.52;
/** Fixed cells (col, row): adding an item never moves the others. */
export const ITEM_CELLS: Record<string, [number, number]> = {
  flare: [0, 0], wall: [1, 0], totem: [2, 0], backhook: [0, 1], bouncy: [1, 1], grapple: [2, 1], arm: [0, 2], mines: [1, 2], bloodletter: [2, 2],
};
const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(FRAME * SS, FRAME * SS, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.localClippingEnabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;

const EL = THREE.MathUtils.degToRad(25), AZ = THREE.MathUtils.degToRad(30);
const VIEW = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL));
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3().crossVectors(UP, VIEW).normalize();
const SCREEN_UP = new THREE.Vector3().crossVectors(VIEW, RIGHT).normalize();
let BOOST = 1, BIG = false;
const bigShots: string[] = [];
const ENV = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; // what the iron reflects

function rig(scene: THREE.Scene, centre: THREE.Vector3, size: number) { // tools/shop-bake's rig, unchanged
  const place = (l: THREE.DirectionalLight, r: number, u: number, v: number) => {
    l.position.copy(centre).addScaledVector(RIGHT, r * size).addScaledVector(SCREEN_UP, u * size).addScaledVector(VIEW, v * size);
    l.target.position.copy(centre); scene.add(l, l.target);
  };
  place(new THREE.DirectionalLight("#ffe3c2", 2.4 * BOOST), -4, 5, 4);
  place(new THREE.DirectionalLight("#bcd0ff", 0.7), 5, 0.5, 3);
  place(new THREE.DirectionalLight("#dfe8ff", 2.2 * BOOST * BOOST), 3, 3, -5);
  scene.add(new THREE.HemisphereLight("#c9d6ef", "#3b3128", 0.9 * BOOST));
  scene.environment = ENV; scene.environmentIntensity = 0.35;
}
/** World points of `obj`'s meshes (as posed), those kept by `planes`, every `step`th. */
function pointsOf(obj: THREE.Object3D, planes: THREE.Plane[] = [], step = 2): THREE.Vector3[] {
  obj.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes.position || !o.visible) return;
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += step) {
      const v = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld);
      if (planes.every((pl) => pl.distanceToPoint(v) >= 0)) out.push(v);
    }
  });
  return out;
}
/** Renders `scene` framing `pts` (subject ~FILL of the frame, centred slightly low) into a FRAME px canvas. */
function shoot(scene: THREE.Scene, pts: THREE.Vector3[], clipGround = false, fill = FILL, low = LOW): HTMLCanvasElement {
  const box = new THREE.Box3().setFromPoints(pts), centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  rig(scene, centre, radius);
  const cam = new THREE.OrthographicCamera(-radius * 1.5, radius * 1.5, radius * 1.5, -radius * 1.5, 0.01, radius * 20);
  cam.position.copy(centre).addScaledVector(VIEW, radius * 8); cam.up.copy(UP); cam.lookAt(centre);
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  const F = 1000;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) {
    const p = q.clone().project(cam), x = (p.x + 1) / 2 * F, y = (1 - p.y) / 2 * F;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const s = Math.max(x1 - x0, y1 - y0) / fill;
  cam.setViewOffset(F, F, (x0 + x1) / 2 - s / 2, (y0 + y1) / 2 - s * low, s, s);
  renderer.clippingPlanes = clipGround ? [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)] : [];
  renderer.render(scene, cam);
  if (BIG) bigShots.push(renderer.domElement.toDataURL("image/png"));
  const out = document.createElement("canvas"); out.width = out.height = FRAME;
  const g = out.getContext("2d")!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(renderer.domElement, 0, 0, FRAME, FRAME);
  despeck(out);
  return out;
}
/** Clears stray specks (connected bits under `min` px), e.g. a sliver a clipping plane left behind. */
function despeck(c: HTMLCanvasElement, min = 30) {
  const g = c.getContext("2d")!, im = g.getImageData(0, 0, c.width, c.height), d = im.data, W = c.width, H = c.height;
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || d[i * 4 + 3] < 8) continue;
    const comp: number[] = [], st = [i]; seen[i] = 1;
    while (st.length) {
      const j = st.pop()!; comp.push(j);
      const x = j % W, y = (j / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * W + nx;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !seen[k] && d[k * 4 + 3] >= 8) { seen[k] = 1; st.push(k); }
      }
    }
    if (comp.length < min) for (const j of comp) d[j * 4 + 3] = 0;
  }
  g.putImageData(im, 0, 0);
}
/** Turns `o` (+x along it) to point along `dir`, its flat side to the camera. */
function aim(o: THREE.Object3D, dir: THREE.Vector3) {
  const z = VIEW.clone(), x = dir.clone().sub(z.clone().multiplyScalar(dir.dot(z))).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const iron = () => new THREE.MeshStandardMaterial({ color: "#3d3833", roughness: 0.7, metalness: 0.45 }); // dark worn matte iron (the game's hook)

/** The meat hook (chonkArt's outline extruded, an eye, the barb at the point); `back`: the Backhook's second barb on the
 *  shank, raking back toward the eye. Shank along +x, the curve below. */
function meatHook(back = false): THREE.Group {
  const g = new THREE.Group(), pts = hookOutline(28);
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y)));
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -1.5), iron()));
  const eye = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1.3, 10, 24), iron()); eye.position.set(-16, 0, 0); g.add(eye);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 19, 10), iron()); shank.rotation.z = Math.PI / 2; shank.position.set(-2.5, 0, 0); g.add(shank);
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = 6 + Math.cos(th) * 8, by = 10 + Math.sin(th) * 8;
  const barb = (a: THREE.Vector2[]) => new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(a), { depth: 2.4, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.3, bevelSegments: 1 }).translate(0, 0, -1.2), iron());
  g.add(barb([new THREE.Vector2(bx + 1.5, -(by - 1.5)), new THREE.Vector2(bx - 6, -(by + 4.5)), new THREE.Vector2(bx + 2.5, -(by + 1.5))]));
  if (back) g.add(barb([new THREE.Vector2(6, 1.3), new THREE.Vector2(-8, 13), new THREE.Vector2(-3, 1.1)])); // up and back toward the eye (big: reads at 84 px)
  return g;
}
/** The Bloodletter's saw teeth (Part E): `n` raked teeth filed into the inside of meatHook()'s curve, their tips toward
 *  the curve's centre and leaning toward the point. Edge-worn iron (lighter where the file bit). Returns the teeth and
 *  their tips in the hook's local frame. */
function sawTeeth(n = 6, depth = 2.9): { g: THREE.Group; tips: THREE.Vector3[] } {
  const { cx, cy, R } = HOOK_CURVE, g = new THREE.Group(), tips: THREE.Vector3[] = [];
  const worn = new THREE.MeshStandardMaterial({ color: "#57514a", roughness: 0.62, metalness: 0.5 });
  const inner = (t: number, extra = 0) => { const th = -Math.PI / 2 + t * HOOK_SWEEP, r = R - hookHalfWidth(t) + 0.4 - extra; return new THREE.Vector2(cx + Math.cos(th) * r, -(cy + Math.sin(th) * r)); };
  for (let i = 0; i < n; i++) {
    const t0 = 0.14 + i * 0.1, t1 = t0 + 0.085, tip = inner(t1 - 0.012, depth); // raked: the tip sits near the tooth's point-side end
    const sh = new THREE.Shape([inner(t0), tip, inner(t1)]);
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.2, bevelSegments: 1 }).translate(0, 0, -1.3), worn));
    tips.push(new THREE.Vector3(tip.x, tip.y, 0));
  }
  return { g, tips };
}
/** A hanging blood drip (teardrop, its top at the origin, hanging down `len`): dark, wet, never bright. */
const BLOOD = () => new THREE.MeshStandardMaterial({ color: "#46110c", roughness: 0.25, metalness: 0.05 });
function drip(len: number, r: number): THREE.Mesh { // a thin neck widening into a round bulb at the bottom
  const prof: THREE.Vector2[] = [], yc = -len + r;
  for (let i = 0; i <= 24; i++) {
    const y = -(i / 24) * len;
    const w = y > yc ? r * (0.3 + 0.7 * Math.pow(-y / (len - r), 2)) : Math.sqrt(Math.max(0, r * r - (y - yc) * (y - yc)));
    prof.push(new THREE.Vector2(Math.max(0.001, w), y));
  }
  return new THREE.Mesh(new THREE.LatheGeometry(prof, 16), BLOOD());
}
/** Iron chain links along `curve` every `pitch` (alternating flat / edge-on). */
function chainAlong(curve: THREE.Curve<THREE.Vector3>, pitch = 5.4, scale = 1): THREE.Group {
  const g = new THREE.Group(), n = Math.floor(curve.getLength() / pitch);
  for (let i = 0; i <= n; i++) {
    const u = Math.min(1, (i * pitch) / curve.getLength()), p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    let nrm = VIEW.clone().sub(t.clone().multiplyScalar(VIEW.dot(t))).normalize();
    if (i % 2) nrm = new THREE.Vector3().crossVectors(t, nrm).normalize();
    const l = new THREE.Mesh(new THREE.TorusGeometry(2.8, 1.1, 8, 18), iron());
    l.scale.set(1.5 * scale, scale, scale);
    l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(t, new THREE.Vector3().crossVectors(nrm, t), nrm));
    l.position.copy(p); g.add(l);
  }
  return g;
}
const curve = (pts: THREE.Vector3[]) => new THREE.CatmullRomCurve3(pts, false, "centripetal");
/** A point in the picture plane: r screen-right, u screen-up from the origin. */
const sp = (r: number, u: number, v = 0) => new THREE.Vector3().addScaledVector(RIGHT, r).addScaledVector(SCREEN_UP, u).addScaledVector(VIEW, v);

let M: ItemMats;
let orcTemplate: { scene: THREE.Object3D; clips: THREE.AnimationClip[]; h: number } | null = null;
const bone = (root: THREE.Object3D, name: string) => {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, "") === name) hit = o; });
  if (!hit) throw new Error(`no bone ${name}`);
  return hit as THREE.Object3D;
};
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
function orc(clip: string, t: number): THREE.Object3D {
  const root = SkeletonUtils.clone(orcTemplate!.scene);
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; m.material = (m.material as THREE.Material).clone(); } });
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(orcTemplate!.clips.find((x) => x.name === clip)!).play(); mixer.setTime(t);
  root.updateMatrixWorld(true);
  const wrap = new THREE.Group(); wrap.add(root); return wrap;
}

const Q = new URLSearchParams(location.search), HEAD = Number(Q.get("head") ?? 2.8), SPREAD = Number(Q.get("spread") ?? 0.35), FIST = { reach: Number(Q.get("reach") ?? 0.09), fr: Number(Q.get("fr") ?? 0.024), ankle: Number(Q.get("ank") ?? 0.014), wrap: Number(Q.get("wrap") ?? 2.5) };
const SOFT = Number(Q.get("soft") ?? 0.7), SAT = Number(Q.get("sat") ?? 1.6), ARM_TINT = Number(Q.get("armTint") ?? 0.65), ARM_KNUCKLE = Number(Q.get("knTint") ?? 1.15), CROP = (Q.get("crop") ?? "0.53,0.28").split(",").map(Number), SMALL_TINT = Number(Q.get("smallTint") ?? 2.6);
const ARM_DX = Number(Q.get("dx") ?? 0.3), SMALL = Number(Q.get("small") ?? 0.38), SWING = Number(new URLSearchParams(location.search).get("sw") ?? 25), YAW_EXTRA = Number(new URLSearchParams(location.search).get("yaw") ?? 0);
/** Warrok's own skin for built parts (AD round 5: the in-game skin, not a flat material): a patch of its olive skin
 *  texture and normal map (UV rect x 0.53-0.75, y 0.28-0.48: one of the back/shoulder patches), tiled. */
function warrokSkin(src: THREE.MeshStandardMaterial, repeat: [number, number], tint: number): THREE.MeshStandardMaterial {
  const crop = (t: THREE.Texture | null, srgb: boolean) => {
    if (!t?.image) return null;
    const img = t.image as CanvasImageSource & { width: number; height: number };
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const g2 = cv.getContext("2d")!; if (srgb) g2.filter = `contrast(${SOFT}) saturate(${SAT})`;
    g2.drawImage(img, img.width * CROP[0], img.height * CROP[1], img.width * 0.22, img.height * 0.2, 0, 0, 128, 128);
    const ct = new THREE.CanvasTexture(cv); ct.wrapS = ct.wrapT = THREE.MirroredRepeatWrapping; ct.repeat.set(...repeat);
    ct.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; ct.flipY = t.flipY; ct.needsUpdate = true; return ct;
  };
  return new THREE.MeshStandardMaterial({ map: crop(src.map, true), normalMap: crop(src.normalMap, false), color: new THREE.Color(0.92, 1, 0.78).multiplyScalar(tint), roughness: 0.7, metalness: 0 });
}
/** `t` with its contrast eased (CSS filter): the same skin, less speckle at 50 px. */
function soften(t: THREE.Texture, k: number): THREE.Texture {
  const img = t.image as CanvasImageSource & { width: number; height: number };
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d")!; g.filter = `contrast(${k}) saturate(${SAT})`; g.drawImage(img, 0, 0);
  const ct = new THREE.CanvasTexture(cv); ct.colorSpace = t.colorSpace; ct.flipY = t.flipY; ct.wrapS = t.wrapS; ct.wrapT = t.wrapT; ct.needsUpdate = true; return ct;
}
/** The in-game Warrok material on a posed clone (map + normal map kept), `tint` x its colour, roughness 0.7, no glow. */
function warrokOwn(root: THREE.Object3D, tint: number) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    if (mat.map?.image) mat.map = soften(mat.map, SOFT);
    mat.color.multiply(new THREE.Color(0.9, 1, 0.72)).multiplyScalar(tint); mat.roughness = 0.7; mat.metalness = 0; mat.emissive.set(0); mat.emissiveIntensity = 0; m.material = mat;
  });
}

/** Part E: the hook's head alone (no chain), saw teeth on the inside curve, three drips (two teeth and the point), a
 *  broken trail of drops on the ground behind it. `ang`: the shank's direction in the picture plane, degrees. */
function bloodletter(ang: number): HTMLCanvasElement {
  const a = THREE.MathUtils.degToRad(ang), dir = sp(Math.cos(a), Math.sin(a)).normalize();
  const s = new THREE.Scene(), h = meatHook(), teeth = sawTeeth();
  h.add(teeth.g); aim(h, dir); h.scale.setScalar(1.3); s.add(h); h.updateMatrixWorld(true);
  const tipsW = teeth.tips.map((p) => p.clone().applyMatrix4(h.matrixWorld));
  const { cx, cy, R } = HOOK_CURVE, the = -Math.PI / 2 + HOOK_SWEEP;
  const point = new THREE.Vector3(cx + Math.cos(the) * R, -(cy + Math.sin(the) * R), 0).applyMatrix4(h.matrixWorld);
  const centre = new THREE.Vector3(cx, -cy, 0).applyMatrix4(h.matrixWorld);
  const downness = (p: THREE.Vector3) => p.clone().sub(centre).normalize().dot(SCREEN_UP); // the top teeth point down at the centre
  const hangs = [...tipsW].sort((p, q) => downness(q) - downness(p)).filter((_, i) => i === 0 || i === 2); // two of the teeth pointing down drip (not neighbours)
  const blood = new THREE.Group(); s.add(blood);
  ([[hangs[0], 8.5, 1.9], [hangs[1], 6, 1.55], [point, 7, 1.7]] as const).forEach(([p, len, r]) => {
    const d = drip(len, r); d.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)).addScaledVector(VIEW, 1.2); blood.add(d);
  });
  // the trail: drops on the ground below and behind the hook (dragged along dir), a broken line fading out
  let lowest = Infinity; h.traverse((o) => { if ((o as THREE.Mesh).isMesh) lowest = Math.min(lowest, new THREE.Box3().setFromObject(o).min.y); });
  blood.children.forEach((o) => { lowest = Math.min(lowest, new THREE.Box3().setFromObject(o).min.y); });
  const back = RIGHT.clone().negate().addScaledVector(new THREE.Vector3(VIEW.x, 0, VIEW.z).normalize(), 0.35).normalize(); // to the left, a little toward the camera
  const start = point.clone(); start.y = lowest - 5;
  ([[0, 3.0], [9, 2.6], [17, 2.2], [26, 1.9], [34, 1.6]] as const).forEach(([at, r], i) => {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), BLOOD());
    drop.scale.set(r * (1.2 + 0.2 * rnd(i, 7)), r * 0.5, r * (1 + 0.2 * rnd(i, 8)));
    drop.position.copy(start).addScaledVector(back, at).add(new THREE.Vector3(0, 0, (rnd(i, 9) - 0.5) * 2.5));
    blood.add(drop);
  });
  return shoot(s, [...pointsOf(h, [], 1), ...pointsOf(blood, [], 1)]);
}

const ICONS: Record<string, () => HTMLCanvasElement | Promise<HTMLCanvasElement>> = {
  flare() { // the flare stick: a tarred rag head burning at the tip, a curl of smoke
    const s = new THREE.Scene(), g = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 40, 8), new THREE.MeshStandardMaterial({ color: "#7a5a3a", roughness: 0.9, map: M.wood.map }));
    stick.position.y = 20; g.add(stick);
    const rag = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.2, 10, 10), new THREE.MeshStandardMaterial({ color: "#2a211a", roughness: 0.9 }));
    rag.position.y = 39; g.add(rag);
    for (const y of [35.5, 42]) { const w = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.7, 6, 16), M.rope); w.rotation.x = Math.PI / 2; w.position.y = y; g.add(w); }
    for (let i = 0; i < 9; i++) { // the flame: tongues licking up off the rag
      const f = new THREE.Mesh(blob(i + 3, (n, y) => fireCol(0.85 - 0.4 * y - 0.3 * n + (i < 3 ? 0.2 : 0))), new THREE.MeshBasicMaterial({ vertexColors: true }));
      const a = rnd(i, 1) * 6.28, r = 1 + rnd(i, 2) * 2.2, h = 45 + i * 1.7;
      f.scale.set(5 - i * 0.35, 7.5 - i * 0.35, 5 - i * 0.35); f.position.set(Math.cos(a) * r, 44 + i * 2.6, Math.sin(a) * r); g.add(f);
    }
    const smokeMat = new THREE.MeshStandardMaterial({ color: "#5e5a56", roughness: 1, transparent: true, opacity: 0.32, depthWrite: false });
    const curl = curve([new THREE.Vector3(0, 66, 0), new THREE.Vector3(-3, 66, 2), new THREE.Vector3(2, 74, 0), new THREE.Vector3(7, 79, -2), new THREE.Vector3(5, 86, -1)]);
    for (let i = 0; i < 22; i++) { const p = curl.getPointAt(i / 21), b = new THREE.Mesh(blob(i + 60, () => [1, 1, 1]), smokeMat); b.scale.setScalar(2.2 + i * 0.22); b.position.copy(p).add(new THREE.Vector3(rnd(i, 3) - 0.5, 0, rnd(i, 4) - 0.5).multiplyScalar(3)); g.add(b); }
    g.rotation.z = -0.45; g.rotation.y = AZ; s.add(g);
    return shoot(s, pointsOf(g));
  },
  async wall() { // a short palisade run (the Wall's own stakes)
    const s = new THREE.Scene(), w = wall(await wallMats(), 0, false);
    w.rotation.y = AZ + Math.PI / 2 - 0.5; s.add(w);
    const keep = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    return shoot(s, pointsOf(w, [keep], 3), true);
  },
  totem() { // face and herbs toward the camera
    const s = new THREE.Scene(), t = totem(M, false); t.rotation.y = AZ - 0.15; s.add(t);
    return shoot(s, pointsOf(t, [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)]), true);
  },
  backhook() { // the hook with its reverse barb, chain trailing
    const s = new THREE.Scene(), dir = sp(1, 0.8).normalize();
    const h = meatHook(true); aim(h, dir); h.scale.setScalar(1.3); s.add(h);
    h.updateMatrixWorld(true);
    const eye = new THREE.Vector3(-16, 0, 0).applyMatrix4(h.matrixWorld);
    const c = chainAlong(curve([eye, eye.clone().add(sp(-12, -8)), eye.clone().add(sp(-22, -20)), eye.clone().add(sp(-26, -34))]));
    s.add(c);
    return shoot(s, [...pointsOf(h, [], 1), ...pointsOf(c)]);
  },
  async bouncy() { // the hook glancing off a palisade log, the chain kinked behind it
    const s = new THREE.Scene();
    const log = stake(await wallMats(), 7.5, 62, 3, 0);
    log.position.copy(sp(-10, -32, -12)); log.updateMatrixWorld(true); s.add(log);
    log.traverse((o) => { if ((o as THREE.Mesh).isMesh) weather(o as THREE.Mesh, false); });
    // the chain comes in from the lower left, strikes the log's face and kinks back sharply; the hook flies off up right
    const kink = sp(-2.5, 0, 6);
    const h = meatHook(); aim(h, sp(1, 0.5).normalize()); h.position.copy(kink.clone().add(sp(28, 14))); h.scale.setScalar(1.1); s.add(h);
    h.updateMatrixWorld(true);
    const eye = new THREE.Vector3(-16, 0, 0).applyMatrix4(h.matrixWorld);
    const path = new THREE.CurvePath<THREE.Vector3>();
    path.add(new THREE.LineCurve3(kink.clone().add(sp(22, -32, 2)), kink)); path.add(new THREE.LineCurve3(kink, eye)); // AD round 2: a wider V off the log
    const c = chainAlong(path);
    s.add(c);
    return shoot(s, [...pointsOf(h, [], 1), ...pointsOf(c), ...pointsOf(log, [], 4)]);
  },
  grapple() { // the grapnel with a coil of pale hemp rope
    const s = new THREE.Scene(), gr = grapnel(M);
    gr.scale.setScalar(1.6); gr.rotation.set(0.35, AZ, -0.55); gr.position.copy(sp(8, 8)); s.add(gr);
    gr.updateMatrixWorld(true);
    const eye = new THREE.Vector3(0, 18, 0).applyMatrix4(gr.matrixWorld);
    const coil: THREE.Vector3[] = [], c0 = new THREE.Vector3().copy(sp(-14, -18)).setY(sp(-14, -18).y);
    for (let k = 0; k <= 200; k++) { // a loose coil lying on the ground, the end running up to the grapnel's eye
      const t = k / 200, a = t * Math.PI * 2 * 3.2, r = 13 - t * 3.5;
      coil.push(c0.clone().add(new THREE.Vector3(Math.cos(a) * r, t * 5.5, Math.sin(a) * r * 0.9)));
    }
    const last = coil[coil.length - 1];
    const lead = [last, last.clone().lerp(eye, 0.4).add(new THREE.Vector3(0, -2, 0)), eye.clone().add(sp(-2, -2)), eye];
    const rope = ropeAlong(curve([...coil, ...lead.slice(1)]), 1.3, 400);
    s.add(rope);
    return shoot(s, [...pointsOf(gr, [], 1), ...pointsOf(rope, [], 3)]);
  },
  arm() { // AD round 4 (docs/art/chonk-sticks.md "Review: arm icon round 3"): the arm is the hero. A massive forearm in
    // Warrok's skin comes in from the top edge (cut by the frame, never a stump), its clawed fingers curled round a smaller
    // orc's ankle; that orc (Warrok, ~half the arm's mass) hangs head down, swung ~25° off vertical: one diagonal from the
    // upper right to the lower left. Round 5: Warrok's own textured skin on both (arm a value darker), dark claws, knuckles and veins.
    // Tunables come from the page's query (?only=arm&head=2.8&spread=0.35&sw=25&yaw=0&small=0.38&fill=0.84...) for trials.
    const s = new THREE.Scene();
    const H = orcTemplate!.h;
    const want = sp(-ARM_DX, -1).normalize(); // elbow -> hand: down and a little left (the arm enters from the top edge)
    const hand = new THREE.Vector3(); // the wrist: the scene's origin
    const small = orc("idle", 0.3); small.scale.setScalar(SMALL); s.add(small); small.updateMatrixWorld(true);
    const point = (name: string, child: string, dir: THREE.Vector3) => { // turn bone `name` so it points along dir (world)
      const b = bone(small, name), c = bone(small, child);
      small.updateMatrixWorld(true);
      const cur = at(c).sub(at(b)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
      const wq = b.getWorldQuaternion(new THREE.Quaternion()), pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
      small.updateMatrixWorld(true);
    };
    const lr = new THREE.Vector3().subVectors(at(bone(small, "LeftArm")), at(bone(small, "RightArm"))).normalize(), up = new THREE.Vector3(0, 1, 0);
    // straighten the hunch (spine, neck, head in one line): upside down the head hangs lowest, its jaw and ears clear
    const fwd = new THREE.Vector3().crossVectors(lr, up).normalize();
    for (const [b, c] of [["Spine", "Spine1"], ["Spine1", "Spine2"], ["Spine2", "Neck"], ["Neck", "Head"], ["Head", "HeadTop_End"]]) point(b, c, up.clone().addScaledVector(fwd, b === "Head" ? -0.25 : 0));
    bone(small, "Head").scale.setScalar(HEAD); bone(small, "Head").rotateY(Number(Q.get("hy") ?? 0)); bone(small, "Head").rotateX(Number(Q.get("hx") ?? 0)); bone(small, "Neck").scale.setScalar(1.15); small.updateMatrixWorld(true); // a big readable head (ears, tusks, jaw)
    // arms raised overhead and spread (upside down: hanging below the head, a flailing V clear of the face)
    point("LeftArm", "LeftForeArm", lr.clone().multiplyScalar(SPREAD).add(up)); point("LeftForeArm", "LeftHand", lr.clone().multiplyScalar(SPREAD * 0.7).add(up));
    point("RightArm", "RightForeArm", lr.clone().multiplyScalar(-SPREAD).add(up)); point("RightForeArm", "RightHand", lr.clone().multiplyScalar(-SPREAD * 0.7).add(up));
    point("RightUpLeg", "RightLeg", lr.clone().multiplyScalar(-0.45).add(up.clone().multiplyScalar(-1))); // the free leg kicked out
    point("RightLeg", "RightFoot", lr.clone().multiplyScalar(-0.2).add(up.clone().multiplyScalar(-1)));
    const along = at(bone(small, "Head")).sub(at(bone(small, "LeftFoot"))).normalize(); // foot -> head: turn it to point down
    small.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(0, -1, 0)));
    small.updateMatrixWorld(true);
    const sd = new THREE.Vector3().subVectors(at(bone(small, "LeftArm")), at(bone(small, "RightArm"))); sd.y = 0;
    const r0 = sp(1, 0); r0.y = 0;
    const yaw = Math.atan2(sd.x, sd.z) - Math.atan2(r0.x, r0.z);
    small.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - yaw + YAW_EXTRA)); // face to the camera
    small.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(VIEW, -THREE.MathUtils.degToRad(SWING))); // the swing: head out to the lower left
    small.updateMatrixWorld(true);
    const F = hand.clone().addScaledVector(want, H * FIST.reach); // the ankle sits in the fist here
    small.position.add(F.clone().sub(at(bone(small, "LeftFoot"))));
    small.updateMatrixWorld(true);
    const src = (() => { let f: THREE.MeshStandardMaterial | null = null; small.traverse((o) => { if (!f && (o as THREE.Mesh).isMesh) f = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; }); return f!; })();
    warrokOwn(small, SMALL_TINT); // the held orc: Warrok's own skin, one value lighter than the arm
    // the fist (Warrok's own hand is a dark tangle at 84 px): a palm at the wrist and four thick clawed fingers curled round
    // the ankle, a thumb closing from the other side; the same flat skin as the arm, claws bone-pale
    const skinM = warrokSkin(src, [2, 2], ARM_TINT), clawM = new THREE.MeshStandardMaterial({ color: "#2b2520", roughness: 0.55 }); // thick dark claws
    const knuckM = warrokSkin(src, [1, 1], ARM_KNUCKLE); // knuckles a shade darker: they read as knuckles
    const ax = at(bone(small, "LeftFoot")).sub(at(bone(small, "LeftLeg"))).normalize(); // the shin's axis at the ankle
    const toWrist = hand.clone().sub(F); const u = toWrist.clone().addScaledVector(ax, -toWrist.dot(ax)).normalize();
    let v = new THREE.Vector3().crossVectors(ax, u); if (v.dot(VIEW) < 0) v.negate(); // the fingers come round the front
    const fr = H * FIST.fr, rA = H * FIST.ankle + fr, fist = new THREE.Group(); s.add(fist);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), skinM);
    palm.scale.set(H * 0.07, H * 0.075, H * 0.05); palm.position.copy(F).addScaledVector(u, rA + fr * 0.6);
    palm.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v, ax, u)); fist.add(palm);
    // Warrok's forearm, built (its skinned mesh clips into slabs this close): a thick tapered limb from the wrist up past
    // the top edge, a forearm bulge, a dark leather cuff at the wrist; the frame cuts it, so it never ends in a stump
    const prof = [[0, -0.02], [0.05, -0.01], [0.056, 0.03], [0.07, 0.1], [0.086, 0.2], [0.088, 0.3], [0.082, 0.42], [0.086, 0.55], [0, 0.56]]
      .map(([r, y]) => new THREE.Vector2(r * H, y * H));
    const fore = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), skinM);
    fore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), want.clone().negate()); fore.position.copy(hand); fist.add(fore);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.064, H * 0.06, H * 0.045, 28), new THREE.MeshStandardMaterial({ color: "#4a3426", roughness: 0.9 }));
    cuff.quaternion.copy(fore.quaternion); cuff.position.copy(hand).addScaledVector(want, -H * 0.045); fist.add(cuff);
    const veinM = warrokSkin(src, [1, 3], ARM_KNUCKLE), side2 = new THREE.Vector3().crossVectors(want, VIEW).normalize();
    for (const [a0, a1, y0, y1] of [[-0.3, 0.15, 0.1, 0.4], [0.35, 0.05, 0.13, 0.36], [0.1, 0.45, 0.22, 0.5]]) { // raised veins on the camera side
      const vp: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, yy = (y0 + (y1 - y0) * t) * H, ang = a0 + (a1 - a0) * t + Math.sin(t * 7) * 0.08;
        const rr = (0.073 + 0.016 * Math.min(1, Math.max(0, (yy / H - 0.08) / 0.12))) * H; // the lathe's radius, about
        vp.push(hand.clone().addScaledVector(want, -yy).addScaledVector(VIEW, Math.cos(ang) * rr).addScaledVector(side2, Math.sin(ang) * rr));
      }
      fist.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vp), 20, H * 0.006, 6, false), veinM));
    }
    const finger = (off: number, from: number, to: number, r: number, sign = 1) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = from + (to - from) * (i / 16);
        pts.push(F.clone().addScaledVector(ax, off).addScaledVector(u, Math.cos(t) * rA).addScaledVector(v, sign * Math.sin(t) * rA));
      }
      const cv = new THREE.CatmullRomCurve3(pts);
      fist.add(new THREE.Mesh(new THREE.TubeGeometry(cv, 24, r, 10, false), skinM));
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 12, 10), knuckM); knuckle.position.copy(pts[0]); knuckle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax); fist.add(knuckle); // poles sideways: no dots
      for (const kt of [0.5, 0.78]) { // the knuckle ridges facing out, each with a short thick dark claw
        const i = Math.round(kt * 16), p = pts[i], outw = p.clone().sub(F.clone().addScaledVector(ax, off)).normalize();
        const kn = new THREE.Mesh(new THREE.SphereGeometry(r * 1.06, 12, 10), knuckM); kn.position.copy(p); kn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax); fist.add(kn);
        const spike = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, r * 1.3, 8), clawM);
        const sdir = outw.clone().addScaledVector(VIEW, -outw.dot(VIEW)).normalize(); // in the picture plane: seen side-on as a claw, never end-on as a dot
        spike.position.copy(p).addScaledVector(sdir, r * 1.15); spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sdir); fist.add(spike);
      }
      const tip = pts[16], tan = cv.getTangentAt(1).normalize();
      const claw = new THREE.Mesh(new THREE.ConeGeometry(r * 0.9, r * 3.2, 10), clawM);
      claw.position.copy(tip).addScaledVector(tan, r * 1.0); claw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan); fist.add(claw);
    };
    for (let k = 0; k < 4; k++) finger((k - 1.5) * fr * 1.95, 0.25, FIST.wrap, fr * (k === 3 ? 0.85 : 1));
    finger(-2.6 * fr, -0.2, -1.9, fr * 0.95, 1); // the thumb, closing round the back from the other side
    
    const rim = new THREE.DirectionalLight("#e8f0ff", Number(Q.get("rim") ?? 3)); // a cool rim from behind: the silhouette lifts off the dark tile
    rim.position.copy(F).addScaledVector(VIEW, -H).addScaledVector(RIGHT, H * 0.4).addScaledVector(SCREEN_UP, H * 0.3); rim.target.position.copy(F); s.add(rim, rim.target);
    BOOST = Number(Q.get("boost") ?? 1.5); BIG = true;
    const frameOn = new THREE.Plane().setFromNormalAndCoplanarPoint(want, hand.clone().addScaledVector(want, -H * 0.06)); // frame the fist, not the whole arm
    const c = shoot(s, [...pointsOf(fist, [frameOn], 1), ...pointsOf(small, [], 3)], false, Number(Q.get("fill") ?? 0.84), Number(Q.get("low") ?? 0.5));
    BOOST = 1; BIG = false;
    return c;
  },
  bloodletter: () => bloodletter(Number(Q.get("bang") ?? 40)),
  mines() { // the spiked pot half sunk, its fuse on top
    const s = new THREE.Scene(), p = pot(M, { collar: 1, collarY: -5 }); p.position.y = 5; p.rotation.y = AZ + 0.6; s.add(p);
    return shoot(s, pointsOf(p, [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)], 1), true);
  },
};

async function bake() {
  M = await itemMats();
  const only = new URLSearchParams(location.search).get("only")?.split(",").filter(Boolean) ?? null;
  if (!only || only.includes("arm")) { // Warrok (private art) only when the arm icon is baked
    const g = await new GLTFLoader().loadAsync("/art/characters/game/warrok.glb");
    g.scene.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g.scene, true);
    orcTemplate = { scene: g.scene, clips: g.animations, h: b.max.y - b.min.y };
  }
  const atlas = document.createElement("canvas"); atlas.width = atlas.height = 3 * FRAME;
  const ga = atlas.getContext("2d")!, frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const out: Record<string, string> = {};
  // ?only=arm,totem: rebake just those cells into the shipped atlas (the other icons keep their pixels)
  if (only) {
    const cur = await (await fetch("/sprites/chonk-sticks/items.json")).json();
    const img = new Image(); img.src = `/sprites/chonk-sticks/${cur.image}`; await img.decode();
    ga.drawImage(img, 0, 0);
  }
  for (const [k, [cx, cy]] of Object.entries(ITEM_CELLS)) {
    frames[k] = { x: cx * FRAME, y: cy * FRAME, w: FRAME, h: FRAME };
    if (only && !only.includes(k)) continue;
    const c = await ICONS[k]();
    ga.clearRect(cx * FRAME, cy * FRAME, FRAME, FRAME);
    ga.drawImage(c, cx * FRAME, cy * FRAME);
  }
  document.body.append(atlas);
  const png = atlas.toDataURL("image/png");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(png)))).slice(0, 4).map((x) => x.toString(16).padStart(2, "0")).join("");
  out[`items-${hash}`] = png;
  // review only: the atlas at 84 px (the bar tile) beside 160 px, on the HUD's dark stone
  const rv = document.createElement("canvas"); rv.width = 3 * FRAME + 3 * 84 + 40; rv.height = 3 * FRAME;
  const gr = rv.getContext("2d")!; gr.fillStyle = "#2b2622"; gr.fillRect(0, 0, rv.width, rv.height);
  gr.drawImage(atlas, 0, 0);
  for (const [cx, cy] of Object.values(ITEM_CELLS)) gr.drawImage(atlas, cx * FRAME, cy * FRAME, FRAME, FRAME, 3 * FRAME + 20 + cx * 84, cy * 84 + 20, 84, 84);
  out["items-atlas-debug"] = rv.toDataURL("image/png");
  // review only: every icon at the 84 px bar tile and the 50 px slot, colour and greyscale, on the HUD's dark stone
  const keys = Object.keys(ITEM_CELLS), rs = document.createElement("canvas");
  rs.width = keys.length * 94 + 10; rs.height = 2 * 94 + 2 * 60 + 10;
  const g2 = rs.getContext("2d")!; g2.fillStyle = "#1c1d22"; g2.fillRect(0, 0, rs.width, rs.height);
  keys.forEach((k, i) => {
    const [cx, cy] = ITEM_CELLS[k];
    for (const [row, px, y] of [[0, 84, 10], [1, 84, 104], [2, 50, 198], [3, 50, 258]] as const) {
      const x = 10 + i * (row < 2 ? 94 : 60);
      g2.fillStyle = "#2b2622"; g2.fillRect(x, y, px, px);
      g2.filter = row % 2 ? "grayscale(1)" : "none";
      g2.drawImage(atlas, cx * FRAME, cy * FRAME, FRAME, FRAME, x, y, px, px);
      g2.filter = "none";
    }
  });
  out["items-sizes-debug"] = rs.toDataURL("image/png");
  for (const v of (new URLSearchParams(location.search).get("variants") ?? "").split(",").filter(Boolean)) out[`bloodletter-a${v}-debug`] = bloodletter(Number(v)).toDataURL("image/png"); // trials
  for (const k of only ?? []) { // review only: each rebaked cell at 2x on black and on the HUD's stone colour
    const [cx, cy] = ITEM_CELLS[k], c2 = document.createElement("canvas"); c2.width = 4 * FRAME + 30; c2.height = 2 * FRAME + 20;
    const g3 = c2.getContext("2d")!;
    ["#000000", "#2b2622"].forEach((bg, i) => { g3.fillStyle = bg; g3.fillRect(i * (2 * FRAME + 30), 0, 2 * FRAME + (i ? 0 : 30), c2.height); g3.drawImage(atlas, cx * FRAME, cy * FRAME, FRAME, FRAME, i * (2 * FRAME + 30), 10, 2 * FRAME, 2 * FRAME); });
    out[`${k}-2x-debug`] = c2.toDataURL("image/png");
  }
  bigShots.forEach((u, i) => { out[`icon-big${i}-debug`] = u; });
  (window as any).__bake = { frames: out, json: { "items.json": { image: `items-${hash}.png`, width: atlas.width, height: atlas.height, frames } } };
}
bake().catch((e) => { (window as any).__bake = { error: String(e?.stack ?? e) }; });

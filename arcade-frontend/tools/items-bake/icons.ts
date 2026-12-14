// Offline bake of Chonk Sticks' item icons (inventory plan step 7, docs/art/chonk-sticks.md "Inventory plan step 7" G):
// the same rig and contract as the shop icons (docs/art/chonk-shop.md Part B, tools/shop-bake): three-quarter camera 25°
// above from the front right, warm key upper left, cool fill, rim light; transparent, no text, the subject ~70% of the
// frame. 160 px frames in a 3 x 3 atlas (480 x 480, the ninth cell empty) = public/sprites/chonk-sticks/items.json +
// items-<hash>.png, at most 256 KB. Subjects: the game's own builds (models.ts, the Wall's tools/wall-bake, the meat
// hook's outline in chonkArt) and Warrok (private art: /art/characters/game/warrok.glb must be served by the dev server).
// Run: node tools/items-bake/save.mjs http://localhost:<port> public/sprites/chonk-sticks icons
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { hookOutline } from "../../src/games/chonkArt";
import { mats as wallMats, stake, wall, weather } from "../wall-bake/wall";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { blob, fireCol, grapnel, itemMats, pot, ropeAlong, totem, type ItemMats } from "./models";

const FRAME = 160, SS = 3, FILL = 0.7, LOW = 0.52;
/** Fixed cells (col, row): adding an item never moves the others; (2, 2) is empty. */
export const ITEM_CELLS: Record<string, [number, number]> = {
  flare: [0, 0], wall: [1, 0], totem: [2, 0], backhook: [0, 1], bouncy: [1, 1], grapple: [2, 1], arm: [0, 2], mines: [1, 2],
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
function shoot(scene: THREE.Scene, pts: THREE.Vector3[], clipGround = false): HTMLCanvasElement {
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
  const s = Math.max(x1 - x0, y1 - y0) / FILL;
  cam.setViewOffset(F, F, (x0 + x1) / 2 - s / 2, (y0 + y1) / 2 - s * LOW, s, s);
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
  arm() { // AD pass 2 round 1: one clear silhouette: Warrok's forearm level across the top, its fist holding one smaller
    // orc upside down by the ankle; the small orc's arms hang down past its head, the free leg bent away: nothing crosses
    const s = new THREE.Scene();
    const big = orc("idle", 0.3); s.add(big); big.updateMatrixWorld(true);
    const elbow0 = at(bone(big, "RightForeArm")), hand0 = at(bone(big, "RightHand"));
    const want = sp(1, 0.05).normalize(); // the arm reaching in from the lower left, the fist up at the right
    big.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(hand0.clone().sub(elbow0).normalize(), want));
    big.updateMatrixWorld(true);
    const elbow = at(bone(big, "RightForeArm")), hand = at(bone(big, "RightHand"));
    const cut = new THREE.Plane().setFromNormalAndCoplanarPoint(want, elbow.clone().addScaledVector(want, -orcTemplate!.h * 0.05)); // AD round 2: the forearm level across the top, and the fist
    const shoulder = at(bone(big, "RightArm")), chest = at(bone(big, "Spine2")), out = shoulder.clone().sub(chest);
    out.addScaledVector(want, -out.dot(want)).normalize();
    const side = new THREE.Plane().setFromNormalAndCoplanarPoint(out, shoulder.clone().addScaledVector(out, -orcTemplate!.h * 0.06)); // not the other hand
    const end = new THREE.Plane().setFromNormalAndCoplanarPoint(want.clone().negate(), hand.clone().addScaledVector(want, orcTemplate!.h * 0.07)); // nothing past the fist
    big.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { (m.material as THREE.Material).clippingPlanes = [cut, side, end]; (m.material as THREE.Material).side = THREE.DoubleSide; } });
    // the small orc, posed upright first: arms raised overhead (so upside down they hang below its head), the free
    // (right) leg bent out at the knee
    const small = orc("idle", 0.3); small.scale.setScalar(0.62); s.add(small); small.updateMatrixWorld(true);
    const point = (name: string, child: string, dir: THREE.Vector3) => { // turn bone `name` so it points along dir (world)
      const b = bone(small, name), c = bone(small, child);
      small.updateMatrixWorld(true);
      const cur = at(c).sub(at(b)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(cur, dir.clone().normalize());
      const wq = b.getWorldQuaternion(new THREE.Quaternion()), pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
      small.updateMatrixWorld(true);
    };
    const lr = new THREE.Vector3().subVectors(at(bone(small, "LeftArm")), at(bone(small, "RightArm"))).normalize(), up = new THREE.Vector3(0, 1, 0);
    // arms flung out to the sides (upside down: a flailing T with the head hanging lowest, nothing over the body)
    // arms raised straight overhead, a little apart (upside down: hanging straight down past the head, clear of the body)
    point("LeftArm", "LeftForeArm", lr.clone().multiplyScalar(0.12).add(up)); point("LeftForeArm", "LeftHand", lr.clone().multiplyScalar(0.02).add(up));
    point("RightArm", "RightForeArm", lr.clone().multiplyScalar(-0.12).add(up)); point("RightForeArm", "RightHand", lr.clone().multiplyScalar(-0.02).add(up));
    point("RightUpLeg", "RightLeg", lr.clone().multiplyScalar(-0.3).add(up.clone().multiplyScalar(-1))); // the free leg straight up beside the held one (a narrow V)
    point("RightLeg", "RightFoot", lr.clone().multiplyScalar(-0.3).add(up.clone().multiplyScalar(-1)));
    const along = at(bone(small, "Head")).sub(at(bone(small, "LeftFoot"))).normalize(); // foot -> head: turn it to point down
    small.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(0, -1, 0)));
    small.updateMatrixWorld(true);
    // face it to the camera so its spread arms and bent leg show side to side
    const sd = new THREE.Vector3().subVectors(at(bone(small, "LeftArm")), at(bone(small, "RightArm"))); sd.y = 0;
    const r0 = sp(1, 0); r0.y = 0;
    const yaw = Math.atan2(sd.x, sd.z) - Math.atan2(r0.x, r0.z); // about the vertical only (it stays head down)
    small.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - yaw)); // (its free leg on the side away from the arm)
    small.updateMatrixWorld(true);
    small.position.add(hand.clone().addScaledVector(want, orcTemplate!.h * 0.02).addScaledVector(SCREEN_UP, -orcTemplate!.h * 0.12).sub(at(bone(small, "LeftFoot"))));
    // AD round 3: read at 84 px: a gap of air between the fist and the ankle (the grip reads as two shapes), the hanging orc's
    // skin lifted well off the dark tile (own materials: brighter, a little self-lit), a key from the front and a rim behind
    const lift = (o3: THREE.Object3D, tint: string, glow: string, k: number) => o3.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial, mat = src.clone();
      mat.color = (mat.color ?? new THREE.Color("#fff")).clone().multiply(new THREE.Color(tint));
      mat.emissive = new THREE.Color(glow); mat.emissiveIntensity = k; if (mat.map) mat.emissiveMap = mat.map;
      mat.clippingPlanes = src.clippingPlanes; mat.side = src.side; m.material = mat;
    });
    lift(small, "#ffffff", "#d6e89a", 0.95); lift(big, "#ffffff", "#f0c49a", 0.6);
    const key = new THREE.DirectionalLight("#fff4e0", 2.2); key.position.copy(small.position).addScaledVector(VIEW, 50).addScaledVector(SCREEN_UP, 30); key.target = small; s.add(key);
    const rim = new THREE.DirectionalLight("#e8f4ff", 5); rim.position.copy(small.position).addScaledVector(VIEW, -60).addScaledVector(RIGHT, 25).addScaledVector(SCREEN_UP, 10); rim.target = small; s.add(rim);
    BOOST = 2.1; BIG = true;
    const c = shoot(s, [...pointsOf(big, [cut, side, end], 2), ...pointsOf(small, [], 3)]);
    BOOST = 1; BIG = false;
    return c;
  },
  mines() { // the spiked pot half sunk, its fuse on top
    const s = new THREE.Scene(), p = pot(M, { collar: 1, collarY: -5 }); p.position.y = 5; p.rotation.y = AZ + 0.6; s.add(p);
    return shoot(s, pointsOf(p, [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)], 1), true);
  },
};

async function bake() {
  M = await itemMats();
  const g = await new GLTFLoader().loadAsync("/art/characters/game/warrok.glb");
  g.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g.scene, true);
  orcTemplate = { scene: g.scene, clips: g.animations, h: b.max.y - b.min.y };
  const atlas = document.createElement("canvas"); atlas.width = atlas.height = 3 * FRAME;
  const ga = atlas.getContext("2d")!, frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const out: Record<string, string> = {};
  for (const [k, [cx, cy]] of Object.entries(ITEM_CELLS)) {
    const c = await ICONS[k]();
    ga.drawImage(c, cx * FRAME, cy * FRAME);
    frames[k] = { x: cx * FRAME, y: cy * FRAME, w: FRAME, h: FRAME };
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
  bigShots.forEach((u, i) => { out[`icon-big${i}-debug`] = u; });
  (window as any).__bake = { frames: out, json: { "items.json": { image: `items-${hash}.png`, width: atlas.width, height: atlas.height, frames } } };
}
bake().catch((e) => { (window as any).__bake = { error: String(e?.stack ?? e) }; });

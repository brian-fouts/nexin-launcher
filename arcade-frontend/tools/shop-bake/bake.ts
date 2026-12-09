// Offline bake of Bling My Grunt's shop item sprites (docs/art/arcade-shop.md): each icon is a render of what the
// item visibly adds to a grunt in the game (blingLook.ts / blingDress.ts on the Warrok model, makeAxe), all with one
// camera direction, one light rig and one material look, on a transparent background. Output: a 4 x 2 atlas of
// 160 px frames = public/sprites/bling-my-grunt/shop.json + shop.png. Runs in a browser, never in the game.
//
// Run: start the arcade-frontend dev server with the private art in public/art (scripts/build-push.sh pulls it; locally
// copy it out of the image art.lock pins), open /tools/shop-bake/index.html, wait for window.__bake (a data: URL of the
// atlas + the frames) and save it, e.g. with tools/shop-bake/save.py (Playwright). The page also shows the atlas.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { makeAxe } from "../../src/td/art/handWeapon";
import { dress } from "../../src/games/blingDress";
import { lookFor, METALS, type Levels } from "../../src/games/blingLook";
import { modelUrl } from "../../src/td/render/horde";
import { SHOPS } from "../../src/games/shopLogic";

const GAME = "bling-my-grunt";
const REGEN_TURN = Number(new URLSearchParams(location.search).get("turn") ?? "-1.3");
const FRAME = 160; // px per sprite in the atlas
const SS = 3; // rendered at 3x, then downscaled (clean edges)
const COLS = 4;
const STEEL = METALS[2];
const FILL = 0.68; // the subject's share of the frame
const LOW = 0.51; // the subject's centre sits this far down the frame (slightly low)

// ------------------------------------------------------------------------------------------------ helpers
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

function softTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const SOFT = softTex();

// blingDress's steel, but metalness 0.85 so it shows the room's reflections (worn metal, not white plastic) in the icon light
const steel = (glow = 0) => new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.45, metalness: 0.85,
  emissive: glow ? new THREE.Color("#ff6a00") : new THREE.Color(0), emissiveIntensity: glow * 2.2, envMapIntensity: 1.4 });

/** An axe with its head in steel (as blingDress does), optionally burning. */
function steelAxe(burn = 0) {
  const axe = makeAxe();
  axe.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.MeshStandardMaterial).metalness > 0.3) m.material = steel(burn); });
  return axe;
}

const bone = (root: THREE.Object3D, name: string) => {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, "") === name) hit = o; });
  if (!hit) throw new Error(`no bone ${name}`);
  return hit as THREE.Object3D;
};
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

/** Soft particles (fire, glow, dust): camera-facing sprites, normal blending so the alpha stays correct. */
function puffs(n: number, seed: number, f: (r: () => number, i: number) => { p: THREE.Vector3; size: number; color: THREE.Color; alpha: number }) {
  const g = new THREE.Group();
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const s = f(r, i);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: s.color, transparent: true, opacity: s.alpha, depthWrite: false }));
    sp.position.copy(s.p);
    sp.scale.setScalar(s.size);
    sp.renderOrder = 2;
    g.add(sp);
  }
  return g;
}

// fire ramp (the Effects page's "fire": white-hot core, orange flame, red tips, smoke)
const FIRE: [number, [number, number, number]][] = [[0, [1, 0.95, 0.75]], [0.25, [1, 0.6, 0.15]], [0.6, [0.85, 0.2, 0.05]], [1, [0.2, 0.18, 0.17]]];
function fireColor(t: number) {
  for (let i = 1; i < FIRE.length; i++) {
    const [t1, c1] = FIRE[i], [t0, c0] = FIRE[i - 1];
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return new THREE.Color(c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k); }
  }
  return new THREE.Color(...FIRE[FIRE.length - 1][1]);
}

// ------------------------------------------------------------------------------------------------ the rig
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(FRAME * SS, FRAME * SS, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.localClippingEnabled = true;
/** What metal reflects: a pale sky above a sharp horizon and dark ground below (so steel reads as steel, not white). */
function skyEnv(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, "#b9c2cf"); v.addColorStop(0.42, "#8d939b"); v.addColorStop(0.5, "#5a564f"); v.addColorStop(0.53, "#2b2723"); v.addColorStop(1, "#141210");
  g.fillStyle = v; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.PMREMGenerator(renderer).fromEquirectangular(t).texture;
}
const ENV = skyEnv();
renderer.outputColorSpace = THREE.SRGBColorSpace;

// one camera direction for every sprite: three-quarter, 25 degrees above, from the front-right
const EL = THREE.MathUtils.degToRad(25), AZ = THREE.MathUtils.degToRad(30);
const VIEW = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL)); // towards the camera
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3().crossVectors(UP, VIEW).normalize();
const SCREEN_UP = new THREE.Vector3().crossVectors(VIEW, RIGHT).normalize();

function rig(scene: THREE.Scene, centre: THREE.Vector3, size: number) {
  const place = (l: THREE.DirectionalLight, r: number, u: number, v: number) => {
    l.position.copy(centre).addScaledVector(RIGHT, r * size).addScaledVector(SCREEN_UP, u * size).addScaledVector(VIEW, v * size);
    l.target.position.copy(centre);
    scene.add(l, l.target);
  };
  place(new THREE.DirectionalLight("#ffe3c2", 2.4), -4, 5, 4); // warm key (~5200 K) from the upper left, like the HUD
  place(new THREE.DirectionalLight("#bcd0ff", 0.7), 5, 0.5, 3); // soft cool fill
  place(new THREE.DirectionalLight("#dfe8ff", 2.2), 3, 3, -5); // thin rim from behind, separates dark metal / green skin from the stone
  scene.add(new THREE.HemisphereLight("#c9d6ef", "#3b3128", 0.9));
  scene.environment = ENV;
  scene.environmentIntensity = 0.5;
}

/** Renders `scene` framing the points `pts` (subject ~FILL of the frame, centred slightly low) into a FRAME px canvas. */
function shoot(scene: THREE.Scene, pts: THREE.Vector3[], perspective = 0): HTMLCanvasElement {
  const box = new THREE.Box3().setFromPoints(pts);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  rig(scene, centre, radius);
  let cam: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  if (perspective) {
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(perspective / 2)) * 1.1;
    cam = new THREE.PerspectiveCamera(perspective, 1, dist * 0.1, dist * 4);
    cam.position.copy(centre).addScaledVector(VIEW, dist);
  } else {
    cam = new THREE.OrthographicCamera(-radius * 1.5, radius * 1.5, radius * 1.5, -radius * 1.5, 0.01, radius * 20);
    cam.position.copy(centre).addScaledVector(VIEW, radius * 8);
  }
  cam.up.copy(UP);
  cam.lookAt(centre);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  // the box's corners on a virtual 1000 px frame, then crop to the subject with setViewOffset
  const F = 1000;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) {
    const p = q.clone().project(cam);
    const x = (p.x + 1) / 2 * F, y = (1 - p.y) / 2 * F;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const s = Math.max(x1 - x0, y1 - y0) / FILL;
  cam.setViewOffset(F, F, (x0 + x1) / 2 - s / 2, (y0 + y1) / 2 - s * LOW, s, s);
  renderer.render(scene, cam);
  const out = document.createElement("canvas");
  out.width = out.height = FRAME;
  const g = out.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(renderer.domElement, 0, 0, FRAME, FRAME);
  if (location.search.includes("debug")) { const big = document.createElement("canvas"); big.width = big.height = 320; big.getContext("2d")!.drawImage(renderer.domElement, 0, 0, 320, 320); big.style.background = "#3a3836"; document.body.append(big); }
  return out;
}

/** World positions of `obj`'s vertices (skinned meshes as posed), those kept by `planes` (the clipping), every `step`th. */
function pointsOf(obj: THREE.Object3D, planes: THREE.Plane[] = [], step = 3): THREE.Vector3[] {
  obj.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes.position || !o.visible) return;
    if ((m.material as THREE.Material).depthWrite === false) return;
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += step) {
      const v = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld);
      if (planes.every((pl) => pl.distanceToPoint(v) >= 0)) out.push(v);
    }
  });
  return out;
}

// ------------------------------------------------------------------------------------------------ Warrok
type Orc = { root: THREE.Object3D; h: number };
/** Cuts everything outside `planes` away (all of `root`'s materials): isolates a fist or a foot. */
function clip(root: THREE.Object3D, planes: THREE.Plane[]) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) { x.clippingPlanes = planes; x.side = THREE.DoubleSide; }
  });
}
/** A plane that keeps the side `normal` points to, through `p`. */
const keep = (normal: THREE.Vector3, p: THREE.Vector3) => new THREE.Plane().setFromNormalAndCoplanarPoint(normal.clone().normalize(), p);
let template: { scene: THREE.Object3D; clips: THREE.AnimationClip[]; h: number } | null = null;

async function loadOrc() {
  const g = await new GLTFLoader().loadAsync(modelUrl("warrok"));
  g.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g.scene, true);
  template = { scene: g.scene, clips: g.animations, h: b.max.y - b.min.y };
}

/** A dressed orc (blingDress, at upgrade levels `lv`) posed at `t` seconds into `clip`, feet on the ground. */
function orc(lv: Levels, clip: string, t: number, tint?: THREE.Color, axe = true): Orc {
  const root = SkeletonUtils.clone(template!.scene);
  const look = lookFor(lv);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.frustumCulled = false;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
      const c = (x as THREE.MeshStandardMaterial).clone();
      if (tint) c.emissive = (c.emissive ?? new THREE.Color()).clone().add(tint.clone().multiplyScalar(0.15)); // as horde.ts tints regen (less: the glow sprites carry the green, the skin stays readable)
      return c;
    });
    m.material = Array.isArray(m.material) ? mats : mats[0];
  });
  // the pose first (the dress sticks to the bones where they are), then the look
  const mixer = new THREE.AnimationMixer(root);
  const c = template!.clips.find((x) => x.name === clip)!;
  mixer.clipAction(c).play();
  mixer.setTime(t);
  root.updateMatrixWorld(true);
  dress(root, template!.h, look);
  if (!axe) { const gone: THREE.Object3D[] = []; root.traverse((o) => { if (o.userData.blingAxe) gone.push(o); }); gone.forEach((o) => o.parent?.remove(o)); }
  mixer.setTime(t);
  root.scale.setScalar(look.bulk);
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.updateMatrixWorld(true);
  return { root: wrap, h: template!.h * look.bulk };
}

/** The clip time where `pick` is largest (e.g. the right fist highest in the roar). */
function bestTime(clip: string, pick: (r: THREE.Object3D) => number) {
  const root = SkeletonUtils.clone(template!.scene);
  const mixer = new THREE.AnimationMixer(root);
  const c = template!.clips.find((x) => x.name === clip)!;
  mixer.clipAction(c).play();
  let best = 0, bv = -Infinity;
  for (let i = 0; i <= 60; i++) {
    const t = (c.duration * i) / 60;
    mixer.setTime(t);
    root.updateMatrixWorld(true);
    const v = pick(root);
    if (v > bv) { bv = v; best = t; }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ the eight sprites
const SPRITES: Record<string, () => HTMLCanvasElement> = {
  damage() { // one big steel axe, diagonal, head upper right
    const s = new THREE.Scene();
    const axe = steelAxe();
    axe.rotation.set(0, -AZ + Math.PI / 2, -0.72);
    s.add(axe);
    return shoot(s, pointsOf(axe, [], 1));
  },
  atk_speed() { // two axes crossed (the twin-axe look from attack speed 10)
    const s = new THREE.Scene();
    const a = steelAxe(), b = steelAxe();
    a.rotation.set(0, -AZ + Math.PI / 2, -0.7);
    b.rotation.set(0, -AZ - Math.PI / 2, -0.7); // turned round: its bit faces out to the left
    a.position.set(-0.17, 0, 0.02); b.position.set(0.17, 0, -0.02);
    s.add(a, b);
    return shoot(s, pointsOf(s, [], 1));
  },
  splash() { // the axe head burning (splash 20: glowing head + real flame wrapped round it)
    const s = new THREE.Scene();
    const axe = steelAxe(1);
    axe.rotation.set(0, -AZ + Math.PI / 2, -0.72);
    s.add(axe);
    axe.updateMatrixWorld(true);
    const head = new THREE.Vector3(0, 0.6, 0.09).applyMatrix4(axe.matrixWorld); // the middle of the bit
    const fire = puffs(220, 7, (r) => {
      const t = Math.pow(r(), 0.85); // 0 = hot core at the head, 1 = smoke at the tips
      const a = r() * Math.PI * 2, rad = (0.05 + 0.16 * r()) * (1 - 0.55 * t);
      const behind = r() < 0.5 ? -1 : 1; // flames lick round the bit (front and back), its middle stays visible
      return { p: head.clone().add(new THREE.Vector3(Math.cos(a) * rad * 1.3, -0.04 + t * 0.45, Math.sin(a) * rad)).addScaledVector(VIEW, behind * 0.06),
        size: (0.07 + 0.12 * r()) * (1 - 0.5 * t), color: fireColor(t), alpha: t > 0.8 ? 0.2 : (behind > 0 ? 0.45 : 0.8) - 0.4 * t };
    });
    s.add(fire);
    const pts = pointsOf(axe, [], 1);
    pts.push(head.clone().add(new THREE.Vector3(0, 0.5, 0)), head.clone().add(new THREE.Vector3(0.2, 0.05, 0)), head.clone().add(new THREE.Vector3(-0.2, 0.05, 0)));
    return shoot(s, pts);
  },
  armor() { // a steel shoulder plate (blingDress's dome, rimmed) in front of the spiked helmet
    const s = new THREE.Scene();
    const plate = new THREE.Group();
    plate.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), steel()));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.018, 10, 40), steel());
    rim.rotation.x = Math.PI / 2;
    plate.add(rim);
    plate.rotation.set(0.35, AZ, -0.45);
    plate.position.set(0.12, -0.05, 0.16);
    const helm = new THREE.Group();
    helm.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 18, 0, Math.PI * 2, 0, Math.PI / 1.8), steel()));
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.016, 10, 40), steel());
    brim.rotation.x = Math.PI / 2; brim.position.y = -0.035;
    helm.add(brim);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.21, 16), steel());
    spike.position.y = 0.25;
    helm.add(spike);
    helm.position.set(-0.13, 0.12, -0.12);
    s.add(plate, helm);
    s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide; });
    return shoot(s, pointsOf(s, [], 1));
  },
  health() { // Warrok head and shoulders at full bulk (health 20), front three-quarter
    const s = new THREE.Scene();
    const o = orc({ health: 20 }, "idle", 0.4, undefined, false);
    o.root.rotation.y = AZ - 0.55;
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const cut = keep(UP, at(bone(o.root, "Spine1")));
    clip(o.root, [cut]);
    return shoot(s, pointsOf(o.root, [cut], 2));
  },
  regen() { // Warrok raising his fist (the swing's wind-up), the fist and forearm in the green life glow (regen 20)
    const s = new THREE.Scene();
    const t = bestTime("attack", (r) => at(bone(r, "RightHand")).y - at(bone(r, "Head")).y);
    const o = orc({ regen: 20 }, "attack", t, new THREE.Color(0.25, 0.9, 0.35), false);
    o.root.rotation.y = AZ + REGEN_TURN;
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const r = o.root;
    const hand = at(bone(r, "RightHand")), elbow = at(bone(r, "RightForeArm")), shoulder = at(bone(r, "RightArm"));
    const cut = keep(hand.clone().sub(shoulder), elbow.clone().lerp(shoulder, 0.45)); // the forearm and fist, cut above the elbow
    clip(r, [cut]);
    const pts = pointsOf(r, [cut], 1);
    const back = puffs(26, 13, (rr) => ({ p: hand.clone().lerp(elbow, rr() * 0.8).add(new THREE.Vector3(rr() - 0.5, rr() - 0.5, rr() - 0.5).multiplyScalar(o.h * 0.08)).addScaledVector(VIEW, -o.h * 0.1),
      size: o.h * (0.12 + 0.08 * rr()), color: new THREE.Color(0.2, 0.95, 0.35), alpha: 0.35 }));
    s.add(back); // the glow behind the arm: a green halo round its outline
    s.add(puffs(70, 11, (rr) => {
      const k = rr();
      return { p: hand.clone().lerp(elbow, k * 0.9).add(new THREE.Vector3(rr() - 0.5, rr() - 0.5, rr() - 0.5).multiplyScalar(o.h * 0.09)).addScaledVector(VIEW, o.h * 0.04),
        size: o.h * (0.04 + 0.07 * rr()), color: new THREE.Color(0.35, 1, 0.45), alpha: 0.3 + 0.25 * rr() - 0.15 * k };
    }));
    return shoot(s, pts);
  },
  move_speed() { // one steel boot (and the foot in it), side view, with the dust puff behind the heel (move speed 5+)
    const s = new THREE.Scene();
    const o = orc({ move_speed: 14 }, "idle", 0.4, undefined, false);
    o.root.rotation.y = AZ + Math.PI / 2; // his right side to the camera, toes to the right
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const r = o.root;
    const ankle = at(bone(r, "RightFoot")), toe = at(bone(r, "RightToe_End")), knee = at(bone(r, "RightLeg")), other = at(bone(r, "LeftFoot"));
    const side = ankle.clone().sub(other); side.y = 0;
    const fwd = toe.clone().sub(ankle); fwd.y = 0; fwd.normalize();
    const top = knee.clone().lerp(ankle, 0.45);
    const cuts = [keep(side, ankle.clone().lerp(other, 0.5)),
      keep(fwd.clone().negate(), toe.clone().addScaledVector(fwd, o.h * 0.02)), keep(fwd, ankle.clone().addScaledVector(fwd, -o.h * 0.09))];
    cuts.push(keep(UP.clone().negate(), top)); // cut at mid-shin
    clip(r, cuts);
    const pts = pointsOf(r, cuts, 1);
    const back = ankle.clone().sub(toe); back.y = 0; back.normalize();
    const heel = ankle.clone().addScaledVector(back, o.h * 0.03); heel.y = o.h * 0.02;
    s.add(puffs(46, 5, (rr) => {
      const k = rr();
      return { p: heel.clone().addScaledVector(back, o.h * (0.02 + 0.15 * k)).add(new THREE.Vector3(0, o.h * 0.06 * k * rr(), 0)).addScaledVector(RIGHT, 0),
        size: o.h * (0.035 + 0.07 * k), color: new THREE.Color("#a5967c"), alpha: 0.5 - 0.32 * k };
    }));
    pts.push(heel.clone().addScaledVector(back, o.h * 0.15));
    return shoot(s, pts);
  },
  count() { // three whole grunts in a staggered row, nearest largest, soft contact shadows
    const s = new THREE.Scene();
    const spots: [number, number, number][] = [[-0.38, -0.4, 0.2], [0, 0, 0.9], [0.38, 0.4, 1.6]];
    const pts: THREE.Vector3[] = [];
    spots.forEach(([x, z, t], i) => {
      const o = orc({ damage: 10 }, "idle", t);
      o.root.position.set(x * o.h, 0, z * o.h);
      o.root.rotation.y = AZ + 0.2 - i * 0.15;
      s.add(o.root);
      pts.push(...pointsOf(o.root, [], 4));
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(o.h * 0.5, o.h * 0.5), new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(x * o.h, 0.5, z * o.h);
      s.add(sh);
    });
    return shoot(s, pts, 30);
  },
};

// ------------------------------------------------------------------------------------------------ bake
async function bake() {
  await loadOrc();
  const keys = SHOPS[GAME].items.map((i) => i.key);
  const rows = Math.ceil(keys.length / COLS);
  const atlas = document.createElement("canvas");
  atlas.width = COLS * FRAME; atlas.height = rows * FRAME;
  const g = atlas.getContext("2d")!;
  const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  keys.forEach((k, i) => {
    const f = SPRITES[k];
    if (!f) throw new Error(`no sprite recipe for ${k}`);
    const x = (i % COLS) * FRAME, y = Math.floor(i / COLS) * FRAME;
    g.drawImage(f(), x, y);
    frames[k] = { x, y, w: FRAME, h: FRAME };
  });
  document.body.append(atlas);
  const json = { image: "shop.png", width: atlas.width, height: atlas.height, frames };
  (window as any).__bake = { png: atlas.toDataURL("image/png"), json };
}

bake().catch((e) => { (window as any).__bake = { error: String(e?.stack ?? e) }; document.body.append(String(e)); });

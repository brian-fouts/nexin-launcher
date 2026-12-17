// Offline bake of Of Fire and Fang's icons (art brief 5.5): every Build popover item is a render of the building as it
// stands in the game (wood tier, built; the stone upgrade = the stone wall; the settler = the villager carrying
// firewood), and the top bar's resources are the step's own props (berries, the bucket, split logs, a quarry block).
// One rig for all: three-quarter view 25 degrees above, a long lens, the Day key from the upper left, a soft sky fill,
// transparent background (the popover's dark stone shows through). Output: one atlas of 160 px frames ->
// public/sprites/of-fire-and-fang-build/shop.json + shop-<hash>.png (save.py). Runs in a browser, never in the game.
// Run: arcade-frontend dev server with the private art reachable at /art (the villager), open
// /tools/fang-icon-bake/index.html, wait for window.__bake, save with tools/fang-icon-bake/save.py.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FangBuildingKit, berryMaterials, type FangBuild } from "../../src/art/fangBuildings";
import { TexCache } from "../../src/art/fangMaterials";

const FRAME = 160, COLS = 4;
export const BUILD_ICONS: [string, FangBuild, "wood" | "stone"][] = [
  ["wall", "wall", "wood"], ["gate", "gate", "wood"], ["tower", "watchtower", "wood"], ["torch", "torch", "wood"],
  ["brazier", "brazier", "wood"], ["bell", "bell", "wood"], ["storehouse", "storehouse", "wood"], ["upgrade", "wall", "stone"],
];
const RESOURCES = ["food", "water", "fang-wood", "fang-stone"];
const KEYS = [...BUILD_ICONS.map((b) => b[0]), "settler", ...RESOURCES];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(FRAME * 2, FRAME * 2); // 2x, downsampled into the atlas
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xc6d0dc, 0x4a4032, 1.1));
const key = new THREE.DirectionalLight(0xfff0d8, 2.8); key.position.set(-6, 9, 5); scene.add(key); // upper left
const rim = new THREE.DirectionalLight(0xb8c4d8, 0.5); rim.position.set(5, 4, -6); scene.add(rim);
const cam = new THREE.PerspectiveCamera(16, 1, 0.1, 400);

/** Frame `obj` from the fixed rig: azimuth 35 degrees right of front, 25 degrees above, its bounding sphere filling ~88%. */
function shoot(obj: THREE.Object3D): HTMLCanvasElement {
  scene.add(obj); obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), s = box.getBoundingSphere(new THREE.Sphere());
  const el = THREE.MathUtils.degToRad(25), az = THREE.MathUtils.degToRad(35);
  const dist = s.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) / 0.94;
  cam.position.set(s.center.x + dist * Math.cos(el) * Math.sin(az), s.center.y + dist * Math.sin(el), s.center.z + dist * Math.cos(el) * Math.cos(az));
  cam.lookAt(s.center); cam.near = dist / 10; cam.far = dist * 10; cam.updateProjectionMatrix();
  // the matte from a black and a white backdrop: additive flames and glow keep their light on any popover stone
  const grab = (bg: number) => {
    renderer.setClearColor(bg, 1); renderer.render(scene, cam);
    const c = document.createElement("canvas"); c.width = c.height = FRAME;
    const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(renderer.domElement, 0, 0, FRAME, FRAME);
    return g.getImageData(0, 0, FRAME, FRAME);
  };
  const k = grab(0x000000), w = grab(0xffffff);
  scene.remove(obj);
  const out = new ImageData(FRAME, FRAME);
  for (let i = 0; i < k.data.length; i += 4) {
    const a = Math.max(0, Math.min(1, 1 - ((w.data[i] - k.data[i]) + (w.data[i + 1] - k.data[i + 1]) + (w.data[i + 2] - k.data[i + 2])) / (3 * 255)));
    for (let j = 0; j < 3; j++) out.data[i + j] = a > 0.004 ? Math.min(255, k.data[i + j] / a) : 0;
    out.data[i + 3] = Math.round(a * 255);
  }
  const c = document.createElement("canvas"); c.width = c.height = FRAME; c.getContext("2d")!.putImageData(out, 0, 0);
  return c;
}

const white = (g: THREE.BufferGeometry) => { g.setAttribute("color", new THREE.Float32BufferAttribute(new Array(g.attributes.position.count * 3).fill(1), 3)); return g; };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0]) => {
  const o = new THREE.Mesh(white(g), m); o.position.set(...p); o.rotation.set(...r); return o;
};

async function main() {
  const tex = new TexCache(), kit = new FangBuildingKit(tex), M = kit.mats, out: Record<string, HTMLCanvasElement> = {};
  await tex.ready();
  for (const [k, kind, tier] of BUILD_ICONS) out[k] = shoot(kit.make(kind, tier, "built").group);
  // settler: the villager carrying firewood (the game's fang-worker, carry_wood, one stride in)
  const gltf = await new GLTFLoader().loadAsync("/art/characters/fang-worker.glb");
  const mixer = new THREE.AnimationMixer(gltf.scene), clip = gltf.animations.find((a) => a.name === "carry_wood")!;
  mixer.clipAction(clip).play(); mixer.update(0.3); gltf.scene.updateMatrixWorld(true);
  out.settler = shoot(gltf.scene);
  // food: a cluster of the bush's berries (its berry material: dark red, glossy) on two leaves
  const food = new THREE.Group(), leafMat = new THREE.MeshStandardMaterial({ color: "#58693f", roughness: 0.7, side: THREE.DoubleSide });
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.05, 0.035, 0.13, 0); leaf.quadraticCurveTo(0.05, -0.035, 0, 0);
  for (const [ry, x] of [[0.4, -0.02], [-2.6, 0.02]] as const) { const lg = new THREE.ShapeGeometry(leaf, 6); lg.rotateX(-Math.PI / 2); const m = new THREE.Mesh(lg, leafMat); m.rotation.y = ry; m.position.set(x, 0, 0); food.add(m); }
  const berryMat = berryMaterials(tex).berries; berryMat.onBeforeCompile = () => {}; berryMat.customProgramCacheKey = () => "fang-icon-berry";
  for (const [x, y, z] of [[0, 0.02, 0], [0.032, 0.018, 0.01], [-0.03, 0.018, 0.012], [0.008, 0.02, 0.034], [0.01, 0.02, -0.03], [-0.02, 0.016, -0.026], [0.03, 0.016, -0.024], [0.002, 0.048, 0.004], [-0.016, 0.044, 0.018]] as const) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.019, 1), berryMat); b.position.set(x, y, z); food.add(b);
  }
  out.food = shoot(food);
  // water: the staved bucket, iron hoops, a dark water surface
  const water = new THREE.Group();
  water.add(mesh(new THREE.CylinderGeometry(0.15, 0.125, 0.3, 14, 1, true), M.plank, [0, 0.15, 0]));
  water.add(mesh(new THREE.CircleGeometry(0.125, 14), M.plank, [0, 0.002, 0], [-Math.PI / 2, 0, 0]));
  for (const y of [0.05, 0.25]) water.add(mesh(new THREE.CylinderGeometry(0.153 - y * 0.09, 0.15 - y * 0.09, 0.025, 14, 1, true), M.iron, [0, y, 0]));
  water.add(new THREE.Mesh(new THREE.CircleGeometry(0.143, 14).rotateX(-Math.PI / 2).translate(0, 0.27, 0), new THREE.MeshStandardMaterial({ color: "#1c2a30", roughness: 0.08, metalness: 0.2 })));
  const bail = new THREE.TorusGeometry(0.15, 0.006, 4, 16, Math.PI); water.add(mesh(bail, M.iron, [0, 0.3, 0], [0, 0.4, 0]));
  (M.plank as THREE.Material).side = THREE.DoubleSide;
  out.water = shoot(water);
  // wood: two split logs, end grain toward the camera
  const wood = new THREE.Group();
  for (const [x, y, r] of [[-0.1, 0.1, 0.1], [0.1, 0.1, 0.095], [0, 0.27, 0.09]] as const) {
    wood.add(mesh(new THREE.CylinderGeometry(r, r * 1.04, 0.7, 9, 1, true), M.bark, [x, y, 0], [Math.PI / 2, 0, 0]));
    for (const z of [-0.35, 0.35]) wood.add(mesh(new THREE.CircleGeometry(r * 0.97, 9), M.plank, [x, y, z], [0, z < 0 ? Math.PI : 0, 0]));
  }
  out["fang-wood"] = shoot(wood);
  // stone: a rough grey block from the quarry
  const sg = new THREE.BoxGeometry(0.5, 0.32, 0.36, 3, 2, 2), sp = sg.attributes.position;
  for (let i = 0; i < sp.count; i++) { const h = Math.sin(i * 12.9898) * 43758.5453; const n = (h - Math.floor(h) - 0.5) * 0.035; sp.setXYZ(i, sp.getX(i) + n, sp.getY(i) + n * 0.7, sp.getZ(i) - n); }
  sg.computeVertexNormals(); out["fang-stone"] = shoot(mesh(sg, M.stone, [0, 0.16, 0], [0, 0.3, 0]));
  // the atlas
  const rows = Math.ceil(KEYS.length / COLS), atlas = document.createElement("canvas");
  atlas.width = COLS * FRAME; atlas.height = rows * FRAME;
  const g = atlas.getContext("2d")!, frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  KEYS.forEach((k, i) => { const x = (i % COLS) * FRAME, y = Math.floor(i / COLS) * FRAME; g.drawImage(out[k], x, y); frames[k] = { x, y, w: FRAME, h: FRAME }; });
  document.body.append(atlas);
  (window as any).__bake = { png: atlas.toDataURL("image/png"), json: { width: atlas.width, height: atlas.height, frames } };
}
main().catch((e) => { console.error(e); (window as any).__bake = { error: String(e?.stack ?? e) }; });

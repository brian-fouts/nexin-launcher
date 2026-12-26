// Offline bake of Of Fire and Fang's icons (art brief 5.5): every Build popover item is a render of the building as it
// stands in the game (wood tier, built; the stone upgrade = the stone wall; the settler = the villager carrying
// firewood), and the top bar's resources are the step's own props (berries, the bucket, split logs, a quarry block).
// One rig for all: three-quarter view 25 degrees above, a long lens, the Day key from the upper left (live review: +1
// stop), a soft sky fill and a soft cool rim from behind so the silhouette separates from the popover's dark stone,
// each subject framed tight on its own projected outline (not its bounding sphere), transparent background (the popover's dark stone shows through). Output: one atlas of 160 px frames ->
// public/sprites/of-fire-and-fang-build/shop.json + shop-<hash>.png (save.py). Runs in a browser, never in the game.
// Run: arcade-frontend dev server with the private art reachable at /art (the villager), open
// /tools/fang-icon-bake/index.html, wait for window.__bake, save with tools/fang-icon-bake/save.py. A full bake writes only
// its own cells: afterwards run the portrait bake, then save.py with --add=repair (ord-repair, act-bar, act-brazier) and
// with --add=forge (forge) and --add=plan (ord-plan, ord-propose, ord-village).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FangBuildingKit, berryMaterials, type FangBuild } from "../../src/art/fangBuildings";
import { TexCache } from "../../src/art/fangMaterials";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { FANG_ICON, REPAIR_FRAME, VAMPIRE_FRAME, VAMPIRE_ICON } from "../../src/games/fangIcons";

const FRAME = 160, COLS = 4;
export const BUILD_ICONS: [string, FangBuild, "wood" | "stone"][] = [
  ["wall", "wall", "wood"], ["gate", "gate", "wood"], ["tower", "watchtower", "wood"], ["torch", "torch", "wood"],
  ["brazier", "brazier", "wood"], ["bell", "bell", "wood"], ["storehouse", "storehouse", "wood"], ["upgrade", "wall", "stone"],
];
const RESOURCES = ["food", "water", "fang-wood", "fang-stone"];
/** The top bar's phase discs (brief 1.8): forged iron discs, a muted gold sun / a bone crescent moon, seen face on. */
const PHASES = ["phase-sun", "phase-moon"];
/** The vampire's action tiles (brief 6.4): the HUD's hand-drawn glyphs (fangIcons.ts) raised in bone on a forged iron
 *  disc, seen face on like the phase discs: Strike, Feed, Hide, Nest (frames act-*). */
const ACTS = Object.keys(VAMPIRE_FRAME) as (keyof typeof VAMPIRE_FRAME)[];
/** The Build popover's Arm row (N17, frames arm-<weapon>): the soldier's four weapons as props (the F2b table: longbow
 *  with a nocked arrow, arming sword, bearded war axe, pike head with langets on a shortened shaft so the head reads),
 *  each laid on the diagonal and turned a little toward the key, from the face-on rig. Appended: earlier frames keep
 *  their cells. */
const ARMS = ["arm-bow", "arm-sword", "arm-axe", "arm-pike"];
const KEYS = [...BUILD_ICONS.map((b) => b[0]), "settler", ...RESOURCES, ...PHASES, ...ACTS.map((k) => VAMPIRE_FRAME[k]), ...ARMS];

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(FRAME * 2, FRAME * 2); // 2x, downsampled into the atlas
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xc6d0dc, 0x4a4032, 1.1));
const key = new THREE.DirectionalLight(0xfff0d8, 5.6); key.position.set(-6, 9, 5); scene.add(key); // upper left, +1 stop
const rim = new THREE.DirectionalLight(0xd4dcec, 2.2); rim.position.set(5, 5, -7); scene.add(rim); // soft rim from behind
const rim2 = new THREE.DirectionalLight(0xd4dcec, 1.2); rim2.position.set(-7, 3, -5); scene.add(rim2);
const cam = new THREE.PerspectiveCamera(16, 1, 0.1, 400);

/** Frame `obj` from the fixed rig (azimuth 35 degrees right of front, 25 above; `face` = straight on): the camera crops
 *  (view offset) to the square round the subject's projected vertices, its longer side filling 92% of the frame. */
function shoot(obj: THREE.Object3D, face = false, turn = 35, up = 25): HTMLCanvasElement {
  scene.add(obj); obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj), s = box.getBoundingSphere(new THREE.Sphere());
  const el = THREE.MathUtils.degToRad(face ? 0 : up), az = THREE.MathUtils.degToRad(face ? 0 : turn);
  const dist = s.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) / 0.94;
  cam.clearViewOffset();
  cam.position.set(s.center.x + dist * Math.cos(el) * Math.sin(az), s.center.y + dist * Math.sin(el), s.center.z + dist * Math.cos(el) * Math.cos(az));
  cam.lookAt(s.center); cam.near = dist / 10; cam.far = dist * 10; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const lo = new THREE.Vector2(1, 1), hi = new THREE.Vector2(-1, -1), v = new THREE.Vector3();
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      else v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      v.project(cam); lo.min(new THREE.Vector2(v.x, v.y)); hi.max(new THREE.Vector2(v.x, v.y));
    }
  });
  const F = 1000, side = Math.max(hi.x - lo.x, hi.y - lo.y) / 2 / 0.92 * F, cx = (lo.x + hi.x) / 4 * F + F / 2, cy = F / 2 - (lo.y + hi.y) / 4 * F;
  cam.setViewOffset(F, F, cx - side / 2, cy - side / 2, side, side); cam.updateProjectionMatrix();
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

/** A forged iron disc with a raised rim (phase discs, action tiles). */
const ironDisc = (ironM: THREE.Material) => {
  const d = new THREE.Group();
  d.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 32), ironM, [0, 0, 0], [Math.PI / 2, 0, 0]));
  d.add(mesh(new THREE.TorusGeometry(0.49, 0.035, 6, 40), ironM, [0, 0, 0.03]));
  return d;
};

/** Repairs and sabotage (brief "repairs" 6): the glyph raised in bone, layer over layer (a dark-filled shape is a gap).
 *  act-* sits on the iron disc like Strike and Feed; ord-repair stands free with a dark edge, like the order tiles. */
async function repairFrames(ironM: THREE.Material): Promise<Record<string, HTMLCanvasElement>> {
  const bone = new THREE.MeshStandardMaterial({ color: "#e4dac4", roughness: 0.6, metalness: 0.05 }), dark = new THREE.MeshStandardMaterial({ color: "#0d0c0c", roughness: 0.95 });
  const out: Record<string, HTMLCanvasElement> = {};
  for (const [k, frame] of Object.entries(REPAIR_FRAME) as [keyof typeof REPAIR_FRAME, string][]) {
    const inner = FANG_ICON[k].replace(/^.*<g fill="#e4dac4"[^>]*>/, "").replace(/<\/g><\/svg>$/, "");
    const paths = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><g fill="#fff">${inner}</g></svg>`).paths;
    const free = frame.startsWith("ord-"), glyph = new THREE.Group(), rimG = new THREE.Group();
    paths.forEach((path, i) => {
      const gap = path.color.getHex() !== 0xffffff;
      for (const sh of SVGLoader.createShapes(path)) {
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: gap ? 0.01 : 0.2, bevelSize: gap ? 0.01 : 0.14, bevelSegments: 2, curveSegments: 16 });
        const m = new THREE.Mesh(g, gap ? dark : bone); m.position.z = i * 0.12 + (gap ? 0.25 : 0); glyph.add(m);
        if (free && !gap) rimG.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.75, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.6), dark));
      }
    });
    const bb = new THREE.Box3().setFromObject(glyph), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const s = (free ? 0.9 : 0.68) / Math.max(sz.x, sz.y, 1e-3), all = new THREE.Group();
    all.add(glyph, rimG); all.scale.set(s, -s, s); all.position.set(-c.x * s, c.y * s, 0.04);
    const d = free ? new THREE.Group() : ironDisc(ironM);
    d.add(all); out[frame] = shoot(d, true);
  }
  return out;
}

/** The town plan's tiles (brief "plans" 5): the ghost's outline of a wall corner with a mallet standing on it, a curled sheet
 *  with a plan drawn on it and an arrow turning round, and three roofs behind a palisade. Free-standing with a dark edge. */
function planFrames(kit: FangBuildingKit): Record<string, HTMLCanvasElement> {
  const M = kit.mats, std = (color: string, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.03, side: THREE.DoubleSide });
  const bone = std("#e4dac4", 0.6), dark = std("#0d0c0c", 0.95), wood = std("#9a6f45", 0.75), end = std("#c79a66", 0.7), sheet = std("#d9c08e", 0.85), curl = std("#a98650", 0.85), ink = std("#4a2c18", 0.9);
  const out: Record<string, HTMLCanvasElement> = {}, V = (x: number, y: number) => new THREE.Vector2(x, y);
  // ord-plan: flat bone lines of an L, thick enough for 24 px, a dark edge under them; the mallet upright on the corner
  const plan = new THREE.Group(), ell = (k: number) => [V(-k, -k), V(2.5 + k, -k), V(2.5 + k, 0.75 + k), V(0.75 + k, 0.75 + k), V(0.75 + k, 2.5 + k), V(-k, 2.5 + k)];
  for (const [m, h, k] of [[dark, 0.05, 0.08], [bone, 0.1, 0]] as const) {
    const sh = new THREE.Shape(ell(k)); sh.holes.push(new THREE.Path(ell(-0.2 - k)));
    plan.add(mesh(new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), m)); // the L's corner toward the camera
  }
  const mallet = new THREE.Group();
  mallet.add(mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.5, 12), wood, [0, 0.75, 0]));
  mallet.add(mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 20), wood, [0, 1.65, 0], [0, 0, Math.PI / 2]));
  for (const x of [-1, 1]) mallet.add(mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.09, 20), end, [x * 0.5, 1.65, 0], [0, 0, Math.PI / 2]));
  mallet.position.set(1.15, 0.02, -1.15); mallet.rotation.set(0, 0.5, 0.1); plan.add(mallet);
  out["ord-plan"] = shoot(plan, false, -45, 40);
  // ord-propose: face on; the sheet hangs between two rolls, the drawn ring of walls, the arrow over its upper right
  const prop = new THREE.Group(), flat = (pts: THREE.Vector2[], m: THREE.Material, z: number, d = 0.03, holes: THREE.Vector2[][] = []) => { const s = new THREE.Shape(pts); for (const h of holes) s.holes.push(new THREE.Path(h)); prop.add(mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, z), m)); };
  const rect = (x0: number, y0: number, x1: number, y1: number) => [V(x0, y0), V(x1, y0), V(x1, y1), V(x0, y1)];
  flat(rect(-0.86, -0.8, 0.72, 0.8), dark, -0.12); flat(rect(-0.78, -0.75, 0.64, 0.75), sheet, 0);
  for (const y of [-0.76, 0.76]) { prop.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.62, 18), sheet, [-0.07, y, 0.05], [0, 0, Math.PI / 2])); for (const x of [-0.89, 0.75]) prop.add(mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 18), curl, [x, y, 0.05], [0, 0, Math.PI / 2])); prop.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.74, 18), dark, [-0.07, y, -0.16], [0, 0, Math.PI / 2])); }
  flat(rect(-0.56, -0.42, 0.4, 0.4), ink, 0.04, 0.02, [rect(-0.43, -0.29, 0.27, 0.27)]);
  const arc = (r0: number, r1: number, a0: number, a1: number) => { const p: THREE.Vector2[] = []; for (let i = 0; i <= 28; i++) { const a = a0 + ((a1 - a0) * i) / 28; p.push(V(Math.cos(a) * r1, Math.sin(a) * r1)); } for (let i = 28; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / 28; p.push(V(Math.cos(a) * r0, Math.sin(a) * r0)); } return p.map((q) => q.add(V(0.42, 0.34))); };
  const D = Math.PI / 180, tip = (r: number, a: number, w: number, l: number) => { const c = Math.cos(a), s = Math.sin(a); return [V(c * (r - w), s * (r - w)), V(c * (r + w), s * (r + w)), V(c * r + s * l, s * r - c * l)].map((q) => q.add(V(0.42, 0.34))); };
  flat(arc(0.5, 0.86, 150 * D, -22 * D), dark, 0.22); flat(tip(0.68, -16 * D, 0.42, 0.6), dark, 0.22);
  flat(arc(0.58, 0.78, 146 * D, -18 * D), bone, 0.28, 0.06); flat(tip(0.68, -18 * D, 0.31, 0.44), bone, 0.28, 0.06);
  out["ord-propose"] = shoot(prop, true);
  // ord-village: three gabled huts, the middle one bigger, behind one run of the palisade
  const vil = new THREE.Group(), hut = (x: number, z: number, w: number, h: number, rise: number) => {
    const g = new THREE.Group(); g.add(mesh(new THREE.BoxGeometry(w * 0.84, h, 1.8), M.bark, [0, h / 2, 0]));
    const gable = new THREE.Shape([V(-w * 0.42, 0), V(w * 0.42, 0), V(0, rise * 0.9)]); g.add(mesh(new THREE.ExtrudeGeometry(gable, { depth: 1.8, bevelEnabled: false }).translate(0, h, -0.9), M.plank));
    const a = Math.atan2(rise, w / 2), l = Math.hypot(rise, w / 2) + 0.18;
    for (const s of [1, -1]) g.add(mesh(new THREE.BoxGeometry(l, 0.16, 2.3), end, [s * (w / 4), h + rise / 2, 0], [0, 0, -s * a]));
    g.position.set(x, 0, z); vil.add(g);
  };
  hut(0, -1.2, 3.0, 2.7, 1.7); hut(-2.35, -0.2, 2.1, 1.9, 1.25); hut(2.35, -0.2, 2.1, 1.9, 1.25);
  const pal = kit.make("wall", "wood", "built").group; pal.scale.set(1.45, 0.6, 1.25); pal.position.z = 1.3; vil.add(pal);
  out["ord-village"] = shoot(vil, false, 0, 14);
  return out;
}

async function main() {
  const tex = new TexCache(), kit = new FangBuildingKit(tex), M = kit.mats, out: Record<string, HTMLCanvasElement> = {};
  await tex.ready();
  // ?add=repair: only the repair frames, side by side; save.py pastes them beside the atlas and leaves every other pixel
  if (new URLSearchParams(location.search).get("add") === "repair") {
    const made = await repairFrames(M.iron), keys = Object.keys(made), strip = document.createElement("canvas");
    strip.width = FRAME * keys.length; strip.height = FRAME;
    keys.forEach((k, i) => strip.getContext("2d")!.drawImage(made[k], i * FRAME, 0));
    document.body.append(strip); (window as any).__bake = { png: strip.toDataURL("image/png"), add: keys, frame: FRAME }; return;
  }
  // ?add=forge: the skills release's Build tile, in a free cell of the atlas; from the front, so the anvil (front right) and the chimney are both clear
  if (new URLSearchParams(location.search).get("add") === "forge") {
    const o = kit.make("forge", "wood", "built").group, c = shoot(o, false, 14, 38);
    document.body.append(c); (window as any).__bake = { png: c.toDataURL("image/png"), add: ["forge"], frame: FRAME }; return;
  }
  if (new URLSearchParams(location.search).get("add") === "plan") {
    const made = planFrames(kit), keys = Object.keys(made), strip = document.createElement("canvas");
    strip.width = FRAME * keys.length; strip.height = FRAME; keys.forEach((k, i) => strip.getContext("2d")!.drawImage(made[k], i * FRAME, 0));
    document.body.append(strip); (window as any).__bake = { png: strip.toDataURL("image/png"), add: keys, frame: FRAME }; return;
  }
  for (const [k, kind, tier] of BUILD_ICONS) out[k] = shoot(kit.make(kind, tier, "built").group);
  // settler: the villager carrying firewood (the game's fang-worker, carry_wood, one stride in)
  const gltf = await new GLTFLoader().loadAsync("/art/characters/fang-worker.glb");
  const mixer = new THREE.AnimationMixer(gltf.scene), clip = gltf.animations.find((a) => a.name === "carry_wood")!;
  mixer.clipAction(clip).play(); mixer.update(0.3); gltf.scene.updateMatrixWorld(true);
  out.settler = shoot(gltf.scene);
  // food: a cluster of the bush's berries (its berry material: dark red, glossy) on two leaves
  const food = new THREE.Group(), leafMat = new THREE.MeshStandardMaterial({ color: "#58693f", roughness: 0.7, side: THREE.DoubleSide });
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.035, 0.03, 0.075, 0); leaf.quadraticCurveTo(0.035, -0.03, 0, 0); // short leaves: the berries fill the frame
  for (const [ry, x] of [[0.4, -0.02], [-2.6, 0.02]] as const) { const lg = new THREE.ShapeGeometry(leaf, 6); lg.rotateX(-Math.PI / 2); const m = new THREE.Mesh(lg, leafMat); m.rotation.y = ry; m.position.set(x, 0, 0); food.add(m); }
  const berryMat = berryMaterials(tex).berries; berryMat.onBeforeCompile = () => {}; berryMat.customProgramCacheKey = () => "fang-icon-berry";
  for (const [x, y, z] of [[0, 0.02, 0], [0.032, 0.018, 0.01], [-0.03, 0.018, 0.012], [0.008, 0.02, 0.034], [0.01, 0.02, -0.03], [-0.02, 0.016, -0.026], [0.03, 0.016, -0.024], [0.002, 0.048, 0.004], [-0.016, 0.044, 0.018]] as const) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.021, 2), berryMat); b.position.set(x, y, z); food.add(b);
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
  // phase discs: a forged iron disc with a raised rim; the sun a muted gold boss with eight short rays, the moon a bone
  // crescent on the darker iron (seen face on, lit by the same key)
  const ironM = M.iron, gold = new THREE.MeshStandardMaterial({ color: "#c8973f", roughness: 0.45, metalness: 0.6 });
  const bone = new THREE.MeshStandardMaterial({ color: "#ddd5bf", roughness: 0.6, metalness: 0.05 });
  const disc = () => ironDisc(ironM);
  const sun = disc();
  sun.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12).scale(1, 1, 0.45).translate(0, 0, 0.04), gold));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, ray = new THREE.ConeGeometry(0.055, 0.15, 4).scale(1, 1, 0.4);
    const r = new THREE.Mesh(ray.rotateZ(-Math.PI / 2 + a).translate(Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0.04), gold); sun.add(r);
  }
  out["phase-sun"] = shoot(sun, true);
  // the crescent: the full moon's left edge, back along the edge of a disc bitten out of its right side
  const moon = disc(), cp: THREE.Vector2[] = [], B = new THREE.Vector2(0.13, 0.07);
  for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, q = new THREE.Vector2(Math.cos(a) * 0.3, Math.sin(a) * 0.3); if (q.distanceTo(B) > 0.26) cp.push(q); }
  for (let i = 96; i >= 0; i--) { const a = (i / 96) * Math.PI * 2, q = new THREE.Vector2(B.x + Math.cos(a) * 0.26, B.y + Math.sin(a) * 0.26); if (q.length() < 0.3) cp.push(q); }
  const cres = new THREE.Shape(cp);
  moon.add(new THREE.Mesh(new THREE.ExtrudeGeometry(cres, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 32 }).translate(-0.04, -0.02, 0.03), bone));
  out["phase-moon"] = shoot(moon, true);
  // the action tiles: each glyph's shapes (the bone layer of its SVG, 18 x 18 units) extruded and bevelled in bone,
  // centred on the iron disc; the nest's mouth is a recess in the iron (near black), never a fill colour
  const svgL = new SVGLoader(), mouth = new THREE.MeshStandardMaterial({ color: "#0d0c0c", roughness: 0.95 });
  for (const k of ACTS) {
    const d = disc(), bone2 = bone.clone(), glyph = new THREE.Group();
    const inner = VAMPIRE_ICON[k].replace(/^.*<g fill="#e4dac4"[^>]*>/, "").replace(/<\/g><\/svg>$/, "");
    const data = svgL.parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18"><g fill="#fff">${inner}</g></svg>`);
    for (const path of data.paths) for (const sh of SVGLoader.createShapes(path)) {
      glyph.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.18, bevelSegments: 2, curveSegments: 16 }), bone2));
    }
    const bb = new THREE.Box3().setFromObject(glyph), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const s = 0.6 / Math.max(sz.x, sz.y, 1e-3); // the glyph's own outline -> 0.6 m across, centred (inside the rim)
    glyph.scale.set(s, -s, s); glyph.position.set(-c.x * s, c.y * s, 0.03); // SVG y down -> up
    d.add(glyph);
    if (k === "nest") d.add(mesh(new THREE.CircleGeometry(0.135, 24).scale(1, 1.45, 1), mouth, [0, -0.12, 0.032]));
    out[VAMPIRE_FRAME[k]] = shoot(d, true);
  }
  // the Arm row's weapons (metres, built along +Y, then laid on the diagonal: point / tip to the upper right)
  // bright steel reads on the popover's dark stone only with low metalness (the rig has no environment map to reflect)
  const steel = new THREE.MeshStandardMaterial({ color: "#a9acad", roughness: 0.38, metalness: 0.3 });
  const fuller = new THREE.MeshStandardMaterial({ color: "#7c7f80", roughness: 0.45, metalness: 0.3 });
  const edgeM = new THREE.MeshStandardMaterial({ color: "#d6d7d3", roughness: 0.3, metalness: 0.3 });
  const leather = new THREE.MeshStandardMaterial({ color: "#4a3526", roughness: 0.8 });
  const ash = M.plank, lay = (g: THREE.Group, tilt = 0.35, z = -Math.PI / 4) => { const o = new THREE.Group(); g.rotation.set(0, tilt, z); o.add(g); return o; };
  const blade = (pts: [number, number][], depth: number, bevel: number, m: THREE.Material) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0, -depth / 2); return mesh(g, m);
  };
  const rod = (len: number, r0: number, r1: number, m: THREE.Material, y: number, seg = 10) => mesh(new THREE.CylinderGeometry(r1, r0, len, seg), m, [0, y + len / 2, 0]);
  // bow: a self longbow (tapering to the nocks), leather grip, pale string, one arrow nocked at the grip. AD c88aa0c8:
  // at the HUD's 52 px the limbs must be >= 3 px and the string 2 px, so limbs, string and arrow are drawn ~2.5x thick
  // and the wood is a light ash (the axe handle's tone; the photo planks went dark along the thin curved tube)
  const bowG = new THREE.Group(), half = 0.85, curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => {
    const y = -half + (2 * half * i) / 12; return new THREE.Vector3(0.17 * (1 - (y / half) ** 2), y, 0); }));
  const TS = 48, RS = 8, tube = new THREE.TubeGeometry(curve, TS, 1, RS, false), tp = tube.attributes.position;
  for (let i = 0; i <= TS; i++) { const c = curve.getPointAt(i / TS), r = 0.062 - 0.022 * Math.abs(i / TS - 0.5) * 2;
    for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j; tp.setXYZ(k, c.x + (tp.getX(k) - c.x) * r, c.y + (tp.getY(k) - c.y) * r, c.z + (tp.getZ(k) - c.z) * r); } }
  const bowWood = new THREE.MeshStandardMaterial({ color: "#a68c6a", roughness: 0.7 }), stringM = new THREE.MeshStandardMaterial({ color: "#e9e1cc", roughness: 0.8 });
  tube.computeVertexNormals(); bowG.add(mesh(tube, bowWood));
  bowG.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12), leather, [0.17, 0, 0]));
  bowG.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 2 * half, 6), stringM, [0, 0, 0]));
  const arrow = new THREE.Group();
  const feather = new THREE.MeshStandardMaterial({ color: "#cdbfa6", roughness: 0.85, side: THREE.DoubleSide });
  arrow.add(rod(0.74, 0.026, 0.026, bowWood, 0, 8));
  arrow.add(mesh(new THREE.ConeGeometry(0.045, 0.12, 4), steel, [0, 0.8, 0]));
  for (let k = 0; k < 3; k++) { const f = blade([[0, 0], [0.06, 0.04], [0.056, 0.17], [0, 0.19]], 0.002, 0.001, feather); f.rotation.y = (k / 3) * Math.PI * 2; f.position.y = 0.03; arrow.add(f); }
  arrow.rotation.z = -Math.PI / 2; arrow.position.set(-0.02, 0.0, 0.01); bowG.add(arrow);
  out["arm-bow"] = shoot(lay(bowG, 0.3, Math.PI / 4), true); // the bow upper left to lower right, the arrow to the upper right
  // sword: 0.95 m arming sword, tapering double-edged blade with a dark fuller, iron cross, leather grip, wheel pommel
  const sw = new THREE.Group();
  sw.add(blade([[-0.026, 0], [0.026, 0], [0.02, 0.62], [0, 0.74], [-0.02, 0.62]], 0.004, 0.003, steel).translateY(0.18));
  sw.add(blade([[-0.006, 0.02], [0.006, 0.02], [0.004, 0.5], [-0.004, 0.5]], 0.0085, 0.001, fuller).translateY(0.18));
  sw.add(mesh(new THREE.BoxGeometry(0.2, 0.024, 0.028), M.iron, [0, 0.168, 0]));
  sw.add(rod(0.11, 0.016, 0.014, leather, 0.046));
  sw.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.022, 16), M.iron, [0, 0.03, 0], [0, 0, Math.PI / 2]).rotateY(Math.PI / 2));
  out["arm-sword"] = shoot(lay(sw), true);
  // axe: an ash haft, a heavy bearded head of forged iron (the beard sweeping down toward the haft), a bright ground
  // edge; the head drawn ~1.4x on a 0.75 m haft so it reads at 160 px
  const ax = new THREE.Group(), forged = new THREE.MeshStandardMaterial({ color: "#6d6f70", roughness: 0.55, metalness: 0.3 });
  ax.add(rod(0.8, 0.022, 0.019, ash, 0));
  ax.add(blade([[0.02, 0.74], [0.1, 0.74], [0.2, 0.8], [0.252, 0.83], [0.262, 0.74], [0.254, 0.625], [0.228, 0.54], [0.2, 0.52],
    [0.15, 0.6], [0.09, 0.66], [0.02, 0.67]], 0.022, 0.006, forged)); // the face stops short: the ground edge is the rim
  ax.add(blade([[0.262, 0.835], [0.272, 0.842], [0.29, 0.74], [0.28, 0.615], [0.245, 0.51], [0.236, 0.515], [0.268, 0.615], [0.276, 0.74]], 0.012, 0.004, edgeM));
  ax.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 10), forged, [0, 0.705, 0]));
  ax.add(rod(0.13, 0.024, 0.024, leather, 0.04));
  out["arm-axe"] = shoot(lay(ax), true);
  // pike: leaf-shaped steel head with two langets riveted down the ash shaft, an iron butt shoe (the 3.4 m shaft cut to
  // 1.0 m and the head drawn ~1.5x in the icon so it reads at 160 px)
  const pk = new THREE.Group();
  pk.add(rod(1.0, 0.026, 0.024, ash, 0));
  pk.add(rod(0.06, 0.029, 0.028, M.iron, -0.02));
  pk.add(rod(0.1, 0.03, 0.027, M.iron, 0.96));
  pk.add(blade([[0, 1.04], [0.055, 1.16], [0.048, 1.3], [0, 1.46], [-0.048, 1.3], [-0.055, 1.16]], 0.008, 0.007, steel));
  pk.add(blade([[0, 1.07], [0.006, 1.16], [0.004, 1.36], [0, 1.42], [-0.004, 1.36], [-0.006, 1.16]], 0.02, 0.003, fuller));
  for (const z of [-1, 1]) pk.add(mesh(new THREE.BoxGeometry(0.014, 0.28, 0.005), M.iron, [0, 0.84, z * 0.027]));
  out["arm-pike"] = shoot(lay(pk), true);
  // the atlas
  const rows = Math.ceil(KEYS.length / COLS), atlas = document.createElement("canvas");
  atlas.width = COLS * FRAME; atlas.height = rows * FRAME;
  const g = atlas.getContext("2d")!, frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  KEYS.forEach((k, i) => { const x = (i % COLS) * FRAME, y = Math.floor(i / COLS) * FRAME; g.drawImage(out[k], x, y); frames[k] = { x, y, w: FRAME, h: FRAME }; });
  document.body.append(atlas);
  (window as any).__bake = { png: atlas.toDataURL("image/png"), json: { width: atlas.width, height: atlas.height, frames } };
}
main().catch((e) => { console.error(e); (window as any).__bake = { error: String(e?.stack ?? e) }; });

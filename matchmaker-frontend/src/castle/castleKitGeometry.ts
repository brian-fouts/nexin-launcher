// The castle-style buildings' geometry and bake rig (castleBuildingsLogic.ts has the recipes), shared by the game
// (castleBuildings.ts bakes the sprites) and the Menagerie's Buildings group (matchmaker-frontend src/castle: an
// identical copy, scripts/tests/test_shared_art.sh). Each building is its Kenney Castle Kit pieces (CC0) plus tiny
// code-built shapes (the Archery Range's targets, the Bank's coin, "$" and gold heaps) merged into one geometry under
// one shared stone material (tech D3): `aPaint` = 1 on roofs, flags, doors and trim (the player's colour), 2 on the
// Bank's gold, 0 stone grey; the siege engines never painted.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paintAttr, setPlayer, stone } from "./stoneShader";
import { CODE_PIECES, DOLLAR_SHADE, KIT_PIECES, PIECE_POSE, UNPAINTED, VIEW, codeMesh, grainScale, type KitPiece, type Piece, type Recipe } from "./castleBuildingsLogic";

type CodePiece = (typeof CODE_PIECES)[number];

/** A kit piece flattened to its meshes (node transforms baked in): td/render/art.ts's Model. */
export type KitModel = { parts: { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[]; size: THREE.Vector3 };
export type Kit = Record<KitPiece, KitModel>;

/** The baked shadow's darkness on the ground (its alpha; the shadow itself is black, shaped like the building). */
const SHADOW = 0.35;

/** Poses a kit piece's nodes before it is flattened (PIECE_POSE: the trebuchet's arm raised, its loose duplicates
 *  dropped). Returns `root`. */
export function posePiece(name: string, root: THREE.Object3D): THREE.Object3D {
  const pose = PIECE_POSE[name as KitPiece];
  if (!pose) return root;
  const base = (o: THREE.Object3D) => o.name.replace(/_\d+$/, ""); // three.js makes repeated names unique: arm_1...
  let node: THREE.Object3D | null = null;
  root.traverse((o) => { if (!node && base(o) === pose.node) node = o; });
  if (!node) return root;
  const arm = node as THREE.Object3D;
  const drop: THREE.Object3D[] = [];
  root.traverse((o) => { if (pose.drop.includes(base(o)) && o.parent !== arm) drop.push(o); });
  for (const o of drop) o.removeFromParent();
  arm.rotation.z += pose.rz;
  for (const c of arm.children) if (pose.hang.includes(base(c))) c.rotation.z -= pose.rz;
  root.updateMatrixWorld(true);
  return root;
}

let kitP: Promise<Kit> | null = null;
/** The Castle Kit pieces the buildings use (only those: no trees), loaded once, posed, then flattened with the
 *  caller's td/render/art.ts `flatten` (its path differs per frontend). */
export function loadKit(flatten: (root: THREE.Object3D) => KitModel): Promise<Kit> {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  const loader = new GLTFLoader();
  kitP ??= Promise.all(KIT_PIECES.map((n) => loader.loadAsync(`${base}models/castle/${n}.glb`).then((g) => flatten(posePiece(n, g.scene)))))
    .then((list) => Object.fromEntries(KIT_PIECES.map((n, i) => [n, list[i]])) as Kit);
  return kitP;
}

/** All meshes under `root` (world transforms applied) as one geometry: one draw call per building. Keeps position,
 *  normal, uv, `aPaint` (1 = roof/flag/door/timber: player colour) and a per-piece shade as the vertex colour (stone
 *  only: painted vertices keep 1). */
export function mergeMeshes(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const paint = paintAttr(g);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", "aPaint"].includes(k)) g.deleteAttribute(k);
    // rocks face up into the sun, so they are shaded down to the walls' tone in the one shared material
    let shade = 1;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (typeof p.userData.shade === "number") { shade = p.userData.shade; break; }
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < paint.count; i++) {
      if (paint.getX(i) > 0.5) col.fill(1, i * 3, i * 3 + 3);
      else col.fill(shade, i * 3, i * 3 + 3);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geos.push(g.index ? g.toNonIndexed() : g);
  });
  return geos.length ? mergeGeometries(geos, false) : null;
}

/** Pieces whose kit colour is near-black slate (art-director, step 8 review: black rock clumps on the kennel and the
 *  quarry): they take the wall's stone colour instead, so the grain and shading alone make them rock. */
const STONE_RECOLOR = new Set<Piece>(["rocks-small", "rocks-large"]);
/** Rock shades (vertex colour): the rocks' faces look up into the sun, so at the walls' texel they read pale and flat
 *  (art-director, step 9 review); shaded down to the walls' tone, a little different per rock so a heap is lumpy. */
const ROCK_SHADE = [0.56, 0.62, 0.5, 0.66];
/** A gate's iron bands read dark (art-director: the Goblin Den's "clearly dark door"); its planks are painted. */
const DOOR_SHADE = 0.3;
/** Code-built tier pieces in the walls' stone (not the kit's white trim cell). */
const STONE_CODE = new Set<Piece>(["block", "plank", "slit", "quoin", "buttress"]);
/** The level tier pieces' stone shades (docs/art/castle-levels.md "Materials"): timber boards a grey wood, arrow slits
 *  a dark recess, dressed-stone quoins a little paler than the walls. */
export const PIECE_SHADE = { plank: 0.55, slit: 0.12, quoin: 1.22 } as const;
/** The siege engines' grey wood (UNPAINTED): lifted from the kit's dark timber to the Catapult Wagon's grey wood. */
const WOOD_SHADE = 1.8;

/** The colour-map texel of the walls' face stone: the uv covering the most area on the upright faces of the square
 *  tower base (the plain stone most buildings show). */
export function wallTexel(kit: Kit): [number, number] {
  const area = new Map<string, number>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const part of kit["tower-square-base"].parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a));
      const s = n.length() / 2;
      if (s < 1e-6 || Math.abs(n.y) / (2 * s) > 0.3) continue; // upright faces only
      const k = `${uv.getX(i).toFixed(4)},${uv.getY(i).toFixed(4)}`;
      area.set(k, (area.get(k) ?? 0) + s);
    }
  }
  const best = [...area.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "0,0";
  return best.split(",").map(Number) as [number, number];
}

const variants = new WeakMap<Kit, Map<string, KitModel>>();
/** A piece's model as a building uses it: rocks in the walls' stone texel (never painted), the siege engines with no
 *  paint, the code-built pieces (target disc, coin, "$", gold heap); any other piece as the kit has it. Cached per kit. */
function model(kit: Kit, piece: Piece): KitModel {
  const code = (CODE_PIECES as readonly Piece[]).includes(piece);
  if (!STONE_RECOLOR.has(piece) && !UNPAINTED.includes(piece) && !code) return kit[piece as KitPiece];
  let cache = variants.get(kit);
  if (!cache) variants.set(kit, (cache = new Map()));
  let m = cache.get(piece);
  if (m) return m;
  if (code) {
    const t = codeMesh(piece as CodePiece), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(t.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(t.normal, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(t.uv, 2));
    // the Bank's gold (GOLD_PAINT) and its "$" (stone, shaded dark) say their paint; the target's comes from its uvs
    if (STONE_CODE.has(piece)) { // the tier pieces' stone: the walls' face texel, so grain and tone match the walls
      const [u, v] = wallTexel(kit), a = g.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
    }
    if (t.paint !== null) g.setAttribute("aPaint", new THREE.Float32BufferAttribute(Array.isArray(t.paint) ? t.paint : new Float32Array(t.pos.length / 3).fill(t.paint), 1));
    m = { size: new THREE.Vector3(1, 1, 0.01), parts: [{ geometry: g, material: kit.wall.parts[0].material, name: piece }] };
  } else if (STONE_RECOLOR.has(piece)) {
    const [u, v] = wallTexel(kit);
    m = { size: kit[piece as KitPiece].size, parts: kit[piece as KitPiece].parts.map((p) => {
      const g = p.geometry.clone(), a = g.attributes.uv;
      for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
      g.deleteAttribute("aPaint"); // recomputed from the stone texel: rocks are never painted
      return { ...p, geometry: g };
    }) };
  } else {
    m = { size: kit[piece as KitPiece].size, parts: kit[piece as KitPiece].parts.map((p) => {
      const g = p.geometry.clone();
      g.deleteAttribute("aPaint");
      paintAttr(g, false); // all 0: grey wood and iron
      return { ...p, geometry: g };
    }) };
  }
  cache.set(piece, m);
  return m;
}

/** One building's pieces placed (kit tiles, standing on the ground at the origin), plus `extra` (Bling's Garage). */
export function recipeGroup(kit: Kit, r: Recipe, extra?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  if (extra) g.add(extra);
  for (const q of r.parts) {
    const piece = new THREE.Group();
    for (const part of model(kit, q.piece).parts) piece.add(new THREE.Mesh(part.geometry, part.material));
    piece.position.set(q.x, q.y, q.z);
    piece.rotation.y = q.ry;
    piece.scale.set(q.sx, q.sy, q.sz);
    if (STONE_RECOLOR.has(q.piece)) piece.userData.shade = ROCK_SHADE[Math.round(Math.abs(q.x * 37 + q.z * 61)) % ROCK_SHADE.length];
    if (q.piece === "gate") piece.userData.shade = DOOR_SHADE; // its iron bands; the planks are the owner's colour
    if (UNPAINTED.includes(q.piece)) piece.userData.shade = WOOD_SHADE;
    if (q.piece === "dollar") piece.userData.shade = DOLLAR_SHADE; // the dark "$" on the Bank's gold coin
    if (q.piece in PIECE_SHADE) piece.userData.shade = PIECE_SHADE[q.piece as keyof typeof PIECE_SHADE]; // tier pieces
    g.add(piece);
  }
  return g;
}

/** One building as a single merged geometry (recipeGroup merged). */
export function recipeGeometry(kit: Kit, r: Recipe, extra?: THREE.Object3D): THREE.BufferGeometry | null {
  return mergeMeshes(recipeGroup(kit, r, extra));
}

/** The one stone material every building shares (tech D3): the kit's colour map, matte grey stone with the rock grain
 *  (`grain`: repeats per kit tile, a uniform), roofs/flags/doors/trim in `player` (the shared PLAYER by default). */
export function buildingMaterial(kit: Kit, rock: THREE.Texture | null, grain: { value: number },
  player?: { value: THREE.Color }): THREE.Material {
  const mat = stone(kit.wall.parts[0].material, rock, grain, player);
  (mat as THREE.MeshStandardMaterial).vertexColors = true; // the per-piece shade (mergeMeshes)
  return mat;
}

/** The bake: the main castle's camera angle and light rig (castleSprite.ts), a ground that only catches the shadow,
 *  one mesh in the shared material; `bake` renders one building geometry in a player's colour to a square image. */
export class BakeRig {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
  private mesh: THREE.Mesh;
  private grain = { value: grainScale() };

  constructor(kit: Kit, rock: THREE.Texture | null) {
    const renderer = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const camera = this.camera;
    camera.position.set(0, 50, 46); // as the castles: from above, a little to the south
    camera.lookAt(0, 0, 0);
    camera.position.multiplyScalar(0.2);
    camera.updateMatrixWorld(true);
    // the main castle's light rig (castleSprite.ts): same sun colour, direction and strength, same sky
    const sun = new THREE.DirectionalLight("#fff7ee", 2.6);
    sun.position.set(-4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 0.1, far: 30 });
    this.scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.2));
    // the ground only catches the shadow (transparent elsewhere): the building stands on the game's own grass/paving
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4 * VIEW, 4 * VIEW), new THREE.ShadowMaterial({ opacity: SHADOW }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.mesh = new THREE.Mesh(undefined, buildingMaterial(kit, rock, this.grain));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);
  }

  /** `geo` in player colour `css`, `px` square; `draw` = the recipe's draw scale (the grain's size on screen). */
  bake(geo: THREE.BufferGeometry, css: string, px: number, draw?: number): HTMLCanvasElement {
    const renderer = this.renderer;
    renderer.setSize(px, px, false);
    this.mesh.geometry = geo;
    this.grain.value = grainScale(draw);
    setPlayer(css);
    renderer.render(this.scene, this.camera);
    setPlayer(null);
    return this.grab(px);
  }

  /** Any object in place of the building, under the same camera, sun, sky and shadow-catching ground, `px` square
   *  (Castle Squabble's landmarks, baked offline: tools/landmark-bake, castleLandmarks.ts). `obj` stands at the
   *  origin in kit tiles; it is put back out of the scene afterwards. */
  bakeObject(obj: THREE.Object3D, px: number): HTMLCanvasElement {
    const renderer = this.renderer;
    renderer.setSize(px, px, false);
    this.mesh.visible = false;
    this.scene.add(obj);
    try {
      renderer.render(this.scene, this.camera);
      return this.grab(px);
    } finally {
      this.scene.remove(obj);
      this.mesh.visible = true;
    }
  }

  private grab(px: number): HTMLCanvasElement {
    const out = document.createElement("canvas");
    out.width = out.height = px;
    out.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0);
    return out;
  }

  /** As `bake`, with the tone mapping off and the lights divided by `scale`: the linear lit colour (sRGB-encoded,
   *  ÷ scale) for Castle Squabble's 2D composite per player colour (castleSpriteLogic.ts, P4). */
  bakeLinear(geo: THREE.BufferGeometry, css: string, px: number, draw: number | undefined, scale: number): HTMLCanvasElement {
    const r = this.renderer, tm = r.toneMapping;
    const lights: THREE.Light[] = [];
    this.scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o as THREE.Light); });
    r.toneMapping = THREE.NoToneMapping;
    for (const l of lights) l.intensity /= scale;
    try {
      return this.bake(geo, css, px, draw);
    } finally {
      r.toneMapping = tm;
      for (const l of lights) l.intensity *= scale;
    }
  }

  dispose() {
    (this.mesh.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}

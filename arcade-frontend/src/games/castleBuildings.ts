// Castle Squabble's and Bling My Grunt's buildings, baked into small images (castleBuildingsLogic.ts has the recipes),
// seen from the same angle and in the same light as the main castle (castleSprite.ts). Castle style (owner): Kenney
// Castle Kit pieces only, each building merged into one geometry with one shared stone material (tech D3). Ownership
// (owner 2026-12-09): roofs, flags, doors and wooden trim in the player's colour (the shared uPlayer uniform where the
// merged geometry's aPaint = 1), stone grey. No dots, trims, outlines or plinths round a building. Each (kind, player)
// sprite is baked the first time it is asked for and kept for the match.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { flatten, place, type CastlePiece, type Model } from "../td/render/art";
import { buildCastle } from "../td/render/castle";
import { loadRock, paintAttr, setPlayer, stone } from "./stoneShader";
import { KIT_PIECES, RECIPES, VIEW, bakePx, grainScale, type KitPiece, type Recipe } from "./castleBuildingsLogic";
import { COLORS } from "../util";

/** The baked shadow's darkness on the ground (its alpha; the shadow itself is black, shaped like the building). */
const SHADOW = 0.35;
/** New sprites baked per 16 ms at most (a match's first frames ask for many at once). */
const BAKES_PER_FRAME = 3;

let kitP: Promise<Record<KitPiece, Model>> | null = null;
/** The Castle Kit pieces the buildings use (only those: no trees), loaded once. */
function loadKit(): Promise<Record<KitPiece, Model>> {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  const loader = new GLTFLoader();
  kitP ??= Promise.all(KIT_PIECES.map((n) => loader.loadAsync(`${base}models/castle/${n}.glb`).then((g) => flatten(g.scene))))
    .then((list) => Object.fromEntries(KIT_PIECES.map((n, i) => [n, list[i]])) as Record<KitPiece, Model>);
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
    for (let i = 0; i < paint.count; i++) col.fill(paint.getX(i) > 0.5 ? 1 : shade, i * 3, i * 3 + 3);
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geos.push(g.index ? g.toNonIndexed() : g);
  });
  return geos.length ? mergeGeometries(geos, false) : null;
}

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  /** Triangles per kind (the D3 budget check: the review page and the verifier read it). */
  readonly tris = new Map<string, number>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
  private mesh: THREE.Mesh | null = null;
  private grain = { value: grainScale() };
  private budget = { t: 0, n: 0 };

  /** `palette`: the colour per player colour index (the shared arcade palette); `kinds`: which recipes (all by
   *  default). */
  constructor(private readonly palette: string[] = COLORS, private readonly kinds: string[] | null = null) {
    Promise.all([loadKit(), loadRock().catch(() => null)]).then(([kit, rock]) => {
      this.setup(kit, rock);
      this.ready = true;
    }).catch(() => { /* the squares stay */ });
  }

  /** How many sprites are baked (live for the match). */
  get live() { return this.imgs.size; }

  /** The baked image of a building kind in player colour `player` (an index into the palette), baked now if it is
   *  new (a few a frame); null until the kit has loaded, for an unknown kind, or while this frame's bakes are used. */
  get(kind: string, player: number): HTMLCanvasElement | null {
    const n = this.palette.length, pc = ((player % n) + n) % n, key = `${kind}:${pc}`;
    const have = this.imgs.get(key);
    if (have || !this.renderer || !this.geos.has(kind)) return have ?? null;
    const now = performance.now();
    if (now - this.budget.t > 16) this.budget = { t: now, n: 0 };
    if (this.budget.n >= BAKES_PER_FRAME) return null;
    this.budget.n++;
    const img = this.bake(kind, this.palette[pc]);
    this.imgs.set(key, img);
    return img;
  }

  dispose() {
    for (const g of this.geos.values()) g.dispose();
    (this.mesh?.material as THREE.Material | undefined)?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }

  private setup(kit: Record<KitPiece, Model>, rock: THREE.Texture | null) {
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
    // one stone material for every building (tech D3): the grain scale and the owner's colour are shared uniforms
    const mat = stone(kit.wall.parts[0].material, rock, this.grain);
    (mat as THREE.MeshStandardMaterial).vertexColors = true; // the per-piece shade (mergeMeshes)
    this.mesh = new THREE.Mesh(undefined, mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);
    for (const [kind, r] of Object.entries(RECIPES)) {
      if (this.kinds && !this.kinds.includes(kind)) continue;
      const geo = this.geometry(kit, r);
      if (!geo) continue;
      this.geos.set(kind, geo);
      this.tris.set(kind, geo.attributes.position.count / 3);
    }
  }

  private bake(kind: string, css: string): HTMLCanvasElement {
    const renderer = this.renderer!, px = bakePx(this.imgs.size, kind);
    renderer.setSize(px, px, false);
    this.mesh!.geometry = this.geos.get(kind)!;
    this.grain.value = grainScale(RECIPES[kind].draw);
    setPlayer(css);
    renderer.render(this.scene, this.camera);
    setPlayer(null);
    const out = document.createElement("canvas");
    out.width = out.height = px;
    out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
    return out;
  }

  /** One building as a single merged geometry, standing on the ground at the origin (kit tiles). */
  private geometry(kit: Record<KitPiece, Model>, r: Recipe): THREE.BufferGeometry | null {
    const g = new THREE.Group();
    if (r.castle) g.add(garage(kit, r.castle.half));
    for (const q of r.parts) {
      const m = place(STONE_RECOLOR.has(q.piece) ? wallStone(kit, q.piece) : kit[q.piece]);
      m.position.set(q.x, q.y, q.z);
      m.rotation.y = q.ry;
      m.scale.set(q.sx, q.sy, q.sz);
      if (STONE_RECOLOR.has(q.piece)) m.userData.shade = ROCK_SHADE[Math.round(Math.abs(q.x * 37 + q.z * 61)) % ROCK_SHADE.length];
      if (q.piece === "gate") m.userData.shade = DOOR_SHADE; // its iron bands; the planks are the owner's colour
      g.add(m);
    }
    return mergeMeshes(g);
  }
}

/** Pieces whose kit colour is near-black slate (art-director, step 8 review: black rock clumps on the kennel and the
 *  quarry): they take the wall's stone colour instead, so the grain and shading alone make them rock. */
const STONE_RECOLOR = new Set<KitPiece>(["rocks-small", "rocks-large"]);
/** Rock shades (vertex colour): the rocks' faces look up into the sun, so at the walls' texel they read pale and flat
 *  (art-director, step 9 review); shaded down to the walls' tone, a little different per rock so a heap is lumpy. */
const ROCK_SHADE = [0.56, 0.62, 0.5, 0.66];
/** A gate's iron bands read dark (art-director: the Goblin Den's "clearly dark door"); its planks are painted. */
const DOOR_SHADE = 0.3;
const recolored = new Map<KitPiece, Model>();
/** The colour-map texel of the walls' face stone: the uv covering the most area on the upright faces of the square
 *  tower base (the plain stone most buildings show). */
export function wallTexel(kit: Record<KitPiece, Model>): [number, number] {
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
function wallStone(kit: Record<KitPiece, Model>, piece: KitPiece): Model {
  let m = recolored.get(piece);
  if (m) return m;
  const [u, v] = wallTexel(kit);
  m = { size: kit[piece].size, parts: kit[piece].parts.map((p) => {
    const g = p.geometry.clone(), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
    g.deleteAttribute("aPaint"); // recomputed from the stone texel: rocks are never painted
    return { ...p, geometry: g };
  }) };
  recolored.set(piece, m);
  return m;
}

/** Bling's Garage: the main castle (td/render/castle.ts, intact, its flags and banners in the owner's colour) without
 *  its plinth, scaled so its half-width is `half` kit tiles, standing on the ground, gate to the south (toward the
 *  camera). */
function garage(kit: Record<KitPiece, Model>, half: number): THREE.Group {
  const c = buildCastle(0, 0, 16, Math.PI, kit as unknown as Record<CastlePiece, Model>);
  // only the kit pieces (their material has the kit's colour map): not the plinth (buildings stand on the map ground,
  // no slab), nor the hidden cracks, rubble and fire of the damage stages
  const drop: THREE.Object3D[] = [];
  c.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m.material as THREE.MeshStandardMaterial).map) drop.push(o);
    else if (!m.isMesh && o !== c.group && !(o instanceof THREE.Group)) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  const box = new THREE.Box3().setFromObject(c.group), size = box.getSize(new THREE.Vector3());
  const k = half / (Math.max(size.x, size.z) / 2);
  const out = new THREE.Group();
  c.group.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  out.add(c.group);
  out.scale.setScalar(k);
  return out;
}

// Castle Squabble's and Bling My Grunt's buildings, baked once per kind into small images (castleBuildingsLogic.ts
// has the recipes), seen from the same angle and in the same light as the main castle (castleSprite.ts). Castle style
// (owner): Kenney Castle Kit pieces only, each building merged into one geometry with one shared stone material
// (tech D3). No team colours, dots, trims or plinths; ownership is only the stone shader's slight pigment shift, so
// each kind is built once and rendered once per team.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { flatten, place, type CastlePiece, type Model } from "../td/render/art";
import { buildCastle } from "../td/render/castle";
import { loadRock, setPigment, stone } from "./stoneShader";
import { KIT_PIECES, PIGMENTS, RECIPES, VIEW, grainScale, type KitPiece, type Recipe } from "./castleBuildingsLogic";

/** Baked size: the image is drawn ~250 game units wide, i.e. up to ~500 screen pixels on a Retina display (owner:
 *  "bling my grunt's castle is blurry. it should be crisp"). Tech D3: sprites ≤ 512². */
const PX = 512;
/** The baked shadow's darkness on the ground (its alpha; the shadow itself is black, shaped like the building). */
const SHADOW = 0.35;

let kitP: Promise<Record<KitPiece, Model>> | null = null;
/** The Castle Kit pieces the buildings use (only those: no trees), loaded once. */
function loadKit(): Promise<Record<KitPiece, Model>> {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  const loader = new GLTFLoader();
  kitP ??= Promise.all(KIT_PIECES.map((n) => loader.loadAsync(`${base}models/castle/${n}.glb`).then((g) => flatten(g.scene))))
    .then((list) => Object.fromEntries(KIT_PIECES.map((n, i) => [n, list[i]])) as Record<KitPiece, Model>);
  return kitP;
}

/** All meshes under `root` (world transforms applied) as one geometry: one draw call per building. */
export function mergeMeshes(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    geos.push(g.index ? g.toNonIndexed() : g);
  });
  return geos.length ? mergeGeometries(geos, false) : null;
}

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  /** Triangles per baked kind (the D3 budget check: the review page and the verifier read it). */
  readonly tris = new Map<string, number>();

  /** `teams`: the pigment per team index (Castle Squabble's two by default; Bling My Grunt passes one per player);
   *  `kinds`: which recipes to bake (all by default). */
  constructor(private readonly teams: string[] = PIGMENTS, private readonly kinds: string[] | null = null) {
    Promise.all([loadKit(), loadRock().catch(() => null)]).then(([kit, rock]) => {
      this.bake(kit, rock);
      this.ready = true;
    }).catch(() => { /* the squares stay */ });
  }

  /** The baked image for a building kind of team tm (null until the kit has loaded, or for an unknown kind). */
  get(kind: string, tm: number): HTMLCanvasElement | null { return this.imgs.get(`${kind}:${tm}`) ?? null; }

  private bake(kit: Record<KitPiece, Model>, rock: THREE.Texture | null) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(PX, PX, false);
    const camera = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
    camera.position.set(0, 50, 46); // as the castles: from above, a little to the south
    camera.lookAt(0, 0, 0);
    camera.position.multiplyScalar(0.2);
    camera.updateMatrixWorld(true);
    const scene = new THREE.Scene();
    // the main castle's light rig (castleSprite.ts): same sun colour, direction and strength, same sky
    const sun = new THREE.DirectionalLight("#fff7ee", 2.6);
    sun.position.set(-4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 0.1, far: 30 });
    scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.2));
    // the ground only catches the shadow (transparent elsewhere): the building stands on the game's own grass/paving
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4 * VIEW, 4 * VIEW), new THREE.ShadowMaterial({ opacity: SHADOW }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    // one stone material for every building (tech D3): the grain scale and the owner's pigment are shared uniforms
    const grain = { value: grainScale() };
    const mat = stone(kit.wall.parts[0].material, rock, grain);
    for (const [kind, r] of Object.entries(RECIPES)) {
      if (this.kinds && !this.kinds.includes(kind)) continue;
      const geo = this.geometry(kit, r);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.tris.set(kind, geo.attributes.position.count / 3);
      scene.add(mesh);
      grain.value = grainScale(r.draw);
      for (let tm = 0; tm < this.teams.length; tm++) {
        setPigment(this.teams[tm]);
        renderer.render(scene, camera);
        const out = document.createElement("canvas");
        out.width = out.height = PX;
        out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
        this.imgs.set(`${kind}:${tm}`, out);
      }
      scene.remove(mesh);
      geo.dispose();
    }
    setPigment(null);
    mat.dispose();
    renderer.dispose();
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
      g.add(m);
    }
    return mergeMeshes(g);
  }
}

/** Pieces whose kit colour is near-black slate (art-director, step 8 review: black rock clumps on the kennel and the
 *  quarry): they take the wall's stone colour instead, so the grain and shading alone make them rock. */
const STONE_RECOLOR = new Set<KitPiece>(["rocks-small", "rocks-large"]);
const recolored = new Map<KitPiece, Model>();
function wallStone(kit: Record<KitPiece, Model>, piece: KitPiece): Model {
  let m = recolored.get(piece);
  if (m) return m;
  // the wall's commonest colour-map texel (its face stone)
  const uv = kit.wall.parts[0].geometry.attributes.uv, count = new Map<string, number>();
  let best = "0,0", n = 0;
  for (let i = 0; i < uv.count; i++) {
    const k = `${uv.getX(i).toFixed(4)},${uv.getY(i).toFixed(4)}`, c = (count.get(k) ?? 0) + 1;
    count.set(k, c);
    if (c > n) { n = c; best = k; }
  }
  const [u, v] = best.split(",").map(Number);
  m = { size: kit[piece].size, parts: kit[piece].parts.map((p) => {
    const g = p.geometry.clone(), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
    return { ...p, geometry: g };
  }) };
  recolored.set(piece, m);
  return m;
}

/** Bling's Garage: the main castle (td/render/castle.ts, intact) without its flags, banners and plinth, scaled so
 *  its half-width is `half` kit tiles, standing on the ground, gate to the south (toward the camera). */
function garage(kit: Record<KitPiece, Model>, half: number): THREE.Group {
  const none: Model = { parts: [], size: new THREE.Vector3() };
  const pieces = { ...kit, flag: none, "flag-banner-long": none } as unknown as Record<CastlePiece, Model>;
  const c = buildCastle(0, 0, 16, Math.PI, pieces);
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

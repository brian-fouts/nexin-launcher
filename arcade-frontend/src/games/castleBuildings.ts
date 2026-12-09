// Castle Squabble's buildings, baked once per kind into small images (castleBuildingsLogic.ts has the recipes), seen
// from the same angle as the castles (castleSprite.ts). Owner: no team colours, dots, trims or plinths on buildings;
// ownership is only the stone shader's slight pigment shift, so each kind is built once and rendered once per team.
import * as THREE from "three";
import { loadArt, place, type Art } from "../td/render/art";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadRock, setPigment, stone } from "./stoneShader";
import { PIGMENTS, RECIPES, VIEW } from "./castleBuildingsLogic";

/** Baked size: the image is drawn ~250 game units wide, i.e. up to ~500 screen pixels on a Retina display (owner:
 *  "bling my grunt's castle is blurry. it should be crisp"). */
const PX = 512;
/** The baked shadow's darkness on the ground (its alpha; the shadow itself is black, shaped like the building). */
const SHADOW = 0.35;
export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  private rock: THREE.Texture | null = null;
  private models = new Map<string, THREE.Object3D>();

  private gritty(m: THREE.Material): THREE.Material { return stone(m, this.rock); }

  /** `teams`: the pigment per team index (Castle Squabble's two by default; Bling My Grunt passes one per player);
   *  `kinds`: which recipes to bake (all by default). */
  constructor(private readonly teams: string[] = PIGMENTS, private readonly kinds: string[] | null = null) {
    const wanted = [...new Set(Object.entries(RECIPES).filter(([k, r]) => r.model && (!this.kinds || this.kinds.includes(k))).map(([, r]) => r.model!))];
    const models = Promise.all(wanted.map((m) => new GLTFLoader().loadAsync(`/art/buildings/${m}.glb`).then((g) => [m, g.scene] as const).catch(() => null)));
    Promise.all([loadArt(), loadRock(), models]).then(([art, rock, got]) => {
      this.rock = rock;
      for (const x of got) if (x) this.models.set(x[0], x[1]);
      this.bake(art);
      this.ready = true;
    }).catch(() => { /* the squares stay */ });
  }

  /** The baked image for a building kind of team tm (null until the kit has loaded, or for an unknown kind). */
  get(kind: string, tm: number): HTMLCanvasElement | null { return this.imgs.get(`${kind}:${tm}`) ?? null; }

  private bake(art: Art) {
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
    const sun = new THREE.DirectionalLight("#fff1dc", 2.8);
    sun.position.set(-4, 8, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 0.1, far: 30 });
    scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.4));
    // the ground only catches the shadow (transparent elsewhere): the building stands on the game's own grass/paving
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4 * VIEW, 4 * VIEW), new THREE.ShadowMaterial({ opacity: SHADOW }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    for (const [kind, r] of Object.entries(RECIPES)) {
      if (this.kinds && !this.kinds.includes(kind)) continue;
      const g = this.build(art, r);
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
      scene.add(g);
      for (let tm = 0; tm < this.teams.length; tm++) {
        setPigment(this.teams[tm]);
        renderer.render(scene, camera);
        const out = document.createElement("canvas");
        out.width = out.height = PX;
        out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
        this.imgs.set(`${kind}:${tm}`, out);
      }
      scene.remove(g);
    }
    setPigment(null);
    renderer.dispose();
  }

  /** One building of a recipe: the realistic model if it loaded, else the kit pieces; every surface the one stone. */
  private build(art: Art, r: (typeof RECIPES)[string]): THREE.Group {
    const g = new THREE.Group();
    const real = r.model ? this.models.get(r.model) : undefined;
    if (real) { // the realistic building, footprint scaled to r.size, standing on the ground
      const m = real.clone(true);
      m.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const fix = (mat: THREE.Material) => {
          const c = (mat as THREE.MeshStandardMaterial).clone();
          // opaque, always (owner: "the new towers have transparency issues"); a real cutout map keeps a hard edge
          const cut = !!c.alphaMap || (c.transparent && !!c.map);
          c.transparent = false; c.depthWrite = true; c.opacity = 1; c.alphaTest = cut ? 0.5 : 0;
          // open tops and inner walls (a gatehouse's walkway) were culled to black holes (owner screenshot)
          c.side = THREE.DoubleSide;
          return this.gritty(c);
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fix) : fix(mesh.material);
      });
      const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
      const k = (r.size ?? 1.6) / Math.max(size.x, size.z, 1e-6);
      m.scale.setScalar(k);
      m.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
      g.add(m);
      return g;
    }
    const gritty = (m: THREE.Material) => this.gritty(m);
    let y = 0;
    for (const piece of r.stack) {
      const p = place(art.castle[piece], gritty);
      p.position.y = y;
      p.scale.set(r.width, r.height ?? 1, r.width);
      g.add(p);
      y += art.castle[piece].size.y * (r.height ?? 1);
    }
    for (const e of r.extras ?? []) {
      if (e.stack) { // a little tower of its own
        let yy = 0;
        for (const piece of e.stack) {
          const q = place(art.castle[piece], gritty);
          q.position.set(e.x, yy, e.z);
          q.rotation.y = e.ry ?? 0;
          q.scale.setScalar(e.s ?? 1);
          g.add(q);
          yy += art.castle[piece].size.y * (e.s ?? 1);
        }
        continue;
      }
      if (!e.piece) continue;
      const p = place(art.castle[e.piece], gritty);
      p.position.set(e.x, 0, e.z);
      p.rotation.y = e.ry ?? 0;
      p.scale.setScalar(e.s ?? 1);
      g.add(p);
    }
    return g;
  }
}

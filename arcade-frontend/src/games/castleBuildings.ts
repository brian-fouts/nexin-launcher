// Castle Squabble's buildings, baked once per kind and team into small images (castleBuildingsLogic.ts has the
// recipes): Castle Kit towers seen from the same angle as the castles (castleSprite.ts), roofs and flags in team colours.
import * as THREE from "three";
import { loadArt, place, type Art } from "../td/render/art";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { loadRock, stone } from "./stoneShader";
import { RECIPES, TINTS, VIEW, type Tint } from "./castleBuildingsLogic";

/** Baked size: the image is drawn ~250 game units wide, i.e. up to ~500 screen pixels on a Retina display (owner:
 *  "bling my grunt's castle is blurry. it should be crisp"). */
const PX = 512;
/** How much of its own texture a model gets as glow in the bake (the Fortress Kit's stone is near black). */
const MODEL_LIFT: Record<string, number> = { "kit-house": 0.55, "kit-hall": 0.55, "kit-spire": 0.55, "kit-gable-tower": 0.55,
  "kit-spire-tower": 0.55, "kit-round-tower": 0.55, fortress: 0.15 };
/** Every other model gets a little of its own texture as glow too, so no face in shadow bakes pure black. */
const DEFAULT_LIFT = 0.3;

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  private rock: THREE.Texture | null = null;
  private models = new Map<string, THREE.Object3D>();

  private gritty(m: THREE.Material): THREE.Material { return stone(m, this.rock); }

  /** `teams`: the roof/flag colour per team index (Castle Squabble's two by default; Bling My Grunt passes one per
   *  player); `kinds`: which recipes to bake (all by default). */
  constructor(private readonly teams: string[] = TINTS.team, private readonly kinds: string[] | null = null) {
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
    renderer.setSize(PX, PX, false);
    const camera = new THREE.OrthographicCamera(-VIEW, VIEW, VIEW, -VIEW, 0.1, 200);
    camera.position.set(0, 50, 46); // as the castles: from above, a little to the south
    camera.lookAt(0, 0, 0);
    camera.position.multiplyScalar(0.2);
    camera.updateMatrixWorld(true);
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight("#fff1dc", 2.8);
    sun.position.set(-4, 8, 5);
    scene.add(sun, new THREE.HemisphereLight("#dfeaf7", "#5d6b3c", 1.4));
    for (const [kind, r] of Object.entries(RECIPES)) for (let tm = 0; tm < this.teams.length; tm++) {
      if (this.kinds && !this.kinds.includes(kind)) continue;
      const g = new THREE.Group();
      const tinted = (t: Tint | undefined) => (m: THREE.Material) => {
        if (!t) return this.gritty(m);
        const c = (m as THREE.MeshStandardMaterial).clone();
        c.color = new THREE.Color(t === "gold" ? TINTS.gold : this.teams[tm]);
        return this.gritty(c);
      };
      const real = r.model ? this.models.get(r.model) : undefined;
      if (real) { // the realistic building, footprint scaled to r.size, on the ground, plus a flag in the team's colour
        const m = real.clone(true);
        m.traverse((o) => { // no environment map in the bake: metal would come out black, so every surface is lit as matte
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const lift = MODEL_LIFT[r.model!] ?? DEFAULT_LIFT; // some kits' stone is near black: a little of their own texture as glow
          const fix = (mat: THREE.Material) => {
            const c = (mat as THREE.MeshStandardMaterial).clone();
            c.metalness = 0; c.roughness = Math.max(0.75, c.roughness ?? 1);
            // open tops and inner walls (a gatehouse's walkway) were culled to black holes (owner screenshot)
            c.side = THREE.DoubleSide;
            // untextured roofs that are plain black in the model (spires, the gate tower's cap) read as holes: slate
            if (!c.map && c.color && c.color.r + c.color.g + c.color.b < 0.25) c.color = new THREE.Color("#5d6470");
            if (lift && c.map) { c.emissiveMap = c.map; c.emissive = new THREE.Color(lift, lift, lift); }
            return c;
          };
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fix) : fix(mesh.material);
        });
        const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
        const k = (r.size ?? 1.6) / Math.max(size.x, size.z, 1e-6);
        m.scale.setScalar(k);
        m.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
        g.add(m);
        // one paved stone plinth under every building, trimmed in the team's colour: the set reads as one style and
        // each sits on its build square
        const bare = kind === "fortress" || kind === "barricade"; // Bling My Grunt's keep and walls: its yard says whose
        const side = Math.max(1.25, (r.size ?? 1.6) * 0.95);
        const slab = new THREE.Mesh(new THREE.BoxGeometry(side, 0.1, side), this.gritty(new THREE.MeshStandardMaterial({ color: "#9a948a", roughness: 0.95 })));
        slab.position.y = -0.05;
        const trim = new THREE.Mesh(new THREE.BoxGeometry(side + 0.08, 0.06, side + 0.08), new THREE.MeshStandardMaterial({ color: this.teams[tm], roughness: 0.7 }));
        trim.position.y = -0.09;
        if (!bare) g.add(slab, trim);
        if (!bare) {
          const flag = place(art.castle.flag, tinted("team"));
          flag.position.set((r.size ?? 1.6) * 0.5, 0, (r.size ?? 1.6) * 0.45);
          flag.scale.setScalar(0.75);
          g.add(flag);
        }
      }
      let y = 0;
      for (const [piece, t] of real ? [] : r.stack) {
        const p = place(art.castle[piece], tinted(t));
        p.position.y = y;
        p.scale.set(r.width, r.height ?? 1, r.width);
        g.add(p);
        y += art.castle[piece].size.y * (r.height ?? 1);
      }
      for (const e of real ? [] : r.extras ?? []) {
        if (e.stack) { // a little tower of its own
          let yy = 0;
          for (const [piece, t] of e.stack) {
            const q = place(art.castle[piece], tinted(t));
            q.position.set(e.x, yy, e.z);
            q.rotation.y = e.ry ?? 0;
            q.scale.setScalar(e.s ?? 1);
            g.add(q);
            if (!piece.startsWith("flag")) yy += art.castle[piece].size.y * (e.s ?? 1);
          }
          continue;
        }
        if (!e.piece) continue;
        const p = place(art.castle[e.piece], tinted(e.tint));
        p.position.set(e.x, e.piece.startsWith("flag") && e.x === 0 && e.z === 0 ? y : 0, e.z);
        p.rotation.y = e.ry ?? 0;
        p.scale.setScalar(e.s ?? 1);
        g.add(p);
      }
      scene.add(g);
      renderer.render(scene, camera);
      scene.remove(g);
      const out = document.createElement("canvas");
      out.width = out.height = PX;
      out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
      this.imgs.set(`${kind}:${tm}`, out);
    }
    renderer.dispose();
  }
}

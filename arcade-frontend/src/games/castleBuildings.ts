// Castle Squabble's buildings, baked once per kind and team into small images (castleBuildingsLogic.ts has the
// recipes): Castle Kit towers seen from the same angle as the castles (castleSprite.ts), roofs and flags in team colours.
import * as THREE from "three";
import { loadArt, place, type Art } from "../td/render/art";
import { loadRock, stone } from "./stoneShader";
import { RECIPES, TINTS, VIEW, type Tint } from "./castleBuildingsLogic";

const PX = 192;

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  private rock: THREE.Texture | null = null;

  private gritty(m: THREE.Material): THREE.Material { return stone(m, this.rock); }

  /** `teams`: the roof/flag colour per team index (Castle Squabble's two by default; Bling My Grunt passes one per
   *  player); `kinds`: which recipes to bake (all by default). */
  constructor(private readonly teams: string[] = TINTS.team, private readonly kinds: string[] | null = null) {
    Promise.all([loadArt(), loadRock()]).then(([art, rock]) => {
      this.rock = rock;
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
      let y = 0;
      for (const [piece, t] of r.stack) {
        const p = place(art.castle[piece], tinted(t));
        p.position.y = y;
        p.scale.set(r.width, r.height ?? 1, r.width);
        g.add(p);
        y += art.castle[piece].size.y * (r.height ?? 1);
      }
      for (const e of r.extras ?? []) {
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

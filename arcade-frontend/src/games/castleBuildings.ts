// Castle Squabble's and Bling My Grunt's buildings, baked into small images (castleBuildingsLogic.ts has the recipes),
// seen from the same angle and in the same light as the main castle (castleSprite.ts). Castle style (owner): Kenney
// Castle Kit pieces only, each building merged into one geometry with one shared stone material (tech D3; the geometry
// and the bake rig are castleKitGeometry.ts, shared with the Menagerie). Ownership (owner 2026-12-09): roofs, flags,
// doors and wooden trim in the player's colour (the shared uPlayer uniform where the merged geometry's aPaint = 1),
// stone grey. No dots, trims, outlines or plinths round a building. Each (kind, player) sprite is baked the first time
// it is asked for and kept for the match.
import * as THREE from "three";
import { flatten, type CastlePiece, type Model } from "../td/render/art";
import { buildCastle } from "../td/render/castle";
import { loadRock } from "./stoneShader";
import { RECIPES, bakePx } from "./castleBuildingsLogic";
import { BakeRig, loadKit, recipeGeometry, type Kit } from "./castleKitGeometry";
import { COLORS } from "../util";
import { perfRenderer } from "./castlePerf";

/** New sprites baked per 16 ms at most (a match's first frames ask for many at once). */
const BAKES_PER_FRAME = 3;

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  /** Triangles per kind (the D3 budget check: the review page and the verifier read it). */
  readonly tris = new Map<string, number>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private rig: BakeRig | null = null;
  private budget = { t: 0, n: 0 };

  /** `palette`: the colour per player colour index (the shared arcade palette); `kinds`: which recipes (all by
   *  default). */
  constructor(private readonly palette: string[] = COLORS, private readonly kinds: string[] | null = null) {
    Promise.all([loadKit(flatten), loadRock().catch(() => null)]).then(([kit, rock]) => {
      this.setup(kit, rock);
      this.ready = true;
    }).catch(() => { /* the squares stay */ });
  }

  /** How many sprites are baked (live for the match). */
  get live() { return this.imgs.size; }

  /** MB of the baked canvases kept (RGBA). */
  get megabytes() {
    let b = 0;
    for (const c of this.imgs.values()) b += c.width * c.height * 4;
    return Math.round(b / 1048576 * 10) / 10;
  }

  /** The bake's renderer (the review page reads its draw-call and triangle counts). */
  get renderer() { return this.rig?.renderer ?? null; }

  /** The baked image of a building kind in player colour `player` (an index into the palette), baked now if it is
   *  new (a few a frame); null until the kit has loaded, for an unknown kind, or while this frame's bakes are used. */
  get(kind: string, player: number): HTMLCanvasElement | null {
    const n = this.palette.length, pc = ((player % n) + n) % n, key = `${kind}:${pc}`;
    const have = this.imgs.get(key);
    if (have || !this.rig || !this.geos.has(kind)) return have ?? null;
    const now = performance.now();
    if (now - this.budget.t > 16) this.budget = { t: now, n: 0 };
    if (this.budget.n >= BAKES_PER_FRAME) return null;
    this.budget.n++;
    const img = this.rig.bake(this.geos.get(kind)!, this.palette[pc], bakePx(this.imgs.size, kind), RECIPES[kind].draw);
    this.imgs.set(key, img);
    return img;
  }

  dispose() {
    for (const g of this.geos.values()) g.dispose();
    this.rig?.dispose();
    this.rig = null;
  }

  private setup(kit: Kit, rock: THREE.Texture | null) {
    this.rig = new BakeRig(kit, rock);
    perfRenderer(this.rig.renderer, "bakes");
    for (const [kind, r] of Object.entries(RECIPES)) {
      if (this.kinds && !this.kinds.includes(kind)) continue;
      const geo = recipeGeometry(kit, r, r.castle ? garage(kit, r.castle.half) : undefined);
      if (!geo) continue;
      this.geos.set(kind, geo);
      this.tris.set(kind, geo.attributes.position.count / 3);
    }
  }
}

/** Bling's Garage: the main castle (td/render/castle.ts, intact, its flags and banners in the owner's colour) without
 *  its plinth, scaled so its half-width is `half` kit tiles, standing on the ground, gate to the south (toward the
 *  camera). */
function garage(kit: Kit, half: number): THREE.Group {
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

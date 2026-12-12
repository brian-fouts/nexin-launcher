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
import { RECIPES, SPRITE_PX, bakePx, levelRecipe } from "./castleBuildingsLogic";
import { BakeBudget, LIN_SCALE, SPRITE_MB, baseEvict, composite, contentBox, spriteBudget, ZOOM_REBAKES, zoomPlan } from "./castleSpriteLogic";
import { BakeRig, loadKit, recipeGeometry, type Kit } from "./castleKitGeometry";
import { COLORS } from "../util";
import { perfRenderer } from "./castlePerf";

/** A composite asked for this recently is on screen (the build bar asks every frame; ms). */
const SHOWN_MS = 250;
/** A composite not on the map nor asked for this long is dropped (ms). */
const STALE_MS = 2000;
/** New 2D composites per 16 ms at most (P4: a few ms each). */
const COMPOSITES_PER_FRAME = 4;
/** Composites scaled from the live one (a zoom step change) per 16 ms at most: a drawImage each. */
const DERIVES_PER_FRAME = 24;

/** A building composite cropped to its content: `x0`, `y0`, `w`, `h` are fractions of the bake frame (imageUnits). */
export type Sprite = { img: HTMLCanvasElement; x0: number; y0: number; w: number; h: number;
  /** the level it shows (a stand-in one level down while a new level bakes) */
  lvl?: number };

export class CastleBuildings {
  ready = false;
  private imgs = new Map<string, HTMLCanvasElement>();
  /** Triangles per kind (the D3 budget check: the review page and the verifier read it). */
  readonly tris = new Map<string, number>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private rig: BakeRig | null = null;
  /** New bakes: one a frame, none in the frame after a slow one (castleSpriteLogic BakeBudget); `bakes` counts them. */
  readonly bakes = new BakeBudget();

  /** `palette`: the colour per player colour index (the shared arcade palette); `kinds`: which recipes (all by
   *  default). */
  constructor(private readonly palette: string[] = COLORS, private readonly kinds: string[] | null = null) {
    Promise.all([loadKit(flatten), loadRock().catch(() => null)]).then(([kit, rock]) => {
      this.setup(kit, rock);
      this.ready = true;
    }).catch(() => { /* the squares stay */ });
  }

  /** How many building images are live: per-colour bakes (get), the per-kind bakes (2 each) and the composites. */
  get live() { return this.imgs.size + 2 * this.bases.size + this.comps.size; }

  /** MB of the building images kept (RGBA): bakes, the per-kind bakes, the composites and the scratch canvas. */
  get megabytes() { return Math.round(this.bytes() / 1048576 * 10) / 10; }

  /** MB of the per-kind bakes (black and white paint, cropped). */
  get baseMegabytes() { let b = 0; for (const s of this.bases.values()) b += s.black.length + s.white.length; return Math.round(b / 1048576 * 10) / 10; }

  /** The composites' size step now (the largest live one). */
  get step() { let m = 0; for (const c of this.comps.values()) m = Math.max(m, c.step); return m; }

  /** Composites on screen: their (kind, colour, level) on the map (inUse) or asked for in SHOWN_MS (the build bar). */
  get inUseCount() {
    const now = performance.now();
    let n = 0;
    for (const [k, c] of this.comps) if (this.used.has(k) || now - c.last < SHOWN_MS) n++;
    return n;
  }

  private bytes() {
    let b = this.scratch ? this.scratch.width * this.scratch.height * 4 : 0;
    for (const c of this.imgs.values()) b += c.width * c.height * 4;
    for (const s of this.bases.values()) b += s.black.length + s.white.length;
    for (const c of this.comps.values()) b += c.img.width * c.img.height * 4;
    return b;
  }

  // ---------------------------------------------------------------- P4: bake once per kind, composite per colour
  private bases = new Map<string, { black: Uint8ClampedArray; white: Uint8ClampedArray; box: [number, number, number, number]; used: number }>();
  private comps = new Map<string, Sprite & { step: number; last: number }>();
  private used = new Set<string>();
  /** The (kind, level) pairs on the map now (the bench's levelsInUse, against BASE_CAP). */
  readonly levels = new Set<string>();
  private scratch: HTMLCanvasElement | null = null;
  private cBudget = { t: 0, n: 0 };
  private dBudget = { t: 0, n: 0 };
  /** The zoom step asked for last, and the zoom-in re-bakes it has left (ZOOM_REBAKES a change). */
  private zoomStep = 0;
  private zoomLeft = ZOOM_REBAKES;

  /** The (kind, player colour, level) on the map now: composites of others may be dropped past SPRITE_MB. */
  inUse(pairs: Iterable<[string, number, number?]>) {
    this.used.clear();
    this.levels.clear();
    for (const [k, p, l] of pairs) { this.used.add(this.key(lk(k, l), p)); this.levels.add(lk(k, l)); }
    // P4: a composite off the map and not asked for in STALE_MS (a stand-in one level down, a sold building's) goes
    const now = performance.now();
    for (const [k, c] of this.comps) if (!this.used.has(k) && now - c.last > STALE_MS) this.comps.delete(k);
  }

  /** Castle Squabble's building in player colour `player`, composited at size `step` (bakeStep: the bake frame's
   *  px on screen) and cropped to its content (`x0`, `y0`, `w`, `h`: fractions of the bake frame). Null until it
   *  is made (a few a frame); a composite at another step is returned meanwhile. */
  sprite(kind: string, player: number, step: number, lvl = 1): Sprite | null {
    const kl = lk(kind, lvl), key = this.key(kl, player), pc = Number(key.slice(key.indexOf(":") + 1));
    const have = this.comps.get(key), now = performance.now();
    if (have) have.last = now;
    this.used.add(key); // asked for now: on screen (a layer or the build bar)
    if (have?.step === step) return have;
    if (step !== this.zoomStep) { this.zoomStep = step; this.zoomLeft = ZOOM_REBAKES; } // a zoom step change
    if (!this.rig || !this.geos.has(kind)) return have ?? (lvl > 1 ? this.sprite(kind, player, step) : null);
    let base = this.bases.get(kl);
    // CTO L3: a zoom step change scales the live composite (zooming out, or zooming in past ZOOM_REBAKES re-bakes)
    // instead of re-baking every (kind, level) on the map through the 13-bake cache
    if (have && zoomPlan(have.step, step, !!base, this.zoomLeft) === "derive") {
      return this.spend(this.dBudget, DERIVES_PER_FRAME, now) ? this.derive(key, have, step, now) : have;
    }
    if (base) base.used = now;
    if (!base) {
      // a level not baked yet: the building one level down (or at level 1) stands in until it is
      const made = this.bakes.run(() => performance.now(), () => this.bakeBase(kind, lvl), kl);
      if (made && have) this.zoomLeft--; // a zoom-in re-bake
      base = this.bases.get(kl);
      if (!base) return have ?? (lvl > 1 ? this.sprite(kind, player, step, lvl - 1) : null);
    }
    if (!this.spend(this.cBudget, COMPOSITES_PER_FRAME, now)) return have ?? null;
    const [, , bw, bh] = base.box;
    const sc = this.scratch ??= document.createElement("canvas");
    if (sc.width < bw || sc.height < bh) { sc.width = Math.max(sc.width, bw); sc.height = Math.max(sc.height, bh); }
    const g = sc.getContext("2d", { willReadFrequently: true })!;
    const data = g.createImageData(bw, bh);
    const c = new THREE.Color(this.palette[pc]);
    composite(base.black, base.white, [c.r, c.g, c.b], data.data);
    g.clearRect(0, 0, sc.width, sc.height);
    g.putImageData(data, 0, 0);
    const k = step / SPRITE_PX, img = document.createElement("canvas");
    img.width = Math.max(1, Math.round(bw * k)); img.height = Math.max(1, Math.round(bh * k));
    const o = img.getContext("2d")!;
    o.imageSmoothingQuality = "high";
    o.drawImage(sc, 0, 0, bw, bh, 0, 0, img.width, img.height);
    const [bx, by] = base.box;
    return this.keep(key, { img, x0: bx / SPRITE_PX, y0: by / SPRITE_PX, w: bw / SPRITE_PX, h: bh / SPRITE_PX, step, last: now, lvl });
  }

  /** `have` scaled to `step` (a zoom step change: no bake). */
  private derive(key: string, have: Sprite & { step: number }, step: number, now: number) {
    const k = step / have.step, img = document.createElement("canvas");
    img.width = Math.max(1, Math.round(have.img.width * k)); img.height = Math.max(1, Math.round(have.img.height * k));
    const o = img.getContext("2d")!;
    o.imageSmoothingQuality = "high";
    o.drawImage(have.img, 0, 0, img.width, img.height);
    return this.keep(key, { img, x0: have.x0, y0: have.y0, w: have.w, h: have.h, step, last: now, lvl: have.lvl });
  }

  /** Keeps composite `s` under `key`; drops others (not in use) past SPRITE_MB. */
  private keep(key: string, s: Sprite & { step: number; last: number }) {
    this.comps.set(key, s);
    for (const d of spriteBudget([...this.comps].map(([k, v]) => ({ key: k, bytes: v.img.width * v.img.height * 4, inUse: this.used.has(k) || k === key, used: v.last })),
      SPRITE_MB - (this.bytes() - this.compBytes()) / 1048576)) this.comps.delete(d);
    return s;
  }

  private compBytes() { let b = 0; for (const c of this.comps.values()) b += c.img.width * c.img.height * 4; return b; }
  private key(kind: string, player: number) { const n = this.palette.length; return `${kind}:${((player % n) + n) % n}`; }
  private spend(b: { t: number; n: number }, max: number, now: number) {
    if (now - b.t > 16) { b.t = now; b.n = 0; }
    if (b.n >= max) return false;
    b.n++;
    return true;
  }

  /** The kind (at `lvl`: castleBuildingsLogic levelRecipe) lit with black and with white roofs/trim (linear,
   *  ÷ LIN_SCALE), cropped to the content. */
  private bakeBase(kind: string, lvl = 1) {
    const geo = this.geoAt(kind, lvl), draw = RECIPES[kind].draw;
    if (!geo) return null;
    const read = (css: string) => {
      const cv = this.rig!.bakeLinear(geo, css, SPRITE_PX, draw, LIN_SCALE);
      return cv.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, SPRITE_PX, SPRITE_PX).data;
    };
    const black = read("#000000"), white = read("#ffffff");
    const box = contentBox(white, SPRITE_PX, SPRITE_PX);
    if (!box) return null;
    const cut = (src: Uint8ClampedArray) => {
      const [x, y, w, h] = box, out = new Uint8ClampedArray(w * h * 4);
      for (let r = 0; r < h; r++) out.set(src.subarray(((y + r) * SPRITE_PX + x) * 4, ((y + r) * SPRITE_PX + x + w) * 4), r * w * 4);
      return out;
    };
    const key = lk(kind, lvl), base = { black: cut(black), white: cut(white), box, used: performance.now() };
    this.bases.set(key, base);
    // P4: at most BASE_CAP bakes kept (levels 1-10 would make 130), the least recently used go
    for (const d of baseEvict([...this.bases].map(([k, v]) => ({ key: k, used: v.used })), key)) this.bases.delete(d);
    return base;
  }

  private kit: Kit | null = null;
  /** The kind's geometry at `lvl` (made once a level: a few hundred triangles each). */
  private geoAt(kind: string, lvl: number): THREE.BufferGeometry | null {
    if (lvl <= 1) return this.geos.get(kind) ?? null;
    const k = lk(kind, lvl);
    let g = this.geos.get(k);
    if (!g && this.kit && RECIPES[kind] && !RECIPES[kind].castle) {
      g = recipeGeometry(this.kit, levelRecipe(RECIPES[kind], lvl)) ?? undefined;
      if (g) this.geos.set(k, g);
    }
    return g ?? null;
  }

  /** The bake's renderer (the review page reads its draw-call and triangle counts). */
  get renderer() { return this.rig?.renderer ?? null; }

  /** The baked image of a building kind in player colour `player` (an index into the palette), baked now if it is
   *  new (a few a frame); null until the kit has loaded, for an unknown kind, or while this frame's bakes are used. */
  get(kind: string, player: number): HTMLCanvasElement | null {
    const n = this.palette.length, pc = ((player % n) + n) % n, key = `${kind}:${pc}`;
    const have = this.imgs.get(key);
    if (have || !this.rig || !this.geos.has(kind)) return have ?? null;
    const rig = this.rig;
    const img = this.bakes.run(() => performance.now(), () => rig.bake(this.geos.get(kind)!, this.palette[pc], bakePx(this.imgs.size, kind), RECIPES[kind].draw), `img:${key}`);
    if (img) this.imgs.set(key, img);
    return img;
  }

  dispose() {
    for (const g of this.geos.values()) g.dispose();
    this.rig?.dispose();
    this.rig = null;
  }

  private setup(kit: Kit, rock: THREE.Texture | null) {
    this.rig = new BakeRig(kit, rock);
    this.kit = kit;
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

/** A kind at a level, as a cache key ("barracks", "barracks@3"). */
const lk = (kind: string, lvl = 1) => (lvl > 1 ? `${kind}@${lvl}` : kind);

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

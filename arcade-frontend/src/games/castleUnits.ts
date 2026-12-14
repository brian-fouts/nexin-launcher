// Castle Squabble's armies as real monsters (castleUnitsLogic.ts says who is who): one instanced, GPU-animated VatHorde per unit
// kind (castleVat.ts, P5; the Horde's characters baked), in one small three.js scene seen from the same forward-tilted camera as the ice board and
// Chonk Sticks, its canvas a DOM layer between the 2D ground and the 2D overlay (P8: no copy). They walk at the speed they move, swing when they fight and
// fall where they die.
import * as THREE from "three";
import { modelUrl } from "../td/render/horde";
import { VatHorde } from "./castleVat";
import type { Rect } from "./castleVatLogic";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { CAMERA_DIST, CASTLE_ROSTER, CULL_PAD, PAD, UNIT_CAP, VEHICLES } from "./castleUnitsLogic";
import { WagonFleet, wagonLights } from "./catapultWagon";
import { UnitLists, type UnitDraw } from "./castleUnitLists";
import { WAGON_RIG, shooterOf } from "./catapultWagonLogic";
import { perfAdd, perfEnabled, perfFx, perfRenderer, pnow } from "./castlePerf";
import { BakeSlicer } from "./castleVatLogic";

export type { UnitDraw };

/** The units' tone-mapping exposure: the skins are dark, lit up to read on the dirt. */
export const UNITS_EXPOSURE = 2;

type PassRenderer = { autoClear: boolean; toneMappingExposure: number; render(s: THREE.Object3D, c: THREE.Camera): void };
/** Draws `passes` in order into one frame: the first clears, the rest draw over it sharing its depth (a wagon hides the
 *  units behind it and they hide it), each at its own exposure. The renderer is left as it was. */
export function drawPasses(r: PassRenderer, camera: THREE.Camera, passes: { scene: THREE.Object3D; exposure: number }[]) {
  const clear = r.autoClear, exposure = r.toneMappingExposure;
  passes.forEach((p, i) => {
    r.autoClear = i === 0 ? clear : false;
    r.toneMappingExposure = p.exposure;
    r.render(p.scene, camera);
  });
  r.autoClear = clear;
  r.toneMappingExposure = exposure;
}

/** A kind's battle LOD (private art, like the game LODs): `<model>-battle.glb`, built by tools/battle-lod. */
export const battleUrl = (model: string) => `/art/characters/battle/${model}-battle.glb`;
/** The game draws the battle LODs; `?lod=game` draws the game LODs instead (A/B review pages only). */
export const useBattleLods = (search: string) => new URLSearchParams(search).get("lod") !== "game";

/** The VAT bake's share of a frame (ms, wall clock: at 4x throttle the rest of the frame is ~15 ms of 33). */
export const BAKE_SLICE_MS = 6;

export class CastleUnits {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private hordes = new Map<string, VatHorde>();
  /** The part of the field rendered this frame (P5: units outside it are not drawn). */
  private view: Rect = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private wagons = new WagonFleet();
  /** The wagons' own pass, under the Menagerie's light (WAGON_RIG): the units' rig washes the grey kit out. */
  private wagonScene = new THREE.Scene();
  /** The per-frame lists, reused (P8). */
  readonly lists: UnitLists;
  private dead = false;
  private breath = new BreathFx();
  private clock = 0;
  /** Dragon breaths to draw with the next render (world units). */
  breaths: Breath[] = [];

  /** The VAT bakes, a slice a frame for all kinds together (OW13d: no frame > 33 ms from baking at 4x). */
  readonly bakes = new BakeSlicer(BAKE_SLICE_MS);

  /** `battle`: draw each kind from its battle LOD (battleUrl: 1 primitive, 1 material; docs/art/README.md "Battle
   *  LODs") instead of its game LOD; a kind whose battle file is missing falls back to its game LOD. */
  constructor(battle = false) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = UNITS_EXPOSURE;
    perfRenderer(this.renderer, "units");
    if (perfEnabled()) (window as any).__castleUnits = this; // the bench can look inside (vatMB, drawn)
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.5);
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#8a7a5a", 2.6), this.breath.group);
    this.wagonScene.add(this.wagons.group, ...wagonLights());
    this.lists = new UnitLists(Object.keys(CASTLE_ROSTER).filter((k) => !VEHICLES.has(k)));
    this.wagons.load().then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no kit: the 2D markers stay */ });
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      if (VEHICLES.has(kind)) continue;
      const h = new VatHorde(kind, UNIT_CAP * 2, CASTLE_ROSTER);
      this.hordes.set(kind, h);
      this.scene.add(h.group);
      const max = this.renderer.capabilities.maxTextureSize;
      const load = (url: string) => h.load(url, max, this.bakes);
      (battle ? load(battleUrl(r.model)).catch(() => load(modelUrl(r.model))) : load(modelUrl(r.model)))
        .then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no art: the 2D markers stay */ });
    }
  }

  /** Is this kind drawn as a monster yet (its model loaded)? */
  /** P5: the vertex animation textures' memory (MB), per kind and in all. */
  get vatMB(): Record<string, number> {
    const out: Record<string, number> = {};
    let all = 0;
    for (const [k, h] of this.hordes) { out[k] = Math.round(h.bytes / 10485.76) / 100; all += h.bytes; }
    out.total = Math.round(all / 10485.76) / 100;
    return out;
  }

  /** OW13d: the bake's longest slice (ms), frames sliced, and whether it is still baking (bench: __castleUnits.bake). */
  get bake() {
    const r = (v: number) => Math.round(v * 100) / 100;
    return { maxSliceMs: r(this.bakes.maxSliceMs), slices: this.bakes.slices, busy: this.bakes.busy,
      stepMax: Object.fromEntries(Object.entries(this.bakes.stepMax).map(([k, v]) => [k, r(v)])) };
  }

  /** OW13a: the longest side of any kind's VAT texture (px). */
  get vatSide() { let m = 0; for (const h of this.hordes.values()) m = Math.max(m, h.vatSide); return m; }

  /** Units drawn last frame (P5 culling) per kind. */
  get drawn(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, h] of this.hordes) out[k] = h.drawn;
    return out;
  }

  has(kind: string) { return VEHICLES.has(kind) ? this.wagons.ready : !!this.hordes.get(kind)?.ready; }

  /** A siege shot from game point (x, y) at (x2, y2): if a Catapult Wagon stands there it throws its boulder (true:
   *  the boulder is the shot, draw no line for it). */
  fired(x: number, y: number, x2: number, y2: number): boolean {
    const id = shooterOf(this.wagons.positions(), x, y);
    if (id == null) return false;
    this.wagons.fire(id, x2, y2);
    return true;
  }

  /** A unit died: it falls where it stood. */
  died(id: number, kind: string) {
    if (VEHICLES.has(kind)) this.wagons.kill(id);
    else this.hordes.get(kind)?.kill(id);
    this.lists.forget(id);
  }

  /** The units' layer (stacked between the 2D canvases by castle.ts). */
  get canvas() { return this.renderer.domElement; }

  /** Renders the units at the field's size on screen (w x h pixels for the field plus PAD all round). `field` is the
   *  size of the part of the map drawn and `origin` its top-left corner (the scrolling camera draws only what's on
   *  screen). */
  render(list: UnitDraw[], field: [number, number], w: number, h: number, dt: number, origin: [number, number] = [0, 0]): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    let t0 = pnow();
    const [W, H] = field;
    const L = this.lists;
    L.build(list, dt);
    const vw = this.view;
    vw.x0 = origin[0]; vw.y0 = origin[1]; vw.x1 = origin[0] + W; vw.y1 = origin[1] + H;
    for (const [k, horde] of this.hordes) horde.update(L.byKind.get(k)!.items, dt, vw, CULL_PAD);
    this.wagons.update(L.wagons.items, dt, vw, CULL_PAD);
    tiltCamera(this.camera, origin[0] + W / 2, origin[1] + H / 2, W / 2 + PAD, H / 2 + PAD, undefined, CAMERA_DIST);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, true); // (a DOM layer: its CSS size too)
    }
    this.clock += dt;
    perfAdd("units", t0);
    t0 = pnow();
    this.breath.update(this.breaths, this.clock, dt);
    if (perfEnabled()) { // effects drawn by this renderer count as fx, not units (OW13)
      perfFx(this.breath.group, "units");
      const blur = this.wagons.fxRoot;
      if (blur) perfFx(blur, "units");
    }
    perfAdd("fx", t0);
    t0 = pnow();
    drawPasses(this.renderer, this.camera, [
      { scene: this.wagonScene, exposure: WAGON_RIG.exposure }, { scene: this.scene, exposure: UNITS_EXPOSURE }]);
    perfAdd("gl", t0);
    return c;
  }

  dispose() {
    this.dead = true;
    this.renderer.dispose();
  }
}

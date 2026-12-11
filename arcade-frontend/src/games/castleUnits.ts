// Castle Squabble's armies as real monsters (castleUnitsLogic.ts says who is who): Tower Defense's Horde (shared copy
// in src/td) per unit kind, in one small three.js scene seen from the same forward-tilted camera as the ice board and
// Chonk Sticks, its canvas a DOM layer between the 2D ground and the 2D overlay (P8: no copy). They walk at the speed they move, swing when they fight and
// fall where they die.
import * as THREE from "three";
import { Horde, modelUrl } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { CAMERA_DIST, CASTLE_ROSTER, PAD, VEHICLES } from "./castleUnitsLogic";
import { WagonFleet } from "./catapultWagon";
import { UnitLists, type UnitDraw } from "./castleUnitLists";
import { shooterOf } from "./catapultWagonLogic";
import { perfAdd, perfRenderer, pnow } from "./castlePerf";

export type { UnitDraw };

export class CastleUnits {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private hordes = new Map<string, Horde>();
  private wagons = new WagonFleet();
  /** The per-frame lists, reused (P8). */
  readonly lists: UnitLists;
  private dead = false;
  private breath = new BreathFx();
  private clock = 0;
  /** Dragon breaths to draw with the next render (world units). */
  breaths: Breath[] = [];

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2; // the skins are dark: lit up to read on the dirt
    perfRenderer(this.renderer, "units");
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.5);
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#8a7a5a", 2.6), this.breath.group);
    this.scene.add(this.wagons.group);
    this.lists = new UnitLists(Object.keys(CASTLE_ROSTER).filter((k) => !VEHICLES.has(k)));
    this.wagons.load().then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no kit: the 2D markers stay */ });
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      if (VEHICLES.has(kind)) continue;
      const h = new Horde(kind, 150, CASTLE_ROSTER);
      this.hordes.set(kind, h);
      this.scene.add(h.group);
      h.load(modelUrl(r.model)).then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no art: the 2D markers stay */ });
    }
  }

  /** Is this kind drawn as a monster yet (its model loaded)? */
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
    for (const [k, horde] of this.hordes) horde.update(L.byKind.get(k)!.items, dt);
    this.wagons.update(L.wagons.items, dt);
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
    perfAdd("fx", t0);
    t0 = pnow();
    this.renderer.render(this.scene, this.camera);
    perfAdd("gl", t0);
    return c;
  }

  dispose() {
    this.dead = true;
    this.renderer.dispose();
  }
}

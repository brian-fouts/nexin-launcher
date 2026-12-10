// Castle Squabble's armies as real monsters (castleUnitsLogic.ts says who is who): Tower Defense's Horde (shared copy
// in src/td) per unit kind, in one small three.js scene seen from the same forward-tilted camera as the ice board and
// Chonk Sticks, copied into the 2D canvas over the ground. They walk at the speed they move, swing when they fight and
// fall where they die.
import * as THREE from "three";
import { Horde, modelUrl } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { CAMERA_DIST, CASTLE_ROSTER, PAD, VEHICLES, headingFrom } from "./castleUnitsLogic";
import { WagonFleet, type WagonDraw } from "./catapultWagon";
import { shooterOf } from "./catapultWagonLogic";
import { perfAdd, perfRenderer, pnow } from "./castlePerf";

export type UnitDraw = { id: number; kind: string; tm: number; x: number; y: number; fight: boolean;
  /** hp 0..1 and its side's colour (CSS): the Catapult Wagon shakes when hit and flies its side's banner */
  hp?: number; col?: string };

export class CastleUnits {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private hordes = new Map<string, Horde>();
  private wagons = new WagonFleet();
  private prev = new Map<number, { x: number; y: number; heading: number; speed: number }>();
  private dead = false;
  private breath = new BreathFx();
  private clock = 0;
  /** Dragon breaths to draw with the next render (world units). */
  breaths: Breath[] = [];

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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
    this.prev.delete(id);
  }

  /** Renders the units at the field's size on screen (w x h pixels for the field plus PAD all round). `field` is the
   *  size of the part of the map drawn and `origin` its top-left corner (the scrolling camera draws only what's on
   *  screen). */
  render(list: UnitDraw[], field: [number, number], w: number, h: number, dt: number, origin: [number, number] = [0, 0]): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    let t0 = pnow();
    const [W, H] = field;
    const byKind = new Map<string, Parameters<Horde["update"]>[0]>();
    for (const k of this.hordes.keys()) byKind.set(k, []);
    const wagons: WagonDraw[] = [];
    const alive = new Set<number>();
    for (const u of list) {
      alive.add(u.id);
      const p = this.prev.get(u.id);
      const heading = headingFrom(p, u.x, u.y, u.tm);
      let speed = 0;
      if (p && dt > 0) speed = p.speed + (Math.hypot(u.x - p.x, u.y - p.y) / dt - p.speed) * Math.min(1, dt * 8);
      this.prev.set(u.id, { x: u.x, y: u.y, heading, speed });
      if (VEHICLES.has(u.kind)) { wagons.push({ id: u.id, x: u.x, z: u.y, heading, speed, attacking: u.fight, hp: u.hp, color: u.col }); continue; }
      byKind.get(u.kind)?.push({ id: u.id, x: u.x, y: 0, z: u.y, heading, scale: 1, speed, frozen: false,
        tint: null, attacking: u.fight, color: u.col });
    }
    for (const id of this.prev.keys()) if (!alive.has(id)) this.prev.delete(id);
    for (const [k, horde] of this.hordes) horde.update(byKind.get(k)!, dt);
    this.wagons.update(wagons, dt);
    tiltCamera(this.camera, origin[0] + W / 2, origin[1] + H / 2, W / 2 + PAD, H / 2 + PAD, undefined, CAMERA_DIST);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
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

// Castle Squabble's armies as real monsters (castleUnitsLogic.ts says who is who): Tower Defense's Horde (shared copy
// in src/td) per unit kind, in one small three.js scene seen from the same forward-tilted camera as the ice board and
// Chonk Sticks, copied into the 2D canvas over the ground. They walk at the speed they move, swing when they fight and
// fall where they die.
import * as THREE from "three";
import { Horde, modelUrl } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { CAMERA_DIST, CASTLE_ROSTER, PAD, headingFrom } from "./castleUnitsLogic";

export type UnitDraw = { id: number; kind: string; tm: number; x: number; y: number; fight: boolean };

export class CastleUnits {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  private hordes = new Map<string, Horde>();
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
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.5);
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#8a7a5a", 2.6), this.breath.group);
    for (const [kind, r] of Object.entries(CASTLE_ROSTER)) {
      const h = new Horde(kind, 150, CASTLE_ROSTER);
      this.hordes.set(kind, h);
      this.scene.add(h.group);
      h.load(modelUrl(r.model)).then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no art: the 2D markers stay */ });
    }
  }

  /** Is this kind drawn as a monster yet (its model loaded)? */
  has(kind: string) { return !!this.hordes.get(kind)?.ready; }

  /** A unit died: it falls where it stood. */
  died(id: number, kind: string) {
    this.hordes.get(kind)?.kill(id);
    this.prev.delete(id);
  }

  /** Renders the units at the field's size on screen (w x h pixels for the field plus PAD all round). `field` is the
   *  size of the part of the map drawn and `origin` its top-left corner (the scrolling camera draws only what's on
   *  screen). */
  render(list: UnitDraw[], field: [number, number], w: number, h: number, dt: number, origin: [number, number] = [0, 0]): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    const [W, H] = field;
    const byKind = new Map<string, Parameters<Horde["update"]>[0]>();
    for (const k of this.hordes.keys()) byKind.set(k, []);
    const alive = new Set<number>();
    for (const u of list) {
      alive.add(u.id);
      const p = this.prev.get(u.id);
      const heading = headingFrom(p, u.x, u.y, u.tm);
      let speed = 0;
      if (p && dt > 0) speed = p.speed + (Math.hypot(u.x - p.x, u.y - p.y) / dt - p.speed) * Math.min(1, dt * 8);
      this.prev.set(u.id, { x: u.x, y: u.y, heading, speed });
      byKind.get(u.kind)?.push({ id: u.id, x: u.x, y: 0, z: u.y, heading, scale: 1, speed, frozen: false,
        tint: null, attacking: u.fight });
    }
    for (const id of this.prev.keys()) if (!alive.has(id)) this.prev.delete(id);
    for (const [k, horde] of this.hordes) horde.update(byKind.get(k)!, dt);
    tiltCamera(this.camera, origin[0] + W / 2, origin[1] + H / 2, W / 2 + PAD, H / 2 + PAD, undefined, CAMERA_DIST);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    this.clock += dt;
    this.breath.update(this.breaths, this.clock, dt);
    this.renderer.render(this.scene, this.camera);
    return c;
  }

  dispose() {
    this.dead = true;
    this.renderer.dispose();
  }
}

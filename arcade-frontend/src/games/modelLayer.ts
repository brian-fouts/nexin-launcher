// Menagerie characters for any 2D game (owner: "all pc and npc art must be one of the models from the menagerie"):
// Tower Defense's Horde (shared copy in src/td) per character kind, in a small transparent three.js scene seen from
// the same forward-tilted camera as the ice board, Chonk Sticks and Castle Squabble. The game hands it what's on
// screen (world x/y, facing, fighting) and draws the returned canvas over the same world rectangle.
import * as THREE from "three";
import { Horde, modelUrl, type RosterEntry } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { faceFrom, IdTable, type ModelDraw } from "./modelLayerLogic";

export class ModelLayer {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private hordes = new Map<string, Horde>();
  private ids = new IdTable();
  private prev = new Map<number, { x: number; y: number; heading: number; speed: number }>();
  private dead = false;
  private breath = new BreathFx();
  private clock = 0;
  /** Dragon breaths (Tower Defense's flame jet and ground fire) to draw with the next render, in world units. */
  breaths: Breath[] = [];

  constructor(roster: Record<string, RosterEntry>, private readonly dist = 3000, exposure = 1.8) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = exposure;
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.5);
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#6a5a7a", 2.6), this.breath.group);
    for (const [kind, r] of Object.entries(roster)) {
      const h = new Horde(kind, 64, roster);
      this.hordes.set(kind, h);
      this.scene.add(h.group);
      h.load(modelUrl(r.model)).then(() => { if (!this.dead) this.ready = true; }).catch(() => { /* no art: 2D stays */ });
    }
  }

  private extras: ((dt: number) => void)[] = [];
  /** Adds something to the scene (e.g. Shroom World's stuck arrows) with its per-frame update, run before each render. */
  add(obj: THREE.Object3D, update: (dt: number) => void) { this.scene.add(obj); this.extras.push(update); }

  /** The characters of a kind on the field (their roots), e.g. to find a bone. */
  roots(kind: string): THREE.Object3D[] { return this.hordes.get(kind)?.group.children ?? []; }

  /** Is this kind drawn as a model yet (loaded)? */
  has(kind: string) { return !!this.hordes.get(kind)?.ready; }

  /** A character died: it plays its death where it stood. */
  died(key: string, kind: string) {
    const id = this.ids.get(key);
    this.hordes.get(kind)?.kill(id);
    this.prev.delete(id);
  }

  /** Renders `list` for the world rectangle `rect` ([x0, y0, x1, y1]) at w x h pixels. */
  render(list: ModelDraw[], rect: [number, number, number, number], w: number, h: number, dt: number): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    const byKind = new Map<string, Parameters<Horde["update"]>[0]>();
    for (const k of this.hordes.keys()) byKind.set(k, []);
    const alive = new Set<number>();
    for (const d of list) {
      const id = this.ids.get(d.key);
      alive.add(id);
      const p = this.prev.get(id);
      const heading = d.heading ?? faceFrom(p, d.x, d.y);
      let speed = d.speed ?? 0;
      if (d.speed == null && p && dt > 0) speed = p.speed + (Math.hypot(d.x - p.x, d.y - p.y) / dt - p.speed) * Math.min(1, dt * 8);
      this.prev.set(id, { x: d.x, y: d.y, heading, speed });
      byKind.get(d.kind)?.push({ id, x: d.x, y: 0, z: d.y, heading, scale: 1, speed, frozen: false,
        tint: d.tint ? new THREE.Color(d.tint) : null, attacking: !!d.fight });
    }
    for (const id of this.prev.keys()) if (!alive.has(id)) this.prev.delete(id);
    for (const [k, horde] of this.hordes) horde.update(byKind.get(k)!, dt);
    const [x0, y0, x1, y1] = rect;
    tiltCamera(this.camera, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, undefined, this.dist);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
    this.clock += dt;
    this.breath.update(this.breaths, this.clock, dt);
    for (const u of this.extras) u(dt);
    this.renderer.render(this.scene, this.camera);
    return c;
  }

  dispose() {
    this.dead = true;
    this.renderer.dispose();
  }
}

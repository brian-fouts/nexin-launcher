// Menagerie characters for any 2D game (owner: "all pc and npc art must be one of the models from the menagerie"):
// Tower Defense's Horde (shared copy in src/td) per character kind, in a small transparent three.js scene seen from
// the same forward-tilted camera as the ice board, Chonk Sticks and Castle Squabble. The game hands it what's on
// screen (world x/y, facing, fighting) and draws the returned canvas over the same world rectangle.
import * as THREE from "three";
import { Horde, modelUrl, type RosterEntry } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { BreathFx, MouthSnap } from "./breathFx";
import type { Breath } from "./breathFxLogic";
import { CastFrame, type ModelDraw } from "./modelLayerLogic";

export class ModelLayer {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private hordes = new Map<string, Horde>();
  private cast: CastFrame;
  private dead = false;
  private breath = new BreathFx();
  private mouths = new MouthSnap();
  private clock = 0;
  /** Dragon breaths (Tower Defense's flame jet and ground fire) to draw with the next render, in world units. */
  breaths: Breath[] = [];

  /** `walk`: per kind, its walking speed (world units/s); those kinds idle when standing (CastFrame, SW5). */
  constructor(roster: Record<string, RosterEntry>, private readonly dist = 3000, exposure = 1.8,
    walk: Readonly<Record<string, number>> = {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = exposure;
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.5);
    front.position.set(0, 300, 900);
    const sky = new THREE.HemisphereLight("#eef4ff", "#6a5a7a", 2.6);
    this.scene.add(sun, front, sky, this.breath.group);
    for (const l of [sun, front, sky]) { l.updateMatrix(); l.matrixAutoUpdate = false; } // placed once (SW23)
    this.cast = new CastFrame(roster, walk);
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
    const id = this.cast.ids.get(key);
    this.hordes.get(kind)?.kill(id);
    this.cast.forget(id);
  }

  /** Renders `list` for the world rectangle `rect` ([x0, y0, x1, y1]) at w x h pixels. Characters whose feet are
   *  outside `rect` are kept but not animated or drawn (CastFrame). */
  render(list: ModelDraw[], rect: [number, number, number, number], w: number, h: number, dt: number): HTMLCanvasElement | null {
    if (!this.ready || w < 2 || h < 2) return null;
    // no allocation per frame once warm; characters outside `rect` skip their mixer and matrices (SW23)
    const byKind = this.cast.build(list, rect, dt);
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
    if (this.breaths.length) this.mouths.snap(this.breaths, this.roots("fire-dragon"));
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

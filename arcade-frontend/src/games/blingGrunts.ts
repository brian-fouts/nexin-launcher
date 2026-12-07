// Bling My Grunt's grunts: the Menagerie's Warrok the orc, dressed per player by their upgrade levels (blingLook.ts,
// blingDress.ts), one Horde per player, re-dressed when their look changes. Same tilted camera as every other layer.
import * as THREE from "three";
import { Horde, modelUrl } from "../td/render/horde";
import { tiltCamera } from "./iceBoardCamera";
import { dress } from "./blingDress";
import { dressKey, lookFor, type Levels } from "./blingLook";
import { faceFrom } from "./modelLayerLogic";

export const GRUNT_HEIGHT = 56; // world units (a grunt's radius is 11)

export type GruntDraw = { id: number; owner: string; x: number; y: number; fight: boolean };

export class BlingGrunts {
  ready = false;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private squads = new Map<string, { key: string; horde: Horde; old?: Horde }>();
  private prev = new Map<number, { x: number; y: number; heading: number; speed: number }>();
  private dead = false;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2;
    const sun = new THREE.DirectionalLight("#fff1dc", 3);
    sun.position.set(-300, 900, 500);
    const front = new THREE.DirectionalLight("#ffffff", 1.4);
    front.position.set(0, 300, 900);
    this.scene.add(sun, front, new THREE.HemisphereLight("#eef4ff", "#7a6a4a", 2.4));
  }

  /** Makes sure `owner`'s squad wears the look of `lv` (a new dressed Horde when it changed; the old one until ready). */
  private squad(owner: string, lv: Levels): Horde {
    const key = dressKey(lv);
    let s = this.squads.get(owner);
    if (!s || s.key !== key) {
      const look = lookFor(lv);
      const horde = new Horde(owner, 64, { [owner]: { model: "warrok", name: "Grunt", gait: "walk", height: GRUNT_HEIGHT,
        attackRate: look.swing, dress: (m, h) => dress(m, h, look) } });
      const old = s?.horde.ready ? s.horde : s?.old;
      s = { key, horde, old };
      this.squads.set(owner, s);
      this.scene.add(horde.group);
      const mine = s;
      horde.load(modelUrl("warrok")).then(() => {
        if (this.dead) return;
        this.ready = true;
        if (mine.old) { this.scene.remove(mine.old.group); mine.old = undefined; }
      }).catch(() => { /* the 2D markers stay */ });
    }
    return s.horde.ready ? s.horde : s.old ?? s.horde;
  }

  /** Is `owner`'s squad drawn as models yet? */
  has(owner: string) { const s = this.squads.get(owner); return !!(s && (s.horde.ready || s.old?.ready)); }

  died(id: number) { for (const s of this.squads.values()) { s.horde.kill(id); s.old?.kill(id); } this.prev.delete(id); }

  render(list: GruntDraw[], levels: Map<string, Levels>, rect: [number, number, number, number], w: number, h: number, dt: number) {
    for (const [owner, lv] of levels) this.squad(owner, lv);
    if (!this.ready || w < 2 || h < 2) return null;
    const by = new Map<Horde, Parameters<Horde["update"]>[0]>();
    for (const s of this.squads.values()) { by.set(s.horde, []); if (s.old) by.set(s.old, []); }
    for (const g of list) {
      const lv = levels.get(g.owner);
      if (!lv) continue;
      const look = lookFor(lv);
      const p = this.prev.get(g.id);
      const heading = faceFrom(p, g.x, g.y);
      const speed = p && dt > 0 ? p.speed + (Math.hypot(g.x - p.x, g.y - p.y) / dt - p.speed) * Math.min(1, dt * 8) : 0;
      this.prev.set(g.id, { x: g.x, y: g.y, heading, speed });
      const tint = look.glow > 0 ? new THREE.Color(0.25 * look.glow, 0.9 * look.glow * (0.75 + 0.25 * Math.sin(performance.now() / 300)), 0.35 * look.glow) : null;
      by.get(this.squad(g.owner, lv))?.push({ id: g.id, x: g.x, y: 0, z: g.y, heading, scale: look.bulk, speed, frozen: false, tint, attacking: g.fight });
    }
    for (const [horde, draws] of by) horde.update(draws, dt);
    const [x0, y0, x1, y1] = rect;
    tiltCamera(this.camera, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, undefined, 4000);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = this.renderer.domElement;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); }
    this.renderer.render(this.scene, this.camera);
    return c;
  }

  dispose() { this.dead = true; this.renderer.dispose(); }
}
